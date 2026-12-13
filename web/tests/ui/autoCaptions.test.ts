// Automatic subtitles from the own voice (2026-12-13): pieces cut in pauses for Whisper, words to readable lines; and the
// editor-check fix that the first title card is drawn from the first frame.
import { describe, expect, it } from "vitest";

import { captionsFromWords, LINE_GAP, MIN_SHOW, speechPieces } from "../../src/ui/studio/autoCaptions";
import { blankProject, scene } from "../../src/ui/studio/model";
import { compile, FIRST_CARD_AGE, frameAt } from "../../src/ui/studio/timeline";

const RATE = 8000;
/** Speech (a loud tone) in the given second spans, silence elsewhere. */
function voice(total: number, spans: [number, number][]): Float32Array {
  const out = new Float32Array(total * RATE);
  for (const [a, b] of spans) for (let i = Math.floor(a * RATE); i < b * RATE; i++) out[i] = 0.5 * Math.sin(i * 0.3);
  return out;
}

describe("speechPieces", () => {
  it("gives nothing for silence", () => {
    expect(speechPieces(new Float32Array(RATE * 3), RATE)).toEqual([]);
  });

  it("keeps a short recording in one piece", () => {
    const p = speechPieces(voice(10, [[1, 4], [5, 8]]), RATE);
    expect(p).toHaveLength(1);
    expect(p[0].start).toBeLessThanOrEqual(1);
    expect(p[0].end).toBeGreaterThanOrEqual(8);
  });

  it("cuts a long recording in pauses, every piece short enough for Whisper", () => {
    const spans: [number, number][] = [];
    for (let s = 0; s < 70; s += 6) spans.push([s + 0.5, s + 5]);
    const p = speechPieces(voice(72, spans), RATE, 25);
    expect(p.length).toBeGreaterThan(2);
    for (const piece of p) expect(piece.end - piece.start).toBeLessThanOrEqual(25);
    for (let i = 1; i < p.length; i++) {
      expect(p[i].start).toBe(p[i - 1].end);
      // Each cut lies in a pause (between s+5 and s+6.5), never inside a word.
      expect((p[i].start % 6) - 5).toBeGreaterThanOrEqual(-0.01);
    }
  });
});

describe("captionsFromWords", () => {
  const w = (text: string, start: number, end = start + 0.3) => ({ text, start, end });

  it("ends a line at a sentence end and at a long pause", () => {
    const caps = captionsFromWords([w(" Der", 0), w(" Springer", 0.3), w(" greift an.", 0.6), w(" Jetzt", 1.2), w(" Matt", 1.5 + LINE_GAP + 0.5)], false);
    expect(caps.map((c) => c.text)).toEqual(["Der Springer greift an.", "Jetzt", "Matt"]);
  });

  it("keeps lines short for a short video", () => {
    const words = "this is a rather long sentence that goes on and on without any stop".split(" ").map((x, i) => w(x, i * 0.3));
    const caps = captionsFromWords(words, true);
    expect(caps.length).toBeGreaterThan(2);
    for (const c of caps) expect(c.text.length).toBeLessThanOrEqual(24);
    expect(caps.map((c) => c.text).join(" ")).toBe(words.map((x) => x.text).join(" "));
  });

  it("holds a line at least MIN_SHOW but never into the next one", () => {
    const caps = captionsFromWords([w("Hi.", 0, 0.2), w("Yes.", 3, 3.2), w("No.", 3.5, 3.6)], false);
    expect(caps[0].end).toBeCloseTo(MIN_SHOW);
    expect(caps[1].end).toBeLessThanOrEqual(caps[2].start);
    for (const c of caps) expect(c.end).toBeGreaterThan(c.start);
  });
});

describe("first title card", () => {
  it("is fully drawn on the first frame, later cards still animate in", () => {
    const p = blankProject();
    p.scenes = [{ ...scene(), card: "intro", title: "Title" }, { ...scene(), card: "question", title: "Q" }];
    const tl = compile(p);
    expect(frameAt(tl, p, 0)!.card.age).toBeGreaterThanOrEqual(FIRST_CARD_AGE);
    expect(frameAt(tl, p, tl.scenes[1].start + 0.01)!.card.age).toBeLessThan(0.1);
  });
});
