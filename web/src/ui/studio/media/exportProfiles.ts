// Export profiles: what an editing program offers in its export window, cut
// down to what a chess video needs. A target (TikTok, Reels, Shorts, YouTube,
// Instagram feed, own settings) fixes the picture shape it accepts and the
// sizes, frame rates and bitrates that platform plays best; quality picks low,
// medium or high bitrate; the range picks the whole video, the chosen scenes or
// the stretch between an in and an out point; the kind picks video with sound,
// video without sound, the sound alone (WAV) or a single still picture (PNG).
// Everything here is pure; ExportDialog.tsx shows it and StudioView exports it.
// Tested in tests/ui/exportProfiles.test.ts.
import { t } from "../../../i18n";
import type { Format } from "../model";

export type ExportTarget = "tiktok" | "reels" | "shorts" | "feed" | "youtube" | "youtube2k" | "youtube4k" | "x" | "custom";
// i18n: ids, not text
export const EXPORT_TARGETS: ExportTarget[] = ["tiktok", "reels", "shorts", "feed", "youtube", "youtube2k", "youtube4k", "x", "custom"];

export type Quality = "low" | "med" | "high";
// i18n: ids, not text
export const QUALITIES: Quality[] = ["low", "med", "high"];

export type ExportKind = "av" | "video" | "audio" | "frame";
// i18n: ids, not text
export const EXPORT_KINDS: ExportKind[] = ["av", "video", "audio", "frame"];

export type RangeMode = "all" | "scenes" | "marks";

export interface Resolution {
  w: number;
  h: number;
}

export interface ExportProfile {
  id: ExportTarget;
  /** Picture shapes the platform takes; the first is what it is made for. */
  formats: Format[];
  /** Height of the short side, best first ("1080" = 1080x1920 in 9:16). */
  sides: number[];
  fps: (24 | 25 | 30 | 50 | 60)[];
  /** Video bitrate in bit/s per quality at the profile's best size (first format, first side) and 30 fps. */
  video: Record<Quality, number>;
  audio: Record<Quality, number>;
  /** Longest video the platform takes, in seconds (0 = no limit worth warning about). */
  maxSeconds: number;
}

const MB = 1_000_000;
const KB = 1000;

/** Bitrates follow the platforms' own upload advice (TikTok, Instagram, YouTube help pages, 2025). */
export const PROFILES: Record<ExportTarget, ExportProfile> = {
  tiktok: { id: "tiktok", formats: ["9:16"], sides: [1080, 720], fps: [30, 60, 25, 24], video: { low: 4 * MB, med: 6 * MB, high: 8 * MB }, audio: { low: 128 * KB, med: 128 * KB, high: 160 * KB }, maxSeconds: 600 },
  reels: { id: "reels", formats: ["9:16"], sides: [1080, 720], fps: [30, 60, 25], video: { low: 3.5 * MB, med: 4.5 * MB, high: 5.5 * MB }, audio: { low: 128 * KB, med: 128 * KB, high: 160 * KB }, maxSeconds: 180 },
  shorts: { id: "shorts", formats: ["9:16", "1:1"], sides: [1080, 720], fps: [30, 60, 25, 24], video: { low: 6 * MB, med: 8 * MB, high: 12 * MB }, audio: { low: 128 * KB, med: 192 * KB, high: 256 * KB }, maxSeconds: 180 },
  feed: { id: "feed", formats: ["4:5", "1:1"], sides: [1080, 720], fps: [30, 25], video: { low: 3.5 * MB, med: 4.5 * MB, high: 5.5 * MB }, audio: { low: 96 * KB, med: 128 * KB, high: 160 * KB }, maxSeconds: 3600 },
  youtube: { id: "youtube", formats: ["16:9"], sides: [1080, 720], fps: [30, 60, 25, 24], video: { low: 8 * MB, med: 10 * MB, high: 12 * MB }, audio: { low: 128 * KB, med: 192 * KB, high: 256 * KB }, maxSeconds: 0 },
  youtube2k: { id: "youtube2k", formats: ["16:9"], sides: [1440], fps: [30, 60], video: { low: 16 * MB, med: 20 * MB, high: 24 * MB }, audio: { low: 128 * KB, med: 192 * KB, high: 256 * KB }, maxSeconds: 0 },
  youtube4k: { id: "youtube4k", formats: ["16:9"], sides: [2160], fps: [30, 60], video: { low: 35 * MB, med: 45 * MB, high: 60 * MB }, audio: { low: 192 * KB, med: 256 * KB, high: 320 * KB }, maxSeconds: 0 },
  x: { id: "x", formats: ["16:9", "1:1", "9:16"], sides: [1080, 720], fps: [30, 60], video: { low: 3 * MB, med: 5 * MB, high: 8 * MB }, audio: { low: 128 * KB, med: 128 * KB, high: 160 * KB }, maxSeconds: 140 },
  custom: { id: "custom", formats: ["9:16", "4:5", "1:1", "16:9"], sides: [1080, 720, 1440, 2160, 540], fps: [30, 60, 25, 24, 50], video: { low: 4 * MB, med: 8 * MB, high: 16 * MB }, audio: { low: 128 * KB, med: 160 * KB, high: 256 * KB }, maxSeconds: 0 },
};

