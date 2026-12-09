// Draws a clip with its properties and effects onto the picture, and paints
// wipe transitions. Canvas2D only (no WebGL), so it runs in the preview, in the
// fast export and on phones the same way. Every effect is a pure function of
// the key time, so a frame looks identical however often it is painted.
import { EFFECT_SPECS, maskShape, paramAt, paramText, type ClipEffect } from "./clipEffects";
import { blendOp, placement, propAt, sanitizeFx, type ClipFx } from "./clipFx";
import { lumaAt, revealAt, transitionProgress, type TrackTransition, type WipeKind, isWipe } from "./clipTransitions";

export type Drawable = HTMLCanvasElement | HTMLImageElement | HTMLVideoElement | ImageBitmap | OffscreenCanvas;

/** Natural size of anything drawable. */
export function sizeOf(src: Drawable): [number, number] {
  if (typeof HTMLVideoElement !== "undefined" && src instanceof HTMLVideoElement) return [src.videoWidth, src.videoHeight];
  if (typeof HTMLImageElement !== "undefined" && src instanceof HTMLImageElement) return [src.naturalWidth || src.width, src.naturalHeight || src.height];
  return [(src as HTMLCanvasElement).width, (src as HTMLCanvasElement).height];
}

const pool = new Map<string, HTMLCanvasElement>();
/** A reusable scratch canvas of a size (one per slot name, so nested steps never paint over each other). */
function scratch(slot: string, w: number, h: number): HTMLCanvasElement {
  let c = pool.get(slot);
  if (!c) {
    c = document.createElement("canvas");
    pool.set(slot, c);
  }
  const iw = Math.max(1, Math.round(w));
  const ih = Math.max(1, Math.round(h));
  if (c.width !== iw || c.height !== ih) {
    c.width = iw;
    c.height = ih;
  } else c.getContext("2d")!.clearRect(0, 0, iw, ih);
  return c;
}

const hasFilter = (ctx: CanvasRenderingContext2D) => "filter" in ctx && typeof ctx.filter === "string";
const on = (e: ClipEffect) => e.on !== false;
/** Effects that become a CSS filter while the source is drawn into the layer. */
const FILTERED = new Set(["brightness", "saturation", "hue", "sepia", "negate", "blur"]);

/** The CSS filter chain of the colour effects at a key time, in stack order; px = pixels of a blur radius of 1. */
export function filterChain(effects: ClipEffect[], kt: number, px: number): string {
  const parts: string[] = [];
  for (const e of effects) {
    if (!on(e) || !FILTERED.has(e.kind)) continue;
    switch (e.kind) {
      case "brightness": {
        const b = paramAt(e, "brightness", kt);
        const c = paramAt(e, "contrast", kt);
        if (b !== 0) parts.push(`brightness(${(1 + b).toFixed(3)})`);
        if (c !== 1) parts.push(`contrast(${c.toFixed(3)})`);
        break;
      }
      case "saturation":
        parts.push(`saturate(${paramAt(e, "saturation", kt).toFixed(3)})`);
        break;
      case "hue":
        parts.push(`hue-rotate(${paramAt(e, "hue", kt).toFixed(1)}deg)`);
        break;
      case "sepia":
        parts.push(`sepia(${paramAt(e, "amount", kt).toFixed(3)})`);
        break;
      case "negate":
        parts.push(`invert(${paramAt(e, "amount", kt).toFixed(3)})`);
        break;
      case "blur": {
        const r = paramAt(e, "radius", kt) * px;
        if (r > 0.3) parts.push(`blur(${r.toFixed(1)}px)`);
        break;
      }
    }
  }
  return parts.join(" ");
}

/** Colour effects without canvas filters (older Safari): blend-mode washes that come close. */
function fallbackColour(c: CanvasRenderingContext2D, effects: ClipEffect[], kt: number, w: number, h: number): void {
  for (const e of effects) {
    if (!on(e)) continue;
    c.save();
    if (e.kind === "brightness") {
      const b = paramAt(e, "brightness", kt);
      c.globalCompositeOperation = b > 0 ? "lighter" : "source-atop";
      c.fillStyle = b > 0 ? `rgba(255,255,255,${b * 0.6})` : `rgba(0,0,0,${-b})`;
      c.fillRect(0, 0, w, h);
    } else if (e.kind === "saturation" && paramAt(e, "saturation", kt) < 1) {
      c.globalCompositeOperation = "saturation";
      c.globalAlpha = 1 - paramAt(e, "saturation", kt);
      c.fillStyle = "#808080";
      c.fillRect(0, 0, w, h);
    } else if (e.kind === "negate") {
      c.globalCompositeOperation = "difference";
      c.globalAlpha = paramAt(e, "amount", kt);
      c.fillStyle = "#ffffff";
      c.fillRect(0, 0, w, h);
    } else if (e.kind === "sepia") {
      c.globalCompositeOperation = "color";
      c.globalAlpha = paramAt(e, "amount", kt) * 0.8;
      c.fillStyle = "#a07850";
      c.fillRect(0, 0, w, h);
    }
    c.restore();
    // Washes paint over transparent parts too: cut them back to the clip's own shape is done by the caller (destination-in).
  }
}

function hexRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  const n = m ? parseInt(m[1], 16) : 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Small deterministic noise in 0..1. */
function hash(a: number, b: number): number {
  const x = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

let noiseTiles: HTMLCanvasElement[] | null = null;
/** Four grain tiles, cycled at 24 fps: film grain that moves without costing a random number per pixel each frame. */
function noiseTile(frame: number): HTMLCanvasElement {
  if (!noiseTiles) {
    noiseTiles = [0, 1, 2, 3].map((k) => {
      const c = document.createElement("canvas");
      c.width = c.height = 128;
      const x = c.getContext("2d")!;
      const img = x.createImageData(128, 128);
      for (let i = 0; i < 128 * 128; i++) {
        const v = Math.round(hash(i, k + 1) * 255);
        img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
        img.data[i * 4 + 3] = 255;
      }
      x.putImageData(img, 0, 0);
      return c;
    });
  }
  return noiseTiles[((frame % 4) + 4) % 4];
}

/** Pixel effects on a layer: chroma key and sharpen work on the pixels themselves. */
function pixelPass(c: CanvasRenderingContext2D, effects: ClipEffect[], kt: number, w: number, h: number): void {
  const key = effects.filter((e) => on(e) && (e.kind === "chromakey" || e.kind === "sharpen"));
  if (!key.length || w < 2 || h < 2) return;
  let img: ImageData;
  try {
    img = c.getImageData(0, 0, w, h);
  } catch {
    return; // A cross-origin picture cannot be read: the effect is skipped rather than the frame lost.
  }
  const d = img.data;
  for (const e of key) {
    if (e.kind === "chromakey") {
      const [kr, kg, kb] = hexRgb(paramText(e, "color"));
      const thr = paramAt(e, "threshold", kt) * 442;
      const soft = Math.max(1, paramAt(e, "softness", kt) * 442);
      for (let i = 0; i < d.length; i += 4) {
        const dist = Math.hypot(d[i] - kr, d[i + 1] - kg, d[i + 2] - kb);
        if (dist < thr) d[i + 3] = 0;
        else if (dist < thr + soft) d[i + 3] = Math.round(d[i + 3] * ((dist - thr) / soft));
      }
    } else {
      // Unsharp mask with a 3x3 cross: centre minus its neighbours, scaled by the amount.
      const a = paramAt(e, "amount", kt);
      if (a <= 0) continue;
      const src = new Uint8ClampedArray(d);
      const row = w * 4;
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          const i = y * row + x * 4;
          for (let ch = 0; ch < 3; ch++) {
            const v = src[i + ch] * (1 + 4 * a) - a * (src[i + ch - 4] + src[i + ch + 4] + src[i + ch - row] + src[i + ch + row]);
            d[i + ch] = v;
          }
        }
      }
    }
  }
  c.putImageData(img, 0, 0);
}

/** Builds the reveal mask of a wipe as an alpha picture of w x h (low resolution, smoothed when drawn up). */
const fields = new Map<string, Float32Array>();
export function wipeMask(kind: WipeKind, p: number, softness: number, w: number, h: number, invert = false): HTMLCanvasElement {
  const mw = Math.max(8, Math.min(480, Math.round(w)));
  const mh = Math.max(8, Math.round(mw * (h / Math.max(1, w))));
  const key = `${kind}|${mw}|${mh}`;
  let f = fields.get(key);
  if (!f) {
    f = new Float32Array(mw * mh);
    const aspect = w / Math.max(1, h);
    for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) f[y * mw + x] = lumaAt(kind, (x + 0.5) / mw, (y + 0.5) / mh, aspect);
    if (fields.size > 24) fields.clear();
    fields.set(key, f);
  }
  const c = scratch(`mask${invert ? "i" : ""}`, mw, mh);
  const x = c.getContext("2d")!;
  const img = x.createImageData(mw, mh);
  const soft = kind === "fade" ? 1 : softness;
  for (let i = 0; i < f.length; i++) {
    const r = revealAt(f[i], p, soft);
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = 255;
    img.data[i * 4 + 3] = Math.round((invert ? 1 - r : r) * 255);
  }
  x.putImageData(img, 0, 0);
  return c;
}

