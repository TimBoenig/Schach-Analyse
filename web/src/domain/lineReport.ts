// Whole-game numbers for a line judged move by move on the free board (pasted PGN):
// accuracy and verdict counts per side, without storing the game anywhere.
import { calculateMoveAccuracy, gameAccuracy } from "./math";
import type { Classification, MoveData, Side } from "./types";

export interface SideReport {
  accuracy: number;
  moves: number;
  counts: Partial<Record<Classification, number>>;
}

/** Accuracy (Lichess formula on the live verdicts' win chances) and counts for both colours. */
export function lineReport(moves: MoveData[]): Record<Side, SideReport> {
  const acc: Record<Side, number[]> = { white: [], black: [] };
  const wins: Record<Side, number[]> = { white: [], black: [] };
  const counts: Record<Side, SideReport["counts"]> = { white: {}, black: {} };
  for (const m of moves) {
    const side: Side = m.fen_before.split(" ")[1] === "b" ? "black" : "white";
    const before = side === "white" ? m.win_chance_before : 1 - m.win_chance_before;
    const after = side === "white" ? m.win_chance_after : 1 - m.win_chance_after;
    acc[side].push(calculateMoveAccuracy(before, after));
    wins[side].push(before);
    counts[side][m.classification] = (counts[side][m.classification] ?? 0) + 1;
  }
  const side = (s: Side): SideReport => ({ accuracy: gameAccuracy(acc[s], wins[s]), moves: acc[s].length, counts: counts[s] });
  return { white: side("white"), black: side("black") };
}
