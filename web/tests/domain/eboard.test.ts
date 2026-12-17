// Electronic board: the ChessLink protocol, reading moves from the board and the lights.
import { Chess } from "chess.js";
import { describe, expect, it } from "vitest";

import {
  Decoder,
  START_PLACEMENT,
  detectOrientation,
  encode,
  ledCommand,
  ledsFor,
  placementFen,
  placementOf,
  realIndex,
  toReal,
  type Orientation,
} from "../../src/domain/eboard/chesslink";
import { tally } from "../../src/domain/eboard/duel";
import { LED, REACTION_MS, boardLights, moveSquares, readBoard, waveLeds } from "../../src/domain/eboard/sync";
import type { MoveData } from "../../src/domain/types";

const text = (bytes: Uint8Array) => String.fromCharCode(...bytes.map((b) => b & 0x7f));
const parityOk = (bytes: Uint8Array) => [...bytes].every((b) => b.toString(2).split("1").length % 2 === 0);

/** A status reply the way the board sends it: "s", 64 squares, check digits, odd parity. */
const statusBytes = (raw: string) => encode(`s${raw}`);

/** The board's own order for a FEN-order placement in orientation `o` (the mappings are their own inverse). */
const rawOf = (real: string, o: Orientation) => toReal(real, o);

describe("ChessLink protocol", () => {
  it("adds the XOR check and an odd parity bit", () => {
    // "V": 0x56 -> check "56"; "S": 0x53 -> "53" (the spec's examples).
    expect(text(encode("V"))).toBe("V56");
    expect(text(encode("S"))).toBe("S53");
    expect(text(encode("X"))).toBe("X58");
    expect(parityOk(encode("L20" + "00".repeat(81)))).toBe(true);
    // Check digits are always two characters.
    expect(text(encode("W0204"))).toBe("W020451");
    expect(text(encode("SS"))).toBe("SS00");
  });

  it("decodes replies split into Bluetooth-sized pieces, skipping garbage and broken ones", () => {
    const d = new Decoder();
    const status = statusBytes(START_PLACEMENT);
    const broken = encode("v0102");
    broken[3] ^= 0x01; // one wrong digit
    const stream = new Uint8Array([0x33, ...broken, ...status, ...encode("v0102"), ...encode("l")]);
    const replies = [];
    for (let i = 0; i < stream.length; i += 20) replies.push(...d.push(stream.slice(i, i + 20)));
    expect(replies.map((r) => r.kind)).toEqual(["s", "v", "l"]);
    expect(replies[0].data).toBe(START_PLACEMENT);
    expect(replies[1].data).toBe("0102");
  });

  it("finds the orientation from the start position in every way the board can lie", () => {
    for (const o of [0, 1, 2, 3] as const) {
      const raw = rawOf(START_PLACEMENT, o);
      expect(detectOrientation(raw)).toBe(o);
      expect(toReal(raw, o)).toBe(START_PLACEMENT);
    }
    expect(detectOrientation(placementOf(new Chess("rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1").fen()))).toBeNull();
    for (let i = 0; i < 64; i++) for (const o of [0, 1, 2, 3] as const) expect(realIndex(realIndex(i, o), o)).toBe(i);
  });

  it("lights the four corners of a square, as the spec numbers the LEDs", () => {
    // LED 1 is the a8 corner, LED 9 the a1 corner, LED 73 h8, LED 81 h1 (1-based).
    const lit = (sq: string, o: Orientation = 0) =>
      ledsFor({ [sq]: 0xff }, o)
        .map((v, k) => (v ? k + 1 : 0))
        .filter(Boolean);
    expect(lit("a8")).toEqual([1, 2, 10, 11]);
    expect(lit("a1")).toEqual([8, 9, 17, 18]);
    expect(lit("h8")).toEqual([64, 65, 73, 74]);
    expect(lit("h1")).toEqual([71, 72, 80, 81]);
    // Turned round, a8 is where h1 was.
    expect(lit("a8", 1)).toEqual(lit("h1"));
    // Neighbours share corners: the patterns are combined.
    const both = ledsFor({ e2: 0xf0, e3: 0x0f }, 0);
    expect(both.filter((v) => v === 0xff)).toHaveLength(2);
    expect(ledCommand(both)).toMatch(/^L20[0-9A-F]{162}$/);
    expect(ledCommand(ledsFor({}, 0))).toBe("X");
  });

  it("turns a placement back into a FEN for the preview", () => {
    expect(placementFen(START_PLACEMENT).split(" ")[0]).toBe("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR");
  });
});

const play = (fen: string, uci: string) => {
  const c = new Chess(fen);
  c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  return c.fen();
};
const START = new Chess().fen();

