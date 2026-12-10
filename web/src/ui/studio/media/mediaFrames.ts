// The free clips of the timeline (tracks.ts) in the picture and in the sound:
// films and pictures from the media library are drawn over the chess scenes,
// lowest track first and the top track last (in front), and the sound of films
// and audio files is mixed with the music and the voice. The preview keeps one
// muted video element per clip running in step with the playhead; the export
// seeks every film to the exact frame before each picture is painted, so the
// file matches the timeline frame for frame. The sound of every clip is played
// from decoded buffers through the studio's own mix (audio.ts), in the preview
// and in the export alike.
import type { StudioProject } from "../model";
import { clipEnd, clipLength, type Track, type TrackClip } from "../tracks";
import { mediaFile, type MediaItem } from "./mediaLibrary";
import { seekVideo } from "./probe";
import { clampSpeed, sourceTime, volumeAt, volumeEnvelope } from "../fx/clipFx";
import { eqFilters, type FilterSpec } from "../fx/soundEq";
import { type Drawable, drawClip, fxOf, paintTrackTransition } from "../fx/clipRender";

const snaps = new Map<string, HTMLCanvasElement>();
/** A copy of the canvas as it is now (one reusable buffer per name). */
function snapshotOf(ctx: CanvasRenderingContext2D, name: string): HTMLCanvasElement {
  let c = snaps.get(name);
  if (!c) snaps.set(name, (c = document.createElement("canvas")));
  if (c.width !== ctx.canvas.width || c.height !== ctx.canvas.height) {
    c.width = ctx.canvas.width;
    c.height = ctx.canvas.height;
  }
  const x = c.getContext("2d")!;
  x.globalCompositeOperation = "copy";
  x.drawImage(ctx.canvas, 0, 0);
  return c;
}

/** One clip's sound in the mix: buffer, video second it starts at, second of the file it starts from, length, level. */
export interface ClipSound {
  buf: AudioBuffer;
  t: number;
  offset: number;
  dur: number;
  vol: number;
  /** Playback rate (the clip's speed, 1 = normal); `dur` is in timeline seconds, so the file stretch played is dur * rate. */
  rate?: number;
  /** Volume curve as [seconds since the clip's start, factor] points (fx/clipFx.ts volumeEnvelope); `vol` is then the level without it. */
  env?: [number, number][];
  /** Tone filters of the clip (fx/soundEq.ts eqFilters), applied before its volume. */
  eq?: FilterSpec[];
}

const num = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);

/** The track a clip lies on. */
const trackOf = (project: Pick<StudioProject, "tracks">, c: TrackClip): Track | undefined => project.tracks?.find((x) => x.id === c.track);

/** Whether a clip runs at video second `tk`. */
export const clipActive = (c: TrackClip, tk: number): boolean => tk >= c.position && tk < clipEnd(c);

/** The second of the source file a clip shows at video second `tk` (normal speed; speed changes come from the clip's effects). */
export const sourceSecond = (c: TrackClip, tk: number): number => sourceTime(fxOf(c.props), Math.max(0, Math.min(clipLength(c), tk - c.position)), c.start, c.end);

/**
 * The picture clips at `tk`, in drawing order: lowest track first, the first track of the list (top, in front) last. Clips of
 * audio tracks, hidden tracks and library files that are no picture are left out.
 */
export function visibleClips(project: Pick<StudioProject, "tracks" | "clips">, kinds: Map<string, MediaItem["kind"]>, tk: number): TrackClip[] {
  const order = new Map((project.tracks ?? []).map((tr, i) => [tr.id, i]));
  return (project.clips ?? [])
    .filter((c) => {
      const tr = trackOf(project, c);
      const kind = kinds.get(c.media);
      return !!tr && tr.kind === "video" && !tr.hidden && (kind === "video" || kind === "image") && clipActive(c, tk);
    })
    .sort((a, b) => (order.get(b.track) ?? 0) - (order.get(a.track) ?? 0));
}

/** The level of a clip's sound: its own volume property (1 = as recorded), never above 2. */
export const clipVolume = (c: TrackClip): number => Math.max(0, Math.min(2, volumeAt(fxOf(c.props), c.start)));

