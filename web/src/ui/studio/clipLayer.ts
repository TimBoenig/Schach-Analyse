// Photos and films from the media library as layers over the video: found, moved and resized with the mouse in the preview like a text
// or picture layer, dropped in as a picture-in-picture with a soft fade, or laid over the whole frame. Everything here is pure geometry on
// the clip's properties (fx/clipFx.ts); the editor only feeds it pointer positions and writes the result back.
import { placement, propAt, type ClipFx } from "./fx/clipFx";
import { setValue, type Curve } from "./fx/keyframes";
import type { StudioProject } from "./model";
import { visibleClips } from "./media/mediaFrames";
import type { MediaItem } from "./media/mediaLibrary";
import { clipLength, type TrackClip } from "./tracks";
import { fxOf } from "./fx/clipRender";

/** Where a clip sits in the picture: pivot, size, turn; `kt` is the key time at the playhead. */
export interface ClipBox {
  cx: number;
  cy: number;
  w: number;
  h: number;
  rot: number;
  /** Pivot and pivot share inside the box, needed to move corners with the turn. */
  px: number;
  py: number;
  ox: number;
  oy: number;
}

const rad = (deg: number) => (deg * Math.PI) / 180;
const rotate = (x: number, y: number, deg: number): [number, number] => {
  const c = Math.cos(rad(deg));
  const s = Math.sin(rad(deg));
  return [x * c - y * s, x * s + y * c];
};

/** The clip's box on a W x H picture at key time `kt` (source size sw x sh). */
export function clipBox(fx: ClipFx | undefined, kt: number, sw: number, sh: number, W: number, H: number): ClipBox {
  const P = placement(fx, kt, sw, sh, W, H);
  const [dx, dy] = rotate((0.5 - P.ox) * P.w, (0.5 - P.oy) * P.h, P.rotation);
  return { cx: P.px + dx, cy: P.py + dy, w: P.w, h: P.h, rot: P.rotation, px: P.px, py: P.py, ox: P.ox, oy: P.oy };
}

/** A point of the picture in the clip's own frame (0..w, 0..h from its top-left corner). */
export function toLocal(b: ClipBox, x: number, y: number): [number, number] {
  const [lx, ly] = rotate(x - b.px, y - b.py, -b.rot);
  return [lx + b.ox * b.w, ly + b.oy * b.h];
}

export const insideBox = (b: ClipBox, x: number, y: number): boolean => {
  const [lx, ly] = toLocal(b, x, y);
  return lx >= 0 && ly >= 0 && lx <= b.w && ly <= b.h;
};

/** The scale handle: the box's bottom-right corner on the picture. */
export function boxHandle(b: ClipBox): { x: number; y: number } {
  const [dx, dy] = rotate((1 - b.ox) * b.w, (1 - b.oy) * b.h, b.rot);
  return { x: b.px + dx, y: b.py + dy };
}

/** The four corners of the box on the picture, for the outline. */
export function boxCorners(b: ClipBox): [number, number][] {
  return [
    [0, 0],
    [b.w, 0],
    [b.w, b.h],
    [0, b.h],
  ].map(([x, y]) => {
    const [dx, dy] = rotate(x - b.ox * b.w, y - b.oy * b.h, b.rot);
    return [b.px + dx, b.py + dy] as [number, number];
  });
}

/** The topmost clip under a picture point (shares 0..1 of the picture), or null. `sizes` = source size of each library file. */
export function clipAt(
  project: Pick<StudioProject, "tracks" | "clips">,
  kinds: Map<string, MediaItem["kind"]>,
  sizes: (media: string) => [number, number],
  tk: number,
  sx: number,
  sy: number,
  W: number,
  H: number,
): TrackClip | null {
  const list = visibleClips(project, kinds, tk);
  for (let i = list.length - 1; i >= 0; i--) {
    const c = list[i];
    const [sw, sh] = sizes(c.media);
    const b = clipBox(fxOf(c.props), c.start + Math.max(0, tk - c.position), sw, sh, W, H);
    if (insideBox(b, sx * W, sy * H)) return c;
  }
  return null;
}

const round = (n: number) => Math.round(n * 1000) / 1000;

/** The clip's properties after its box was moved by (dx, dy) shares of the picture; keyframed values get a key at `kt`. */
export function moveFx(fx: ClipFx | undefined, kt: number, dx: number, dy: number, autoKey = true): ClipFx {
  const cur = fx ?? {};
  const set = (c: Curve | undefined, key: "x" | "y", d: number) => setValue(c, kt, round(propAt(cur, key, kt) + d), autoKey);
  return { ...cur, x: set(cur.x, "x", dx), y: set(cur.y, "y", dy) };
}

/** The clip's properties with its size scaled by `factor` (both axes together; a clip with its own width and height keeps its shape). */
export function scaleFx(fx: ClipFx | undefined, kt: number, factor: number, autoKey = true): ClipFx {
  const cur = fx ?? {};
  const f = Math.max(0.02, factor);
  const sx = propAt(cur, "scaleX", kt);
  const sy = cur.linked ? sx : propAt(cur, "scaleY", kt);
  const next = { ...cur, scaleX: setValue(cur.scaleX, kt, round(Math.min(6, sx * f)), autoKey) };
  return cur.linked ? next : { ...next, scaleY: setValue(cur.scaleY, kt, round(Math.min(6, sy * f)), autoKey) };
}

