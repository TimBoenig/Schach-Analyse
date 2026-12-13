// Element effects for the promo video director: fire, lightning, ice, energy aura, smoke, sparks, laser wall, shockwave,
// void and gold dust, hung on any moving piece of any shot with the plan option "trail" (e.g. "trail": "fire", or
// "fire all" for every piece that moves). The director finds where each piece was in the last second (it runs the shot
// again at earlier times without painting) and hands that path here; everything below is a pure function of it, so
// parallel render workers paint the same frames.
import type { PieceSymbol } from "chess.js";

import { rgba } from "../src/ui/studio/draw2d";
import { rnd, TAU } from "../src/ui/studio/motion/kit";
import { piece } from "../src/ui/studio/motion/modelFx";
import { drawSoft } from "../src/ui/studio/motion/soft3d";
import { project, type Cam, type Spot } from "../src/ui/studio/motion/worldFx";

/** Seconds between two remembered positions of a piece, and how far back the director looks. */
export const STEP = 0.04;
export const REACH = 1.0;

/** Where a piece stood (its base) at second t of the shot, and how fast it went there (squares per second). */
export interface Sample {
  t: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  v: number;
}
/** A landing or a sudden stop, `ago` seconds back, at ground point (x, z); power = the speed it stopped from. */
export interface Hit {
  ago: number;
  x: number;
  y: number;
  z: number;
  power: number;
}
/** A piece as pieces() paints it, with its path through the last second (newest first, past[0] = now). */
export interface Body {
  type: PieceSymbol;
  color: [number, number, number];
  scale: number;
  yaw: number;
  /** Its height in squares. */
  h: number;
  past: Sample[];
  hits: Hit[];
}
export interface Env {
  ctx: CanvasRenderingContext2D;
  cam: Cam;
  /** Seconds into the shot (as the shot sees them). */
  age: number;
  accent: string;
  /** 0 when the elements sit on many pieces at once: then landings do not flash the whole picture. */
  flash: number;
}
interface Element {
  /** One line on what it does (printed by `video.py options`). */
  doc: string;
  /** Painted before the pieces: what the piece leaves behind. */
  under?: (e: Env, b: Body) => void;
  /** Painted over the pieces: what clings to the piece. */
  over?: (e: Env, b: Body) => void;
  /** Painted over everything for a second after each landing. */
  hit?: (e: Env, b: Body, h: Hit) => void;
}

const clamp = (k: number) => Math.max(0, Math.min(1, k));
const ease = (k: number) => 1 - Math.pow(1 - clamp(k), 3);
const P = (e: Env, x: number, y: number, z: number): Spot | null => project(e.cam, x, y, z);

function glow(e: Env, x: number, y: number, r: number, col: string, a = 1) {
  if (!(r > 0.5) || a <= 0) return;
  const { ctx } = e;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = Math.min(1, a);
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, col);
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  ctx.restore();
}
/** A soft dark puff (smoke) in normal blending. */
function puff(e: Env, x: number, y: number, r: number, col: string, a: number) {
  if (!(r > 0.5) || a <= 0) return;
  const { ctx } = e;
  ctx.save();
  const g = ctx.createRadialGradient(x, y, r * 0.1, x, y, r);
  g.addColorStop(0, rgba(col, Math.min(1, a)));
  g.addColorStop(0.6, rgba(col, Math.min(1, a) * 0.55));
  g.addColorStop(1, rgba(col, 0));
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  ctx.restore();
}
function stroke(e: Env, pts: { x: number; y: number }[], col: string, wide: number, a = 1) {
  if (pts.length < 2 || a <= 0) return;
  const { ctx } = e;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const [lw, al, cc] of [[wide * 3.2, 0.22, col], [wide * 1.4, 0.6, col], [wide * 0.45, 1, "#ffffff"]] as [number, number, string][]) {
    ctx.strokeStyle = cc;
    ctx.globalAlpha = al * Math.min(1, a);
    ctx.lineWidth = Math.max(1, lw);
    ctx.beginPath();
    for (const p of pts) ctx.lineTo(p.x, p.y);
    ctx.stroke();
  }
  ctx.restore();
}
/** A ring lying on the ground (or at height y) around (x, z), radius r squares. */
function ring(e: Env, x: number, y: number, z: number, r: number, col: string, wide: number, a: number) {
  const pts: Spot[] = [];
  for (let i = 0; i <= 48; i++) {
    const p = P(e, x + Math.cos((i / 48) * TAU) * r, y, z + Math.sin((i / 48) * TAU) * r);
    if (p) pts.push(p);
  }
  stroke(e, pts, col, wide, a);
}
/** A jagged lightning path from a to b, new every 1/30 s; returns its points (for branches). */
function bolt(e: Env, a: { x: number; y: number }, b: { x: number; y: number }, col: string, wide: number, seed: number, alpha = 1, rough = 0.18) {
  const n = 10;
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const nx = -(b.y - a.y) / (len || 1);
  const ny = (b.x - a.x) / (len || 1);
  const pts = [a];
  for (let i = 1; i < n; i++) {
    const k = i / n;
    const off = (rnd(seed, i) - 0.5) * len * rough * Math.sin(k * Math.PI) * 2;
    pts.push({ x: a.x + (b.x - a.x) * k + nx * off, y: a.y + (b.y - a.y) * k + ny * off });
  }
  pts.push(b);
  stroke(e, pts, col, wide, alpha);
  return pts;
}
/** A star glint: four thin rays. */
function glint(e: Env, x: number, y: number, r: number, col: string, a: number) {
  if (!(r > 0.5) || a <= 0) return;
  const { ctx } = e;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = Math.min(1, a);
  ctx.fillStyle = col;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const rr = i % 2 ? r * 0.16 : r;
    const ang = (i / 8) * TAU;
    ctx.lineTo(x + Math.cos(ang) * rr, y + Math.sin(ang) * rr);
  }
  ctx.fill();
  ctx.restore();
  glow(e, x, y, r * 0.8, col, a * 0.6);
}
/** A screen-wide flash (light added over the picture). */
function flash(e: Env, col: string, a: number) {
  a *= e.flash;
  if (a <= 0) return;
  const { ctx } = e;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = Math.min(1, a);
  ctx.fillStyle = col;
  ctx.fillRect(-2000, -2000, 4000, 4000);
  ctx.restore();
}

