// Profile pictures: chess.com only, one lookup per account and week, offline
// is not remembered as "no picture", and only chess.com's image host passes.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getAvatar = vi.fn();
vi.mock("../../src/api/chesscom", () => ({ getAvatar: (u: string) => getAvatar(u) }));

const { cachedAvatar, loadAvatar, pictureAccount, resetAvatarMemory } = await import("../../src/app/avatars");

const store = new Map<string, string>();
const nav = { onLine: true };
const PIC = "https://images.chesscomfiles.com/uploads/v1/user/1.png";

beforeEach(() => {
  store.clear();
  resetAvatarMemory();
  getAvatar.mockReset();
  nav.onLine = true;
  vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
  vi.stubGlobal("navigator", nav);
});
afterEach(() => vi.unstubAllGlobals());

describe("avatars", () => {
  it("asks chess.com once per account, shares the answer and keeps it for the week", async () => {
    getAvatar.mockResolvedValue(PIC);
    const acc = { source: "chesscom", username: "Tim_B" };
    const [a, b] = await Promise.all([loadAvatar(acc), loadAvatar({ source: "chesscom", username: "tim_b" })]);
    expect([a, b]).toEqual([PIC, PIC]);
    expect(getAvatar).toHaveBeenCalledTimes(1);
    // A new page load reads it from the device without a call.
    resetAvatarMemory();
    expect(cachedAvatar(acc)).toBe(PIC);
    expect(cachedAvatar(acc, Date.now() + 8 * 86400_000)).toBeUndefined();
  });

  it("never looks up Lichess or file accounts, and does not remember a failed lookup while offline", async () => {
    expect(await loadAvatar({ source: "lichess", username: "tim" })).toBeNull();
    expect(getAvatar).not.toHaveBeenCalled();
    nav.onLine = false;
    getAvatar.mockRejectedValue(new Error("offline"));
    expect(await loadAvatar({ source: "chesscom", username: "ida" })).toBeNull();
    expect(cachedAvatar({ source: "chesscom", username: "ida" })).toBeUndefined();
  });

  it("picks the first chess.com account of a person", () => {
    expect(pictureAccount([{ source: "lichess", username: "a" }, { source: "chesscom", username: "b" }])).toEqual({ source: "chesscom", username: "b" });
    expect(pictureAccount([{ source: "lichess", username: "a" }])).toBeNull();
  });
});
