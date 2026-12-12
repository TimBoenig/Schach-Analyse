// 3D worlds: whole-picture cards with a moving camera and no chessboard. A small perspective camera (`project`) places the
// studio's 3D pieces (soft3d.ts) and flat props in a world, far ones painted first, and each card flies, orbits, cranes or dives
// through it: four spooky ones, three Christmas ones and a closing sign for EndGameKing.
// Text convention as in storyFx.ts: the main field holds the card's parts separated by ";" (what each is, is in ids.ts).
import type { PieceSymbol } from "chess.js";

import { backOut, clamp01, easeOut, roundRect, SANS, SERIF } from "../draw2d";
import { decay, fit, heavy, rnd, TAU, type FxPainter } from "./kit";
import { ALL, EBONY, GOLD, IVORY, piece, pieceOf } from "./modelFx";
import { drawSoft } from "./soft3d";
import { parts } from "./storyFx";
import type { MotionStyle } from "./ids";

type RGB = [number, number, number];
const GHOST: RGB = [0.62, 0.85, 1];
const BERRY: RGB = [0.78, 0.1, 0.13];
const smooth = (k: number) => {
  const c = clamp01(k);
  return c * c * (3 - 2 * c);
};

// ---------------------------------------------------------------- camera

/** A camera in the world: y is up, yaw 0 looks along +z (positive turns right), positive pitch looks down, f = focal length in pixels. */
export interface Cam {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  f: number;
}
/** A world point on the picture (origin = centre): pixels per world unit there and its distance. */
export interface Spot {
  x: number;
  y: number;
  s: number;
  d: number;
}
export function project(c: Cam, x: number, y: number, z: number): Spot | null {
  const rx = x - c.x;
  const ry = y - c.y;
  const rz = z - c.z;
  const x1 = rx * Math.cos(c.yaw) - rz * Math.sin(c.yaw);
  const z1 = rx * Math.sin(c.yaw) + rz * Math.cos(c.yaw);
  const d = z1 * Math.cos(c.pitch) - ry * Math.sin(c.pitch);
  if (d < 0.15) return null;
  const s = c.f / d;
  return { x: x1 * s, y: -(ry * Math.cos(c.pitch) + z1 * Math.sin(c.pitch)) * s, s, d };
}
/** A camera at (x, y, z) that looks at the target. */
export function lookAt(x: number, y: number, z: number, tx: number, ty: number, tz: number, f: number): Cam {
  return { x, y, z, yaw: Math.atan2(tx - x, tz - z), pitch: Math.atan2(y - ty, Math.hypot(tx - x, tz - z)), f };
}
const lens = (w: number, h: number) => 0.4 * (w + h);

interface PieceLook {
  color: RGB;
  yaw?: number;
  pitch?: number;
  roll?: number;
  metal?: number;
  alpha?: number;
  scale?: number;
  /** Painted as if this much nearer (so it lands on top of what it stands on). */
  near?: number;
}
/** Collects what stands in the world and paints it far to near. */
function world(ctx: CanvasRenderingContext2D, cam: Cam, w: number) {
  const items: [number, () => void][] = [];
  return {
    /** A flat prop: `draw` gets the spot of its world point. */
    at(x: number, y: number, z: number, draw: (s: Spot) => void, near = 0) {
      const s = project(cam, x, y, z);
      if (s) items.push([s.d - near, () => draw(s)]);
    },
    /** A 3D piece standing with its foot at (x, y, z). */
    piece(type: PieceSymbol, x: number, y: number, z: number, o: PieceLook) {
      const m = piece(type);
      const k = o.scale ?? 1;
      const s = project(cam, x, y + (m.tall * k) / 2, z);
      // Too small to read or outside the picture: not worth its 3000 triangles.
      if (!s || s.s * k < 14 || Math.abs(s.x) > w / 2 + s.s * k) return;
      items.push([
        s.d - (o.near ?? 0),
        () => {
          ctx.save();
          ctx.globalAlpha *= o.alpha ?? 1;
          drawSoft(ctx, m, { x: s.x, y: s.y, size: s.s * k, yaw: (o.yaw ?? 0) + cam.yaw, pitch: cam.pitch + (o.pitch ?? 0), roll: o.roll, color: o.color, metal: o.metal ?? 0.6 });
          ctx.restore();
        },
      ]);
    },
    flush() {
      items.sort((a, b) => b[0] - a[0]);
      for (const [, draw] of items) draw();
      items.length = 0;
    },
  };
}

// ---------------------------------------------------------------- scenery

/** Sky above the horizon, ground below it, and a checkered floor around the camera that fades into the distance. */
function land(ctx: CanvasRenderingContext2D, cam: Cam, w: number, h: number, sky: [string, string], ground: [string, string], tiles: [string, string], reach = 8): void {
  const hy = Math.max(-h / 2, Math.min(h / 2, -Math.tan(cam.pitch) * cam.f));
  const up = ctx.createLinearGradient(0, -h / 2, 0, hy);
  up.addColorStop(0, sky[0]);
  up.addColorStop(1, sky[1]);
  ctx.fillStyle = up;
  ctx.fillRect(-w / 2, -h / 2, w, hy + h / 2 + 1);
  const down = ctx.createLinearGradient(0, hy, 0, h / 2);
  down.addColorStop(0, ground[0]);
  down.addColorStop(1, ground[1]);
  ctx.fillStyle = down;
  ctx.fillRect(-w / 2, hy, w, h / 2 - hy);
  const cx = Math.floor(cam.x);
  const cz = Math.floor(cam.z);
  for (let i = -reach; i < reach; i++) for (let j = -reach; j < reach; j++) {
    const x = cx + i;
    const z = cz + j;
    const c = [project(cam, x, 0, z), project(cam, x + 1, 0, z), project(cam, x + 1, 0, z + 1), project(cam, x, 0, z + 1)];
    if (c.some((p) => !p)) continue;
    const fade = clamp01(1.15 - Math.hypot(x + 0.5 - cam.x, z + 0.5 - cam.z) / reach);
    if (fade <= 0) continue;
    ctx.globalAlpha = fade * 0.9;
    ctx.fillStyle = tiles[(((x + z) % 2) + 2) % 2];
    ctx.beginPath();
    for (const p of c) ctx.lineTo(p!.x, p!.y);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function glow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, colour: string, alpha = 1): void {
  if (r <= 0 || alpha <= 0) return;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha *= Math.min(1, alpha);
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, colour);
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  ctx.restore();
}

function moon(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, colour = "#f3f0dc"): void {
  glow(ctx, x, y, r * 3.2, "rgba(200,210,255,0.35)");
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "rgba(120,120,140,0.22)";
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.arc(x + (rnd(i, 61) - 0.5) * r * 1.3, y + (rnd(i, 62) - 0.5) * r * 1.3, r * (0.08 + 0.14 * rnd(i, 63)), 0, TAU);
    ctx.fill();
  }
}