/** Particles thrown off along the path: n per remembered position that moved, each with its own seed and age. */
function thrown(b: Body, n: number, life: number, f: (q: { ago: number; k: number; s: Sample; seed: number; j: number }) => void, minV = 0.6) {
  const t0 = b.past[0]?.t ?? 0;
  for (const s of b.past) {
    const ago = t0 - s.t;
    if (ago > life) break;
    if (s.v < minV) continue;
    const id = Math.round(s.t / STEP);
    for (let j = 0; j < n; j++) f({ ago, k: ago / life, s, seed: id * 37 + j, j });
  }
}
/** A point near the piece, spread `r` squares round its axis at height share `up` of its height. */
const around = (b: Body, seed: number, r: number, up: number, at = b.past[0]): [number, number, number] => {
  const a = rnd(seed, 1) * TAU;
  const rr = r * Math.sqrt(rnd(seed, 2));
  return [at.x + Math.cos(a) * rr, at.y + up * b.h, at.z + Math.sin(a) * rr];
};
/** The flame colour of a particle at share k of its life: white, yellow, orange, red, dark. */
const fire = (k: number) => (k < 0.12 ? "#fff6d8" : k < 0.3 ? "#ffd04a" : k < 0.55 ? "#ff7a1a" : "#e8321a");
/** The piece drawn again at an earlier place, as a see-through glowing copy. */
function ghost(e: Env, b: Body, s: Sample, col: [number, number, number], a: number) {
  const m = piece(b.type);
  const c = P(e, s.x, s.y + b.h / 2, s.z);
  if (!c || a <= 0) return;
  const { ctx } = e;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = Math.min(1, a);
  drawSoft(ctx, m, { x: c.x, y: c.y, size: c.s * b.scale, yaw: b.yaw + e.cam.yaw, pitch: e.cam.pitch, color: col, metal: 0.3 });
  ctx.restore();
}
const now = (b: Body) => b.past[0];
/** Seed that changes 30 times a second (flicker). */
const tick = (e: Env, salt = 0) => Math.floor(e.age * 30) * 13 + salt;

