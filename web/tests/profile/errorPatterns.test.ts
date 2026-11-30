// Error patterns: which kind of mistake a serious error was, and the
// aggregated "Häufigste Fehler" with its evidence rules.
import { describe, expect, it } from "vitest";

import { buildErrorPatterns, classifyErrorMotif, extractFeatures, type GameFeatures } from "../../src/domain/profile";
import { MIN_ERRORS } from "../../src/domain/profile/evidence";
import { motifExercises } from "../../src/domain/training";
import type { Exercise } from "../../src/domain/training/exercises";
import { emptyMove, type MoveData } from "../../src/domain/types";
import { buildMoves, gameRow } from "./fixtures";

const move = (fen: string, uci: string, extra: Partial<MoveData> = {}) => emptyMove({ fen_before: fen, uci, classification: "Blunder", ...extra });

describe("classifyErrorMotif", () => {
  it.each([
    {
      name: "a knight left where a pawn takes it",
      err: move("4k3/8/3p4/8/8/5N2/8/4K3 w - - 0 1", "f3e5"),
      next: move("4k3/8/3p4/4N3/8/8/8/4K3 b - - 1 1", "d6e5", { pv: ["d6e5"] }),
      want: "hung_piece",
    },
    {
      name: "a king move that allows a knight fork of king and queen",
      err: move("4k3/8/8/8/4n3/8/8/3Q2K1 w - - 0 1", "g1h1"),
      next: move("4k3/8/8/8/4n3/8/8/3Q3K b - - 1 1", "e4f2", { pv: ["e4f2", "h1g1", "f2d1"] }),
      want: "fork_allowed",
    },
    {
      name: "a move after which the opponent mates in two",
      err: move("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", "f2f3"),
      next: move("rnbqkbnr/pppppppp/8/8/8/5P2/PPPPP1PP/RNBQKBNR b KQkq - 0 1", "e7e5", { eval_before_mate: -2 }),
      want: "mate_allowed",
    },
    {
      name: "a forced mate not played (Black to move, White-perspective score)",
      err: move("4k3/8/8/8/8/8/8/4K3 b - - 0 1", "e8d8", { eval_before_mate: -3 }),
      next: move("3k4/8/8/8/8/8/8/4K3 w - - 1 2", "e1e2", { eval_before_cp: 0 }),
      want: "mate_missed",
    },
    {
      name: "a free queen not taken",
      err: move("4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1", "e1e2", { best_move: "d1d5", pv: ["d1d5"] }),
      next: move("4k3/8/8/3q4/8/8/4K3/3R4 b - - 1 1", "e8e7"),
      want: "tactic_missed",
    },
  ])("$name: $want", ({ err, next, want }) => {
    expect(classifyErrorMotif(err, next, "middlegame")).toBe(want);
  });

  it("falls back to the phase when no motif fits", () => {
    const err = move("4k3/8/8/8/8/8/4P3/4K3 w - - 0 1", "e1d1", { best_move: "e2e4", pv: ["e2e4"] });
    const next = move("4k3/8/8/8/8/8/4P3/3K4 b - - 1 1", "e8e7", { pv: ["e8e7"] });
    expect(classifyErrorMotif(err, next, "endgame")).toBe("endgame");
    expect(classifyErrorMotif(err, next, "middlegame")).toBe("positional");
  });
});

// Three serious errors per game (White plies 4, 10 and 16 of the fixture line).
const ERRORS = { 4: ["Blunder", 0.2], 10: ["Mistake", 0.2], 16: ["Blunder", 0.2] } as const;

function games(n: number, motifOf: (i: number) => "hung_piece" | "positional"): GameFeatures[] {
  return Array.from({ length: n }, (_, i) => {
    const day = String((i % 28) + 1).padStart(2, "0");
    const month = String(Math.floor(i / 28) + 3).padStart(2, "0");
    const f = extractFeatures(gameRow(`g${i}`, buildMoves(ERRORS as never), { utc: `2026.${month}.${day} 18:00:00` }), "white");
    for (const m of f.moves) if (m.is_serious_error) m.motif = motifOf(i);
    return f;
  });
}

describe("buildErrorPatterns", () => {
  it("counts, ranks and tests the trend of each pattern", () => {
    // The older half of 30 games hangs pieces, the newer half only makes positional errors.
    const p = buildErrorPatterns(games(30, (i) => (i < 15 ? "hung_piece" : "positional")));
    expect(p.errors).toBe(90);
    const hung = p.rows.find((r) => r.key === "hung_piece")!;
    expect(hung).toMatchObject({ count: 45, games: 15, early: { count: 45 }, late: { count: 0 }, trend: -1 });
    expect(hung.share).toBeCloseTo(0.5);
    expect(hung.per_100 * p.moves).toBeCloseTo(4500);
    // Positional errors tie in count but are left over, never named as the top pattern.
    expect(p.top).toBe("hung_piece");
    expect(p.rows.find((r) => r.key === "positional")!.trend).toBe(1);
    // Newest example first, opening the error's own position.
    expect(hung.examples[0].game_id).toBe("g14");
    expect(hung.examples).toHaveLength(6);
  });

  it("names no top pattern below the minimum number of errors", () => {
    const p = buildErrorPatterns(games(3, () => "hung_piece"));
    expect(p.errors).toBeLessThan(MIN_ERRORS);
    expect(p.top).toBeNull();
    // Too few moves per half: no trend verdict either.
    expect(p.rows[0].trend).toBe(0);
  });

  it("compares with the opponents of the same games", () => {
    const own = games(30, () => "hung_piece");
    const opp = games(30, () => "positional");
    const hung = buildErrorPatterns(own, opp).rows.find((r) => r.key === "hung_piece")!;
    expect(hung.opp_per_100).toBe(0);
    expect(hung.vs_opp).toBe(1);
  });
});

describe("motifExercises", () => {
  it("drills the puzzles of one pattern, newest game first", () => {
    const puzzle = (id: string, motif: string, date: string) => ({ id, kind: "puzzle", motif, date, ply_index: 1 }) as unknown as Exercise;
    const pool = [puzzle("a", "hung_piece", "2026.01.01"), puzzle("b", "fork_allowed", "2026.02.01"), puzzle("c", "hung_piece", "2026.03.01")];
    expect(motifExercises(pool, "hung_piece")).toEqual(["c", "a"]);
  });
});
