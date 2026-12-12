// The endgame lessons promise a forced win (or a draw for Philidor); check the
// claim against the same engine build the app plays with.
import { existsSync } from "node:fs";

import { Chess } from "chess.js";
import { afterAll, describe, expect, it } from "vitest";

import { BASIC_ENDGAMES, ENDGAME_RANKS, schoolState } from "../../src/domain/training";
import { UciEngine } from "../../src/engine/uci";
import { ENGINE_JS, nodeTransport } from "../engine";

describe.skipIf(!existsSync(ENGINE_JS))("endgame basics", () => {
  const engine = new UciEngine(nodeTransport());
  afterAll(() => engine.quit());

  it.each(BASIC_ENDGAMES.map((b) => [b.title, b] as const))("%s has the promised outcome", async (_, b) => {
    expect(new Chess(b.fen).isGameOver()).toBe(false);
    const [line] = await engine.analyse(b.fen, { depth: 22, movetimeMs: 2000 });
    if (b.goal === "hold") {
      expect(line.mate).toBeNull();
      // The engine does not know every fortress: the wrong bishop reads as +1.3 for the attacker.
      expect(Math.abs(line.cp ?? 999)).toBeLessThan(200);
    } else {
      expect(line.mate !== null ? line.mate > 0 : (line.cp ?? 0) >= 300).toBe(true);
    }
  }, 20_000);
});

describe("endgame school", () => {
  const solved = (n: number) => Object.fromEntries(BASIC_ENDGAMES.slice(0, n).map((e) => [e.id, { solved: 1 }]));

  it("keeps lesson ids unique and stable for the first lessons (progress is stored by id)", () => {
    expect(new Set(BASIC_ENDGAMES.map((e) => e.id)).size).toBe(BASIC_ENDGAMES.length);
    expect(BASIC_ENDGAMES.map((e) => e.id)).toEqual(expect.arrayContaining(["b:kqk", "b:krrk", "b:krk", "b:kpk-6th", "b:kpk-tempo", "b:lucena", "b:philidor"]));
  });

  it("climbs from pawn to king, the top rank only with every lesson", () => {
    const total = BASIC_ENDGAMES.length;
    expect(schoolState({})).toMatchObject({ solved: 0, rank: 0, next: BASIC_ENDGAMES[0] });
    expect(schoolState({ "b:kqk": { solved: 0 } }).solved).toBe(0);
    const almost = schoolState(solved(total - 1));
    expect(almost).toMatchObject({ rank: ENDGAME_RANKS.length - 2, toNext: 1, next: BASIC_ENDGAMES[total - 1] });
    expect(schoolState(solved(total))).toMatchObject({ rank: ENDGAME_RANKS.length - 1, toNext: 0, next: null });
    const mid = schoolState(solved(7));
    expect(mid.solved + mid.toNext).toBe(Math.ceil(((mid.rank + 1) * total) / (ENDGAME_RANKS.length - 1)));
  });
});
