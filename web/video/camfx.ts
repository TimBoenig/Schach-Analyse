// Camera hits and hard transitions for the video director (plan option "cam": "crash shake ..."). Each one wraps how a
// shot is painted: time effects change the second the shot is painted at, picture effects paint it into a buffer and
// lay that down zoomed, smeared, split or inverted. With the shot's "beat" (seconds per beat) a hit repeats on every
// beat, without it it fires once at the cut. Names apply in order, the first one innermost.
import { TAU } from "../src/ui/studio/motion/kit";

/** The camera the director's lookAt() turns round its target ("orbit"); `used` tells whether a shot called it. */
export const view = { yaw: 0, used: false };

export interface Take {
  c: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  /** Paints the shot at this many seconds after its cut (around the picture's middle, the director's transform). */
  draw: (a: number) => void;
  /** Paints the last frame of the shot before (for the whip). */
  prev?: () => void;
  /** Seconds since the cut, the shot's length and its beat. */
  a: number;
  life: number;
  beat?: number;
}
type Draw = (a: number) => void;

const clamp = (k: number) => Math.max(0, Math.min(1, k));
const smooth = (k: number) => clamp(k) * clamp(k) * (3 - 2 * clamp(k));

const pool: HTMLCanvasElement[] = [];
let cur: Take;
function take(): HTMLCanvasElement {
  const b = pool.pop() ?? document.createElement("canvas");
  b.width = cur.c.width;
  b.height = cur.c.height;
  return b;
}
const give = (...bs: HTMLCanvasElement[]) => pool.push(...bs);

/** Clears the picture to black (keeps the director's transform). */
function black() {
  const { ctx, c } = cur;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  ctx.filter = "none";
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.restore();
}
/** Paints `draw` at second a and hands back the picture as a buffer. */
function grab(draw: Draw | (() => void), a = 0): HTMLCanvasElement {
  black();
  draw(a);
  const b = take();
  b.getContext("2d")!.drawImage(cur.c, 0, 0);
  return b;
}
/** Clears the picture and runs `fn` with the origin in its middle and no other transform. */
function lay(
  fn: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
) {
  const { ctx, c } = cur;
  black();
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, c.width / 2, c.height / 2);
  fn(ctx, c.width, c.height);
  ctx.restore();
}
/** Draws buffer b centred, scaled by s, turned by r, moved by (x, y). */
function put(
  ctx: CanvasRenderingContext2D,
  b: HTMLCanvasElement,
  s = 1,
  r = 0,
  x = 0,
  y = 0,
  alpha = 1,
) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.rotate(r);
  ctx.scale(s, s);
  ctx.drawImage(b, -b.width / 2, -b.height / 2);
  ctx.restore();
}
/** Averages n copies of b along `at(i / (n - 1))` (s, r, x, y): motion blur. Copy i gets alpha 1 / (i + 1). */
function smear(
  ctx: CanvasRenderingContext2D,
  b: HTMLCanvasElement,
  n: number,
  at: (k: number) => [number, number, number, number],
) {
  for (let i = 0; i < n; i++)
    put(ctx, b, ...at(n > 1 ? i / (n - 1) : 0), 1 / (i + 1));
}
/** The current hit: which one (n) and seconds since it (u). Without a beat only the cut is a hit (n stays 0). */
function hit(a: number, beat = cur.beat): { n: number; u: number } {
  if (!beat) return { n: 0, u: a };
  const n = Math.floor(a / beat);
  return { n, u: a - n * beat };
}
/** Scale that keeps a w x h picture covering itself when turned by r. */
const cover = (w: number, h: number, r: number) =>
  Math.max(
    (w * Math.abs(Math.cos(r)) + h * Math.abs(Math.sin(r))) / w,
    (w * Math.abs(Math.sin(r)) + h * Math.abs(Math.cos(r))) / h,
  );
