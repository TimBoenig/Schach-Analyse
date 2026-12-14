// Entrances and promotions for the video director (scripts/video.py): two shots, "enter" (a piece arrives on the board)
// and "promote" (a pawn turns into another piece). Each has many variants, picked with the plan option "enter" or
// "promote" ("enter": "meteor", "promote": "pillar"). Every variant cuts hard from the build-up to a close, low view on the
// hit, so it sits in a fast edit. Kept out of director.ts so other shot work there does not collide with it.
import type { PieceSymbol } from "chess.js";

import { rgba } from "../src/ui/studio/draw2d";
import { rnd, TAU } from "../src/ui/studio/motion/kit";
import { piece, pieceOf } from "../src/ui/studio/motion/modelFx";
import { project, type Cam } from "../src/ui/studio/motion/worldFx";
import type { Look, P3, PlanShot, Shot } from "./director";

type RGB = [number, number, number];
/** The director's own painting helpers (see `video.py api`). */
export interface Kit {
  ctx: CanvasRenderingContext2D;
  W: number;
  H: number;
  lens: number;
  /** The director's camera (with its camera effects applied). */
  lookAt: (x: number, y: number, z: number, tx: number, ty: number, tz: number, f: number) => Cam;
  stage: (cam: Cam, shot: PlanShot) => Look;
  pieces: (cam: Cam, list: P3[]) => void;
  glow: (x: number, y: number, r: number, col: string, a?: number) => void;
  slam: (cam: Cam, x: number, z: number, t: number, size?: number) => void;
  words: (text: string, age: number, from: number, col: string, y: number) => void;
  white: (a: number, col?: string) => void;
  speed: (age: number, col: string, a: number) => void;
  shake: (age: number, amp: number) => void;
  vignette: (s: number) => void;
  fog: (age: number, col: string, y?: number) => void;
  line3: (cam: Cam, p0: [number, number, number], p1: [number, number, number], col: string, wide: number, k: number) => void;
  sidesOf: (shot: PlanShot) => [RGB, RGB];
}

/** What a variant paints with: the moment of the hit, the camera, the world and the hero piece it may change. */
interface Scene {
  age: number;
  /** Seconds since the hit (negative before it). */
  t: number;
  hit: number;
  life: number;
  cam: Cam;
  l: Look;
  mine: RGB;
  theirs: RGB;
  /** The piece that arrives (enter) or that the pawn becomes (promote). */
  type: PieceSymbol;
  /** promote: the piece before the change. */
  was: PieceSymbol;
  hero: P3 | null;
  extra: P3[];
}
interface Variant {
  /** Second of the hit (at most 45 % of the shot). */
  hit: number;
  /** The camera before the hit; after it the default is a low, slow orbit close to the hero. */
  before: (age: number, hit: number) => Cam;
  after?: (t: number) => Cam;
  /** Camera shake before the hit (k = share of the build-up done). */
  rumble?: (k: number) => number;
  /** Painted before the pieces (behind them); may change s.hero and add pieces to s.extra. */
  under?: (s: Scene) => void;
  /** Painted over the pieces. */
  over?: (s: Scene) => void;
  /** How long the white flash on the hit lasts (0 = none). */
  flash?: number;
  /** The hero piece is drawn by the variant itself (clipped, sliced ...). */
  own?: boolean;
}

const clamp = (k: number) => Math.max(0, Math.min(1, k));
const ease = (k: number) => 1 - Math.pow(1 - clamp(k), 3);
const mix = (a: RGB, b: RGB, k: number): RGB => a.map((v, i) => v + (b[i] - v) * clamp(k)) as RGB;
const HOT: RGB = [1, 0.45, 0.08];
const WHITE_HOT: RGB = [1, 0.92, 0.7];

