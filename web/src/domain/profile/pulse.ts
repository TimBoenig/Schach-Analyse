// The "Entwicklung" page: what changed since the last visit, the last 7, 30
// or 90 days against the same span right before, and the player's own goals.
//
// The comparison windows roll with today instead of following calendar
// weeks or months: a running week compared with a whole one called every
// Monday a collapse ("4 Partien, −8"), and month goals were empty on the 2nd
// of a month. Every window is built from the profile's daily rows, empty days
// included, so the columns stay true to time; "better" or "worse" is only said
// when the gap is beyond the noise of the samples (evidence.ts).
import { addDays } from "../training/progress";
import { MIN_ANALYZED, MIN_GROUP_GAMES, scoresDiffer, summaryMeansDiffer } from "./evidence";
import type { RatingSeries } from "./history";

/** Lengths of the comparison window the page offers, in days. */
export const WINDOW_CHOICES = [7, 30, 90] as const;
export type WindowDays = (typeof WINDOW_CHOICES)[number];

/** A daily row of the profile's trends (builder.ts periodRows with "day"). */
export interface PulseDay {
  day: string;
  games: number;
  analyzed?: number;
  wins?: number;
  draws?: number;
  losses?: number;
  score_pct?: number | null;
  avg_accuracy: number | null;
  acc_sd?: number | null;
  blunders_per_game?: number | null;
}

export interface WindowStats {
  /** First day of the window ("YYYY-MM-DD", inclusive). */
  from: string;
  /** Last day of the window (inclusive). */
  to: string;
  days: number;
  /** The window that ends today. */
  current: boolean;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  score_pct: number | null;
  analyzed: number;
  accuracy: number | null;
  /** Spread of the single games' accuracy, pooled from the days. */
  acc_sd: number | null;
  blunders: number | null;
  /** Rating after the window's last rated game (or carried over from before). */
  rating: number | null;
  /** Change of the rating inside the window; null without rated games in it. */
  rating_change: number | null;
}

/** How far back a rating still counts as where a window started. */
export const CARRY_DAYS = 90;

/** Local midnight of a day key, epoch seconds. */
function dayStartSec(day: string): number {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d).getTime() / 1000;
}

/** Sums the daily rows of `from`..`to` (inclusive) into one window. */
export function windowStats(rows: PulseDay[], from: string, to: string, ratings: RatingSeries = [], current = false): WindowStats {
  const inside = rows.filter((r) => r.day >= from && r.day <= to);
  let games = 0;
  let wins = 0;
  let draws = 0;
  let losses = 0;
  let analyzed = 0;
  let accSum = 0;
  let blunderSum = 0;
  for (const r of inside) {
    games += r.games;
    wins += r.wins ?? 0;
    draws += r.draws ?? 0;
    losses += r.losses ?? 0;
    // Older profiles without the field counted every game of a day with an accuracy.
    const n = r.analyzed ?? (r.avg_accuracy !== null ? r.games : 0);
    if (n && r.avg_accuracy !== null) {
      analyzed += n;
      accSum += r.avg_accuracy * n;
      blunderSum += (r.blunders_per_game ?? 0) * n;
    }
  }
  const finished = wins + draws + losses;
  const accuracy = analyzed ? accSum / analyzed : null;
  // Pooled spread: the days' own spreads plus how far each day's mean lies off the total.
  let acc_sd: number | null = null;
  if (accuracy !== null && analyzed > 1) {
    let ss = 0;
    for (const r of inside) {
      const n = r.analyzed ?? (r.avg_accuracy !== null ? r.games : 0);
      if (!n || r.avg_accuracy === null) continue;
      const sd = r.acc_sd ?? 0;
      ss += (n - 1) * sd * sd + n * (r.avg_accuracy - accuracy) ** 2;
    }
    acc_sd = Math.sqrt(ss / (analyzed - 1));
  }
  const series = [...ratings].sort((a, b) => a[0] - b[0]);
  const start = dayStartSec(from);
  const end = dayStartSec(addDays(to, 1));
  // A rating from long before (a break of a year) is no starting point: the change would span the break.
  const prior = series.filter(([tk]) => tk < start).pop();
  const before = prior && prior[0] >= start - CARRY_DAYS * 86400 ? prior[1] : null;
  const within = series.filter(([tk]) => tk >= start && tk < end);
  const last = within.length ? within[within.length - 1][1] : (prior?.[1] ?? null);
  const first = before ?? (within.length ? within[0][1] : null);
  return {
    from,
    to,
    days: Math.round((end - start) / 86400),
    current,
    games,
    wins,
    draws,
    losses,
    score_pct: finished ? ((wins + draws / 2) / finished) * 100 : null,
    analyzed,
    accuracy,
    acc_sd,
    blunders: analyzed ? blunderSum / analyzed : null,
    rating: last,
    rating_change: within.length && first !== null && last !== null ? last - first : null,
  };
}

