// A bot player: asks the engine for the best few moves, lets its personality
// choose among them (pick.ts), and says something now and then.
import { Chess } from "chess.js";

import type { BookData } from "../book";
import { bookKey } from "../book";
import type { DrawAnswer, PickContext, PickResult, PlayColor } from "../play/types";
import type { PvLine } from "../types";
import { choose, isCapture, landsEnPrise, pieceCount, PIECE_CP, toCandidates } from "./pick";
import type { BotSpec, OpeningFamily, SearchPlan } from "./types";

export interface BotDeps {
  /** Runs one search (the play engine); must reject when `signal` aborts or the engine breaks. */
  search(fen: string, plan: SearchPlan, signal: AbortSignal): Promise<PvLine[]>;
  book(): Promise<BookData>;
  rng?: () => number;
}

/** The part of an opponent the play screen uses (see ui/play/opponent.ts for the full seam). */
export interface BotPlayer {
  spec: BotSpec;
  start(info: { myColor: PlayColor }): { say?: string };
  pickMove(ctx: PickContext): Promise<PickResult>;
  answerDraw(info: { ply: number; myColor: PlayColor; lastWinChance: number | null }): DrawAnswer;
  finish(result: { winner: PlayColor | null; reason?: string; myColor: PlayColor }): { say?: string };
}

const uciOf = (m: { from: string; to: string; promotion?: string }) => m.from + m.to + (m.promotion ?? "");
const between = (rng: () => number, a: number, b: number) => a + rng() * (b - a);

const reachCache = new WeakMap<BookData, Map<string, Map<string, boolean>>>();

/**
 * Does the opening tree lead to a named opening that matches within `depth` half-moves of this position?
 * A repertoire is chosen by where a line leads, not by what the next move is called ("1.e4" is not yet the
 * King's Gambit). Answers are remembered per book and pattern, so the tree is walked only once.
 */
export function reaches(data: BookData, fen: string, match: RegExp, depth = 6): boolean {
  let perData = reachCache.get(data);
  if (!perData) reachCache.set(data, (perData = new Map()));
  let memo = perData.get(match.source);
  if (!memo) perData.set(match.source, (memo = new Map()));
  const walk = (at: string, left: number): boolean => {
    const key = bookKey(at);
    const memoKey = `${key}|${left}`;
    const known = memo.get(memoKey);
    if (known !== undefined) return known;
    const node = data[key];
    if (!node) return false;
    let found = match.test(node[1]);
    if (!found && left > 0) {
      for (const san of node[2]) {
        try {
          const b = new Chess(at);
          b.move(san);
          if (walk(b.fen(), left - 1)) {
            found = true;
            break;
          }
        } catch {
          // A move the tree lists but the board refuses: skip it.
        }
      }
    }
    memo.set(memoKey, found);
    return found;
  };
  return walk(fen, depth);
}

/** SANs of the legal moves whose resulting position the book knows (for a position the book has no entry for). */
function rootMoves(data: BookData, fen: string): string[] {
  const board = new Chess(fen);
  const out: string[] = [];
  for (const m of board.moves({ verbose: true })) {
    board.move(m);
    if (data[bookKey(board.fen())]) out.push(m.san);
    board.undo();
  }
  return out;
}

