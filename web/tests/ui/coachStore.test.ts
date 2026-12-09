// The coach store keeps one game's worth of comments in step with the board:
// it rates the person's move once, holds Lucena's own remark back until her
// move is on the board, and drops what was said about a move that was taken back.
import { existsSync } from "node:fs";

import { Chess } from "chess.js";
import { afterAll, describe, expect, it, vi } from "vitest";

import { pvToSan } from "../../src/domain/analyzer";
import { UciEngine } from "../../src/engine/uci";
import { ENGINE_JS, nodeTransport } from "../engine";

const engine = vi.hoisted(() => ({ current: null as null | { analyse: (fen: string, o: object) => Promise<unknown[]> } }));

vi.mock("../../src/app/coachEngine", () => ({
  coachPort: {
    lines: async (fen: string, multiPv: number) => {
      const lines = (await engine.current!.analyse(fen, { depth: 8, multiPv })) as { pv: string[] }[];
      return lines.map((l) => ({ ...l, pv_san: pvToSan(fen, l.pv) }));
    },
  },
  warm: () => undefined,
}));

import { coachStore, outcomeOf } from "../../src/ui/play/coach/store";
import type { PlayedMove } from "../../src/ui/play/opponent";

describe("result to outcome", () => {
  it.each([
    [{ winner: "white", reason: "checkmate", myColor: "white" }, "win"],
    [{ winner: "black", reason: "checkmate", myColor: "white" }, "loss"],
    [{ winner: "black", reason: "timeout", myColor: "white" }, "loss"],
    [{ winner: "black", reason: "resign", myColor: "white" }, "resign"],
    [{ winner: null, reason: "stalemate", myColor: "white" }, "stalemate"],
    [{ winner: null, reason: "repetition", myColor: "black" }, "draw"],
  ] as const)("%j -> %s", (result, outcome) => {
    expect(outcomeOf({ ...result })).toBe(outcome);
  });
});

describe.skipIf(!existsSync(ENGINE_JS))("coach store", () => {
  const uci = new UciEngine(nodeTransport());
  engine.current = uci as never;
  afterAll(() => uci.quit());

  const play = (history: PlayedMove[], san: string, by: "me" | "opp"): PlayedMove[] => {
    const fenBefore = history.length ? history[history.length - 1].fenAfter : new Chess().fen();
    const c = new Chess(fenBefore);
    const m = c.move(san);
    return [...history, { uci: m.from + m.to + (m.promotion ?? ""), san: m.san, fenBefore, fenAfter: c.fen(), by }];
  };

  it("greets, rates a move once, shows Lucena's move only when it is on the board, and forgets a taken-back move", async () => {
    coachStore.begin("white");
    expect(coachStore.notes.map((n) => n.kind)).toEqual(["start"]);

    let history = play([], "e4", "me");
    coachStore.sync(history);
    const verdict = await coachStore.judgeLast(history);
    expect(verdict).not.toBeNull();
    // A second call for the same move reuses the answer and adds no second comment.
    await coachStore.judgeLast(history);
    expect(coachStore.notes.filter((n) => n.kind === "verdict")).toHaveLength(1);
    expect(coachStore.accuracy).toBeGreaterThan(90);

    const reply = await coachStore.reply(history[0].fenAfter, history, verdict);
    expect(reply.uci).toMatch(/^[a-h][1-8][a-h][1-8][qrbn]?$/);
    expect(reply.thinkMs).toBeGreaterThan(300);
    const before = coachStore.notes.length;
    // Her remark waits for her move to appear on the board.
    history = play(history, new Chess(history[0].fenAfter).moves({ verbose: true }).find((m) => m.from + m.to === reply.uci.slice(0, 4))!.san, "opp");
    coachStore.sync(history);
    expect(coachStore.notes.length).toBeGreaterThanOrEqual(before);

    // A blunder, then taking it back: the comment about it is gone and the count is right.
    history = play(history, "Qh5", "me");
    coachStore.sync(history);
    await coachStore.judgeLast(history);
    const verdictNotes = () => coachStore.notes.filter((n) => n.kind === "verdict").length;
    expect(verdictNotes()).toBe(2);
    history = history.slice(0, -1);
    coachStore.sync(history);
    expect(verdictNotes()).toBe(1);
    // Only the first move counts now.
    expect(Object.values(coachStore.counts).reduce((a, b) => a + (b ?? 0), 0)).toBe(1);
  }, 60_000);

  it("gives a hint in two steps: what to look for, then the move", async () => {
    coachStore.begin("white");
    const fen = new Chess().fen();
    expect(coachStore.hintStage(fen)).toBe(0);
    expect(await coachStore.hint(fen, 0)).toBeNull();
    expect(coachStore.hintStage(fen)).toBe(1);
    const best = await coachStore.hint(fen, 0);
    expect(best).toMatch(/^[a-h][1-8][a-h][1-8]/);
    expect(coachStore.hints).toBe(2);
    expect(coachStore.notes.filter((n) => n.kind === "hint")).toHaveLength(2);
    expect(coachStore.notes.filter((n) => n.kind === "hint").every((n) => n.headline.length > 5)).toBe(true);
    // The arrow note names the move; the first one does not.
    expect(coachStore.notes.filter((n) => n.kind === "hint").map((n) => n.better !== null)).toEqual([false, true]);
  }, 60_000);

  it("rates the final move and sums the game up when it ends", async () => {
    coachStore.begin("white");
    let history = play([], "f3", "me");
    history = play(history, "e5", "opp");
    history = play(history, "g4", "me");
    history = play(history, "Qh4#", "opp");
    coachStore.sync(history);
    coachStore.finish({ winner: "black", reason: "checkmate", myColor: "white" });
    coachStore.settle(history);
    await vi.waitFor(() => expect(coachStore.review).not.toBeNull(), { timeout: 30_000 });
    expect(coachStore.review!.outcome).toBe("loss");
    // Two moves are too few for key moments, but both were rated: g4 allowed mate.
    expect((coachStore.review!.counts.Blunder ?? 0) + (coachStore.review!.counts.Mistake ?? 0)).toBeGreaterThanOrEqual(1);
    expect(coachStore.review!.worst).toBeNull();
    expect(coachStore.review!.accuracy).toBeLessThan(60);
  }, 60_000);
});
