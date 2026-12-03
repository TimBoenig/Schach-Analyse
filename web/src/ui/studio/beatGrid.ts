// The song's beat grid in seconds of the video: where the cuts, the landing
// moves, the camera angles, the subtitles and the picture kicks go when the
// edit follows an own song. Built from the stored analysis (beatDetect.ts) and
// the second of the song at which the video starts. Pure and tested.
import type { BeatMap } from "./beatDetect";
import type { StudioVideo } from "./model";

/** How often a beat-synced edit may cut: on every beat, every second beat or only on the first beat of a bar. */
export type BeatEvery = 1 | 2 | 4;
export const BEAT_EVERY: BeatEvery[] = [1, 2, 4];
/** How long a piece flies in beats when moves land on the beat; 0 = picked from the song's tempo (autoFlight). */
export const MOVE_FLIGHTS = [0, 0.25, 0.5, 1, 2] as const;
export type MoveFlight = (typeof MOVE_FLIGHTS)[number];

/** Landing moves on the beat: how long a piece flies (beats, 0 = auto) and on which beats it may land. */
export interface BeatMoves {
  flight: MoveFlight;
  every: BeatEvery;
  /** One move on every single beat: each piece lands on the beat after the last one, scenes are as long as their moves need. */
  perBeat: boolean;
}

export interface BeatGrid {
  /** Seconds per beat. */
  period: number;
  /** Video second of the song's beat 0 (negative when the video starts later in the song). */
  offset: number;
  /** Which beat of the song (0..3 in every four) starts a bar. */
  bar: number;
  energy: number[];
  /** Video seconds of the song's drops. */
  drops: number[];
  every: BeatEvery;
  /** Video second at which the song is over. */
  songEnd: number;
  /** Strength of the picture kick on the beat, 0 = off. */
  pulse: number;
  /** Effect strengths follow the loudness of the song. */
  follow: boolean;
  /** How hard every beat of the song hits (0..1), null for maps without it: cuts and landings prefer the hard beats. */
  accent: number[] | null;
  /** Moves take off and land in the song's rhythm (their flight follows the tempo), null = they only land on a beat. */
  moves: BeatMoves | null;
}

/** The grid of a project's video, or null when the edit does not follow an own song. */
export function gridOf(v: Pick<StudioVideo, "music" | "beatSync" | "beatMap" | "musicStart" | "beatEvery" | "beatPulse" | "beatEnergy" | "beatMoves" | "moveFlight" | "moveEvery" | "movePerBeat">): BeatGrid | null {
  const m = v.beatMap;
  if (v.music !== "file" || !v.beatSync || !m || !(m.bpm > 0)) return null;
  const period = 60 / m.bpm;
  const offset = m.first - v.musicStart;
  return {
    period,
    offset,
    bar: m.bar,
    energy: m.energy,
    drops: m.drops.map((i) => offset + i * period),
    every: v.beatEvery,
    songEnd: m.duration - v.musicStart,
    pulse: v.beatPulse,
    follow: v.beatEnergy,
    accent: m.accent && m.accent.length === m.energy.length ? m.accent : null,
    moves: v.beatMoves ? { flight: v.moveFlight, every: v.moveEvery, perBeat: v.movePerBeat } : null,
  };
}

const mod = (a: number, n: number) => ((a % n) + n) % n;

/** Whether beat i of the song may carry a cut at this density. */
const allowed = (g: BeatGrid, i: number, every: BeatEvery) => every === 1 || mod(i - g.bar, every) === 0;

/**
 * First grid time at or after video second t: beats that fit `every`, or with `sub` = 2 also the half beats between
 * them (only for every = 1).
 */
export function nextOn(g: BeatGrid, t: number, every: BeatEvery = g.every, sub: 1 | 2 = 1): number {
  const step = every === 1 ? g.period / sub : g.period;
  let k = Math.ceil((t - g.offset) / step - 1e-6);
  for (let n = 0; n < 8; n++, k++) {
    if (every === 1 || allowed(g, k, every)) return g.offset + k * step;
  }
  return g.offset + k * step;
}

/** How hard song beat i hits (1 when the map does not know). */
export const accentOf = (g: BeatGrid, i: number): number => (g.accent ? (g.accent[i] ?? 0) : 1);

/** Beats that hit softer than this are skipped for a harder one right after them (see nextStrong). */
const SOFT = 0.35;
const HARD = 0.6;

/**
 * Like nextOn, but the ideal moment: when the beat found there hits soft (a held 808, a cowbell between the drums) and the
 * next allowed beat hits hard (kick, snare, clap, a drop, the one of a bar), the cut or landing waits for that one, as an
 * editor would. It waits at most `maxWait` seconds longer, so a scene never drags.
 */
