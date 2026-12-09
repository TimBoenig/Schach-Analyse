// The move rating badge (Brilliant, Mistake …) over the square of the last move: one look for the whole video, changeable in the
// editor (size, ring, entrance, label, on/off) and movable with the mouse in the preview. The default is the analysis page's badge:
// the round symbol alone on the top right corner of the square.

import { backOut, clamp01, rgba, roundRect, SANS } from "./draw2d";

export type BadgeRing = "none" | "white" | "dark" | "accent";
export const BADGE_RINGS: BadgeRing[] = ["none", "white", "dark", "accent"];
export type BadgeAnim = "pop" | "fade" | "none";
export const BADGE_ANIMS: BadgeAnim[] = ["pop", "fade", "none"];

export interface BadgeLook {
  /** Rating badges shown at all. */
  show: boolean;
  /** Size relative to the analysis page's badge (1 = like there). */
  size: number;
  /** Shift from the default spot as a share of the picture's width and height. */
  dx: number;
  dy: number;
  ring: BadgeRing;
  anim: BadgeAnim;
  /** The rating's name in a small pill under the symbol. */
  label: boolean;
}

export const BADGE_LOOK_DEFAULT: BadgeLook = { show: true, size: 1, dx: 0, dy: 0, ring: "none", anim: "pop", label: false };
export const BADGE_SIZE_MIN = 0.3;
export const BADGE_SIZE_MAX = 4;

export function isBadgeLookDefault(l: BadgeLook): boolean {
  return (Object.keys(BADGE_LOOK_DEFAULT) as (keyof BadgeLook)[]).every((k) => l[k] === BADGE_LOOK_DEFAULT[k]);
}

/** Reads a stored look; anything missing or wrong falls back to the default, so old projects keep working. */
export function normalizeBadgeLook(raw: unknown): BadgeLook {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
  const d = BADGE_LOOK_DEFAULT;
  return {
    show: typeof o.show === "boolean" ? o.show : d.show,
    size: num(o.size, BADGE_SIZE_MIN, BADGE_SIZE_MAX, d.size),
    dx: num(o.dx, -1, 1, d.dx),
    dy: num(o.dy, -1, 1, d.dy),
    ring: BADGE_RINGS.includes(o.ring as BadgeRing) ? (o.ring as BadgeRing) : d.ring,
    anim: BADGE_ANIMS.includes(o.anim as BadgeAnim) ? (o.anim as BadgeAnim) : d.anim,
    label: typeof o.label === "boolean" ? o.label : d.label,
  };
}

/** Where the badge was painted last, in picture pixels: lets the editor hit it and drag it (never used in the export). */
export interface BadgeBox {
  cx: number;
  cy: number;
  /** Half the symbol's size. */
  r: number;
  /** Centre without the look's shift: dragging stores the difference to this. */
  homeX: number;
  homeY: number;
}
let box: BadgeBox | null = null;
let selected = false;
export const badgeBox = (): BadgeBox | null => box;
export const resetBadgeBox = (): void => {
  box = null;
};
/** The editor selects the badge (outline and a corner handle are painted around it). */
export const setBadgeSelected = (on: boolean): void => {
  selected = on;
};

/** The corner handle of a selected badge or layer: where the mouse grabs to scale. */
export const handleOf = (cx: number, cy: number, r: number): { x: number; y: number } => ({ x: cx + r * 0.72, y: cy + r * 0.72 });

/** Draws the handle square at a point (pixels). */
export function paintHandle(ctx: CanvasRenderingContext2D, x: number, y: number, u: number): void {
  ctx.save();
  // At the small preview size the handle must stay big enough to grab.
  const s = Math.max(16 * u, 10);
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#8d9aff";
  ctx.lineWidth = Math.max(3 * u, 1.5);
  ctx.setLineDash([]);
  ctx.fillRect(x - s / 2, y - s / 2, s, s);
  ctx.strokeRect(x - s / 2, y - s / 2, s, s);
  ctx.restore();
}

/**
 * Paints the badge of the last move; `name` is the rating's label for the optional pill. `cx0, cy0` is the default centre and `size0` the default size in the current coordinates
 * (the 3D pass uses pixels, the reel board its own units); the drawing itself happens in picture pixels, so its look is the same
 * in every view.
 */
export function drawBadge(ctx: CanvasRenderingContext2D, img: HTMLImageElement, cx0: number, cy0: number, size0: number, look: BadgeLook, name: string, age: number, accent: string): void {
  const m = ctx.getTransform();
  const scale = Math.hypot(m.a, m.b) || 1;
  const home = m.transformPoint(new DOMPoint(cx0, cy0));
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  const cx = home.x + look.dx * W;
  const cy = home.y + look.dy * H;
  const size = size0 * scale * look.size;
  const u = Math.min(W, H) / 1080;
  box = { cx, cy, r: size / 2, homeX: home.x, homeY: home.y };
  const t = clamp01(age / (look.anim === "pop" ? 0.4 : 0.3));
  const k = look.anim === "pop" ? backOut(t) : 1;
  const alpha = look.anim === "none" ? 1 : look.anim === "fade" ? t : clamp01(t * 3);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (selected) {
    ctx.save();
    ctx.setLineDash([10 * u + 3, 8 * u + 2]);
    ctx.lineWidth = Math.max(3 * u, 1.5);
    ctx.strokeStyle = "#8d9aff";
    ctx.beginPath();
    ctx.arc(cx, cy, size / 2 + 8 * u, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    const h = handleOf(cx, cy, size / 2 + 8 * u);
    paintHandle(ctx, h.x, h.y, u);
  }
  if (k <= 0 || alpha <= 0) {
    ctx.restore();
    return;
  }
  ctx.globalAlpha = alpha;
  ctx.translate(cx, cy);
  ctx.scale(k, k);
  ctx.shadowColor = "rgba(0,0,0,0.5)";
  ctx.shadowBlur = size * 0.18;
  if (look.ring !== "none") {
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.58, 0, Math.PI * 2);
    ctx.fillStyle = look.ring === "white" ? "#ffffff" : look.ring === "dark" ? "#0b0d12" : accent;
    ctx.fill();
  }
  ctx.drawImage(img, -size / 2, -size / 2, size, size);
  ctx.shadowBlur = 0;
  if (look.label) {
    const fs = Math.max(14 * u, size * 0.3);
    ctx.font = `700 ${fs}px ${SANS}`;
    const text = name.toUpperCase();
    const w = ctx.measureText(text).width + fs * 1.1;
    const h = fs * 1.55;
    const y = size * (look.ring === "none" ? 0.58 : 0.68);
    roundRect(ctx, -w / 2, y, w, h, h / 2);
    ctx.fillStyle = rgba("#0b0d12", 0.86);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, 0, y + h / 2 + fs * 0.04);
  }
  ctx.restore();
}