/** Composite effects on a layer, in stack order. */
function compositePass(c: CanvasRenderingContext2D, effects: ClipEffect[], kt: number, w: number, h: number, frame: number): void {
  const u = Math.min(w, h);
  for (const e of effects) {
    if (!on(e)) continue;
    switch (e.kind) {
      case "pixelate": {
        const size = paramAt(e, "size", kt);
        if (size <= 0.001) break;
        const block = Math.max(2, size * u * 0.12);
        const sw = Math.max(1, Math.round(w / block));
        const sh = Math.max(1, Math.round(h / block));
        const sm = scratch("pix", sw, sh);
        const sx = sm.getContext("2d")!;
        sx.imageSmoothingEnabled = true;
        sx.drawImage(c.canvas, 0, 0, sw, sh);
        c.save();
        c.globalCompositeOperation = "copy";
        c.imageSmoothingEnabled = false;
        c.drawImage(sm, 0, 0, w, h);
        c.restore();
        break;
      }
      case "tint": {
        c.save();
        c.globalCompositeOperation = "source-atop";
        c.globalAlpha = paramAt(e, "amount", kt);
        c.fillStyle = paramText(e, "color");
        c.fillRect(0, 0, w, h);
        c.restore();
        break;
      }
      case "shift":
      case "tape": {
        const amt = e.kind === "tape" ? paramAt(e, "amount", kt) : 1;
        const ox = e.kind === "tape" ? 0.006 * amt * w : paramAt(e, "x", kt) * w;
        const oy = e.kind === "tape" ? 0 : paramAt(e, "y", kt) * h;
        if (Math.abs(ox) < 0.3 && Math.abs(oy) < 0.3 && e.kind === "shift") break;
        rgbSplit(c, w, h, ox, oy);
        if (e.kind === "tape") {
          // VHS: rows that jitter sideways, scan lines and grain.
          waveRows(c, w, h, 0.004 * amt, 0.9, 6, kt, true);
          c.save();
          c.globalCompositeOperation = "source-atop";
          c.fillStyle = `rgba(0,0,0,${0.18 * amt})`;
          for (let y = 0; y < h; y += 4) c.fillRect(0, y, w, 1.5);
          grainOver(c, w, h, 0.35 * amt, frame);
          c.restore();
        }
        break;
      }
      case "wave": {
        const amp = paramAt(e, "amplitude", kt) * 0.05;
        if (amp <= 0) break;
        waveRows(c, w, h, amp, paramAt(e, "wavelength", kt), paramAt(e, "speed", kt), kt, false);
        break;
      }
      case "vignette": {
        const a = paramAt(e, "amount", kt);
        const g = c.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.25, w / 2, h / 2, Math.hypot(w, h) * 0.55);
        g.addColorStop(0, "rgba(0,0,0,0)");
        g.addColorStop(1, `rgba(0,0,0,${Math.min(1, a * 0.95)})`);
        c.save();
        c.globalCompositeOperation = "source-atop";
        c.fillStyle = g;
        c.fillRect(0, 0, w, h);
        c.restore();
        break;
      }
      case "grain":
        c.save();
        c.globalCompositeOperation = "source-atop";
        grainOver(c, w, h, paramAt(e, "amount", kt), frame);
        c.restore();
        break;
      case "bars": {
        const s = paramAt(e, "size", kt) * h;
        if (s <= 0) break;
        c.save();
        c.fillStyle = paramText(e, "color");
        c.fillRect(0, 0, w, s);
        c.fillRect(0, h - s, w, s);
        c.restore();
        break;
      }
      case "crop": {
        const l = paramAt(e, "left", kt) * w;
        const r = paramAt(e, "right", kt) * w;
        const tp = paramAt(e, "top", kt) * h;
        const b = paramAt(e, "bottom", kt) * h;
        if (l > 0) c.clearRect(0, 0, l, h);
        if (r > 0) c.clearRect(w - r, 0, r, h);
        if (tp > 0) c.clearRect(0, 0, w, tp);
        if (b > 0) c.clearRect(0, h - b, w, b);
        break;
      }
      case "mask": {
        const m = wipeMask(maskShape(e), paramAt(e, "progress", kt), paramAt(e, "softness", kt), w, h, paramText(e, "invert") === "yes");
        c.save();
        c.globalCompositeOperation = "destination-in";
        c.imageSmoothingEnabled = true;
        c.drawImage(m, 0, 0, w, h);
        c.restore();
        break;
      }
    }
  }
}