export const TARGET_LABEL: Record<ExportTarget, () => string> = {
  tiktok: () => "TikTok",
  reels: () => "Instagram Reels",
  shorts: () => "YouTube Shorts",
  feed: () => t("Instagram-Feed"),
  youtube: () => "YouTube HD",
  youtube2k: () => "YouTube 2K",
  youtube4k: () => "YouTube 4K",
  x: () => "X (Twitter)",
  custom: () => t("Eigene Einstellungen"),
};

export const QUALITY_LABEL: Record<Quality, () => string> = { low: () => t("Niedrig"), med: () => t("Mittel"), high: () => t("Hoch") };

export const KIND_LABEL: Record<ExportKind, () => string> = {
  av: () => t("Video mit Ton"),
  video: () => t("Nur Video"),
  audio: () => t("Nur Ton (WAV)"),
  frame: () => t("Einzelbild (PNG)"),
};

/** Width and height for a shape and its short side, both even (the H.264 encoder takes only even sizes). */
export function sizeFor(format: Format, side: number): Resolution {
  const [a, b] = format.split(":").map(Number);
  const even = (x: number) => Math.max(2, Math.round(x / 2) * 2);
  if (a === b) return { w: even(side), h: even(side) };
  return a < b ? { w: even(side), h: even((side * b) / a) } : { w: even((side * a) / b), h: even(side) };
}

/**
 * Bitrate for a picture size and frame rate: the profile's value holds for its own best size at 30 fps and is scaled by
 * pixels per second (square root: bigger pictures and higher rates compress better than linearly).
 */
export function videoBitrate(p: ExportProfile, q: Quality, res: Resolution, fps: number): number {
  const base = sizeFor(p.formats[0], p.sides[0]);
  const k = Math.sqrt((res.w * res.h * fps) / (base.w * base.h * 30));
  return Math.round(Math.max(500 * KB, Math.min(80 * MB, p.video[q] * k)));
}

export interface ExportSettings {
  target: ExportTarget;
  quality: Quality;
  kind: ExportKind;
  /** Short side of the picture. */
  side: number;
  fps: 24 | 25 | 30 | 50 | 60;
  range: RangeMode;
  /** "scenes": first and last scene index (inclusive). */
  sceneFrom: number;
  sceneTo: number;
  /** "marks": in and out point, seconds of the video. */
  markIn: number;
  markOut: number;
  /** File name without extension. */
  name: string;
}

/** The target a project is made for (its platform and shape), the starting point of the export window. */
export function defaultTarget(format: Format, platform: string): ExportTarget {
  if (format === "16:9") return "youtube";
  if (format === "4:5") return "feed";
  if (format === "1:1") return "feed";
  return platform === "reels" ? "reels" : platform === "shorts" ? "shorts" : "tiktok";
}

export function defaultSettings(format: Format, platform: string, fps: number, name: string, total: number): ExportSettings {
  const target = defaultTarget(format, platform);
  const p = PROFILES[target];
  return {
    target,
    quality: "high",
    kind: "av",
    side: p.sides[0],
    fps: (p.fps as number[]).includes(fps) ? (fps as ExportSettings["fps"]) : p.fps[0],
    range: "all",
    sceneFrom: 0,
    sceneTo: 0,
    markIn: 0,
    markOut: Math.max(0, total),
    name,
  };
}

/** Settings made to fit a newly picked target: size and frame rate snap to what it offers. */
export function withTarget(s: ExportSettings, target: ExportTarget): ExportSettings {
  const p = PROFILES[target];
  return { ...s, target, side: p.sides.includes(s.side) ? s.side : p.sides[0], fps: p.fps.includes(s.fps) ? s.fps : p.fps[0] };
}

