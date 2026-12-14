// Liga-Punkte: whole points per league game, summed per week and per season.
//
// A win brings WIN_MIN to LIGA_K points: LIGA_K × (1 − expected), so 10 against
// an equal opponent, more against a stronger one. A draw brings half, a loss
// nothing: playing never costs points. Only the WEEK_BEST best games of a week
// count, so more games only improve a week, and a game against another league
// member counts double. The expectation comes from the player's own level: the
// results performance (see strength.ts) of their league games in the LEVEL_DAYS
// before the week of the game began, or their rating in the game while they
// have no level yet. A finished week never changes afterwards.
//
// The rules are the same for everyone and ignore personal settings (two people
// with the same games and league see the same table): games with a clock against
// humans, standard chess, no Bullet and no Daily (a correspondence game runs
// for weeks, so it cannot race in one). Weeks run Monday to Sunday and seasons are
// calendar months, both in the device's local time.

import { platformGameKey } from "../gameKey";
import { isBotGame } from "../metrics/bots";
import { filterGames } from "../metrics/filters";
import { outcomeFor, type RawGame } from "../metrics/models";
import { parseFinishedAt } from "../metrics/played";
import { hasRatingPool } from "../metrics/speed";

import { toLichessBlitz } from "../profile/fide";
import { expected, MIN_RATED_GAMES, performanceMle, speedOf } from "./strength";

/** Most points a win brings; a win against an equal opponent brings half of it. */
export const LIGA_K = 20;
/** Fewest points a win brings, however weak the opponent. */
export const WIN_MIN = 4;
/** Games of a week that count: the best ones by points. */
export const WEEK_BEST = 10;
/** A game against another league member counts this many times. */
export const DUEL_FACTOR = 2;
/** Days before a week's start that set the player's level for that week. */
export const LEVEL_DAYS = 90;
/** Wins in a row before the ticker tells of a streak. */
export const STREAK_MIN = 3;

const DAY_S = 86400;
/** The header the Chess.com import adds to unrated games (api/import.ts). */
const UNRATED = /\[Rated "false"\]/;

