// Automatic subtitles from the creator's own voice. Whisper (base, multilingual) runs in the browser with transformers.js on
// ONNX Runtime in WebAssembly: no server, no cost, the voice never leaves the device. The model (~80 MB) is fetched once from
// Hugging Face and kept in the browser's cache; the runtime is part of the site's own build.
import { newId, type Caption } from "./model";
import { findPauses, type Span } from "./voiceAlign";

export interface Word {
  text: string;
  start: number;
  end: number;
}

/** Whisper hears 16 kHz mono. */
export const ASR_RATE = 16000;
/** Whisper hears 30 s at once and its word times break at its own 30 s seams, so the voice goes in as pieces cut in pauses. */
export const PIECE_MAX = 25;
/** A pause this long between two words starts a new line. */
export const LINE_GAP = 0.6;
/** A line stays at least this long, unless the next one starts first. */
export const MIN_SHOW = 0.8;
const MODEL = "onnx-community/whisper-base_timestamped";

const round = (s: number) => Math.round(s * 100) / 100;

/** The speech of a recording as pieces of at most `max` seconds, each cut in the middle of a pause. Silence gives none. */
export function speechPieces(samples: Float32Array, rate: number, max = PIECE_MAX): Span[] {
  let peak = 0;
  for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]));
  if (peak < 1e-3) return [];
  const total = samples.length / rate;
  const p = findPauses(samples, rate);
  const out: Span[] = [];
  let start = Math.max(0, p.speech.start - 0.1);
  const end = Math.min(total, p.speech.end + 0.2);
  while (end - start > max) {
    const mids = p.gaps.map((g) => (g.start + g.end) / 2).filter((m) => m > start + 1 && m < start + max);
    const cut = mids.length ? mids[mids.length - 1] : start + max;
    out.push({ start, end: cut });
    start = cut;
  }
  if (end > start) out.push({ start, end });
  return out;
}

/** Words to subtitle lines: a line ends at a sentence end, a long pause or when it gets too long to read at a glance. */
export function captionsFromWords(words: readonly Word[], short: boolean): Caption[] {
  const max = short ? 24 : 42;
  const lines: Word[][] = [];
  let line: Word[] = [];
  const flush = () => {
    if (line.length) lines.push(line);
    line = [];
  };
  for (const w of words) {
    const text = w.text.trim();
    if (!text) continue;
    const prev = line[line.length - 1];
    const len = line.reduce((n, x) => n + x.text.length + 1, 0) + text.length;
    if (prev && (len > max || w.start - prev.end > LINE_GAP)) flush();
    line.push({ text, start: w.start, end: Math.max(w.end, w.start + 0.1) });
    if (/[.!?…]["»“]?$/.test(text)) flush();
  }
  flush();
  return lines.map((l, i) => {
    const start = l[0].start;
    const next = lines[i + 1]?.[0].start ?? Infinity;
    const end = Math.min(Math.max(l[l.length - 1].end, start + MIN_SHOW), next);
    return { id: newId("c"), start: round(start), end: round(Math.max(end, start + 0.1)), text: l.map((w) => w.text).join(" ") };
  });
}

/** The voice and the sound clips mixed to one 16 kHz mono signal on the video's clock (an offline render, no playback). */
export async function speechSignal(parts: { buf: AudioBuffer; at: number; offset?: number; dur?: number; rate?: number }[], total: number): Promise<Float32Array> {
  const ctx = new OfflineAudioContext(1, Math.max(1, Math.ceil(total * ASR_RATE)), ASR_RATE);
  for (const p of parts) {
    const node = ctx.createBufferSource();
    node.buffer = p.buf;
    node.playbackRate.value = p.rate ?? 1;
    node.connect(ctx.destination);
    node.start(Math.max(0, p.at), p.offset ?? 0, p.dur !== undefined ? p.dur * (p.rate ?? 1) : undefined);
  }
  return (await ctx.startRendering()).getChannelData(0);
}

type Asr = (audio: Float32Array, opts: Record<string, unknown>) => Promise<{ text: string; chunks?: { text: string; timestamp: [number, number | null] }[] }>;
let loading: Promise<Asr> | null = null;

/** Loads the recogniser once per visit; `onLoad` gets the download share 0..1 (the second time it comes from the cache). */
function recogniser(onLoad: (share: number) => void): Promise<Asr> {
  loading ??= (async () => {
    const { pipeline, env } = await import("@huggingface/transformers");
    env.allowLocalModels = false;
    // The runtime comes from this site's own build (the bundled ONNX Runtime and the .wasm Vite emits next to it), not from the
    // CDN transformers.js points it to: the CSP allows no foreign scripts.
    const onnx = env.backends.onnx as { wasm?: { wasmPaths?: unknown } };
    if (onnx.wasm) onnx.wasm.wasmPaths = undefined;
    const files = new Map<string, [number, number]>();
    const asr = await pipeline("automatic-speech-recognition", MODEL, {
      dtype: "q8",
      device: "wasm",
      progress_callback: (e: { status: string; file?: string; loaded?: number; total?: number }) => {
        if (e.status !== "progress" || !e.file || !e.total) return;
        files.set(e.file, [e.loaded ?? 0, e.total]);
        let got = 0;
        let all = 0;
        for (const [a, b] of files.values()) (got += a), (all += b);
        onLoad(all ? got / all : 0);
      },
    });
    return asr as unknown as Asr;
  })();
  loading.catch(() => (loading = null));
  return loading;
}

/** Words with their seconds on the signal's clock. `onStep` reports the phase and its share done. */
export async function transcribe(signal: Float32Array, language: "de" | "en", onStep: (phase: "load" | "listen", share: number) => void): Promise<Word[]> {
  const pieces = speechPieces(signal, ASR_RATE);
  if (!pieces.length) return [];
  const asr = await recogniser((s) => onStep("load", s));
  const words: Word[] = [];
  for (const [i, piece] of pieces.entries()) {
    onStep("listen", i / pieces.length);
    const a = Math.floor(piece.start * ASR_RATE);
    const out = await asr(signal.slice(a, Math.ceil(piece.end * ASR_RATE)), { language, task: "transcribe", return_timestamps: "word" });
    for (const c of out.chunks ?? []) {
      const [s, e] = c.timestamp;
      words.push({ text: c.text, start: piece.start + s, end: piece.start + (e ?? s + 0.3) });
    }
  }
  onStep("listen", 1);
  return words;
}
