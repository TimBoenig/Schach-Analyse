// Board events for the 3D promo videos: the board itself breaks, quakes, tilts, folds, cracks, rises, flips or drains.
// Any shot that paints the board takes `"board": "quake"` (plus `"boardAt": seconds into the shot`, `"beat": seconds per beat`);
// director.ts calls setBoard() per frame, board() in place of the flat floor and place() on every piece.
import { rnd, TAU } from "../src/ui/studio/motion/kit";
import { project, type Cam, type Spot } from "../src/ui/studio/motion/worldFx";

type Ctx = CanvasRenderingContext2D;
type V3 = [number, number, number];
/** How a square (and whatever stands on it) moves: turned by ax (around x) and az (around z) about the pivot, then shifted. */
export interface Move {
  y?: number;
  ox?: number;
  oz?: number;
  ax?: number;
  az?: number;
  pivot?: V3;
  /** Glow of the square in the accent colour, 0..1. */
  lit?: number;
  /** Opacity, 0 = gone. */
  a?: number;
  /** Slab thickness (pillars). */
  th?: number;
}
interface Event {
  about: string;
  /** The square with near left corner (x, z), t seconds into the event, b seconds per beat. */
  sq: (x: number, z: number, t: number, b: number) => Move | null;
  /** Extra for pieces only: dx along the square before it moves (sliding on a tilted board), dy straight down after. */
  slide?: (x: number, z: number, t: number, b: number) => { dx: number; dy: number; roll: number };
  /** Painted over the board (glowing cracks). */
  over?: (ctx: Ctx, cam: Cam, t: number, b: number, accent: string) => void;
  /** An abyss below: a faint glow far under the board. */
  abyss?: boolean;
}

const clamp = (k: number) => Math.max(0, Math.min(1, k));
const ease = (k: number) => 1 - Math.pow(1 - clamp(k), 3);
/** Overshoots a little before it settles (a wall that slams up). */
const back = (k: number) => {
  const u = clamp(k) - 1;
  return 1 + 2.7 * u * u * u + 1.7 * u * u;
};
const dist = (x: number, z: number) => Math.hypot(x + 0.5, z + 0.5);
const fallen = (t: number) => ({ y: -9 * t * t, a: clamp(1 - t / 1.1) });

/** Cracks: 7 jagged lines from the middle, the same every frame (fixed seeds). */
const CRACKS: V3[][] = Array.from({ length: 7 }, (_, i) => {
  let a = (i / 7) * TAU + rnd(i, 401);
  let p: V3 = [0, 0.02, 0];
  return Array.from({ length: 14 }, (_, k) => {
    if (k) {
      a += (rnd(i, 410 + k) - 0.5) * 1.1;
      p = [p[0] + Math.sin(a) * 0.7, 0.02, p[2] + Math.cos(a) * 0.7];
    }
    return p;
  });
});
/** How far (0..1) each crack has run after t seconds: a jump on every beat. */
const crackRun = (t: number, b: number) => clamp(0.25 + 0.75 * (1 - Math.exp(-t * 2.5)) * (0.55 + 0.15 * Math.min(3, Math.floor(t / b))));
const nearCrack = (x: number, z: number, run: number) => {
  let best = 9;
  for (const line of CRACKS) for (let k = 0; k < line.length * run; k++) best = Math.min(best, Math.hypot(line[k][0] - x - 0.5, line[k][2] - z - 0.5));
  return best;
};

