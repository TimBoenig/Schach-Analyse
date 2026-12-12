// Free board extras: practice templates, PGN in/out, deep search that stops on request.
import { Chess } from "chess.js";
import { describe, expect, it } from "vitest";

import { BOARD_TEMPLATES, lineFromPgn, lineToPgn } from "../../src/domain/positionEditor";
import { UciEngine, type UciTransport } from "../../src/engine/uci";
import { lineReport } from "../../src/domain/lineReport";
import type { MoveData } from "../../src/domain/types";

describe("board templates", () => {
  it("are all legal, unfinished positions", () => {
    for (const fen of Object.values(BOARD_TEMPLATES)) expect(new Chess(fen).isGameOver(), fen).toBe(false);
  });
});

describe("PGN in and out", () => {
  it("reads the main line and writes it back from a custom start", () => {
    const line = lineFromPgn('[Event "x"]\n[White "Anna"]\n[Black "?"]\n\n1. e4 e5 2. Nf3 {comment} Nc6 (2... d6) 3. Bb5 1-0');
    expect(line?.ucis).toEqual(["e2e4", "e7e5", "g1f3", "b8c6", "f1b5"]);
    // Real headers survive, chess.js "?" placeholders do not.
    expect(line?.tags).toEqual({ Event: "x", White: "Anna", Result: "1-0" });
    const pgn = lineToPgn(BOARD_TEMPLATES.lucena, ["Rd1+"]);
    expect(pgn).toContain(`[FEN "${BOARD_TEMPLATES.lucena}"]`);
    expect(lineFromPgn(pgn)).toMatchObject({
      start: BOARD_TEMPLATES.lucena,
      ucis: ["c1d1"],
    });
  });

  it("rejects text without moves", () => {
    expect(lineFromPgn("hello")).toBeNull();
    expect(lineFromPgn("")).toBeNull();
  });
});

describe("infinite search", () => {
  it("streams lines and resolves with them once aborted", async () => {
    let emit: (l: string) => void = () => undefined;
    const sent: string[] = [];
    const transport: UciTransport = {
      send: (cmd) => {
        sent.push(cmd);
        queueMicrotask(() => {
          if (cmd === "uci") emit("uciok");
          else if (cmd === "isready") emit("readyok");
          else if (cmd === "go infinite") emit("info depth 30 multipv 1 score cp 40 pv e2e4");
          else if (cmd === "stop") emit("bestmove e2e4");
        });
      },
      onLine: (cb) => (emit = cb),
      terminate: () => undefined,
    };
    const engine = new UciEngine(transport);
    const ctrl = new AbortController();
    const seen: number[] = [];
    const search = engine.analyse("8/8/8/4k3/8/8/8/R3K3 w - - 0 1", {
      infinite: true,
      signal: ctrl.signal,
      onLines: (ls) => void seen.push(Number(ls[0].depth)),
    });
    await new Promise((r) => setTimeout(r, 10));
    ctrl.abort();
    expect((await search)[0].depth).toBe(30);
    expect(seen).toEqual([30]);
    // Aborted before it started: never sent to the engine.
    expect(
      await engine.analyse("8/8/8/4k3/8/8/8/R3K3 w - - 0 1", {
        infinite: true,
        signal: ctrl.signal,
      }),
    ).toEqual([]);
    expect(sent.filter((c) => c.startsWith("go"))).toEqual(["go infinite"]);
  });
});

describe("line report", () => {
  const mv = (side: "w" | "b", before: number, after: number, classification: string) =>
    ({ fen_before: `8/8/8/8/8/8/8/8 ${side} - - 0 1`, win_chance_before: before, win_chance_after: after, classification }) as MoveData;

  it("gives accuracy and counts per side from the mover's view", () => {
    const r = lineReport([mv("w", 0.5, 0.5, "Best"), mv("b", 0.5, 0.9, "Blunder"), mv("w", 0.9, 0.9, "Best")]);
    expect(r.white).toMatchObject({ moves: 2, accuracy: 100, counts: { Best: 2 } });
    expect(r.black.moves).toBe(1);
    expect(r.black.counts.Blunder).toBe(1);
    expect(r.black.accuracy).toBeLessThan(20);
  });
});