function grainOver(c: CanvasRenderingContext2D, w: number, h: number, amount: number, frame: number): void {
  if (amount <= 0) return;
  const pat = c.createPattern(noiseTile(frame), "repeat");
  if (!pat) return;
  c.globalAlpha = Math.min(1, amount * 0.5);
  c.globalCompositeOperation = "overlay";
  c.fillStyle = pat;
  c.fillRect(0, 0, w, h);
  c.globalAlpha = 1;
}

/** Red, green and blue drawn apart: each channel isolated by a multiply wash, added back with an offset. */
function rgbSplit(c: CanvasRenderingContext2D, w: number, h: number, ox: number, oy: number): void {
  const src = scratch("split-src", w, h);
  src.getContext("2d")!.drawImage(c.canvas, 0, 0);
  const ch = scratch("split-ch", w, h);
  const x = ch.getContext("2d")!;
  c.save();
  c.globalCompositeOperation = "copy";
  c.fillStyle = "rgba(0,0,0,0)";
  c.fillRect(0, 0, w, h);
  c.globalCompositeOperation = "lighter";
  const parts: [string, number, number][] = [
    ["#ff0000", -ox, -oy],
    ["#00ff00", 0, 0],
    ["#0000ff", ox, oy],
  ];
  for (const [col, dx, dy] of parts) {
    x.globalCompositeOperation = "copy";
    x.drawImage(src, 0, 0);
    x.globalCompositeOperation = "multiply";
    x.fillStyle = col;
    x.fillRect(0, 0, w, h);
    x.globalCompositeOperation = "destination-in";
    x.drawImage(src, 0, 0);
    c.drawImage(ch, dx, dy);
  }
  c.restore();
}

/** Rows of the layer shifted sideways along a sine (or by noise for tape jitter). */
function waveRows(c: CanvasRenderingContext2D, w: number, h: number, amp: number, wavelength: number, speed: number, kt: number, jitter: boolean): void {
  const src = scratch("wave", w, h);
  src.getContext("2d")!.drawImage(c.canvas, 0, 0);
  c.save();
  c.globalCompositeOperation = "copy";
  c.fillStyle = "rgba(0,0,0,0)";
  c.fillRect(0, 0, w, h);
  c.globalCompositeOperation = "source-over";
  const band = Math.max(2, Math.round(h / 240));
  const frame = Math.floor(kt * 24);
  for (let y = 0; y < h; y += band) {
    const dx = jitter
      ? (hash(Math.floor(y / (band * 6)), frame) - 0.5) * 2 * amp * w * (hash(frame, 3) > 0.7 ? 3 : 1)
      : Math.sin((y / h / Math.max(0.02, wavelength)) * Math.PI * 2 + kt * speed * Math.PI * 2) * amp * w;
    c.drawImage(src, 0, y, w, band, dx, y, w, band);
  }
  c.restore();
}

export interface DrawOpts {
  /** Natural size of the source when it cannot be read (a canvas that is resized later). */
  srcW?: number;
  srcH?: number;
  /**
   * For a full-picture layer (fit "stretch") that holds one small thing (a picture or text layer): the point in pixels it scales and
   * turns around, instead of the picture's centre; x/y still move it in shares of the picture.
   */
  pivot?: [number, number];
}

/**
 * Draws `source` onto the picture with its clip properties at key time `kt`: fitted, scaled, anchored, moved, rotated, sheared, faded,
 * and run through its effect stack. Without properties the clip is simply fitted into the picture.
 */
