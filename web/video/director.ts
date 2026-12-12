// Video director for scripts/video.py (not part of the app). A video is a JSON plan (video/plans/*.json): shots of fixed
// length with hard cuts between them. A shot is any studio motion style (the main text in "a; b; c" parts) or one of the
// shots below. The page paints one frame per call, so the same plan always gives the same frames.
import type { PieceSymbol } from "chess.js";

import { paintMotion } from "../src/ui/studio/motion";
import { MOTION_STYLES } from "../src/ui/studio/motion/ids";
import { fit, rnd, TAU } from "../src/ui/studio/motion/kit";
import { ALL, GOLD, IVORY, piece } from "../src/ui/studio/motion/modelFx";
import { drawSoft } from "../src/ui/studio/motion/soft3d";
import { lookAt, project, type Cam } from "../src/ui/studio/motion/worldFx";

export interface PlanShot {
  shot: string;
  text?: string;
  seconds: number;
  /** Seconds into the animation the shot starts at (to show a later part of it). */
  offset?: number;
}
export interface Plan {
  /** Film grain and a white flash on every cut (dark videos). */
  grain?: boolean;
  shots: PlanShot[];
}

const W = 1080;
const H = 1920;
const c = document.getElementById("c") as HTMLCanvasElement;
c.width = W;
c.height = H;
const ctx = c.getContext("2d")!;
const clamp = (k: number) => Math.max(0, Math.min(1, k));
const ease = (k: number) => 1 - Math.pow(1 - clamp(k), 3);
const lens = 0.4 * (W + H);

