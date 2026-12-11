// How a bot chooses among the moves the engine offers.
//
// The engine gives the best few moves of a position (MultiPV, scores from the
// side to move). A bot is a rule for choosing among them:
//
//   score(move) = -loss(move) / temperature + give * flavor(move) / temperature
//
// "loss" is how much winning chance the move gives away against the best one,
// "flavor" (0..1) how much the move is in the bot's character (a sacrifice for
// the brilliant bot, a check for the attacker), "give" the winning chance the
// bot will pay for a fully in-character move, and "temperature" how blurry its
// judgement is: a small one almost always picks the best of what it likes, a big
// one makes a beginner. The move is drawn with probability proportional to
// exp(score), so a bot never plays the same game twice.
import { Chess, type Move, type PieceSymbol, type Square } from "chess.js";

import { detectSacrifice } from "../classifier";
import { judgeMove, whiteScore } from "../live";
import { getWinProbability } from "../math";
import type { PvLine } from "../types";

export const PIECE_CP: Record<PieceSymbol, number> = { p: 100, n: 300, b: 320, r: 500, q: 900, k: 0 };

export interface Candidate {
  uci: string;
  san: string;
  /** Winning chance of the side that moves, after this move and the engine's best play (0..1). */
  wp: number;
  line: PvLine;
}

/** What a flavor may look at. */
export interface FlavorEnv {
  fen: string;
  /** Half-moves played so far in the game. */
  ply: number;
  /** All candidates, best first. */
  all: Candidate[];
  /** Winning chance of the best move. */
  bestWp: number;
  /** The person's last move as uci, if any. */
  lastUci: string | null;
  rng: () => number;
}

export type Flavor = (c: Candidate, env: FlavorEnv, board: Chess, move: Move) => number;

export interface Selection {
  /** Blur of the bot's judgement in winning-chance units (0.02 = sharp, 0.15 = beginner). */
  temperature: number;
  /** Winning chance (0..1) it gives up for a move that is fully in character. */
  give?: number;
  flavor?: Flavor;
  /** Chance per move to pick any candidate at random (a plain slip). */
  slip?: number;
  /** Chance per move to play any legal move at all (only the weakest bots). */
  wild?: number;
  /** Always plays the n-th best move (0 = best, 1 = second best): the runner-up bot never plays the best. */
  rank?: number;
  /** The runner-up bot only skips the best move when the next one costs at most this much winning chance (default 0.2). */
  rankMaxLoss?: number;
  /**
   * Character before calculation: whenever a move with at least `minFlavor` exists that costs at most
   * `maxLoss` winning chance against the best move, the bot plays it (the best such one) instead of drawing
   * by temperature. The brilliant bot sacrifices every time it can, the mirror bot always mirrors.
   */
  must?: { minFlavor: number; maxLoss: number; minWp?: number };
  /** Moves the bot refuses to play whenever it has any other legal move (the pacifist never captures). */
  forbid?: (move: Move, board: Chess, last: { capture: boolean; to: string | null }) => boolean;
}

export function lineWp(line: PvLine): number {
  return getWinProbability(line.cp, line.mate);
}

/** Engine lines of one position -> candidates with legal first moves, best first. */
export function toCandidates(fen: string, lines: PvLine[]): Candidate[] {
  const board = new Chess(fen);
  const out: Candidate[] = [];
  const seen = new Set<string>();
  for (const line of lines) {
    const uci = line.pv[0];
    if (!uci || seen.has(uci)) continue;
    let san: string;
    try {
      san = board.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san;
      board.undo();
    } catch {
      continue;
    }
    seen.add(uci);
    out.push({ uci, san, wp: lineWp(line), line });
  }
  return out.sort((a, b) => b.wp - a.wp);
}

function sample(weights: number[], rng: () => number): number {
  const max = Math.max(...weights);
  const w = weights.map((x) => Math.exp(x - max));
  let r = rng() * w.reduce((a, b) => a + b, 0);
  for (let k = 0; k < w.length; k++) {
    r -= w[k];
    if (r <= 0) return k;
  }
  return w.length - 1;
}

