import { describe, expect, it } from "vitest";

import { compareRecap, goalProgress, periodKeys, recapPeriods, rollVisit, sinceVisit, VISIT_GAP_MS, type PeriodRow } from "../../src/domain/profile/pulse";

const TODAY = "2026-11-30"; // a Monday

const row = (week: string, games: number, score: number, acc: number, sd = 8): PeriodRow => ({ week, games, analyzed: games, wins: Math.round(games * (score / 100)), draws: 0, losses: games - Math.round(games * (score / 100)), score_pct: score, avg_accuracy: acc, acc_sd: sd, blunders_per_game: 1 });

describe("pulse", () => {
  it("builds calendar weeks and months with empty ones kept", () => {
    expect(periodKeys("week", TODAY, 3)).toEqual(["2026-11-16", "2026-11-23", "2026-11-30"]);
    expect(periodKeys("month", TODAY, 3)).toEqual(["2026-09", "2026-10", "2026-11"]);
    const p = recapPeriods([row("2026-11-16", 12, 60, 80)], "week", TODAY, 3);
    expect(p.map((x) => x.games)).toEqual([12, 0, 0]);
    expect(p[2].current).toBe(true);
  });

  it("calls a change better only beyond chance and with enough games", () => {
    const rows = [row("2026-11-23", 30, 40, 70), row("2026-11-30", 30, 70, 80)];
    const [prev, cur] = recapPeriods(rows, "week", TODAY, 2);
    const big = compareRecap(cur, prev);
    expect(big.find((c) => c.key === "score")?.verdict).toBe("better");
    expect(big.find((c) => c.key === "accuracy")?.verdict).toBe("better");
    const few = recapPeriods([row("2026-11-23", 4, 25, 70), row("2026-11-30", 4, 75, 80)], "week", TODAY, 2);
    expect(compareRecap(few[1], few[0]).every((c) => c.verdict === null)).toBe(true);
  });

  it("keeps the reference visit until a new visit starts", () => {
    const snap = (at: number, games: number) => ({ at, games, analyzed: games, rating: { pool: "Blitz", value: 1000 + games } });
    let s = rollVisit({ last: null, current: null }, snap(0, 10));
    expect(sinceVisit(s, snap(1, 10))).toBeNull();
    s = rollVisit(s, snap(1000, 12));
    expect(s.last).toBeNull();
    s = rollVisit(s, snap(VISIT_GAP_MS + 5, 15));
    const since = sinceVisit(s, snap(VISIT_GAP_MS + 5, 15));
    expect(since?.newGames).toBe(3);
    expect(since?.rating).toEqual({ pool: "Blitz", from: 1012, to: 1015 });
  });

  it("measures goals, and needs enough analysed games before an accuracy goal is met", () => {
    const [m] = recapPeriods([{ month: "2026-11", games: 5, analyzed: 5, score_pct: 50, avg_accuracy: 90, blunders_per_game: 0.5 }], "month", TODAY, 1);
    const g = goalProgress({ accuracy: { target: 85 }, blunders: { target: 1 }, rating: { pool: "Blitz", target: 1200, start: 1000 } }, m, { pool: "Blitz", value: 1100 });
    expect(g.find((x) => x.key === "accuracy")?.met).toBe(false);
    expect(g.find((x) => x.key === "rating")?.progress).toBeCloseTo(0.5);
    const [m2] = recapPeriods([{ month: "2026-11", games: 12, analyzed: 12, score_pct: 50, avg_accuracy: 90, blunders_per_game: 0.5 }], "month", TODAY, 1);
    expect(goalProgress({ accuracy: { target: 85 }, blunders: { target: 1 } }, m2, null).every((x) => x.met)).toBe(true);
  });
});
