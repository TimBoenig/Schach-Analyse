// Listens to an own song (an uploaded MP3) and finds what an edit cuts to: the
// tempo, where every beat falls, which beat starts a bar, how loud and how hard
// each beat hits and where the drops are (the moment the song kicks in after a
// quieter part). Everything runs in the browser on the decoded samples, no
// server, no library. Tuned for phonk (the creator's sounds): cowbell melodies,
// heavy 808 bass, half-time drums at 130-160 BPM and drops after a short gap.
// Pure and tested with made-up tracks (tests/ui/beatSync.test.ts).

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
  /**
   * How hard every beat hits, 0..1: kick, snare or clap right on it reads high, a beat with only a held 808 or a cowbell
   * between the drums reads low. Cuts and landing moves prefer the hard beats. Missing in maps from before version 2.
   */
  accent?: number[];
  /** Loudness of the bass (kick and 808) on every beat, 0..1: a drop is where the bass comes back. */
  bass?: number[];
  /** Milliseconds the creator moved the grid by hand (nudgeGrid), shown next to the buttons. */
  nudge?: number;
  /** Version of the analysis that made the map; older maps are listened to again (BEAT_VERSION). */
  v?: number;
}

/** Version of the analysis. Raised when it hears songs better, so stored songs are listened to again. */
export const BEAT_VERSION = 2;

/** Envelope rate: one value every 10 ms. */
const ENV_RATE = 100;
/**
 * A song that could be read at half or double speed is read nearest to this tempo. Phonk is felt in half time (kick on
 * one, snare on three) but counted at 130-160 BPM; reading it there gives the edit the fast grid, and cutting on every
 * second beat gives the half-time feel back.
 */
const TEMPO_CENTRE = 135;
const TEMPO_WIDTH = 0.8;
const MIN_BPM = 60;
/** The range a half-time song is read in (see findTempo). */
const FAST_FROM = 110;
const FAST_TO = 175;
const MAX_BPM = 200;