export interface Choice {
  move: Candidate;
  /** Flavor of the move that was played (0 when the bot has none). */
  flavor: number;
  /** The move was a deliberate slip or a wild move. */
  slipped: boolean;
}

/** Draws a move; `legal` is every legal move of the position (for wild moves). */
export function choose(
  fen: string,
  allCands: Candidate[],
  sel: Selection,
  ply: number,
  lastUci: string | null,
  rng: () => number,
  /** The opponent's last move: where it went and whether it took something. */
  last: { capture: boolean; to: string | null } = { capture: false, to: null },
): Choice {
  const board = new Chess(fen);
  const legal = board.moves({ verbose: true });
  let cands = allCands;
  let declined = false;
  if (sel.forbid) {
    const allowed = legal.filter((m) => !sel.forbid!(m, board, last));
    if (allowed.length && allowed.length < legal.length) {
      const ok = new Set(allowed.map((m) => m.from + m.to + (m.promotion ?? "")));
      cands = allCands.filter((c) => ok.has(c.uci));
      declined = allCands.length > 0 && !ok.has(allCands[0].uci);
      if (!cands.length) {
        // Every engine move is forbidden: any other legal move, preferably a quiet one the engine had at least looked at.
        const m = allowed[Math.floor(rng() * allowed.length)];
        const uci = m.from + m.to + (m.promotion ?? "");
        return { move: { uci, san: m.san, wp: Math.max(0, (allCands[0]?.wp ?? 0.5) - 0.1), line: { pv: [uci], cp: null, mate: null, depth: 0 } }, flavor: 1, slipped: false };
      }
    }
  }
  if (sel.wild && rng() < sel.wild && legal.length > 1) {
    const m = legal[Math.floor(rng() * legal.length)];
    const uci = m.from + m.to + (m.promotion ?? "");
    const known = cands.find((c) => c.uci === uci);
    return { move: known ?? { uci, san: m.san, wp: Math.max(0, (cands[0]?.wp ?? 0.5) - 0.2), line: { pv: [uci], cp: null, mate: null, depth: 0 } }, flavor: 0, slipped: true };
  }
  if (!cands.length) {
    // No engine lines (rejected position): any legal move.
    const m = legal[Math.floor(rng() * legal.length)];
    const uci = m.from + m.to + (m.promotion ?? "");
    return { move: { uci, san: m.san, wp: 0.5, line: { pv: [uci], cp: null, mate: null, depth: 0 } }, flavor: 0, slipped: true };
  }
  if (cands.length === 1) return { move: cands[0], flavor: declined ? 0.8 : 0, slipped: false };
  const best = cands[0];
  if (sel.rank !== undefined) {
    // Never the best move, but also never a blunder: the first line from the wanted rank on that is still sound.
    const from = Math.min(sel.rank, cands.length - 1);
    const sound = cands.findIndex((c, k) => k >= from && best.wp - c.wp <= (sel.rankMaxLoss ?? 0.2));
    const k = sound >= 0 ? sound : 0;
    return { move: cands[k], flavor: k > 0 ? 1 : 0, slipped: false };
  }
  if (sel.slip && rng() < sel.slip) return { move: cands[Math.floor(rng() * cands.length)], flavor: 0, slipped: true };
  const T = Math.max(0.004, sel.temperature);
  const env: FlavorEnv = { fen, ply, all: cands, bestWp: best.wp, lastUci, rng };
  const flavors = cands.map((c) => {
    if (!sel.flavor) return 0;
    const m = legal.find((x) => x.from + x.to + (x.promotion ?? "") === c.uci);
    return m ? Math.max(0, Math.min(1, sel.flavor(c, env, board, m))) : 0;
  });
  if (sel.must) {
    let pick = -1;
    for (let k = 0; k < cands.length; k++) {
      if (flavors[k] < sel.must.minFlavor || best.wp - cands[k].wp > sel.must.maxLoss || cands[k].wp < (sel.must.minWp ?? 0)) continue;
      if (pick < 0 || flavors[k] > flavors[pick] + 1e-9 || (Math.abs(flavors[k] - flavors[pick]) < 1e-9 && cands[k].wp > cands[pick].wp)) pick = k;
    }
    if (pick >= 0) return { move: cands[pick], flavor: flavors[pick], slipped: false };
  }
  const give = sel.give ?? 0;
  const scores = cands.map((c, k) => (-(best.wp - c.wp) + give * flavors[k]) / T);
  const k = sample(scores, rng);
  return { move: cands[k], flavor: declined ? 0.8 : sel.forbid ? 0 : flavors[k], slipped: false };
}

