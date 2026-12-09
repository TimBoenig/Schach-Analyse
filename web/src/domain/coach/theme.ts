// Which lesson a move belongs to: the hanging piece, the fork that followed,
// the missed castling. The theme picks the tip and is counted over the game, so
// Lucena can say "that is the second time" about the same kind of mistake.
import { type Board as TBoard, Board, moveFromUci, type Move } from "../tactics/board";
import { getHangingPieces } from "../tactics/hanging";
import { detectTacticalMotifs } from "../tactics/motifs";
import { TacticalTheme } from "../tactics/constants";
import { describeIdea } from "../explainCauses";
import type { Classification } from "../types";
import type { TipTheme } from "./lines/tips";
import type { Phase } from "./types";

const ERRORS = new Set<Classification>(["Inaccuracy", "Mistake", "Miss", "Blunder"]);
export const isError = (c: Classification): boolean => ERRORS.has(c);

const MOTIF_THEME: Record<string, TipTheme> = {
  [TacticalTheme.FORK]: "fork",
  [TacticalTheme.PIN]: "pin",
  [TacticalTheme.SKEWER]: "skewer",
  [TacticalTheme.DISCOVERED_ATTACK]: "discovered",
  [TacticalTheme.BACK_RANK]: "backrank",
};

function play(board: TBoard, move: Move): TBoard | null {
  try {
    const next = board.copy();
    next.push(move);
    return next;
  } catch {
    return null;
  }
}

function motifTheme(before: TBoard, move: Move, color: boolean): TipTheme | null {
  const after = play(before, move);
  if (!after) return null;
  for (const m of detectTacticalMotifs(before, after, move, color)) {
    const th = MOTIF_THEME[m];
    if (th) return th;
  }
  return null;
}

export interface ThemeInput {
  fenBefore: string;
  uci: string;
  replyUci: string | null;
  bestUci: string | null;
  classification: Classification;
  phase: Phase;
  /** The mover gets mated (mate in n against them). */
  matedIn: number | null;
}

/** The lesson of a move: for errors what went wrong, for good moves what the move was about. */
export function themeOf(i: ThemeInput): TipTheme {
  let before: TBoard;
  let move: Move;
  try {
    before = new Board(i.fenBefore);
    move = moveFromUci(i.uci);
  } catch {
    return "positional";
  }
  const color = before.turn;
  const after = play(before, move);
  if (!after) return "positional";

  if (isError(i.classification)) {
    // What the opponent's best reply does is the most telling cause.
    if (i.replyUci) {
      try {
        const reply = moveFromUci(i.replyUci);
        if (after.isLegal(reply)) {
          const t = motifTheme(after, reply, !color);
          if (t) return t;
        }
      } catch {
        // an unreadable reply only means the cause is read from the position instead
      }
    }
    if (i.matedIn !== null) return "mate";
    if (getHangingPieces(after, color, move, before).length) return "hanging";
    // A missed tactic: the engine's move would have set one up.
    if (i.bestUci && i.classification === "Miss") {
      try {
        const best = moveFromUci(i.bestUci);
        if (before.isLegal(best)) {
          const t = motifTheme(before, best, color);
          if (t) return t;
        }
      } catch {
        // fall through to the phase
      }
      return "tactics";
    }
    if (i.phase === "opening") return "development";
    if (i.phase === "endgame") return "endgame";
    return "positional";
  }

  // Good moves: what they were about.
  const idea = describeIdea(before, move);
  switch (idea.kind) {
    case "castle":
      return "kingsafety";
    case "develop":
      return "development";
    case "center-pawn":
    case "central-piece":
      return "center";
    case "capture":
      return "material";
    case "promote":
      return "passedpawn";
    case "attack":
    case "check":
      return "tactics";
    case "king":
      return i.phase === "endgame" ? "endgame" : "kingsafety";
    default:
      return i.phase === "opening" ? "development" : i.phase === "endgame" ? "endgame" : "positional";
  }
}
