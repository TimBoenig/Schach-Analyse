// Fast export: instead of playing the video in real time and filming it, every
// frame is painted as fast as the device can and handed to the browser's own
// H.264 encoder (WebCodecs). The sound is mixed offline in one go and encoded
// as AAC. Both go into an MP4 file (mp4.ts). Where the browser lacks any of
// this, the studio falls back to the real-time recording in record.ts.
import { StudioAudio, type AudioMix } from "./audio";
import { normalizeLoudness } from "./loudness";
import { muxMp4, type Mp4Sample, type Mp4Track } from "./mp4";
import { videoType } from "./record";
import type { Timeline } from "./timeline";
import { withUpdateHold } from "../../app/updateGate";
import { t } from "../../i18n";

/**
 * H.264 profile/level choices, most capable first. Level 5.1 (what this used to ask for) makes
 * phone hardware decoders, WhatsApp and some TV/old Android players refuse the file; 1080p at
 * 30 fps only needs level 4.0 (4.2 for 60 fps), so that is the highest that is requested.
 */
export function videoCodecs(w: number, h: number, fps: number): string[] {
  const macroblocksPerSecond = Math.ceil(w / 16) * Math.ceil(h / 16) * fps;
  const level = macroblocksPerSecond <= 245_760 ? "28" : macroblocksPerSecond <= 522_240 ? "2a" : "33";
  // High, Main, Constrained Baseline, all at that level.
  return [`avc1.6400${level}`, `avc1.4d00${level}`, `avc1.4200${level}`];
}
const SAMPLE_RATE = 48000;
const TARGET_LUFS = -14;

export interface FastJob {
  canvas: HTMLCanvasElement;
  fps: number;
  duration: number;
  paint: (tk: number) => void;
  timeline: Timeline;
  mix: AudioMix | null;
  onProgress?: (k: number) => void;
  /** Tells what ended up in the file's sound track (so the studio can say "sound on" truthfully). */
  onAudio?: (info: { codec: "aac" | "opus" | "none"; peak: number; lufs: number | null }) => void;
  isCancelled?: () => boolean;
  /** Second of the video the file starts at (export of a range); `duration` is then the range's length. */
  from?: number;
  /** Bitrates from the export profile (media/exportProfiles.ts); unset = the studio's own choice. */
  videoBitrate?: number;
  audioBitrate?: number;
  /** Runs before each frame is painted and is waited for (films on the timeline seek to their exact frame). */
  prepare?: (tk: number) => Promise<void>;
}

async function videoConfig(w: number, h: number, fps: number, rate?: number): Promise<VideoEncoderConfig | null> {
  if (typeof VideoEncoder === "undefined" || typeof VideoFrame === "undefined") return null;
  // H.264 works in whole 16x16 blocks; odd sizes make some players show a green edge or refuse the file.
  if (w % 2 || h % 2) return null;
  for (const codec of videoCodecs(w, h, fps)) {
    const config: VideoEncoderConfig = {
      codec,
      width: w,
      height: h,
      framerate: fps,
      // Plenty for crisp moving text: about 16 Mbit/s at 1080x1920 and 30 fps.
      bitrate: rate ? Math.round(rate) : Math.round(Math.min(40e6, w * h * fps * 0.26)),
      avc: { format: "avc" },
      latencyMode: "quality",
    };
    try {
      if ((await VideoEncoder.isConfigSupported(config)).supported) return config;
    } catch {
      // try the next one
    }
  }
  return null;
}

async function audioConfigs(rate = 160_000): Promise<AudioEncoderConfig[]> {
  if (typeof AudioEncoder === "undefined" || typeof OfflineAudioContext === "undefined") return [];
  // AAC plays everywhere (TikTok, Instagram, YouTube); Opus (also valid in MP4) only where the browser has no AAC encoder.
  const found: AudioEncoderConfig[] = [];
  for (const codec of ["mp4a.40.2", "opus"]) {
    const config: AudioEncoderConfig = { codec, sampleRate: SAMPLE_RATE, numberOfChannels: 2, bitrate: rate };
    try {
      if ((await AudioEncoder.isConfigSupported(config)).supported) found.push(config);
    } catch {
      // try the next one
    }
  }
  return found;
}