/** A two-pole filter (RBJ biquad), enough to split drums, cowbell and bass apart. */
class Biquad {
  private b0 = 0;
  private b1 = 0;
  private b2 = 0;
  private a1 = 0;
  private a2 = 0;
  private x1 = 0;
  private x2 = 0;
  private y1 = 0;
  private y2 = 0;
  constructor(kind: "low" | "band" | "high", hz: number, q: number, rate: number) {
    const w = (2 * Math.PI * Math.min(hz, rate * 0.45)) / rate;
    const cos = Math.cos(w);
    const alpha = Math.sin(w) / (2 * q);
    const a0 = 1 + alpha;
    if (kind === "low") {
      this.b0 = (1 - cos) / 2 / a0;
      this.b1 = (1 - cos) / a0;
      this.b2 = this.b0;
    } else if (kind === "high") {
      this.b0 = (1 + cos) / 2 / a0;
      this.b1 = -(1 + cos) / a0;
      this.b2 = this.b0;
    } else {
      this.b0 = alpha / a0;
      this.b1 = 0;
      this.b2 = -alpha / a0;
    }
    this.a1 = (-2 * cos) / a0;
    this.a2 = (1 - alpha) / a0;
  }
  run(x: number): number {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1;
    this.x1 = x;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}

/**
 * The bands the song is split into, with how much each one counts for the beat. Kick and 808 sit low, the snare and clap
 * crack in the upper mids, the 808 cowbell rings at 540 and 800 Hz, hats hiss on top. The cowbell plays melodies between
 * the beats, so it counts less than the drums for where the beat is.
 */
const BANDS: { kind: "low" | "band" | "high"; hz: number; q: number; beat: number; drum: number }[] = [
  { kind: "low", hz: 110, q: 0.7, beat: 1, drum: 1 },
  { kind: "band", hz: 320, q: 0.9, beat: 0.5, drum: 0.3 },
  { kind: "band", hz: 700, q: 1.3, beat: 0.6, drum: 0.25 },
  { kind: "band", hz: 2600, q: 0.6, beat: 0.9, drum: 1 },
  { kind: "high", hz: 7000, q: 0.7, beat: 0.4, drum: 0.3 },
];
const KICK = 0;
const SNARE = 3;

interface Envelopes {
  /** Onset strength: how suddenly the sound gets louder, summed over the bands. */
  onset: Float32Array;
  /** Onsets of the drums alone (kick, snare, clap): where a beat really hits. */
  drum: Float32Array;
  /** Onsets of the kick band (kick and 808 notes), for finding the bar. */
  low: Float32Array;
  /** Onsets of the snare band, for finding the bar (the snare is never on the one). */
  snare: Float32Array;
  /** Plain loudness (RMS) per frame. */
  rms: Float32Array;
  /** Loudness of the kick band per frame. */
  bassRms: Float32Array;
  /** Frames per second (the sample rate rarely divides into exactly 100). */
  fps: number;
}

/** Takes away the local average (0.4 s), so only the hits stand out and a long crescendo or a held 808 does not read as a beat. */
function whiten(raw: Float32Array, fps: number): Float32Array {
  const out = new Float32Array(raw.length);
  const win = Math.max(1, Math.round(fps * 0.4));
  let sum = 0;
  for (let f = 0; f < raw.length; f++) {
    sum += raw[f];
    if (f >= win) sum -= raw[f - win];
    out[f] = Math.max(0, raw[f] - sum / Math.min(win, f + 1));
  }
  return out;
}

/** Splits the song into bands and measures, every 10 ms, how much louder each band got. */
function envelopes(pcmIn: Float32Array, rateIn: number): Envelopes {
  // Above 32 kHz every second sample is enough (the highest band starts at 7 kHz): half the work.
  const down = rateIn > 32000 ? 2 : 1;
  const rate = rateIn / down;
  const n = Math.floor(pcmIn.length / down);
  const hop = Math.max(1, Math.round(rate / ENV_RATE));
  const frames = Math.floor(n / hop);
  const nb = BANDS.length;
  const filters = BANDS.map((b) => new Biquad(b.kind, b.hz, b.q, rate));
  const bandE = BANDS.map(() => new Float32Array(frames));
  const rms = new Float32Array(frames);
  const acc = new Float64Array(nb);
  for (let f = 0; f < frames; f++) {
    acc.fill(0);
    let all = 0;
    const end = (f + 1) * hop;
    for (let i = f * hop; i < end; i++) {
      const x = down === 2 ? (pcmIn[2 * i] + pcmIn[2 * i + 1]) / 2 : pcmIn[i];
      all += x * x;
      for (let b = 0; b < nb; b++) {
        const y = filters[b].run(x);
        acc[b] += y * y;
      }
    }
    for (let b = 0; b < nb; b++) bandE[b][f] = acc[b] / hop;
    rms[f] = Math.sqrt(all / hop);
  }
  // One reference loudness for all bands (the song's loud frames), so a quiet master and a loud one read the same,
  // while a band that holds only noise stays small next to the drums.
  const total = new Float32Array(frames);
  for (let f = 0; f < frames; f++) for (let b = 0; b < nb; b++) total[f] += bandE[b][f];
  const ref = percentile(total, 0.9) || 1e-9;
  const fps = rate / hop;
  const onsetRaw = new Float32Array(frames);
  const drumRaw = new Float32Array(frames);
  const lowRaw = new Float32Array(frames);
  const snareRaw = new Float32Array(frames);
  const prev = new Float64Array(nb);
  const bassRms = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    for (let b = 0; b < nb; b++) {
      // Loudness is heard on a log scale: a quiet hi-hat must count next to a heavy 808.
      const cur = Math.log1p((300 * bandE[b][f]) / ref);
      const d = f ? Math.max(0, cur - prev[b]) : 0;
      prev[b] = cur;
      onsetRaw[f] += BANDS[b].beat * d;
      drumRaw[f] += BANDS[b].drum * d;
      if (b === KICK) lowRaw[f] = d;
      if (b === SNARE) snareRaw[f] = d;
    }
    bassRms[f] = Math.sqrt(bandE[KICK][f]);
  }
  return { onset: whiten(onsetRaw, fps), drum: whiten(drumRaw, fps), low: whiten(lowRaw, fps), snare: whiten(snareRaw, fps), rms, bassRms, fps };
}

/** Value at fraction q of the sorted values. */
function percentile(xs: ArrayLike<number>, q: number): number {
  if (!xs.length) return 0;
  const sorted = Array.from(xs).sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))];
}

