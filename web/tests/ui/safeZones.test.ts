// Safe zones of TikTok, Reels and Shorts: everything that has to be read stays clear of the apps' own buttons and captions.
import { isScreenMotion } from "../../src/ui/studio/motion/ids";
import { describe, expect, it } from "vitest";
import { layout } from "../../src/ui/studio/compose";
import { boardRoom, boardSlot } from "../../src/ui/studio/flat";
import { memeTemplate, normalizeProject, TEXT_STYLES } from "../../src/ui/studio/model";
import { newTextOverlay, overlayRect, spotPlace, TEXT_ASPECT, OVERLAY_SPOTS } from "../../src/ui/studio/overlays";
import { insideSafe, safeArea, safeZone, SAFE_TARGETS, SAFE_ZONES, type SafeTarget } from "../../src/ui/studio/safeZones";

const W = 1080;
const H = 1920;
const APPS = Object.keys(SAFE_ZONES) as Exclude<SafeTarget, "all">[];

describe("safe zones", () => {
  it("makes the common area the strictest of the three apps, so one video fits all of them", () => {
    const all = safeZone("all");
    for (const app of APPS) {
      const z = SAFE_ZONES[app];
      expect([all.top >= z.top, all.bottom >= z.bottom, all.left >= z.left, all.right >= z.right, all.rightFrom <= z.rightFrom]).toEqual([true, true, true, true, true]);
    }
    // A box safe for "all" is safe in every single app.
    const box = { x: 200, y: 1240, w: 600, h: 150 };
    expect(insideSafe(safeArea(W, H, "all"), W, H, box)).toBe(true);
    for (const app of APPS) expect(insideSafe(safeArea(W, H, app), W, H, box)).toBe(true);
    // The old caption spot (centre H - 470, full text width) ran into TikTok's button column and Reels' caption block.
    expect(insideSafe(safeArea(W, H, "tiktok"), W, H, { x: 110, y: 1300, w: 860, h: 220 })).toBe(false);
    expect(insideSafe(safeArea(W, H, "reels"), W, H, { x: 200, y: 1300, w: 600, h: 220 })).toBe(false);
  });

  it("applies only to phone videos; square, feed and wide pictures keep the whole frame", () => {
    for (const [w, h] of [
      [1080, 1080],
      [1080, 1350],
      [1920, 1080],
    ]) {
      const a = safeArea(w, h, "all");
      expect(a.active).toBe(false);
      expect(layout(w, h).capCx).toBe(w / 2);
    }
    expect(safeArea(W, H).active).toBe(true);
  });

  it.each(SAFE_TARGETS)("lays out story bar, titles, captions and the board inside the free area (%s)", (target) => {
    const L = layout(W, H, target);
    const a = L.safe;
    // Story bar and brand under the app's top bar, the headline under them.
    expect(L.brandY - 25).toBeGreaterThanOrEqual(a.top);
    expect(L.titleTop).toBeGreaterThan(L.brandY);
    expect((W - L.textMax) / 2).toBeGreaterThanOrEqual(a.left);
    // Three lines of captions around subCenter, centred in the free column: above the caption block, left of the buttons.
    const capH = 3 * 62 * 1.2;
    expect(insideSafe(a, W, H, { x: L.capCx - L.capMax / 2, y: L.subCenter - capH / 2, w: L.capMax, h: capH })).toBe(true);
    // The flat board: all 64 squares free, so no piece on the h-file hides behind the like button.
    const s = boardSlot(W, H, false, false, target);
    expect(insideSafe(a, W, H, { x: s.cx - s.size / 2, y: s.cy - s.size / 2, w: s.size, h: s.size })).toBe(true);
    expect(s.size).toBeGreaterThan(560);
  });

  it("puts new text layers and corner pictures inside the free area of a phone video", () => {
    for (const target of SAFE_TARGETS) {
      const a = safeArea(W, H, target);
      for (const st of TEXT_STYLES.filter((x) => !isScreenMotion(x))) {
        const r = overlayRect(newTextOverlay(st, "s", W, H, "Magnus Carlsen", "GM", target), TEXT_ASPECT[st], W, H);
        expect([st, insideSafe(a, W, H, r)]).toEqual([st, true]);
      }
      for (const spot of OVERLAY_SPOTS.filter((sp) => sp.length === 2)) {
        const place = spotPlace(spot, 1.5, W, H, target);
        const r = overlayRect({ ...newTextOverlay("lower", "s", W, H, ""), kind: "image", ...place }, 1.5, W, H);
        expect([spot, insideSafe(a, W, H, r)]).toEqual([spot, true]);
      }
    }
  });

  it("keeps the chosen app in the project, common area by default", () => {
    const base = memeTemplate();
    expect(normalizeProject(base).video.safeZone).toBe("all");
    expect(normalizeProject({ ...base, video: { ...base.video, safeZone: "reels" } }).video.safeZone).toBe("reels");
    expect(normalizeProject({ ...base, video: { ...base.video, safeZone: "snapchat" as never } }).video.safeZone).toBe("all");
  });

  it("lets the 2D board use the strips a project leaves without text, so it is not squeezed into the middle", () => {
    const bare = normalizeProject({ video: { movePill: false, headline: "", subtitles: "off" }, scenes: [{ title: "" }] });
    const text = normalizeProject({ video: { movePill: true, subtitles: "scenes" } });
    const full = boardSlot(W, H, false, false, "all", boardRoom(text));
    const roomy = boardSlot(W, H, false, false, "all", boardRoom(bare));
    expect(boardRoom(bare)).toEqual({ top: false, bottom: false });
    expect(roomy.size).toBeGreaterThan(full.size * 1.3);
    // Still inside the free width, clear of the app's button column.
    const a = safeArea(W, H, "all");
    expect(roomy.size).toBeLessThanOrEqual(a.width);
    expect(roomy.cx).toBe(a.cx);
  });
});
