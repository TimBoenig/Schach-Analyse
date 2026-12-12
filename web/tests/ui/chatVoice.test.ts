// Chat vs Bot voice: how moves are said, and which board changes get a line.
import { describe, expect, it } from "vitest";

import type { ChatView } from "../../src/ui/stream/chatGame";
import { sfxFor } from "../../src/ui/stream/chatSound";
import { CLIPS, freshClip, pickVoice, spokenSan, voiceLine } from "../../src/ui/stream/chatVoice";

const line = (a: ChatView | null, b: ChatView) => voiceLine(a, b)?.text ?? null;

const view = (sans: string[], extra: Partial<ChatView> = {}): ChatView =>
  ({ sans, chatColor: "white", botName: "Emil", level: 0, phase: "bot", left: 0, voters: 0, hero: null, verdict: null, result: null, ...extra }) as ChatView;

describe("spokenSan", () => {
  it("says pieces, captures, checks, castling and promotion", () => {
    expect(spokenSan("e4")).toBe("e4");
    expect(spokenSan("Nf3")).toBe("knight f3");
    expect(spokenSan("exd5")).toBe("e takes d5");
    expect(spokenSan("Nbxd2+")).toBe("knight b takes d2, check");
    expect(spokenSan("Qxf7#")).toBe("queen takes f7, checkmate");
    expect(spokenSan("O-O-O")).toBe("castles long");
    expect(spokenSan("e8=Q+")).toBe("e8 promotes to queen, check");
  });
});

describe("voiceLine", () => {
  it("reads the chat's and the bot's moves, with drama for captures and mate", () => {
    expect(line(view([]), view(["e4"]))).toMatch(/e4/);
    expect(line(view(["e4"]), view(["e4", "Nc6"]))).toMatch(/^Emil.*knight c6\.$/);
    expect(line(view(["e4", "d5"]), view(["e4", "d5", "exd5"]))).toMatch(/e takes d5/);
    expect(line(view(["f3", "e5", "g4"]), view(["f3", "e5", "g4", "Qh4#"]))).toBe("Emil plays queen h4, checkmate! Got you, chat!");
    expect(line(view(["e4"], { chatColor: "black" }), view(["e4", "e5"], { chatColor: "black", hero: { name: "Lucena", san: "e5", count: 0, assisted: true } }))).toMatch(/Lucena plays e5/);
  });
  it("rotates the wording", () => {
    const a = line(view([]), view(["e4"]));
    const b = line(view(["e4", "e5"]), view(["e4", "e5", "d4"]));
    expect(a?.replace("e4", "X")).not.toBe(b?.replace("d4", "X"));
  });
  it("shouts the badge on the chat's move only while it is the last move", () => {
    const before = view(["e4"]);
    expect(line(before, view(["e4"], { verdict: { ply: 0, cls: "Blunder", san: "e4" } }))).toMatch(/[Bb]lunder/);
    expect(line(before, view(["e4"], { verdict: { ply: 0, cls: "Good", san: "e4" } }))).toBeNull();
    // Arrives after the bot already answered: stays quiet, the bot's move is read instead.
    expect(line(before, view(["e4", "e5"], { verdict: { ply: 0, cls: "Best", san: "e4" } }))).toMatch(/^Emil/);
  });
  it("calls the last five seconds once, louder when nobody voted", () => {
    expect(line(view([], { phase: "vote", left: 5200, voters: 2 }), view([], { phase: "vote", left: 4900, voters: 2 }))).toMatch(/[Ff]ive seconds|Last chance/);
    expect(line(view([], { phase: "vote", left: 4900, voters: 2 }), view([], { phase: "vote", left: 4600, voters: 2 }))).toBeNull();
    expect(line(view([], { phase: "vote", left: 5200 }), view([], { phase: "vote", left: 4900 }))).toMatch(/nobody voted|no votes/i);
  });
  it("calls for votes every fourth chat turn", () => {
    const sans = ["e4", "e5", "Nf3", "Nc6", "Bc4", "Nf6", "d3"];
    expect(line(view(sans), view([...sans, "Be7"]))).toMatch(/[Vv]ote|[Tt]ype/);
  });
  it("stays quiet without a new move and on a reload's replay", () => {
    expect(line(null, view(["e4", "e5"]))).toBeNull();
    expect(line(view(["e4"]), view(["e4"]))).toBeNull();
    expect(line(view([]), view(["e4", "e5", "Nf3"]))).toBeNull();
  });
  it("reads the result once and announces the new game", () => {
    const result = { text: "Emil wins by checkmate", chatWon: false, mvp: [], next: "Emil", stats: [] };
    expect(line(view(["e4"]), view(["e4"], { result }))).toMatch(/^Emil wins by checkmate\./);
    expect(line(view(["e4"], { result }), view(["e4"], { result }))).toBeNull();
    // The result line is followed by the site call while the game stats show.
    expect(voiceLine(view(["e4"]), view(["e4"], { result }))?.then?.clip).toMatch(/^outro_[123]$/);
    expect(line(view(["e4"], { result }), view([], { botName: "Mia" }))).toBe("New round! Chat versus Mia. Three, two, one, go!");
  });
});