/** Value of the envelope between two frames. */
function at(env: Float32Array, x: number): number {
  if (x < 0 || x >= env.length - 1) return 0;
  const i = Math.floor(x);
  const k = x - i;
  return env[i] * (1 - k) + env[i + 1] * k;
}

/** Strongest value within a frame of x (a beat may sit a frame early or late, the hop is coarse). */
const near = (env: Float32Array, x: number) => Math.max(at(env, x - 1), at(env, x), at(env, x + 1));

/** Best phase of a grid with this period (in frames) and how strongly the onsets line up on it. */
function gridFit(env: Float32Array, period: number, from = 0, to = env.length): { phase: number; score: number } {
  let best = { phase: 0, score: -1 };
  const steps = Math.max(8, Math.round(period * 2));
  for (let s = 0; s < steps; s++) {
    const phase = (s / steps) * period;
    let sum = 0;
    let n = 0;
    for (let x = from + phase; x < to - 1; x += period) {
      sum += near(env, x);
      n++;
    }
    const score = n ? sum / n : 0;
    if (score > best.score) best = { phase, score };
  }
  return best;
}

/** How much a listener would expect this tempo (a bell around TEMPO_CENTRE on a log scale). */
const prior = (bpm: number) => Math.exp(-0.5 * (Math.log2(bpm / TEMPO_CENTRE) / TEMPO_WIDTH) ** 2);

/** Tempo of the onset envelope: autocorrelation for candidates, then a fine search over the grid fit. */
function findTempo(env: Float32Array, fps: number): { bpm: number; confidence: number } {
  // The middle of the song carries the beat best; intros and outros are often free (a phonk intro is often cowbell alone).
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
  // Half and double tempo of the strongest peaks are candidates too: half-time drums look like half speed.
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
  // Half time: drums at 65-87 BPM are read at double speed when the beats between them carry something (808, cowbell,
  // hats). Phonk is counted that way, and an edit can still cut on every second beat for the slow feel.
  if (best.bpm * 2 <= FAST_TO && best.bpm * 2 >= FAST_FROM) {
    const fast = best.bpm * 2;
    const fit = gridFit(env, (60 * fps) / fast, from, to);
    if (fit.score >= 0.4 * best.raw) best = { bpm: fast, score: fit.score, raw: fit.score };
  }
  // Confidence: how far the onsets on the grid stand above the envelope's average.
  let avg = 0;
  for (let i = from; i < to; i++) avg += env[i];
  avg /= Math.max(1, to - from);
  const confidence = avg > 0 ? Math.max(0, Math.min(1, (best.raw / avg - 1) / 3)) : 0;
  return { bpm: Math.round(best.bpm * 100) / 100, confidence: Math.round(confidence * 100) / 100 };
}

/** Loudness per beat in decibels relative to the song's loud parts (30 dB below them counts as silence), 0..1. */
function perBeat(env: Float32Array, fps: number, first: number, period: number, count: number): number[] {
  const raw: number[] = [];
  for (let i = 0; i < count; i++) {
    const a = Math.max(0, Math.floor((first + i * period) * fps));
    const b = Math.min(env.length, Math.max(a + 1, Math.floor((first + (i + 1) * period) * fps)));
    let s = 0;
    for (let f = a; f < b; f++) s += env[f] * env[f];
    raw.push(Math.sqrt(s / Math.max(1, b - a)));
  }
  const loud = percentile(raw, 0.95) || 1e-9;
  return raw.map((r) => {
    const db = 20 * Math.log10(Math.max(1e-9, r) / loud);
    return Math.round(Math.max(0, Math.min(1, 1 + db / 30)) * 100) / 100;
  });
}

