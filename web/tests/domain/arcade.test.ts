import { describe, expect, it } from "vitest";

import { boardPoints, checksDeck, countChecks, evalAnswer, evalDeck, gameOfDay, hangingDeck, isLight, knightMoves, knightTarget, medalOf, nextSquare, shuffle, stormDeck, standings, stormSolved, STORM_CARDS, stormTarget, withRound, withScore } from "../../src/domain/arcade";
import type { PuzzleExercise } from "../../src/domain/training";

const puzzle = (id: string, over: Partial<PuzzleExercise> = {}): PuzzleExercise =>
  ({ id, kind: "puzzle", fen: "8/8/8/8/8/8/8/K6k w - - 0 1", accept: ["a1a2"], wp_before: 0.5, wp_loss: 0.2, ...over }) as PuzzleExercise;

// Deterministic "random": a fixed sequence.
const seq = (...xs: number[]) => {
  let i = 0;
  return () => xs[i++ % xs.length];
};

describe("arcade", () => {
  it("shuffle keeps every element", () => {
    expect(shuffle([1, 2, 3, 4, 5], seq(0.9, 0.1, 0.5, 0.3)).sort()).toEqual([1, 2, 3, 4, 5]);
  });

  it("storm deck starts very easy and never gets easier", () => {
    const all = Array.from({ length: 400 }, (_, i) => ({ id: `z${i}`, fen: "", moves: [], rating: 400 + i * 6, themes: [] }));
    const deck = stormDeck(all, seq(0.7, 0.2, 0.5));
    expect(deck).toHaveLength(STORM_CARDS);
    expect(new Set(deck.map((p) => p.id)).size).toBe(STORM_CARDS);
    expect(deck[0].rating).toBeLessThanOrEqual(stormTarget(0) + 75);
    expect(deck.map((p) => p.rating)).toEqual(deck.map((p) => p.rating).sort((x, y) => x - y));
    expect(deck.at(-1)!.rating).toBeGreaterThan(stormTarget(STORM_CARDS / 2));
    expect(stormDeck([])).toEqual([]);
  });

  it("accepts stored answers and any promotion of a stored pawn move", () => {
    const ex = puzzle("p", { accept: ["e7e8", "a1a2"] });
    expect(stormSolved(ex, "a1a2")).toBe(true);
    expect(stormSolved(ex, "e7e8n")).toBe(true);
    expect(stormSolved(ex, "a1b1")).toBe(false);
  });

  it("reads who is better from the side to move", () => {
    const w = "8/8/8/8/8/8/8/K6k w - - 0 1";
    const b = "8/8/8/8/8/8/8/K6k b - - 0 1";
    expect(evalAnswer({ fen: w, wp_before: 0.8 })).toBe("white");
    expect(evalAnswer({ fen: b, wp_before: 0.8 })).toBe("black");
    expect(evalAnswer({ fen: b, wp_before: 0.2 })).toBe("white");
    expect(evalAnswer({ fen: w, wp_before: 0.53 })).toBe("equal");
    expect(evalAnswer({ fen: w, wp_before: 0.62 })).toBeNull();
    expect(evalDeck([puzzle("a", { wp_before: 0.62 }), puzzle("b", { wp_before: 0.9 })])).toEqual([{ id: "b", fen: w, answer: "white" }]);
  });

  it("never asks the same square twice in a row", () => {
    expect(nextSquare("a1", seq(0, 0, 0.5, 0.5))).toBe("e5");
    expect(nextSquare(null, seq(0.99, 0.99))).toBe("h8");
  });

  it("keeps the best score", () => {
    const best = { storm: 7 };
    expect(withScore(best, "storm", 5)).toBe(best);
    expect(withScore(best, "storm", 9)).toEqual({ storm: 9 });
    expect(withScore(best, "squares", 3)).toEqual({ storm: 7, squares: 3 });
  });

  it("gives medals and keeps the last rounds", () => {
    expect([0, 8, 15, 30].map((n) => medalOf("storm", n))).toEqual([0, 1, 2, 3]);
    let h = {};
    for (let i = 0; i < 14; i++) h = withRound(h, "colors", i, "2026-12-12");
    expect((h as { colors: { score: number }[] }).colors.map((r) => r.score)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
    expect(gameOfDay("2026-12-12")).not.toBe(gameOfDay("2026-12-13"));
  });

  it("knows square colours and knight jumps", () => {
    expect(isLight("a1")).toBe(false);
    expect(isLight("h1")).toBe(true);
    expect(isLight("e4")).toBe(true);
    expect(knightMoves("a1").sort()).toEqual(["b3", "c2"]);
    expect(knightMoves("d4")).toHaveLength(8);
    // a1 and b3 (one jump) are refused, c3 is taken.
    expect(knightTarget("a1", seq(0, 0, 0.13, 0.26, 0.26, 0.26))).toBe("c3");
  });

  it("finds pieces that hang and counts checks", () => {
    // White to move, the black queen on d5 is attacked by the pawn on e4 and not worth defending.
    const hang = "4k3/8/8/3q4/4P3/8/8/4K3 w - - 0 1";
    expect(hangingDeck([puzzle("h", { fen: hang }), puzzle("n")])).toEqual([{ id: "h", fen: hang, squares: ["d5"] }]);
    // Only Rh8 checks: the rook's way along the first rank ends at its own king.
    expect(countChecks("4k3/8/8/8/8/8/8/4K2R w - - 0 1")).toBe(1);
    const deck = checksDeck([puzzle("a", { fen: "4k3/8/8/8/8/8/8/4K2R w - - 0 1" }), puzzle("b"), puzzle("c"), puzzle("d")]);
    expect(deck.filter((c) => c.answer === 0)).toHaveLength(1);
  });
});

describe("arcade leaderboard", () => {
  const row = (player: string, game: string, score: number, me = false) => ({ player, name: null, game, score, me });
  it("ranks one game by score, equal scores share a place", () => {
    const s = standings([row("a", "storm", 10), row("b", "storm", 20), row("c", "storm", 10, true), row("b", "eval", 99)], "storm");
    expect(s.map((x) => [x.player, x.rank])).toEqual([["b", 1], ["c", 2], ["a", 2]]);
  });
  it("sums gold-normalised points over all games and drops unknown games", () => {
    const s = standings([row("a", "storm", 25), row("a", "knight", 13), row("b", "colors", 56), row("b", "old", 500)], "all");
    expect(s.map((x) => [x.player, x.points, x.rank])).toEqual([["a", 200, 1], ["b", 200, 1]]);
    expect(boardPoints("storm", 12)).toBe(48);
  });
});
