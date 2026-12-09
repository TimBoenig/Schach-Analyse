// The seam between the play screen and whoever sits on the other side of the
// board. The play screen only knows this shape: it picks an OpponentDef from the
// registry, asks it for every reply (`pickMove`) and renders its optional side
// panel. Bots (src/domain/bots) and the teaching coach register here.
import type { ComponentType } from "preact";

export type { DrawAnswer, PickContext, PickResult, PlayColor, PlayedMove } from "../../domain/play/types";
import type { EndReason } from "../../domain/play/game";
import type { DrawAnswer, PickContext, PickResult, PlayColor, PlayedMove } from "../../domain/play/types";

/** Props of the optional side panel (the coach's column); it only reads the game. */
export interface OpponentPanelProps {
  fen: string;
  history: PlayedMove[];
  myColor: PlayColor;
  gameOver: boolean;
  /** Lets the panel show a hint arrow on the board (uci) or clear it (null). */
  onHint?: (uci: string | null) => void;
  /** Takes the last move (pair) back, like the Zurück button. */
  onTakeback?: () => void;
}

export interface OpponentDef {
  id: string;
  /** "standard" = graded by strength, "special" = a personality, "coach" = the teaching opponent, "engine" = strength set with a slider. */
  kind: "standard" | "special" | "coach" | "engine";
  name: string;
  /** Short title under the name ("Die Brillante"). */
  title?: string;
  /** One sentence on how it plays, in the viewer's language. */
  tagline: string;
  /** Rough playing strength for the picker; null when it adapts. */
  elo: number | null;
  /** Short playing-style label shown as a badge on the card ("Schlägt nie"). */
  trait?: string;
  /** A line the character says when the game starts; the card shows it as its motto. */
  quote?: string;
  /** Portrait: a chess piece letter and a hue (0-360) the card is tinted with. */
  glyph: "p" | "n" | "b" | "r" | "q" | "k";
  hue: number;
  pickMove(ctx: PickContext): Promise<PickResult>;
  /** Answer to a draw offer; without it the opponent declines. */
  answerDraw?(info: { ply: number; myColor: PlayColor; lastWinChance: number | null }): DrawAnswer;
  /** Called once per game, before the first move; lets the opponent greet. */
  start?(info: { myColor: PlayColor }): { say?: string } | void;
  /** Called with the final result line of the game (for a farewell). */
  finish?(result: { winner: PlayColor | null; reason: EndReason; reasonText: string; myColor: PlayColor }): { say?: string } | void;
  /** Side panel rendered beside (phones: below) the board while this opponent is chosen. */
  Panel?: ComponentType<OpponentPanelProps>;
}

const registry = new Map<string, OpponentDef>();

export function registerOpponent(def: OpponentDef): void {
  registry.set(def.id, def);
}

export const getOpponent = (id: string): OpponentDef | undefined => registry.get(id);
export const listOpponents = (): OpponentDef[] => [...registry.values()];
