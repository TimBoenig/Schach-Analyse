// The "Entwicklung" page: what changed since the last visit, this week or
// month against the one before, and the player's own goals. Every period is
// a real calendar week or month (empty ones included, so the column chart is
// true to time), and "better" or "worse" is only said when the gap is beyond
// the noise of the samples (evidence.ts), never from a handful of games.
import { addDays } from "../training/progress";
import { MIN_ANALYZED, MIN_GROUP_GAMES, scoresDiffer, summaryMeansDiffer } from "./evidence";
import type { RatingSeries } from "./history";

export type Unit = "week" | "month";

/** A weekly or monthly row of the profile's trends (builder.ts periodRows). */
export interface PeriodRow {
  week?: string;
  month?: string;
  games: number;
  analyzed?: number;
  wins?: number;
  draws?: number;
  losses?: number;
  score_pct: number | null;
  avg_accuracy: number | null;
  acc_sd?: number | null;
  blunders_per_game: number | null;
}

export interface RecapPeriod {
  /** Monday "YYYY-MM-DD" of the week, or "YYYY-MM" of the month. */
  key: string;
  unit: Unit;
  /** The period that holds today (still running). */
  current: boolean;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  score_pct: number | null;
  analyzed: number;
  accuracy: number | null;
  acc_sd: number | null;
  blunders: number | null;
  /** Rating after the period's last rated game (or carried over from before). */
  rating: number | null;
  /** Change of the rating inside the period; null without rated games in it. */
  rating_change: number | null;
}

const p2 = (n: number) => String(n).padStart(2, "0");

/** Monday of the local week that holds `day`. */
export function weekOf(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return `${date.getFullYear()}-${p2(date.getMonth() + 1)}-${p2(date.getDate())}`;
}

