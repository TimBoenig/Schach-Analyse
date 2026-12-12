// The player report ("Spielerbericht"): a period of the player's chess told as
// a short story of full-screen slides, Lucena speaking one line on each. Every
// slide is built from the profile of that period and from the games
// themselves; a slide without enough data is left out instead of padded, and
// every "better / worse" sentence passes the tests of evidence.ts, like
// everywhere else on the site.

import { dateWindow, extractGameTimestamp, filterGames } from "../metrics/filters";
import { GameRecord, type RawGame } from "../metrics/models";
import type { ErrorMotif } from "./errorMotifs";
import { MIN_ANALYZED, MIN_ERRORS, MIN_GROUP_GAMES, meansDiffer, ratesDiffer, scoresDiffer } from "./evidence";
import { findLookalike, type Lookalike, type OpeningUse } from "./lookalike";
import type { Insight, PlayerProfile, StyleAxis } from "./models";
import type { MoveHighlight, TallyGame } from "./moves";
import { openingMain } from "./openings";
import { dec, locale, t } from "../../i18n";

/** Lucena's mood on a slide (same names as the orb's moods). */
export type Mood = "happy" | "think" | "wow" | "sad";

export type WrappedPeriodKey = "90" | "180" | "365" | "year" | "all";

export interface WrappedPeriod {
  key: WrappedPeriodKey;
  /** Date filter of metrics/filters.ts. */
  date: string;
  /** Shown big on the first and last slide: "Letzte 6 Monate", "2026", "Alle Partien". */
  title: string;
  /** Short name for the period chips: "6 Monate", "2026", "Alle". */
  chip: string;
}

/** Games before a report is worth making: below this it would be a list of zeros. */
export const WRAPPED_MIN_GAMES = MIN_GROUP_GAMES;

/** Half a year: long enough for style and patterns to settle, short enough to be about the player of today. */
export const WRAPPED_DEFAULT: WrappedPeriodKey = "180";

export function wrappedPeriods(now = new Date()): WrappedPeriod[] {
  const year = String(now.getFullYear());
  return [
    { key: "90", date: "Last 90 Days", title: t("Letzte 3 Monate"), chip: t("3 Monate") },
    { key: "180", date: "Last 180 Days", title: t("Letzte 6 Monate"), chip: t("6 Monate") },
    { key: "365", date: "Last 365 Days", title: t("Letzte 12 Monate"), chip: t("12 Monate") },
    { key: "year", date: "This Year", title: year, chip: year },
    { key: "all", date: "All Time", title: t("Alle Partien"), chip: t("Alle") },
  ];
}

/** The period for a key; unknown keys (older links) get the default. */
export function wrappedPeriod(key: string | null | undefined, now = new Date()): WrappedPeriod {
  const all = wrappedPeriods(now);
  return all.find((p) => p.key === key) ?? (all.find((p) => p.key === WRAPPED_DEFAULT) as WrappedPeriod);
}

/** Own games per period, from the games' timestamps (epoch seconds; null = undated, only "all" counts it). */
export function wrappedCounts(times: (number | null)[], now = new Date()): Record<WrappedPeriodKey, number> {
  const out = {} as Record<WrappedPeriodKey, number>;
  for (const p of wrappedPeriods(now)) {
    const w = dateWindow(p.date, now.getTime() / 1000);
    out[p.key] = w?.start == null ? times.length : times.filter((tk) => tk !== null && tk >= (w.start as number)).length;
  }
  return out;
}

/**
 * When a period holds too few games: the shortest period that has enough,
 * longer ones first (they contain the chosen one), then any. Null when even
 * all games are too few.
 */
export function widerPeriod(key: WrappedPeriodKey, counts: Record<WrappedPeriodKey, number>, now = new Date()): WrappedPeriod | null {
  const ok = wrappedPeriods(now).filter((p) => p.key !== key && counts[p.key] >= WRAPPED_MIN_GAMES);
  if (!ok.length) return null;
  const wider = ok.filter((p) => counts[p.key] > counts[key]).sort((a, b) => counts[a.key] - counts[b.key]);
  return wider[0] ?? ok[0];
}

// ---------- the games, reduced to what the report tells ----------

export interface ReportGame {
  id: string;
  ts: number | null;
  score: 0 | 0.5 | 1 | null;
  color: "white" | "black";
  opponent: string;
  own: number;
  opp: number;
  speed: string;
  accuracy: number | null;
  /** Own moves in the game. */
  moves: number;
  opening: string;
  firstMove: string | null;
  /** Platform of the game ("chesscom", "lichess", "file"): only chess.com accounts have pictures. */
  source: string;
  /** The player's own name in this game, as the platform spells it. */
  me: string;
}

const num = (s: unknown): number => {
  const v = parseInt(String(s ?? ""), 10);
  return Number.isFinite(v) && v > 0 ? v : 0;
};

