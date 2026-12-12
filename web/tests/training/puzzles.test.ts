import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { Board, moveFromUci } from "../../src/domain/tactics/board";
import {
  expectedScore,
  NEW_PUZZLE_STATE,
  parsePuzzles,
  pickPuzzle,
  PUZZLE_THEMES,
  puzzleExercise,
  puzzleStreak,
  recordPuzzle,
  TARGET_BELOW,
  themeRates,
  type PuzzleRow,
} from "../../src/domain/training";

const all = parsePuzzles(JSON.parse(readFileSync(new URL("../../public/puzzles/lichess.json", import.meta.url), "utf8")) as PuzzleRow[]);

describe("lichess puzzle set", () => {
  it("covers the rating range with known themes and legal lines", () => {
    expect(all.length).toBeGreaterThan(5000);
    for (const lo of [500, 1000, 1500, 2000, 2500]) expect(all.filter((p) => p.rating >= lo && p.rating < lo + 100).length).toBeGreaterThan(100);
    for (const p of all) for (const th of p.themes) expect(th in PUZZLE_THEMES).toBe(true);
    for (const p of all.filter((_, i) => i % 50 === 0)) {
      const b = new Board(p.fen);
      for (const u of p.moves) {
        const m = moveFromUci(u);
        expect(b.isLegal(m)).toBe(true);
        b.push(m);
      }
    }
  });

  it("turns a puzzle into an exercise after the opponent's first move", () => {
    const ex = puzzleExercise(all[0]);
    expect(ex.intro?.uci).toBe(all[0].moves[0]);
    expect(ex.moves).toEqual(all[0].moves.slice(1));
    expect(ex.fen).not.toBe(all[0].fen);
    expect(ex.solution_san).not.toBe(ex.solution);
  });
});

describe("puzzle rating", () => {
  const pz = { id: "x", fen: "", moves: [], rating: 1200, themes: ["fork"] };

  it("serves puzzles below the rating, so most are solved", () => {
    expect(expectedScore(1500, 1500 - TARGET_BELOW)).toBeGreaterThan(0.7);
    const p = pickPuzzle(all, [], 1300, null, () => 0)!;
    expect(Math.abs(p.rating - 1300)).toBeLessThanOrEqual(75);
    const fork = pickPuzzle(all, [], 2600, "fork", () => 0.5)!;
    expect(fork.themes).toContain("fork");
  });

  it("does not repeat recently seen puzzles", () => {
    const first = pickPuzzle(all, [], 900, null, () => 0)!;
    expect(pickPuzzle(all, [first.id], 900, null, () => 0)!.id).not.toBe(first.id);
  });

  it("moves the rating, logs days and themes, and leaves it alone unrated", () => {
    let s = recordPuzzle(NEW_PUZZLE_STATE, pz, true, "2026-12-10");
    expect(s.rating).toBeGreaterThan(1200);
    s = recordPuzzle(s, { ...pz, id: "y" }, false, "2026-12-11");
    expect(s.days["2026-12-11"][0]).toBe(1);
    expect(s.themes.fork).toEqual([2, 1]);
    expect(s.seen).toEqual(["x", "y"]);
    expect(recordPuzzle(s, pz, true, "2026-12-11", false).rating).toBe(s.rating);
    expect(puzzleStreak(s, "2026-12-11")).toBe(2);
    expect(puzzleStreak(s, "2026-12-13")).toBe(0);
    expect(themeRates(s, 2)).toEqual([{ theme: "fork", done: 2, rate: 0.5 }]);
  });
});
