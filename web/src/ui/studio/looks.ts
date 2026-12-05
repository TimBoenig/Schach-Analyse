// Colour looks, film grain and vignette over the finished picture (the
// "grade" step of a film; the HyperFrames media notes call it the look). Built
// from blend modes instead of canvas filters, so Safari, which has none, shows
// the same picture as Chrome, and from a seeded noise tile, so the grain of a
// frame is the same in the preview and in the export.
import type { Look } from "./model";

interface LookRecipe {
  /** Washes laid over the picture in order: blend mode, colour, strength. */
  washes: [GlobalCompositeOperation, string, number][];
  /** Fully desaturated first (black and white looks). */
  mono?: boolean;
}

export const LOOK_RECIPES: Record<Exclude<Look, "none">, LookRecipe> = {
  warm: { washes: [["soft-light", "#ff9a3c", 0.32], ["multiply", "#fff1dc", 0.25]] },
  cool: { washes: [["soft-light", "#3c8dff", 0.3], ["screen", "#0b1a33", 0.25]] },
  // Shadows pushed to teal, highlights to orange: the poster grade of action films.
  teal: { washes: [["soft-light", "#007c89", 0.42], ["overlay", "#ff8a3d", 0.14]] },
  mono: { mono: true, washes: [["soft-light", "#808080", 0.2]] },
  film: { washes: [["soft-light", "#e8b878", 0.28], ["screen", "#1c1810", 0.35], ["multiply", "#f2ead8", 0.2]] },
  vivid: { washes: [["saturation", "#ff2a2a", 0.22], ["soft-light", "#ffffff", 0.18]] },
  noir: { mono: true, washes: [["multiply", "#9a9a9a", 0.5], ["soft-light", "#000000", 0.3]] },
};

let grainTile: HTMLCanvasElement | null = null;
const TILE = 256;

/** A tile of grey noise, seeded, made once. */
function tile(): HTMLCanvasElement | null {
  if (grainTile || typeof document === "undefined") return grainTile;
  grainTile = document.createElement("canvas");
  grainTile.width = grainTile.height = TILE;
  const c = grainTile.getContext("2d");
  if (!c) return null;
  const img = c.createImageData(TILE, TILE);
  let seed = 1234567;
  for (let i = 0; i < img.data.length; i += 4) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    const v = seed % 256;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  c.putImageData(img, 0, 0);
  return grainTile;
}

/** Where the grain tile sits in this film frame: a new pattern 24 times a second, the same one for the same second. */
export function grainOffset(tk: number): [number, number] {
  const f = Math.floor(tk * 24);
  return [(f * 97) % TILE, (f * 61 + 37) % TILE];
}

export function paintLook(ctx: CanvasRenderingContext2D, look: Look, grain: number, vignette: number, tk: number): void {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  ctx.save();
  if (look !== "none") {
    const r = LOOK_RECIPES[look];
    if (r.mono) {
      ctx.globalCompositeOperation = "saturation";
      ctx.fillStyle = "#808080";
      ctx.globalAlpha = 1;
      ctx.fillRect(0, 0, W, H);
    }
    for (const [mode, colour, strength] of r.washes) {
      ctx.globalCompositeOperation = mode;
      ctx.globalAlpha = strength;
      ctx.fillStyle = colour;
      ctx.fillRect(0, 0, W, H);
    }
  }
  if (vignette > 0) {
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.hypot(W, H) * 0.56);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(1, `rgba(0,0,0,${0.75 * vignette})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  const t = grain > 0 ? tile() : null;
  if (t) {
    const pattern = ctx.createPattern(t, "repeat");
    if (pattern) {
      const [ox, oy] = grainOffset(tk);
      ctx.globalCompositeOperation = "overlay";
      ctx.globalAlpha = 0.28 * grain;
      ctx.translate(-ox, -oy);
      // Grain the size of film grain at 1080p, not of screen pixels: drawn at 1.5x.
      ctx.scale(1.5, 1.5);
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, (W + TILE) / 1.5 + TILE, (H + TILE) / 1.5 + TILE);
    }
  }
  ctx.restore();
}
