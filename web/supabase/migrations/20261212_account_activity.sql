-- How regularly accounts use the app: one row per account and Berlin day on
-- which the signed-in app ran (written by the app's sync, at most once a day).
-- The admin dashboard reads only aggregates (admin_activity): active days,
-- return per sign-up week, last seen. Rows go with the account (cascade) and
-- after 400 days. The privacy notice (account section) names it.
--
-- NOT applied to production yet: needs Tim's OK. Apply after 20261211_site_areas.sql.

create table if not exists public.account_days (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  primary key (user_id, day)
);

alter table public.account_days enable row level security;
revoke all on table public.account_days from public, anon, authenticated;

-- History before this migration: the days sync records were last written and the sign-up day.
insert into public.account_days (user_id, day)
select distinct r.user_id, (to_timestamp(r.updated_at / 1000.0) at time zone 'Europe/Berlin')::date
from public.sync_records r join auth.users u on u.id = r.user_id
on conflict do nothing;
insert into public.account_days (user_id, day)
select id, (created_at at time zone 'Europe/Berlin')::date from auth.users where coalesce(is_anonymous, false) = false
on conflict do nothing;

-- Called by the signed-in app; only ever marks the caller's own day. Also drops days older than 400, so no extra job is needed.
create or replace function public.touch_activity()
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return; end if;
  delete from public.account_days where day < (now() at time zone 'Europe/Berlin')::date - 400;
  insert into public.account_days (user_id, day)
  values (uid, (now() at time zone 'Europe/Berlin')::date)
  on conflict do nothing;
end;
$$;

revoke all on function public.touch_activity() from public, anon;
grant execute on function public.touch_activity() to authenticated;

create or replace function public.admin_activity()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
with
  today as (select (now() at time zone 'Europe/Berlin')::date as d),
  users as (
    select id, (created_at at time zone 'Europe/Berlin')::date as joined
    from auth.users where coalesce(is_anonymous, false) = false
  ),
  ad as (
    select a.user_id, a.day from public.account_days a join users u on u.id = a.user_id
    where a.day > (select d from today) - 400
  ),
  last28 as (select user_id, count(*) as n from ad where day > (select d from today) - 28 group by user_id),
  last_seen as (
    select u.id, (select d from today) - max(ad.day) as ago
    from users u left join ad on ad.user_id = u.id group by u.id
  ),
  days as (select generate_series((select d from today) - 59, (select d from today), interval '1 day')::date as d),
  daily as (select day, count(*) as n from ad group by day),
  weeks as (
    select generate_series(date_trunc('week', (select d from today)) - interval '7 weeks', date_trunc('week', (select d from today)), interval '1 week')::date as w
  ),
  cohort as (
    select date_trunc('week', u.joined)::date as w, u.id, u.joined from users u
    where u.joined >= (select min(w) from weeks)
  )
select jsonb_build_object(
  'since', (select min(day) from ad),
  'accounts', (select count(*) from users),
  'dau', (select count(*) from ad where day = (select d from today)),
  'wau', (select count(distinct user_id) from ad where day > (select d from today) - 7),
  'mau', (select count(distinct user_id) from ad where day > (select d from today) - 28),
  -- Average daily actives of the last 28 days (today excluded, it is not over yet).
  'avgDaily28', (
    select round(coalesce(sum(n), 0) / 28.0, 2) from daily where day between (select d from today) - 28 and (select d from today) - 1
  ),
  -- Accounts active in the last 28 days by number of active days.
  'activeDays', jsonb_build_object(
    'd1', (select count(*) from last28 where n = 1),
    'd2_3', (select count(*) from last28 where n between 2 and 3),
    'd4_7', (select count(*) from last28 where n between 4 and 7),
    'd8_14', (select count(*) from last28 where n between 8 and 14),
    'd15', (select count(*) from last28 where n >= 15)
  ),
  'lastSeen', jsonb_build_object(
    'today', (select count(*) from last_seen where ago = 0),
    'week', (select count(*) from last_seen where ago between 1 and 7),
    'month', (select count(*) from last_seen where ago between 8 and 30),
    'gone', (select count(*) from last_seen where ago > 30),
    'never', (select count(*) from last_seen where ago is null)
  ),
  'byDay', (
    select jsonb_agg(jsonb_build_object('day', days.d, 'n', coalesce(daily.n, 0)) order by days.d)
    from days left join daily on daily.day = days.d
  ),
  -- Per sign-up week: accounts, and how many were active again in week 1..4 after sign-up
  -- (week k = days 7k..7k+6 after the sign-up day). null = that week is not over yet.
  'cohorts', (
    select jsonb_agg(jsonb_build_object(
      'week', weeks.w,
      'size', (select count(*) from cohort c where c.w = weeks.w),
      'back', (
        select jsonb_agg(
          case when weeks.w + 7 * k + 6 + 6 >= (select d from today) then null
          else (select count(distinct c.id) from cohort c join ad on ad.user_id = c.id
                where c.w = weeks.w and ad.day - c.joined between 7 * k and 7 * k + 6) end
          order by k)
        from generate_series(1, 4) as k
      )
    ) order by weeks.w)
    from weeks
  )
);
$$;

revoke all on function public.admin_activity() from public, anon, authenticated;
grant execute on function public.admin_activity() to service_role;

