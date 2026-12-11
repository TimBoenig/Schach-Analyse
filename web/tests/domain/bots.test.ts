// The bots: how a character chooses among the engine's moves, the roster, and
// (when the engine build exists) real moves from the real engine.
import { Chess } from "chess.js";
import { existsSync } from "node:fs";
import { afterAll, describe, expect, it } from "vitest";

import { createBot, reaches } from "../../src/domain/bots/engineBot";
import { clampEngineElo, ENGINE_ELO_DEFAULT, ENGINE_ELO_MAX, ENGINE_ELO_MIN, engineSettings, engineSpec } from "../../src/domain/bots/engineMode";
import { choose, mirrorUci, sacrificeAhead, toCandidates } from "../../src/domain/bots/pick";
import { botById, roster } from "../../src/domain/bots/roster";
import type { PickContext } from "../../src/domain/play/types";
import type { PvLine } from "../../src/domain/types";
import { UciEngine } from "../../src/engine/uci";
import { ENGINE_JS, nodeTransport } from "../engine";

const START = new Chess().fen();
/** Deterministic "random" numbers, so a statistical claim is the same on every run. */
function seeded(seed = 7): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}
const line = (uci: string, cp: number): PvLine => ({ pv: [uci], cp, mate: null, depth: 8 });
// Four first moves of the start position, best first: 0, -30, -80 and -250 centipawns.
const LINES = [line("e2e4", 0), line("d2d4", -30), line("g1f3", -80), line("a2a4", -250)];
const ctx = (over: Partial<PickContext> = {}): PickContext => ({ fen: START, history: [], myColor: "black", clockMs: null, incrementMs: 0, signal: new AbortController().signal, ...over });

function tally(sel: Parameters<typeof choose>[2], n = 400): Record<string, number> {
  const rng = seeded();
  const cands = toCandidates(START, LINES);
  const out: Record<string, number> = {};
  for (let i = 0; i < n; i++) {
    const c = choose(START, cands, sel, 0, null, rng);
    out[c.move.uci] = (out[c.move.uci] ?? 0) + 1;
  }
  return out;
}

