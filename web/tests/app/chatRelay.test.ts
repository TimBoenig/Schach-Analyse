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
    expect(readRelayEvent({ type: "follow", name: "Anna", user: "anna_1" })).toEqual({ type: "follow", name: "Anna", user: "anna_1" });
    expect(readRelayEvent({ type: "bridge", on: true })).toEqual({ type: "bridge", on: true });
    expect(readRelayEvent({ type: "gift", id: "m1", user: "anna", name: "Anna", gift: "Rose", count: 5, diamonds: 5, extra: 1 })).toEqual({ type: "gift", id: "m1", user: "anna", name: "Anna", gift: "Rose", count: 5, diamonds: 5 });
  });

  it("drops malformed events", () => {
    for (const p of [null, "chat", 5, {}, { type: "chat" }, { type: "chat", chat: { user: 1, text: "e4" } }, { type: "chat", chat: { user: "u", text: "  " } }, { type: "likes", total: "9" }, { type: "likes", total: Infinity }, { type: "follow" }, { type: "bridge", on: "yes" }, { type: "gift", id: "m", user: "a", name: "A", gift: "Rose", count: 1, diamonds: 0 }, { type: "gift", id: "m", user: "a", name: "A", gift: "Rose", count: 1, diamonds: "5" }, { type: "gift", user: "a", name: "A", gift: "Rose", count: 1, diamonds: 1 }, { type: "gift", id: "m", name: "A", gift: "Rose", count: 1, diamonds: 1 }, { type: "gift", id: "m", user: "a", name: "A", gift: "Rose", count: 1, diamonds: 1e9 }, { type: "admin" }])
      expect(readRelayEvent(p)).toBeNull();
  });
});
