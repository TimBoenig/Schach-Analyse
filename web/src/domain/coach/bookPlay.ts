// Lucena plays real opening theory while the game is in the book: she picks one
// of the book's moves instead of always the engine's first choice, so her
// openings look like a player's and not like a search at depth 13. A book move is
// only taken when the engine does not think it loses ground.
import { Chess } from "chess.js";

import { getWinProbability } from "../math";
import type { PvLine } from "../types";
import type { CoachLevel } from "./opponent";
import type { Rng } from "./pick";

/** The start position has no book node; these are the usual first moves. */
export const FIRST_MOVES = ["e4", "d4", "c4", "Nf3"];
const START_KEY = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq";

/** How often she follows theory when it offers a move: beginners are less schooled. */
const BOOK_CHANCE: Record<string, number> = { starter: 0.45, apprentice: 0.7, club: 0.85, fighter: 0.9, master: 0.9, grandmaster: 0.8, adaptive: 0.85 };

/** Largest win chance a book move may give up against the engine's best line. */
const BOOK_TOLERANCE = 0.06;

/** Longest theory she follows by play; deep book lines are not in the tree anyway. */
const MAX_PLY = 24;

export interface BookPick {
  uci: string;
  san: string;
}

export function pickBookMove(input: { fen: string; moves: string[] | undefined; lines: PvLine[]; level: CoachLevel; rng: Rng; ply: number }): BookPick | null {
  const { fen, lines, level, rng, ply } = input;
  const moves = input.moves ?? (fen.startsWith(START_KEY) ? FIRST_MOVES : undefined);
  if (!moves?.length || ply >= MAX_PLY) return null;
  if (rng() > (BOOK_CHANCE[level.id] ?? 0.8)) return null;

  const chess = new Chess(fen);
  const best = lines[0];
  const bestWp = best ? getWinProbability(best.cp, best.mate) : 0.5;
  const candidates: { pick: BookPick; weight: number }[] = [];
  for (const san of moves) {
    let m;
    try {
      m = chess.move(san);
    } catch {
      continue;
    }
    chess.undo();
    const uci = m.from + m.to + (m.promotion ?? "");
    const line = lines.find((l) => l.pv[0] === uci);
    if (line) {
      if (bestWp - getWinProbability(line.cp, line.mate) > BOOK_TOLERANCE) continue;
      candidates.push({ pick: { uci, san: m.san }, weight: 3 });
    } else if (!best || best.mate === null) {
      // Not among the lines searched: theory is trusted, a little less than a move the engine confirmed.
      candidates.push({ pick: { uci, san: m.san }, weight: 1 });
    }
  }
  if (!candidates.length) return null;
  const total = candidates.reduce((s, c) => s + c.weight, 0);
  let r = rng() * total;
  for (const c of candidates) {
    r -= c.weight;
    if (r <= 0) return c.pick;
  }
  return candidates[candidates.length - 1].pick;
}
