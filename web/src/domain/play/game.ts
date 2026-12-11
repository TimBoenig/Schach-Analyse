// Rules and record of a game played on the play screen: how it ends, and the
// PGN that goes into the library afterwards.
import { Chess } from "chess.js";

import type { PlayColor, PlayedMove } from "./types";

export type EndReason = "checkmate" | "stalemate" | "insufficient" | "repetition" | "fifty" | "resign" | "timeout" | "agreement";

export interface Outcome {
  /** null = draw. */
  winner: PlayColor | null;
  reason: EndReason;
}

/** Ends of the game that the board itself decides; null while it goes on. Threefold repetition is a draw at once. */
export function boardOutcome(chess: Chess): Outcome | null {
  if (chess.isCheckmate()) return { winner: chess.turn() === "w" ? "black" : "white", reason: "checkmate" };
  if (chess.isStalemate()) return { winner: null, reason: "stalemate" };
  if (chess.isInsufficientMaterial()) return { winner: null, reason: "insufficient" };
  if (chess.isThreefoldRepetition()) return { winner: null, reason: "repetition" };
  if (chess.isDrawByFiftyMoves()) return { winner: null, reason: "fifty" };
  return null;
}

/** A side that runs out of time loses, unless the other side cannot win by any sequence of moves. */
export function timeoutOutcome(chess: Chess, loser: PlayColor): Outcome {
  const winner: PlayColor = loser === "white" ? "black" : "white";
  const board = chess.board().flat().filter(Boolean);
  const color = winner === "white" ? "w" : "b";
  const mating = board.filter((p) => p!.color === color && p!.type !== "k");
  // Only a bare king or a single minor piece cannot mate: that is a draw, not a win on time.
  const bare = mating.length === 0 || (mating.length === 1 && (mating[0]!.type === "n" || mating[0]!.type === "b"));
  return { winner: bare ? null : winner, reason: "timeout" };
}

export const resultTag = (o: Outcome): string => (o.winner === "white" ? "1-0" : o.winner === "black" ? "0-1" : "1/2-1/2");

export interface PgnMeta {
  white: string;
  black: string;
  event: string;
  /** Which side is a computer: marked with the BOT title so statistics leave the game out. None for two people at a board. */
  botColor?: PlayColor;
  /** Base seconds and increment seconds, null for no clock. */
  timeControl: { base: number; inc: number } | null;
  date?: Date;
  /** Clock times in seconds after each of the moves (index = ply), if the game had clocks. */
  clocks?: (number | null)[];
  outcome: Outcome | null;
}

const TERMINATION: Record<EndReason, string> = {
  checkmate: "Normal",
  stalemate: "Normal",
  insufficient: "Normal",
  repetition: "Normal",
  fifty: "Normal",
  resign: "Resignation",
  timeout: "Time forfeit",
  agreement: "Draw agreed",
};

const pad = (n: number) => String(n).padStart(2, "0");

const clockText = (s: number) => {
  const total = Math.max(0, Math.round(s * 10) / 10);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  return `${h}:${pad(m)}:${(total % 60).toFixed(1).padStart(4, "0")}`;
};

/** PGN of a finished (or abandoned) game, with [%clk] comments when clock times are known. */
export function toPgn(moves: PlayedMove[], meta: PgnMeta, startFen?: string): string {
  const d = meta.date ?? new Date();
  const head: [string, string][] = [
    ["Event", meta.event],
    ["Site", "EndGameKing"],
    ["Date", `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`],
    ["Round", "-"],
    ["White", meta.white],
    ["Black", meta.black],
    ["Result", meta.outcome ? resultTag(meta.outcome) : "*"],
    ...(meta.botColor ? [[meta.botColor === "white" ? "WhiteTitle" : "BlackTitle", "BOT"] as [string, string]] : []),
    ["TimeControl", meta.timeControl ? `${meta.timeControl.base}${meta.timeControl.inc ? `+${meta.timeControl.inc}` : ""}` : "-"],
  ];
  if (meta.outcome) head.push(["Termination", TERMINATION[meta.outcome.reason]]);
  if (startFen && startFen !== new Chess().fen()) head.push(["SetUp", "1"], ["FEN", startFen]);
  const text: string[] = [];
  moves.forEach((m, i) => {
    const white = m.fenBefore.split(" ")[1] !== "b";
    const no = m.fenBefore.split(" ")[5];
    if (white) text.push(`${no}.`);
    else if (i === 0) text.push(`${no}...`);
    text.push(m.san);
    const clk = meta.clocks?.[i];
    if (clk !== undefined && clk !== null) text.push(`{ [%clk ${clockText(clk)}] }`);
  });
  text.push(meta.outcome ? resultTag(meta.outcome) : "*");
  return `${head.map(([k, v]) => `[${k} "${v.replaceAll('"', "'")}"]`).join("\n")}\n\n${text.join(" ")}\n`;
}

/** Material the side has captured from the other side, for the strips beside the board (by piece type). */
export function capturedBy(fen: string): { white: string[]; black: string[]; balance: number } {
  const start: Record<string, number> = { p: 8, n: 2, b: 2, r: 2, q: 1 };
  const have = { w: { p: 0, n: 0, b: 0, r: 0, q: 0 }, b: { p: 0, n: 0, b: 0, r: 0, q: 0 } } as Record<"w" | "b", Record<string, number>>;
  for (const row of new Chess(fen).board())
    for (const p of row) if (p && p.type !== "k") have[p.color][p.type]++;
  const value: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };
  const out = { white: [] as string[], black: [] as string[], balance: 0 };
  for (const type of ["q", "r", "b", "n", "p"]) {
    // Promotions can make a side own more than it started with: nothing was captured then.
    const lostWhite = Math.max(0, start[type] - have.w[type]);
    const lostBlack = Math.max(0, start[type] - have.b[type]);
    for (let i = 0; i < lostBlack; i++) out.white.push(type);
    for (let i = 0; i < lostWhite; i++) out.black.push(type);
    out.balance += (have.w[type] - have.b[type]) * value[type];
  }
  return out;
}
