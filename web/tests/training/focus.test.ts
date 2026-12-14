import { describe, expect, it } from "vitest";

import { CLOCK_SECONDS, focusDrill, MIN_FOCUS, SERIES_SIZE } from "../../src/domain/training";

const pz = (id: string, phase: string, category = "blunder", extra = {}) => ({ id, kind: "puzzle", category, phase, game_id: "g", date: "", ply_index: 1, ...extra }) as never;

describe("focus drills for middlegame, time and consistency", () => {
  const pool = [
    pz("m1", "middlegame"),
    pz("m2", "middlegame", "chance"),
    pz("e1", "endgame", "endgame", { time_trouble: true }),
    pz("o1", "opening", "opening"),
    pz("lichess", "middlegame", "blunder", { game_id: "", intro: { fen: "", uci: "" } }),
  ];

  it("needs enough own positions and never uses Lichess puzzles", () => {
    expect(focusDrill("middlegame", pool, {}, "2026-12-13")).toBeNull();
    const more = [...pool, pz("m3", "middlegame")];
    expect(MIN_FOCUS).toBe(3);
    expect(focusDrill("middlegame", more, {}, "2026-12-13")?.ids).toEqual(["m1", "m2", "m3"]);
  });

  it("puts time-trouble positions first and runs a clock", () => {
    const d = focusDrill("time", pool, {}, "2026-12-13")!;
    expect(d.ids[0]).toBe("e1");
    expect(d.ids).not.toContain("lichess");
    expect(d.clock).toBe(CLOCK_SECONDS);
  });

  it("mixes areas into one series", () => {
    const d = focusDrill("consistency", pool, {}, "2026-12-13")!;
    expect(d.series).toBe(true);
    expect(d.ids).toEqual(["m1", "m2", "e1", "o1"]);
    expect(d.ids.length).toBeLessThanOrEqual(SERIES_SIZE);
  });
});
