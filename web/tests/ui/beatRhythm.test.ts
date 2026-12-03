// Phonk and moves on the beat: the analysis reads half-time phonk at its counted tempo, finds the one, the drop after the
// breath and the hard beats; edits land every piece exactly on a beat with a flight that follows the song's tempo.
import { describe, expect, it } from "vitest";

import { analyzeBeats, nudgeGrid, retime, type BeatMap } from "../../src/ui/studio/beatDetect";
import { fitToSong } from "../../src/ui/studio/beatFit";
import { autoFlight, gridOf, nextStrong } from "../../src/ui/studio/beatGrid";
import { normalizeProject, reelTemplate, scene, START_FEN, type StudioProject, type StudioVideo } from "../../src/ui/studio/model";
import { moveCuts } from "../../src/ui/studio/reelRig";
import { compile, reelPlan } from "../../src/ui/studio/timeline";
import { phonkTrack } from "./phonkTrack";

const RATE = 22050;

describe("phonk analysis", () => {
  it.each([
    [140, 0.3],
    [150, 0.12],
    [160, 0.05],
    [132, 0.5],
  ])("reads half-time phonk at %d BPM on the kick, with the one and the drop after the breath", (bpm, offset) => {
    const map = analyzeBeats(phonkTrack({ bpm, offset, drop: 48, after: 40, rate: RATE }), RATE);
    // Not half of it: the counted tempo, so cutting on every second beat still gives the half-time feel.
    expect(Math.abs(map.bpm - bpm)).toBeLessThan(0.5);
    const beat = 60 / bpm;
    const d = (((map.first - offset) % beat) + beat) % beat;
    expect(Math.min(d, beat - d)).toBeLessThan(0.015);
    // Song beat 0 (the kick on the one) sits at grid beat k; the bar starts there and the drop is 48 beats later.
    const k = Math.round((offset - map.first) / beat);
    expect(map.bar).toBe(((k % 4) + 4) % 4);
    expect(map.drops[0]).toBe(48 + k);
    // Kick (beat 0 of a bar) and clap (beat 2) hit hard, the beats between them carry only cowbell and 808.
    const bar = 48 + k;
    expect(map.accent![bar]).toBeGreaterThan(0.8);
    expect(map.accent![bar + 2]).toBeGreaterThan(0.25);
    expect(map.accent![bar + 3]).toBeLessThan(0.2);
    // The 808 comes in on the drop.
    expect(map.bass![bar + 4]).toBeGreaterThan(map.bass![bar - 8] + 0.2);
    expect(map.v).toBe(2);
  });

  it("keeps the per-beat lists in step when the tempo is fixed by hand, and nudges the grid by milliseconds", () => {
    const map = analyzeBeats(phonkTrack({ bpm: 140, offset: 0.3, drop: 32, after: 24, rate: RATE }), RATE);
    const half = retime(map, 0.5);
    expect(half.accent!.length).toBe(half.energy.length);
    expect(half.bass!.length).toBe(half.energy.length);
    const later = nudgeGrid(map, 20);
    expect(later.first).toBeCloseTo(map.first + 0.02, 3);
    expect(later.nudge).toBe(20);
    // Moving the first beat before the song's start counts the beats from the next one: same beats in seconds.
    const early = nudgeGrid({ ...map, first: 0.01 }, -30);
    expect(early.first).toBeCloseTo(0.01 - 0.03 + 60 / map.bpm, 3);
    expect(early.energy.length).toBe(map.energy.length - 1);
    expect(early.bar).toBe((map.bar + 3) % 4);
    expect(early.drops[0]).toBe(map.drops[0] - 1);
  });
});

/** A made-up analysis at 120 BPM from 0.1 s: the bar on beat 0, soft beats on 1 and 3, a drop on beat 32. */
const song = (over: Partial<BeatMap> = {}): BeatMap => ({
  bpm: 120,
  first: 0.1,
  bar: 0,
  energy: Array.from({ length: 200 }, (_, i) => (i < 32 ? 0.3 : 0.95)),
  accent: Array.from({ length: 200 }, (_, i) => (i % 2 ? 0.1 : 1)),
  drops: [32],
  duration: 100.1,
  confidence: 0.9,
  ...over,
});

