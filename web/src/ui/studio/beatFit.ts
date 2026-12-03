// One click from an uploaded song to an edit that moves with it: switch on beat
// sync, find the edit's key moment, give it the drop's punch and pick the second
// of the song at which the video starts so that the key move lands on the drop.
// Pure and tested (tests/ui/beatSync.test.ts).
import type { BeatMap } from "./beatDetect";
import type { Effect, Scene, StudioProject } from "./model";
import { compile, type CompiledScene, type Timeline } from "./timeline";

/** How much a scene looks like the edit's key moment. */
function keyScore(c: CompiledScene): number {
  if (!c.steps.length) return 0;
  const s = c.scene;
  let k = 0;
  if (c.hit !== null) k += 4;
  if (s.effects.includes("invert")) k += 3;
  if (c.mate && !c.mateCarried) k += 3;
  if (s.badge === "brilliant" || s.badge === "blunder" || s.badge === "great") k += 2;
  if (s.stamp.trim()) k += 1;
  return k;
}

/** The scene with the edit's key move (impact, mate, brilliant or blunder), else the last scene with a move; null without moves. */
export function keySceneOf(timeline: Timeline): number | null {
  let best: number | null = null;
  let score = 0;
  timeline.scenes.forEach((c, i) => {
    const k = keyScore(c);
    if (k > score) {
      score = k;
      best = i;
    }
  });
  if (best !== null) return best;
  for (let i = timeline.scenes.length - 1; i >= 0; i--) if (timeline.scenes[i].steps.length) return i;
  return null;
}

/** Video second of a scene's impact: when its last move lands. */
const impactOf = (c: CompiledScene) => c.start + c.fxAt;

export interface SongFit {
  project: StudioProject;
  /** Scene whose move lands on the drop (or on the loudest part), null when the edit has no move. */
  keyScene: number | null;
  /** The key move falls on one of the song's drops. */
  onDrop: boolean;
  /** The song is over before the video ends. */
  songShort: boolean;
}

const withEffects = (s: Scene, add: Effect[]): Scene => {
  const effects = [...s.effects];
  for (const e of add) if (!effects.includes(e)) effects.push(e);
  return effects.length === s.effects.length ? s : { ...s, effects };
};

/** Song beat at which the video should start so that video beat m falls on a drop; the earliest drop that still covers the video wins. */
function startBeat(map: BeatMap, m: number, beatsLong: number): { j: number; onDrop: boolean } {
  const period = 60 / map.bpm;
  const covers = (j: number) => map.first + (j + beatsLong) * period <= map.duration + 0.05;
  const drops = map.drops.filter((d) => d - m >= 0);
  const good = drops.find((d) => covers(d - m));
  if (good !== undefined) return { j: good - m, onDrop: true };
  if (drops.length) return { j: drops[0] - m, onDrop: true };
  // No drop to use: start on a bar where the video's beats are loudest on average and the song still covers the video.
  let best = { j: 0, score: -1 };
  for (let j = 0; j < map.energy.length; j++) {
    if ((((j - map.bar) % 4) + 4) % 4 !== 0 && j !== 0) continue;
    const span = map.energy.slice(j, j + beatsLong);
    if (!span.length) break;
    const score = span.reduce((a, b) => a + b, 0) / Math.max(beatsLong, 1) + (covers(j) ? 1 : 0);
    if (score > best.score + 1e-9) best = { j, score };
  }
  return { j: best.j, onDrop: false };
}

/**
 * Lays the edit onto the song: beat sync on, the key move gets the drop's flash and shake (and the scene before it a riser
 * when the song builds up to it), and the song starts where its drop meets the key move.
 */
export function fitToSong(project: StudioProject, map: BeatMap): SongFit {
  const period = 60 / map.bpm;
  const synced = (p: StudioProject, start: number): StudioProject => ({ ...p, video: { ...p.video, music: "file", beatMap: map, beatSync: true, musicStart: Math.round(start * 1000) / 1000 } });
  let p = synced(project, map.first);
  let tl = compile(p);
  const key = keySceneOf(tl);
  if (key === null) return { project: p, keyScene: null, onDrop: false, songShort: tl.grid ? tl.grid.songEnd < tl.total - 0.05 : false };
  // The drop's punch on the key move.
  const scenes = p.scenes.map((s, i) => (i === key ? withEffects(s, ["flash", "shake"]) : s));
  p = { ...p, scenes };
  tl = compile(p);
  // Video beat of the impact while beat 0 of the song opens the video.
  const beatOf = (t: Timeline) => Math.round((impactOf(t.scenes[key]) - (t.grid?.offset ?? 0)) / period);
  let m = beatOf(tl);
  let pick = startBeat(map, m, Math.ceil(tl.total / period));
  // A build-up before the drop: the scene before the key move pushes in towards it.
  if (pick.onDrop && key > 0 && tl.scenes[key - 1].steps.length) {
    const d = pick.j + m;
    const before = map.energy.slice(Math.max(0, d - 8), d);
    const quiet = before.length > 0 && before.reduce((a, b) => a + b, 0) / before.length < (map.energy[d] ?? 1) - 0.15;
    if (quiet) {
      p = { ...p, scenes: p.scenes.map((s, i) => (i === key - 1 ? withEffects(s, ["riser"]) : s)) };
      tl = compile(p);
      m = beatOf(tl);
      pick = startBeat(map, m, Math.ceil(tl.total / period));
    }
  }
  // Cutting only every second beat or on bars depends on where the song starts: settle in a few rounds.
  for (let round = 0; round < 3; round++) {
    p = synced(p, map.first + pick.j * period);
    tl = compile(p);
    const now = beatOf(tl) - pick.j;
    if (now === m) break;
    m = now;
    pick = startBeat(map, m, Math.ceil(tl.total / period));
  }
  return { project: p, keyScene: key, onDrop: pick.onDrop, songShort: tl.grid ? tl.grid.songEnd < tl.total - 0.05 : false };
}