/** One colour channel of b (for colour splits). */
function channel(b: HTMLCanvasElement, col: string): HTMLCanvasElement {
  const t = take();
  const g = t.getContext("2d")!;
  g.drawImage(b, 0, 0);
  g.globalCompositeOperation = "multiply";
  g.fillStyle = col;
  g.fillRect(0, 0, t.width, t.height);
  return t;
}
/** Lays b down split into red, green and blue, pushed d pixels apart sideways. */
function split3(b: HTMLCanvasElement, d: number, s = 1) {
  if (Math.abs(d) < 0.5) return lay((ctx) => put(ctx, b, s));
  const parts = [
    channel(b, "#ff0000"),
    channel(b, "#00ff00"),
    channel(b, "#0000ff"),
  ];
  lay((ctx) => {
    ctx.globalCompositeOperation = "lighter";
    put(ctx, parts[0], s * 1.01, 0, d, 0);
    put(ctx, parts[1], s);
    put(ctx, parts[2], s * 0.99, 0, -d, 0);
  });
  give(...parts);
}

/** Every camera effect: what it does (read by scripts/video.py) and how it wraps the shot. */
export const CAMS: Record<string, [string, (draw: Draw) => Draw]> = {
  crash: [
    "crash zoom: the camera slams 45 % closer in two frames with a zoom blur, then settles",
    (draw) => (a) => {
      const { u } = hit(a);
      const k = clamp(u / 0.07);
      const z = 1 + 0.45 * smooth(k) - 0.25 * smooth((u - 0.07) / 0.5);
      const b = grab(draw, a);
      lay((ctx) =>
        k < 1 || u < 0.12
          ? smear(ctx, b, 7, (i) => [z * (1 + 0.2 * (1 - i)), 0, 0, 0])
          : put(ctx, b, z),
      );
      give(b);
    },
  ],
  whip: [
    "whip pan: the shot before flies out sideways and this one flies in, both smeared (0.22 s); later beats swish",
    (draw) => (a) => {
      const D = 0.22;
      const { n, u } = hit(a);
      const b = grab(draw, a);
      if (a < D) {
        const p = smooth(a / D);
        const spread = Math.sin(Math.PI * clamp(a / D)) * 420;
        const old = cur.prev ? grab(cur.prev) : null;
        lay((ctx, w) => {
          if (old)
            smear(ctx, old, 8, (i) => [1, 0, -p * w - (i - 0.5) * spread, 0]);
          smear(ctx, b, 8, (i) => [1, 0, (1 - p) * w - (i - 0.5) * spread, 0]);
        });
        if (old) give(old);
      } else if (n > 0 && u < 0.12) {
        const spread = Math.sin(Math.PI * (u / 0.12)) * 300;
        lay((ctx) => smear(ctx, b, 8, (i) => [1.04, 0, (i - 0.5) * spread, 0]));
      } else lay((ctx) => put(ctx, b));
      give(b);
    },
  ],
  ramp: [
    "speed ramp: fast, slow motion, fast again, over each beat (or the whole shot); the shot keeps its length",
    (draw) => (a) => {
      const P = cur.beat || cur.life;
      const n = Math.floor(a / P);
      const k = a / P - n;
      draw(P * (n + k + (0.85 * Math.sin(TAU * k)) / TAU));
    },
  ],
  shake: [
    "camera shake: a hard kick on every beat, with a colour split, dying away in 0.15 s",
    (draw) => (a) => {
      const { n, u } = hit(a);
      const e = Math.exp(-u / 0.09);
      const b = grab(draw, a);
      if (e < 0.02) lay((ctx) => put(ctx, b));
      else {
        const r = 0.05 * e * Math.sin(u * 61 + n);
        const t = take();
        const g = t.getContext("2d")!;
        g.setTransform(1, 0, 0, 1, t.width / 2, t.height / 2);
        put(
          g,
          b,
          cover(t.width, t.height, r) * (1 + 0.04 * e),
          r,
          70 * e * Math.sin(u * 95 + n * 2),
          50 * e * Math.cos(u * 77 + n),
        );
        split3(t, 18 * e);
        give(t);
      }
      give(b);
    },
  ],
  freeze: [
    "freeze frame: on the beat (or at 40 %) the picture stops for a beat, first inverted, then hard black and white, pushing in",
    (draw) => (a) => {
      const at = cur.beat ?? Math.min(0.4 * cur.life, 0.6);
      const hold = cur.beat ?? 0.4;
      if (a < at || a >= at + hold) return draw(a < at ? a : a - hold);
      const b = grab(draw, at);
      const k = (a - at) / hold;
      lay((ctx) => {
        ctx.filter =
          k < 0.35
            ? "invert(1) contrast(1.4)"
            : "grayscale(1) contrast(1.8) brightness(1.1)";
        put(ctx, b, 1.12 + 0.1 * k);
        ctx.filter = "none";
      });
      give(b);
    },
  ],
  orbit: [
    "360 orbit: the camera flies once round its target (pictures and 2D shots spin instead), over two beats",
    (draw) => (a) => {
      const O = cur.beat ? 2 * cur.beat : Math.min(0.9, 0.6 * cur.life);
      const yaw = a < O ? TAU * smooth(a / O) : 0;
      view.yaw = yaw;
      view.used = false;
      const b = grab(draw, a);
      view.yaw = 0;
      if (view.used || !yaw) return lay((ctx) => put(ctx, b));
      const step = TAU * (smooth((a + 1 / 60) / O) - smooth(a / O));
      lay((ctx, w, h) =>
        smear(ctx, b, 6, (i) => [
          cover(w, h, yaw - step * i),
          yaw - step * i,
          0,
          0,
        ]),
      );
      give(b);
    },
  ],
  split: [
    "split screen: three strips of the shot a moment apart, slamming in one by one",
    (draw) => (a) => {
      const { n, u } = hit(a);
      const step = Math.min((cur.beat ?? 0.45) / 3, 0.12);
      const bufs = [0, 1, 2].map((i) => grab(draw, Math.max(0, a - 0.12 * i)));
      lay((ctx, w, h) => {
        const sh = h / 3;
        bufs.forEach((b, i) => {
          const shown = n > 0 ? 1 : clamp((u - i * step) / 0.06);
          if (!shown) return;
          ctx.save();
          ctx.beginPath();
          ctx.rect(-w / 2, -h / 2 + i * sh, w, sh);
          ctx.clip();
          put(
            ctx,
            b,
            1.05,
            0,
            (i % 2 ? -1 : 1) * (1 - smooth(shown)) * w,
            -h / 2 + (i + 0.5) * sh,
          );
          ctx.restore();
        });
        ctx.fillStyle = "#fff";
        for (const i of [1, 2]) ctx.fillRect(-w / 2, -h / 2 + i * sh - 4, w, 8);
      });
      give(...bufs);
    },
  ],
  flash: [
    "flash cut: one white frame and one negative frame on every beat, then a bright, hard picture fading back",
    (draw) => (a) => {
      const { u } = hit(a);
      const b = grab(draw, a);
      const e = Math.exp(-u / 0.12);
      lay((ctx) => {
        ctx.filter =
          u < 2 / 30 && u >= 1 / 30
            ? "invert(1)"
            : `contrast(${1 + 0.6 * e}) brightness(${1 + 0.35 * e})`;
        put(ctx, b, 1 + 0.03 * e);
        ctx.filter = "none";
        if (u < 1 / 30) {
          ctx.fillStyle = "#fff";
          ctx.fillRect(
            -cur.c.width / 2,
            -cur.c.height / 2,
            cur.c.width,
            cur.c.height,
          );
        }
      });
      give(b);
    },
  ],
  stutter: [
    "stutter: the first 0.08 s after every beat plays three times with a jolt, then the shot runs on at 12 frames a second",
    (draw) => (a) => {
      const s = 0.08;
      const { n, u } = hit(a);
      const from = a - u;
      const rep = u < 3 * s ? Math.floor(u / s) : -1;
      const t =
        rep >= 0 ? from + (u % s) : Math.floor((from + u - 2 * s) * 12) / 12;
      const b = grab(draw, Math.max(0, t));
      lay((ctx) =>
        put(
          ctx,
          b,
          rep >= 0 ? 1.06 : 1,
          0,
          rep >= 0 ? (rep % 2 ? -24 : 24) * (n % 2 ? -1 : 1) : 0,
        ),
      );
      give(b);
    },
  ],
  rgb: [
    "colour split: red and blue tear apart on every beat and snap back, a slight split stays",
    (draw) => (a) => {
      const { u } = hit(a);
      const b = grab(draw, a);
      split3(b, 3 + 34 * Math.exp(-u / 0.12), 1.02);
      give(b);
    },
  ],
};

/** Paints the take with its camera effects (names from the plan's "cam"); unknown names are skipped. */
export function shoot(names: string[], k: Take) {
  cur = k;
  let draw: Draw = k.draw;
  for (const n of names) if (CAMS[n]) draw = CAMS[n][1](draw);
  draw(k.a);
}