export const EVENTS: Record<string, Event> = {
  break: {
    about: "the board bursts from the middle: squares fly up spinning, ring by ring, and drop into the void",
    abyss: true,
    sq: (x, z, t, b) => {
      const d = dist(x, z);
      const tt = t - d * b * 0.25;
      if (d > 7 || tt < 0) return tt < 0 && d <= 7 ? { lit: clamp(1 - (d * b * 0.25 - t) * 4) * 0.6 } : null;
      const up = (2.5 + 3 * rnd(x * 31 + z, 7)) * (1.2 - d / 7);
      const out = 0.6 + 1.4 * rnd(x, z + 9);
      const ang = Math.atan2(x + 0.5, z + 0.5);
      return { y: up * tt - 7 * tt * tt, ox: Math.sin(ang) * out * tt, oz: Math.cos(ang) * out * tt, ax: tt * (3 + 7 * rnd(x, z)), az: tt * (6 * rnd(z, x) - 3), lit: clamp(1 - tt * 2.5), a: clamp(2.5 - tt) };
    },
  },
  fall: {
    about: "the floor drops into nothing: the far rim collapses at once, then the board crumbles toward the middle, two rings a beat",
    abyss: true,
    sq: (x, z, t, b) => {
      const r = Math.max(Math.abs(x + 0.5), Math.abs(z + 0.5)) - 0.5;
      if (r < 0.6) return null;
      const start = Math.max(0, 6 - r) * b * 0.5 + rnd(x, z + 3) * 0.15;
      const tt = t - start;
      if (tt < -0.2) return null;
      if (tt < 0) return { y: 0.03 * Math.sin(t * 90 + x), lit: (tt + 0.2) * 3 };
      return { ...fallen(tt), ax: tt * (rnd(x, z) - 0.5) * 3, az: tt * (rnd(z, x) - 0.5) * 3, lit: clamp(0.6 - tt * 2) };
    },
  },
  quake: {
    about: "a ground wave on every beat: a ring of raised squares runs out from the middle, pieces jump",
    sq: (x, z, t, b) => {
      const d = dist(x, z);
      let y = 0;
      for (let k = Math.max(0, Math.floor(t / b) - 2); k * b <= t; k++) {
        const tk = t - k * b;
        y += 0.75 * Math.exp(-((d - tk * 9) ** 2) / 0.9) * Math.exp(-tk * 1.2);
      }
      return y < 0.01 ? null : { y, ax: -y * 0.25 * Math.sign(z + 0.5), az: y * 0.25 * Math.sign(x + 0.5), lit: clamp(y * 1.4) };
    },
  },
  tilt: {
    about: "everything round the board falls away, then it tips to one side: the pieces slide, tumble and drop off the edge",
    abyss: true,
    sq: (x, z, t) => {
      if (x < -4 || x >= 4 || z < -4 || z >= 6) {
        const tt = t - rnd(x, z) * 0.3;
        return tt < 0 ? null : fallen(tt);
      }
      const k = t - 0.3;
      if (k < 0) return { lit: clamp(t * 3) * 0.3 * (x === -4 || x === 3 ? 1 : 0) };
      return { az: -0.38 * ease(k / 0.7) - 0.04 * Math.sin(k * 14) * Math.exp(-k * 3), pivot: [0, 0, 0], lit: x === -4 || x === 3 ? 0.4 : 0 };
    },
    slide: (x, z, t) => {
      if (x < -4 || x >= 4 || z < -4 || z >= 6) return { dx: 0, dy: 0, roll: 0 };
      const k = Math.max(0, t - 0.45);
      const dx = 2.2 * k * k;
      const over = Math.max(0, x + 0.5 + dx - 4);
      return { dx, dy: -3 * over * over, roll: -dx * 0.6 };
    },
  },
  pulse: {
    about: "squares light up on every beat in a new pattern (checkers, rings, diagonals, a cross, sparks) and pop up",
    sq: (x, z, t, b) => {
      const n = Math.floor(t / b);
      const f = (t - n * b) / b;
      const d = Math.round(dist(x, z));
      const on = [
        (((x + z) % 2) + 2) % 2 === n % 2,
        d === (n % 5) + 1,
        (((x - z) % 4) + 4) % 4 === n % 4,
        x === 0 || x === -1 || z === 0 || z === -1,
        rnd(x * 13 + z, n) < 0.3,
      ][n % 5];
      if (!on || d > 9) return null;
      const lit = Math.exp(-f * 3.5);
      return { y: 0.1 * lit, lit };
    },
  },
  fold: {
    about: "the board folds up into a box: walls slam up behind and at both sides, one on each beat",
    sq: (x, z, t, b) => {
      const up = (k: number) => (Math.PI / 2) * back((t - k * b) / (b * 0.8));
      if (z >= 7 && t >= 0) return { ax: -up(0), pivot: [0, 0, 7], lit: clamp(1 - t / b) * 0.7 };
      if (x < -3 && t >= b) return { az: -up(1), pivot: [-3, 0, 0], lit: clamp(2 - t / b) * 0.7 };
      if (x >= 3 && t >= 2 * b) return { az: up(2), pivot: [3, 0, 0], lit: clamp(3 - t / b) * 0.7 };
      return null;
    },
  },
  crack: {
    about: "glowing cracks run out from the middle under the move, jumping on every beat; the squares on them sink and glow from below",
    sq: (x, z, t, b) => {
      const n = nearCrack(x, z, crackRun(t, b));
      if (n > 0.9) return null;
      const k = 1 - n / 0.9;
      return { y: -0.12 * k * ease(t * 3), ax: 0.06 * k * (rnd(x, z) - 0.5), az: 0.06 * k * (rnd(z, x) - 0.5), lit: k * (0.5 + 0.5 * Math.exp(-((t % b) / b) * 4)) };
    },
    over: (ctx, cam, t, b, accent) => {
      const run = crackRun(t, b);
      const beat = Math.exp(-((t % b) / b) * 4);
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (const [wide, col, a] of [[0.28, accent, 0.35], [0.1, accent, 0.9], [0.035, "#ffffff", 1]] as [number, string, number][]) {
        ctx.strokeStyle = col;
        ctx.globalAlpha = a * (0.7 + 0.3 * beat);
        for (const line of CRACKS) {
          const pts = line.slice(0, Math.max(2, Math.ceil(line.length * run))).map((p) => project(cam, ...p));
          for (let k = 1; k < pts.length; k++) {
            const p = pts[k - 1];
            const q = pts[k];
            if (!p || !q) continue;
            ctx.lineWidth = Math.max(1, wide * q.s * (1 - k / line.length));
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(q.x, q.y);
            ctx.stroke();
          }
        }
      }
      ctx.restore();
    },
  },
  rise: {
    about: "squares shoot up into pillars of new heights on every beat, the middle highest: the pieces ride on them",
    sq: (x, z, t, b) => {
      const d = dist(x, z);
      if (d > 8) return null;
      const n = Math.floor(t / b);
      const h = (k: number) => (d < 1 ? 1.4 : 0.2 + 1.1 * rnd(x * 7 + z, k + 50) * (1 - d / 9)) * ease(t * 2.5 - d * 0.12);
      const y = h(n - 1) + (h(n) - h(n - 1)) * back((t - n * b) / (b * 0.5));
      return { y, th: y + 0.2, lit: clamp(1 - (t - n * b) / (b * 0.6)) * 0.5 };
    },
  },
  flip: {
    about: "a flip wave runs out from the middle on every beat: each square turns over and shows the accent colour, the next wave turns it back",
    sq: (x, z, t, b) => {
      const d = dist(x, z);
      if (d > 9) return null;
      const k = t - d * 0.07;
      if (k < 0) return null;
      const n = Math.floor(k / b);
      const f = ease((k - n * b) / (b * 0.6));
      return { ax: Math.PI * (n + f), pivot: [x + 0.5, 0, z + 0.5], y: 0.5 * Math.sin(Math.PI * f), lit: Math.sin(Math.PI * f) * 0.5 };
    },
    slide: (x, z, t, b) => {
      const k = t - dist(x, z) * 0.07;
      const f = k < 0 ? 0 : ease((k % b) / (b * 0.6));
      return { dx: 0, dy: 0.9 * Math.sin(Math.PI * f), roll: 0 };
    },
  },
  drain: {
    about: "a whirlpool opens in the middle: the squares spiral in and fall into the hole, faster and faster",
    abyss: true,
    sq: (x, z, t) => {
      const cx = x + 0.5;
      const cz = z + 0.5;
      const r0 = Math.hypot(cx, cz);
      if (r0 > 9) return null;
      const r = r0 - t * t * 1.4;
      const turn = t * (2.6 / (0.6 + r0 * 0.25));
      const a0 = Math.atan2(cx, cz) + turn;
      const rr = Math.max(0, r);
      const y = r < 0.8 ? -6 * (0.8 - r) ** 2 : 0;
      return { ox: Math.sin(a0) * rr - cx, oz: Math.cos(a0) * rr - cz, y, ax: -turn * 0.2, a: clamp(1 + (r - 0.8) / 2.5), lit: clamp(1 - r / 3) * 0.6 };
    },
  },
};

