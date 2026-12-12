// Chat vs Bot voice: how moves are said, and which board changes get a line.
import { describe, expect, it } from "vitest";

import type { ChatView } from "../../src/ui/stream/chatGame";
import { pickVoice, spokenSan, voiceLine } from "../../src/ui/stream/chatVoice";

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
    expect(voiceLine(view([]), view(["e4"]))).toMatch(/e4/);
    expect(voiceLine(view(["e4"]), view(["e4", "Nc6"]))).toMatch(/^Emil.*knight c6\.$/);
    expect(voiceLine(view(["e4", "d5"]), view(["e4", "d5", "exd5"]))).toMatch(/e takes d5/);
    expect(voiceLine(view(["f3", "e5", "g4"]), view(["f3", "e5", "g4", "Qh4#"]))).toBe("Emil plays queen h4, checkmate! Got you, chat!");
    expect(voiceLine(view(["e4"], { chatColor: "black" }), view(["e4", "e5"], { chatColor: "black", hero: { name: "Lucena", san: "e5", count: 0, assisted: true } }))).toMatch(/Lucena plays e5/);
  });
  it("rotates the wording", () => {
    const a = voiceLine(view([]), view(["e4"]));
    const b = voiceLine(view(["e4", "e5"]), view(["e4", "e5", "d4"]));
    expect(a?.replace("e4", "X")).not.toBe(b?.replace("d4", "X"));
  });
  it("shouts the badge on the chat's move only while it is the last move", () => {
    const before = view(["e4"]);
    expect(voiceLine(before, view(["e4"], { verdict: { ply: 0, cls: "Blunder", san: "e4" } }))).toMatch(/[Bb]lunder/);
    expect(voiceLine(before, view(["e4"], { verdict: { ply: 0, cls: "Good", san: "e4" } }))).toBeNull();
    // Arrives after the bot already answered: stays quiet, the bot's move is read instead.
    expect(voiceLine(before, view(["e4", "e5"], { verdict: { ply: 0, cls: "Best", san: "e4" } }))).toMatch(/^Emil/);
  });
  it("calls the last five seconds once, louder when nobody voted", () => {
    expect(voiceLine(view([], { phase: "vote", left: 5200, voters: 2 }), view([], { phase: "vote", left: 4900, voters: 2 }))).toMatch(/[Ff]ive seconds|Last chance/);
    expect(voiceLine(view([], { phase: "vote", left: 4900, voters: 2 }), view([], { phase: "vote", left: 4600, voters: 2 }))).toBeNull();
    expect(voiceLine(view([], { phase: "vote", left: 5200 }), view([], { phase: "vote", left: 4900 }))).toMatch(/nobody voted|no votes/i);
  });
  it("announces the hint and calls for votes every fourth chat turn", () => {
    expect(voiceLine(view(["e4", "e5"]), view(["e4", "e5"], { top: ["g1f3"] }))).toMatch(/top three/i);
    const sans = ["e4", "e5", "Nf3", "Nc6", "Bc4", "Nf6", "d3"];
    expect(voiceLine(view(sans), view([...sans, "Be7"]))).toMatch(/[Vv]ote|[Tt]ype/);
  });
  it("stays quiet without a new move and on a reload's replay", () => {
    expect(voiceLine(null, view(["e4", "e5"]))).toBeNull();
    expect(voiceLine(view(["e4"]), view(["e4"]))).toBeNull();
    expect(voiceLine(view([]), view(["e4", "e5", "Nf3"]))).toBeNull();
  });
  it("reads the result once and announces the new game", () => {
    const result = { text: "Emil wins by checkmate", chatWon: false, mvp: [], next: "Emil" };
    expect(voiceLine(view(["e4"]), view(["e4"], { result }))).toMatch(/^Emil wins by checkmate\./);
    expect(voiceLine(view(["e4"], { result }), view(["e4"], { result }))).toBeNull();
    expect(voiceLine(view(["e4"], { result }), view([], { botName: "Mia" }))).toBe("New game! Chat versus Mia. Type your moves in the chat!");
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
