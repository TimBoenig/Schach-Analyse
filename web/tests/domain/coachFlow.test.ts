// The coach end to end: a player's move is judged by the real engine build,
// Lucena comments on it, remembers what went wrong, and picks her own reply.
import { existsSync } from "node:fs";

import { Chess } from "chess.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  CoachSession,
  COACH_LEVELS,
  composeOwnNote,
  composeVerdictNote,
  judgePlayed,
  levelById,
  Picker,
  pickCoachMove,
  reviewGame,
  seeded,
  type EnginePort,
  type PlayedMove,
} from "../../src/domain/coach";
import { pvToSan } from "../../src/domain/analyzer";
import { SITUATION } from "../../src/domain/coach/lines/context";
import { setLangNow } from "../../src/i18n";
import { EN } from "../../src/i18n/enAll";
import { UciEngine } from "../../src/engine/uci";
import { ENGINE_JS, nodeTransport } from "../engine";

const moveOf = (fenBefore: string, san: string, by: "me" | "opp" = "me"): PlayedMove => {
  const c = new Chess(fenBefore);
  const m = c.move(san);
  return { uci: m.from + m.to + (m.promotion ?? ""), san: m.san, fenBefore, fenAfter: c.fen(), by };
};

describe.skipIf(!existsSync(ENGINE_JS))("coach with the real engine", () => {
  const engine = new UciEngine(nodeTransport());
  const port: EnginePort = {
    lines: async (fen, multiPv) => (await engine.analyse(fen, { depth: 9, multiPv })).map((l) => ({ ...l, pv_san: pvToSan(fen, l.pv) })),
  };
  beforeAll(() => setLangNow("de", EN));
  afterAll(() => engine.quit());

  // 1.e4 e5 2.Qh5 Nc6 3.Bc4 and Black plays 3...Nf6?? which allows Qxf7#.
  const PRE = new Chess();
  for (const m of ["e4", "e5", "Qh5", "Nc6", "Bc4"]) PRE.move(m);
  const BEFORE_BLUNDER = PRE.fen();

  it("rates a mating blunder as a blunder, names the better move and gives a mate tip", async () => {
    const v = await judgePlayed(port, moveOf(BEFORE_BLUNDER, "Nf6"));
    expect(v).not.toBeNull();
    expect(v!.classification).toBe("Blunder");
    expect(v!.mover).toBe("black");
    expect(v!.matedIn).toBe(1);
    expect(v!.theme).toBe("mate");
    expect(v!.bestSan).toBeTruthy();

    const session = new CoachSession();
    const note = composeVerdictNote(v!, session, new Picker(seeded(1)), { lang: "de", takebackAllowed: true });
    expect(note.mood).toBe("sad");
    expect(note.headline.length).toBeGreaterThan(5);
    expect(note.better?.uci).toBe(v!.bestUci);
    expect(note.tip).toBeTruthy();
    expect(note.takeback).toBeTruthy();
    expect(session.counts.Blunder).toBe(1);
    expect(session.themeErrors.mate).toBe(1);
  }, 30_000);

  it("praises the engine's own move, stays short about a quiet one and remembers a streak", async () => {
    const session = new CoachSession();
    const picker = new Picker(seeded(7));
    let fen = new Chess().fen();
    const notes = [];
    for (const san of ["e4", "e5", "Nf3", "Nc6"]) {
      const mv = moveOf(fen, san);
      const v = await judgePlayed(port, mv, { inBook: true });
      expect(v).not.toBeNull();
      if (mv.fenBefore.split(" ")[1] === "w") notes.push(composeVerdictNote(v!, session, picker, { lang: "en", intensity: "normal", book: { inBook: true, name: "Italian Game" } }));
      fen = mv.fenAfter;
    }
    expect(notes.every((n) => n.classification === "Book" || n.classification === "Best" || n.classification === "Excellent")).toBe(true);
    expect(notes.every((n) => n.tip === null || typeof n.tip === "string")).toBe(true);
    expect(session.goodStreak).toBe(2);
    expect(session.openingName).toBe("Italian Game");
    expect(session.accuracy()).toBeGreaterThan(90);
  }, 60_000);

  it("plays a legal reply from the engine's lines and comments on it in the language asked", async () => {
    const fen = moveOf(new Chess().fen(), "e4").fenAfter;
    const lines = await port.lines(fen, 4);
    const pick = pickCoachMove({ lines, level: levelById("club"), rng: seeded(3) });
    expect(pick).not.toBeNull();
    expect(() => new Chess(fen).move({ from: pick!.uci.slice(0, 2), to: pick!.uci.slice(2, 4), promotion: pick!.uci[4] })).not.toThrow();
    const picker = new Picker(seeded(2));
    const notes = Array.from({ length: 12 }, (_, k) => composeOwnNote({ uci: pick!.uci, san: "e5", fenBefore: fen, mercy: pick!.mercy, onlyMove: false, afterUser: "", ply: k }, new CoachSession(), picker, "en")).filter(Boolean);
    expect(notes.length).toBeGreaterThan(0);
    expect(notes.every((n) => !/[äöüß]/.test(n!.headline))).toBe(true);
  }, 30_000);
});