export function nextStrong(g: BeatGrid, t: number, every: BeatEvery = g.every, maxWait = 0.5): number {
  const a = nextOn(g, t, every);
  if (!g.accent) return a;
  const i = Math.round((a - g.offset) / g.period);
  if (accentOf(g, i) >= SOFT || dropNear(g, a) !== null) return a;
  const b = nextOn(g, a + g.period * 0.5, every);
  if (b - a > maxWait + 1e-6) return a;
  const j = Math.round((b - g.offset) / g.period);
  return accentOf(g, j) >= HARD || dropNear(g, b) !== null || mod(j - g.bar, 4) === 0 ? b : a;
}

/**
 * Flight of a piece in beats when moves land on the beat and the creator left it on auto: close to the studio's own move
 * speed, so a fast edit on a phonk song (140 BPM, 0.43 s a beat) flies a whole beat and on a slow one (70 BPM) half a beat.
 */
export function autoFlight(period: number, natural: number): number {
  let best = 1;
  for (const f of [0.5, 1, 2]) if (Math.abs(Math.log2((f * period) / natural)) < Math.abs(Math.log2((best * period) / natural)) - 1e-9) best = f;
  return best;
}

/** Index of the beat the second t falls in (fractional part dropped). */
export const beatIndex = (g: BeatGrid, t: number): number => Math.floor((t - g.offset) / g.period + 1e-6);

/** Loudness of the song at video second t (0..1). Before the first or after the last beat: the nearest beat. */
export function energyAt(g: BeatGrid, t: number): number {
  if (!g.energy.length) return 0.7;
  const i = Math.max(0, Math.min(g.energy.length - 1, beatIndex(g, t)));
  return g.energy[i];
}

/** The song's drop that falls within half a beat of t, if any. */
export const dropNear = (g: BeatGrid, t: number): number | null => g.drops.find((d) => Math.abs(d - t) <= g.period / 2 + 1e-6) ?? null;

/** Nearest beat to t when it is closer than `tol` seconds, else t itself (subtitles change on the beat when they nearly do already). */
export function snapToBeat(g: BeatGrid, t: number, tol: number): number {
  const k = Math.round((t - g.offset) / g.period);
  const b = g.offset + k * g.period;
  return Math.abs(b - t) <= tol ? b : t;
}

export interface Pulse {
  /** Seconds since the beat that drives the kick. */
  age: number;
  /** 0..1: how hard this beat kicks (louder parts and the one of a bar kick harder, a drop hardest). */
  strength: number;
  down: boolean;
  drop: boolean;
}

/** The picture kick at video second t: driven by the last beat before t, or null when the song is silent there or the kick is off. */
export function pulseAt(g: BeatGrid, t: number): Pulse | null {
  if (g.pulse <= 0 || t > g.songEnd) return null;
  const i = beatIndex(g, t);
  if (i < 0) return null;
  const at = g.offset + i * g.period;
  const e = g.energy.length ? (g.energy[Math.min(i, g.energy.length - 1)] ?? 0) : 0.7;
  if (e < 0.08) return null;
  const down = mod(i - g.bar, 4) === 0;
  const drop = g.drops.some((d) => Math.abs(d - at) < 1e-3);
  const strength = Math.min(1, g.pulse * (0.3 + 0.7 * e) * (drop ? 1.6 : down ? 1 : 0.6));
  return { age: t - at, strength, down, drop };
}

/** Effect strength factor from the song's loudness at the impact: quiet parts hit softer, loud ones and drops harder. */
export function energyFactor(g: BeatGrid, t: number): number {
  if (dropNear(g, t) !== null) return 1.3;
  return 0.5 + 0.7 * energyAt(g, t);
}

/** Whether the song lasts as long as the video (a song that is over before the video ends loops and loses the beat). */
export const songCovers = (g: BeatGrid, total: number): boolean => g.songEnd >= total - 0.05;

/** The beat map's beats inside the video, for drawing the song under the timeline: video second, loudness and bar start. */
export function beatsIn(map: BeatMap, musicStart: number, total: number): { t: number; e: number; down: boolean; drop: boolean }[] {
  const period = 60 / map.bpm;
  const out: { t: number; e: number; down: boolean; drop: boolean }[] = [];
  for (let i = 0; i < map.energy.length; i++) {
    const t = map.first + i * period - musicStart;
    if (t < -1e-6) continue;
    if (t > total) break;
    out.push({ t, e: map.energy[i], down: mod(i - map.bar, 4) === 0, drop: map.drops.includes(i) });
  }
  return out;
}
