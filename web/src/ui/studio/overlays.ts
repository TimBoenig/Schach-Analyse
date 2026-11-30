// Pictures over the video: a player's photo next to the board, the tournament
// hall at the start, a diagram from a book. Each one comes in with a scene and
// stays to another (so it follows the moves when the timing changes), fades,
// slides, zooms or pops in and can drift slowly like a documentary still.
// Timing is pure (tested); drawing takes decoded images from a small cache that
// the editor and the export fill from the browser's studio store.
import { loadAsset } from "./audioStore";
import { clamp01, easeOut, backOut, roundRect, SANS } from "./draw2d";
import { newId, type Overlay, type StudioProject } from "./model";
import type { Timeline } from "./timeline";

export interface OverlayState {
  /** 0..1 visibility (fades included). */
  alpha: number;
  /** 0..1 progress of the entry animation. */
  enter: number;
  /** Seconds since it came in, and how long it stays in total. */
  age: number;
  life: number;
}

/** Start and end second of a picture in the video, or null when its scene is gone. */
export function overlayWindow(o: Overlay, project: StudioProject, timeline: Timeline): [number, number] | null {
  const a = project.scenes.findIndex((s) => s.id === o.from);
  if (a < 0 || !timeline.scenes[a]) return null;
  let b = project.scenes.findIndex((s) => s.id === o.to);
  if (b < a) b = a;
  const last = timeline.scenes[Math.min(b, timeline.scenes.length - 1)];
  const start = Math.min(timeline.scenes[a].start + o.delay, last.start + last.dur - 0.2);
  return [start, last.start + last.dur];
}

export function overlayState(o: Overlay, project: StudioProject, timeline: Timeline, tk: number): OverlayState | null {
  const w = overlayWindow(o, project, timeline);
  if (!w || tk < w[0] || tk >= w[1]) return null;
  const age = tk - w[0];
  const life = w[1] - w[0];
  const fade = Math.min(o.fade, life / 3);
  const alpha = fade > 0 ? Math.min(clamp01(age / fade), clamp01((life - age) / fade)) : 1;
  const enter = fade > 0 ? clamp01(age / Math.max(fade, 0.35)) : 1;
  return { alpha: alpha * o.opacity, enter, age, life };
}

/** Where a new picture goes: one of the corners or the middle, at a sensible size for the format. */
export type OverlaySpot = "tl" | "tr" | "bl" | "br" | "center" | "left" | "right" | "full";
export const OVERLAY_SPOTS: OverlaySpot[] = ["tl", "tr", "bl", "br", "left", "center", "right", "full"];

export function spotPlace(spot: OverlaySpot, aspect: number, W: number, H: number): Pick<Overlay, "x" | "y" | "size"> {
  // Size as a share of the width; the height follows the picture's own aspect.
  const portrait = H > W * 1.2;
  const small = portrait ? 0.42 : 0.24;
  const h = (size: number) => (size * W) / aspect / H;
  const margin = 0.04;
  const corner = (x: 0 | 1, y: 0 | 1) => {
    const hh = h(small);
    return { size: small, x: x ? 1 - margin - small / 2 : margin + small / 2, y: y ? 1 - margin * (W / H) - hh / 2 - (portrait ? 0.12 : 0) : margin * (W / H) + hh / 2 + (portrait ? 0.07 : 0) };
  };
  switch (spot) {
    case "tl":
      return corner(0, 0);
    case "tr":
      return corner(1, 0);
    case "bl":
      return corner(0, 1);
    case "br":
      return corner(1, 1);
    case "left":
      return { size: 0.4, x: 0.25, y: 0.5 };
    case "right":
      return { size: 0.4, x: 0.75, y: 0.5 };
    case "full": {
      // As large as fits whole into the picture.
      const size = Math.min(1, (aspect * H) / W);
      return { size, x: 0.5, y: 0.5 };
    }
    default:
      return { size: portrait ? 0.8 : 0.5, x: 0.5, y: 0.5 };
  }
}

export function newOverlay(asset: string, name: string, sceneId: string, place: Pick<Overlay, "x" | "y" | "size">): Overlay {
  return { id: newId("o"), asset, name, from: sceneId, to: sceneId, delay: 0, ...place, anim: "fade", fade: 0.4, frame: "round", shadow: true, opacity: 1, caption: "" };
}

// ---------- images ----------

const images = new Map<string, ImageBitmap | HTMLImageElement>();
const loading = new Map<string, Promise<void>>();

/** Decodes the project's pictures once (kept for the session). Resolves when all are ready or failed. */
export function loadOverlayImages(project: StudioProject): Promise<void> {
  const want = [...new Set((project.overlays ?? []).map((o) => o.asset))].filter((id) => !images.has(id));
  return Promise.all(
    want.map((id) => {
      let p = loading.get(id);
      if (!p) {
        p = loadAsset(id)
          .then(async (blob) => {
            if (blob) images.set(id, await decodeImage(blob));
          })
          .catch(() => undefined)
          .finally(() => loading.delete(id));
        loading.set(id, p);
      }
      return p;
    }),
  ).then(() => undefined);
}

export async function decodeImage(blob: Blob): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === "function") return createImageBitmap(blob);
  const img = new Image();
  img.src = URL.createObjectURL(blob);
  await img.decode();
  return img;
}

/** Registers a picture that was just added (no round trip through the store). */
export function rememberImage(id: string, img: ImageBitmap | HTMLImageElement): void {
  images.set(id, img);
}

export const overlayImage = (id: string) => images.get(id) ?? null;

