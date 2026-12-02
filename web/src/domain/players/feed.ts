// What happened among the user's friends lately: the first view of the players
// area. Built for a quick look every few days, so everything is counted from
// the last visit (or the last week) and needs no engine analysis.

import { withoutBots } from "../metrics/bots";
import { filterGames } from "../metrics/filters";
import { outcomeFor, type RawGame } from "../metrics/models";
import { parsePlayedAt } from "../metrics/played";
import { type FormRow, groupForm } from "./group";

/** The window for activity and form: one week. */
export const FEED_DAYS = 7;
/** Rated games in the week before a rating change is shown (fewer is noise). */
export const FEED_MIN_RATED = 3;
/** Same results in a row from which a run is worth mentioning. */
export const STREAK_MIN = 3;
/** A friend without a game for this long counts as quiet. */
export const QUIET_DAYS = 14;
/** A new visit starts after this gap; reloads in between keep the same reference. */
export const VISIT_GAP_S = 6 * 3600;

const DAY_S = 86400;

export interface FeedMember {
  id: string;
  name: string;
  is_me: boolean;
  usernames: string[];
}

export interface FeedGame {
  id: string;
  /** The friend the game belongs to (for games against the user: that friend). */
  who: string;
  color: "white" | "black";
  /** Points of `who`. */
  score: 1 | 0.5 | 0;
  opponent: string;
  /** "ich" when the opponent is the user, another friend's id, or null. */
  vs: string | null;
  rating: number | null;
  opp_rating: number | null;
  speed: string;
  opening: string;
  played_at: number;
  /** Played after the last visit. */
  fresh: boolean;
}

export interface FriendNow {
  id: string;
  name: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  /** Games since the last visit. */
  fresh: number;
  last_played: number | null;
  /** A run of STREAK_MIN or more equal results ending with the newest game. */
  streak: { kind: "win" | "loss"; n: number } | null;
  /** Rating change in the main time control (null below FEED_MIN_RATED rated games). */
  form: FormRow | null;
}

export interface DuelTally {
  id: string;
  name: string;
  wins: number;
  draws: number;
  losses: number;
}

export interface PlayersFeed {
  since: number;
  /** Friends' games since the last visit. */
  fresh: number;
  /** Friends' games of the week, newest first, each game once. */
  games: FeedGame[];
  /** Friends active this week, the most active first. */
  active: FriendNow[];
  /** The user's results against each friend this week, from the user's side. */
  duels: DuelTally[];
  /** Friends without a game for QUIET_DAYS days (or none at all). */
  quiet: string[];
}

const POINTS = { win: 1, draw: 0.5, loss: 0 } as const;
const elo = (v: unknown): number | null => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** Remembered visit times (seconds): the current visit and the one before. */
export interface VisitPair {
  current: number;
  previous: number | null;
}

/** The visit pair after opening the page at `now`. */
export function nextVisit(pair: VisitPair | null, now: number): VisitPair {
  if (!pair || !Number.isFinite(pair.current) || pair.current > now) return { current: now, previous: null };
  if (now - pair.current >= VISIT_GAP_S) return { current: now, previous: pair.current };
  return pair;
}

/** What counts as new: since the last visit, but never further back than the window. */
export function feedSince(pair: VisitPair, now: number): number {
  const weekAgo = now - FEED_DAYS * DAY_S;
  return pair.previous === null ? weekAgo : Math.max(weekAgo, pair.previous);
}

/**
 * The week among friends. `members` holds the user (is_me) and the friends;
 * times are in seconds. Bot games stay out, as in the league.
 */
export function buildPlayersFeed(members: FeedMember[], allGames: RawGame[], now: number, since: number): PlayersFeed {
  const games = withoutBots(allGames);
  const from = now - FEED_DAYS * DAY_S;
  const me = members.find((m) => m.is_me);
  const friends = members.filter((m) => !m.is_me);
  const owner = new Map<string, string>();
  for (const m of members) for (const u of m.usernames) owner.set(u.toLowerCase(), m.is_me ? "ich" : m.id);

  const forms = new Map(groupForm(friends, games, now, FEED_DAYS, FEED_MIN_RATED).map((f) => [f.id, f]));
  const seen = new Set<string>();
  const feed: FeedGame[] = [];
  const active: FriendNow[] = [];
  const quiet: string[] = [];
  const duels = new Map<string, DuelTally>();

  for (const f of friends) {
    const row: FriendNow = { id: f.id, name: f.name, games: 0, wins: 0, draws: 0, losses: 0, fresh: 0, last_played: null, streak: null, form: forms.get(f.id) ?? null };
    const played: { at: number; o: "win" | "draw" | "loss" }[] = [];
    for (const [g, color] of filterGames(games, f.usernames)) {
      const at = parsePlayedAt(g);
      const o = outcomeFor(g.result, color);
      if (at === null || !o || at > now) continue;
      played.push({ at, o });
      if (at < from) continue;
      row.games++;
      if (o === "win") row.wins++;
      else if (o === "draw") row.draws++;
      else row.losses++;
      if (at > since) row.fresh++;
      const opponent = String((color === "white" ? g.black : g.white) ?? "");
      const vs = owner.get(opponent.toLowerCase()) ?? null;
      if (vs === "ich" && me) {
        // Tallied from the user's side: the friend's loss is the user's win.
        const d = duels.get(f.id) ?? { id: f.id, name: f.name, wins: 0, draws: 0, losses: 0 };
        if (o === "loss") d.wins++;
        else if (o === "draw") d.draws++;
        else d.losses++;
        duels.set(f.id, d);
      }
      const id = String(g.id ?? "");
      if (id && seen.has(id)) continue;
      seen.add(id);
      feed.push({
        id,
        who: f.id,
        color,
        score: POINTS[o],
        opponent,
        vs,
        rating: elo(color === "white" ? g.white_elo : g.black_elo),
        opp_rating: elo(color === "white" ? g.black_elo : g.white_elo),
        speed: String(g.speed_category ?? ""),
        opening: String(g.opening ?? ""),
        played_at: at,
        fresh: at > since,
      });
    }
    played.sort((a, b) => b.at - a.at);
    row.last_played = played[0]?.at ?? null;
    const first = played[0];
    if (first && first.o !== "draw" && first.at >= from) {
      let n = 0;
      while (n < played.length && played[n].o === first.o) n++;
      if (n >= STREAK_MIN) row.streak = { kind: first.o, n };
    }
    if (row.games) active.push(row);
    if (row.last_played === null || now - row.last_played >= QUIET_DAYS * DAY_S) quiet.push(f.id);
  }

  feed.sort((a, b) => b.played_at - a.played_at);
  active.sort((a, b) => b.games - a.games || (b.last_played ?? 0) - (a.last_played ?? 0) || a.name.localeCompare(b.name));
  return {
    since,
    fresh: feed.filter((g) => g.fresh).length,
    games: feed,
    active,
    duels: [...duels.values()].sort((a, b) => b.wins + b.draws + b.losses - (a.wins + a.draws + a.losses)),
    quiet,
  };
}
