// Listens to an own song (an uploaded MP3) and finds what an edit cuts to: the
// tempo, where every beat falls, which beat starts a bar, how loud each beat is
// and where the drops are (the moment the song kicks in after a quieter part).
// Everything runs in the browser on the decoded samples, no server, no library.
// Pure and tested with made-up click tracks (tests/ui/beatSync.test.ts).

/** What the studio keeps of a song: a steady beat grid plus the loudness of every beat. */
export interface BeatMap {
  /** Tempo in beats per minute. */
  bpm: number;
  /** Second of the first beat in the song; beat i falls at first + i * 60 / bpm. */
  first: number;
  /** Which beat (0..3) of the grid is the first of a bar ("the one"). */
  bar: number;
  /** Loudness of every beat from 0 (silent) to 1 (the song's loud parts), two decimals. */
  energy: number[];
  /** Beats on which a drop lands, earliest first. */
  drops: number[];
  /** Length of the song in seconds. */
  duration: number;
  /** How sure the tempo is, 0..1 (low for songs without a clear beat). */
  confidence: number;
}

/** Envelope rate: one value every 10 ms. */
const ENV_RATE = 100;
/** Edits are cut fastest around this tempo; a song that could be read at half or double speed is read nearest to it. */
const TEMPO_CENTRE = 120;
const MIN_BPM = 60;
const MAX_BPM = 200;

/** One-pole low-pass coefficient for a cut-off frequency. */
const lpCoef = (hz: number, rate: number) => 1 - Math.exp((-2 * Math.PI * hz) / rate);

interface Envelopes {
  /** Onset strength: how suddenly the sound gets louder, summed over three bands. */
  onset: Float32Array;
  /** Onsets of the low band alone (kick drums), for finding the bar. */
  low: Float32Array;
  /** Plain loudness (RMS) per frame. */
  rms: Float32Array;
  /** Frames per second (the sample rate rarely divides into exactly 100). */
  fps: number;
}

/** Splits the song into low, mid and high band and measures, every 10 ms, how much louder each band got. */
function envelopes(pcm: Float32Array, rate: number): Envelopes {
  const hop = Math.max(1, Math.round(rate / ENV_RATE));
  const frames = Math.floor(pcm.length / hop);
  const onset = new Float32Array(frames);
  const low = new Float32Array(frames);
  const rms = new Float32Array(frames);
  const a1 = lpCoef(150, rate);
  const a2 = lpCoef(2500, rate);
  let l1 = 0;
  let l2 = 0;
  let prev = [0, 0, 0];
  for (let f = 0; f < frames; f++) {
    let eLow = 0;
    let eMid = 0;
    let eHigh = 0;
    let eAll = 0;
    const end = (f + 1) * hop;
    for (let i = f * hop; i < end; i++) {
      const x = pcm[i];
      l1 += a1 * (x - l1);
      l2 += a2 * (x - l2);
      const m = l2 - l1;
      const h = x - l2;
      eLow += l1 * l1;
      eMid += m * m;
      eHigh += h * h;
      eAll += x * x;
    }
    // Loudness is heard on a log scale: a quiet hi-hat must count next to a heavy 808.
    const cur = [Math.log1p(1000 * (eLow / hop)), Math.log1p(1000 * (eMid / hop)), Math.log1p(1000 * (eHigh / hop))];
    const dLow = Math.max(0, cur[0] - prev[0]);
    onset[f] = dLow + 0.8 * Math.max(0, cur[1] - prev[1]) + 0.6 * Math.max(0, cur[2] - prev[2]);
    low[f] = dLow;
    rms[f] = Math.sqrt(eAll / hop);
    prev = cur;
  }
  // Take away the local average, so only the hits stand out and a long crescendo does not read as a beat.
  const fps = rate / hop;
  const win = Math.round(fps * 0.4);
  let sum = 0;
  const raw = onset.slice();
  for (let f = 0; f < frames; f++) {
    sum += raw[f];
    if (f >= win) sum -= raw[f - win];
    const mean = sum / Math.min(win, f + 1);
    onset[f] = Math.max(0, raw[f] - mean);
  }
  return { onset, low, rms, fps };
}

/** Value of the envelope between two frames. */
function at(env: Float32Array, x: number): number {
  if (x < 0 || x >= env.length - 1) return 0;
  const i = Math.floor(x);
  const k = x - i;
  return env[i] * (1 - k) + env[i + 1] * k;
}

/** Best phase of a grid with this period (in frames) and how strongly the onsets line up on it. */
function gridFit(env: Float32Array, period: number, from = 0, to = env.length): { phase: number; score: number } {
  let best = { phase: 0, score: -1 };
  const steps = Math.max(8, Math.round(period * 2));
  for (let s = 0; s < steps; s++) {
    const phase = (s / steps) * period;
    let sum = 0;
    let n = 0;
    for (let x = from + phase; x < to - 1; x += period) {
      // A beat may sit a frame early or late (the hop is coarse): take the best of the three.
      sum += Math.max(at(env, x - 1), at(env, x), at(env, x + 1));
      n++;
    }
    const score = n ? sum / n : 0;
    if (score > best.score) best = { phase, score };
  }
  return best;
}