describe("reading the board", () => {
  it("reads a move, a lifted piece and a wrong square", () => {
    expect(readBoard(START, START_PLACEMENT, true)).toEqual({ kind: "same" });
    expect(readBoard(START, placementOf(play(START, "e2e4")), true)).toEqual({ kind: "move", uci: "e2e4" });
    // Not the mover's turn on the board: the same picture is only a difference.
    expect(readBoard(START, placementOf(play(START, "e2e4")), false)).toEqual({ kind: "diff", squares: ["e4", "e2"] });
    const lifted = START_PLACEMENT.replace("N", ".");
    expect(readBoard(START, lifted, true)).toEqual({ kind: "lifted", from: "b1" });
    // A black piece missing while White is to move is not a lift.
    expect(readBoard(START, START_PLACEMENT.replace("n", "."), true).kind).toBe("diff");
  });

  it("reads castling, en passant and promotion, with a pawn standing in for the queen", () => {
    const castle = "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1";
    expect(readBoard(castle, placementOf(play(castle, "e1g1")), true)).toEqual({ kind: "move", uci: "e1g1" });
    expect(readBoard(castle, placementOf(play(castle, "e1c1")), true)).toEqual({ kind: "move", uci: "e1c1" });
    const ep = "4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1";
    expect(readBoard(ep, placementOf(play(ep, "e5d6")), true)).toEqual({ kind: "move", uci: "e5d6" });
    const promo = "8/4P3/8/8/8/8/8/k3K3 w - - 0 1";
    expect(readBoard(promo, placementOf(play(promo, "e7e8n")), true)).toEqual({ kind: "move", uci: "e7e8n" });
    const noPawn = placementOf(promo).replace("P", ".");
    const pawnOnTop = noPawn.slice(0, 4) + "P" + noPawn.slice(5);
    expect(readBoard(promo, pawnOnTop, true)).toEqual({ kind: "move", uci: "e7e8q" });
    // Later the stand-in pawn still counts as the queen.
    expect(readBoard(play(promo, "e7e8q"), pawnOnTop, false)).toEqual({ kind: "same" });
  });

  it("reads a move put back on the board as a take-back, and only when asked to", () => {
    const after = play(START, "e2e4");
    expect(readBoard(after, START_PLACEMENT, false, START)).toEqual({ kind: "back" });
    // Without a take-back position the old picture is just squares to correct.
    expect(readBoard(after, START_PLACEMENT, false).kind).toBe("diff");
    expect(boardLights({ read: { kind: "back" }, fen: after, guide: null, urgent: true })).toEqual({});
  });

  it("sees every square a slid rook passes as a legal move, which is why a move must settle first", () => {
    const rook = "4k3/8/8/8/8/8/8/R3K3 w - - 0 1";
    const passing = ["a1b1", "a1c1", "a1d1"].map((uci) => readBoard(rook, placementOf(play(rook, uci)), true));
    expect(passing).toEqual([{ kind: "move", uci: "a1b1" }, { kind: "move", uci: "a1c1" }, { kind: "move", uci: "a1d1" }]);
    expect(REACTION_MS.fast).toBeLessThan(REACTION_MS.normal);
    expect(REACTION_MS.normal).toBeLessThan(REACTION_MS.safe);
  });

  it("guides a computer move with opposite beats, flashes wrong squares, stays dark during a move", () => {
    const fen = play(START, "e2e4");
    const before = START_PLACEMENT;
    const guide = moveSquares(START, "e2e4");
    expect(guide.sort()).toEqual(["e2", "e4"]);
    const read = readBoard(fen, before, false);
    expect(boardLights({ read, fen, guide, urgent: true })).toEqual({ e2: LED.from, e4: LED.to });
    // The piece is lifted from e2 already: both squares stay lit until it lands.
    const half = START_PLACEMENT.replace("PPPPPPPP", "PPPP.PPP");
    expect(boardLights({ read: readBoard(fen, half, false), fen, guide, urgent: true })).toEqual({ e2: LED.from, e4: LED.to });
    // Castling: the rook is part of the move.
    const castle = "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1";
    expect(moveSquares(castle, "e1g1").sort()).toEqual(["e1", "f1", "g1", "h1"]);
    // Something else is wrong: those squares flash.
    const wrong = before.replace("r", ".");
    expect(boardLights({ read: readBoard(fen, wrong, false), fen, guide, urgent: true })).toEqual({ a8: LED.fast, e2: LED.fast, e4: LED.fast });
    // A move in progress, not overdue: dark, unless move help shows targets.
    const lift = readBoard(START, START_PLACEMENT.replace("N", "."), true);
    expect(boardLights({ read: lift, fen: START, guide: null, urgent: false })).toEqual({});
    expect(boardLights({ read: lift, fen: START, guide: null, urgent: false, assist: ["c3"] })).toEqual({ b1: LED.steady, c3: LED.from });
  });

  it("builds a wave that runs across the columns", () => {
    const w = waveLeds();
    expect(w).toHaveLength(81);
    expect(w[0]).toBe(0xc0);
    expect(w[9]).toBe(0x60);
    expect(w[9 * 7]).toBe(0x81);
  });
});

const judged = (fenBefore: string, classification: MoveData["classification"], before: number, after: number) =>
  ({ fen_before: fenBefore, classification, win_chance_before: before, win_chance_after: after }) as MoveData;

describe("points duel", () => {
  it("sums points and accuracy per side, skipping moves still being judged", () => {
    const w = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
    const b = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";
    const v = [judged(w, "Brilliant", 0.5, 0.6), judged(b, "Blunder", 0.6, 0.9), undefined, judged(w, "Best", 0.9, 0.9), null];
    const white = tally(v, "white");
    const black = tally(v, "black");
    expect(white.points).toBe(7);
    expect(white.counts).toEqual({ Brilliant: 1, Best: 1 });
    expect(white.accuracy).toBe(100);
    expect(black.points).toBe(-4);
    expect(black.judged).toBe(1);
    expect(black.accuracy!).toBeLessThan(30);
    expect(tally([], "white").accuracy).toBeNull();
  });
});
