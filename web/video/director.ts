// Video director for scripts/video.py (not part of the app). A video is a JSON plan (video/plans/*.json): shots of fixed
// length with hard cuts between them. A shot is any studio motion style (the main text in "a; b; c" parts) or one of the
// shots below. The duel shots play two giants "a" and "b": 3D pieces, or the plan's own pictures. The page paints one frame per call, so the same plan always gives the same frames.
import handLeftUrl from "./assets/hand-left.png";
import handRightUrl from "./assets/hand-right.png";
import { Chess, type Move, type PieceSymbol } from "chess.js";

import { analyzeBeats } from "../src/ui/studio/beatDetect";
import { rgba } from "../src/ui/studio/draw2d";
import { paintMotion } from "../src/ui/studio/motion";
import { MOTION_STYLES } from "../src/ui/studio/motion/ids";
import { fit, rnd, TAU } from "../src/ui/studio/motion/kit";
import { ALL, IVORY, piece, pieceOf } from "../src/ui/studio/motion/modelFx";
import { drawSoft } from "../src/ui/studio/motion/soft3d";
import { lookAt as aim, project, type Cam } from "../src/ui/studio/motion/worldFx";
import { board, boardAccent, place, setBoard } from "./boardfx";
import { shoot, view } from "./camfx";
import { depth, focus, grade, resetLens, shadow, soft, tile } from "./film";
import { ELEMENTS, hitsOf, parseTrail, REACH, STEP, withSpeed, type Body } from "./elements";

import { arrivalShots } from "./arrivals";
import { MASSES } from "./masses";

import { mateShots } from "./mates";

export interface PlanShot {
  shot: string;
  text?: string;
  seconds: number;
  /** Seconds into the animation the shot starts at (to show a later part of it). */
  offset?: number;
  /** Duel shots: whose shot it is, "a" or "b". */
  who?: string;
  /** Duel shots: the piece in it ("rook", "queen" ...). */
  piece?: string;
  /** Pawn shots: seconds per beat of the song, so landings and camera cuts fall on its beats. */
  beat?: number;
  /** Library shots: the world they play in: "night" (default), "dusk", "ice", "fire", "neon", "mono", or a painted world: "space", "xmas", "jungle", "retro", "stadium". A plan's own "look" is the default for all its shots. */
  look?: string;
  /** Library shots: the second piece in the shot (the small one in front, or the one opposite). */
  hero?: string;
  /** Library shots: how many pieces the crowd has. */
  count?: number;
  /** Shot game: a real game as SAN moves from the start ("e4 e5 Nf3 ..."). */
  pgn?: string;
  /** Shot game: the plies it plays, [from, to) counted from the start; negative numbers count from the end ([-1] = the last move). */
  play?: number[];
  /** An effect laid over the shot from its first frame: any screen effect of the studio ("impactframe", "shockwave", "glitchbars", "strobe", "speedlines", "sparks", "embers" ...), several separated by spaces. */
  fx?: string;
  /** Shot "kingfall": how the king falls: "glass", "lightning", "abyss", "crown", "timestop", "meteor", "slice", "ash" (web/video/mates.ts). */
  mate?: string;
  /** Shot "enter": how the piece arrives: "meteor", "inferno", "smoke", "teleport", "lightning", "rift", "assemble", "titan" (see web/video/arrivals.ts). */
  enter?: string;
  /** Shot "promote": how the pawn changes: "pillar", "burst", "spin", "forge", "ascend", "titan". */
  promote?: string;
  /** Camera hits and hard transitions (web/video/camfx.ts): "crash", "whip", "ramp", "shake", "freeze", "orbit", "split", "flash", "stutter", "rgb", several separated by spaces. With "beat" they hit on every beat, else once at the cut. */
  cam?: string;
  /** Element effects on the moving hero (the last piece the shot paints): "fire", "lightning", "ice", "aura", "smoke", "sparks", "laser", "shock", "void", "gold"; several separated by spaces, "all" puts them on every piece that moves (web/video/elements.ts). */
  trail?: string;
  // ---- style: every option below may also stand in the plan's "style" as the default for all its shots.
  /** Tempo: 2 plays the shot's animation twice as fast (0.25 to 4). */
  speed?: number;
  /** How hard the picture shakes: 0 = still, 1 = as built, up to 3. */
  shake?: number;
  /** A colour wash over the whole shot ("#rrggbb"). */
  tint?: string;
  /** Text of the bold lines: colour of the big line, size (1 = as built) and a shift down the picture (share of its height, negative = up). */
  textColor?: string;
  textSize?: number;
  textY?: number;
  /** Library shots: colour of the light effects and of the small text line, in place of the look's own. */
  accent?: string;
  /** Library shots: the two colours of the board's squares. */
  floor?: [string, string];
  /** Library shots: colour of the hero's side and of the other side, in place of white and black. */
  heroColor?: string;
  rivalColor?: string;
  /** Library shots: camera zoom (1 = as built, 1.5 = closer) and tilt in degrees (a slanted horizon). */
  zoom?: number;
  tilt?: number;
  /** Library shots: how much lives in the world besides the pieces (shadows, light on the board, dust, backdrop): 0 = bare as before, 1 = default, 2 = dense. */
  detail?: number;
  /** A board event (web/video/boardfx.ts): "break", "fall", "quake", "tilt", "pulse", "fold", "crack", "rise", "flip", "drain"; timed by `beat`. */
  board?: string;
  /** Seconds into the shot the board event starts. */
  boardAt?: number;
}
export interface Picture {
  /** The image (scripts/video.py fills it from "file"); its flat background is cut away. */
  src: string;
  /** Both eyes in image pixels. */
  eyes: [number, number][];
  /** Eye and laser colour. */
  glow?: string;
}
export interface Plan {
  /** false = the bare drawn picture as before; otherwise every video gets the film look (web/video/film.ts). */
  film?: boolean;
  /** Film grain and a white flash on every cut (dark videos). */
  grain?: boolean;
  /** Pictures that play the giants "a" and "b" instead of the 3D pieces. */
  pictures?: Record<string, Picture>;
  /** The look of every library shot that names none. */
  look?: string;
  /** Style options (see PlanShot) for every shot that does not set them itself. */
  style?: Partial<PlanShot>;
  shots: PlanShot[];
}