/** The last `count` windows of `days` days each, the newest ending today, oldest first. */
export function windowSeries(rows: PulseDay[], days: number, today: string, count: number, ratings: RatingSeries = []): WindowStats[] {
  const out: WindowStats[] = [];
  for (let i = 0; i < count; i++) {
    const to = addDays(today, -i * days);
    out.unshift(windowStats(rows, addDays(to, -(days - 1)), to, ratings, i === 0));
  }
  return out;
}

/**
 * The rating line the player plays now: most rated games in the last 90 days,
 * else the longest line. Counting the whole history picked a time control
 * given up years ago.
 */
export function mainPool(ratings: Record<string, RatingSeries>, now = Date.now() / 1000, recentDays = 90): string | null {
  const since = now - recentDays * 86400;
  const pools = Object.keys(ratings);
  if (!pools.length) return null;
  const recent = (p: string) => ratings[p].filter(([tk]) => tk >= since).length;
  return [...pools].sort((a, b) => recent(b) - recent(a) || ratings[b].length - ratings[a].length)[0];
}

/** Latest value of a rating line. */
export function lastRating(ratings: Record<string, RatingSeries>, pool: string | null): { pool: string; value: number } | null {
  const s = pool ? ratings[pool] : undefined;
  if (!pool || !s?.length) return null;
  const sorted = [...s].sort((a, b) => a[0] - b[0]);
  return { pool, value: sorted[sorted.length - 1][1] };
}

export type Verdict = "better" | "worse" | null;

export interface RecapChange {
  key: "games" | "score" | "accuracy" | "blunders" | "rating";
  value: number | null;
  previous: number | null;
  delta: number | null;
  /** Only set when the gap is beyond chance (and both windows are big enough). */
  verdict: Verdict;
}

/** This window against the one before. */
export function compareWindows(cur: WindowStats, prev: WindowStats | undefined): RecapChange[] {
  const d = (a: number | null, b: number | null | undefined) => (a !== null && b !== null && b !== undefined ? a - b : null);
  const finished = (p: WindowStats) => p.wins + p.draws + p.losses;
  let score: Verdict = null;
  if (prev && cur.score_pct !== null && prev.score_pct !== null && scoresDiffer({ games: finished(cur), score_pct: cur.score_pct }, { games: finished(prev), score_pct: prev.score_pct })) {
    score = cur.score_pct > prev.score_pct ? "better" : "worse";
  }
  let accuracy: Verdict = null;
  if (prev && cur.accuracy !== null && prev.accuracy !== null && cur.acc_sd !== null && prev.acc_sd !== null) {
    const differ = summaryMeansDiffer({ mean: cur.accuracy, sd: cur.acc_sd, n: cur.analyzed }, { mean: prev.accuracy, sd: prev.acc_sd, n: prev.analyzed }, undefined, MIN_ANALYZED);
    if (differ) accuracy = cur.accuracy > prev.accuracy ? "better" : "worse";
  }
  // Averages of a handful of games are noise: below the minimum the number is not even shown as a change.
  const accDelta = cur.analyzed >= 3 && (prev?.analyzed ?? 0) >= 3 ? d(cur.accuracy, prev?.accuracy) : null;
  const blunderDelta = cur.analyzed >= 3 && (prev?.analyzed ?? 0) >= 3 ? d(cur.blunders, prev?.blunders) : null;
  const scoreDelta = finished(cur) >= 3 && prev && finished(prev) >= 3 ? d(cur.score_pct, prev.score_pct) : null;
  return [
    { key: "games", value: cur.games, previous: prev?.games ?? null, delta: d(cur.games, prev?.games), verdict: null },
    { key: "score", value: cur.score_pct, previous: prev?.score_pct ?? null, delta: scoreDelta, verdict: score },
    { key: "accuracy", value: cur.accuracy, previous: prev?.accuracy ?? null, delta: accDelta, verdict: accuracy },
    // Blunders per game have no spread stored, so they get numbers but no verdict.
    { key: "blunders", value: cur.blunders, previous: prev?.blunders ?? null, delta: blunderDelta, verdict: null },
    { key: "rating", value: cur.rating, previous: prev?.rating ?? null, delta: cur.rating_change, verdict: null },
  ];
}

