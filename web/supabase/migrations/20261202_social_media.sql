-- Social media dashboard (admin only): connected YouTube / Instagram / TikTok
-- accounts, their posts with the numbers the official APIs report, daily
-- account numbers and daily view snapshots per post.
--
-- Security:
-- * Only the service role (the Vercel functions api/social*.ts) reads or
--   writes these tables: RLS on without any policy, and every grant for the
--   browser keys (anon, authenticated) revoked.
-- * access_enc / refresh_enc hold OAuth tokens encrypted with AES-256-GCM by
--   the server (key SOCIAL_TOKEN_KEY, which is not in the database). A leaked
--   table alone gives nobody access to the accounts.
--
-- NOT applied to production yet: needs Tim's OK.

create table if not exists public.social_accounts (
  platform text primary key check (platform in ('youtube', 'instagram', 'tiktok')),
  account_id text,
  handle text,
  name text,
  avatar_url text,
  followers bigint,
  following bigint,
  posts_count bigint,
  total_views bigint,
  total_likes bigint,
  access_enc text,
  refresh_enc text,
  access_expires_at timestamptz,
  refresh_expires_at timestamptz,
  scopes text,
  connected_at timestamptz,
  synced_at timestamptz,
  sync_error text check (sync_error is null or length(sync_error) <= 500),
  extra jsonb
);

create table if not exists public.social_posts (
  platform text not null check (platform in ('youtube', 'instagram', 'tiktok')),
  post_id text not null,
  published_at timestamptz not null,
  title text,
  caption text,
  kind text not null check (kind in ('short', 'video', 'reel', 'image', 'carousel', 'clip')),
  duration_s real,
  permalink text,
  thumb_url text,
  views bigint,
  likes bigint,
  comments bigint,
  shares bigint,
  saves bigint,
  reach bigint,
  avg_watch_s real,
  avg_view_pct real,
  engaged_views bigint,
  skip_rate real,
  followers_gained bigint,
  -- 21 values: share of viewers still watching at 0 %, 5 %, ... 100 % of the video
  retention jsonb,
  updated_at timestamptz not null default now(),
  primary key (platform, post_id)
);

create index if not exists social_posts_published on public.social_posts (published_at desc);

create table if not exists public.social_days (
  platform text not null check (platform in ('youtube', 'instagram', 'tiktok')),
  day date not null,
  followers bigint,
  views bigint,
  watch_minutes bigint,
  followers_gained bigint,
  followers_lost bigint,
  reach bigint,
  primary key (platform, day)
);

create table if not exists public.social_post_days (
  platform text not null,
  post_id text not null,
  day date not null,
  views bigint,
  primary key (platform, post_id, day)
);

create index if not exists social_post_days_day on public.social_post_days (day);

alter table public.social_accounts enable row level security;
alter table public.social_posts enable row level security;
alter table public.social_days enable row level security;
alter table public.social_post_days enable row level security;
revoke all on table public.social_accounts from public, anon, authenticated;
revoke all on table public.social_posts from public, anon, authenticated;
revoke all on table public.social_days from public, anon, authenticated;
revoke all on table public.social_post_days from public, anon, authenticated;
grant select, insert, update, delete on table public.social_accounts to service_role;
grant select, insert, update, delete on table public.social_posts to service_role;
grant select, insert, update, delete on table public.social_days to service_role;
grant select, insert, update, delete on table public.social_post_days to service_role;