describe("pickVoice", () => {
  const voices = [
    { name: "Microsoft David - English (United States)", lang: "en-US" },
    { name: "Microsoft Katja - German", lang: "de-DE" },
    { name: "Microsoft Sonia Online (Natural) - English (United Kingdom)", lang: "en-GB" },
    { name: "Microsoft Aria Online (Natural) - English (United States)", lang: "en-US" },
  ];
  it("prefers a natural US voice over the robotic default", () => {
    expect(pickVoice(voices, "")?.name).toMatch(/Aria/);
    expect(pickVoice(voices.slice(0, 3), "")?.name).toMatch(/Sonia/);
  });
  it("takes the voice named in the address, and falls back when it is missing", () => {
    expect(pickVoice(voices, "sonia")?.name).toMatch(/Sonia/);
    expect(pickVoice(voices, "nobody")?.name).toMatch(/Aria/);
    expect(pickVoice([{ name: "Katja", lang: "de-DE" }], "")).toBeNull();
  });
});

describe("clips", () => {
  it("names a recorded clip for moments, none for a plain move", () => {
    expect(voiceLine(view(["e4"]), view(["e4"], { verdict: { ply: 0, cls: "Blunder", san: "e4" } }))?.clip).toBe("blunder_1");
    expect(voiceLine(view(["e4", "d5"]), view(["e4", "d5", "exd5"]))?.clip).toMatch(/^chat_capture_[1-3]$/);
    expect(voiceLine(view(["e4", "e5"]), view(["e4", "e5", "d4"]))?.clip).toMatch(/^bot_think_\d$/);
    expect(voiceLine(view([]), view(["e4"]))?.clip).toBeNull();
    expect(voiceLine(view(["e4"], { result: { text: "x", chatWon: null, mvp: [], next: "Mia", stats: [] } }), view([]))?.clip).toMatch(/^round_[123]$/);
  });
  it("every clip id the board can ask for is in the list for Tim", () => {
    const ids = Object.entries(CLIPS).flatMap(([k, v]) => v.map((_, i) => `${k}_${i + 1}`));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBeGreaterThan(40);
  });
});

describe("sfxFor", () => {
  const s = (sans: string[], extra: Partial<ChatView> = {}) => view(sans, extra);
  it("plays the right move sound, stamp, tick and result", () => {
    expect(sfxFor(s([]), s(["e4"]))).toEqual(["move"]);
    expect(sfxFor(s(["e4", "d5"]), s(["e4", "d5", "exd5"]))).toEqual(["capture"]);
    expect(sfxFor(s(["f3", "e5", "g4"]), s(["f3", "e5", "g4", "Qh4#"]))).toEqual(["mate"]);
    expect(sfxFor(s(["e4"]), s(["e4"], { verdict: { ply: 0, cls: "Brilliant", san: "e4" } }))).toEqual(["good"]);
    expect(sfxFor(s([], { phase: "vote", left: 3100 }), s([], { phase: "vote", left: 2900 }))).toEqual(["tick"]);
    expect(sfxFor(s([], { phase: "vote", left: 2900 }), s([], { phase: "vote", left: 2700 }))).toEqual([]);
    expect(sfxFor(s(["e4"]), s(["e4"], { result: { text: "", chatWon: false, mvp: [], next: "", stats: [] } }))).toEqual(["loss"]);
    // A new pop-up tip gets a soft pop; the same tip staying on screen does not.
    expect(sfxFor({ ...s([]), tip: null }, { ...s([]), tip: "Analyse your games free" })).toEqual(["pop"]);
    expect(sfxFor({ ...s([]), tip: "x" }, { ...s([]), tip: "x" })).toEqual([]);
    expect(sfxFor(s(["e4"], { result: { text: "", chatWon: true, mvp: [], next: "", stats: [] } }), s([]))).toEqual(["round"]);
    expect(sfxFor({ ...s(["e4"]), leaders: [{ name: "a" }] }, { ...s(["e4"]), leaders: [{ name: "b" }] })).toEqual(["leader"]);
  });
});

