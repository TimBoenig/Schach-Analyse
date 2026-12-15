// The film look of every promo video (a plan's "film": false turns it off): what makes the picture read as shot with a camera
// instead of drawn by a game engine. Marble and wood on the board, long soft shadows and a polished floor's reflections under
// the pieces, then the lens: depth of field around the hero, bloom on the lights, a dark grade, vignette and grain.
import { rnd, TAU } from "../src/ui/studio/motion/kit";
import { project, type Cam } from "../src/ui/studio/motion/worldFx";

const W = 1080;
const H = 1920;
type Pt = { x: number; y: number };
const canvas = (w: number, h: number) => Object.assign(document.createElement("canvas"), { width: w, height: h });

/** Where the lens focuses this frame (canvas pixels) and how tall the sharp band is; set by the hero piece. */
export const lens = { y: H * 0.55, band: H * 0.16, done: false };
export function resetLens() {
  lens.y = H * 0.55;
  lens.band = H * 0.16;
  lens.done = false;
}
/** The hero's spot on the picture (in the painter's own coordinates) becomes the focus. */
export function focus(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  const m = ctx.getTransform();
  lens.y = m.b * x + m.d * y + m.f;
  lens.band = Math.max(H * 0.13, size * 0.75 * Math.hypot(m.c, m.d));
}

const S = 128;
let stone: [HTMLCanvasElement, HTMLCanvasElement] | null = null;
/** Two 4 x 4 sheets of square tiles around mid grey (laid over a square's colour with "overlay"): veined marble, grained wood. */
function sheets(): [HTMLCanvasElement, HTMLCanvasElement] {
  if (stone) return stone;
  const make = (paint: (g: CanvasRenderingContext2D, n: number) => void) => {
    const cv = canvas(S * 6, S * 6);
    const g = cv.getContext("2d")!;
    g.fillStyle = "#808080";
    g.fillRect(0, 0, cv.width, cv.height);
    paint(g, cv.width);
    return cv;
  };
  const marble = make((g, n) => {
    // soft clouds first, then veins: wandering lines, each with a faint wide halo
    g.filter = "blur(18px)";
    for (let i = 0; i < 90; i++) {
      g.fillStyle = rnd(i, 311) < 0.5 ? "rgba(255,255,255,0.16)" : "rgba(0,0,0,0.2)";
      g.beginPath();
      g.arc(rnd(i, 312) * n, rnd(i, 313) * n, 20 + 70 * rnd(i, 314), 0, TAU);
      g.fill();
    }
    g.filter = "none";
    for (let i = 0; i < 46; i++) {
      let x = rnd(i, 321) * n;
      let y = rnd(i, 322) * n;
      let a = rnd(i, 323) * TAU;
      const pts: Pt[] = [];
      for (let k = 0; k < 40; k++) {
        pts.push({ x, y });
        a += (rnd(i * 41 + k, 324) - 0.5) * 0.9;
        x += Math.cos(a) * 14;
        y += Math.sin(a) * 14;
      }
      for (const [lw, col] of [[7, "rgba(0,0,0,0.07)"], [1.6, i % 4 ? "rgba(0,0,0,0.42)" : "rgba(255,255,255,0.35)"]] as const) {
        g.lineWidth = lw * (0.5 + rnd(i, 325));
        g.strokeStyle = col;
        g.beginPath();
        for (const p of pts) g.lineTo(p.x, p.y);
        g.stroke();
      }
    }
  });
  const wood = make((g, n) => {
    // long fibres along x that bend a little, darker bands of growth rings, a few pores
    for (let i = 0; i < 520; i++) {
      const y0 = rnd(i, 331) * n;
      g.strokeStyle = rnd(i, 332) < 0.55 ? `rgba(0,0,0,${0.05 + 0.2 * rnd(i, 333)})` : `rgba(255,255,255,${0.04 + 0.12 * rnd(i, 334)})`;
      g.lineWidth = 0.6 + 2.6 * rnd(i, 335) * rnd(i, 336);
      g.beginPath();
      for (let x = 0; x <= n; x += 32) g.lineTo(x, y0 + 9 * Math.sin(x * 0.006 + i) + 5 * Math.sin(x * 0.021 + i * 1.7));
      g.stroke();
    }
    g.filter = "blur(10px)";
    for (let i = 0; i < 26; i++) {
      g.fillStyle = "rgba(0,0,0,0.16)";
      g.fillRect(0, rnd(i, 337) * n, n, 8 + 22 * rnd(i, 338));
    }
    g.filter = "none";
  });
  return (stone = [marble, wood]);
}
/** Lays stone or wood over the square (x, z) just filled with its colour; q = its four corners on the picture. */
export function tile(ctx: CanvasRenderingContext2D, q: Pt[], x: number, z: number) {
  const odd = (((x + z) % 2) + 2) % 2;
  const sheet = sheets()[odd ? 0 : 1];
  const h = (((x * 73856093) ^ (z * 19349663)) >>> 0) % 16;
  ctx.save();
  ctx.beginPath();
  for (const p of q) ctx.lineTo(p.x, p.y);
  ctx.clip();
  // an affine map from three corners (the fourth is off by the perspective, so the tile is drawn 1.5 squares wide)
  ctx.transform((q[1].x - q[0].x) / S, (q[1].y - q[0].y) / S, (q[3].x - q[0].x) / S, (q[3].y - q[0].y) / S, q[0].x, q[0].y);
  ctx.globalCompositeOperation = "overlay";
  ctx.drawImage(sheet, (h % 4) * S, (h >> 2) * S, S * 1.5, S * 1.5, 0, 0, S * 1.5, S * 1.5);
  ctx.restore();
}

