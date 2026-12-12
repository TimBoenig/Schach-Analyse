import { describe, expect, it } from "vitest";

import { evalAnswer, evalDeck, nextSquare, shuffle, stormDeck, stormSolved, withScore } from "../../src/domain/arcade";
import type { Exercise, PuzzleExercise } from "../../src/domain/training";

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

  it("storm deck deals only puzzles, the costliest errors in the first third", () => {
    const pool = [
      ...[0.1, 0.9, 0.5, 0.8, 0.2, 0.4].map((l, i) => puzzle(`p${i}`, { wp_loss: l })),
      { id: "r", kind: "repertoire" } as Exercise,
    ];
    const deck = stormDeck(pool, seq(0.7, 0.2));
    expect(deck).toHaveLength(6);
    expect(deck.slice(0, 2).map((e) => e.wp_loss).sort()).toEqual([0.8, 0.9]);
    expect(deck.slice(4).map((e) => e.wp_loss).sort()).toEqual([0.1, 0.2]);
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
});