export interface LigaGame {
  id: string;
  /** When the game ended (seconds). */
  at: number;
  score: 0 | 0.5 | 1;
  /** Opponent's username. */
  opponent: string;
  /** Opponent's rating as the platform shows it. */
  opp_rating: number;
  /** Chance the player's level (or, without one, their rating in the game) gave them. */
  expected: number;
  /** Liga-Punkte of this game. */
  points: number;
  /** Against another league member: the points are doubled. */
  duel: boolean;
  /** Among the WEEK_BEST best games of its week: only these enter the tables. */
  counts: boolean;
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
  /** Sum of the counting games' points. */
  points: number;
  /** Place among the players who played, null without a game. */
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

/** Every league game of one player, oldest first, each with its points. `friends`: the other members' usernames in lower case. */
export function ligaGames(games: RawGame[], usernames: string[], friends: ReadonlySet<string> = new Set()): LigaGame[] {
  const rows: (LigaGame & { opp: number; own: number | null })[] = [];
  // The same platform game can be stored twice (imported once by each player, or synced from another device): it counts once.
  const seen = new Set<string>();
  for (const [g, color] of filterGames(games, usernames)) {
    const outcome = outcomeFor(g.result, color);
    const at = parseFinishedAt(g);
    const rating = Number(color === "white" ? g.black_elo : g.white_elo);
    const mine = Number(color === "white" ? g.white_elo : g.black_elo);
    const speed = speedOf(g);
    const source = String(g.source || "file").toLowerCase();
    const opponent = String((color === "white" ? g.black : g.white) ?? "");
    // Lichess names casual games in the event; the Chess.com import marks them with a Rated "false" header
    // (games imported before that mark came in still count).
    if (!outcome || at === null || !(rating > 0) || isBotGame(g, color) || /casual/i.test(String(g.event ?? "")) || UNRATED.test(String(g.pgn ?? ""))) continue;
    if (!hasRatingPool(speed) || /bullet|chess960|other|daily/i.test(speed)) continue;
    const key = platformGameKey({ source: String(g.source ?? ""), pgn: String(g.pgn ?? "") }) ?? String(g.id ?? "");
    if (key && seen.has(key)) continue;
    seen.add(key);
    rows.push({
      id: String(g.id ?? ""),
      at,
      score: outcome === "win" ? 1 : outcome === "draw" ? 0.5 : 0,
      opponent,
      opp_rating: rating,
      opp: toLichessBlitz(rating, source, speed),
      own: mine > 0 ? toLichessBlitz(mine, source, speed) : null,
      expected: 0.5,
      points: 0,
      duel: friends.has(opponent.toLowerCase()),
      counts: false,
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
    r.expected = level !== null ? expected(level, r.opp) : r.own !== null ? expected(r.own, r.opp) : 0.5;
    const win = Math.min(LIGA_K, Math.max(WIN_MIN, Math.round(LIGA_K * (1 - r.expected))));
    r.points = (r.score === 1 ? win : r.score === 0.5 ? Math.round(win / 2) : 0) * (r.duel ? DUEL_FACTOR : 1);
  });
  // The best games of each week count; among equal points the earlier game (the sort is stable).
  const weeks = new Map<number, typeof rows>();
  for (const r of rows) weeks.set(weekStartOf(r.at), [...(weeks.get(weekStartOf(r.at)) ?? []), r]);
  for (const list of weeks.values()) for (const r of [...list].sort((a, b) => b.points - a.points).slice(0, WEEK_BEST)) r.counts = r.points > 0;
  return rows.map(({ opp: _opp, own: _own, ...r }) => r);
}

export const ligaPlayers = (members: LigaMember[], games: RawGame[]): LigaPlayer[] =>
  members.map((m) => ({ ...m, games: ligaGames(games, m.usernames, new Set(members.filter((x) => x !== m).flatMap((x) => x.usernames.map((u) => u.toLowerCase())))) }));

/** The table of the span [from, to) in seconds: everyone who played is placed by points. */
export function ligaTable(players: LigaPlayer[], from: number, to: number): LigaRow[] {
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
      points: span.reduce((s, g) => s + (g.counts ? g.points : 0), 0),
      rank: null,
    };
  });
  const placed = (r: LigaRow) => r.games > 0;
  rows.sort((a, b) => Number(placed(b)) - Number(placed(a)) || (placed(a) ? b.points - a.points : 0) || b.games - a.games || a.name.localeCompare(b.name));
  // Equal points share a place (1, 1, 3).
  rows.forEach((r, i) => {
    if (placed(r)) r.rank = i > 0 && rows[i - 1].points === r.points ? rows[i - 1].rank : i + 1;
  });
  return rows;
}

/**
 * The user's neighbours in a table: the closest player with more points, the
 * closest with fewer, and those level on points. Rows that share a place are
 * listed in no meaningful order, so "ahead" goes by points, not by position.
 */
export function neighbours(rows: LigaRow[]): { mine: LigaRow | undefined; above: LigaRow | undefined; below: LigaRow | undefined; level: LigaRow[] } {
  const placed = rows.filter((r) => r.rank !== null);
  const mine = placed.find((r) => r.is_me);
  if (!mine) return { mine, above: undefined, below: undefined, level: [] };
  return {
    mine,
    above: placed.filter((r) => r.points > mine.points).at(-1),
    below: placed.find((r) => r.points < mine.points),
    level: placed.filter((r) => r !== mine && r.points === mine.points),
  };
}

/** Who is ahead of the user now and was not in `before` (the ids ahead at the last look): they passed the user. */
export function passedBy(rows: LigaRow[], before: readonly string[]): LigaRow[] {
  const mine = rows.find((r) => r.is_me);
  if (!mine || mine.rank === null) return [];
  return rows.filter((r) => r.rank !== null && r.points > mine.points && !before.includes(r.id));
}

