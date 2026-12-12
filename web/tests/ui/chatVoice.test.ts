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
    expect(voiceLine(view(["e4"], { chatColor: "black" }), view(["e4", "e5"], { chatColor: "black", hero: { name: "Lucena", san: "e5", count: 0, assisted: true } }))).toBe("Lucena plays e5 for the chat.");
  });
  it("stays quiet without a new move and on a reload's replay", () => {
    expect(voiceLine(null, view(["e4", "e5"]))).toBeNull();
    expect(voiceLine(view(["e4"]), view(["e4"]))).toBeNull();
    expect(voiceLine(view([]), view(["e4", "e5", "Nf3"]))).toBeNull();
  });
  it("reads the result once", () => {
    const result = { text: "Chat wins by checkmate", chatWon: true, mvp: [], next: "Mia" };
    expect(voiceLine(view(["e4"]), view(["e4"], { result }))).toBe("Chat wins by checkmate. Next up: Mia.");
    expect(voiceLine(view(["e4"], { result }), view(["e4"], { result }))).toBeNull();
  });
});
