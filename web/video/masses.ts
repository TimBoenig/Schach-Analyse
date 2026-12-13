// Mass scenes for the promo videos: whole armies, avalanches, formations, rain. Every shot takes the library options
// (look, who, piece, hero, count, beat and the style options) and a text "line; small line" shown from frame 0.
import type { PieceSymbol } from "chess.js";
import { rnd, TAU } from "../src/ui/studio/motion/kit";
import { ALL, piece, pieceOf } from "../src/ui/studio/motion/modelFx";
import { lookAt, project } from "../src/ui/studio/motion/worldFx";
import { clamp, ctx, ease, glow, H, hero, lens, pieces, shake, sidesOf, slam, speed, stage, vignette, white, words, type P3, type Shot } from "./director";

/** A piece thrown at u seconds after the hit with velocity (vx, vy, vz): it flies, lands and lies on its side. */
function fling(p: P3, u: number, vx: number, vy: number, vz: number, spin: number): P3 {
  if (u <= 0) return p;
  const land = vy / 4.5;
  const k = Math.min(u, land);
  return { ...p, x: p.x + vx * k, y: Math.max(0, vy * k - 4.5 * k * k), z: p.z + vz * k, roll: u < land ? spin * k : 1.5, pitch: u < land ? spin * 0.6 * k : 0 };
}
/** The text and the frame's finish every mass shot shares. */
function finish(age: number, text: string, accent: string, flash: number, rush: number) {
  ctx.restore();
  white(flash);
  if (rush > 0) speed(age, accent, rush);
  vignette(0.6);
  words(text, age, -1, accent, -H * 0.3);
}
const rankType = (r: number, last: number): PieceSymbol => (r === 0 ? "p" : r >= last ? "k" : ALL[1 + ((r - 1) % 4)]);

