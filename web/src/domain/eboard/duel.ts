// Scores of a two-player game at the board: points per move rating (the
// "Punkte-Duell"), accuracy per player and the ratings each side collected.
import { applyAccuracyFloor, calculateMoveAccuracy, gameAccuracy } from "../math";
import type { Classification, MoveData } from "../types";

/** Points a move rating earns in the points duel. */
export const POINTS: Partial<Record<Classification, number>> = {
  Brilliant: 5,
  Great: 3,
  Best: 2,
  Excellent: 1,
  Book: 1,
  Good: 0,
  Inaccuracy: -1,
  Mistake: -2,
  Miss: -2,
  Blunder: -4,
};

/** Ratings worth a show on screen and on the board even in "big moments only" mode. */
export const isBigMoment = (c: Classification): boolean => c === "Brilliant" || c === "Great" || c === "Blunder" || c === "Miss";

export interface SideTally {
  points: number;
  /** 0..100, null before the side's first judged move. */
  accuracy: number | null;
  counts: Partial<Record<Classification, number>>;
  judged: number;
}

/** Sums the judged moves of one side; moves still being judged (undefined) or unjudged (null) are skipped. */
export function tally(verdicts: (MoveData | null | undefined)[], side: "white" | "black"): SideTally {
  const out: SideTally = { points: 0, accuracy: null, counts: {}, judged: 0 };
  const accs: number[] = [];
  const wins: number[] = [];
  for (const v of verdicts) {
    if (!v || (v.fen_before.split(" ")[1] === "b") !== (side === "black")) continue;
    const c = v.classification;
    out.judged += 1;
    out.points += POINTS[c] ?? 0;
    out.counts[c] = (out.counts[c] ?? 0) + 1;
    const before = side === "white" ? v.win_chance_before : 1 - v.win_chance_before;
    const after = side === "white" ? v.win_chance_after : 1 - v.win_chance_after;
    accs.push(c === "Book" ? 100 : applyAccuracyFloor(calculateMoveAccuracy(before, after)));
    wins.push(before);
  }
  if (accs.length) out.accuracy = gameAccuracy(accs, wins);
  return out;
}