/** True when this browser can do the fast export (else the real-time one is used). */
export async function canExportFast(w: number, h: number, fps: number, withAudio: boolean): Promise<boolean> {
  if (!(await videoConfig(w, h, fps))) return false;
  if (!withAudio) return true;
  const configs = await audioConfigs();
  // Opus inside MP4 is silent on iPhone/iPad, Photos, TikTok and Instagram. Where only Opus exists, the real-time recording
  // (which gets AAC from the browser) is used whenever the browser can write MP4.
  const aac = configs.some((c) => c.codec.startsWith("mp4a"));
  return aac || (configs.length > 0 && videoType()?.ext !== "mp4");
}

const copy = (chunk: EncodedVideoChunk | EncodedAudioChunk) => {
  const b = new Uint8Array(chunk.byteLength);
  chunk.copyTo(b);
  return b;
};

const descriptionOf = (meta?: EncodedVideoChunkMetadata | EncodedAudioChunkMetadata): Uint8Array | null => {
  const d = meta?.decoderConfig?.description;
  if (!d) return null;
  if (ArrayBuffer.isView(d)) return new Uint8Array(d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) as ArrayBuffer);
  return new Uint8Array((d as ArrayBuffer).slice(0));
};

/** Renders the whole mix faster than real time. `peak` is its loudest sample (0 = silence). */
export async function renderMix(job: Pick<FastJob, "mix" | "duration" | "timeline" | "from">): Promise<{ rendered: AudioBuffer; peak: number; lufs: number | null } | null> {
  if (!job.mix) return null;
  const frames = Math.ceil(job.duration * SAMPLE_RATE);
  const ctx = new OfflineAudioContext(2, frames, SAMPLE_RATE);
  new StudioAudio(ctx).schedule(job.timeline, job.from ?? 0, job.mix);
  const rendered = await ctx.startRendering();
  // Even out the whole mix to -14 LUFS (what TikTok, Instagram and YouTube play at), peaks under -1 dB.
  const loud = normalizeLoudness([rendered.getChannelData(0), rendered.getChannelData(1)], SAMPLE_RATE, TARGET_LUFS, { maxGainDb: 12, ceilingDb: -1 });
  let peak = 0;
  for (let ch = 0; ch < 2; ch++) for (const v of rendered.getChannelData(ch)) peak = Math.max(peak, Math.abs(v));
  return { rendered, peak, lufs: Number.isFinite(loud.before) ? loud.before + loud.gainDb : null };
}

async function encodeAudio(rendered: AudioBuffer, config: AudioEncoderConfig): Promise<Mp4Track | null> {
  const frames = rendered.length;
  const samples: Mp4Sample[] = [];
  let desc: Uint8Array | null = null;
  let failed: unknown = null;
  const opus = config.codec === "opus";
  const enc = new AudioEncoder({
    output: (chunk, meta) => {
      desc ??= descriptionOf(meta);
      samples.push({ data: copy(chunk), duration: opus ? Math.round(((chunk.duration ?? 20000) * SAMPLE_RATE) / 1e6) : 1024, key: true });
    },
    error: (e) => (failed = e),
  });
  enc.configure(config);
  const left = rendered.getChannelData(0);
  const right = rendered.getChannelData(1);
  const block = 4096;
  for (let i = 0; i < frames; i += block) {
    const n = Math.min(block, frames - i);
    const planar = new Float32Array(n * 2);
    planar.set(left.subarray(i, i + n), 0);
    planar.set(right.subarray(i, i + n), n);
    const data = new AudioData({ format: "f32-planar", sampleRate: SAMPLE_RATE, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((i / SAMPLE_RATE) * 1e6), data: planar });
    enc.encode(data);
    data.close();
  }
  await enc.flush();
  enc.close();
  if (failed) throw failed;
  if (!desc && !opus) return null;
  return { kind: "audio", codec: opus ? "opus" : "aac", timescale: SAMPLE_RATE, config: desc ?? new Uint8Array(), samples, channels: 2, sampleRate: SAMPLE_RATE };
}

