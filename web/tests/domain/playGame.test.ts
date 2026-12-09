// Rules and record of a game on the play screen.
import { Chess } from "chess.js";
import { describe, expect, it } from "vitest";

import { boardOutcome, capturedBy, timeoutOutcome, toPgn } from "../../src/domain/play/game";
import type { PlayedMove } from "../../src/domain/play/types";
import { isBotGame } from "../../src/domain/metrics/bots";
import { parsePgnText } from "../../src/domain/pgn";

function replay(sans: string[]): { chess: Chess; moves: PlayedMove[] } {
  const chess = new Chess();
  const moves: PlayedMove[] = [];
  sans.forEach((san, i) => {
    const fenBefore = chess.fen();
    const m = chess.move(san);
    moves.push({ uci: m.from + m.to + (m.promotion ?? ""), san: m.san, fenBefore, fenAfter: chess.fen(), by: i % 2 === 0 ? "me" : "opp" });
  });
  return { chess, moves };
}

describe("how a game ends", () => {
  it("knows mate, stalemate, bare kings and repetition", () => {
    expect(boardOutcome(replay(["f3", "e5", "g4", "Qh4#"]).chess)).toEqual({ winner: "black", reason: "checkmate" });
    expect(boardOutcome(new Chess("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1"))).toEqual({ winner: null, reason: "stalemate" });
    expect(boardOutcome(new Chess("8/8/4k3/8/8/3K4/8/8 w - - 0 1"))?.reason).toBe("insufficient");
    expect(boardOutcome(replay(["Nf3", "Nf6", "Ng1", "Ng8", "Nf3", "Nf6", "Ng1", "Ng8"]).chess)).toEqual({ winner: null, reason: "repetition" });
    expect(boardOutcome(new Chess())).toBeNull();
  });

  it("a flag costs the game, unless the other side cannot mate", () => {
    expect(timeoutOutcome(new Chess(), "white")).toEqual({ winner: "black", reason: "timeout" });
    // White has only a king and a knight: Black's flag does not lose to that.
    expect(timeoutOutcome(new Chess("8/8/4k3/8/8/3KN3/8/8 w - - 0 1"), "black").winner).toBeNull();
    expect(timeoutOutcome(new Chess("8/8/4k3/8/8/3KR3/8/8 w - - 0 1"), "black").winner).toBe("white");
  });
});

describe("the saved game", () => {
  const { moves } = replay(["e4", "e5", "Nf3", "Nc6", "Bb5", "a6"]);
  const pgn = toPgn(moves, { white: "Tim", black: "Brilla Bot", event: "EndGameKing Computer Game", botColor: "black", timeControl: { base: 300, inc: 2 }, clocks: [298, 299, 295, 296, 290, 292], outcome: { winner: "white", reason: "resign" } });

  it("reads back as the same game, marked as a computer game with its clock times", () => {
    const [game] = parsePgnText(pgn);
    expect(game.moves.map((m) => m.san)).toEqual(["e4", "e5", "Nf3", "Nc6", "Bb5", "a6"]);
    expect(game.metadata).toMatchObject({ white: "Tim", black: "Brilla Bot", result: "1-0", time_control: "300+2", termination_mode: "resignation" });
    expect(game.moves[0].time_left).toBe(298);
    expect(game.moves[5].time_left).toBe(292);
    // The league, ratings and comparisons leave bot games out by this.
    expect(isBotGame({ white: game.metadata.white, black: game.metadata.black, event: game.metadata.event, pgn: game.pgn_content } as never, "white")).toBe(true);
  });

  it("an unfinished game and a game without a clock are written plainly", () => {
    const open = toPgn(moves.slice(0, 2), { white: "Tim", black: "Emil Bot", event: "EndGameKing Computer Game", botColor: "black", timeControl: null, outcome: null });
    expect(open).toContain('[Result "*"]');
    expect(open).toContain('[TimeControl "-"]');
    expect(open).not.toContain("%clk");
  });
});

describe("captured material", () => {
  it("lists what each side took and the lead", () => {
    // Black has lost a knight and a pawn, White nothing.
    const taken = capturedBy("rnbqkb1r/ppp1pppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
    expect(taken.white.sort()).toEqual(["n", "p"]);
    expect(taken.black).toEqual([]);
    expect(taken.balance).toBe(4);
  });
});