describe("choosing a move", () => {
  it("a sharp bot plays the best move, a blurry one spreads over the candidates", () => {
    const sharp = tally({ temperature: 0.004 });
    expect(sharp.e2e4).toBeGreaterThan(380);
    const blurry = tally({ temperature: 0.12 });
    expect(blurry.e2e4).toBeLessThan(300);
    expect(blurry.a2a4 ?? 0).toBeGreaterThan(0);
  });

  it("pays winning chance for character, but never more than it is willing to give", () => {
    // a2a4 costs about 22 points of winning chance; g1f3 about 7.
    const both = (c: { uci: string }) => (c.uci === "a2a4" || c.uci === "g1f3" ? 1 : 0);
    const cheap = tally({ temperature: 0.01, give: 0.12, flavor: both });
    expect(cheap.g1f3).toBeGreaterThan(300);
    expect(cheap.a2a4 ?? 0).toBeLessThan(5);
    const bold = tally({ temperature: 0.01, give: 0.4, flavor: (c) => (c.uci === "a2a4" ? 1 : 0) });
    expect(bold.a2a4 ?? 0).toBeGreaterThan(300);
  });

  it("falls back to any legal move when the engine gave no lines", () => {
    const c = choose(START, [], { temperature: 0.1 }, 0, null, seeded());
    expect(new Chess(START).moves({ verbose: true }).some((m) => m.from + m.to === c.move.uci)).toBe(true);
  });

  it("the runner-up bot never plays the best move, and the pacifist never captures when it has a choice", () => {
    const silver = tally({ temperature: 0.01, rank: 1 });
    expect(silver).toEqual({ d2d4: 400 });
    // The runner-up bot does not blunder either: when the second-best costs too much, he takes the best.
    const lost = tally({ temperature: 0.01, rank: 1, rankMaxLoss: 0.02 });
    expect(lost).toEqual({ e2e4: 400 });
    // White can take on e5 or play quietly; the engine prefers the capture.
    const fen = "rnbqkbnr/pppp1ppp/8/4p3/3P4/8/PPP1PPPP/RNBQKBNR w KQkq - 0 2";
    const cands = toCandidates(fen, [line("d4e5", 80), line("g1f3", 20), line("c2c4", -10)]);
    const rng = seeded();
    for (let i = 0; i < 100; i++) expect(choose(fen, cands, { temperature: 0.01, forbid: (m, _b, last) => m.isCapture() && !last.capture }, 2, null, rng).move.uci).not.toBe("d4e5");
    // Taking back is allowed: the opponent just took on e5, so d4xe5 is a recapture.
    expect(choose(fen, cands, { temperature: 0.01, forbid: (m, _b, last) => m.isCapture() && !(last.capture && last.to === m.to) }, 2, null, rng, { capture: true, to: "e5" }).move.uci).toBe("d4e5");
    // Only captures are legal: it has to take.
    const forced = "7k/8/8/8/8/8/1q6/K7 w - - 0 1";
    const kd = toCandidates(forced, [line("a1b2", 0)]);
    expect(choose(forced, kd, { temperature: 0.01, forbid: (m, _b, last) => m.isCapture() && !last.capture }, 2, null, rng).move.uci).toBe("a1b2");
  });

  it("plays the in-character move whenever one is affordable, even when it is not the best", () => {
    // d2d4 is the character move (cost 8 points); a2a4 is also in character but costs 22.
    const flavor = (c: { uci: string }) => (c.uci === "d2d4" ? 1 : c.uci === "a2a4" ? 0.8 : 0);
    const cands = toCandidates(START, LINES);
    const rng = seeded();
    const must = { temperature: 0.01, flavor, must: { minFlavor: 0.7, maxLoss: 0.5 } };
    for (let i = 0; i < 50; i++) expect(choose(START, cands, must, 0, null, rng).move.uci).toBe("d2d4");
    // Never into a lost position: below minWp the sacrifice stays unplayed.
    expect(choose(START, cands, { ...must, must: { minFlavor: 0.7, maxLoss: 0.5, minWp: 0.9 } }, 0, null, rng).move.uci).toBe("e2e4");
    // Too expensive: with a lower limit the best move stays.
    expect(choose(START, cands, { ...must, must: { minFlavor: 0.7, maxLoss: 0.02 } }, 0, null, rng).move.uci).toBe("e2e4");
  });

  it("Mr. Brilliant plays a sacrifice the classifier calls brilliant, but not one that just loses material", () => {
    // Nc3-d5 puts the knight where the e6 pawn takes it: a sacrifice.
    const fen = "rnbqkbnr/pppp1ppp/4p3/8/4P3/2N5/PPPP1PPP/R1BQKBNR w KQkq - 0 2";
    const sel = botById("brilla")!.selection as Parameters<typeof choose>[2];
    const pick = (lines: PvLine[]) => {
      const rng = seeded();
      const cands = toCandidates(fen, lines);
      let n = 0;
      for (let i = 0; i < 100; i++) if (choose(fen, cands, sel, 10, null, rng).move.uci === "c3d5") n++;
      return n;
    };
    expect(pick([line("c3d5", 150), line("d2d4", 100), line("g1f3", 90)])).toBe(100);
    expect(pick([line("d2d4", 100), line("g1f3", 90), line("c3d5", 20)])).toBeLessThan(10);
  });

  it("sees a sacrifice coming in the engine's line", () => {
    const fen = "rnbqkbnr/pppp1ppp/4p3/8/4P3/2N5/PPPP1PPP/R1BQKBNR w KQkq - 0 2";
    expect(sacrificeAhead(fen, ["g1f3", "a7a6", "c3d5"])).toBe(true);
    expect(sacrificeAhead(fen, ["g1f3", "a7a6", "d2d4"])).toBe(false);
  });

  it("mirrors a move across the middle of the board", () => {
    expect(mirrorUci("e2e4")).toBe("e7e5");
    expect(mirrorUci("g8f6")).toBe("g1f3");
    expect(mirrorUci("e7e8q")).toBe("e2e1q");
  });
});

describe("roster", () => {
  const all = roster();
  it("has distinct ids, the standard ladder rises, every bot can speak", () => {
    expect(new Set(all.map((b) => b.id)).size).toBe(all.length);
    const ladder = all.filter((b) => b.kind === "standard" && b.elo !== null).map((b) => b.elo!);
    expect(ladder).toEqual([...ladder].sort((a, b) => a - b));
    expect(all.filter((b) => b.kind === "special").length).toBe(8);
    for (const b of all) {
      expect(b.voice.greet.length, b.id).toBeGreaterThan(0);
      expect(b.voice.win.length + b.voice.lose.length + b.voice.draw.length, b.id).toBeGreaterThan(2);
    }
  });

  it("every special bot has something that sets it apart from a plain bot", () => {
    for (const b of all.filter((x) => x.kind === "special")) {
      const distinct = Boolean(b.repertoire) || Boolean(b.gifts) || Boolean(b.phase) || typeof b.plan === "function" || typeof b.selection === "function" || Boolean((b.selection as { flavor?: unknown }).flavor) || (b.selection as { rank?: number }).rank !== undefined || Boolean((b.selection as { forbid?: unknown }).forbid) || b.pace.maxMs < 500 || b.pace.maxMs > 5000;
      expect(distinct, b.id).toBe(true);
    }
  });
});