/** Renders and encodes the whole video as fast as possible. Returns null when cancelled. */
export function exportFast(job: FastJob): Promise<Blob | null> {
  // A new app version waits until the export is done.
  return withUpdateHold("export", () => exportNow(job));
}

async function exportNow(job: FastJob): Promise<Blob | null> {
  const { canvas, fps } = job;
  const vConfig = await videoConfig(canvas.width, canvas.height, fps, job.videoBitrate);
  if (!vConfig) throw new Error(t("Schneller Export geht in diesem Browser nicht."));
  const aConfigs = job.mix ? await audioConfigs(job.audioBitrate) : [];
  // Sound first: it takes a moment and is shown as the first bit of progress.
  const mixed = aConfigs.length ? await renderMix(job) : null;
  let audio: Mp4Track | null = null;
  // A silent mix gets no sound track at all, so players never show a mute video as "with sound".
  if (mixed && mixed.peak > 0.001) {
    // If AAC gives no decoder description (the file would be unplayable), the next codec is tried instead of dropping the sound.
    for (const config of aConfigs) {
      try {
        audio = await encodeAudio(mixed.rendered, config);
      } catch {
        audio = null;
      }
      if (audio) break;
    }
  }
  job.onAudio?.({ codec: audio ? (audio.codec ?? "aac") : "none", peak: mixed?.peak ?? 0, lufs: mixed?.lufs ?? null });
  job.onProgress?.(0.05);

  const samples: Mp4Sample[] = [];
  let desc: Uint8Array | null = null;
  let failed: unknown = null;
  // Timescale with whole ticks per frame at 30 and 60 fps.
  const timescale = fps * 1000;
  const enc = new VideoEncoder({
    output: (chunk, meta) => {
      desc ??= descriptionOf(meta);
      samples.push({ data: copy(chunk), duration: 1000, key: chunk.type === "key" });
    },
    error: (e) => (failed = e),
  });
  enc.configure(vConfig);
  const total = Math.max(1, Math.round(job.duration * fps));
  for (let i = 0; i < total; i++) {
    if (job.isCancelled?.()) {
      enc.close();
      return null;
    }
    if (failed) throw failed;
    const tk = (job.from ?? 0) + i / fps;
    if (job.prepare) await job.prepare(tk);
    job.paint(tk);
    const frame = new VideoFrame(canvas, { timestamp: Math.round((i / fps) * 1e6), duration: Math.round(1e6 / fps) });
    // A key frame every two seconds, so players can jump around.
    enc.encode(frame, { keyFrame: i % (fps * 2) === 0 });
    frame.close();
    // Keep the encoder queue short so memory stays flat, and let the page breathe.
    while (enc.encodeQueueSize > 6) await new Promise((r) => setTimeout(r, 1));
    if (i % 10 === 0) {
      job.onProgress?.(0.05 + 0.93 * (i / total));
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  await enc.flush();
  enc.close();
  if (failed) throw failed;
  if (!desc) throw new Error(t("Der Video-Encoder hat keine Daten geliefert."));
  const tracks: Mp4Track[] = [{ kind: "video", timescale, config: desc, samples, width: canvas.width, height: canvas.height }];
  if (audio) tracks.push(audio);
  job.onProgress?.(1);
  return new Blob([muxMp4(tracks) as Uint8Array<ArrayBuffer>], { type: "video/mp4" });
}
