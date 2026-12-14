// The closing clip: 3 to 4 s that show an app example and then the address, in 38 variants.
import { beforeAll, describe, expect, it } from "vitest";

import { BRAND_DOMAIN } from "../../src/brand";
import { setLangNow } from "../../src/i18n";
import { EN } from "../../src/i18n/enAll";
import { phonePose, PHONE_SECONDS } from "../../src/ui/studio/phoneOutro";
import { currentEndClip, END_CLIP_IDS, endClipScenes, isPitchEnd, PITCH_END_IDS, hasEndClip, nextEndClip, pickEndClip, randomEndClip, removeEndClip, withEndClip } from "../../src/ui/studio/endClip";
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
    expect(PITCH_END_IDS.length).toBeGreaterThanOrEqual(12);
    // Every variant is its own clip: no two start on the same picture.
    const leads = END_CLIP_IDS.map((id) => JSON.stringify(endClipScenes(id, "en")[0]));
    expect(new Set(leads).size).toBe(END_CLIP_IDS.length);
  });

  it.each(PITCH_END_IDS)("%s: ONE scene without a cut, the address typed into a search bar, a panel and a call, 3 to 4 s, no emojis", (id) => {
    const scenes = endClipScenes(id, "en");
    expect(scenes).toHaveLength(1);
    const [s] = scenes;
    expect(s.card).toBe("pitch");
    expect(s.title).toBe(BRAND_DOMAIN);
    expect(s.text.length).toBeGreaterThan(3);
    expect(s.options.length).toBeGreaterThan(0);
    expect(s.duration).toBeGreaterThanOrEqual(3);
    expect(s.duration).toBeLessThanOrEqual(4);
    const words = [s.title, s.text, s.label, ...s.options].join(" ");
    expect(EMOJI.test(words)).toBe(false);
    expect(/\b(Genauigkeit|Fehler|Partien|Jetzt|ausprobieren)\b/.test(words)).toBe(false);
    expect(compile({ ...lesson(), scenes }).scenes.every((c) => !c.error)).toBe(true);
  });

  it.each(END_CLIP_IDS.filter((id) => !isPitchEnd(id) && id !== "phone"))("%s: 3 to 4.5 s, an app picture first, the address last, English, no emojis, compiles", (id) => {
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
    // A pitch outro is the end of the video by itself: one scene, no address card after it.
    const pitched = withEndClip(base, "pitch_accuracy", "en");
    expect(pitched.scenes.filter((s) => s.endClip)).toHaveLength(1);
    expect(pitched.scenes.some((s) => s.card === "outro")).toBe(false);
    expect(currentEndClip(pitched)).toBe("pitch_accuracy");
    expect(currentEndClip(withEndClip(pitched, "pitch_bestmoves", "en"))).toBe("pitch_bestmoves");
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
    expect(randomEndClip(undefined, () => 0.9999)).toBe(PITCH_END_IDS.at(-1));
    // Auto and random only choose single-scene pitch outros.
    expect(["a", "b", "c", "d", "e"].every((x) => isPitchEnd(pickEndClip(x)))).toBe(true);
    const r = withEndClip(withEndClip(lesson(), "fool", "en"), "random", "en");
    expect(currentEndClip(r)).not.toBe("fool");
    expect(r.scenes.filter((s) => s.endClip).length).toBeGreaterThanOrEqual(1);
    expect(r.scenes.some((s) => s.card === "outro" && s.endClip && s.title === "old")).toBe(false);
  });
});

describe("phone outro", () => {
  it("is one board scene the phone is painted over, kept by saving, swappable like any outro", () => {
    const base = lesson();
    const [s] = endClipScenes("phone", "en");
    expect(s.phone).toBe(true);
    expect(s.duration).toBe(PHONE_SECONDS);
    const p = withEndClip(base, "phone", "en");
    expect(currentEndClip(p)).toBe("phone");
    expect(normalizeProject(JSON.parse(JSON.stringify(p))).scenes.at(-1)?.phone).toBe(true);
    expect(compile(p).scenes.every((c) => !c.error)).toBe(true);
    // Auto and random never pick it: it stays a deliberate choice.
    expect(["a", "b", "c", "d", "e", "f"].some((x) => pickEndClip(x) === "phone")).toBe(false);
    expect(currentEndClip(withEndClip(p, "book", "en"))).toBe("book");
  });

  it("comes in from below spinning, floats in the middle and leaves below again; the board is alone at the end", () => {
    const start = phonePose(0);
    const mid = phonePose(3);
    const leaving = phonePose(5.3);
    const end = phonePose(PHONE_SECONDS);
    expect(start.presence).toBe(0);
    expect(end.presence).toBe(0);
    expect(mid.presence).toBe(1);
    expect(mid.cy).toBeGreaterThan(0.4);
    expect(mid.cy).toBeLessThan(0.6);
    // Facing the viewer (screen readable) while it floats.
    expect(Math.abs(mid.ry)).toBeLessThan(30);
    expect(phonePose(0.5).cy).toBeGreaterThan(1);
    expect(Math.abs(phonePose(0.6).ry)).toBeGreaterThan(90);
    expect(leaving.cy).toBeGreaterThan(mid.cy);
  });
});

describe("pitch card timing", () => {
  it("types the address first, builds the panel after it, pops the call last and still fits the clip", async () => {
    const { PITCH_CALL_AT, PITCH_PANEL_AT, PITCH_SECONDS, pitchPanel, cardSeconds } = await import("../../src/ui/studio/offboard");
    const { cardSounds } = await import("../../src/ui/studio/sfx");
    const n = BRAND_DOMAIN.length;
    expect(PITCH_PANEL_AT(n)).toBeGreaterThan(0.2 + n / 22);
    expect(PITCH_CALL_AT(n)).toBeGreaterThan(PITCH_PANEL_AT(n));
    expect(PITCH_CALL_AT(n) + 0.8).toBeLessThanOrEqual(PITCH_SECONDS);
    expect(cardSeconds("pitch", [])).toBe(PITCH_SECONDS);
    expect(pitchPanel("Ring")).toBe("ring");
    expect(pitchPanel("whatever")).toBe("bars");
    // One key click per letter, then the panel pops and the call rings.
    const sounds = cardSounds("pitch", [], BRAND_DOMAIN);
    expect(sounds.filter((s) => s.kind === "click")).toHaveLength(n);
    expect(sounds.at(-1)).toMatchObject({ kind: "success", t: PITCH_CALL_AT(n) });
  });
});
