// Arcade (Spielen > Arcade): short games against the clock. "Wer steht besser?",
// "Was hängt?" and the check counter are dealt from the puzzles made of the
// player's own games; Sturm uses the Lichess puzzles, the others need no games.
import { Chess } from "chess.js";

import { Board } from "../tactics/board";
import { getHangingPieces } from "../tactics/hanging";
import { type Exercise, type LichessPuzzle, pickPuzzle, type PuzzleExercise } from "../training";

export const ARCADE_GAMES = ["storm", "eval", "hanging", "checks", "squares", "knight", "colors"] as const;
export type ArcadeGame = (typeof ARCADE_GAMES)[number];

export const ROUND_SECONDS: Record<ArcadeGame, number> = { storm: 180, eval: 60, hanging: 60, checks: 60, squares: 30, knight: 45, colors: 30 };
/** Games that end after LIVES mistakes; in the others a wrong tap only costs time. */
export const HAS_LIVES: Record<ArcadeGame, boolean> = { storm: true, eval: true, hanging: true, checks: true, squares: false, knight: false, colors: true };
/** Scores for bronze, silver and gold. */
export const MEDALS: Record<ArcadeGame, [number, number, number]> = {
  storm: [8, 15, 25],
  eval: [8, 14, 20],
  hanging: [6, 12, 18],
  checks: [8, 14, 20],
  squares: [10, 18, 26],
  knight: [5, 9, 13],
  colors: [12, 20, 28],
};

/** 0 = none, 1 = bronze, 2 = silver, 3 = gold. */
export function medalOf(game: ArcadeGame, score: number): 0 | 1 | 2 | 3 {
  return MEDALS[game].filter((m) => score >= m).length as 0 | 1 | 2 | 3;
}
/** Mistakes that end a round of Sturm or "Wer steht besser?". */
export const LIVES = 3;
/** Fewer positions than this make no round. */
export const MIN_DECK = 5;

export type Best = Partial<Record<ArcadeGame, number>>;
export const BEST_KEY = "arcade.best";

/** The last scores per game (newest last) with the day they were played, for the bars on the cards. */
export type History = Partial<Record<ArcadeGame, { day: string; score: number }[]>>;
export const HISTORY_KEY = "arcade.history";
export const HISTORY_SIZE = 12;

export function withRound(history: History, game: ArcadeGame, score: number, day: string): History {
  return { ...history, [game]: [...(history[game] ?? []), { day, score }].slice(-HISTORY_SIZE) };
}

/** The game featured today: the same for everyone on one day, another one the next day. */
export function gameOfDay(day: string): ArcadeGame {
  const n = Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000);
  return ARCADE_GAMES[((n % ARCADE_GAMES.length) + ARCADE_GAMES.length) % ARCADE_GAMES.length];
}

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

/** Puzzle rating Sturm asks for at its n-th puzzle: very easy at the start, a little harder with every one. */
export const stormTarget = (n: number): number => 400 + n * 40;
export const STORM_CARDS = 60;

/**
 * Sturm: rated Lichess puzzles from very easy to hard, so the first ones fall
 * in seconds. Each picked near stormTarget, then sorted so the rating never drops.
 */
export function stormDeck(all: LichessPuzzle[], rand: () => number = Math.random): LichessPuzzle[] {
  const seen: string[] = [];
  const deck: LichessPuzzle[] = [];
  for (let n = 0; n < STORM_CARDS && all.length; n++) {
    const pz = pickPuzzle(all, seen, stormTarget(n), null, rand);
    if (!pz || seen.includes(pz.id)) break;
    seen.push(pz.id);
    deck.push(pz);
  }
  return deck.sort((a, b) => a.rating - b.rating);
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

const FILES = "abcdefgh";
const at = (sq: string): [number, number] => [FILES.indexOf(sq[0]), Number(sq[1]) - 1];

/** Farbenblitz: whether a square is a light one (a1 is dark). */
export function isLight(sq: string): boolean {
  const [f, r] = at(sq);
  return (f + r) % 2 === 1;
}

const JUMPS = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];

