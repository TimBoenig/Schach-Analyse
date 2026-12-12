// Chat vs Bot voice: how moves are said, and which board changes get a line.
import { describe, expect, it } from "vitest";

import type { ChatView } from "../../src/ui/stream/chatGame";
import { spokenSan, voiceLine } from "../../src/ui/stream/chatVoice";

const view = (sans: string[], extra: Partial<ChatView> = {}): ChatView =>
  ({ sans, chatColor: "white", botName: "Emil", hero: null, result: null, ...extra }) as ChatView;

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
  it("reads the chat's and the bot's moves", () => {
    expect(voiceLine(view([]), view(["e4"]))).toBe("Chat plays e4.");
    expect(voiceLine(view(["e4"]), view(["e4", "Nc6"]))).toBe("Emil: knight c6.");
    // Every fourth chat turn the bot's move comes with a call to vote.
    expect(voiceLine(view(["e4", "e5", "Nf3", "Nc6", "Bc4", "Nf6", "d3"]), view(["e4", "e5", "Nf3", "Nc6", "Bc4", "Nf6", "d3", "Be7"]))).toMatch(/^Emil: bishop e7\. \S/);
    expect(voiceLine(view(["e4"], { chatColor: "black" }), view(["e4", "e5"], { chatColor: "black", hero: { name: "Lucena", san: "e5", count: 0, assisted: true } }))).toBe("Lucena plays e5 for the chat.");
  });
  it("stays quiet without a new move and on a reload's replay", () => {
    expect(voiceLine(null, view(["e4", "e5"]))).toBeNull();
    expect(voiceLine(view(["e4"]), view(["e4"]))).toBeNull();
    expect(voiceLine(view([]), view(["e4", "e5", "Nf3"]))).toBeNull();
  });
  it("reads the result once", () => {
    const result = { text: "Chat wins by checkmate", chatWon: true, mvp: [], next: "Mia" };
    expect(voiceLine(view(["e4"]), view(["e4"], { result }))).toMatch(/Chat wins by checkmate\. Next up: Mia\.$/);
    expect(voiceLine(view(["e4"], { result }), view(["e4"], { result }))).toBeNull();
  });
});

describe("reactions", () => {
  it("reacts once to the verdict of the chat's move", () => {
    const verdict = { ply: 0, cls: "Blunder" as const, san: "e4" };
    const line = voiceLine(view(["e4"]), view(["e4"], { verdict }));
    expect(line).toMatch(/blunder/i);
    expect(voiceLine(view(["e4"], { verdict }), view(["e4"], { verdict }))).toBeNull();
  });
  it("warns at five seconds only when nobody voted", () => {
    const at = (left: number, voters: number) => view(["e4", "e5"], { phase: "vote", left, voters });
    expect(voiceLine(at(5200, 0), at(4900, 0))).toMatch(/five seconds/i);
    expect(voiceLine(at(5200, 2), at(4900, 2))).toBeNull();
  });
  it("announces the hint when it appears", () => {
    expect(voiceLine(view(["e4", "e5"]), view(["e4", "e5"], { top: ["g1f3"] }))).toMatch(/top three/i);
  });
});
