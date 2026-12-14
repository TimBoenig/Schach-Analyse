// A voice file from ElevenLabs laid onto the lines of a lesson: the right pauses become the cuts, the moves land on the words
// that name them, exact character times win over pauses, and each scene's piece of the voice follows its scene through edits.
import { beforeAll, describe, expect, it } from "vitest";

import { setLangNow } from "../../src/i18n";
import { EN } from "../../src/i18n/enAll";
import { compile } from "../../src/ui/studio/timeline";
import { normalizeProject, scene, START_FEN, type StudioProject } from "../../src/ui/studio/model";
import {
  alignByChars,
  alignByPauses,
  charTimesFromAlignment,
  charTimesFromWords,
  chooseCuts,
  findPauses,
  moveMentions,
  scriptText,
  shiftCut,
  type Pauses,
} from "../../src/ui/studio/voiceAlign";
import { assembleVoice, buildSource } from "../../src/ui/studio/voiceTrack";

beforeAll(() => setLangNow("en", EN));

const RATE = 8000;

/** A fake voice: loud stretches ("speech") and silent ones, in seconds. */
function voice(parts: [number, boolean][]): Float32Array {
  const total = parts.reduce((s, [d]) => s + d, 0);
  const out = new Float32Array(Math.round(total * RATE));
  let at = 0;
  for (const [d, loud] of parts) {
    const n = Math.round(d * RATE);
    if (loud) for (let i = 0; i < n; i++) out[at + i] = 0.5 * Math.sin((2 * Math.PI * 220 * i) / RATE);
    at += n;
  }
  return out;
}

describe("pauses", () => {
  it("finds the speech and the pauses between phrases, but not the silence around it or short dips", () => {
    // 0.3 s lead silence, two phrases with a 0.5 s pause, a 0.04 s dip inside the second, 0.4 s tail.
    const p = findPauses(voice([[0.3, false], [1, true], [0.5, false], [0.6, true], [0.04, false], [0.6, true], [0.4, false]]), RATE);
    expect(p.speech.start).toBeCloseTo(0.3, 1);
    expect(p.speech.end).toBeCloseTo(3.04, 1);
    expect(p.gaps).toHaveLength(1);
    expect(p.gaps[0].start).toBeCloseTo(1.3, 1);
    expect(p.gaps[0].end).toBeCloseTo(1.8, 1);
  });
});

describe("cuts by pauses", () => {
  // Three lines of 2, 1 and 3 seconds with sentence pauses of 0.6 s between them, and a comma pause of 0.25 s in line three.
  const parts: [number, boolean][] = [[0.2, false], [2, true], [0.6, false], [1, true], [0.6, false], [1.4, true], [0.25, false], [1.6, true], [0.2, false]];
  const p = findPauses(voice(parts), RATE);

  it("splits at the sentence pauses that match the lengths of the lines, not at the comma", () => {
    expect(p.gaps).toHaveLength(3);
    const cuts = chooseCuts(p, [40, 20, 60]);
    expect(cuts.map((c) => c.gap)).toEqual([0, 1]);
  });

  it("puts each line's speech in its own part, with the pause between them belonging to neither", () => {
    const r = alignByPauses(p, [
      { say: "a".repeat(40), fen: START_FEN, moves: [] },
      { say: "b".repeat(20), fen: START_FEN, moves: [] },
      { say: "c".repeat(60), fen: START_FEN, moves: [] },
    ]);
    const [a, b, c] = r.lines.map((l) => l.span);
    expect(a.start).toBeLessThan(0.25);
    expect(a.end).toBeGreaterThan(2.15);
    expect(a.end).toBeLessThan(2.55);
    expect(b.start).toBeGreaterThan(2.55);
    expect(b.end).toBeLessThan(4.15);
    expect(c.end).toBeGreaterThan(6.0);
  });

  it("moves a cut to the next pause on request and never past its neighbour", () => {
    const cuts = chooseCuts(p, [40, 20, 60]);
    const later = shiftCut(p, cuts, 1, 1);
    expect(later[1].gap).toBe(2);
    // Cut 0 cannot move past cut 1: with no pause in between it shifts by a fixed step instead.
    const earlier = shiftCut(p, cuts, 0, -1);
    expect(earlier[0].gap).toBeNull();
    expect(earlier[0].at).toBeLessThan(cuts[0].at);
  });

  it("still cuts a voice that runs two lines together (no pause), at the expected second", () => {
    const run: Pauses = { speech: { start: 0, end: 6 }, gaps: [{ start: 2.9, end: 3.4 }] };
    const cuts = chooseCuts(run, [10, 10, 10]);
    expect(cuts).toHaveLength(2);
    expect(cuts.filter((c) => c.gap === null)).toHaveLength(1);
    expect(cuts[0].at).toBeLessThan(cuts[1].at);
  });
});