function glow(x: number, y: number, r: number, col: string, a = 1) {
  if (r <= 0 || a <= 0) return;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha *= Math.min(1, a);
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, col);
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  ctx.restore();
}
function beam(x0: number, y0: number, x1: number, y1: number, col: string, wide: number, age: number) {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "round";
  const fl = 0.75 + 0.25 * rnd(Math.floor(age * 40), 3);
  for (const [lw, a, cc] of [[wide * 5, 0.18, col], [wide * 2.2, 0.5, col], [wide * 0.7, 1, "#ffffff"]] as [number, number, string][]) {
    ctx.strokeStyle = cc;
    ctx.globalAlpha = a * fl;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }
  ctx.restore();
  glow(x1, y1, wide * 9 * fl, col, 1);
  ctx.fillStyle = "#fff";
  for (let i = 0; i < 14; i++) {
    const a = rnd(i, Math.floor(age * 30)) * TAU;
    const r = wide * (3 + 14 * rnd(i, Math.floor(age * 30) + 1));
    ctx.fillRect(x1 + Math.cos(a) * r, y1 + Math.sin(a) * r, wide * 0.5, wide * 0.5);
  }
}
function floor(cam: Cam, a: string, b: string, reach = 9) {
  const hy = Math.max(-H / 2, Math.min(H / 2, -Math.tan(cam.pitch) * cam.f));
  ctx.fillStyle = "#020204";
  ctx.fillRect(-W / 2, hy, W, H / 2 - hy);
  const cx = Math.floor(cam.x);
  const cz = Math.floor(cam.z);
  for (let i = -reach; i < reach; i++) for (let j = -reach; j < reach; j++) {
    const x = cx + i;
    const z = cz + j;
    const q = [project(cam, x, 0, z), project(cam, x + 1, 0, z), project(cam, x + 1, 0, z + 1), project(cam, x, 0, z + 1)];
    if (q.some((p) => !p)) continue;
    const fade = clamp(1.1 - Math.hypot(x + 0.5 - cam.x, z + 0.5 - cam.z) / reach);
    if (fade <= 0) continue;
    ctx.globalAlpha = fade;
    ctx.fillStyle = (((x + z) % 2) + 2) % 2 ? a : b;
    ctx.beginPath();
    for (const p of q) ctx.lineTo(p!.x, p!.y);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}
interface P3 {
  type: PieceSymbol;
  x: number;
  y?: number;
  z: number;
  color: [number, number, number];
  scale?: number;
  yaw?: number;
  roll?: number;
  pitch?: number;
  alpha?: number;
  metal?: number;
}
function pieces(cam: Cam, list: P3[]) {
  const items = list
    .map((p) => {
      const m = piece(p.type);
      const k = p.scale ?? 1;
      return { p, m, k, s: project(cam, p.x, (p.y ?? 0) + (m.tall * k) / 2, p.z) };
    })
    .filter((i) => i.s && Math.abs(i.s.x) < W / 2 + i.s.s * i.k)
    .sort((a, b) => b.s!.d - a.s!.d);
  for (const { p, m, k, s } of items) {
    ctx.save();
    ctx.globalAlpha = p.alpha ?? 1;
    drawSoft(ctx, m, { x: s!.x, y: s!.y, size: s!.s * k, yaw: (p.yaw ?? 0) + cam.yaw, pitch: cam.pitch + (p.pitch ?? 0), roll: p.roll, color: p.color, metal: p.metal ?? 0.8 });
    ctx.restore();
  }
}
function fog(age: number, col: string, y = 0.2) {
  for (let i = 0; i < 9; i++) {
    const x = (((rnd(i, 81) + age * (0.02 + 0.03 * rnd(i, 82))) % 1) - 0.5) * W * 1.6;
    ctx.save();
    ctx.translate(x, H * (y + 0.2 * rnd(i, 84)));
    ctx.scale(1, 0.22);
    glow(0, 0, W * (0.4 + 0.3 * rnd(i, 85)), col, 0.16 + 0.12 * rnd(i, 83));
    ctx.restore();
  }
}
function vignette(s: number) {
  const g = ctx.createRadialGradient(0, 0, W * 0.35, 0, 0, Math.hypot(W, H) * 0.56);
  g.addColorStop(0, "rgba(0,0,0,0)");
  g.addColorStop(1, `rgba(0,0,0,${s})`);
  ctx.fillStyle = g;
  ctx.fillRect(-W / 2, -H / 2, W, H);
}
/** A shivering caption, letters arriving one by one ("line; small line"). */
function caption(text: string, age: number, from: number, col: string, y: number) {
  const [line = "", small = ""] = text.split(";").map((s) => s.trim());
  const t = age - from;
  if (t <= 0 || !line) return;
  const up = line.toUpperCase();
  const sz = fit(ctx, up, W * 0.84, W * 0.115);
  ctx.save();
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  let x = -ctx.measureText(up).width / 2;
  ctx.shadowColor = col;
  ctx.shadowBlur = sz * 0.45;
  [...up].forEach((ch, i) => {
    const k = clamp((t - i * 0.03) / 0.2);
    const cw = ctx.measureText(ch).width;
    if (k > 0) {
      ctx.globalAlpha = k;
      ctx.fillStyle = "#fff";
      ctx.fillText(ch, x + (rnd(i, Math.floor(age * 14)) - 0.5) * sz * 0.06, y + (rnd(i, Math.floor(age * 14) + 7) - 0.5) * sz * 0.06);
    }
    x += cw;
  });
  ctx.restore();
  if (small && t > 0.5) {
    ctx.save();
    ctx.globalAlpha = clamp((t - 0.5) / 0.3);
    fit(ctx, small, W * 0.8, W * 0.05, (s) => `700 ${s}px "Geist", "Segoe UI", sans-serif`);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.shadowColor = "#000";
    ctx.shadowBlur = 20;
    ctx.fillStyle = col;
    ctx.fillText(small, 0, y + W * 0.11);
    ctx.restore();
  }
}

type Shot = (age: number, life: number, text: string) => void;

const SHOTS: Record<string, Shot> = {
  // A dark king with red eyes burns the white pieces one by one; whatever is hit is thrown.
  lasers: (age, life, text) => {
    ctx.fillStyle = "#010103";
    ctx.fillRect(-W / 2, -H / 2, W, H);
    const cam = lookAt(Math.sin(age * 0.7) * 1.2, 2.2, -5.2, 0, 0.7, 1.5, lens);
    const sh = (i: number) => (rnd(Math.floor(age * 30), i) - 0.5) * 22;
    ctx.save();
    ctx.translate(sh(1), sh(2));
    floor(cam, "#15101c", "#0a070e");
    const step = (life - 1.2) / 8;
    const spot = (i: number): [number, number] => [((i % 4) - 1.5) * 1.5 + (i > 3 ? 0.7 : 0), i > 3 ? 2.6 : 0.8];
    const targets: P3[] = ALL.concat(ALL.slice(0, 2)).map((type, i) => {
      const t = age - (0.5 + i * step);
      const [x, z] = spot(i);
      return t < 0 ? { type, x, z, color: IVORY } : { type, x: x + (rnd(i, 1) - 0.5) * 5 * t, y: 3.4 * t - 4 * t * t, z: z + 2 * t, color: [1, 0.5 - 0.3 * clamp(t), 0.3], roll: t * 7, pitch: t * 5, alpha: clamp(1.6 - t) };
    });
    pieces(cam, [{ type: "k", x: 0, z: 5.5, color: [0.1, 0.08, 0.13], scale: 3.2, metal: 1 }]);
    const head = project(cam, 0, 3.2 * 0.78, 5.2)!;
    const eyes = [-1, 1].map((sd): [number, number] => [head.x + sd * head.s * 0.12, head.y]);
    for (const [x, y] of eyes) glow(x, y, head.s * 0.3, "rgba(255,40,30,0.95)");
    pieces(cam, targets.filter((p) => (p.alpha ?? 1) > 0));
    const cur = Math.min(7, Math.max(0, Math.floor((age - 0.5) / step + 0.35)));
    if (age > 0.3 && age < life - 0.4) {
      const [x, z] = spot(cur);
      const s = project(cam, x, 0.5, z);
      if (s) for (const [ex, ey] of eyes) beam(ex, ey, s.x, s.y, "#ff2a1e", 9, age);
    }
    ctx.restore();
    if (rnd(Math.floor(age * 12), 31) < 0.25) {
      ctx.fillStyle = "rgba(255,60,40,0.07)";
      ctx.fillRect(-W / 2, -H / 2, W, H);
    }
    vignette(0.7);
    caption(text, age, 0.3, "#ff5a4d", H * 0.2);
  },
  // A golden king drops into two red beams, holds them in a shield and throws them back; the text comes with the turn.
  shield: (age, life, text) => {
    ctx.fillStyle = "#010103";
    ctx.fillRect(-W / 2, -H / 2, W, H);
    const cam = lookAt(Math.sin(age * 0.5) * 0.8, 1.4, -4.6 + age * 0.25, 0, 1.2, 0, lens);
    floor(cam, "#15101c", "#0a070e");
    const turn = life * 0.5;
    const back = age > turn;
    pieces(cam, [{ type: "k", x: 0, y: (1 - ease(age / 0.5)) * 4, z: 0, color: GOLD, scale: 1.9, metal: 1, yaw: age * 0.8 }]);
    const mid = project(cam, 0, 1.5, 0)!;
    if (age > 0.45) {
      const R = mid.s * 1.55;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.strokeStyle = "#ffe08a";
      ctx.lineWidth = 8;
      ctx.globalAlpha = 0.5 + 0.3 * Math.sin(age * 30);
      ctx.beginPath();
      ctx.arc(mid.x, mid.y, R, 0, TAU);
      ctx.stroke();
      ctx.restore();
      glow(mid.x, mid.y, R * 1.5, "rgba(255,210,110,0.5)");
      for (const x of [-W * 0.06, W * 0.06]) {
        const y = -H * 0.5;
        const a = Math.atan2(y - mid.y, x - mid.x);
        const hx = mid.x + Math.cos(a) * R;
        const hy = mid.y + Math.sin(a) * R;
        if (back) beam(hx, hy, x, y, "#ffd24a", 12, age);
        else beam(x, y, hx, hy, "#ff2a1e", 9, age);
      }
      if (back) {
        ctx.fillStyle = `rgba(255,240,200,${0.9 * clamp(1 - (age - turn) / 0.25)})`;
        ctx.fillRect(-W / 2, -H / 2, W, H);
      }
    }
    fog(age, "#c9b8ff", 0.22);
    vignette(0.7);
    caption(text, age, back ? turn : Infinity, "#ffd166", -H * 0.32);
  },
};

/** Every shot name a plan may use. */
export const shotNames = (): string[] => [...MOTION_STYLES, ...Object.keys(SHOTS)];

/** Paints the plan at second t and returns the frame as a JPEG data URL. */
export function frame(plan: Plan, t: number, quality = 0.92): string {
  let start = 0;
  let shot = plan.shots[plan.shots.length - 1];
  for (const s of plan.shots) {
    if (t < start + s.seconds) {
      shot = s;
      break;
    }
    start += s.seconds;
  }
  if (t >= start + shot.seconds) start -= shot.seconds;
  const age = t - start;
  const off = shot.offset ?? 0;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  ctx.save();
  ctx.translate(W / 2, H / 2);
  // A small punch-in on every cut.
  const punch = 1 + 0.06 * Math.max(0, 1 - age / 0.18);
  ctx.scale(punch, punch);
  ctx.save();
  const own = SHOTS[shot.shot];
  if (own) own(age + off, shot.seconds + off, shot.text ?? "");
  else paintMotion(shot.shot, { ctx, main: shot.text ?? "", sub: "", w: W, h: H, u: 1, accent: "#c6ff3d", age: age + off, life: shot.seconds + off });
  ctx.restore();
  if (plan.grain) {
    const n = Math.floor(t * 30);
    for (let i = 0; i < 500; i++) {
      ctx.fillStyle = `rgba(255,255,255,${0.05 * rnd(i, n)})`;
      ctx.fillRect((rnd(i, n + 1) - 0.5) * W, (rnd(i, n + 2) - 0.5) * H, 3, 3);
    }
    if (age < 0.07 && start > 0) {
      ctx.fillStyle = "rgba(255,255,255,0.35)";
      ctx.fillRect(-W / 2, -H / 2, W, H);
    }
  }
  ctx.restore();
  return c.toDataURL("image/jpeg", quality);
}

Object.assign(window, { frame, shotNames, videoReady: true });
