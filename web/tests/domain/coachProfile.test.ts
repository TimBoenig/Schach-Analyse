import { describe, expect, it } from "vitest";

import { cleanName, goalStatus, MAX_GOALS, NAME_MAX, orderStops, sanitizeCoachProfile, stopLine, toggleGoal, trainingPrefsFor } from "../../src/domain/coachProfile";
import { DEFAULT_PREFS } from "../../src/domain/training/plan";

describe("coach profile", () => {
  it("reads broken settings as not asked and keeps only known goals, at most three", () => {
    expect(sanitizeCoachProfile("x")).toEqual({ name: "", goals: [], minutes: null });
    const p = sanitizeCoachProfile({ name: `  Anna   Lena ${"x".repeat(40)}`, goals: ["rating", "rating", "nope", "blunders", "tactics", "openings"], minutes: 19.6 });
    expect(p.goals).toEqual(["rating", "blunders", "tactics"]);
    expect(p.minutes).toBe(20);
    expect(p.name.length).toBeLessThanOrEqual(NAME_MAX);
    expect(p.name.startsWith("Anna Lena")).toBe(true);
    expect(sanitizeCoachProfile({ minutes: -5 }).minutes).toBeNull();
  });

  it("taps goals on and off and refuses a fourth", () => {
    let g = toggleGoal([], "rating");
    g = toggleGoal(g, "blunders");
    g = toggleGoal(g, "tactics");
    expect(toggleGoal(g, "openings")).toEqual(g);
    expect(g).toHaveLength(MAX_GOALS);
    expect(toggleGoal(g, "blunders")).toEqual(["rating", "tactics"]);
    expect(cleanName("  a  b ")).toBe("a b");
  });

  it("turns the first named goal into the training focus and takes the answered time", () => {
    expect(trainingPrefsFor({ name: "", goals: ["rating", "endgames", "blunders"], minutes: 30 }, DEFAULT_PREFS)).toEqual({ minutes: 30, focus: "endgame" });
    // Only goals without a category of their own: the earlier choice stays; no answer keeps the time.
    const earlier = { minutes: 45, focus: "opening" as const };
    expect(trainingPrefsFor({ name: "", goals: ["friends"], minutes: null }, earlier)).toEqual(earlier);
  });

  it("puts the tour stops of the goals first and keeps the rest in order", () => {
    const ids = ["games", "stats", "training", "players"] as const;
    expect(orderStops([...ids], ["blunders", "friends"])).toEqual(["training", "players", "games", "stats"]);
    expect(orderStops([...ids], [])).toEqual([...ids]);
  });

  it("speaks to the goal only where one lives, and states numbers only when they exist", () => {
    const p = { name: "Anna", goals: ["openings" as const], minutes: null };
    expect(stopLine("stats", p)?.title).toContain("Anna");
    expect(stopLine("players", p)).toBeNull();
    const kpis = [
      { key: "blunders", value: 1.84, delta: -0.5 },
      { key: "punish", value: null, delta: null },
    ];
    expect(goalStatus("blunders", kpis, ",")).toBe("1,8 Patzer pro Partie, weniger als davor");
    expect(goalStatus("tactics", kpis)).toBeNull();
    expect(goalStatus("openings", kpis)).toBeNull();
  });
});
