// The quick video: a one-minute opening lesson built from the library, a voice-over that is
// timed scene by scene, and the like / comment / save call-out.
import { Chess } from "chess.js";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { OPENING_LIBRARY } from "../../src/domain/training/library";
import { EN } from "../../src/i18n/en";
import { setLangNow } from "../../src/i18n";
import { TAP_LEN, TAPS, tapState } from "../../src/ui/studio/engageIcons";
import { buildQuickProject, defaultQuickOptions, lineMoves, promptLines, teaserOpening, todaysOpening } from "../../src/ui/studio/quickVideo";
import { compile } from "../../src/ui/studio/timeline";
import { applyTakes, encodeWav, placeTakes, trimBounds, VOICE_LEAD, VOICE_TAIL, voiceTrack } from "../../src/ui/studio/voiceTakes";

beforeAll(() => setLangNow("en", EN));
afterEach(() => setLangNow("en", EN));

const EMOJI = /\p{Extended_Pictographic}/u;

describe("quick video", () => {
  it("every library line is playable, so no opening can break the generator", () => {
    for (const o of OPENING_LIBRARY) {
      for (const l of o.lines) {
        const chess = new Chess();
        for (const san of lineMoves(l)) expect(() => chess.move(san), `${o.key}: ${l.name} ${san}`).not.toThrow();
      }
    }
  });

  it("fits the wished length: one line in 30 s, three lines in a minute", () => {
    const short = buildQuickProject({ ...defaultQuickOptions("italian"), length: 30 });
    const full = buildQuickProject({ ...defaultQuickOptions("italian"), length: 60 });
    expect(short.lines).toHaveLength(1);
    expect(short.seconds).toBeLessThan(33);
    expect(full.lines).toHaveLength(3);
    expect(full.seconds).toBeGreaterThan(50);
    expect(full.seconds).toBeLessThan(64);
    for (const b of [short, full]) expect(compile(b.project).scenes.filter((s) => s.error)).toEqual([]);
  });

  it("branches off where the lines part instead of repeating the shared start", () => {
    const { project } = buildQuickProject(defaultQuickOptions("italian"));
    const jumps = project.scenes.filter((s) => s.moves && s.fen);
    // Lines two and three start from a position, line one from the starting position.
    expect(jumps).toHaveLength(2);
    expect(project.scenes.find((s) => s.moves)?.fen).toBe("");
    // The Evans Gambit branches at move 4: its first scene plays 4. b4, not 1. e4.
    expect(jumps[1].moves).toContain("4. b4");
    expect(jumps[1].label).toBe("Line 3");
  });

  it("every spoken beat is a script line and Tim's video rules hold: no emoji, no pinned headline", () => {
    const { project } = buildQuickProject(defaultQuickOptions("sicilian"));
    expect(project.video.headline).toBe("");
    const texts = project.scenes.flatMap((s) => [s.title, s.text, s.speech, s.label, ...s.options]).concat((project.overlays ?? []).flatMap((o) => [o.text ?? "", o.sub ?? ""]), project.post ?? "");
    expect(texts.filter((x) => EMOJI.test(x))).toEqual([]);
    const lines = promptLines(project);
    // Cards with a spoken line, move beats and idea beats are all in the teleprompter.
    expect(lines.length).toBeGreaterThanOrEqual(project.scenes.filter((s) => s.moves).length);
    expect(lines.every((l) => l.speech.split(/\s+/).length < 40)).toBe(true);
  });

  it("asks for engagement only when wished: call-out, poll and teaser end card", () => {
    const on = buildQuickProject(defaultQuickOptions("italian")).project;
    const off = buildQuickProject({ ...defaultQuickOptions("italian"), engage: false }).project;
    expect((on.overlays ?? []).map((o) => o.textStyle)).toEqual(["engage", "follow"]);
    expect(on.scenes.some((s) => s.card === "poll")).toBe(true);
    // The call-out sits on a scene of the video, so it moves with the timing.
    for (const o of on.overlays ?? []) expect(on.scenes.some((s) => s.id === o.from)).toBe(true);
    expect(off.overlays).toEqual([]);
    expect(off.scenes.some((s) => s.card === "poll")).toBe(false);
  });

  it("suggests an opening a day and teases one that is not made yet", () => {
    const first = todaysOpening([], 0);
    const next = todaysOpening([first.key], 0);
    expect(next.key).not.toBe(first.key);
    expect(teaserOpening(first.key, [first.key]).key).not.toBe(first.key);
    expect(todaysOpening(OPENING_LIBRARY.map((o) => o.key)).key).toBeTruthy();
  });
});

