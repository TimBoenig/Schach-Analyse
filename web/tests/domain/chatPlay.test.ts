// Chat vs Bot rules: reading moves from chat lines, votes, ladder, names.
import { describe, expect, it } from "vitest";
import { Chess } from "chess.js";

import { addMoves, award, boostText, CALL_WEIGHT, giftBoost, firstGift, giftTier, queueGift, gameStats, castVote, isMuted, noteVote, LADDER, ranking, tipText, nextLevel, readChatMove, screenName, tally, VERDICT_TEXT, type Vote } from "../../src/domain/chatPlay";

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
// After 1.e4 e5 2.Nf3 Nc6 3.Bc4 Nf6: White can castle short, the c4 bishop can take on f7.
const ITALIAN = "r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4";

describe("readChatMove", () => {
  it("reads caps-lock notation and single piece letters, never two moves at once", () => {
    const qh = "4k3/8/8/8/8/8/7p/4K2Q w - - 0 1";
    expect(readChatMove("NF3", START)).toBe("g1f3");
    expect(readChatMove("E2E4", START)).toBe("e2e4");
    expect(readChatMove("a7a8b", "4k3/P7/8/8/8/8/8/4K3 w - - 0 1")).toBe("a7a8b");
    expect(readChatMove("a7a8d", "4k3/P7/8/8/8/8/8/4K3 w - - 0 1")).toBe("a7a8q");
    expect(readChatMove("QXH2", qh)).toBe("h1h2");
    expect(readChatMove("Queen takes H2", qh)).toBe("h1h2");
    expect(readChatMove("Q takes h2", qh)).toBe("h1h2");
    expect(readChatMove("R D5", "3rk3/8/8/8/8/8/8/3RK3 w - - 0 1")).toBe("d1d5");
    expect(readChatMove("KE2", "8/8/8/8/8/8/8/4K2k w - - 0 1")).toBe("e1e2");
    expect(readChatMove("King E2", "8/8/8/8/8/8/8/4K2k w - - 0 1")).toBe("e1e2");
    expect(readChatMove("e4 or d4", START)).toBeNull();
    // Two knights reach c3: no guess.
    expect(readChatMove("Nc3", "k7/8/8/8/8/8/8/1N1NK3 w - - 0 1")).toBeNull();
    expect(readChatMove("knight c3", "k7/8/8/8/8/8/8/1N1NK3 w - - 0 1")).toBeNull();
  });

  it("reads English, German and coordinate notation", () => {
    expect(readChatMove("e4", START)).toBe("e2e4");
    expect(readChatMove("Nf3", START)).toBe("g1f3");
    expect(readChatMove("nf3", START)).toBe("g1f3");
    expect(readChatMove("Sf3", START)).toBe("g1f3");
    expect(readChatMove("g1f3", START)).toBe("g1f3");
    expect(readChatMove("e2-e4", START)).toBe("e2e4");
    expect(readChatMove("Lxf7+", ITALIAN)).toBe("c4f7");
    expect(readChatMove("Bxf7!!", ITALIAN)).toBe("c4f7");
  });

  it("reads castling with letters or zeros", () => {
    expect(readChatMove("O-O", ITALIAN)).toBe("e1g1");
    expect(readChatMove("0-0", ITALIAN)).toBe("e1g1");
    expect(readChatMove("oo", ITALIAN)).toBe("e1g1");
  });

  it("keeps lower-case b and d as pawn files", () => {
    expect(readChatMove("d4", START)).toBe("d2d4");
    expect(readChatMove("b3", START)).toBe("b2b3");
  });

  it("finds the move in the first words only and ignores illegal or long lines", () => {
    expect(readChatMove("e4 lets go!!", START)).toBe("e2e4");
    expect(readChatMove("I think we should play e4 now", START)).toBeNull();
    expect(readChatMove("e5", START)).toBeNull();
    expect(readChatMove("hello", START)).toBeNull();
    expect(readChatMove("e4 " + "x".repeat(300), START)).toBeNull();
  });

  it("reads promotions", () => {
    const fen = "8/4P3/8/8/8/8/k7/4K3 w - - 0 1";
    expect(readChatMove("e8=Q", fen)).toBe("e7e8q");
    expect(readChatMove("e8D", fen)).toBe("e7e8q");
    expect(readChatMove("e7e8n", fen)).toBe("e7e8n");
  });
});

