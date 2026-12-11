// Liga-Punkte: one value per rated game, summed per week and per season.
//
// points = LIGA_K × (score − expected), as in Elo. The expectation comes from
// the player's own level: the results performance (see strength.ts) of their
// league games in the LEVEL_DAYS before the week of the game began. The level
// is fixed at the week's start, so a finished week never changes afterwards,
// and it rests on the player's own games only, so nobody's points depend on
// who else is in the league or on which games happen to be analysed.
//
// The rules are the same for everyone and ignore personal settings (two people
// with the same games loaded see the same table): games with a clock against
// humans, standard chess, no Bullet. Weeks run Monday to Sunday and seasons are
// calendar months, both in the device's local time.

import { isBotGame } from "../metrics/bots";
import { filterGames } from "../metrics/filters";
import { outcomeFor, type RawGame } from "../metrics/models";
import { parseFinishedAt } from "../metrics/played";
import { hasRatingPool } from "../metrics/speed";
import { toLichessBlitz } from "../profile/fide";
import { expected, MIN_RATED_GAMES, performanceMle, speedOf } from "./strength";

/** Points at stake per game: a win against an equal opponent brings half of it. */
export const LIGA_K = 20;
/** Days before a week's start that set the player's level for that week. */
export const LEVEL_DAYS = 90;
/** Games in a week / a season before a player is placed in its table. */
export const WEEK_MIN_GAMES = 5;
export const SEASON_MIN_GAMES = 15;

const DAY_S = 86400;

export interface LigaGame {
  id: string;
  /** When the game ended (seconds). */
  at: number;
  score: 0 | 0.5 | 1;
  /** Opponent's rating as the platform shows it. */
  opp_rating: number;
  /** Chance the player's level gave them, null while they have no level yet. */
  expected: number | null;
  /** Liga-Punkte of this game, null while the player has no level yet. */
  points: number | null;
}

export interface LigaMember {
  id: string;
  name: string;
  is_me: boolean;
  usernames: string[];
}

export interface LigaRow {
  id: string;
  name: string;
  is_me: boolean;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  /** Sum of the games' points (0 without a level). */
  points: number;
  /** Fewer than MIN_RATED_GAMES in the days before: games are listed but bring no points yet. */
  no_level: boolean;
  /** Place among the players with enough games, null below the threshold. */
  rank: number | null;
}

/** Monday 00:00 local time of the week `at` (seconds) lies in. */
export function weekStartOf(at: number): number {
  const d = new Date(at * 1000);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)).getTime() / 1000;
}

/** Monday 00:00 of the following week (not +7 days: a clock change makes a week 167 or 169 hours long). */
export function weekEndOf(at: number): number {
  const d = new Date(weekStartOf(at) * 1000);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7).getTime() / 1000;
}

/** First day 00:00 local time of the month `at` lies in, and of the month after. */
export function seasonOf(at: number): { from: number; to: number } {
  const d = new Date(at * 1000);
  return { from: new Date(d.getFullYear(), d.getMonth(), 1).getTime() / 1000, to: new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime() / 1000 };
}

/** Every league game of one player, oldest first, each with its points. */
export function ligaGames(games: RawGame[], usernames: string[]): LigaGame[] {
  const rows: (LigaGame & { opp: number })[] = [];
  for (const [g, color] of filterGames(games, usernames)) {
    const outcome = outcomeFor(g.result, color);
    const at = parseFinishedAt(g);
    const rating = Number(color === "white" ? g.black_elo : g.white_elo);
    const speed = speedOf(g);
    // shortcut: only Lichess names casual games (in the event); Chess.com's PGN does not say, so its
    // unrated games count. Upgrade when the import keeps the API's `rated` flag.
    if (!outcome || at === null || !(rating > 0) || isBotGame(g, color) || /casual/i.test(String(g.event ?? ""))) continue;
    if (!hasRatingPool(speed) || /bullet|chess960|other/i.test(speed)) continue;
    rows.push({
      id: String(g.id ?? ""),
      at,
      score: outcome === "win" ? 1 : outcome === "draw" ? 0.5 : 0,
      opp_rating: rating,
      opp: toLichessBlitz(rating, String(g.source || "file").toLowerCase(), speed),
      expected: null,
      points: null,
    });
  }
  rows.sort((a, b) => a.at - b.at);

  let week = NaN;
  let level: number | null = null;
  let lo = 0;
  rows.forEach((r, i) => {
    const start = weekStartOf(r.at);
    if (start !== week) {
      week = start;
      while (lo < i && rows[lo].at < start - LEVEL_DAYS * DAY_S) lo++;
      // The games before this week: rows are sorted, so they are exactly lo..(first row of the week − 1).
      const sample = rows.slice(lo, i).map(({ opp, score }) => ({ opp, score }));
      level = sample.length >= MIN_RATED_GAMES ? performanceMle(sample, sample.reduce((s, x) => s + x.opp, 0) / sample.length).value : null;
    }
    if (level === null) return;
    r.expected = expected(level, r.opp);
    r.points = LIGA_K * (r.score - r.expected);
  });
  return rows.map(({ opp: _opp, ...r }) => r);
}

/**
 * The table of the span [from, to) in seconds: players with at least
 * `minGames` are placed by points, the others follow by games played.
 */
export function ligaTable(members: LigaMember[], games: RawGame[], from: number, to: number, minGames: number): LigaRow[] {
  const rows = members.map((m): LigaRow => {
    const all = ligaGames(games, m.usernames);
    const span = all.filter((g) => g.at >= from && g.at < to);
    return {
      id: m.id,
      name: m.name,
      is_me: m.is_me,
      games: span.length,
      wins: span.filter((g) => g.score === 1).length,
      draws: span.filter((g) => g.score === 0.5).length,
      losses: span.filter((g) => g.score === 0).length,
      points: span.reduce((s, g) => s + (g.points ?? 0), 0),
      no_level: span.length > 0 && span.every((g) => g.points === null),
      rank: null,
    };
  });
  const placed = (r: LigaRow) => r.games >= minGames && !r.no_level;
  rows.sort((a, b) => Number(placed(b)) - Number(placed(a)) || (placed(a) ? b.points - a.points : 0) || b.games - a.games || a.name.localeCompare(b.name));
  // Equal points share a place (1, 1, 3).
  rows.forEach((r, i) => {
    if (placed(r)) r.rank = i > 0 && rows[i - 1].points === r.points ? rows[i - 1].rank : i + 1;
  });
  return rows;
}