export function createBot(spec: BotSpec, deps: BotDeps): BotPlayer {
  const rng = deps.rng ?? Math.random;
  // Per game: what the bot remembers.
  let family: OpeningFamily | null = null;
  let prevWp: number | null = null;
  let lastSayPly = -99;
  let gifts = 0;
  let phase: number | null = null;
  const used = new Set<string>();

  const reset = () => {
    family = null;
    prevWp = null;
    lastSayPly = -99;
    gifts = 0;
    phase = null;
    used.clear();
  };
  const line = (arr: string[] | undefined): string | undefined => {
    if (!arr?.length) return undefined;
    const fresh = arr.filter((x) => !used.has(x));
    const pool = fresh.length ? fresh : arr;
    const pick = pool[Math.floor(rng() * pool.length)];
    used.add(pick);
    return pick;
  };

  async function bookMove(ctx: PickContext): Promise<string | null> {
    const ply = ctx.history.length;
    const botColor = ctx.myColor === "white" ? "black" : "white";
    const wantsRepertoire = Boolean(spec.repertoire) && ply < 18;
    if (!wantsRepertoire && !(spec.bookPlies && ply < spec.bookPlies)) return null;
    const data = await deps.book();
    // The start position itself is no named opening, so the tree has no entry for it: its children are the first moves that lead into the tree.
    const children = data[bookKey(ctx.fen)]?.[2] ?? rootMoves(data, ctx.fen);
    if (!children.length) return null;
    const all = children
      .map((san) => {
        try {
          const b = new Chess(ctx.fen);
          const m = b.move(san);
          return { uci: uciOf(m), name: data[bookKey(b.fen())]?.[1] ?? "", fen: b.fen() };
        } catch {
          return null;
        }
      })
      .filter((x): x is { uci: string; name: string; fen: string } => x !== null);
    // A bot that refuses some moves (the pacifist's captures) refuses them in the book too.
    const forbid = typeof spec.selection === "function" ? undefined : spec.selection.forbid;
    let moves = all;
    if (forbid) {
      const board = new Chess(ctx.fen);
      const legalMoves = board.moves({ verbose: true });
      const lastMove = ctx.history[ctx.history.length - 1];
      const last = { capture: Boolean(lastMove?.san.includes("x")), to: lastMove ? lastMove.uci.slice(2, 4) : null };
      moves = all.filter((x) => !legalMoves.some((m) => uciOf(m) === x.uci && forbid(m, board, last)));
    }
    if (!moves.length) return null;
    if (spec.repertoire) {
      const families = spec.repertoire[botColor];
      if (!families.length) return null;
      family ??= families[Math.floor(rng() * families.length)];
      const fits = moves.filter((m) => reaches(data, m.fen, family!.match));
      // Moves already inside the opening come first, so the bot follows its line instead of wandering off.
      const inside = fits.filter((m) => family!.match.test(m.name));
      const pool = inside.length ? inside : fits;
      return pool.length ? pool[Math.floor(rng() * pool.length)].uci : null;
    }
    return moves[Math.floor(rng() * moves.length)].uci;
  }

  function thinkTime(ctx: PickContext, forced: boolean, capture: boolean, tense: boolean): number {
    if (forced) return between(rng, 250, 500);
    const p = spec.pace;
    let ms = between(rng, p.minMs, p.maxMs);
    const ply = ctx.history.length;
    if (ply < 8) ms *= 0.6;
    if (capture) ms *= 0.75;
    if (tense) ms *= 1.3;
    const clock = ctx.clockMs?.opp ?? null;
    if (clock !== null) {
      // Never burns the clock: a share of what is left, and at most a quarter of it.
      const share = p.clockShare ?? 0.03;
      ms = Math.min(ms, Math.max(200, clock * Math.max(share, 0.01)), clock * 0.25);
      if (p.clockShare) ms = Math.max(ms, Math.min(clock * p.clockShare * between(rng, 0.7, 1), clock * 0.25));
    }
    return Math.round(Math.max(200, ms));
  }

  return {
    spec,
    start() {
      reset();
      return { say: line(spec.voice.greet) };
    },
    async pickMove(ctx) {
      const board = new Chess(ctx.fen);
      const legal = board.moves({ verbose: true });
      if (!legal.length) throw new Error("no legal move");
      const ply = ctx.history.length;
      if (legal.length === 1) return { uci: uciOf(legal[0]), thinkMs: thinkTime(ctx, true, false, false), winChance: prevWp ?? undefined };

      const lastMine = [...ctx.history].reverse().find((h) => h.by === "me")?.uci ?? null;

      // 1. an opening from the book
      const book = await bookMove(ctx);
      if (book && legal.some((m) => uciOf(m) === book)) {
        return { uci: book, thinkMs: thinkTime(ctx, false, false, false), say: ply < 2 && family ? line([family.label]) : undefined, winChance: prevWp ?? undefined };
      }

      // 2. a present for the opponent
      if (spec.gifts && gifts < spec.gifts.max && ply >= spec.gifts.fromPly && rng() < spec.gifts.chance && (prevWp ?? 0.5) >= 0.6) {
        const hanging = legal.filter((m) => !isCapture(m) && (m.piece === "n" || m.piece === "b" || m.piece === "r") && PIECE_CP[m.piece] >= 300 && landsEnPrise(board, m));
        if (hanging.length) {
          gifts++;
          const m = hanging[Math.floor(rng() * hanging.length)];
          return { uci: uciOf(m), thinkMs: thinkTime(ctx, false, false, false), say: line(spec.voice.flavor), winChance: 0.3 };
        }
      }

      // 3. the engine's candidates, chosen by character
      const plan = typeof spec.plan === "function" ? spec.plan({ ply, pieces: pieceCount(board), wp: prevWp, clockMs: ctx.clockMs?.opp ?? null }) : spec.plan;
      const lines = await deps.search(ctx.fen, plan, ctx.signal);
      const cands = toCandidates(ctx.fen, lines);
      const bestWp = cands[0]?.wp ?? 0.5;
      const sel = typeof spec.selection === "function" ? spec.selection({ bestWp, ply }) : spec.selection;
      const lastMove = ctx.history[ctx.history.length - 1];
      const choice = choose(ctx.fen, cands, sel, ply, lastMine, rng, { capture: Boolean(lastMove?.san.includes("x")), to: lastMove ? lastMove.uci.slice(2, 4) : null });
      const m = legal.find((x) => uciOf(x) === choice.move.uci)!;

      // 4. something to say
      const delta = prevWp !== null ? bestWp - prevWp : 0;
      let say: string | undefined;
      const quiet = ply - lastSayPly;
      const depthOk = plan.depth >= 3;
      if (depthOk && delta >= 0.18 && quiet >= 2 && rng() < 0.7) say = line(spec.voice.blunder);
      else if (depthOk && delta <= -0.2 && quiet >= 4 && rng() < 0.35) say = line(spec.voice.strong);
      else if ((sel.flavor || sel.rank !== undefined || sel.forbid) && choice.flavor >= 0.65 && quiet >= 4 && rng() < 0.55) say = line(spec.voice.flavor);
      else if (bestWp <= 0.15 && quiet >= 8 && rng() < 0.3) say = line(spec.voice.losing);
      else if (bestWp >= 0.88 && quiet >= 8 && rng() < 0.25) say = line(spec.voice.winning);
      else if (m.san.includes("+") && quiet >= 6 && rng() < 0.2) say = line(spec.voice.check);
      else if (isCapture(m) && quiet >= 6 && rng() < 0.1) say = line(spec.voice.capture);
      // A split personality announces every change of mood.
      if (spec.phase) {
        const now = spec.phase(ply);
        if (phase !== null && now !== phase && spec.voice.shift?.length) say = line(spec.voice.shift);
        phase = now;
      }
      if (say) lastSayPly = ply;

      prevWp = choice.move.wp;
      const tense = cands.length > 1 && cands[0].wp - cands[1].wp < 0.03;
      return { uci: choice.move.uci, say, thinkMs: thinkTime(ctx, false, isCapture(m), tense), winChance: choice.move.wp };
    },
    answerDraw({ ply, lastWinChance }) {
      const d = spec.draw ?? { fromPly: 24, maxWp: 0.5 };
      const accept = ply >= d.fromPly && lastWinChance !== null && lastWinChance <= d.maxWp;
      return { accept, say: accept ? line(spec.voice.draw) : line(spec.voice.winning ?? spec.voice.blunder) };
    },
    finish({ winner, myColor }) {
      if (winner === null) return { say: line(spec.voice.draw) };
      return { say: line(winner === myColor ? spec.voice.lose : spec.voice.win) };
    },
  };
}
