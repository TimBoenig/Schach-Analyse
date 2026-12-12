// Pictures over the video: a player's photo next to the board, the tournament
// hall at the start, a diagram from a book. Each one comes in with a scene and
// stays to another (so it follows the moves when the timing changes), fades,
// slides, zooms or pops in and can drift slowly like a documentary still.
// Timing is pure (tested); drawing takes decoded images from a small cache that
// the editor and the export fill from the browser's studio store.
import { loadAsset } from "./audioStore";
import { BRAND, BRAND_DOMAIN } from "../../brand";
import { locale, t } from "../../i18n";
import { bookmarkPath, bubblePath, heartPath, tapState } from "./engageIcons";
import { backOut, block, clamp01, easeOut, rgba, roundRect, SANS, SERIF } from "./draw2d";
import { INSERT_STYLES, paintInsert } from "./insertStyles";
import { paintMotion } from "./motion";
import { isMotion, MOTION, MOTION_STYLES, type MotionStyle } from "./motion/ids";
import { newId, type Overlay, type StudioProject, type TextStyle } from "./model";
import { safeArea, type SafeTarget } from "./safeZones";
import type { Timeline } from "./timeline";
import { paintHandle } from "./badgeLook";
import { isNeutral } from "./fx/clipFx";
import { drawClip } from "./fx/clipRender";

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

/** The apps' safe area of a phone video as shares of width and height; null for square and wide pictures. */
function safeFractions(W: number, H: number, target: SafeTarget) {
  const a = safeArea(W, H, target);
  if (!a.active) return null;
  return { left: a.left / W, right: a.right / W, top: a.top / H, bottom: a.bottom / H, cx: a.cx / W };
}

/** Where a new picture goes: one of the corners or the middle, at a sensible size for the format. */
export type OverlaySpot = "tl" | "tr" | "bl" | "br" | "center" | "left" | "right" | "full";
export const OVERLAY_SPOTS: OverlaySpot[] = ["tl", "tr", "bl", "br", "left", "center", "right", "full"];