describe("coach opponent strength", () => {
  const line = (uci: string, cp: number | null, mate: number | null = null) => ({ pv: [uci], cp, mate, depth: 12 });
  const lines = [line("e2e4", 40), line("d2d4", 30), line("g1f3", 10), line("a2a3", -250)];

  it("plays the best line at the top level and spreads over near-equal lines below it", () => {
    const gm = levelById("grandmaster");
    for (let i = 0; i < 20; i++) expect(pickCoachMove({ lines, level: gm, rng: seeded(i) })!.uci).toBe("e2e4");
    const picks = new Set(Array.from({ length: 80 }, (_, i) => pickCoachMove({ lines, level: levelById("club"), rng: seeded(i + 100) })!.uci));
    expect([...picks].sort()).toEqual(["d2d4", "e2e4", "g1f3"]);
    // The line that loses a lot is never a human-looking choice at club level.
    expect(picks.has("a2a3")).toBe(false);
  });

  it("always delivers a mate and plays the only saving move", () => {
    const mate = [line("d1h5", null, 2), line("e2e4", 500)];
    for (let i = 0; i < 20; i++) expect(pickCoachMove({ lines: mate, level: levelById("starter"), rng: seeded(i) })!.uci).toBe("d1h5");
    const only = [line("g1f3", 0), line("e2e4", -900)];
    expect(pickCoachMove({ lines: only, level: levelById("starter"), rng: seeded(1) })!.uci).toBe("g1f3");
  });

  it("never walks into a forced mate to look weaker", () => {
    const risky = [line("e2e4", 20), line("f2f3", null, -2), line("g2g4", -20)];
    for (let i = 0; i < 40; i++) expect(pickCoachMove({ lines: risky, level: levelById("starter"), rng: seeded(i) })!.uci).not.toBe("f2f3");
  });

  it("follows the player in adaptive mode: sloppy play gets a gentler coach", () => {
    const adaptive = levelById("adaptive");
    const gentle = new Set(Array.from({ length: 80 }, (_, i) => pickCoachMove({ lines, level: adaptive, rng: seeded(i), recentLoss: 0.12 })!.uci));
    const sharp = new Set(Array.from({ length: 80 }, (_, i) => pickCoachMove({ lines, level: adaptive, rng: seeded(i), recentLoss: 0 })!.uci));
    expect(gentle.size).toBeGreaterThan(sharp.size);
    expect(sharp.size).toBeLessThanOrEqual(2);
  });

  it("offers levels from weak to strong", () => {
    const fixed = COACH_LEVELS.filter((l) => l.id !== "adaptive");
    expect(fixed.map((l) => l.elo)).toEqual([...fixed.map((l) => l.elo)].sort((a, b) => a - b));
    expect(fixed.map((l) => l.tolerance)).toEqual([...fixed.map((l) => l.tolerance)].sort((a, b) => b - a));
  });
});

