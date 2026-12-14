// Video ideas (Nov 2026): ideas from the user's and friends' games and the trap library,
// turned into finished edits that follow Tim's video rules.
import { Chess } from "chess.js";
import { beforeAll, describe, expect, it } from "vitest";

import { compile } from "../../src/ui/studio/timeline";
import { TRAP_LIBRARY } from "../../src/ui/studio/trapLibrary";
import { clipProject } from "../../src/ui/studio/ClipMaker";
import { clipIdeas, gameIdeas, IDEA_LOOKS, IDEA_MAX_SECONDS, ideaProject, libraryIdeas, momentsAround, postFor, POST_PLATFORMS } from "../../src/ui/studio/videoIdeas";
import { emptyMove, type Classification, type StoredGame } from "../../src/domain/types";
import { setLangNow } from "../../src/i18n";
import { EN } from "../../src/i18n/enAll";

beforeAll(() => setLangNow("de", EN));

const EMOJI = /\p{Extended_Pictographic}/u;

describe("trap library", () => {
  it("has only legal lines whose marked moments exist, and the mates are real", () => {
    for (const l of TRAP_LIBRARY) {
      const chess = new Chess();
      chess.loadPgn(l.pgn);
      const plies = chess.history().length;
      expect(l.end, l.id).toBe(plies);
      expect(chess.isCheckmate(), l.id).toBe(l.mate);
      for (const p of [l.bait, l.error, l.key].filter((x): x is number => x !== undefined)) {
        expect(p, l.id).toBeGreaterThan(l.hook);
        expect(p, l.id).toBeLessThanOrEqual(l.end);
      }
      // The trap is told from the side that wins: the punch is that side's move, the error the other side's.
      const sideOf = (p: number) => (p % 2 === 1 ? "white" : "black");
      expect(sideOf(l.key ?? l.end), l.id).toBe(l.side);
      if (l.error) expect(sideOf(l.error), l.id).not.toBe(l.side);
    }
  });
});