let layer: HTMLCanvasElement | null = null;
/** Draws onto a spare picture with the painter's own transform, then lays it over the painter's picture blurred: one soft layer. */
export function soft(ctx: CanvasRenderingContext2D, blur: number, alpha: number, draw: (g: CanvasRenderingContext2D) => void) {
  layer ??= canvas(W, H);
  const g = layer.getContext("2d")!;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, W, H);
  g.setTransform(ctx.getTransform());
  draw(g);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = alpha;
  ctx.filter = `blur(${blur}px)`;
  ctx.drawImage(layer, 0, 0);
  ctx.restore();
}
/** The shadow a piece throws on the board: light from the upper left behind the camera (as the pieces are shaded), so it
 *  falls to the right and away. r = the foot's radius, tall = the piece's height, lift = how high it flies. */
export function shadow(g: CanvasRenderingContext2D, cam: Cam, x: number, z: number, r: number, tall: number, lift: number) {
  const rx = Math.cos(cam.yaw) * 0.64 + Math.sin(cam.yaw) * 0.94;
  const rz = -Math.sin(cam.yaw) * 0.64 + Math.cos(cam.yaw) * 0.94;
  const dir = Math.atan2(rz, rx);
  const at = (k: number) => [x + rx * k, z + rz * k];
  const [x0, z0] = at(lift);
  const [x1, z1] = at(lift + tall * 0.8);
  // a hull of the foot's circle and a smaller one where the head's shadow lands
  const pts: (Pt | null)[] = [];
  for (let i = 0; i <= 10; i++) {
    const a = dir + Math.PI / 2 + (i / 10) * Math.PI;
    pts.push(project(cam, x0 + Math.cos(a) * r, 0, z0 + Math.sin(a) * r));
  }
  for (let i = 0; i <= 10; i++) {
    const a = dir - Math.PI / 2 + (i / 10) * Math.PI;
    pts.push(project(cam, x1 + Math.cos(a) * r * 0.55, 0, z1 + Math.sin(a) * r * 0.55));
  }
  if (pts.some((p) => !p)) return;
  g.beginPath();
  for (const p of pts) g.lineTo(p!.x, p!.y);
  g.fill();
}

let spare: HTMLCanvasElement | null = null;
let small: HTMLCanvasElement[] = [];
/** The lens: everything far above or below the focus goes soft, and bright lights bleed into the dark around them. Runs
 *  once per frame, before the text is painted, so the words stay sharp. */
