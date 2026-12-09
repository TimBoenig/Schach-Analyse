import type { Selection } from "./pick";

/** Lines a bot says. Every text is already translated (they are built with t()). */
export interface Voice {
  greet: string[];
  /** After a move that was very much in character (the sacrifice, the check, the trade). */
  flavor?: string[];
  capture?: string[];
  check?: string[];
  /** The person's last move was a mistake. */
  blunder: string[];
  /** The person's last move was strong. */
  strong?: string[];
  /** The bot is clearly losing. */
  losing: string[];
  /** The bot is clearly winning. */
  winning?: string[];
  win: string[];
  lose: string[];
  draw: string[];
  /** The bot just changed its mood (see BotSpec.phase). */
  shift?: string[];
}

export interface SearchPlan {
  depth: number;
  /** Upper limit for one search; the search ends earlier at `depth`. */
  movetimeMs?: number;
  multiPv: number;
}

export interface PlanEnv {
  ply: number;
  pieces: number;
  /** The bot's winning chance of the previous move, if known. */
  wp: number | null;
  clockMs: number | null;
}

export interface Pace {
  /** Thinking time range for an ordinary move (ms). */
  minMs: number;
  maxMs: number;
  /** Share of the remaining clock a long think may take (0 = ignores the clock). */
  clockShare?: number;
}

export interface BotSpec {
  id: string;
  kind: "standard" | "special" | "engine";
  name: string;
  /** Short title under the name ("Die Brillante"). */
  title: string;
  /** What makes it special, one sentence. */
  tagline: string;
  /** Playing style in two or three words, shown as a badge ("Schlägt nie"). */
  trait?: string;
  /** Rough playing strength; null = full engine strength. */
  elo: number | null;
  glyph: "p" | "n" | "b" | "r" | "q" | "k";
  hue: number;
  plan: SearchPlan | ((env: PlanEnv) => SearchPlan);
  selection: Selection | ((env: { bestWp: number; ply: number }) => Selection);
  /** Plays opening-book moves (variety) for the first plies. */
  bookPlies?: number;
  /** Plays a named opening: regular expressions over book names, per colour of the bot. */
  repertoire?: { white: OpeningFamily[]; black: OpeningFamily[] };
  pace: Pace;
  voice: Voice;
  /** A split personality: the number of the mood for a half-move; a change of mood triggers the `shift` lines. */
  phase?: (ply: number) => number;
  /** Gives a piece away once or twice per game (the generous bot). */
  gifts?: { max: number; fromPly: number; chance: number };
  /** Draw offers: accepted from this half-move on while the bot's winning chance is at most `maxWp` (default 24 / 0.5). */
  draw?: { fromPly: number; maxWp: number };
}

export interface OpeningFamily {
  /** Matches the English book names ("Sicilian Defense: Najdorf Variation"). */
  match: RegExp;
  /** Name as the bot announces it. */
  label: string;
}