/** How hard each beat hits: the drum onsets right on it, scaled so the song's hard hits read 1. */
function accents(drum: Float32Array, fps: number, first: number, period: number, count: number): number[] {
  const raw: number[] = [];
  for (let i = 0; i < count; i++) raw.push(near(drum, (first + i * period) * fps));
  const hard = percentile(raw, 0.9) || 1e-9;
  return raw.map((r) => Math.round(Math.min(1, r / hard) * 100) / 100);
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

const mod = (a: number, n: number) => ((a % n) + n) % n;

/**
 * Drops: bar starts where the next two bars are clearly louder than the two before, and loud themselves. In phonk the
 * 808 comes back on the drop (the bass rises more than the whole mix) and the song often holds its breath for a beat
 * right before it; both make a bar start more of a drop. Drops on a phrase start (every 16 beats from the bar) win ties.
 * At most four, at least four bars apart, earliest first.
 */
export function findDrops(energy: number[], bar: number, bass?: number[]): number[] {
  const cands: { i: number; score: number }[] = [];
  for (let i = 4; i < energy.length - 4; i++) {
    if (mod(i - bar, 4) !== 0) continue;
    const after = mean(energy, i, i + 8);
    const before = mean(energy, i - 8, i);
    const rise = after - before;
    const bassRise = bass ? mean(bass, i, i + 8) - mean(bass, i - 8, i) : 0;
    // The breath before the drop: the last beat or two clearly below what follows.
    const gap = i >= 2 ? Math.max(0, after - Math.max(energy[i - 1], energy[i - 2]) - 0.25) : 0;
    const strong = rise > 0.15 || (rise > 0.08 && (bassRise > 0.25 || gap > 0.15));
    if (strong && after > 0.55) cands.push({ i, score: (rise + 0.6 * Math.max(0, bassRise) + 0.4 * gap) * after + (mod(i - bar, 16) === 0 ? 0.02 : 0) });
  }
  cands.sort((a, b) => b.score - a.score);
  const kept: number[] = [];
  for (const c of cands) {
    if (kept.length >= 4) break;
    if (kept.every((k) => Math.abs(k - c.i) >= 16)) kept.push(c.i);
  }
  return kept.sort((a, b) => a - b);
}

/**
 * Which of the four beats starts the bar. The kick (and the 808 note) is heaviest on the one, the snare is never on it but
 * on two and four (a normal backbeat) or on three (half time, the phonk feel), and new parts of the song begin on the one.
 */
function findBar(env: Envelopes, first: number, beat: number, energy: number[]): number {
  const count = energy.length;
  const kicks = [0, 0, 0, 0];
  const snares = [0, 0, 0, 0];
  const rises = [0, 0, 0, 0];
  for (let i = 0; i < count; i++) {
    const x = (first + i * beat) * env.fps;
    kicks[i % 4] += near(env.low, x);
    snares[i % 4] += near(env.snare, x);
    rises[i % 4] += Math.max(0, mean(energy, i, i + 4) - mean(energy, i - 4, i));
  }
  const kMax = Math.max(...kicks, 1e-9);
  const sMax = Math.max(...snares, 1e-9);
  const rMax = Math.max(...rises);
  const sn = (b: number) => snares[mod(b, 4)] / sMax;
  // Only trust the snare pattern when there is one: two beats clearly louder than the other two.
  const sorted = [...snares].sort((a, b) => b - a);
  const snareClear = sorted[1] > 1.4 * Math.max(1e-9, sorted[2]) || sorted[0] > 1.6 * Math.max(1e-9, sorted[1]);
  const score = (b: number) => {
    let s = kicks[b] / kMax + (rMax > 0.1 ? (2 * rises[b]) / rMax : 0);
    if (snareClear) s += 0.8 * (Math.max((sn(b + 1) + sn(b + 3)) / 2, sn(b + 2)) - sn(b));
    return s;
  };
  let bar = 0;
  for (let b = 1; b < 4; b++) if (score(b) > score(bar) + 1e-9) bar = b;
  return bar;
}

/** The whole analysis of a song given as mono samples. */
export function analyzeBeats(pcm: Float32Array, rate: number): BeatMap {
  const duration = pcm.length / rate;
  const env = envelopes(pcm, rate);
  const { bpm, confidence } = findTempo(env.onset, env.fps);
  const period = (60 * env.fps) / bpm;
  // The phase is taken from the drums: a cowbell melody between the beats must not pull the grid off the kick and snare.
  const fit = gridFit(env.drum, period);
  // The onset shows in the 10 ms frame in which the hit starts, so the frame's start is when it is heard.
  let first = fit.phase / env.fps;
  const beat = 60 / bpm;
  while (first - beat >= 0) first -= beat;
  const count = Math.max(1, Math.floor((duration - first) / beat) + 1);
  const energy = perBeat(env.rms, env.fps, first, beat, count);
  const bass = perBeat(env.bassRms, env.fps, first, beat, count);
  const accent = accents(env.drum, env.fps, first, beat, count);
  const bar = findBar(env, first, beat, energy);
  return {
    bpm,
    first: Math.round(first * 1000) / 1000,
    bar,
    energy,
    drops: findDrops(energy, bar, bass),
    duration: Math.round(duration * 1000) / 1000,
    confidence,
    accent,
    bass,
    v: BEAT_VERSION,
  };
}

/** Mixes all channels of a decoded song down to one. */
export function monoOf(channels: Float32Array[]): Float32Array {
  if (channels.length === 1) return channels[0];
  const n = channels[0]?.length ?? 0;
  const out = new Float32Array(n);
  for (const ch of channels) for (let i = 0; i < n; i++) out[i] += ch[i] / channels.length;
  return out;
}

/** A per-beat list read at double tempo (every value twice) or half tempo (the louder of each pair; `offbeatLow` = the second of a pair is an off-beat and counts half). */
function regrid(xs: number[] | undefined, factor: 0.5 | 2, offbeatLow = false): number[] | undefined {
  if (!xs) return undefined;
  if (factor === 2) return xs.flatMap((e) => [e, offbeatLow ? Math.round(e * 50) / 100 : e]);
  return xs.filter((_, i) => i % 2 === 0).map((e, k) => Math.max(e, xs[2 * k + 1] ?? e));
}

/**
 * The same song read at another tempo (the analysis picked half or double of what the creator hears) or with the grid
 * moved by a beat. The loudness per beat and the drops are measured again from the stored values.
 */
export function retime(map: BeatMap, factor: 0.5 | 2): BeatMap {
  const bpm = Math.round(map.bpm * factor * 100) / 100;
  const beat = 60 / bpm;
  const energy = regrid(map.energy, factor)!;
  const bass = regrid(map.bass, factor);
  const accent = regrid(map.accent, factor, true);
  let first = map.first;
  while (first - beat >= 0) first -= beat;
  // The bar keeps its place in seconds: at double tempo a bar has twice as many grid beats.
  const barSec = map.first + map.bar * (60 / map.bpm);
  const bar = Math.round((barSec - first) / beat) % 4;
  return { ...map, bpm, first: Math.round(first * 1000) / 1000, bar, energy, bass, accent, drops: findDrops(energy, bar, bass) };
}

/** Moves "the one" of the bar to the next beat (the creator hears the bar start elsewhere). */
export const shiftBar = (map: BeatMap): BeatMap => {
  const bar = (map.bar + 1) % 4;
  return { ...map, bar, drops: findDrops(map.energy, bar, map.bass) };
};

/**
 * The grid moved by some milliseconds (the creator hears the beat a little earlier or later than the analysis). When the
 * first beat would leave the song's start, the grid's beats are counted from the neighbouring beat instead.
 */
export function nudgeGrid(map: BeatMap, ms: number): BeatMap {
  const beat = 60 / map.bpm;
  let first = map.first + ms / 1000;
  const nudge = Math.round((map.nudge ?? 0) + ms);
  const shift = (xs: number[] | undefined, by: 1 | -1) => (xs ? (by === 1 ? xs.slice(1) : [xs[0] ?? 0, ...xs]) : undefined);
  if (first < 0) {
    // Beat 0 moved before the song: beat 1 becomes the first.
    first += beat;
    const energy = shift(map.energy, 1)!;
    return { ...map, first: Math.round(first * 1000) / 1000, nudge, energy, bass: shift(map.bass, 1), accent: shift(map.accent, 1), bar: mod(map.bar - 1, 4), drops: map.drops.map((d) => d - 1).filter((d) => d >= 0) };
  }
  if (first >= beat) {
    // A whole beat fits before beat 0 now: it becomes the first.
    first -= beat;
    return { ...map, first: Math.round(first * 1000) / 1000, nudge, energy: shift(map.energy, -1)!, bass: shift(map.bass, -1), accent: shift(map.accent, -1), bar: mod(map.bar + 1, 4), drops: map.drops.map((d) => d + 1) };
  }
  return { ...map, first: Math.round(first * 1000) / 1000, nudge };
}

/** Second of beat i of the song. */
export const beatTime = (map: Pick<BeatMap, "bpm" | "first">, i: number): number => map.first + (i * 60) / map.bpm;
