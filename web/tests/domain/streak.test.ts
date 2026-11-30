import { describe, expect, it } from "vitest";

import { activityDays, addReviewDay, computeStreak, FREEZE_EVERY, MAX_FREEZES } from "../../src/domain/streak";
import { addDays } from "../../src/domain/training/progress";

const TODAY = "2026-11-30";
const run = (n: number, from = TODAY) => Array.from({ length: n }, (_, i) => addDays(from, -i));
const days = (list: string[], kind: "games" | "reviews" = "games") => activityDays({ [kind]: list });

describe("activity streak", () => {
  it("counts consecutive days and keeps a streak alive while today is still open", () => {
    const s = computeStreak(days(run(5, addDays(TODAY, -1))), TODAY);
    expect(s.current).toBe(5);
    expect(s.today).toBe(false);
    expect(s.atRisk).toBe(true);
    expect(computeStreak(days(run(5)), TODAY).today).toBe(true);
  });

  it("merges training, games and report days into one streak", () => {
    const d = activityDays({ training: { [TODAY]: { done: 3 }, [addDays(TODAY, -2)]: { done: 0 } }, games: [addDays(TODAY, -1)], reviews: [addDays(TODAY, -2)] });
    expect(computeStreak(d, TODAY).current).toBe(3);
  });

  it("earns a protected day per 7 active days, caps them, and spends one on a missed day", () => {
    const week = run(FREEZE_EVERY, addDays(TODAY, -3));
    // Seven active days earn one protected day, which covers the skipped day -2.
    const s = computeStreak(days([...week, addDays(TODAY, -1)]), TODAY);
    expect(s.current).toBe(FREEZE_EVERY + 1);
    expect(s.frozenDays).toEqual([addDays(TODAY, -2)]);
    expect(s.freezes).toBe(0);
    expect(computeStreak(days(run(40)), TODAY).freezes).toBe(MAX_FREEZES);
  });

  it("ends the streak when no protected day is left", () => {
    const s = computeStreak(days([...run(3, addDays(TODAY, -5)), TODAY]), TODAY);
    expect(s.current).toBe(1);
    expect(s.best).toBe(3);
  });

  it("tracks the best streak, milestones and the week goal", () => {
    const s = computeStreak(days(run(14)), TODAY, 1);
    expect(s.reached).toBe(14);
    expect(s.next).toBe(30);
    expect(s.week.met).toBe(true);
    expect(s.week.days).toHaveLength(7);
  });

  it("ignores future days and malformed keys", () => {
    const s = computeStreak(days([addDays(TODAY, 3), "garbage", TODAY]), TODAY);
    expect(s.current).toBe(1);
  });

  it("stores each report day once and forgets old ones", () => {
    expect(addReviewDay([TODAY], TODAY)).toEqual([TODAY]);
    expect(addReviewDay(["2020-01-01", "2026-11-01"], TODAY)).toEqual(["2026-11-01", TODAY]);
  });
});
