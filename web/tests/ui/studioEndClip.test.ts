// The closing clip: 3 to 4 s that show an app example and then the address, in 38 variants.
import { beforeAll, describe, expect, it } from "vitest";

import { BRAND_DOMAIN } from "../../src/brand";
import { setLangNow } from "../../src/i18n";
import { EN } from "../../src/i18n/en";
import { currentEndClip, END_CLIP_IDS, endClipScenes, hasEndClip, nextEndClip, pickEndClip, randomEndClip, removeEndClip, withEndClip } from "../../src/ui/studio/endClip";
import { normalizeProject, scene, START_FEN, type StudioProject } from "../../src/ui/studio/model";
import { compile } from "../../src/ui/studio/timeline";
import { promoProject } from "../../src/ui/studio/promo";

beforeAll(() => setLangNow("en", EN));

const EMOJI = /\p{Extended_Pictographic}/u;
const lesson = (): StudioProject => ({
  id: "p_demo",
  name: "demo",
  startFen: START_FEN,
  scenes: [scene({ moves: "1. e4 e5", title: "Centre" }), scene({ card: "outro", title: "old", text: "Free chess analysis" })],
  style: promoProject("league", "en").style,
  video: promoProject("league", "en").video,
  updatedAt: 0,
});

describe("closing clip", () => {
  it("offers many variants", () => {
    expect(END_CLIP_IDS.length).toBeGreaterThanOrEqual(15);
    // Every variant is its own clip: no two start on the same picture.
    const leads = END_CLIP_IDS.map((id) => JSON.stringify(endClipScenes(id, "en")[0]));
    expect(new Set(leads).size).toBe(END_CLIP_IDS.length);
  });

  it.each(END_CLIP_IDS)("%s: 3 to 4.5 s, an app picture first, the address last, English, no emojis, compiles", (id) => {
    const scenes = endClipScenes(id, "en");
    const total = scenes.reduce((a, s) => a + s.duration, 0);
    expect(total).toBeGreaterThanOrEqual(3);
    expect(total).toBeLessThanOrEqual(4.6);
    expect(scenes.at(-1)?.card).toBe("outro");
    expect(scenes.at(-1)?.text).toContain(BRAND_DOMAIN);
    // The lead is a card off the board or a real board position, never a second outro.
    expect(scenes.slice(0, -1).every((s) => s.card !== "outro" && (s.card !== "none" || s.moves.length > 0))).toBe(true);
    const words = scenes.flatMap((s) => [s.title, s.text, s.label, ...s.options]).join(" ");
    expect(EMOJI.test(words)).toBe(false);
    expect(/\b(Genauigkeit|Fehler|Partien|Gratis|Brett)\b/.test(words)).toBe(false);
    expect(compile({ ...lesson(), scenes }).scenes.every((c) => !c.error)).toBe(true);
    // The lead card has the time to show what it has.
    const lead = scenes[0];
    if (lead.card === "table" || lead.card === "bars") expect(lead.duration).toBeGreaterThanOrEqual(1.9);
  });

  it("replaces the old outro, is swappable and removable without touching the video", () => {
    const base = lesson();
    const a = withEndClip(base, "accuracy", "en");
    expect(a.scenes.slice(0, 1)).toEqual(base.scenes.slice(0, 1));
    expect(a.scenes.filter((s) => s.card === "outro")).toHaveLength(1);
    expect(a.scenes.some((s) => s.title === "old")).toBe(false);
    expect(hasEndClip(a)).toBe(true);
    const b = withEndClip(a, "search", "en");
    expect(b.scenes.filter((s) => s.endClip)).toHaveLength(2);
    expect(removeEndClip(b).scenes).toHaveLength(base.scenes.length - 1);
    expect(currentEndClip(a)).toBe("accuracy");
    expect(currentEndClip(b)).toBe("search");
    expect(nextEndClip(a)).toBe(END_CLIP_IDS[END_CLIP_IDS.indexOf("accuracy") + 1]);
    expect(compile(b).scenes.every((c) => !c.error)).toBe(true);
    // Saved and loaded again it is still the closing clip.
    expect(hasEndClip(normalizeProject(JSON.parse(JSON.stringify(a))))).toBe(true);
  });

  it("auto picks the same variant for the same project, random one that differs from the current", () => {
    expect(pickEndClip("p_demo")).toBe(pickEndClip("p_demo"));
    expect(new Set(["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"].map(pickEndClip)).size).toBeGreaterThan(3);
    expect(randomEndClip("search", () => 0)).not.toBe("search");
    expect(randomEndClip(undefined, () => 0.9999)).toBe(END_CLIP_IDS.at(-1));
    const r = withEndClip(withEndClip(lesson(), "fool", "en"), "random", "en");
    expect(currentEndClip(r)).not.toBe("fool");
    expect(r.scenes.filter((s) => s.card === "outro")).toHaveLength(1);
  });
});
