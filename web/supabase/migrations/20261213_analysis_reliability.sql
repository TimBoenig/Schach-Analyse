-- How reliably the in-browser analysis finishes, for the admin dashboard.
-- Four more steps in the anonymous visitor count (same privacy design as
-- 20261130_site_visits.sql, one row per visitor, day and step):
--   run-start  a game analysis started
--   run-crash  the engine crashed or stopped answering (a fresh one retries)
--   run-error  the analysis gave up and showed an error
--   run-left   the tab was closed (or the system ended it) while analysis ran
-- A finished analysis is the existing step 'analysed'. The privacy notice
-- (section 4) names these steps.

alter table public.site_events drop constraint if exists site_events_event_check;
alter table public.site_events add constraint site_events_event_check check (event in (
  'visit', 'landing', 'import', 'imported', 'analysed', 'signup',
  'area-home', 'area-play', 'area-games', 'area-stats', 'area-training', 'area-players', 'area-settings',
  'run-start', 'run-crash', 'run-error', 'run-left'
));

create or replace function public.site_track(p_fp text, p_event text, p_source text default null, p_device text default null)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  d date := (now() at time zone 'Europe/Berlin')::date;
  s bytea;
begin
  if p_fp is null or length(p_fp) < 16 or length(p_fp) > 128 then return; end if;
  if p_event not in ('visit', 'landing', 'import', 'imported', 'analysed', 'signup',
                     'area-home', 'area-play', 'area-games', 'area-stats', 'area-training', 'area-players', 'area-settings',
                     'run-start', 'run-crash', 'run-error', 'run-left') then return; end if;
  if p_device is not null and p_device not in ('phone', 'tablet', 'desktop') then p_device := null; end if;

  select salt into s from public.site_salt where day = d;
  if s is null then
    -- First count of a new day: throw yesterday's salt away (that is what makes
    -- old rows anonymous) and drop rows older than two years.
    delete from public.site_salt where day < d;
    delete from public.site_events where day < d - 730;
    insert into public.site_salt (day, salt)
    values (d, sha256(convert_to(gen_random_uuid()::text || gen_random_uuid()::text || clock_timestamp()::text, 'UTF8')))
    on conflict (day) do nothing;
    select salt into s from public.site_salt where day = d;
  end if;

  insert into public.site_events (day, visitor, event, source, device)
  values (
    d,
    substring(sha256(s || convert_to(p_fp, 'UTF8')) from 1 for 8),
    p_event,
    nullif(left(lower(regexp_replace(coalesce(p_source, ''), '[^a-zA-Z0-9.-]', '', 'g')), 40), ''),
    p_device
  )
  on conflict do nothing;
end;
$$;

revoke all on function public.site_track(text, text, text, text) from public, anon, authenticated;
grant execute on function public.site_track(text, text, text, text) to service_role;

-- Per device class: visitor-days that started an analysis, and how many of
-- them finished one, saw a crash, gave up with an error or left mid-run.
create or replace function public.admin_reliability(p_days int default 30)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
with
  span as (
    select (now() at time zone 'Europe/Berlin')::date as last,
           (now() at time zone 'Europe/Berlin')::date - (greatest(1, least(coalesce(p_days, 30), 730)) - 1) as first
  ),
  pv as (
    select e.day, e.visitor,
           coalesce(max(e.device) filter (where e.event = 'run-start'), max(e.device), 'unbekannt') as device,
           bool_or(e.event = 'run-start') as started,
           bool_or(e.event = 'analysed') as done,
           bool_or(e.event = 'run-crash') as crashed,
           bool_or(e.event = 'run-error') as failed,
           bool_or(e.event = 'run-left') as left_open
    from public.site_events e, span
    where e.day between span.first and span.last
    group by e.day, e.visitor
  )
select jsonb_build_object(
  'days', (select last - first + 1 from span),
  'since', (select min(day) from public.site_events where event = 'run-start'),
  'devices', coalesce((
    select jsonb_agg(jsonb_build_object(
      'device', device, 'started', started, 'done', done, 'crashed', crashed, 'failed', failed, 'left', left_open
    ) order by started desc)
    from (
      select device,
             count(*) as started,
             count(*) filter (where done) as done,
             count(*) filter (where crashed) as crashed,
             count(*) filter (where failed) as failed,
             count(*) filter (where left_open and not done) as left_open
      from pv where started
      group by device
    ) d
  ), '[]'::jsonb)
);
$$;

revoke all on function public.admin_reliability(int) from public, anon, authenticated;
grant execute on function public.admin_reliability(int) to service_role;