describe("coach picker and review", () => {
  it("does not repeat a line until the pool has been used", () => {
    const pool = Array.from({ length: 10 }, (_, i) => [`de${i}`, `en${i}`] as const);
    const picker = new Picker(seeded(5));
    const first = Array.from({ length: 6 }, () => picker.line("k", pool, "en"));
    expect(new Set(first).size).toBe(6);
  });

  it("sums a game up: accuracy band, best and worst moment, the theme to work on", () => {
    const session = new CoachSession();
    const base = { fenBefore: "", fenAfter: "", mover: "white" as const, bestUci: null, bestSan: "Nf3", replyUci: null, replySan: null, isBest: false, matesIn: null, matedIn: null, checkmate: false, gaveCheck: false, captured: false, castled: false, promoted: false, forced: false, recapture: false, phase: "middlegame" as const, reasons: [], arrows: [], squares: [], replyLines: [], uci: "e2e4" };
    const add = (n: number, san: string, classification: "Best" | "Great" | "Blunder", wb: number, wa: number, theme: "hanging" | "development") =>
      session.record({ ...base, san, moveNumber: n, ply: n * 2, classification, loss: Math.max(0, wb - wa), winBefore: wb, winAfter: wa, theme });
    add(1, "e4", "Best", 0.5, 0.52, "development");
    add(2, "Nf3", "Great", 0.5, 0.7, "development");
    add(3, "Qh5", "Blunder", 0.7, 0.2, "hanging");
    add(4, "Bc4", "Blunder", 0.4, 0.1, "hanging");
    const review = reviewGame(session, "loss", new Picker(seeded(1)), "en");
    expect(review.best?.moment.san).toBe("Nf3");
    expect(review.worst?.moment.san).toBe("Qh5");
    expect(review.weak?.theme).toBe("hanging");
    expect(review.homework).toContain(" ");
    expect(review.band).toBe("rough");
    expect(review.closing.length).toBeGreaterThan(5);
  });
});

describe("coach reads the standing of the game", () => {
  const base = { fenBefore: "", fenAfter: "", mover: "white" as const, bestUci: "e2e4", bestSan: "e4", replyUci: null, replySan: null, isBest: false, matesIn: null, matedIn: null, checkmate: false, gaveCheck: false, captured: false, castled: false, promoted: false, forced: false, recapture: false, phase: "middlegame" as const, reasons: [], arrows: [], squares: [], replyLines: [], uci: "a2a3", san: "a3", theme: "positional" as const };
  const verdict = (classification: "Blunder" | "Best" | "Inaccuracy", winBefore: number, winAfter: number, moveNumber = 12) => ({ ...base, moveNumber, ply: moveNumber * 2, classification, loss: Math.max(0, winBefore - winAfter), winBefore, winAfter });
  const say = (v: ReturnType<typeof verdict>) => composeVerdictNote(v, new CoachSession(), new Picker(seeded(11)), { lang: "en" });
  const throwaway = new Set(SITUATION.throwaway.map((p) => p[1]));
  const grit = new Set(SITUATION.grit.map((p) => p[1]));

  it("says so when a lead is thrown away", () => {
    const notes = Array.from({ length: 30 }, (_, i) => composeVerdictNote(verdict("Blunder", 0.9, 0.35), new CoachSession(), new Picker(seeded(i)), { lang: "en" }));
    expect(notes.some((n) => n.extra && throwaway.has(n.extra))).toBe(true);
  });

  it("encourages the best move in a bad position and stays quiet in an even one", () => {
    const worse = Array.from({ length: 40 }, (_, i) => composeVerdictNote(verdict("Best", 0.2, 0.22), new CoachSession(), new Picker(seeded(i)), { lang: "en" }));
    expect(worse.some((n) => n.extra && grit.has(n.extra))).toBe(true);
    expect(say(verdict("Best", 0.5, 0.5, 3)).extra).toBeNull();
  });

  it("checks in on the standing when it changes stage", () => {
    const session = new CoachSession();
    const picker = new Picker(seeded(4));
    composeVerdictNote(verdict("Best", 0.5, 0.5, 8), session, picker, { lang: "en" });
    const notes = Array.from({ length: 12 }, (_, i) => composeVerdictNote(verdict("Best", 0.5, 0.9, 9 + i), new CoachSession(), new Picker(seeded(i + 50)), { lang: "en" }));
    expect(session.lastStanding).toBe("equal");
    expect(notes.every((n) => n.headline.length > 0)).toBe(true);
  });
});
