// Voice-over that is in sync by construction: the speaker records one short take per
// scene (reading the teleprompter), each scene is then made exactly as long as its take
// (plus a breath), and the takes are laid on one voice track at the scenes' starts. The
// move of a scene lands right at the start, the voice begins just after it, so what is
// said is always about what is on the board. Pure (arrays in, arrays out) and tested; the
// dialog does the recording and decoding.
import type { StudioProject } from "./model";
import type { Timeline } from "./timeline";

/** Seconds after the start of a scene at which its take begins: the move has just landed. */
export const VOICE_LEAD = 0.35;
/** Seconds of quiet after a take before the next scene. */
export const VOICE_TAIL = 0.4;

/** First and last sample that carry speech: leading and trailing quiet is cut, with a short pad so no word is clipped. */
export function trimBounds(data: Float32Array, rate: number): [number, number] {
  if (!data.length) return [0, 0];
  const win = Math.max(1, Math.round(rate * 0.01));
  const rms: number[] = [];
  let peak = 0;
  for (let i = 0; i < data.length; i += win) {
    let sum = 0;
    const end = Math.min(data.length, i + win);
    for (let j = i; j < end; j++) sum += data[j] * data[j];
    const v = Math.sqrt(sum / (end - i));
    rms.push(v);
    if (v > peak) peak = v;
  }
  // A take that is only room noise stays as it is: there is nothing to cut towards.
  if (peak < 0.01) return [0, data.length];
  const gate = Math.max(0.008, peak * 0.07);
  // Speech needs a few windows in a row above the gate, so a click of the mouse button does not count.
  const run = 3;
  let first = -1;
  let last = -1;
  for (let i = 0; i + run <= rms.length; i++) {
    if (rms.slice(i, i + run).every((v) => v > gate)) {
      if (first < 0) first = i;
      last = i + run - 1;
    }
  }
  if (first < 0) return [0, data.length];
  const pad = Math.round(rate * 0.06);
  return [Math.max(0, first * win - pad), Math.min(data.length, (last + 1) * win + pad)];
}

export interface TakePart {
  data: Float32Array;
  rate: number;
  /** Second of the video the take begins at. */
  at: number;
}

/** All takes on one mono track of `total` seconds at `rate`. Takes of another sample rate are resampled; a take never runs past the end. */
export function placeTakes(parts: TakePart[], total: number, rate: number): Float32Array {
  const out = new Float32Array(Math.max(1, Math.ceil(total * rate)));
  for (const p of parts) {
    const ratio = p.rate / rate;
    const start = Math.round(p.at * rate);
    const n = Math.min(Math.floor(p.data.length / ratio), out.length - start);
    // A few milliseconds of fade at both ends, so a cut take never clicks.
    const fade = Math.max(1, Math.round(rate * 0.008));
    for (let i = 0; i < n; i++) {
      const pos = i * ratio;
      const a = Math.floor(pos);
      const b = Math.min(p.data.length - 1, a + 1);
      const v = p.data[a] + (p.data[b] - p.data[a]) * (pos - a);
      const g = Math.min(1, i / fade, (n - 1 - i) / fade);
      if (start + i >= 0) out[start + i] += v * g;
    }
  }
  for (let i = 0; i < out.length; i++) out[i] = Math.max(-1, Math.min(1, out[i]));
  return out;
}

/** 16-bit mono WAV, which every browser decodes (the studio stores the voice as a file in its audio store). */
export function encodeWav(data: Float32Array, rate: number): Blob {
  const bytes = new ArrayBuffer(44 + data.length * 2);
  const v = new DataView(bytes);
  const text = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF");
  v.setUint32(4, 36 + data.length * 2, true);
  text(8, "WAVE");
  text(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  text(36, "data");
  v.setUint32(40, data.length * 2, true);
  for (let i = 0; i < data.length; i++) v.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, data[i])) * 32767), true);
  return new Blob([bytes], { type: "audio/wav" });
}

/**
 * Each scene with a take lasts as long as its take needs: the lead before it, the take, a breath after. The moves are never
 * rushed to fit a short take: a scene is at least as long as its moves and effects need, so a one-word take still gets a calm
 * board. `squeeze` is set so the scene length is the take's, not the studio's guess of how long the words take to say.
 * Scenes without a take keep their length.
 */
export function applyTakes(project: StudioProject, timeline: Timeline, seconds: Record<string, number>): StudioProject {
  const speed = Math.max(0.3, project.video.speed || 1);
  const scenes = project.scenes.map((s, i) => {
    const take = seconds[s.id];
    if (!take) return s;
    const real = Math.max(VOICE_LEAD + take + VOICE_TAIL, timeline.scenes[i]?.minDur ?? 0);
    return { ...s, duration: Math.round(real * speed * 100) / 100, squeeze: true };
  });
  return { ...project, scenes };
}

/** The whole voice track from the takes, laid at the scene starts of the already fitted video. */
export function voiceTrack(timeline: Timeline, project: StudioProject, takes: Record<string, { data: Float32Array; rate: number }>, rate: number): Float32Array {
  const parts: TakePart[] = [];
  project.scenes.forEach((s, i) => {
    const take = takes[s.id];
    const at = timeline.scenes[i]?.start;
    if (take && at !== undefined) parts.push({ data: take.data, rate: take.rate, at: at + VOICE_LEAD });
  });
  return placeTakes(parts, timeline.total, rate);
}
