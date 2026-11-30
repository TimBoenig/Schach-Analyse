-- Anonymous visitor counting for the admin dashboard (visitors, front-door
-- views and how many of them go on to analyse a game or create an account).
--
-- Privacy design, the same idea cookieless counters such as Plausible use:
-- * Nothing is stored on the visitor's device: no cookie, no id.
-- * The Vercel function api/hit.ts hashes IP address + browser string into a
--   fingerprint that only lives for the request; it is never stored.
-- * site_track() salts that fingerprint with a random value made per Berlin
--   day and keeps only 8 bytes of the result. The salt of a past day is
--   deleted, so after midnight nobody (us included) can tell which device a
--   row came from, and one device on two days is two unrelated rows.
-- * Stored per row: day, step, the truncated hash, a coarse source ("tiktok",
--   a referring domain or utm_source) and phone/tablet/desktop.
-- Conversions are therefore measured within one day ("same visitor that day").
--
-- NOT applied to production yet: needs Tim's OK.

create table if not exists public.site_salt (
  day date primary key,
  salt bytea not null
);

create table if not exists public.site_events (
  day date not null,
  visitor bytea not null,
  event text not null check (event in ('visit', 'landing', 'import', 'analysed', 'signup')),
  source text check (source is null or length(source) <= 40),
  device text check (device is null or device in ('phone', 'tablet', 'desktop')),
  -- One row per visitor, day and step: repeats change nothing, which also keeps the table small.
  primary key (day, visitor, event)
);

create index if not exists site_events_day_event on public.site_events (day, event);

-- Only the service role (the server) touches these tables; RLS without policies
-- and revoked grants keep them closed for the browser keys.
alter table public.site_salt enable row level security;
alter table public.site_events enable row level security;
revoke all on table public.site_salt from public, anon, authenticated;
revoke all on table public.site_events from public, anon, authenticated;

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
  if p_event not in ('visit', 'landing', 'import', 'analysed', 'signup') then return; end if;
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

-- Numbers for the dashboard over the last p_days days (Berlin days, today included).
-- "Visitors" are visitor-days. The funnel follows the visitors who saw the front
-- door (new devices and /hallo) through the rest of that same day.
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
           bool_or(event = 'analysed') as analysed,
           bool_or(event = 'signup') as signup,
           -- Source and device of the visit row (the first count of the day), else any.
           coalesce(max(source) filter (where event = 'visit'), max(source)) as source,
           coalesce(max(device) filter (where event = 'visit'), max(device)) as device
    from ev
    group by day, visitor
  ),
  days as (
    select generate_series(span.first, span.last, interval '1 day')::date as d from span
  )
select jsonb_build_object(
  'days', (select last - first + 1 from span),
  'from', (select first from span),
  'to', (select last from span),
  'all', jsonb_build_object(
    'visitors', (select count(*) from per_visitor),
    'landing', (select count(*) filter (where landing) from per_visitor),
    'import', (select count(*) filter (where import) from per_visitor),
    'analysed', (select count(*) filter (where analysed) from per_visitor),
    'signup', (select count(*) filter (where signup) from per_visitor)
  ),
  'landing', jsonb_build_object(
    'visitors', (select count(*) filter (where landing) from per_visitor),
    'import', (select count(*) filter (where landing and import) from per_visitor),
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
    select jsonb_agg(jsonb_build_object('device', device, 'visitors', n) order by n desc)
    from (select coalesce(device, 'unbekannt') as device, count(*) as n from per_visitor group by 1) dv
  ), '[]'::jsonb)
);
$$;

revoke all on function public.admin_funnel(int) from public, anon, authenticated;
grant execute on function public.admin_funnel(int) to service_role;