export const ELEMENTS: Record<string, Element> = {
  fire: {
    doc: "a burning trail of flames and smoke, flames licking up the piece, a fireball with flying embers on each landing",
    under: (e, b) => {
      tongues(e, b, false);
      // smoke first (it sits behind the flames), then the flames themselves
      thrown(b, 3, 0.9, ({ k, ago, s, seed }) => {
        if (k < 0.35) return;
        const [x, y, z] = around(b, seed, 0.25, 0.3, s);
        const p = P(e, x + (rnd(seed, 3) - 0.5) * ago, y + 1.4 * ago, z);
        if (p) puff(e, p.x, p.y, p.s * (0.25 + 0.6 * k), "#1a1210", 0.55 * (1 - k));
      });
      thrown(b, 7, 0.5, ({ k, ago, s, seed }) => {
        const [x, y, z] = around(b, seed, 0.3, rnd(seed, 4) * 0.7, s);
        const p = P(e, x - s.vx * ago * 0.15, y + (1.2 + rnd(seed, 5)) * ago, z - s.vz * ago * 0.15);
        if (!p) return;
        const r = p.s * (0.32 - 0.22 * k) * (0.7 + 0.6 * rnd(seed, 6));
        glow(e, p.x, p.y, r * 2.2, fire(k), 0.9 * (1 - k));
        glow(e, p.x, p.y, r, "#fff1c0", 0.7 * (1 - k * 1.6));
      });
      const pts = b.past.filter((s) => b.past[0].t - s.t < 0.25).map((s) => P(e, s.x, s.y + b.h * 0.35, s.z)).filter((p): p is Spot => !!p);
      if (pts.length > 1) stroke(e, pts, "#ff7a1a", pts[0].s * 0.22, 0.8);
    },
    over: (e, b) => {
      const s = now(b);
      const base = P(e, s.x, s.y, s.z);
      if (!base) return;
      glow(e, base.x, base.y, base.s * 1.3, "#ff6a10", 0.55);
      tongues(e, b, true);
      // embers drifting up all the time
      for (let i = 0; i < 18; i++) {
        const k = (e.age * (0.8 + rnd(i, 11)) + rnd(i, 12)) % 1;
        const a = rnd(i, 13) * TAU;
        const p = P(e, s.x + Math.cos(a) * (0.3 + k * 0.4) + Math.sin(e.age * 3 + i) * 0.1, s.y + k * b.h * 1.8, s.z + Math.sin(a) * (0.3 + k * 0.4));
        if (p) glow(e, p.x, p.y, p.s * 0.06 * (1.5 - k), "#ffb347", 1 - k);
      }
    },
    hit: (e, b, h) => {
      const k = h.ago / 0.9;
      const pw = Math.max(0.7, Math.min(1.5, h.power / 6)) * b.scale;
      const c = P(e, h.x, h.y + 0.4 * ease(k / 0.4), h.z);
      if (!c) return;
      flash(e, "#ff8a30", 0.45 * (1 - h.ago / 0.12));
      // scorched ground
      const g = P(e, h.x, h.y, h.z);
      if (g) {
        const { ctx } = e;
        ctx.save();
        ctx.translate(g.x, g.y);
        ctx.scale(1, Math.max(0.15, Math.sin(e.cam.pitch)));
        puff(e, 0, 0, g.s * 1.6 * pw, "#000000", 0.6 * (1 - k));
        ctx.restore();
      }
      // fireball: a swelling ball of flame
      const r = c.s * pw * (0.4 + 1.8 * ease(k / 0.35));
      glow(e, c.x, c.y, r * 1.6, "#ff5a10", 0.9 * (1 - k));
      glow(e, c.x, c.y, r, "#ffc24a", 1 - k * 1.3);
      glow(e, c.x, c.y, r * 0.45, "#fffbe8", 1 - k * 2.5);
      // flaming chunks thrown out, falling back
      for (let i = 0; i < 46; i++) {
        const a = rnd(i, 14) * TAU;
        const v = (2.2 + 3.2 * rnd(i, 15)) * pw;
        const up = 2.5 + 4 * rnd(i, 16);
        const t = h.ago;
        const p = P(e, h.x + Math.cos(a) * v * t, h.y + Math.max(0, up * t - 6 * t * t), h.z + Math.sin(a) * v * t);
        if (!p) continue;
        const kk = clamp(t / (0.6 + 0.4 * rnd(i, 17)));
        glow(e, p.x, p.y, p.s * 0.14 * (1.4 - kk), fire(kk), 1 - kk);
      }
      // rolling smoke afterwards
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * TAU;
        const p = P(e, h.x + Math.cos(a) * pw * 1.6 * ease(k), h.y + 0.3 + h.ago * 1.2, h.z + Math.sin(a) * pw * 1.6 * ease(k));
        if (p) puff(e, p.x, p.y, p.s * 0.7 * pw, "#1b1411", 0.5 * clamp(k * 3) * (1 - k));
      }
    },
  },

  lightning: {
    doc: "crackling electric arcs along the path and round the piece, a bolt from the sky with a blue flash on each landing",
    under: (e, b) => {
      const pts = b.past.filter((s) => b.past[0].t - s.t < 0.35 && s.v > 0.4).map((s) => P(e, s.x, s.y + b.h * 0.5, s.z)).filter((p): p is Spot => !!p);
      for (let i = 0; i + 1 < pts.length; i++) {
        const a = pts[i];
        const c = pts[i + 1];
        const al = 1 - i / pts.length;
        bolt(e, a, c, "#5fd4ff", a.s * 0.05, tick(e, i), al, 0.5);
        if (rnd(tick(e, i), 40) < 0.35) bolt(e, a, { x: a.x + (rnd(tick(e, i), 41) - 0.5) * a.s * 1.4, y: a.y + rnd(tick(e, i), 42) * a.s * 1.1 }, "#5fd4ff", a.s * 0.03, tick(e, i + 50), al * 0.8, 0.4);
      }
    },
    over: (e, b) => {
      const s = now(b);
      const c = P(e, s.x, s.y + b.h * 0.55, s.z);
      if (!c) return;
      const on = rnd(tick(e), 43);
      glow(e, c.x, c.y, c.s * b.h * 1.1, "#3aa8ff", 0.35 + 0.35 * on);
      // arcs jumping from the piece to the board around it
      for (let i = 0; i < 4; i++) {
        const sd = tick(e, i * 7);
        if (rnd(sd, 44) < 0.25) continue;
        const a = rnd(sd, 45) * TAU;
        const from = P(e, s.x + (rnd(sd, 46) - 0.5) * 0.3, s.y + b.h * (0.3 + 0.6 * rnd(sd, 47)), s.z);
        const to = P(e, s.x + Math.cos(a) * (0.6 + rnd(sd, 48)), s.y, s.z + Math.sin(a) * (0.6 + rnd(sd, 48)));
        if (from && to) {
          bolt(e, from, to, "#7fe0ff", c.s * 0.035, sd, 0.9, 0.3);
          glow(e, to.x, to.y, c.s * 0.35, "#7fe0ff", 0.8);
        }
      }
      for (let i = 0; i < 12; i++) {
        const sd = tick(e, 100 + i);
        const p = P(e, ...around(b, sd, 0.5, rnd(sd, 49) * 1.1));
        if (p && rnd(sd, 50) < 0.5) glow(e, p.x, p.y, p.s * 0.08, "#dff6ff", 1);
      }
    },
    hit: (e, b, h) => {
      const top = P(e, h.x, h.y + b.h * 0.9, h.z);
      const g = P(e, h.x, h.y, h.z);
      if (!top || !g) return;
      const k = h.ago / 0.8;
      // three strikes in the first 0.3 s, each a frame or two bright
      const strike = h.ago < 0.3 && Math.floor(h.ago * 30) % 3 !== 2;
      if (strike) {
        const sd = Math.floor(h.ago * 10) * 7 + Math.round(h.x * 13);
        const sky = { x: top.x + (rnd(sd, 51) - 0.5) * 500, y: -1100 };
        const pts = bolt(e, sky, top, "#8fdcff", top.s * 0.12, sd, 1, 0.22);
        for (let j = 2; j < 8; j += 2) {
          const p = pts[j];
          bolt(e, p, { x: p.x + (rnd(sd, 60 + j) - 0.5) * 420, y: p.y + 120 + rnd(sd, 70 + j) * 260 }, "#8fdcff", top.s * 0.05, sd + j, 0.8, 0.3);
        }
        flash(e, "#9fd8ff", 0.5 * (1 - h.ago / 0.3));
      }
      glow(e, top.x, top.y, top.s * 2.6, "#4cb8ff", 1 - k);
      // electric ring crawling outward over the board
      const r = 0.3 + 3.2 * ease(k / 0.6);
      ring(e, h.x, h.y + 0.02, h.z, r, "#4cb8ff", g.s * 0.05, 1 - k);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * TAU + rnd(i, 52);
        const p0 = P(e, h.x + Math.cos(a) * r * 0.3, h.y, h.z + Math.sin(a) * r * 0.3);
        const p1 = P(e, h.x + Math.cos(a) * r, h.y, h.z + Math.sin(a) * r);
        if (p0 && p1) bolt(e, p0, p1, "#7fe0ff", g.s * 0.03, tick(e, 200 + i), 1 - k, 0.35);
      }
    },
  },

  ice: {
    doc: "frost crystals and cold mist left on the board, a frozen rim round the piece, ice spikes bursting up and shattering on each landing",
    under: (e, b) => {
      // cold mist hugging the ground
      thrown(b, 3, 0.9, ({ k, ago, s, seed }) => {
        const [x, , z] = around(b, seed, 0.4, 0, s);
        const p = P(e, x + (rnd(seed, 18) - 0.5) * ago * 1.5, 0.12 + ago * 0.15, z + (rnd(seed, 19) - 0.5) * ago * 1.5);
        if (p) puff(e, p.x, p.y, p.s * (0.35 + 0.5 * k), "#cfefff", 0.28 * (1 - k));
      });
      // crystals frozen into the board where it passed
      thrown(b, 2, REACH, ({ k, s, seed }) => {
        const [x, , z] = around(b, seed, 0.45, 0, s);
        const p = P(e, x, 0.01, z);
        if (!p) return;
        const grow = ease((1 - k) * 6 > 5 ? (1 - k - 5 / 6) * 6 : 1);
        glint(e, p.x, p.y, p.s * 0.22 * grow * (0.6 + rnd(seed, 20)), "#dff8ff", 0.9 * (1 - k));
      }, 0.4);
      thrown(b, 4, 0.3, ({ k, s, seed }) => {
        const p = P(e, ...around(b, seed, 0.3, rnd(seed, 21), s));
        if (p) glow(e, p.x, p.y, p.s * 0.12, "#bfeaff", 0.8 * (1 - k));
      });
    },
    over: (e, b) => {
      const s = now(b);
      const c = P(e, s.x, s.y + b.h * 0.5, s.z);
      if (!c) return;
      glow(e, c.x, c.y, c.s * b.h * 0.9, "#7fd3ff", 0.35);
      // frost spikes round the base
      const { ctx } = e;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU + rnd(i, 22);
        const p = P(e, s.x + Math.cos(a) * 0.33, s.y, s.z + Math.sin(a) * 0.33);
        if (!p) continue;
        const tall = p.s * (0.18 + 0.2 * rnd(i, 23)) * b.scale;
        const lean = Math.cos(a + e.cam.yaw) * tall * 0.5;
        ctx.fillStyle = "rgba(190,235,255,0.55)";
        ctx.beginPath();
        ctx.moveTo(p.x - tall * 0.18, p.y);
        ctx.lineTo(p.x + lean, p.y - tall);
        ctx.lineTo(p.x + tall * 0.18, p.y);
        ctx.fill();
      }
      ctx.restore();
      for (let i = 0; i < 10; i++) {
        const tw = Math.sin(e.age * (4 + 3 * rnd(i, 24)) + i * 5);
        if (tw < 0.4) continue;
        const p = P(e, ...around(b, i * 11, 0.45, rnd(i, 25) * 1.1));
        if (p) glint(e, p.x, p.y, p.s * 0.16 * tw, "#ffffff", tw);
      }
    },
    hit: (e, b, h) => {
      const g = P(e, h.x, h.y, h.z);
      if (!g) return;
      const pw = Math.max(0.7, Math.min(1.5, h.power / 6)) * b.scale;
      const k = h.ago / 1.0;
      flash(e, "#bfe8ff", 0.4 * (1 - h.ago / 0.1));
      // frost disc
      const { ctx } = e;
      ctx.save();
      ctx.translate(g.x, g.y);
      ctx.scale(1, Math.max(0.15, Math.sin(e.cam.pitch)));
      glow(e, 0, 0, g.s * 2.2 * pw * ease(h.ago / 0.25), "#9fdcff", 0.7 * (1 - k));
      ctx.restore();
      ring(e, h.x, h.y + 0.02, h.z, 0.4 + 2.6 * ease(h.ago / 0.3), "#cfefff", g.s * 0.04, 1 - k);
      const shatter = 0.55;
      ctx.save();
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * TAU + rnd(i, 26) * 0.4;
        const d = (0.6 + 0.9 * rnd(i, 27)) * pw;
        const tall = (0.6 + 1.1 * rnd(i, 28)) * pw * ease(h.ago / 0.12);
        const bx = h.x + Math.cos(a) * d;
        const bz = h.z + Math.sin(a) * d;
        if (h.ago < shatter) {
          // a spike: a slanted prism pointing out of the board
          const tip = P(e, bx + Math.cos(a) * tall * 0.35, h.y + tall, bz + Math.sin(a) * tall * 0.35);
          const l = P(e, bx + Math.sin(a) * 0.14 * pw, h.y, bz - Math.cos(a) * 0.14 * pw);
          const r = P(e, bx - Math.sin(a) * 0.14 * pw, h.y, bz + Math.cos(a) * 0.14 * pw);
          if (!tip || !l || !r) continue;
          ctx.fillStyle = "rgba(170,225,255,0.82)";
          ctx.beginPath();
          ctx.moveTo(l.x, l.y);
          ctx.lineTo(tip.x, tip.y);
          ctx.lineTo(r.x, r.y);
          ctx.fill();
          ctx.fillStyle = "rgba(255,255,255,0.75)";
          ctx.beginPath();
          ctx.moveTo(l.x, l.y);
          ctx.lineTo(tip.x, tip.y);
          ctx.lineTo((l.x + r.x) / 2, (l.y + r.y) / 2);
          ctx.fill();
          glow(e, tip.x, tip.y, tip.s * 0.25, "#e8f8ff", 0.6);
        } else {
          // shards: the spike bursts into spinning slivers
          const t = h.ago - shatter;
          for (let j = 0; j < 4; j++) {
            const sd = i * 9 + j;
            const aa = a + (rnd(sd, 29) - 0.5) * 1.5;
            const v = 2 + 3 * rnd(sd, 30);
            const p = P(e, bx + Math.cos(aa) * v * t, h.y + tall * rnd(sd, 31) + Math.max(-tall, 3 * t - 7 * t * t), bz + Math.sin(aa) * v * t);
            if (!p) continue;
            const sz = p.s * 0.12 * pw;
            const sp = t * (8 + 10 * rnd(sd, 32)) + sd;
            ctx.globalAlpha = clamp(1 - t / 0.45);
            ctx.fillStyle = j % 2 ? "#e8f8ff" : "#9fdcff";
            ctx.beginPath();
            ctx.moveTo(p.x + Math.cos(sp) * sz, p.y + Math.sin(sp) * sz);
            ctx.lineTo(p.x + Math.cos(sp + 2.4) * sz * 0.5, p.y + Math.sin(sp + 2.4) * sz * 0.5);
            ctx.lineTo(p.x + Math.cos(sp + 3.6) * sz * 0.6, p.y + Math.sin(sp + 3.6) * sz * 0.6);
            ctx.fill();
          }
        }
      }
      ctx.restore();
      if (h.ago >= shatter) flash(e, "#e8f8ff", 0.25 * (1 - (h.ago - shatter) / 0.08));
    },
  },

  aura: {
    doc: "glowing after-images behind the piece, a rising energy aura in the accent colour, an energy dome with flying rocks on each landing",
    under: (e, b) => {
      const col = hexRgb(e.accent);
      for (let i = 1; i < b.past.length; i += 2) {
        const s = b.past[i];
        const ago = b.past[0].t - s.t;
        if (ago > 0.3) break;
        if (s.v < 0.8) continue;
        ghost(e, b, s, col, 0.55 * (1 - ago / 0.3));
      }
    },
    over: (e, b) => {
      const s = now(b);
      const c = P(e, s.x, s.y + b.h * 0.5, s.z);
      const g = P(e, s.x, s.y, s.z);
      if (!c || !g) return;
      const col = e.accent;
      glow(e, c.x, c.y, c.s * b.h * 1.2, col, 0.45);
      const { ctx } = e;
      // energy flames: thin bright strokes racing up round the piece's outline
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.lineCap = "round";
      for (let i = 0; i < 26; i++) {
        const k = (e.age * (1.6 + rnd(i, 33)) + rnd(i, 34)) % 1;
        const side = rnd(i, 35) < 0.5 ? -1 : 1;
        const wide = c.s * (0.28 + 0.16 * Math.sin(k * Math.PI)) * b.scale;
        const x = c.x + side * wide * (0.6 + 0.5 * rnd(i, 36)) * (1 - k * 0.6);
        const y0 = g.y - (k - 0.15) * c.s * b.h * 1.5;
        ctx.strokeStyle = col;
        ctx.globalAlpha = 0.8 * Math.sin(k * Math.PI);
        ctx.lineWidth = c.s * 0.035;
        ctx.beginPath();
        ctx.moveTo(x, y0);
        ctx.lineTo(x - side * wide * 0.15, y0 - c.s * 0.35);
        ctx.stroke();
      }
      ctx.restore();
      ring(e, s.x, s.y + 0.02, s.z, 0.55 + 0.06 * Math.sin(e.age * 9), col, g.s * 0.03, 0.8);
      for (let i = 0; i < 14; i++) {
        const k = (e.age * (0.9 + rnd(i, 37)) + rnd(i, 38)) % 1;
        const p = P(e, ...around(b, i * 5, 0.55, k * 1.6));
        if (p) glow(e, p.x, p.y, p.s * 0.07, "#ffffff", 1 - k);
      }
    },
    hit: (e, b, h) => {
      const g = P(e, h.x, h.y, h.z);
      if (!g) return;
      const k = h.ago / 0.9;
      const pw = Math.max(0.7, Math.min(1.5, h.power / 6)) * b.scale;
      const r = 0.3 + 3 * pw * ease(k / 0.5);
      flash(e, e.accent, 0.35 * (1 - h.ago / 0.1));
      // the dome: a ring on the board and an arc over it
      ring(e, h.x, h.y + 0.02, h.z, r, e.accent, g.s * 0.07, 1 - k);
      const arc: Spot[] = [];
      for (let i = 0; i <= 24; i++) {
        const a = (i / 24) * Math.PI;
        const p = P(e, h.x + Math.cos(a) * r * Math.cos(e.cam.yaw), h.y + Math.sin(a) * r * 0.8, h.z - Math.cos(a) * r * Math.sin(e.cam.yaw));
        if (p) arc.push(p);
      }
      stroke(e, arc, e.accent, g.s * 0.04, 0.7 * (1 - k));
      // a light pillar
      const top = P(e, h.x, h.y + 6, h.z);
      if (top) stroke(e, [g, top], e.accent, g.s * 0.45 * (1 - k), 0.8 * (1 - k));
      // rocks torn out of the board
      const { ctx } = e;
      ctx.save();
      for (let i = 0; i < 18; i++) {
        const a = rnd(i, 39) * TAU;
        const t = h.ago;
        const v = (1.5 + 2.5 * rnd(i, 53)) * pw;
        const p = P(e, h.x + Math.cos(a) * v * t, h.y + Math.max(0, (3 + 3 * rnd(i, 54)) * t - 5 * t * t), h.z + Math.sin(a) * v * t);
        if (!p) continue;
        const sz = p.s * 0.1 * (0.6 + rnd(i, 55));
        ctx.globalAlpha = clamp(1.5 - k * 1.5);
        ctx.fillStyle = "#2a2730";
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(t * 6 + i);
        ctx.fillRect(-sz, -sz * 0.7, sz * 2, sz * 1.4);
        ctx.restore();
      }
      ctx.restore();
    },
  },

  smoke: {
    doc: "thick black smoke billowing behind the piece, wisps rising from it, a smoke blast rolling over the board on each landing",
    under: (e, b) => {
      thrown(b, 4, REACH, ({ k, ago, s, seed }) => {
        const [x, y, z] = around(b, seed, 0.2, 0.2 + 0.4 * rnd(seed, 56), s);
        const p = P(e, x + (rnd(seed, 57) - 0.5) * ago * 1.2, y + 0.6 * ago, z + (rnd(seed, 58) - 0.5) * ago * 1.2);
        if (!p) return;
        const r = p.s * (0.2 + 0.7 * Math.sqrt(k)) * b.scale;
        puff(e, p.x, p.y, r, rnd(seed, 59) < 0.5 ? "#141416" : "#2b2b30", 0.55 * (1 - k));
        // a lighter top edge so the clouds have volume
        puff(e, p.x - r * 0.2, p.y - r * 0.25, r * 0.5, "#55555c", 0.25 * (1 - k));
      }, 0.4);
    },
    over: (e, b) => {
      const s = now(b);
      for (let i = 0; i < 9; i++) {
        const k = (e.age * (0.5 + 0.4 * rnd(i, 60)) + rnd(i, 61)) % 1;
        const p = P(e, s.x + Math.sin(e.age * 2 + i) * 0.15 * k, s.y + b.h * (0.8 + 1.4 * k), s.z + Math.cos(e.age * 2 + i) * 0.15 * k);
        if (p) puff(e, p.x, p.y, p.s * (0.12 + 0.35 * k), "#2a2a2e", 0.5 * Math.sin(k * Math.PI));
      }
    },
    hit: (e, b, h) => {
      const k = h.ago / REACH;
      const pw = Math.max(0.7, Math.min(1.5, h.power / 6)) * b.scale;
      // a dark ring of clouds rolling outward, plus a column
      for (let i = 0; i < 22; i++) {
        const a = (i / 22) * TAU + rnd(i, 62) * 0.3;
        const d = (0.3 + 2.6 * ease(k / 0.7)) * pw * (0.8 + 0.4 * rnd(i, 63));
        const p = P(e, h.x + Math.cos(a) * d, h.y + 0.25 + 0.2 * rnd(i, 64), h.z + Math.sin(a) * d);
        if (p) puff(e, p.x, p.y, p.s * (0.4 + 0.5 * k) * pw, i % 3 ? "#1d1d21" : "#3a3a40", 0.8 * (1 - k));
      }
      for (let i = 0; i < 6; i++) {
        const p = P(e, h.x + (rnd(i, 65) - 0.5) * 0.4, h.y + 0.4 + i * 0.45 * ease(k / 0.5) * pw, h.z);
        if (p) puff(e, p.x, p.y, p.s * (0.5 + 0.12 * i) * pw, "#222226", 0.7 * (1 - k));
      }
      const g = P(e, h.x, h.y + 0.3, h.z);
      if (g) glow(e, g.x, g.y, g.s * 1.2, "#ffb070", 0.6 * (1 - h.ago / 0.15));
    },
  },

  sparks: {
    doc: "a shower of white-hot sparks grinding off the piece and bouncing on the board, a spark fountain on each landing",
    under: (e, b) => {
      thrown(b, 9, 0.6, ({ ago, k, s, seed }) => {
        const [x, y, z] = around(b, seed, 0.15, 0.05 + 0.3 * rnd(seed, 66), s);
        const a = rnd(seed, 67) * TAU;
        const v = 1 + 2.5 * rnd(seed, 68);
        const vx = Math.cos(a) * v - s.vx * 0.3;
        const vz = Math.sin(a) * v - s.vz * 0.3;
        const vy = 1 + 2.5 * rnd(seed, 69);
        spark(e, x, y, z, vx, vy, vz, ago, k);
      });
    },
    over: (e, b) => {
      const s = now(b);
      const c = P(e, s.x, s.y + b.h * 0.95, s.z);
      if (!c) return;
      glow(e, c.x, c.y, c.s * 0.5, "#fff2c0", 0.7);
      for (let i = 0; i < 16; i++) {
        const sd = tick(e, 300 + i);
        const a = rnd(sd, 70) * TAU;
        const r = c.s * (0.2 + 0.5 * rnd(sd, 71));
        stroke(e, [{ x: c.x, y: c.y }, { x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r }], "#ffcf6a", c.s * 0.015, 0.9);
      }
    },
    hit: (e, b, h) => {
      const pw = Math.max(0.7, Math.min(1.5, h.power / 6)) * b.scale;
      const g = P(e, h.x, h.y + 0.1, h.z);
      if (g) glow(e, g.x, g.y, g.s * 2 * pw, "#ffd27a", 1 - h.ago / 0.25);
      flash(e, "#fff0c8", 0.3 * (1 - h.ago / 0.08));
      for (let i = 0; i < 90; i++) {
        const a = rnd(i, 72) * TAU;
        const v = (1.5 + 4.5 * rnd(i, 73)) * pw;
        spark(e, h.x, h.y + 0.1, h.z, Math.cos(a) * v, 3 + 5 * rnd(i, 74), Math.sin(a) * v, h.ago, h.ago / (0.6 + 0.4 * rnd(i, 75)));
      }
    },
  },

  laser: {
    doc: "a neon light wall left behind like a light cycle, scan rings running over the piece, a laser pillar from the sky on each landing",
    under: (e, b) => {
      const { ctx } = e;
      const tall = b.h * 0.55;
      const list = b.past.filter((s) => b.past[0].t - s.t < 0.7);
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i + 1 < list.length; i++) {
        const a = list[i];
        const c = list[i + 1];
        if (Math.hypot(a.x - c.x, a.z - c.z) < 0.01) continue;
        const q = [P(e, a.x, 0, a.z), P(e, c.x, 0, c.z), P(e, c.x, tall, c.z), P(e, a.x, tall, a.z)];
        if (q.some((p) => !p)) continue;
        const al = 1 - (b.past[0].t - a.t) / 0.7;
        ctx.globalAlpha = 0.35 * al;
        ctx.fillStyle = e.accent;
        ctx.beginPath();
        for (const p of q) ctx.lineTo(p!.x, p!.y);
        ctx.fill();
        stroke(e, [q[3]!, q[2]!], e.accent, q[3]!.s * 0.05, al);
        stroke(e, [q[0]!, q[1]!], e.accent, q[0]!.s * 0.03, al * 0.7);
      }
      ctx.restore();
    },
    over: (e, b) => {
      const s = now(b);
      for (let i = 0; i < 3; i++) {
        const k = (e.age * 1.4 + i / 3) % 1;
        const up = Math.sin(k * Math.PI);
        const g = P(e, s.x, s.y, s.z);
        if (g) ring(e, s.x, s.y + b.h * k, s.z, 0.38 * b.scale, e.accent, g.s * 0.025, up);
      }
      const c = P(e, s.x, s.y + b.h * 0.5, s.z);
      if (c) glow(e, c.x, c.y, c.s * b.h * 0.8, e.accent, 0.3);
    },
    hit: (e, _b, h) => {
      const g = P(e, h.x, h.y, h.z);
      const top = P(e, h.x, h.y + 14, h.z);
      if (!g) return;
      const k = h.ago / 0.8;
      const w = g.s * (0.15 + 0.6 * Math.sin(clamp(h.ago / 0.5) * Math.PI));
      if (top && h.ago < 0.5) stroke(e, [top, g], e.accent, w, 1);
      glow(e, g.x, g.y, g.s * 1.8, e.accent, 1 - k);
      flash(e, e.accent, 0.25 * (1 - h.ago / 0.1));
      // target square and a grid wave running out over the board
      const r = 0.5 + 4 * ease(k);
      const sq: Spot[] = [];
      for (const [dx, dz] of [[1, 1], [1, -1], [-1, -1], [-1, 1], [1, 1]]) {
        const p = P(e, h.x + dx * r * 0.5, h.y + 0.02, h.z + dz * r * 0.5);
        if (p) sq.push(p);
      }
      stroke(e, sq, e.accent, g.s * 0.04, 1 - k);
      ring(e, h.x, h.y + 0.02, h.z, r, e.accent, g.s * 0.03, 0.8 * (1 - k));
    },
  },

  shock: {
    doc: "sonic boom rings left in the air along the path, pulsing rings round the piece, three shockwave rings and a dust ring on each landing",
    under: (e, b) => {
      const t0 = b.past[0]?.t ?? 0;
      for (const s of b.past) {
        const ago = t0 - s.t;
        if (ago > 0.6) break;
        if (s.v < 2 || Math.round(s.t / STEP) % 3) continue;
        // a ring standing across the direction of travel, widening as it stays behind
        const d = Math.hypot(s.vx, s.vz) || 1;
        const ux = -s.vz / d;
        const uz = s.vx / d;
        const r = 0.35 * b.scale + ago * 1.6;
        const pts: Spot[] = [];
        for (let i = 0; i <= 32; i++) {
          const a = (i / 32) * TAU;
          const p = P(e, s.x + ux * Math.cos(a) * r, s.y + b.h * 0.5 + Math.sin(a) * r, s.z + uz * Math.cos(a) * r);
          if (p) pts.push(p);
        }
        stroke(e, pts, "#e8f0ff", (pts[0]?.s ?? 0) * 0.03, 0.8 * (1 - ago / 0.6));
      }
      const pts = b.past.filter((s) => t0 - s.t < 0.2).map((s) => P(e, s.x, s.y + b.h * 0.5, s.z)).filter((p): p is Spot => !!p);
      if (pts.length > 1) stroke(e, pts, "#b8c8ff", pts[0].s * 0.5, 0.18);
    },
    over: (e, b) => {
      const s = now(b);
      const g = P(e, s.x, s.y, s.z);
      if (!g) return;
      for (let i = 0; i < 2; i++) {
        const k = (e.age * 1.8 + i / 2) % 1;
        ring(e, s.x, s.y + b.h * 0.08, s.z, 0.3 + 0.8 * k, "#dfe8ff", g.s * 0.02, 0.7 * (1 - k));
      }
    },
    hit: (e, b, h) => {
      const g = P(e, h.x, h.y, h.z);
      if (!g) return;
      const pw = Math.max(0.7, Math.min(1.5, h.power / 6)) * b.scale;
      flash(e, "#ffffff", 0.5 * (1 - h.ago / 0.07));
      for (let j = 0; j < 3; j++) {
        const t = h.ago - j * 0.09;
        if (t < 0) continue;
        const k = t / 0.7;
        ring(e, h.x, h.y + 0.03, h.z, (0.3 + 5 * ease(k)) * pw, "#ffffff", g.s * 0.09 * (1 - k), 1 - k);
      }
      for (let i = 0; i < 30; i++) {
        const a = (i / 30) * TAU + rnd(i, 76) * 0.2;
        const d = (0.4 + 3.4 * ease(h.ago / 0.6)) * pw;
        const p = P(e, h.x + Math.cos(a) * d, h.y + 0.15 + 0.2 * rnd(i, 77), h.z + Math.sin(a) * d);
        if (p) puff(e, p.x, p.y, p.s * 0.35, "#8a7f72", 0.55 * (1 - h.ago / REACH));
      }
    },
  },

  void: {
    doc: "dark matter: black and violet tendrils dragged behind, light spiralling into the piece, an implosion and a black burst on each landing",
    under: (e, b) => {
      thrown(b, 5, 0.8, ({ k, ago, s, seed }) => {
        const [x, y, z] = around(b, seed, 0.25, 0.1 + 0.6 * rnd(seed, 78), s);
        const sw = Math.sin(ago * 9 + seed) * 0.25 * k;
        const p = P(e, x + sw, y + 0.3 * ago, z - sw);
        if (!p) return;
        const r = p.s * (0.18 + 0.4 * k);
        puff(e, p.x, p.y, r, "#07020d", 0.85 * (1 - k));
        glow(e, p.x, p.y, r * 1.2, "#8a2be2", 0.35 * (1 - k));
      }, 0.4);
    },
    over: (e, b) => {
      const s = now(b);
      const c = P(e, s.x, s.y + b.h * 0.5, s.z);
      if (!c) return;
      glow(e, c.x, c.y, c.s * b.h * 1.0, "#9b3cff", 0.45);
      // motes spiralling inward
      for (let i = 0; i < 24; i++) {
        const k = (e.age * (0.7 + 0.5 * rnd(i, 79)) + rnd(i, 80)) % 1;
        const a = rnd(i, 81) * TAU + k * 5;
        const r = (1 - k) * 1.3 + 0.15;
        const p = P(e, s.x + Math.cos(a) * r, s.y + b.h * (0.2 + 0.7 * rnd(i, 82)), s.z + Math.sin(a) * r);
        if (p) glow(e, p.x, p.y, p.s * 0.08, k > 0.8 ? "#ffffff" : "#c58bff", k);
      }
      ring(e, s.x, s.y + b.h * 0.5, s.z, 0.6 * b.scale + 0.05 * Math.sin(e.age * 7), "#b46bff", c.s * 0.025, 0.6);
    },
    hit: (e, b, h) => {
      const c = P(e, h.x, h.y + 0.5, h.z);
      if (!c) return;
      const pw = Math.max(0.7, Math.min(1.5, h.power / 6)) * b.scale;
      const pull = 0.15;
      if (h.ago < pull) {
        for (let i = 0; i < 30; i++) {
          const a = rnd(i, 83) * TAU;
          const r = 2.5 * (1 - h.ago / pull) * pw;
          const p = P(e, h.x + Math.cos(a) * r, h.y + 0.5 + (rnd(i, 84) - 0.5) * r, h.z + Math.sin(a) * r);
          if (p) glow(e, p.x, p.y, p.s * 0.1, "#d7b0ff", 1);
        }
        return;
      }
      const t = h.ago - pull;
      const k = t / (REACH - pull);
      // a black sphere swelling with a violet rim, then a ring
      const r = c.s * pw * (0.3 + 1.4 * ease(k / 0.3));
      glow(e, c.x, c.y, r * 1.8, "#9b3cff", 1 - k);
      const { ctx } = e;
      ctx.save();
      ctx.globalAlpha = clamp(1 - k * 1.4);
      ctx.fillStyle = "#050009";
      ctx.beginPath();
      ctx.arc(c.x, c.y, r * 0.8, 0, TAU);
      ctx.fill();
      ctx.restore();
      ring(e, h.x, h.y + 0.5, h.z, (0.4 + 3.5 * ease(k)) * pw, "#c58bff", c.s * 0.06, 1 - k);
      for (let i = 0; i < 5; i++) {
        const a = rnd(tick(e, 400 + i), 85) * TAU;
        bolt(e, c, { x: c.x + Math.cos(a) * r * 1.6, y: c.y + Math.sin(a) * r * 1.6 }, "#b46bff", c.s * 0.03, tick(e, 410 + i), 1 - k, 0.35);
      }
    },
  },

  gold: {
    doc: "twinkling gold dust drifting down behind the piece, a ring of glints round it, a star burst of golden light on each landing",
    under: (e, b) => {
      thrown(b, 8, REACH, ({ k, ago, s, seed }) => {
        const [x, y, z] = around(b, seed, 0.35, rnd(seed, 86), s);
        const p = P(e, x + Math.sin(ago * 3 + seed) * 0.1, Math.max(0.02, y - 0.5 * ago), z);
        if (!p) return;
        const tw = 0.5 + 0.5 * Math.sin(e.age * 14 + seed * 1.7);
        glint(e, p.x, p.y, p.s * 0.12 * (0.5 + tw), tw > 0.8 ? "#ffffff" : "#ffd76a", (1 - k) * (0.4 + 0.6 * tw));
      }, 0.4);
    },
    over: (e, b) => {
      const s = now(b);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * TAU + e.age * 1.6;
        const p = P(e, s.x + Math.cos(a) * 0.5 * b.scale, s.y + b.h * (0.45 + 0.15 * Math.sin(e.age * 3 + i)), s.z + Math.sin(a) * 0.5 * b.scale);
        const tw = 0.5 + 0.5 * Math.sin(e.age * 9 + i * 2);
        if (p) glint(e, p.x, p.y, p.s * 0.14 * (0.5 + tw), "#ffe08a", 0.9);
      }
      const c = P(e, s.x, s.y + b.h * 0.7, s.z);
      if (c) glint(e, c.x + c.s * 0.15, c.y - c.s * 0.2, c.s * 0.4 * (0.5 + 0.5 * Math.sin(e.age * 5)), "#ffffff", 0.9);
    },
    hit: (e, b, h) => {
      const c = P(e, h.x, h.y + b.h * 0.5, h.z);
      if (!c) return;
      const k = h.ago / 0.9;
      const pw = Math.max(0.7, Math.min(1.5, h.power / 6)) * b.scale;
      glint(e, c.x, c.y, c.s * 3 * pw * (1 - k) * ease(h.ago / 0.08), "#fff4c8", 1 - k);
      glow(e, c.x, c.y, c.s * 2 * pw, "#ffcf40", 0.8 * (1 - k));
      for (let i = 0; i < 40; i++) {
        const a = rnd(i, 87) * TAU;
        const v = (1.5 + 3 * rnd(i, 88)) * pw;
        const t = h.ago;
        const p = P(e, h.x + Math.cos(a) * v * t, h.y + b.h * 0.5 + Math.max(-b.h * 0.5, (2 + 3 * rnd(i, 89)) * t - 3 * t * t), h.z + Math.sin(a) * v * t);
        if (p) glint(e, p.x, p.y, p.s * 0.13, i % 4 ? "#ffd76a" : "#ffffff", 1 - k);
      }
    },
  },
};

