-- EndGameKing Plus: one row per account with its Stripe subscription. Written
-- only by the server (api/plus-webhook.ts, service role); the signed-in
-- account may read its own row to show "Plus aktiv". Rows go with the account.
--
-- NOT yet applied to production: needs Tim's OK (and the Gewerbe, not before 2026-12-15).

create table if not exists public.plus_subscriptions (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  stripe_customer text,
  stripe_subscription text unique,
  status text not null default 'incomplete',
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.plus_subscriptions enable row level security;
revoke all on table public.plus_subscriptions from public, anon, authenticated;
grant select on table public.plus_subscriptions to authenticated;
create policy "plus_subscriptions read own" on public.plus_subscriptions
  for select to authenticated using (user_id = auth.uid());