let ev: Event | undefined;
let te = 0;
let beat = 0.5;
let accent = "#c6ff3d";
/** Sets this frame's board event from the shot (`board`, `boardAt`, `beat`) and the shot's age in seconds. */
export function setBoard(shot: { board?: string; boardAt?: number; beat?: number; accent?: string }, age: number) {
  accent = shot.accent ?? "#c6ff3d";
  ev = shot.board ? EVENTS[shot.board] : undefined;
  te = age - (shot.boardAt ?? 0);
  beat = shot.beat ?? 0.5;
  if (te < 0) ev = undefined;
}
/** The look's accent colour (glow of the squares, cracks). */
export const boardAccent = (col: string) => {
  accent = col;
};

const turn = ([x, y, z]: V3, m: Move): V3 => {
  const [px, py, pz] = m.pivot ?? [0, 0, 0];
  let dx = x - px;
  let dy = y - py;
  let dz = z - pz;
  if (m.ax) [dy, dz] = [dy * Math.cos(m.ax) - dz * Math.sin(m.ax), dy * Math.sin(m.ax) + dz * Math.cos(m.ax)];
  if (m.az) [dx, dy] = [dx * Math.cos(m.az) - dy * Math.sin(m.az), dx * Math.sin(m.az) + dy * Math.cos(m.az)];
  return [px + dx + (m.ox ?? 0), py + dy + (m.y ?? 0), pz + dz + (m.oz ?? 0)];
};

