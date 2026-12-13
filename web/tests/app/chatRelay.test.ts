import { describe, expect, it } from "vitest";

import { newRoom, readRelayEvent, validRoom } from "../../src/app/chatRelay";

describe("chat relay", () => {
  it("makes long random room codes that pass the room check", () => {
    const a = newRoom();
    expect(validRoom(a)).toBe(true);
    expect(a).toMatch(/^egk-[a-z0-9]{10}$/);
    expect(newRoom()).not.toBe(a);
  });

  it("keeps well-formed events and caps their text", () => {
    expect(readRelayEvent({ type: "chat", chat: { user: "u1", name: "Nick", text: "e4" } })).toEqual({ type: "chat", chat: { user: "u1", name: "Nick", text: "e4" } });
    expect(readRelayEvent({ type: "chat", chat: { user: "u1", text: "x".repeat(5000) } })).toEqual({ type: "chat", chat: { user: "u1", text: "x".repeat(300) } });
    expect(readRelayEvent({ type: "likes", total: 12.7 })).toEqual({ type: "likes", total: 12 });
    expect(readRelayEvent({ type: "follow", name: "Anna" })).toEqual({ type: "follow", name: "Anna" });
    expect(readRelayEvent({ type: "bridge", on: true })).toEqual({ type: "bridge", on: true });
  });

  it("drops malformed events", () => {
    for (const p of [null, "chat", 5, {}, { type: "chat" }, { type: "chat", chat: { user: 1, text: "e4" } }, { type: "chat", chat: { user: "u", text: "  " } }, { type: "likes", total: "9" }, { type: "likes", total: Infinity }, { type: "follow" }, { type: "bridge", on: "yes" }, { type: "admin" }])
      expect(readRelayEvent(p)).toBeNull();
  });
});