/** The sound plan of every clip with sound: films on video tracks and audio clips, without muted tracks. */
export function clipSounds(project: Pick<StudioProject, "tracks" | "clips">, items: Map<string, MediaItem>, buffers: Map<string, AudioBuffer>): ClipSound[] {
  const out: ClipSound[] = [];
  for (const c of project.clips ?? []) {
    const tr = trackOf(project, c);
    const item = items.get(c.media);
    const buf = buffers.get(c.media);
    if (!tr || tr.muted || !item || !item.hasAudio || !buf) continue;
    const fx = fxOf(c.props);
    if (fx?.audioOff) continue;
    // Backwards and time-remapped clips would need a reversed buffer: they are silent rather than wrong.
    if (fx?.reverse || (Array.isArray(fx?.time) && fx.time.length > 1)) continue;
    const dur = clipLength(c);
    const animated = (Array.isArray(fx?.volume) && fx.volume.length > 1) || !!fx?.fadeIn || !!fx?.fadeOut;
    const vol = animated ? 1 : clipVolume(c);
    if (vol <= 0) continue;
    out.push({ buf, t: c.position, offset: c.start, dur, vol, ...(fx?.speed && fx.speed !== 1 ? { rate: clampSpeed(fx.speed) } : {}), ...(animated ? { env: volumeEnvelope(fx, c.start, dur) } : {}) });
    const eq = eqFilters(fx?.eq);
    if (eq.length) out[out.length - 1].eq = eq;
  }
  return out.sort((a, b) => a.t - b.t);
}

/** Library files whose sound a project needs (films and audio files on unmuted tracks). */
export function soundFiles(project: Pick<StudioProject, "tracks" | "clips">, items: Map<string, MediaItem>): string[] {
  const ids = new Set<string>();
  for (const c of project.clips ?? []) {
    const tr = trackOf(project, c);
    if (tr && !tr.muted && items.get(c.media)?.hasAudio && !fxOf(c.props)?.audioOff) ids.add(c.media);
  }
  return [...ids];
}

/** Where a picture of w×h goes in a W×H frame when it is fitted inside it (the editor's default "fit"). */
export function fitRect(w: number, h: number, W: number, H: number, mode: "fit" | "fill" | "stretch" = "fit"): { x: number; y: number; w: number; h: number } {
  if (mode === "stretch" || !(w > 0 && h > 0)) return { x: 0, y: 0, w: W, h: H };
  const k = mode === "fill" ? Math.max(W / w, H / h) : Math.min(W / w, H / h);
  return { x: (W - w * k) / 2, y: (H - h * k) / 2, w: w * k, h: h * k };
}

/** A clip's picture with the simple properties (position, scale, alpha, rotation): used until the clip effects draw it. */
export function drawClipPlain(ctx: CanvasRenderingContext2D, src: CanvasImageSource, sw: number, sh: number, c: TrackClip): void {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  const p = c.props ?? {};
  const fit = p.fit === "fill" || p.fit === "stretch" ? p.fit : "fit";
  const r = fitRect(sw, sh, W, H, fit);
  const sx = num(p.scaleX, 1);
  const sy = num(p.scaleY, 1);
  const alpha = Math.max(0, Math.min(1, num(p.alpha, 1)));
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(W / 2 + num(p.x, 0) * W, H / 2 + num(p.y, 0) * H);
  ctx.rotate((num(p.rotation, 0) * Math.PI) / 180);
  ctx.scale(sx, sy);
  ctx.drawImage(src, r.x - W / 2, r.y - H / 2, r.w, r.h);
  ctx.restore();
}

/** Draws a clip with the clip effects, when they are there; returns false to fall back to drawClipPlain. */
export type ClipPainter = (ctx: CanvasRenderingContext2D, src: CanvasImageSource, c: TrackClip, localSec: number, sw: number, sh: number) => boolean;
let painter: ClipPainter | null = null;
/** The clip effects (fx/clipFx.ts) hand in how they draw a clip. */
export const setClipPainter = (p: ClipPainter | null): void => {
  painter = p;
};