/** Flame tongues: teardrops rising from a ring round the piece, flickering; the half behind it (front = false) or before it. */
function tongues(e: Env, b: Body, front: boolean) {
  const s = b.past[0];
  const mid = P(e, s.x, s.y, s.z);
  if (!mid) return;
  const { ctx } = e;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = front ? 0.6 : 1;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU + rnd(i, 7);
    const r = 0.32 * b.scale;
    const p = P(e, s.x + Math.cos(a) * r, s.y + b.h * 0.05, s.z + Math.sin(a) * r);
    if (!p || p.d < mid.d !== front) continue;
    const fl = 0.55 + 0.45 * Math.sin(e.age * (11 + 5 * rnd(i, 8)) + i * 2.1);
    const tall = p.s * b.h * (front ? 0.25 + 0.3 * fl : 0.4 + 0.5 * fl) * (0.6 + 0.6 * rnd(i, 9));
    const wide = p.s * 0.13 * b.scale * (0.7 + 0.5 * rnd(i, 10));
    const sway = Math.sin(e.age * 7 + i) * wide * 0.8;
    for (const [col, sc] of [["rgba(255,90,20,0.55)", 1], ["rgba(255,200,60,0.6)", 0.6], ["rgba(255,250,220,0.7)", 0.3]] as [string, number][]) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(p.x - wide * sc, p.y);
      ctx.quadraticCurveTo(p.x - wide * sc, p.y - tall * sc * 0.5, p.x + sway, p.y - tall * sc);
      ctx.quadraticCurveTo(p.x + wide * sc, p.y - tall * sc * 0.5, p.x + wide * sc, p.y);
      ctx.fill();
    }
  }
  ctx.restore();
}
/** One spark thrown from (x, y, z) with velocity v, `t` seconds ago, at share k of its life: a streak along its flight that bounces on the board. */
function spark(e: Env, x: number, y: number, z: number, vx: number, vy: number, vz: number, t: number, k: number) {
  if (k >= 1) return;
  const at = (tt: number) => {
    let py = y + vy * tt - 4.9 * tt * tt;
    if (py < 0) py = -py * 0.35;
    return P(e, x + vx * tt, py, z + vz * tt);
  };
  const a = at(t);
  const b = at(Math.max(0, t - 0.03));
  if (!a || !b) return;
  stroke(e, [b, a], k < 0.3 ? "#fff3c0" : "#ffa030", a.s * 0.022, 1 - k);
}
function hexRgb(h: string): [number, number, number] {
  return [1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) || 0) / 255) as [number, number, number];
}