/** A piece moved with the square under it (and sliding, where the event says so). Unchanged without an event. */
export function place<P extends { x: number; y?: number; z: number; roll?: number; pitch?: number; alpha?: number }>(p: P): P {
  if (!ev) return p;
  const x = Math.floor(p.x);
  const z = Math.floor(p.z);
  const m = ev.sq(x, z, te, beat);
  const s = ev.slide?.(x, z, te, beat);
  if (!m && !s) return p;
  // The slide runs along the tilted square; a drop off its edge falls straight down.
  const [nx, ty, nz] = turn([p.x + (s?.dx ?? 0), p.y ?? 0, p.z], m ?? {});
  const ny = ty + (s?.dy ?? 0);
  return { ...p, x: nx, y: ny, z: nz, pitch: (p.pitch ?? 0) + (m?.ax ?? 0), roll: (p.roll ?? 0) - (m?.az ?? 0) + (s?.roll ?? 0), alpha: (p.alpha ?? 1) * (m?.a ?? 1) * clamp(1 + ny / 2.5) };
}

const SHADE = "rgba(0,0,0,0.5)";
/** Visible faces wind with a negative area on the picture (y down); all faces below are wound that way seen from outside. */
const area = (q: Spot[]) => q.reduce((s, p, i) => s + p.x * q[(i + 1) % q.length].y - q[(i + 1) % q.length].x * p.y, 0);

/**
 * Paints the board squares around the camera (or the squares inside `bounds` [x0, x1, z0, z1]) moved by this frame's event.
 * Returns false when no event runs, so the caller paints its flat board as before.
 */
