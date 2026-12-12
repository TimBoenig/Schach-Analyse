// The player report: which slides appear for which data, that its sentences
// stay within the evidence rules, and that the famous-player match is honest.
import { describe, expect, it } from "vitest";

import { buildPlayerProfile } from "../../src/domain/profile";
import { findLookalike, LEGENDS, openingMatches } from "../../src/domain/profile/lookalike";
import type { StyleProfile } from "../../src/domain/profile/models";
import { buildWrapped, firstMoveOf, monthSpan, reportGames, thin, WRAPPED_DEFAULT, wrappedCounts, wrappedPeriod, wrappedPeriods, widerPeriod, type WrappedSlide } from "../../src/domain/profile/wrapped";
import { buildMoves, gameRow, profileGames, PUNISHED } from "./fixtures";

const period = wrappedPeriods(new Date(2026, 11, 1)).find((p) => p.key === "all")!;

function style(values: Record<string, number>, margin = 6): StyleProfile {
  const labels: Record<string, [string, string]> = {
    aggression: ["abwartend", "angriffslustig"],
    tactical: ["positionell", "taktisch"],
    trading: ["hält Spannung", "tauscht gern"],
    risk: ["sicherheitsorientiert", "riskant"],
    endgame: ["Entscheidung früh", "spielt lange"],
  };
  return {
    label: "Test",
    description: "",
    facts: [],
    axes: Object.entries(values).map(([key, value]) => ({ key, name: key, value, margin, low_label: labels[key][0], high_label: labels[key][1] })),
  };
}

const kinds = (slides: WrappedSlide[]) => slides.map((s) => s.kind);

describe("report periods", () => {
  const now = new Date(2026, 11, 2, 12);
  const daysAgo = (d: number) => now.getTime() / 1000 - d * 86400;

  it("starts with half a year and maps unknown keys to it", () => {
    expect(WRAPPED_DEFAULT).toBe("180");
    expect(wrappedPeriod("180", now).date).toBe("Last 180 Days");
    expect(wrappedPeriod("90", now).date).toBe("Last 90 Days");
    expect(wrappedPeriod("bogus", now).key).toBe("180");
    expect(wrappedPeriods(now).map((p) => p.key)).toEqual(["90", "180", "365", "year", "all"]);
  });

  it("counts each period's games and offers the shortest one with enough when a period is thin", () => {
    // 4 games last month, 8 more in the spring, 20 two years ago, one undated.
    const times = [...[5, 10, 15, 20].map(daysAgo), ...Array.from({ length: 8 }, (_, i) => daysAgo(200 + i)), ...Array.from({ length: 20 }, (_, i) => daysAgo(800 + i)), null];
    const counts = wrappedCounts(times, now);
    expect(counts).toEqual({ "90": 4, "180": 4, "365": 12, year: 12, all: 33 });
    expect(widerPeriod("180", counts, now)?.key).toBe("365");
    expect(widerPeriod("365", counts, now)?.key).toBe("all");
    expect(widerPeriod("all", { "90": 1, "180": 2, "365": 3, year: 3, all: 4 }, now)).toBeNull();
  });
});