describe("quiet filler and round start", () => {
  const vote = (left: number, extra: Partial<ChatView> = {}) => view(["e4", "e5", "Nf3", "Nc6"], { phase: "vote", windowMs: 20000, left, voters: 1, chatWp: 0.5, ...extra });
  it("fills the middle of a vote once, with the score when one side is clearly ahead", () => {
    expect(voiceLine(vote(10500), vote(9900))?.clip).toMatch(/^filler_\d$/);
    expect(voiceLine(vote(9900), vote(9600))).toBeNull();
    expect(voiceLine(vote(10500, { chatWp: 0.8 }), vote(9900, { chatWp: 0.8 }))?.clip).toMatch(/^ahead_/);
    expect(voiceLine(vote(10500, { chatWp: 0.2 }), vote(9900, { chatWp: 0.2 }))?.clip).toMatch(/^behind_/);
    // Every sixth turn welcomes viewers who just swiped in.
    const start = (left: number, extra: Partial<ChatView> = {}) => view([], { phase: "vote", windowMs: 20000, left, chatWp: null, ...extra });
    expect(voiceLine(start(10500), start(9900))?.clip).toMatch(/^welcome_/);
    // The site is never named by the filler, only with its pop-up.
    const t4 = (left: number) => view(["a3", "a6", "b3", "b6", "c3", "c6", "d3", "d6"], { phase: "vote", windowMs: 20000, left, chatWp: 0.5 });
    expect(voiceLine(t4(10500), t4(9900))?.clip).toMatch(/^filler_/);
  });
  it("starts the next round with the countdown line, or level up after a win", () => {
    const res = (chatWon: boolean | null) => view(["e4"], { result: { text: "", chatWon, mvp: [], next: "Mia", stats: [] } });
    expect(voiceLine(res(true), view([]))?.clip).toMatch(/^level_up_/);
    expect(voiceLine(res(false), view([]))?.clip).toMatch(/^round_/);
  });
  it("calls a new leader and the site tip", () => {
    const lb = (name: string) => ({ ...view(["e4"]), leaders: [{ name, pts: 3 }] }) as ChatView;
    expect(voiceLine(lb("anna"), lb("bob"))?.clip).toMatch(/^leader_/);
    expect(voiceLine(lb("anna"), lb("anna"))).toBeNull();
    const tip = (t: string | null) => ({ ...view(["e4"]), tip: t }) as ChatView;
    expect(voiceLine(tip(null), tip("Analyse your games free at endgameking.com"))?.clip).toMatch(/^site_/);
    expect(voiceLine(tip(null), tip("Vote the best move"))).toBeNull();
  });
});

describe("freshClip", () => {
  it("falls back to another take of the same kind, never to another kind", () => {
    const have = new Set(["five_1", "filler_2", "five_novote_1"]);
    expect(freshClip("five_1", have, [])).toBe("five_1");
    expect(freshClip("five_3", have, [])).toBe("five_1");
    expect(freshClip("filler_12", have, [])).toBe("filler_2");
    expect(freshClip("site_7", have, [])).toBeNull();
  });
  it("never plays the same line twice in a row and takes the take heard longest ago", () => {
    const have = new Set(["filler_1", "filler_2", "filler_3", "five_1"]);
    expect(freshClip("filler_1", have, ["filler_1"])).toBe("filler_2");
    expect(freshClip("filler_2", have, ["filler_3", "filler_1", "filler_2"])).toBe("filler_3");
    // The only take of a kind stays quiet straight after itself, but plays again once something else came between.
    expect(freshClip("five_1", have, ["five_1"])).toBeNull();
    expect(freshClip("five_1", have, ["five_1", "filler_1"])).toBe("five_1");
    // Over many calls of the same id no clip follows itself.
    const played: string[] = [];
    for (let i = 0; i < 12; i++) {
      const id = freshClip("filler_1", have, played)!;
      expect(id).not.toBe(played[played.length - 1]);
      played.push(id);
    }
  });
  it("every recorded file is a known clip id", async () => {
    const { readFileSync } = await import("node:fs");
    const list: string[] = JSON.parse(readFileSync("public/stream-voice/clips.json", "utf8"));
    const ids = new Set(Object.entries(CLIPS).flatMap(([k, v]) => v.map((_, i) => `${k}_${i + 1}`)));
    expect(list.filter((id) => !ids.has(id))).toEqual([]);
  });
});
