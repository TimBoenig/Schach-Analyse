-- Visitor counting v2: which app areas visitors open (Start, Spielen, Partien,
-- Statistik, Training, Spieler, Einstellungen), how deep they go, conversion
-- per device, the change against the previous period, and the step 'imported'
-- (an import that brought games), which tells a failed import from a missing analysis.
-- Same privacy design as 20261130_site_visits.sql: an area is one more step
-- per visitor and day, nothing else is stored. The privacy notice (section 4)
-- names the areas.
--
-- Applied to production 2026-12-12 with Tim's OK.

alter table public.site_events drop constraint if exists site_events_event_check;
alter table public.site_events add constraint site_events_event_check check (event in (
  'visit', 'landing', 'import', 'imported', 'analysed', 'signup',
  'area-home', 'area-play', 'area-games', 'area-stats', 'area-training', 'area-players', 'area-settings'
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
                     'area-home', 'area-play', 'area-games', 'area-stats', 'area-training', 'area-players', 'area-settings') then return; end if;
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

create or replace function public.admin_funnel(p_days int default 30)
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
  ev as (
    select e.* from public.site_events e, span where e.day between span.first and span.last
  ),
  per_visitor as (
    select day, visitor,
           bool_or(event = 'landing') as landing,
           bool_or(event = 'import') as import,
           bool_or(event = 'imported') as imported,
           bool_or(event = 'analysed') as analysed,
           bool_or(event = 'signup') as signup,
           count(*) filter (where event like 'area-%') as areas,
           -- Source and device of the visit row (the first count of the day), else any.
           coalesce(max(source) filter (where event = 'visit'), max(source)) as source,
           coalesce(max(device) filter (where event = 'visit'), max(device)) as device
    from ev
    group by day, visitor
  ),
  days as (
    select generate_series(span.first, span.last, interval '1 day')::date as d from span
  ),
  -- The same number of days just before, for the change shown on the tiles.
  prev as (
    select e.day, e.visitor,
           bool_or(e.event = 'landing') as landing,
           bool_or(e.event in ('analysed', 'signup')) as converted,
           bool_or(e.event = 'signup') as signup
    from public.site_events e, span
    where e.day between span.first - (span.last - span.first + 1) and span.first - 1
    group by e.day, e.visitor
  )
select jsonb_build_object(
  'days', (select last - first + 1 from span),
  'from', (select first from span),
  'to', (select last from span),
  'all', jsonb_build_object(
    'visitors', (select count(*) from per_visitor),
    'landing', (select count(*) filter (where landing) from per_visitor),
    'import', (select count(*) filter (where import) from per_visitor),
    'imported', (select count(*) filter (where imported) from per_visitor),
    'analysed', (select count(*) filter (where analysed) from per_visitor),
    'signup', (select count(*) filter (where signup) from per_visitor)
  ),
  'landing', jsonb_build_object(
    'visitors', (select count(*) filter (where landing) from per_visitor),
    'import', (select count(*) filter (where landing and import) from per_visitor),
    'imported', (select count(*) filter (where landing and imported) from per_visitor),
    'analysed', (select count(*) filter (where landing and analysed) from per_visitor),
    'signup', (select count(*) filter (where landing and signup) from per_visitor),
    'converted', (select count(*) filter (where landing and (analysed or signup)) from per_visitor)
  ),
  'accounts', (
    select count(*) from auth.users u, span
    where coalesce(u.is_anonymous, false) = false
      and (u.created_at at time zone 'Europe/Berlin')::date between span.first and span.last
  ),
  'byDay', (
    select jsonb_agg(jsonb_build_object(
      'day', days.d,
      'visitors', coalesce(c.visitors, 0),
      'landing', coalesce(c.landing, 0),
      'converted', coalesce(c.converted, 0)
    ) order by days.d)
    from days left join (
      select day,
             count(*) as visitors,
             count(*) filter (where landing) as landing,
             count(*) filter (where landing and (analysed or signup)) as converted
      from per_visitor group by day
    ) c on c.day = days.d
  ),
  'sources', coalesce((
    select jsonb_agg(x order by (x->>'visitors')::int desc)
    from (
      select jsonb_build_object(
        'source', coalesce(source, 'direkt'),
        'visitors', count(*),
        'landing', count(*) filter (where landing),
        'converted', count(*) filter (where landing and (analysed or signup))
      ) as x
      from per_visitor
      group by coalesce(source, 'direkt')
      order by count(*) desc
      limit 10
    ) top
  ), '[]'::jsonb),
  'devices', coalesce((
    select jsonb_agg(jsonb_build_object('device', device, 'visitors', n, 'landing', l, 'converted', c, 'tracked', lt, 'bounced', b) order by n desc)
    from (
      select coalesce(device, 'unbekannt') as device, count(*) as n,
             count(*) filter (where landing) as l,
             count(*) filter (where landing and (analysed or signup)) as c,
             -- Bounce: new visitors who neither opened an area nor started an import, on days areas were counted.
             count(*) filter (where landing and day >= since.d) as lt,
             count(*) filter (where landing and day >= since.d and areas = 0 and not import) as b
      from per_visitor, (select min(day) as d from ev where event like 'area-%') since
      group by 1
    ) dv
  ), '[]'::jsonb),
  -- Which app areas visitors opened (each area once per visitor and day).
  'areas', coalesce((
    select jsonb_agg(jsonb_build_object('area', substring(a.event from 6), 'visitors', a.n, 'landing', a.l) order by a.n desc)
    from (
      select ev.event, count(*) as n, count(*) filter (where pv.landing) as l
      from ev join per_visitor pv on pv.day = ev.day and pv.visitor = ev.visitor
      where ev.event like 'area-%'
      group by ev.event
    ) a
  ), '[]'::jsonb),
  -- How many areas a visitor opened that day; 0 = left on the first screen (or before areas were counted).
  'depth', jsonb_build_object(
    'zero', (select count(*) filter (where areas = 0) from per_visitor),
    'one', (select count(*) filter (where areas = 1) from per_visitor),
    'two', (select count(*) filter (where areas = 2) from per_visitor),
    'more', (select count(*) filter (where areas >= 3) from per_visitor)
  ),
  -- Days on which areas were counted at all, so the dashboard can say when the depth numbers start.
  'areasSince', (select min(day) from ev where event like 'area-%'),
  'prev', jsonb_build_object(
    'visitors', (select count(*) from prev),
    'landing', (select count(*) filter (where landing) from prev),
    'converted', (select count(*) filter (where landing and converted) from prev),
    'signup', (select count(*) filter (where signup) from prev)
  )
);
$$;

revoke all on function public.admin_funnel(int) from public, anon, authenticated;
grant execute on function public.admin_funnel(int) to service_role;
