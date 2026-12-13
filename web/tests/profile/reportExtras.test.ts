import { describe, expect, it } from "vitest";

import { gameSummary, trainingPaths } from "../../src/domain/profile";
import type { GameReview, KeyMoment, PhaseReview } from "../../src/domain/profile/models";
import { emptyMove } from "../../src/domain/types";
import { buildMoves } from "./fixtures";

const km = (ply: number, classification: string, before: number, after: number, by_user = true, best = ""): KeyMoment => ({
  ply_index: ply,
  move_label: `M${ply}`,
  by_user,
  classification,
  title: "",
  text: "",
  wp_before: before,
  wp_after: after,
  best_move_san: best,
});
const phase = (p: string, errors: number): PhaseReview => ({ phase: p, name: p, accuracy: 80, moves: 10, errors, grade: "2,0 (gut)", comment: "" });
const review = (over: Partial<GameReview>): GameReview =>
  ({ key_moments: [], turning_point: null, phases: [], move_counts: {}, ...over }) as GameReview;

describe("game in three sentences", () => {
  it("tells the turning point, the costliest move with its better move and the best moment", () => {
    const blunder = km(20, "Blunder", 0.7, 0.2, true, "Nf3");
    const lines = gameSummary(review({ key_moments: [km(10, "Brilliant", 0.5, 0.7), blunder], turning_point: blunder }), buildMoves(), true);
    expect(lines).toEqual([
      "Bis zu deinem Zug M20 lagst du vorn, danach hinten.",
      "Am meisten kostete M20: Hier hättest du Nf3 spielen können.",
      "Dein stärkster Moment war M10.",
    ]);
  });

  it("names the opponent's turning point and falls back to the usual standing without a real swing", () => {
    const opp = km(15, "Blunder", 0.3, 0.8, false);
    expect(gameSummary(review({ key_moments: [opp], turning_point: opp }), buildMoves(), true)[0]).toBe("Bis zum Zug M15 deines Gegners lagst du hinten, danach vorn.");
    // 0.55 -> 0.45 stays "etwa gleichauf": no turning sentence, the average standing instead.
    const small = km(15, "Inaccuracy", 0.55, 0.45);
    expect(gameSummary(review({ key_moments: [small], turning_point: small }), buildMoves(), true)).toEqual(["Eine große Wende gab es nicht, du lagst meist etwa gleichauf."]);
  });

  it("does not repeat the turning move when nothing better is known", () => {
    const blunder = km(20, "Blunder", 0.7, 0.2);
    expect(gameSummary(review({ key_moments: [blunder], turning_point: blunder }), buildMoves(), true)).toHaveLength(1);
  });
});

describe("ways into training", () => {
  it("lists the game's errors, then the phases that went wrong", () => {
    const paths = trainingPaths(review({ move_counts: { Mistake: 1, Blunder: 2, Inaccuracy: 4 }, phases: [phase("opening", 1), phase("middlegame", 0), phase("endgame", 2)] }), buildMoves(), true);
    expect(paths).toEqual([
      { kind: "game", count: 3 },
      { kind: "endgame", errors: 2 },
      { kind: "opening", errors: 1 },
    ]);
  });

  it("offers nothing after a clean game", () => {
    expect(trainingPaths(review({ phases: [phase("middlegame", 0)] }), buildMoves(), true)).toEqual([]);
  });

  it("names the tactic pattern of an own serious error, never one of the opponent", () => {
    // 1. e4 d5 2. Qg4?? and Black's best answer takes the queen.
    const moves = [
      emptyMove({ uci: "d1g4", san: "Qg4", classification: "Blunder", fen_before: "rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2", best_move: "e4d5" }),
      emptyMove({ uci: "c8g4", san: "Bxg4", classification: "Best", fen_before: "rnbqkbnr/ppp1pppp/8/3p4/4P1Q1/8/PPPP1PPP/RNB1KBNR b KQkq - 1 2", best_move: "c8g4", pv: ["c8g4"] }),
    ];
    const r = review({ move_counts: { Blunder: 1 } });
    expect(trainingPaths(r, moves, true)).toEqual([
      { kind: "game", count: 1 },
      { kind: "motif", motif: "hung_piece", count: 1 },
    ]);
    expect(trainingPaths(review({}), moves, false)).toEqual([]);
  });
});