export function board(ctx: Ctx, cam: Cam, a: string, b: string, reach: number, bounds?: [number, number, number, number]): boolean {
  if (!ev) return false;
  const [x0, x1, z0, z1] = bounds ?? [Math.floor(cam.x) - reach, Math.floor(cam.x) + reach, Math.floor(cam.z) - reach, Math.floor(cam.z) + reach];
  if (ev.abyss) {
    const g = project(cam, 0, -7, 2);
    if (g) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const r = g.s * 9;
      const grad = ctx.createRadialGradient(g.x, g.y, 0, g.x, g.y, r);
      grad.addColorStop(0, accent);
      grad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.globalAlpha = 0.22 * clamp(te * 2);
      ctx.fillStyle = grad;
      ctx.fillRect(g.x - r, g.y - r, r * 2, r * 2);
      ctx.restore();
    }
  }
  const items: { d: number; faces: [Spot[], string, number][]; fade: number }[] = [];
  for (let x = x0; x < x1; x++) for (let z = z0; z < z1; z++) {
    const fade = (bounds ? 1 : clamp(1.1 - Math.hypot(x + 0.5 - cam.x, z + 0.5 - cam.z) / reach)) * 1;
    if (fade <= 0) continue;
    const m = ev.sq(x, z, te, beat) ?? {};
    const al = fade * (m.a ?? 1);
    if (al <= 0.01) continue;
    const col = (((x + z) % 2) + 2) % 2 ? a : b;
    const t = m.th ?? 0.22;
    const P = (px: number, py: number, pz: number) => turn([px, py, pz], m);
    const c = P(x + 0.5, 0, z + 0.5);
    const centre = project(cam, ...c);
    if (!centre || centre.d < 0.9) continue;
    const X = x + 1;
    const Z = z + 1;
    const moved = m.y || m.ax || m.az || m.ox || m.oz;
    const quads: [V3[], string, number][] = [[[P(x, 0, z), P(X, 0, z), P(X, 0, Z), P(x, 0, Z)], col, m.lit ?? 0]];
    if (moved) quads.push(
      [[P(x, 0, z), P(x, -t, z), P(X, -t, z), P(X, 0, z)], col, -1],
      [[P(X, 0, Z), P(X, -t, Z), P(x, -t, Z), P(x, 0, Z)], col, -1],
      [[P(x, 0, Z), P(x, -t, Z), P(x, -t, z), P(x, 0, z)], col, -1],
      [[P(X, 0, z), P(X, -t, z), P(X, -t, Z), P(X, 0, Z)], col, -1],
      [[P(x, -t, Z), P(X, -t, Z), P(X, -t, z), P(x, -t, z)], accent, -2],
    );
    const faces: [Spot[], string, number][] = [];
    for (const [pts, fill, lit] of quads) {
      const q = pts.map((p) => project(cam, ...p));
      if (q.some((p) => !p)) continue;
      if (area(q as Spot[]) < 0 || !moved) faces.push([q as Spot[], fill, lit]);
    }
    // A square right at the lens (a pillar, a wall) would fill the picture: it fades out instead.
    items.push({ d: centre.d, faces, fade: al * clamp((centre.d - 1.2) / 2.5) });
  }
  items.sort((p, q) => q.d - p.d);
  for (const { faces, fade } of items) for (const [q, fill, lit] of faces) {
    ctx.globalAlpha = fade;
    ctx.beginPath();
    for (const p of q) ctx.lineTo(p.x, p.y);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (lit === -1) {
      ctx.fillStyle = SHADE;
      ctx.fill();
    } else if (lit === -2) {
      // The underside: dark, with the accent showing through (the flip wave's colour).
      ctx.fillStyle = "rgba(0,0,0,0.25)";
      ctx.fill();
    } else if (lit > 0) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = fade * Math.min(1, lit);
      ctx.fillStyle = accent;
      ctx.fill();
      ctx.restore();
    }
  }
  ctx.globalAlpha = 1;
  ev.over?.(ctx, cam, te, beat, accent);
  return true;
}
