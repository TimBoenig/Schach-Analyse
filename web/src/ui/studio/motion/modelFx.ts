// Motion layers with real 3D models: the studio's own chess pieces and the cup, drawn by soft3d.ts over the video.
// The main text picks the piece by name ("king", "queen", "rook", "bishop", "knight", "pawn"; "A | B" for two).
import type { PieceSymbol } from "chess.js";

import { modelMesh } from "../../three/models";
import { backOut, block, clamp01, easeOut, rgba } from "../draw2d";
import { sides } from "../insertStyles";
import { pieceMesh } from "../pieces";
import { decay, fit, heavy, rnd, TAU, type FxArgs, type FxPainter } from "./kit";
import { drawSoft, soften, type Soft } from "./soft3d";
import type { MotionStyle } from "./ids";

/** Heights next to the king, so a pawn is not as tall as a queen. */
const TALL: Record<PieceSymbol, number> = { k: 1, q: 0.92, b: 0.8, n: 0.74, r: 0.68, p: 0.58 };
const NAMES: [RegExp, PieceSymbol][] = [[/^(kn|n|sp)/, "n"], [/^(q|d)/, "q"], [/^(r|t)/, "r"], [/^(b|l)/, "b"], [/^p/, "p"], [/^k/, "k"]];
/** The piece a text names ("queen", "Knight", "N"; German names work too). The king when it names none. */
export const pieceOf = (text: string): PieceSymbol => NAMES.find(([re]) => re.test(text.trim().toLowerCase()))?.[1] ?? "k";

const softs = new Map<string, Soft>();
export const piece = (type: PieceSymbol): Soft => softs.get(type) ?? (softs.set(type, soften(pieceMesh(type), TALL[type])), softs.get(type)!);
const trophy = (): Soft => softs.get("trophy") ?? (softs.set("trophy", soften(modelMesh("trophy"))), softs.get("trophy")!);

export const GOLD: [number, number, number] = [1, 0.76, 0.28];
export const IVORY: [number, number, number] = [0.96, 0.93, 0.86];
export const EBONY: [number, number, number] = [0.2, 0.2, 0.25];
export const ALL: PieceSymbol[] = ["k", "q", "r", "b", "n", "p"];

/** Soft shadow on the ground under a model. */
const ground = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number, alpha: number) => {
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.fillStyle = "rgba(0,0,0,0.5)";
  ctx.beginPath();
  ctx.ellipse(x, y, r, r * 0.22, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
};
/** A slow fan of light behind a model. */
const halo = (ctx: CanvasRenderingContext2D, r: number, colour: string, age: number, alpha: number) => {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
  g.addColorStop(0, rgba(colour, 0.5 * alpha));
  g.addColorStop(1, rgba(colour, 0));
  ctx.fillStyle = g;
  ctx.fillRect(-r, -r, r * 2, r * 2);
  ctx.rotate(age * 0.5);
  ctx.fillStyle = rgba(colour, 0.14 * alpha);
  for (let i = 0; i < 10; i++) {
    ctx.rotate(TAU / 10);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(r * 1.1, -r * 0.1);
    ctx.lineTo(r * 1.1, r * 0.1);
    ctx.fill();
  }
  ctx.restore();
};
/** Rings and a white flash where something hits. */
const impact = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number, t: number, u: number, flat = 0.3) => {
  if (t <= 0 || t >= 0.6) return;
  ctx.save();
  ctx.globalAlpha *= 1 - t / 0.6;
  ctx.strokeStyle = "#ffffff";
  for (let i = 0; i < 2; i++) {
    ctx.lineWidth = (10 - i * 5) * u * (1 - t);
    ctx.beginPath();
    ctx.ellipse(x, y, r * easeOut(t / 0.6) * (1 - i * 0.3), r * easeOut(t / 0.6) * flat * (1 - i * 0.3), 0, 0, TAU);
    ctx.stroke();
  }
  ctx.restore();
};
const caption = ({ ctx, sub, w, h, u, accent }: FxArgs, age: number, y: number) => {
  if (!sub.trim()) return;
  const k = backOut(age / 0.3);
  if (k <= 0) return;
  ctx.save();
  ctx.translate(0, y);
  ctx.scale(k, k);
  ctx.shadowColor = "rgba(0,0,0,0.7)";
  ctx.shadowBlur = 14 * u;
  block(ctx, sub.toUpperCase(), 0, 0, w, 1, h * 0.13, heavy, accent, "center");
  ctx.restore();
};

