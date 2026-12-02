import { describe, expect, it } from "vitest";

import { compareWindows, goalProgress, mainPool, type PulseDay, recapVerdict, rollVisit, sinceHasNews, sinceVisit, VISIT_GAP_MS, windowSeries, windowStats } from "../../src/domain/profile/pulse";

const TODAY = "2026-11-30"; // a Monday

const day = (d: string, games: number, score: number, acc: number, sd = 8, blunders = 1): PulseDay => {
  const wins = Math.round(games * (score / 100));
  return { day: d, games, analyzed: games, wins, draws: 0, losses: games - wins, score_pct: score, avg_accuracy: acc, acc_sd: sd, blunders_per_game: blunders };
};
const at = (d: string) => new Date(`${d}T12:00:00`).getTime() / 1000;

describe("pulse windows", () => {
  it("rolls equally long windows that end today, empty ones kept", () => {
    const rows = [day("2026-11-10", 4, 50, 80), day("2026-11-24", 6, 50, 70), day("2026-11-30", 2, 100, 90)];
    const s = windowSeries(rows, 7, TODAY, 3);
    expect(s.map((w) => [w.from, w.to])).toEqual([
      ["2026-11-10", "2026-11-16"],
      ["2026-11-17", "2026-11-23"],
      ["2026-11-24", "2026-11-30"],
    ]);
    expect(s.map((w) => w.games)).toEqual([4, 0, 8]);
    expect(s[2].current).toBe(true);
    // Accuracy weighted by analysed games, score from the results of all days.
    expect(s[2].accuracy).toBeCloseTo((6 * 70 + 2 * 90) / 8);
    expect(s[2].score_pct).toBeCloseTo(((3 + 2) / 8) * 100);
  });

  it("pools the spread of single games from the days, not just their means", () => {
    const w = windowStats([day("2026-11-29", 10, 50, 70, 5), day("2026-11-30", 10, 50, 90, 5)], "2026-11-24", TODAY);
    // Two clusters ten points off the mean: far more spread than the 5 inside each day.
    expect(w.acc_sd).toBeGreaterThan(9);
    expect(w.acc_sd).toBeLessThan(12);
  });

  it("folds the rating line into each window", () => {
    const ratings: [number, number][] = [
      [at("2026-11-01"), 1000],
      [at("2026-11-26"), 1040],
      [at("2026-11-29"), 1060],
    ];
    const [prev, cur] = windowSeries([], 7, TODAY, 2, ratings);
    expect(prev.rating).toBe(1000);
    expect(prev.rating_change).toBeNull();
    expect(cur.rating).toBe(1060);
    expect(cur.rating_change).toBe(60);
  });

  it("calls a change better only beyond chance and with enough games", () => {
    const [prev, cur] = windowSeries([day("2026-11-20", 30, 40, 70), day("2026-11-28", 30, 70, 80)], 7, TODAY, 2);
    const big = compareWindows(cur, prev);
    expect(big.find((c) => c.key === "score")?.verdict).toBe("better");
    expect(big.find((c) => c.key === "accuracy")?.verdict).toBe("better");
    expect(recapVerdict(big, cur, prev)).toEqual({ kind: "both", dir: "better" });

    const few = windowSeries([day("2026-11-20", 4, 25, 70), day("2026-11-28", 4, 75, 80)], 7, TODAY, 2);
    const small = compareWindows(few[1], few[0]);
    expect(small.every((c) => c.verdict === null)).toBe(true);
    expect(recapVerdict(small, few[1], few[0])).toEqual({ kind: "thin", need: 10 });

    // Two analysed games are no average to compare.
    const tiny = windowSeries([day("2026-11-20", 2, 50, 60), day("2026-11-28", 2, 50, 90)], 7, TODAY, 2);
    expect(compareWindows(tiny[1], tiny[0]).find((c) => c.key === "accuracy")?.delta).toBeNull();
  });

  it("picks the rating line played lately, not the longest one", () => {
    const old = Array.from({ length: 50 }, (_, i): [number, number] => [at("2024-01-01") + i * 86400, 1200]);
    const recent = Array.from({ length: 5 }, (_, i): [number, number] => [at("2026-11-20") + i * 86400, 1000]);
    expect(mainPool({ Blitz: old, Rapid: recent }, at(TODAY))).toBe("Rapid");
    expect(mainPool({ Blitz: old }, at(TODAY))).toBe("Blitz");
    expect(mainPool({}, at(TODAY))).toBeNull();
  });
});

describe("pulse visits", () => {
  it("keeps the reference visit until a new visit starts, and only reports real news", () => {
    const snap = (when: number, games: number) => ({ at: when, games, analyzed: games, rating: { pool: "Blitz", value: 1000 + games } });
    let s = rollVisit({ last: null, current: null }, snap(0, 10));
    expect(sinceVisit(s, snap(1, 10))).toBeNull();
    s = rollVisit(s, snap(1000, 12));
    expect(s.last).toBeNull();
    s = rollVisit(s, snap(VISIT_GAP_MS + 5, 15));
    const since = sinceVisit(s, snap(VISIT_GAP_MS + 5, 15));
    expect(since?.newGames).toBe(3);
    expect(since?.rating).toEqual({ pool: "Blitz", from: 1012, to: 1015 });
    expect(sinceHasNews(since)).toBe(true);
    expect(sinceHasNews({ at: 0, newGames: 0, newAnalyzed: 0, rating: { pool: "Blitz", from: 1000, to: 1000 } })).toBe(false);
  });
});

describe("pulse goals", () => {
  it("measures progress from where the player started and needs enough analysed games", () => {
    const few = windowStats([day("2026-11-28", 5, 50, 80, 5, 0.5)], "2026-11-01", TODAY);
    const ratings = { Blitz: [[at("2026-11-01"), 1000], [at("2026-11-29"), 1100]] as [number, number][], Rapid: [[at("2026-11-29"), 1500]] as [number, number][] };
    const g = goalProgress({ accuracy: { target: 85, start: 75 }, rating: { pool: "Blitz", target: 1200, start: 1000 } }, few, ratings);
    const acc = g.find((x) => x.key === "accuracy")!;
    // 80 of a way from 75 to 85 is half, not 80/85 = 94 %.
    expect(acc.progress).toBeCloseTo(0.5);
    expect(acc.enough).toBe(false);
    // The rating goal reads its own line even when another one is played more.
    expect(g.find((x) => x.key === "rating")?.value).toBe(1100);
    expect(g.find((x) => x.key === "rating")?.progress).toBeCloseTo(0.5);

    const enough = windowStats([day("2026-11-28", 12, 50, 90, 5, 0.5)], "2026-11-01", TODAY);
    const met = goalProgress({ accuracy: { target: 85 }, blunders: { target: 1, start: 2 } }, enough, {});
    expect(met.every((x) => x.met && x.progress === 1)).toBe(true);
  });
});

describe("pulse rating after a break", () => {
  it("does not measure a window's rating change from a rating a year old", () => {
    const ratings: [number, number][] = [
      [at("2025-10-01"), 1000],
      [at("2026-11-20"), 1400],
      [at("2026-11-28"), 1420],
    ];
    const w = windowStats([], "2026-11-01", TODAY, ratings);
    expect(w.rating).toBe(1420);
    expect(w.rating_change).toBe(20);
  });
});