const sizeOf = (img: ImageBitmap | HTMLImageElement): [number, number] => ("naturalWidth" in img ? [img.naturalWidth, img.naturalHeight] : [img.width, img.height]);
export const imageAspect = (img: ImageBitmap | HTMLImageElement): number => {
  const [w, h] = sizeOf(img);
  return w > 0 && h > 0 ? w / h : 1;
};

// ---------- drawing ----------

/** Picture rectangle of an overlay in pixels, before its animation. */
export function overlayRect(o: Overlay, aspect: number, W: number, H: number): { x: number; y: number; w: number; h: number } {
  const w = o.size * W;
  const h = o.frame === "circle" ? w : w / aspect;
  return { x: o.x * W - w / 2, y: o.y * H - h / 2, w, h };
}

/** Paints every picture that is on screen at second t, in list order (later ones on top). */
export function paintOverlays(ctx: CanvasRenderingContext2D, project: StudioProject, timeline: Timeline, tk: number, selected?: string | null): void {
  const list = project.overlays;
  if (!list?.length) return;
  const { width: W, height: H } = ctx.canvas;
  const u = Math.min(W, H) / 1080;
  for (const o of list) {
    const img = images.get(o.asset);
    const st = overlayState(o, project, timeline, tk);
    if (!st) continue;
    const aspect = img ? imageAspect(img) : 1.5;
    const r = overlayRect(o, aspect, W, H);
    ctx.save();
    ctx.globalAlpha = st.alpha;
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    const k = easeOut(st.enter);
    let scale = 1;
    let dx = 0;
    let dy = 0;
    if (o.anim === "slide") dx = (o.x < 0.5 ? -1 : 1) * (1 - k) * Math.min(W * 0.12, r.w * 0.4);
    else if (o.anim === "zoom") scale = 0.86 + 0.14 * k;
    else if (o.anim === "pop") scale = 0.6 + 0.4 * backOut(st.enter);
    ctx.translate(cx + dx, cy + dy);
    ctx.scale(scale, scale);
    const x = -r.w / 2;
    const y = -r.h / 2;
    const radius = o.frame === "circle" ? r.w / 2 : o.frame === "round" ? Math.min(r.w, r.h) * 0.05 : o.frame === "photo" ? 4 * u : 0;
    const pad = o.frame === "photo" ? Math.max(8 * u, r.w * 0.025) : 0;
    const shape = (inset: number) => {
      if (o.frame === "circle") {
        ctx.beginPath();
        ctx.arc(0, 0, r.w / 2 - inset, 0, Math.PI * 2);
      } else roundRect(ctx, x + inset, y + inset, r.w - 2 * inset, r.h - 2 * inset, Math.max(0, radius - inset));
    };
    if (o.shadow) {
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.45)";
      ctx.shadowBlur = 36 * u;
      ctx.shadowOffsetY = 12 * u;
      shape(0);
      ctx.fillStyle = o.frame === "photo" ? "#f6f4ee" : "rgba(0,0,0,0.6)";
      ctx.fill();
      ctx.restore();
    } else if (o.frame === "photo") {
      shape(0);
      ctx.fillStyle = "#f6f4ee";
      ctx.fill();
    }
    ctx.save();
    shape(pad);
    ctx.clip();
    if (img) {
      // Cover the frame (a circle crops the middle of the picture), drifting slowly in when asked.
      const drift = o.anim === "drift" ? 1 + 0.08 * clamp01(st.age / Math.max(1, st.life)) : 1;
      const [iw, ih] = sizeOf(img);
      const fw = r.w - 2 * pad;
      const fh = r.h - 2 * pad;
      const cover = Math.max(fw / iw, fh / ih) * drift;
      ctx.drawImage(img, -iw * cover / 2, -ih * cover / 2 + (o.anim === "drift" ? (1 - drift) * fh * 0.4 : 0), iw * cover, ih * cover);
    } else {
      ctx.fillStyle = "rgba(255,255,255,0.12)";
      ctx.fillRect(x, y, r.w, r.h);
    }
    ctx.restore();
    if (o.caption.trim()) {
      const size = Math.max(18 * u, Math.min(34 * u, r.w * 0.06));
      ctx.font = `600 ${size}px ${SANS}`;
      const tw = Math.min(ctx.measureText(o.caption).width, W * 0.9);
      const bh = size * 1.7;
      const by = o.frame === "circle" ? r.h / 2 + 14 * u : r.h / 2 - (o.frame === "photo" ? pad + bh * 0.2 : bh * 0.55);
      roundRect(ctx, -tw / 2 - size * 0.7, by, tw + size * 1.4, bh, bh / 2);
      ctx.fillStyle = "rgba(10,11,14,0.82)";
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(o.caption, 0, by + bh / 2, W * 0.9);
    }
    ctx.restore();
    // Editor only: the picture being edited gets a dashed outline, so it can be found and dragged.
    if (selected === o.id) {
      ctx.save();
      ctx.setLineDash([10 * u, 8 * u]);
      ctx.lineWidth = 3 * u;
      ctx.strokeStyle = "#8d9aff";
      ctx.strokeRect(r.x - 6 * u, r.y - 6 * u, r.w + 12 * u, r.h + 12 * u);
      ctx.restore();
    }
  }
}

/** The topmost picture under a point of the picture (0..1), for dragging in the editor. */
export function overlayAt(project: StudioProject, timeline: Timeline, tk: number, sx: number, sy: number, W: number, H: number): Overlay | null {
  const list = project.overlays ?? [];
  for (let i = list.length - 1; i >= 0; i--) {
    const o = list[i];
    if (!overlayState(o, project, timeline, tk)) continue;
    const img = images.get(o.asset);
    const r = overlayRect(o, img ? imageAspect(img) : 1.5, W, H);
    const px = sx * W;
    const py = sy * H;
    if (px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) return o;
  }
  return null;
}
