// Keeps a real board and the game on screen together: reads a move from what
// the board sees, and decides which squares to light so the person can follow
// a computer move or put the board right again. Pure; the hook in
// ui/play/eboard/useBoardSync.ts feeds it.
import { Chess } from "chess.js";

import { placementOf, squareName } from "./chesslink";

export type BoardRead =
  /** Board and game agree. */
  | { kind: "same" }
  /** The board shows the game after this legal move. */
  | { kind: "move"; uci: string }
  /** The board shows the position before the last move again: the person took it back on the board. */
  | { kind: "back" }
  /** One of the mover's pieces is lifted, nothing else changed. */
  | { kind: "lifted"; from: string }
  /** Anything else: these squares differ (a move in progress, or a mistake). */
  | { kind: "diff"; squares: string[] };

export type Reaction = "fast" | "normal" | "safe";
/** How long the board must stand still before a move counts: slower is safer against pieces slid across or held above a square. */
export const REACTION_MS: Record<Reaction, number> = { fast: 450, normal: 1000, safe: 1600 };

/** LED patterns, one bit per time slot (b7 first). */
export const LED = { steady: 0xff, from: 0xf0, to: 0x0f, fast: 0xcc, flicker: 0xaa } as const;

const squareIndex = (sq: string): number => (8 - Number(sq[1])) * 8 + (sq.charCodeAt(0) - 97);

export function diffSquares(a: string, b: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < 64; i++) if (a[i] !== b[i]) out.push(squareName(i));
  return out;
}

/** A pawn on its last rank counts as a queen: without a spare queen people promote with the pawn itself. */
export const normalizePromotions = (real: string): string => real.slice(0, 8).replace(/P/g, "Q") + real.slice(8, 56) + real.slice(56).replace(/p/g, "q");

/**
 * What the board (`real`, FEN order) says about the game at `fen`. Moves are only read when `canMove`.
 * `undoFen`: the position a take-back would return to; the board showing it reads as "back".
 */
export function readBoard(fen: string, real: string, canMove: boolean, undoFen?: string | null): BoardRead {
  const game = placementOf(fen);
  const seen = normalizePromotions(real);
  if (seen === game) return { kind: "same" };
  if (undoFen && seen === placementOf(undoFen)) return { kind: "back" };
  const diff = diffSquares(game, seen);
  if (canMove) {
    for (const m of new Chess(fen).moves({ verbose: true })) {
      if (placementOf(m.after) === seen) return { kind: "move", uci: m.from + m.to + (m.promotion ?? "") };
    }
    if (diff.length === 1) {
      const i = squareIndex(diff[0]);
      const piece = game[i];
      const white = fen.split(" ")[1] !== "b";
      const mine = piece !== "." && (piece === piece.toUpperCase()) === white;
      if (mine && seen[i] === ".") return { kind: "lifted", from: diff[0] };
    }
  }
  return { kind: "diff", squares: diff };
}

/** Squares a move changes: from and to, plus the rook of a castle and the pawn taken en passant. */
export function moveSquares(fenBefore: string, uci: string): string[] {
  try {
    const m = new Chess(fenBefore).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    return diffSquares(placementOf(fenBefore), placementOf(m.after));
  } catch {
    return [];
  }
}

export interface LightPlan {
  read: BoardRead;
  /** The game position the board should show. */
  fen: string;
  /** Squares of the last move the board still has to follow (a computer move), or null. */
  guide: string[] | null;
  /** The board trails the game (or has been wrong for a while): show what to correct now. */
  urgent: boolean;
  /** Good target squares for a lifted piece (move help), best first. */
  assist?: string[];
}

/**
 * Squares to light and how. Following a move: a piece leaves a blinking square
 * and goes where the light blinks in the opposite beat. Correcting: the wrong
 * squares flash. Otherwise dark, so the lights never distract during play.
 */
export function boardLights(p: LightPlan): Record<string, number> {
  const { read } = p;
  if (read.kind === "same" || read.kind === "move" || read.kind === "back") return {};
  const squares = read.kind === "diff" ? read.squares : [read.from];
  const game = placementOf(p.fen);
  const out: Record<string, number> = {};
  if (p.guide && squares.every((s) => p.guide!.includes(s))) {
    // Every square of the move stays lit until the board shows the result.
    for (const s of p.guide) out[s] = game[squareIndex(s)] === "." ? LED.from : LED.to;
    return out;
  }
  if (p.urgent || p.guide) {
    for (const s of squares) out[s] = LED.fast;
    return out;
  }
  if (read.kind === "lifted" && p.assist?.length) {
    out[read.from] = LED.steady;
    for (const s of p.assist) out[s] = LED.from;
  }
  return out;
}

/** LED frame of a wave running across the board (81 patterns), for a brilliant move or a win. */
export function waveLeds(): number[] {
  return Array.from({ length: 81 }, (_, k) => {
    const c = Math.floor(k / 9);
    return ((0xc0 >> c % 8) | (0xc0 << (8 - (c % 8)))) & 0xff;
  });
}