export function drawClip(ctx: CanvasRenderingContext2D, source: Drawable, fxRaw: ClipFx | Record<string, unknown> | null | undefined, kt: number, W = ctx.canvas.width, H = ctx.canvas.height, opts: DrawOpts = {}): void {
  const fx = fxOf(fxRaw);
  const [nw, nh] = sizeOf(source);
  const sw = opts.srcW ?? nw;
  const sh = opts.srcH ?? nh;
  if (!(sw > 0 && sh > 0)) return;
  let P = placement(fx, kt, sw, sh, W, H);
  if (opts.pivot) {
    const [qx, qy] = opts.pivot;
    P = { ...P, px: qx + propAt(fx, "x", kt) * W, py: qy + propAt(fx, "y", kt) * H, ox: qx / W, oy: qy / H };
  }
  if (P.alpha <= 0.001 || Math.abs(P.w) < 0.5 || Math.abs(P.h) < 0.5) return;
  const effects = (fx?.effects ?? []).filter(on);
  let layer: Drawable = source;
  if (fx?.crop) {
    // The cut-off edges are taken from the source itself, so the rest is fitted and moved like a picture of its own.
    const [c0, c1, c2, c3] = fx.crop;
    const cw = Math.max(1, Math.round(nw * (1 - c0 - c2)));
    const ch = Math.max(1, Math.round(nh * (1 - c1 - c3)));
    const cc = scratch("crop", cw, ch);
    cc.getContext("2d")!.drawImage(source as CanvasImageSource, nw * c0, nh * c1, nw * (1 - c0 - c2), nh * (1 - c1 - c3), 0, 0, cw, ch);
    source = cc;
    layer = cc;
  }
  let pad = 0;
  if (effects.length) {
    // The layer is the clip at its drawn size (capped, so a clip zoomed to 600 % does not allocate a giant canvas).
    const cap = Math.max(W, H) * 1.5;
    const q = Math.min(1, cap / Math.max(P.w, P.h));
    const lw = Math.max(1, Math.round(P.w * q));
    const lh = Math.max(1, Math.round(P.h * q));
    const outer = effects.some((e) => e.kind === "glow" || e.kind === "outline" || e.kind === "blur");
    // Room around the clip for a glow, an outline or a blur that bleeds out.
    pad = outer ? Math.round(Math.min(lw, lh) * 0.08) + 4 : 0;
    const lc = scratch("layer", lw + 2 * pad, lh + 2 * pad);
    const c = lc.getContext("2d")!;
    const fchain = hasFilter(c) ? filterChain(effects, kt, Math.min(lw, lh) * 0.03) : "";
    c.save();
    if (fchain) c.filter = fchain;
    c.drawImage(source as CanvasImageSource, pad, pad, lw, lh);
    c.restore();
    if (!hasFilter(c)) {
      fallbackColour(c, effects, kt, lc.width, lc.height);
      c.save();
      c.globalCompositeOperation = "destination-in";
      c.drawImage(source as CanvasImageSource, pad, pad, lw, lh);
      c.restore();
    }
    pixelPass(c, effects, kt, lc.width, lc.height);
    compositePass(c, effects, kt, lc.width, lc.height, Math.floor(kt * 24));
    layer = lc;
  }
  ctx.save();
  ctx.globalAlpha *= P.alpha;
  ctx.translate(P.px, P.py);
  if (P.rotation) ctx.rotate((P.rotation * Math.PI) / 180);
  if (P.shearX || P.shearY) ctx.transform(1, P.shearY, P.shearX, 1, 0, 0);
  const k = pad ? P.w / ((layer as HTMLCanvasElement).width - 2 * pad) : 1;
  const dx = -P.ox * P.w - pad * k;
  const dy = -P.oy * P.h - pad * k;
  const dw = P.w + 2 * pad * k;
  const dh = P.h + 2 * pad * k;
  const u = Math.min(W, H);
  for (const e of effects) {
    if (e.kind === "shadow") {
      ctx.shadowColor = withAlpha(paramText(e, "color"), paramAt(e, "opacity", kt));
      ctx.shadowBlur = paramAt(e, "blur", kt) * u * 0.06;
      ctx.shadowOffsetX = paramAt(e, "x", kt) * W;
      ctx.shadowOffsetY = paramAt(e, "y", kt) * H;
    } else if (e.kind === "outline") {
      const ow = paramAt(e, "width", kt) * u * 0.015;
      if (ow > 0.3) {
        const sil = silhouette(layer as CanvasImageSource, paramText(e, "color"), sizeOf(layer));
        for (let a = 0; a < 12; a++) {
          const ang = (a / 12) * Math.PI * 2;
          ctx.drawImage(sil, dx + Math.cos(ang) * ow, dy + Math.sin(ang) * ow, dw, dh);
        }
      }
    }
  }
  // Rounded corners cut the picture only, so a shadow (drawn first from the plain rounded shape) still falls outside it.
  const rad = Math.min(0.5, fx?.corner ?? 0) * Math.min(P.w, P.h);
  const bx = -P.ox * P.w;
  const by = -P.oy * P.h;
  const roundBox = () => {
    ctx.beginPath();
    ctx.roundRect(bx, by, P.w, P.h, rad);
  };
  const keepOp = ctx.globalCompositeOperation;
  ctx.globalCompositeOperation = blendOp(fx?.blend);
  if (rad > 0.5) {
    if (ctx.shadowColor !== "transparent" && ctx.shadowColor !== "rgba(0, 0, 0, 0)") {
      roundBox();
      ctx.fillStyle = "#000";
      ctx.fill();
      ctx.shadowColor = "transparent";
    }
    ctx.save();
    roundBox();
    ctx.clip();
    ctx.drawImage(layer as CanvasImageSource, dx, dy, dw, dh);
    ctx.restore();
  } else ctx.drawImage(layer as CanvasImageSource, dx, dy, dw, dh);
  ctx.globalCompositeOperation = keepOp;
  ctx.shadowColor = "transparent";
  for (const e of effects) {
    if (e.kind !== "glow") continue;
    const amt = paramAt(e, "amount", kt);
    if (amt <= 0) continue;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha *= amt * 0.7;
    if (hasFilter(ctx)) ctx.filter = `blur(${(paramAt(e, "radius", kt) * u * 0.03).toFixed(1)}px) brightness(1.2)`;
    ctx.drawImage(layer as CanvasImageSource, dx, dy, dw, dh);
    ctx.restore();
  }
  ctx.restore();
}

