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
/** Wins in a row before the ticker tells of a streak. */
export const STREAK_MIN = 3;

const DAY_S = 86400;

export interface LigaGame {
  id: string;
  /** When the game ended (seconds). */
  at: number;
  score: 0 | 0.5 | 1;
  /** Opponent's username. */
  opponent: string;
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

/** A member with their league games, worked out once for every table and the ticker. */
export interface LigaPlayer extends LigaMember {
  games: LigaGame[];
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

/** ISO week number (the week belongs to the year its Thursday lies in). */
export function weekNumber(at: number): number {
  const mon = new Date(weekStartOf(at) * 1000);
  const year = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 3).getFullYear();
  // Week 1 holds 4 January; rounding swallows the hour a clock change adds or takes.
  return 1 + Math.round((mon.getTime() / 1000 - weekStartOf(new Date(year, 0, 4).getTime() / 1000)) / (7 * DAY_S));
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
      opponent: String((color === "white" ? g.black : g.white) ?? ""),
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

export const ligaPlayers = (members: LigaMember[], games: RawGame[]): LigaPlayer[] => members.map((m) => ({ ...m, games: ligaGames(games, m.usernames) }));

/**
 * The table of the span [from, to) in seconds: players with at least
 * `minGames` are placed by points, the others follow by games played.
 */
export function ligaTable(players: LigaPlayer[], from: number, to: number, minGames: number): LigaRow[] {
  const rows = players.map((m): LigaRow => {
    const span = m.games.filter((g) => g.at >= from && g.at < to);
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

// ---------- ticker ----------

/** A win counts as an upset when the player's level gave them at most this chance. */
export const UPSET_EXPECTED = 0.35;

export type TickerKind = "overtake" | "duel" | "placed" | "upset" | "streak";

export interface TickerEvent {
  kind: TickerKind;
  /** The member the event is about. */
  who: string;
  /** overtake: the member passed; duel: the league member on the other side. */
  other: string | null;
  /** streak: wins in a row. */
  n: number;
  /** The game that caused it (the latest one of a streak). */
  game: LigaGame;
}

/**
 * What happened in the span [from, to), newest first: the span's games are
 * replayed in order and each game tells at most one thing (passing a placed
 * player beats a game among members, which beats reaching the table, which
 * beats an upset). A running win streak is added once per player.
 */
export function ligaTicker(players: LigaPlayer[], from: number, to: number, minGames: number): TickerEvent[] {
  const owner = new Map<string, string>();
  for (const p of players) for (const u of p.usernames) owner.set(u.toLowerCase(), p.id);
  const state = new Map(players.map((p) => [p.id, { points: 0, games: 0 }]));
  const placed = (id: string) => state.get(id)!.games >= minGames;
  const events: TickerEvent[] = [];
  const plays = players.flatMap((p) => p.games.filter((g) => g.at >= from && g.at < to).map((g) => ({ p, g }))).sort((a, b) => a.g.at - b.g.at);
  for (const { p, g } of plays) {
    const s = state.get(p.id)!;
    const before = s.points;
    const was = placed(p.id);
    s.games++;
    s.points += g.points ?? 0;
    const event = (kind: TickerKind, other: string | null = null) => events.push({ kind, who: p.id, other, n: 0, game: g });
    const rival = owner.get(g.opponent.toLowerCase()) ?? null;
    // The best placed player this game carried `p` past.
    const passed = was
      ? players
          .filter((x) => x.id !== p.id && placed(x.id) && before <= state.get(x.id)!.points && s.points > state.get(x.id)!.points)
          .sort((a, b) => state.get(b.id)!.points - state.get(a.id)!.points)[0]
      : undefined;
    if (passed) event("overtake", passed.id);
    // A game among members is in both players' lists: told once, by the winner (a draw by the first id).
    else if (rival && rival !== p.id) {
      if (g.score === 1 || (g.score === 0.5 && p.id < rival)) event("duel", rival);
    } else if (!was && placed(p.id) && g.points !== null) event("placed");
    else if (g.score === 1 && g.expected !== null && g.expected <= UPSET_EXPECTED) event("upset");
  }
  for (const p of players) {
    const last = p.games.at(-1);
    if (!last || last.at < from || last.at >= to) continue;
    let n = 0;
    while (n < p.games.length && p.games.at(-1 - n)!.score === 1) n++;
    if (n >= STREAK_MIN) events.push({ kind: "streak", who: p.id, other: null, n, game: last });
  }
  // Newest first; the streak follows the event of its own last game.
  return events.map((e, i) => ({ e, i })).sort((a, b) => b.e.game.at - a.e.game.at || a.i - b.i).map((x) => x.e);
}

// ---------- week duels ----------

/** Days before a week whose table pairs the rivals, and weeks a duel record looks back. */
export const RIVAL_DAYS = 30;
export const DUEL_WEEKS = 12;

/**
 * The user's rival for the week of `now`: the neighbour (the player ahead,
 * for the leader the one behind) in the table of the RIVAL_DAYS before the
 * week began, so the pairing holds from Monday to Sunday.
 */
export function weekRival(players: LigaPlayer[], now: number): LigaPlayer | null {
  const start = weekStartOf(now);
  const rows = ligaTable(players, start - RIVAL_DAYS * DAY_S, start, SEASON_MIN_GAMES);
  const i = rows.findIndex((r) => r.is_me);
  const row = i < 0 ? undefined : (rows[i - 1] ?? rows[i + 1]);
  return (row && players.find((p) => p.id === row.id)) ?? null;
}

export interface WeekDuels {
  /** The running week: both players' rows of a table of two. */
  mine: LigaRow;
  theirs: LigaRow;
  /** Finished weeks (of the last DUEL_WEEKS) in which both had enough games: who took more points. */
  wins: number;
  draws: number;
  losses: number;
}

/** The week duels between `a` (counted as "mine") and `b`. */
export function weekDuels(a: LigaPlayer, b: LigaPlayer, now: number): WeekDuels {
  const week = (from: number) => {
    const rows = ligaTable([a, b], from, weekEndOf(from), WEEK_MIN_GAMES);
    return { mine: rows.find((r) => r.id === a.id)!, theirs: rows.find((r) => r.id === b.id)! };
  };
  let from = weekStartOf(now);
  const out: WeekDuels = { ...week(from), wins: 0, draws: 0, losses: 0 };
  for (let k = 0; k < DUEL_WEEKS; k++) {
    // The day before a Monday lies in the week before, whatever the clocks did.
    from = weekStartOf(from - DAY_S);
    const w = week(from);
    if (w.mine.rank === null || w.theirs.rank === null) continue;
    if (w.mine.points > w.theirs.points) out.wins++;
    else if (w.mine.points < w.theirs.points) out.losses++;
    else out.draws++;
  }
  return out;
}

// ---------- week goals ----------

/** Liga-Punkte the "points" goal asks for in one week. */
export const GOAL_POINTS = 20;

export type SkillGoal = "upset" | "streak" | "points";
const SKILLS: SkillGoal[] = ["upset", "streak", "points"];

export interface WeekGoal {
  kind: "rival" | "games" | SkillGoal;
  /** rival: the rival's id. */
  other: string | null;
  /** Progress towards `need`: games, wins against stronger players, wins in a row, points; rival: the lead in points (negative while behind). */
  have: number;
  need: number;
  done: boolean;
}

/**
 * The user's goals for the week of `at`: finish ahead of the rival, play
 * enough games for the table, and one feat that changes with the week.
 * Read from the games alone, so a past week can be judged at any time.
 */
export function weekGoals(players: LigaPlayer[], at: number): WeekGoal[] {
  const me = players.find((p) => p.is_me);
  if (!me) return [];
  const from = weekStartOf(at);
  const to = weekEndOf(at);
  const games = me.games.filter((g) => g.at >= from && g.at < to);
  const goals: WeekGoal[] = [];
  const rival = weekRival(players, at);
  if (rival) {
    const rows = ligaTable([me, rival], from, to, WEEK_MIN_GAMES);
    const mine = rows.find((r) => r.id === me.id)!;
    const lead = mine.points - rows.find((r) => r.id === rival.id)!.points;
    goals.push({ kind: "rival", other: rival.id, have: lead, need: 0, done: mine.rank !== null && lead > 0 });
  }
  goals.push({ kind: "games", other: null, have: games.length, need: WEEK_MIN_GAMES, done: games.length >= WEEK_MIN_GAMES });
  const skill = SKILLS[weekNumber(at) % SKILLS.length];
  let run = 0;
  let best = 0;
  for (const g of games) {
    run = g.score === 1 ? run + 1 : 0;
    best = Math.max(best, run);
  }
  const have = skill === "upset" ? games.filter((g) => g.score === 1 && g.expected !== null && g.expected < 0.5).length : skill === "streak" ? best : games.reduce((s, g) => s + (g.points ?? 0), 0);
  const need = skill === "upset" ? 1 : skill === "streak" ? STREAK_MIN : GOAL_POINTS;
  goals.push({ kind: skill, other: null, have, need, done: have >= need });
  return goals;
}

/** Weeks in a row, before the week of `at`, in which all three goals were met. */
export function perfectWeeks(players: LigaPlayer[], at: number): number {
  let n = 0;
  let from = weekStartOf(at);
  // shortcut: looks back one year at most, enough for a streak badge; lift it if longer streaks matter.
  for (; n < 52; n++) {
    from = weekStartOf(from - DAY_S);
    const goals = weekGoals(players, from);
    if (goals.length < 3 || !goals.every((g) => g.done)) break;
  }
  return n;
}