export type RecapVerdict =
  | { kind: "both"; dir: "better" | "worse" }
  | { kind: "accuracy" | "score"; dir: "better" | "worse" }
  | { kind: "empty" }
  | { kind: "thin"; need: number }
  | { kind: "even" };

/** One sentence's worth of judgement over the changes; never from a handful of games. */
export function recapVerdict(changes: RecapChange[], cur: WindowStats, prev: WindowStats | undefined): RecapVerdict {
  const score = changes.find((c) => c.key === "score")?.verdict ?? null;
  const acc = changes.find((c) => c.key === "accuracy")?.verdict ?? null;
  if (score && acc && score === acc) return { kind: "both", dir: score };
  if (acc) return { kind: "accuracy", dir: acc };
  if (score) return { kind: "score", dir: score };
  if (!cur.games) return { kind: "empty" };
  const finished = (p: WindowStats) => p.wins + p.draws + p.losses;
  if (finished(cur) < MIN_GROUP_GAMES || !prev || finished(prev) < MIN_GROUP_GAMES) return { kind: "thin", need: MIN_GROUP_GAMES };
  return { kind: "even" };
}

// ---------- since the last visit ----------

/** What the page saw at a visit (always over all formats and both colours). */
export interface VisitSnapshot {
  at: number;
  games: number;
  analyzed: number;
  rating: { pool: string; value: number } | null;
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

/** Whether anything happened since the last visit worth a line on the page. */
export function sinceHasNews(s: SinceVisit | null): boolean {
  return Boolean(s && (s.newGames > 0 || s.newAnalyzed > 0 || (s.rating && s.rating.to !== s.rating.from)));
}

// ---------- goals ----------

/** Days the accuracy and blunder goals look back on (rolling, so they never start empty). */
export const GOAL_DAYS = 30;

export interface Goals {
  rating?: { pool: string; target: number; start: number };
  /** Average accuracy over the last GOAL_DAYS days at least; `start` = value when set. */
  accuracy?: { target: number; start?: number };
  /** Blunders per game over the last GOAL_DAYS days at most; `start` = value when set. */
  blunders?: { target: number; start?: number };
}

export interface GoalProgress {
  key: keyof Goals;
  value: number | null;
  target: number;
  /** 0..1, measured from where the player stood when setting the goal. */
  progress: number;
  met: boolean;
  /** Enough games behind the value to call it met (accuracy and blunder goals). */
  enough: boolean;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/**
 * Progress of each goal. A bar of "value / target" showed 93 % for 70 of 75
 * accuracy although the player had not moved at all; progress now runs from
 * the value at the time the goal was set (older goals without it: 10 points
 * below an accuracy target, twice a blunder target).
 */
export function goalProgress(goals: Goals, window: WindowStats | undefined, ratings: Record<string, RatingSeries>): GoalProgress[] {
  const out: GoalProgress[] = [];
  if (goals.rating) {
    const g = goals.rating;
    // The goal keeps its own line, even when another one is played more now.
    const value = lastRating(ratings, g.pool)?.value ?? null;
    const span = g.target - g.start;
    const progress = value === null ? 0 : span <= 0 ? 1 : clamp01((value - g.start) / span);
    out.push({ key: "rating", value, target: g.target, progress, met: value !== null && value >= g.target, enough: true });
  }
  const enough = (window?.analyzed ?? 0) >= MIN_ANALYZED;
  if (goals.accuracy) {
    const value = window?.accuracy ?? null;
    const { target } = goals.accuracy;
    const start = Math.min(goals.accuracy.start ?? target - 10, target - 0.5);
    const progress = value === null ? 0 : clamp01((value - start) / (target - start));
    out.push({ key: "accuracy", value, target, progress, met: enough && value !== null && value >= target, enough });
  }
  if (goals.blunders) {
    const value = window?.blunders ?? null;
    const { target } = goals.blunders;
    const start = Math.max(goals.blunders.start ?? target * 2, target + 0.05);
    const progress = value === null ? 0 : clamp01((start - value) / (start - target));
    out.push({ key: "blunders", value, target, progress, met: enough && value !== null && value <= target, enough });
  }
  return out;
}