describe("votes", () => {
  it("counts one vote per person, the last move wins, a tie goes to the earlier move", () => {
    const v = new Map<string, Vote>();
    castVote(v, "ann", "e2e4", 1);
    castVote(v, "ann", "e2e4", 5); // same move again: keeps the early time
    castVote(v, "bob", "d2d4", 2);
    castVote(v, "cid", "d2d4", 3);
    castVote(v, "cid", "e2e4", 4); // changed mind
    const t = tally(v);
    expect(t.map((x) => [x.uci, x.count])).toEqual([["e2e4", 2], ["d2d4", 1]]);
    expect(t[0].by).toBe("ann");
    castVote(v, "dan", "d2d4", 6);
    expect(tally(v)[0].uci).toBe("e2e4"); // 2:2, e4 was named first
  });
});

describe("ladder and names", () => {
  it("climbs on a win and stops at the top", () => {
    expect(nextLevel(0, true)).toBe(1);
    expect(nextLevel(2, false)).toBe(2);
    expect(nextLevel(LADDER.length - 1, true)).toBe(LADDER.length - 1);
  });

  it("cleans names for the screen", () => {
    expect(screenName("  chessfan99 ")).toBe("chessfan99");
    expect(screenName("a".repeat(30))).toBe("a".repeat(20));
    expect(screenName("visit www.spam.com")).toBeNull();
    expect(screenName("")).toBeNull();
  });
});

describe("verdicts", () => {
  it("has a viewer text for every move class", () => {
    for (const c of ["Brilliant", "Great", "Best", "Excellent", "Good", "Book", "Inaccuracy", "Mistake", "Miss", "Blunder"]) expect(VERDICT_TEXT[c]).toBeTruthy();
  });
});

describe("points and pop-ups", () => {
  it("gives the backers of a good move points and ranks them by screen name", () => {
    const pts = new Map<string, number>();
    expect(award(pts, ["a", "b"], "Brilliant")).toBe(5);
    expect(award(pts, ["b"], "Best")).toBe(2);
    expect(award(pts, ["a"], "Blunder")).toBe(0);
    const names = new Map([
      ["a", "knightrider"],
      ["b", "queenie"],
    ]);
    expect(ranking(pts, names, 3)).toEqual([
      { name: "queenie", pts: 7 },
      { name: "knightrider", pts: 5 },
    ]);
    // A rude name never reaches the screen.
    expect(ranking(new Map([["c", 9]]), new Map([["c", "www.spam.com"]]), 3)).toEqual([]);
  });
  it("points to the site on every third pop-up only", () => {
    const lines = Array.from({ length: 9 }, (_, i) => tipText(i, { botName: "Spark", level: 0 }));
    expect(lines.filter((l) => l.includes("endgameking.com"))).toHaveLength(3);
    expect(lines[2]).toContain("endgameking.com");
    expect(new Set(lines).size).toBeGreaterThan(5);
  });
});

describe("readChatMove plain words", () => {
  it("reads piece names, squares and castling words", () => {
    expect(readChatMove("knight f3", START)).toBe("g1f3");
    expect(readChatMove("Springer nach f3", START)).toBe("g1f3");
    expect(readChatMove("horse to c3", START)).toBe("b1c3");
    expect(readChatMove("g1 to f3", START)).toBe("g1f3");
    expect(readChatMove("E4", START)).toBe("e2e4");
    expect(readChatMove("bishop takes f7", ITALIAN)).toBe("c4f7");
    expect(readChatMove("castle", ITALIAN)).toBe("e1g1");
    expect(readChatMove("rochade", ITALIAN)).toBe("e1g1");
  });

  it("stays quiet on ambiguous or chatty lines", () => {
    expect(readChatMove("f3", START)).toBe("f2f3");
    expect(readChatMove("go knight go", START)).toBeNull();
    expect(readChatMove("I like the knight on f3", START)).toBeNull();
    expect(readChatMove("castle long", ITALIAN)).toBeNull();
  });
});

describe("gameStats", () => {
  it("sums votes and picks the move of the game", () => {
    const s = gameStats(
      [
        { san: "e4", cls: "Book", votes: 5 },
        { san: "Bxf7+", cls: "Brilliant", votes: 3 },
        { san: "Qh5", cls: "Blunder", votes: 9 },
        { san: "a3", cls: null, votes: 1 },
      ],
      11,
    );
    expect(s.map((x) => x.value)).toEqual(["-", "18", "11", "33%", "1", "Bxf7+"]);
    expect(s[5].label).toBe("Brilliant move");
    expect(gameStats([{ san: "e4", cls: null, votes: 4 }], 2)[5]).toEqual({ label: "Most votes (4)", value: "e4" });
  });

  it("shows the chat accuracy from the judged moves only", () => {
    const s = gameStats(
      [
        { san: "e4", cls: "Best", votes: 2, acc: 100, wp: 0.5 },
        { san: "Qh5", cls: "Mistake", votes: 2, acc: 60, wp: 0.55 },
        { san: "a3", cls: null, votes: 1 },
      ],
      3,
    );
    expect(s[0].label).toBe("Chat accuracy");
    expect(parseFloat(s[0].value)).toBeGreaterThan(60);
    expect(parseFloat(s[0].value)).toBeLessThan(100);
  });
});