/** The element names in a "trail" option ("fire", "ice all" ...), unknown words left out; `all` = every piece that moves, not only the hero. */
export function parseTrail(trail: string | undefined): { names: string[]; all: boolean } {
  const words = (trail ?? "").split(/\s+/).filter(Boolean);
  return { names: words.filter((w) => w in ELEMENTS), all: words.includes("all") };
}

/** Landings and sudden stops along a path (newest first): where the speed fell from fast to almost nothing. */
export function hitsOf(past: Sample[]): Hit[] {
  const out: Hit[] = [];
  for (let i = 1; i < past.length; i++) {
    const s = past[i - 1];
    const before = past[i];
    if (before.v > 2.5 && s.v < 0.35 * before.v && (before.vy < -0.5 || s.y < 0.3)) out.push({ ago: past[0].t - s.t, x: s.x, y: Math.max(0, s.y), z: s.z, power: before.v });
  }
  // one burst per landing, even when the piece needs two samples to stop
  return out.filter((h, i) => i === 0 || h.ago - out[i - 1].ago > STEP * 1.5).slice(0, 3);
}

/** Speeds for a path: each sample against the one before it (newest first); jumps over 3 squares are a new piece, not a move. */
export function withSpeed(path: { t: number; x: number; y: number; z: number }[]): Sample[] {
  const out: Sample[] = [];
  for (let i = 0; i < path.length; i++) {
    const s = path[i];
    const o = path[i + 1];
    const dt = o ? s.t - o.t : 1;
    let [vx, vy, vz] = o ? [(s.x - o.x) / dt, (s.y - o.y) / dt, (s.z - o.z) / dt] : [0, 0, 0];
    if (Math.hypot(vx, vy, vz) * dt > 3) {
      // a teleport: the path ends here
      out.push({ ...s, vx: 0, vy: 0, vz: 0, v: 0 });
      break;
    }
    out.push({ ...s, vx, vy, vz, v: Math.hypot(vx, vy, vz) });
  }
  return out;
}