describe("player report", () => {
  it("tells a period from intro to summary, with streak, rival and only tested comparisons", () => {
    const rows = profileGames(12, 14);
    const profile = buildPlayerProfile(rows, ["Tim"]);
    const games = reportGames(rows, ["Tim"]);
    expect(games).toHaveLength(26);
    expect(games[0].moves).toBe(13);
    expect(games[0].firstMove).toBe("e4");

    const report = buildWrapped(profile, games, period);
    const k = kinds(report.slides);
    expect(k[0]).toBe("intro");
    expect(k[k.length - 1]).toBe("outro");
    expect(k).toEqual(expect.arrayContaining(["volume", "results", "accuracy", "upsets"]));

    const results = report.slides.find((s) => s.kind === "results")!;
    if (results.kind !== "results") throw new Error();
    expect([results.wins, results.draws, results.losses]).toEqual([14, 0, 12]);
    // The 14 clean June games are the longest run of wins.
    expect(results.streak?.length).toBe(14);
    // Every game was played with White: no colour comparison without Black games.
    expect(results.colors.better).toBeNull();

    const upsets = report.slides.find((s) => s.kind === "upsets")!;
    if (upsets.kind !== "upsets") throw new Error();
    // Equal ratings in every game: a win is never called an upset.
    expect(upsets.upset).toBeNull();
    expect(upsets.rival).toMatchObject({ name: "Gegner", games: 26, wins: 14, losses: 12 });

    const volume = report.slides.find((s) => s.kind === "volume")!;
    if (volume.kind !== "volume") throw new Error();
    expect(volume.moves).toBe(26 * 13);
    expect(volume.activeDays).toBe(26);
    expect(volume.busiest?.games).toBe(1);
    expect(volume.months.map((m) => [m.key, m.games])).toEqual([
      ["2026-05", 12],
      ["2026-06", 14],
    ]);
    // One time control only: nothing to compare.
    expect(results.speeds).toEqual([]);

    const records = report.slides.find((s) => s.kind === "records")!;
    if (records.kind !== "records") throw new Error();
    expect(records.avgMoves).toBe(13);
    expect(records.quickestWin?.moves).toBe(13);
    expect(records.longest?.moves).toBe(13);
    expect(records.winsUp).toBe(0);

    const outro = report.slides[report.slides.length - 1];
    if (outro.kind !== "outro") throw new Error();
    expect(outro.games).toBe(26);
    expect(Math.round(outro.scorePct)).toBe(54);
  });

  it("names the strongest win an upset only from a real rating gap and leaves out empty slides", () => {
    const rows = [
      ...Array.from({ length: 10 }, (_, i) => gameRow(`g${i}`, buildMoves(PUNISHED), { result: "1-0", utc: `2026.03.${String(i + 1).padStart(2, "0")} 12:00:00` })),
    ];
    rows[3] = { ...rows[3], black: "Großmeister", black_elo: "1720" };
    const profile = buildPlayerProfile(rows, ["Tim"]);
    const report = buildWrapped(profile, reportGames(rows, ["Tim"]), period);
    const upsets = report.slides.find((s) => s.kind === "upsets");
    if (upsets?.kind !== "upsets") throw new Error();
    expect(upsets.upset).toMatchObject({ opponent: "Großmeister", rating: 1720, gap: 220 });
    const records = report.slides.find((s) => s.kind === "records");
    if (records?.kind !== "records") throw new Error();
    expect(records.winsUp).toBe(1);
    // The same rating in every game: the line is told as steady, not as progress.
    const rating = report.slides.find((s) => s.kind === "rating");
    if (rating?.kind !== "rating") throw new Error();
    expect([rating.start, rating.current, rating.peak]).toEqual([1500, 1500, 1500]);
    expect(rating.mood).toBe("happy");
  });

  it("scores each time control with enough games, most played first", () => {
    const rows = Array.from({ length: 10 }, (_, i) => gameRow(`s${i}`, buildMoves(PUNISHED), { result: i === 0 ? "0-1" : "1-0", utc: `2026.03.${String(i + 1).padStart(2, "0")} 12:00:00` }));
    // Four blitz games beside five rapid ones; one bullet game is too few for its own row.
    for (const i of [0, 1, 2, 4]) rows[i] = { ...rows[i], speed_category: "Blitz" };
    rows[5] = { ...rows[5], speed_category: "Bullet" };
    const report = buildWrapped(buildPlayerProfile(rows, ["Tim"]), reportGames(rows, ["Tim"]), period);
    const results = report.slides.find((s) => s.kind === "results");
    if (results?.kind !== "results") throw new Error();
    expect(results.speeds.map((r) => [r.speed, r.games, r.scorePct])).toEqual([
      ["Rapid", 5, 100],
      ["Blitz", 4, 75],
    ]);
  });

  it("reads the first move from a PGN and thins long lines evenly", () => {
    expect(firstMoveOf('[White "a"]\n\n1. d4 Nf6 2. c4 1-0')).toBe("d4");
    expect(firstMoveOf("1.Nf3+ d5")).toBe("Nf3");
    expect(firstMoveOf("")).toBeNull();
    const line = thin(
      Array.from({ length: 100 }, (_, i) => i),
      5,
    );
    expect(line).toEqual([0, 25, 50, 74, 99]);
    // Quiet months stay in the chart, across the turn of the year.
    expect(monthSpan(["2025-11", "2026-02"])).toEqual(["2025-11", "2025-12", "2026-01", "2026-02"]);
    expect(monthSpan([])).toEqual([]);
  });
});

describe("who plays like you", () => {
  it("matches an attacking, risky style with an attacker and a safe positional style with a safety player", () => {
    const attacker = findLookalike(style({ aggression: 92, tactical: 90, trading: 22, risk: 90, endgame: 30 }))!;
    expect(attacker.best.legend.id).toBe("tal");
    expect(attacker.pronounced).toBe(true);
    expect(attacker.best.shared.map((s) => s.label)).toEqual(expect.arrayContaining(["angriffslustig", "riskant"]));

    const safe = findLookalike(style({ aggression: 18, tactical: 30, trading: 66, risk: 12, endgame: 70 }))!;
    expect(safe.best.legend.id).toBe("petrosian");
    expect(safe.runners).toHaveLength(2);
  });

  it("calls a style near the middle unpronounced and names differences only across the middle", () => {
    const mid = findLookalike(style({ aggression: 52, tactical: 49, trading: 55, risk: 47, endgame: 51 }))!;
    expect(mid.pronounced).toBe(false);
    expect(mid.best.shared).toEqual([]);
    expect(mid.best.differs).toBeNull();

    // A careful player matched against Tal: the risk axis is the honest difference.
    const careful = findLookalike(style({ aggression: 80, tactical: 85, trading: 30, risk: 15, endgame: 35 }), [], null, LEGENDS.filter((l) => l.id === "tal"))!;
    expect(careful.best.differs).toMatchObject({ key: "risk", label: "sicherheitsorientiert", legendLabel: "riskant" });
  });

  it("needs a measured style and lets openings break ties", () => {
    expect(findLookalike(null)).toBeNull();
    expect(openingMatches("Spanish Game: Berlin Defense", "Ruy Lopez")).toBe(true);
    expect(openingMatches("King's Indian Attack", "King's Indian")).toBe(false);
    expect(openingMatches("Sicilian Defense: Najdorf Variation", "Sicilian")).toBe(true);

    const even = style({ aggression: 50, tactical: 50, trading: 50, risk: 50, endgame: 50 }, 0);
    const pair = LEGENDS.filter((l) => l.id === "anand" || l.id === "ding");
    const plain = findLookalike(even, [], null, pair)!;
    const withCatalan = findLookalike(even, [{ name: "Catalan Opening", games: 30 }], "d4", pair)!;
    expect(withCatalan.best.legend.id).toBe("ding");
    expect(withCatalan.best.openings).toContain("Catalan");
    expect(withCatalan.best.closeness).toBeGreaterThan(plain.runners.concat(plain.best).find((m) => m.legend.id === "ding")!.closeness);
  });
});