/** How much a reader would expect this tempo (a wide bell around TEMPO_CENTRE on a log scale). */
const prior = (bpm: number) => Math.exp(-0.5 * (Math.log2(bpm / TEMPO_CENTRE) / 0.9) ** 2);

/** Tempo of the onset envelope: autocorrelation for candidates, then a fine search over the grid fit. */
function findTempo(env: Float32Array, fps: number): { bpm: number; confidence: number } {
  // The middle of the song carries the beat best; intros and outros are often free.
  const len = env.length;
  const span = Math.min(len, fps * 90);
  const from = Math.max(0, Math.floor((len - span) / 2));
  const to = from + span;
  const minLag = Math.floor((60 * fps) / MAX_BPM);
  const maxLag = Math.ceil((60 * fps) / MIN_BPM);
  const ac: number[] = [];
  let mean = 0;
  for (let i = from; i < to; i++) mean += env[i];
  mean /= Math.max(1, to - from);
  let zero = 0;
  for (let i = from; i < to; i++) zero += (env[i] - mean) ** 2;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let s = 0;
    for (let i = from; i + lag < to; i++) s += (env[i] - mean) * (env[i + lag] - mean);
    ac[lag] = s / Math.max(1e-9, zero);
  }
  // Peaks of the autocorrelation, weighted by how likely their tempo is.
  const cands: { bpm: number; w: number }[] = [];
  for (let lag = minLag + 1; lag < maxLag; lag++) {
    if (ac[lag] > 0 && ac[lag] >= ac[lag - 1] && ac[lag] >= ac[lag + 1]) {
      // Parabolic interpolation gives the lag between two frames.
      const d = (ac[lag - 1] - ac[lag + 1]) / (2 * (ac[lag - 1] - 2 * ac[lag] + ac[lag + 1]) || 1);
      const exact = lag + Math.max(-0.5, Math.min(0.5, d));
      cands.push({ bpm: (60 * fps) / exact, w: ac[lag] });
    }
  }
  if (!cands.length) return { bpm: TEMPO_CENTRE, confidence: 0 };
  cands.sort((a, b) => b.w - a.w);
  const top = cands.slice(0, 5);
  // Half and double tempo of the strongest peaks are candidates too: a kick on every second beat looks like half speed.
  const tries = new Set<number>();
  for (const c of top) for (const f of [0.5, 1, 2, 2 / 3, 1.5]) if (c.bpm * f >= MIN_BPM && c.bpm * f <= MAX_BPM) tries.add(Math.round(c.bpm * f * 4) / 4);
  let best = { bpm: TEMPO_CENTRE, score: -1, raw: 0 };
  for (const t of tries) {
    // Fine search ±2 % around the candidate; over a minute and a half, 0.1 BPM decides whether the grid stays on the beat.
    for (let k = -20; k <= 20; k++) {
      const bpm = t * (1 + k * 0.001);
      const fit = gridFit(env, (60 * fps) / bpm, from, to);
      const score = fit.score * prior(bpm);
      if (score > best.score) best = { bpm, score, raw: fit.score };
    }
  }
  // Confidence: how far the onsets on the grid stand above the envelope's average.
  let avg = 0;
  for (let i = from; i < to; i++) avg += env[i];
  avg /= Math.max(1, to - from);
  const confidence = avg > 0 ? Math.max(0, Math.min(1, (best.raw / avg - 1) / 3)) : 0;
  return { bpm: Math.round(best.bpm * 100) / 100, confidence: Math.round(confidence * 100) / 100 };
}

/** Loudness per beat, scaled so the song's loud parts read 1. */
function beatEnergy(rms: Float32Array, fps: number, first: number, period: number, count: number): number[] {
  const raw: number[] = [];
  for (let i = 0; i < count; i++) {
    const a = Math.max(0, Math.floor((first + i * period) * fps));
    const b = Math.min(rms.length, Math.max(a + 1, Math.floor((first + (i + 1) * period) * fps)));
    let s = 0;
    for (let f = a; f < b; f++) s += rms[f] * rms[f];
    raw.push(Math.sqrt(s / Math.max(1, b - a)));
  }
  const sorted = [...raw].sort((x, y) => x - y);
  const loud = sorted[Math.floor(sorted.length * 0.95)] || 1e-9;
  // Decibels relative to the loud parts, 30 dB below them counts as silence.
  return raw.map((r) => {
    const db = 20 * Math.log10(Math.max(1e-9, r) / loud);
    return Math.round(Math.max(0, Math.min(1, 1 + db / 30)) * 100) / 100;
  });
}

