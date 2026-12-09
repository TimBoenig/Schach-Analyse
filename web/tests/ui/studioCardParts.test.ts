// Closing clips are always English (even on a German page with no English dictionary loaded) and card elements move by hand.
import { describe, expect, it } from "vitest";

import { endClipScenes, END_CLIP_IDS, withEndClip } from "../../src/ui/studio/endClip";
import { normalizeProject, scene, START_FEN } from "../../src/ui/studio/model";
import { cardPartAt, shiftPart, type CardPart } from "../../src/ui/studio/offboard";
import { promoProject } from "../../src/ui/studio/promo";

const GERMAN = /[äöüß]|\b(Deine|Dein|Jetzt|Kostenlos|Gratis|Partie|Eröffnung|Genauigkeit)\b/;

describe("closing clips stay English", () => {
  it("never produce German text, whatever language is asked for or active", () => {
    for (const id of END_CLIP_IDS) {
      const texts = endClipScenes(id, "de").flatMap((s) => [s.title, s.text, s.label, ...s.options]);
      for (const x of texts) expect(x, id).not.toMatch(GERMAN);
    }
  });

  it("withEndClip ignores a German project language", () => {
    const base = { ...promoProject("league", "en"), id: "p", name: "x", startFen: START_FEN, scenes: [scene({ moves: "1. e4" })], lang: "de" as const };
    const out = withEndClip(base, "pitch_accuracy", "de");
    const last = out.scenes[out.scenes.length - 1];
    expect(`${last.text} ${last.options.join(" ")}`).not.toMatch(GERMAN);
  });
});

describe("moving card elements", () => {
  const parts: CardPart[] = [
    { id: "panel", scene: "a", x: 0.1, y: 0.3, w: 0.8, h: 0.4 },
    { id: "call", scene: "a", x: 0.3, y: 0.6, w: 0.4, h: 0.1 },
    { id: "bar", scene: "b", x: 0.1, y: 0.1, w: 0.8, h: 0.1 },
  ];

  it("picks the smallest box under the point and only of the current scene", () => {
    expect(cardPartAt(parts, "a", 0.5, 0.65)?.id).toBe("call");
    expect(cardPartAt(parts, "a", 0.5, 0.4)?.id).toBe("panel");
    expect(cardPartAt(parts, "a", 0.5, 0.15)).toBeNull();
    expect(cardPartAt(parts, "b", 0.5, 0.15)?.id).toBe("bar");
  });

  it("adds offsets, clamps them and drops a part moved back home", () => {
    const s = scene({ card: "pitch" });
    const moved = shiftPart(shiftPart(s, "bar", 0.1, 0.05), "bar", 0.05, 0);
    expect(moved.shift).toEqual({ bar: [0.15, 0.05] });
    expect(shiftPart(s, "call", 5, -5).shift).toEqual({ call: [1, -1] });
    expect(shiftPart(moved, "bar", -0.15, -0.05).shift).toBeUndefined();
  });

  it("survives saving: bad shift data is cleaned", () => {
    const p = promoProject("league", "en");
    const raw = { ...p, scenes: [{ ...scene({ card: "pitch" }), shift: { bar: [0.2, "x", 9], panel: [3, -3], "Bad Key": [0.1, 0.1], call: [0, 0] } }] };
    const [s] = normalizeProject(raw).scenes;
    expect(s.shift).toEqual({ panel: [1, -1] });
  });
});