/** First move of a game from its PGN movetext ("1. e4 e5" → "e4"). */
export function firstMoveOf(pgn: string): string | null {
  const body = pgn.replace(/\[[^\]]*\]/g, " ").replace(/\{[^}]*\}/g, " ");
  for (const raw of body.split(/\s+/)) {
    // "1." and "1.e4" both occur; the move number is not part of the move.
    const tok = raw.replace(/^\d+\.+/, "");
    if (/^(O-O(-O)?|[KQRBN][a-h1-8x]*[a-h][1-8]|[a-h](x[a-h])?[1-8](=[QRBN])?)[+#]?[?!]*$/.test(tok)) return tok.replace(/[+#?!]+$/, "");
    if (tok && !/^\d/.test(tok)) return null;
  }
  return null;
}

/** The stored move list; the desktop database keeps it as a JSON string. */
function movesOf(raw: unknown): { san?: string }[] {
  if (Array.isArray(raw)) return raw;
  if (typeof raw !== "string" || !raw) return [];
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export function reportGames(rows: RawGame[], usernames: string[], format = "All Formats", date = "All Time"): ReportGame[] {
  const out: ReportGame[] = [];
  for (const [g, color] of filterGames(rows, usernames, "All Colors", format, "All Sources", date)) {
    try {
      const rec = GameRecord.fromDict(g, color);
      const moves = movesOf(g.moves_json);
      const plies = moves.length || (g.pgn ?? "").replace(/\[[^\]]*\]/g, "").split(/\s+/).filter((x: string) => /^[KQRBNOa-h]/.test(x)).length;
      out.push({
        id: String(g.id ?? ""),
        ts: extractGameTimestamp(g),
        score: rec.is_win ? 1 : rec.is_draw ? 0.5 : rec.is_loss ? 0 : null,
        color,
        opponent: rec.opp_name || "?",
        own: num(color === "white" ? g.white_elo : g.black_elo),
        opp: rec.opp_elo,
        speed: rec.speed,
        accuracy: rec.game_acc > 0 ? rec.game_acc : null,
        moves: color === "white" ? Math.ceil(plies / 2) : Math.floor(plies / 2),
        opening: rec.opening,
        firstMove: color === "white" ? (moves[0]?.san as string | undefined) || firstMoveOf(g.pgn ?? "") : null,
        source: String(g.source ?? ""),
        me: String((color === "white" ? g.white : g.black) ?? ""),
      });
    } catch {
      // One broken game must not break the report.
    }
  }
  return out.sort((a, b) => (a.ts ?? 0) - (b.ts ?? 0));
}

// ---------- slides ----------

interface Base {
  id: string;
  mood: Mood;
  /** Lucena's line on this slide. */
  say: string;
}

export interface IntroSlide extends Base {
  kind: "intro";
  title: string;
  games: number;
  analyzed: number;
}

export interface VolumeSlide extends Base {
  kind: "volume";
  games: number;
  moves: number;
  activeDays: number;
  busiest: { day: string; games: number } | null;
  dayStreak: number;
  daypart: { label: string; share: number } | null;
  weekday: { label: string; games: number } | null;
  /** Games per calendar month, oldest first, at most the last 12; empty with fewer than two months. */
  months: { key: string; label: string; games: number }[];
}

export interface ResultsSlide extends Base {
  kind: "results";
  wins: number;
  draws: number;
  losses: number;
  scorePct: number;
  streak: { length: number; from: string; to: string } | null;
  /** Score with each colour; `better` only when the gap passes the test. */
  colors: { white: number | null; black: number | null; better: "white" | "black" | null };
  /** Score per time control (at least 3 finished games each), most played first; empty with fewer than two. */
  speeds: { speed: string; games: number; scorePct: number }[];
}

export interface RecordsSlide extends Base {
  kind: "records";
  /** Average own moves per game. */
  avgMoves: number;
  quickestWin: { moves: number; opponent: string; day: string } | null;
  longest: { moves: number; opponent: string; day: string; score: number | null } | null;
  /** Wins against a higher-rated opponent, from the ratings of the same game. */
  winsUp: number;
}

export interface RatingSlide extends Base {
  kind: "rating";
  pool: string;
  start: number;
  current: number;
  peak: number;
  peakDay: string;
  low: number;
  /** Evenly thinned rating points, oldest first (for the line). */
  line: number[];
}

export interface AccuracySlide extends Base {
  kind: "accuracy";
  avg: number;
  /** Opponents' average in the same games (null below the reference sample). */
  opponents: number | null;
  best: { accuracy: number; opponent: string; day: string; score: number | null; id: string } | null;
  cleanPct: number;
  blunderFreeRun: number;
  /** First and second half of the period, only when the gap is real. */
  trend: { from: number; to: number } | null;
  /** Blunders per 100 moves, first vs second half, only when the gap is real. */
  blunderTrend: { from: number; to: number } | null;
}

export interface StyleSlide extends Base {
  kind: "style";
  label: string;
  description: string;
  axes: StyleAxis[];
  subtitle: string | null;
  certainty: "clear" | "tendency" | "balanced" | null;
  /** The numbers behind the type, at most three. */
  reasons: string[];
  games: number;
}

export interface PointItem {
  key: string;
  title: string;
  text: string;
  /** Skill score 0..100 and what is typical, when the point is a skill. */
  score: number | null;
  typical: number | null;
  /** That part of the game as Elo, when it is reliable. */
  elo: number | null;
}

export interface PointsSlide extends Base {
  kind: "strengths" | "weaknesses";
  items: PointItem[];
}

export interface OpeningPick {
  name: string;
  games: number;
  scorePct: number | null;
}

export interface OpeningsSlide extends Base {
  kind: "openings";
  first: { san: string; share: number; games: number } | null;
  white: OpeningPick | null;
  black: OpeningPick | null;
  best: (OpeningPick & { color: string }) | null;
  worst: (OpeningPick & { color: string }) | null;
  distinct: number;
}

export interface ErrorsSlide extends Base {
  kind: "errors";
  errors: number;
  games: number;
  top: ErrorMotif | null;
  rows: { key: ErrorMotif; count: number; share: number }[];
  /** -1 = the top pattern got rarer in the second half, 1 = more often, 0 = no clear change. */
  trend: -1 | 0 | 1;
  /** -1 = rarer than the opponents of the same games, 1 = more often. */
  vsOpp: -1 | 0 | 1;
}

export interface ShineSlide extends Base {
  kind: "shine";
  brilliant: number;
  great: number;
  move: MoveHighlight | null;
  game: TallyGame | null;
  blunderFree: number;
}

export interface CoupsSlide extends Base {
  kind: "upsets";
  upset: { opponent: string; rating: number; gap: number; day: string; id: string; source: string } | null;
  comebacks: number;
  saves: number;
  rival: { name: string; games: number; wins: number; draws: number; losses: number; source: string } | null;
}

export interface TwinSlide extends Base {
  kind: "twin";
  match: Lookalike;
}

export interface OutroSlide extends Base {
  kind: "outro";
  title: string;
  games: number;
  scorePct: number;
  accuracy: number | null;
  rating: { current: number; change: number } | null;
  style: string | null;
  /** The finer reading of the type, e.g. "mit langem Atem". */
  styleSub: string | null;
  twin: string | null;
  /** Legend id of the twin, for the portrait. */
  twinId: string | null;
  brilliant: number;
  strength: string | null;
  top: ErrorMotif | null;
}

export type WrappedSlide =
  | IntroSlide
  | VolumeSlide
  | ResultsSlide
  | RecordsSlide
  | RatingSlide
  | AccuracySlide
  | StyleSlide
  | PointsSlide
  | OpeningsSlide
  | ErrorsSlide
  | ShineSlide
  | CoupsSlide
  | TwinSlide
  | OutroSlide;

export interface WrappedReport {
  period: WrappedPeriod;
  slides: WrappedSlide[];
  /** The player's chess.com account with the most games in the period: its picture stands for the player. */
  account: { source: string; username: string } | null;
}

/** The account the report pictures the player with: the chess.com name played most in these games. */
export function reportAccount(games: ReportGame[]): { source: string; username: string } | null {
  const counts = new Map<string, number>();
  for (const g of games) if (g.source === "chesscom" && g.me) counts.set(g.me, (counts.get(g.me) ?? 0) + 1);
  const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  return best ? { source: "chesscom", username: best[0] } : null;
}

// ---------- helpers ----------

const de = (v: number, digits = 1) => v.toFixed(digits).replace(".", dec());
const sum = (xs: number[]) => xs.reduce((s, v) => s + v, 0);
const mean = (xs: number[]) => (xs.length ? sum(xs) / xs.length : 0);
const pad2 = (n: number) => String(n).padStart(2, "0");

function dayKey(ts: number): string {
  const d = new Date(ts * 1000);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** "14. März" / "March 14" for a day key; with the year when it is not the current one. */
export function dayLabel(key: string, now = new Date()): string {
  const [y, m, d] = key.split("-").map(Number);
  if (!y || !m || !d) return key;
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString(locale(), y === now.getFullYear() ? { day: "numeric", month: "long" } : { day: "numeric", month: "long", year: "numeric" });
}

function tsDay(ts: number | null): string {
  return ts ? dayKey(ts) : "";
}

const DAYPARTS: { label: string; test: (h: number) => boolean }[] = [
  { label: t("morgens"), test: (h) => h >= 5 && h < 11 },
  { label: t("mittags"), test: (h) => h >= 11 && h < 17 },
  { label: t("abends"), test: (h) => h >= 17 && h < 22 },
  { label: t("nachts"), test: (h) => h >= 22 || h < 5 },
];

/** Every month from the first to the last key ("2026-01" … "2026-04"), quiet months included. */
export function monthSpan(keys: string[]): string[] {
  if (!keys.length) return [];
  const [y0, m0] = keys[0].split("-").map(Number);
  const [y1, m1] = keys[keys.length - 1].split("-").map(Number);
  const out: string[] = [];
  for (let i = y0 * 12 + m0 - 1; i <= y1 * 12 + m1 - 1; i++) out.push(`${Math.floor(i / 12)}-${pad2((i % 12) + 1)}`);
  return out;
}

function monthLabel(key: string): string {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(locale(), { month: "short" });
}

function weekdayName(i: number): string {
  // 2024-01-01 was a Monday; i = 0 is Monday.
  return new Date(2024, 0, 1 + i).toLocaleDateString(locale(), { weekday: "long" });
}

/** Keeps at most `n` points, evenly spread, first and last always kept. */
export function thin<T>(xs: T[], n: number): T[] {
  if (xs.length <= n) return xs;
  const out: T[] = [];
  for (let i = 0; i < n; i++) out.push(xs[Math.round((i * (xs.length - 1)) / (n - 1))]);
  return out;
}

// ---------- the slides, one builder each ----------

function volumeSlide(games: ReportGame[]): VolumeSlide {
  const days = new Map<string, number>();
  const parts = new Map<string, number>();
  const weekdays = new Array(7).fill(0) as number[];
  for (const g of games) {
    if (!g.ts) continue;
    const k = dayKey(g.ts);
    days.set(k, (days.get(k) ?? 0) + 1);
    const d = new Date(g.ts * 1000);
    const part = DAYPARTS.find((p) => p.test(d.getHours()));
    if (part) parts.set(part.label, (parts.get(part.label) ?? 0) + 1);
    weekdays[(d.getDay() + 6) % 7] += 1;
  }
  let busiest: VolumeSlide["busiest"] = null;
  for (const [day, n] of days) if (!busiest || n > busiest.games || (n === busiest.games && day > busiest.day)) busiest = { day, games: n };
  // Longest run of calendar days in a row with at least one game.
  const sorted = [...days.keys()].sort();
  let run = 0;
  let best = 0;
  let prev: Date | null = null;
  for (const k of sorted) {
    const [y, m, d] = k.split("-").map(Number);
    const cur = new Date(y, m - 1, d);
    run = prev && Math.round((cur.getTime() - prev.getTime()) / 86400000) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = cur;
  }
  const timed = sum([...parts.values()]);
  const topPart = [...parts.entries()].sort((a, b) => b[1] - a[1])[0];
  const topDay = weekdays.indexOf(Math.max(...weekdays));
  const moves = sum(games.map((g) => g.moves));
  const daypart = topPart && timed >= MIN_GROUP_GAMES ? { label: topPart[0], share: topPart[1] / timed } : null;
  const monthMap = new Map<string, number>();
  for (const [day, n] of days) monthMap.set(day.slice(0, 7), (monthMap.get(day.slice(0, 7)) ?? 0) + n);
  const months = monthMap.size < 2 ? [] : monthSpan([...monthMap.keys()].sort()).slice(-12).map((key) => ({ key, label: monthLabel(key), games: monthMap.get(key) ?? 0 }));
  const say =
    busiest && busiest.games >= 5
      ? t("Dein verrücktester Tag: {n} Partien am {day}.", { n: busiest.games, day: dayLabel(busiest.day) })
      : t("{moves} Züge. Jeder davon ist in diesen Bericht eingeflossen.", { moves: moves.toLocaleString(locale()) });
  return {
    kind: "volume",
    id: "volume",
    mood: "wow",
    say,
    games: games.length,
    moves,
    activeDays: days.size,
    busiest,
    dayStreak: best,
    daypart,
    weekday: timed >= MIN_GROUP_GAMES ? { label: weekdayName(topDay), games: weekdays[topDay] } : null,
    months,
  };
}

function resultsSlide(games: ReportGame[]): ResultsSlide | null {
  const finished = games.filter((g) => g.score !== null);
  if (!finished.length) return null;
  const wins = finished.filter((g) => g.score === 1).length;
  const draws = finished.filter((g) => g.score === 0.5).length;
  const losses = finished.length - wins - draws;
  let streak: ResultsSlide["streak"] = null;
  let run: ReportGame[] = [];
  for (const g of finished) {
    if (g.score === 1) {
      run.push(g);
      if (!streak || run.length > streak.length) streak = { length: run.length, from: tsDay(run[0].ts), to: tsDay(g.ts) };
    } else run = [];
  }
  if (streak && streak.length < 3) streak = null;
  const colorScore = (c: "white" | "black") => {
    const fs = finished.filter((g) => g.color === c);
    return { games: fs.length, score_pct: fs.length ? (sum(fs.map((g) => g.score as number)) / fs.length) * 100 : null };
  };
  const w = colorScore("white");
  const b = colorScore("black");
  const better = w.score_pct !== null && b.score_pct !== null && scoresDiffer(w, b) ? (w.score_pct > b.score_pct ? "white" : "black") : null;
  const scorePct = (sum(finished.map((g) => g.score as number)) / finished.length) * 100;
  const bySpeed = new Map<string, number[]>();
  for (const g of finished) bySpeed.set(g.speed, [...(bySpeed.get(g.speed) ?? []), g.score as number]);
  const speedRows = [...bySpeed.entries()]
    .filter(([, sc]) => sc.length >= 3)
    .map(([speed, sc]) => ({ speed, games: sc.length, scorePct: mean(sc) * 100 }))
    .sort((a, b) => b.games - a.games)
    .slice(0, 4);
  const say = streak
    ? t("{n} Siege am Stück. Das war deine längste Serie.", { n: streak.length })
    : wins > losses
      ? t("Mehr Siege als Niederlagen. So soll es sein.")
      : t("Jede Niederlage hat dir etwas gezeigt. Sieh dir an, was.");
  return {
    kind: "results",
    id: "results",
    mood: wins >= losses ? "happy" : "think",
    say,
    wins,
    draws,
    losses,
    scorePct,
    streak,
    colors: { white: w.score_pct, black: b.score_pct, better },
    speeds: speedRows.length >= 2 ? speedRows : [],
  };
}

function recordsSlide(games: ReportGame[]): RecordsSlide | null {
  const played = games.filter((g) => g.moves > 0);
  if (played.length < MIN_GROUP_GAMES) return null;
  // A win in under five own moves is a disconnect or a resignation, not a record.
  const wins = played.filter((g) => g.score === 1 && g.moves >= 5);
  const quick = [...wins].sort((a, b) => a.moves - b.moves)[0];
  const long = [...played].sort((a, b) => b.moves - a.moves)[0];
  const avgMoves = mean(played.map((g) => g.moves));
  const winsUp = games.filter((g) => g.score === 1 && g.own && g.opp > g.own).length;
  const say = quick
    ? t("Dein schnellster Sieg: {n} Züge gegen {opponent}.", { n: quick.moves, opponent: quick.opponent })
    : t("Deine längste Partie ging über {n} Züge.", { n: long.moves });
  return {
    kind: "records",
    id: "records",
    mood: "wow",
    say,
    avgMoves,
    quickestWin: quick ? { moves: quick.moves, opponent: quick.opponent, day: tsDay(quick.ts) } : null,
    longest: { moves: long.moves, opponent: long.opponent, day: tsDay(long.ts), score: long.score },
    winsUp,
  };
}

type Series = [number, number][];

function ratingSlide(profile: PlayerProfile): RatingSlide | null {
  const ratings = ((profile.trends ?? {}) as { ratings?: Record<string, Series> }).ratings ?? {};
  const pool = Object.keys(ratings).sort((a, b) => ratings[b].length - ratings[a].length)[0];
  if (!pool) return null;
  const s = ratings[pool];
  if (s.length < MIN_GROUP_GAMES) return null;
  const start = s[0][1];
  const current = s[s.length - 1][1];
  let peak = s[0];
  for (const p of s) if (p[1] >= peak[1]) peak = p;
  const change = current - start;
  const say =
    change >= 25
      ? t("Von {start} auf {current}. Das sind {change} Punkte mehr.", { start, current, change })
      : change <= -25
        ? t("Die Wertung ging auf und ab. Dein Höchststand: {peak}.", { peak: peak[1] })
        : t("Stabil um {current}. Dein Höchststand: {peak}.", { current, peak: peak[1] });
  return {
    kind: "rating",
    id: "rating",
    mood: change >= 0 ? "happy" : "think",
    say,
    pool,
    start,
    current,
    peak: peak[1],
    peakDay: tsDay(peak[0]),
    low: Math.min(...s.map((p) => p[1])),
    line: thin(
      s.map((p) => p[1]),
      48,
    ),
  };
}

function accuracySlide(profile: PlayerProfile, games: ReportGame[]): AccuracySlide | null {
  const analysed = games.filter((g) => g.accuracy !== null);
  // An average of three games is a coin toss, not a portrait.
  if (analysed.length < MIN_ANALYZED) return null;
  const avg = Number(profile.overview.avg_accuracy) || mean(analysed.map((g) => g.accuracy as number));
  // The best game needs some length: a 12-move win against a resigning opponent is no record.
  const long = analysed.filter((g) => g.moves >= 15);
  const top = [...long].sort((a, b) => (b.accuracy as number) - (a.accuracy as number))[0];
  const series = profile.error_series ?? [];
  const half = Math.floor(series.length / 2);
  const early = series.slice(0, half);
  const late = series.slice(half);
  const trend = meansDiffer(
    early.map((p) => p.accuracy),
    late.map((p) => p.accuracy),
  )
    ? { from: mean(early.map((p) => p.accuracy)), to: mean(late.map((p) => p.accuracy)) }
    : null;
  const errs = (ps: typeof series) => ({ serious: sum(ps.map((p) => p.serious)), moves: sum(ps.map((p) => p.moves)) });
  const e = errs(early);
  const l = errs(late);
  const blunderTrend = ratesDiffer(l.serious, l.moves, e.serious, e.moves) ? { from: (e.serious / e.moves) * 100, to: (l.serious / l.moves) * 100 } : null;
  const rc = profile.rating;
  const opponents = rc && rc.reference === "opponents" ? rc.typical_accuracy : null;
  const records = profile.moves?.records;
  const say =
    trend && trend.to > trend.from
      ? t("Deine Genauigkeit ist gestiegen: von {from} auf {to} %.", { from: de(trend.from), to: de(trend.to) })
      : top
        ? t("Deine beste Partie: {acc} % gegen {opponent}.", { acc: de(top.accuracy as number), opponent: top.opponent })
        : t("Im Schnitt {acc} % Genauigkeit.", { acc: de(avg) });
  return {
    kind: "accuracy",
    id: "accuracy",
    mood: trend && trend.to < trend.from ? "think" : "wow",
    say,
    avg,
    opponents,
    best: top ? { accuracy: top.accuracy as number, opponent: top.opponent, day: tsDay(top.ts), score: top.score, id: top.id } : null,
    cleanPct: Number(profile.overview.clean_games_pct) || 0,
    blunderFreeRun: records?.longest_blunder_free ?? 0,
    trend,
    blunderTrend,
  };
}

function styleSlide(profile: PlayerProfile): StyleSlide | null {
  const st = profile.style;
  if (!st) return null;
  return {
    kind: "style",
    id: "style",
    mood: "wow",
    say:
      st.certainty === "tendency"
        ? t("Ich habe deinen Stil vermessen. Die Richtung ist zu sehen: {label}.", { label: st.label })
        : t("Ich habe deinen Stil vermessen. Du bist: {label}.", { label: st.label }),
    label: st.label,
    description: st.description,
    subtitle: st.subtitle ?? null,
    certainty: st.certainty ?? null,
    reasons: (st.reasons ?? []).slice(0, 3),
    games: st.games ?? profile.analyzed_games,
    // The clearest sides first: those are what makes the style.
    axes: [...st.axes].sort((a, b) => Math.abs(b.value - 50) - Math.abs(a.value - 50)),
  };
}

/** The first sentence of an insight text, without the numbers in brackets behind it. */
function plainText(text: string): string {
  const cut = text.indexOf(" (");
  return (cut > 0 ? text.slice(0, cut) : text).trim();
}

function pointItems(list: Insight[], profile: PlayerProfile): PointItem[] {
  const skills = new Map(profile.skills.map((s) => [s.key, s]));
  const elo = new Map((profile.strength?.skills ?? []).filter((s) => s.reliable).map((s) => [s.key, s.rating]));
  return list.slice(0, 3).map((i) => {
    const s = skills.get(i.key);
    return {
      key: i.key,
      title: i.title,
      text: plainText(i.text),
      score: s ? Math.round(s.score) : null,
      typical: s && s.typical !== null && s.typical !== undefined ? Math.round(s.typical) : null,
      elo: elo.get(i.key) ?? null,
    };
  });
}

function pointsSlides(profile: PlayerProfile): PointsSlide[] {
  const out: PointsSlide[] = [];
  const strengths = pointItems(profile.strengths, profile);
  if (strengths.length)
    out.push({
      kind: "strengths",
      id: "strengths",
      mood: "happy",
      say: t("Darin bist du richtig gut: {title}.", { title: strengths[0].title }),
      items: strengths,
    });
  const weaknesses = pointItems(profile.weaknesses, profile);
  if (weaknesses.length)
    out.push({
      kind: "weaknesses",
      id: "weaknesses",
      mood: "think",
      say: t("Hier liegen deine leichtesten Punkte: {title}.", { title: weaknesses[0].title }),
      items: weaknesses,
    });
  return out;
}

function openingsSlide(profile: PlayerProfile, games: ReportGame[]): OpeningsSlide | null {
  const byColor = (c: "white" | "black"): OpeningPick | null => {
    const groups = new Map<string, ReportGame[]>();
    for (const g of games) {
      if (g.color !== c || !g.opening) continue;
      const k = openingMain(g.opening);
      groups.set(k, [...(groups.get(k) ?? []), g]);
    }
    const top = [...groups.entries()].sort((a, b) => b[1].length - a[1].length)[0];
    if (!top || top[1].length < 3) return null;
    const fin = top[1].filter((g) => g.score !== null);
    return { name: top[0], games: top[1].length, scorePct: fin.length ? (sum(fin.map((g) => g.score as number)) / fin.length) * 100 : null };
  };
  const firsts = new Map<string, number>();
  for (const g of games) if (g.firstMove) firsts.set(g.firstMove, (firsts.get(g.firstMove) ?? 0) + 1);
  const whiteGames = sum([...firsts.values()]);
  const topFirst = [...firsts.entries()].sort((a, b) => b[1] - a[1])[0];
  const white = byColor("white");
  const black = byColor("black");
  if (!white && !black) return null;
  const pick = (o: PlayerProfile["openings_best"][number] | undefined) => (o ? { name: o.name, games: o.games, scorePct: o.score_pct, color: o.color } : null);
  const best = pick(profile.openings_best[0]);
  const worst = pick(profile.openings_worst[0]);
  const distinct = new Set(games.filter((g) => g.opening).map((g) => openingMain(g.opening))).size;
  const say = best
    ? t("Deine Waffe: {name}. Hier holst du {pct} % der Punkte.", { name: best.name, pct: Math.round(best.scorePct ?? 0) })
    : topFirst && whiteGames >= MIN_GROUP_GAMES
      ? t("Mit Weiß beginnst du am liebsten mit 1. {san}.", { san: topFirst[0] })
      : t("{n} verschiedene Eröffnungen. Hier sind deine Lieblinge.", { n: distinct });
  return {
    kind: "openings",
    id: "openings",
    mood: "happy",
    say,
    first: topFirst && whiteGames >= MIN_GROUP_GAMES ? { san: topFirst[0], share: topFirst[1] / whiteGames, games: topFirst[1] } : null,
    white,
    black,
    best,
    worst,
    distinct,
  };
}

function errorsSlide(profile: PlayerProfile): ErrorsSlide | null {
  const ep = profile.error_patterns;
  if (!ep || ep.errors < MIN_ERRORS) return null;
  const rows = ep.rows.filter((r) => r.key !== "positional").slice(0, 4);
  if (!rows.length) return null;
  const topRow = ep.top ? ep.rows.find((r) => r.key === ep.top) : null;
  return {
    kind: "errors",
    id: "errors",
    mood: "think",
    say: topRow ? t("Dein Endgegner hat einen Namen. Er kam {n} Mal vor.", { n: topRow.count }) : t("Deine groben Fehler haben kein einzelnes Lieblingsmuster. Das ist ein gutes Zeichen."),
    errors: ep.errors,
    games: ep.games,
    top: ep.top,
    rows: rows.map((r) => ({ key: r.key, count: r.count, share: r.share })),
    trend: topRow?.trend ?? 0,
    vsOpp: topRow?.vs_opp ?? 0,
  };
}

function shineSlide(profile: PlayerProfile): ShineSlide | null {
  const mt = profile.moves;
  if (!mt) return null;
  const brilliant = mt.counts.Brilliant ?? 0;
  const great = mt.counts.Great ?? 0;
  if (brilliant + great === 0 && !mt.records.blunder_free_games) return null;
  const move = mt.highlights.find((h) => h.classification === "Brilliant") ?? mt.highlights[0] ?? null;
  return {
    kind: "shine",
    id: "shine",
    mood: "wow",
    say: brilliant
      ? brilliant === 1
        ? t("Ein brillanter Zug. Die Engine hat gestaunt.")
        : t("{n} brillante Züge. Die Engine hat gestaunt.", { n: brilliant })
      : great
        ? t("{n} starke Züge, die nur die Engine gefunden hätte.", { n: great })
        : t("{n} Partien ganz ohne Patzer.", { n: mt.records.blunder_free_games }),
    brilliant,
    great,
    move,
    game: mt.top_games[0] ?? null,
    blunderFree: mt.records.blunder_free_games,
  };
}

/** A win counts as an upset from this rating gap; below it is just the strongest win. */
export const UPSET_GAP = 100;

function coupsSlide(profile: PlayerProfile, games: ReportGame[]): CoupsSlide | null {
  // Ratings from the same game, so platforms and speeds never get mixed.
  const wins = games.filter((g) => g.score === 1 && g.own && g.opp);
  const upsetGame = [...wins].sort((a, b) => b.opp - b.own - (a.opp - a.own) || b.opp - a.opp)[0];
  const upset = upsetGame && upsetGame.opp - upsetGame.own > 0 ? { opponent: upsetGame.opponent, rating: upsetGame.opp, gap: upsetGame.opp - upsetGame.own, day: tsDay(upsetGame.ts), id: upsetGame.id, source: upsetGame.source } : null;
  const ta = profile.deep?.precision?.turnarounds;
  const comebacks = ta?.won_from_losing ?? 0;
  const saves = ta?.saved ?? 0;
  const byOpp = new Map<string, ReportGame[]>();
  for (const g of games) {
    if (!g.opponent || g.opponent === "?") continue;
    const k = g.opponent.toLowerCase();
    byOpp.set(k, [...(byOpp.get(k) ?? []), g]);
  }
  const top = [...byOpp.values()].sort((a, b) => b.length - a.length)[0];
  const rival =
    top && top.length >= 3
      ? {
          name: top[top.length - 1].opponent,
          games: top.length,
          wins: top.filter((g) => g.score === 1).length,
          draws: top.filter((g) => g.score === 0.5).length,
          losses: top.filter((g) => g.score === 0).length,
          source: top[top.length - 1].source,
        }
      : null;
  if (!upset && !comebacks && !rival) return null;
  const say =
    upset && upset.gap >= UPSET_GAP
      ? t("Dein größter Coup: {opponent}, {gap} Punkte stärker als du.", { opponent: upset.opponent, gap: upset.gap })
      : comebacks >= 3
        ? t("{n} Mal hast du eine verlorene Stellung noch gewonnen.", { n: comebacks })
        : rival
          ? t("Dein Dauerrivale: {name}, {n} Partien.", { name: rival.name, n: rival.games })
          : t("Du gibst nicht auf. Das zeigen diese Zahlen.");
  return { kind: "upsets", id: "upsets", mood: "wow", say, upset, comebacks, saves, rival };
}

function twinSlide(profile: PlayerProfile, games: ReportGame[]): TwinSlide | null {
  const counts = new Map<string, number>();
  for (const g of games) if (g.opening) counts.set(g.opening, (counts.get(g.opening) ?? 0) + 1);
  const openings: OpeningUse[] = [...counts.entries()].map(([name, n]) => ({ name, games: n }));
  const firsts = new Map<string, number>();
  for (const g of games) if (g.firstMove) firsts.set(g.firstMove, (firsts.get(g.firstMove) ?? 0) + 1);
  const first = [...firsts.entries()].sort((a, b) => b[1] - a[1])[0];
  const match = findLookalike(profile.style, openings, first && first[1] >= MIN_GROUP_GAMES ? first[0] : null);
  if (!match) return null;
  return {
    kind: "twin",
    id: "twin",
    mood: "wow",
    say: match.pronounced ? t("Und jetzt die große Frage: Wer spielt wie du?") : t("Dein Stil ist ausgewogen. Und doch gibt es jemanden, der dir ähnelt.") ,
    match,
  };
}

/** Builds the whole report; `games` come from reportGames() with the same period and format as the profile. */
export function buildWrapped(profile: PlayerProfile, games: ReportGame[], period: WrappedPeriod): WrappedReport {
  const slides: WrappedSlide[] = [];
  const analyzed = profile.analyzed_games;
  slides.push({
    kind: "intro",
    id: "intro",
    mood: "happy",
    say:
      analyzed > 0
        ? t("Ich habe mir {n} deiner Partien Zug für Zug angesehen. Bereit?", { n: analyzed })
        : t("Ich habe mir deine {n} Partien angesehen. Bereit?", { n: games.length }),
    title: period.title,
    games: games.length,
    analyzed,
  });
  slides.push(volumeSlide(games));
  const results = resultsSlide(games);
  if (results) slides.push(results);
  const records = recordsSlide(games);
  if (records) slides.push(records);
  const rating = ratingSlide(profile);
  if (rating) slides.push(rating);
  const accuracy = accuracySlide(profile, games);
  if (accuracy) slides.push(accuracy);
  const style = styleSlide(profile);
  if (style) slides.push(style);
  slides.push(...pointsSlides(profile));
  const openings = openingsSlide(profile, games);
  if (openings) slides.push(openings);
  const errors = errorsSlide(profile);
  if (errors) slides.push(errors);
  const shine = shineSlide(profile);
  if (shine) slides.push(shine);
  const coups = coupsSlide(profile, games);
  if (coups) slides.push(coups);
  const twin = twinSlide(profile, games);
  if (twin) slides.push(twin);

  const strength = slides.find((s): s is PointsSlide => s.kind === "strengths")?.items[0]?.title ?? null;
  slides.push({
    kind: "outro",
    id: "outro",
    mood: "happy",
    say: t("Das bist du am Brett. Teile es, oder mach dich an die nächste Partie."),
    title: period.title,
    games: games.length,
    scorePct: results?.scorePct ?? 0,
    accuracy: accuracy?.avg ?? null,
    rating: rating ? { current: rating.current, change: rating.current - rating.start } : null,
    style: style?.label ?? null,
    styleSub: style?.subtitle ?? null,
    twin: twin ? twin.match.best.legend.name : null,
    twinId: twin ? twin.match.best.legend.id : null,
    brilliant: shine?.brilliant ?? 0,
    strength,
    top: errors?.top ?? null,
  });
  return { period, slides, account: reportAccount(games) };
}