describe("repertoires", () => {
  it("find a named opening a few moves ahead, so the first move already belongs to the line", () => {
    const key = (fen: string) => fen.split(" ").slice(0, 3).join(" ");
    const after = (...sans: string[]) => {
      const b = new Chess();
      for (const m of sans) b.move(m);
      return b.fen();
    };
    const book: Record<string, [string, string, string[]]> = {
      [key(START)]: ["", "", ["e4", "d4"]],
      [key(after("e4"))]: ["B00", "King's Pawn Game", ["e5"]],
      [key(after("e4", "e5"))]: ["C20", "King's Pawn Game", ["f4"]],
      [key(after("e4", "e5", "f4"))]: ["C30", "King's Gambit", []],
      [key(after("d4"))]: ["A40", "Queen's Pawn Game", []],
    };
    const gambit = /King's Gambit/;
    expect(reaches(book, after("e4"), gambit)).toBe(true);
    expect(reaches(book, after("d4"), gambit)).toBe(false);
  });

  it("every special bot with a repertoire has lines for both colours", () => {
    for (const b of roster().filter((x) => x.repertoire)) {
      expect(b.repertoire!.white.length, b.id).toBeGreaterThan(0);
      expect(b.repertoire!.black.length, b.id).toBeGreaterThan(0);
    }
  });
});

describe("engine mode", () => {
  it("gets stronger along the slider and plays full strength at the top", () => {
    const at = (elo: number) => engineSettings(elo);
    const elos = [400, 800, 1200, 1600, 2000, 2400];
    for (let i = 1; i < elos.length; i++) {
      expect(at(elos[i]).plan.depth).toBeGreaterThanOrEqual(at(elos[i - 1]).plan.depth);
      expect(at(elos[i]).selection.temperature).toBeLessThan(at(elos[i - 1]).selection.temperature);
    }
    expect(at(2800).plan.depth).toBe(40);
    expect(at(2800).selection.slip).toBeUndefined();
    expect(engineSpec(2800).elo).toBeNull();
    expect(engineSpec(1500).elo).toBe(1500);
    // Out-of-range or broken values are pulled into the slider range.
    expect(clampEngineElo(100)).toBe(ENGINE_ELO_MIN);
    expect(clampEngineElo(9999)).toBe(ENGINE_ELO_MAX);
    expect(clampEngineElo(Number.NaN)).toBe(ENGINE_ELO_DEFAULT);
    expect(clampEngineElo(1234)).toBe(1250);
  });
});

