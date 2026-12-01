// New versions arrive on their own, but never in the middle of work; a page
// left over from before a deploy reloads once instead of showing an error.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { claimChunkReload, isChunkError } from "../../src/app/chunkReload";
import { canAutoApply, holdUpdates, isHeld, onHoldsChanged, withUpdateHold, type UpdateContext } from "../../src/app/updateGate";

const ctx = (patch: Partial<UpdateContext>): UpdateContext => ({ trigger: "found", hidden: false, interacted: false, busy: false, ...patch });

describe("canAutoApply", () => {
  it.each<[string, Partial<UpdateContext>, boolean]>([
    ["right after opening, before the first tap", { trigger: "found" }, true],
    ["found while the user is already using the app", { trigger: "found", interacted: true }, false],
    ["found while the app is in the background", { trigger: "found", interacted: true, hidden: true }, true],
    ["user switches away", { trigger: "hidden", interacted: true, hidden: true }, true],
    ["user opens another page", { trigger: "navigate", interacted: true }, true],
    ["work runs, even in the background", { trigger: "hidden", hidden: true, busy: true }, false],
    ["work runs while changing pages", { trigger: "navigate", busy: true }, false],
    ["work runs right after opening", { trigger: "found", busy: true }, false],
  ])("%s", (_name, patch, expected) => {
    expect(canAutoApply(ctx(patch))).toBe(expected);
  });
});

describe("update holds", () => {
  it("counts overlapping work and reports when the last one ends", async () => {
    const changes = vi.fn();
    const off = onHoldsChanged(changes);
    const a = holdUpdates("analysis");
    const b = holdUpdates("analysis");
    a();
    a(); // releasing twice must not end the second hold
    expect(isHeld("analysis")).toBe(true);
    b();
    expect(isHeld()).toBe(false);

    await expect(withUpdateHold("export", async () => {
      expect(isHeld("export")).toBe(true);
      throw new Error("export failed");
    })).rejects.toThrow("export failed");
    expect(isHeld("export")).toBe(false);
    expect(changes).toHaveBeenCalledTimes(6);
    off();
  });
});

describe("chunk errors after a deploy", () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal("sessionStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
  });
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ["Chrome", "Failed to fetch dynamically imported module: https://endgameking.com/assets/GamesView-a1b2c3.js", true],
    ["Firefox", "error loading dynamically imported module: https://endgameking.com/assets/GamesView-a1b2c3.js", true],
    ["Safari", "Importing a module script failed.", true],
    ["Vite CSS preload", "Unable to preload CSS for /assets/studio-9f8e.css", true],
    ["index.html served instead of a chunk", "'text/html' is not a valid JavaScript MIME type.", true],
    ["an ordinary bug", "Cannot read properties of undefined (reading 'moves')", false],
  ])("%s", (_name, message, expected) => {
    expect(isChunkError(new Error(message))).toBe(expected);
  });

  it("reloads at most once a minute, so an unreachable file cannot loop", () => {
    expect(claimChunkReload(1_000_000)).toBe(true);
    expect(claimChunkReload(1_030_000)).toBe(false);
    expect(claimChunkReload(1_061_000)).toBe(true);
  });

  it("does not reload when storage is blocked (no loop guard)", () => {
    vi.stubGlobal("sessionStorage", { getItem: () => { throw new Error("blocked"); }, setItem: () => undefined });
    expect(claimChunkReload(1_000_000)).toBe(false);
  });
});
