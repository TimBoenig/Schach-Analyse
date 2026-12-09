// Judges one move of the player with the same classifier the game analysis
// uses, so "Fehler" means the same here as in a reviewed game. The engine is
// reached through a port: the coach itself never touches a worker.
import { Chess } from "chess.js";

import { explainMoveDetailed } from "../explain";
import { judgeMove, moverLoss, terminalScore, whiteScore } from "../live";
import { classifyFenPhase } from "../tactics/phase";
import type { Classification, MoveData } from "../types";
import { themeOf } from "./theme";
import type { EnginePort, PlayedMove, Verdict } from "./types";

export interface JudgeOptions {
  /** The move before this one (the opponent's), to tell a recapture from a free capture. */
  previous?: PlayedMove | null;
  /** True when the position after the move is in the opening book. */
  inBook?: boolean;
  /** Search width: the engine lines the verdict and the reply are read from. */
  parentLines?: number;
  replyLines?: number;
}

const sanOf = (fen: string, uci: string): string | null => {
  try {
    return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san;
  } catch {
    return null;
  }
};

/** Mate distance from the mover's view: positive = the mover mates, negative = the mover is mated. */
function moverMate(fenBefore: string, whiteMate: number | null): number | null {
  if (whiteMate === null) return null;
  return fenBefore.split(" ")[1] === "b" ? -whiteMate : whiteMate;
}

/**
 * Rates `move` and explains it. Returns null when the engine gave no lines or
 * the move is illegal, so the caller can simply stay silent.
 */
export async function judgePlayed(port: EnginePort, move: PlayedMove, opts: JudgeOptions = {}): Promise<Verdict | null> {
  const parent = await port.lines(move.fenBefore, opts.parentLines ?? 3);
  if (!parent.length || !parent[0].pv.length) return null;
  const terminal = terminalScore(move.fenAfter);
  const child = terminal ? [] : await port.lines(move.fenAfter, opts.replyLines ?? 4);
  const after = terminal ?? whiteScore(move.fenAfter, child[0]);
  if (!after) return null;
  const judged: MoveData | null = judgeMove(move.fenBefore, move.uci, parent, after);
  if (!judged) return null;

  const white = move.fenBefore.split(" ")[1] !== "b";
  const winBefore = white ? judged.win_chance_before : 1 - judged.win_chance_before;
  const winAfter = white ? judged.win_chance_after : 1 - judged.win_chance_after;
  let classification: Classification = judged.classification;
  // A sound move inside the opening book is "Book" unless it is something better.
  if (opts.inBook && (classification === "Best" || classification === "Excellent" || classification === "Good")) classification = "Book";

  const bestUci = parent[0].pv[0] ?? null;
  const replyUci = child[0]?.pv[0] ?? null;
  const mateAfter = moverMate(move.fenBefore, judged.eval_after_mate);
  const ply = ((Number(move.fenBefore.split(" ")[5]) || 1) - 1) * 2 + (white ? 0 : 1);
  const phase = classifyFenPhase(move.fenBefore, ply);

  const explanation = explainMoveDetailed({
    fenBefore: move.fenBefore,
    uci: move.uci,
    bestPv: parent[0].pv,
    replyPv: child[0]?.pv ?? [],
    mateBefore: judged.eval_before_mate,
    mateAfter: judged.eval_after_mate,
    classification: judged.classification,
    previousMove: opts.previous ? { uci: opts.previous.uci, san: opts.previous.san } : undefined,
    winBefore,
    winAfter,
  });

  const before = new Chess(move.fenBefore);
  const legal = before.moves({ verbose: true });
  const played = legal.find((m) => m.from === move.uci.slice(0, 2) && m.to === move.uci.slice(2, 4) && (m.promotion ?? "") === (move.uci[4] ?? ""));
  const matedIn = mateAfter !== null && mateAfter < 0 ? -mateAfter : null;

  return {
    uci: move.uci,
    san: move.san,
    fenBefore: move.fenBefore,
    fenAfter: move.fenAfter,
    moveNumber: Number(move.fenBefore.split(" ")[5]) || 1,
    ply,
    mover: white ? "white" : "black",
    classification,
    loss: moverLoss(judged),
    winBefore,
    winAfter,
    bestUci,
    bestSan: bestUci ? sanOf(move.fenBefore, bestUci) : null,
    replyUci,
    replySan: replyUci && !terminal ? sanOf(move.fenAfter, replyUci) : null,
    isBest: bestUci === move.uci,
    matesIn: mateAfter !== null && mateAfter > 0 ? mateAfter : null,
    matedIn,
    checkmate: move.san.endsWith("#"),
    gaveCheck: move.san.includes("+") || move.san.endsWith("#"),
    captured: !!played?.captured,
    castled: !!played && (played.isKingsideCastle() || played.isQueensideCastle()),
    promoted: !!played?.promotion,
    forced: legal.length === 1,
    recapture: !!opts.previous && opts.previous.uci.slice(2, 4) === move.uci.slice(2, 4),
    phase,
    theme: themeOf({ fenBefore: move.fenBefore, uci: move.uci, replyUci, bestUci, classification, phase, matedIn }),
    reasons: explanation.lines,
    arrows: explanation.arrows,
    squares: explanation.squares,
    replyLines: child,
  };
}