export const MODEL_FX: Partial<Record<MotionStyle, FxPainter>> = {
  piece3d: (a) => {
    const { ctx, main, sub, h, age, accent } = a;
    const k = backOut(age / 0.5);
    const room = sub.trim() ? 0.8 : 0.94;
    halo(ctx, h * 0.6, accent, age, clamp01(age / 0.4));
    ground(ctx, 0, h * room * 0.5, h * 0.22 * k, 0.8);
    // It spins up fast, then turns slowly, bobbing a little.
    drawSoft(ctx, piece(pieceOf(main)), { x: 0, y: h * (room - 0.94) * 0.5 + Math.sin(age * 2) * h * 0.012, size: h * room * k, yaw: age * 1.4 + (1 - easeOut(age / 0.8)) * 7, pitch: 0.22, color: GOLD, metal: 0.9 });
    caption(a, age - 0.5, h * 0.36);
  },
  piecedrop: ({ ctx, main, w, h, u, age }) => {
    // Falls for 0.42 s, lands: squash, rings on the ground, dust, a short shake of the model.
    const land = 0.42;
    const fall = Math.min(1, age / land);
    const y = -h * 1.6 * (1 - fall * fall);
    const t = age - land;
    const squash = t > 0 ? 1 - 0.32 * decay(t, 0, 0.12) + 0.1 * decay(t, 0.12, 0.16) * (t > 0.12 ? 1 : 0) : 1 + 0.12 * fall;
    const floor = h * 0.42;
    ground(ctx, 0, floor, h * 0.26 * (0.3 + 0.7 * fall), fall);
    impact(ctx, 0, floor, w * 0.75, t, u);
    if (t > 0 && t < 0.7) {
      for (let i = 0; i < 16; i++) {
        const dir = i % 2 ? 1 : -1;
        ctx.fillStyle = `rgba(235,235,240,${0.4 * (1 - t / 0.7)})`;
        ctx.beginPath();
        ctx.arc(dir * (h * 0.15 + easeOut(t / 0.7) * w * 0.5 * (0.4 + rnd(i, 1))), floor - easeOut(t / 0.7) * h * 0.12 * rnd(i, 2), h * (0.03 + 0.05 * rnd(i, 3)), 0, TAU);
        ctx.fill();
      }
    }
    const type = pieceOf(main);
    const size = h * 0.84;
    drawSoft(ctx, piece(type), { x: 0, y: floor + y - (size * TALL[type]) / 2, size, yaw: 0.6 + age * 0.5, pitch: 0.2, squash, color: IVORY, metal: 0.5 });
  },
  kingfall: (a) => {
    const { ctx, w, h, u, age } = a;
    // The king wobbles, tips to the right and hits the ground after 0.95 s; it bounces once.
    const hit = 0.95;
    const wob = age < 0.35 ? Math.sin(age * 26) * 0.05 * (1 - age / 0.35) : 0;
    const p = clamp01((age - 0.35) / (hit - 0.35));
    const bounce = age > hit ? Math.abs(Math.sin((age - hit) * 11)) * 0.12 * decay(age, hit, 0.5) : 0;
    const roll = wob - (p * p * (Math.PI / 2) - bounce);
    const size = h * 0.66;
    const floor = h * 0.3;
    // It turns about the edge of its foot, so the centre swings out and down.
    const lean = -roll;
    const cx = -w * 0.12 + Math.sin(lean) * size * 0.5 + (1 - Math.cos(lean)) * size * 0.16;
    const cyy = floor - Math.cos(lean) * size * 0.5 - Math.sin(lean) * size * 0.16;
    ground(ctx, cx, floor, size * (0.2 + 0.3 * p), 0.8);
    impact(ctx, cx + size * 0.2, floor, w * 0.6, age - hit, u);
    drawSoft(ctx, piece("k"), { x: cx, y: cyy, size, yaw: 0.5, pitch: 0.15, roll, color: EBONY, metal: 0.7 });
    caption(a, age - hit, h * 0.34);
  },
  clash: ({ ctx, main, w, h, u, age }) => {
    // Both run in, meet at 0.45 s with a flash, and are thrown back a little, leaning away.
    const [l, r] = sides(main);
    const meet = 0.45;
    const run = Math.min(1, age / meet);
    const back = decay(age, meet, 0.5);
    const gap = h * 0.36 + (1 - run * run) * w * 0.7 + (age > meet ? (1 - back) * h * 0.08 : 0);
    const lean = age < meet ? 0.22 * run : -0.3 * back;
    const size = h * 0.8;
    ground(ctx, -gap, h * 0.42, h * 0.2, 0.7);
    ground(ctx, gap, h * 0.42, h * 0.2, 0.7);
    drawSoft(ctx, piece(pieceOf(l)), { x: -gap, y: 0, size, yaw: 1.2, pitch: 0.18, roll: -lean, color: IVORY, metal: 0.5 });
    drawSoft(ctx, piece(pieceOf(r || l)), { x: gap, y: 0, size, yaw: -1.2, pitch: 0.18, roll: lean, color: EBONY, metal: 0.7 });
    const t = age - meet;
    if (t > 0 && t < 0.5) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.fillStyle = "#ffffff";
      ctx.globalAlpha = 1 - t / 0.5;
      ctx.beginPath();
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * TAU;
        const rr = (i % 2 ? 0.25 : 1) * h * 0.55 * easeOut(t / 0.2) * (0.7 + 0.3 * rnd(i, 1));
        ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.fill();
      ctx.restore();
      impact(ctx, 0, 0, w * 0.6, t, u, 1);
    }
  },
  trophy3d: (a) => {
    const { ctx, h, u, age, sub } = a;
    const k = backOut(age / 0.5);
    const room = sub.trim() ? 0.78 : 0.92;
    halo(ctx, h * 0.6, "#ffd166", age, clamp01(age / 0.4));
    ground(ctx, 0, h * room * 0.5, h * 0.2 * k, 0.8);
    drawSoft(ctx, trophy(), { x: 0, y: h * (room - 0.92) * 0.5, size: h * room * k, yaw: age * 1.1 + (1 - easeOut(age / 0.9)) * 9, pitch: 0.18, color: GOLD, metal: 1 });
    // Glints on the cup.
    ctx.fillStyle = "#ffffff";
    for (let i = 0; i < 3; i++) {
      const p = (age * 0.8 + i / 3) % 1;
      const s = Math.sin(p * Math.PI) * 26 * u;
      const x = (rnd(i, Math.floor(age * 0.8 + i / 3)) - 0.5) * h * 0.4;
      const y = (rnd(i, 7 + Math.floor(age * 0.8 + i / 3)) - 0.7) * h * 0.4;
      ctx.beginPath();
      for (let j = 0; j < 8; j++) ctx.lineTo(x + Math.cos((j * TAU) / 8) * (j % 2 ? s * 0.18 : s), y + Math.sin((j * TAU) / 8) * (j % 2 ? s * 0.18 : s));
      ctx.fill();
    }
    caption(a, age - 0.5, h * 0.36);
  },
  coin3d: ({ ctx, main, w, h, age }) => {
    // A thick coin flipping about its upright axis: the rim is the stack of ellipses behind the face.
    const k = backOut(age / 0.35);
    const yaw = (1 - easeOut(age / 1.2)) * 14 + Math.sin(age * 1.5) * 0.25;
    const c = Math.cos(yaw);
    const R = (Math.min(w, h) / 2) * 0.92 * k;
    const thick = R * 0.16 * Math.abs(Math.sin(yaw));
    const dir = Math.sin(yaw) > 0 ? 1 : -1;
    for (let d = 8; d >= 0; d--) {
      ctx.fillStyle = d ? "#b8791a" : "#ffd166";
      ctx.beginPath();
      ctx.ellipse((dir * thick * d) / 8, 0, Math.max(1, R * Math.abs(c)), R, 0, 0, TAU);
      ctx.fill();
    }
    ctx.save();
    ctx.scale(Math.max(0.02, Math.abs(c)), 1);
    ctx.lineWidth = R * 0.07;
    ctx.strokeStyle = "#fff3c4";
    ctx.beginPath();
    ctx.arc(0, 0, R * 0.82, 0, TAU);
    ctx.stroke();
    if (main.trim()) {
      fit(ctx, main, R * 1.2, R * 0.7);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#7a4a08";
      ctx.fillText(main, 0, R * 0.04);
    }
    ctx.restore();
  },
  carousel: ({ ctx, w, h, age }) => {
    // Six pieces on a ring seen from slightly above; the ones at the back are smaller and painted first.
    const k = easeOut(age / 0.6);
    const items = ALL.map((type, i) => {
      const a = (i / 6) * TAU + age * 0.9;
      return { type, i, x: Math.sin(a) * w * 0.4 * k, z: Math.cos(a) };
    }).sort((p, q) => p.z - q.z);
    for (const it of items) {
      const s = 0.62 + 0.38 * (it.z + 1) / 2;
      const y = -it.z * h * 0.1;
      ground(ctx, it.x, y + h * 0.42 * s, h * 0.14 * s, 0.6);
      ctx.save();
      ctx.globalAlpha *= 0.55 + 0.45 * (it.z + 1) / 2;
      drawSoft(ctx, piece(it.type), { x: it.x, y: y + h * 0.42 * s - (h * 0.86 * s * TALL[it.type]) / 2, size: h * 0.86 * s * k, yaw: age * 1.5 + it.i, pitch: 0.2, color: it.i % 2 ? EBONY : IVORY, metal: 0.6 });
      ctx.restore();
    }
  },
  piecerain: ({ ctx, w, h, age }) => {
    const S = Math.min(w, h);
    const items = Array.from({ length: 14 }, (_, i) => {
      const p = age * (0.28 + 0.3 * rnd(i, 1)) + rnd(i, 2) - 0.9;
      return { i, p, s: 0.12 + 0.16 * rnd(i, 3) };
    }).filter((it) => it.p > 0).sort((a, b) => a.s - b.s);
    for (const it of items) {
      const size = S * it.s;
      drawSoft(ctx, piece(ALL[it.i % 6]), {
        x: (rnd(it.i, 4) - 0.5) * w * 0.9,
        y: -h / 2 - size + (it.p % 1.25) * (h + size * 2),
        size,
        yaw: age * (1 + rnd(it.i, 5)) + it.i,
        pitch: age * (0.8 + rnd(it.i, 6)) + it.i,
        roll: age * (rnd(it.i, 7) - 0.5) * 3,
        color: it.i % 3 === 0 ? GOLD : it.i % 3 === 1 ? IVORY : EBONY,
        metal: 0.7,
      });
    }
  },
};
