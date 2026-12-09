// The seam between the play screen and whoever sits on the other side of the
// board. The play screen only knows this shape: it picks an OpponentDef from the
// registry, asks it for every reply (`pickMove`) and renders its optional side
// panel. Bots (src/domain/bots) and the teaching coach register here.
import type { ComponentType } from "preact";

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
}

/** Props of the optional side panel (the coach's column); it only reads the game. */
export interface OpponentPanelProps {
  fen: string;
  history: PlayedMove[];
  myColor: PlayColor;
  gameOver: boolean;
  /** Lets the panel show a hint arrow on the board (uci) or clear it (null). */
  onHint?: (uci: string | null) => void;
}

export interface OpponentDef {
  id: string;
  /** "standard" = graded by strength, "special" = a personality, "coach" = the teaching opponent. */
  kind: "standard" | "special" | "coach";
  name: string;
  /** One sentence on how it plays, in the viewer's language. */
  tagline: string;
  /** Rough playing strength for the picker; null when it adapts. */
  elo: number | null;
  /** Portrait: a chess piece letter and a hue (0-360) the card is tinted with. */
  glyph: "p" | "n" | "b" | "r" | "q" | "k";
  hue: number;
  pickMove(ctx: PickContext): Promise<PickResult>;
  /** Called once per game, before the first move; lets the opponent greet. */
  start?(info: { myColor: PlayColor }): { say?: string } | void;
  /** Called with the final result line of the game (for a farewell). */
  finish?(result: { winner: PlayColor | null; reason: string; myColor: PlayColor }): { say?: string } | void;
  /** Side panel rendered beside (phones: below) the board while this opponent is chosen. */
  Panel?: ComponentType<OpponentPanelProps>;
}

const registry = new Map<string, OpponentDef>();

export function registerOpponent(def: OpponentDef): void {
  registry.set(def.id, def);
}

export const getOpponent = (id: string): OpponentDef | undefined => registry.get(id);
export const listOpponents = (): OpponentDef[] => [...registry.values()];
