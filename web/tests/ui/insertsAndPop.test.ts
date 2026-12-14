// Inserts (short animated pictures the AI places over a scene) and the "pop" caption style (1-3 words at speech pace).
import { beforeAll, describe, expect, it } from "vitest";

import { importAiScript, toAiScript } from "../../src/ui/studio/aiScript";
import { INSERT_ART } from "../../src/ui/studio/aiInserts";
import { planCues } from "../../src/ui/studio/captionFlow";
import { evalShare, insertRows, INSERT_STYLES, numberIn, sides, typedChars } from "../../src/ui/studio/insertStyles";
import { popLines, popWords, wordStarts } from "../../src/ui/studio/popCaption";
import { TEXT_STYLES } from "../../src/ui/studio/model";
import { TEXT_ASPECT } from "../../src/ui/studio/overlays";
import { compile } from "../../src/ui/studio/timeline";
import { setLangNow } from "../../src/i18n";
import { EN } from "../../src/i18n/enAll";

beforeAll(() => setLangNow("de", EN));

const script = (extra: object, scenes: object[] = [{ zug: "1. e4 e5", untertitel: "Beide Bauern gehen ins Zentrum." }, { zug: "2. Lc4", untertitel: "Der Läufer zielt auf f7." }, { karte: "abspann", titel: "Folge mir" }]) =>
  JSON.stringify({ videoart: "erklaerung", titel: "Test", perspektive: "weiss", szenen: scenes, ...extra });

describe("inserts from the AI script", () => {
  it("every look the AI can name is a real text style with a box shape", () => {
    for (const st of Object.values(INSERT_ART)) expect(TEXT_STYLES).toContain(st);
    for (const st of INSERT_STYLES) expect(TEXT_ASPECT[st]).toBeGreaterThan(0);
  });

  it("places a listed insert on its scene, for as many scenes as asked, and reads inserts written inside a scene", () => {
    const r = importAiScript(
      script({ einblendungen: [{ art: "ring", text: "74%", sub: "Genauigkeit", szene: 2, szenen: 2 }, { art: "Balken", text: "Fehler | 42%; Zeitnot | 31%", szene: 1 }] }, [
        { zug: "1. e4 e5", untertitel: "Beide Bauern gehen ins Zentrum.", einblendung: { art: "einschlag", text: "Matt" } },
        { zug: "2. Lc4", untertitel: "Der Läufer zielt auf f7." },
        { karte: "abspann", titel: "Folge mir" },
      ]),
    );
    expect(r.errors).toEqual([]);
    const p = r.project!;
    const ov = p.overlays ?? [];
    expect(ov.map((o) => o.textStyle).sort()).toEqual(["bars", "burst", "ring"]);
    const ring = ov.find((o) => o.textStyle === "ring")!;
    expect([ring.from, ring.to]).toEqual([p.scenes[1].id, p.scenes[2].id]);
    expect(ring.text).toBe("74%");
    expect(ov.find((o) => o.textStyle === "burst")!.from).toBe(p.scenes[0].id);
    // The studio compiles with the layers in place and the layer stays inside the picture.
    expect(compile(p).total).toBeGreaterThan(2);
    for (const o of ov) {
      expect(o.x).toBeGreaterThan(0);
      expect(o.x).toBeLessThan(1);
      expect(o.y).toBeGreaterThan(0);
      expect(o.y).toBeLessThan(1);
    }
  });

  it("skips unknown looks with a note, strips emojis, caps the number, and round-trips through the export", () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ art: "wort", text: `Wort ${i} 🔥`, szene: 1 }));
    const r = importAiScript(script({ einblendungen: [{ art: "hologramm", text: "x" }, ...many] }));
    expect(r.warnings.join(" ")).toMatch(/hologramm/);
    expect(r.project!.overlays!.length).toBe(13);
    expect(r.project!.overlays![0].text).toBe("Wort 0");
    const again = importAiScript(toAiScript(r.project!));
    expect(again.project!.overlays!.length).toBe(13);
    expect(again.project!.overlays![0].textStyle).toBe("burst");
  });

  it("an edit script can place inserts by word (start, middle, end) without knowing the scenes", () => {
    const r = importAiScript(
      JSON.stringify({
        videoart: "edit",
        perspektive: "weiss",
        pgn: "1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7#",
        momente: { start: 3, fehler: 6, pointe: 7, ende: 7 },
        hook: "Can you see *the mate?*",
        einblendungen: [{ art: "warnung", text: "Blunder", bei: "mitte" }, { art: "haekchen", text: "Mate", bei: "ende" }],
      }),
    );
    const p = r.project!;
    const ov = p.overlays ?? [];
    expect(ov.map((o) => o.textStyle)).toEqual(["alert", "check"]);
    expect(ov[1].from).toBe(p.scenes[p.scenes.length - 1].id);
  });
});

describe("insert helpers", () => {
  it("read sides, rows, numbers and evaluation", () => {
    expect(sides("Du | Gegner")).toEqual(["Du", "Gegner"]);
    expect(insertRows("Fehler | 42%; !Zeitnot | 31,5%").map((r) => [r.label, r.value])).toEqual([["Fehler", 42], ["!Zeitnot", 31.5]]);
    expect(numberIn("+350 Elo")).toMatchObject({ target: 350, before: "+", after: " Elo" });
    expect(evalShare("+8")).toBeGreaterThan(0.9);
    expect(evalShare("-8")).toBeLessThan(0.1);
    expect(evalShare("0.0")).toBe(0.5);
    expect(evalShare("M3")).toBe(1);
    expect(evalShare("-M3")).toBe(0);
    expect(typedChars("hello", 0)).toBe(0);
    expect(typedChars("hello", 10)).toBe(5);
  });
});

describe("pop captions", () => {
  it("cuts a sentence into chunks of one to three words and shows them at speaking pace", () => {
    const scenes = [{ start: 0, dur: 6, text: "Beide Bauern gehen ins *Zentrum* und der Läufer zielt auf f7.", card: false }];
    const cues = planCues(scenes, 6, { mode: "short", phraseChars: 20, minCue: 0.45, readCps: 19 });
    expect(cues.length).toBeGreaterThanOrEqual(3);
    for (const c of cues) {
      expect(c.text.replace(/[*~]/g, "").length).toBeLessThanOrEqual(26);
      expect(c.end - c.start).toBeGreaterThanOrEqual(0.44);
    }
    for (let i = 1; i < cues.length; i++) expect(cues[i].start).toBeCloseTo(cues[i - 1].end, 3);
  });

  it("colours *starred* words, times words by length, and balances two lines", () => {
    const w = popWords("the *queen* is ~lost~.");
    expect(w.map((x) => x.tone)).toEqual(["plain", "gold", "plain", "coral"]);
    expect(w[3].word).toBe("lost.");
    const s = wordStarts([{ word: "a" }, { word: "extraordinary" }]);
    expect(s[0]).toBe(0);
    expect(s[1]).toBeLessThan(0.3);
    const lines = popLines(popWords("one two three four five six"));
    expect(lines.length).toBe(2);
    expect(Math.abs(lines[0].length - lines[1].length)).toBeLessThanOrEqual(1);
  });
});
