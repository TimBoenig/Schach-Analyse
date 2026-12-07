// The creator's voice, recorded line by line, joined into one voice track that fits the video to the frame.
// Each line is trimmed of the silence before and after it (the moment between pressing record and speaking), then placed at
// its scene's start plus a short breath. Because every scene is exactly as long as its line, voice and board stay in step
// however the lines were spoken. Pure (sample arrays in, sample arrays and a WAV file out), so it is tested headless.

/** Loudness (RMS of 20 ms windows) above which a window counts as speech; recordings are normalised before. */
export const SPEECH_RMS = 0.025;
/** Kept around the speech so a soft first consonant or a breathy ending is not cut. */
export const TRIM_PAD = 0.08;

/** Peak level a line is normalised to (a little below full scale), so quiet and loud takes sound alike. */
export const TARGET_PEAK = 0.89;

export interface Trim {
  /** Seconds into the recording where the speech starts and ends (with padding). */
  start: number;
  end: number;
}

/**
 * Where the speech in a recording starts and ends. Windows of 20 ms; a window is speech when its RMS is above `threshold`
 * times the recording's own peak level (so a quiet microphone works as well as a loud one). A recording with no speech
 * keeps its whole length.
 */
export function trimSpeech(samples: Float32Array, rate: number, threshold = SPEECH_RMS): Trim {
  const total = samples.length / rate;
  if (!samples.length) return { start: 0, end: 0 };
  let peak = 0;
  for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]));
  if (peak < 1e-4) return { start: 0, end: total };
  const win = Math.max(1, Math.round(rate * 0.02));
  const level = threshold * Math.max(0.2, peak / TARGET_PEAK);
  let first = -1;
  let last = -1;
  for (let w = 0; w * win < samples.length; w++) {
    let sum = 0;
    const a = w * win;
    const b = Math.min(samples.length, a + win);
    for (let i = a; i < b; i++) sum += samples[i] * samples[i];
    const rms = Math.sqrt(sum / (b - a));
    if (rms > level) {
      if (first < 0) first = w;
      last = w;
    }
  }
  if (first < 0) return { start: 0, end: total };
  return { start: Math.max(0, (first * win) / rate - TRIM_PAD), end: Math.min(total, ((last + 1) * win) / rate + TRIM_PAD) };
}

/** A mono mix of an audio buffer's channels. */
export function monoOf(channels: Float32Array[]): Float32Array {
  if (channels.length === 1) return channels[0];
  const n = Math.min(...channels.map((c) => c.length));
  const out = new Float32Array(n);
  for (const c of channels) for (let i = 0; i < n; i++) out[i] += c[i] / channels.length;
  return out;
}

export interface VoiceLine {
  /** Mono samples of the whole take. */
  samples: Float32Array;
  rate: number;
  trim: Trim;
}

/**
 * Joins the lines into one track of `total` seconds at `rate`: line k (its trimmed part) starts at `offsets[k]` seconds.
 * Each line is normalised to TARGET_PEAK and gets 10 ms fades at its cut edges (no clicks). Lines without a recording are null.
 */
export function joinLines(lines: (VoiceLine | null)[], offsets: number[], total: number, rate: number, normalise = true): Float32Array {
  const out = new Float32Array(Math.max(1, Math.ceil(total * rate)));
  lines.forEach((line, k) => {
    if (!line) return;
    const a = Math.floor(line.trim.start * line.rate);
    const b = Math.min(line.samples.length, Math.ceil(line.trim.end * line.rate));
    if (b <= a) return;
    let peak = 0;
    for (let i = a; i < b; i++) peak = Math.max(peak, Math.abs(line.samples[i]));
    const gain = normalise && peak > 1e-4 ? Math.min(6, TARGET_PEAK / peak) : 1;
    const ratio = line.rate / rate;
    const start = Math.round(offsets[k] * rate);
    const len = Math.floor((b - a) / ratio);
    const fade = Math.max(1, Math.round(0.01 * rate));
    for (let i = 0; i < len; i++) {
      const at = start + i;
      if (at < 0 || at >= out.length) continue;
      // Linear resampling when the microphone ran at another rate than the track.
      const src = a + i * ratio;
      const i0 = Math.floor(src);
      const f = src - i0;
      const v = (line.samples[i0] ?? 0) * (1 - f) + (line.samples[Math.min(b - 1, i0 + 1)] ?? 0) * f;
      const edge = Math.min(1, i / fade, (len - 1 - i) / fade);
      out[at] = Math.max(-1, Math.min(1, out[at] + v * gain * edge));
    }
  });
  return out;
}

/** A 16-bit mono WAV file of the samples. */
export function encodeWav(samples: Float32Array, rate: number): ArrayBuffer {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF");
  v.setUint32(4, 36 + samples.length * 2, true);
  str(8, "WAVE");
  str(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, "data");
  v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return buf;
}

/** One scene's piece of the voice file: seconds `from` to `to`, played `at` seconds after the scene starts. */
export interface VoicePiece {
  from: number;
  to: number;
  at: number;
}

/**
 * The voice file built into one source: the pieces (each a stretch of some recording) placed one after the other with a short
 * silence between them, each normalised on its own. Returns the samples and, per piece, where it now lies in the source.
 * Takes recorded line by line and the lines of one ElevenLabs file both end up as one "voicesrc" clip this way.
 */
export function buildSource(lines: (VoiceLine | null)[], rate: number, gap = 0.08): { samples: Float32Array; pieces: ({ from: number; to: number } | null)[] } {
  const pieces: ({ from: number; to: number } | null)[] = [];
  let at = gap;
  const offsets: number[] = [];
  for (const line of lines) {
    if (!line || line.trim.end <= line.trim.start) {
      pieces.push(null);
      offsets.push(0);
      continue;
    }
    const len = line.trim.end - line.trim.start;
    offsets.push(at);
    pieces.push({ from: Math.round(at * 1000) / 1000, to: Math.round((at + len) * 1000) / 1000 });
    at += len + gap;
  }
  return { samples: joinLines(lines, offsets, at, rate), pieces };
}

/**
 * The voice track of a video from its scenes' pieces: piece k (a stretch of the source) starts `at` seconds after scene k.
 * Scenes without a piece are silent. Recomputed whenever the timeline changes, so the voice follows every edit.
 */
export function assembleVoice(source: Float32Array, sourceRate: number, pieces: (VoicePiece | null | undefined)[], starts: number[], total: number, rate: number): Float32Array {
  const lines: (VoiceLine | null)[] = pieces.map((p) => (p ? { samples: source, rate: sourceRate, trim: { start: p.from, end: Math.min(p.to, source.length / sourceRate) } } : null));
  return joinLines(
    lines,
    pieces.map((p, i) => (starts[i] ?? 0) + (p?.at ?? 0)),
    total,
    rate,
    false,
  );
}
