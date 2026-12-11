// The forecast for a game between two players of the league, from their
// strength estimates (strength.ts) with their uncertainty and their direct games.

import { type HeadToHead } from "./h2h";
import type { Ranking } from "./ranking";
import { probStronger, type StrengthEstimate, strengthGap } from "./strength";

const C = Math.LN10 / 400;
const logistic = (d: number) => 1 / (1 + 10 ** (-d / 400));
type Record3 = Pick<HeadToHead, "games" | "wins" | "draws">;

/**
 * How much two particular players may play above or below their strength gap
 * against each other (prior SD, Elo): style matchups exist in chess but are
 * small. With it, the direct games move a forecast by n / (n + ~48) of their
 * surprise: 10 games about a sixth, 50 games about half. A 3:0 between
 * friends is mostly luck, a 30:5 is not.
 */
export const PAIR_SD = 50;
// Two-sided 80 % band: a range people can read as "likely".
const BAND_Z = 1.2816;
// Gauss–Hermite nodes and weights for a standard normal (5 points).
const GH: [number, number][] = [
  [0, 0.5333333],
  [1.3556262, 0.2220759],
  [-1.3556262, 0.2220759],
  [2.8569700, 0.0112574],
  [-2.8569700, 0.0112574],
];

export interface PairForecast {
  /** A's expected score against B (0..1), uncertainty averaged in. */
  p: number;
  /** 80 % band of A's true expected score. */
  low: number;
  high: number;
  /** Expected score from the strength gap alone (before the direct games). */
  start: number | null;
  /** Elo the direct games add to A's side for this pairing (0 without games). */
  shift: number;
  /** Chance that A is the stronger player overall. */
  stronger: number | null;
}

/** The direct games as an extra pairing effect, shrunk with PAIR_SD. Returns Elo shift and its variance. */
export function pairShift(gap: number, h: Record3 | null): { shift: number; variance: number } {
  const n = h?.games ?? 0;
  const e = logistic(gap);
  const info = n * C * C * e * (1 - e) + 1 / PAIR_SD ** 2;
  if (!h || !n) return { shift: 0, variance: PAIR_SD ** 2 };
  const pts = h.wins + h.draws / 2;
  return { shift: (C * (pts - n * e)) / info, variance: 1 / info };
}

/** A's expected score against B: their strength gap plus a shrunk pairing effect from the direct games. */
export function pairForecastOf(a: StrengthEstimate | null, b: StrengthEstimate | null, h: Record3 | null): PairForecast | null {
  if (!a || !b) return null;
  const gap = strengthGap(a, b);
  const pair = pairShift(gap.mean, h);
  const mean = gap.mean + pair.shift;
  const sd = Math.sqrt(gap.sd ** 2 + pair.variance);
  const p = GH.reduce((s, [x, w]) => s + w * logistic(mean + sd * x), 0);
  return { p, low: logistic(mean - BAND_Z * sd), high: logistic(mean + BAND_Z * sd), start: logistic(gap.mean), shift: pair.shift, stronger: probStronger(a, b) };
}

const rowOf = (ranking: Ranking, id: string) => ranking.rows.find((r) => r.id === id) ?? null;

/** A's expected score against B in this ranking (null when either has no strength). */
export function pairForecast(ranking: Ranking, aId: string, bId: string, h2h: Record3 | null): PairForecast | null {
  return pairForecastOf(rowOf(ranking, aId)?.strength ?? null, rowOf(ranking, bId)?.strength ?? null, h2h);
}
