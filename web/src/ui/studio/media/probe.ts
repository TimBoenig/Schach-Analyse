// Looks at a file once when it is imported, in the browser: kind, length and
// size from a video, audio or image element, a small thumbnail (a frame a bit
// into a film, the picture itself, or the drawn waveform of a sound file) and
// the waveform peaks from the decoded sound. Also makes the filmstrip of
// thumbnails the trim window shows along its range bar.
import type { MediaKind, Probed } from "./mediaLibrary";
import { computePeaks, drawWaveform, type Peaks } from "./waveform";

const THUMB_W = 240;
/** Films bigger than this are not decoded for their waveform (it would need all of their sound in memory at once). */
const WAVE_MAX_BYTES = 400_000_000;

function once<T extends Event>(el: EventTarget, ok: string, fail = "error", ms = 15000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => done(() => reject(new Error("timeout"))), ms);
    const okFn = (e: Event) => done(() => resolve(e as T));
    const failFn = () => done(() => reject(new Error(fail)));
    function done(fn: () => void) {
      window.clearTimeout(timer);
      el.removeEventListener(ok, okFn);
      el.removeEventListener(fail, failFn);
      fn();
    }
    el.addEventListener(ok, okFn);
    el.addEventListener(fail, failFn);
  });
}

/** A small JPEG of a picture source at THUMB_W wide (or less), as a data URL. */
export function thumbOf(src: CanvasImageSource, w: number, h: number, width = THUMB_W): string {
  if (!(w > 0 && h > 0)) return "";
  const k = Math.min(1, width / w);
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w * k));
  c.height = Math.max(1, Math.round(h * k));
  const g = c.getContext("2d");
  if (!g) return "";
  g.drawImage(src, 0, 0, c.width, c.height);
  try {
    return c.toDataURL("image/jpeg", 0.72);
  } catch {
    return "";
  }
}

/** The waveform of a sound file drawn as its thumbnail. */
export function waveThumb(peaks: Peaks, duration: number, color = "#7c8cff"): string {
  const c = document.createElement("canvas");
  c.width = THUMB_W;
  c.height = 135;
  const g = c.getContext("2d");
  if (!g) return "";
  g.fillStyle = "#161a2b";
  g.fillRect(0, 0, c.width, c.height);
  drawWaveform(g, peaks, { x: 6, y: 14, w: c.width - 12, h: c.height - 28 }, 0, Math.max(0.01, duration), color);
  return c.toDataURL("image/jpeg", 0.8);
}

async function decodePeaks(file: Blob): Promise<{ peaks: Peaks; duration: number } | null> {
  if (typeof OfflineAudioContext === "undefined") return null;
  try {
    const buf = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(await file.arrayBuffer());
    const chans = Array.from({ length: buf.numberOfChannels }, (_, i) => buf.getChannelData(i));
    return { peaks: computePeaks(chans, buf.sampleRate), duration: buf.duration };
  } catch {
    // a film without a sound track, or a codec the browser cannot decode as sound
    return null;
  }
}

/** Seeks a video element and waits until the frame is there. */
export async function seekVideo(v: HTMLVideoElement, at: number): Promise<void> {
  const want = Math.max(0, Math.min(at, (v.duration || at) - 0.01));
  if (Math.abs(v.currentTime - want) < 0.004 && v.readyState >= 2) return;
  const p = once(v, "seeked");
  v.currentTime = want;
  await p;
}

export async function probeFile(file: File, kind: MediaKind): Promise<Probed> {
  const url = URL.createObjectURL(file);
  try {
    if (kind === "image") {
      const img = new Image();
      img.src = url;
      await img.decode();
      return { kind, duration: 0, width: img.naturalWidth, height: img.naturalHeight, hasAudio: false, thumb: thumbOf(img, img.naturalWidth, img.naturalHeight), peaks: null };
    }
    if (kind === "audio") {
      const wave = await decodePeaks(file);
      let duration = wave?.duration ?? 0;
      if (!wave) {
        const a = new Audio();
        a.preload = "metadata";
        a.src = url;
        await once(a, "loadedmetadata");
        duration = Number.isFinite(a.duration) ? a.duration : 0;
        if (!duration) throw new Error("unreadable");
      }
      return { kind, duration, width: 0, height: 0, hasAudio: true, thumb: wave ? waveThumb(wave.peaks, duration) : "", peaks: wave?.peaks ?? null };
    }
    const v = document.createElement("video");
    v.muted = true;
    v.playsInline = true;
    v.preload = "auto";
    v.src = url;
    await once(v, "loadedmetadata");
    const duration = Number.isFinite(v.duration) ? v.duration : 0;
    const width = v.videoWidth;
    const height = v.videoHeight;
    // A frame a little into the film: the very first one is often black.
    let thumb = "";
    try {
      await seekVideo(v, Math.min(1, duration * 0.1));
      thumb = thumbOf(v, width, height);
    } catch {
      thumb = "";
    }
    v.removeAttribute("src");
    v.load();
    const wave = file.size <= WAVE_MAX_BYTES ? await decodePeaks(file) : null;
    const hasAudio = !!wave && wave.peaks.data.some((x) => x > 2);
    if (!width || !height) throw new Error("no picture");
    return { kind, duration, width, height, hasAudio, thumb, peaks: hasAudio ? wave!.peaks : null };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** `n` thumbnails evenly spread over `from`..`to` of a film (the trim window's filmstrip). */
export async function filmstrip(file: Blob, from: number, to: number, n: number, height = 54): Promise<string[]> {
  const url = URL.createObjectURL(file);
  const v = document.createElement("video");
  v.muted = true;
  v.playsInline = true;
  v.preload = "auto";
  v.src = url;
  const out: string[] = [];
  try {
    await once(v, "loadedmetadata");
    const w = Math.max(1, Math.round((v.videoWidth / Math.max(1, v.videoHeight)) * height));
    for (let i = 0; i < n; i++) {
      await seekVideo(v, from + ((to - from) * (i + 0.5)) / n);
      out.push(thumbOf(v, v.videoWidth, v.videoHeight, w));
    }
  } catch {
    // whatever was made so far
  } finally {
    v.removeAttribute("src");
    v.load();
    URL.revokeObjectURL(url);
  }
  return out;
}
