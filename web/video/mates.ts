// Checkmate scenes for the promo videos: the giant king falls, in eight ways. One shot, "kingfall", whose option "mate"
// picks the way. director.ts hands in its painting helpers (mateShots), so this file never imports its code and a new way
// is added here only (a comment line over it feeds `video.py shots mate`).
import type { PieceSymbol } from "chess.js";

import { rgba } from "../src/ui/studio/draw2d";
import { rnd, TAU } from "../src/ui/studio/motion/kit";
import { ALL, piece, pieceOf } from "../src/ui/studio/motion/modelFx";
import { project, type Cam } from "../src/ui/studio/motion/worldFx";
import type { PlanShot } from "./director";

type RGB = [number, number, number];
type V3 = [number, number, number];
interface P3 {
  type: PieceSymbol;
  x: number;
  y?: number;
  z: number;
  color: RGB;
  scale?: number;
  yaw?: number;
  roll?: number;
  pitch?: number;
  alpha?: number;
  metal?: number;
}
/** The director's painting helpers (see `video.py api`). */
export interface Kit {
  ctx: CanvasRenderingContext2D;
  lens: number;
  lookAt(x: number, y: number, z: number, tx: number, ty: number, tz: number, f: number): Cam;
  stage(cam: Cam, shot: PlanShot): { accent: string };
  pieces(cam: Cam, list: P3[]): void;
  sidesOf(shot: PlanShot): [RGB, RGB];
  words(text: string, age: number, from: number, col: string, y: number): void;
  glow(x: number, y: number, r: number, col: string, a?: number): void;
  white(a: number, col?: string): void;
  shake(age: number, amp: number): void;
  speed(age: number, col: string, a: number): void;
  vignette(s: number): void;
  slam(cam: Cam, x: number, z: number, t: number, size?: number): void;
  line3(cam: Cam, p0: V3, p1: V3, col: string, wide: number, k: number): void;
}
/** One frame of a mate: `t` is seconds since the hit (negative before it). Paints the world and returns the text colour. */
interface Scene {
  age: number;
  life: number;
  t: number;
  shot: PlanShot;
  /** The attacker's colour and piece, the king's colour and piece. */
  mine: RGB;
  theirs: RGB;
  hero: PieceSymbol;
  king: PieceSymbol;
}
type Way = (k: Kit, s: Scene) => string;

const W = 1080;
const H = 1920;
/** The giant king stands here, this big. */
const KZ = 3;
const KS = 4.2;
const clamp = (v: number) => Math.max(0, Math.min(1, v));
const ease = (v: number) => 1 - Math.pow(1 - clamp(v), 3);
const mix = (a: RGB, b: RGB, k: number): RGB => a.map((v, i) => v + (b[i] - v) * clamp(k)) as RGB;
const ICE: RGB = [0.62, 0.86, 1];
const HOT: RGB = [1, 0.96, 0.82];
const CHAR: RGB = [0.07, 0.07, 0.08];
const tall = (type: PieceSymbol, scale: number) => piece(type).tall * scale;