describe("one-click edits from ideas", () => {
  it("builds every library idea as an edit and as a puzzle within Tim's rules", () => {
    for (const idea of libraryIdeas()) {
      for (const format of ["edit", "puzzle"] as const) {
        const p = ideaProject(idea, { format });
        expect(p, `${idea.id} ${format}`).not.toBeNull();
        if (!p) continue;
        const total = compile(p).total;
        // Fast: the target for a trap edit is about 10 to 16 seconds; a little beat rounding is allowed.
        expect(total, `${idea.id} ${format}`).toBeLessThanOrEqual(IDEA_MAX_SECONDS + 1.5);
        // Very short traps (Fool's Mate) may loop in about 7 seconds, which suits the loop; nothing is a blink.
        expect(total, `${idea.id} ${format}`).toBeGreaterThanOrEqual(6);
        expect(p.style.view).toBe("reel");
        expect(p.video.format).toBe("9:16");
        // No pinned headline, no reaction faces, no emojis anywhere; every text in the video is English.
        expect(p.video.headline).toBe("");
        expect(p.scenes.every((s) => s.react === "")).toBe(true);
        const texts = p.scenes.flatMap((s) => [s.title, s.text, s.stamp]).join(" ");
        expect(texts).not.toMatch(EMOJI);
        expect(texts).not.toMatch(/[äöüß]|Folge|Matt\b/i);
        // No brand outro: the clip ends on its punch so it loops, and it speaks in word boxes for viewers on mute.
        expect(p.scenes.some((s) => s.card === "outro")).toBe(false);
        expect(p.style.captionStyle).toBe("words");
        expect(p.scenes.filter((s) => s.text.trim()).length).toBeGreaterThanOrEqual(3);
        expect(IDEA_LOOKS).toContain(p.style.reelLook);
        expect(p.post).toBeTruthy();
      }
      // The edit ends on the mate when the line has one; the puzzle asks before the punch.
      const edit = ideaProject(idea)!;
      if (idea.mate) expect(edit.scenes.some((s) => s.effects.includes("mate"))).toBe(true);
      const puzzle = ideaProject(idea, { format: "puzzle" })!;
      expect(puzzle.scenes[1].card).toBe("question");
      expect(puzzle.scenes[1].text).toMatch(/^(White|Black) to move\. \*Find it\.\*$/);
      // Result first: the clip opens on the punch with a stamp, then rewinds to the start of the line.
      const flash = ideaProject(idea, { hook: "flash" })!;
      expect(flash.scenes[0].stamp).toMatch(/^(#|!!)$/);
      expect(flash.scenes[1].text).toMatch(/^Rewind \*\d+ moves?\*$/);
      const line = ideaProject(idea, { hook: "line" })!;
      expect(line.scenes[0].stamp).toBe("");
      expect(line.scenes[0].text).not.toBe("");
    }
  });

  it("builds other picture formats on request", () => {
    const idea = libraryIdeas()[0];
    expect(ideaProject(idea, { aspect: "4:5" })?.video.format).toBe("4:5");
  });

  it("writes post texts per platform without emojis or the punchline", () => {
    const idea = libraryIdeas().find((i) => i.id === "lib:legal")!;
    const posts = POST_PLATFORMS.map((pl) => postFor(idea, pl));
    expect(posts[0]).toContain("#chesstok");
    expect(posts[1]).toContain("#chessreels");
    expect(posts[2]).toContain("#shorts");
    for (const post of posts) {
      expect(post).not.toMatch(EMOJI);
      expect(post).not.toContain("Nd5");
      expect(post.match(/#\w+/g)?.length).toBeLessThanOrEqual(5);
    }
    expect(postFor(idea, "tiktok", "puzzle")).toMatch(/^White to move\./);
  });
});

/** A stored game with classifications on the given plies (1-based). */
function game(id: string, pgn: string, white: string, black: string, marks: Record<number, Classification>, extra: Partial<StoredGame> = {}): StoredGame {
  const chess = new Chess();
  chess.loadPgn(pgn);
  const moves = chess.history().map((san, i) => emptyMove({ san, ply: i + 1, classification: marks[i + 1] ?? "Good" }));
  return { id, white, black, result: "1-0", date: "2026.11.20", pgn, moves_json: moves, chess960: 0, starting_fen: null, timestamp: Date.parse("2026-11-20") / 1000 } as unknown as StoredGame & typeof extra;
}

const LEGAL = "1. e4 e5 2. Nf3 d6 3. Bc4 Bg4 4. Nc3 g6 5. Nxe5 Bxd1 6. Bxf7+ Ke7 7. Nd5#";
const LONG = "1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d4 exd4 6. cxd4 Bb4+ 7. Bd2 Bxd2+ 8. Nbxd2 d5 9. exd5 Nxd5 10. Qb3 Nce7 11. O-O O-O 12. Rfe1 c6";

describe("ideas from games", () => {
  const now = Date.parse("2026-11-29");

  it("finds the user's brilliant move, a mate and a friend's moment, own games first", () => {
    const games = [
      game("g1", LEGAL, "tim", "opp", { 9: "Brilliant", 10: "Blunder" }),
      game("g2", LONG, "opp2", "tim", { 18: "Great" }),
      game("g3", LEGAL, "lena", "x", { 10: "Blunder", 11: "Best" }),
      game("g4", LONG, "a", "b", { 5: "Brilliant" }),
    ];
    const ideas = gameIdeas(games, { mine: ["Tim"], friends: [{ name: "Lena", usernames: ["lena"] }], now });
    expect(ideas.map((i) => i.gameId)).toEqual(["g1", "g3", "g2"]);
    // A mate without a brilliant move before it is a mate idea with the blunder as the error.
    const [mate] = gameIdeas([game("g5", LEGAL, "tim", "opp", { 10: "Blunder" })], { mine: ["tim"], now });
    expect(mate).toMatchObject({ kind: "mate", end: 13, mate: true, error: 10, hook: 8 });
    const [mine, friend, great] = ideas;
    // The brilliant sacrifice is the punch and the clip runs on to the mate that follows it.
    expect(mine).toMatchObject({ source: "mine", kind: "brilliant", key: 9, end: 13, mate: true, hook: 7 });
    expect(friend).toMatchObject({ source: "friend", player: "Lena" });
    expect(great).toMatchObject({ kind: "brilliant", side: "black", key: 18, keySan: "Nxd5" });
    // Every game idea builds into a working clip.
    for (const i of ideas) expect(ideaProject(i)).not.toBeNull();
  });

  it("offers clip moments of one game: the chosen side first, then the opponent's, else the end of the game", () => {
    const g = game("c1", LEGAL, "tim", "opp", { 6: "Brilliant", 9: "Great", 10: "Blunder" });
    const ideas = clipIdeas(g, "white");
    expect(ideas.map((i) => [i.side, i.keySan])).toEqual([
      ["white", "Nd5#"],
      ["white", "Nxe5"],
      ["black", "Bg4"],
    ]);
    // A game without any rated moment still makes a clip of how it ended.
    const quiet = game("c2", LONG, "tim", "opp", {});
    const [end] = clipIdeas(quiet, "black");
    expect(end).toMatchObject({ end: quiet.moves_json.length, name: "How the game was decided" });
    expect(clipIdeas({ ...g, chess960: 1 }, "white")).toEqual([]);
    // The maker's options reach the project; a site clip always advertises the site: big brand, address, EndGameKing end card.
    const p = clipProject(ideas[1], { format: "edit", look: "comic", hook: "line", aspect: "1:1", speed: 1.25, camera: "wide" })!;
    expect(p.style.reelLook).toBe("comic");
    expect(p.video).toMatchObject({ format: "1:1", speed: 1.25, reelCamera: "wide", brand: true, watermark: true });
    expect(p.video.brandScale).toBeGreaterThan(1.5);
    expect(p.video.music).not.toBe("none");
    // The closing clip: one scene, the address typed into a search bar over a statistic.
    expect(p.scenes.at(-1)).toMatchObject({ card: "pitch", endClip: true, title: "endgameking.com" });
    expect(clipProject(ideas[1], { format: "edit", look: "comic", hook: "line", aspect: "1:1", speed: 1.25, camera: "wide", endClip: "off" })!.scenes.at(-1)).toMatchObject({ card: "outro", title: "Analyse your games for free" });
    expect(compile(p).total).toBeLessThan(compile(clipProject(ideas[1], { format: "edit", look: "comic", hook: "line", aspect: "1:1", speed: 1, camera: "wide" })!).total);
    // Without the watermark (a platform may hold a brand mark against a video): no logo, name, address and no end card at all.
    const plain = clipProject(ideas[1], { format: "edit", look: "comic", hook: "line", aspect: "1:1", speed: 1.25, camera: "wide", brandless: true })!;
    expect(plain.video).toMatchObject({ brand: false, watermark: false, brandless: true });
    expect(plain.scenes.some((sc) => sc.card === "outro")).toBe(false);
  });

  it("never shows names in the post text", () => {
    const [idea] = gameIdeas([game("g1", LEGAL, "tim", "opponent99", { 9: "Brilliant" })], { mine: ["tim"], now });
    for (const pl of POST_PLATFORMS) expect(postFor(idea, pl)).not.toMatch(/tim|opponent99/i);
  });

  it("skips games without analysis, Chess960 and set-up positions", () => {
    const plain = game("a", LEGAL, "tim", "x", {});
    plain.moves_json = plain.moves_json.map((m) => ({ ...m, classification: "" }));
    const c960 = { ...game("b", LEGAL, "tim", "x", { 9: "Brilliant" }), chess960: 1 };
    const fen = { ...game("c", LEGAL, "tim", "x", { 9: "Brilliant" }), starting_fen: "8/8/8/8/8/8/8/K6k w - - 0 1" };
    expect(gameIdeas([plain, c960, fen], { mine: ["tim"], now })).toEqual([]);
  });

  it("keeps the way in short and stops at a mate soon after the punch", () => {
    const sans = new Chess();
    sans.loadPgn(LEGAL);
    expect(momentsAround(sans.history(), 9, undefined)).toMatchObject({ hook: 7, key: 9, end: 13, mate: true });
    const long = new Chess();
    long.loadPgn(LONG);
    expect(momentsAround(long.history(), 20, 19)).toMatchObject({ hook: 17, error: 19, key: 20, end: 22, mate: false });
  });
});

describe("start from the starting position", () => {
  const ideas = libraryIdeas();

  it("puts the game up to the hook in front of a clip and keeps the clip itself", () => {
    const idea = ideas.find((i) => i.kind === "trap")!;
    const plain = ideaProject(idea)!;
    const lead = ideaProject(idea, { fromStart: true })!;
    expect(plain.scenes.some((s) => s.leadIn)).toBe(false);
    expect(lead.video.fromStart).toBe(true);
    expect(lead.scenes.filter((s) => s.leadIn)).toHaveLength(1);
    expect(lead.scenes.length).toBe(plain.scenes.length + 1);
    // The run-up starts at move 1 and is quick.
    const first = lead.scenes.find((s) => s.leadIn)!;
    expect(first.moves.startsWith("1.")).toBe(true);
    expect(compile(lead).total - compile(plain).total).toBeLessThan(6.5);
  });
});