describe("call-out animation", () => {
  it("taps like, comment and save one after another with a burst on each", () => {
    expect(tapState(0, 0).done).toBe(false);
    for (let i = 0; i < 3; i++) {
      expect(tapState(i, TAPS[i] - 0.01).done).toBe(false);
      expect(tapState(i, TAPS[i] + TAP_LEN + 0.01).done).toBe(true);
      expect(tapState(i, TAPS[i] + 0.1).ring).toBeGreaterThanOrEqual(0);
    }
    // While the heart is pressed it dips below its size, then springs past it.
    const dip = tapState(0, TAPS[0] + TAP_LEN * 0.3).scale;
    expect(dip).toBeLessThan(1);
    expect(Math.max(...[0.5, 0.6, 0.7, 0.8].map((k) => tapState(0, TAPS[0] + TAP_LEN * k).scale))).toBeGreaterThan(1);
  });
});

describe("voice-over takes", () => {
  const rate = 8000;
  const tone = (secs: number, amp = 0.4) => Float32Array.from({ length: Math.round(secs * rate) }, (_, i) => Math.sin(i / 7) * amp);
  const quiet = (secs: number) => new Float32Array(Math.round(secs * rate));
  const join = (...parts: Float32Array[]) => {
    const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) (out.set(p, at), (at += p.length));
    return out;
  };

  it("cuts the quiet around speech but keeps a pad, and ignores a lone click", () => {
    const click = join(quiet(0.5), Float32Array.from({ length: 12 }, () => 0.9), quiet(0.5));
    const data = join(click, tone(1), quiet(0.7));
    const [a, b] = trimBounds(data, rate);
    const secs = (b - a) / rate;
    expect(a / rate).toBeGreaterThan(0.9);
    expect(secs).toBeGreaterThan(1.0);
    expect(secs).toBeLessThan(1.25);
    // Room noise only: nothing to cut towards, the take is kept whole.
    expect(trimBounds(quiet(1), rate)).toEqual([0, rate]);
  });

  it("makes each scene as long as its take, but never shorter than its moves need", () => {
    const { project } = buildQuickProject(defaultQuickOptions("italian"));
    const tl = compile(project);
    const move = project.scenes.findIndex((s) => s.moves);
    const idea = project.scenes.findIndex((s, i) => i > move && !s.moves && s.label);
    const long = project.scenes[idea];
    const fitted = applyTakes(project, tl, { [project.scenes[move].id]: 0.3, [long.id]: 9 });
    const tl2 = compile(fitted);
    // A long take stretches its scene past the reading estimate; a tiny take does not rush the moves.
    expect(tl2.scenes[idea].dur).toBeCloseTo(VOICE_LEAD + 9 + VOICE_TAIL, 1);
    expect(tl2.scenes[move].dur).toBeCloseTo(tl.scenes[move].minDur, 1);
    // Scenes without a take are untouched.
    expect(fitted.scenes[0].duration).toBe(project.scenes[0].duration);
  });

  it("lays every take on the voice track right after its scene's moves, never across the next scene", () => {
    const { project } = buildQuickProject(defaultQuickOptions("italian"));
    const secs: Record<string, number> = {};
    const takes: Record<string, { data: Float32Array; rate: number }> = {};
    for (const l of promptLines(project)) {
      const len = 1 + (l.heading.length % 3) * 0.7;
      secs[l.sceneId] = len;
      takes[l.sceneId] = { data: tone(len), rate };
    }
    const fitted = applyTakes(project, compile(project), secs);
    const tl = compile(fitted);
    const track = voiceTrack(tl, fitted, takes, rate);
    expect(track.length).toBe(Math.ceil(tl.total * rate));
    fitted.scenes.forEach((s, i) => {
      const at = Math.round((tl.scenes[i].start + VOICE_LEAD) * rate);
      const end = Math.round((tl.scenes[i].start + tl.scenes[i].dur) * rate);
      const take = takes[s.id];
      if (!take) return;
      // Sound starts inside the scene and the whole take ends before the scene does.
      const first = track.findIndex((v, k) => k >= Math.round(tl.scenes[i].start * rate) && Math.abs(v) > 0.01);
      expect(first).toBeGreaterThanOrEqual(at - 2);
      expect(at + take.data.length).toBeLessThanOrEqual(end + 1);
    });
  });

  it("resamples takes of another rate and clips what runs past the end", () => {
    const out = placeTakes([{ data: tone(1), rate: 4000, at: 0.5 }], 1, rate);
    expect(out.length).toBe(rate);
    expect(Math.abs(out[Math.round(0.9 * rate)])).toBeGreaterThan(0);
    expect(out[Math.round(0.2 * rate)]).toBe(0);
  });

  it("writes a WAV file every browser plays", async () => {
    const blob = encodeWav(tone(0.5), rate);
    const head = new DataView(await blob.arrayBuffer());
    expect(String.fromCharCode(head.getUint8(0), head.getUint8(1), head.getUint8(2), head.getUint8(3))).toBe("RIFF");
    expect(head.getUint32(24, true)).toBe(rate);
    expect(blob.size).toBe(44 + Math.round(0.5 * rate) * 2);
  });
});