/** A piece tipping over about its foot by `ang` (0 upright, PI / 2 flat) toward +x (dir 1) or -x. */
function tipped(type: PieceSymbol, x: number, z: number, scale: number, ang: number, dir: number, color: RGB): P3 {
  const h = tall(type, scale);
  return { type, x: x + dir * Math.sin(ang) * h / 2, y: (Math.cos(ang) - 1) * h / 2, z, color, scale, roll: -dir * ang, metal: 0.9 };
}
/** Fall angle t seconds after the push: speeds up like a felled tree and bounces once on the board. */
const felled = (t: number, dur = 0.8) => {
  if (t <= 0) return 0;
  const k = t / dur;
  if (k < 1) return (Math.PI / 2) * k * k;
  const b = (k - 1) * 3;
  return Math.PI / 2 - (b < 1 ? 0.12 * Math.sin(b * Math.PI) : 0);
};
/** A jagged line from a to b in n steps, `amp` pixels off course, the same while `seed` stays. */
function jag(a: [number, number], b: [number, number], n: number, amp: number, seed: number): [number, number][] {
  const nx = -(b[1] - a[1]);
  const ny = b[0] - a[0];
  const len = Math.hypot(nx, ny) || 1;
  return Array.from({ length: n + 1 }, (_, i) => {
    const k = i / n;
    const off = i && i < n ? (rnd(i, seed) - 0.5) * 2 * amp : 0;
    return [a[0] + (b[0] - a[0]) * k + (nx / len) * off, a[1] + (b[1] - a[1]) * k + (ny / len) * off];
  });
}
/** A glowing stroke through screen points: wide halo, colour, white core. */
function bolt(k: Kit, pts: [number, number][], col: string, wide: number, a = 1) {
  const { ctx } = k;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const [lw, al, cc] of [[wide * 4, 0.25, col], [wide, 0.9, col], [wide * 0.35, 1, "#ffffff"]] as [number, number, string][]) {
    ctx.strokeStyle = cc;
    ctx.globalAlpha = al * a;
    ctx.lineWidth = lw;
    ctx.beginPath();
    for (const [x, y] of pts) ctx.lineTo(x, y);
    ctx.stroke();
  }
  ctx.restore();
}
/** A flat quad through world points; null when any is behind the camera. */
function quad(k: Kit, cam: Cam, pts: V3[], fill: string | CanvasGradient) {
  const q = pts.map((p) => project(cam, ...p));
  if (q.some((p) => !p)) return;
  k.ctx.fillStyle = fill;
  k.ctx.beginPath();
  for (const p of q) k.ctx.lineTo(p!.x, p!.y);
  k.ctx.fill();
}
/** A golden crown on the screen at (x, y), `size` pixels wide, turned by `spin` about its upright axis and tilted by `tilt`. */
function crown(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, spin: number, tilt: number, a = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  ctx.scale((size / 2) * Math.max(0.12, Math.abs(Math.cos(spin))), size / 2);
  ctx.globalAlpha = a;
  const gold = ctx.createLinearGradient(0, -0.8, 0, 0.6);
  gold.addColorStop(0, "#fff4c2");
  gold.addColorStop(0.45, "#ffc83a");
  gold.addColorStop(1, "#9a5a08");
  const tips: [number, number][] = [[-1, -0.62], [-0.5, -0.28], [0, -0.82], [0.5, -0.28], [1, -0.62]];
  ctx.fillStyle = gold;
  ctx.strokeStyle = "#5a3204";
  ctx.lineWidth = 0.05;
  ctx.beginPath();
  ctx.moveTo(-1, 0.55);
  ctx.lineTo(-1, -0.62);
  tips.forEach(([tx, ty], i) => {
    ctx.lineTo(tx, ty);
    if (i < 4) ctx.lineTo(tx + 0.25, 0.02);
  });
  ctx.lineTo(1, 0.55);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#ffe68a";
  ctx.fillRect(-1, 0.2, 2, 0.12);
  tips.forEach(([tx, ty]) => {
    ctx.beginPath();
    ctx.arc(tx, ty - 0.06, 0.11, 0, TAU);
    ctx.fill();
  });
  ["#e0182d", "#2a6cff", "#e0182d"].forEach((jc, i) => {
    ctx.fillStyle = jc;
    ctx.beginPath();
    ctx.arc(-0.55 + i * 0.55, 0.4, 0.11, 0, TAU);
    ctx.fill();
  });
  ctx.restore();
}
/** Grey smoke clouds rising from screen point (x, y) for `t` seconds. */
function smoke(k: Kit, x: number, y: number, size: number, t: number, col = "rgba(70,70,78,0.7)") {
  for (let i = 0; i < 9; i++) {
    const u = t - i * 0.06;
    if (u <= 0) continue;
    k.glow(x + (rnd(i, 61) - 0.5) * size * (1 + u), y - size * u * (0.8 + rnd(i, 62)), size * (0.5 + u * 0.9), col, clamp(1.2 - u * 0.6) * 0.6);
  }
}
/** Embers or flakes: n points born over time from `at`, drifting by (vx, vy) pixels per second with a swirl. */
function sparks(k: Kit, n: number, age: number, at: (i: number) => [number, number, number], vx: number, vy: number, col: string, size: number, life = 1) {
  const { ctx } = k;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.fillStyle = col;
  for (let i = 0; i < n; i++) {
    const [x, y, born] = at(i);
    const u = age - born;
    if (u < 0 || u > life) continue;
    ctx.globalAlpha = 1 - u / life;
    const sz = size * (0.4 + rnd(i, 71));
    ctx.fillRect(x + vx * u * (0.6 + rnd(i, 72)) + Math.sin(u * 5 + i) * 20, y + vy * u * (0.6 + rnd(i, 73)) + 300 * u * u * (vy > 0 ? 1 : 0), sz, sz);
  }
  ctx.restore();
}