export const MASSES: Record<string, Shot> = {
  // Two armies charge from both ends of the board and crash in the middle: the front ranks fly into the air; cut from high behind to riding behind the own army, then wide on the crash.
  clash: (age, life, text, shot) => {
    const [mine, theirs] = sidesOf(shot);
    const hit = Math.min(1.1, life * 0.4);
    const t = age - hit;
    const ranks = Math.max(2, Math.round((shot.count ?? 88) / 22));
    const k = clamp(age / hit);
    const zf = 0.55 + 9 * (1 - k * k);
    const cam = t < 0 ? (age < hit * 0.5 ? lookAt(0, 11, -15, 0, 0, 1, lens) : lookAt(1.6, 2.4, -zf - 4, 0, 0.9, zf + 2, lens)) : t < 1 ? lookAt(Math.sin(0.7 + t * 0.5) * 9, 4.5 + t, -Math.cos(0.7 + t * 0.5) * 9, 0, 0.6, 0, lens) : lookAt(-6.5, 1.1, -6, 0, 1.4, 0.5, lens);
    ctx.save();
    shake(age, t < 0 ? 8 + 12 * k : 110 * clamp(1 - t / 0.6) + 6);
    const l = stage(cam, shot);
    const thrown = Math.ceil(ranks * 0.6);
    const list: P3[] = [];
    for (const side of [-1, 1]) for (let r = 0; r < ranks; r++) for (let c = 0; c < 11; c++) {
      const i = c + r * 11 + (side + 1) * 99;
      const p: P3 = { type: rankType(r, 99), x: (c - 5) * 1.0 + 0.15 * (rnd(i, 1) - 0.5), y: t < 0 ? 0.18 * Math.abs(Math.sin(age * 14 + r + c)) : 0, z: side * (zf + r * 1.15), color: side < 0 ? mine : theirs, scale: 1.15, yaw: side < 0 ? 0 : Math.PI, metal: 0.9 };
      list.push(r < thrown ? fling(p, t - r * 0.07, (rnd(i, 2) - 0.5) * 7, 5 + 8 * rnd(i, 3), (rnd(i, 4) - 0.5) * 5 - side * 1.5, 4 + 6 * rnd(i, 5)) : t > 0 ? { ...p, roll: 0.2 * Math.sin(t * 30 + c) * Math.exp(-4 * t) } : p);
    }
    if (t > 0) for (let x = -4; x <= 4; x += 2) slam(cam, x, 0, t - Math.abs(x) * 0.02, 2.2);
    const core = project(cam, 0, 1, 0);
    if (core && t > 0) glow(core.x, core.y, core.s * (3 + 12 * t), l.accent, clamp(1 - t / 0.7));
    pieces(cam, list);
    finish(age, text, l.accent, t > 0 ? clamp(1 - t / 0.2) : 0, t < 0 ? 0.25 + 0.4 * k : 0);
  },
  // A flood of tumbling pieces rolls over the board at the hero and swallows it; cut from just ahead of the wave to behind the hero, then back as the hero is thrown up.
  avalanche: (age, life, text, shot) => {
    const [mine, theirs] = sidesOf(shot);
    const reach = Math.min(1.6, life * 0.55);
    const v = 16 / reach;
    const front = Math.max(-4.5, 16 - v * age);
    const t = age - reach;
    const cam = age < reach * 0.4 ? lookAt(-1.5, 1, front - 7, 0, 1.5, front + 2, lens) : t < 0 ? lookAt(1.3, 0.75, -2.8, 0, 1.3, 6, lens) : lookAt(0.5, 2.6, -10.5, 0, 1.6, 0, lens);
    ctx.save();
    shake(age, 10 + 30 * clamp(age / reach) + (t > 0 ? 70 * clamp(1 - t / 0.5) : 0));
    const l = stage(cam, shot);
    const flood: P3[] = Array.from({ length: shot.count ?? 90 }, (_, i): P3 => {
      const d = rnd(i, 2) ** 0.7 * 6;
      const roll = age * (4 + 5 * rnd(i, 6)) + i;
      return { type: ALL[i % 6], x: (rnd(i, 1) - 0.5) * 15, y: (0.2 + 2.8 * rnd(i, 3)) * (0.4 + 0.6 * Math.sin((Math.PI * d) / 6)) + 0.7 * Math.abs(Math.sin(age * 7 + i)), z: front + d + 0.4 * Math.sin(age * 5 + i), color: theirs, scale: 0.9 + 0.7 * rnd(i, 4), roll, pitch: roll * 0.7, metal: 0.9 };
    }).filter((p) => p.z > cam.z + 1.5);
    const kind = pieceOf(shot.piece ?? "king");
    const me = fling({ type: kind, x: 0, z: 0, color: mine, scale: 1.3, metal: 1 }, t, 0.6, 8, -2, 7);
    if (t < 0) hero(cam, kind, 0, 0, 0, 1.3, age);
    pieces(cam, [...flood, me]);
    if (t < 0.2) speed(age, l.accent, 0.2 + 0.4 * clamp(age / reach));
    finish(age, text, l.accent, t > 0 ? 0.7 * clamp(1 - t / 0.25) : 0, 0);
  },
  // A crowd snaps from one formation into the next on every second beat: scatter, wedge, ring, wall, cross; the camera cuts on every lock (`beat` = seconds per beat).
  formation: (age, _life, text, shot) => {
    const [mine] = sidesOf(shot);
    const n = shot.count ?? 48;
    const step = (shot.beat ?? 0.45) * 2;
    const at = age / step;
    const f = at - Math.floor(at);
    const shape = Math.floor(at);
    const slot = (s: number, i: number): [number, number] => {
      const r = Math.floor(Math.sqrt(i));
      const a = (i / Math.max(1, n - 16)) * TAU;
      return [
        [(rnd(i, 7) - 0.5) * 12, (rnd(i, 8) - 0.5) * 11 + 1.5],
        [(i - r * r - r) * 0.95, -2 + r],
        i < 16 ? [Math.cos((i / 16) * TAU) * 2.6, 1 + Math.sin((i / 16) * TAU) * 2.6] : [Math.cos(a) * 4.3, 1 + Math.sin(a) * 4.3],
        [((i % 12) - 5.5) * 0.95, -1.5 + Math.floor(i / 12)],
        [(i % 2 ? 1 : -1) * (0.75 + Math.floor(i / 4) * 0.62), 1 + (i % 4 < 2 ? 1 : -1) * (0.75 + Math.floor(i / 4) * 0.62)],
      ][s % 5] as [number, number];
    };
    const view = Math.floor(at + 0.55) % 4;
    const cam = [lookAt(0, 10, -8, 0, 0, 1.2, lens), lookAt(0, 15, -1.5, 0, 0, 1, lens), lookAt(9.5, 9, 1, 0, 0, 1, lens), lookAt(-7, 7, -6, 0, 0, 1.5, lens)][view];
    const lt = (f - 0.45) * step;
    ctx.save();
    shake(age, 5 + (lt > 0 ? 60 * clamp(1 - lt / 0.3) : 0));
    const l = stage(cam, shot);
    if (lt > 0) slam(cam, 0, 1, lt, 2.5);
    const one = shot.piece ? pieceOf(shot.piece) : undefined;
    pieces(cam, Array.from({ length: n }, (_, i): P3 => {
      const s0 = rnd(i, 9) * 0.15;
      const k = ease(clamp((f - s0) / (0.42 - s0)));
      const [ax, az] = slot(shape, i);
      const [bx, bz] = slot(shape + 1, i);
      const hop = Math.sin(Math.PI * k);
      return { type: one ?? ALL[1 + (i % 5)], x: ax + (bx - ax) * k, y: 1.4 * hop, z: az + (bz - az) * k, roll: hop * 0.8 * (rnd(i, 10) - 0.5), color: mine, scale: 1.1, yaw: Math.PI, metal: 1 };
    }));
    finish(age, text, l.accent, lt > 0 ? 0.45 * clamp(1 - lt / 0.12) : 0, lt < 0 ? 0.2 : 0);
  },
  // Pieces rain onto the board square by square, faster and faster, until a giant one (`piece`) crashes into the middle and throws them all away.
  rain: (age, life, text, shot) => {
    const [mine, theirs] = sidesOf(shot);
    const n = shot.count ?? 80;
    const end = Math.max(1, life - 0.7);
    const t = age - end;
    const cam = age < end * 0.4 ? lookAt(0.3, 0.45, -6.5, 0, 3.6, 3, lens) : t < 0 ? lookAt(-7, 7.5, -7.5, 0, 0, 2.5, lens) : lookAt(3.2, 1.1, -8, 0, 2.4, 2, lens);
    ctx.save();
    shake(age, 6 + 10 * clamp(age / end) + (t > 0 ? 120 * clamp(1 - t / 0.6) : 0));
    const l = stage(cam, shot);
    const list: P3[] = [];
    for (let i = 0; i < n; i++) {
      const at = 0.05 + (end - 0.15) * (i / n) ** 0.7;
      const x = Math.floor(rnd(i, 1) * 14) - 6.5;
      const z = Math.floor(rnd(i, 2) * 12) - 2.5;
      const fall = at - age;
      if (fall > 1) continue;
      const d = Math.hypot(x, z - 2);
      const u = t - d / 10;
      const p: P3 = { type: ALL[i % 6], x, y: Math.max(0, fall * 14), z, roll: Math.max(0, fall) * 4, color: i % 3 ? theirs : mine, scale: 1.1, yaw: i, metal: 0.9 };
      list.push(u > 0 ? fling(p, u, (x / (d || 1)) * 5, 4 + 4 * rnd(i, 3), ((z - 2) / (d || 1)) * 5, 6) : p);
      if (fall < 0 && fall > -0.7) slam(cam, x, z, -fall, 0.7);
      if (fall > 0) {
        const s = project(cam, x, p.y! + 0.6, z);
        if (s) glow(s.x, s.y, s.s * 1.3, l.accent, 0.5);
      }
    }
    if (t > 0) for (let i = 0; i < 3; i++) slam(cam, 0, 2, t * 0.6 - i * 0.12, 3 + i * 2);
    const big = pieceOf(shot.piece ?? "king");
    list.push({ type: big, x: 0, y: Math.max(0, -t * 35), z: 2, color: theirs, scale: 4.5, yaw: 0.4, metal: 1 });
    pieces(cam, list);
    finish(age, text, l.accent, t > 0 ? clamp(1 - t / 0.22) : 0, t < 0 && t > -0.4 ? 0.6 : 0);
  },
  // An army marches at the camera in step: each step lands on the beat with a stomp, the camera cuts every second step; a giant king walks behind (`beat` = seconds per beat).
  march: (age, _life, text, shot) => {
    const [, theirs] = sidesOf(shot);
    const beat = shot.beat ?? 0.42;
    const at = age / beat;
    const f = at - Math.floor(at);
    const adv = (Math.floor(at) + ease(clamp(f / 0.6))) * 0.6;
    const st = (f >= 0.6 ? f - 0.6 : f + 0.4) * beat;
    const rows = Math.max(2, Math.round((shot.count ?? 66) / 11));
    const front = 9 - adv;
    const back = front + rows * 1.3 + 1.6;
    const view = Math.floor((at + 0.4) / 2) % 4;
    const cam = [lookAt(0.6, 0.35, front - 4.5, 0, 1.3, front + 3, lens), lookAt(10, 2.5, front + 2, 0, 0.8, front + 3, lens), lookAt(0, 12, front - 4, 0, 0, front + 3.5, lens), lookAt(2, 5.5, back + 5, 0, 0.5, front, lens)][view];
    ctx.save();
    shake(age, 6 + 50 * clamp(1 - st / 0.25));
    const l = stage(cam, shot);
    const hop = 0.35 * Math.sin(Math.PI * clamp(f / 0.6));
    for (let x = -5; x <= 5; x += 2) slam(cam, x * 1.1, front, st, 0.8);
    const list: P3[] = [];
    for (let r = 0; r < rows; r++) for (let c = -5; c <= 5; c++) list.push({ type: shot.piece ? pieceOf(shot.piece) : rankType(r, rows - 1), x: c * 1.1, y: hop, z: front + r * 1.3, color: theirs, scale: 1.2, yaw: Math.PI, metal: 0.9 });
    list.push({ type: "k", x: 0, y: hop * 0.5, z: back, color: theirs, scale: 3.2, yaw: Math.PI, metal: 1 });
    pieces(cam, list);
    finish(age, text, l.accent, 0.18 * clamp(1 - st / 0.1), 0);
  },
  // A chain of pieces winds as a spiral over the board and topples piece by piece, faster and faster, the camera chasing the front, until the king in the middle falls: cut to the top view.
  cascade: (age, life, text, shot) => {
    const [mine, theirs] = sidesOf(shot);
    const n = shot.count ?? 70;
    const pts: [number, number][] = [];
    for (let th = 2.2; pts.length < n; th += 0.6 / (1.4 + 0.3 * th)) {
      const r = 1.4 + 0.3 * th;
      const last = pts[pts.length - 1];
      const p: [number, number] = [Math.cos(th) * r, 1.5 + Math.sin(th) * r];
      if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.6) pts.push(p);
    }
    pts.reverse();
    const done = life * 0.72;
    const fi = (n + 2) * clamp(age / done) ** 1.4;
    const t = age - done;
    const [tx, tz] = pts[Math.min(n - 1, Math.floor(fi))];
    const side = Math.floor(age / 0.7) % 2 ? 1 : -1;
    const cam = t < 0 ? lookAt(tx * 1.25 + side * 2, 2.3, tz - 3.4, tx, 0.5, tz, lens) : lookAt(0, 10, -7, 0, 0, 1.5, lens);
    ctx.save();
    shake(age, 6 + (t > 0 ? 90 * clamp(1 - t / 0.5) : 0));
    const l = stage(cam, shot);
    const list: P3[] = pts.map(([x, z], i) => {
      const king = i === n - 1;
      const scale = king ? 2.2 : 1.05;
      const type = king ? "k" : ALL[1 + (i % 5)];
      const half = (piece(type).tall * scale) / 2;
      const ang = 1.45 * clamp((fi - i) / (king ? 3 : 1.5)) ** 2;
      const [nx, nz] = king ? [0.6, 0.8] : [pts[i + 1][0] - x, pts[i + 1][1] - z];
      const len = Math.hypot(nx, nz);
      const a = project(cam, x, 0, z);
      const b = project(cam, x + nx, 0, z + nz);
      const sx = a && b ? b.x - a.x : 1;
      const sy = a && b ? b.y - a.y : 0;
      const sl = Math.hypot(sx, sy) || 1;
      return { type, x: x + (nx / len) * half * Math.sin(ang), y: -(half - 0.2) * (1 - Math.cos(ang)), z: z + (nz / len) * half * Math.sin(ang), roll: (-ang * sx) / sl, pitch: (-ang * sy) / sl, color: king ? mine : i % 2 ? mine : theirs, scale, metal: 1 };
    });
    const s = project(cam, tx, 0.6, tz);
    if (s && t < 0) glow(s.x, s.y, s.s * 2.2, l.accent, 0.8);
    if (t > 0) slam(cam, 0, 1.5, t, 3);
    pieces(cam, list);
    finish(age, text, l.accent, t > 0 ? clamp(1 - t / 0.2) : 0, t < 0 ? 0.25 : 0);
  },
  // The hero (`piece`, a queen by default) charges a wall of the other side and smashes through it: chased from behind, seen from behind the wall, then from the far side as the wall flies apart at the camera.
  breach: (age, life, text, shot) => {
    const [mine, theirs] = sidesOf(shot);
    const hit = Math.min(0.9, life * 0.35);
    const t = age - hit;
    const hz = t < 0 ? -14 + 18 * clamp(age / hit) ** 1.6 : 4 + 4 * (1 - Math.exp(-2 * t));
    const cam = t < 0 ? (age < hit * 0.6 ? lookAt(0.8, 0.9, hz - 3, 0, 1, hz + 6, lens) : lookAt(0.6, 1, 9.5, 0, 1.2, 0, lens)) : lookAt(2.5, 1.2, 12, 0, 1.6, 5, lens);
    ctx.save();
    shake(age, t < 0 ? 10 : 120 * clamp(1 - t / 0.6) + 5);
    const l = stage(cam, shot);
    const cols = Math.max(5, Math.round((shot.count ?? 39) / 3));
    const list: P3[] = [];
    for (let r = 0; r < 3; r++) for (let c = 0; c < cols; c++) {
      const i = c + r * cols;
      const x = (c - (cols - 1) / 2) * 0.95;
      const p: P3 = { type: rankType(r + 1, 9), x, z: 4.6 + r * 1.05, color: theirs, scale: 1.15, yaw: Math.PI, metal: 0.9 };
      const u = t - r * 0.05 - Math.abs(x) * 0.03;
      list.push(Math.abs(x) < 2.6 + r * 0.5 ? fling(p, u, Math.sign(x || 1) * (1 + 3 * rnd(i, 1)) + x * 1.2, 2.5 + 4 * rnd(i, 2), 5 + 6 * rnd(i, 3), 5 + 5 * rnd(i, 4)) : t > 0 ? { ...p, roll: 0.3 * Math.sin(t * 25 + i) * Math.exp(-3 * t) } : p);
    }
    const kind = pieceOf(shot.piece ?? "queen");
    if (Math.abs(hz - cam.z) > 1.2) {
      hero(cam, kind, 0, 0, hz, 1.4, age);
      list.push({ type: kind, x: 0, y: t < 0 ? 0.25 * Math.abs(Math.sin(age * 16)) : 0, z: hz, color: mine, scale: 1.4, metal: 1 });
    }
    if (t > 0) slam(cam, 0, 4.6, t, 3);
    pieces(cam, list);
    finish(age, text, l.accent, t > 0 ? clamp(1 - t / 0.2) : 0, t < 0 ? 0.6 : 0.15);
  },
};
