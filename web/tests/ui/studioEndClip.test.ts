// The closing clip: 5 s that show an app example and then the address.
import { beforeAll, describe, expect, it } from "vitest";

import { BRAND_DOMAIN } from "../../src/brand";
import { setLangNow } from "../../src/i18n";
import { EN } from "../../src/i18n/en";
import { END_CLIP_IDS, endClipScenes, hasEndClip, nextEndClip, pickEndClip, removeEndClip, withEndClip } from "../../src/ui/studio/endClip";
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
  it.each(END_CLIP_IDS)("%s: about 5 s, a statistic or search first, the address last, English, no emojis", (id) => {
    const scenes = endClipScenes(id, "en");
    const total = scenes.reduce((a, s) => a + s.duration, 0);
    expect(total).toBeGreaterThanOrEqual(4.5);
    expect(total).toBeLessThanOrEqual(5.5);
    expect(scenes.at(-1)?.card).toBe("outro");
    expect(scenes.at(-1)?.text).toContain(BRAND_DOMAIN);
    expect(scenes.slice(0, -1).every((s) => s.card !== "outro" && s.card !== "none")).toBe(true);
    const words = scenes.flatMap((s) => [s.title, s.text, s.label, ...s.options]).join(" ");
    expect(EMOJI.test(words)).toBe(false);
    expect(/\b(Genauigkeit|Fehler|Partien)\b/.test(words)).toBe(false);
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
    expect(nextEndClip(a)).not.toBe("accuracy");
    expect(compile(b).scenes.every((c) => !c.error)).toBe(true);
    // Saved and loaded again it is still the closing clip.
    expect(hasEndClip(normalizeProject(JSON.parse(JSON.stringify(a))))).toBe(true);
  });

  it("auto picks the same variant for the same project", () => {
    expect(pickEndClip("p_demo")).toBe(pickEndClip("p_demo"));
    expect(new Set(["a", "b", "c", "d", "e", "f", "g"].map(pickEndClip)).size).toBeGreaterThan(1);
  });
});