export function arrivalShots(k: Kit): Record<string, Shot> {
  const { ctx, W, H, lens, glow, pieces, lookAt } = k;
  const tall = (type: PieceSymbol, scale: number) => piece(type).tall * scale;
  const orbit = (t: number) => lookAt(Math.sin(0.5 + t * 0.55) * 3.3, 0.5, -Math.cos(0.5 + t * 0.55) * 3.3, 0, 1.1, 0, lens);

  /** Additive drawing for a block of light effects. */
  const lit = (draw: () => void) => {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    draw();
    ctx.restore();
  };
  /** A jagged bolt from (x0, y0) to (x1, y1) on the picture, its zigzag fixed by `seed`. */
  const bolt = (x0: number, y0: number, x1: number, y1: number, seed: number, wide: number, col: string, a = 1) => {
    const n = 14;
    const pts: [number, number][] = [];
    const len = Math.hypot(x1 - x0, y1 - y0);
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const off = i && i < n ? (rnd(i, seed) - 0.5) * len * 0.16 : 0;
      pts.push([x0 + (x1 - x0) * u + off, y0 + (y1 - y0) * u + off * 0.2]);
    }
    lit(() => {
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      for (const [lw, al, cc] of [[wide * 6, 0.18, col], [wide * 2.2, 0.6, col], [wide * 0.7, 1, "#ffffff"]] as [number, number, string][]) {
        ctx.strokeStyle = cc;
        ctx.globalAlpha = al * a;
        ctx.lineWidth = lw;
        ctx.beginPath();
        for (const [x, y] of pts) ctx.lineTo(x, y);
        ctx.stroke();
      }
      // A forked branch from the middle.
      const [bx, by] = pts[5 + (seed % 4)];
      ctx.globalAlpha = 0.7 * a;
      ctx.strokeStyle = col;
      ctx.lineWidth = wide;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + (rnd(seed, 3) - 0.5) * len * 0.5, by + len * 0.2);
      ctx.stroke();
    });
  };
  /** A soft dark puff of smoke at a world point. */
  const puff = (cam: Cam, x: number, y: number, z: number, r: number, a: number, col = "18,16,20") => {
    const s = project(cam, x, y, z);
    if (!s || a <= 0) return;
    const rr = s.s * r;
    const g = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, rr);
    g.addColorStop(0, `rgba(${col},${a})`);
    g.addColorStop(0.6, `rgba(${col},${a * 0.6})`);
    g.addColorStop(1, `rgba(${col},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(s.x - rr, s.y - rr, rr * 2, rr * 2);
  };
  /** Flames licking up from ground point (x, z): n tongues, `high` squares tall. */
  const flames = (cam: Cam, x: number, z: number, age: number, n: number, high: number, wide: number, a = 1) => lit(() => {
    for (let i = 0; i < n; i++) {
      const u = (rnd(i, 61) + age * (1.1 + 0.9 * rnd(i, 62))) % 1;
      const ang = rnd(i, 63) * TAU;
      const rr = wide * (1 - u * 0.7) * rnd(i, 64);
      const s = project(cam, x + Math.cos(ang) * rr, u * high, z + Math.sin(ang) * rr);
      if (!s) continue;
      const r = s.s * (0.45 * (1 - u) + 0.08);
      glow(s.x, s.y, r, u < 0.35 ? "rgba(255,240,170,0.9)" : u < 0.7 ? "rgba(255,130,30,0.8)" : "rgba(200,40,10,0.6)", a * (1 - u * 0.6));
    }
  });
  /** Glowing embers or sparks flying from ground point (x, z) since t seconds ago. */
  const sparks = (cam: Cam, x: number, z: number, t: number, n: number, force: number, col: string) => {
    if (t < 0) return;
    ctx.fillStyle = col;
    lit(() => {
      for (let i = 0; i < n; i++) {
        const a = rnd(i, 71) * TAU;
        const v = force * (0.4 + rnd(i, 72));
        const life = 0.5 + rnd(i, 73);
        if (t > life) continue;
        const s = project(cam, x + Math.cos(a) * v * t, Math.max(0, (1 + 4 * rnd(i, 74)) * force * t - 4.9 * t * t), z + Math.sin(a) * v * t);
        if (!s) continue;
        ctx.globalAlpha = 1 - t / life;
        const sz = Math.max(2, s.s * 0.05);
        ctx.fillRect(s.x, s.y, sz, sz);
      }
    });
  };
  /** Cracks on the board from ground point (x, z), glowing; k = how far they reach. */
  const cracks = (cam: Cam, x: number, z: number, k: number, col: string, a = 1) => {
    if (k <= 0 || a <= 0) return;
    lit(() => {
      ctx.strokeStyle = col;
      ctx.lineCap = "round";
      for (let i = 0; i < 11; i++) {
        let ang = (i / 11) * TAU + rnd(i, 51);
        let px = x;
        let pz = z;
        const steps = 6;
        ctx.beginPath();
        const p0 = project(cam, px, 0.01, pz);
        if (!p0) continue;
        ctx.moveTo(p0.x, p0.y);
        for (let j = 0; j < steps * k; j++) {
          ang += (rnd(i, j + 52) - 0.5) * 0.9;
          px += Math.cos(ang) * 0.45;
          pz += Math.sin(ang) * 0.45;
          const p = project(cam, px, 0.01, pz);
          if (p) ctx.lineTo(p.x, p.y);
        }
        for (const [lw, al] of [[14, 0.25], [4, 0.9]]) {
          ctx.globalAlpha = al * a;
          ctx.lineWidth = lw * (p0.s / 300);
          ctx.stroke();
        }
      }
    });
  };
  /** A ring of light running out over the board from (x, z), t seconds ago. */
  const ring = (cam: Cam, x: number, z: number, t: number, reach: number, col: string, wide = 1) => {
    const s = project(cam, x, 0, z);
    if (!s || t < 0 || t > 0.8) return;
    const u = t / 0.8;
    const r = s.s * (0.3 + reach * ease(u));
    lit(() => {
      ctx.strokeStyle = col;
      ctx.globalAlpha = 1 - u;
      ctx.lineWidth = s.s * 0.2 * wide * (1 - u) + 2;
      ctx.beginPath();
      ctx.ellipse(s.x, s.y, r, r * Math.max(0.12, Math.abs(Math.sin(cam.pitch))), 0, 0, TAU);
      ctx.stroke();
    });
  };
  /** A column of light standing on (x, z), `wide` squares across. */
  const pillar = (cam: Cam, x: number, z: number, wide: number, col: string, a: number) => {
    const g = project(cam, x, 0, z);
    if (!g || a <= 0) return;
    const w = g.s * wide;
    lit(() => {
      const beam = ctx.createLinearGradient(g.x - w, 0, g.x + w, 0);
      beam.addColorStop(0, rgba(col, 0));
      beam.addColorStop(0.35, rgba(col, 0.5 * a));
      beam.addColorStop(0.5, `rgba(255,255,255,${0.9 * a})`);
      beam.addColorStop(0.65, rgba(col, 0.5 * a));
      beam.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = beam;
      ctx.fillRect(g.x - w, -H, w * 2, g.y + H);
    });
    glow(g.x, g.y, w * 3, rgba(col, 0.8), a);
  };
  /** Only what is above the board's line at the hero is painted inside (pieces rising out of the ground). */
  const aboveGround = (cam: Cam, draw: () => void) => {
    const g = project(cam, 0, 0, 0);
    ctx.save();
    if (g) {
      ctx.beginPath();
      ctx.rect(-W, -H * 2, W * 2, H * 2 + g.y);
      ctx.clip();
    }
    draw();
    ctx.restore();
  };
  /** Small pieces of the other side flying in from everywhere to the hero (k = 0 far away, 1 arrived). */
  const swarm = (n: number, kk: number, color: RGB): P3[] =>
    Array.from({ length: n }, (_, i): P3 => {
      const a = rnd(i, 91) * TAU + kk * 3;
      const d = (1 - kk) * (3 + 5 * rnd(i, 92));
      return { type: (["p", "n", "b", "r", "q", "k"] as PieceSymbol[])[i % 6], x: Math.cos(a) * d, y: 0.9 + (1 - kk) * (rnd(i, 93) - 0.3) * 5, z: Math.sin(a) * d, color, scale: 0.18 + 0.2 * rnd(i, 94), roll: kk * 9 + i, pitch: kk * 7, metal: 1 };
    });
  /** Small shards flying out from the hero t seconds after a burst. */
  const shards = (n: number, t: number, color: RGB, y0 = 0.8): P3[] =>
    t < 0 || t > 1.4 ? [] : Array.from({ length: n }, (_, i): P3 => {
      const a = rnd(i, 95) * TAU;
      const v = 2 + 5 * rnd(i, 96);
      return { type: (["p", "n", "b", "r"] as PieceSymbol[])[i % 4], x: Math.cos(a) * v * t, y: Math.max(0, y0 + (2 + 5 * rnd(i, 97)) * t - 4.9 * t * t), z: Math.sin(a) * v * t, color, scale: 0.15 + 0.2 * rnd(i, 98), roll: t * 12 + i, pitch: t * 9, alpha: clamp(1.6 - t * 1.2), metal: 1 };
    });
  /** The pieces of the other side standing around the hero; the hit throws them away. */
  const crowd = (s: Scene, n: number): P3[] =>
    Array.from({ length: n }, (_, i): P3 => {
      const a = (i / n) * TAU + 0.4;
      const d = 2.4 + 0.6 * (i % 2);
      const u = Math.max(0, s.t - d / 14);
      const fly = s.t > 0 ? u : 0;
      return { type: (["p", "n", "b", "r", "p", "q"] as PieceSymbol[])[i % 6], x: Math.cos(a) * (d + 6 * fly), y: Math.max(0, 7 * fly - 6 * fly * fly), z: Math.sin(a) * (d + 6 * fly), color: s.theirs, scale: 1, yaw: -a, roll: fly * (5 + 3 * rnd(i, 99)), pitch: fly * 3, alpha: clamp(2.2 - fly * 2), metal: 0.9 };
    }).filter((p) => p.alpha! > 0);

  const ENTER: Record<string, Variant> = {
    // Falls from the sky as a burning comet, hits, leaves a crater with glowing cracks.
    meteor: {
      hit: 0.75,
      // The camera follows the comet down: it is in the picture from frame 0.
      before: (age, hit) => lookAt(1.4, 0.5, -6 + age, 2.5 * (1 - age / hit), 0.8 + 6 * (1 - age / hit), 0, lens),
      rumble: (q) => 6 + 40 * q * q,
      under: (s) => {
        if (s.t < 0) {
          const q = s.age / s.hit;
          const x = 5 * (1 - q);
          const y = 13 * (1 - q);
          s.hero!.x = x;
          s.hero!.y = y;
          s.hero!.color = mix(s.mine, WHITE_HOT, 0.8);
          s.hero!.roll = q * 6;
          k.line3(s.cam, [x, y + 1, 0], [x + 9, y + 36, 0], "#ff7a1a", 70, 1);
          const p = project(s.cam, x, y + 1, 0);
          if (p) glow(p.x, p.y, p.s * 3.5, "rgba(255,170,60,0.95)");
          const g = project(s.cam, 0, 0, 0);
          if (g) glow(g.x, g.y, g.s * (1 + 3 * q), "rgba(255,90,30,0.7)", q);
          sparks(s.cam, x, 0, 0.3, 30, 1.2, "#ffd27a");
        } else {
          const g = project(s.cam, 0, 0, 0);
          if (g) {
            ctx.save();
            ctx.translate(g.x, g.y);
            ctx.scale(1, Math.max(0.15, Math.sin(s.cam.pitch)));
            const cr = ctx.createRadialGradient(0, 0, 0, 0, 0, g.s * 1.6);
            cr.addColorStop(0, "rgba(0,0,0,0.95)");
            cr.addColorStop(0.7, "rgba(40,10,0,0.6)");
            cr.addColorStop(1, "rgba(0,0,0,0)");
            ctx.fillStyle = cr;
            ctx.fillRect(-g.s * 1.6, -g.s * 1.6, g.s * 3.2, g.s * 3.2);
            ctx.restore();
          }
          cracks(s.cam, 0, 0, ease(s.t / 0.35), "#ff6a1a", clamp(1.6 - s.t * 0.6));
          for (let i = 0; i < 3; i++) k.slam(s.cam, 0, 0, s.t - i * 0.1, 2 + i * 1.4);
          s.hero!.color = mix(WHITE_HOT, s.mine, s.t / 1.2);
          s.extra.push(...shards(26, s.t, [0.25, 0.2, 0.18], 0.1));
        }
      },
      over: (s) => {
        if (s.t < 0) k.speed(s.age, "#ff9a3a", 0.5);
        else {
          sparks(s.cam, 0, 0, s.t, 60, 3, "#ffc46a");
          for (let i = 0; i < 6; i++) puff(s.cam, Math.cos(i) * (1 + s.t * 2), 0.4 + s.t * 0.8, Math.sin(i) * (1 + s.t * 2), 1 + s.t, 0.5 * clamp(1 - s.t / 1.5), "40,30,26");
        }
      },
    },
    // Rises out of a pit of fire, red-hot, then cools down to its colour.
    inferno: {
      hit: 0.9,
      before: (age) => lookAt(0.6, 0.7, -3.6 + age * 0.4, 0, 1.2, 0, lens),
      rumble: (q) => 8 + 20 * q,
      own: true,
      under: (s) => {
        const q = clamp(s.age / s.hit);
        const g = project(s.cam, 0, 0, 0);
        if (g) glow(g.x, g.y, g.s * 2.6, "rgba(255,80,10,0.9)");
        flames(s.cam, 0, 0, s.age, s.t < 0 ? 70 : 90, s.t < 0 ? 2.6 : 4 * clamp(1 - s.t / 1.2) + 1.2, s.t < 0 ? 0.8 : 1.1, s.t < 0 ? 0.5 + 0.5 * q : 1);
        const h = tall(s.type, s.hero!.scale!);
        s.hero!.y = s.t < 0 ? -h * (1 - ease(q)) : 0;
        s.hero!.color = mix(HOT, s.mine, s.t / 1.4);
        aboveGround(s.cam, () => pieces(s.cam, [s.hero!]));
      },
      over: (s) => {
        flames(s.cam, 0, 0, s.age + 0.37, 30, 2.2, 1.2, s.t < 0 ? 0.7 : clamp(1 - s.t / 1.5));
        sparks(s.cam, 0, 0, (s.age % 0.8), 24, 1.6, "#ffb04a");
        if (s.t >= 0) {
          sparks(s.cam, 0, 0, s.t, 70, 3, "#ffd27a");
          k.white(clamp(0.5 - s.t), "#ff5a10");
        }
      },
      flash: 0.12,
    },
    // A swirling column of black smoke; it blows apart and the piece stands where it was.
    smoke: {
      hit: 0.9,
      before: (age) => lookAt(-1.2, 1.1, -4 + age * 0.6, 0, 1.4, 0, lens),
      rumble: () => 5,
      under: (s) => {
        if (s.t < 0) s.hero!.alpha = 0.25;
      },
      over: (s) => {
        const blow = s.t < 0 ? 0 : ease(s.t / 0.8);
        for (let i = 0; i < 46; i++) {
          const y = (i / 46) * 4.5;
          const a = s.age * (3 + rnd(i, 81)) + i * 1.7;
          const r = 0.5 + y * 0.15 + rnd(i, 82) * 0.3 + blow * (2 + 4 * rnd(i, 83));
          puff(s.cam, Math.cos(a) * r, y + blow * rnd(i, 84) * 2, Math.sin(a) * r, 0.8 + 0.4 * rnd(i, 85) + blow, 0.75 * (1 - blow), i % 3 ? "70,64,80" : "120,112,130");
        }
        // Light flickering inside the smoke before it breaks, and a rim of the look's light around the column.
        if (s.t < 0) {
          const g = project(s.cam, 0, 0.3, 0);
          if (g) glow(g.x, g.y, g.s * 3, rgba(s.l.accent, 0.5));
        }
        if (s.t < 0 && rnd(Math.floor(s.age * 14), 86) > 0.6) {
          const p = project(s.cam, 0, 1 + 2 * rnd(Math.floor(s.age * 14), 87), 0);
          if (p) glow(p.x, p.y, p.s * 1.6, rgba(s.l.accent, 0.9));
        }
        if (s.t >= 0) ring(s.cam, 0, 0, s.t, 4, s.l.accent, 1.5);
      },
      flash: 0.1,
    },
    // Teleports in: sparks rush together, the piece flickers in as torn slices, snaps solid with a ring.
    teleport: {
      hit: 0.8,
      before: (age) => lookAt(Math.sin(age) * 3, 1.3, -Math.cos(age) * 3, 0, 1, 0, lens),
      rumble: (q) => 3 + 10 * q,
      own: true,
      under: (s) => {
        const q = clamp(s.age / s.hit);
        if (s.t < 0) {
          lit(() => {
            ctx.fillStyle = s.l.accent;
            for (let i = 0; i < 70; i++) {
              const a = rnd(i, 31) * TAU;
              const d = (1 - ((q + rnd(i, 32)) % 1)) * 4;
              const p = project(s.cam, Math.cos(a) * d, 1 + (rnd(i, 33) - 0.5) * d, Math.sin(a) * d);
              if (!p) continue;
              ctx.globalAlpha = 1 - d / 4;
              ctx.fillRect(p.x, p.y, 6, 6 + d * 10);
            }
          });
          pillar(s.cam, 0, 0, 0.35 + 0.3 * q, s.l.accent, 0.3 + 0.5 * q);
        }
        const h = project(s.cam, 0, tall(s.type, s.hero!.scale!) / 2, 0);
        if (!h) return;
        const strips = 12;
        const tear = s.t < 0 ? (1 - q) * 160 : Math.max(0, 40 * (1 - s.t / 0.15));
        const span = h.s * 2.4;
        for (let i = 0; i < strips; i++) {
          if (s.t < 0 && rnd(i, Math.floor(s.age * 20)) > 0.35 + q * 0.6) continue;
          ctx.save();
          ctx.beginPath();
          ctx.rect(-W, h.y - span / 2 + (i * span) / strips, W * 2, span / strips + 1);
          ctx.clip();
          ctx.translate((rnd(i, Math.floor(s.age * 25)) - 0.5) * tear * 2, 0);
          pieces(s.cam, [s.hero!]);
          ctx.restore();
        }
      },
      over: (s) => {
        if (s.t >= 0) {
          ring(s.cam, 0, 0, s.t, 3.5, s.l.accent, 2);
          ring(s.cam, 0, 0, s.t - 0.12, 5, "#ffffff", 1);
        }
      },
      flash: 0.15,
    },
    // A storm: lightning hits the square twice, the third bolt brings the piece; arcs crawl over it after.
    lightning: {
      hit: 0.8,
      before: (age) => lookAt(2.2, 0.9, -4.2 + age * 0.5, 0, 1.8, 0, lens),
      rumble: () => 6,
      under: (s) => {
        const strikes = [0.18, 0.45, s.hit];
        const last = strikes.filter((x) => x <= s.age).pop();
        const g = project(s.cam, 0, 0, 0);
        if (s.t < 0) s.hero!.alpha = 0;
        if (g) {
          if (last !== undefined) {
            const since = s.age - last;
            if (since < 0.12) {
              k.white(0.5 * (1 - since / 0.12), "#bcd4ff");
              bolt(g.x + (rnd(strikes.indexOf(last), 5) - 0.5) * W * 0.6, -H * 0.6, g.x, g.y, strikes.indexOf(last) + 2, 10, "#9fc2ff");
            }
          }
          cracks(s.cam, 0, 0, s.age > 0.18 ? 0.5 + 0.5 * clamp(s.age - 0.18) : 0, "#9fc2ff", s.t < 0 ? 0.6 : clamp(1.2 - s.t * 0.5));
          glow(g.x, g.y, g.s * 2, "rgba(140,180,255,0.6)", s.age > 0.18 ? 1 : 0);
        }
      },
      over: (s) => {
        if (s.t < 0) return;
        const h = project(s.cam, 0, tall(s.type, s.hero!.scale!) / 2, 0);
        const n = Math.floor(s.age * 18);
        if (h && s.t < 1.4) for (let i = 0; i < 3; i++) {
          const a = rnd(i, n) * TAU;
          const r = h.s * (0.4 + 0.5 * rnd(i, n + 1));
          bolt(h.x + Math.cos(a) * r, h.y + Math.sin(a) * r * 1.6, h.x + Math.cos(a + 1.4) * r, h.y + Math.sin(a + 1.4) * r * 1.6, n + i, 3, "#a8c8ff", clamp(1.4 - s.t));
        }
        sparks(s.cam, 0, 0, s.t, 50, 2.6, "#cfe0ff");
        ring(s.cam, 0, 0, s.t, 4.5, "#9fc2ff", 1.5);
      },
      flash: 0.2,
    },
    // The board cracks open with light from below, chips lift, the piece bursts up out of the rift.
    rift: {
      hit: 0.85,
      before: (age) => lookAt(0.8, 2.2 - age, -4, 0, 0.6, 0, lens),
      rumble: (q) => 10 + 50 * q,
      own: true,
      under: (s) => {
        const q = clamp(s.age / s.hit);
        cracks(s.cam, 0, 0, 0.3 + 0.7 * q, s.l.accent, s.t < 0 ? 1 : clamp(1.5 - s.t * 0.7));
        const g = project(s.cam, 0, 0, 0);
        if (g) {
          glow(g.x, g.y, g.s * (1 + 2 * q), rgba(s.l.accent, 0.9));
          lit(() => {
            for (let i = 0; i < 7; i++) {
              const x = g.x + (rnd(i, 41) - 0.5) * g.s * 2;
              const gr = ctx.createLinearGradient(0, g.y, 0, g.y - H * 0.6);
              gr.addColorStop(0, rgba(s.l.accent, 0.35 * q));
              gr.addColorStop(1, rgba(s.l.accent, 0));
              ctx.fillStyle = gr;
              ctx.fillRect(x - g.s * 0.08, g.y - H * 0.6, g.s * 0.16, H * 0.6);
            }
          });
        }
        const h = tall(s.type, s.hero!.scale!);
        s.hero!.y = s.t < 0 ? -h * (1 - q * 0.25) : Math.max(0, 2.4 * Math.sin(Math.min(Math.PI, s.t * 6)) * clamp(1 - s.t * 2));
        if (s.t >= 0 && s.t < 0.1) s.hero!.y = 0.4;
        s.extra.push(...shards(30, s.t, mix(s.theirs, [0.5, 0.5, 0.5], 0.3), 0));
        if (s.t < 0) aboveGround(s.cam, () => pieces(s.cam, [s.hero!]));
        else pieces(s.cam, [s.hero!]);
      },
      over: (s) => {
        ctx.fillStyle = "#e8e2d6";
        const g = project(s.cam, 0, 0, 0);
        if (g && s.t < 0) for (let i = 0; i < 18; i++) {
          const up = ((s.age * (0.5 + rnd(i, 42)) + rnd(i, 43)) % 1) * 3;
          const p = project(s.cam, (rnd(i, 44) - 0.5) * 4, up, (rnd(i, 45) - 0.5) * 4);
          if (p) ctx.fillRect(p.x, p.y, p.s * 0.2, p.s * 0.08);
        }
        if (s.t >= 0) {
          sparks(s.cam, 0, 0, s.t, 70, 3.4, s.l.accent);
          ring(s.cam, 0, 0, s.t, 5, s.l.accent, 2);
        }
      },
      flash: 0.15,
    },
    // Hundreds of tiny pieces swirl in from all sides and fuse into the hero.
    assemble: {
      hit: 0.9,
      before: (age) => lookAt(Math.sin(age * 1.6) * 4, 1.4, -Math.cos(age * 1.6) * 4, 0, 1.1, 0, lens),
      rumble: (q) => 4 + 16 * q,
      under: (s) => {
        if (s.t < 0) {
          s.hero!.alpha = clamp((s.age / s.hit - 0.75) * 4);
          s.extra.push(...swarm(90, ease(s.age / s.hit), s.mine));
          const h = project(s.cam, 0, 1, 0);
          if (h) glow(h.x, h.y, h.s * 2 * (s.age / s.hit), rgba(s.l.accent, 0.8));
        }
      },
      over: (s) => {
        if (s.t < 0) k.speed(s.age, s.l.accent, 0.3);
        else {
          ring(s.cam, 0, 0, s.t, 4, s.l.accent, 2);
          sparks(s.cam, 0, 0, s.t, 40, 2.4, "#ffffff");
        }
      },
      flash: 0.14,
    },
    // Lands small, then grows into a giant; the camera drops to the ground and looks up at it.
    titan: {
      hit: 0.55,
      before: () => lookAt(0.5, 1.3, -3.4, 0, 0.8, 0, lens),
      after: (t) => lookAt(1 + t * 0.3, 0.45, -5.6, 0, 2.3 + t * 0.6, 0, lens),
      rumble: () => 4,
      under: (s) => {
        const grow = s.t < 0 ? 0 : ease(s.t / 0.7);
        s.hero!.scale = 1.4 + 4.6 * grow;
        s.hero!.y = s.t < 0 ? 4 * (1 - ease(s.age / s.hit)) : 0;
        cracks(s.cam, 0, 0, grow, rgba(s.l.accent, 1), 1);
        if (s.t >= 0) for (let i = 0; i < 3; i++) k.slam(s.cam, 0, 0, s.t - i * 0.15, 3 + i * 2);
      },
      over: (s) => {
        if (s.t >= 0 && s.t < 0.7) k.speed(s.age, s.l.accent, 0.6);
        k.fog(s.age, rgba(s.l.accent, 0.5), 0.25);
      },
      flash: 0.12,
    },
  };

  const PROMOTE: Record<string, Variant> = {
    // A column of light slams down on the pawn; inside it the pawn becomes the new piece.
    pillar: {
      hit: 0.85,
      before: (age) => lookAt(2.4, 0.6, -2.6 + age * 0.4, 0, 1.4, 0, lens),
      after: (t) => lookAt(0.3, 0.35, -2.7 + t * 0.2, 0, 1.6, 0, lens),
      rumble: (q) => 4 + 30 * q * q,
      under: (s) => {
        const q = clamp(s.age / s.hit);
        pillar(s.cam, 0, 0, s.t < 0 ? 0.1 + 0.6 * q * q : 0.9 * clamp(1 - s.t / 1.2) + 0.15, s.l.accent, s.t < 0 ? 0.4 + 0.6 * q : 1);
        if (s.t < 0) {
          s.hero!.y = 0.6 * q * q;
          s.hero!.yaw = q * q * 12;
        }
        if (s.t >= 0) for (let i = 0; i < 3; i++) ring(s.cam, 0, 0, s.t - i * 0.15, 3 + i * 1.5, s.l.accent, 2);
      },
      over: (s) => {
        lit(() => {
          ctx.fillStyle = s.l.accent;
          for (let i = 0; i < 50; i++) {
            const u = (rnd(i, 21) + s.age * (0.6 + rnd(i, 22))) % 1;
            const p = project(s.cam, Math.cos(i * 2.4) * 0.5, 6 * (1 - u), Math.sin(i * 2.4) * 0.5);
            if (!p) continue;
            ctx.globalAlpha = u;
            ctx.fillRect(p.x, p.y, 5, 18);
          }
        });
        if (s.t >= 0) sparks(s.cam, 0, 0, s.t, 50, 2.6, "#ffffff");
      },
      flash: 0.25,
    },
    // Light breaks out through cracks in the pawn, it bursts into shards, the new piece stands in the glow.
    burst: {
      hit: 0.8,
      before: (age) => lookAt(0.4, 0.9, -2.4 + age * 0.3, 0, 0.7, 0, lens),
      after: (t) => lookAt(-1.4 - t * 0.4, 0.6, -4, 0, 1.3, 0, lens),
      rumble: (q) => 4 + 60 * q * q * q,
      under: (s) => {
        if (s.t >= 0) s.extra.push(...shards(60, s.t, s.mine, 0.6));
        const h = project(s.cam, 0, 0.5, 0);
        if (h) glow(h.x, h.y, h.s * (s.t < 0 ? 1.5 * (s.age / s.hit) : 4 * clamp(1 - s.t)), rgba(s.l.accent, 0.9));
      },
      over: (s) => {
        if (s.t >= 0) {
          ring(s.cam, 0, 0, s.t, 5, s.l.accent, 2);
          return;
        }
        const h = project(s.cam, 0, tall(s.was, s.hero!.scale!) / 2, 0);
        if (!h) return;
        const q = s.age / s.hit;
        lit(() => {
          ctx.strokeStyle = s.l.accent;
          ctx.lineCap = "round";
          for (let i = 0; i < 4 + q * 10; i++) {
            let x = h.x;
            let y = h.y;
            ctx.globalAlpha = 0.9;
            ctx.lineWidth = 3 + 4 * q;
            ctx.beginPath();
            ctx.moveTo(x, y);
            for (let j = 0; j < 5; j++) {
              x += (rnd(i, j) - 0.5) * h.s * 0.35;
              y += (rnd(i, j + 9) - 0.5) * h.s * 0.6;
              ctx.lineTo(x, y);
            }
            ctx.stroke();
          }
        });
      },
      flash: 0.2,
    },
    // The pawn spins faster and faster in a spiral of light until it blurs into the new piece.
    spin: {
      hit: 0.9,
      before: (age) => lookAt(Math.sin(age * 0.8) * 2.8, 0.8, -Math.cos(age * 0.8) * 2.8, 0, 0.9, 0, lens),
      rumble: (q) => 3 + 14 * q,
      under: (s) => {
        const q = clamp(s.age / s.hit);
        s.hero!.yaw = s.t < 0 ? q * q * q * 40 : 40 + 14 * (1 - Math.exp(-s.t * 3));
        s.hero!.y = s.t < 0 ? q * 0.5 : 0.5 * Math.exp(-s.t * 8);
        // A round piece shows no turning, so it wobbles faster and faster and leaves ghost copies.
        s.hero!.roll = s.t < 0 ? Math.sin(s.age * (10 + 40 * q)) * 0.25 * q : 0;
        if (s.t < 0 && q > 0.4) s.extra.push({ ...s.hero!, alpha: 0.3, roll: -s.hero!.roll! }, { ...s.hero!, alpha: 0.15, roll: s.hero!.roll! * 2 });
      },
      over: (s) => {
        const q = clamp(s.age / s.hit);
        lit(() => {
          ctx.fillStyle = s.l.accent;
          for (let i = 0; i < 80; i++) {
            const u = (i / 80 + s.age * 0.6) % 1;
            const a = u * TAU * 4 + s.age * 8;
            const r = 0.6 + 0.4 * (s.t < 0 ? 1 - q : clamp(s.t * 3));
            const p = project(s.cam, Math.cos(a) * r, u * 3, Math.sin(a) * r);
            if (!p) continue;
            ctx.globalAlpha = (s.t < 0 ? q : clamp(1 - s.t)) * (1 - u);
            ctx.fillRect(p.x - 6, p.y - 6, 12, 12);
          }
          // Rings of light climbing up around the piece.
          ctx.strokeStyle = s.l.accent;
          for (let i = 0; i < 5; i++) {
            const u = (s.age * (0.8 + 2 * q) + i / 5) % 1;
            const p = project(s.cam, 0, u * 2.6, 0);
            if (!p) continue;
            ctx.globalAlpha = (s.t < 0 ? 0.3 + 0.7 * q : clamp(1 - s.t * 2)) * (1 - u);
            ctx.lineWidth = p.s * 0.06;
            ctx.beginPath();
            ctx.ellipse(p.x, p.y, p.s * 0.7, p.s * 0.7 * Math.max(0.2, Math.abs(Math.sin(s.cam.pitch))), 0, 0, TAU);
            ctx.stroke();
          }
        });
        if (s.t >= 0) ring(s.cam, 0, 0, s.t, 4, s.l.accent, 2);
      },
      flash: 0.15,
    },
    // The pawn glows red-hot and melts into a pool of fire; the new piece rises out of it and cools.
    forge: {
      hit: 1,
      before: (age) => lookAt(0.7, 0.75, -3 + age * 0.3, 0, 0.9, 0, lens),
      rumble: () => 5,
      own: true,
      under: (s) => {
        const g = project(s.cam, 0, 0, 0);
        const melt = s.t < 0 ? clamp((s.age / s.hit - 0.35) / 0.65) : 0;
        if (g) glow(g.x, g.y, g.s * (1 + 2 * melt + (s.t >= 0 ? 1.5 * clamp(1 - s.t) : 0)), "rgba(255,110,20,0.9)");
        if (s.t < 0) {
          s.hero!.color = mix(s.mine, HOT, (s.age / s.hit) * 2);
          s.hero!.y = -tall(s.was, s.hero!.scale!) * melt;
        } else {
          s.hero!.y = -tall(s.type, s.hero!.scale!) * (1 - ease(s.t / 0.45));
          s.hero!.color = mix(WHITE_HOT, s.mine, s.t / 1.3);
        }
        aboveGround(s.cam, () => pieces(s.cam, [s.hero!]));
      },
      over: (s) => {
        flames(s.cam, 0, 0, s.age, 30, 1.2, 0.7, s.t < 0 ? clamp(s.age / s.hit) : clamp(1 - s.t / 1.2));
        sparks(s.cam, 0, 0, s.age % 0.6, 26, 1.5, "#ffb04a");
        if (s.t >= 0) sparks(s.cam, 0, 0, s.t, 60, 2.8, "#ffd27a");
      },
      flash: 0.1,
    },
    // The pawn floats up under a halo with light rays behind it, turns into the new piece at the top and slams down.
    ascend: {
      hit: 0.9,
      before: (age) => lookAt(0.4, 0.3, -3.6 + age * 0.3, 0, 1.6, 0, lens),
      after: () => lookAt(-2.2, 1.6, -4.2, 0, 0.9, 0, lens),
      rumble: () => 3,
      under: (s) => {
        const q = clamp(s.age / s.hit);
        s.hero!.y = s.t < 0 ? 2.2 * ease(q) : Math.max(0, 2.2 * (1 - s.t / 0.2));
        const top = project(s.cam, 0, s.hero!.y + tall(s.t < 0 ? s.was : s.type, s.hero!.scale!) * 0.5, 0);
        if (top && (s.t < 0 || s.t < 0.6)) {
          const a = s.t < 0 ? q : clamp(1 - s.t / 0.6);
          lit(() => {
            ctx.save();
            ctx.translate(top.x, top.y);
            ctx.rotate(s.age * 0.6);
            for (let i = 0; i < 16; i++) {
              ctx.rotate(TAU / 16);
              const gr = ctx.createLinearGradient(0, 0, 0, -H * 0.7);
              gr.addColorStop(0, rgba(s.l.accent, 0.35 * a));
              gr.addColorStop(1, rgba(s.l.accent, 0));
              ctx.fillStyle = gr;
              ctx.beginPath();
              ctx.moveTo(0, 0);
              ctx.lineTo(-top.s * 0.25, -H * 0.7);
              ctx.lineTo(top.s * 0.25, -H * 0.7);
              ctx.fill();
            }
            ctx.restore();
          });
          glow(top.x, top.y, top.s * 2.5, rgba(s.l.accent, 0.7), a);
        }
        if (s.t >= 0.2) for (let i = 0; i < 3; i++) k.slam(s.cam, 0, 0, s.t - 0.2 - i * 0.1, 2 + i * 1.5);
      },
      over: (s) => {
        if (s.t >= 0) return;
        const h = project(s.cam, 0, s.hero!.y! + tall(s.was, s.hero!.scale!) + 0.35, 0);
        if (!h) return;
        lit(() => {
          ctx.strokeStyle = s.l.accent;
          ctx.globalAlpha = clamp(s.age / s.hit * 2);
          ctx.lineWidth = h.s * 0.07;
          ctx.beginPath();
          ctx.ellipse(h.x, h.y, h.s * 0.45, h.s * 0.45 * Math.max(0.2, Math.abs(Math.sin(s.cam.pitch))), 0, 0, TAU);
          ctx.stroke();
        });
      },
      flash: 0.18,
    },
    // The pawn becomes the new piece and keeps growing into a giant; the camera drops low beneath it.
    titan: {
      ...ENTER.titan,
      hit: 0.6,
      before: (age) => lookAt(0.6, 1, -3 + age * 0.3, 0, 0.7, 0, lens),
      under: (s) => {
        ENTER.titan.under!(s);
        if (s.t < 0) s.hero!.y = 0;
      },
    },
  };

  /** Plays one variant: build-up camera, hard cut on the hit to the after camera, white flash, text on top. */
  const play = (age: number, life: number, text: string, shot: PlanShot, v: Variant, type: PieceSymbol, was: PieceSymbol, count: number) => {
    const hit = Math.min(v.hit, life * 0.45);
    const t = age - hit;
    const cam = t < 0 ? v.before(age, hit) : (v.after ?? orbit)(t);
    const [mine, theirs] = k.sidesOf(shot);
    ctx.save();
    k.shake(age, t < 0 ? (v.rumble?.(age / hit) ?? 6) : 4 + 90 * clamp(1 - t / 0.5));
    const l = k.stage(cam, shot);
    const s: Scene = { age, t, hit, life, cam, l, mine, theirs, type, was, extra: [], hero: { type: t < 0 ? was : type, x: 0, y: 0, z: 0, color: mine, scale: 1.5, yaw: age * 0.8, metal: 1 } };
    v.under?.(s);
    pieces(cam, [...crowd(s, count), ...s.extra, ...(s.hero && !v.own ? [s.hero] : [])]);
    v.over?.(s);
    ctx.restore();
    if (t >= 0 && v.flash !== 0) k.white(clamp(1 - t / (v.flash ?? 0.18)));
    k.vignette(0.6);
    k.words(text, age, -1, l.accent, -H * 0.32);
  };
  // shortcut: an unknown variant name plays the default one, video.py does not check the names; check there if typos bite.
  const pick = (all: Record<string, Variant>, name: string | undefined, def: string) => all[name ?? ""] ?? all[def];

  return {
    // A piece arrives on the board, hard cut on the hit; "enter": meteor (default), inferno, smoke, teleport, lightning, rift, assemble, titan. piece = who arrives, count = pieces around it thrown away.
    enter: (age, life, text, shot) => {
      const type = pieceOf(shot.piece ?? "queen");
      play(age, life, text, shot, pick(ENTER, shot.enter, "meteor"), type, type, shot.count ?? 6);
    },
    // A pawn becomes another piece, hard cut on the change; "promote": pillar (default), burst, spin, forge, ascend, titan. piece = the new piece (queen), hero = the one before (pawn).
    promote: (age, life, text, shot) =>
      play(age, life, text, shot, pick(PROMOTE, shot.promote, "pillar"), pieceOf(shot.piece ?? "queen"), pieceOf(shot.hero ?? "pawn"), shot.count ?? 0),
  };
}