const edit = (): StudioProject => ({
  ...reelTemplate(),
  startFen: START_FEN,
  scenes: [
    scene({ moves: "1. e4 e5 2. Nf3 d6 3. Bc4 Bg4 4. Nc3 g6", duration: 2.5 }),
    scene({ moves: "5. Nxe5", duration: 1.2, badge: "brilliant", effects: ["hitstop"] }),
    scene({ moves: "5... Bxd1", duration: 1 }),
    scene({ moves: "6. Bxf7+ Ke7 7. Nd5#", duration: 2, effects: ["mate"] }),
    scene({ card: "outro", title: "Follow for more", duration: 1.3 }),
  ],
});

const onSong = (video: Partial<StudioVideo>, map = song()): StudioProject => {
  const p = edit();
  return { ...p, video: { ...p.video, music: "file", beatMap: map, beatSync: true, musicStart: 0.1, beatEvery: 1, beatMoves: true, movePerBeat: false, ...video } };
};

const near = (t: number, step: number) => Math.abs(t / step - Math.round(t / step)) < 1e-6;

describe("moves on the beat", () => {
  it("lands every piece exactly on a beat, flying as many beats as asked", () => {
    const tl = compile(onSong({ moveFlight: 0.5, beatMoves: true }));
    for (const c of tl.scenes) {
      for (const st of c.steps) {
        expect(near(c.start + st.t1, 0.5)).toBe(true);
        const hero = c.scene.badge === "brilliant" && st === c.steps[c.steps.length - 1];
        // Half a beat at 120 BPM; the showcase move flies twice as long and still lands on its beat.
        expect(st.t1 - st.t0).toBeCloseTo(hero ? 0.5 : 0.25, 6);
        // The camera cuts in at take-off and out after the landing, both on the half-beat grid.
        expect(st.cutIn!).toBeLessThanOrEqual(st.t0 + 1e-6);
        expect(st.cutOut!).toBeGreaterThan(st.t1);
        expect(near(c.start + st.cutIn!, 0.25)).toBe(true);
        expect(near(c.start + st.cutOut!, 0.25)).toBe(true);
      }
    }
    // The landing tocks are on the beat.
    for (const snd of tl.sounds.filter((x) => x.kind === "move" || x.kind === "capture" || x.kind === "check")) expect(near(snd.t, 0.5)).toBe(true);
  });

  it("speeds the flight up with a faster song and lets pieces land only on the beats asked for", () => {
    const slow = compile(onSong({ moveFlight: 1 }, song({ bpm: 80, first: 0 })));
    const fast = compile(onSong({ moveFlight: 1 }, song({ bpm: 160, first: 0 })));
    const fl = (tl: ReturnType<typeof compile>) => tl.scenes[2].steps[0].t1 - tl.scenes[2].steps[0].t0;
    expect(fl(slow)).toBeCloseTo(0.75, 6);
    expect(fl(fast)).toBeCloseTo(0.375, 6);
    // Every second beat (from the bar): pieces land on even beats only.
    const tl = compile(onSong({ moveEvery: 2, moveFlight: 0.5, musicStart: 0 }, song({ first: 0, accent: undefined })));
    for (const c of tl.scenes) for (const st of c.steps) expect(c.start + st.t1).toSatisfy((t: number) => near(t, 1));
    // Auto flight: a whole beat at a phonk tempo, half a beat in a slow song.
    expect(autoFlight(60 / 140, 0.85 / 2.4)).toBe(1);
    expect(autoFlight(60 / 70, 0.85 / 2.4)).toBe(0.5);
  });

  it("waits for the hard beat instead of cutting on a soft one", () => {
    const g = gridOf(onSong({}).video)!;
    // Video beat 1 (0.5 s) is soft, beat 2 (1 s) hard.
    expect(nextStrong(g, 0.4)).toBeCloseTo(1, 6);
    // A hard beat stays where it is, and the wait is never longer than allowed.
    expect(nextStrong(g, 0.9)).toBeCloseTo(1, 6);
    expect(nextStrong(g, 0.4, 1, 0.2)).toBeCloseTo(0.5, 6);
    // Without accents (an old analysis) the next beat is taken.
    expect(nextStrong({ ...g, accent: null }, 0.4)).toBeCloseTo(0.5, 6);
    // Landings of a rhythm edit prefer the hard beats: the move after a soft beat waits for the next one.
    const lands = compile(onSong({})).scenes.flatMap((c) => c.steps.map((st) => c.start + st.t1));
    for (const t of lands) expect(near(t, 1)).toBe(true);
  });

  it("hands the cuts to the reel camera and puts the key move on the drop", () => {
    const p = onSong({ moveFlight: 1 });
    const plan = reelPlan(compile(p));
    const cuts = moveCuts(plan.shots[2]);
    expect(cuts[0].tin).toBeCloseTo(plan.scenes[2].steps[0].cutIn!, 6);
    const r = fitToSong(edit(), song());
    const tl = compile(r.project);
    expect(r.project.video.beatMoves).toBe(true);
    expect(tl.scenes[1].start + tl.scenes[1].fxAt).toBeCloseTo(tl.grid!.drops[0], 6);
  });

  it("one move on every beat: pieces land back to back and scenes are as long as their moves need", () => {
    // 140 BPM, bars from 0, every beat hits (no accents): the strict mode must not skip soft beats.
    const map = song({ bpm: 140, first: 0, accent: Array.from({ length: 200 }, (_, i) => (i % 2 ? 0.1 : 1)) });
    const tl = compile(onSong({ movePerBeat: true, musicStart: 0, moveFlight: 2 }, map));
    const beat = 60 / 140;
    const lands: number[] = [];
    for (const c of tl.scenes) for (const st of c.steps) lands.push(c.start + st.t1);
    expect(lands.length).toBe(13);
    // Every landing is on a beat and consecutive landings are exactly one beat apart (within one scene and across scenes without effects).
    for (const t of lands) expect(near(t, beat)).toBe(true);
    const first = tl.scenes[0];
    for (let i = 1; i < first.steps.length; i++) expect(first.steps[i].t1 - first.steps[i - 1].t1).toBeCloseTo(beat, 6);
    // A flight longer than a beat is cut to a beat; scene 2 ("5... Bxd1", no effects) is exactly one beat long.
    expect(first.steps[0].t1 - first.steps[0].t0).toBeCloseTo(beat, 6);
    expect(tl.scenes[2].dur).toBeCloseTo(beat, 6);
    // The scene's set duration is ignored (auto length), so a long set value changes nothing.
    const p = onSong({ movePerBeat: true, musicStart: 0 }, map);
    const longer = compile({ ...p, scenes: p.scenes.map((s, i) => (i === 2 ? { ...s, duration: 9 } : s)) });
    expect(longer.scenes[2].dur).toBeCloseTo(beat, 6);
    // Strict mode survives saving and the old default is on.
    expect(normalizeProject(JSON.parse(JSON.stringify(p)))!.video.movePerBeat).toBe(true);
    expect(normalizeProject({ ...JSON.parse(JSON.stringify(p)), video: { ...p.video, movePerBeat: undefined } })!.video.movePerBeat).toBe(true);
  });

  it("scene length set by hand ends on the next beat without waiting for a harder one", () => {
    const g = song({ first: 0 });
    const a = compile(onSong({ musicStart: 0 }, g));
    // Scene 2 (set to 1 s = 2 beats at 120 BPM) ends on beat 2, not pushed to a hard beat.
    const p = onSong({ musicStart: 0 }, g);
    const t = compile({ ...p, scenes: p.scenes.map((s, i) => (i === 2 ? { ...s, duration: 1.5 } : s)) });
    expect(t.scenes[2].dur).toBeGreaterThanOrEqual(1.5 - 1e-6);
    expect(near(t.scenes[2].dur, 0.5)).toBe(true);
    expect(a.scenes[2].dur).toBeGreaterThan(0);
  });

  it("keeps the settings and the richer analysis through saving", () => {
    const p = onSong({ moveFlight: 0.25, moveEvery: 4 }, { ...song(), bass: Array(200).fill(0.5), nudge: -20, v: 2 });
    const back = normalizeProject(JSON.parse(JSON.stringify(p)))!;
    expect(back.video.moveFlight).toBe(0.25);
    expect(back.video.moveEvery).toBe(4);
    expect(back.video.beatMap).toEqual(p.video.beatMap);
    const odd = normalizeProject({ ...JSON.parse(JSON.stringify(p)), video: { ...p.video, moveFlight: 3, beatMoves: "yes", beatMap: { ...p.video.beatMap, accent: [1, 2] } } })!;
    expect(odd.video.moveFlight).toBe(0);
    expect(odd.video.beatMoves).toBe(true);
    expect(odd.video.beatMap!.accent).toBeUndefined();
  });
});