export function depth(ctx: CanvasRenderingContext2D) {
  if (lens.done) return;
  lens.done = true;
  const c = ctx.canvas;
  spare ??= canvas(W, H);
  if (!small.length) small = [canvas(W / 8, H / 8), canvas(W / 8, H / 8)];
  const g = spare.getContext("2d")!;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  // two rings of blur: a light one that starts at the edge of the sharp band, a heavy one further out
  for (const [blur, gap, ramp] of [[4, 1, 0.1], [13, 1.9, 0.2]] as const) {
    g.globalCompositeOperation = "copy";
    g.filter = `blur(${blur}px)`;
    g.drawImage(c, 0, 0);
    g.filter = "none";
    g.globalCompositeOperation = "destination-in";
    const m = g.createLinearGradient(0, 0, 0, H);
    const stop = (y: number, a: number) => m.addColorStop(Math.max(0, Math.min(1, y / H)), `rgba(0,0,0,${a})`);
    // what lies beyond the hero (higher on the picture) blurs sooner than what lies before it
    stop(lens.y - lens.band * gap * 0.8 - H * ramp * 0.7, 1);
    stop(lens.y - lens.band * gap * 0.8, 0);
    stop(lens.y + lens.band * gap, 0);
    stop(lens.y + lens.band * gap + H * ramp, 1);
    g.fillStyle = m;
    g.fillRect(0, 0, W, H);
    ctx.drawImage(spare, 0, 0);
  }
  // bloom: only what is nearly white survives the hard contrast, shrunk and blurred, then laid back as light
  const [a, b] = small.map((s) => s.getContext("2d")!);
  a.filter = "brightness(0.62) contrast(4)";
  a.drawImage(c, 0, 0, W / 8, H / 8);
  b.globalCompositeOperation = "copy";
  b.filter = "blur(7px)";
  b.drawImage(small[0], 0, 0);
  ctx.globalCompositeOperation = "screen";
  ctx.globalAlpha = 0.55;
  ctx.drawImage(small[1], 0, 0, W, H);
  ctx.restore();
}

let noise: HTMLCanvasElement | null = null;
/** The grade over the finished frame: less colour, more contrast, dark corners with a cool cast, warm lights, film grain. */
export function grade(ctx: CanvasRenderingContext2D, t: number) {
  const c = ctx.canvas;
  spare ??= canvas(W, H);
  const g = spare.getContext("2d")!;
  g.globalCompositeOperation = "copy";
  g.filter = "saturate(0.72) contrast(1.2) brightness(0.9)";
  g.drawImage(c, 0, 0);
  g.filter = "none";
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  ctx.drawImage(spare, 0, 0);
  ctx.globalCompositeOperation = "soft-light";
  ctx.fillStyle = "rgba(255,176,104,0.12)";
  ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = "multiply";
  const v = ctx.createRadialGradient(W / 2, lens.y * 0.5 + H * 0.25, W * 0.3, W / 2, H / 2, Math.hypot(W, H) * 0.6);
  v.addColorStop(0, "#ffffff");
  v.addColorStop(1, "#1d222e");
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, W, H);
  if (!noise) {
    noise = canvas(256, 256);
    const n = noise.getContext("2d")!;
    const px = n.createImageData(256, 256);
    for (let i = 0; i < 256 * 256; i++) {
      const k = 128 + (rnd(i, 401) + rnd(i, 402) - 1) * 110;
      px.data.set([k, k, k, 255], i * 4);
    }
    n.putImageData(px, 0, 0);
  }
  // 24 new grain pictures a second, each twice the size of a pixel so the encoder keeps it
  const f = Math.floor(t * 24);
  ctx.globalCompositeOperation = "overlay";
  ctx.globalAlpha = 0.17;
  ctx.translate(-Math.floor(rnd(f, 403) * 512), -Math.floor(rnd(f, 404) * 512));
  ctx.scale(2, 2);
  ctx.fillStyle = ctx.createPattern(noise, "repeat")!;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}