/** Mean of xs[a..b). */
function mean(xs: number[], a: number, b: number): number {
  let s = 0;
  let n = 0;
  for (let i = Math.max(0, a); i < Math.min(xs.length, b); i++) {
    s += xs[i];
    n++;
  }
  return n ? s / n : 0;
}

/**
 * Drops: bar starts where the next two bars are clearly louder than the two before, and loud themselves.
 * At most four, at least four bars apart, earliest first.
 */
export function findDrops(energy: number[], bar: number): number[] {
  const cands: { i: number; score: number }[] = [];
  for (let i = 8; i < energy.length - 4; i++) {
    if ((((i - bar) % 4) + 4) % 4 !== 0) continue;
    const after = mean(energy, i, i + 8);
    const before = mean(energy, i - 8, i);
    const rise = after - before;
    if (rise > 0.15 && after > 0.55) cands.push({ i, score: rise * after });
  }
  cands.sort((a, b) => b.score - a.score);
  const kept: number[] = [];
  for (const c of cands) {
    if (kept.length >= 4) break;
    if (kept.every((k) => Math.abs(k - c.i) >= 16)) kept.push(c.i);
  }
  return kept.sort((a, b) => a - b);
}

/** The whole analysis of a song given as mono samples. */
export function analyzeBeats(pcm: Float32Array, rate: number): BeatMap {
  const duration = pcm.length / rate;
  const env = envelopes(pcm, rate);
  const { bpm, confidence } = findTempo(env.onset, env.fps);
  const period = (60 * env.fps) / bpm;
  const fit = gridFit(env.onset, period);
  // The onset shows in the 10 ms frame in which the hit starts, so the frame's start is when it is heard.
  let first = fit.phase / env.fps;
  const beat = 60 / bpm;
  while (first - beat >= 0) first -= beat;
  const count = Math.max(1, Math.floor((duration - first) / beat) + 1);
  const energy = beatEnergy(env.rms, env.fps, first, beat, count);
  // The bar starts where the kicks are heaviest and where the song changes (new parts begin on "the one").
  const kicks = [0, 0, 0, 0];
  const rises = [0, 0, 0, 0];
  for (let i = 0; i < count; i++) {
    const x = (first + i * beat) * env.fps;
    kicks[i % 4] += Math.max(at(env.low, x - 1), at(env.low, x), at(env.low, x + 1));
    rises[i % 4] += Math.max(0, mean(energy, i, i + 4) - mean(energy, i - 4, i));
  }
  const kMax = Math.max(...kicks, 1e-9);
  const rMax = Math.max(...rises);
  const score = (b: number) => kicks[b] / kMax + (rMax > 0.1 ? (2 * rises[b]) / rMax : 0);
  let bar = 0;
  for (let b = 1; b < 4; b++) if (score(b) > score(bar) + 1e-9) bar = b;
  return { bpm, first: Math.round(first * 1000) / 1000, bar, energy, drops: findDrops(energy, bar), duration: Math.round(duration * 1000) / 1000, confidence };
}

/** Mixes all channels of a decoded song down to one. */
export function monoOf(channels: Float32Array[]): Float32Array {
  if (channels.length === 1) return channels[0];
  const n = channels[0]?.length ?? 0;
  const out = new Float32Array(n);
  for (const ch of channels) for (let i = 0; i < n; i++) out[i] += ch[i] / channels.length;
  return out;
}

/**
 * The same song read at another tempo (the analysis picked half or double of what the creator hears) or with the grid
 * moved by a beat. The loudness per beat and the drops are measured again from the stored values.
 */
export function retime(map: BeatMap, factor: 0.5 | 2): BeatMap {
  const bpm = Math.round(map.bpm * factor * 100) / 100;
  const beat = 60 / bpm;
  let energy: number[];
  if (factor === 2) energy = map.energy.flatMap((e) => [e, e]);
  else energy = map.energy.filter((_, i) => i % 2 === 0).map((e, k) => Math.max(e, map.energy[2 * k + 1] ?? e));
  let first = map.first;
  while (first - beat >= 0) first -= beat;
  // The bar keeps its place in seconds: at double tempo a bar has twice as many grid beats.
  const barSec = map.first + map.bar * (60 / map.bpm);
  const bar = Math.round((barSec - first) / beat) % 4;
  return { ...map, bpm, first: Math.round(first * 1000) / 1000, bar, energy, drops: findDrops(energy, bar) };
}

/** Moves "the one" of the bar to the next beat (the creator hears the bar start elsewhere). */
export const shiftBar = (map: BeatMap): BeatMap => {
  const bar = (map.bar + 1) % 4;
  return { ...map, bar, drops: findDrops(map.energy, bar) };
};

/** Second of beat i of the song. */
export const beatTime = (map: Pick<BeatMap, "bpm" | "first">, i: number): number => map.first + (i * 60) / map.bpm;