export class MediaFrames {
  private items = new Map<string, MediaItem>();
  private urls = new Map<string, string>();
  private pictures = new Map<string, HTMLImageElement>();
  private videos = new Map<string, HTMLVideoElement>();
  private destroyed = false;
  /** Called when a film frame or picture became ready (the paused preview repaints). */
  onReady: (() => void) | null = null;

  /** Item kinds by file id, for visibleClips. */
  get kinds(): Map<string, MediaItem["kind"]> {
    return new Map([...this.items].map(([k, v]) => [k, v.kind]));
  }

  /** Natural size of a library file the project's clips use (the drawn size when it is not known yet). */
  sizeOf(media: string): [number, number] {
    const it = this.items.get(media);
    return [it?.width || 0, it?.height || 0];
  }

  /** Opens what the project's clips need (object URLs, pictures, one video element per film clip) and closes the rest. */
  async sync(project: Pick<StudioProject, "clips">, library: MediaItem[]): Promise<void> {
    const byFile = new Map(library.filter((m) => !m.source).map((m) => [m.id, m]));
    const clips = project.clips ?? [];
    const needFiles = new Set(clips.map((c) => c.media).filter((id) => byFile.has(id)));
    this.items = new Map([...needFiles].map((id) => [id, byFile.get(id)!]));
    for (const id of needFiles) {
      if (this.urls.has(id)) continue;
      const blob = await mediaFile(id);
      if (this.destroyed) return;
      if (!blob) continue;
      this.urls.set(id, URL.createObjectURL(blob));
      if (byFile.get(id)?.kind === "image") {
        const img = new Image();
        img.src = this.urls.get(id)!;
        this.pictures.set(id, img);
        // Waited for, so the first exported frame already shows the picture.
        await img.decode().catch(() => undefined);
        this.onReady?.();
      }
    }
    for (const c of clips) {
      if (this.items.get(c.media)?.kind !== "video" || this.videos.has(c.id) || !this.urls.has(c.media)) continue;
      const v = document.createElement("video");
      v.muted = true;
      v.playsInline = true;
      v.preload = "auto";
      v.src = this.urls.get(c.media)!;
      v.addEventListener("seeked", () => this.onReady?.());
      v.addEventListener("loadeddata", () => this.onReady?.());
      this.videos.set(c.id, v);
    }
    const clipIds = new Set(clips.map((c) => c.id));
    for (const [id, v] of this.videos) {
      if (clipIds.has(id) && this.items.has(clips.find((c) => c.id === id)!.media)) continue;
      v.pause();
      v.removeAttribute("src");
      v.load();
      this.videos.delete(id);
    }
    for (const [id, url] of this.urls) {
      if (needFiles.has(id)) continue;
      URL.revokeObjectURL(url);
      this.urls.delete(id);
      this.pictures.delete(id);
    }
  }

  /** Preview: films run along with the playhead while playing and show the exact frame when paused. */
  live(project: Pick<StudioProject, "tracks" | "clips">, tk: number, playing: boolean): void {
    const shown = new Set(visibleClips(project, this.kinds, tk).map((c) => c.id));
    for (const c of project.clips ?? []) {
      const v = this.videos.get(c.id);
      if (!v) continue;
      if (!shown.has(c.id)) {
        if (!v.paused) v.pause();
        continue;
      }
      const want = sourceSecond(c, tk);
      if (playing) {
        if (v.paused) {
          v.currentTime = want;
          void v.play().catch(() => undefined);
        } else if (Math.abs(v.currentTime - want) > 0.25) v.currentTime = want;
      } else {
        if (!v.paused) v.pause();
        if (Math.abs(v.currentTime - want) > 1 / 60 && !v.seeking) v.currentTime = want;
      }
    }
  }

  /** Export: every film on screen at `tk` is moved to its exact frame before the picture is painted. */
  async exact(project: Pick<StudioProject, "tracks" | "clips">, tk: number): Promise<void> {
    for (const c of visibleClips(project, this.kinds, tk)) {
      const v = this.videos.get(c.id);
      if (!v) continue;
      if (v.readyState < 1) {
        await new Promise<void>((r) => {
          v.addEventListener("loadedmetadata", () => r(), { once: true });
          window.setTimeout(r, 5000);
        });
      }
      try {
        await seekVideo(v, sourceSecond(c, tk));
      } catch {
        // a frame that will not come is skipped, the export goes on
      }
    }
  }