describe("moves on the spoken word", () => {
  it("finds each move where the line names its square or castling, in order", () => {
    const say = "White plays e4, Black answers e5, then the knight jumps to f3. Later White castles.";
    const shares = moveMentions(say, START_FEN, ["e4", "e5", "Nf3", "Nc6", "Bc4", "Bc5", "O-O"]);
    expect(shares[0]).toBeCloseTo(say.indexOf("e4") / say.length, 5);
    expect(shares[1]).toBeCloseTo(say.indexOf("e5") / say.length, 5);
    expect(shares[2]).toBeCloseTo(say.indexOf("f3") / say.length, 5);
    expect(shares[3]).toBe(-1);
    expect(shares[6]).toBeCloseTo(say.indexOf("castles") / say.length, 5);
  });

  it("times the moves inside the line's part, in order, the unnamed ones spread between named neighbours", () => {
    const p: Pauses = { speech: { start: 1, end: 5 }, gaps: [] };
    const say = "The pawn goes to e4 and then, after a moment, the queen comes out.";
    const [line] = alignByPauses(p, [{ say, fen: START_FEN, moves: ["e4", "e5", "Qh5"] }]).lines;
    expect(line.moveAt).toHaveLength(3);
    const e4 = 1 + 4 * (say.indexOf("e4") / say.length);
    expect(Math.abs(line.moveAt[0] - e4)).toBeLessThan(0.25);
    expect(line.moveAt[1]).toBeGreaterThan(line.moveAt[0]);
    expect(line.moveAt[2]).toBeGreaterThan(line.moveAt[1]);
    expect(line.moveAt[2]).toBeLessThanOrEqual(5);
  });
});

describe("exact times from ElevenLabs", () => {
  const lines = [
    { say: "Knight to f3.", fen: START_FEN, moves: ["Nf3"] },
    { say: "Then e5.", fen: START_FEN, moves: ["e4"] },
  ];
  const { text, offsets } = scriptText(lines);

  it("joins the lines with blank lines (the pauses a voice app makes) and knows where each starts", () => {
    expect(text).toBe("Knight to f3.\n\nThen e5.");
    expect(offsets).toEqual([0, 15]);
  });

  it("lays the lines on the character times of text to speech, the move on its word", () => {
    // 0.1 s per character, the blank lines a 0.8 s pause.
    const characters = [...text];
    const starts: number[] = [];
    let at = 0;
    characters.forEach((c) => {
      starts.push(at);
      at += c === "\n" ? 0.4 : 0.1;
    });
    const times = charTimesFromAlignment(text, { characters, character_start_times_seconds: starts, character_end_times_seconds: starts.map((s) => s + 0.1) });
    const out = alignByChars(times, lines, 4);
    expect(out[0].span.start).toBeLessThan(0.05);
    expect(out[0].span.end).toBeCloseTo(1.3 + 0.06, 1);
    expect(out[1].span.start).toBeGreaterThan(1.6);
    // "f3" is characters 10-11: the knight takes off just before 1.0 s.
    expect(out[0].moveAt[0]).toBeGreaterThan(0.85);
    expect(out[0].moveAt[0]).toBeLessThan(1.0);
    expect(out[0].words.map(([w]) => w)).toEqual(["Knight", "to", "f3"]);
  });

  it("turns forced-alignment words into character times, words written differently are skipped", () => {
    const times = charTimesFromWords(text, [
      { text: "Knight", start: 0.2, end: 0.6 },
      { text: "to", start: 0.65, end: 0.8 },
      { text: "f3.", start: 0.85, end: 1.2 },
      { text: "Then", start: 2, end: 2.3 },
      { text: "e5.", start: 2.4, end: 2.8 },
    ]);
    expect(times.start[0]).toBeCloseTo(0.2, 5);
    expect(times.start[text.indexOf("Then")]).toBeCloseTo(2, 5);
    const out = alignByChars(times, lines, 3);
    expect(out[1].span.start).toBeGreaterThan(1.8);
    expect(out[1].span.end).toBeLessThanOrEqual(3);
  });
});

describe("voice pieces per scene", () => {
  const twoScenes = (): StudioProject =>
    normalizeProject({
      id: "p1",
      name: "v",
      startFen: START_FEN,
      scenes: [scene({ moves: "1. e4", duration: 1, voiceCut: { from: 0, to: 2, at: 0.15 } }), scene({ moves: "1... e5", duration: 1, voiceCut: { from: 2.1, to: 3.1, at: 0.15 } })],
    });

  it("keeps a scene at least as long as its voice, and stores the piece through normalising", () => {
    const p = twoScenes();
    expect(p.scenes[0].voiceCut).toEqual({ from: 0, to: 2, at: 0.15 });
    const tl = compile(p);
    expect(tl.scenes[0].dur).toBeGreaterThanOrEqual(2.15);
    expect(tl.scenes[1].dur).toBeGreaterThanOrEqual(1.15);
    expect(normalizeProject({ ...p, scenes: [{ ...p.scenes[0], voiceCut: { from: 3, to: 1 } }] }).scenes[0].voiceCut).toBeUndefined();
  });

  it("builds one source from the lines and plays each piece at its scene's start, also after the scenes are swapped", () => {
    const a = new Float32Array(RATE).fill(0.4);
    const b = new Float32Array(RATE).fill(-0.4);
    const src = buildSource(
      [
        { samples: a, rate: RATE, trim: { start: 0, end: 1 } },
        { samples: b, rate: RATE, trim: { start: 0, end: 1 } },
      ],
      RATE,
    );
    expect(src.pieces[0]).toEqual({ from: 0.08, to: 1.08 });
    expect(src.pieces[1]!.from).toBeCloseTo(1.16, 5);
    const pieces = src.pieces.map((x) => ({ ...x!, at: 0.15 }));
    // Scene order swapped: the second line now comes first.
    const out = assembleVoice(src.samples, RATE, [pieces[1], pieces[0]], [0, 2], 4, RATE);
    expect(out[Math.round(0.6 * RATE)]).toBeLessThan(-0.3);
    expect(out[Math.round(2.6 * RATE)]).toBeGreaterThan(0.3);
    expect(Math.abs(out[Math.round(1.6 * RATE)])).toBeLessThan(1e-6);
  });
});