function withAlpha(hex: string, a: number): string {
  const [r, g, b] = hexRgb(hex);
  return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, a))})`;
}

function silhouette(src: CanvasImageSource, colour: string, [w, h]: [number, number]): HTMLCanvasElement {
  const c = scratch("sil", w, h);
  const x = c.getContext("2d")!;
  x.drawImage(src, 0, 0);
  x.globalCompositeOperation = "source-in";
  x.fillStyle = colour;
  x.fillRect(0, 0, w, h);
  x.globalCompositeOperation = "source-over";
  return c;
}

const fxCache = new WeakMap<object, ClipFx | undefined>();
/** Clip properties from a stored clip (TrackClip.props is untyped JSON): checked once per object and kept. */
export function fxOf(raw: ClipFx | Record<string, unknown> | null | undefined): ClipFx | undefined {
  if (!raw) return undefined;
  if (fxCache.has(raw)) return fxCache.get(raw);
  const fx = sanitizeFx(raw);
  fxCache.set(raw, fx);
  return fx;
}

/**
 * Paints `to` revealed over `from` by a wipe at progress p (0 = only `from`, 1 = only `to`). Both are full pictures of the canvas'
 * size; the result replaces what the canvas holds.
 */
export function paintWipe(ctx: CanvasRenderingContext2D, from: CanvasImageSource, to: CanvasImageSource, kind: WipeKind, p: number, softness = 0.08): void {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  ctx.save();
  ctx.globalCompositeOperation = "copy";
  ctx.drawImage(from, 0, 0, W, H);
  ctx.restore();
  if (p <= 0) return;
  if (kind === "fade") {
    ctx.save();
    ctx.globalAlpha = Math.min(1, p);
    ctx.drawImage(to, 0, 0, W, H);
    ctx.restore();
    return;
  }
  const top = scratch("wipe-top", W, H);
  const tc = top.getContext("2d")!;
  tc.drawImage(to, 0, 0, W, H);
  tc.globalCompositeOperation = "destination-in";
  tc.imageSmoothingEnabled = true;
  tc.drawImage(wipeMask(kind, p, softness, W, H), 0, 0, W, H);
  tc.globalCompositeOperation = "source-over";
  ctx.drawImage(top, 0, 0);
}

/** A transition between two free clips at timeline second tk: `below` and `above` are the two clips' finished pictures. */
export function paintTrackTransition(ctx: CanvasRenderingContext2D, below: CanvasImageSource, above: CanvasImageSource, tr: TrackTransition, tk: number): void {
  const p = transitionProgress(tr, tk);
  if (p === null) return;
  const kind: WipeKind = isWipe(tr.kind) ? tr.kind : "fade";
  paintWipe(ctx, below, above, kind, p, tr.softness ?? 0.08);
}

/** Labels for the effects list (re-exported so the panels import from one place). */
export { EFFECT_SPECS };
