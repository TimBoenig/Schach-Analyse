// Beat sync: the song analysis finds tempo, beats, bar and drops of made-up tracks,
// and edits cut, move and pulse on that grid.
import { describe, expect, it } from "vitest";

import { analyzeBeats, retime, type BeatMap } from "../../src/ui/studio/beatDetect";
import { fitToSong, keySceneOf } from "../../src/ui/studio/beatFit";
import { gridOf, nextOn, pulseAt } from "../../src/ui/studio/beatGrid";
import { normalizeProject, reelTemplate, scene, START_FEN, type StudioProject } from "../../src/ui/studio/model";
import { compile, cuesOf } from "../../src/ui/studio/timeline";

const RATE = 22050;

/** A made-up song: kick on every beat, hat on the off-beats, a snare on 2 and 4; quiet before `dropBeat`, loud after. */
function track(o: { bpm: number; seconds: number; offset?: number; dropBeat?: number; quiet?: number; seed?: number }): Float32Array {
  const out = new Float32Array(Math.round(o.seconds * RATE));
  const beat = 60 / o.bpm;
  let seed = o.seed ?? 3;
  const noise = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed / 2147483647) * 2 - 1;
  };
  for (let i = 0; ; i++) {
    const t0 = (o.offset ?? 0) + i * beat;
    if (t0 >= o.seconds) break;
    const loud = o.dropBeat === undefined || i >= o.dropBeat ? 1 : (o.quiet ?? 0.15);
    const s0 = Math.round(t0 * RATE);
    // Kick: a falling sine, heavier on the one.
    const kick = (i % 4 === 0 ? 1 : 0.7) * loud;
    for (let k = 0; k < RATE * 0.15 && s0 + k < out.length; k++) {
      const tt = k / RATE;
      out[s0 + k] += kick * Math.sin(2 * Math.PI * (55 + 90 * Math.exp(-tt * 30)) * tt) * Math.exp(-tt * 18);
    }
    // Snare on 2 and 4 (noise burst), hat between the beats.
    if (i % 2 === 1) for (let k = 0; k < RATE * 0.08 && s0 + k < out.length; k++) out[s0 + k] += 0.35 * loud * noise() * Math.exp((-k / RATE) * 40);
    const h0 = Math.round((t0 + beat / 2) * RATE);
    for (let k = 0; k < RATE * 0.03 && h0 + k < out.length; k++) out[h0 + k] += 0.12 * loud * noise() * Math.exp((-k / RATE) * 120);
    // A held bass under the loud part, so the drop is louder in the whole beat, not only at the hit.
    if (loud === 1) for (let k = 0; k < beat * RATE && s0 + k < out.length; k++) out[s0 + k] += 0.12 * Math.sin((2 * Math.PI * 55 * k) / RATE);
  }
  return out;
}

describe("analyzeBeats", () => {
  it.each([
    [128, 0.21],
    [90, 0.5],
    [145, 0.05],
    [100, 1.3],
  ])("finds %d BPM and the beat grid", (bpm, offset) => {
    const start = performance.now();
    const map = analyzeBeats(track({ bpm, seconds: 40, offset }), RATE);
    const took = performance.now() - start;
    expect(Math.abs(map.bpm - bpm)).toBeLessThan(0.6);
    const beat = 60 / bpm;
    // The grid's first beat is the offset (or a whole beat before it) within 15 ms.
    const d = (((map.first - offset) % beat) + beat) % beat;
    expect(Math.min(d, beat - d)).toBeLessThan(0.015);
    // Still on the beat after half a minute.
    const late = map.first + Math.round((30 - map.first) / beat) * (60 / map.bpm);
    const dl = (((late - offset) % beat) + beat) % beat;
    expect(Math.min(dl, beat - dl)).toBeLessThan(0.03);
    expect(took).toBeLessThan(1500);
    expect(map.confidence).toBeGreaterThan(0.3);
  });

  it("finds the bar and the drop where a quiet intro kicks in", () => {
    const bpm = 140;
    const map = analyzeBeats(track({ bpm, seconds: 45, offset: 0.3, dropBeat: 32 }), RATE);
    expect(Math.abs(map.bpm - bpm)).toBeLessThan(0.6);
    // The kick on the one is beat 0 of the made-up track; the grid starts at that beat.
    expect(map.bar).toBe(0);
    expect(map.drops[0]).toBe(32);
    expect(map.energy[10]).toBeLessThan(0.6);
    expect(map.energy[40]).toBeGreaterThan(0.85);
  });

  it("reads a song at double or half tempo on request, keeping the bar in place", () => {
    const map: BeatMap = { bpm: 70, first: 0.2, bar: 1, energy: Array.from({ length: 40 }, (_, i) => (i < 16 ? 0.2 : 1)), drops: [17], duration: 40, confidence: 0.8 };
    const fast = retime(map, 2);
    expect(fast.bpm).toBe(140);
    expect(fast.energy.length).toBe(80);
    // Old beat 1 (the bar start) is new beat 2.
    expect(fast.bar).toBe(2);
    expect(fast.drops[0]).toBe(34);
    const back = retime(fast, 0.5);
    expect(back.bpm).toBe(70);
    expect(back.bar).toBe(1);
  });
});