describe("resign and lost endings", () => {
  it("reads resign words as a vote, moves as before", async () => {
    const { readChatVote, RESIGN } = await import("../../src/domain/chatPlay");
    expect(readChatVote("resign", START)).toBe(RESIGN);
    expect(readChatVote("Aufgeben!", START)).toBe(RESIGN);
    expect(readChatVote("I resign this game", START)).toBeNull();
    expect(readChatVote("e4", START)).toBe("e2e4");
  });

  it("calls a bare king against a safe rook or queen lost, nothing else", async () => {
    const { chatIsLost } = await import("../../src/domain/chatPlay");
    // Black: bare king; White: king and rook far away.
    expect(chatIsLost("8/8/8/4k3/8/8/8/R3K3 b - - 0 1", "b")).toBe(true);
    expect(chatIsLost("8/8/8/4k3/8/8/8/3QK3 b - - 0 1", "b")).toBe(true);
    // The king can take the rook next to it.
    expect(chatIsLost("8/8/8/4k3/4R3/8/8/4K3 b - - 0 1", "b")).toBe(false);
    // The chat still has a pawn, or the bot has only a knight, or it is not the chat's turn.
    expect(chatIsLost("8/8/8/4k3/8/7p/8/R3K3 b - - 0 1", "b")).toBe(false);
    expect(chatIsLost("8/8/8/4k3/8/8/8/N3K3 b - - 0 1", "b")).toBe(false);
    expect(chatIsLost("8/8/8/4k3/8/8/8/R3K3 w - - 0 1", "b")).toBe(false);
  });
});

describe("exampleMoves", () => {
  it("gives up to three distinct real moves the chat reader understands, stable per position", async () => {
    const { exampleMoves } = await import("../../src/domain/chatPlay");
    for (const fen of [START, ITALIAN, "8/8/8/4k3/8/8/8/R3K3 w - - 0 1", "4k3/8/8/8/8/8/8/4K3 b - - 0 1"]) {
      const ex = exampleMoves(fen);
      expect(ex.length).toBe(Math.min(3, new Chess(fen).moves().length));
      expect(new Set(ex.map((e) => readChatMove(e, fen))).size).toBe(ex.length);
      for (const e of ex) expect(readChatMove(e, fen)).not.toBeNull();
      expect(exampleMoves(fen)).toEqual(ex);
    }
  });
});

describe("loose chat notation", () => {
  const ROOK = "4k3/8/8/8/8/8/8/3RK3 w - - 0 1";
  const QUEEN_H2 = "6k1/8/8/7Q/8/8/7p/6K1 w - - 0 1";
  const KING = "8/4K3/8/8/8/8/8/k7 w - - 0 1";
  const CENTRE = "rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2";

  it("reads Tim's examples", () => {
    expect(readChatMove("Queen takes H2", QUEEN_H2)).toBe("h5h2");
    expect(readChatMove("Rook D5", ROOK)).toBe("d1d5");
    expect(readChatMove("King E8", KING)).toBe("e7e8");
  });

  it("reads capitals, spaces, captured pieces, emojis and filler", () => {
    for (const l of ["RD5", "R d5", "R-d5", "rook to D5", "Turm d5", "Rd1-d5", "Rook d5 pls", "Rook d5 🔥🔥"]) expect(readChatMove(l, ROOK)).toBe("d1d5");
    for (const l of ["QxH2", "Q x h2", "queen takes pawn", "Dame nimmt h2", "QH2+"]) expect(readChatMove(l, QUEEN_H2)).toBe("h5h2");
    for (const l of ["KE8", "K e8", "könig e8"]) expect(readChatMove(l, KING)).toBe("e7e8");
    for (const l of ["exd5", "EXD5", "e takes d5", "E x d5", "pawn takes d5", "pawn takes pawn"]) expect(readChatMove(l, CENTRE)).toBe("e4d5");
    expect(readChatMove("A knight f3", START)).toBe("g1f3");
    expect(readChatMove("NF3", START)).toBe("g1f3");
  });

  it("still ignores chatter and anything that is not exactly one legal move", () => {
    for (const l of ["hello chat", "gg", "K", "queen", "a good move", "knight", "rook takes", "lol this bot is bad", "x"]) expect(readChatMove(l, START)).toBeNull();
    expect(readChatMove("rook d5", START)).toBeNull();
    expect(readChatMove("knight takes pawn", START)).toBeNull();
    // Two knights reach d2 in this position: no guessing.
    expect(readChatMove("knight d2", "4k3/8/8/8/8/8/8/1N2K1N1 w - - 0 1")).toBe("b1d2");
    expect(readChatMove("knight e2", "4k3/8/8/8/8/8/8/2N1K1N1 w - - 0 1")).toBeNull();
  });
});

