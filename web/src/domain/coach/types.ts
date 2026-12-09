// Shared shapes of the coach: what the engine port delivers, how a move is
// judged, and what Lucena says about it.
import type { Classification, PvLine } from "../types";
import type { IdeaArrow } from "../explain";
import type { TipTheme } from "./lines/tips";

export type Phase = "opening" | "middlegame" | "endgame";
export type Mood = "happy" | "think" | "wow" | "sad";

/** Engine lines for a position, relative to the side to move, best first. */
export interface EnginePort {
  lines(fen: string, multiPv: number): Promise<PvLine[]>;
}

/** One played half-move; the same shape the play screen hands every opponent. */
export interface PlayedMove {
  uci: string;
  san: string;
  fenBefore: string;
  fenAfter: string;
  by: "me" | "opp";
}

export interface Verdict {
  uci: string;
  san: string;
  fenBefore: string;
  fenAfter: string;
  /** Number of the full move (1 for the first white and black move). */
  moveNumber: number;
  ply: number;
  mover: "white" | "black";
  classification: Classification;
  /** Win chance (0..1) the mover gave away. */
  loss: number;
  /** Mover's win chance before and after the move. */
  winBefore: number;
  winAfter: number;
  bestUci: string | null;
  bestSan: string | null;
  /** The engine's best answer to the played move. */
  replyUci: string | null;
  replySan: string | null;
  /** True when the played move is the engine's first choice. */
  isBest: boolean;
  /** The opponent's mating threat or mate delivered, from the mover's view. */
  matesIn: number | null;
  matedIn: number | null;
  checkmate: boolean;
  gaveCheck: boolean;
  captured: boolean;
  castled: boolean;
  promoted: boolean;
  /** Only one legal move existed. */
  forced: boolean;
  recapture: boolean;
  phase: Phase;
  theme: TipTheme;
  /** Concrete sentences from the move explanation, in the page's language. */
  reasons: string[];
  arrows: IdeaArrow[];
  squares: string[];
  /** Engine lines after the move (side to move = the opponent), for choosing the reply. */
  replyLines: PvLine[];
}

export type NoteKind = "verdict" | "own" | "hint" | "info" | "start" | "end";

export interface CoachNote {
  id: number;
  kind: NoteKind;
  /** Index of the move in the game's move list this note belongs to. */
  ply: number;
  /** The move the note is about (verdicts only). */
  san: string | null;
  classification: Classification;
  mood: Mood;
  /** Lucena's reaction, one sentence. */
  headline: string;
  /** Concrete reasons, most important first. */
  reasons: string[];
  /** Extra remark about a run of moves ("third strong move in a row"). */
  extra: string | null;
  tip: string | null;
  theme: TipTheme | null;
  arrows: IdeaArrow[];
  squares: string[];
  /** The better move, when there was one. */
  better: { san: string; uci: string } | null;
  /** Offer to take the move back, in Lucena's words; null when none is offered. */
  takeback: string | null;
}

/** How much Lucena says. */
export type Intensity = "brief" | "normal" | "detailed";
