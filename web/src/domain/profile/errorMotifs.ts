// Error patterns: what kind of mistake each of the player's serious errors was
// (left a piece hanging, allowed a fork, missed a mate, ...), derived only from
// the stored analysis: the position, the engine's best line before the move
// and the engine's best line for the opponent after it.
//
// One error gets one pattern, the first that fits in this order: mates first
// (they decide games), then what the opponent's best answer does (material
// left hanging, a fork, pin or skewer), then what the player's own best move
// would have done (a missed fork or other win), then the phase. The opponent's
// answer comes before the player's missed chance because a move that hangs a
// piece is remembered as the hanging piece, even if a better move existed too.

import { Board, type Color, KING, type Move, moveFromUci, PAWN, WHITE } from "../tactics/board";
import { pieceValue } from "../tactics/board_utils";
import { TacticalTheme } from "../tactics/constants";
import { isPieceHanging } from "../tactics/hanging";
import { detectTacticalMotifs } from "../tactics/motifs";
import type { MoveData } from "../types";

export type ErrorMotif =
  | "mate_allowed"
  | "mate_missed"
  | "hung_piece"
  | "fork_allowed"
  | "pin_allowed"
  | "skewer_allowed"
  | "tactic_allowed"
  | "fork_missed"
  | "tactic_missed"
  | "endgame"
  | "positional";

export const ERROR_MOTIFS: readonly ErrorMotif[] = [
  "hung_piece",
  "fork_allowed",
  "pin_allowed",
  "skewer_allowed",
  "tactic_allowed",
  "mate_allowed",
  "fork_missed",
  "tactic_missed",
  "mate_missed",
  "endgame",
  "positional",
];

// A pawn left en prise is a small slip; "eingestellt" means a piece (minor or more).
const MIN_HUNG_VALUE = 3;
// A forced mate further away than this is not something a club player "overlooks".
const MAX_MATE_DISTANCE = 5;

interface Mate {
  /** Mate in n for the side that moves the error (positive) or against it (negative). */
  forMover: number | null;
}

function mateFor(mate: number | null | undefined, moverWhite: boolean): Mate {
  if (mate === null || mate === undefined || mate === 0) return { forMover: null };
  return { forMover: moverWhite ? mate : -mate };
}

function legalMove(board: Board, uci: string | null | undefined): Move | null {
  if (!uci) return null;
  try {
    const m = moveFromUci(uci);
    return board.isLegal(m) ? m : null;
  } catch {
    return null;
  }
}

/**
 * Tactical motifs `color` executes along `line` (UCI from `board`): its first
 * and its second move, so a check followed by a fork counts as a fork.
 */
function lineMotifs(board: Board, line: readonly string[], color: Color): Set<string> {
  const found = new Set<string>();
  const b = board.copy();
  for (let i = 0; i < Math.min(line.length, 3); i++) {
    const m = legalMove(b, line[i]);
    if (!m) break;
    const before = b.copy();
    b.push(m);
    if (i % 2 === 0) for (const motif of detectTacticalMotifs(before, b, m, color)) found.add(motif);
  }
  return found;
}

/** Value of the hanging piece of `victim` that `capture` takes, 0 if it takes none. */
function takesHanging(board: Board, capture: Move | null, victim: Color, lastMove: Move | null, boardBefore: Board | null): number {
  if (!capture) return 0;
  const target = board.pieceAt(capture.to);
  if (!target || target.color !== victim || target.type === KING || target.type === PAWN) return 0;
  if (!isPieceHanging(board, capture.to, victim, lastMove, boardBefore)) return 0;
  return pieceValue(board, capture.to);
}

const ALLOWED: Partial<Record<string, ErrorMotif>> = {
  [TacticalTheme.FORK]: "fork_allowed",
  [TacticalTheme.PIN]: "pin_allowed",
  [TacticalTheme.SKEWER]: "skewer_allowed",
  [TacticalTheme.DISCOVERED_ATTACK]: "tactic_allowed",
  [TacticalTheme.BACK_RANK]: "tactic_allowed",
};

/**
 * Pattern of one serious error. `move` is the error, `next` the opponent's
 * move after it (its fen_before is the position after the error and its
 * engine line is the opponent's best answer); `phase` is the phase of the error.
 */
export function classifyErrorMotif(move: MoveData, next: MoveData | undefined, phase: string): ErrorMotif {
  let before: Board;
  try {
    before = new Board(move.fen_before);
  } catch {
    return phase === "endgame" ? "endgame" : "positional";
  }
  const moverWhite = before.turn === WHITE;
  const me: Color = before.turn;
  const played = legalMove(before, move.uci);
  if (!played) return phase === "endgame" ? "endgame" : "positional";
  const after = before.copy();
  after.push(played);

  // Mates: the score after the move (the opponent's search) against the one before.
  const mateBefore = mateFor(move.eval_before_mate, moverWhite).forMover;
  const afterMate = next?.eval_before_mate ?? move.eval_after_mate;
  const mateAfter = mateFor(afterMate, moverWhite).forMover;
  if (mateAfter !== null && mateAfter < 0 && -mateAfter <= MAX_MATE_DISTANCE && !(mateBefore !== null && mateBefore < 0)) {
    return "mate_allowed";
  }
  if (mateBefore !== null && mateBefore > 0 && mateBefore <= MAX_MATE_DISTANCE && !(mateAfter !== null && mateAfter > 0)) {
    return "mate_missed";
  }

  // What the opponent's best answer does.
  const reply = next?.pv?.length ? next.pv : next?.best_move ? [next.best_move] : [];
  if (reply.length) {
    const answer = legalMove(after, reply[0]);
    if (takesHanging(after, answer, me, played, before) >= MIN_HUNG_VALUE) return "hung_piece";
    const motifs = lineMotifs(after, reply, !me);
    for (const theme of [TacticalTheme.FORK, TacticalTheme.PIN, TacticalTheme.SKEWER, TacticalTheme.DISCOVERED_ATTACK, TacticalTheme.BACK_RANK]) {
      if (motifs.has(theme)) return ALLOWED[theme]!;
    }
  }

  // What the player's own best move would have done.
  const best = move.pv?.length ? move.pv : move.best_move ? [move.best_move] : [];
  if (best.length && best[0] !== move.uci) {
    const motifs = lineMotifs(before, best, me);
    if (motifs.has(TacticalTheme.FORK)) return "fork_missed";
    if (motifs.has(TacticalTheme.PIN) || motifs.has(TacticalTheme.SKEWER) || motifs.has(TacticalTheme.DISCOVERED_ATTACK) || motifs.has(TacticalTheme.BACK_RANK)) {
      return "tactic_missed";
    }
    if (takesHanging(before, legalMove(before, best[0]), !me, null, null) >= MIN_HUNG_VALUE) return "tactic_missed";
  }

  return phase === "endgame" ? "endgame" : "positional";
}

/**
 * Training area that practises each pattern: errors that gave the opponent
 * something are drilled as blunder checks, missed wins as chances.
 */
export const MOTIF_TRAINING: Record<ErrorMotif, "blunder" | "chance" | "endgame"> = {
  mate_allowed: "blunder",
  hung_piece: "blunder",
  fork_allowed: "blunder",
  pin_allowed: "blunder",
  skewer_allowed: "blunder",
  tactic_allowed: "blunder",
  positional: "blunder",
  mate_missed: "chance",
  fork_missed: "chance",
  tactic_missed: "chance",
  endgame: "endgame",
};