describe("troll filter", () => {
  it("mutes only after three more bad votes than sound ones", () => {
    const st = new Map<string, number>();
    noteVote(st, "troll", true);
    noteVote(st, "troll", true);
    expect(isMuted(st, "troll")).toBe(false);
    noteVote(st, "troll", true);
    expect(isMuted(st, "troll")).toBe(true);
  });

  it("keeps an honest viewer who slips now and then", () => {
    const st = new Map<string, number>();
    for (const bad of [true, false, true, false, true, true, false, false, true]) noteVote(st, "fan", bad);
    expect(isMuted(st, "fan")).toBe(false);
    expect(isMuted(st, "never_voted")).toBe(false);
  });

  it("counts a repeated move from one person once", () => {
    const v = new Map<string, Vote>();
    castVote(v, "a", "e2e4", 1);
    castVote(v, "a", "e2e4", 2);
    castVote(v, "a", "e2e4", 3);
    castVote(v, "b", "d2d4", 4);
    expect(tally(v).map((t) => [t.uci, t.count])).toEqual([["e2e4", 1], ["d2d4", 1]]);
  });
});

describe("gifts", () => {
  const g = (id: string, diamonds: number) => ({ id, user: "anna", name: "Anna", gift: "Rose", count: 1, diamonds });
  it("gives longer 3x votes and the engine's best moves for bigger gifts", () => {
    expect([1, 30, 299, 1088, 44999].map((d) => giftBoost(d).weight)).toEqual([3, 3, 5, 5, 10]);
    expect([1, 30, 299, 1088, 44999].map((d) => giftBoost(d).calls)).toEqual([0, 0, 0, 1, 3]);
    expect(boostText(1)).toBe("Vote counts 3x for 5 moves · best moves shown for 1");
    expect(boostText(299)).toBe("Vote counts 5x for 10 moves · best moves shown for 4");
    expect(boostText(1000)).toBe("Calls the next move · best moves shown for 8");
    expect(boostText(5000)).toBe("Calls the next 3 moves · best moves shown for 8");
    expect(addMoves(28, 10, 30)).toBe(30);
  });
  it("counts a gifter's vote three times", () => {
    const votes = new Map<string, Vote>();
    castVote(votes, "a", "e2e4", 1);
    castVote(votes, "b", "e2e4", 2);
    castVote(votes, "c", "d2d4", 3);
    expect(tally(votes)[0].uci).toBe("e2e4");
    const t = tally(votes, (u) => (u === "c" ? 3 : 1));
    expect(t.map((x) => [x.uci, x.count])).toEqual([["d2d4", 3], ["e2e4", 2]]);
  });
  it("lets a caller's vote outweigh the whole chat", () => {
    const votes = new Map<string, Vote>();
    for (let i = 0; i < 50; i++) castVote(votes, `v${i}`, "e2e4", i);
    castVote(votes, "rich", "d2d4", 99);
    expect(tally(votes, (u) => (u === "rich" ? CALL_WEIGHT : 1))[0].uci).toBe("d2d4");
  });
  it("sorts gifts into five tiers by diamonds", () => {
    expect([1, 9, 10, 99, 100, 999, 1000, 4999, 5000, 44999].map(giftTier)).toEqual([1, 1, 2, 2, 3, 3, 4, 4, 5, 5]);
  });
  it("lets each gift id count once", () => {
    const seen = new Set<string>();
    expect([firstGift(seen, "a"), firstGift(seen, "a"), firstGift(seen, "b")]).toEqual([true, false, true]);
  });
  it("keeps big gifts when the queue is full", () => {
    let q = ["s1", "b1", "s2", "b2", "b3", "b4"].map((id) => g(id, id[0] === "s" ? 1 : 500));
    expect(queueGift(q, g("s3", 1))).toBe(q);
    q = queueGift(q, g("b5", 5000));
    expect(q.map((x) => x.id)).toEqual(["b1", "s2", "b2", "b3", "b4", "b5"]);
    q = queueGift(q.filter((x) => x.id !== "s2").concat(g("b6", 500)), g("b7", 500));
    expect(q.map((x) => x.id)).toEqual(["b2", "b3", "b4", "b5", "b6", "b7"]);
  });
});
