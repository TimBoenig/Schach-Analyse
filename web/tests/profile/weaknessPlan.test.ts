import { describe, expect, it } from "vitest";

import type { Insight, PlayerProfile } from "../../src/domain/profile";
import { weaknessPlan } from "../../src/domain/profile";

const w = (key: string, strength: number): Insight => ({ key, title: key, text: "", category: "", strength });
const ex = (category: string) => ({ category }) as never;
const profile = (weaknesses: Insight[], top: string | null = null, vs_opp = 0, exercises = [ex("blunder"), ex("chance"), ex("basics")]) =>
  ({ weaknesses, exercises, error_patterns: top ? { errors: 20, moves: 900, games: 30, top, rows: [{ key: top, count: 9, vs_opp }] } : null }) as unknown as PlayerProfile;

describe("first plan: three biggest weaknesses with one step each", () => {
  it("is empty without evidence-backed weaknesses", () => {
    expect(weaknessPlan(profile([]))).toEqual([]);
  });

  it("orders by strength, keeps three and gives every one a step", () => {
    const plan = weaknessPlan(profile([w("time", 3), w("opening_worst", 12), w("endgame", 9), w("color_black", 5)]));
    expect(plan.map((p) => [p.key, p.train])).toEqual([
      ["opening_worst", { kind: "openings" }],
      ["endgame", { kind: "category", category: "basics" }],
      ["color_black", { kind: "openings" }],
    ]);
  });

  it("trains the top error pattern inside the skill it belongs to", () => {
    const plan = weaknessPlan(profile([w("tactics", 10), w("safety", 8)], "hung_piece"));
    expect(plan.map((p) => [p.key, p.train])).toEqual([
      ["tactics", { kind: "category", category: "chance" }],
      ["safety", { kind: "motif", motif: "hung_piece" }],
    ]);
  });

  it("adds an uncovered pattern second, unless opponents make it clearly more often", () => {
    const plan = weaknessPlan(profile([w("endgame", 10), w("time", 6), w("consistency", 4)], "fork_allowed"));
    expect(plan.map((p) => p.key)).toEqual(["endgame", "motif_fork_allowed", "time"]);
    expect(plan[2].train).toEqual({ kind: "today" });
    expect(weaknessPlan(profile([], "fork_allowed", -1))).toEqual([]);
    expect(weaknessPlan(profile([], "fork_allowed"))[0].train).toEqual({ kind: "motif", motif: "fork_allowed" });
  });

  it("sends middlegame, time and consistency to their drill once there are own positions", () => {
    const own = (phase: string) => ({ kind: "puzzle", category: "blunder", phase, game_id: "g" }) as never;
    const plan = weaknessPlan(profile([w("middlegame", 9), w("time", 6), w("consistency", 4)], null, 0, [own("middlegame"), own("middlegame"), own("middlegame")]));
    expect(plan.map((p) => p.train)).toEqual([
      { kind: "focus", skill: "middlegame" },
      { kind: "focus", skill: "time" },
      { kind: "focus", skill: "consistency" },
    ]);
  });
});