function shiftMonth(key: string, n: number): string {
  const [y, m] = key.split("-").map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}`;
}

/** First and last+1 instant of a period, epoch seconds (local time). */
export function periodBounds(key: string, unit: Unit): [number, number] {
  if (unit === "week") {
    const [y, m, d] = key.split("-").map(Number);
    return [new Date(y, m - 1, d).getTime() / 1000, new Date(y, m - 1, d + 7).getTime() / 1000];
  }
  const [y, m] = key.split("-").map(Number);
  return [new Date(y, m - 1, 1).getTime() / 1000, new Date(y, m, 1).getTime() / 1000];
}

/** Keys of the last `count` periods up to the one holding `today`, oldest first. */
export function periodKeys(unit: Unit, today: string, count: number): string[] {
  const keys: string[] = [];
  if (unit === "week") {
    let k = weekOf(today);
    for (let i = 0; i < count; i++, k = addDays(k, -7)) keys.unshift(k);
  } else {
    const k = today.slice(0, 7);
    for (let i = 0; i < count; i++) keys.unshift(shiftMonth(k, -i));
  }
  return keys;
}

/** The last `count` weeks or months, with empty periods kept, and the rating line folded in. */
export function recapPeriods(rows: PeriodRow[], unit: Unit, today: string, count: number, ratings: RatingSeries = []): RecapPeriod[] {
  const byKey = new Map(rows.map((r) => [(unit === "week" ? r.week : r.month) ?? "", r]));
  const series = [...ratings].sort((a, b) => a[0] - b[0]);
  const currentKey = unit === "week" ? weekOf(today) : today.slice(0, 7);
  return periodKeys(unit, today, count).map((key) => {
    const r = byKey.get(key);
    const [from, to] = periodBounds(key, unit);
    const before = series.filter(([t]) => t < from).pop()?.[1] ?? null;
    const inside = series.filter(([t]) => t >= from && t < to);
    const end = inside.length ? inside[inside.length - 1][1] : before;
    const start = before ?? (inside.length ? inside[0][1] : null);
    return {
      key,
      unit,
      current: key === currentKey,
      games: r?.games ?? 0,
      wins: r?.wins ?? 0,
      draws: r?.draws ?? 0,
      losses: r?.losses ?? 0,
      score_pct: r?.score_pct ?? null,
      analyzed: r?.analyzed ?? (r?.avg_accuracy !== null && r?.avg_accuracy !== undefined ? r.games : 0),
      accuracy: r?.avg_accuracy ?? null,
      acc_sd: r?.acc_sd ?? null,
      blunders: r?.blunders_per_game ?? null,
      rating: end,
      rating_change: inside.length && start !== null && end !== null ? end - start : null,
    };
  });
}

export type Verdict = "better" | "worse" | null;

export interface RecapChange {
  key: "games" | "score" | "accuracy" | "blunders" | "rating";
  value: number | null;
  previous: number | null;
  delta: number | null;
  /** Only set when the gap is beyond chance (and both periods are big enough). */
  verdict: Verdict;
}

/** This period against the one before. */
export function compareRecap(cur: RecapPeriod, prev: RecapPeriod | undefined): RecapChange[] {
  const d = (a: number | null, b: number | null | undefined) => (a !== null && b !== null && b !== undefined ? a - b : null);
  const finished = (p: RecapPeriod) => p.wins + p.draws + p.losses;
  let score: Verdict = null;
  if (prev && scoresDiffer({ games: finished(cur), score_pct: cur.score_pct }, { games: finished(prev), score_pct: prev.score_pct })) {
    score = (cur.score_pct as number) > (prev.score_pct as number) ? "better" : "worse";
  }
  let accuracy: Verdict = null;
  if (prev && cur.accuracy !== null && prev.accuracy !== null && cur.acc_sd !== null && prev.acc_sd !== null) {
    const differ = summaryMeansDiffer({ mean: cur.accuracy, sd: cur.acc_sd, n: cur.analyzed }, { mean: prev.accuracy, sd: prev.acc_sd, n: prev.analyzed }, undefined, MIN_ANALYZED);
    if (differ) accuracy = cur.accuracy > prev.accuracy ? "better" : "worse";
  }
  return [
    { key: "games", value: cur.games, previous: prev?.games ?? null, delta: d(cur.games, prev?.games), verdict: null },
    { key: "score", value: cur.score_pct, previous: prev?.score_pct ?? null, delta: d(cur.score_pct, prev?.score_pct), verdict: score },
    { key: "accuracy", value: cur.accuracy, previous: prev?.accuracy ?? null, delta: d(cur.accuracy, prev?.accuracy), verdict: accuracy },
    // Blunders per game have no spread stored per period, so they get numbers but no verdict.
    { key: "blunders", value: cur.blunders, previous: prev?.blunders ?? null, delta: d(cur.blunders, prev?.blunders), verdict: null },
    { key: "rating", value: cur.rating, previous: prev?.rating ?? null, delta: cur.rating_change, verdict: null },
  ];
}

// ---------- since the last visit ----------

/** What the page saw at a visit. */
export interface VisitSnapshot {
  at: number;
  games: number;
  analyzed: number;
  rating: { pool: string; value: number } | null;
  /** Ids of trophies unlocked at that time are not kept: the trophy page has its own "new" banner. */
}

export interface VisitStore {
  /** The visit the page compares with. */
  last: VisitSnapshot | null;
  /** The visit running now (becomes `last` once it is older than VISIT_GAP_MS). */
  current: VisitSnapshot | null;
}

/** A new visit starts after this long; reloading the page in between keeps the reference. */
export const VISIT_GAP_MS = 6 * 3600 * 1000;

/** Moves the reference forward once the stored visit is old enough, and records the present one. */
export function rollVisit(store: VisitStore, now: VisitSnapshot): VisitStore {
  if (!store.current) return { last: null, current: now };
  if (now.at - store.current.at >= VISIT_GAP_MS) return { last: store.current, current: now };
  // Same visit: keep its start time, update the numbers.
  return { last: store.last, current: { ...now, at: store.current.at } };
}

export interface SinceVisit {
  at: number;
  newGames: number;
  newAnalyzed: number;
  /** Rating change in the same pool, null when the pool changed or is unknown. */
  rating: { pool: string; from: number; to: number } | null;
}

export function sinceVisit(store: VisitStore, now: VisitSnapshot): SinceVisit | null {
  const last = store.last;
  if (!last) return null;
  const rating = last.rating && now.rating && last.rating.pool === now.rating.pool ? { pool: now.rating.pool, from: last.rating.value, to: now.rating.value } : null;
  return { at: last.at, newGames: Math.max(0, now.games - last.games), newAnalyzed: Math.max(0, now.analyzed - last.analyzed), rating };
}

// ---------- goals ----------

export interface Goals {
  rating?: { pool: string; target: number; start: number };
  /** Average accuracy this month at least. */
  accuracy?: { target: number };
  /** Blunders per game this month at most. */
  blunders?: { target: number };
}

export interface GoalProgress {
  key: keyof Goals;
  value: number | null;
  target: number;
  /** 0..1 */
  progress: number;
  met: boolean;
  /** Enough games behind the value to call it met (accuracy and blunder goals). */
  enough: boolean;
}

/** Progress of each goal; month goals read the running month. */
export function goalProgress(goals: Goals, month: RecapPeriod | undefined, rating: { pool: string; value: number } | null): GoalProgress[] {
  const out: GoalProgress[] = [];
  if (goals.rating) {
    const g = goals.rating;
    const value = rating && rating.pool === g.pool ? rating.value : null;
    const span = g.target - g.start;
    const progress = value === null ? 0 : span <= 0 ? 1 : Math.max(0, Math.min(1, (value - g.start) / span));
    out.push({ key: "rating", value, target: g.target, progress, met: value !== null && value >= g.target, enough: true });
  }
  const enough = (month?.analyzed ?? 0) >= MIN_ANALYZED;
  if (goals.accuracy) {
    const value = month?.accuracy ?? null;
    const target = goals.accuracy.target;
    out.push({ key: "accuracy", value, target, progress: value === null ? 0 : Math.max(0, Math.min(1, value / target)), met: enough && value !== null && value >= target, enough });
  }
  if (goals.blunders) {
    const value = month?.blunders ?? null;
    const target = goals.blunders.target;
    // Fewer is better: at the target or below is full, twice the target is empty.
    const progress = value === null ? 0 : value <= target ? 1 : Math.max(0, 1 - (value - target) / Math.max(target, 0.1));
    out.push({ key: "blunders", value, target, progress, met: enough && value !== null && value <= target, enough });
  }
  return out;
}

/** Minimum games for a week or month to count in the "best period" line. */
export const MIN_PERIOD_GAMES = MIN_GROUP_GAMES;