/** The ids ahead of the user in a table: what passedBy compares against next time. */
export const aheadOf = (rows: LigaRow[]): string[] => {
  const mine = rows.find((r) => r.is_me);
  return mine && mine.rank !== null ? rows.filter((r) => r.rank !== null && r.points > mine.points).map((r) => r.id) : [];
};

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
export function ligaTicker(players: LigaPlayer[], from: number, to: number): TickerEvent[] {
  const owner = new Map<string, string>();
  for (const p of players) for (const u of p.usernames) owner.set(u.toLowerCase(), p.id);
  const state = new Map(players.map((p) => [p.id, { points: 0, games: 0 }]));
  const placed = (id: string) => state.get(id)!.games > 0;
  const events: TickerEvent[] = [];
  const plays = players.flatMap((p) => p.games.filter((g) => g.at >= from && g.at < to).map((g) => ({ p, g }))).sort((a, b) => a.g.at - b.g.at);
  for (const { p, g } of plays) {
    const s = state.get(p.id)!;
    const before = s.points;
    const was = placed(p.id);
    s.games++;
    s.points += g.counts ? g.points : 0;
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
    } else if (!was) event("placed");
    else if (g.score === 1 && g.expected <= UPSET_EXPECTED) event("upset");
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
  const rows = ligaTable(players, start - RIVAL_DAYS * DAY_S, start);
  const i = rows.findIndex((r) => r.is_me);
  const row = i < 0 ? undefined : (rows[i - 1] ?? rows[i + 1]);
  return (row && players.find((p) => p.id === row.id)) ?? null;
}

export interface WeekDuels {
  /** The running week: both players' rows of a table of two. */
  mine: LigaRow;
  theirs: LigaRow;
  /** Finished weeks (of the last DUEL_WEEKS) in which both played: who took more points. */
  wins: number;
  draws: number;
  losses: number;
  /** Such weeks won in a row up to the last one (negative: lost in a row). */
  streak: number;
}

/** The week duels between `a` (counted as "mine") and `b`. */
export function weekDuels(a: LigaPlayer, b: LigaPlayer, now: number): WeekDuels {
  const week = (from: number) => {
    const rows = ligaTable([a, b], from, weekEndOf(from));
    return { mine: rows.find((r) => r.id === a.id)!, theirs: rows.find((r) => r.id === b.id)! };
  };
  let from = weekStartOf(now);
  const out: WeekDuels = { ...week(from), wins: 0, draws: 0, losses: 0, streak: 0 };
  let run = true;
  for (let k = 0; k < DUEL_WEEKS; k++) {
    // The day before a Monday lies in the week before, whatever the clocks did.
    from = weekStartOf(from - DAY_S);
    const w = week(from);
    if (w.mine.rank === null || w.theirs.rank === null) continue;
    const sign = Math.sign(w.mine.points - w.theirs.points);
    if (sign > 0) out.wins++;
    else if (sign < 0) out.losses++;
    else out.draws++;
    // The streak runs back from the last duel while the same player keeps winning.
    run &&= sign !== 0 && (out.streak === 0 || Math.sign(out.streak) === sign);
    if (run) out.streak += sign;
  }
  return out;
}

// ---------- week goals ----------

/** Liga-Punkte the "points" goal and games the "games" goal ask for in one week. */
export const GOAL_POINTS = 60;
export const GOAL_GAMES = 5;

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
    const rows = ligaTable([me, rival], from, to);
    const mine = rows.find((r) => r.id === me.id)!;
    const lead = mine.points - rows.find((r) => r.id === rival.id)!.points;
    goals.push({ kind: "rival", other: rival.id, have: lead, need: 0, done: mine.rank !== null && lead > 0 });
  }
  goals.push({ kind: "games", other: null, have: games.length, need: GOAL_GAMES, done: games.length >= GOAL_GAMES });
  const skill = SKILLS[weekNumber(at) % SKILLS.length];
  let run = 0;
  let best = 0;
  for (const g of games) {
    run = g.score === 1 ? run + 1 : 0;
    best = Math.max(best, run);
  }
  const have = skill === "upset" ? games.filter((g) => g.score === 1 && g.expected < 0.5).length : skill === "streak" ? best : games.reduce((s, g) => s + (g.counts ? g.points : 0), 0);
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

// ---------- rewards and news ----------

