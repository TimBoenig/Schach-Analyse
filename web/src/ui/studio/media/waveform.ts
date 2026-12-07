// Waveforms for the media library and the timeline: the loudest sample in each
// short slice of a file, worked out once on import and kept with the file's
// details, so drawing a waveform never decodes the file again. The display
// lifts quiet parts a little (a square-root curve), like an editing program,
// so a whispered voice still shows where it is. Tested in tests/ui/mediaLibrary.test.ts.

/** Peak values kept per second of sound (fewer for long files, see peakRate). */
export const PEAKS_PER_SECOND = 50;
/** Upper bound of stored values: a ten-minute file still only keeps this many. */
export const MAX_PEAKS = 12_000;

export interface Peaks {
  /** Loudest absolute sample per slice, 0..255. */
  data: number[];
  /** Slices per second of the file. */
  rate: number;
}

/** How many slices per second a file of `seconds` gets, so it never exceeds MAX_PEAKS. */
export function peakRate(seconds: number): number {
  if (!(seconds > 0)) return PEAKS_PER_SECOND;
  return Math.max(1, Math.min(PEAKS_PER_SECOND, Math.floor(MAX_PEAKS / seconds)));
}

/** Peaks of decoded sound (one array per channel, all the same length). */
export function computePeaks(channels: ArrayLike<number>[], sampleRate: number): Peaks {
  const length = channels[0]?.length ?? 0;
  const seconds = length / Math.max(1, sampleRate);
  const rate = peakRate(seconds);
  const slice = Math.max(1, Math.round(sampleRate / rate));
  const n = Math.ceil(length / slice);
  const data = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    let peak = 0;
    const end = Math.min(length, (i + 1) * slice);
    for (const ch of channels) for (let j = i * slice; j < end; j++) peak = Math.max(peak, Math.abs(ch[j]));
    data[i] = Math.min(255, Math.round(Math.min(1, peak) * 255));
  }
  return { data, rate };
}

/** A stored peaks record checked (an older or damaged one gives null). */
export function normalizePeaks(x: unknown): Peaks | null {
  if (!x || typeof x !== "object") return null;
  const r = x as Record<string, unknown>;
  if (!Array.isArray(r.data) || typeof r.rate !== "number" || !(r.rate > 0)) return null;
  const data = r.data.slice(0, MAX_PEAKS * 2).map((v) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(255, Math.round(v))) : 0));
  return { data, rate: Math.min(PEAKS_PER_SECOND, r.rate) };
}

/** Display height 0..1 of a stored value: quiet parts lifted like an editor's waveform. */
export const displayLevel = (v: number): number => Math.sqrt(Math.max(0, Math.min(255, v)) / 255);

/**
 * `columns` bars for the part of the file from second `from` to `to`: the loudest slice inside each column, 0..1.
 * Columns past the end of the file stay 0.
 */
export function waveColumns(peaks: Peaks, from: number, to: number, columns: number): number[] {
  const out = new Array<number>(Math.max(0, Math.floor(columns))).fill(0);
  if (!out.length || !(to > from)) return out;
  const per = (to - from) / out.length;
  for (let c = 0; c < out.length; c++) {
    const a = Math.floor((from + c * per) * peaks.rate);
    const b = Math.max(a + 1, Math.ceil((from + (c + 1) * per) * peaks.rate));
    let best = 0;
    for (let i = Math.max(0, a); i < Math.min(peaks.data.length, b); i++) best = Math.max(best, peaks.data[i]);
    out[c] = displayLevel(best);
  }
  return out;
}

/** Whole-file loudness 0..1 (the loudest slice), to tell a silent video from one with sound. */
export const peakOf = (peaks: Peaks | null): number => (peaks?.data.length ? Math.max(...peaks.data) / 255 : 0);

/**
 * Draws the waveform of seconds `from`..`to` of a file into a box, mirrored around its middle (the usual editor look).
 * One bar per device pixel column at most.
 */
export function drawWaveform(ctx: CanvasRenderingContext2D, peaks: Peaks, box: { x: number; y: number; w: number; h: number }, from: number, to: number, color: string): void {
  const cols = Math.max(1, Math.floor(box.w / 2));
  const levels = waveColumns(peaks, from, to, cols);
  const mid = box.y + box.h / 2;
  const step = box.w / cols;
  ctx.save();
  ctx.fillStyle = color;
  for (let i = 0; i < cols; i++) {
    const half = Math.max(0.5, (levels[i] * box.h) / 2);
    ctx.fillRect(box.x + i * step, mid - half, Math.max(1, step - 0.5), half * 2);
  }
  ctx.restore();
}
