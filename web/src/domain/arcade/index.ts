// Arcade (Spielen > Arcade): three short games against the clock. "Sturm" and
// "Wer steht besser?" are dealt from the puzzles made of the player's own
// games; "Brettblick" needs no games at all.
import type { Exercise, PuzzleExercise } from "../training";

export type ArcadeGame = "storm" | "eval" | "squares";

export const ROUND_SECONDS: Record<ArcadeGame, number> = { storm: 180, eval: 60, squares: 30 };
/** Mistakes that end a round of Sturm or "Wer steht besser?". */
export const LIVES = 3;
/** Fewer positions than this make no round. */
export const MIN_DECK = 5;

export type Best = Partial<Record<ArcadeGame, number>>;
export const BEST_KEY = "arcade.best";

/** The best scores after a round; the same object back when it set no record. */
export function withScore(best: Best, game: ArcadeGame, score: number): Best {
  return score > (best[game] ?? 0) ? { ...best, [game]: score } : best;
}

export function shuffle<T>(xs: readonly T[], rand: () => number = Math.random): T[] {
  const out = xs.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const puzzles = (pool: readonly Exercise[]): PuzzleExercise[] => pool.filter((e): e is PuzzleExercise => e.kind === "puzzle");

/**
 * Sturm: the player's own errors, the costliest first (their answer is the most
 * obvious), so a round starts fast and gets harder. Shuffled inside each third.
 */
export function stormDeck(pool: readonly Exercise[], rand: () => number = Math.random): PuzzleExercise[] {
  const sorted = puzzles(pool).sort((a, b) => b.wp_loss - a.wp_loss);
  const third = Math.ceil(sorted.length / 3) || 1;
  return [0, 1, 2].flatMap((i) => shuffle(sorted.slice(i * third, (i + 1) * third), rand));
}

/** Whether a move (UCI) is one of the stored answers; a stored move without a piece accepts any promotion. */
export function stormSolved(ex: PuzzleExercise, uci: string): boolean {
  return ex.accept.some((a) => a === uci || (a.length === 4 && a === uci.slice(0, 4)));
}

export type Side = "white" | "equal" | "black";

// Winning chance of White: from here one side is clearly better (about two pawns) …
const CLEAR = 0.68;
// … and this close to 50 % counts as equal. Positions in between are not asked.
const EQUAL = 0.07;

/** Who is better in a puzzle position (the player is to move there), or null when it is not clear-cut. */
export function evalAnswer(ex: Pick<PuzzleExercise, "fen" | "wp_before">): Side | null {
  const white = ex.fen.split(" ")[1] === "b" ? 1 - ex.wp_before : ex.wp_before;
  if (white >= CLEAR) return "white";
  if (white <= 1 - CLEAR) return "black";
  return Math.abs(white - 0.5) <= EQUAL ? "equal" : null;
}

export interface EvalCard {
  id: string;
  fen: string;
  answer: Side;
}

export function evalDeck(pool: readonly Exercise[], rand: () => number = Math.random): EvalCard[] {
  const cards = puzzles(pool).flatMap((ex) => {
    const answer = evalAnswer(ex);
    return answer ? [{ id: ex.id, fen: ex.fen, answer }] : [];
  });
  return shuffle(cards, rand);
}

/** A random square for Brettblick, never the one asked just before. */
export function nextSquare(prev: string | null, rand: () => number = Math.random): string {
  for (;;) {
    const sq = "abcdefgh"[Math.floor(rand() * 8)] + (Math.floor(rand() * 8) + 1);
    if (sq !== prev) return sq;
  }
}