/** Ready-made places for a clip: the whole picture, a corner window, a half or the middle. */
export type ClipSpot = "full" | "tl" | "tr" | "bl" | "br" | "left" | "right" | "center";
export const CLIP_SPOTS: ClipSpot[] = ["full", "tl", "tr", "bl", "br", "left", "right", "center"];

/**
 * The properties for a clip at a spot, from its fit into the picture: `scale` of the fitted size (a window is about 38 % of the width,
 * a half 50 %). Positions are offsets from the centre in shares of the picture, so they hold at every video size.
 */
export function spotFx(spot: ClipSpot, sw: number, sh: number, W: number, H: number, fx?: ClipFx): ClipFx {
  const k = Math.min(W / sw, H / sh);
  const fw = (sw * k) / W; // fitted width as a share of the picture
  const fh = (sh * k) / H;
  const margin = 0.04;
  const keep = { ...(fx ?? {}) };
  delete keep.x;
  delete keep.y;
  delete keep.scaleX;
  delete keep.scaleY;
  delete keep.gravity;
  if (spot === "full") return { ...keep, linked: true };
  const portrait = H > W * 1.2;
  const share = spot === "left" || spot === "right" ? 0.5 : spot === "center" ? (portrait ? 0.8 : 0.55) : portrait ? 0.46 : 0.34;
  // Scale so the width is `share` of the picture, but never taller than 60 % of it.
  let s = share / fw;
  if (fh * s > 0.6) s = 0.6 / fh;
  const w = fw * s;
  const h = fh * s;
  const left = -((1 - w) / 2 - margin);
  const right = (1 - w) / 2 - margin;
  const top = -((1 - h) / 2 - margin * (W / H));
  const bottom = (1 - h) / 2 - margin * (W / H);
  const pos: Record<Exclude<ClipSpot, "full">, [number, number]> = {
    tl: [left, top],
    tr: [right, top],
    bl: [left, bottom],
    br: [right, bottom],
    left: [-0.25, 0],
    right: [0.25, 0],
    center: [0, 0],
  };
  const [x, y] = pos[spot];
  return { ...keep, linked: true, scaleX: round(s), x: round(x), y: round(y) };
}

/** Fades the clip in and out: opacity 0 to 1 over `secs` at the start and back to 0 at the end (key times in source seconds). */
export function withFades(fx: ClipFx | undefined, c: Pick<TrackClip, "start" | "end" | "props">, secs = 0.4): ClipFx {
  const len = clipLength(c);
  const s = Math.max(0.05, Math.min(secs, len / 3));
  const a = c.start;
  const end = a + len;
  return {
    ...(fx ?? {}),
    alpha: [
      { t: a, v: 0 },
      { t: a + s, v: 1 },
      { t: end - s, v: 1 },
      { t: end, v: 0 },
    ],
  };
}

/** Takes the fades off again (full opacity all the way). */
export function withoutFades(fx: ClipFx | undefined): ClipFx {
  const out = { ...(fx ?? {}) };
  delete out.alpha;
  return out;
}

export const hasFades = (fx: ClipFx | undefined): boolean => Array.isArray(fx?.alpha) && fx!.alpha.length > 1;

/**
 * A library item laid on the timeline as a layer over the video: a window in a corner with a rounded edge, a soft shadow and fades,
 * so it sits in the picture instead of covering it. Returns the properties for the new clip.
 */
export function layerFx(item: Pick<MediaItem, "width" | "height">, spot: ClipSpot, W: number, H: number, c: Pick<TrackClip, "start" | "end" | "props">): ClipFx {
  const base = spotFx(spot, item.width || W, item.height || H, W, H);
  if (spot === "full") return withFades(base, c);
  return withFades({ ...base, corner: 0.05 }, c);
}

/** Editor only: a dashed outline round the selected clip and a round scale handle on its bottom-right corner. */
export function paintClipOutline(ctx: CanvasRenderingContext2D, b: ClipBox): void {
  const u = Math.min(ctx.canvas.width, ctx.canvas.height) / 1080;
  const c = boxCorners(b);
  ctx.save();
  ctx.setLineDash([10 * u, 8 * u]);
  ctx.lineWidth = 3 * u;
  ctx.strokeStyle = "#8d9aff";
  ctx.beginPath();
  c.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.stroke();
  ctx.setLineDash([]);
  const h = boxHandle(b);
  ctx.beginPath();
  // At least 12 screen pixels across on a small preview, so the handle can be seen and hit with a finger.
  const shown = ctx.canvas.clientWidth > 0 ? ctx.canvas.clientWidth / ctx.canvas.width : 1;
  ctx.arc(h.x, h.y, Math.max(11 * u, 12 / shown), 0, Math.PI * 2);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}