  /** Draws the picture clips at `tk` over what is on the canvas. */
  paint(ctx: CanvasRenderingContext2D, project: Pick<StudioProject, "tracks" | "clips"> & Partial<Pick<StudioProject, "transitions">>, tk: number): void {
    for (const c of visibleClips(project, this.kinds, tk)) {
      const item = this.items.get(c.media);
      if (!item) continue;
      let src: Drawable | null = null;
      let sw = item.width;
      let sh = item.height;
      if (item.kind === "image") {
        const img = this.pictures.get(c.media);
        if (img?.complete && img.naturalWidth) {
          src = img;
          sw = img.naturalWidth;
          sh = img.naturalHeight;
        }
      } else {
        const v = this.videos.get(c.id);
        if (v && v.readyState >= 2) {
          src = v;
          sw = v.videoWidth || sw;
          sh = v.videoHeight || sh;
        }
      }
      if (!src) continue;
      const local = tk - c.position;
      // A transition lying on this clip's track blends the clip in over what is below it (fx/clipTransitions.ts).
      const tr = (project.transitions ?? []).find((w) => w.track === c.track && tk >= w.position && tk < w.position + w.duration && w.position < clipEnd(c) && w.position + w.duration > c.position);
      if (tr) {
        const below = snapshotOf(ctx, "below");
        this.drawOne(ctx, c, src, sw, sh, local);
        const above = snapshotOf(ctx, "above");
        paintTrackTransition(ctx, below, above, tr, tk);
      } else this.drawOne(ctx, c, src, sw, sh, local);
    }
  }

  private drawOne(ctx: CanvasRenderingContext2D, c: TrackClip, src: Drawable, sw: number, sh: number, local: number): void {
    if (painter?.(ctx, src, c, local, sw, sh)) return;
    // Key time of the clip: its in-point plus the seconds since it came on the timeline (fx/clipFx.ts).
    if (c.props) drawClip(ctx, src, fxOf(c.props), c.start + Math.max(0, local), ctx.canvas.width, ctx.canvas.height, { srcW: sw, srcH: sh });
    else drawClipPlain(ctx, src, sw, sh, c);
  }

  /** Decoded sound of every file the project's clips need, decoded once and kept (`decode` = the audio context's). */
  private sounds = new Map<string, AudioBuffer>();
  async soundBuffers(project: Pick<StudioProject, "tracks" | "clips">, library: MediaItem[], decode: (d: ArrayBuffer) => Promise<AudioBuffer>): Promise<Map<string, AudioBuffer>> {
    const items = new Map(library.filter((m) => !m.source).map((m) => [m.id, m]));
    for (const id of soundFiles(project, items)) {
      if (this.sounds.has(id)) continue;
      const blob = await mediaFile(id);
      if (!blob) continue;
      try {
        this.sounds.set(id, await decode(await blob.arrayBuffer()));
      } catch {
        // no decodable sound in it
      }
    }
    return this.sounds;
  }

  /** The project's clip sounds for the mix. */
  async mix(project: Pick<StudioProject, "tracks" | "clips">, library: MediaItem[], decode: (d: ArrayBuffer) => Promise<AudioBuffer>): Promise<ClipSound[]> {
    const buffers = await this.soundBuffers(project, library, decode);
    return clipSounds(project, new Map(library.filter((m) => !m.source).map((m) => [m.id, m])), buffers);
  }

  pauseAll(): void {
    for (const v of this.videos.values()) if (!v.paused) v.pause();
  }

  destroy(): void {
    this.destroyed = true;
    for (const v of this.videos.values()) {
      v.pause();
      v.removeAttribute("src");
      v.load();
    }
    this.videos.clear();
    for (const url of this.urls.values()) URL.revokeObjectURL(url);
    this.urls.clear();
    this.pictures.clear();
    this.sounds.clear();
  }
}