describe("a bot player", () => {
  const spec = botById("frieda")!;
  const search = async () => LINES;
  const bot = (rng: () => number, id = "frieda") => createBot(botById(id)!, { search, book: async () => ({}), rng });

  it("never moves illegally, whatever the engine says", async () => {
    const b = bot(seeded(3), "emil");
    const board = new Chess();
    for (let i = 0; i < 6; i++) {
      const res = await b.pickMove(ctx({ fen: board.fen(), history: [] }));
      expect(() => board.move({ from: res.uci.slice(0, 2), to: res.uci.slice(2, 4), promotion: res.uci[4] })).not.toThrow();
    }
  });

  it("answers a forced move at once, without asking the engine", async () => {
    const forced = "4k3/8/8/8/8/5q2/7P/7K w - - 0 1"; // only Kg1
    const b = createBot(spec, { search: async () => { throw new Error("engine used"); }, book: async () => ({}) });
    const res = await b.pickMove(ctx({ fen: forced, myColor: "black" }));
    expect(res.uci).toBe("h1g1");
    expect(res.thinkMs).toBeLessThan(600);
  });

  it("the trap setter hangs a piece now and then, but not in the opening", async () => {
    // The knights can step onto fifth-rank squares that the black pawns on the sixth guard.
    const fen = "rnbqkbnr/8/pppppppp/8/8/2N2N2/PPPPPPPP/R1BQKB1R w KQkq - 0 1";
    const early = bot(() => 0.01);
    const history = (n: number) => Array.from({ length: n }, () => ({ uci: "a2a3", san: "a3", fenBefore: fen, fenAfter: fen, by: "me" as const }));
    const before = await early.pickMove(ctx({ fen, history: history(4), myColor: "black" }));
    expect(before.winChance).not.toBe(0.3);
    // Only a bot that is clearly winning can afford the present.
    const winning = createBot(botById("frieda")!, { search: async () => [line("e2e4", 500), line("d2d4", 480)], book: async () => ({}), rng: () => 0.01 });
    await winning.pickMove(ctx({ fen, history: history(13), myColor: "black" }));
    const late = await winning.pickMove(ctx({ fen, history: history(14), myColor: "black" }));
    expect(late.winChance).toBe(0.3);
    const board = new Chess(fen);
    const m = board.move({ from: late.uci.slice(0, 2), to: late.uci.slice(2, 4) });
    expect(["n", "b", "r"]).toContain(m.piece);
    expect(board.attackers(m.to, "b").length).toBeGreaterThan(0);
  });

  it("Dr. Hyde announces the change of mood", async () => {
    const b = createBot(botById("hyde")!, { search: async () => LINES, book: async () => ({}), rng: seeded(11) });
    const said: (string | undefined)[] = [];
    for (const ply of [0, 2, 4, 12, 14]) said.push((await b.pickMove(ctx({ history: Array.from({ length: ply }, () => ({ uci: "a2a3", san: "a3", fenBefore: START, fenAfter: START, by: "me" as const })) }))).say);
    // The first change (ply 12) is spoken; before it he only says what any bot says.
    expect(botById("hyde")!.voice.shift).toContain(said[3]);
  });

  it("accepts a draw only when it is not better, and not too early", () => {
    const b = bot(seeded(), "max");
    expect(b.answerDraw({ ply: 10, myColor: "white", lastWinChance: 0.4 }).accept).toBe(false);
    expect(b.answerDraw({ ply: 40, myColor: "white", lastWinChance: 0.8 }).accept).toBe(false);
    expect(b.answerDraw({ ply: 40, myColor: "white", lastWinChance: 0.45 }).accept).toBe(true);
    // The pacifist takes a draw almost any time.
    expect(bot(seeded(), "pax").answerDraw({ ply: 12, myColor: "white", lastWinChance: 0.7 }).accept).toBe(true);
  });
});

describe.skipIf(!existsSync(ENGINE_JS))("with the real engine", () => {
  const engine = new UciEngine(nodeTransport());
  afterAll(() => engine.quit());
  const play = (id: string) => createBot(botById(id)!, { search: (fen, plan) => engine.analyse(fen, { depth: Math.min(plan.depth, 8), movetimeMs: 150, multiPv: plan.multiPv }), book: async () => ({}) });

  it("every bot finds a legal move in a middlegame position", async () => {
    const fen = "r1bq1rk1/pp2bppp/2n1pn2/2pp4/3P1B2/2PBPN2/PP1N1PPP/R2QK2R w KQ - 4 8";
    for (const spec of roster()) {
      const res = await play(spec.id).pickMove(ctx({ fen, myColor: "black", history: [{ uci: "d7d5", san: "d5", fenBefore: fen, fenAfter: fen, by: "me" }] }));
      const b = new Chess(fen);
      expect(() => b.move({ from: res.uci.slice(0, 2), to: res.uci.slice(2, 4), promotion: res.uci[4] }), spec.id).not.toThrow();
    }
  }, 120_000);

  it("a strong bot mates in one, the king hunter checks when it is free", async () => {
    const mate = "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1";
    for (const id of ["clara", "caissa"]) expect((await play(id).pickMove(ctx({ fen: mate, myColor: "black" }))).uci, id).toBe("d1d8");
  }, 60_000);

  it("the mirror bot answers the opening move with the mirrored one", async () => {
    const fen = new Chess();
    fen.move("e4");
    const res = await play("cleo").pickMove(ctx({ fen: fen.fen(), myColor: "white", history: [{ uci: "e2e4", san: "e4", fenBefore: START, fenAfter: fen.fen(), by: "me" }] }));
    expect(res.uci).toBe("e7e5");
  }, 30_000);
});
