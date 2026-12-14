// What Lucena knows beyond the single move: openings by name, theory and where
// the player left it, endings, plans and threats read from the board, and the
// book moves she plays herself.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { Chess } from "chess.js";
import { beforeAll, describe, expect, it } from "vitest";

import { endgameKind } from "../../src/domain/coach/endgame";
import { openingCard, loreFor, listMoves } from "../../src/domain/coach/openings";
import { FIRST_MOVES, pickBookMove } from "../../src/domain/coach/bookPlay";
import { COACH_LEVELS, CoachSession, composeVerdictNote, Picker, reviewGame, seeded, type Verdict } from "../../src/domain/coach";
import { materialBalance, planAdvice, threatReport } from "../../src/domain/coach/plan";
import { setLangNow } from "../../src/i18n";
import { EN } from "../../src/i18n/enAll";
import type { PvLine } from "../../src/domain/types";

beforeAll(() => setLangNow("en", EN));

const BOOK_FILE = join(__dirname, "../../public/openings/book.json");

describe("opening knowledge", () => {
  it("matches the specific variation before its family and falls back to the ECO family", () => {
    expect(loreFor("Sicilian Defense: Najdorf Variation")?.idea[1]).toMatch(/a6/);
    expect(loreFor("Sicilian Defense: Alapin Variation")?.idea[1]).toMatch(/asymmetrically/);
    expect(loreFor("Ruy Lopez: Berlin Defense")?.idea[1]).toMatch(/Berlin Wall/);
    // A loose family takes its identity from the variation, a real family keeps its own.
    expect(loreFor("Zukertort Opening: Pirc Invitation")).toBe(loreFor("Pirc Defense"));
    expect(loreFor("Queen's Pawn Game: London System")).toBe(loreFor("London System"));
    expect(loreFor("Sicilian Defense: English Attack")).toBe(loreFor("Sicilian Defense"));
    const card = openingCard(["B20", "Some Unheard Of Defense", ["e5"]], "black", "en");
    expect(card.plan).toBeNull();
    expect(card.idea).toMatch(/semi-open/);
  });

  it("gives the plan for the person's own colour and drops the next moves once theory is over", () => {
    const node = ["C50", "Italian Game", ["Nf6", "Bc5", "d6"]] as const;
    const white = openingCard(node, "white", "en");
    const black = openingCard(node, "black", "en");
    expect(white.plan).not.toBe(black.plan);
    expect(white.next).toEqual(["Nf6", "Bc5", "d6"]);
    expect(openingCard(node, "white", "en", true).next).toEqual([]);
    expect(listMoves(["Nf6", "Bc5", "d6"], "en")).toBe("Nf6, Bc5 or d6");
  });

  it.skipIf(!existsSync(BOOK_FILE))("knows an idea or at least the family for every opening of the book", () => {
    const book = JSON.parse(readFileSync(BOOK_FILE, "utf8")) as Record<string, [string, string, string[]]>;
    const named = new Set<string>();
    for (const [eco, name] of Object.values(book)) {
      const family = name.split(":")[0];
      if (named.has(family)) continue;
      named.add(family);
      const card = openingCard([eco, name, []], "white", "en");
      expect(card.idea, name).toBeTruthy();
    }
    // The popular families have a real entry, not just the ECO letter.
    const popular = ["Sicilian Defense", "Italian Game", "French Defense", "Caro-Kann Defense", "Ruy Lopez", "Queen's Gambit", "King's Indian Defense", "Nimzo-Indian Defense", "London System", "English Opening", "Scandinavian Defense", "Scotch Game", "Slav Defense", "Catalan Opening", "Dutch Defense", "Grünfeld Defense", "Vienna Game", "Petrov's Defense"];
    for (const name of popular) expect(loreFor(name), name).not.toBeNull();
  });
});

