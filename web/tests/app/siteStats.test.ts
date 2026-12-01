// Visitor counting in the browser: a coarse source instead of URLs, nothing
// sent outside the live site or against the visitor's wish, one count per
// step and page load.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { countingActive, deviceClass, resetTrackedForTests, setCountingOptOut, track, visitSource } from "../../src/app/siteStats";

const store = new Map<string, string>();
let nav: Record<string, unknown>;

beforeEach(() => {
  store.clear();
  resetTrackedForTests();
  nav = { doNotTrack: null, sendBeacon: vi.fn(() => true) };
  vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
  vi.stubGlobal("navigator", nav);
  vi.stubGlobal("location", { hostname: "endgameking.com", href: "https://endgameking.com/hallo?utm_source=TikTok", host: "endgameking.com" });
  vi.stubGlobal("document", { referrer: "" });
  vi.stubGlobal("window", { innerWidth: 390 });
});
afterEach(() => vi.unstubAllGlobals());

describe("visit source", () => {
  it.each([
    ["https://endgameking.com/hallo?utm_source=TikTok", "", "tiktok"],
    ["https://endgameking.com/#/hallo?ref=yt_short", "", "ytshort"],
    ["https://endgameking.com/", "https://vm.tiktok.com/ZMabc/", "tiktok"],
    ["https://endgameking.com/", "https://www.google.de/search?q=private+words", "google"],
    ["https://endgameking.com/", "https://some-blog.example/post/42?user=me", "some-blog.example"],
    ["https://endgameking.com/", "https://www.endgameking.com/#/games", null],
    ["https://endgameking.com/", "", null],
  ])("%s from %s → %s", (href, ref, want) => expect(visitSource(href, ref, "endgameking.com")).toBe(want));

  it("sorts screens into phone, tablet and desktop", () => {
    expect([deviceClass(390), deviceClass(820), deviceClass(1440)]).toEqual(["phone", "tablet", "desktop"]);
  });
});

describe("whether counting runs", () => {
  it("counts only on the live site and respects Do-Not-Track, GPC, the opt-out and the admin", () => {
    expect(countingActive()).toBe(true);
    expect(countingActive("localhost")).toBe(false);
    expect(countingActive("schach-analyse-git-branch.vercel.app")).toBe(false);
    nav.doNotTrack = "1";
    expect(countingActive()).toBe(false);
    nav.doNotTrack = null;
    nav.globalPrivacyControl = true;
    expect(countingActive()).toBe(false);
    nav.globalPrivacyControl = false;
    setCountingOptOut(true);
    expect(countingActive()).toBe(false);
    setCountingOptOut(false);
    store.set("schach.admin.token", JSON.stringify({ token: "t", expiresAt: Date.now() + 1e6 }));
    expect(countingActive()).toBe(false);
  });

  it("sends each step once per page load, with the source only on arrival", async () => {
    track("landing");
    track("landing");
    track("analysed");
    const beacon = nav.sendBeacon as ReturnType<typeof vi.fn>;
    expect(beacon).toHaveBeenCalledTimes(2);
    const bodies = await Promise.all(beacon.mock.calls.map((c) => (c[1] as Blob).text()));
    expect(bodies.map((b) => JSON.parse(b))).toEqual([
      { e: "landing", src: "tiktok", d: "phone" },
      { e: "analysed", d: "phone" },
    ]);
  });

  it("sends nothing when switched off", () => {
    setCountingOptOut(true);
    track("visit");
    expect(nav.sendBeacon).not.toHaveBeenCalled();
  });
});