export function spotPlace(spot: OverlaySpot, aspect: number, W: number, H: number, target: SafeTarget = "all"): Pick<Overlay, "x" | "y" | "size"> {
  // Size as a share of the width; the height follows the picture's own aspect.
  const portrait = H > W * 1.2;
  const small = portrait ? 0.42 : 0.24;
  const h = (size: number) => (size * W) / aspect / H;
  const margin = 0.04;
  const z = safeFractions(W, H, target);
  const corner = (x: 0 | 1, y: 0 | 1) => {
    const hh = h(small);
    // In a phone video the corners hang off the apps' safe area: under the top bar, above the caption block, left of the buttons below.
    if (z) return { size: small, x: x ? 1 - (y ? z.right : z.left) - small / 2 : z.left + small / 2, y: y ? 1 - z.bottom - hh / 2 : z.top + hh / 2 };
    return { size: small, x: x ? 1 - margin - small / 2 : margin + small / 2, y: y ? 1 - margin * (W / H) - hh / 2 : margin * (W / H) + hh / 2 };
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

/** Width to height of each text layer's box; the text is fitted into it, so a layer scales like a picture. */
// A whole-picture motion layer has no shape of its own (it takes the picture's); 9:16 stands in for its outline in the editor.
// shortcut: that outline is only right in a 9:16 video, upgrade overlayRect to take the format if dragging one by its edge matters.
const motionRecord = <T>(f: (st: MotionStyle) => T) => Object.fromEntries(MOTION_STYLES.map((st) => [st, f(st)])) as Record<MotionStyle, T>;
export const TEXT_ASPECT: Record<TextStyle, number> = { ...motionRecord((st) => MOTION[st].aspect || 9 / 16), lower: 5.4, title: 3.2, note: 1.9, quote: 2.3, tag: 4.6, logo: 4.2, comment: 3.4, follow: 4.4, counter: 2.4, engage: 3.8, ring: 1.15, bars: 1.7, versus: 3.4, eval: 3.6, rating: 3.2, streak: 3.4, check: 3.6, alert: 3.0, countdown: 1.15, badge: 1.0, headline: 5.4, ticker: 8, burst: 2.6, typed: 3.6, glitch: 3.0, marker: 3.4, slab: 5.0 };

type InsertStyle = (typeof INSERT_STYLES)[number];

/** Where the inserts sit by default: figures and rings above the middle, banners and chips low, inside the apps' safe area (`bottom`, `top` as shares of the height). */
function insertPlaces(cx: number, bottom: number, top: number, h: number): Record<InsertStyle, [number, number]> {
  const low = bottom - h / 2 - 0.03;
  return {
    ring: [cx, 0.3], bars: [cx, 0.3], versus: [cx, top + h / 2 + 0.04], eval: [cx, top + h / 2 + 0.04], rating: [cx, 0.24], streak: [cx, low], check: [cx, low],
    alert: [cx, 0.3], countdown: [cx, 0.3], badge: [cx, 0.28], headline: [cx, low], ticker: [cx, low], burst: [cx, 0.3], typed: [cx, top + h / 2 + 0.04], glitch: [cx, 0.3], marker: [cx, 0.3], slab: [cx, low],
  };
}

/** The text layers that come in with a scene: their words are edited with the scene's own texts (a template's cards are such layers). */
export const sceneTextLayers = (project: Pick<StudioProject, "overlays">, sceneId: string): Overlay[] => (project.overlays ?? []).filter((o) => o.kind === "text" && o.from === sceneId);

/** A new text layer at its usual place: name bars low left, titles in the middle, the logo low right. */
export function newTextOverlay(style: TextStyle, sceneId: string, W: number, H: number, text: string, sub = "", target: SafeTarget = "all"): Overlay {
  const portrait = H > W * 1.2;
  const z = safeFractions(W, H, target);
  if (isMotion(style)) {
    const meta = MOTION[style];
    const base = { id: newId("o"), kind: "text" as const, text, sub, textStyle: style, asset: "", name: "", from: sceneId, to: sceneId, delay: 0, anim: "fade" as const, fade: 0.12, frame: "none" as const, shadow: false, opacity: 1, caption: "" };
    if (!meta.aspect) return { ...base, x: 0.5, y: 0.5, size: 1 };
    // As wide as asked, but never wider or taller than the free area; then at its height, pushed back inside that area.
    const top = z ? z.top : 0.04 * (W / H);
    const bottom = 1 - (z ? z.bottom : 0.04 * (W / H));
    const size = Math.min(z ? 1 - z.left - z.right : 0.92, portrait ? meta.size * 1.9 : meta.size, ((bottom - top) * H * meta.aspect) / W);
    const hh = (size * W) / meta.aspect / H;
    return { ...base, x: z ? z.cx : 0.5, y: Math.max(top + hh / 2, Math.min(bottom - hh / 2, meta.y)), size };
  }
  const grow = (x: number) => Math.min(z ? 1 - z.left - z.right : 0.92, portrait ? x * 1.9 : x);
  const size = grow({ ...motionRecord(() => 0), lower: 0.36, title: 0.62, note: 0.26, quote: 0.4, tag: 0.17, logo: 0.2, comment: 0.42, follow: 0.36, counter: 0.26, engage: 0.46, ring: 0.3, bars: 0.5, versus: 0.62, eval: 0.5, rating: 0.4, streak: 0.5, check: 0.46, alert: 0.5, countdown: 0.24, badge: 0.26, headline: 0.7, ticker: 0.92, burst: 0.62, typed: 0.56, glitch: 0.58, marker: 0.6, slab: 0.42 }[style]);
  const h = (size * W) / TEXT_ASPECT[style] / H;
  const m = 0.04;
  // A phone video keeps name bars, tags and the logo inside the apps' safe area (the old spots sat under TikTok's caption and buttons).
  const place: Record<Exclude<TextStyle, MotionStyle>, [number, number]> = z
    ? {
        ...insertPlaces(z.cx, 1 - z.bottom, z.top, h),
        lower: [z.left + size / 2, 1 - z.bottom - h / 2 - 0.01],
        title: [z.cx, 0.45],
        note: [1 - z.left - size / 2, 0.3],
        quote: [0.5, 0.3],
        tag: [z.left + size / 2, z.top + h / 2 + 0.01],
        logo: [1 - z.right - size / 2, 1 - z.bottom - h / 2 - 0.01],
        comment: [z.cx, z.top + h / 2 + 0.03],
        follow: [z.cx, 1 - z.bottom - h / 2 - 0.02],
        counter: [z.cx, 0.24],
        engage: [z.cx, 1 - z.bottom - h / 2 - 0.02],
      }
    : {
        ...insertPlaces(0.5, 1 - m * (W / H), m * (W / H), h),
        lower: [m + size / 2, 1 - m * (W / H) - h / 2 - 0.04],
        title: [0.5, 0.5],
        note: [1 - m - size / 2, 0.3],
        quote: [0.5, 0.5],
        tag: [m + size / 2, m * (W / H) + h / 2],
        logo: [1 - m - size / 2, 1 - m * (W / H) - h / 2],
        comment: [m + size / 2, m * (W / H) + h / 2 + 0.02],
        follow: [0.5, 1 - m * (W / H) - h / 2 - 0.04],
        counter: [0.5, 0.3],
        engage: [0.5, 1 - m * (W / H) - h / 2 - 0.04],
      };
  const [x, y] = place[style];
  const anim = style === "lower" || style === "slab" || style === "headline" ? "slide" : style === "title" || style === "counter" ? "zoom" : ["tag", "note", "follow", "comment", "engage", "ring", "bars", "versus", "eval", "rating", "streak", "check", "badge", "countdown"].includes(style) ? "pop" : "fade";
  return { id: newId("o"), kind: "text", text, sub, textStyle: style, asset: "", name: "", from: sceneId, to: sceneId, delay: 0, x, y, size, anim, fade: 0.4, frame: "none", shadow: style !== "title", opacity: 1, caption: "" };
}

const isText = (o: Overlay) => o.kind === "text";
const aspectOf = (o: Overlay) => (isText(o) ? TEXT_ASPECT[o.textStyle ?? "lower"] : (() => {
  const img = images.get(o.asset);
  return img ? imageAspect(img) : 1.5;
})());

// ---------- images ----------

const images = new Map<string, ImageBitmap | HTMLImageElement>();
const loading = new Map<string, Promise<void>>();

/** Decodes the project's pictures once (kept for the session). Resolves when all are ready or failed. */
export function loadOverlayImages(project: StudioProject): Promise<void> {
  const want = [...new Set((project.overlays ?? []).filter((o) => !isText(o) && o.asset).map((o) => o.asset))].filter((id) => !images.has(id));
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
export function paintOverlays(ctx: CanvasRenderingContext2D, project: StudioProject, timeline: Timeline, tk: number, selected?: string | null, logo?: HTMLImageElement | null): void {
  const list = project.overlays;
  if (!list?.length) return;
  const { width: W, height: H } = ctx.canvas;
  const u = Math.min(W, H) / 1080;
  for (const o of list) {
    const st = overlayState(o, project, timeline, tk);
    if (!st) continue;
    const r = overlayRect(o, aspectOf(o), W, H);
    if (o.fx && !isNeutral(o.fx)) {
      // Clip properties on a layer (fx/clipFx.ts): the layer is painted alone into a picture-sized buffer and drawn back moved,
      // scaled, turned and through its effects, around its own centre.
      const buf = (fxLayer ??= document.createElement("canvas"));
      if (buf.width !== W || buf.height !== H) {
        buf.width = W;
        buf.height = H;
      } else buf.getContext("2d")!.clearRect(0, 0, W, H);
      paintOne(buf.getContext("2d")!, o, st, project, W, H, u, logo);
      drawClip(ctx, buf, { ...o.fx, fit: "stretch", gravity: "c" }, st.age, W, H, { pivot: [r.x + r.w / 2, r.y + r.h / 2] });
    } else paintOne(ctx, o, st, project, W, H, u, logo);
    if (selected === o.id) outline(ctx, r, u);
  }
}

let fxLayer: HTMLCanvasElement | null = null;

/** One picture or text layer with its own entrance animation. */
function paintOne(ctx: CanvasRenderingContext2D, o: Overlay, st: OverlayState, project: StudioProject, W: number, H: number, u: number, logo?: HTMLImageElement | null): void {
  const r = overlayRect(o, aspectOf(o), W, H);
  const img = isText(o) ? undefined : images.get(o.asset);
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
  if (isText(o)) {
    // A whole-picture motion layer takes the picture's own shape at the layer's size.
    const mh = isMotion(o.textStyle) && !MOTION[o.textStyle].aspect ? (r.w * H) / W : r.h;
    if (!paintMotion(o.textStyle, { ctx, main: o.text ?? "", sub: o.sub ?? "", w: r.w, h: mh, u, accent: project.style.accent, age: st.age, life: st.life })) paintText(ctx, o, r.w, r.h, u, project.style.accent, logo ?? null, k, st.age);
    ctx.restore();
    return;
  }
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
}

/** Editor only: the layer being edited gets a dashed outline, so it can be found and dragged. */
function outline(ctx: CanvasRenderingContext2D, r: { x: number; y: number; w: number; h: number }, u: number): void {
  ctx.save();
  ctx.setLineDash([10 * u, 8 * u]);
  ctx.lineWidth = 3 * u;
  ctx.strokeStyle = "#8d9aff";
  ctx.strokeRect(r.x - 6 * u, r.y - 6 * u, r.w + 12 * u, r.h + 12 * u);
  ctx.restore();
  // The corner handle: dragged, it scales the layer around its centre.
  paintHandle(ctx, r.x + r.w + 6 * u, r.y + r.h + 6 * u, u);
}

/** Where the scale handle of a selected layer sits, in picture pixels. */
export function overlayHandle(o: Overlay, W: number, H: number): { x: number; y: number } {
  const r = overlayRect(o, aspectOf(o), W, H);
  const u = Math.min(W, H) / 1080;
  return { x: r.x + r.w + 6 * u, y: r.y + r.h + 6 * u };
}

/** A text layer in its box (centre at 0,0). `k` is the entry progress: the name bar wipes in with it. */
function paintText(ctx: CanvasRenderingContext2D, o: Overlay, w: number, h: number, u: number, accent: string, logo: HTMLImageElement | null, k: number, age = 1e9): void {
  const x = -w / 2;
  const y = -h / 2;
  const main = o.text ?? "";
  const sub = o.sub ?? "";
  const shadow = () => {
    if (!o.shadow) return;
    ctx.shadowColor = "rgba(0,0,0,0.45)";
    ctx.shadowBlur = 30 * u;
    ctx.shadowOffsetY = 10 * u;
  };
  switch (o.textStyle ?? "lower") {
    case "lower": {
      // Broadcast name bar: accent edge first, then the bar wipes open behind it.
      const edge = Math.max(6 * u, h * 0.07);
      ctx.save();
      shadow();
      ctx.beginPath();
      ctx.rect(x, y, edge + (w - edge) * k, h);
      ctx.clip();
      roundRect(ctx, x, y, w, h, Math.min(10 * u, h * 0.12));
      ctx.fillStyle = "rgba(12,13,17,0.9)";
      ctx.fill();
      ctx.restore();
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, edge + (w - edge) * k, h);
      ctx.clip();
      ctx.fillStyle = accent;
      ctx.fillRect(x, y, edge, h);
      const pad = h * 0.2 + edge;
      const mainH = sub.trim() ? h * 0.36 : h * 0.44;
      const used = block(ctx, main, x + pad, y + h * (sub.trim() ? 0.14 : 0.24), w - pad - h * 0.2, 1, mainH, (sz) => `750 ${sz}px ${SANS}`, "#ffffff");
      block(ctx, sub, x + pad, y + h * 0.14 + used, w - pad - h * 0.2, 1, h * 0.22, (sz) => `500 ${sz}px ${SANS}`, "rgba(255,255,255,0.7)");
      ctx.restore();
      return;
    }
    case "title": {
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.6)";
      ctx.shadowBlur = 28 * u;
      const used = block(ctx, main, 0, y + h * 0.05, w, 2, h * (sub.trim() ? 0.34 : 0.42), (sz) => `400 ${sz}px ${SERIF}`, "#ffffff", "center");
      ctx.restore();
      if (sub.trim()) {
        ctx.fillStyle = accent;
        ctx.fillRect(-w * 0.06, y + h * 0.05 + used + h * 0.02, w * 0.12, Math.max(2 * u, h * 0.015));
        block(ctx, sub.toUpperCase(), 0, y + h * 0.1 + used + h * 0.04, w * 0.9, 1, h * 0.12, (sz) => `700 ${sz}px ${SANS}`, accent, "center");
      }
      return;
    }
    case "note": {
      // A paper note, a little crooked, with a strip of tape.
      ctx.rotate(-0.025);
      ctx.save();
      shadow();
      ctx.fillStyle = "#f7f1df";
      ctx.fillRect(x, y, w, h);
      ctx.restore();
      ctx.fillStyle = rgba(accent, 0.55);
      ctx.fillRect(-w * 0.14, y - h * 0.06, w * 0.28, h * 0.12);
      const pad = w * 0.08;
      const used = block(ctx, main, x + pad, y + h * 0.16, w - 2 * pad, 4, h * 0.17, (sz) => `650 ${sz}px ${SANS}`, "#1b1c20");
      block(ctx, sub, x + pad, y + h * 0.18 + used, w - 2 * pad, 2, h * 0.1, (sz) => `500 ${sz}px ${SANS}`, "rgba(27,28,32,0.62)");
      return;
    }
    case "quote": {
      ctx.save();
      shadow();
      roundRect(ctx, x, y, w, h, h * 0.06);
      ctx.fillStyle = "rgba(12,13,17,0.86)";
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = accent;
      ctx.font = `400 ${h * 0.5}px ${SERIF}`;
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      ctx.fillText("\u201C", x + w * 0.05, y + h * 0.46);
      const pad = w * 0.16;
      const used = block(ctx, main, x + pad, y + h * 0.14, w - pad - w * 0.07, 3, h * 0.15, (sz) => `italic 400 ${sz}px ${SERIF}`, "#ffffff");
      if (sub.trim()) block(ctx, "\u2014 " + sub, x + pad, y + h * 0.2 + used, w - pad - w * 0.07, 1, h * 0.09, (sz) => `600 ${sz}px ${SANS}`, "rgba(255,255,255,0.65)");
      return;
    }
    case "tag": {
      ctx.save();
      shadow();
      roundRect(ctx, x, y, w, h, h / 2);
      ctx.fillStyle = accent;
      ctx.fill();
      ctx.restore();
      ctx.save();
      block(ctx, main.toUpperCase(), 0, y + h * 0.2, w - h, 1, h * 0.42, (sz) => `800 ${sz}px ${SANS}`, "#0b0c10", "center");
      ctx.restore();
      return;
    }
    case "logo": {
      // The site's signature: logo, name and address on a dark glass chip.
      ctx.save();
      shadow();
      roundRect(ctx, x, y, w, h, h * 0.22);
      ctx.fillStyle = "rgba(12,13,17,0.78)";
      ctx.fill();
      ctx.restore();
      const ls = h * 0.62;
      let tx = x + h * 0.2;
      if (logo) {
        ctx.drawImage(logo, tx, -ls / 2, ls, ls);
        tx += ls + h * 0.16;
      }
      const room = w - (tx - x) - h * 0.2;
      block(ctx, main.trim() || BRAND, tx, y + h * 0.13, room, 1, h * 0.34, (sz) => `800 ${sz}px ${SANS}`, "#ffffff");
      block(ctx, sub.trim() || BRAND_DOMAIN, tx, y + h * 0.53, room, 1, h * 0.22, (sz) => `500 ${sz}px ${SANS}`, "rgba(255,255,255,0.66)");
      return;
    }
    case "comment": {
      // A viewer's comment the video answers: avatar dot, handle, the comment itself (ideas from HyperFrames' comment card).
      ctx.save();
      shadow();
      roundRect(ctx, x, y, w, h, h * 0.14);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.restore();
      const av = h * 0.3;
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(x + h * 0.12 + av / 2, y + h * 0.12 + av / 2, av / 2, 0, Math.PI * 2);
      ctx.fill();
      const name = sub.trim() || "@viewer";
      block(ctx, name.replace(/^@/, "").slice(0, 1).toUpperCase(), x + h * 0.12 + av / 2, y + h * 0.12 + av * 0.18, av, 1, av * 0.56, (sz) => `800 ${sz}px ${SANS}`, "#0b0c10", "center");
      const tx = x + h * 0.12 + av + h * 0.1;
      const room = w - (tx - x) - h * 0.12;
      block(ctx, name, tx, y + h * 0.13, room, 1, h * 0.14, (sz) => `700 ${sz}px ${SANS}`, "rgba(20,21,26,0.6)");
      block(ctx, main, tx, y + h * 0.34, room, 3, h * 0.17, (sz) => `600 ${sz}px ${SANS}`, "#14151a");
      return;
    }
    case "follow": {
      // A follow call: dark pill, handle, and an accent button that presses in once it has landed. No emoji.
      ctx.save();
      shadow();
      roundRect(ctx, x, y, w, h, h / 2);
      ctx.fillStyle = "rgba(12,13,17,0.9)";
      ctx.fill();
      ctx.restore();
      const bw = w * 0.36;
      const press = age > 0.7 && age < 0.9 ? 0.94 : 1;
      const done = age >= 0.9;
      ctx.save();
      ctx.translate(x + w - h * 0.14 - bw / 2, 0);
      ctx.scale(press, press);
      roundRect(ctx, -bw / 2, -h * 0.34, bw, h * 0.68, h * 0.34);
      ctx.fillStyle = done ? "rgba(255,255,255,0.16)" : accent;
      ctx.fill();
      block(ctx, done ? t("Gefolgt") : t("Folgen"), 0, -h * 0.2, bw * 0.86, 1, h * 0.3, (sz) => `800 ${sz}px ${SANS}`, done ? "#ffffff" : "#0b0c10", "center");
      ctx.restore();
      const room = w - bw - h * 0.6;
      block(ctx, main.trim() || BRAND, x + h * 0.42, y + h * (sub.trim() ? 0.16 : 0.27), room, 1, h * 0.36, (sz) => `800 ${sz}px ${SANS}`, "#ffffff");
      if (sub.trim()) block(ctx, sub, x + h * 0.42, y + h * 0.56, room, 1, h * 0.22, (sz) => `500 ${sz}px ${SANS}`, "rgba(255,255,255,0.66)");
      return;
    }
    case "engage": {
      // Like, comment, save: three round buttons that are tapped one after another (the heart bursts), with the ask beside them. No emoji.
      ctx.save();
      shadow();
      roundRect(ctx, x, y, w, h, h / 2);
      ctx.fillStyle = "rgba(12,13,17,0.9)";
      ctx.fill();
      ctx.restore();
      const d = h * 0.46;
      const gap = h * 0.1;
      const icons = [heartPath, bubblePath, bookmarkPath] as const;
      icons.forEach((path, i) => {
        const cx = x + h * 0.2 + d / 2 + i * (d + gap);
        const st = tapState(i, age);
        ctx.save();
        ctx.translate(cx, 0);
        ctx.scale(st.scale, st.scale);
        ctx.beginPath();
        ctx.arc(0, 0, d / 2, 0, Math.PI * 2);
        ctx.fillStyle = st.done ? accent : "rgba(255,255,255,0.14)";
        ctx.fill();
        path(ctx, 0, 0, d * 0.2);
        ctx.fillStyle = st.done ? "#0b0c10" : "#ffffff";
        ctx.fill();
        ctx.restore();
        if (st.ring >= 0 && st.ring < 1) {
          ctx.save();
          ctx.globalAlpha *= 1 - st.ring;
          ctx.strokeStyle = accent;
          ctx.lineWidth = Math.max(2, d * 0.06);
          ctx.beginPath();
          ctx.arc(cx, 0, d / 2 + st.ring * d * 0.55, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      });
      const tx = x + h * 0.2 + 3 * d + 2 * gap + h * 0.22;
      const room = w - (tx - x) - h * 0.26;
      const used = block(ctx, main, tx, y + h * (sub.trim() ? 0.2 : 0.3), room, sub.trim() ? 1 : 2, h * (sub.trim() ? 0.3 : 0.28), (sz) => `800 ${sz}px ${SANS}`, "#ffffff");
      if (sub.trim()) block(ctx, sub, tx, y + h * 0.2 + used, room, 1, h * 0.2, (sz) => `500 ${sz}px ${SANS}`, "rgba(255,255,255,0.68)");
      return;
    }
    case "counter": {
      // A number that counts up to its target in the first second, then holds (the text's own digits are the target).
      const { before, target, decimals, after } = counterParts(main);
      const p = easeOut(clamp01(age / 1));
      const shown = before + (target * p).toLocaleString(locale(), { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) + after;
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.6)";
      ctx.shadowBlur = 26 * u;
      const used = block(ctx, shown, 0, y + h * 0.02, w, 1, h * (sub.trim() ? 0.56 : 0.7), (sz) => `800 ${sz}px ${SANS}`, "#ffffff", "center");
      if (sub.trim()) block(ctx, sub.toUpperCase(), 0, y + h * 0.06 + used, w * 0.92, 1, h * 0.16, (sz) => `800 ${sz}px ${SANS}`, accent, "center");
      ctx.restore();
      return;
    }
    default:
      paintInsert(ctx, o.textStyle ?? "lower", main, sub, w, h, u, accent, age);
  }
}

/** The number in a counter text: "+350 Elo" counts from 0 to 350 and keeps "+" and " Elo" around it. */
export function counterParts(text: string): { before: string; target: number; decimals: number; after: string } {
  const m = /(-?\d+(?:[.,]\d+)?)/.exec(text);
  if (!m) return { before: text, target: 0, decimals: 0, after: "" };
  const raw = m[1].replace(",", ".");
  const decimals = raw.includes(".") ? raw.split(".")[1].length : 0;
  return { before: text.slice(0, m.index), target: Number(raw), decimals, after: text.slice(m.index + m[1].length) };
}

/** The topmost picture under a point of the picture (0..1), for dragging in the editor. */
export function overlayAt(project: StudioProject, timeline: Timeline, tk: number, sx: number, sy: number, W: number, H: number): Overlay | null {
  const list = project.overlays ?? [];
  for (let i = list.length - 1; i >= 0; i--) {
    const o = list[i];
    if (!overlayState(o, project, timeline, tk)) continue;
    const r = overlayRect(o, aspectOf(o), W, H);
    const px = sx * W;
    const py = sy * H;
    if (px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) return o;
  }
  return null;
}