const verdict = (over: Partial<Verdict>): Verdict =>
  ({
    uci: "a7a5",
    san: "a5",
    fenBefore: new Chess().fen(),
    fenAfter: new Chess().fen(),
    moveNumber: 5,
    ply: 8,
    mover: "white",
    classification: "Good",
    loss: 0,
    winBefore: 0.5,
    winAfter: 0.5,
    bestUci: null,
    bestSan: null,
    replyUci: null,
    replySan: null,
    isBest: false,
    matesIn: null,
    matedIn: null,
    checkmate: false,
    gaveCheck: false,
    captured: false,
    castled: false,
    promoted: false,
    forced: false,
    recapture: false,
    phase: "opening",
    theme: "positional",
    reasons: [],
    arrows: [],
    squares: [],
    replyLines: [],
    ...over,
  }) as Verdict;

describe("theory in the verdict note", () => {
  it("says what theory plays when the player leaves the book, harder the more it cost, and remembers it for the summary", () => {
    const fine = new CoachSession();
    const note = composeVerdictNote(verdict({ san: "h4", loss: 0.01 }), fine, new Picker(seeded(3)), { lang: "en", book: { inBook: false, name: null, expected: ["Nf6", "d6", "e5"] } });
    expect(note.extra).toMatch(/Nf6, d6 or e5/);
    expect(note.extra).toMatch(/h4/);
    expect(fine.leftAt).toMatchObject({ moveNumber: 5, san: "h4", expected: ["Nf6", "d6", "e5"] });
    expect(fine.inBook).toBe(false);

    const costly = new CoachSession();
    const hard = composeVerdictNote(verdict({ san: "h4", loss: 0.25, classification: "Blunder" }), costly, new Picker(seeded(3)), { lang: "en", book: { inBook: false, name: null, expected: ["Nf6"] } });
    expect(hard.extra).toMatch(/Nf6/);
    expect(hard.extra).not.toBe(note.extra);

    const review = reviewGame(fine, "loss", new Picker(seeded(1)), "en");
    // No opening was named in this game, so the summary has nothing to say about one.
    expect(review.opening).toBeNull();
  });

  it("names the opening once with its idea, counts the moves in theory and summarises it", () => {
    const session = new CoachSession();
    const picker = new Picker(seeded(11));
    const book = (name: string, expected: string[]) => ({ inBook: true, name, expected });
    // A seeded roll can skip the 90 % chance, so try a few moves until the name is said.
    const lines: (string | null)[] = [];
    for (const [i, name] of ["Italian Game", "Italian Game: Giuoco Piano", "Italian Game: Giuoco Piano"].entries()) {
      lines.push(composeVerdictNote(verdict({ moveNumber: i + 2, classification: "Book" }), session, picker, { lang: "en", book: book(name, ["Nf6", "d6", "c3"]) }).extra);
    }
    expect(lines.some((l) => l && /Italian Game/.test(l))).toBe(true);
    expect(session.bookMoves).toBe(3);
    composeVerdictNote(verdict({ moveNumber: 6, san: "a5", loss: 0.02 }), session, picker, { lang: "en", book: { inBook: false, name: null, expected: ["O-O", "d3"] } });
    const review = reviewGame(session, "draw", picker, "en");
    expect(review.opening?.name).toBe("Italian Game: Giuoco Piano");
    expect(review.opening?.text).toMatch(/3 moves/);
    expect(review.opening?.text).toMatch(/a5/);
  });
});

describe("endings", () => {
  it.each([
    ["8/8/4k3/8/4P3/4K3/8/8 w - - 0 1", "kpk"],
    ["8/8/4k3/8/8/4K3/8/4Q3 w - - 0 1", "kqk"],
    ["8/5k2/8/3r4/8/2R5/5K2/8 w - - 0 1", "rook"],
    ["8/5k2/4b3/8/8/2B5/5K2/8 w - - 0 1", "oppBishops"],
    ["8/5k2/5b2/8/8/2B5/5K2/8 w - - 0 1", "sameBishops"],
    ["8/5k2/4n3/8/8/2B5/5K2/8 w - - 0 1", "knightBishop"],
    ["8/5k2/4p3/8/8/3P4/5K2/8 w - - 0 1", "pawns"],
    ["rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", null],
  ])("recognises %s as %s", (fen, kind) => {
    expect(endgameKind(fen)).toBe(kind);
  });
});