const W = 1080;
const H = 1920;
const c = document.getElementById("c") as HTMLCanvasElement;
c.width = W;
c.height = H;
const real = c.getContext("2d")!;
let ctx = real;
/** A canvas that swallows every call: shots replayed for the element trails paint into it. */
const sink: unknown = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : sink), set: () => true, apply: () => sink });
const clamp = (k: number) => Math.max(0, Math.min(1, k));
const ease = (k: number) => 1 - Math.pow(1 - clamp(k), 3);
const lens = 0.4 * (W + H);
/** Every shot's camera; the camera effect "orbit" turns it round its target. */
function lookAt(x: number, y: number, z: number, tx: number, ty: number, tz: number, f: number): Cam {
  view.used = true;
  const s = Math.sin(view.yaw);
  const co = Math.cos(view.yaw);
  return aim(tx + (x - tx) * co - (z - tz) * s, y, tz + (x - tx) * s + (z - tz) * co, tx, ty, tz, f);
}
/** True while the staged board is the floating plate (shadows end at its edge). */
let plated = false;
/** The shot being painted, with the plan's style filled in. */
let now: PlanShot = { shot: "", seconds: 1 };
/** True once stage() has painted this frame's world: only then do pieces cast shadows. */
let staged = false;
/** The film look (a plan turns it off with "film": false), and whether this frame has a board for shadows to fall on. */
let film = true;
let floored = false;
const detail = () => (staged ? (now.detail ?? 1) : film && floored ? 1 : 0);
const hex = (h: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number];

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
function floor(cam: Cam, a: string, b: string, reach = 9, base = "#020204") {
  const hy = Math.max(-H / 2, Math.min(H / 2, -Math.tan(cam.pitch) * cam.f));
  ctx.fillStyle = base;
  ctx.fillRect(-W, hy, W * 2, H - hy);
  floored = true;
  if (board(ctx, cam, a, b, reach)) return;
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
    if (film && !dry) tile(ctx, q as { x: number; y: number }[], x, z);
  }
  ctx.globalAlpha = 1;
}
export interface P3 {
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
/** Element trails: while a shot is replayed at an earlier time, pieces() only notes where each piece stands ("call:index"). */
let dry: Map<string, { x: number; y: number; z: number }> | null = null;
let calls = 0;
/** Where each piece stood at the replayed times (oldest last), for the frame being painted. */
let replays: { t: number; at: Map<string, { x: number; y: number; z: number }> }[] = [];
let shotAge = 0;
/** The pieces of this pieces() call that wear the shot's elements, with their path through the last second. */
function bodies(call: number, list: P3[], all: boolean): Body[] {
  const out: Body[] = [];
  list.forEach((p, i) => {
    if (!all && i !== list.length - 1) return;
    const key = `${call}:${i}`;
    const path = [{ t: shotAge, x: p.x, y: p.y ?? 0, z: p.z }];
    for (const r of replays) {
      const q = r.at.get(key);
      if (!q) break;
      path.push({ t: r.t, ...q });
    }
    const past = withSpeed(path);
    if (all && !past.slice(0, 8).some((s) => s.v > 0.8)) return;
    out.push({ type: p.type, color: p.color, scale: p.scale ?? 1, yaw: p.yaw ?? 0, h: piece(p.type).tall * (p.scale ?? 1), past, hits: hitsOf(past) });
  });
  const top = (b: Body) => Math.max(...b.past.slice(0, 8).map((s) => s.v));
  // shortcut: "all" keeps the 12 fastest movers so crowds stay cheap; raise it if a crowd scene needs more
  return all ? out.sort((a, b) => top(b) - top(a)).slice(0, 12) : out;
}
function pieces(cam: Cam, list: P3[]) {
  const call = calls++;
  if (dry) {
    list.forEach((p, i) => dry!.set(`${call}:${i}`, { x: p.x, y: p.y ?? 0, z: p.z }));
    return;
  }
  const trail = parseTrail(now.trail);
  const worn = trail.names.length ? bodies(call, list, trail.all) : [];
  const env = { ctx, cam, age: shotAge, accent: now.accent ?? "#c6ff3d", flash: trail.all ? 0 : 1 };
  for (const b of worn) for (const n of trail.names) ELEMENTS[n].under?.(env, b);
  const items = list
    .map(place)
    .map((p) => {
      const m = piece(p.type);
      const k = p.scale ?? 1;
      return { p, m, k, s: project(cam, p.x, (p.y ?? 0) + (m.tall * k) / 2, p.z) };
    })
    .filter((i) => i.s && Math.abs(i.s.x) < W / 2 + i.s.s * i.k)
    .sort((a, b) => b.s!.d - a.s!.d);
  // Contact shadows: a soft dark spot on the board under every piece, fading as the piece leaves the ground.
  if (detail() && cam.y > 0 && cam.pitch > 0.02) for (const { p, m, k } of items) {
    const g = project(cam, p.x, 0, p.z);
    const a = 0.5 * (p.alpha ?? 1) * clamp(1 - (p.y ?? 0) / (2.5 * m.tall * k));
    if (!g || a <= 0 || (p.y ?? 0) < 0 || (plated && (Math.abs(p.x) > 8 || p.z < -6 || p.z > 10))) continue;
    const r = g.s * k * 0.5 * (1 + (p.y ?? 0) * 0.15);
    ctx.save();
    ctx.translate(g.x, g.y);
    ctx.scale(1, Math.max(0.08, Math.sin(cam.pitch)));
    const sh = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, r);
    sh.addColorStop(0, `rgba(0,0,0,${a})`);
    sh.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = sh;
    ctx.fillRect(-r, -r, r * 2, r * 2);
    ctx.restore();
  }
  const studio = film ? { ambient: 0.07, rim: 0.3, ground: 0.45 } : {};
  if (film && items.length) {
    const hero = items.find((i) => i.p === list[list.length - 1]) ?? items[items.length - 1];
    focus(ctx, hero.s!.x, hero.s!.y, hero.s!.s * hero.k * hero.m.tall);
  }
  if (film && detail() && cam.y > 0 && cam.pitch > 0.02) {
    const on = items.filter(({ p }) => (p.y ?? 0) >= 0 && (p.alpha ?? 1) > 0.3 && !(plated && (Math.abs(p.x) > 8 || p.z < -6 || p.z > 10)));
    // Long soft shadows away from the light, fading as a piece flies up.
    soft(ctx, 9, 0.62, (g) => {
      g.fillStyle = "#000";
      for (const { p, m, k } of on) {
        g.globalAlpha = (p.alpha ?? 1) * clamp(1 - (p.y ?? 0) / (6 * m.tall * k));
        shadow(g, cam, p.x, p.z, 0.3 * k, m.tall * k, p.y ?? 0);
      }
    });
    // The polished board mirrors the pieces that stand near the camera.
    // shortcut: only the 24 biggest pieces are mirrored so crowds stay cheap; raise it if a crowd shot shows the gap
    const near = on.filter(({ p }) => (p.y ?? 0) < 3).sort((a, b) => b.s!.s * b.k - a.s!.s * a.k).slice(0, 24);
    if (!plated) soft(ctx, 3, 0.2, (g) => {
      for (const { p, m, k } of near) {
        const s = project(cam, p.x, -(p.y ?? 0) - (m.tall * k) / 2, p.z);
        if (!s) continue;
        g.save();
        g.translate(s.x, s.y);
        g.scale(1, -1);
        g.globalAlpha = p.alpha ?? 1;
        drawSoft(g, m, { x: 0, y: 0, size: s.s * k, yaw: (p.yaw ?? 0) + cam.yaw, pitch: -cam.pitch - (p.pitch ?? 0), roll: -(p.roll ?? 0), color: p.color, metal: p.metal ?? 0.8, ...studio });
        g.restore();
      }
    });
  }
  for (const { p, m, k, s } of items) {
    ctx.save();
    ctx.globalAlpha = p.alpha ?? 1;
    drawSoft(ctx, m, { x: s!.x, y: s!.y, size: s!.s * k, yaw: (p.yaw ?? 0) + cam.yaw, pitch: cam.pitch + (p.pitch ?? 0), roll: p.roll, color: p.color, metal: p.metal ?? 0.8, ...studio });
    ctx.restore();
  }
  for (const b of worn) for (const n of trail.names) ELEMENTS[n].over?.(env, b);
  for (const b of worn) for (const h of b.hits) for (const n of trail.names) ELEMENTS[n].hit?.(env, b, h);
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


// ---------------------------------------------------------------- the duel: two giants over a board

type RGB = [number, number, number];
interface Face {
  img: HTMLCanvasElement;
  eyes: [number, number][];
  w: number;
  h: number;
}
const FACES: Record<string, Face> = {};
const GLOW: Record<string, string> = { a: "#ff281e", b: "#5cff4a" };
const glowOf = (who: string) => GLOW[who] ?? GLOW.a;
// A normal board: white and black squares, side a plays white, side b black.
const BOARD: [string, string] = ["#cfc9bc", "#131316"];
const BLACK: RGB = [0.13, 0.13, 0.16];
const army = (who: string): RGB => (who === "b" ? BLACK : IVORY);
const tmp = document.createElement("canvas");

/** Loads the plan's pictures and cuts their background away (everything like the corner colour, reached from the edges). */
export async function prepare(plan: Plan): Promise<void> {
  await Promise.all(handPics.map((im) => im.decode()));
  for (const [who, pic] of Object.entries(plan.pictures ?? {})) {
    const im = new Image();
    im.src = pic.src;
    await im.decode();
    const k = Math.min(1, 900 / im.width);
    const w = Math.round(im.width * k);
    const h = Math.round(im.height * k);
    const img = document.createElement("canvas");
    img.width = w;
    img.height = h;
    const x = img.getContext("2d")!;
    x.drawImage(im, 0, 0, w, h);
    const d = x.getImageData(0, 0, w, h);
    const p = d.data;
    const near = (i: number) => Math.abs(p[i] - p[0]) + Math.abs(p[i + 1] - p[1]) + Math.abs(p[i + 2] - p[2]) < 60;
    const seen = new Uint8Array(w * h);
    const stack: number[] = [];
    for (let i = 0; i < w; i++) stack.push(i, (h - 1) * w + i);
    for (let j = 0; j < h; j++) stack.push(j * w, j * w + w - 1);
    const gone: number[] = [];
    while (stack.length) {
      const q = stack.pop()!;
      if (seen[q]) continue;
      seen[q] = 1;
      if (!near(q * 4)) continue;
      gone.push(q);
      const qx = q % w;
      if (qx > 0) stack.push(q - 1);
      if (qx < w - 1) stack.push(q + 1);
      if (q >= w) stack.push(q - w);
      if (q < w * (h - 1)) stack.push(q + w);
    }
    for (const q of gone) p[q * 4 + 3] = 0;
    x.putImageData(d, 0, 0);
    FACES[who] = { img, eyes: pic.eyes.map(([ex, ey]) => [ex * k, ey * k]), w, h };
    if (pic.glow) GLOW[who] = pic.glow;
  }
}

/** A giant with the middle of its eyes at (ex, ey): the picture, graded into the dark, or a dark king / queen. Returns the eyes. */
function giant(who: string, ex: number, ey: number, size: number, lit: number, power: number, age: number): [number, number][] {
  const col = glowOf(who);
  const f = FACES[who];
  let eyes: [number, number][];
  if (f) {
    tmp.width = f.w;
    tmp.height = f.h;
    const t = tmp.getContext("2d")!;
    t.drawImage(f.img, 0, 0);
    t.globalCompositeOperation = "source-atop";
    t.fillStyle = `rgba(4,4,10,${0.9 - 0.5 * lit})`;
    t.fillRect(0, 0, f.w, f.h);
    // Lit from below, like a torch under the chin.
    const up = t.createLinearGradient(0, f.h, 0, f.h * 0.2);
    up.addColorStop(0, rgba(col, 0.9));
    up.addColorStop(1, "rgba(0,0,0,0)");
    t.globalAlpha = 0.5 * lit;
    t.fillStyle = up;
    t.fillRect(0, 0, f.w, f.h);
    t.globalAlpha = power;
    for (const [x, y] of f.eyes) {
      const g = t.createRadialGradient(x, y, 0, x, y, f.w * 0.17);
      g.addColorStop(0, "rgba(0,0,0,0.95)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      t.fillStyle = g;
      t.fillRect(x - f.w * 0.2, y - f.w * 0.2, f.w * 0.4, f.w * 0.4);
    }
    const k = size / f.w;
    const x0 = ex - ((f.eyes[0][0] + f.eyes[1][0]) / 2) * k;
    const y0 = ey - ((f.eyes[0][1] + f.eyes[1][1]) / 2) * k;
    ctx.drawImage(tmp, x0, y0, size, f.h * k);
    eyes = f.eyes.map(([x, y]) => [x0 + x * k, y0 + y * k]);
  } else {
    const m = piece(who === "b" ? "q" : "k");
    const px = (size * 1.3) / m.tall;
    const d = 0.1 + 0.3 * lit;
    drawSoft(ctx, m, { x: ex, y: ey + m.tall * px * 0.28, size: px, yaw: Math.sin(age * 0.6) * 0.3, pitch: -0.15, color: [d, d * 0.8, d * 1.3], metal: 1 });
    eyes = [-1, 1].map((sd): [number, number] => [ex + sd * px * 0.12, ey]);
  }
  const fl = 0.8 + 0.2 * rnd(Math.floor(age * 30), 9);
  for (const [x, y] of eyes) {
    glow(x, y, size * 0.17 * power * fl, col, power);
    ctx.fillStyle = "#fff";
    ctx.globalAlpha = clamp(power);
    ctx.beginPath();
    ctx.arc(x, y, size * 0.014 * (0.6 + power), 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  return eyes;
}
function bg() {
  ctx.fillStyle = "#010103";
  ctx.fillRect(-W / 2, -H / 2, W, H);
}
function shake(age: number, amp: number) {
  amp *= now.shake ?? 1;
  const n = Math.floor(age * 30);
  ctx.translate((rnd(n, 1) - 0.5) * amp, (rnd(n, 2) - 0.5) * amp);
}
function white(a: number, col = "#ffffff") {
  if (a <= 0) return;
  ctx.fillStyle = rgba(col, Math.min(1, a));
  ctx.fillRect(-W / 2, -H / 2, W, H);
}
/** Speed lines racing in from the edges. */
function speed(age: number, col: string, a: number) {
  const n = Math.floor(age * 24);
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.strokeStyle = col;
  for (let i = 0; i < 44; i++) {
    const ang = rnd(i, n) * TAU;
    const r0 = W * (0.42 + 0.4 * rnd(i, n + 1));
    const r1 = r0 + W * (0.3 + 0.6 * rnd(i, n + 2));
    ctx.globalAlpha = a * rnd(i, n + 3);
    ctx.lineWidth = 2 + 12 * rnd(i, n + 4);
    ctx.beginPath();
    ctx.moveTo(Math.cos(ang) * r0, Math.sin(ang) * r0 * 1.7);
    ctx.lineTo(Math.cos(ang) * r1, Math.sin(ang) * r1 * 1.7);
    ctx.stroke();
  }
  ctx.restore();
}
/** The board from a square's height, looking up: both giants tower behind it, their pieces in front. Returns their eyes. */
function arena(age: number, lit: number, power: number, lift = 0, push = 0): [number, number][][] {
  bg();
  const cam = lookAt(0, 0.45, -2.8 + push, 0, 1.7, 5, lens);
  const hy = -Math.tan(cam.pitch) * cam.f;
  const eyes = ["a", "b"].map((who, i) => giant(who, (i ? 1 : -1) * W * 0.25, hy - H * 0.36, W * 0.62, lit, power, age + i));
  floor(cam, ...BOARD);
  fog(age, "#8a7bd0", hy / H - 0.12);
  pieces(
    cam,
    [-1, 1].flatMap((sd) =>
      [...ALL, "p" as const, "p" as const].map((type, i): P3 => ({
        type,
        x: sd * (1.1 + (i % 2) * 1.2),
        z: 1.2 + Math.floor(i / 2) * 1.4,
        y: lift * (0.3 + 1.8 * rnd(i, sd + 5)),
        roll: lift * Math.sin(age * 3 + i) * 0.9,
        pitch: lift * Math.cos(age * 2 + i) * 0.7,
        color: army(sd < 0 ? "a" : "b"),
      })),
    ),
  );
  return eyes;
}

// ---------------------------------------------------------------- the pawn run: one white pawn against giants, at dusk

interface Drop {
  type: PieceSymbol;
  x: number;
  z: number;
  /** The second it lands. */
  at: number;
  scale: number;
}
const g = (type: PieceSymbol, x: number, z: number, at: number, scale: number): Drop => ({ type, x, z, at, scale });
/** A giant that falls from the sky and stands from its second on. */
const drop = (q: Drop, age: number): P3 => ({ type: q.type, x: q.x, z: q.z, y: Math.max(0, (q.at - age) * 44), color: BLACK, scale: q.scale, yaw: q.x, metal: 0.9 });
/** A dusk sky with the sun on the horizon and a warm board below. */
function dusk(cam: Cam) {
  const hy = -Math.tan(cam.pitch) * cam.f;
  const sky = ctx.createLinearGradient(0, hy - H, 0, hy);
  sky.addColorStop(0, "#0d0724");
  sky.addColorStop(0.55, "#5a2468");
  sky.addColorStop(1, "#ff8a3c");
  ctx.fillStyle = sky;
  ctx.fillRect(-W, -H, W * 2, H * 2);
  glow(0, hy, W * 0.9, "rgba(255,200,120,0.9)");
  floor(cam, "#f2b77e", "#40204c", 11);
}
/** A landing at ground point (x, z), t seconds ago: a dust ring, a glow and flying chips. */
function slam(cam: Cam, x: number, z: number, t: number, size = 1) {
  const s = project(cam, x, 0, z);
  if (!s || t < 0 || t > 0.7) return;
  const k = t / 0.7;
  const r = s.s * size * (0.6 + 3.2 * k);
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.strokeStyle = "#ffd9a8";
  ctx.globalAlpha = 1 - k;
  ctx.lineWidth = s.s * 0.25 * size * (1 - k) + 2;
  ctx.beginPath();
  ctx.ellipse(s.x, s.y, r, r * Math.max(0.14, Math.abs(Math.sin(cam.pitch))), 0, 0, TAU);
  ctx.stroke();
  ctx.fillStyle = "#ffe2b8";
  const sz = s.s * 0.05 * size + 3;
  for (let i = 0; i < 26; i++) {
    const a = rnd(i, 21) * TAU;
    const d = s.s * size * t * (2 + 6 * rnd(i, 22));
    ctx.globalAlpha = clamp(1 - k * (0.8 + 0.6 * rnd(i, 23)));
    ctx.fillRect(s.x + Math.cos(a) * d, s.y - Math.abs(Math.sin(a)) * d * 0.9 + s.s * 3 * t * t, sz, sz);
  }
  ctx.restore();
  glow(s.x, s.y, s.s * size * (1 + 5 * k), "rgba(255,170,90,0.8)", 1 - k);
}
/** The golden light around the hero piece. */
function hero(cam: Cam, type: PieceSymbol, x: number, y: number, z: number, scale: number, age: number) {
  const s = project(cam, x, y + (piece(type).tall * scale) / 2, z);
  if (s) glow(s.x, s.y, s.s * scale * (1.5 + 0.15 * Math.sin(age * 9)), "rgba(255,200,90,0.75)");
}

// ---------------------------------------------------------------- the blunder story: bright board, lime light, bold words

const LIME = "#c6ff3d";
const SLATE: [string, string] = ["#3a4048", "#14171b"];
/** A bold line that slams in at `from` with a smaller line in colour under it ("line; small line"). */
function words(text: string, age: number, from: number, col: string, y: number) {
  front?.();
  front = undefined;
  if (film && ctx === real) depth(ctx);
  const parts = text.split(";").map((s) => s.trim());
  const big = now.textSize ?? 1;
  y = Math.max(-H * 0.44, Math.min(H * 0.4, y + (now.textY ?? 0) * H));
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#000";
  [parts[0]?.toUpperCase(), parts[1]].forEach((s, i) => {
    const k = clamp((age - from - i * 0.3) / 0.12);
    if (!s || k <= 0) return;
    const sz = fit(ctx, s, W * 0.86, W * (i ? 0.1 : 0.13) * big);
    ctx.save();
    ctx.translate(0, y + i * W * 0.15 * big);
    ctx.scale(1.5 - 0.5 * ease(k), 1.5 - 0.5 * ease(k));
    ctx.globalAlpha = k;
    ctx.lineWidth = sz * 0.22;
    ctx.strokeText(s, 0, 0);
    ctx.fillStyle = i ? col : (now.textColor ?? "#fff");
    ctx.fillText(s, 0, 0);
    ctx.restore();
  });
  ctx.restore();
}
/** Lights the board square whose near left corner is (x, z). */
function square(cam: Cam, x: number, z: number, col: string, a: number) {
  const q = [project(cam, x, 0, z), project(cam, x + 1, 0, z), project(cam, x + 1, 0, z + 1), project(cam, x, 0, z + 1)];
  if (q.some((p) => !p)) return;
  ctx.fillStyle = rgba(col, a);
  ctx.beginPath();
  for (const p of q) ctx.lineTo(p!.x, p!.y);
  ctx.fill();
}
/** A glowing line through the world from p0 toward p1, drawn up to share k. */
function line3(cam: Cam, p0: [number, number, number], p1: [number, number, number], col: string, wide: number, k: number) {
  const a = project(cam, ...p0);
  const b = project(cam, ...(p0.map((v, i) => v + (p1[i] - v) * k) as [number, number, number]));
  if (!a || !b || k <= 0) return;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "round";
  for (const [lw, al, cc] of [[wide * 3, 0.3, col], [wide, 1, col], [wide * 0.35, 1, "#ffffff"]] as [number, number, string][]) {
    ctx.strokeStyle = cc;
    ctx.globalAlpha = al;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  ctx.restore();
  glow(b.x, b.y, wide * 5, col, 0.9);
}

export type Shot = (age: number, life: number, text: string, shot: PlanShot) => void;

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
  // A white king drops into two red beams, holds them in a shield and throws them back; the text comes with the turn.
  shield: (age, life, text) => {
    ctx.fillStyle = "#010103";
    ctx.fillRect(-W / 2, -H / 2, W, H);
    const cam = lookAt(Math.sin(age * 0.5) * 0.8, 1.4, -4.6 + age * 0.25, 0, 1.2, 0, lens);
    floor(cam, "#15101c", "#0a070e");
    const turn = life * 0.5;
    const back = age > turn;
    pieces(cam, [{ type: "k", x: 0, y: (1 - ease(age / 0.5)) * 4, z: 0, color: IVORY, scale: 1.9, metal: 1, yaw: age * 0.8 }]);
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
  // Close on one giant in the dark, eyes burning; a third into the shot it flares at the camera.
  face: (age, life, _t, shot) => {
    bg();
    const who = shot.who ?? "a";
    const t = age - life * 0.3;
    const on = clamp(t / 0.15);
    ctx.save();
    shake(age, 30 * on * clamp(1 - t / 0.7));
    giant(who, 0, -H * 0.06, W * (1.15 + (0.12 * age) / life + 0.3 * on), 0.45 + 0.45 * on, 1, age);
    ctx.restore();
    speed(age, glowOf(who), 0.6 * on);
    white(0.5 * on * clamp(1 - t / 0.2), glowOf(who));
    vignette(0.75);
  },
  // Both giants over the board, seen from between the pieces.
  arena: (age) => {
    arena(age, 0.55, 1, 0, age * 0.12);
    vignette(0.6);
  },
  // A move: the player's eyes in a band on top, the piece slams onto the board below.
  move: (age, _l, _t, shot) => {
    bg();
    const who = shot.who ?? "a";
    const sd = who === "b" ? -1 : 1;
    const t = age - 0.22;
    ctx.save();
    ctx.translate(0, H * 0.14);
    shake(age, t > 0 ? 46 * clamp(1 - t / 0.3) : 0);
    const cam = lookAt(1.7 * sd, 0.5, -2.7, 0, 0.7, 0, lens);
    floor(cam, ...BOARD);
    pieces(cam, [
      { type: "p", x: -1.4 * sd, z: 1.6, color: army(who === "b" ? "a" : "b") },
      { type: "n", x: 1.6 * sd, z: 2.4, color: army(who === "b" ? "a" : "b") },
      { type: "p", x: -2.4 * sd, z: -0.2, color: army(who) },
      { type: pieceOf(shot.piece ?? "pawn"), x: 0, y: t > 0 ? 0 : 5 * (1 - (age / 0.22) ** 2), z: 0, color: army(who), scale: 1.5 },
    ]);
    const s = project(cam, 0, 0, 0);
    if (t > 0 && s) {
      const k = clamp(t / 0.45);
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.scale(1, 0.3);
      ctx.globalCompositeOperation = "lighter";
      ctx.strokeStyle = glowOf(who);
      ctx.globalAlpha = 1 - k;
      ctx.lineWidth = 26 * (1 - k) + 2;
      ctx.beginPath();
      ctx.arc(0, 0, s.s * (0.6 + 3.4 * k), 0, TAU);
      ctx.stroke();
      ctx.restore();
      glow(s.x, s.y, s.s * 2.6 * (1 - k), glowOf(who), 1 - k);
    }
    ctx.restore();
    ctx.save();
    ctx.beginPath();
    ctx.rect(-W / 2, -H / 2, W, H * 0.29);
    ctx.clip();
    bg();
    giant(who, sd * W * 0.6 * (1 - ease(age / 0.14)), -H * 0.37, W * 1.75, 0.75, 1, age);
    speed(age, glowOf(who), 0.5);
    ctx.restore();
    ctx.fillStyle = glowOf(who);
    ctx.fillRect(-W / 2, -H * 0.21 - 5, W, 10);
    white(0.7 * clamp(1 - Math.abs(t) / 0.07));
    vignette(0.5);
  },
  // Split screen: both faces slide in along a slash.
  versus: (age) => {
    bg();
    const slide = (1 - ease(age / 0.2)) * W;
    const cut = H * 0.1;
    ctx.save();
    shake(age, 14);
    ["a", "b"].forEach((who, i) => {
      const sd = i ? 1 : -1;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(-W, cut);
      ctx.lineTo(W, -cut * 3);
      ctx.lineTo(W, sd * H);
      ctx.lineTo(-W, sd * H);
      ctx.clip();
      giant(who, -sd * slide - sd * W * 0.06, sd * H * 0.27 - H * 0.04, W * 1.45, 0.8, 1, age + i);
      speed(age + i, glowOf(who), 0.35);
      ctx.restore();
    });
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 12;
    ctx.shadowColor = "#fff";
    ctx.shadowBlur = 50;
    ctx.beginPath();
    ctx.moveTo(-W, cut);
    ctx.lineTo(W, -cut * 3);
    ctx.stroke();
    ctx.restore();
    white(clamp(1 - age / 0.15));
    vignette(0.55);
  },
  // The piece rises in a golden light, the camera circles it from below, its giant watches from behind.
  hero: (age, life, _t, shot) => {
    bg();
    const cam = lookAt(Math.sin(age * 1.1) * 2.7, 0.25, -Math.cos(age * 1.1) * 2.7, 0, 1.5, 0, lens);
    const hy = -Math.tan(cam.pitch) * cam.f;
    giant(shot.who ?? "a", 0, hy - H * 0.42, W * 0.95, 0.3, 1, age);
    floor(cam, ...BOARD);
    const y = 1.3 * ease(age / (life * 0.7));
    const s = project(cam, 0, y + 0.8, 0)!;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.translate(s.x, s.y);
    ctx.rotate(age * 0.5);
    ctx.fillStyle = "rgba(255,205,100,0.1)";
    for (let i = 0; i < 12; i++) {
      ctx.rotate(TAU / 12);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-s.s * 0.35, -H);
      ctx.lineTo(s.s * 0.35, -H);
      ctx.fill();
    }
    ctx.restore();
    glow(s.x, s.y, s.s * 3.2, "rgba(255,200,90,0.7)");
    pieces(cam, [{ type: pieceOf(shot.piece ?? "rook"), x: 0, y, z: 0, color: IVORY, scale: 1.7, yaw: age * 1.6, metal: 1 }]);
    speed(age, "#ffd58a", 0.25);
    vignette(0.6);
  },
  // The sacrifice: the white piece flies into the other side's pieces like a comet and takes them with it.
  strike: (age, life, _t, shot) => {
    bg();
    const hitAt = life * 0.4;
    const k = clamp(age / hitAt);
    const t = age - hitAt;
    const at = (q: number): [number, number, number] => [-3.4 + 6 * q, 2.4 - 1.9 * q * q, -0.6 + 5 * q];
    const [rx, ry, rz] = at(k);
    ctx.save();
    shake(age, t > 0 ? 70 * clamp(1 - t / 0.8) : 8);
    const cam = lookAt(-1.2 + 1.6 * k, 0.5, -3.4 + 1.6 * k, rx * 0.7, 1, rz, lens);
    const hy = -Math.tan(cam.pitch) * cam.f;
    const other = (shot.who ?? "a") === "b" ? "a" : "b";
    giant(other, W * 0.18, hy - H * 0.36, W * 0.8, 0.3 + 0.5 * clamp(t / 0.2), clamp(t / 0.2), age);
    floor(cam, ...BOARD);
    const list: P3[] = ALL.concat("p").map((type, i) => {
      const x = 2.6 + (rnd(i, 1) - 0.5) * 2.6;
      const z = 4.4 + (rnd(i, 2) - 0.3) * 2.4;
      return t < 0 ? { type, x, z, color: army(other) } : { type, x: x + (rnd(i, 3) - 0.3) * 7 * t, y: 5 * t - 4 * t * t, z: z + 3 * t, color: [1, 0.6 - 0.3 * clamp(t), 0.3], roll: t * 8, pitch: t * 6, alpha: clamp(1.8 - t) };
    });
    if (t < 0.25) list.push({ type: pieceOf(shot.piece ?? "rook"), x: rx, y: ry, z: rz, color: IVORY, scale: 1.5, roll: -k * 5, metal: 1, alpha: clamp(1 - t / 0.25) });
    for (let j = 1; j < 10 && t < 0; j++) {
      const s = project(cam, ...at(Math.max(0, k - j * 0.035)));
      if (s) glow(s.x, s.y, s.s * (1.3 - j * 0.1), "rgba(255,190,80,0.5)", 1 - j / 10);
    }
    pieces(cam, list.filter((p) => (p.alpha ?? 1) > 0));
    const hit = project(cam, ...at(1));
    if (t > 0 && hit) {
      glow(hit.x, hit.y, hit.s * (2 + 14 * t), "rgba(255,170,60,0.9)", 1 - t / 1.2);
      ctx.fillStyle = "#ffe9b0";
      for (let i = 0; i < 60; i++) {
        const a = rnd(i, 11) * TAU;
        const r = hit.s * t * (2 + 9 * rnd(i, 12));
        ctx.globalAlpha = clamp(1.4 - t * (0.8 + rnd(i, 13)));
        ctx.fillRect(hit.x + Math.cos(a) * r, hit.y + Math.sin(a) * r * 0.7 + 300 * t * t, 9, 9);
      }
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    if (t < 0) speed(age, "#ffd58a", 0.5);
    white(clamp(1 - t / 0.22) * (t > 0 ? 1 : 0));
    vignette(0.6);
  },
  // Both giants fire: the beams lock in the middle, the pieces lift off the board, it ends in white.
  beams: (age, life) => {
    ctx.save();
    shake(age, 10 + (60 * age) / life);
    const eyes = arena(age, 0.75, 1, clamp((age - 0.6) / (life - 0.6)), age * 0.1);
    const cx = Math.sin(age * 2.3) * W * 0.13;
    const cy = eyes[0][0][1] + H * 0.17 + Math.sin(age * 5) * H * 0.02;
    eyes.forEach((pair, i) => pair.forEach(([x, y]) => beam(x, y, cx, cy, glowOf(i ? "b" : "a"), 9 + (8 * age) / life, age + i)));
    glow(cx, cy, W * (0.16 + (0.55 * age) / life), "rgba(255,255,255,0.95)");
    ctx.restore();
    speed(age, "#ffffff", 0.2 + (0.4 * age) / life);
    white((age - life + 0.4) / 0.3);
    vignette(0.5);
  },
  // Strobe: tilted faces, flying pieces and stray beams, a new picture five times a second.
  chaos: (age) => {
    const n = Math.floor(age / 0.2);
    bg();
    ctx.save();
    ctx.rotate((rnd(n, 1) - 0.5) * 0.8);
    shake(age, 60);
    const who = n % 2 ? "b" : "a";
    giant(who, (rnd(n, 2) - 0.5) * W * 0.4, (rnd(n, 3) - 0.5) * H * 0.3, W * (1.2 + 1.3 * rnd(n, 4)), 0.8, 1, age);
    const cam = lookAt(0, 1, -4, 0, 1.5, 0, lens);
    pieces(
      cam,
      Array.from({ length: 16 }, (_, i): P3 => ({ type: ALL[i % 6], x: (rnd(i, 2) - 0.5) * 7, y: -1.5 + 6 * ((age * 0.9 + rnd(i, 1)) % 1), z: rnd(i, 3) * 4 - 1, roll: age * 6 + i, pitch: age * 4 + i, color: i % 2 ? IVORY : BLACK, scale: 0.8 + rnd(i, 5) })),
    );
    for (let j = 0; j < 3; j++) {
      const a = rnd(n, 10 + j) * TAU;
      beam(Math.cos(a) * W, Math.sin(a) * H, -Math.cos(a + rnd(n, 20 + j)) * W, -Math.sin(a + rnd(n, 20 + j)) * H, glowOf(j % 2 ? who : who === "a" ? "b" : "a"), 12, age + j);
    }
    ctx.restore();
    if (n % 3 === 2) {
      ctx.globalCompositeOperation = "difference";
      white(1);
      ctx.globalCompositeOperation = "source-over";
    }
    speed(age, "#ffffff", 0.45);
    white(clamp(1 - (age % 0.2) / 0.06) * 0.5);
  },
  // Silence: the piece alone in a ray of light, embers, two pairs of eyes in the dark. With a text ("line; small line") it
  // stays under the piece, otherwise the shot fades to black.
  aftermath: (age, life, text, shot) => {
    bg();
    const cam = lookAt(0, 0.8, -4.4 + age * 0.15, 0, 0.9, 0, lens);
    const hy = -Math.tan(cam.pitch) * cam.f;
    ["a", "b"].forEach((who, i) => {
      const p = 0.85 + 0.15 * rnd(Math.floor(age * 20), i);
      for (const sd of [-1, 1]) glow((i ? 1 : -1) * W * 0.27 + sd * W * 0.045, hy - H * 0.2, W * 0.07 * p, glowOf(who), p);
    });
    floor(cam, ...BOARD, 7);
    const s = project(cam, 0, 0, 0)!;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const ray = ctx.createLinearGradient(0, -H / 2, 0, s.y);
    ray.addColorStop(0, "rgba(255,225,160,0.32)");
    ray.addColorStop(1, "rgba(255,225,160,0.04)");
    ctx.fillStyle = ray;
    ctx.beginPath();
    ctx.moveTo(-W * 0.05, -H / 2);
    ctx.lineTo(W * 0.05, -H / 2);
    ctx.lineTo(s.x + s.s * 1.3, s.y);
    ctx.lineTo(s.x - s.s * 1.3, s.y);
    ctx.fill();
    ctx.fillStyle = "#ffb060";
    for (let i = 0; i < 50; i++) {
      const u = (rnd(i, 1) + age * (0.05 + 0.1 * rnd(i, 2))) % 1;
      ctx.globalAlpha = (1 - u) * 0.9;
      ctx.fillRect((rnd(i, 3) - 0.5) * W + Math.sin(age * 2 + i) * 30, H * (0.4 - 0.9 * u), 6, 6);
    }
    ctx.restore();
    pieces(cam, [
      { type: "p", x: -1.9, y: 0.25, z: 1.2, color: BLACK, roll: 1.5 },
      { type: "b", x: 2.1, y: 0.3, z: 1.8, color: IVORY, roll: -1.45 },
      { type: "n", x: -1.2, y: 0.3, z: 3, color: IVORY, roll: 1.5, yaw: 1 },
      { type: pieceOf(shot.piece ?? "rook"), x: 0, z: 0, color: IVORY, scale: 1.5, metal: 1 },
    ]);
    glow(s.x, s.y - s.s, s.s * 2.4, "rgba(255,200,90,0.35)");
    vignette(0.8);
    if (text) caption(text, age, 0.15, "#ffffff", -H * 0.37);
    else white((age - life + 0.6) / 0.5, "#000000");
  },
  // The hook: a small white pawn alone at dusk, giant black pieces crash down around it from the first frame.
  stomp: (age, _l, text, shot) => {
    const me = pieceOf(shot.piece ?? "pawn");
    const list = [g("k", 0.4, 7.5, -1, 7), g("r", -1.6, 2.6, 0.16, 4.2), g("n", 2, 2, 0.5, 3.8), g("b", -2.5, 0.3, 0.8, 3.6), g("q", 1.5, -1.1, 1.15, 4.4), g("r", -0.9, 4.6, 1.45, 5), g("n", 3.2, 4.4, 1.7, 4.6)];
    if (shot.beat) list.forEach((q, i) => i && (q.at = (i - 1) * shot.beat!));
    const hits = list.map((q) => age - q.at);
    ctx.save();
    shake(age, 6 + 80 * Math.max(...hits.map((t) => (t > 0 ? clamp(1 - t / 0.3) : 0))));
    const cam = lookAt(0.5, 0.3, -3.4 + 0.25 * age, 0, 1.5, 2, lens);
    dusk(cam);
    list.forEach((q, i) => slam(cam, q.x, q.z, hits[i], q.scale / 4));
    const hop = Math.max(...hits.map((t) => (t > 0 && t < 0.3 ? Math.sin((t / 0.3) * Math.PI) * 0.3 : 0)));
    hero(cam, me, 0, hop, 0, 1.3, age);
    pieces(cam, [...list.map((q) => drop(q, age)), { type: me, x: 0, y: hop, z: 0, color: IVORY, scale: 1.3, yaw: age * 2, metal: 1 }]);
    ctx.restore();
    white(Math.max(...hits.map((t) => (t > 0 ? 0.35 * clamp(1 - t / 0.1) : 0))), "#ffd9a8");
    speed(age, "#ffb070", 0.22);
    vignette(0.55);
    caption(text, age, 0.1, "#ffffff", -H * 0.27);
  },
  // The pawn sprints down the board, giants slam down a step behind it; the camera cuts between chase, front, side and top.
  run: (age, _l, text, shot) => {
    const v = 9;
    const px = (t: number) => 1.2 * Math.sin(t * 5);
    const x = px(age);
    const z = v * age;
    const y = 0.22 * Math.abs(Math.sin(age * 15));
    const list: Drop[] = [];
    for (let i = Math.max(0, Math.floor((age - 1.6) / 0.24)); i * 0.24 + 0.1 < age + 0.4; i++) {
      const at = i * 0.24 + 0.1;
      list.push(g((["r", "n", "b", "q"] as const)[i % 4], px(at) + (i % 2 ? 1.7 : -1.7) * (0.8 + 0.5 * rnd(i, 4)), v * at - 0.4, at, 3.4 + 1.6 * rnd(i, 5)));
    }
    const hits = list.map((q) => age - q.at);
    const view = (Math.floor(age / (shot.beat ?? 0.55)) + (shot.who === "b" ? 1 : 0)) % 4;
    const cam = [
      () => lookAt(x * 0.5 + 0.3, 0.9, z - 3.2, x, 0.7, z + 4, lens),
      () => lookAt(x * 0.3 - 0.4, 0.35, z + 3.6, x, 1.1, z - 2, lens),
      () => lookAt(x + 4.6, 0.6, z + 0.8, x, 0.9, z - 0.3, lens),
      () => lookAt(x * 0.4, 6.5, z - 3, x, 0, z + 1.2, lens),
    ][view]();
    ctx.save();
    shake(age, 8 + 50 * Math.max(0, ...hits.map((t) => (t > 0 ? clamp(1 - t / 0.25) : 0))));
    dusk(cam);
    list.forEach((q, i) => slam(cam, q.x, q.z, hits[i], q.scale / 4));
    hero(cam, pieceOf(shot.piece ?? "pawn"), x, y, z, 1.2, age);
    pieces(cam, [...list.map((q) => drop(q, age)), { type: pieceOf(shot.piece ?? "pawn"), x, y, z, color: IVORY, scale: 1.2, roll: -0.3 * Math.cos(age * 5), metal: 1 }]);
    ctx.restore();
    speed(age, "#ffc890", view === 3 ? 0.2 : 0.5);
    vignette(0.5);
    caption(text, age, 0.1, "#ffffff", -H * 0.27);
  },
  // The last rank: the giants close in, the pawn jumps, a white flash, and a white queen rises while the ring of giants is blown away.
  crown: (age, life, text) => {
    const hitAt = 0.5;
    const t = age - hitAt;
    const k = clamp(age / hitAt);
    ctx.save();
    shake(age, t > 0 ? 70 * clamp(1 - t / 0.7) : 14 * k);
    const a = 0.6 + age * (t > 0 ? 1.3 : 0.4);
    const cam = t < 0 ? lookAt(0.4, 4.2 - 2 * k, -3.2, 0, 0.6, 0, lens) : lookAt(Math.sin(a) * 3.6, 0.25, -Math.cos(a) * 3.6, 0, 1.6, 0, lens);
    dusk(cam);
    const y = t < 0 ? 1.5 * ease(k) : 0.5 + 0.7 * ease(t / (life * 0.5));
    const s = project(cam, 0, y + 0.9, 0)!;
    if (t > 0) {
      slam(cam, 0, 0, t * 0.6, 2.4);
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.translate(s.x, s.y);
      ctx.rotate(age * 0.6);
      ctx.fillStyle = "rgba(255,205,110,0.13)";
      for (let i = 0; i < 12; i++) {
        ctx.rotate(TAU / 12);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(-s.s * 0.4, -H);
        ctx.lineTo(s.s * 0.4, -H);
        ctx.fill();
      }
      ctx.restore();
    }
    const ring: P3[] = [0, 1, 2, 3, 4, 5, 6].map((i) => {
      const ang = (i / 7) * TAU + 0.4;
      const r = t < 0 ? 4.6 - 1.6 * ease(k) : 3 + 16 * t;
      return { type: (["r", "n", "b", "q", "k", "b", "n"] as const)[i], x: Math.sin(ang) * r, z: Math.cos(ang) * r, y: t > 0 ? 9 * t - 6 * t * t : 0, color: BLACK, scale: 3.6 + rnd(i, 9), roll: t > 0 ? t * (4 + 4 * rnd(i, 8)) * (i % 2 ? 1 : -1) : 0, pitch: t > 0 ? t * 3 : 0, alpha: clamp(2.2 - t * 1.6), metal: 0.9 };
    });
    hero(cam, "q", 0, y, 0, t > 0 ? 2.4 : 1.2, age);
    pieces(cam, [...ring.filter((p) => p.alpha! > 0), { type: t < 0 ? "p" : "q", x: 0, y, z: 0, color: IVORY, scale: t < 0 ? 1.2 : 2.2, yaw: age * 3, metal: 1 }]);
    ctx.restore();
    white(t > 0 ? clamp(1 - t / 0.3) : 0);
    speed(age, "#ffd58a", t > 0 ? 0.35 : 0.6);
    vignette(0.5);
    if (t > 0) caption(text, age, hitAt + 0.25, "#ffffff", -H * 0.33);
  },
  // Checkmate: the white queen shoots at the giant black king like a comet, it tips over and crashes down; the queen stands in the dust.
  mate: (age, _l, text) => {
    const hitAt = 0.45;
    const t = age - hitAt;
    const k = clamp(age / hitAt);
    const fall = clamp(t / 1) ** 2;
    const down = t - 1;
    const qx = -3 + 3.6 * ease(k);
    const qz = -1.5 + 3.3 * ease(k);
    ctx.save();
    shake(age, (t > 0 ? 50 * clamp(1 - t / 0.4) : 6) + (down > 0 ? 90 * clamp(1 - down / 0.6) : 0));
    const cam = t < 0 ? lookAt(1.5, 1.2, -5.5, 0, 1.6, 3, lens) : lookAt(-1.6 + 0.3 * t, 0.3, -2.6, 1, 1.5 - 0.5 * fall, 4, lens);
    dusk(cam);
    if (down > 0) slam(cam, 4.6, 4.5, down * 0.7, 3.4);
    for (let j = 1; j < 9 && t < 0; j++) {
      const kk = ease(Math.max(0, k - j * 0.05));
      const s = project(cam, -3 + 3.6 * kk, 1, -1.5 + 3.3 * kk);
      if (s) glow(s.x, s.y, s.s * (1.4 - j * 0.12), "rgba(255,190,80,0.6)", 1 - j / 9);
    }
    hero(cam, "q", qx, 0, qz, 1.8, age);
    pieces(cam, [
      { type: "k", x: 1.6 + 2.6 * fall, y: -2.6 * fall, z: 4.5, color: BLACK, scale: 7, roll: -1.5 * fall, metal: 0.9 },
      { type: "q", x: qx, z: qz, color: IVORY, scale: 1.8, yaw: age * 2.4, metal: 1 },
    ]);
    ctx.restore();
    white(t > 0 ? clamp(1 - t / 0.16) : 0);
    white(down > 0 ? 0.5 * clamp(1 - down / 0.2) : 0, "#ffd9a8");
    if (t < 0) speed(age, "#ffd58a", 0.6);
    vignette(0.55);
    caption(text, age, hitAt + 1.05, "#ffffff", -H * 0.3);
  },
  // The climb: the pawn leaps up the board, each leap higher; on every beat ("beat") a giant lands where it just stood, the camera cuts and the word slams in bigger.
  climb: (age, _l, text, shot) => {
    const bt = shot.beat ?? 0.44;
    const n = Math.floor(age / bt);
    const k = clamp((age / bt - n) / 0.75);
    const z = 4 * (n + ease(k));
    const y = (1.1 + 0.45 * n) * Math.sin(k * Math.PI);
    const list: Drop[] = [];
    for (let i = Math.max(0, n - 3); i <= n + 1; i++) list.push(g((["r", "n", "b", "q"] as const)[i % 4], i % 2 ? 0.9 : -0.9, 4 * i - 0.5, i * bt, 4 + 0.4 * i));
    const hit = age - n * bt;
    const cam = [
      () => lookAt(0.7, 0.4, z - 3.6, 0, y + 1, z + 2, lens),
      () => lookAt(-0.6, 0.25, z + 4.2, 0, y + 1.2, z - 2, lens),
      () => lookAt(4.4, 0.4, z + 0.6, 0, y + 0.8, z - 0.4, lens),
      () => lookAt(0.3, 0.15, z + 2.6, 0, y + 1.3, z - 1, lens),
    ][n % 4]();
    ctx.save();
    shake(age, 8 + 70 * clamp(1 - hit / 0.25));
    dusk(cam);
    list.forEach((q) => slam(cam, q.x, q.z, age - q.at, q.scale / 4));
    hero(cam, "p", 0, y, z, 1.2, age);
    pieces(cam, [...list.map((q) => drop(q, age)), { type: "p", x: 0, y, z, color: IVORY, scale: 1.2, pitch: -0.4 * Math.sin(k * Math.PI), metal: 1 }]);
    ctx.restore();
    white(0.4 * clamp(1 - hit / 0.1), "#ffd9a8");
    speed(age, "#ffc890", 0.5);
    vignette(0.5);
    ctx.save();
    ctx.translate(0, -H * 0.27);
    ctx.scale(1 + 0.14 * n, 1 + 0.14 * n);
    words(text || "Up", age, n * bt, "#ffd58a", 0);
    ctx.restore();
  },
  // The ending at dusk: the golden queen alone, the black king lying behind her, the camera rising round her ("line; small line; address").
  summit: (age, _l, text) => {
    const parts = text.split(";");
    const a = 0.5 + age * 0.35;
    const cam = lookAt(Math.sin(a) * 4.4, 0.4 + 0.25 * age, -Math.cos(a) * 4.4, 0, 1.5, 0, lens);
    dusk(cam);
    hero(cam, "q", 0, 0, 0, 2.2, age);
    pieces(cam, [
      { type: "k", x: 2.8, y: 0.6, z: 3.4, color: BLACK, scale: 4.5, roll: -1.5, metal: 0.9 },
      { type: "q", x: 0, z: 0, color: IVORY, scale: 2.2, yaw: age * 1.2, metal: 1 },
    ]);
    vignette(0.55);
    words(parts.slice(0, 2).join(";"), age, -1, "#ffd58a", -H * 0.3);
    words(parts[2] ?? "", age, 0.9, "#ffd58a", H * 0.22);
  },
  // Hook: a dark piece comes down like a comet on the white queen; on the hit the picture cuts wide and everything is thrown ("line; small line").
  smash: (age, _l, text, shot) => {
    bg();
    const t = age - 0.5;
    const q = clamp(age / 0.5) ** 2;
    // Hard cut on the hit: from close under the victim to a wide view of the wreck.
    const cam = t < 0 ? lookAt(-1.1, 0.3, -2.5, 0.15, 1, 0, lens) : lookAt(1.3 + t * 0.4, 1.5, -3.5, 0, 0.9, 0.4, lens);
    ctx.save();
    shake(age, t < 0 ? 12 : 90 * clamp(1 - t / 0.7));
    floor(cam, ...SLATE);
    const at = (k: number): [number, number, number] => [2.2 * (1 - k), 5.5 * (1 - k), 1.4 * (1 - k)];
    for (let j = 0; j < 9 && t < 0; j++) {
      const s = project(cam, ...at(Math.max(0, q - j * 0.03)));
      if (s) glow(s.x, s.y - s.s * 0.5, s.s * (1.5 - j * 0.12), "rgba(255,60,40,0.6)", 1 - j / 9);
    }
    const fly = (i: number, far: number) => (t < 0 ? { x: 0 } : { y: (3 + 3 * rnd(i, 4)) * t - 4 * t * t, roll: t * (6 + 5 * rnd(i, 5)), pitch: t * 5, alpha: clamp(2.2 - t * 1.4), x: far * t });
    const ring: P3[] = Array.from({ length: 7 }, (_, i): P3 => {
      const a = (i / 7) * TAU + 0.4;
      const f = fly(i, Math.cos(a) * 4);
      return { type: ALL[2 + (i % 4)], color: IVORY, z: Math.sin(a) * 1.7 + 1.2 + Math.max(0, t) * 2, ...f, x: Math.cos(a) * 1.9 + f.x };
    });
    const [ax, ay, az] = at(q);
    const as = project(cam, ax, ay + 0.6, az);
    if (as) glow(as.x, as.y, as.s * 1.6, "rgba(255,50,35,0.55)");
    pieces(cam, [
      ...ring,
      { type: pieceOf(shot.piece ?? "queen"), z: Math.max(0, t) * 1.5, color: IVORY, scale: 1.3, metal: 1, ...fly(9, -2.6) },
      { type: "n", x: ax, y: ay, z: az, color: BLACK, scale: 1.3, metal: 1, roll: (1 - q) * 3, yaw: 0.6 },
    ]);
    const hit = project(cam, 0, 0.4, 0);
    if (t > 0 && hit) {
      glow(hit.x, hit.y, hit.s * (1.5 + 10 * t), "rgba(255,80,50,0.9)", 1 - t / 1.1);
      ctx.fillStyle = "#ffd9c8";
      for (let i = 0; i < 70; i++) {
        const a = rnd(i, 11) * TAU;
        const r = hit.s * t * (2 + 8 * rnd(i, 12));
        ctx.globalAlpha = clamp(1.4 - t * (0.7 + rnd(i, 13)));
        ctx.fillRect(hit.x + Math.cos(a) * r, hit.y + Math.sin(a) * r * 0.7 + 260 * t * t, 10, 10);
      }
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    if (t < 0) speed(age, "#ff6a55", 0.6);
    white(clamp(1 - t / 0.2) * (t > 0 ? 1 : 0));
    white(0.14 * clamp(t * 4) * (0.6 + 0.4 * Math.sin(age * 14)), "#ff2010");
    vignette(0.65);
    words(text, age, -1, "#ff5a4d", -H * 0.3);
  },
  // Time stands still a moment before the capture: the camera races round the hanging piece, the threat glows on the board, then a cut to straight above.
  freeze: (age, life, text, shot) => {
    bg();
    const cut = life * 0.62;
    const a = -1 + age * 1.7;
    const cam = age > cut ? lookAt(0.6, 6.4 - (age - cut) * 1.2, -1.6, 0.6, 0, 0.5, lens) : lookAt(Math.sin(a) * 3 + 0.4, 0.7, -Math.cos(a) * 3, 0.4, 1.2, 0.2, lens);
    floor(cam, ...SLATE);
    const pulse = 0.55 + 0.45 * Math.sin(age * 16);
    square(cam, 0, 0, "#ff2a1e", 0.35 + 0.4 * pulse);
    line3(cam, [2.2, 0, 1.4], [0, 0, 0], "#ff2a1e", 10, clamp(age / 0.5));
    const hang = project(cam, 0.62, 2.1, 0.4);
    if (hang) glow(hang.x, hang.y, hang.s * 1.7, "rgba(255,50,35,0.5)");
    pieces(cam, [
      ...Array.from({ length: 7 }, (_, i): P3 => ({ type: ALL[2 + (i % 4)], x: Math.cos(i * 0.9 + 0.4) * 1.9, z: Math.sin(i * 0.9 + 0.4) * 1.7 + 1.2, color: IVORY })),
      { type: pieceOf(shot.piece ?? "queen"), x: 0, z: 0, color: IVORY, scale: 1.3, metal: 1 },
      ...[0.5, 0.36, 0.22].map((k, j): P3 => ({ type: "n", x: 2.2 * k, y: 5.5 * k, z: 1.4 * k, color: BLACK, scale: 1.3, roll: k * 3, yaw: 0.6, alpha: 0.18 + 0.1 * j })),
      { type: "n", x: 0.62, y: 1.55, z: 0.4, color: BLACK, scale: 1.3, metal: 1, roll: 0.85, yaw: 0.6 },
    ]);
    // Dust hanging in the air: nothing moves but the camera.
    ctx.fillStyle = "#cfe0ff";
    for (let i = 0; i < 70; i++) {
      const s = project(cam, (rnd(i, 1) - 0.5) * 7, rnd(i, 2) * 4, (rnd(i, 3) - 0.4) * 6);
      if (!s) continue;
      ctx.globalAlpha = 0.25 + 0.6 * rnd(i, 4);
      ctx.fillRect(s.x, s.y, s.s * 0.03, s.s * 0.03);
    }
    ctx.globalAlpha = 1;
    white(0.1, "#3d6bff");
    white(clamp(1 - Math.abs(age - cut) / 0.07) * 0.6);
    vignette(0.7);
    words(text, age, 0.1, "#8fb4ff", -H * 0.3);
  },
  // The engine reads the game: a lime light sweeps over the board, blunders light up red with "??", the best move draws itself, then a cut close to the first blunder.
  scan: (age, life, text) => {
    bg();
    const cut = life * 0.66;
    const bad: [number, number][] = [[-1.5, 2.5], [1.5, 4.5], [-0.5, 6.5]];
    const cam = age > cut ? lookAt(bad[0][0] + 1.7, 0.9, bad[0][1] - 2.4 + (age - cut) * 0.3, bad[0][0], 1.2, bad[0][1], lens) : lookAt(Math.sin(age * 0.5) * 0.8, 4.4, -3.4 + age * 0.4, 0, 0, 3.4, lens);
    const zs = -0.5 + 9.5 * clamp(age / (cut * 0.8));
    floor(cam, ...SLATE);
    const found = bad.filter(([, z]) => zs > z);
    for (const [x, z] of found) square(cam, x - 0.5, z - 0.5, "#ff2a1e", 0.5 + 0.3 * Math.sin(age * 12));
    if (zs > 8) line3(cam, [2.5, 0, 1.5], [0.5, 0, 3.5], LIME, 12, clamp((age - cut * 0.8) / 0.25));
    const hot = (x: number, z: number) => found.some(([bx, bz]) => bx === x && bz === z);
    const list: P3[] = [...bad, ...Array.from({ length: 13 }, (_, i): [number, number] => [Math.floor(rnd(i, 21) * 8) - 3.5, Math.floor(rnd(i, 22) * 8) + 0.5])].map(([x, z], i) => ({
      type: i < 3 ? (["q", "r", "n"] as const)[i] : ALL[i % 6],
      x,
      z,
      color: hot(x, z) ? [1, 0.3, 0.22] : i % 2 ? IVORY : BLACK,
      metal: 1,
    }));
    pieces(cam, list.concat({ type: "b", x: 2.5, z: 1.5, color: IVORY, metal: 1 }));
    // The light sheet, standing on the board at the sweep line.
    const sheet = [project(cam, -4.5, 0, zs), project(cam, 4.5, 0, zs), project(cam, 4.5, 2.4, zs), project(cam, -4.5, 2.4, zs)];
    if (zs < 9 && sheet.every((p) => p)) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const g = ctx.createLinearGradient(0, sheet[0]!.y, 0, sheet[3]!.y);
      g.addColorStop(0, rgba(LIME, 0.75));
      g.addColorStop(1, rgba(LIME, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      for (const p of sheet) ctx.lineTo(p!.x, p!.y);
      ctx.fill();
      ctx.restore();
      line3(cam, [-4.5, 0, zs], [4.5, 0, zs], LIME, 8, 1);
    }
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const [x, z] of found) {
      const s = project(cam, x, 1.5, z);
      if (!s) continue;
      ctx.font = `900 ${s.s * 0.6}px "Geist", "Segoe UI", sans-serif`;
      glow(s.x, s.y, s.s * 0.8, "rgba(255,40,30,0.7)");
      ctx.fillStyle = "#fff";
      ctx.fillText("??", s.x, s.y);
    }
    white(clamp(1 - Math.abs(age - cut) / 0.07) * 0.6, LIME);
    vignette(0.6);
    words(text, age, 0.1, LIME, -H * 0.36);
  },
  // The ending: a pawn races up the board, the camera chasing it; with a flash it rises as a white piece in rays of light, the text ("line; address") under it.
  ascend: (age, life, text, shot) => {
    bg();
    const turn = Math.min(1.3, life * 0.35);
    const t = age - turn;
    if (t < 0) {
      const z = age * 10;
      const cam = lookAt(0.7, 0.55, z - 2.3, 0, 0.5, z + 1.5, lens);
      const hy = -Math.tan(cam.pitch) * cam.f;
      glow(0, hy, W * (0.3 + (0.9 * age) / turn), rgba(LIME, 0.8));
      floor(cam, ...SLATE);
      const z0 = Math.floor(z / 2) * 2;
      pieces(cam, [
        ...Array.from({ length: 10 }, (_, i): P3 => ({ type: ALL[(z0 / 2 + i) % 5], x: i % 2 ? 1.6 : -1.6, z: z0 + i * 2 - 2, color: BLACK, scale: 1.2 })),
        { type: "p", x: 0, y: Math.abs(Math.sin(age * 16)) * 0.14, z, color: IVORY, metal: 1 },
      ]);
      speed(age, LIME, 0.5);
    } else {
      const cam = lookAt(Math.sin(t * 0.9) * 3, 0.35, -Math.cos(t * 0.9) * 3, 0, 1.25, 0, lens);
      floor(cam, ...SLATE);
      const y = 0.8 * ease(t / 0.9);
      const s = project(cam, 0, y + 0.9, 0)!;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.translate(s.x, s.y);
      ctx.rotate(t * 0.4);
      ctx.fillStyle = rgba(LIME, 0.09);
      for (let i = 0; i < 12; i++) {
        ctx.rotate(TAU / 12);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(-s.s * 0.3, -H);
        ctx.lineTo(s.s * 0.3, -H);
        ctx.fill();
      }
      ctx.restore();
      glow(s.x, s.y, s.s * 3, "rgba(255,200,90,0.6)");
      pieces(cam, [{ type: pieceOf(shot.piece ?? "queen"), x: 0, y, z: 0, color: sidesOf(shot)[0], scale: 1.8, yaw: t * 1.5, metal: 1 }]);
      ctx.fillStyle = LIME;
      for (let i = 0; i < 40; i++) {
        const u = (rnd(i, 1) + t * (0.1 + 0.2 * rnd(i, 2))) % 1;
        ctx.globalAlpha = (1 - u) * 0.8;
        ctx.fillRect((rnd(i, 3) - 0.5) * W, H * (0.45 - u), 7, 7);
      }
      ctx.globalAlpha = 1;
      white(1 - t / 0.25);
    }
    vignette(0.6);
    words(text, age, turn + 0.2, LIME, H * 0.2);
  },
  // Hook: a row of pieces topples like dominoes toward the king, the camera racing along; the king falls last ("line; small line").
  domino: (age, _l, text) => {
    bg();
    const n = 11;
    const front = (age + 0.3) / 0.13;
    const fx = Math.min(n + 0.5, front) * 0.95;
    const down = age - (n * 0.13 - 0.3) - 0.45;
    ctx.save();
    shake(age, 8 + 80 * clamp(down * 20) * clamp(1 - down / 0.6));
    const cam = lookAt(fx - 1.1, 0.55, -2.7, fx + 0.3, 0.85, 0, lens);
    floor(cam, ...SLATE);
    pieces(
      cam,
      Array.from({ length: n + 1 }, (_, i): P3 => {
        const king = i === n;
        const scale = king ? 2 : 1.15;
        const type = king ? "k" : ALL[1 + (i % 5)];
        const half = (piece(type).tall * scale) / 2;
        const roll = 1.45 * clamp((front - i) / (king ? 3.4 : 1.7)) ** 2;
        return { type, scale, x: i * 0.95 + (king ? 0.5 : 0) + half * Math.sin(roll) * 0.9, y: -(half - 0.2) * (1 - Math.cos(roll)), z: 0, roll: -roll, color: king || i % 2 ? IVORY : BLACK, metal: 1, yaw: 0.5 };
      }),
    );
    ctx.restore();
    speed(age, "#ffffff", down < 0 ? 0.35 : 0);
    white(clamp(1 - down / 0.2) * (down > 0 ? 0.9 : 0));
    white(0.12 * clamp(down * 4), "#ff2010");
    vignette(0.65);
    words(text, age, -1, "#ff5a4d", -H * 0.3);
  },
  // A storm of pieces spirals up round one piece standing still in a red light, seen from the ground ("line; small line").
  vortex: (age, _l, text, shot) => {
    bg();
    const cam = lookAt(Math.sin(age * 0.9) * 1.4, 0.3, -3.9 + age * 0.25, 0, 2.3, 0, lens);
    const hy = -Math.tan(cam.pitch) * cam.f;
    glow(0, hy - H * 0.3, W * 0.9, "rgba(255,50,40,0.35)");
    floor(cam, ...SLATE);
    square(cam, -0.5, -0.5, "#ff2a1e", 0.5 + 0.3 * Math.sin(age * 12));
    pieces(cam, [
      { type: pieceOf(shot.piece ?? "king"), x: 0, z: 0, color: IVORY, scale: 1.5, metal: 1 },
      ...Array.from({ length: 36 }, (_, i): P3 => {
        const u = (rnd(i, 2) + age * 0.3) % 1;
        const a = i * 2.4 + age * (2.4 + 1.6 * rnd(i, 1));
        const r = 1.5 + 2.8 * u;
        return { type: ALL[i % 6], x: Math.cos(a) * r, y: 0.1 + 6.5 * u, z: Math.sin(a) * r, roll: age * 5 + i, pitch: age * 3 + i, color: i % 2 ? IVORY : BLACK, scale: 0.7 + 0.6 * rnd(i, 5), alpha: clamp(u * 8) * clamp((1 - u) * 5) };
      }),
    ]);
    speed(age, "#ff6a55", 0.3);
    vignette(0.7);
    words(text, age, 0.1, "#ff5a4d", -H * 0.3);
  },
  // The whole set, white in front and black behind; with `piece` only that one, close, a white and a black one turning ("line; small line").
  lineup: (age, _l, text, shot) => {
    bg();
    const one = shot.piece ? pieceOf(shot.piece) : null;
    const cam = one ? lookAt(0, 1.1, -2.9, 0, 0.75, 0, lens) : lookAt(Math.sin(age * 0.5) * 2.2, 1.5, -5.2, 0, 0.55, 0.4, lens);
    floor(cam, BOARD[0], BOARD[1]);
    pieces(cam, one
      ? [{ type: one, x: -0.55, z: 0, color: IVORY, scale: 1.5, yaw: age }, { type: one, x: 0.55, z: 0, color: BLACK, scale: 1.5, yaw: age + 2 }]
      : (["r", "n", "b", "q", "k", "p"] as const).flatMap((type, i) => [
          { type, x: (i - 2.5) * 1.05, z: 0, color: IVORY, scale: 1.25, yaw: Math.PI + 0.5 },
          { type, x: (i - 2.5) * 1.05, z: 2.2, color: BLACK, scale: 1.25, yaw: 0.5 },
        ]));
    vignette(0.4);
    if (text) words(text, age, -1, LIME, -H * 0.3);
  },
  // The fork: a white knight drops between the black king and queen, cut to above with a line to each, then cut close as it takes the queen ("line; small line").
  fork: (age, life, text) => {
    bg();
    const land = 0.35;
    const t = age - land;
    const take = Math.max(1.2, life * 0.55);
    const j = clamp((age - take) / 0.28);
    const gone = age - take - 0.28;
    const fall = clamp(age / land) ** 2;
    const cam = t < 0 ? lookAt(-0.7, 0.35, -2.2, 0.8, 0.9, 1.5, lens) : age < take ? lookAt(1 + 0.2 * t, 5.4, -2.4, 1, 0, 1.7, lens) : lookAt(4.6, 0.6, -0.9, 2.3, 0.8, 1.4, lens);
    ctx.save();
    shake(age, t > 0 ? 70 * clamp(1 - t / 0.4) + (gone > 0 ? 80 * clamp(1 - gone / 0.4) : 0) : 8);
    floor(cam, ...SLATE);
    if (t > 0) {
      const pulse = 0.45 + 0.25 * Math.sin(age * 12);
      square(cam, -1, 2, "#ff3b2e", pulse);
      square(cam, 2, 1, "#ff3b2e", pulse);
      slam(cam, 0.5, 0.5, t, 1.2);
      if (age < take) {
        line3(cam, [0.5, 0.1, 0.5], [-0.5, 0.1, 2.5], LIME, 16, clamp(t / 0.3));
        line3(cam, [0.5, 0.1, 0.5], [2.5, 0.1, 1.5], LIME, 16, clamp((t - 0.15) / 0.3));
      }
      if (gone > 0) slam(cam, 2.5, 1.5, gone, 1.4);
    }
    const kx = 0.5 + 2 * ease(j);
    const kz = 0.5 + ease(j);
    hero(cam, "n", kx, 0, kz, 1.25, age);
    pieces(cam, [
      { type: "k", x: -0.5, z: 2.5, color: BLACK, scale: 1.25 },
      { type: "q", x: 2.5 + Math.max(0, gone) * 5, y: gone > 0 ? 5 * gone - 5 * gone * gone : 0, z: 1.5 + Math.max(0, gone) * 2, color: BLACK, scale: 1.25, roll: Math.max(0, gone) * -7, alpha: clamp(2 - gone * 2) },
      { type: "r", x: 1.5, z: 3.5, color: BLACK, scale: 1.25 },
      { type: "b", x: 3.5, z: 2.5, color: BLACK, scale: 1.25 },
      { type: "p", x: -1.5, z: 1.5, color: BLACK, scale: 1.25 },
      { type: "p", x: 0.5, z: 2.5, color: BLACK, scale: 1.25 },
      { type: "n", x: kx, y: 3.4 * (1 - fall) + Math.sin(j * Math.PI) * 1.2, z: kz, color: IVORY, scale: 1.25, yaw: Math.PI - 0.5, metal: 1 },
    ]);
    ctx.restore();
    white(t > 0 ? clamp(1 - t / 0.18) : 0);
    white(gone > 0 ? clamp(1 - gone / 0.18) : 0);
    if (t < 0) speed(age, LIME, 0.6);
    vignette(0.6);
    words(text, age, -1, LIME, -H * 0.3);
  },
};

// ---------------------------------------------------------------- the library: big shots that fit any story
// Every one takes text ("line; small line", on screen from the first frame), `look` (the world), `who` ("b" swaps white and
// black), `piece`, and where it has a second piece or a crowd, `hero` and `count`.

export interface Look {
  sky: [string, string, string] | null;
  floor: [string, string];
  /** The light on the horizon. */
  sun: string;
  /** Colour of the small text line and of the light effects. */
  accent: string;
  /** A painted world behind the board in place of the plain sky (takes the horizon's height on the picture). */
  back?: (cam: Cam, hy: number) => void;
  /** Painted over the finished shot: snow, leaves at the edges. */
  front?: () => void;
  /** The ground beyond the squares; "none" leaves the board floating as a 16 x 16 plate. */
  ground?: string;
  /** Glowing grid lines on the ground, in this colour. */
  grid?: string;
}

// ---------------------------------------------------------------- painted worlds: space, Christmas, jungle
/** Seconds into the video, for what moves in a world on its own (snow, stars, leaves). */
let clock = 0;
/** The staged world's foreground, waiting to be painted under the shot's text. */
let front: (() => void) | undefined;
/** Keeps a backdrop thing inside a strip 1.8 pictures wide, so it comes back in as the camera turns. */
const wrap = (x: number) => ((((x + W * 0.9) % (W * 1.8)) + W * 1.8) % (W * 1.8)) - W * 0.9;
function stars(n: number, px: number, top: number, bottom: number) {
  ctx.fillStyle = "#ffffff";
  for (let i = 0; i < n; i++) {
    const r = 1.5 + 3.5 * rnd(i, 52) ** 3;
    ctx.globalAlpha = 0.45 + 0.55 * Math.abs(Math.sin(clock * (1 + 2 * rnd(i, 54)) + i));
    ctx.beginPath();
    ctx.arc(wrap((rnd(i, 51) - 0.5) * W * 1.8 + px * (0.15 + 0.25 * rnd(i, 53))), top + (bottom - top) * rnd(i, 55), r, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}
function leaf(x: number, y: number, len: number, ang: number, wide: number, col: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(len * 0.45, -wide, len, 0);
  ctx.quadraticCurveTo(len * 0.45, wide, 0, 0);
  ctx.fill();
  ctx.restore();
}
/** A palm frond: a bent stem with leaves on both sides. */
function frond(x: number, y: number, len: number, ang: number, col: string, sway = 0) {
  for (let i = 1; i <= 9; i++) {
    const k = i / 9;
    const a = ang + sway * k + 0.5 * k * k * Math.sign(Math.cos(ang) || 1);
    const sx = x + Math.cos(a) * len * k;
    const sy = y + Math.sin(a) * len * k;
    for (const sd of [-1, 1]) leaf(sx, sy, len * 0.42 * (1.15 - k * 0.6), a + sd * (1.05 - 0.3 * k), len * 0.07, col);
  }
  leaf(x, y, len * 1.05, ang + sway * 0.6, len * 0.035, col);
}
function fir(x: number, base: number, tall: number, seed: number) {
  for (let t = 0; t < 4; t++) {
    const y0 = base - tall * (0.12 + 0.2 * t);
    const w = tall * (0.3 - 0.06 * t);
    const h = tall * 0.34;
    for (const [col, k] of [["#0b3324", 1], ["#eef4fb", 0.55]] as const) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(x, y0 - h);
      ctx.lineTo(x - w * k, y0 - h * (1 - k));
      ctx.lineTo(x + w * k, y0 - h * (1 - k));
      ctx.fill();
    }
    for (let i = 0; i < 5; i++) {
      const u = (i + 0.5) / 5;
      const on = 0.35 + 0.65 * Math.abs(Math.sin(clock * 3 + seed * 7 + t * 3 + i * 1.7));
      glow(x - w * 0.8 + w * 1.6 * u, y0 - h * 0.08 - Math.sin(u * Math.PI) * h * 0.1, tall * 0.035, ["#ff3b3b", "#ffd76a", "#5ad1ff", "#7dff7a"][(i + t + seed) % 4], on);
    }
  }
  ctx.fillStyle = "#2a1a10";
  ctx.fillRect(x - tall * 0.03, base - tall * 0.13, tall * 0.06, tall * 0.13);
}
const WORLDS: Record<string, Look> = {
  // A night stadium: three tiers of crowd with camera flashes, a roof edge and floodlight masts with light cones; the board is mowed grass.
  stadium: {
    sky: null, floor: ["#2f9a4a", "#1d6e33"], sun: "rgba(255,255,255,0.3)", accent: "#ffe27a", ground: "#0c3a1b",
    back: (cam, hy) => {
      const px = -cam.yaw * 900;
      const g = ctx.createLinearGradient(0, hy - H, 0, hy);
      g.addColorStop(0, "#01030a");
      g.addColorStop(1, "#0d1c3d");
      ctx.fillStyle = g;
      ctx.fillRect(-W, -H, W * 2, H * 2);
      for (let t = 2; t >= 0; t--) {
        const tier = ctx.createLinearGradient(0, hy - t * 190 - 185, 0, hy - t * 190);
        tier.addColorStop(0, "#1c2540");
        tier.addColorStop(1, "#0a0e1a");
        ctx.fillStyle = tier;
        ctx.fillRect(-W, hy - t * 190 - 185, W * 2, 185);
      }
      for (let i = 0; i < 900; i++) {
        ctx.fillStyle = ["#e8ecf5", "#c6ff3d", "#ff5a4d", "#5ab4ff", "#ffe27a", "#8a93a8"][i % 6];
        ctx.fillRect(wrap(rnd(i, 71) * W * 1.8 + px * 0.6), hy - 14 - rnd(i, 72) * 545 - 5 * Math.abs(Math.sin(clock * 7 + i)), 9, 9);
      }
      const f = Math.floor(clock * 12);
      for (let i = 0; i < 7; i++) glow(wrap(rnd(i, f + 81) * W * 1.8), hy - 20 - rnd(i, f + 82) * 540, 25 + 45 * rnd(i, f + 83), "rgba(255,255,255,0.9)");
      ctx.fillStyle = "#05070d";
      ctx.fillRect(-W, hy - 640, W * 2, 70);
      ctx.fillStyle = "rgba(255,255,255,0.55)";
      ctx.fillRect(-W, hy - 574, W * 2, 5);
      for (const mx of [-760, -260, 260, 760]) {
        const x = wrap(mx + px * 0.6);
        const y = hy - 760;
        ctx.fillStyle = "#05070d";
        ctx.fillRect(x - 9, y, 18, 130);
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.fillStyle = "rgba(255,255,235,0.06)";
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - 330 - mx * 0.25, hy + 260);
        ctx.lineTo(x + 330 - mx * 0.25, hy + 260);
        ctx.fill();
        ctx.restore();
        for (let i = 0; i < 12; i++) glow(x - 60 + (i % 4) * 40, y - 30 + Math.floor(i / 4) * 30, 22, "rgba(255,255,240,1)");
        glow(x, y, 300, "rgba(255,255,230,0.5)");
      }
    },
  },
  // Deep space: a nebula, turning stars, a ringed planet and a moon; the board is a plate floating in it.
  space: {
    sky: null, floor: ["#dfe8ff", "#1a1f44"], sun: "rgba(120,150,255,0.25)", accent: "#8fd0ff", ground: "none",
    back: (cam, hy) => {
      const px = -cam.yaw * 900;
      const g = ctx.createLinearGradient(0, -H / 2, 0, H / 2);
      g.addColorStop(0, "#02030d");
      g.addColorStop(1, "#0b0624");
      ctx.fillStyle = g;
      ctx.fillRect(-W, -H, W * 2, H * 2);
      glow(wrap(-220 + px * 0.3), hy - 900, 800, "rgba(120,60,255,0.4)");
      glow(wrap(380 + px * 0.3), hy - 250, 650, "rgba(40,140,255,0.3)");
      glow(wrap(-420 + px * 0.3), hy + 500, 600, "rgba(255,70,160,0.2)");
      stars(280, px, -H / 2, H / 2);
      const x = wrap(250 + px * 0.5);
      const y = hy - 620;
      const ring = (from: number, to: number) => {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(-0.35);
        ctx.strokeStyle = "rgba(255,225,190,0.75)";
        for (const [r, w] of [[520, 34], [600, 14]]) {
          ctx.lineWidth = w;
          ctx.beginPath();
          ctx.ellipse(0, 0, r, r * 0.2, 0, from, to);
          ctx.stroke();
        }
        ctx.restore();
      };
      ring(Math.PI, TAU);
      const ball = ctx.createRadialGradient(x - 120, y - 130, 30, x, y, 330);
      ball.addColorStop(0, "#ffd9a0");
      ball.addColorStop(0.45, "#d9683f");
      ball.addColorStop(1, "#1a0a22");
      ctx.fillStyle = ball;
      ctx.beginPath();
      ctx.arc(x, y, 330, 0, TAU);
      ctx.fill();
      ring(0, Math.PI);
      const mx = wrap(-340 + px * 0.4);
      const moon = ctx.createRadialGradient(mx - 25, hy - 1130, 5, mx, hy - 1100, 75);
      moon.addColorStop(0, "#f2f4ff");
      moon.addColorStop(1, "#3a3f66");
      ctx.fillStyle = moon;
      ctx.beginPath();
      ctx.arc(mx, hy - 1100, 75, 0, TAU);
      ctx.fill();
      // A shooting star every 2.4 s.
      const u = (clock % 2.4) / 0.5;
      if (u < 1) {
        const n = Math.floor(clock / 2.4);
        const sx = (rnd(n, 61) - 0.5) * W + u * 500;
        const sy = -H * 0.4 + rnd(n, 62) * H * 0.3 + u * 260;
        ctx.strokeStyle = `rgba(255,255,255,${1 - u})`;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx - 170, sy - 88);
        ctx.stroke();
      }
    },
  },
  // Christmas night: a big moon, snowy hills, firs with blinking lights, a red and white board in the snow, snow falling in front.
  xmas: {
    sky: null, floor: ["#f6f9fd", "#b01f2c"], sun: "rgba(255,225,170,0.55)", accent: "#ffd76a", ground: "#c9d8ee",
    back: (cam, hy) => {
      const px = -cam.yaw * 900;
      const g = ctx.createLinearGradient(0, hy - H, 0, hy);
      g.addColorStop(0, "#030820");
      g.addColorStop(0.6, "#0f2d68");
      g.addColorStop(1, "#6f93cf");
      ctx.fillStyle = g;
      ctx.fillRect(-W, -H, W * 2, H * 2);
      stars(130, px, hy - H, hy - 200);
      const mx = wrap(-250 + px * 0.25);
      glow(mx, hy - 1050, 420, "rgba(255,245,210,0.55)");
      ctx.fillStyle = "#fdf6dc";
      ctx.beginPath();
      ctx.arc(mx, hy - 1050, 120, 0, TAU);
      ctx.fill();
      for (const [col, h, par, f] of [["#7f9fd0", 300, 0.3, 0.004], ["#dbe7f7", 170, 0.55, 0.007]] as const) {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(-W, hy + 4);
        for (let x = -W; x <= W; x += 40) ctx.lineTo(x, hy - h * (0.55 + 0.45 * Math.sin((x - px * par) * f) * Math.cos((x - px * par) * f * 0.37 + 1)));
        ctx.lineTo(W, hy + 4);
        ctx.fill();
      }
      Array.from({ length: 9 }, (_, i) => ({ i, x: wrap((i - 4) * 235 + 60 * rnd(i, 71) + px * 0.8), tall: 300 + 420 * rnd(i, 72) }))
        .sort((a, b) => a.tall - b.tall)
        .forEach((t) => fir(t.x, hy + 6, t.tall, t.i));
    },
    front: () => {
      ctx.fillStyle = "#ffffff";
      for (let i = 0; i < 150; i++) {
        const near = rnd(i, 81);
        const y = ((rnd(i, 82) + clock * (0.08 + 0.2 * near)) % 1) * H - H / 2;
        ctx.globalAlpha = 0.35 + 0.6 * near;
        ctx.beginPath();
        ctx.arc((rnd(i, 83) - 0.5) * W * 1.1 + Math.sin(clock * 1.3 + i) * 30 * near, y, 2.5 + 8 * near * near, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    },
  },
  // Jungle: light falling through mist, trunks, bushes, a hanging canopy with vines, fireflies; mossy squares, big leaves at the picture's edge.
  jungle: {
    sky: null, floor: ["#8fbf55", "#1d4a22"], sun: "rgba(235,255,170,0.75)", accent: "#ffe27a", ground: "#0b2412",
    back: (cam, hy) => {
      const px = -cam.yaw * 900;
      const g = ctx.createLinearGradient(0, hy - H, 0, hy);
      g.addColorStop(0, "#04160d");
      g.addColorStop(0.55, "#17613a");
      g.addColorStop(1, "#d6f09a");
      ctx.fillStyle = g;
      ctx.fillRect(-W, -H, W * 2, H * 2);
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.fillStyle = "rgba(255,245,170,0.07)";
      for (let i = 0; i < 7; i++) {
        const a = 0.9 + i * 0.22 + 0.04 * Math.sin(clock * 0.6 + i);
        ctx.beginPath();
        ctx.moveTo(-260, hy - H);
        ctx.lineTo(-260 + Math.cos(a) * H * 2 - 90, hy - H + Math.sin(a) * H * 2);
        ctx.lineTo(-260 + Math.cos(a) * H * 2 + 90, hy - H + Math.sin(a) * H * 2);
        ctx.fill();
      }
      ctx.restore();
      for (let i = 0; i < 11; i++) {
        const far = rnd(i, 91);
        const x = wrap((i - 5) * 190 + 80 * rnd(i, 92) + px * (0.35 + 0.3 * (1 - far)));
        const w = 40 + 90 * (1 - far);
        ctx.fillStyle = far > 0.5 ? "#1f5a36" : "#0a2616";
        ctx.fillRect(x - w / 2, hy - H, w, H + 6);
        ctx.strokeStyle = far > 0.5 ? "#2c7044" : "#113a22";
        ctx.lineWidth = 9;
        ctx.beginPath();
        ctx.moveTo(x + w * 0.2, hy - H);
        ctx.quadraticCurveTo(x - w * 0.9, hy - 600 - 300 * rnd(i, 93), x + w * 0.4, hy - 200);
        ctx.stroke();
      }
      for (let i = 0; i < 26; i++) {
        const x = wrap((i - 13) * 85 + px * 0.75);
        const r = 110 + 150 * rnd(i, 94);
        for (let k = 0; k < 5; k++) leaf(x, hy + 8, r, -Math.PI / 2 + (k - 2) * 0.5 + 0.05 * Math.sin(clock * 1.5 + i + k), r * 0.2, i % 2 ? "#0f4a25" : "#17662f");
      }
      for (let i = 0; i < 9; i++) {
        const x = wrap((i - 4) * 240 + px * 0.9);
        const sway = 0.08 * Math.sin(clock * 1.1 + i);
        frond(x, hy - H * 0.98 + 380 * rnd(i, 95), 420 + 260 * rnd(i, 96), Math.PI / 2 + (rnd(i, 97) - 0.5) * 1.6, i % 2 ? "#08301a" : "#0d4222", sway);
        const len = 500 + 700 * rnd(i, 98);
        ctx.strokeStyle = "#0a2f18";
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.moveTo(x + 120, hy - H);
        ctx.quadraticCurveTo(x + 120 + 160 * sway * 6, hy - H + len * 0.6, x + 60 + 260 * sway * 6, hy - H + len);
        ctx.stroke();
      }
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < 34; i++) glow(wrap((rnd(i, 101) - 0.5) * W * 1.8 + px * 0.6 + 40 * Math.sin(clock * 0.7 + i)), hy - 60 - 800 * rnd(i, 102) + 30 * Math.cos(clock * 0.9 + i * 2), 16, "#e8ff8a", 0.3 + 0.7 * Math.abs(Math.sin(clock * 2 + i)));
      ctx.restore();
    },
    front: () => {
      const sway = 0.06 * Math.sin(clock * 1.2);
      frond(-W * 0.62, H * 0.52, 640, -0.75, "#031409", sway);
      frond(W * 0.62, H * 0.52, 640, Math.PI + 0.75, "#031409", -sway);
      frond(-W * 0.6, H * 0.3, 420, -0.25, "#062412", sway);
      frond(W * 0.6, H * 0.33, 440, Math.PI + 0.25, "#062412", -sway);
      frond(-W * 0.62, -H * 0.5, 330, 0.45, "#031409", sway);
      frond(W * 0.62, -H * 0.5, 330, Math.PI - 0.45, "#031409", -sway);
    },
  },
  // Retro neon, the 80s: a striped sun between neon mountains under a purple sky, the board a glowing grid without end.
  retro: {
    sky: ["#07021a", "#3a0a5e", "#ff3d9a"], floor: ["#2b0f55", "#12052b"], sun: "rgba(255,80,170,0.55)", accent: "#ff4fd8", ground: "#07021a", grid: "#3df2ff",
    back: (cam, hy) => {
      const px = -cam.yaw * 900;
      stars(120, px, hy - H, hy - 420);
      const sx = wrap(px * 0.3);
      retroSun(sx, hy - 250, 380);
      for (const [fill, edge, h, par] of [["#1a0640", "#b14bff", 330, 0.45], ["#0d0326", "#3df2ff", 200, 0.7]] as const) {
        ctx.fillStyle = fill;
        ctx.strokeStyle = edge;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(-W, hy + 4);
        for (let x = -W; x <= W; x += 45) {
          const u = x - px * par;
          // Shortcut: a valley round the sun keeps it in sight.
          ctx.lineTo(x, hy - h * clamp(Math.abs(x - sx) / 420 - 0.35) * (0.25 + 0.75 * Math.abs(Math.sin(u * 0.011) + 0.5 * Math.sin(u * 0.027 + 1)) / 1.5));
        }
        ctx.lineTo(W, hy + 4);
        ctx.fill();
        ctx.stroke();
      }
    },
  },
  // Deep sea: light falling from the surface far above, drifting specks, swaying kelp on the seabed, a teal board on dark sand, bubbles rising in front.
  deep: {
    sky: null, floor: ["#8fe3d6", "#0b3f5c"], sun: "rgba(90,200,255,0.3)", accent: "#7ff0ff", ground: "#03202f",
    back: (cam, hy) => {
      const px = -cam.yaw * 900;
      const g = ctx.createLinearGradient(0, hy - H * 1.5, 0, hy);
      g.addColorStop(0, "#bff6ff");
      g.addColorStop(0.25, "#1c9fd0");
      g.addColorStop(0.7, "#06406e");
      g.addColorStop(1, "#021a33");
      ctx.fillStyle = g;
      ctx.fillRect(-W, -H, W * 2, H * 2);
      // The sun through the surface, and its rays swaying down through the water.
      const sx = wrap(-120 + px * 0.2);
      const sy = hy - H * 1.25;
      glow(sx, sy, 900, "rgba(210,250,255,0.9)");
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.fillStyle = "rgba(170,240,255,0.075)";
      for (let i = 0; i < 9; i++) {
        const a = Math.PI / 2 + (i - 4) * 0.17 + 0.05 * Math.sin(clock * 0.7 + i * 1.9);
        const w = 60 + 90 * rnd(i, 131);
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + Math.cos(a) * H * 2.4 - w, sy + Math.sin(a) * H * 2.4);
        ctx.lineTo(sx + Math.cos(a) * H * 2.4 + w, sy + Math.sin(a) * H * 2.4);
        ctx.fill();
      }
      for (let i = 0; i < 60; i++) glow(wrap((rnd(i, 132) - 0.5) * W * 1.8 + px * 0.5 + 30 * Math.sin(clock * 0.5 + i)), hy - 1500 * rnd(i, 133) + 20 * Math.cos(clock * 0.6 + i * 3), 7, "#c9f7ff", 0.25 + 0.5 * rnd(i, 134));
      ctx.restore();
      // Rocks and kelp along the seabed.
      ctx.fillStyle = "#031a2b";
      ctx.beginPath();
      ctx.moveTo(-W, hy + 4);
      for (let x = -W; x <= W; x += 40) ctx.lineTo(x, hy - 130 * (0.5 + 0.5 * Math.sin((x - px * 0.6) * 0.006) * Math.cos((x - px * 0.6) * 0.0023 + 2)));
      ctx.lineTo(W, hy + 4);
      ctx.fill();
      ctx.lineCap = "round";
      for (let i = 0; i < 22; i++) {
        const x = wrap((i - 11) * 100 + 60 * rnd(i, 135) + px * 0.8);
        const tall = 240 + 520 * rnd(i, 136);
        const sway = 90 * Math.sin(clock * 1.1 + i * 1.3);
        ctx.strokeStyle = i % 2 ? "#0a4a4a" : "#06323d";
        ctx.lineWidth = 16 + 16 * rnd(i, 137);
        ctx.beginPath();
        ctx.moveTo(x, hy + 6);
        ctx.bezierCurveTo(x - sway * 0.6, hy - tall * 0.35, x + sway, hy - tall * 0.7, x + sway * 0.4, hy - tall);
        ctx.stroke();
      }
    },
    front: () => {
      ctx.strokeStyle = "#e4fbff";
      for (let i = 0; i < 46; i++) {
        const near = rnd(i, 141);
        const y = H / 2 - ((rnd(i, 142) + clock * (0.1 + 0.25 * near)) % 1) * H * 1.1;
        const r = 4 + 20 * near * near;
        ctx.globalAlpha = 0.25 + 0.5 * near;
        ctx.lineWidth = 2 + r * 0.14;
        ctx.beginPath();
        ctx.arc((rnd(i, 143) - 0.5) * W * 1.1 + Math.sin(clock * 2 + i) * 26 * near, y, r, 0, TAU);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    },
  },
};
/** Bubbles rising from world point (x, y, z): n of them, each climbing 4 squares and fading, spread sideways by `spread`. */
function bubbles(cam: Cam, x: number, y: number, z: number, n: number, age: number, spread: number) {
  ctx.save();
  ctx.strokeStyle = "#e4fbff";
  for (let i = 0; i < n; i++) {
    const u = (age * (0.5 + 0.5 * rnd(i, 145)) + rnd(i, 146)) % 1;
    const s = project(cam, x + (rnd(i, 147) - 0.5) * spread * (0.4 + u) + 0.08 * Math.sin(age * 5 + i), y + 4 * u, z + (rnd(i, 148) - 0.5) * spread * (0.4 + u));
    if (!s) continue;
    const r = s.s * (0.03 + 0.07 * rnd(i, 149));
    ctx.globalAlpha = 0.85 * (1 - u);
    ctx.lineWidth = Math.max(1.5, r * 0.22);
    ctx.beginPath();
    ctx.arc(s.x, s.y, r, 0, TAU);
    ctx.stroke();
  }
  ctx.restore();
}
/** The board as a plate of 16 x 16 squares floating free, with a lit edge. */
function plate(cam: Cam, a: string, b: string, edge: string) {
  if (board(ctx, cam, a, b, 0, [-8, 8, -6, 10])) return;
  for (let x = -8; x < 8; x++) for (let z = -6; z < 10; z++) {
    const q = [project(cam, x, 0, z), project(cam, x + 1, 0, z), project(cam, x + 1, 0, z + 1), project(cam, x, 0, z + 1)];
    if (q.some((p) => !p)) continue;
    ctx.fillStyle = (((x + z) % 2) + 2) % 2 ? a : b;
    ctx.beginPath();
    for (const p of q) ctx.lineTo(p!.x, p!.y);
    ctx.fill();
    if (film && !dry) tile(ctx, q as { x: number; y: number }[], x, z);
  }
  const rim = [project(cam, -8, 0, -6), project(cam, 8, 0, -6), project(cam, 8, 0, 10), project(cam, -8, 0, 10)];
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.strokeStyle = edge;
  ctx.lineWidth = 10;
  rim.forEach((p, i) => {
    const q = rim[(i + 1) % 4];
    if (!p || !q) return;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(q.x, q.y);
    ctx.stroke();
  });
  ctx.restore();
}
// ---------------------------------------------------------------- what lives in a world besides the pieces (off with "detail": 0)
/** A mountain ridge along the horizon; it shifts as the camera turns. */
function ridge(px: number, hy: number, tall: number, seed: number, col: string) {
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.moveTo(-W, hy + 2);
  for (let x = -W; x <= W; x += 30) {
    const u = (x - px) / W;
    ctx.lineTo(x, hy - tall * (0.4 + 0.3 * Math.sin(u * 3.1 + seed) + 0.2 * Math.sin(u * 7.3 + seed * 2.3) + 0.15 * Math.abs(Math.sin(u * 17 + seed * 5))));
  }
  ctx.lineTo(W, hy + 2);
  ctx.fill();
}
/** Northern lights: waving curtains of light high over the horizon. */
function aurora(hy: number, cols: string[]) {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  cols.forEach((col, j) => {
    for (let x = -W / 2 - 60; x < W / 2 + 60; x += 24) {
      const u = x / W;
      const top = hy - H * (0.55 + 0.1 * j) + 90 * Math.sin(u * 5 + clock * 0.6 + j * 2) + 40 * Math.sin(u * 13 - clock * 0.9 + j);
      const tall = H * 0.22 * (0.6 + 0.4 * Math.sin(u * 9 + clock * 1.3 + j * 4));
      const g = ctx.createLinearGradient(0, top, 0, top + tall);
      g.addColorStop(0, rgba(col, 0));
      g.addColorStop(0.3, rgba(col, 0.16));
      g.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = g;
      ctx.fillRect(x, top, 25, tall);
    }
  });
  ctx.restore();
}
/** Light cones swaying from points on a line `up` above the horizon (search lights, light shafts). */
function cones(hy: number, up: number, n: number, col: string, a: number) {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.fillStyle = rgba(col, a);
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n - 0.5) * W * 1.1;
    const lean = 420 * Math.sin(clock * (0.5 + 0.3 * rnd(i, 211)) + i * 2.1);
    ctx.beginPath();
    ctx.moveTo(x, hy - up);
    ctx.lineTo(x + lean - 90, hy + (up > 0 ? 300 : -H));
    ctx.lineTo(x + lean + 90, hy + (up > 0 ? 300 : -H));
    ctx.fill();
  }
  ctx.restore();
}
/** A soft cloud of five overlapping puffs, `w` wide; `lit` paints a glowing underside (light from below). */
function cloud(x: number, y: number, w: number, h: number, col: string, seed: number, lit?: string) {
  const puffs = (dy: number, sh: number) => {
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const u = i / 4;
      const cx = x + (u - 0.5) * w * 0.8;
      const cy = y + dy - h * 0.35 * Math.sin(u * Math.PI) * (0.5 + rnd(i, seed));
      const rx = w * (0.18 + 0.1 * rnd(i, seed + 1));
      ctx.moveTo(cx + rx, cy);
      ctx.ellipse(cx, cy, rx, h * sh * (0.6 + 0.4 * Math.sin(u * Math.PI)), 0, 0, TAU);
    }
    ctx.fill();
  };
  if (lit) {
    ctx.fillStyle = lit;
    puffs(h * 0.12, 0.5);
  }
  ctx.fillStyle = col;
  puffs(0, 0.5);
}
/** A lightning bolt from (x, y0) down to y1 with two side branches, plus the flash it throws on the sky; k fades it. */
function bolt(x: number, y0: number, y1: number, seed: number, k: number) {
  if (k <= 0) return;
  glow(x, y0 + (y1 - y0) * 0.3, 700, "rgba(220,225,255,0.5)", k);
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const path = (sx: number, sy: number, ey: number, s: number, steps: number) => {
    const pts: [number, number][] = [[sx, sy]];
    for (let i = 1; i <= steps; i++) pts.push([pts[i - 1][0] + (rnd(i, s) - 0.5) * 90, sy + ((ey - sy) * i) / steps]);
    return pts;
  };
  const main = path(x, y0, y1, seed, 12);
  const all = [main, path(...main[4], y0 + (y1 - y0) * 0.65, seed + 9, 6), path(...main[7], y0 + (y1 - y0) * 0.9, seed + 17, 5)];
  for (const [lw, a] of [[22, 0.18], [8, 0.5], [3, 1]]) {
    ctx.strokeStyle = lw === 3 ? "#ffffff" : "#b9c6ff";
    ctx.globalAlpha = a * k;
    ctx.lineWidth = lw;
    for (const pts of all) {
      ctx.beginPath();
      for (const [px, py] of pts) ctx.lineTo(px, py);
      ctx.stroke();
    }
  }
  ctx.restore();
}
/** Strength of a world's lightning at the clock: a flash of 0.25 s now and then (every `period` s, some skipped). */
const flash = (period: number, seed: number) => {
  const n = Math.floor(clock / period);
  const u = clock - n * period;
  return rnd(n, seed) > 0.35 && u < 0.25 ? (1 - u / 0.25) * (u < 0.06 || u > 0.1 ? 1 : 0.4) : 0;
};
/** A flock of birds, flapping, flying right across the sky. */
function birds(x: number, y: number, n: number, col: string) {
  ctx.strokeStyle = col;
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  for (let i = 0; i < n; i++) {
    const bx = wrap(x + i * 46 - Math.abs(i - n / 2) * 10);
    const by = y + Math.abs(i - n / 2) * 26 + 6 * Math.sin(clock * 2 + i);
    const f = 10 * Math.sin(clock * 9 + i * 1.3);
    ctx.beginPath();
    ctx.moveTo(bx - 18, by - f);
    ctx.quadraticCurveTo(bx - 8, by - 6, bx, by);
    ctx.quadraticCurveTo(bx + 8, by - 6, bx + 18, by - f);
    ctx.stroke();
  }
}
/** Sharp mountain peaks; `cap` paints their snowy tops. */
function peaks(px: number, hy: number, tall: number, seed: number, col: string, cap?: string) {
  const top = (x: number) => {
    const u = (x - px) / W;
    const tri = (v: number) => 1 - 2 * Math.abs(v - Math.floor(v) - 0.5);
    return hy - tall * (0.25 + 0.55 * tri(u * 2.2 + seed * 0.37) ** 1.4 + 0.2 * tri(u * 6.1 + seed) ** 2);
  };
  // The rock line sinks below the ridge only where it is high, so snow stays on the tops.
  const fill = (snow: number, c: string) => {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.moveTo(-W, hy + 2);
    for (let x = -W; x <= W; x += 18) {
      const y = top(x);
      ctx.lineTo(x, y + snow * tall * 0.3 * clamp(((hy - y) / tall - 0.5) / 0.5));
    }
    ctx.lineTo(W, hy + 2);
    ctx.fill();
  };
  if (cap) fill(0, cap);
  fill(cap ? 1 : 0, col);
}
/** A row of tower blocks along the horizon with windows lit at random; `sign` puts blinking neon strips on some. */
function skyline(px: number, hy: number, n: number, seed: number, tall: number, col: string, win: string, lit: number, sign?: string[]) {
  for (let i = 0; i < n; i++) {
    const x = wrap((rnd(i, seed) - 0.5) * W * 1.8 + px);
    const h = tall * (0.25 + 0.75 * rnd(i, seed + 1) ** 2);
    const w = 40 + 60 * rnd(i, seed + 2);
    ctx.fillStyle = col;
    ctx.fillRect(x, hy - h, w, h + 2);
    if (rnd(i, seed + 3) > 0.6) {
      ctx.fillRect(x + w / 2 - 2, hy - h - 70, 4, 70);
      glow(x + w / 2, hy - h - 70, 18, "#ff3b3b", 0.4 + 0.6 * Math.max(0, Math.sin(clock * 4 + i)));
    }
    ctx.fillStyle = win;
    for (let j = 0; j < h / 30 - 1; j++) for (let k = 0; k < 3; k++) {
      ctx.globalAlpha = rnd(i * 97 + j * 7 + k, seed + 4 + Math.floor(clock * 0.8 + rnd(i + j, seed + 5))) > 0.55 ? lit : lit * 0.08;
      ctx.fillRect(x + 7 + (k * (w - 14)) / 3, hy - h + 10 + j * 30, (w - 14) / 3 - 4, 12);
    }
    ctx.globalAlpha = 1;
    if (sign && rnd(i, seed + 6) > 0.7) {
      const c = sign[i % sign.length];
      const on = rnd(Math.floor(clock * 7), i + seed) > 0.08 ? 1 : 0.2;
      ctx.fillStyle = c;
      ctx.globalAlpha = on;
      ctx.fillRect(x + w * 0.15, hy - h * 0.85, 9, h * 0.45);
      ctx.globalAlpha = 1;
      glow(x + w * 0.15 + 4, hy - h * 0.62, h * 0.35, c, 0.35 * on);
    }
  }
}
/** Thin rain streaks falling over the backdrop. */
function rain(hy: number, col: string, n: number) {
  ctx.strokeStyle = col;
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const x = (rnd(i, 271) - 0.5) * W * 1.2;
    const y = hy - H + ((rnd(i, 272) * H + clock * (1400 + 600 * rnd(i, 273))) % H);
    ctx.moveTo(x, y);
    ctx.lineTo(x - 14, y + 60);
  }
  ctx.stroke();
}
/** A band of mist lying on the horizon. */
function mist(hy: number, col: string, tall: number) {
  const g = ctx.createLinearGradient(0, hy - tall, 0, hy);
  g.addColorStop(0, rgba(col, 0));
  g.addColorStop(1, rgba(col, 0.45));
  ctx.fillStyle = g;
  ctx.fillRect(-W, hy - tall, W * 2, tall);
}
/** A shooting star every 1.3 s. */
function shootingStar(hy: number) {
  const n = Math.floor(clock / 1.3);
  const u = (clock / 1.3) % 1;
  if (u > 0.45) return;
  const x = (rnd(n, 251) - 0.5) * W + 900 * u;
  const y = hy - 300 - 900 * rnd(n, 252) + 500 * u;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const g = ctx.createLinearGradient(x - 260, y - 144, x, y);
  g.addColorStop(0, "rgba(255,255,255,0)");
  g.addColorStop(1, "rgba(255,255,255,0.9)");
  ctx.strokeStyle = g;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(x - 260, y - 144);
  ctx.lineTo(x, y);
  ctx.stroke();
  ctx.restore();
  glow(x, y, 26, "#ffffff");
}
/** A soft cloud of smoke or mist (painted normally, not as light). */
function puff(x: number, y: number, r: number, col: string, a: number) {
  if (r <= 0 || a <= 0) return;
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, rgba(col, a));
  g.addColorStop(1, rgba(col, 0));
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}
/** Smoke rising from (x, y): n puffs climbing `rise` pixels, growing and fading. */
function smoke(x: number, y: number, n: number, rise: number, col: string, a: number, seed: number) {
  for (let i = 0; i < n; i++) {
    const u = (clock * 0.25 + i / n + rnd(seed, 271)) % 1;
    puff(x + 60 * u * Math.sin(clock * 0.8 + i * 2 + seed), y - rise * u, 20 + rise * 0.22 * u, col, a * (1 - u) * clamp(u * 6));
  }
}
/** Paints `paint` lying flat on the ground at world (x, z), in world units (1 = one square). False when out of sight. */
function onGround(cam: Cam, x: number, z: number, paint: () => void) {
  const p = project(cam, x, 0, z);
  const a = project(cam, x + 1, 0, z);
  const b = project(cam, x, 0, z + 1);
  // Right under the lens the flat approximation tears: leave those out.
  if (!p || !a || !b || p.d < 1.5) return false;
  ctx.save();
  ctx.transform(a.x - p.x, a.y - p.y, b.x - p.x, b.y - p.y, p.x, p.y);
  paint();
  ctx.restore();
  return true;
}
/** Things scattered over the ground around the camera that stay put in the world while it moves: (index, x, z) for each. */
function scatter(cam: Cam, n: number, salt: number, each: (i: number, x: number, z: number) => void) {
  const m = (v: number) => ((v % 16) + 16) % 16;
  for (let i = 0; i < n; i++) each(i, cam.x - 8 + m(rnd(i, salt) * 16 - cam.x + 8), cam.z - 8 + m(rnd(i + 977, salt * 3 + 7) * 16 - cam.z + 8));
}
/** Santa's sleigh with four reindeer, as a dark shape (x = front, facing right). */
function sleigh(x: number, y: number, k: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(k, k);
  ctx.fillStyle = "#081129";
  ctx.strokeStyle = "#081129";
  ctx.lineWidth = 3;
  for (let i = 0; i < 4; i++) {
    const dx = -i * 46;
    const hop = 6 * Math.sin(clock * 9 + i);
    ctx.beginPath();
    ctx.ellipse(dx, hop, 20, 8, -0.1, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(dx + 16, hop - 4);
    ctx.lineTo(dx + 26, hop - 18);
    ctx.lineTo(dx + 22, hop - 26);
    ctx.moveTo(dx + 24, hop - 20);
    ctx.lineTo(dx + 32, hop - 28);
    for (const lg of [-12, 12]) {
      ctx.moveTo(dx + lg, hop + 4);
      ctx.lineTo(dx + lg + 8 * Math.sin(clock * 12 + i + lg), hop + 20);
    }
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(-150, 0);
  ctx.lineTo(-200, 8);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-200, -6);
  ctx.lineTo(-270, -6);
  ctx.lineTo(-282, -34);
  ctx.lineTo(-262, -30);
  ctx.lineTo(-252, 6);
  ctx.lineTo(-200, 10);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-290, 18);
  ctx.quadraticCurveTo(-240, 26, -190, 14);
  ctx.stroke();
  ctx.restore();
  glow(x + 34 * k, y - 22 * k, 26 * k, "#ff3b3b", 0.6 + 0.4 * Math.sin(clock * 6));
}
/** A stepped jungle temple with a lit door and two torches. */
function temple(x: number, base: number, wide: number) {
  for (let s = 0; s < 5; s++) {
    const w = wide * (1 - s * 0.17);
    const h = wide * 0.13;
    ctx.fillStyle = s % 2 ? "#0c3220" : "#103a25";
    ctx.fillRect(x - w / 2, base - h * (s + 1), w, h + 1);
    ctx.fillStyle = "rgba(120,190,90,0.35)";
    ctx.fillRect(x - w / 2, base - h * (s + 1), w, 5);
  }
  const top = base - wide * 0.13 * 5;
  ctx.fillStyle = "#092818";
  ctx.fillRect(x - wide * 0.12, top - wide * 0.16, wide * 0.24, wide * 0.16);
  const fl = 0.75 + 0.25 * Math.sin(clock * 11) * Math.sin(clock * 7.3);
  ctx.fillStyle = `rgba(255,190,90,${0.7 * fl})`;
  ctx.fillRect(x - wide * 0.05, top - wide * 0.12, wide * 0.1, wide * 0.12);
  for (const sd of [-1, 1]) glow(x + sd * wide * 0.2, top - wide * 0.05, wide * 0.18 * fl, "rgba(255,160,60,0.9)");
  glow(x, top - wide * 0.06, wide * 0.4, "rgba(255,190,90,0.35)", fl);
}
/** A palm tree as a dark shape on the horizon. */
function palm(x: number, base: number, tall: number, lean: number, col: string) {
  const tx = x + lean * tall;
  const ty = base - tall;
  ctx.strokeStyle = col;
  ctx.lineWidth = tall * 0.045;
  ctx.beginPath();
  ctx.moveTo(x, base);
  ctx.quadraticCurveTo(x + lean * tall * 0.2, base - tall * 0.6, tx, ty);
  ctx.stroke();
  const sway = 0.06 * Math.sin(clock * 1.4 + x);
  for (let i = 0; i < 8; i++) {
    const a = -Math.PI / 2 + (i - 3.5) * 0.42 + sway;
    const len = tall * (0.26 + 0.06 * Math.cos(i * 2.3));
    leaf(tx, ty, len, a, len * 0.12, col);
    const ex = tx + Math.cos(a) * len * 0.95;
    const ey = ty + Math.sin(a) * len * 0.95;
    leaf(ex, ey, len * 0.8, a + Math.sign(Math.cos(a) || 1) * 0.9, len * 0.1, col);
  }
}
/** What stands and moves behind the board of each world, on top of its own backdrop. */
const ALIVE: Record<string, (px: number, hy: number) => void> = {
  // A cratered moon with clouds drifting over it, a castle with flickering windows on the hills, mist in the valley.
  night: (px, hy) => {
    stars(220, px, hy - H, hy - 60);
    const x = wrap(270 + px * 0.2);
    const y = hy - 760;
    glow(x, y, 560, "rgba(170,190,255,0.32)");
    glow(x, y, 200, "rgba(220,230,255,0.45)");
    const disc = ctx.createRadialGradient(x - 26, y - 26, 10, x, y, 80);
    disc.addColorStop(0, "#fbfcff");
    disc.addColorStop(1, "#b6bfd4");
    ctx.fillStyle = disc;
    ctx.beginPath();
    ctx.arc(x, y, 80, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "rgba(110,120,150,0.35)";
    for (const [dx, dy, r] of [[-28, -14, 16], [20, 18, 22], [26, -30, 9], [-12, 34, 10], [-40, 20, 7]]) {
      ctx.beginPath();
      ctx.arc(x + dx, y + dy, r, 0, TAU);
      ctx.fill();
    }
    for (let i = 0; i < 4; i++) cloud(wrap(x - 600 + i * 420 + clock * (18 + 8 * i)), y - 140 + i * 110, 520, 90, "rgba(12,14,28,0.88)", 280 + i, "rgba(150,165,215,0.3)");
    ridge(px * 0.15, hy, 300, 3, "#151726");
    const cx = wrap(-260 + px * 0.3);
    ctx.fillStyle = "#0b0b12";
    ctx.beginPath();
    ctx.moveTo(cx - 260, hy);
    ctx.quadraticCurveTo(cx, hy - 320, cx + 260, hy);
    ctx.fill();
    for (const [dx, w, h] of [[-90, 50, 330], [-40, 100, 250], [60, 46, 380], [110, 60, 280]]) {
      ctx.fillRect(cx + dx - w / 2, hy - 200 - h, w, h);
      for (let k = 0; k < 3; k++) ctx.fillRect(cx + dx - w / 2 + k * (w / 2.5), hy - 222 - h, w / 5, 24);
      ctx.beginPath();
      ctx.moveTo(cx + dx - w / 2 - 8, hy - 200 - h);
      ctx.lineTo(cx + dx, hy - 270 - h);
      ctx.lineTo(cx + dx + w / 2 + 8, hy - 200 - h);
      ctx.fill();
    }
    for (let i = 0; i < 7; i++) {
      const on = 0.5 + 0.5 * Math.sin(clock * (2 + rnd(i, 291) * 3) + i);
      ctx.fillStyle = `rgba(255,190,90,${0.5 + 0.5 * on})`;
      const wx = cx - 110 + 230 * rnd(i, 292);
      const wy = hy - 260 - 300 * rnd(i, 293);
      ctx.fillRect(wx, wy, 9, 16);
      glow(wx + 4, wy + 8, 30, "rgba(255,170,70,0.6)", on);
    }
    ridge(px * 0.5, hy, 120, 4, "#050508");
    mist(hy, "#8a95c8", 160);
  },
  // A glowing sun with slow rays, clouds lit pink from below, flocks of birds, three ranges of hills fading into haze.
  dusk: (px, hy) => {
    const x = wrap(-120 + px * 0.15);
    const y = hy - 170;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = "rgba(255,200,140,0.07)";
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU + clock * 0.05;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a - 0.06) * 1600, y + Math.sin(a - 0.06) * 1600);
      ctx.lineTo(x + Math.cos(a + 0.06) * 1600, y + Math.sin(a + 0.06) * 1600);
      ctx.fill();
    }
    ctx.restore();
    glow(x, y, 560, "rgba(255,190,110,0.7)");
    const disc = ctx.createLinearGradient(0, y - 120, 0, y + 120);
    disc.addColorStop(0, "#fff3c8");
    disc.addColorStop(1, "#ff9a5a");
    ctx.fillStyle = disc;
    ctx.beginPath();
    ctx.arc(x, y, 120, 0, TAU);
    ctx.fill();
    for (let i = 0; i < 7; i++) {
      const cy = hy - 300 - 620 * rnd(i, 223);
      cloud(wrap((rnd(i, 221) - 0.5) * W * 1.8 + px * 0.3 + clock * (10 + 10 * rnd(i, 222))), cy, 420 + 300 * rnd(i, 224), 70 + 40 * rnd(i, 225), cy < hy - 600 ? "#4a1f5c" : "#7a3062", 230 + i, "rgba(255,150,100,0.85)");
    }
    birds(-W * 0.6 + ((clock * 70) % (W * 1.8)) + px * 0.4, hy - 720, 7, "#2a0e30");
    birds(-W * 0.2 + ((clock * 50 + 400) % (W * 1.8)) + px * 0.4, hy - 520, 5, "#3a1640");
    ridge(px * 0.12, hy, 300, 9, "#8a3c6a");
    mist(hy - 120, "#ffb38a", 140);
    ridge(px * 0.25, hy, 230, 2, "#4a1d58");
    ridge(px * 0.5, hy, 130, 6, "#200c2e");
    mist(hy, "#ff9a6a", 90);
  },
  // Aurora in three colours over snow-capped peaks that glint, frost mist on the plain.
  ice: (px, hy) => {
    stars(160, px, hy - H, hy - 200);
    aurora(hy, ["#5cffc8", "#7fd6ff", "#b48cff"]);
    peaks(px * 0.15, hy, 520, 2, "#2a5d8f", "#e8f6ff");
    peaks(px * 0.3, hy, 340, 5, "#12406f", "#cfeaff");
    for (let i = 0; i < 9; i++) {
      const on = Math.max(0, Math.sin(clock * 2.2 + i * 2.7)) ** 6;
      if (on < 0.05) continue;
      const gx = wrap((rnd(i, 301) - 0.5) * W * 1.8 + px * 0.3);
      const gy = hy - 160 - 160 * rnd(i, 302);
      glow(gx, gy, 40, "#ffffff", on);
      ctx.fillStyle = `rgba(255,255,255,${on})`;
      ctx.fillRect(gx - 34 * on, gy - 1.5, 68 * on, 3);
      ctx.fillRect(gx - 1.5, gy - 34 * on, 3, 68 * on);
    }
    ridge(px * 0.5, hy, 150, 8, "#081f3c");
    mist(hy, "#bfe6ff", 140);
  },
  // An ash sky with lightning, an erupting volcano with lava running down, lava bombs, smoke, glowing pools.
  fire: (px, hy) => {
    for (let i = 0; i < 5; i++) cloud(wrap((rnd(i, 311) - 0.5) * W * 1.8 + px * 0.2 + clock * 14), hy - 900 - 260 * rnd(i, 312), 700, 130, "rgba(30,6,5,0.9)", 310 + i, "rgba(255,80,20,0.45)");
    const x = wrap(180 + px * 0.25);
    const k = flash(2.3, 313);
    if (k) bolt(x - 260 + 520 * rnd(Math.floor(clock / 2.3), 314), hy - 1050, hy - 420, Math.floor(clock / 2.3), k);
    ridge(px * 0.15, hy, 260, 7, "#3a0d08");
    const top = hy - 430;
    ctx.fillStyle = "#1e0605";
    ctx.beginPath();
    ctx.moveTo(x - 520, hy);
    ctx.quadraticCurveTo(x - 140, top + 60, x - 70, top);
    ctx.lineTo(x + 70, top);
    ctx.quadraticCurveTo(x + 140, top + 60, x + 520, hy);
    ctx.fill();
    glow(x, top, 260 + 40 * Math.sin(clock * 5), "rgba(255,120,30,0.85)");
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.lineCap = "round";
    for (const [lw, col] of [[22, "rgba(255,80,20,0.35)"], [7, "#ffb347"]] as const) {
      ctx.strokeStyle = col;
      ctx.lineWidth = lw;
      for (let s = 0; s < 3; s++) {
        ctx.beginPath();
        ctx.moveTo(x - 40 + s * 40, top + 4);
        for (let j = 1; j <= 8; j++) ctx.lineTo(x - 40 + s * 40 + (s - 1) * j * 38 + 16 * Math.sin(j * 1.7 + s), top + j * 50);
        ctx.stroke();
      }
    }
    ctx.restore();
    for (let i = 0; i < 14; i++) {
      const u = (clock * 0.5 + rnd(i, 315)) % 1;
      const vx = (rnd(i, 316) - 0.5) * 700;
      glow(x + vx * u, top - 900 * u + 1100 * u * u, 22, "#ffb347", 1 - u * 0.6);
    }
    for (let i = 0; i < 5; i++) {
      const u = (clock * 0.12 + i / 5) % 1;
      glow(x + 120 * u * Math.sin(i * 2 + clock), top - 20 - 700 * u, 120 + 260 * u, "rgba(90,40,30,0.5)", 1 - u);
    }
    ridge(px * 0.5, hy, 140, 9, "#120303");
    for (let i = 0; i < 9; i++) glow(wrap((rnd(i, 231) - 0.5) * W * 1.8 + px * 0.5), hy - 8, 60 + 50 * rnd(i, 232), "rgba(255,90,20,0.8)", 0.4 + 0.6 * Math.abs(Math.sin(clock * 2 + i)));
    mist(hy, "#ff5a1e", 120);
  },
  // Two layers of city with blinking antennas and flickering neon signs, flying traffic, rain.
  neon: (px, hy) => {
    cones(hy, 0, 4, LIME, 0.05);
    rain(hy, "rgba(198,255,61,0.12)", 70);
    skyline(px * 0.2, hy, 40, 321, 620, "#071009", LIME, 0.3);
    for (let lane = 0; lane < 3; lane++) for (let i = 0; i < 4; i++) {
      const dir = lane % 2 ? -1 : 1;
      const cx = wrap((rnd(i + lane * 9, 322) - 0.5) * W * 1.8 + dir * clock * (260 + 80 * lane) + px * 0.3);
      const cy = hy - 520 - lane * 150;
      ctx.fillStyle = dir > 0 ? "#ffffff" : "#ff3b5c";
      ctx.fillRect(cx - 30, cy, 60, 5);
      glow(cx + dir * 30, cy + 2, 40, dir > 0 ? "#e8fffb" : "#ff3b5c", 0.8);
    }
    skyline(px * 0.4, hy, 30, 241, 470, "#030603", LIME, 0.75, [LIME, "#ff3df0", "#3dfcff"]);
    mist(hy, LIME, 120);
  },
  // Film noir: a storm with rolling grey clouds and lightning, a moon behind them, gothic spires, rain.
  mono: (px, hy) => {
    glow(wrap(-200 + px * 0.2), hy - 900, 380, "rgba(255,255,255,0.35)");
    for (let i = 0; i < 6; i++) cloud(wrap((rnd(i, 331) - 0.5) * W * 1.8 + px * 0.2 + clock * (20 + 12 * rnd(i, 332))), hy - 700 - 420 * rnd(i, 333), 640, 120, i % 2 ? "#2a2a30" : "#1a1a1f", 330 + i, "rgba(200,200,210,0.25)");
    cones(hy, H * 0.9, 5, "#ffffff", 0.05);
    const k = flash(2.7, 334);
    if (k) bolt((rnd(Math.floor(clock / 2.7), 335) - 0.5) * W * 0.9, hy - 1100, hy - 260, Math.floor(clock / 2.7) + 5, k);
    ridge(px * 0.25, hy, 240, 7, "#232328");
    ctx.fillStyle = "#0e0e11";
    for (let i = 0; i < 9; i++) {
      const sx = wrap((rnd(i, 336) - 0.5) * W * 1.8 + px * 0.35);
      const h = 160 + 240 * rnd(i, 337);
      const w = 36 + 40 * rnd(i, 338);
      ctx.fillRect(sx - w / 2, hy - h, w, h);
      ctx.beginPath();
      ctx.moveTo(sx - w / 2 - 6, hy - h);
      ctx.lineTo(sx, hy - h - 120 - 80 * rnd(i, 339));
      ctx.lineTo(sx + w / 2 + 6, hy - h);
      ctx.fill();
      if (rnd(i, 340) > 0.5) {
        ctx.fillStyle = "rgba(255,255,255,0.7)";
        ctx.fillRect(sx - 4, hy - h + 30, 8, 18);
        ctx.fillStyle = "#0e0e11";
      }
    }
    ridge(px * 0.5, hy, 130, 2, "#0c0c0f");
    rain(hy, "rgba(255,255,255,0.13)", 80);
    mist(hy, "#9a9aa4", 140);
  },
  // A turning spiral galaxy, flaring bright stars, a comet, an asteroid belt drifting past, shooting stars.
  space: (px, hy) => {
    const gx = wrap(-300 + px * 0.2);
    const gy = hy - 1150;
    glow(gx, gy, 260, "rgba(255,220,180,0.45)");
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.translate(gx, gy);
    ctx.scale(1, 0.45);
    ctx.rotate(clock * 0.06);
    for (let i = 0; i < 220; i++) {
      const arm = i % 2;
      const t = rnd(i, 341);
      const a = arm * Math.PI + t * 4.2 + (rnd(i, 342) - 0.5) * 0.5;
      const r = 20 + t * 300;
      ctx.fillStyle = t < 0.3 ? "rgba(255,230,190,0.8)" : rnd(i, 343) > 0.5 ? "rgba(170,200,255,0.7)" : "rgba(220,150,255,0.6)";
      ctx.fillRect(Math.cos(a) * r, Math.sin(a) * r, 4, 4);
    }
    ctx.restore();
    for (let i = 0; i < 6; i++) {
      const sx = wrap((rnd(i, 344) - 0.5) * W * 1.8 + px * 0.3);
      const sy = hy - 200 - 1100 * rnd(i, 345);
      const s = 30 + 40 * Math.abs(Math.sin(clock * 1.5 + i * 2));
      glow(sx, sy, s, "rgba(200,225,255,0.9)");
      ctx.fillStyle = "rgba(230,240,255,0.8)";
      ctx.fillRect(sx - s * 1.6, sy - 1, s * 3.2, 2);
      ctx.fillRect(sx - 1, sy - s * 1.6, 2, s * 3.2);
    }
    const cu = (clock * 0.04) % 1;
    const cx = W * (0.6 - 1.2 * cu);
    const cy = hy - 1300 + 300 * cu;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const tail = ctx.createLinearGradient(cx, cy, cx + 420, cy - 120);
    tail.addColorStop(0, "rgba(160,230,255,0.7)");
    tail.addColorStop(1, "rgba(160,230,255,0)");
    ctx.fillStyle = tail;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 6);
    ctx.lineTo(cx + 420, cy - 170);
    ctx.lineTo(cx + 440, cy - 60);
    ctx.lineTo(cx, cy + 6);
    ctx.fill();
    ctx.restore();
    glow(cx, cy, 40, "#e8f8ff");
    for (let i = 0; i < 18; i++) {
      const ax = wrap((rnd(i, 346) - 0.5) * W * 1.8 + clock * (20 + 30 * rnd(i, 347)) + px * (0.5 + 0.3 * rnd(i, 348)));
      const ay = hy - 120 - 240 * rnd(i, 349) + (ax / W) * 120;
      const r = 8 + 34 * rnd(i, 350) ** 2;
      const spin = clock * (0.3 + rnd(i, 351)) + i;
      ctx.fillStyle = "#2b2740";
      ctx.beginPath();
      for (let j = 0; j < 7; j++) {
        const a = spin + (j / 7) * TAU;
        const rr = r * (0.7 + 0.3 * rnd(i * 7 + j, 352));
        ctx.lineTo(ax + Math.cos(a) * rr, ay + Math.sin(a) * rr);
      }
      ctx.fill();
      ctx.fillStyle = "rgba(255,200,160,0.5)";
      ctx.beginPath();
      ctx.arc(ax - r * 0.25, ay - r * 0.25, r * 0.4, 0, TAU);
      ctx.fill();
    }
    shootingStar(hy);
  },
  // Northern lights, a cabin with lit windows and chimney smoke on the hill, Santa's sleigh across the moon every 8 s.
  xmas: (px, hy) => {
    aurora(hy, ["#5cffc8", "#b48cff"]);
    const u = (clock % 8) / 4;
    if (u < 1) sleigh(wrap(-250 + px * 0.25) - W * 0.75 + u * W * 1.5, hy - 1050 + 80 * Math.sin(u * Math.PI * 2), 1.3);
    const x = wrap(200 + px * 0.65);
    const b = hy + 4;
    smoke(x + 70, b - 300, 6, 380, "#c9d8ee", 0.35, 1);
    ctx.fillStyle = "#3a2216";
    ctx.fillRect(x - 140, b - 170, 280, 170);
    ctx.fillRect(x + 50, b - 300, 40, 90);
    ctx.fillStyle = "#eef4fb";
    ctx.beginPath();
    ctx.moveTo(x - 175, b - 160);
    ctx.lineTo(x, b - 290);
    ctx.lineTo(x + 175, b - 160);
    ctx.fill();
    const lit = 0.8 + 0.2 * Math.sin(clock * 4) * Math.sin(clock * 2.3);
    ctx.fillStyle = `rgba(255,205,120,${lit})`;
    ctx.fillRect(x - 105, b - 125, 60, 55);
    ctx.fillRect(x + 45, b - 125, 60, 55);
    ctx.fillStyle = "#2a160c";
    ctx.fillRect(x - 20, b - 110, 40, 110);
    for (const wx of [-75, 75]) glow(x + wx, b - 98, 120, "rgba(255,190,100,0.55)", lit);
    for (let i = 0; i < 12; i++) glow(x - 165 + i * 30, b - 162, 13, ["#ff3b3b", "#ffd76a", "#5ad1ff", "#7dff7a"][i % 4], 0.4 + 0.6 * Math.abs(Math.sin(clock * 3 + i)));
  },
  // A waterfall down a cliff, a temple with torches, mist along the ground and a flock of birds every 6 s.
  jungle: (px, hy) => {
    const wx = wrap(-360 + px * 0.5);
    ctx.fillStyle = "#0a2a18";
    ctx.beginPath();
    ctx.moveTo(wx - 260, hy + 4);
    ctx.lineTo(wx - 200, hy - 880);
    ctx.lineTo(wx - 70, hy - 920);
    ctx.lineTo(wx + 80, hy - 900);
    ctx.lineTo(wx + 230, hy - 860);
    ctx.lineTo(wx + 280, hy + 4);
    ctx.fill();
    const fall = ctx.createLinearGradient(0, hy - 900, 0, hy);
    fall.addColorStop(0, "rgba(200,245,255,0.15)");
    fall.addColorStop(0.4, "rgba(200,245,255,0.55)");
    fall.addColorStop(1, "rgba(235,255,255,0.8)");
    ctx.fillStyle = fall;
    ctx.fillRect(wx - 60, hy - 905, 120, 905);
    ctx.fillStyle = "rgba(255,255,255,0.55)";
    for (let i = 0; i < 16; i++) {
      const y = hy - 905 + ((rnd(i, 281) + clock * 0.9) % 1) * 905;
      ctx.fillRect(wx - 55 + 110 * rnd(i, 282), y, 6 + 8 * rnd(i, 283), 80 + 120 * rnd(i, 284));
    }
    for (let i = 0; i < 5; i++) glow(wx - 120 + i * 60, hy - 30 - 30 * Math.sin(clock * 2 + i), 150, "rgba(230,255,255,0.45)");
    temple(wrap(330 + px * 0.45), hy + 4, 420);
    ctx.save();
    ctx.translate(0, hy - 40);
    ctx.scale(1, 0.12);
    for (let i = 0; i < 5; i++) glow(wrap((i - 2) * 420 + px * 0.6 + clock * 25), 0, 520, "rgba(220,255,200,0.35)");
    ctx.restore();
    const u = (clock % 6) / 3;
    if (u < 1) {
      ctx.strokeStyle = "#04140a";
      ctx.lineWidth = 4;
      for (let i = 0; i < 9; i++) {
        const bx = -W * 0.7 + u * W * 1.4 - (i % 3) * 50 - Math.floor(i / 3) * 30;
        const by = hy - 1050 + Math.floor(i / 3) * 40 + (i % 3) * 25 - 160 * u;
        const flap = 12 * Math.sin(clock * 14 + i);
        ctx.beginPath();
        ctx.moveTo(bx - 18, by - flap);
        ctx.quadraticCurveTo(bx - 8, by - 4, bx, by);
        ctx.quadraticCurveTo(bx + 8, by - 4, bx + 18, by - flap);
        ctx.stroke();
      }
    }
  },
  // Two schools of fish cross the light, a sunken ship lies on the seabed, glowing jellyfish drift up, a manta glides over every 9 s.
  deep: (px, hy) => {
    const mu = (clock % 9) / 4.5;
    if (mu < 1) {
      const mx = W * 0.8 - mu * W * 1.6;
      const my = hy - 1150 + 120 * mu;
      const fl = 60 * Math.sin(clock * 3);
      ctx.fillStyle = "rgba(2,16,28,0.8)";
      ctx.beginPath();
      ctx.moveTo(mx - 90, my);
      ctx.quadraticCurveTo(mx, my - 120 - fl, mx + 90, my);
      ctx.quadraticCurveTo(mx + 30, my + 30, mx + 230, my + 20);
      ctx.lineTo(mx - 90, my);
      ctx.quadraticCurveTo(mx, my + 120 + fl, mx + 90, my);
      ctx.fill();
      ctx.fillRect(mx + 80, my - 3, 200, 6);
    }
    for (let i = 0; i < 26; i++) {
      const dir = i % 2 ? 1 : -1;
      const x = wrap((rnd(i, 261) * 0.5 + (i % 2) * 0.9) * W + dir * clock * (70 + 40 * rnd(i, 262)) + px * 0.4);
      const y = hy - 380 - (i % 2) * 420 - 260 * rnd(i, 263) + 14 * Math.sin(clock * 3 + i);
      const len = 46 + 30 * rnd(i, 264);
      leaf(x - (dir * len) / 2, y, len * dir, 0, len * 0.3, "rgba(2,18,30,0.75)");
      leaf(x - dir * len * 0.75, y, len * 0.4 * dir, 0, len * 0.3, "rgba(2,18,30,0.75)");
    }
    const sx = wrap(380 + px * 0.55);
    ctx.save();
    ctx.translate(sx, hy - 40);
    ctx.rotate(-0.12);
    ctx.fillStyle = "#07304a";
    ctx.beginPath();
    ctx.moveTo(-330, -120);
    ctx.lineTo(300, -150);
    ctx.lineTo(240, 30);
    ctx.lineTo(-260, 40);
    ctx.fill();
    ctx.fillRect(-60, -520, 16, 400);
    ctx.fillRect(140, -420, 14, 290);
    ctx.fillRect(-200, -430, 300, 10);
    for (let i = 0; i < 5; i++) glow(-200 + i * 95, -60, 16, "rgba(255,220,140,0.9)", 0.35 + 0.35 * Math.sin(clock * 1.5 + i * 2));
    ctx.restore();
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < 7; i++) {
      const u = (clock * 0.04 + rnd(i, 291)) % 1;
      const x = wrap((rnd(i, 292) - 0.5) * W * 1.8 + px * 0.45 + 40 * Math.sin(clock * 0.5 + i));
      const y = hy - 100 - 1300 * u;
      const r = 28 + 34 * rnd(i, 293);
      const pulse = 1 + 0.18 * Math.sin(clock * 3 + i * 2);
      const col = i % 2 ? "#ff7ad9" : "#7ff0ff";
      glow(x, y, r * 3, rgba(col, 0.35));
      ctx.fillStyle = rgba(col, 0.5);
      ctx.beginPath();
      ctx.ellipse(x, y, r * pulse, r * 0.75 / pulse, 0, Math.PI, TAU);
      ctx.fill();
      ctx.strokeStyle = rgba(col, 0.45);
      ctx.lineWidth = 3;
      for (let k = 0; k < 5; k++) {
        const tx = x - r * 0.8 + (k * r * 1.6) / 4;
        ctx.beginPath();
        ctx.moveTo(tx, y);
        ctx.quadraticCurveTo(tx + 14 * Math.sin(clock * 3 + k + i), y + r * 1.4, tx + 8 * Math.sin(clock * 2 + k), y + r * 2.6);
        ctx.stroke();
      }
    }
    ctx.restore();
  },
  // Search lights, a big screen over the roof, flares with smoke and waving flags in the stands, an LED board along the pitch.
  stadium: (px, hy) => {
    cones(hy, 640, 6, "#fffbe0", 0.045);
    const jx = wrap(px * 0.6);
    const jy = hy - 900;
    ctx.fillStyle = "#05070d";
    ctx.fillRect(jx - 230, jy - 20, 460, 270);
    ctx.fillRect(jx - 8, jy + 250, 16, 60);
    const scr = ctx.createLinearGradient(0, jy, 0, jy + 230);
    scr.addColorStop(0, "#10203f");
    scr.addColorStop(1, "#050a18");
    ctx.fillStyle = scr;
    ctx.fillRect(jx - 210, jy, 420, 230);
    ctx.fillStyle = "#ffe27a";
    ctx.font = `900 150px "Geist", "Segoe UI", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.globalAlpha = 0.75 + 0.25 * Math.sin(clock * 5);
    ctx.fillText("1 : 0", jx, jy + 120);
    ctx.globalAlpha = 1;
    glow(jx, jy + 115, 330, "rgba(255,226,122,0.25)");
    for (let i = 0; i < 4; i++) {
      const fx = wrap((i - 1.5) * 470 + 130 * rnd(i, 301) + px * 0.6);
      const fy = hy - 120 - 330 * rnd(i, 302);
      smoke(fx, fy, 5, 300, i % 2 ? "#ff8a7a" : "#c8ccd8", 0.3, i + 3);
      glow(fx, fy, 70 + 25 * Math.sin(clock * 17 + i), "rgba(255,60,40,0.95)");
      glow(fx, fy, 200, "rgba(255,80,50,0.4)");
    }
    for (let i = 0; i < 6; i++) {
      const fx = wrap((i - 2.5) * 330 + px * 0.6);
      const fy = hy - 200 - 300 * rnd(i, 311);
      const cols = [["#ffe27a", "#1d3f8a"], ["#ffffff", "#c8102e"], ["#c6ff3d", "#0c0c0c"]][i % 3];
      ctx.fillStyle = "#c8ccd8";
      ctx.fillRect(fx - 2, fy, 4, 130);
      for (let s = 0; s < 2; s++) {
        ctx.fillStyle = cols[s];
        ctx.beginPath();
        for (let k = 0; k <= 8; k++) {
          const wv = 10 * Math.sin(clock * 6 + k * 0.8 + i);
          ctx.lineTo(fx + k * 14, fy + s * 32 + wv);
        }
        for (let k = 8; k >= 0; k--) {
          const wv = 10 * Math.sin(clock * 6 + k * 0.8 + i);
          ctx.lineTo(fx + k * 14, fy + (s + 1) * 32 + wv);
        }
        ctx.fill();
      }
    }
    ctx.fillStyle = "#020306";
    ctx.fillRect(-W, hy - 46, W * 2, 46);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let k = 0; k < 18; k++) {
      const x = wrap(k * 120 - clock * 260 + px * 0.9);
      ctx.fillStyle = k % 3 ? "rgba(198,255,61,0.75)" : "rgba(255,255,255,0.85)";
      ctx.beginPath();
      ctx.moveTo(x, hy - 40);
      ctx.lineTo(x + 40, hy - 40);
      ctx.lineTo(x + 70, hy - 23);
      ctx.lineTo(x + 40, hy - 6);
      ctx.lineTo(x, hy - 6);
      ctx.lineTo(x + 30, hy - 23);
      ctx.fill();
    }
    ctx.restore();
  },
  // A neon city between the mountains (a gap round the sun), palms on the sides.
  retro: (px, hy) => {
    const sx = wrap(px * 0.3);
    for (let i = 0; i < 40; i++) {
      const x = wrap((i - 20) * 46 + px * 0.8);
      const gap = clamp(Math.abs(x - sx) / 420 - 0.5);
      if (gap <= 0) continue;
      const tall = (60 + 240 * rnd(i, 321) ** 2) * gap;
      ctx.fillStyle = "#0b0222";
      ctx.fillRect(x, hy - tall, 42, tall + 2);
      ctx.fillStyle = i % 3 ? "#ff4fd8" : "#3df2ff";
      ctx.fillRect(x, hy - tall, 42, 3);
      for (let j = 0; j < tall / 26 - 1; j++) {
        ctx.globalAlpha = rnd(i * 31 + j, 322 + Math.floor(clock * 0.7 + rnd(i, 323))) > 0.6 ? 0.8 : 0.08;
        ctx.fillRect(x + 8, hy - tall + 12 + j * 26, 8, 10);
        ctx.fillRect(x + 26, hy - tall + 12 + j * 26, 8, 10);
      }
      ctx.globalAlpha = 1;
    }
    for (const [ox, lean] of [[-480, 0.18], [-390, -0.06], [450, -0.2], [540, 0.06]] as const) {
      const x = wrap(ox + px * 0.9);
      const tall = 300 + 140 * rnd(ox, 324);
      glow(x + lean * tall, hy - tall, 260, "rgba(255,60,170,0.35)");
      palm(x, hy + 4, tall, lean, "#0a0118");
    }
  },
};
/** What floats in the air of each world: colour, climb in squares per second (negative falls), how many, and whether it blinks. */
const AIR: Record<string, [string, number, number, boolean]> = {
  night: ["#ffffff", 0.05, 40, false],
  hall: ["#ffdcae", 0.04, 45, false],
  dusk: ["#ffd58a", 0.12, 50, false],
  ice: ["#ffffff", -0.9, 90, false],
  fire: ["#ff9a3c", 0.9, 80, true],
  neon: [LIME, 0.5, 50, true],
  mono: ["#ffffff", 0.05, 40, false],
  space: ["#bcd8ff", 0.03, 40, true],
  jungle: ["#d8ff6a", 0.08, 45, true],
  deep: ["#c8f4ff", -0.1, 60, false],
  stadium: ["#fff6c8", -0.25, 50, false],
  xmas: ["#fff1c8", -0.4, 45, true],
  retro: ["#ff6ad5", 0.25, 40, true],
};
/** What lies on the ground of a world, over the board: sparkles in the snow, sun spots and leaves, light from the waves, the sun's reflection. */
const GROUND: Record<string, (cam: Cam, hy: number) => void> = {
  xmas: (cam) => scatter(cam, 110, 331, (i, x, z) => {
    const s = project(cam, x, 0, z);
    const on = Math.abs(Math.sin(clock * (2 + 2 * rnd(i, 333)) + i)) ** 6;
    if (!s || on < 0.05) return;
    const r = Math.min(40, s.s * 0.16) * on;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(s.x - r, s.y - 1.5, r * 2, 3);
    ctx.fillRect(s.x - 1.5, s.y - r, 3, r * 2);
    glow(s.x, s.y, r * 1.6, "rgba(255,250,220,0.8)");
  }),
  jungle: (cam) => {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    scatter(cam, 18, 341, (i, x, z) => onGround(cam, x, z, () => glow(0, 0, 0.6 + 0.5 * rnd(i, 343), "rgba(255,245,160,0.4)", 0.6 + 0.4 * Math.sin(clock * 0.9 + i))));
    ctx.restore();
    scatter(cam, 90, 345, (i, x, z) => onGround(cam, x, z, () => leaf(0, 0, 0.45 + 0.3 * rnd(i, 347), rnd(i, 348) * TAU, 0.14, ["#2e4a12", "#c9a227", "#1c3a10", "#b8642a"][i % 4])));
  },
  // Light from the waves above: a wobbling net over the sand.
  deep: (cam) => {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.strokeStyle = "rgba(190,250,255,0.16)";
    ctx.lineWidth = 4;
    const cx = Math.floor(cam.x);
    const cz = Math.floor(cam.z);
    for (const along of [true, false]) for (let d = -9; d <= 9; d++) {
      ctx.beginPath();
      let pen = false;
      for (let k = -9; k <= 9; k += 0.5) {
        const w = 0.22 * Math.sin(k * 2.1 + clock * 1.6 + d * 1.7) + 0.12 * Math.sin(k * 4.3 - clock * 2.2 + d);
        const p = along ? project(cam, cx + d * 0.7 + w, 0, cz + k) : project(cam, cx + k, 0, cz + d * 0.7 + w);
        if (p) pen ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y);
        pen = !!p;
      }
      ctx.stroke();
    }
    ctx.restore();
  },
  // The striped sun mirrored on the floor as a glowing streak.
  retro: (cam, hy) => {
    if (hy >= H / 2) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(-W, hy, W * 2, H);
    ctx.clip();
    ctx.translate(wrap(-cam.yaw * 900 * 0.3), hy);
    ctx.scale(0.35, 1.6);
    glow(0, 0, 600, "rgba(255,80,170,0.45)");
    ctx.restore();
  },
};
/** Dust, snow, embers or fireflies around the camera, wherever it flies. */
function motes(cam: Cam, [col, vy, n, blink]: [string, number, number, boolean], dense: number) {
  const m = (v: number, size: number) => ((v % size) + size) % size;
  for (let i = 0; i < n * dense; i++) {
    const s = project(cam, cam.x - 6 + m(rnd(i, 201) * 12 + 0.3 * Math.sin(clock * 0.7 + i) - cam.x + 6, 12), m(rnd(i, 202) * 6 + vy * clock * (0.6 + 0.8 * rnd(i, 203)), 6), cam.z - 6 + m(rnd(i, 204) * 12 - cam.z + 6, 12));
    if (s) glow(s.x, s.y, Math.min(28, s.s * 0.07), col, (blink ? 0.3 + 0.7 * Math.abs(Math.sin(clock * 3 + i * 1.7)) : 0.7) * clamp(s.d - 0.6));
  }
}

const LOOKS: Record<string, Look> = {
  // A dark hall: one warm lamp above a board of cream marble and walnut, far lights out of focus behind it.
  hall: {
    sky: null, floor: ["#d8cfbd", "#3a2415"], sun: "rgba(255,186,120,0.22)", accent: "#e9c891", ground: "#040303",
    back: (cam, hy) => {
      const g = ctx.createLinearGradient(0, hy - H * 0.7, 0, hy);
      g.addColorStop(0, "#020202");
      g.addColorStop(1, "#1a110b");
      ctx.fillStyle = g;
      ctx.fillRect(-W, -H, W * 2, H + hy);
      for (let i = 0; i < 14; i++) {
        const x = wrap(-cam.yaw * 900 * 0.5 + (rnd(i, 501) - 0.5) * W * 2.4);
        const r = 30 + 60 * rnd(i, 503);
        ctx.fillStyle = rgba(i % 3 ? "#ffb878" : "#9db7d8", 0.05 + 0.07 * rnd(i, 504));
        ctx.beginPath();
        ctx.arc(x, hy - 40 - 420 * rnd(i, 502), r, 0, TAU);
        ctx.fill();
      }
      // the lamp's cone through the dust
      soft(ctx, 48, 1, (g) => {
        const cone = g.createLinearGradient(0, hy - H * 0.9, 0, hy + H * 0.1);
        cone.addColorStop(0, "rgba(255,214,160,0.16)");
        cone.addColorStop(1, "rgba(255,214,160,0)");
        g.fillStyle = cone;
        g.beginPath();
        g.moveTo(-W * 0.3, hy - H * 0.9);
        g.lineTo(-W * 0.14, hy - H * 0.9);
        g.lineTo(W * 0.42, hy + H * 0.1);
        g.lineTo(-W * 0.4, hy + H * 0.1);
        g.fill();
      });
    },
  },
  night: { sky: null, floor: SLATE, sun: "rgba(255,60,40,0.3)", accent: LIME },
  dusk: { sky: ["#0d0724", "#5a2468", "#ff8a3c"], floor: ["#f2b77e", "#40204c"], sun: "rgba(255,200,120,0.9)", accent: "#ffd58a" },
  ice: { sky: ["#020a1c", "#0b3a6e", "#7fd6ff"], floor: ["#bfe6ff", "#0d2a4a"], sun: "rgba(170,230,255,0.85)", accent: "#7fd6ff" },
  fire: { sky: ["#0c0202", "#5a0c08", "#ff5a1e"], floor: ["#4a1a12", "#140605"], sun: "rgba(255,130,40,0.9)", accent: "#ff7a4d" },
  neon: { sky: ["#010103", "#07140a", "#3d6b12"], floor: ["#26301c", "#0a0d07"], sun: "rgba(198,255,61,0.6)", accent: LIME },
  mono: { sky: ["#000000", "#1a1a1e", "#c9c9cf"], floor: BOARD, sun: "rgba(255,255,255,0.8)", accent: "#ffffff" },
  ...WORLDS,
};
/** The 80s sun: yellow to pink, cut by dark stripes that run down and get thicker. */
function retroSun(x: number, y: number, r: number) {
  glow(x, y, r * 2.2, "rgba(255,70,160,0.5)");
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.clip();
  const g = ctx.createLinearGradient(0, y - r, 0, y + r);
  g.addColorStop(0, "#fff36b");
  g.addColorStop(0.5, "#ff8a3c");
  g.addColorStop(1, "#ff2e97");
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  ctx.fillStyle = "#16042e";
  for (let i = 0; i < 8; i++) {
    const k = (i + ((clock * 0.4) % 1)) / 8;
    ctx.fillRect(x - r, y - r * 0.15 + r * 1.15 * k, r * 2, r * (0.01 + 0.075 * k));
  }
  ctx.restore();
}
/** Glowing lines on every square's edge, far past the board. */
function grid(cam: Cam, col: string, reach = 16) {
  const cx = Math.floor(cam.x);
  const cz = Math.floor(cam.z);
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.strokeStyle = col;
  ctx.lineWidth = 3;
  for (const along of [true, false]) for (let d = -reach; d <= reach; d++) {
    ctx.globalAlpha = clamp(1.2 - Math.abs(d) / reach);
    ctx.beginPath();
    let pen = false;
    for (let s = -reach; s <= reach; s++) {
      const p = along ? project(cam, cx + d, 0, cz + s) : project(cam, cx + s, 0, cz + d);
      if (p) pen ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y);
      pen = !!p;
    }
    ctx.stroke();
  }
  ctx.restore();
}
/** Paints the shot's world (sky, light on the horizon, board) and returns its look. The shot's style options change it: accent, floor, zoom, tilt, detail. */
function stage(cam: Cam, shot: PlanShot): Look {
  const name = LOOKS[shot.look ?? ""] ? shot.look! : film ? "hall" : "night";
  const l: Look = { ...LOOKS[name], accent: shot.accent ?? LOOKS[name].accent, floor: shot.floor ?? LOOKS[name].floor };
  cam.f *= shot.zoom ?? 1;
  ctx.rotate(((shot.tilt ?? 0) * Math.PI) / 180);
  staged = true;
  boardAccent(l.accent);
  plated = l.ground === "none";
  const dense = detail();
  const hy = -Math.tan(cam.pitch) * cam.f;
  ctx.fillStyle = "#010103";
  ctx.fillRect(-W, -H, W * 2, H * 2);
  if (l.sky) {
    const sky = ctx.createLinearGradient(0, hy - H, 0, hy);
    l.sky.forEach((c, i) => sky.addColorStop([0, 0.55, 1][i], c));
    ctx.fillStyle = sky;
    ctx.fillRect(-W, -H, W * 2, H * 2);
  }
  l.back?.(cam, hy);
  if (dense) ALIVE[name]?.(-cam.yaw * 900, hy);
  glow(0, hy, W * 0.9, l.sun);
  if (plated) plate(cam, ...l.floor, l.accent);
  else {
    floor(cam, ...l.floor, 11, l.ground);
    // The horizon's light lies on the board as a soft sheen.
    if (dense && hy < H / 2) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(-W, hy, W * 2, H * 2);
      ctx.clip();
      ctx.translate(0, hy);
      ctx.scale(1, 0.45);
      glow(0, 0, W * 0.8, l.sun, 0.5);
      ctx.restore();
    }
  }
  if (dense && !plated) GROUND[name]?.(cam, hy);
  const air = dense ? AIR[name] : undefined;
  if (l.grid) grid(cam, l.grid);
  front = air || l.front ? () => {
    if (air) motes(cam, air, dense);
    l.front?.();
  } : undefined;
  return l;
}
/** The hero's and the other side's colour ("who": "b" swaps white and black; heroColor and rivalColor replace them). */
const sidesOf = (shot: PlanShot): [RGB, RGB] => {
  const [mine, theirs] = shot.who === "b" ? [BLACK, IVORY] : [IVORY, BLACK];
  return [shot.heroColor ? hex(shot.heroColor) : mine, shot.rivalColor ? hex(shot.rivalColor) : theirs];
};

/** A box in the world for a camera in front of it at x = ex: top, the side it shows, front. */
function box(cam: Cam, ex: number, x0: number, x1: number, y1: number, z0: number, z1: number, face: string, top: string) {
  const quad = (pts: [number, number, number][], col: string) => {
    const q = pts.map((p) => project(cam, ...p));
    if (q.some((p) => !p)) return;
    ctx.fillStyle = col;
    ctx.beginPath();
    for (const p of q) ctx.lineTo(p!.x, p!.y);
    ctx.fill();
  };
  quad([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], top);
  const sx = ex < x0 ? x0 : ex > x1 ? x1 : null;
  if (sx !== null) quad([[sx, 0, z0], [sx, 0, z1], [sx, y1, z1], [sx, y1, z0]], top);
  quad([[x0, 0, z0], [x1, 0, z0], [x1, y1, z0], [x0, y1, z0]], face);
}

// The two hands of the Creation of Adam (Michelangelo, public domain), cut out of a picture of the fresco: upscaled 4x, arms running on
// past the picture's edge and fading out. The left one points right, the right one points left; tips at (tipX, tipY) on the canvas.
const HAND_TIPS = { left: [1452, 204], right: [30, 144] };
const handPics = [handLeftUrl, handRightUrl].map((src) => {
  const im = new Image();
  im.src = src;
  return im;
});
const HAND_S = 0.8;
function hand(tipX: number, tipY: number, lean: number, _limp: number, age: number) {
  const left = tipX < 0;
  const [px, py] = left ? HAND_TIPS.left : HAND_TIPS.right;
  ctx.save();
  ctx.translate(tipX, tipY);
  ctx.rotate(Math.sin(age * 1.3 + tipX) * 0.012 + lean * 0.25);
  ctx.scale(HAND_S, HAND_S);
  ctx.drawImage(handPics[left ? 0 : 1], -px, -py);
  ctx.restore();
  // The badge's light on the fingertip.
  glow(tipX, tipY, 46, "rgba(120,255,240,0.35)");
}

// The app's Brilliant badge (assets/_generator/badges.py: teal disc, darker rim, two white "!") as a thick coin turning about its
// upright axis: the rim drawn as stacked discs from the hidden face to the seen one, then the face, squashed by the turn.
const BANG = (x: number) => `M${x - 5.2} 23.2 a5.2 5.2 0 0 1 10.4 0 L${x + 3.4} 48 a3.4 3.4 0 0 1 -6.8 0 Z M${x + 4.9} 57 a4.9 4.9 0 1 1 -9.8 0 a4.9 4.9 0 1 1 9.8 0 Z`;
let bangs: Path2D | undefined;
function coin(x: number, y: number, R: number, yaw: number, power: number) {
  bangs ??= new Path2D(BANG(31) + BANG(49));
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const T = R * 0.24;
  const seen = c >= 0 ? 1 : -1;
  glow(x, y, R * 2.6, "rgba(40,225,210,0.55)", power);
  const n = 14;
  for (let i = 0; i < n; i++) {
    const off = -seen * s * (T / 2) * (1 - (2 * i) / (n - 1));
    ctx.fillStyle = i % 2 ? "#0f6b68" : "#127873";
    ctx.beginPath();
    ctx.ellipse(x + off, y, Math.max(0.5, R * Math.abs(c)), R, 0, 0, TAU);
    ctx.fill();
  }
  ctx.save();
  ctx.translate(x + seen * s * (T / 2), y);
  ctx.scale(Math.max(0.02, Math.abs(c)), 1);
  ctx.fillStyle = "#14837f";
  ctx.beginPath();
  ctx.arc(0, 0, R, 0, TAU);
  ctx.fill();
  const g = ctx.createRadialGradient(-R * 0.3, -R * 0.4, R * 0.1, 0, 0, R);
  g.addColorStop(0, "#3fd6cf");
  g.addColorStop(1, "#1baca6");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, -R * 0.06, R * 0.93, 0, TAU);
  ctx.fill();
  const k = R / 40;
  ctx.save();
  ctx.scale(k, k);
  ctx.translate(-40, -40);
  ctx.fillStyle = "rgba(0,0,0,0.22)";
  ctx.translate(0, 2.2);
  ctx.fill(bangs);
  ctx.translate(0, -2.2);
  ctx.fillStyle = "#ffffff";
  ctx.fill(bangs);
  ctx.restore();
  // A shine sweeping across the face as it turns.
  ctx.beginPath();
  ctx.arc(0, 0, R, 0, TAU);
  ctx.clip();
  ctx.globalCompositeOperation = "lighter";
  const sweep = Math.sin(yaw * 1.3) * R * 1.4;
  const sh = ctx.createLinearGradient(sweep - R * 0.5, -R, sweep + R * 0.5, R);
  sh.addColorStop(0, "rgba(255,255,255,0)");
  sh.addColorStop(0.5, "rgba(255,255,255,0.35)");
  sh.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = sh;
  ctx.fillRect(-R, -R, 2 * R, 2 * R);
  ctx.restore();
}

const LIBRARY: Record<string, Shot> = {
  // The plain version: a fixed wide picture, the two hands from the left and right edges and the Brilliant coin turning in the middle.
  // No zoom, no cuts, no shake, no captions.
  spinhands: (age) => {
    ctx.fillStyle = "#120d0b";
    ctx.fillRect(-W / 2, -H / 2, W, H);
    // The pictures at the screenshot's scale (one screenshot pixel = 1.87 canvas pixels; the cut pictures are 4x). The arms run off the
    // screen edges, the fingertips stay about 330 canvas pixels apart, and the coin (radius 100) fills most of the gap.
    const k = 1.87 / 4;
    ctx.drawImage(handPics[0], -839, 41 - 204 * k, 1472 * k, 288 * k);
    ctx.drawImage(handPics[1], 153, 5 - 144 * k, 1464 * k, 328 * k);
    coin(0, 0, 100, age * 2.4, 1);
  },
  // Two painted hands reach for each other from left and right (after Michelangelo's Creation of Adam, public domain) and the app's
  // Brilliant badge spins as a coin between the fingertips; at 8 s they touch it and it flares. Hard cuts by `offset`: 0 badge close,
  // 2 wide, 4.2 right hand, 6 left hand, 7.6 the touch, 9.4 badge hero, 12 wide end card ("line; small line", y by phase).
  creation: (age, _life, text) => {
    const touch = 8;
    const at = (t: number) => (t < 2 ? 0 : t < 4.2 ? 2 : t < 6 ? 4.2 : t < 7.6 ? 6 : t < 9.4 ? 7.6 : t < 12 ? 9.4 : 12);
    const from = at(age);
    const cams: Record<number, [number, number, number]> = { 0: [0, 0, 0.78], 2: [0, 0, 1.2], 4.2: [190, -90, 1.7], 6: [-190, 90, 1.7], 7.6: [0, 0, 1.35], 9.4: [0, -10, 2.4], 12: [0, 0, 1.15] };
    const [cx, cy, z0] = cams[from];
    // Opening: a wide shot with both hands in the picture, slowly pushing in on the fingers; later shots keep their slow drift.
    const z = from === 0 ? 0.78 + 0.5 * ease(clamp(age / 2)) : z0 * (1 + 0.035 * (age - from));
    const hit = age - touch;
    // A clean backdrop: deep warm dark, lighter toward the middle, nothing else in it.
    const sky = ctx.createRadialGradient(0, 0, 80, 0, 0, H * 0.75);
    sky.addColorStop(0, "#2a2018");
    sky.addColorStop(0.45, "#120d0b");
    sky.addColorStop(1, "#050404");
    ctx.fillStyle = sky;
    ctx.fillRect(-W / 2, -H / 2, W, H);
    ctx.save();
    shake(age, hit > 0 ? 70 * clamp(1 - hit / 0.7) : 0);
    ctx.scale(z, z);
    ctx.translate(-cx, -cy);
    const power = 0.55 + 0.45 * clamp(age / touch) + (hit > 0 ? 0.8 * clamp(1 - hit / 1.5) : 0);
    glow(0, 0, 700, "rgba(255,200,140,0.16)", power);
    // The fingertips close in until they touch the badge's rim at the hit.
    const R = 78;
    // The arms cross the picture on a diagonal: the left one from below, the right one from above.
    ctx.rotate(-0.42);
    // Calm drift: the hands float a little toward and away from each other, slowly, and the arms sway; the touch still closes the gap.
    const drift = 34 * Math.sin(age * 0.9) * (1 - ease(clamp((age - touch + 1) / 1)));
    const gap = R + 14 + 170 * (1 - ease(clamp(age / touch))) + drift;
    const bob = Math.sin(age * 0.8) * 3;
    hand(-gap, 12 + bob, -0.28 + 0.03 * Math.sin(age * 0.7), 1, age);
    hand(gap, -10 - bob, 0.2 - 0.03 * Math.sin(age * 0.7), 0, age);
    // Little arcs jump the gap as the fingers come close.
    if (age > 5 && hit < 0.4) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.strokeStyle = "rgba(190,255,245,0.85)";
      ctx.lineWidth = 2.5;
      const n = Math.floor(age * 20);
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(s * gap, s < 0 ? 14 : -12);
        for (let k = 1; k <= 5; k++) ctx.lineTo(s * (gap - ((gap - R) * k) / 5), (rnd(n * 7 + k, s + 5) - 0.5) * 26);
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.rotate(0.42);
    const yaw = age * 2.4 + 5 * (1 - Math.exp(-age * 2.5)) + (hit > 0 ? 16 * (1 - Math.exp(-hit * 1.4)) : 0);
    coin(0, bob, R * (hit > 0 ? 1 + 0.25 * Math.exp(-hit * 3) : 1), yaw, power);
    // The touch: shock rings and sparks out of the badge.
    if (hit > 0 && hit < 1.6) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let r = 0; r < 3; r++) {
        const k = clamp((hit - r * 0.12) / 1.1);
        if (k <= 0 || k >= 1) continue;
        ctx.strokeStyle = `rgba(150,255,240,${0.8 * (1 - k)})`;
        ctx.lineWidth = 14 * (1 - k);
        ctx.beginPath();
        ctx.arc(0, bob, R + 900 * ease(k), 0, TAU);
        ctx.stroke();
      }
      ctx.fillStyle = "#e8fff9";
      for (let i = 0; i < 60; i++) {
        const a = rnd(i, 21) * TAU;
        const d = R + (300 + 700 * rnd(i, 22)) * hit;
        ctx.globalAlpha = clamp(1 - hit / 1.4);
        ctx.fillRect(Math.cos(a) * d, bob + Math.sin(a) * d, 5, 5);
      }
      ctx.restore();
    }
    ctx.restore();
    if (hit > 0) white(0.9 * clamp(1 - hit / 0.35));
    if (from === 0) white(0.8 * clamp(1 - age / 0.25));
    vignette(0.7);
    // No captions: only the address, small and quiet, fading in low on the end card.
    if (text) {
      ctx.globalAlpha = clamp((age - from - 0.3) / 0.5);
      ctx.fillStyle = "#f3e2c8";
      ctx.font = "600 52px Inter, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(text, 0, H * 0.3);
      ctx.globalAlpha = 1;
    }
  },
  // A giant piece shakes, glows from inside and bursts into a cloud of small pieces; hard cut wide on the burst, the small hero stands in front.
  shatter: (age, life, text, shot) => {
    const [mine, theirs] = sidesOf(shot);
    const hit = Math.min(0.7, life * 0.35);
    const t = age - hit;
    const big = pieceOf(shot.piece ?? "king");
    const cam = t < 0 ? lookAt(0.7, 0.3, -2.4 + 0.5 * age, 0, 2.6, 3, lens) : lookAt(2.2 + 0.5 * t, 1.1, -4.6, 0, 2.3, 2.4, lens);
    ctx.save();
    shake(age, t < 0 ? 10 + 50 * (age / hit) ** 2 : 100 * clamp(1 - t / 0.6));
    const l = stage(cam, shot);
    const core = project(cam, 0, 2.6, 3);
    if (core) glow(core.x, core.y, core.s * (t < 0 ? 2 + 3 * (age / hit) : 4 + 14 * t), rgba(l.accent, 0.9), t < 0 ? 0.4 + 0.6 * (age / hit) : clamp(1 - t / 0.8));
    const bits: P3[] = t < 0 ? [{ type: big, x: 0, z: 3, color: theirs, scale: 5.2, yaw: 0.4, metal: 1 }] : Array.from({ length: shot.count ?? 70 }, (_, i): P3 => {
      const a = rnd(i, 31) * TAU;
      const v = 0.8 + 3.2 * rnd(i, 32);
      const up = 1 + 6 * rnd(i, 33);
      return { type: ALL[i % 6], x: Math.cos(a) * (0.5 + v * t), y: Math.max(0, 5 * rnd(i, 34) + up * t - 5 * t * t), z: 3 + Math.sin(a) * (0.5 + v * t), color: theirs, scale: 0.5 + 0.7 * rnd(i, 35), roll: t * (3 + 6 * rnd(i, 36)), pitch: t * 4 + i, metal: 1 };
    });
    pieces(cam, [...bits, { type: pieceOf(shot.hero ?? "pawn"), x: 0, z: 0, color: mine, scale: 1.2, metal: 1 }]);
    ctx.restore();
    white(t > 0 ? clamp(1 - t / 0.22) : 0);
    if (t < 0) speed(age, l.accent, 0.5);
    vignette(0.6);
    words(text, age, -1, l.accent, -H * 0.3);
  },
  // One piece against an army: rows of the other side march at it; the camera cuts between behind the hero, high above and in the front row.
  army: (age, _l, text, shot) => {
    const [mine, theirs] = sidesOf(shot);
    const rows = Math.max(1, Math.round((shot.count ?? 77) / 11));
    const view = Math.floor(age / 0.6) % 3;
    const z0 = Math.max(1.5, 3.6 - age * 1.2);
    const cam = [() => lookAt(0.9, 1.1, -3, 0, 1, 4, lens), () => lookAt(7, 6.5, -1 + z0 * 0.5, 0, 0, z0 + 1.5, lens), () => lookAt(-0.5, 0.75, z0 + 2.1, 0.1, 0.8, -1, lens)][view]();
    ctx.save();
    shake(age, 10 + 8 * Math.abs(Math.sin(age * 12)));
    const l = stage(cam, shot);
    hero(cam, "k", 0, 0, 0, 1.3, age);
    const crowd: P3[] = [];
    for (let r = 0; r < rows; r++) for (let c = -5; c <= 5; c++) crowd.push({ type: r ? ALL[1 + ((r + c + 10) % 5)] : "p", x: c * 1.05, y: 0.12 * Math.abs(Math.sin(age * 12 + r + c)), z: z0 + r * 1.3, color: theirs, scale: 1.2, yaw: Math.PI, metal: 0.9 });
    pieces(cam, [...crowd, { type: pieceOf(shot.piece ?? "king"), x: 0, z: 0, color: mine, scale: 1.3, metal: 1 }]);
    ctx.restore();
    speed(age, l.accent, view === 1 ? 0.15 : 0.4);
    vignette(0.6);
    words(text, age, -1, l.accent, -H * 0.3);
  },
  // A full board of the other side; the hero lands in the middle and a ring runs outward that throws them all away. Cut from above to ground level on the landing.
  ripple: (age, _l, text, shot) => {
    const [mine, theirs] = sidesOf(shot);
    const land = 0.35;
    const t = age - land;
    const n = Math.max(1, Math.min(5, Math.round((Math.sqrt(shot.count ?? 80) - 1) / 2)));
    const cam = t < 0 ? lookAt(0.5, 8, -5.5, 0.5, 0, 0.8, lens) : lookAt(0.5 + Math.sin(0.3 + t * 0.5) * 7.5, 2.4, 0.5 - Math.cos(0.3 + t * 0.5) * 7.5, 0.5, 0.9, 0.5, lens);
    ctx.save();
    shake(age, t > 0 ? 90 * clamp(1 - t / 0.5) : 6);
    const l = stage(cam, shot);
    if (t > 0) for (let i = 0; i < 3; i++) slam(cam, 0.5, 0.5, t * 0.6 - i * 0.12, 2.5 + i * 1.5);
    const fall = clamp(age / land) ** 2;
    hero(cam, "q", 0.5, 0, 0.5, 1.4, age);
    const crowd: P3[] = [];
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
      if (!i && !j) continue;
      const d = Math.hypot(i, j);
      const u = Math.max(0, t - d / 9);
      crowd.push({ type: ALL[(i + j + 20) % 6], x: 0.5 + i + (i / d) * 6 * u, y: Math.max(0, 7 * u - 6 * u * u), z: 0.5 + j + (j / d) * 6 * u, color: theirs, scale: 1.1, roll: u * (5 + 4 * rnd(i + 9, j + 9)), pitch: u * 3, alpha: clamp(2.4 - u * 2), metal: 0.9 });
    }
    pieces(cam, [...crowd.filter((p) => p.alpha! > 0), { type: pieceOf(shot.piece ?? "queen"), x: 0.5, y: 7 * (1 - fall), z: 0.5, color: mine, scale: 1.4, yaw: age * 2, metal: 1 }]);
    ctx.restore();
    white(t > 0 ? clamp(1 - t / 0.2) : 0);
    if (t < 0) speed(age, l.accent, 0.5);
    vignette(0.55);
    words(text, age, -1, l.accent, -H * 0.3);
  },
  // The boss: a huge disc of light rises behind a giant black outline, the small hero stands before it; the camera sinks to the ground.
  eclipse: (age, life, text, shot) => {
    const [mine] = sidesOf(shot);
    const k = ease(age / life);
    const cam = lookAt(0.3, 1.6 - 1.25 * k, -3.6 + 0.6 * k, 0, 1.2 + 1.6 * k, 6, lens);
    ctx.save();
    shake(age, 5);
    const l = stage(cam, shot);
    const hy = -Math.tan(cam.pitch) * cam.f;
    const r = W * 0.46;
    ctx.save();
    ctx.beginPath();
    ctx.rect(-W, -H, W * 2, H + hy);
    ctx.clip();
    glow(0, hy - r * (0.2 + 0.9 * k), r * 2.4, l.sun);
    ctx.fillStyle = rgba(l.accent, 0.95);
    ctx.beginPath();
    ctx.arc(0, hy - r * (0.2 + 0.9 * k), r, 0, TAU);
    ctx.fill();
    ctx.restore();
    hero(cam, "p", 0, 0, 0, 1.2, age);
    pieces(cam, [
      { type: pieceOf(shot.piece ?? "king"), x: 0, z: 13, color: [0.015, 0.015, 0.02], scale: 10, metal: 0 },
      ...[-1, 1].map((sd): P3 => ({ type: sd < 0 ? "r" : "b", x: sd * 5.5, z: 11, color: [0.015, 0.015, 0.02], scale: 6, metal: 0 })),
      { type: pieceOf(shot.hero ?? "pawn"), x: 0, z: 0, color: mine, scale: 1.2, metal: 1 },
    ]);
    fog(age, l.accent, 0.25);
    ctx.restore();
    vignette(0.7);
    words(text, age, -1, l.accent, -H * 0.36);
  },
  // Rewind, the bridge after a hook told from the end: the burst of shatter runs backwards, the shards fly home into the giant and the camera pulls back to the start, with tape lines and a rewind sign.
  rewind: (age, life, text, shot) => {
    const [mine, theirs] = sidesOf(shot);
    const k = clamp(age / life);
    const t = 1.4 * (1 - ease(k / 0.85)); // shatter's time after the burst, running back to 0
    const big = pieceOf(shot.piece ?? "king");
    const cam = lookAt(2.2 - 1.5 * ease(k), 1.1 - 0.8 * ease(k), -4.6 + 2.2 * ease(k), 0, 2.4, 2.6, lens);
    ctx.save();
    shake(age, 4 + 14 * Math.abs(Math.sin(age * 31)));
    const l = stage(cam, shot);
    const core = project(cam, 0, 2.6, 3);
    if (core) glow(core.x, core.y, core.s * (4 + 10 * t), rgba(l.accent, 0.9), 0.3 + 0.4 * clamp(1 - t));
    const bits: P3[] = t <= 0.02 ? [{ type: big, x: 0, z: 3, color: theirs, scale: 5.2, yaw: 0.4, metal: 1 }] : Array.from({ length: shot.count ?? 70 }, (_, i): P3 => {
      const a = rnd(i, 31) * TAU;
      const v = 0.8 + 3.2 * rnd(i, 32);
      const up = 1 + 6 * rnd(i, 33);
      return { type: ALL[i % 6], x: Math.cos(a) * (0.5 + v * t), y: Math.max(0, 5 * rnd(i, 34) + up * t - 5 * t * t), z: 3 + Math.sin(a) * (0.5 + v * t), color: theirs, scale: 0.5 + 0.7 * rnd(i, 35), roll: t * (3 + 6 * rnd(i, 36)), pitch: t * 4 + i, metal: 1 };
    });
    pieces(cam, [...bits, { type: pieceOf(shot.hero ?? "pawn"), x: 0, z: 0, color: mine, scale: 1.2, metal: 1 }]);
    ctx.restore();
    ctx.fillStyle = "rgba(0,0,0,0.18)";
    for (let y = -H / 2 + ((age * 900) % 8); y < H / 2; y += 8) ctx.fillRect(-W / 2, y, W, 3);
    const bar = ((age * 1.7) % 1.2) * H - H * 0.6;
    ctx.fillStyle = "rgba(255,255,255,0.08)";
    ctx.fillRect(-W / 2, bar, W, 46);
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    for (const dx of [0, 46]) {
      ctx.beginPath();
      ctx.moveTo(-W * 0.38 + dx, -H * 0.36);
      ctx.lineTo(-W * 0.38 + dx + 44, -H * 0.36 - 30);
      ctx.lineTo(-W * 0.38 + dx + 44, -H * 0.36 + 30);
      ctx.fill();
    }
    speed(age, l.accent, 0.25);
    vignette(0.65);
    words(text, age, -1, l.accent, -H * 0.3);
  },
  // Hush, the calm before the peak: everything stops, the camera creeps in on the hero in the dark, the giant behind it breathes, its eyes light up on two heartbeats; the last moment whips away.
  hush: (age, life, text, shot) => {
    const [mine] = sidesOf(shot);
    const k = clamp(age / life);
    const beat = Math.max(Math.exp(-(((k - 0.3) / 0.05) ** 2)), Math.exp(-(((k - 0.6) / 0.05) ** 2)));
    const whip = clamp((k - 0.86) / 0.14);
    const cam = lookAt(0.55 - 0.3 * k + 3 * whip * whip, 0.35 + 0.1 * beat, -2.8 + 1.2 * ease(k), 0, 1.7 + 1.2 * whip, 3, lens * (1 + 0.04 * beat));
    ctx.save();
    shake(age, 2 + 10 * beat);
    const l = stage(cam, shot);
    white(0.3 * (1 - beat), "#000000");
    const eyes = [-0.55, 0.55].map((dx) => project(cam, dx * 0.7, 4.9 + 0.15 * Math.sin(age * 2.2), 5.2));
    pieces(cam, [
      { type: pieceOf(shot.hero ?? "queen"), x: 0, y: 0.15 * Math.sin(age * 2.2), z: 6, color: [0.015, 0.015, 0.02], scale: 6.5, metal: 0 },
      { type: pieceOf(shot.piece ?? "king"), x: 0, z: 0, color: mine, scale: 1.3, metal: 1 },
    ]);
    for (const e of eyes) if (e) glow(e.x, e.y, Math.max(18, e.s * 0.35), "rgba(255,45,30,1)", 0.25 + 0.75 * beat);
    const me = project(cam, 0, 0.8, 0);
    if (me) glow(me.x, me.y, me.s * 1.6, rgba(l.accent, 0.5), 0.2 + 0.5 * beat);
    ctx.restore();
    if (whip > 0) speed(age, l.accent, whip);
    vignette(0.85 - 0.2 * beat);
    words(text, age, -1, l.accent, -H * 0.3);
  },
  // Two pieces face each other; the cuts jump between them, closer every time, then both charge and the picture goes white.
  standoff: (age, life, text, shot) => {
    const [mine, theirs] = sidesOf(shot);
    const k = clamp(age / life) * 6;
    const view = Math.min(5, Math.floor(k));
    const rush = view === 5 ? ease(k - 5) : 0;
    const zm = 2.3 * rush;
    const zt = 5 - 2.3 * rush;
    const cam = [
      () => lookAt(4.4, 0.7, 2.5, 0, 0.8, 2.5, lens),
      () => lookAt(0.9, 0.75, -1.6, 0, 0.8, 0, lens),
      () => lookAt(-0.9, 0.75, 6.6, 0, 0.8, 5, lens),
      () => lookAt(0.4, 0.95, -0.9, 0, 0.9, 0, lens),
      () => lookAt(-0.4, 0.95, 5.9, 0, 0.9, 5, lens),
      () => lookAt(5.2 - 1.5 * rush, 0.5, 2.5, 0, 0.8, 2.5, lens),
    ][view]();
    ctx.save();
    shake(age, 6 + 40 * rush);
    const l = stage(cam, shot);
    hero(cam, "k", 0, 0, zm, 1.3, age);
    const foe = project(cam, 0, 0.8, zt);
    if (foe) glow(foe.x, foe.y, foe.s * 2, "rgba(255,50,35,0.55)");
    pieces(cam, [
      { type: pieceOf(shot.piece ?? "king"), x: 0, z: zm, color: mine, scale: 1.3, yaw: Math.PI, metal: 1, pitch: -0.25 * rush },
      { type: pieceOf(shot.hero ?? shot.piece ?? "king"), x: 0, z: zt, color: theirs, scale: 1.3, metal: 1, pitch: -0.25 * rush },
    ]);
    ctx.restore();
    if (view === 5) speed(age, l.accent, 0.7);
    white(view === 5 ? clamp((k - 5.75) * 4) : 0);
    vignette(0.65);
    words(text, age, -1, l.accent, -H * 0.3);
  },
  // Arrival: rings of light open on the board, a column of light stands in them and the piece comes down inside it; cut from the side to straight above.
  portal: (age, life, text, shot) => {
    const [mine] = sidesOf(shot);
    const top = age > life * 0.55;
    const cam = top ? lookAt(0.2, 7.5, -1.2, 0, 0, 0.2, lens) : lookAt(Math.sin(age * 0.8) * 3.4, 0.4, -Math.cos(age * 0.8) * 3.4, 0, 1.3, 0, lens);
    ctx.save();
    shake(age, 6);
    const l = stage(cam, shot);
    const g0 = project(cam, 0, 0, 0)!;
    const g1 = project(cam, 0, 9, 0);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.strokeStyle = l.accent;
    for (let i = 0; i < 4; i++) {
      const u = (age * 0.9 + i / 4) % 1;
      ctx.globalAlpha = 1 - u;
      ctx.lineWidth = g0.s * 0.12 * (1 - u) + 2;
      ctx.beginPath();
      ctx.ellipse(g0.x, g0.y, g0.s * (0.6 + 2.6 * u), g0.s * (0.6 + 2.6 * u) * Math.max(0.14, Math.abs(Math.sin(cam.pitch))), 0, 0, TAU);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    if (g1 && !top) {
      const beam = ctx.createLinearGradient(g0.x - g0.s * 0.8, 0, g0.x + g0.s * 0.8, 0);
      beam.addColorStop(0, rgba(l.accent, 0));
      beam.addColorStop(0.5, rgba(l.accent, 0.55 + 0.15 * Math.sin(age * 20)));
      beam.addColorStop(1, rgba(l.accent, 0));
      ctx.fillStyle = beam;
      ctx.fillRect(g0.x - g0.s * 0.8, -H, g0.s * 1.6, g0.y + H);
    }
    ctx.fillStyle = l.accent;
    for (let i = 0; i < 40; i++) {
      const u = (rnd(i, 41) + age * (0.4 + 0.5 * rnd(i, 42))) % 1;
      const s = project(cam, Math.cos(i * 2.4) * (0.4 + rnd(i, 43)), 5 * u, Math.sin(i * 2.4) * (0.4 + rnd(i, 43)));
      if (!s) continue;
      ctx.globalAlpha = 1 - u;
      ctx.fillRect(s.x, s.y, 8, 8);
    }
    ctx.restore();
    glow(g0.x, g0.y, g0.s * 2.6, rgba(l.accent, 0.7));
    const y = 6 * (1 - ease(age / (life * 0.5))) + 0.35 + 0.1 * Math.sin(age * 3);
    pieces(cam, [{ type: pieceOf(shot.piece ?? "queen"), x: 0, y, z: 0, color: mine, scale: 1.6, yaw: age * 2.2, metal: 1 }]);
    ctx.restore();
    vignette(0.6);
    words(text, age, -1, l.accent, top ? H * 0.3 : -H * 0.32);
  },
  // No gravity: pieces of both colours drift and tumble around the floating hero while the camera circles; then gravity returns and everything slams down, cut wide.
  zerog: (age, life, text, shot) => {
    const [mine, theirs] = sidesOf(shot);
    const dropAt = life * 0.6;
    const t = age - dropAt;
    const cam = t < 0 ? lookAt(Math.sin(age * 0.7) * 4.2, 0.5, 1 - Math.cos(age * 0.7) * 4.2, 0, 1.9, 1, lens) : lookAt(3.6, 2.6, -5, 0, 0.6, 1.4, lens);
    ctx.save();
    const down = (i: number) => Math.max(0, t - 0.03 * (i % 9));
    const n = shot.count ?? 26;
    const land = (y0: number, i: number) => Math.sqrt(y0 / 14) + 0.03 * (i % 9);
    shake(age, t > 0 ? 80 * clamp(1 - (t - 0.35) / 0.5) * clamp(t * 6) : 5);
    const l = stage(cam, shot);
    const float: P3[] = Array.from({ length: n }, (_, i): P3 => {
      const a = i * 2.4 + age * 0.25 * (i % 2 ? 1 : -1);
      const r = 1.8 + 3.2 * rnd(i, 111);
      const y0 = 0.6 + 4.6 * rnd(i, 112) + 0.25 * Math.sin(age * 1.3 + i);
      const y = Math.max(0, y0 - 14 * down(i) ** 2);
      const spin = y > 0 ? 1 : 0;
      if (t > 0) slam(cam, Math.cos(a) * r, 1 + Math.sin(a) * r, t - land(y0, i), 0.8);
      return { type: ALL[i % 6], x: Math.cos(a) * r, y, z: 1 + Math.sin(a) * r, color: i % 3 ? theirs : mine, scale: 0.8 + 0.6 * rnd(i, 113), roll: spin * (age * (0.5 + rnd(i, 114)) + i), pitch: spin * (age * 0.7 + i * 2), metal: 1 };
    });
    const hy0 = 1.3 + 0.2 * Math.sin(age * 1.6);
    const hy = Math.max(0, hy0 - 14 * Math.max(0, t) ** 2);
    hero(cam, "q", 0, hy, 1, 1.5, age);
    pieces(cam, [...float, { type: pieceOf(shot.piece ?? "king"), x: 0, y: hy, z: 1, color: mine, scale: 1.5, yaw: age * 0.8, roll: hy > 0 ? 0.25 * Math.sin(age * 1.1) : 0, metal: 1 }]);
    ctx.restore();
    white(t > 0.25 ? 0.7 * clamp(1 - (t - 0.3) / 0.2) : 0);
    if (t > 0 && t < 0.4) speed(age, l.accent, 0.6);
    vignette(0.55);
    words(text, age, -1, l.accent, -H * 0.3);
  },
  // A gift box shakes on the board; the lid flies off, light bursts out and the piece rises from it. Cut close from below on the opening.
  gift: (age, life, text, shot) => {
    const [mine] = sidesOf(shot);
    const open = Math.min(0.9, life * 0.35);
    const t = age - open;
    const cam = t < 0 ? lookAt(2.4 - 0.5 * age, 1.3, -3.3, 0, 0.7, 0, lens) : lookAt(Math.sin(0.4 + t * 0.5) * 3.8, 0.7, -Math.cos(0.4 + t * 0.5) * 3.8, 0, 1.6, 0, lens);
    ctx.save();
    shake(age, t < 0 ? 4 + 26 * (age / open) ** 2 : 70 * clamp(1 - t / 0.5));
    const l = stage(cam, shot);
    const jig = t < 0 ? 0.06 * Math.sin(age * 40) * (age / open) : 0;
    const R = 0.62;
    const top = 0.95;
    const at = (x: number, y: number, z: number) => project(cam, x * Math.cos(jig) - z * Math.sin(jig), y, x * Math.sin(jig) + z * Math.cos(jig));
    const quad = (pts: [number, number, number][], col: string) => {
      const q = pts.map((p) => at(...p));
      if (q.some((p) => !p)) return;
      ctx.fillStyle = col;
      ctx.beginPath();
      for (const p of q) ctx.lineTo(p!.x, p!.y);
      ctx.fill();
    };
    // Four walls, each with a ribbon down its middle; the two far ones go behind the piece, the two near ones in front of it.
    const walls = [0, 1, 2, 3].map((i) => {
      const [c, sn] = [Math.cos((i * Math.PI) / 2), Math.sin((i * Math.PI) / 2)];
      const p = (u: number, y: number): [number, number, number] => [c * R - sn * u, y, sn * R + c * u];
      return { d: Math.hypot(c * R - cam.x, sn * R - cam.z), draw: () => {
        quad([p(-R, 0), p(R, 0), p(R, top), p(-R, top)], ["#c21f2e", "#9c1522", "#b01b28", "#8a121d"][i]);
        quad([p(-0.16, 0), p(0.16, 0), p(0.16, top), p(-0.16, top)], l.accent);
      } };
    }).sort((a, b) => b.d - a.d);
    walls.slice(0, 2).forEach((w) => w.draw());
    const s = project(cam, 0, top, 0)!;
    if (t > 0) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.translate(s.x, s.y);
      ctx.rotate(t * 0.5);
      ctx.fillStyle = rgba(l.accent, 0.12);
      for (let i = 0; i < 12; i++) {
        ctx.rotate(TAU / 12);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(-s.s * 0.35, -H);
        ctx.lineTo(s.s * 0.35, -H);
        ctx.fill();
      }
      ctx.restore();
      glow(s.x, s.y, s.s * (2 + 1.5 * clamp(1 - t)), rgba(l.accent, 0.9));
      pieces(cam, [{ type: pieceOf(shot.piece ?? "queen"), x: 0, y: 0.1 + 1.3 * ease(t / 0.7) + 0.08 * Math.sin(age * 3), z: 0, color: mine, scale: 1.6, yaw: t * 2, metal: 1 }]);
    }
    walls.slice(2).forEach((w) => w.draw());
    // The lid: on the box, then thrown up and away, turning.
    const ly = top + (t > 0 ? 9 * t : 0);
    const lx = t > 0 ? 2.5 * t : 0;
    const tilt = t > 0 ? t * 5 : 0;
    const lid = (u: number, v: number): [number, number, number] => [lx + u * Math.cos(tilt), ly + 0.02 + u * Math.sin(tilt), v];
    if (t < 0.9) {
      quad([lid(-R - 0.08, -R - 0.08), lid(R + 0.08, -R - 0.08), lid(R + 0.08, R + 0.08), lid(-R - 0.08, R + 0.08)], "#d92a3a");
      quad([lid(-0.16, -R - 0.08), lid(0.16, -R - 0.08), lid(0.16, R + 0.08), lid(-0.16, R + 0.08)], l.accent);
      quad([lid(-R - 0.08, -0.16), lid(R + 0.08, -0.16), lid(R + 0.08, 0.16), lid(-R - 0.08, 0.16)], l.accent);
    }
    ctx.restore();
    white(t > 0 ? clamp(1 - t / 0.2) : 0);
    vignette(0.55);
    words(text, age, -1, l.accent, -H * 0.32);
  },
  // Ambush: the hero stands alone, pairs of eyes open in the dark around it; then the others leap in from all sides and land in a ring. Cut to above on the leap.
  ambush: (age, life, text, shot) => {
    const [mine, theirs] = sidesOf(shot);
    const spring = Math.min(1.2, life * 0.5);
    const t = age - spring;
    const n = shot.count ?? 8;
    const cam = t < 0 ? lookAt(0.8 * Math.sin(age * 0.8), 0.7, -3.4 + 0.5 * age, 0, 0.85, 0, lens) : lookAt(0.6, 3.3, -5.6, 0, 0.7, 0.4, lens);
    ctx.save();
    shake(age, t > 0 ? 70 * clamp(1 - (t - 0.3) / 0.5) * clamp(t * 5) : 4);
    const l = stage(cam, shot);
    if (t < 0) white(0.62, "#000000");
    hero(cam, "k", 0, 0, 0, 1.3, age);
    const pack: P3[] = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + 0.5;
      const k = clamp((t - i * 0.05) / 0.3);
      const r = 7 - 4.8 * ease(k);
      if (t < 0) {
        // Eyes in the dark between the trees; they open one after the other, the first with the first frame, and blink.
        const hy = -Math.tan(cam.pitch) * cam.f;
        const ex = (((i * 0.37 + 0.18) % 1) - 0.5) * W * 0.9;
        const ey = hy - 70 - 380 * rnd(i, 121);
        const openK = clamp((age - (i * spring * 0.8) / n + 0.05) / 0.1) * (Math.sin(age * 4 + i * 5) > -0.92 ? 1 : 0.05);
        if (Math.abs(ex) > 130) for (const sd of [-1, 1]) {
          glow(ex + sd * 30, ey, 42, "rgba(255,50,25,1)", openK);
          glow(ex + sd * 30, ey, 13, "rgba(255,240,200,1)", openK);
        }
      } else {
        slam(cam, Math.sin(a) * 2.2, Math.cos(a) * 2.2, t - i * 0.05 - 0.3, 0.9);
        pack.push({ type: ALL[1 + (i % 5)], x: Math.sin(a) * r, y: 3.2 * Math.sin(k * Math.PI), z: Math.cos(a) * r, color: theirs, scale: 1.25, yaw: a + Math.PI, roll: (1 - k) * 1.2, metal: 1 });
      }
    }
    pieces(cam, [...pack, { type: pieceOf(shot.piece ?? "king"), x: 0, z: 0, color: mine, scale: 1.3, yaw: Math.PI, metal: 1 }]);
    ctx.restore();
    white(t > 0 ? clamp(1 - t / 0.12) : 0);
    if (t > 0 && t < 0.5) speed(age, l.accent, 0.5);
    vignette(t < 0 ? 0.85 : 0.55);
    words(text, age, -1, l.accent, -H * 0.3);
  },
  // One scene, one action, cut on its beats: a pack leaps in around the hero; it jumps from piece to piece and bursts one per beat (the count of those left
  // punches in), the last four rush it and one slam throws them, the giant stomps closer, the hero leaps at its head and it bursts; address ("hook; address").
  hunt: (age, _life, text, shot) => {
    const [mine, theirs] = sidesOf(shot);
    const b = shot.beat ?? 0.4;
    const n = Math.max(5, shot.count ?? 10);
    const m = n - 4;
    const R = 3.3;
    const spot = (j: number): [number, number] => [Math.sin((j / n) * TAU + 0.3) * R, Math.cos((j / n) * TAU + 0.3) * R];
    // Singles die in an order that jumps across the ring; the rest rush.
    const order = Array.from({ length: n }, (_, i) => (i * 3) % n).filter((j, i, a) => a.indexOf(j) === i);
    for (let j = 0; order.length < n; j++) if (!order.includes(j)) order.push(j);
    const hookEnd = 4 * b;
    const L = (i: number) => hookEnd + (i + 1) * b;
    const rushFrom = L(m - 1) + b / 2;
    const slamAt = L(m) + b;
    const stomp = (i: number) => slamAt + (i + 1) * b;
    const leapAt = stomp(2);
    const hit = leapAt + b;
    const end = hit + 2 * b;
    const QZ = (t: number) => 9.5 - 1.5 * clamp((t - slamAt) / b) - 1.5 * clamp((t - stomp(0)) / b) - 1.5 * clamp((t - stomp(1)) / b);
    // The hero: rests half a beat on every square it took, then flies half a beat to the next.
    const stops: [number, number, number][] = [[0, 0, 0], ...order.slice(0, m).map((j, i): [number, number, number] => [L(i), ...spot(j)]), [L(m), 0, 0]];
    let hx = 0, hy = 0, hz = 0, fly = 0, hyaw = Math.PI;
    for (let i = 1; i < stops.length; i++) {
      const k = clamp((age - (stops[i][0] - b / 2)) / (b / 2));
      if (k <= 0) break;
      const [, x0, z0] = stops[i - 1];
      const [, x1, z1] = stops[i];
      hx = x0 + (x1 - x0) * k; hz = z0 + (z1 - z0) * k; hy = 1.8 * Math.sin(k * Math.PI); fly = k < 1 ? 1 : 0;
      hyaw = Math.atan2(x1 - x0, z1 - z0);
    }
    if (age > slamAt - b * 0.3 && age < slamAt) hy = 1.2 * (1 - (slamAt - age) / (b * 0.3)) ** 0.5 * ((slamAt - age) / (b * 0.3)) * 4;
    if (age > leapAt) {
      const k = clamp((age - leapAt) / b);
      const d = clamp((age - hit) / b);
      hx = 0; hz = (QZ(hit) - 0.6) * k * (1 - d); hy = (7 * k + 2 * Math.sin(k * Math.PI)) * (1 - d * d); fly = d < 1 ? 1 : 0; hyaw = 0;
    }
    // Which single is next, and the camera of its half beat of flight plus half beat of burst.
    const cut = Math.floor((age - hookEnd - b / 2) / b);
    let cam: Cam;
    if (age < 2 * b) cam = lookAt(2.6 * Math.sin(0.5 + age * 1.4), 0.55, -2.6 * Math.cos(0.5 + age * 1.4), 0, 1, 0, lens);
    else if (age < hookEnd + b / 2) cam = lookAt(0.8, 3.6, -6.4 + 0.8 * (age - 2 * b), 0, 1.9, 3, lens);
    else if (cut < m) {
      const [, x0, z0] = stops[cut];
      const [, x1, z1] = stops[cut + 1];
      const d = Math.hypot(x1 - x0, z1 - z0) || 1;
      const dx = (x1 - x0) / d, dz = (z1 - z0) / d;
      const u = age - (hookEnd + b / 2 + cut * b);
      cam = [
        () => lookAt(x1 + dx * 2.6 - dz * 0.9, 0.5, z1 + dz * 2.6 + dx * 0.9, x1 - dx * 0.6, 1.2, z1 - dz * 0.6, lens),
        () => lookAt(x1 + 0.4, 7 - 2 * u, z1 - 2.6, x1, 0.3, z1, lens),
        () => lookAt((x0 + x1) / 2 - dz * (4.6 - u), 0.6, (z0 + z1) / 2 + dx * (4.6 - u), x1, 0.9, z1, lens),
      ][cut % 3]();
    } else if (age < slamAt) {
      const a = 0.4 + (age - rushFrom) * 1.6;
      cam = lookAt(5 * Math.sin(a), 1.1, -5 * Math.cos(a), 0, 1.1, 0, lens);
    } else if (age < slamAt + b) cam = lookAt(0.5, 5.5, -4.6, 0, 0, 0.6, lens);
    else if (age < leapAt) cam = lookAt(0.8, 0.35, -2.7, 0, 3.4, 4, lens);
    else if (age < hit) cam = lookAt(9, 2.4, -1, 0, 4.2, 3, lens);
    else if (age < end) cam = lookAt(1.6 + 0.5 * (age - hit), 0.9, -4.2, 0, 3, 3.6, lens);
    else cam = lookAt(Math.sin(0.5 + (age - end) * 0.5) * 3.6, 0.45, -Math.cos(0.5 + (age - end) * 0.5) * 3.6, 0, 1.25, 0, lens);

    // What shakes the ground: every landing, the slam, the stomps, the burst.
    const hits = [...stops.slice(1).map((s) => s[0]), slamAt, stomp(0), stomp(1), stomp(2), hit];
    const since = Math.min(...hits.map((h) => (age >= h ? age - h : 9)));
    ctx.save();
    shake(age, 8 + (age >= slamAt ? 90 : 55) * clamp(1 - since / 0.25));
    const l = stage(cam, shot);
    const list: P3[] = [];
    const chips = (x: number, y: number, z: number, t: number, count: number, seed: number, force: number, size = 1) => {
      for (let c = 0; c < count; c++) {
        const a = rnd(c, seed) * TAU;
        const v = force * (0.5 + rnd(c, seed + 1));
        const py = y + (2 + 5 * rnd(c, seed + 2)) * t - 6 * t * t;
        if (py < 0 && t > 1.2) continue;
        list.push({ type: ALL[c % 6], x: x + Math.cos(a) * v * t, y: Math.max(0, py), z: z + Math.sin(a) * v * t, color: theirs, scale: size * (0.28 + 0.3 * rnd(c, seed + 3)), roll: t * (4 + 8 * rnd(c, seed + 4)), pitch: t * 5 + c, metal: 1 });
      }
    };
    order.forEach((j, i) => {
      const [x, z] = spot(j);
      const yaw = Math.atan2(hx - x, hz - z);
      const type = ALL[1 + (j % 5)];
      const arrive = clamp((age + 0.25 - (j / n) * 1.4 * b) / 0.25);
      if (i < m) {
        const t = age - L(i);
        if (t >= 0) {
          slam(cam, x, z, t, 1.3);
          chips(x, 0.6, z, t, 9, 300 + j * 7, 2.6);
          return;
        }
        slam(cam, x, z, age + 0.25 - (j / n) * 1.4 * b - 0.25, 0.9);
        list.push({ type, x: x * (1 + 1.6 * (1 - arrive)), y: 2.6 * Math.sin(arrive * Math.PI) + 0.1 * Math.abs(Math.sin(age * 9 + j)), z: z * (1 + 1.6 * (1 - arrive)), color: theirs, scale: 1.2, yaw, roll: (1 - arrive) * 1.1, metal: 1 });
        return;
      }
      // The rush: off fast, then almost frozen in the air above the hero; the slam throws them out.
      const k = clamp((age - rushFrom) / (slamAt - rushFrom));
      const near = 1 - 0.62 * (1 - (1 - k) ** 3);
      const out = Math.max(0, age - slamAt);
      const far = near + 2.4 * out;
      if (out > 1.1) return;
      slam(cam, x, z, age + 0.25 - (j / n) * 1.4 * b - 0.25, 0.9);
      list.push({ type, x: x * (age < rushFrom ? 1 + 1.6 * (1 - arrive) : far), y: age < rushFrom ? 2.6 * Math.sin(arrive * Math.PI) : 2.2 * Math.sin(Math.min(1, k * 1.2) * Math.PI * 0.6) + 7 * out - 6 * out * out, z: z * (age < rushFrom ? 1 + 1.6 * (1 - arrive) : far), color: theirs, scale: 1.2, yaw, roll: out * 7 + (age < rushFrom ? (1 - arrive) * 1.1 : 0.5 * k), pitch: out * 4, alpha: clamp(2.2 - out * 2), metal: 1 });
    });
    for (let i = 0; i < 3; i++) slam(cam, 0, 0, (age - slamAt) * 0.6 - i * 0.1, 2.5 + i * 1.5);
    // The giant: waits in the trees with burning eyes, then comes one stomp per beat.
    const qz = QZ(age);
    const qk = [slamAt, stomp(0), stomp(1)].map((s) => clamp((age - s) / b)).find((k) => k > 0 && k < 1) ?? 0;
    const big = pieceOf(shot.hero ?? "queen");
    if (age < hit) {
      for (let i = 0; i < 3; i++) slam(cam, 0, qz, age - stomp(i), 3.5);
      list.push({ type: big, x: 0, y: 1.6 * Math.sin(qk * Math.PI), z: qz, color: theirs, scale: 6.5, yaw: Math.PI, pitch: age > stomp(2) ? -0.25 * clamp((age - stomp(2)) / b) : 0, metal: 1 });
    } else chips(0, 4, qz, age - hit, 70, 900, 4.6, 2.4);
    const core = project(cam, 0, 7.6, qz);
    if (core && age < hit) for (const sd of [-1, 1]) {
      glow(core.x + sd * core.s * 0.45, core.y, core.s * 0.5, "rgba(255,50,25,1)", 0.9);
      glow(core.x + sd * core.s * 0.45, core.y, core.s * 0.16, "rgba(255,240,200,1)");
    }
    if (core && age >= hit) glow(core.x, core.y, core.s * (4 + 14 * (age - hit)), rgba(l.accent, 0.9), clamp(1 - (age - hit) / 0.8));
    hero(cam, "k", hx, hy, hz, 1.3, age);
    list.push({ type: pieceOf(shot.piece ?? "king"), x: hx, y: hy, z: hz, color: mine, scale: 1.3, yaw: hyaw, pitch: fly * 0.45, metal: 1 });
    pieces(cam, list.filter((p) => (p.alpha ?? 1) > 0));
    ctx.restore();
    white(clamp(1 - since / (age >= hit ? 0.22 : 0.09)) * (since < 9 ? 1 : 0) * (age >= slamAt ? 1 : 0.7));
    if (fly) speed(age, l.accent, 0.45);
    vignette(0.6);
    const [hook, site] = text.split(";").map((s) => s.trim());
    const dead = stops.slice(1, m + 1).filter((s) => age >= s[0]).length;
    const label = age < 2 * b ? hook : age >= end ? `;${site ?? ""}` : age >= slamAt && age < slamAt + b * 0.7 ? "0" : dead && age < slamAt && age - L(dead - 1) < b * 0.6 ? String(n - dead) : "";
    const from = age >= end ? end - 0.3 : age >= slamAt ? slamAt : dead ? L(dead - 1) : -1;
    words(label, age, from, l.accent, age >= end ? H * 0.25 : -H * 0.3);
  },
  // The walk-out: from the dark players' tunnel the hero walks toward the bright arch, past a lane of the other side; hard cut with a flash to the front, low, the floodlights behind it.
  walkout: (age, life, text, shot) => {
    const [mine, theirs] = sidesOf(shot);
    const out = life * 0.5;
    const t = age - out;
    const z = age * 2.2;
    const cam = t < 0 ? lookAt(0.25, 0.9, z - 2.7, 0, 1.3, z + 6, lens) : lookAt(Math.sin(t * 0.7) * 1.3, 0.35, z + 3.3, 0, 1.5, z, lens);
    ctx.save();
    shake(age, 5 + 5 * Math.abs(Math.sin(age * 9)));
    const l = stage(cam, shot);
    hero(cam, "k", 0, 0, z, 1.4, age);
    const lane: P3[] = [];
    for (let i = 0; i < Math.max(1, Math.round((shot.count ?? 16) / 2)); i++) for (const sd of [-1, 1]) lane.push({ type: ALL[1 + (i % 5)], x: sd * 1.7, y: 0.25 * clamp(1 - Math.abs(2 + i * 1.5 - z)) , z: 2 + i * 1.5, color: theirs, scale: 1.1, yaw: -sd * Math.PI / 2, metal: 0.9 });
    pieces(cam, [...lane, { type: pieceOf(shot.piece ?? "king"), x: 0, y: 0.06 * Math.abs(Math.sin(age * 10)), z, color: mine, scale: 1.4, yaw: t < 0 ? 0 : Math.PI, metal: 1 }]);
    ctx.restore();
    if (t < 0) {
      // The tunnel: black around an arch that grows as the hero nears the pitch.
      const w = W * (0.27 + 0.45 * (age / out) ** 2);
      const top = H * (0.02 - 0.3 * (age / out) ** 2);
      ctx.fillStyle = "#020203";
      ctx.beginPath();
      ctx.rect(-W, -H, W * 2, H * 2);
      ctx.moveTo(-w, H);
      ctx.lineTo(-w, top);
      ctx.arc(0, top, w, Math.PI, 0);
      ctx.lineTo(w, H);
      ctx.fill("evenodd");
      glow(0, top, w * 1.6, rgba(l.accent, 0.25));
    }
    white(t > 0 ? clamp(1 - t / 0.2) : 0);
    vignette(0.6);
    words(text, age, -1, l.accent, -H * 0.3);
  },
  // The knock-out: the small hero charges a giant on the pitch; on the hit, hard cut wide and the giant flies spinning into the stands.
  knockout: (age, life, text, shot) => {
    const [mine, theirs] = sidesOf(shot);
    const hit = Math.min(0.45, life * 0.25);
    const t = age - hit;
    const hz = -3 + 5 * clamp(age / hit) ** 2;
    const u = Math.max(0, t);
    const [tx, ty, tz] = [1.2 * u, Math.max(0, 9 * u - 3.4 * u * u), 3.3 + 9 * u];
    const cam = t < 0 ? lookAt(0.7, 0.5, hz - 2.2, 0, 1.7, 3.3, lens) : lookAt(-5.4, 0.9, -3.2, tx * 0.6, 1.2 + ty * 0.55, 2 + (tz - 3.3) * 0.5, lens);
    ctx.save();
    shake(age, t < 0 ? 12 : 110 * clamp(1 - t / 0.5));
    const l = stage(cam, shot);
    if (t > 0) for (let i = 0; i < 3; i++) slam(cam, 0, 2.6, t * 0.7 - i * 0.1, 2 + i);
    hero(cam, "k", 0, 0, hz, 1.2, age);
    const far = project(cam, tx, ty + 2, tz);
    if (far && t > 0) glow(far.x, far.y, far.s * 3, rgba(l.accent, 0.8), clamp(1.4 - t));
    pieces(cam, [
      { type: pieceOf(shot.piece ?? "king"), x: tx, y: ty, z: tz, color: theirs, scale: 2.8, roll: u * 7, pitch: u * 4, metal: 1 },
      { type: pieceOf(shot.hero ?? "pawn"), x: 0, z: hz, color: mine, scale: 1.2, pitch: t < 0 ? 0.3 : 0, metal: 1 },
    ]);
    ctx.restore();
    white(t > 0 ? clamp(1 - t / 0.2) : 0);
    if (t < 0) speed(age, l.accent, 0.7);
    vignette(0.55);
    words(text, age, -1, l.accent, -H * 0.3);
  },
  // The wave: a stand full of pieces on rising steps, a wave runs through them and the camera rides along with it; cut to the hero on the pitch from low behind, the stand towering over it.
  wave: (age, life, text, shot) => {
    const [mine, theirs] = sidesOf(shot);
    const rows = Math.max(2, Math.min(6, Math.round((shot.count ?? 68) / 17)));
    const close = age > life * 0.55;
    const wx = ((age * 9) % 22) - 11;
    const ex = close ? 0.9 : wx * 0.45;
    const cam = close ? lookAt(ex, 0.3, -2.7, 0, 2, 4, lens) : lookAt(ex, 2.6, -4.6, wx * 0.6, 2.2, 7, lens);
    ctx.save();
    shake(age, 5);
    const l = stage(cam, shot);
    for (let r = rows - 1; r >= 0; r--) box(cam, ex, -10.5, 10.5, (r + 1) * 0.8, 5.35 + r * 1.3, 6.65 + r * 1.3, "#10162a", "#27314f");
    hero(cam, "k", 0, 0, 0.5, 1.3, age);
    const crowd: P3[] = [];
    for (let r = 0; r < rows; r++) for (let c = -8; c <= 8; c++) {
      const lift = clamp(1 - Math.abs(c - wx) / 2.4);
      crowd.push({ type: ALL[(r * 2 + c + 16) % 6], x: c * 1.15, y: (r + 1) * 0.8 + 0.9 * lift * lift, z: 6 + r * 1.3, color: (r + c) & 1 ? theirs : mine, scale: 0.95, yaw: Math.PI, pitch: -0.2 * lift, metal: 0.9 });
    }
    pieces(cam, [...crowd, { type: pieceOf(shot.piece ?? "king"), x: 0, z: 0.5, color: mine, scale: 1.3, metal: 1 }]);
    ctx.restore();
    vignette(0.6);
    words(text, age, -1, l.accent, -H * 0.36);
  },
  // The trophy: the hero on the winner's step, the beaten piece lying before it, spotlights cross on it and confetti rains while the camera rises around the podium.
  trophy: (age, _l, text, shot) => {
    const [mine, theirs] = sidesOf(shot);
    const a = -0.55 + age * 0.3;
    const ex = Math.sin(a) * 4.3;
    const cam = lookAt(ex, 0.5 + 0.45 * age, -Math.cos(a) * 4.3, 0, 2.3, 0, lens);
    ctx.save();
    shake(age, 4);
    const l = stage(cam, shot);
    for (const [x0, x1, h] of [[-2.7, -0.9, 0.9], [0.9, 2.7, 0.6], [-0.9, 0.9, 1.4]]) box(cam, ex, x0, x1, h, -0.9, 0.9, "#2a3350", "#5a678f");
    hero(cam, "k", 0, 1.4, 0, 1.9, age);
    const head = project(cam, 0, 2.6, 0);
    if (head) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.fillStyle = rgba(l.accent, 0.16);
      for (const sd of [-1, 1]) {
        const sway = Math.sin(age * 1.7 + sd) * 90;
        ctx.beginPath();
        ctx.moveTo(sd * W * 0.5, -H * 0.5);
        ctx.lineTo(head.x + sway - 170, head.y + 330);
        ctx.lineTo(head.x + sway + 170, head.y + 330);
        ctx.fill();
      }
      ctx.restore();
    }
    pieces(cam, [
      { type: pieceOf(shot.hero ?? "king"), x: -1.6, y: 0.35, z: -2.1, color: theirs, scale: 1.2, roll: Math.PI / 2, yaw: 0.5, metal: 0.9 },
      { type: pieceOf(shot.piece ?? "pawn"), x: 0, y: 1.4, z: 0, color: mine, scale: 1.9, yaw: age * 0.8, metal: 1 },
    ]);
    ctx.restore();
    for (let i = 0; i < (shot.count ?? 110); i++) {
      ctx.save();
      ctx.translate((rnd(i, 91) - 0.5) * W + 40 * Math.sin(age * 2 + i), (((rnd(i, 92) + age * (0.18 + 0.3 * rnd(i, 93))) % 1) - 0.5) * H);
      ctx.rotate(age * (2 + 5 * rnd(i, 94)) + i);
      ctx.fillStyle = [l.accent, "#ffffff", "#ff5a4d", "#5ab4ff"][i % 4];
      ctx.fillRect(-11, -6, 22, 12 * Math.abs(Math.cos(age * 6 + i)) + 2);
      ctx.restore();
    }
    vignette(0.6);
    words(text, age, -1, l.accent, -H * 0.36);
  },
  // Retro grid run: the piece races down an endless neon grid toward the striped sun, a light trail behind it, giants of the other side flashing past as gates; the camera cuts between chase, ground and high.
  gridrun: (age, _l, text, shot) => {
    const [mine, theirs] = sidesOf(shot);
    const z = age * 9;
    const gap = Math.max(1.5, 48 / (shot.count ?? 12));
    const view = Math.floor(age / 0.5) % 3;
    const cam = [() => lookAt(0.8, 1, z - 3.2, 0, 0.9, z + 5, lens), () => lookAt(0.35, 0.22, z - 1.7, 0, 1.3, z + 3, lens), () => lookAt(2.6, 4.2, z - 4.5, 0, 0, z + 4, lens)][view]();
    ctx.save();
    shake(age, 8 + 6 * Math.abs(Math.sin(age * 14)));
    const l = stage(cam, shot);
    line3(cam, [0, 0.06, z], [0, 0.06, z - 7], l.accent, 9, 1);
    hero(cam, "p", 0, 0, z, 1.25, age);
    const gates: P3[] = [];
    for (let i = Math.max(1, Math.ceil((z - 2) / gap)); i * gap < z + 26; i++) gates.push({ type: ALL[1 + (i % 5)], x: i % 2 ? 1.7 : -1.7, z: i * gap, color: theirs, scale: 2.6, yaw: Math.PI, metal: 1 });
    pieces(cam, [...gates, { type: pieceOf(shot.piece ?? "pawn"), x: 0, y: 0.08 * Math.abs(Math.sin(age * 14)), z, color: mine, scale: 1.25, roll: 0.12 * Math.sin(age * 7), metal: 1 }]);
    ctx.restore();
    speed(age, l.accent, view === 2 ? 0.25 : 0.6);
    vignette(0.55);
    words(text, age, -1, l.accent, -H * 0.3);
  },
  // Neon sun: a huge striped sun rises and the piece stands in it as a black outline, seen from the ground; then a cut wide, and the other side's crowd stands between it and the light.
  neonsun: (age, life, text, shot) => {
    const [mine] = sidesOf(shot);
    const wide = age > life * 0.5;
    const k = ease(age / life);
    const cam = wide ? lookAt(1.2, 1.5 + 0.5 * k, -4.2, 0, 1.5, 6, lens) : lookAt(0.25, 0.3, -2.3 + 0.4 * k, 0, 1.5, 6, lens);
    ctx.save();
    shake(age, 5);
    const l = stage(cam, shot);
    const hy = -Math.tan(cam.pitch) * cam.f;
    ctx.save();
    ctx.beginPath();
    ctx.rect(-W, -H, W * 2, H + hy);
    ctx.clip();
    retroSun(0, hy - W * (0.1 + 0.42 * k), W * 0.5);
    ctx.restore();
    const dark: RGB = [0.015, 0.01, 0.03];
    const n = shot.count ?? 24;
    const crowd = wide ? Array.from({ length: n }, (_, i): P3 => ({ type: i % 7 ? ALL[1 + (i % 5)] : "k", x: ((i % 8) - 3.5) * 1.5 + (Math.floor(i / 8) % 2) * 0.7, y: 0.1 * Math.abs(Math.sin(age * 10 + i)), z: 4.5 + Math.floor(i / 8) * 1.8, color: dark, scale: 1.5 + 0.5 * rnd(i, 141), yaw: Math.PI, metal: 0 })) : [];
    pieces(cam, [...crowd, { type: pieceOf(shot.piece ?? "king"), x: 0, z: 0, color: wide ? mine : dark, scale: 1.3, metal: wide ? 1 : 0 }]);
    fog(age, l.accent, 0.2);
    ctx.restore();
    vignette(0.65);
    words(text, age, -1, l.accent, -H * 0.36);
  },
  // Laser grid: the other side stands round the board and fires a lattice of beams that closes on the piece like a cage; then it breaks out in a flash, cut to straight above, and they are all thrown away.
  lasergrid: (age, life, text, shot) => {
    const [mine, theirs] = sidesOf(shot);
    const out = life * 0.6;
    const t = age - out;
    const n = Math.max(2, Math.round((shot.count ?? 8) / 2));
    const cam = t < 0 ? lookAt(Math.sin(0.5 + age * 0.9) * 8, 1.7, -Math.cos(0.5 + age * 0.9) * 8, 0, 1, 0, lens) : lookAt(0.3, 6.5, -1.4, 0, 0, 0.2, lens);
    ctx.save();
    shake(age, t < 0 ? 4 + 14 * (age / out) : 90 * clamp(1 - t / 0.5));
    const l = stage(cam, shot);
    const reach = 4.4 - 3.3 * ease(age / out);
    const u = Math.max(0, t);
    const guns: P3[] = [];
    for (let i = 0; i < n * 2; i++) {
      const along = i < n;
      // An even spread without a beam through the middle, so the cage closes round the piece and never through it.
      const o = (((i % n) + 0.5) / n - 0.5) * 2 * reach;
      const sd = i % 2 ? 1 : -1;
      const y = 0.45 + 0.8 * ((i % n) % 2);
      const from: [number, number, number] = along ? [sd * 5.5, y, o] : [o, y, sd * 5.5];
      const to: [number, number, number] = along ? [-sd * 5.5, y, o] : [o, y, -sd * 5.5];
      if (t < 0) line3(cam, from, to, i % 2 ? l.accent : "#3df2ff", 11, clamp((age + 0.12 - i * 0.05) / 0.12));
      const d = 1 + 1.4 * u;
      guns.push({ type: ALL[1 + (i % 5)], x: from[0] * d, y: Math.max(0, 6 * u - 5 * u * u), z: from[2] * d, color: theirs, scale: 1.3, yaw: along ? -sd * Math.PI / 2 : sd > 0 ? Math.PI : 0, roll: u * 6, pitch: u * 3, alpha: clamp(2.2 - u * 2), metal: 1 });
    }
    if (t > 0) for (let i = 0; i < 3; i++) slam(cam, 0, 0, t * 0.6 - i * 0.1, 2.5 + i * 1.5);
    hero(cam, "q", 0, 0, 0, 1.35, age);
    pieces(cam, [...guns.filter((p) => p.alpha! > 0), { type: pieceOf(shot.piece ?? "queen"), x: 0, y: t < 0 ? 0 : 1.2 * Math.sin(clamp(t / 0.5) * Math.PI), z: 0, color: mine, scale: 1.35, yaw: age * 1.5, metal: 1 }]);
    ctx.restore();
    white(t > 0 ? clamp(1 - t / 0.2) : 0);
    vignette(0.6);
    words(text, age, -1, l.accent, -H * 0.3);
  },
  // Glitch camera: the picture tears, the camera jumps round the piece five times a second, and in every tear it shows more of what it becomes (`hero`); at the end the new piece stands still in the light.
  glitchcam: (age, life, text, shot) => {
    const [mine] = sidesOf(shot);
    const calm = age > life * 0.72;
    const n = Math.floor(age / 0.2);
    const burst = calm ? clamp(1 - (age - life * 0.72) / 0.15) : Math.max(0.25, 1 - (age % 0.2) / 0.09);
    const a = calm ? 0.4 + 0.3 * (age - life * 0.72) : rnd(n, 151) * TAU;
    const r = calm ? 3.4 : 2 + 2.6 * rnd(n, 152);
    const cam = lookAt(Math.sin(a) * r, calm ? 0.5 : 0.25 + 2.4 * rnd(n, 153), -Math.cos(a) * r, 0, 1, 0, lens);
    const next = calm || rnd(n, 154) < (age / life) * 1.1;
    const type = pieceOf(next ? shot.hero ?? "queen" : shot.piece ?? "pawn");
    ctx.save();
    shake(age, 30 * burst);
    const l = stage(cam, shot);
    hero(cam, "q", 0, 0, 0, 1.4, age);
    const ghosts = Array.from({ length: calm ? 0 : shot.count ?? 3 }, (_, i): P3 => ({ type, x: (i + 1) * 0.45 * burst * (i % 2 ? 1 : -1), z: 0, color: mine, scale: 1.4, alpha: 0.3, metal: 1 }));
    pieces(cam, [...ghosts, { type, x: 0, z: 0, color: mine, scale: 1.4, yaw: age, metal: 1 }]);
    ctx.restore();
    // The tear: strips of the finished picture pushed sideways, tinted pink and cyan, under scan lines.
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const f = Math.floor(age * 30);
    for (let i = 0; i < 7; i++) {
      const y = Math.floor(rnd(i, f) * H);
      const h = 20 + Math.floor(150 * rnd(i, f + 1));
      const dx = Math.round((rnd(i, f + 2) - 0.5) * 260 * burst);
      ctx.globalCompositeOperation = "source-over";
      ctx.drawImage(c, 0, y, W, h, dx, y, W, h);
      ctx.globalCompositeOperation = "lighter";
      ctx.fillStyle = i % 2 ? `rgba(255,40,200,${0.22 * burst})` : `rgba(40,240,255,${0.22 * burst})`;
      ctx.fillRect(0, y, W, h);
    }
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = "rgba(0,0,0,0.22)";
    for (let y = (f * 3) % 8; y < H; y += 8) ctx.fillRect(0, y, W, 3);
    ctx.restore();
    white(calm ? clamp(1 - (age - life * 0.72) / 0.18) : 0);
    vignette(0.6);
    words(text, age, -1, l.accent, -H * 0.3);
  },
  // Sinking: seen from the seabed looking up at the light, the piece tumbles down through its own bubbles past wrecked pieces; it lands in a cloud of silt, cut wide.
  sink: (age, life, text, shot) => {
    const [mine, theirs] = sidesOf(shot);
    const land = Math.min(1.4, life * 0.6);
    const t = age - land;
    const k = clamp(age / land);
    const y = 5.5 * (1 - k) ** 1.4;
    const cam = t < 0 ? lookAt(0.9 - 0.4 * age, 0.25, -2.6, 0, y * 0.75 + 0.9, 0, lens) : lookAt(2.8 + 0.4 * t, 1.5, -4.8, 0, 0.8, 0.6, lens);
    ctx.save();
    shake(age, t > 0 ? 90 * clamp(1 - t / 0.5) : 5);
    const l = stage(cam, shot);
    const n = shot.count ?? 6;
    const wreck: P3[] = Array.from({ length: n }, (_, i): P3 => {
      const a = ((i + 0.5) / n - 0.5) * 2.4; // only beyond the hero, never against the lens
      const r = 3 + 2.2 * rnd(i, 151);
      return { type: ALL[i % 5], x: Math.sin(a) * r, y: 0.12, z: 1 + Math.cos(a) * r, color: theirs, scale: 1.1, yaw: i * 1.7, roll: 0.5 + 0.9 * rnd(i, 152), metal: 0.5 };
    });
    slam(cam, 0, 0, t, 2);
    const type = pieceOf(shot.piece ?? "king");
    hero(cam, type, 0, y, 0, 1.5, age);
    pieces(cam, [...wreck, { type, x: 0, y, z: 0, color: mine, scale: 1.5, yaw: age * 1.3, roll: (1 - k) * (0.9 + 0.5 * Math.sin(age * 2.4)), pitch: (1 - k) * 0.7 * Math.cos(age * 1.9), metal: 1 }]);
    bubbles(cam, 0, y + 1.2, 0, t < 0 ? 26 : 12, age, 0.9);
    if (t > 0) {
      const s = project(cam, 0, 0.3, 0);
      if (s) glow(s.x, s.y, s.s * (1.5 + 5 * t), "rgba(190,170,130,0.55)", clamp(1 - t / 1.2));
    }
    ctx.restore();
    white(t > 0 ? clamp(1 - t / 0.12) : 0);
    vignette(0.6);
    words(text, age, -1, l.accent, t < 0 ? H * 0.3 : -H * 0.3);
  },
  // The shadow: the small hero on the seabed, the camera low and looking up; a giant piece glides across the light like a ship and the water goes dark, then its eyes open.
  lurk: (age, life, text, shot) => {
    const [mine, theirs] = sidesOf(shot);
    const k = clamp(age / (life * 0.7));
    const cam = lookAt(0.7, 0.22, -3.4 + 0.3 * age, 0, 2.3, 1.2, lens);
    ctx.save();
    shake(age, 4 + 22 * k * k);
    const l = stage(cam, shot);
    const gx = -7 + 6.4 * ease(k);
    hero(cam, "k", 0, 0, 0, 1.2, age);
    pieces(cam, [
      { type: pieceOf(shot.hero ?? "queen"), x: gx, y: 3.4 + 0.15 * Math.sin(age * 1.5), z: 2.6, color: theirs.map((c) => c * 0.35) as RGB, scale: 4.6, yaw: age * 0.2, roll: -1.25, metal: 0.2 },
      { type: pieceOf(shot.piece ?? "king"), x: 0, z: 0, color: mine, scale: 1.2, yaw: Math.PI, metal: 1 },
    ]);
    bubbles(cam, gx - 2.5, 5.2, 2.6, 18, age, 2.4);
    white(0.5 * k, "#00060f");
    const e = project(cam, gx + 1.9, 5.5, 2.6);
    const open = clamp((k - 0.75) / 0.1) * (Math.sin(age * 5) > -0.9 ? 1 : 0.1);
    if (e) for (const sd of [-1, 1]) {
      glow(e.x + sd * e.s * 0.32, e.y, e.s * 0.5, "rgba(255,50,25,1)", open);
      glow(e.x + sd * e.s * 0.32, e.y, e.s * 0.14, "rgba(255,240,200,1)", open);
    }
    ctx.restore();
    vignette(0.6 + 0.25 * k);
    words(text, age, -1, l.accent, H * 0.3);
  },
  // The shoal: small pieces circle the floating hero like a school of fish, tighter and faster, the camera under them looking up; then they burst apart in all directions, cut wide.
  shoal: (age, life, text, shot) => {
    const [mine, theirs] = sidesOf(shot);
    const burst = life * 0.62;
    const t = age - burst;
    const k = clamp(age / burst);
    const n = shot.count ?? 30;
    const cam = t < 0 ? lookAt(1.2 * Math.sin(age * 0.6), 0.3, -2.6, 0, 2.1, 0.6, lens) : lookAt(3.4, 2.4, -5.6, 0, 1.4, 0.6, lens);
    ctx.save();
    shake(age, t > 0 ? 80 * clamp(1 - t / 0.45) : 3 + 14 * k * k);
    const l = stage(cam, shot);
    const fish: P3[] = Array.from({ length: n }, (_, i): P3 => {
      const dir = i % 2 ? 1 : -1;
      const a = i * 2.4 + dir * age * (1.2 + 2.6 * k);
      const r = 3 - 1.5 * ease(k) + 0.7 * rnd(i, 161) + (t > 0 ? 26 * t * (0.6 + rnd(i, 162)) : 0);
      const y = 0.9 + 2.6 * rnd(i, 163) + 0.25 * Math.sin(age * 2 + i) + (t > 0 ? 6 * t * (rnd(i, 164) - 0.3) : 0);
      return { type: ALL[i % 5], x: Math.sin(a) * r, y, z: 0.6 + Math.cos(a) * r, color: theirs, scale: 0.6 + 0.3 * rnd(i, 165), yaw: a + dir * 1.57, roll: dir * 1.2, metal: 1 };
    });
    const hy = 1.5 + 0.15 * Math.sin(age * 1.8);
    const type = pieceOf(shot.piece ?? "king");
    hero(cam, type, 0, hy, 0.6, 1.4 + (t > 0 ? 1.5 * clamp(1 - t / 0.5) : k), age);
    pieces(cam, [...fish, { type, x: 0, y: hy, z: 0.6, color: mine, scale: 1.4, yaw: age * 0.9, roll: 0.15 * Math.sin(age * 1.3), metal: 1 }]);
    bubbles(cam, 0, hy + 1.2, 0.6, t > 0 ? 30 : 8, age, t > 0 ? 4 : 0.8);
    ctx.restore();
    white(t > 0 ? clamp(1 - t / 0.15) : 0);
    if (t > 0 && t < 0.4) speed(age, l.accent, 0.6);
    vignette(0.55);
    words(text, age, -1, l.accent, H * 0.3);
  },
  // The rise: the hero shoots up from the seabed toward the light, bubbles streaming behind it, the camera chasing from below while the others sink past; it breaks the surface into white.
  rise: (age, life, text, shot) => {
    const [mine, theirs] = sidesOf(shot);
    const k = clamp(age / life);
    const y = 0.4 + 16 * k * k;
    const cam = lookAt(1.1 * Math.sin(age * 0.9), Math.max(0.25, y - 1.3), -3.8, 0, y + 0.9, 0, lens);
    ctx.save();
    shake(age, 6 + 30 * k);
    const l = stage(cam, shot);
    const n = shot.count ?? 7;
    const sinking: P3[] = Array.from({ length: n }, (_, i): P3 => {
      const a = (i / n) * TAU + 0.4;
      const r = 1.9 + 1.6 * rnd(i, 171);
      return { type: ALL[1 + (i % 5)], x: Math.sin(a) * r, y: y + 5 + 5 * rnd(i, 172) - (12 + 6 * rnd(i, 173)) * age, z: 0.8 + Math.cos(a) * r, color: theirs, scale: 1, roll: age * (1 + rnd(i, 174)) + i, pitch: age * 0.8 + i, metal: 0.6 };
    });
    const type = pieceOf(shot.piece ?? "king");
    bubbles(cam, 0, y - 3.6, 0, 34, age * 2, 0.7);
    hero(cam, type, 0, y, 0, 1.5 + k, age);
    pieces(cam, [...sinking, { type, x: 0, y, z: 0, color: mine, scale: 1.5, yaw: age * 3, metal: 1 }]);
    ctx.restore();
    speed(age, l.accent, 0.25 + 0.5 * k);
    white(clamp((k - 0.8) / 0.18));
    vignette(0.5);
    words(text, age, -1, l.accent, H * 0.3);
  },
  // A real game ("pgn", "play"): each move a hard cut close on the piece as it lands, captures thrown off the board, then a cut out wide; a mate topples the king.
  game: (age, life, text, shot) => {
    const line = (shot.pgn ?? "e4 e5 Bc4 Nc6 Qh5 Nf6 Qxf7#").replace(/\d+\.+/g, " ").trim().split(/\s+/);
    const at = (i: number) => (i < 0 ? line.length + i : i);
    const p = shot.play ?? [-1];
    const a = at(p[0]);
    const b = p.length > 1 ? (p[1] === 0 ? line.length : at(p[1])) : a + 1;
    const n = Math.max(1, b - a);
    const dt = life / n;
    const i = Math.min(n - 1, Math.floor(age / dt));
    const u = age - i * dt;
    const g = new Chess();
    for (let j = 0; j < a + i; j++) g.move(line[j]);
    const mv: Move = g.move(line[a + i]);
    const sq = (s: string): [number, number] => [s.charCodeAt(0) - 97.5 - 3, +s[1] - 4.5];
    const [fx, fz] = sq(mv.from);
    const [tx, tz] = sq(mv.to);
    const mate = mv.san.endsWith("#");
    const land = Math.min(0.22, dt * 0.3);
    const k = clamp(u / land);
    const t = u - land;
    // Cut in close while it moves, cut out wide after the landing; a mate stays close on the king.
    const out = !mate && u > dt * 0.6;
    const side = (a + i) % 2 ? -1 : 1;
    const kSq = sq(g.board().flat().find((q) => q?.type === "k" && q.color === g.turn())!.square);
    const cam = mate && t > 0.35 ? lookAt(kSq[0] + 2.2, 1.6, kSq[1] - 2.4 * side, kSq[0], 0.4, kSq[1], lens)
      : out ? (i % 2 ? lookAt(-7, 8.5, -7 * side, 0, 0, 0, lens) : lookAt(0, 10.5, -8.5 * side, 0, 0, 0.6 * side, lens))
      : [
        () => lookAt(tx + 2.4, 1.7, tz - 2.2 * side, (fx + tx) / 2, 0.4, (fz + tz) / 2, lens),
        () => lookAt(tx - 2.6, 1.9, tz - 1.8 * side, tx, 0.4, tz, lens),
        () => lookAt(tx + 0.9, 4.2, tz - 2.8 * side, tx, 0, tz + 0.4 * side, lens),
      ][(a + i) % 3]();
    ctx.save();
    shake(age, t > 0 ? (mv.captured || mate ? 70 : 30) * clamp(1 - t / 0.35) : 6);
    const l = stage(cam, shot);
    for (const [p0, p1] of [[[-4, 0, -4], [4, 0, -4]], [[4, 0, -4], [4, 0, 4]], [[4, 0, 4], [-4, 0, 4]], [[-4, 0, 4], [-4, 0, -4]]] as [number, number, number][][]) line3(cam, p0, p1, l.accent, 5, 1);
    if (mv.san.includes("+") || mate) square(cam, kSq[0] - 0.5, kSq[1] - 0.5, "#ff3b2e", 0.5 + 0.25 * Math.sin(age * 14));
    square(cam, fx - 0.5, fz - 0.5, l.accent, 0.25);
    square(cam, tx - 0.5, tz - 0.5, l.accent, 0.45);
    if (t > 0) slam(cam, tx, tz, t, mv.captured || mate ? 1.3 : 0.7);
    const yaw = (c: string) => (c === "w" ? Math.PI : 0);
    const list: P3[] = [];
    // The board after the move, minus the pieces that are still flying.
    for (const q of g.board().flat()) {
      if (!q || q.square === mv.to) continue;
      const [x, z] = sq(q.square);
      const fallen = mate && q.type === "k" && q.color === g.turn();
      const f = fallen ? ease(clamp((t - 0.45) / 0.5)) : 0;
      list.push({ type: q.type, x, z, color: q.color === "w" ? IVORY : BLACK, yaw: yaw(q.color), roll: f * 1.45 * side, y: f * 0.25, metal: fallen ? 1 : 0.5 });
    }
    if (mv.captured) {
      const [cx, cz] = mv.flags.includes("e") ? [tx, fz] : [tx, tz];
      const ft = Math.max(0, t);
      const dx = Math.sign(tx - fx || 1);
      list.push({ type: mv.captured, x: cx + dx * 3.5 * ft, y: 5 * ft - 6 * ft * ft, z: cz + side * 2 * ft, color: mv.color === "w" ? BLACK : IVORY, roll: ft * 9, pitch: ft * 6, alpha: clamp(1.6 - ft * 2) });
    }
    const jump = Math.sin(k * Math.PI) * (mv.piece === "n" ? 1.2 : 0.7);
    const mx = fx + (tx - fx) * ease(k);
    const mz = fz + (tz - fz) * ease(k);
    if (mate || mv.captured) hero(cam, mv.promotion ?? mv.piece, mx, jump, mz, 1, age);
    list.push({ type: mv.promotion ?? mv.piece, x: mx, y: jump, z: mz, color: mv.color === "w" ? IVORY : BLACK, yaw: yaw(mv.color), metal: 1 });
    pieces(cam, list);
    ctx.restore();
    if (u < land) speed(age, l.accent, 0.5);
    white(t > 0 && (mv.captured || mate) ? clamp(1 - t / 0.16) : 0);
    if (mate) white(0.18 * clamp((t - 0.45) * 3) * (0.6 + 0.4 * Math.sin(age * 16)), "#ff2010");
    vignette(0.6);
    words(text, age, -1, l.accent, -H * 0.3);
  },
};
Object.assign(SHOTS, LIBRARY);
Object.assign(SHOTS, arrivalShots({ ctx, W, H, lens, lookAt, stage, pieces, glow, slam, words, white, speed, shake, vignette, fog, line3, sidesOf }));
Object.assign(SHOTS, mateShots({ ctx, lens, lookAt, stage, pieces, sidesOf, words, glow, white, shake, speed, vignette, slam, line3 }));

// ---------------------------------------------------------------- captures and duels: `piece` takes, `hero` is taken (any look, `who: "b"` swaps colours)

/** Chips of the taken piece: `n` small pieces thrown from (x, y, z), t seconds ago; `up` lifts them like ash instead of throwing them down. */
function debris(list: P3[], x: number, y: number, z: number, t: number, n: number, seed: number, color: P3["color"], force = 2.6, up = 0) {
  if (t < 0) return;
  for (let c = 0; c < n; c++) {
    const a = rnd(c, seed) * TAU;
    const v = force * (0.4 + rnd(c, seed + 1));
    const py = y + (2 + 5 * rnd(c, seed + 2)) * t + (up - 6) * t * t * (up ? -0.15 : 1);
    if (py < 0 && t > 1.2) continue;
    list.push({ type: ALL[c % 6], x: x + Math.cos(a) * v * t, y: Math.max(0, py), z: z + Math.sin(a) * v * t, color, scale: 0.22 + 0.3 * rnd(c, seed + 3), roll: t * (4 + 8 * rnd(c, seed + 4)), pitch: t * 5 + c, metal: 1, alpha: up ? clamp(1.4 - t) : 1 });
  }
}

const CAPTURES: Record<string, Shot> = {
  // Takedown: the piece leaps in a high arc onto the other and knocks it flat; hard cut low to the side on the hit, the taken piece slides away on its side.
  takedown: (age, life, text, shot) => {
    const [mine, theirs] = sidesOf(shot);
    const hit = Math.min(0.75, life * 0.4);
    const t = age - hit;
    const k = clamp(age / hit);
    const [ax, ay, az] = [0.8 * (1 - k), 2.6 * Math.sin(k * Math.PI) + 0.1, -1.5 + 3.5 * ease(k)];
    const u = Math.max(0, t);
    const slide = 1.8 * (1 - Math.exp(-u * 4));
    const cam = t < 0 ? lookAt(3.6, 1.2, az - 1.4, ax, 1 + ay * 0.5, az + 1, lens) : lookAt(3.3 + 0.4 * u, 0.5, 1.1, -0.4, 0.8, 2.9, lens);
    ctx.save();
    shake(age, t < 0 ? 6 : 95 * clamp(1 - u / 0.5));
    const l = stage(cam, shot);
    if (t >= 0) { slam(cam, 0, 2.5, u, 2); slam(cam, 0, 2.5, u - 0.12, 3); }
    const list: P3[] = [
      { type: pieceOf(shot.hero ?? "queen"), x: -slide, z: 2.5 + slide * 0.6, color: theirs, scale: 1.3, roll: t < 0 ? 0 : -1 * Math.min(Math.PI / 2, u * 12), yaw: u * 0.8, metal: 1 },
      { type: pieceOf(shot.piece ?? "knight"), x: ax, y: t < 0 ? ay : 0, z: t < 0 ? az : 2, color: mine, scale: 1.3, yaw: Math.PI, pitch: t < 0 ? -0.4 * Math.sin(k * Math.PI) : 0, metal: 1 },
    ];
    debris(list, 0, 0.8, 2.5, t, 10, 501, theirs, 2.2);
    hero(cam, "k", t < 0 ? ax : 0, t < 0 ? ay : 0, t < 0 ? az : 2, 1.3, age);
    pieces(cam, list);
    ctx.restore();
    white(t > 0 ? clamp(1 - t / 0.12) : 0);
    if (t < 0) speed(age, l.accent, 0.35 + 0.4 * k);
    vignette(0.6);
    words(text, age, -1, l.accent, -H * 0.3);
  },
  // Phantom cut: the piece dashes straight through the other in a streak of light and stops behind it with its back turned; a still moment, then the other bursts. Three hard cuts.
  phantom: (age, life, text, shot) => {
    const [mine, theirs] = sidesOf(shot);
    const dash = Math.min(0.5, life * 0.25);
    const pop = dash + Math.min(0.55, life * 0.25);
    const k = clamp((age - dash + 0.12) / 0.12);
    const az = -2 + 7.5 * k;
    const t = age - pop;
    const cam = age < dash ? lookAt(4.2, 0.8, 1.2 + 0.4 * age, 0, 0.9, 1.6, lens) : t < 0 ? lookAt(0.5, 0.55, 7.4, 0, 1.1, 2.5, lens) : lookAt(-4.6, 1.3, 1.5, 0, 1.1, 3, lens);
    ctx.save();
    shake(age, t < 0 ? (age < dash ? 5 : 2) : 110 * clamp(1 - t / 0.5));
    const l = stage(cam, shot);
    if (k > 0) line3(cam, [0, 0.9, -2], [0, 0.9, az], l.accent, 10 * clamp(1.6 - (age - dash) * 2), 1);
    const list: P3[] = [{ type: pieceOf(shot.piece ?? "bishop"), x: 0, z: az, color: mine, scale: 1.3, yaw: Math.PI, metal: 1 }];
    if (t < 0) list.push({ type: pieceOf(shot.hero ?? "rook"), x: 0.02 * Math.sin(age * 70) * (age > dash ? 1 : 0), z: 2.5, color: theirs, scale: 1.3, metal: 1 });
    debris(list, 0, 0.9, 2.5, t, 24, 517, theirs, 3.2);
    hero(cam, "k", 0, 0, az, 1.3, age);
    if (t >= 0) slam(cam, 0, 2.5, t, 2.5);
    pieces(cam, list);
    ctx.restore();
    white(t > 0 ? clamp(1 - t / 0.18) : age > dash - 0.12 && age < dash ? 0.5 : 0);
    if (age < dash) speed(age, l.accent, 0.6);
    vignette(0.6);
    words(text, age, -1, l.accent, -H * 0.3);
  },
  // Uppercut: the small piece charges and hits the big one from below; it flies high up spinning, the camera following it from the side, and it crashes back down in pieces.
  uppercut: (age, life, text, shot) => {
    const [mine, theirs] = sidesOf(shot);
    const hit = Math.min(0.45, life * 0.25);
    const t = age - hit;
    const u = Math.max(0, t);
    const land = Math.max(0.9, (life - hit) * 0.8);
    const g = (2 * 4.5) / (land / 2) ** 2;
    const ty = u < land ? Math.max(0, g * (land / 2) * u - (g / 2) * u * u) : 0;
    const az = -2 + 4.3 * clamp(age / hit) ** 2;
    const cam = t < 0 ? lookAt(2.2, 0.5, az - 1.6, 0, 1.2, 2.5, lens) : u < land ? lookAt(6.2, 1, -0.4, 0, 1.2 + ty * 0.75, 2.5, lens) : lookAt(3.8, 1.6, -1.8, 0, 0.8, 2.5, lens);
    const down = u >= land ? u - land : -1;
    ctx.save();
    shake(age, t < 0 ? 8 : down >= 0 ? 100 * clamp(1 - down / 0.5) : 70 * clamp(1 - u / 0.3));
    const l = stage(cam, shot);
    if (t >= 0 && t < 0.7) slam(cam, 0, 2.5, t, 1.5);
    if (down >= 0) slam(cam, 0, 2.5, down, 3);
    const list: P3[] = [{ type: pieceOf(shot.piece ?? "pawn"), x: 0, y: t >= 0 && u < 0.35 ? 0.9 * Math.sin((u / 0.35) * Math.PI) : 0, z: az, color: mine, scale: 1.2, yaw: Math.PI, metal: 1 }];
    if (down < 0) list.push({ type: pieceOf(shot.hero ?? "king"), x: 0, y: ty, z: 2.5, color: theirs, scale: 1.5, roll: u * 9, yaw: u * 5, metal: 1 });
    debris(list, 0, 0.6, 2.5, down, 30, 533, theirs, 3.4);
    hero(cam, "k", 0, 0, az, 1.2, age);
    pieces(cam, list);
    ctx.restore();
    white(t > 0 && t < 0.1 ? 0.8 : down >= 0 ? clamp(1 - down / 0.18) : 0);
    if (t >= 0 && u < land) speed(age, l.accent, 0.45);
    vignette(0.6);
    words(text, age, -1, l.accent, -H * 0.3);
  },
  // Zap: the piece charges a light, a beam hits the other, which lifts, glows and dissolves upward like ash. Cut from over the shoulder to the target to wide.
  zap: (age, life, text, shot) => {
    const [mine, theirs] = sidesOf(shot);
    const fire = Math.min(0.5, life * 0.28);
    const t = age - fire;
    const u = Math.max(0, t);
    const melt = clamp((u - 0.4) / 0.9);
    const cam = t < 0 ? lookAt(0.9, 1.7, -2, 0, 1.1, 3, lens) : u < 0.45 ? lookAt(1.2, 1, 5.2, 0, 1.2 + u, 3, lens) : lookAt(5, 1.6, 1.5, 0, 2, 1.6, lens);
    ctx.save();
    shake(age, t < 0 ? 4 + 20 * (age / fire) : 60 * clamp(1 - u / 0.6) + 6);
    const l = stage(cam, shot);
    const tall = piece(pieceOf(shot.piece ?? "queen")).tall * 1.3;
    const src = project(cam, 0, tall * 0.85, 0);
    if (src) glow(src.x, src.y, src.s * (t < 0 ? 1 + 2 * (age / fire) : 2.5), rgba(l.accent, 0.95));
    if (t >= 0 && u < 0.9) line3(cam, [0, tall * 0.85, 0], [0, 1.1 + u * 1.2, 3], l.accent, 18 * clamp(1 - u / 0.9) + 4, clamp(u / 0.06));
    const list: P3[] = [{ type: pieceOf(shot.piece ?? "queen"), x: 0, z: 0, color: mine, scale: 1.3, yaw: Math.PI, metal: 1 }];
    if (melt < 1) list.push({ type: pieceOf(shot.hero ?? "knight"), x: 0, y: 1.6 * ease(clamp(u / 0.4)), z: 3, color: theirs, scale: 1.3 * (1 - 0.3 * melt), yaw: u * 3, alpha: 1 - melt, metal: 1 });
    debris(list, 0, 1.8, 3, u - 0.4, 36, 549, theirs, 0.9, 2);
    const tgt = project(cam, 0, 2.3, 3);
    if (tgt && t >= 0) glow(tgt.x, tgt.y, tgt.s * (2 + 3 * melt), rgba(l.accent, 0.8), 1 - melt * 0.7);
    pieces(cam, list);
    ctx.restore();
    white(t >= 0 ? clamp(1 - u / 0.12) * 0.8 : 0);
    vignette(0.6);
    words(text, age, -1, l.accent, -H * 0.3);
  },
  // Bowling: the piece (a rook by default) rams down a line of the other side's pieces, each one it hits flies away spinning; cut from the line's end to above.
  bowl: (age, life, text, shot) => {
    const [mine, theirs] = sidesOf(shot);
    const n = Math.max(2, Math.min(8, shot.count ?? 5));
    const go = Math.min(0.35, life * 0.15);
    const az = -1.5 + Math.max(0, age - go) * 9;
    const top = age > go + (n * 1.2 * 0.5) / 9;
    const cam = top ? lookAt(2.6, 3.4, az - 2.8, 0, 0.3, az + 1.2, lens) : lookAt(3.2, 0.9, Math.min(az, 1) - 2.6, 0, 0.8, Math.min(az, 1) + 2.4, lens);
    ctx.save();
    const hits = Array.from({ length: n }, (_, i) => age - go - (1.5 + 1 + i * 1.2) / 9);
    const since = Math.min(...hits.map((h) => (h >= 0 ? h : 9)));
    shake(age, 8 + 70 * clamp(1 - since / 0.25));
    const l = stage(cam, shot);
    const list: P3[] = [{ type: pieceOf(shot.piece ?? "rook"), x: 0, z: az, color: mine, scale: 1.3, yaw: Math.PI, metal: 1 }];
    for (let i = 0; i < n; i++) {
      const u = hits[i];
      const z = 1 + i * 1.2;
      const sd = i % 2 ? 1 : -1;
      if (u >= 0) slam(cam, 0, z, u, 1.2);
      list.push(u < 0
        ? { type: pieceOf(shot.hero ?? "pawn"), x: 0, z, color: theirs, scale: 1.1, metal: 1 }
        : { type: pieceOf(shot.hero ?? "pawn"), x: sd * 6 * u, y: Math.max(0, 6 * u - 5 * u * u), z: z + 3 * u, color: theirs, scale: 1.1, roll: sd * u * 12, pitch: u * 6, metal: 1 });
    }
    hero(cam, "k", 0, 0, az, 1.3, age);
    pieces(cam, list);
    ctx.restore();
    white(since < 9 ? clamp(1 - since / 0.08) * 0.5 : 0);
    speed(age, l.accent, age > go ? 0.5 : 0.1);
    vignette(0.6);
    words(text, age, -1, l.accent, -H * 0.3);
  },
  // Duel: the two pieces circle each other, then clash three times in the middle with a flash and sparks, the camera cutting on every clash; on the last clash the other flies off spinning. `beat` puts the clashes on the song's beat.
  brawl: (age, life, text, shot) => {
    const [mine, theirs] = sidesOf(shot);
    const b = shot.beat ?? life * 0.16;
    const circle = Math.max(0.3, life - 6.5 * b);
    const clash = [0, 1, 2].map((i) => circle + b * (0.5 + 2 * i));
    const last = clash[2];
    // Before the clashes they circle; each clash: rush in over half a beat, bounce back over the next.
    let ang = 0.4 + Math.min(age, circle) * 1.8, gap = 2;
    for (const c of clash) {
      const k = age - (c - b / 2);
      if (k >= 0 && k < b / 2) gap = 2 - 1.7 * ease(k / (b / 2));
      else if (k >= b / 2 && c !== last) gap = Math.min(2, 0.3 + 1.7 * clamp((k - b / 2) / (b * 0.8)));
    }
    const u = age - last;
    if (u >= 0) gap = 0.3;
    const [ax, az] = [Math.sin(ang) * gap, Math.cos(ang) * gap];
    const fly = Math.max(0, u);
    const [vx, vy, vz] = u < 0 ? [-ax, 0, -az] : [-Math.sin(ang) * (0.3 + 7 * fly), Math.max(0, 7 * fly - 4 * fly * fly), -Math.cos(ang) * (0.3 + 7 * fly)];
    const cut = clash.filter((c) => age >= c).length;
    const cam = [
      () => lookAt(Math.sin(ang + 1.6) * 4.6, 1.1, Math.cos(ang + 1.6) * 4.6, 0, 0.9, 0, lens),
      () => lookAt(Math.sin(ang) * 3.2 + 0.6, 0.45, Math.cos(ang) * 3.2, -ax * 0.3, 1.2, -az * 0.3, lens),
      () => lookAt(0.8, 6, -1.2, 0, 0, 0, lens),
      () => lookAt(Math.sin(ang - 1.3) * 5.4, 1, Math.cos(ang - 1.3) * 5.4, vx * 0.5, 1 + vy * 0.5, vz * 0.5, lens),
    ][cut]();
    const since = Math.min(...clash.map((c) => (age >= c ? age - c : 9)));
    ctx.save();
    shake(age, 6 + (cut === 3 ? 110 : 70) * clamp(1 - since / 0.3));
    const l = stage(cam, shot);
    const list: P3[] = [
      { type: pieceOf(shot.piece ?? "knight"), x: ax, z: az, color: mine, scale: 1.3, yaw: Math.atan2(-ax, -az), pitch: gap < 0.6 ? -0.25 : 0, metal: 1 },
      { type: pieceOf(shot.hero ?? "bishop"), x: vx, y: vy, z: vz, color: theirs, scale: 1.3, yaw: Math.atan2(ax, az) + fly * 8, roll: fly * 7, pitch: gap < 0.6 && u < 0 ? -0.25 : fly * 3, metal: 1 },
    ];
    clash.forEach((c, i) => debris(list, 0, 1, 0, age - c, i === 2 ? 20 : 8, 571 + i * 13, i === 2 ? theirs : mine, 2));
    const mid = project(cam, 0, 1.1, 0);
    if (mid && since < 0.35) glow(mid.x, mid.y, mid.s * (3 + 10 * since), rgba(l.accent, 0.95), 1 - since / 0.35);
    hero(cam, "k", ax, 0, az, 1.3, age);
    pieces(cam, list);
    ctx.restore();
    white(since < 9 ? clamp(1 - since / (cut === 3 ? 0.2 : 0.09)) * (cut === 3 ? 1 : 0.6) : 0);
    if (gap < 1.9 && since > 0.2) speed(age, l.accent, 0.4);
    vignette(0.6);
    words(text, age, -1, l.accent, -H * 0.3);
  },
};
Object.assign(SHOTS, CAPTURES);
Object.assign(SHOTS, MASSES);
// The helpers the mass shots in masses.ts paint with.
export { clamp, ctx, ease, glow, H, hero, lens, lookAt, pieces, shake, sidesOf, slam, speed, stage, vignette, white, words };

/** Every shot name a plan may use. */
export const shotNames = (): string[] => [...MOTION_STYLES, ...Object.keys(SHOTS)];

/** Runs the shot again on a fixed grid of earlier times (so every frame and every render worker sees the same points) with
 *  painting swallowed, and keeps where each piece stood: the paths the element trails follow. */
function replay(own: Shot, at: number, life: number, text: string) {
  const out: typeof replays = [];
  const keep = { staged, plated, clock };
  const grid = Math.floor(at / STEP - 1e-6) * STEP;
  try {
    ctx = sink as CanvasRenderingContext2D;
    for (let t = grid; t > at - REACH && t >= 0; t -= STEP) {
      dry = new Map();
      calls = 0;
      own(t, life, text, now);
      out.push({ t, at: dry });
    }
  } catch {
    // a shot the swallowing canvas cannot replay keeps its elements without a trail
  } finally {
    ctx = real;
    dry = null;
    ({ staged, plated, clock } = keep);
  }
  return out;
}

/** Paints the plan at second t and returns the frame as a JPEG data URL. */
export function frame(plan: Plan, t: number, quality = 0.92): string {
  clock = t;
  film = plan.film !== false;
  resetLens();
  let start = 0;
  let shot = plan.shots[plan.shots.length - 1];
  let before: PlanShot | undefined;
  for (const s of plan.shots) {
    if (t < start + s.seconds) {
      shot = s;
      break;
    }
    before = s;
    start += s.seconds;
  }
  if (t >= start + shot.seconds) start -= shot.seconds;
  if (before === shot) before = undefined;
  const merged = (s: PlanShot): PlanShot => ({ ...plan.style, ...(plan.look ? { look: plan.look } : {}), ...s });
  /** Paints shot s at a seconds after its cut. */
  const paint = (s: PlanShot, a: number) => {
    now = merged(s);
    staged = false;
    floored = false;
    const pace = now.speed ?? 1;
    const off = s.offset ?? 0;
    setBoard(now, a * pace);
    const own = SHOTS[s.shot];
    shotAge = a * pace + off;
    replays = s.shot in SHOTS && parseTrail(now.trail).names.length ? replay(own, shotAge, s.seconds * pace + off, s.text ?? "") : [];
    calls = 0;
    ctx.save();
    if (own) own(a * pace + off, s.seconds * pace + off, s.text ?? "", now);
    else paintMotion(s.shot, { ctx, main: s.text ?? "", sub: "", w: W, h: H, u: 1, accent: now.accent ?? "#c6ff3d", age: a * pace + off, life: s.seconds * pace + off });
    ctx.restore();
  };
  now = merged(shot);
  const age = (t - start) * (now.speed ?? 1);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  ctx.save();
  ctx.translate(W / 2, H / 2);
  // A small punch-in on every cut.
  const punch = 1 + 0.06 * Math.max(0, 1 - (t - start) / 0.18);
  ctx.scale(punch, punch);
  ctx.save();
  const cams = (now.cam ?? "").split(" ").filter(Boolean);
  if (cams.length) shoot(cams, { c, ctx, a: t - start, life: shot.seconds, beat: now.beat, draw: (a) => paint(shot, a), prev: before && (() => paint(before, before.seconds - 1 / 60)) });
  else paint(shot, t - start);
  now = merged(shot);
  for (const fx of (shot.fx ?? "").split(" ").filter(Boolean)) paintMotion(fx, { ctx, main: "", sub: "", w: W, h: H, u: 1, accent: film ? "#ffe2b8" : "#c6ff3d", age, life: shot.seconds });
  ctx.restore();
  if (film) depth(ctx);
  if (now.tint) {
    ctx.save();
    ctx.globalCompositeOperation = "soft-light";
    ctx.fillStyle = rgba(now.tint, 0.6);
    ctx.fillRect(-W / 2, -H / 2, W, H);
    ctx.restore();
  }
  if (film) grade(ctx, t);
  if (plan.grain) {
    const n = Math.floor(t * 30);
    if (!film) for (let i = 0; i < 500; i++) {
      ctx.fillStyle = `rgba(255,255,255,${0.05 * rnd(i, n)})`;
      ctx.fillRect((rnd(i, n + 1) - 0.5) * W, (rnd(i, n + 2) - 0.5) * H, 3, 3);
    }
    if (t - start < 0.07 && start > 0) {
      ctx.fillStyle = "rgba(255,255,255,0.35)";
      ctx.fillRect(-W / 2, -H / 2, W, H);
    }
  }
  ctx.restore();
  return c.toDataURL("image/jpeg", quality);
}

/** The studio's own tempo analysis of a song: 16-bit mono samples at `rate`, base64. */
export function beats(b64: string, rate: number) {
  const bin = atob(b64);
  const pcm = new Float32Array(bin.length >> 1);
  for (let i = 0; i < pcm.length; i++) pcm[i] = (((bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8)) << 16) >> 16) / 32768;
  return analyzeBeats(pcm, rate);
}

const tiny = document.createElement("canvas");
tiny.width = 18;
tiny.height = 32;
/** The last frame shrunk to 18 x 32 grey values (0..255, row by row): lets scripts/video.py judge a shot without pictures. */
export function stats(): number[] {
  const t = tiny.getContext("2d", { willReadFrequently: true })!;
  t.drawImage(c, 0, 0, 18, 32);
  const p = t.getImageData(0, 0, 18, 32).data;
  return Array.from({ length: 18 * 32 }, (_, i) => Math.round(0.3 * p[i * 4] + 0.59 * p[i * 4 + 1] + 0.11 * p[i * 4 + 2]));
}

Object.assign(window, { frame, prepare, beats, stats, shotNames, videoReady: true });