function stars(ctx: CanvasRenderingContext2D, w: number, h: number, age: number, n = 60): void {
  ctx.fillStyle = "#ffffff";
  for (let i = 0; i < n; i++) {
    ctx.globalAlpha = 0.25 + 0.6 * Math.abs(Math.sin(age * (0.6 + rnd(i, 71)) + i));
    const r = Math.min(w, h) * (0.0012 + 0.002 * rnd(i, 72));
    ctx.fillRect((rnd(i, 73) - 0.5) * w, (rnd(i, 74) * 0.62 - 0.5) * h, r * 2, r * 2);
  }
  ctx.globalAlpha = 1;
}

/** Mist drifting across the lower picture. */
function fog(ctx: CanvasRenderingContext2D, w: number, h: number, age: number, colour: string, y = 0.18): void {
  for (let i = 0; i < 9; i++) {
    const x = (((rnd(i, 81) + age * (0.02 + 0.03 * rnd(i, 82))) % 1) - 0.5) * w * 1.6;
    ctx.save();
    ctx.translate(x, h * (y + 0.2 * rnd(i, 84)));
    ctx.scale(1, 0.22);
    glow(ctx, 0, 0, w * (0.4 + 0.3 * rnd(i, 85)), colour, 0.16 + 0.12 * rnd(i, 83));
    ctx.restore();
  }
}