describe("plan and threats", () => {
  it("asks an undeveloped, uncastled side to develop and castle, and points rooks to open files", () => {
    const fen = new Chess().fen();
    const lines = planAdvice(fen, "white", "en", new Picker(seeded(1)));
    expect(lines.join(" ")).toMatch(/back rank|castle/i);

    const open = "4k3/pp3ppp/8/8/8/8/PP3PPP/R3K3 w Q - 0 20";
    expect(planAdvice(open, "white", "en", new Picker(seeded(1))).join(" ")).toMatch(/file/);
  });

  it("flags a passed pawn and the king's role in a pawn ending", () => {
    const lines = planAdvice("8/8/4k3/8/3P4/4K3/8/8 w - - 0 40", "white", "en", new Picker(seeded(2))).join(" ");
    expect(lines).toMatch(/passed pawn on d4/);
    expect(lines).toMatch(/king/i);
  });

  it("finds a hanging piece, stays quiet when everything is protected, and answers a check first", () => {
    // Black's bishop on c5 is attacked by the d4 pawn... here the white knight on e5 hangs to the d6 pawn.
    const hanging = "rnbqkb1r/ppp2ppp/3p1n2/4N3/8/8/PPPPPPPP/RNBQKB1R w KQkq - 0 4";
    const r = threatReport(hanging, "white", "en", new Picker(seeded(1)));
    expect(r.squares).toContain("e5");
    expect(r.lines[0]).toMatch(/e5/);
    expect(threatReport(new Chess().fen(), "white", "en", new Picker(seeded(1))).squares).toEqual([]);
    const check = "4k3/8/8/8/8/8/4r3/4K3 w - - 0 1";
    expect(threatReport(check, "white", "en", new Picker(seeded(1))).lines[0]).toMatch(/check/);
  });

  it("counts material from the person's side", () => {
    const fen = "4k3/8/8/8/8/8/PP6/4KQ2 w - - 0 1";
    expect(materialBalance(fen, "white")).toBe(11);
    expect(materialBalance(fen, "black")).toBe(-11);
  });
});

describe("book moves of the opponent", () => {
  const level = COACH_LEVELS.find((l) => l.id === "club")!;
  const line = (uci: string, cp: number): PvLine => ({ pv: [uci], cp, mate: null, depth: 10 });
  const italian = "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3";

  it("picks a legal book move that the engine does not mind and ignores one it does", () => {
    const lines = [line("f1c4", 30), line("d2d4", 28), line("b1c3", 20), line("a2a3", -120)];
    const seen = new Set<string>();
    for (let i = 1; i <= 60; i++) {
      const pick = pickBookMove({ fen: italian, moves: ["Bc4", "Bb5", "a3"], lines, level, rng: seeded(i), ply: 4 });
      if (pick) seen.add(pick.san);
    }
    // a3 is 150 centipawns worse than the best line: never played.
    expect(seen.has("a3")).toBe(false);
    expect(seen.has("Bc4")).toBe(true);
  });

  it("starts from the usual first moves, and leaves deep positions to the engine", () => {
    const start = new Chess().fen();
    const sans = new Set<string>();
    for (let i = 1; i <= 80; i++) {
      const pick = pickBookMove({ fen: start, moves: undefined, lines: [line("e2e4", 30)], level, rng: seeded(i), ply: 0 });
      if (pick) sans.add(pick.san);
    }
    expect([...sans].every((s) => FIRST_MOVES.includes(s))).toBe(true);
    expect(sans.size).toBeGreaterThan(1);
    expect(pickBookMove({ fen: italian, moves: ["Bc4"], lines: [line("f1c4", 30)], level, rng: () => 0, ply: 30 })).toBeNull();
  });

  it("never follows the book into a position where the engine sees a forced mate", () => {
    const mating: PvLine = { pv: ["d1h5"], cp: null, mate: 3, depth: 10 };
    expect(pickBookMove({ fen: italian, moves: ["Bc4"], lines: [mating], level, rng: () => 0, ply: 4 })).toBeNull();
  });
});
