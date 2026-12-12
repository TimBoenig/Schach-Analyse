-- Arcade leaderboard (Spielen > Arcade): the best score per account and mini
-- game. Only accounts that chose "Mitmachen" in the arcade send scores. Other
-- signed-in accounts see the display name (or "Spieler xxxx") and the score,
-- never the e-mail or the user id. Rows go with the account (cascade) or when
-- the player leaves the leaderboard (delete own rows). The privacy notice
-- (account section) names it.
--
-- NOT yet applied to production: needs Tim's OK.

create table if not exists public.arcade_scores (
  user_id uuid not null references auth.users (id) on delete cascade,
  game text not null check (game in ('storm', 'eval', 'hanging', 'checks', 'squares', 'knight', 'colors')),
  score integer not null check (score between 1 and 300),
  played_at timestamptz not null default now(),
  primary key (user_id, game)
);

alter table public.arcade_scores enable row level security;
revoke all on table public.arcade_scores from public, anon, authenticated;
-- Writes only through arcade_submit (validated); leaving deletes only the own rows.
grant delete on table public.arcade_scores to authenticated;
create policy "arcade_scores delete own" on public.arcade_scores
  for delete to authenticated using (user_id = auth.uid());

-- Keeps the higher of the stored and the new score for the caller only.
-- shortcut: scores are what the app reports (cap 300), not replayed on the server; add server checks if cheating shows up.
create or replace function public.arcade_submit(p_game text, p_score integer)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare uid uuid := auth.uid();
begin
  if uid is null or p_score is null or p_score < 1 then return; end if;
  insert into public.arcade_scores (user_id, game, score)
  values (uid, p_game, least(p_score, 300))
  on conflict (user_id, game) do update
    set score = excluded.score, played_at = now()
    where public.arcade_scores.score < excluded.score;
end;
$$;

-- All bests with a public label instead of the user id; `me` marks the caller's rows.
create or replace function public.arcade_board()
returns table (player text, name text, game text, score integer, played_at timestamptz, me boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select left(md5('arcade:' || s.user_id::text), 12),
         nullif(left(trim(u.raw_user_meta_data ->> 'display_name'), 40), ''),
         s.game, s.score, s.played_at, s.user_id = auth.uid()
  from public.arcade_scores s join auth.users u on u.id = s.user_id
  where auth.uid() is not null
  order by s.score desc
  limit 5000;
$$;

revoke all on function public.arcade_submit(text, integer) from public, anon;
revoke all on function public.arcade_board() from public, anon;
grant execute on function public.arcade_submit(text, integer) to authenticated;
grant execute on function public.arcade_board() to authenticated;