/** A made-up analysis: 120 BPM from 0.1 s, bar on beat 0, quiet for 32 beats, then a drop. */
const song = (over: Partial<BeatMap> = {}): BeatMap => ({ bpm: 120, first: 0.1, bar: 0, energy: Array.from({ length: 200 }, (_, i) => (i < 32 ? 0.3 : 0.95)), drops: [32], duration: 100.1, confidence: 0.9, ...over });

/** Légal's trap cut as an edit: build-up, the sacrifice with hit-stop, the forced reply, mate, outro. */
const edit = (): StudioProject => ({
  ...reelTemplate(),
  startFen: START_FEN,
  scenes: [
    scene({ moves: "1. e4 e5 2. Nf3 d6 3. Bc4 Bg4 4. Nc3 g6", duration: 2.5, text: "Black pins the knight and feels safe" }),
    scene({ moves: "5. Nxe5", duration: 1.2, badge: "brilliant", effects: ["hitstop"], text: "White just gives the queen away" }),
    scene({ moves: "5... Bxd1", duration: 1, text: "Black takes it" }),
    scene({ moves: "6. Bxf7+ Ke7 7. Nd5#", duration: 2, effects: ["mate"], cameras: ["close", "side"] }),
    scene({ card: "outro", title: "Follow for more", duration: 1.3 }),
  ],
});

const onGrid = (t: number, offset: number, step: number) => {
  const k = (t - offset) / step;
  return Math.abs(k - Math.round(k)) < 1e-6;
};