// ---- what the flavors are made of ----

export const isCapture = (m: Move): boolean => m.isCapture();

/** The board after the first `plies` half-moves of a line (stops at an illegal move). */
export function afterLine(fen: string, pv: string[], plies: number): Chess {
  const b = new Chess(fen);
  for (const u of pv.slice(0, plies)) {
    try {
      b.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
    } catch {
      break;
    }
  }
  return b;
}

export function material(board: Chess, color: "w" | "b"): number {
  let sum = 0;
  for (const row of board.board()) for (const p of row) if (p && p.color === color) sum += PIECE_CP[p.type];
  return sum;
}

/** Number of pieces and pawns of both sides (kings included). */
export function pieceCount(board: Chess): number {
  let n = 0;
  for (const row of board.board()) for (const p of row) if (p) n++;
  return n;
}

export function kingSquare(board: Chess, color: "w" | "b"): Square | null {
  for (const row of board.board()) for (const p of row) if (p && p.type === "k" && p.color === color) return p.square;
  return null;
}

const fileOf = (sq: string) => sq.charCodeAt(0) - 97;
const rankOf = (sq: string) => Number(sq[1]) - 1;
export const squareDistance = (a: string, b: string): number => Math.max(Math.abs(fileOf(a) - fileOf(b)), Math.abs(rankOf(a) - rankOf(b)));

/** The move the person made, mirrored across the middle of the board (e2e4 -> e7e5). */
export function mirrorUci(uci: string): string {
  const flip = (sq: string) => sq[0] + String(9 - Number(sq[1]));
  return flip(uci.slice(0, 2)) + flip(uci.slice(2, 4)) + (uci[4] ?? "");
}

/** Does the move leave the piece where a cheaper piece (or a stronger attack than defence) can take it? */
export function landsEnPrise(board: Chess, move: Move): boolean {
  const b = new Chess(board.fen());
  b.move(move.san);
  const attackers = b.attackers(move.to, b.turn());
  if (!attackers.length) return false;
  const value = PIECE_CP[move.piece];
  const cheapest = Math.min(...attackers.map((s) => PIECE_CP[b.get(s)!.type] || 20_000));
  if (cheapest < value - 40) return true;
  const defenders = b.attackers(move.to, move.color);
  return attackers.length > defenders.length;
}

/** Material the mover gives up (positive) or wins over the first plies of the candidate's line. */
export function materialSwing(fen: string, pv: string[], plies = 3): number {
  const before = new Chess(fen);
  const me = before.turn();
  const other = me === "w" ? "b" : "w";
  const after = afterLine(fen, pv, plies);
  const diff = (b: Chess) => material(b, me) - material(b, other);
  return diff(after) - diff(before);
}

/** Classification flavor used by the brilliant bot: the real classifier on the engine's own lines. */
export function brilliance(c: Candidate, env: FlavorEnv): number {
  const lines = env.all.map((x) => x.line);
  const after = whiteScore(env.fen, c.line);
  const verdict = after ? judgeMove(env.fen, c.uci, lines, after) : null;
  if (verdict?.classification === "Brilliant") return 1;
  // Steering into a combination: the engine's own line sacrifices on the bot's next move or the one after.
  if (sacrificeAhead(env.fen, c.line.pv)) return 0.6;
  if (detectSacrifice(env.fen, c.uci)) return 0.4;
  if (verdict?.classification === "Great") return 0.3;
  return 0;
}

/** Does the line contain a piece sacrifice by the mover two or four half-moves later? */
export function sacrificeAhead(fen: string, pv: string[]): boolean {
  for (const k of [2, 4]) {
    if (pv.length <= k) return false;
    const b = afterLine(fen, pv, k);
    if (b.history().length < k) return false;
    if (detectSacrifice(b.fen(), pv[k])) return true;
  }
  return false;
}
