// Flowing subtitles (2026-12-02): one caption track for the whole video instead of a text per scene, and the compact edit
// format where the AI only names the game and its moments and the studio cuts the clip.
import { beforeAll, describe, expect, it } from "vitest";

import { importAiScript } from "../../src/ui/studio/aiScript";
import { cueAlpha, cueAt, HARD_MIN, MIN_CUE, phrases, planCues, readSeconds, type CueScene } from "../../src/ui/studio/captionFlow";
import { compile } from "../../src/ui/studio/timeline";
import { setLangNow } from "../../src/i18n";
import { EN } from "../../src/i18n/enAll";

beforeAll(() => setLangNow("de", EN));

const sc = (start: number, dur: number, text: string, card = false): CueScene => ({ start, dur, text, card });

describe("phrases", () => {
  it("splits at clauses, never leaves a small word at a line end, keeps a lonely last word with its phrase", () => {
    const parts = phrases("The knight jumps to f7 and attacks the queen and the rook at the same time, so Black loses material.");
    expect(parts.length).toBeGreaterThan(1);
    for (const p of parts) {
      expect(p.length).toBeLessThanOrEqual(52);
      expect(p.split(" ").at(-1)!.toLowerCase()).not.toMatch(/^(the|and|to|at|of|a)$/);
    }
    expect(parts.join(" ")).toBe("The knight jumps to f7 and attacks the queen and the rook at the same time, so Black loses material.");
    expect(phrases("Der Springer greift die Dame an. Weg.")).toEqual(["Der Springer greift die Dame an. Weg."]);
    // "|" splits by hand; a highlight across a split is closed and reopened.
    expect(phrases("Erst das | dann das")).toEqual(["Erst das", "dann das"]);
    expect(phrases("*the queen | is lost*")).toEqual(["*the queen*", "*is lost*"]);
  });
});

describe("planCues", () => {
  const scenes = [sc(0, 1.3, "Can you see the mate in two moves here?"), sc(1.3, 1.3, ""), sc(2.6, 1.3, "Big mistake."), sc(3.9, 1.3, ""), sc(5.2, 2, "Checkmate.")];

  it("leaves no gap between lines that follow each other, gives each line its reading time and stays inside the video", () => {
    const cues = planCues(scenes, 7.2, { mode: "short" });
    expect(cues.map((c) => c.text)).toEqual(["Can you see the mate in two moves here?", "Big mistake.", "Checkmate."]);
    for (let i = 1; i < cues.length; i++) expect(cues[i].start).toBeCloseTo(cues[i - 1].end, 3);
    for (const c of cues) expect(c.end - c.start).toBeGreaterThanOrEqual(MIN_CUE * 0.8 - 1e-6);
    // Each line starts on its beat, and nothing runs past the end.
    expect(cues.map((c) => c.start)).toEqual([0, 2.6, 5.2]);
    expect(cues.at(-1)!.end).toBeLessThanOrEqual(7.2);
    // One run: only its start fades in, only its end fades out.
    expect(cues.map((c) => [c.joined, c.carried])).toEqual([[false, true], [true, true], [true, false]]);
    // A line taking over eases up instead of popping in at full strength, and is whole after the handover.
    expect(cueAlpha(cues[1], cues[1].start)).toBeGreaterThan(0.2);
    expect(cueAlpha(cues[1], cues[1].start)).toBeLessThan(0.5);
    expect(cueAlpha(cues[1], cues[1].start + 0.2)).toBe(1);
    expect(cueAlpha(cues[0], 0)).toBe(0);
    expect(cueAt(cues, 1.9)?.text).toBe(cues[0].text);
    expect(cueAt(cues, 7.5)).toBeNull();
  });

  it("runs a long text on into the next scenes instead of chopping it, and squeezes only before a card or the end", () => {
    const long = "This is a long sentence that will not fit into one short scene at all, so it has to run on.";
    const cues = planCues([sc(0, 1.3, long), sc(1.3, 1.3, ""), sc(2.6, 1.3, ""), sc(3.9, 4, "")], 7.9, { mode: "short" });
    expect(cues.length).toBeGreaterThan(1);
    expect(cues.at(-1)!.end).toBeGreaterThan(2.6);
    for (const c of cues) expect(c.end - c.start).toBeGreaterThanOrEqual(readSeconds(c.text) - 1e-3);
    // Before a card the text is squeezed into its own window, but stays readable.
    const card = planCues([sc(0, 1.3, long), sc(1.3, 2, "Follow", true)], 3.3, { mode: "short" });
    expect(card.filter((c) => c.text !== "Follow").at(-1)!.end).toBeLessThanOrEqual(1.3);
    for (const c of card) expect(c.end - c.start).toBeGreaterThanOrEqual(Math.min(HARD_MIN, 1.3 / 3) - 1e-3);
    expect(card.at(-1)).toMatchObject({ text: "Follow", start: 1.3 });
  });

  it("keeps a lesson's pages next to their own position and lets a block of the same text read on without a restart", () => {
    const cues = planCues([sc(0, 3, "Page one. Page two."), sc(3, 3, "Page one. Page two."), sc(6, 4, "Next idea.")], 10, { mode: "lesson", pages: (x) => x.split(" P").map((p, i) => (i ? "P" + p : p)) });
    expect(cues.map((c) => c.text)).toEqual(["Page one.", "Page two.", "Next idea."]);
    expect(cues[1].end).toBeLessThanOrEqual(6);
    expect(cues[2].start).toBe(6);
    // A lesson reads along over the whole page.
    expect(cues[0].speak).toBeCloseTo(cues[0].end - cues[0].start, 3);
  });
});

describe("the compact edit", () => {
  const pgn = "1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7#";

  it("turns the game and its moments into a finished edit: beats, impact, mate, words without emojis, outro", () => {
    const res = importAiScript(JSON.stringify({ videoart: "edit", pgn, momente: { start: 3, fehler: 6, pointe: 7, ende: 7 }, hook: "See the 💀 mate?", texte: { "7": "*Checkmate.*" }, abspann: "Follow" }));
    expect([res.errors, res.warnings]).toEqual([[], []]);
    const p = res.project!;
    expect(p.style.view).toBe("reel");
    expect(p.scenes[0]).toMatchObject({ moves: "2. Lc4", text: "See the mate?" });
    expect(p.scenes.find((s) => s.effects.includes("hitstop"))?.moves).toBe("3… Sf6");
    expect(p.scenes.find((s) => s.effects.includes("mate"))).toMatchObject({ moves: "4. Dxf7#", text: "*Checkmate.*" });
    expect(p.scenes.at(-1)).toMatchObject({ card: "outro", title: "Follow" });
    expect(compile(p).scenes.every((c) => !c.error)).toBe(true);
  });

  it("repairs moments that do not fit the game and says so, and needs the game", () => {
    const res = importAiScript(JSON.stringify({ videoart: "edit", pgn, momente: { start: 40, pointe: 99 } }));
    expect(res.errors).toEqual([]);
    expect(res.warnings.join("|")).toContain("Momente");
    expect(res.project!.scenes.some((s) => s.effects.includes("mate"))).toBe(true);
    expect(importAiScript(JSON.stringify({ videoart: "edit", momente: { pointe: 3 } })).errors.join("|")).toContain("pgn");
    // An old script with spelled-out scenes still imports as before.
    const old = importAiScript(JSON.stringify({ videoart: "edit", pgn, szenen: [{ zugNr: 7, dauer: 2.6, effekte: ["matt"] }] }));
    expect([old.errors, old.project!.scenes[0].moves]).toEqual([[], "4. Dxf7#"]);
  });
});
