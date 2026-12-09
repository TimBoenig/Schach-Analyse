// Data shared by the play screen and whoever plays the other side (a bot, the coach).
export type PlayColor = "white" | "black";

/** One half-move of the running game. `by` is who played it: the person at the board or the opponent. */
export interface PlayedMove {
  uci: string;
  san: string;
  fenBefore: string;
  fenAfter: string;
  by: "me" | "opp";
}

export interface PickContext {
  fen: string;
  history: PlayedMove[];
  /** The colour the person plays; the opponent has the other one. */
  myColor: PlayColor;
  /** Milliseconds left on each clock, null in an untimed game. */
  clockMs: { me: number; opp: number } | null;
  /** Increment per move in milliseconds (0 when none). */
  incrementMs: number;
  /** Aborted when the game ends or the person takes a move back while the opponent thinks. */
  signal: AbortSignal;
}

export interface PickResult {
  uci: string;
  /** A line the opponent says with this move (speech bubble). Already in the viewer's language. */
  say?: string;
  /** How long a human would have taken; the play screen waits for what is left of it. */
  thinkMs?: number;
  /** The opponent's own winning chance after this move (0..1), if it knows; used to answer draw offers. */
  winChance?: number;
}

export interface DrawAnswer {
  accept: boolean;
  say?: string;
}