describe("beat-synced timeline", () => {
  const synced = (every: 1 | 2 | 4 = 1, start = 0.1, beatMoves = false): StudioProject => {
    const p = edit();
    return { ...p, video: { ...p.video, music: "file", beatMap: song(), beatSync: true, musicStart: start, beatEvery: every, beatMoves } };
  };

  it("cuts, lands every move and ends on the song's beats", () => {
    const tl = compile(synced());
    expect(tl.grid?.offset).toBeCloseTo(0, 9);
    for (const c of tl.scenes) {
      expect(onGrid(c.start, 0, 0.5)).toBe(true);
      // Each piece knocks down on a beat.
      for (const st of c.steps) expect(onGrid(c.start + st.t1, 0, 0.5)).toBe(true);
    }
    // The last scene stops on the one of a bar.
    expect(onGrid(tl.total, 0, 2)).toBe(true);
    // The tocks are on the beat too.
    for (const snd of tl.sounds.filter((x) => x.kind === "move" || x.kind === "capture" || x.kind === "check")) expect(onGrid(snd.t, 0, 0.5)).toBe(true);
    // The camera angles of the mate scene hold whole or half beats.
    const mate = tl.scenes[3];
    expect(onGrid(mate.cutIv, 0, 0.25)).toBe(true);
  });

  it("cuts only on bars when asked and follows a song that starts later", () => {
    const tl = compile(synced(4, 0.1 + 0.5 * 3));
    // The video starts on song beat 3, so bars begin at video beats 1, 5, 9 …: 0.5 s, 2.5 s, 4.5 s.
    for (const c of tl.scenes.slice(1)) expect(onGrid(c.start, 0.5, 2)).toBe(true);
    expect(nextOn(tl.grid!, 0.6, 4)).toBeCloseTo(2.5, 9);
  });

  it("is off without an own song or without the switch", () => {
    const p = synced();
    expect(gridOf({ ...p.video, music: "generated" })).toBeNull();
    expect(gridOf({ ...p.video, beatSync: false })).toBeNull();
    expect(compile({ ...p, video: { ...p.video, beatSync: false } }).grid).toBeUndefined();
  });

  it("lets effects hit as hard as the song is loud and changes subtitles on the beat", () => {
    const loud = compile(synced(1, 0.1 + 0.5 * 40));
    const quiet = compile(synced(1, 0.1));
    expect(quiet.scenes[1].scene.power.hitstop).toBeCloseTo(0.71, 2);
    expect(loud.scenes[1].scene.power.hitstop).toBe(1);
    const cues = cuesOf(quiet, synced());
    expect(cues.length).toBeGreaterThan(1);
    for (const c of cues) expect(onGrid(c.start, 0, 0.5) || Math.abs(c.start - Math.round(c.start * 2) / 2) > 0.2).toBe(true);
  });

  it("kicks the picture on the beat, harder on the one and hardest on the drop", () => {
    const g = compile(synced(1, 0.1 + 0.5 * 28)).grid!;
    const off = pulseAt(g, 0.5 + 0.01)!;
    const one = pulseAt(g, 0 + 0.01)!;
    const drop = pulseAt(g, 2 + 0.01)!;
    expect(off.down).toBe(false);
    expect(one.down).toBe(true);
    expect(drop.drop).toBe(true);
    expect(one.strength).toBeGreaterThan(off.strength);
    expect(drop.strength).toBeGreaterThan(one.strength);
    expect(pulseAt({ ...g, pulse: 0 }, 0.01)).toBeNull();
  });
});

describe("fitToSong", () => {
  it("puts the key move on the drop and gives it the drop's punch", () => {
    const r = fitToSong(edit(), song());
    const tl = compile(r.project);
    expect(r.keyScene).toBe(1);
    expect(r.onDrop).toBe(true);
    expect(r.songShort).toBe(false);
    const key = tl.scenes[1];
    // The sacrifice lands exactly on the song's drop.
    expect(key.start + key.fxAt).toBeCloseTo(tl.grid!.drops[0], 6);
    expect(r.project.scenes[1].effects).toEqual(expect.arrayContaining(["hitstop", "flash", "shake"]));
    // The quiet part before the drop builds up into it.
    expect(r.project.scenes[0].effects).toContain("riser");
    expect(r.project.video.musicStart).toBeGreaterThan(0.1);
    expect(keySceneOf(tl)).toBe(1);
  });

  it("starts on the loudest bar when the song has no drop the edit can reach", () => {
    const r = fitToSong(edit(), song({ drops: [], energy: Array.from({ length: 200 }, (_, i) => (i >= 64 && i < 120 ? 1 : 0.4)) }));
    expect(r.onDrop).toBe(false);
    expect(r.project.video.musicStart).toBeCloseTo(0.1 + 64 * 0.5, 6);
  });

  it("keeps the beat map through saving and drops a broken one", () => {
    const r = fitToSong(edit(), song());
    const back = normalizeProject(JSON.parse(JSON.stringify(r.project)));
    expect(back?.video.beatMap).toEqual(r.project.video.beatMap);
    expect(back?.video.musicStart).toBe(r.project.video.musicStart);
    expect(back?.video.beatSync).toBe(true);
    const broken = normalizeProject({ ...JSON.parse(JSON.stringify(r.project)), video: { ...r.project.video, beatMap: { bpm: "fast", energy: 3 } } });
    expect(broken?.video.beatMap).toBeNull();
  });
});
