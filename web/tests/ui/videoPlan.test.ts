// The video plan (Nov 2026): ideas from the user's and friends' games and the trap library,
// turned into finished edits that follow Tim's video rules, and a weekly plan around them.
import { Chess } from "chess.js";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { compile } from "../../src/ui/studio/timeline";
import { TRAP_LIBRARY } from "../../src/ui/studio/trapLibrary";
import { clipProject } from "../../src/ui/studio/ClipMaker";
import { clipIdeas, gameIdeas, IDEA_LOOKS, IDEA_MAX_SECONDS, ideaProject, libraryIdeas, momentsAround, postFor, POST_PLATFORMS, type VideoIdea } from "../../src/ui/studio/videoIdeas";
import { dayKey, emptyPlan, loadPlan, planDay, planDays, planProgress, planWeek, replan, restyle, savePlan, slotFromStart, swapIdea, updateSlot } from "../../src/ui/studio/videoPlan";
import { emptyMove, type Classification, type StoredGame } from "../../src/domain/types";
import { setLangNow } from "../../src/i18n";
import { EN } from "../../src/i18n/en";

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
    expect(p.scenes.at(-1)).toMatchObject({ card: "outro", title: "Analyse your games for free" });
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

describe("weekly plan", () => {
  const monday = new Date(2026, 10, 30, 9);
  const own = (n: number, source: VideoIdea["source"] = "mine"): VideoIdea => ({ ...libraryIdeas()[0], id: `game:${source}${n}`, source, kind: "brilliant", score: 200 - n });
  const ideas = () => [own(1), own(2), own(3, "friend"), ...libraryIdeas()];

  it("spreads the posting days over seven days that start today", () => {
    expect(planDays(3)).toEqual([0, 2, 5]);
    expect(planDays(5)).toEqual([0, 1, 3, 4, 6]);
    expect(planDays(7)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    // Made on a Sunday, the plan starts that Sunday instead of with a week that is almost over.
    const sunday = new Date(2026, 10, 29, 18);
    const plan = planWeek(emptyPlan(sunday, 3), ideas(), sunday);
    expect(plan.week).toBe("2026-11-29");
    expect(planDay(plan, new Date(2026, 11, 1, 8))).toBe(2);
    expect(dayKey(new Date(2026, 0, 5))).toBe("2026-01-05");
  });

  it("mixes own games, traps, a puzzle, friends and classics without repeats", () => {
    const plan = planWeek(emptyPlan(monday, 7), ideas(), monday);
    expect(plan.slots).toHaveLength(7);
    const all = new Map(ideas().map((i) => [i.id, i]));
    const kinds = plan.slots.map((s) => `${all.get(s.ideaId)!.source}/${s.format}`);
    expect(kinds).toEqual(["mine/edit", "library/edit", "mine/puzzle", "library/edit", "friend/edit", "library/edit", "library/edit"]);
    expect(all.get(plan.slots[5].ideaId)!.kind).toBe("classic");
    expect(new Set(plan.slots.map((s) => s.ideaId)).size).toBe(7);
    // Two videos in a row never share a look, and the opening alternates.
    for (let i = 1; i < plan.slots.length; i++) {
      expect(plan.slots[i].look).not.toBe(plan.slots[i - 1].look);
      expect(plan.slots[i].hook).not.toBe(plan.slots[i - 1].hook);
    }
    const restyled = restyle(plan, plan.slots[0].day).slots[0];
    expect(restyled.look).not.toBe(plan.slots[0].look);
    expect(restyled.ideaId).toBe(plan.slots[0].ideaId);
    // A built video keeps its style.
    const built = updateSlot(plan, plan.slots[0].day, { projectId: "p" });
    expect(restyle(built, plan.slots[0].day).slots[0].look).toBe(plan.slots[0].look);
  });

  it("keeps built videos, swaps ideas, and never offers a used idea in the next week", () => {
    let plan = planWeek(emptyPlan(monday, 3), ideas(), monday);
    const first = plan.slots[0].ideaId;
    plan = updateSlot(plan, 0, { projectId: "p1" });
    const before = plan.slots[1].ideaId;
    const third = plan.slots[2].ideaId;
    plan = swapIdea(plan, ideas(), 5);
    plan = swapIdea(plan, ideas(), 5);
    expect(plan.slots[1].ideaId).toBe(before);
    expect([third, before, first]).not.toContain(plan.slots[2].ideaId);
    expect(plan.skipped).toHaveLength(2);
    // Same week again: nothing changes for the built one.
    expect(planWeek(plan, ideas(), monday).slots[0]).toMatchObject({ ideaId: first, projectId: "p1" });
    // Next week: the built idea is used and gone from the plan.
    // Day 6 still belongs to the plan, day 7 starts the next one.
    expect(planWeek(plan, ideas(), new Date(2026, 11, 6)).week).toBe("2026-11-30");
    const next = planWeek(plan, ideas(), new Date(2026, 11, 7));
    expect(next.week).toBe("2026-12-07");
    expect(next.used).toContain(first);
    expect(next.slots.map((s) => s.ideaId)).not.toContain(first);
    expect(next.slots.every((s) => !s.projectId)).toBe(true);
  });
});

describe("start from the starting position in the plan", () => {
  afterEach(() => vi.unstubAllGlobals());
  const ideas = libraryIdeas();
  const now = new Date(2026, 11, 1, 12);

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

  it("follows the plan's setting unless a slot decides, and survives saving", () => {
    const disk = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => void disk.set(k, v) });
    let plan = planWeek({ ...emptyPlan(now), fromStart: true }, ideas, now);
    const [a, b] = plan.slots;
    plan = updateSlot(plan, b.day, { fromStart: false });
    expect([slotFromStart(plan, a), slotFromStart(plan, plan.slots[1])]).toEqual([true, false]);
    savePlan(plan);
    const back = loadPlan(now);
    expect([back.fromStart, back.slots[0].fromStart, back.slots[1].fromStart, back.aspect]).toEqual([true, undefined, false, "9:16"]);
    // An old saved plan without the setting still loads.
    localStorage.setItem("schach.studio.plan", JSON.stringify({ perWeek: 5, week: "2026-11-30", slots: [], used: [], skipped: [] }));
    expect(loadPlan(now)).toMatchObject({ perWeek: 5, fromStart: false, aspect: "9:16" });
  });

  it("counts progress and plans again from today while keeping built videos", () => {
    let plan = planWeek(emptyPlan(now, 5), ideas, now);
    const built = plan.slots[0];
    plan = updateSlot(updateSlot(plan, built.day, { projectId: "p1", exported: true }), plan.slots[1].day, { posted: true });
    expect(planProgress(plan)).toEqual({ total: 5, built: 1, exported: 1, posted: 1 });
    const later = new Date(2026, 11, 3, 9);
    const again = replan(plan, ideas, later);
    expect(again.week).toBe(dayKey(later));
    expect(again.used).toContain(built.ideaId);
    expect(again.slots.map((s) => s.ideaId)).not.toContain(built.ideaId);
    expect(again.slots.every((s) => !s.projectId)).toBe(true);
    expect(again.slots.length).toBe(5);
  });
});