/** Finished weeks the medal cabinet looks back. */
export const MEDAL_WEEKS = 26;

export interface Medals {
  gold: number;
  silver: number;
  bronze: number;
}

/**
 * Gold, silver and bronze for places 1 to 3 of each finished week in which
 * at least two members scored, and who won the last week (they wear the crown).
 */
export function ligaMedals(players: LigaPlayer[], now: number): { medals: Map<string, Medals>; crown: string[] } {
  const medals = new Map(players.map((p) => [p.id, { gold: 0, silver: 0, bronze: 0 }]));
  let crown: string[] = [];
  let from = weekStartOf(now);
  // shortcut: half a year of weeks, enough for a cabinet among friends; lift MEDAL_WEEKS if older medals matter.
  for (let k = 0; k < MEDAL_WEEKS; k++) {
    from = weekStartOf(from - DAY_S);
    const scored = ligaTable(players, from, weekEndOf(from)).filter((r) => r.points > 0);
    if (scored.length < 2) continue;
    for (const r of scored) {
      const m = medals.get(r.id)!;
      if (r.rank === 1) m.gold++;
      else if (r.rank === 2) m.silver++;
      else if (r.rank === 3) m.bronze++;
    }
    if (k === 0) crown = scored.filter((r) => r.rank === 1).map((r) => r.id);
  }
  return { medals, crown };
}

/** Weeks in a row with a league game, up to the week of `now` (which counts once it has one). */
export function playStreak(p: LigaPlayer, now: number): number {
  const weeks = new Set(p.games.map((g) => weekStartOf(g.at)));
  let from = weekStartOf(now);
  let n = weeks.has(from) ? 1 : 0;
  while (weeks.has((from = weekStartOf(from - DAY_S)))) n++;
  return n;
}

export interface VisitNews {
  id: string;
  /** Games and points of this week that came after the last visit. */
  games: number;
  points: number;
  /** Place at the last visit (null: not in the table then) and now. */
  before: number | null;
  rank: number | null;
}

/** What happened in the week of `now` since the visit at `since`: the members who played, most points first. */
export function sinceVisit(players: LigaPlayer[], since: number, now: number): VisitNews[] {
  const from = weekStartOf(now);
  const then = new Map(ligaTable(players, from, Math.max(since, from)).map((r) => [r.id, r]));
  return ligaTable(players, from, weekEndOf(now))
    .map((r) => ({ id: r.id, games: r.games - then.get(r.id)!.games, points: r.points - then.get(r.id)!.points, before: then.get(r.id)!.rank, rank: r.rank }))
    .filter((x) => x.games > 0)
    .sort((a, b) => b.points - a.points);
}

/** Points a win against an equal opponent would add to the player's week of `now`. */
export function winGain(p: LigaPlayer, now: number): number {
  const from = weekStartOf(now);
  const counted = p.games.filter((g) => g.at >= from && g.counts).map((g) => g.points);
  return counted.length < WEEK_BEST ? LIGA_K / 2 : Math.max(0, LIGA_K / 2 - Math.min(...counted));
}

/** Each member's points of the week from `from`, summed up day by day (Monday first). */
export function weekCurve(players: LigaPlayer[], from: number): { id: string; days: number[] }[] {
  const to = weekEndOf(from);
  return players.map((p) => {
    const days = Array<number>(7).fill(0);
    for (const g of p.games) if (g.at >= from && g.at < to && g.counts) days[Math.min(6, Math.floor((g.at - from) / DAY_S))] += g.points;
    for (let i = 1; i < 7; i++) days[i] += days[i - 1];
    return { id: p.id, days };
  });
}

/** The league games `a` played against `b`: wins, draws and losses of `a`. */
export function directRecord(a: LigaPlayer, b: LigaPlayer): { wins: number; draws: number; losses: number } {
  const names = new Set(b.usernames.map((u) => u.toLowerCase()));
  const games = a.games.filter((g) => names.has(g.opponent.toLowerCase()));
  return { wins: games.filter((g) => g.score === 1).length, draws: games.filter((g) => g.score === 0.5).length, losses: games.filter((g) => g.score === 0).length };
}