export interface ExportPlan {
  w: number;
  h: number;
  fps: number;
  videoBitrate: number;
  audioBitrate: number;
  /** Seconds of the video that go into the file. */
  from: number;
  to: number;
  kind: ExportKind;
  ext: "mp4" | "wav" | "png";
  /** File name with extension. */
  file: string;
  /** Things the creator should know before exporting (wrong shape for the platform, too long). */
  warnings: string[];
}

/** Clean file name: no characters a disk refuses, never empty. */
export function fileName(name: string, fallback = "video"): string {
  return (
    name
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 120) || fallback
  );
}

/**
 * What exactly to export: sizes, bitrates and the stretch of the video. `scenes` are the start and length of each scene
 * (Timeline.scenes), `total` the video's length; the frame kind exports the picture at `markIn`.
 */
export function planExport(s: ExportSettings, format: Format, scenes: { start: number; dur: number }[], total: number): ExportPlan {
  const p = PROFILES[s.target];
  const res = sizeFor(format, s.side);
  let from = 0;
  let to = total;
  if (s.range === "scenes" && scenes.length) {
    const a = Math.max(0, Math.min(scenes.length - 1, Math.min(s.sceneFrom, s.sceneTo)));
    const b = Math.max(0, Math.min(scenes.length - 1, Math.max(s.sceneFrom, s.sceneTo)));
    from = scenes[a].start;
    to = scenes[b].start + scenes[b].dur;
  } else if (s.range === "marks") {
    from = Math.max(0, Math.min(total, Math.min(s.markIn, s.markOut)));
    to = Math.max(0, Math.min(total, Math.max(s.markIn, s.markOut)));
  }
  if (s.kind === "frame") to = from;
  const warnings: string[] = [];
  if (!p.formats.includes(format)) warnings.push(t("{name} ist für {f} gemacht, das Video ist {g}. Es wird trotzdem im Format des Videos exportiert.", { name: TARGET_LABEL[s.target](), f: p.formats.join(" / "), g: format }));
  if (p.maxSeconds && to - from > p.maxSeconds && s.kind !== "frame" && s.kind !== "audio") warnings.push(t("{name} nimmt Videos bis {n} s, dieser Ausschnitt ist {m} s lang.", { name: TARGET_LABEL[s.target](), n: p.maxSeconds, m: Math.round(to - from) }));
  if (s.kind !== "frame" && to - from < 0.1) warnings.push(t("Der gewählte Bereich ist leer."));
  const ext = s.kind === "audio" ? "wav" : s.kind === "frame" ? "png" : "mp4";
  return {
    w: res.w,
    h: res.h,
    fps: s.fps,
    videoBitrate: videoBitrate(p, s.quality, res, s.fps),
    audioBitrate: p.audio[s.quality],
    from,
    to,
    kind: s.kind,
    ext,
    file: `${fileName(s.name)}.${ext}`,
    warnings,
  };
}

/** Rough file size in bytes (bitrate times length), for the window to show before exporting. */
export function estimateBytes(plan: ExportPlan): number {
  const secs = Math.max(0, plan.to - plan.from);
  if (plan.kind === "frame") return plan.w * plan.h * 0.6;
  if (plan.kind === "audio") return secs * 48000 * 2 * 2;
  return (secs * (plan.videoBitrate + (plan.kind === "av" ? plan.audioBitrate : 0))) / 8;
}

/** "1:05" / "1:05:03" from seconds, for the window and the timecode fields. */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}` : `${m}:${String(r).padStart(2, "0")}`;
}

/** Stereo 16-bit WAV of rendered sound (the "sound only" export). */
export function encodeWav(channels: Float32Array[], sampleRate: number): Blob {
  const n = channels[0]?.length ?? 0;
  const chs = Math.max(1, channels.length);
  const bytes = 44 + n * chs * 2;
  const buf = new ArrayBuffer(bytes);
  const v = new DataView(buf);
  const text = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  text(0, "RIFF");
  v.setUint32(4, bytes - 8, true);
  text(8, "WAVE");
  text(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, chs, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * chs * 2, true);
  v.setUint16(32, chs * 2, true);
  v.setUint16(34, 16, true);
  text(36, "data");
  v.setUint32(40, n * chs * 2, true);
  let o = 44;
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < chs; c++) {
      const x = Math.max(-1, Math.min(1, channels[c]?.[i] ?? 0));
      v.setInt16(o, x < 0 ? x * 0x8000 : x * 0x7fff, true);
      o += 2;
    }
  }
  return new Blob([buf], { type: "audio/wav" });
}