function snow(ctx: CanvasRenderingContext2D, w: number, h: number, age: number, n: number, size: number, salt: number): void {
  ctx.fillStyle = "#ffffff";
  for (let i = 0; i < n; i++) {
    const y = ((rnd(i, salt) + age * (0.07 + 0.09 * rnd(i, salt + 1))) % 1) - 0.5;
    const x = rnd(i, salt + 2) - 0.5 + Math.sin(age * 0.8 + i) * 0.015;
    ctx.globalAlpha = 0.35 + 0.6 * rnd(i, salt + 3);
    ctx.beginPath();
    ctx.arc(x * w, y * h, size * (0.5 + rnd(i, salt + 4)), 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function vignette(ctx: CanvasRenderingContext2D, w: number, h: number, strength: number): void {
  const g = ctx.createRadialGradient(0, 0, Math.min(w, h) * 0.35, 0, 0, Math.hypot(w, h) * 0.56);
  g.addColorStop(0, "rgba(0,0,0,0)");
  g.addColorStop(1, `rgba(0,0,0,${strength})`);
  ctx.fillStyle = g;
  ctx.fillRect(-w / 2, -h / 2, w, h);
}

/** A gravestone at its spot (the foot's middle). */
function tombstone(ctx: CanvasRenderingContext2D, s: Spot, n: number, tall = 1): void {
  const bw = s.s * 0.62;
  const bh = s.s * 0.95 * tall;
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate((rnd(n, 91) - 0.5) * 0.16);
  ctx.beginPath();
  ctx.moveTo(-bw / 2, 0);
  ctx.lineTo(-bw / 2, -bh + bw / 2);
  ctx.arc(0, -bh + bw / 2, bw / 2, Math.PI, 0);
  ctx.lineTo(bw / 2, 0);
  ctx.closePath();
  const g = ctx.createLinearGradient(-bw / 2, 0, bw / 2, 0);
  g.addColorStop(0, "#7d869c");
  g.addColorStop(0.35, "#4a5062");
  g.addColorStop(1, "#22252f");
  ctx.fillStyle = g;
  ctx.fill();
  ctx.font = heavy(bw * 0.3);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(10,12,18,0.75)";
  ctx.fillText(["RIP", "0-1", "??", "-8", "RIP"][Math.floor(rnd(n, 92) * 5)], 0, -bh * 0.55);
  ctx.restore();
}

/** A bare tree's silhouette. */
function deadTree(ctx: CanvasRenderingContext2D, x: number, y: number, len: number, angle: number, depth: number, n: number): void {
  const x2 = x + Math.sin(angle) * len;
  const y2 = y - Math.cos(angle) * len;
  ctx.lineWidth = Math.max(1, len * 0.09);
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  if (depth <= 0) return;
  deadTree(ctx, x2, y2, len * 0.68, angle - 0.35 - 0.3 * rnd(n, depth), depth - 1, n * 2 + 1);
  deadTree(ctx, x2, y2, len * 0.62, angle + 0.3 + 0.35 * rnd(n, depth + 9), depth - 1, n * 2 + 2);
}

function bat(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, flap: number): void {
  const lift = Math.sin(flap) * size * 0.45;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(x - size * 0.5, y - size * 0.5 - lift, x - size, y - lift);
  ctx.quadraticCurveTo(x - size * 0.6, y + size * 0.1, x - size * 0.3, y + size * 0.25);
  ctx.lineTo(x, y + size * 0.12);
  ctx.lineTo(x + size * 0.3, y + size * 0.25);
  ctx.quadraticCurveTo(x + size * 0.6, y + size * 0.1, x + size, y - lift);
  ctx.quadraticCurveTo(x + size * 0.5, y - size * 0.5 - lift, x, y);
  ctx.fill();
}

/** A Santa hat whose brim's middle sits at the spot. */
function santaHat(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, sway: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = "#d3212c";
  ctx.beginPath();
  ctx.moveTo(-size * 0.5, 0);
  ctx.quadraticCurveTo(-size * 0.2, -size * 0.9, size * (0.45 + sway * 0.2), -size * 0.75);
  ctx.quadraticCurveTo(size * 0.2, -size * 0.45, size * 0.5, 0);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  roundRect(ctx, -size * 0.6, -size * 0.12, size * 1.2, size * 0.26, size * 0.13);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(size * (0.47 + sway * 0.2), -size * 0.75, size * 0.16, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** A small fir with lights, foot at the spot. */
function fir(ctx: CanvasRenderingContext2D, s: Spot, tall: number, age: number, n: number): void {
  const hgt = s.s * tall;
  ctx.fillStyle = "#3b2416";
  ctx.fillRect(s.x - hgt * 0.04, s.y - hgt * 0.12, hgt * 0.08, hgt * 0.12);
  for (let t = 0; t < 3; t++) {
    const y0 = s.y - hgt * (0.1 + t * 0.26);
    const half = hgt * (0.3 - t * 0.07);
    ctx.fillStyle = ["#0f3d24", "#14502e", "#1a6238"][t];
    ctx.beginPath();
    ctx.moveTo(s.x - half, y0);
    ctx.lineTo(s.x, y0 - hgt * 0.42);
    ctx.lineTo(s.x + half, y0);
    ctx.fill();
  }
  for (let i = 0; i < 7; i++) {
    const q = rnd(i, n + 3);
    const on = 0.5 + 0.5 * Math.sin(age * 5 + i * 2 + n);
    glow(ctx, s.x + (rnd(i, n + 4) - 0.5) * hgt * 0.5 * (1 - q), s.y - hgt * (0.12 + q * 0.7), hgt * 0.07, LIGHTS[i % LIGHTS.length], 0.4 + 0.6 * on);
  }
}
const LIGHTS = ["#ff4d4d", "#ffd166", "#5ee08a", "#6ec8ff", "#ffffff"];

/** The card's big line and the smaller one under it, high in the picture (inside the apps' safe area). */
function words(ctx: CanvasRenderingContext2D, line: string, small: string, w: number, h: number, age: number, from: number, colour: string, look: "shiver" | "gold" = "shiver"): void {
  const t = age - from;
  if (t <= 0) return;
  const base = Math.min(w, h);
  const y = -h * 0.3;
  if (line) {
    const text = look === "gold" ? line : line.toUpperCase();
    const font = look === "gold" ? (sz: number) => `italic 400 ${sz}px ${SERIF}` : heavy;
    const sz = fit(ctx, text, w * 0.84, base * (look === "gold" ? 0.15 : 0.12), font);
    ctx.save();
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    let x = -ctx.measureText(text).width / 2;
    ctx.shadowColor = colour;
    ctx.shadowBlur = sz * 0.45;
    [...text].forEach((ch, i) => {
      const k = clamp01((t - i * 0.035) / 0.22);
      const cw = ctx.measureText(ch).width;
      if (k > 0) {
        // Spooky lines shiver, festive ones rise into place with a glint.
        const jx = look === "shiver" ? (rnd(i, Math.floor(age * 14)) - 0.5) * sz * 0.05 : 0;
        const jy = look === "shiver" ? (rnd(i, Math.floor(age * 14) + 7) - 0.5) * sz * 0.05 : (1 - easeOut(k)) * sz * 0.5;
        ctx.globalAlpha = k;
        ctx.fillStyle = look === "gold" ? "#ffe9a8" : "#ffffff";
        if (look === "gold") {
          ctx.lineWidth = sz * 0.07;
          ctx.lineJoin = "round";
          ctx.strokeStyle = "rgba(4,8,24,0.7)";
          ctx.strokeText(ch, x + jx, y + jy);
        }
        ctx.fillText(ch, x + jx, y + jy);
      }
      x += cw;
    });
    ctx.restore();
  }
  if (small && t > 0.5) {
    ctx.save();
    ctx.globalAlpha = clamp01((t - 0.5) / 0.3);
    fit(ctx, small, w * 0.8, base * 0.05, (sz) => `700 ${sz}px ${SANS}`);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.shadowColor = "rgba(0,0,0,0.8)";
    ctx.shadowBlur = base * 0.02;
    // A dark edge keeps the small line readable over the moon and the snow.
    ctx.lineWidth = base * 0.012;
    ctx.lineJoin = "round";
    ctx.strokeStyle = "rgba(4,8,24,0.85)";
    ctx.strokeText(small, 0, y + base * 0.11);
    ctx.fillStyle = colour;
    ctx.fillText(small, 0, y + base * 0.11);
    ctx.restore();
  }
}

/** Two red eyes that always look at the camera. */
function eyes(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, age: number): void {
  const blink = Math.sin(age * 1.3) > 0.96 ? 0.15 : 1;
  for (const side of [-1, 1]) {
    glow(ctx, x + side * size, y, size * 1.6, "rgba(255,40,30,0.9)");
    ctx.fillStyle = "#fff2e0";
    ctx.beginPath();
    ctx.ellipse(x + side * size, y, size * 0.42, size * 0.22 * blink, side * 0.3, 0, TAU);
    ctx.fill();
  }
}

/** A box in the world (centre of its floor at x, y, z), its faces painted far to near. */
function crate(ctx: CanvasRenderingContext2D, cam: Cam, x: number, y: number, z: number, half: number, tall: number, turn: number, colours: [string, string, string], ribbon: string): void {
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  const corner = (i: number, top: boolean): [number, number, number] => {
    const [lx, lz] = [[-1, -1], [1, -1], [1, 1], [-1, 1]][i];
    return [x + (lx * c - lz * s) * half, y + (top ? tall : 0), z + (lx * s + lz * c) * half];
  };
  const mix = (a: [number, number, number], b: [number, number, number], k: number): [number, number, number] => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  const faces: { q: [number, number, number][]; colour: string }[] = [];
  for (let i = 0; i < 4; i++) faces.push({ q: [corner(i, false), corner((i + 1) % 4, false), corner((i + 1) % 4, true), corner(i, true)], colour: colours[i % 2] });
  faces.push({ q: [corner(0, true), corner(1, true), corner(2, true), corner(3, true)], colour: colours[2] });
  const quad = (q: [number, number, number][], colour: string) => {
    const p = q.map((v) => project(cam, v[0], v[1], v[2]));
    if (p.some((v) => !v)) return;
    ctx.fillStyle = colour;
    ctx.beginPath();
    for (const v of p) ctx.lineTo(v!.x, v!.y);
    ctx.fill();
  };
  const depth = (q: [number, number, number][]) => q.reduce((a, v) => a + (project(cam, v[0], v[1], v[2])?.d ?? 0), 0);
  faces.sort((a, b) => depth(b.q) - depth(a.q));
  for (const f of faces) {
    quad(f.q, f.colour);
    // The ribbon: a band down the middle of the face (both ways on the lid).
    quad([mix(f.q[0], f.q[1], 0.4), mix(f.q[0], f.q[1], 0.6), mix(f.q[3], f.q[2], 0.6), mix(f.q[3], f.q[2], 0.4)], ribbon);
    if (f.colour === colours[2]) quad([mix(f.q[0], f.q[3], 0.4), mix(f.q[0], f.q[3], 0.6), mix(f.q[1], f.q[2], 0.6), mix(f.q[1], f.q[2], 0.4)], ribbon);
  }
}

// ---------------------------------------------------------------- the cards

export const WORLD_FX: Partial<Record<MotionStyle, FxPainter>> = {
  // "piece; big line; small line": the camera flies low between the graves to a ghost waiting where the flight ends.
  graveyard: ({ ctx, main, w, h, age, life }) => {
    const [who, line, small] = parts(main);
    const speed = 3;
    const end = Math.max(life, 1.5) * speed + 3.2;
    const cam: Cam = { x: Math.sin(age * 0.9) * 0.22, y: 0.72 + Math.sin(age * 1.7) * 0.04, z: Math.min(age * speed, end - 3.2), yaw: Math.sin(age * 0.6) * 0.07, pitch: 0.03, f: lens(w, h) };
    land(ctx, cam, w, h, ["#04050c", "#221a3a"], ["#0d1512", "#040506"], ["#121c17", "#0a100d"]);
    stars(ctx, w, h, age, 40);
    moon(ctx, w * 0.24, -h * 0.36, Math.min(w, h) * 0.085);
    const W = world(ctx, cam, w);
    const first = Math.floor(cam.z / 1.5);
    for (let i = first; i < first + 9; i++) for (const side of [-1, 1]) {
      const n = i * 2 + (side > 0 ? 1 : 0);
      const x = side * (0.95 + rnd(n, 1) * 1.5);
      const z = i * 1.5 + 0.8 + rnd(n, 2) * 0.9;
      if (z > end - 1.2) continue;
      W.at(x, 0, z, (s) => {
        ctx.save();
        ctx.globalAlpha = clamp01((14 - s.d) / 4);
        tombstone(ctx, s, n);
        ctx.restore();
      });
      // Some graves have their piece lying next to them.
      if (rnd(n, 3) < 0.34) W.piece(ALL[1 + Math.floor(rnd(n, 4) * 5)], x - side * 0.75, -0.22, z - 0.3, { color: EBONY, roll: side * 1.4, yaw: rnd(n, 5) * 6, scale: 0.8, metal: 0.8 });
      if (rnd(n, 6) < 0.3) W.at(side * (4.2 + rnd(n, 7)), 0, z + 1, (s) => {
        ctx.save();
        ctx.strokeStyle = "#05060a";
        ctx.lineCap = "round";
        ctx.globalAlpha = clamp01((16 - s.d) / 4);
        deadTree(ctx, s.x, s.y, s.s * 0.9, (rnd(n, 8) - 0.5) * 0.3, 4, n);
        ctx.restore();
      });
    }
    const bob = Math.sin(age * 2.2) * 0.07;
    W.at(0, 1.1 + bob, end + 0.2, (s) => glow(ctx, s.x, s.y, s.s * 1.9, "rgba(120,200,255,0.55)"));
    W.piece(pieceOf(who ?? ""), 0, 0.3 + bob, end, { color: GHOST, alpha: 0.72, scale: 1.3, yaw: Math.sin(age * 0.8) * 0.5, metal: 1 });
    W.flush();
    fog(ctx, w, h, age, "#b9c6ff");
    vignette(ctx, w, h, 0.75);
    words(ctx, line ?? "", small ?? "", w, h, age, 0.5, "#9fd0ff");
  },

  // "piece; big line; small line": the camera circles a dark king in a ring of candles while ghost pawns circle the other way.
  haunted: ({ ctx, main, w, h, age }) => {
    const [who, line, small] = parts(main);
    const a = 0.4 + age * 0.55;
    const R = Math.max(3.1, 4.5 - age * 0.28);
    const cam = lookAt(Math.sin(a) * R, 1.55, -Math.cos(a) * R, 0, 0.75, 0, lens(w, h));
    land(ctx, cam, w, h, ["#06040b", "#1d0f24"], ["#120b18", "#050307"], ["#2a2036", "#15101c"], 7);
    const strike = decay(age, 1.2, 0.22) + 0.6 * decay(age, 1.36, 0.3);
    const W = world(ctx, cam, w);
    const hero = pieceOf(who ?? "");
    W.piece(hero, 0, 0, 0, { color: [0.13, 0.1, 0.17], metal: 1, scale: 2 });
    const head = piece(hero).tall * 2 * 0.78;
    W.at(0, head, 0, (s) => eyes(ctx, s.x, s.y, s.s * 0.09, age), 0.6);
    for (let i = 0; i < 7; i++) {
      const ca = (i / 7) * TAU;
      W.at(Math.sin(ca) * 1.9, 0, Math.cos(ca) * 1.9, (s) => {
        const flick = 0.75 + 0.25 * rnd(i, Math.floor(age * 14));
        ctx.fillStyle = "#e9dcc0";
        ctx.fillRect(s.x - s.s * 0.035, s.y - s.s * 0.36, s.s * 0.07, s.s * 0.36);
        glow(ctx, s.x, s.y - s.s * 0.43, s.s * 0.5 * flick, "rgba(255,170,60,0.8)");
        ctx.fillStyle = "#fff1c2";
        ctx.beginPath();
        ctx.ellipse(s.x, s.y - s.s * 0.43, s.s * 0.03, s.s * 0.075 * flick, 0, 0, TAU);
        ctx.fill();
      });
    }
    for (let i = 0; i < 4; i++) {
      const ga = -age * 0.8 + (i / 4) * TAU;
      W.piece("p", Math.sin(ga) * 2.8, 0.45 + Math.sin(age * 2 + i * 1.7) * 0.16, Math.cos(ga) * 2.8, { color: GHOST, alpha: 0.5, metal: 1 });
    }
    W.flush();
    if (strike > 0) {
      ctx.fillStyle = `rgba(215,225,255,${0.5 * Math.min(1, strike)})`;
      ctx.fillRect(-w / 2, -h / 2, w, h);
    }
    fog(ctx, w, h, age, "#c9b8ff", 0.2);
    vignette(ctx, w, h, 0.8);
    words(ctx, line ?? "", small ?? "", w, h, age, 0.4, "#ff5a4d");
  },

  // "piece; big line; small line": a ghost climbs out of its grave while the camera cranes up and pulls back, bats scatter.
  ghostrise: ({ ctx, main, w, h, age, life }) => {
    const [who, line, small] = parts(main);
    const k = smooth(age / Math.max(1.2, life * 0.75));
    const cam = lookAt(Math.sin(age * 0.5) * 0.7, 0.45 + 1.7 * k, -3 - 1.3 * k, 0, 0.85 + 0.5 * k, 0, lens(w, h));
    land(ctx, cam, w, h, ["#03040a", "#15203a"], ["#0b1410", "#030405"], ["#101a15", "#090e0c"]);
    stars(ctx, w, h, age, 40);
    const far = project(cam, 0, 4.4, 30);
    const base = Math.min(w, h);
    if (far) moon(ctx, far.x, far.y, base * 0.17);
    // Bats burst out in front of the moon.
    ctx.fillStyle = "#04050a";
    for (let i = 0; i < 11; i++) {
      const t = age - 0.25 - rnd(i, 1) * 0.5;
      if (t <= 0 || !far) continue;
      const dir = rnd(i, 2) * TAU;
      const run = t * base * (0.22 + 0.2 * rnd(i, 3));
      bat(ctx, far.x + Math.cos(dir) * run, far.y + Math.sin(dir) * run * 0.6 - t * base * 0.05, base * (0.02 + 0.02 * rnd(i, 4)) * (1 + t * 0.3), age * 22 + i);
    }
    const W = world(ctx, cam, w);
    for (let i = 0; i < 8; i++) {
      const x = (i % 2 ? 1 : -1) * (1.6 + rnd(i, 5) * 2.4);
      W.at(x, 0, 1.5 + rnd(i, 6) * 6, (s) => tombstone(ctx, s, i + 20));
    }
    W.at(0.95, 0, 0.6, (s) => tombstone(ctx, s, 3, 1.25));
    W.flush();
    const hole = project(cam, 0, 0, 0);
    if (hole) {
      const rise = -1.5 + 2.15 * easeOut(age / 1.5) + Math.sin(age * 2.4) * 0.06;
      // The ghost is cut off at the ground while it climbs out of it.
      ctx.save();
      ctx.beginPath();
      ctx.rect(-w / 2, -h / 2, w, hole.y + h / 2 + hole.s * 0.06);
      ctx.clip();
      glow(ctx, hole.x, hole.y - hole.s * (rise + 0.9), hole.s * 1.5, "rgba(120,200,255,0.5)");
      const G = world(ctx, cam, w);
      G.piece(pieceOf(who ?? ""), 0, rise, 0, { color: GHOST, alpha: 0.75, scale: 1.3, yaw: age * 0.9, metal: 1 });
      G.flush();
      ctx.restore();
      ctx.fillStyle = "#070b09";
      ctx.beginPath();
      ctx.ellipse(hole.x, hole.y + hole.s * 0.05, hole.s * 0.75, hole.s * 0.13, 0, 0, TAU);
      ctx.fill();
      // Earth thrown up as it breaks through.
      ctx.fillStyle = "#2a2018";
      for (let i = 0; i < 16; i++) {
        const t = age - 0.1 - rnd(i, 7) * 0.3;
        if (t <= 0 || t > 1.3) continue;
        const p = project(cam, (rnd(i, 8) - 0.5) * 2.2 * t, (2 + 2 * rnd(i, 9)) * t - 3.2 * t * t, (rnd(i, 10) - 0.5) * 1.2 * t);
        if (p) ctx.fillRect(p.x, p.y, p.s * 0.06, p.s * 0.06);
      }
    }
    fog(ctx, w, h, age, "#b9c6ff", 0.22);
    vignette(ctx, w, h, 0.7);
    words(ctx, line ?? "", small ?? "", w, h, age, 0.9, "#9fd0ff");
  },

  // "piece; big line; small line": the camera dives down a turning shaft of squares after falling pieces, eyes wait at the bottom.
  abyss: ({ ctx, main, w, h, age }) => {
    const [who, line, small] = parts(main);
    const base = Math.max(w, h);
    ctx.fillStyle = "#040305";
    ctx.fillRect(-w / 2, -h / 2, w, h);
    const fall = age * 1.6;
    const first = Math.floor(fall);
    const radius = (z: number) => (base * 0.5) / (z + 0.42);
    for (let n = first + 15; n >= first; n--) {
      const z0 = (n - fall) * 0.5;
      const z1 = z0 + 0.5;
      const r0 = radius(Math.max(-0.2, z0));
      const r1 = radius(z1);
      const dim = clamp01(1 - z0 / 7.5);
      for (let sgm = 0; sgm < 14; sgm++) {
        const a0 = age * 0.45 + n * 0.13 + (sgm / 14) * TAU;
        const a1 = a0 + TAU / 14;
        const light = (n + sgm) % 2 ? 0.2 : 0.62;
        ctx.fillStyle = `rgb(${Math.round(light * dim * 150 + (1 - dim) * 70)},${Math.round(light * dim * 120)},${Math.round(light * dim * 175)})`;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a0) * r0, Math.sin(a0) * r0);
        ctx.lineTo(Math.cos(a1) * r0, Math.sin(a1) * r0);
        ctx.lineTo(Math.cos(a1) * r1, Math.sin(a1) * r1);
        ctx.lineTo(Math.cos(a0) * r1, Math.sin(a0) * r1);
        ctx.fill();
      }
    }
    glow(ctx, 0, 0, base * 0.2, "rgba(255,30,20,0.85)", 0.7 + 0.3 * Math.sin(age * 3));
    eyes(ctx, 0, 0, base * 0.012, age);
    // Pieces tumble past, far ones first; the named one falls in the middle of the picture.
    const hero = pieceOf(who ?? "");
    const drops = [0, 1, 2, 3, 4]
      .map((i) => ({ i, z: 0.25 + ((age * (0.35 + 0.2 * rnd(i, 1)) + rnd(i, 2)) % 1) * 4.5, type: ALL[(i + 1) % 6], off: 0.5 }))
      .concat([{ i: 9, z: 0.35 + age * 0.75, type: hero, off: 0.16 }])
      .sort((p, q) => q.z - p.z);
    for (const d of drops) {
      const ang = rnd(d.i, 3) * TAU + age * 0.5;
      const r = radius(d.z) * d.off;
      ctx.save();
      ctx.globalAlpha = clamp01(1.2 - d.z / 5);
      drawSoft(ctx, piece(d.type), { x: Math.cos(ang) * r, y: Math.sin(ang) * r, size: radius(d.z) * 0.42, yaw: age * 2 + d.i, pitch: age * (1.6 + rnd(d.i, 4)) + d.i, roll: age * 1.3 + d.i * 2, color: d.i === 9 ? IVORY : EBONY, metal: 0.8 });
      ctx.restore();
    }
    vignette(ctx, w, h, 0.6);
    words(ctx, line ?? "", small ?? "", w, h, age, 0.4, "#ff5a4d");
  },

  // "big line; small line": the camera spirals up a Christmas tree with a golden king as its star, pieces in Santa hats around it.
  xmastree: ({ ctx, main, w, h, age }) => {
    const [line, small] = parts(main);
    const a = 0.3 + age * 0.6;
    const up = Math.min(2.4, age * 0.42);
    const R = Math.max(4.4, 5.6 - age * 0.22);
    const cam = lookAt(Math.sin(a) * R, 0.9 + up, -Math.cos(a) * R, 0, 2.15 + up * 0.6, 0, lens(w, h));
    land(ctx, cam, w, h, ["#050b24", "#16356a"], ["#dfeaf8", "#aebfd8"], ["#f4f8ff", "#d3e0f1"], 7);
    stars(ctx, w, h, age);
    snow(ctx, w, h, age, 50, Math.min(w, h) * 0.003, 20);
    const W = world(ctx, cam, w);
    const TALL = 3.5;
    const facing = (th: number) => Math.sin(th) * cam.x + -Math.cos(th) * -cam.z;
    W.at(0, 0, 0, () => {
      const foot = project(cam, 0, 0, 0);
      if (!foot) return;
      ctx.fillStyle = "#3b2416";
      ctx.fillRect(foot.x - foot.s * 0.14, foot.y - foot.s * 0.45, foot.s * 0.28, foot.s * 0.45);
      // Five tiers of branches, each a cone seen from the camera.
      for (let t = 0; t < 5; t++) {
        const y0 = 0.35 + t * 0.6;
        const r = 1.5 - t * 0.27;
        const tip = project(cam, 0, Math.min(TALL, y0 + 1.15), 0);
        const rim: Spot[] = [];
        for (let i = 0; i < 18; i++) {
          const p = project(cam, Math.sin((i / 18) * TAU) * r, y0, Math.cos((i / 18) * TAU) * r);
          if (p) rim.push(p);
        }
        if (!tip || rim.length < 3) continue;
        const left = rim.reduce((m, p) => (p.x < m.x ? p : m));
        const right = rim.reduce((m, p) => (p.x > m.x ? p : m));
        const g = ctx.createLinearGradient(left.x, 0, right.x, 0);
        g.addColorStop(0, "#2f9a57");
        g.addColorStop(0.45, "#17693a");
        g.addColorStop(1, "#0a3a20");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(left.x, left.y);
        ctx.lineTo(tip.x, tip.y);
        ctx.lineTo(right.x, right.y);
        ctx.fill();
        ctx.beginPath();
        for (const p of rim) ctx.lineTo(p.x, p.y);
        ctx.fill();
      }
      // A chain of lights winds up the tree; only the side toward the camera shows.
      for (let i = 0; i < 70; i++) {
        const q = i / 70;
        const th = q * TAU * 6;
        const r = 1.45 * (1 - q * 0.9) + 0.05;
        if (facing(th) < -0.5) continue;
        const p = project(cam, Math.sin(th) * r, 0.4 + q * 2.95, Math.cos(th) * r);
        if (!p) continue;
        const on = 0.45 + 0.55 * Math.abs(Math.sin(age * 4 + i * 1.9));
        glow(ctx, p.x, p.y, p.s * 0.13, LIGHTS[i % LIGHTS.length], on);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(p.x - p.s * 0.012, p.y - p.s * 0.012, p.s * 0.024, p.s * 0.024);
      }
      for (let i = 0; i < 16; i++) {
        const q = 0.05 + 0.8 * rnd(i, 31);
        const th = rnd(i, 32) * TAU;
        const r = 1.45 * (1 - q * 0.9);
        if (facing(th) < 0) continue;
        const p = project(cam, Math.sin(th) * r, 0.35 + q * 2.95, Math.cos(th) * r);
        if (!p) continue;
        ctx.fillStyle = i % 2 ? "#e0b13a" : "#d3212c";
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.s * 0.085, 0, TAU);
        ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,0.7)";
        ctx.beginPath();
        ctx.arc(p.x - p.s * 0.03, p.y - p.s * 0.03, p.s * 0.025, 0, TAU);
        ctx.fill();
      }
    });
    W.at(0, TALL + 0.3, 0, (s) => glow(ctx, s.x, s.y, s.s * (1.1 + 0.15 * Math.sin(age * 5)), "rgba(255,215,120,0.85)"), 0.5);
    W.piece("k", 0, TALL - 0.08, 0, { color: GOLD, metal: 1, scale: 0.75, yaw: age * 2.2, near: 0.6 });
    ALL.forEach((type, i) => {
      const th = (i / 6) * TAU + 0.5;
      const x = Math.sin(th) * 2.55;
      const z = Math.cos(th) * 2.55;
      const hop = Math.abs(Math.sin(age * 3 + i * 1.1)) * 0.12;
      W.piece(type, x, hop, z, { color: i % 2 ? BERRY : IVORY, metal: 0.7, yaw: th });
      W.at(x, hop + piece(type).tall * 0.97, z, (s) => santaHat(ctx, s.x, s.y, s.s * 0.3, Math.sin(age * 3 + i)), 0.4);
    });
    W.flush();
    snow(ctx, w, h, age, 34, Math.min(w, h) * 0.006, 40);
    vignette(ctx, w, h, 0.45);
    words(ctx, line ?? "", small ?? "", w, h, age, 0.5, "#ffd166", "gold");
  },

  // "big line; small line": three knights pull the king's sleigh across the moon while the camera closes in on it.
  xmassleigh: ({ ctx, main, w, h, age, life }) => {
    const [line, small] = parts(main);
    const base = Math.min(w, h);
    const k = age / Math.max(2, life);
    const sky = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
    sky.addColorStop(0, "#040a24");
    sky.addColorStop(0.7, "#1b3f7a");
    sky.addColorStop(1, "#4a6aa8");
    ctx.fillStyle = sky;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    // The sleigh's arc over the picture, and a camera that follows and closes in halfway.
    const arc = (q: number): [number, number] => [(-0.8 + 1.25 * q) * w * 0.6, h * 0.1 - Math.sin(clamp01(q) * Math.PI) * h * 0.1];
    const [sx, sy] = arc(k);
    const zoom = 1 + 0.55 * Math.sin(clamp01(k) * Math.PI) ** 2;
    ctx.save();
    ctx.scale(zoom, zoom);
    ctx.translate(-sx * 0.55 * (zoom - 1) * 1.8, -sy * 0.55 * (zoom - 1) * 1.8);
    stars(ctx, w * 1.4, h, age, 70);
    moon(ctx, w * 0.06, -h * 0.13, base * 0.24);
    // Glitter left behind along the arc.
    for (let i = 0; i < 46; i++) {
      const back = (i / 46) * 0.42;
      const [tx, ty] = arc(k - back);
      const fade = 1 - i / 46;
      glow(ctx, tx - base * 0.1 + (rnd(i, 1) - 0.5) * base * 0.05, ty + (rnd(i, 2) - 0.5) * base * 0.06 + back * base * 0.25, base * 0.016 * (0.5 + rnd(i, Math.floor(age * 9))), i % 3 ? "#ffe9a8" : "#ffffff", fade);
    }
    const slope = -Math.cos(clamp01(k) * Math.PI) * 0.3;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(slope);
    const S = base * 0.2;
    // The reins with lights, then the team: the lead knight has a red nose.
    ctx.strokeStyle = "#e0b13a";
    ctx.lineWidth = S * 0.02;
    ctx.beginPath();
    ctx.moveTo(S * 0.2, -S * 0.25);
    ctx.lineTo(S * 2.75, -S * 0.2);
    ctx.stroke();
    for (let i = 0; i < 9; i++) glow(ctx, S * (0.4 + i * 0.27), -S * 0.23, S * 0.09, LIGHTS[i % LIGHTS.length], 0.5 + 0.5 * Math.sin(age * 6 + i));
    for (let i = 2; i >= 0; i--) {
      const gx = S * (1.05 + i * 0.82);
      const gallop = Math.sin(age * 9 + i * 1.4);
      drawSoft(ctx, piece("n"), { x: gx, y: -S * 0.2 + gallop * S * 0.07, size: S * 1.05, yaw: -Math.PI / 2, pitch: 0.1, roll: gallop * 0.12, color: [0.62, 0.42, 0.26], metal: 0.5 });
      if (i === 2) glow(ctx, gx + S * 0.33, -S * 0.36 + gallop * S * 0.07, S * 0.2, "rgba(255,40,30,0.95)");
    }
    drawSoft(ctx, piece("k"), { x: -S * 0.1, y: -S * 0.55, size: S * 1.15, yaw: age * 0.4, pitch: 0.1, color: GOLD, metal: 1 });
    santaHat(ctx, -S * 0.1, -S * 1.08, S * 0.42, Math.sin(age * 4));
    // The sleigh in front of the king's foot.
    ctx.fillStyle = "#b3141f";
    ctx.beginPath();
    ctx.moveTo(-S * 0.85, -S * 0.75);
    ctx.quadraticCurveTo(-S * 0.75, -S * 0.1, -S * 0.3, -S * 0.02);
    ctx.lineTo(S * 0.45, -S * 0.02);
    ctx.quadraticCurveTo(S * 0.75, -S * 0.1, S * 0.7, -S * 0.5);
    ctx.quadraticCurveTo(S * 0.45, -S * 0.3, -S * 0.3, -S * 0.36);
    ctx.quadraticCurveTo(-S * 0.6, -S * 0.42, -S * 0.85, -S * 0.75);
    ctx.fill();
    ctx.strokeStyle = "#ffd166";
    ctx.lineWidth = S * 0.045;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-S * 0.8, S * 0.16);
    ctx.lineTo(S * 0.55, S * 0.16);
    ctx.quadraticCurveTo(S * 0.9, S * 0.14, S * 0.86, -S * 0.12);
    ctx.moveTo(-S * 0.4, -S * 0.02);
    ctx.lineTo(-S * 0.4, S * 0.16);
    ctx.moveTo(S * 0.3, -S * 0.02);
    ctx.lineTo(S * 0.3, S * 0.16);
    ctx.stroke();
    ctx.restore();
    ctx.restore();
    // Snowy hills with firs and lit houses slide past below.
    for (let layer = 0; layer < 3; layer++) {
      const shift = k * w * (0.12 + layer * 0.14);
      const y0 = h * (0.2 + layer * 0.07);
      ctx.fillStyle = ["#7f9cc9", "#b9cdea", "#eef4ff"][layer];
      ctx.beginPath();
      ctx.moveTo(-w / 2, h / 2);
      for (let i = 0; i <= 40; i++) {
        const x = -w / 2 + (i / 40) * w;
        ctx.lineTo(x, y0 + Math.sin((x + shift) / (w * (0.16 + layer * 0.05)) + layer * 2) * h * 0.02);
      }
      ctx.lineTo(w / 2, h / 2);
      ctx.fill();
      for (let i = 0; i < 6; i++) {
        const span = w * 1.4;
        const x = ((((rnd(i, 50 + layer) * span - shift) % span) + span) % span) - span / 2;
        const yy = y0 + Math.sin((x + shift) / (w * (0.16 + layer * 0.05)) + layer * 2) * h * 0.02;
        const size = base * (0.05 + layer * 0.025);
        if (i % 3 === 0) {
          ctx.fillStyle = "#2b1a14";
          ctx.fillRect(x - size * 0.6, yy - size * 0.7, size * 1.2, size * 0.75);
          ctx.fillStyle = "#f4f8ff";
          ctx.beginPath();
          ctx.moveTo(x - size * 0.8, yy - size * 0.65);
          ctx.lineTo(x, yy - size * 1.3);
          ctx.lineTo(x + size * 0.8, yy - size * 0.65);
          ctx.fill();
          ctx.fillStyle = "#ffcf66";
          ctx.fillRect(x - size * 0.3, yy - size * 0.5, size * 0.24, size * 0.26);
          ctx.fillRect(x + size * 0.1, yy - size * 0.5, size * 0.24, size * 0.26);
        } else fir(ctx, { x, y: yy + size * 0.1, s: size, d: 1 }, 2.2, age, i + layer * 7);
      }
    }
    snow(ctx, w, h, age, 60, base * 0.004, 60);
    vignette(ctx, w, h, 0.4);
    words(ctx, line ?? "", small ?? "", w, h, age, 0.5, "#ffd166", "gold");
  },

  // "piece; big line; small line": the camera closes in on a present, the lid flies off and a golden piece rises out of the light.
  xmasgift: ({ ctx, main, w, h, age, life }) => {
    const [who, line, small] = parts(main);
    const open = Math.max(0.8, Math.min(1.4, life * 0.35));
    const t = age - open;
    const a = 0.55 + age * 0.3;
    const R = 5.2 - 1.3 * easeOut(age / Math.max(1.5, life));
    const cam = lookAt(Math.sin(a) * R, 1.7, -Math.cos(a) * R, 0, 1.45, 0, lens(w, h));
    land(ctx, cam, w, h, ["#06091f", "#1a2f63"], ["#dfeaf8", "#aebfd8"], ["#f4f8ff", "#d3e0f1"], 7);
    stars(ctx, w, h, age, 40);
    snow(ctx, w, h, age, 40, Math.min(w, h) * 0.003, 20);
    const W = world(ctx, cam, w);
    for (let i = 0; i < 6; i++) {
      const th = (i / 6) * TAU + 0.3;
      W.at(Math.sin(th) * (4.2 + rnd(i, 1) * 2), 0, Math.cos(th) * (4.2 + rnd(i, 1) * 2), (s) => fir(ctx, s, 2 + rnd(i, 2), age, i * 5));
    }
    W.flush();
    // Trembling before it opens.
    const shake = t < 0 ? Math.sin(age * 40) * 0.03 * clamp01(age / open) : 0;
    crate(ctx, cam, shake, 0, 0, 0.62, 1.05, 0.5, ["#c2182a", "#8e0f1d", "#d92a3c"], "#ffd166");
    const top = project(cam, 0, 1.05, 0);
    if (t > 0 && top) {
      // Light pours out of the open box and the piece rises in it.
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.translate(top.x, top.y);
      for (let i = 0; i < 12; i++) {
        ctx.rotate(TAU / 12);
        ctx.fillStyle = `rgba(255,220,130,${0.1 * clamp01(t / 0.3)})`;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        const spin = age * 0.4;
        ctx.lineTo(Math.cos(spin) * top.s * 3.4, Math.sin(spin) * top.s * 3.4);
        ctx.lineTo(Math.cos(spin + 0.14) * top.s * 3.4, Math.sin(spin + 0.14) * top.s * 3.4);
        ctx.fill();
      }
      ctx.restore();
      glow(ctx, top.x, top.y - top.s * 0.5, top.s * 2.2, "rgba(255,225,150,0.9)", clamp01(t / 0.25));
      ctx.save();
      ctx.beginPath();
      ctx.rect(-w / 2, -h / 2, w, top.y + h / 2 + top.s * 0.12);
      ctx.clip();
      const G = world(ctx, cam, w);
      G.piece(pieceOf(who ?? ""), 0, 0.1 + 1.25 * backOut(t / 0.9), 0, { color: GOLD, metal: 1, scale: 1.25, yaw: age * 2.6 });
      G.flush();
      ctx.restore();
      for (let i = 0; i < 22; i++) {
        const p = project(cam, (rnd(i, 3) - 0.5) * 3 * Math.min(1, t), 1.1 + (1.5 + 2 * rnd(i, 4)) * t - 1.4 * t * t, (rnd(i, 5) - 0.5) * 3 * Math.min(1, t));
        if (p && t < 2.2) glow(ctx, p.x, p.y, p.s * 0.09, i % 2 ? "#ffe9a8" : "#ffffff", 1 - t / 2.2);
      }
    }
    // The lid: on the box, then thrown up and away.
    const fly = Math.max(0, t);
    if (fly < 1.6) {
      ctx.save();
      ctx.globalAlpha = clamp01(1.6 - fly);
      crate(ctx, cam, shake + fly * 1.6, 1.05 + fly * 3.6 - fly * fly * 1.2, fly * 0.8, 0.68, 0.2, 0.5 + fly * 3, ["#d92a3c", "#a81422", "#e94455"], "#ffd166");
      ctx.restore();
    }
    snow(ctx, w, h, age, 30, Math.min(w, h) * 0.006, 40);
    vignette(ctx, w, h, 0.45);
    words(ctx, line ?? "", small ?? "", w, h, age, open + 0.5, "#ffd166", "gold");
  },

  // "brand; line; address; mood": the closing sign. The camera pushes in on a golden king, the name lights up letter by letter.
  // Mood "snow" dresses it for Christmas, anything else for a dark night.
  kingsign: ({ ctx, main, w, h, age }) => {
    const [brand, line, address, mood] = parts(main);
    const snowy = /snow|xmas|christmas/i.test(mood ?? "");
    const a = Math.sin(age * 0.45) * 0.3;
    const R = 6.2 - 2.4 * easeOut(age / 1.6);
    const cam = lookAt(Math.sin(a) * R, 1.25, -Math.cos(a) * R, 0, 0.35, 0, lens(w, h));
    if (snowy) land(ctx, cam, w, h, ["#050b24", "#16356a"], ["#dfeaf8", "#aebfd8"], ["#f4f8ff", "#d3e0f1"], 7);
    else land(ctx, cam, w, h, ["#04050c", "#221a3a"], ["#120b18", "#050307"], ["#2a2036", "#15101c"], 7);
    stars(ctx, w, h, age, 40);
    const base = Math.min(w, h);
    if (!snowy) moon(ctx, -w * 0.26, -h * 0.37, base * 0.07);
    const W = world(ctx, cam, w);
    W.at(0, 1.2, 0.4, (s) => {
      glow(ctx, s.x, s.y, s.s * 2.4, snowy ? "rgba(255,215,120,0.6)" : "rgba(190,255,90,0.38)");
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.translate(s.x, s.y);
      ctx.rotate(age * 0.3);
      ctx.fillStyle = "rgba(255,230,160,0.07)";
      for (let i = 0; i < 12; i++) {
        ctx.rotate(TAU / 12);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(s.s * 3, -s.s * 0.25);
        ctx.lineTo(s.s * 3, s.s * 0.25);
        ctx.fill();
      }
      ctx.restore();
    });
    W.at(0, 0, 0, (s) => {
      // The plinth: three round steps.
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = ["#2b2b33", "#3a3a45", "#4b4b58"][i];
        ctx.beginPath();
        ctx.ellipse(s.x, s.y - s.s * 0.1 * i, s.s * (0.85 - i * 0.14), s.s * (0.85 - i * 0.14) * Math.sin(cam.pitch + 0.12), 0, 0, TAU);
        ctx.fill();
      }
    });
    W.piece("k", 0, 0.28, 0, { color: GOLD, metal: 1, scale: 1.75, yaw: age * 0.9, near: 0.3 });
    for (const side of [-1, 1]) {
      if (snowy) W.at(side * 2.2, 0, 1.2, (s) => fir(ctx, s, 2.6, age, side + 4));
      else W.at(side * 2.1, 0, 1.2, (s) => tombstone(ctx, s, side + 5, 1.2));
    }
    W.flush();
    if (snowy) snow(ctx, w, h, age, 60, base * 0.004, 20);
    else {
      fog(ctx, w, h, age, "#c9b8ff", 0.2);
      ctx.fillStyle = "#04050a";
      for (let i = 0; i < 5; i++) bat(ctx, (((rnd(i, 1) + age * (0.05 + 0.05 * rnd(i, 2))) % 1) - 0.5) * w * 1.2, -h * (0.2 + 0.2 * rnd(i, 3)) + Math.sin(age * 2 + i) * h * 0.01, base * 0.022, age * 20 + i);
    }
    vignette(ctx, w, h, 0.6);
    // Name, line and address under the king, clear of the apps' caption block.
    const name = brand ?? "";
    if (snowy && age > 0.4) {
      // On snow the light letters need a night-blue plate behind them.
      ctx.save();
      ctx.globalAlpha = clamp01((age - 0.4) / 0.3) * 0.82;
      roundRect(ctx, -w * 0.46, h * 0.13 - base * 0.1, w * 0.92, base * 0.37, base * 0.04);
      ctx.fillStyle = "#07102e";
      ctx.fill();
      ctx.restore();
    }
    if (name) {
      const sz = fit(ctx, name, w * 0.84, base * 0.13);
      ctx.save();
      ctx.textBaseline = "middle";
      ctx.textAlign = "left";
      let x = -ctx.measureText(name).width / 2;
      [...name].forEach((ch, i) => {
        const k = clamp01((age - 0.5 - i * 0.05) / 0.2);
        const cw = ctx.measureText(ch).width;
        if (k > 0) {
          ctx.globalAlpha = k;
          ctx.shadowColor = "#ffd166";
          ctx.shadowBlur = sz * (0.25 + 0.6 * (1 - k));
          ctx.fillStyle = k < 1 ? "#ffffff" : "#ffe9a8";
          ctx.fillText(ch, x, h * 0.13);
        }
        x += cw;
      });
      ctx.restore();
    }
    if (line && age > 1.2) {
      ctx.save();
      ctx.globalAlpha = clamp01((age - 1.2) / 0.3);
      fit(ctx, line, w * 0.82, base * 0.048, (sz) => `700 ${sz}px ${SANS}`);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.shadowColor = "rgba(0,0,0,0.8)";
      ctx.shadowBlur = base * 0.02;
      ctx.fillStyle = "#ffffff";
      ctx.fillText(line, 0, h * 0.13 + base * 0.1);
      ctx.restore();
    }
    if (address && age > 1.6) {
      const k = backOut((age - 1.6) / 0.3);
      ctx.save();
      ctx.translate(0, h * 0.13 + base * 0.19);
      ctx.scale(k, k);
      const sz = fit(ctx, address, w * 0.7, base * 0.045);
      const tw = ctx.measureText(address).width;
      roundRect(ctx, -tw / 2 - sz * 0.8, -sz * 0.9, tw + sz * 1.6, sz * 1.8, sz * 0.9);
      ctx.fillStyle = snowy ? "#d3212c" : "#c6ff3d";
      ctx.fill();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = snowy ? "#ffffff" : "#0b0d08";
      ctx.fillText(address, 0, sz * 0.05);
      ctx.restore();
    }
  },
};