export function knightMoves(sq: string): string[] {
  const [f, r] = at(sq);
  return JUMPS.map(([df, dr]) => [f + df, r + dr]).filter(([x, y]) => x >= 0 && x < 8 && y >= 0 && y < 8).map(([x, y]) => FILES[x] + (y + 1));
}

/** Springerjagd: the next square to reach, never the knight's own and never one jump away. */
export function knightTarget(from: string, rand: () => number = Math.random): string {
  const near = new Set([from, ...knightMoves(from)]);
  for (;;) {
    const sq = nextSquare(null, rand);
    if (!near.has(sq)) return sq;
  }
}

export interface HangingCard {
  id: string;
  fen: string;
  /** Squares of the pieces the side to move can win. */
  squares: string[];
}

/** "Was hängt?": positions where the side to move can win one to three pieces that are not defended well enough. */
export function hangingDeck(pool: readonly Exercise[], rand: () => number = Math.random): HangingCard[] {
  const cards = puzzles(pool).flatMap((ex) => {
    try {
      const board = new Board(ex.fen);
      const squares = getHangingPieces(board, !board.turn).map((h) => h.square);
      return squares.length >= 1 && squares.length <= 3 ? [{ id: ex.id, fen: ex.fen, squares }] : [];
    } catch {
      return [];
    }
  });
  return shuffle(cards, rand);
}

/** How many moves of the side to move give check (mate included). */
export function countChecks(fen: string): number {
  return new Chess(fen).moves().filter((san) => /[+#]$/.test(san)).length;
}

export interface ChecksCard {
  id: string;
  fen: string;
  /** 0, 1, 2 or 3 (= three or more). */
  answer: number;
}

/** Schach-Zähler: at most a third of the cards have no check at all, or "0" would nearly always be right. */
export function checksDeck(pool: readonly Exercise[], rand: () => number = Math.random): ChecksCard[] {
  const cards = shuffle(puzzles(pool), rand).flatMap((ex) => {
    try {
      return [{ id: ex.id, fen: ex.fen, answer: Math.min(3, countChecks(ex.fen)) }];
    } catch {
      return [];
    }
  });
  const some = cards.filter((c) => c.answer > 0);
  const none = cards.filter((c) => c.answer === 0).slice(0, Math.ceil(some.length / 2));
  return shuffle([...some, ...none], rand);
}

/** Setting: this device's account takes part in the online leaderboard. */
export const BOARD_KEY = "arcade.board";

/** One best score of one account, as the server's arcade_board() returns it. */
export interface BoardRow {
  /** Opaque, stable per account (not the user id). */
  player: string;
  name: string | null;
  game: string;
  score: number;
  me: boolean;
}

export interface Standing {
  player: string;
  name: string | null;
  me: boolean;
  points: number;
  rank: number;
}

/** Points of a score in the overall table: gold in a game = 100, so short and long games weigh the same. */
export function boardPoints(game: ArcadeGame, score: number): number {
  return Math.round((100 * score) / MEDALS[game][2]);
}

/** The table for one game (its scores) or for all ("all": sum of boardPoints); equal points share a place. */
export function standings(rows: readonly BoardRow[], game: ArcadeGame | "all"): Standing[] {
  const by = new Map<string, Standing>();
  for (const r of rows) {
    if (!(ARCADE_GAMES as readonly string[]).includes(r.game) || (game !== "all" && r.game !== game)) continue;
    const pts = game === "all" ? boardPoints(r.game as ArcadeGame, r.score) : r.score;
    const s = by.get(r.player) ?? { player: r.player, name: r.name, me: r.me, points: 0, rank: 0 };
    s.points += pts;
    by.set(r.player, s);
  }
  const list = [...by.values()].sort((a, b) => b.points - a.points || Number(b.me) - Number(a.me));
  list.forEach((s, i) => (s.rank = i > 0 && s.points === list[i - 1].points ? list[i - 1].rank : i + 1));
  return list;
}