const WAYS: Record<string, Way> = {
  // The king freezes to ice from the foot up, frost cracks race over it, then it bursts into glass shards in slow motion.
  glass: (k, s) => {
    const { ctx } = k;
    const { age, t } = s;
    const burst = 0.45;
    const b = t - burst;
    const cam = b < 0 ? k.lookAt(1.1, 0.5 + 0.3 * clamp(t + 0.6), -1.2 + 0.4 * age, 0, 2.6, KZ, k.lens) : k.lookAt(3.4 + 0.4 * b, 1.4, -3.8, 0, 2.2, KZ, k.lens);
    ctx.save();
    k.shake(age, b < 0 ? 4 + 30 * clamp(t / burst) : 90 * clamp(1 - b / 0.5));
    const l = k.stage(cam, s.shot);
    const hx = -2.2 + 2 * ease(age / Math.max(0.2, age - t));
    const top = project(cam, 0, tall(s.king, KS), KZ);
    const foot = project(cam, 0, 0, KZ);
    if (b < 0) {
      k.pieces(cam, [{ type: s.king, x: 0, z: KZ, color: mix(s.theirs, ICE, t / 0.35), scale: KS, yaw: 0.4, metal: 1 }, { type: s.hero, x: hx, z: 0.6, color: s.mine, scale: 1.3, metal: 1 }]);
      if (top && foot && t > 0) {
        const wide = top.s * KS * 0.16;
        for (let i = 0; i < 9; i++) {
          const grow = clamp((t - i * 0.03) / 0.25);
          const y0 = foot.y - (foot.y - top.y) * rnd(i, 41);
          const pts = jag([foot.x + (rnd(i, 42) - 0.5) * wide, y0], [foot.x + (rnd(i, 43) - 0.5) * wide * 2, y0 - (foot.y - top.y) * 0.35], 6, wide * 0.25, i + 50);
          bolt(k, pts.slice(0, Math.max(1, Math.ceil(pts.length * grow))), "#9fe6ff", 5);
        }
        k.glow(foot.x, (foot.y + top.y) / 2, (foot.y - top.y) * 0.8, rgba("#9fe6ff", 0.5), clamp(t / burst));
      }
    } else {
      // Bullet time: the shards crawl for half a second, then fly.
      const u = b < 0.5 ? b * 0.25 : 0.125 + (b - 0.5) * 1.3;
      const h = tall(s.king, KS);
      const shards: [number, number, () => void][] = [];
      for (let i = 0; i < 90; i++) {
        const a = rnd(i, 1) * TAU;
        const v = 2 + 7 * rnd(i, 2);
        const p: V3 = [Math.cos(a) * (0.3 + v * u), Math.max(0.05, h * rnd(i, 3) + (2 + 5 * rnd(i, 4)) * u - 6 * u * u), KZ + Math.sin(a) * (0.3 + v * u)];
        const sp = project(cam, ...p);
        if (!sp) continue;
        const r = sp.s * (0.12 + 0.3 * rnd(i, 5));
        const spin = u * (6 + 10 * rnd(i, 6)) + i;
        shards.push([sp.d, sp.x, () => {
          ctx.save();
          ctx.translate(sp.x, sp.y);
          ctx.rotate(spin);
          ctx.scale(1, 0.4 + 0.6 * Math.abs(Math.sin(spin * 0.7)));
          const g = ctx.createLinearGradient(-r, -r, r, r);
          g.addColorStop(0, "rgba(235,250,255,0.95)");
          g.addColorStop(1, rgba("#4aa8e0", 0.55));
          ctx.fillStyle = g;
          ctx.strokeStyle = "rgba(255,255,255,0.9)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(0, -r);
          ctx.lineTo(r * (0.5 + rnd(i, 7)), r * 0.6);
          ctx.lineTo(-r * (0.4 + rnd(i, 8)), r * 0.4);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }]);
      }
      k.slam(cam, 0, KZ, b * 0.5, 3.6);
      if (foot) k.glow(foot.x, foot.y - foot.s * h * 0.4, foot.s * h * (0.6 + 3 * u), rgba("#bdf0ff", 0.8), clamp(1 - b / 0.9));
      k.pieces(cam, [{ type: s.hero, x: hx, z: 0.6, color: s.mine, scale: 1.3, metal: 1 }]);
      shards.sort((p, q) => q[0] - p[0]).forEach(([, , draw]) => draw());
    }
    ctx.restore();
    k.white(b > 0 ? clamp(1 - b / 0.18) : 0, "#e8fbff");
    if (b < 0) k.speed(age, "#9fe6ff", 0.25 + 0.4 * clamp(t / burst));
    return l.accent;
  },
  // A storm: a bolt misses and scorches the board, the second hits the king white-hot, the third fells it, smoking and black.
  lightning: (k, s) => {
    const { ctx } = k;
    const { age, t } = s;
    const strikes = [-0.3, 0, 0.55];
    const last = t - strikes[2];
    const cam = last < 0 ? k.lookAt(-1.3, 0.7, -2.6 + 0.3 * age, 0, 3, KZ, k.lens) : k.lookAt(4.2, 1.2, -3.2, 0.6, 1.4, KZ, k.lens);
    const since = strikes.map((at) => t - at);
    const on = (u: number) => u >= 0 && u < 0.2 && Math.floor(u * 40) % 3 !== 2;
    ctx.save();
    k.shake(age, 8 + since.reduce((m, u) => Math.max(m, u >= 0 ? 80 * clamp(1 - u / 0.4) : 0), 0));
    const l = k.stage(cam, s.shot);
    ctx.fillStyle = "rgba(4,4,16,0.55)";
    ctx.fillRect(-W, -H, W * 2, H * 2);
    // Rain.
    ctx.strokeStyle = "rgba(170,190,255,0.25)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 70; i++) {
      const x = ((rnd(i, 11) * W * 1.4 + age * 400) % (W * 1.4)) - W * 0.7;
      const y = ((rnd(i, 12) * H + age * 2600) % H) - H / 2;
      ctx.moveTo(x, y);
      ctx.lineTo(x - 30, y + 110);
    }
    ctx.stroke();
    const scorch = project(cam, -1.6, 0, KZ - 1);
    if (scorch && since[0] > 0) k.glow(scorch.x, scorch.y, scorch.s * 1.2, "rgba(255,140,60,0.7)", clamp(1 - since[0] / 1.5));
    k.slam(cam, -1.6, KZ - 1, since[0] * 0.8, 1.6);
    const hot = since[1] < 0 ? 0 : last < 0 ? clamp(1 - since[1] / 0.9) : 0;
    const col = last > 0 ? CHAR : mix(mix(s.theirs, CHAR, since[1] > 0 ? 0.6 : 0), HOT, hot);
    const king = tipped(s.king, 0, KZ, KS, felled(last - 0.1, 0.7), 1, col);
    king.yaw = 0.3;
    k.pieces(cam, [king, { type: s.hero, x: -0.9, z: 0.4, color: s.mine, scale: 1.3, yaw: age, metal: 1 }]);
    const head = project(cam, 0, tall(s.king, KS) * 0.95, KZ);
    if (head && hot > 0) k.glow(head.x, head.y + head.s * 2, head.s * 4, "rgba(255,240,200,0.8)", hot);
    // Arcs crawling over the king after the hit.
    if (head && since[1] > 0 && last < 0.4) for (let i = 0; i < 4; i++) {
      const y0 = head.y + head.s * KS * 0.8 * rnd(i, Math.floor(age * 20));
      bolt(k, jag([head.x - head.s * 0.6, y0], [head.x + head.s * 0.6, y0 + head.s * 0.4], 5, head.s * 0.25, Math.floor(age * 20) + i), "#8ab8ff", 3);
    }
    if (head && last > 0.5) smoke(k, head.x, head.y + head.s * 3, head.s * 2.5, last - 0.5);
    const targets: V3[] = [[-1.6, 0, KZ - 1], [0, tall(s.king, KS), KZ], [0.4, tall(s.king, KS) * 0.9, KZ]];
    strikes.forEach((_, i) => {
      if (!on(since[i])) return;
      const end = project(cam, ...targets[i]);
      if (!end) return;
      const seed = Math.floor(age * 15) * 7 + i;
      const from: [number, number] = [end.x + (rnd(i, 13) - 0.5) * W * 0.8, -H / 2 - 40];
      const main = jag(from, [end.x, end.y], 16, 70, seed);
      bolt(k, main, "#a8c4ff", i === 2 ? 22 : 14);
      for (let j = 0; j < 3; j++) {
        const at = main[3 + j * 4];
        bolt(k, jag(at, [at[0] + (rnd(j, seed) - 0.5) * 500, at[1] + 200 + 200 * rnd(j, seed + 1)], 6, 40, seed + j * 3), "#a8c4ff", 5);
      }
      k.glow(end.x, end.y, end.s * 3, "rgba(220,230,255,0.9)");
    });
    ctx.restore();
    k.white(Math.max(...since.map((u) => (on(u) ? 0.55 : 0))), "#dfe6ff");
    return l.accent;
  },
  // The hero lands hard, glowing cracks run to the king, the board breaks open into a lava pit and the king sinks into it.
  abyss: (k, s) => {
    const { ctx } = k;
    const { age, t } = s;
    const open = clamp((t - 0.3) / 0.5);
    const sink = Math.max(0, t - 0.55);
    const cam = t < 0.3 ? k.lookAt(1.4, 1.1, -2.6, 0, 1.6, KZ, k.lens) : k.lookAt(2.6, 4.6 + sink, -1.8, 0, 0.6, KZ, k.lens);
    ctx.save();
    k.shake(age, (t > 0 ? 70 * clamp(1 - t / 0.5) : 5) + 25 * open * (1 - open) * 4 + 10 * clamp(sink));
    const l = k.stage(cam, s.shot);
    const r = 2.1 * ease(open);
    const ring = (rad: number, y = 0): V3[] => Array.from({ length: 24 }, (_, i): V3 => [Math.cos((i / 24) * TAU) * rad, y, KZ + Math.sin((i / 24) * TAU) * rad]);
    // Cracks from the hero to the king, glowing like lava.
    if (t > 0) for (let i = 0; i < 5; i++) {
      const p0: V3 = [(i - 2) * 0.2, 0.02, 0.4];
      const p1: V3 = [(i - 2) * 0.9 + (rnd(i, 21) - 0.5), 0.02, KZ + (rnd(i, 22) - 0.5) * 2];
      k.line3(cam, p0, p1, "#ff6a1a", 6, clamp(t / 0.3 - i * 0.05));
    }
    if (open > 0) {
      const g = project(cam, 0, 0, KZ);
      const pit = ring(r).map((p) => project(cam, ...p));
      if (g && pit.every(Boolean)) {
        const lava = ctx.createRadialGradient(g.x, g.y, 0, g.x, g.y, g.s * r * 1.2);
        lava.addColorStop(0, "#fff0a0");
        lava.addColorStop(0.35, "#ff7a10");
        lava.addColorStop(1, "#300400");
        ctx.fillStyle = lava;
        ctx.beginPath();
        for (const p of pit) ctx.lineTo(p!.x, p!.y);
        ctx.fill();
        // Tiles around the rim drop into the pit.
        for (let i = 0; i < 14; i++) {
          const a = (i / 14) * TAU + 0.2;
          const d = r + 0.3 + 0.6 * rnd(i, 23);
          const drop = Math.max(0, open * 1.4 - rnd(i, 24)) ** 2 * 5;
          const cx = Math.cos(a) * d;
          const cz = KZ + Math.sin(a) * d;
          quad(k, cam, [[cx - 0.4, -drop, cz - 0.4], [cx + 0.4, -drop, cz - 0.4], [cx + 0.4, -drop - 0.15, cz + 0.4], [cx - 0.4, -drop - 0.15, cz + 0.4]], i % 2 ? "#3a2a24" : "#a08070");
        }
      }
      const ember = g;
      if (ember) sparks(k, 60, age, (i) => [ember.x + (rnd(i, 25) - 0.5) * ember.s * r * 1.6, ember.y, s.age - s.t + 0.3 + rnd(i, 26) * 1.6], 0, -ember.s * 3, "#ffb040", 7, 0.9);
    }
    // The king sinks: below the board it shows only through the pit.
    const king: P3 = { type: s.king, x: 0, y: -sink * sink * 5, z: KZ, color: mix(s.theirs, [0.5, 0.12, 0.02], sink), scale: KS, roll: Math.sin(age * 9) * 0.06 * open, yaw: 0.3, metal: 0.9 };
    const mid = project(cam, 0, 0, KZ);
    ctx.save();
    if (sink > 0 && mid) {
      const pit = ring(Math.max(r, 0.01)).map((p) => project(cam, ...p)!).filter(Boolean);
      const area = pit.reduce((a, p, i) => a + p.x * pit[(i + 1) % pit.length].y - pit[(i + 1) % pit.length].x * p.y, 0);
      if (area < 0) pit.reverse();
      ctx.beginPath();
      ctx.rect(-W, -H * 2, W * 2, H * 2 + mid.y);
      ctx.moveTo(pit[0].x, pit[0].y);
      for (const p of pit) ctx.lineTo(p.x, p.y);
      ctx.closePath();
      ctx.clip();
    }
    k.pieces(cam, [king]);
    ctx.restore();
    k.pieces(cam, [{ type: s.hero, x: 0, y: t < 0 ? -t * 14 : 0, z: 0.4, color: s.mine, scale: 1.3, metal: 1 }]);
    k.slam(cam, 0, 0.4, t * 0.8, 2.2);
    if (mid && open > 0) k.glow(mid.x, mid.y, mid.s * r * 1.6, "rgba(255,110,20,0.7)", open);
    ctx.restore();
    k.white(t > 0 ? clamp(1 - t / 0.15) : 0, "#ffd9a8");
    if (t < 0) k.speed(age, "#ffb070", 0.5);
    return l.accent;
  },
  // A comet hit knocks the crown off: in slow motion it spins past the lens while the king topples, then it lands at the hero's foot.
  crown: (k, s) => {
    const { ctx } = k;
    const { age, t } = s;
    // Slow motion from the hit for 1.1 s.
    const tl = t < 0 ? t : t < 1.1 ? t * 0.3 : 0.33 + (t - 1.1) * 1.2;
    const landed = t >= 1.1;
    const h = tall(s.king, KS);
    const cam = landed ? k.lookAt(-0.6, 0.35, -1.6, 0.2, 0.5, 1.4, k.lens) : k.lookAt(1.6, 1.6, -3.6, 0, 2.6, KZ, k.lens);
    ctx.save();
    k.shake(age, t > 0 && t < 0.3 ? 70 : landed ? 40 * clamp(1 - (t - 1.1) / 0.3) : 6);
    const l = k.stage(cam, s.shot);
    const qk = clamp((t + 0.5) / 0.5);
    const q: V3 = t < 0 ? [-3 + 2.6 * ease(qk), 1.5 + 2 * qk, KZ - 2 + 1.4 * qk] : [-0.4, 0, KZ - 1.4];
    if (t < 0) for (let j = 1; j < 9; j++) {
      const kk = ease(Math.max(0, qk - j * 0.05));
      const p = project(cam, -3 + 2.6 * kk, 1.5 + 2 * kk, KZ - 2 + 1.4 * kk);
      if (p) k.glow(p.x, p.y, p.s * (1.3 - j * 0.12), rgba(l.accent, 0.7), 1 - j / 9);
    }
    const king = tipped(s.king, 0, KZ, KS, felled(tl, landed ? 0.5 : 0.8), 1, s.theirs);
    king.yaw = 0.3;
    k.pieces(cam, [king, { type: s.hero, x: q[0], y: t < 0 ? q[1] : 0, z: q[2], color: s.mine, scale: 1.3, yaw: age * 3, metal: 1 }]);
    // The crown: off the head toward the lens, then down on the board in front of the hero.
    const c: V3 | null = t < 0 ? null : !landed ? [-1.6 * tl, h + 4 * tl - 3 * tl * tl, KZ - 6 * tl] : (() => {
      const u = t - 1.1;
      const bounce = u < 0.35 ? (1 - u / 0.35) ** 2 * 2.4 : u < 0.55 ? Math.sin(((u - 0.35) / 0.2) * Math.PI) * 0.25 : 0;
      return [-0.3, 0.25 + bounce, 0.6];
    })();
    const cp = c && project(cam, ...c);
    if (cp) {
      const spin = landed ? Math.max(0, 1.2 - (t - 1.1)) * 10 : tl * 14;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.translate(cp.x, cp.y);
      ctx.rotate(age * 0.8);
      ctx.fillStyle = "rgba(255,210,110,0.12)";
      for (let i = 0; i < 10; i++) {
        ctx.rotate(TAU / 10);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(-cp.s * 0.3, -H);
        ctx.lineTo(cp.s * 0.3, -H);
        ctx.fill();
      }
      ctx.restore();
      k.glow(cp.x, cp.y, cp.s * 1.4, "rgba(255,210,100,0.8)");
      crown(ctx, cp.x, cp.y, cp.s * 0.9, spin, landed ? 0 : tl * 3);
    }
    if (landed) k.slam(cam, -0.3, 0.6, (t - 1.1) * 0.7, 0.8);
    ctx.restore();
    k.white(t > 0 ? clamp(1 - t / 0.12) : 0);
    if (t < 0) k.speed(age, l.accent, 0.6);
    return l.accent;
  },
  // Time stops on the hit: colour drains, a shock dome hangs in the air with the pieces frozen mid-flight while the camera circles; then time snaps back.
  timestop: (k, s) => {
    const { ctx } = k;
    const { age, t, life } = s;
    const frz = Math.max(0.4, Math.min(1.4, life - (age - t) - 0.6));
    const tw = t < 0 ? t : t < frz ? t * 0.04 : frz * 0.04 + (t - frz) * 1.6;
    const frozen = t > 0 && t < frz;
    const a = 0.5 + (t > 0 ? Math.min(t, frz) * 1.1 : 0);
    const cam = k.lookAt(Math.sin(a) * 5.2, 1.3, KZ - Math.cos(a) * 5.2, 0, 1.6, KZ, k.lens);
    ctx.save();
    k.shake(age, frozen ? 0 : t > frz ? 90 * clamp(1 - (t - frz) / 0.5) : 5);
    const l = k.stage(cam, s.shot);
    const crowd: P3[] = Array.from({ length: s.shot.count ?? 14 }, (_, i): P3 => {
      const ang = (i / (s.shot.count ?? 14)) * TAU;
      const u = Math.max(0, tw + 0.04);
      const v = 4 + 3 * rnd(i, 31);
      return { type: ALL[1 + (i % 5)], x: Math.cos(ang) * (2.2 + v * u), y: Math.max(0, (3 + 3 * rnd(i, 32)) * u - 4 * u * u + (t > 0 ? 0.6 * rnd(i, 33) : 0)), z: KZ + Math.sin(ang) * (2.2 + v * u), color: s.theirs, scale: 1.1, roll: u * 8 * (rnd(i, 34) - 0.5), pitch: u * 5, metal: 0.9 };
    });
    const king = tipped(s.king, 0, KZ, KS, felled(t - frz, 0.6), 1, s.theirs);
    const hk = clamp((t + 0.45) / 0.45);
    k.pieces(cam, [...crowd, king, { type: s.hero, x: -2.6 + 1.8 * ease(hk), y: 0, z: KZ - 0.9 * ease(hk), color: s.mine, scale: 1.4, metal: 1 }]);
    const core = project(cam, 0, 1.6, KZ);
    if (core && t > 0) {
      // The dome: a thin bright shell with a soft inner glow, frozen while time stands.
      const rad = core.s * (1.4 + 9 * Math.max(0, tw));
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.strokeStyle = rgba(l.accent, 0.9);
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.ellipse(core.x, core.y, rad, rad * 0.92, 0, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,0.6)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(core.x, core.y, rad * 0.96, rad * 0.88, 0, 0, TAU);
      ctx.stroke();
      ctx.restore();
      k.glow(core.x, core.y, rad, rgba(l.accent, 0.35), t > frz ? clamp(1 - (t - frz) / 0.5) : 1);
    }
    ctx.restore();
    if (frozen) {
      ctx.save();
      ctx.globalCompositeOperation = "saturation";
      ctx.fillStyle = `rgba(128,128,128,${0.9 * clamp(t / 0.08)})`;
      ctx.fillRect(-W / 2, -H / 2, W, H);
      ctx.globalCompositeOperation = "soft-light";
      ctx.fillStyle = "rgba(60,120,255,0.5)";
      ctx.fillRect(-W / 2, -H / 2, W, H);
      ctx.restore();
      // Dust hanging in the air.
      ctx.fillStyle = "rgba(255,255,255,0.7)";
      for (let i = 0; i < 50; i++) ctx.fillRect((rnd(i, 35) - 0.5) * W + Math.sin(a * 2 + i) * 30, (rnd(i, 36) - 0.5) * H, 3 + 4 * rnd(i, 37), 3 + 4 * rnd(i, 37));
    }
    k.white(t > 0 ? clamp(1 - t / 0.1) : 0);
    k.white(t > frz ? clamp(1 - (t - frz) / 0.15) : 0);
    if (t < 0 || t > frz) k.speed(age, l.accent, 0.5);
    return l.accent;
  },
  // A meteor burns down out of the sky onto the king: blinding impact, a crater of fire, the king and its army thrown into the air.
  meteor: (k, s) => {
    const { ctx } = k;
    const { age, t } = s;
    const h = tall(s.king, KS);
    const cam = t < 0 ? k.lookAt(-1.6, 0.5, -4.2, 0.6, 4.2, KZ, k.lens) : k.lookAt(5.4 + 0.5 * t, 2.4, -5.4, 0, 1.4, KZ, k.lens);
    ctx.save();
    k.shake(age, t < 0 ? 10 + 40 * clamp(1 + t / 0.7) : 120 * clamp(1 - t / 0.7));
    const l = k.stage(cam, s.shot);
    const crater = project(cam, 0, 0, KZ);
    if (crater && t > 0) {
      ctx.save();
      ctx.translate(crater.x, crater.y);
      ctx.scale(1, 0.35);
      k.glow(0, 0, crater.s * 3.2, "rgba(255,90,10,0.9)", clamp(1.5 - t * 0.5));
      ctx.restore();
      for (let i = 0; i < 3; i++) k.slam(cam, 0, KZ, t * 0.5 - i * 0.12, 3 + i * 2);
      smoke(k, crater.x, crater.y, crater.s * 2.4, t, "rgba(60,40,36,0.8)");
      sparks(k, 80, t, (i) => [crater.x + (rnd(i, 51) - 0.5) * crater.s * 4, crater.y, rnd(i, 52) * 1.2], (rnd(0, 0) - 0.5) * 200, -crater.s * 4, "#ffb347", 8, 1);
    }
    const thrown = (i: number): P3 => {
      const a = rnd(i, 53) * TAU;
      const v = 3 + 5 * rnd(i, 54);
      return { type: ALL[i % 6], x: Math.cos(a) * (1.5 + v * t), y: Math.max(0, (6 + 6 * rnd(i, 55)) * t - 9 * t * t), z: KZ + Math.sin(a) * (1.5 + v * t), color: mix(s.theirs, CHAR, 0.5), scale: 0.9 + 0.5 * rnd(i, 56), roll: t * 7 * (rnd(i, 57) - 0.5), pitch: t * 5, metal: 0.8 };
    };
    const list: P3[] = t < 0 ? Array.from({ length: 10 }, (_, i): P3 => ({ type: ALL[1 + (i % 5)], x: Math.cos(i * 0.63 + 0.4) * 2.4, z: KZ + Math.sin(i * 0.63 + 0.4) * 2.4, color: s.theirs, scale: 1, metal: 0.9 })) : Array.from({ length: 22 }, (_, i) => thrown(i));
    list.push(t < 0 ? { type: s.king, x: 0, z: KZ, color: s.theirs, scale: KS, yaw: 0.3, metal: 0.9 } : { type: s.king, x: 2 * t, y: Math.max(0, 11 * t - 8 * t * t), z: KZ + 2 * t, color: mix(s.theirs, CHAR, 0.7), scale: KS, roll: -t * 3, pitch: t * 2, metal: 0.8 });
    list.push({ type: s.hero, x: -1.2, z: -0.4, color: s.mine, scale: 1.3, metal: 1 });
    k.pieces(cam, list);
    if (t < 0) {
      // The meteor: core, fire and a long trail.
      const k0 = clamp(1 + t / 0.7);
      for (let j = 14; j >= 0; j--) {
        const kk = Math.max(0, k0 - j * 0.025);
        const p = project(cam, 16 * (1 - kk), h * 0.9 + 34 * (1 - kk), KZ + 18 * (1 - kk));
        if (!p) continue;
        const r = Math.max(30, p.s * 1.2) * (1 - j / 16);
        k.glow(p.x, p.y, r * 2.2, j ? "rgba(255,90,20,0.6)" : "rgba(255,170,60,0.95)", 1 - j / 15);
        if (!j) {
          k.glow(p.x, p.y, r, "rgba(255,255,230,1)");
          sparks(k, 30, age, (i) => [p.x, p.y, age - rnd(i, 58) * 0.4], 300, -500, "#ffd27a", 9, 0.4);
        }
      }
    }
    ctx.restore();
    k.white(t > 0 ? clamp(1 - t / 0.3) : 0, "#fff1d6");
    k.white(t > 0 ? 0.35 * clamp(1 - t / 1.2) : 0, "#ff7a20");
    if (t < 0) k.speed(age, "#ffb070", 0.6);
    return l.accent;
  },
  // The hero flashes past and a blade of light cuts the king in two; a frozen beat, then the top half slides off along the cut and crashes down.
  slice: (k, s) => {
    const { ctx } = k;
    const { age, t } = s;
    const cam = k.lookAt(0.6, 0.8, KZ - 4.4 + 0.15 * age, 0, 2.3, KZ, k.lens);
    const slide = Math.max(0, t - 0.4);
    ctx.save();
    k.shake(age, t > 0 && t < 0.25 ? 60 : slide > 0 ? 20 * clamp(1 - slide) : 4);
    const l = k.stage(cam, s.shot);
    const h = tall(s.king, KS);
    const mid = project(cam, 0, h * 0.55, KZ);
    const king: P3 = { type: s.king, x: 0, z: KZ, color: s.theirs, scale: KS, yaw: 0.3, metal: 1 };
    const ang = -0.38;
    const ux = Math.cos(ang);
    const uy = Math.sin(ang);
    if (!mid || t < 0) k.pieces(cam, [king]);
    else {
      const half = (top: boolean) => {
        ctx.save();
        if (top) {
          // Slides along the cut, then gravity takes it, turning.
          const d = slide * slide * 900;
          ctx.translate(mid.x - ux * d, mid.y - uy * d + slide * slide * slide * 2600);
          ctx.rotate(-slide * slide * 2.2);
          ctx.translate(-mid.x, -mid.y);
        }
        const sg = top ? -1 : 1;
        ctx.beginPath();
        ctx.moveTo(mid.x - ux * 3000, mid.y - uy * 3000);
        ctx.lineTo(mid.x + ux * 3000, mid.y + uy * 3000);
        ctx.lineTo(mid.x + ux * 3000 - uy * 3000 * sg, mid.y + uy * 3000 + ux * 3000 * sg);
        ctx.lineTo(mid.x - ux * 3000 - uy * 3000 * sg, mid.y - uy * 3000 + ux * 3000 * sg);
        ctx.clip();
        k.pieces(cam, [king]);
        // The cut face glows hot.
        const wd = mid.s * KS * 0.22;
        bolt(k, [[mid.x - ux * wd, mid.y - uy * wd], [mid.x + ux * wd, mid.y + uy * wd]], "#ff8a2a", 8, clamp(1.4 - slide));
        ctx.restore();
      };
      half(false);
      half(true);
      if (slide > 0.55) k.slam(cam, -1.6, KZ - 0.5, slide - 0.55, 2.4);
      sparks(k, 70, t, (i) => [mid.x + ux * (rnd(i, 81) - 0.5) * mid.s * KS * 0.5, mid.y + uy * (rnd(i, 81) - 0.5) * mid.s * KS * 0.5, 0.35 + rnd(i, 82) * 0.4], 500, -300, "#ffc070", 6, 0.7);
    }
    // The hero streaks across in front of the king, leaving copies of itself.
    const pass = clamp((t + 0.12) / 0.24);
    if (pass > 0 && pass < 1) for (let j = 0; j < 6; j++) {
      const px = -6 + 12 * Math.max(0, pass - j * 0.04);
      k.pieces(cam, [{ type: s.hero, x: px, y: 0.4, z: KZ - 1.6, color: s.mine, scale: 1.4, roll: -0.5, alpha: 1 - j / 6, metal: 1 }]);
    }
    if (pass >= 1) k.pieces(cam, [{ type: s.hero, x: 3.6, z: KZ - 1.8, color: s.mine, scale: 1.4, yaw: 2.5, metal: 1 }]);
    if (mid && t > 0) {
      // The blade: a line of light across the whole picture that thins away.
      const g = clamp(t / 0.06);
      const d = 1800 * g;
      bolt(k, [[mid.x - ux * d, mid.y - uy * d], [mid.x + ux * d, mid.y + uy * d]], l.accent, 26 * clamp(1 - t / 0.6) + 1, clamp(1.2 - t / 0.7));
    }
    ctx.restore();
    k.white(t > 0 ? 0.7 * clamp(1 - t / 0.1) : 0);
    if (t < 0) k.speed(age, l.accent, 0.4);
    return l.accent;
  },
  // Mate lands, and the king turns to ash from the crown down: the dissolving edge glows, flakes and embers blow away on the wind.
  ash: (k, s) => {
    const { ctx } = k;
    const { age, t, life } = s;
    const span = Math.max(0.6, life - (age - t) - 0.5);
    const gone = clamp((t - 0.2) / span);
    const cam = k.lookAt(-2.4 + 0.3 * age, 1.2, KZ - 4.6, 0, 2.2, KZ, k.lens);
    ctx.save();
    k.shake(age, t > 0 ? 50 * clamp(1 - t / 0.35) + 4 : 4);
    const l = k.stage(cam, s.shot);
    const h = tall(s.king, KS);
    const top = project(cam, 0, h, KZ);
    const foot = project(cam, 0, 0, KZ);
    const king: P3 = { type: s.king, x: 0, z: KZ, color: mix(s.theirs, CHAR, gone * 1.5), scale: KS, yaw: 0.3, metal: 0.9 };
    if (top && foot && gone > 0) {
      const wide = foot.s * KS * 0.6;
      const edge = (x: number) => top.y + (foot.y - top.y) * gone * 1.05 + Math.sin(x * 0.05 + age * 6) * 14 + (rnd(Math.floor(x / 24), 91) - 0.5) * 30;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(foot.x - wide, H);
      for (let x = -wide; x <= wide; x += 24) ctx.lineTo(foot.x + x, edge(foot.x + x));
      ctx.lineTo(foot.x + wide, H);
      ctx.closePath();
      ctx.clip();
      k.pieces(cam, [king]);
      ctx.restore();
      const y = edge(foot.x);
      k.glow(foot.x, y, foot.s * KS * 0.35, "rgba(255,120,40,0.7)", gone < 1 ? 1 : 0);
      // Flakes and embers leave the edge as it passes.
      const at = (i: number): [number, number, number] => {
        const share = rnd(i, 92);
        return [foot.x + (rnd(i, 93) - 0.5) * wide * 0.7 * (1 - share * 0.5), top.y + (foot.y - top.y) * share, 0.2 + share * span];
      };
      sparks(k, 240, t, at, 520, -160, "#ff9a3a", 6, 1.4);
      ctx.save();
      ctx.fillStyle = "rgba(30,28,30,0.9)";
      for (let i = 0; i < 260; i++) {
        const [x0, y0, born] = at(i + 300);
        const u = t - born;
        if (u < 0 || u > 2) continue;
        const sz = 5 + 9 * rnd(i, 94);
        ctx.globalAlpha = clamp(1 - u / 2);
        ctx.save();
        ctx.translate(x0 + 600 * u * (0.5 + rnd(i, 95)) + Math.sin(u * 4 + i) * 40, y0 - 200 * u * rnd(i, 96));
        ctx.rotate(u * 6 + i);
        ctx.fillRect(-sz / 2, -sz / 3, sz, sz * 0.66);
        ctx.restore();
      }
      ctx.restore();
    } else k.pieces(cam, [king]);
    const drop = t < 0 ? -t * 16 : 0;
    k.pieces(cam, [{ type: s.hero, x: -0.6, y: drop, z: KZ - 2, color: s.mine, scale: 1.3, metal: 1 }]);
    k.slam(cam, -0.6, KZ - 2, t * 0.8, 1.8);
    ctx.restore();
    k.white(t > 0 ? 0.6 * clamp(1 - t / 0.12) : 0, "#ffe0c0");
    return l.accent;
  },
};

/** The ways a king can fall, for `video.py` and the tests. */
export const mateNames = (): string[] => Object.keys(WAYS);

/** The shots this file adds to the director. */
export function mateShots(k: Kit): Record<string, (age: number, life: number, text: string, shot: PlanShot) => void> {
  return {
    // Checkmate: the giant king falls; "mate" picks how (glass, lightning, abyss, crown, timestop, meteor, slice, ash), `hero` is the attacker, the hit comes early so short cuts keep it.
    kingfall: (age, life, text, shot) => {
      const way = WAYS[shot.mate ?? ""] ?? WAYS.glass;
      const hit = Math.min(0.55, life * 0.3);
      const [mine, theirs] = k.sidesOf(shot);
      const accent = way(k, { age, life, t: age - hit, shot, mine, theirs, hero: pieceOf(shot.hero ?? "queen"), king: pieceOf(shot.piece ?? "king") });
      k.vignette(0.55);
      k.words(text, age, -1, accent, -H * 0.3);
    },
  };
}
