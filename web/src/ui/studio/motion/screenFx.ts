// Motion layers that cover the whole picture: hits (shockwave, lightning, shatter), loops (speed lines, fire, rain) and moods
// (cinema bars, fog, neon frame). All transparent, so the board stays visible under them.
import { clamp01, easeOut, rgba } from "../draw2d";
import { decay, heavy, PARTY, rnd, TAU, WARM, type FxPainter } from "./kit";
import type { MotionStyle } from "./ids";

const MOVES = ["e4", "Nf3", "Qxf7#", "O-O", "Bc4", "Rd8+", "Kg1", "d5", "Nxe5", "Qh5", "exd5", "Bb5", "c4", "Rxa7", "Ng5", "f4", "O-O-O", "Bxh7+"];

/** A jagged line from a to b (midpoint displacement, fixed by `seed`). */
export function jagged(x0: number, y0: number, x1: number, y1: number, seed: number, jag: number, depth = 5): [number, number][] {
  let pts: [number, number][] = [[x0, y0], [x1, y1]];
  for (let d = 0; d < depth; d++) {
    const next: [number, number][] = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1];
      const [bx, by] = pts[i];
      const len = Math.hypot(bx - ax, by - ay) || 1;
      const off = (rnd(seed * 31 + d * 7 + i, d) - 0.5) * jag;
      next.push([(ax + bx) / 2 - ((by - ay) / len) * off, (ay + by) / 2 + ((bx - ax) / len) * off], pts[i]);
    }
    pts = next;
    jag *= 0.55;
  }
  return pts;
}
const line = (ctx: CanvasRenderingContext2D, pts: [number, number][], share = 1) => {
  const n = Math.max(2, Math.ceil(pts.length * share));
  ctx.beginPath();
  pts.slice(0, n).forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.stroke();
};
const wash = (ctx: CanvasRenderingContext2D, w: number, h: number, colour: string, alpha: number) => {
  if (alpha <= 0.003) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.fillStyle = colour;
  ctx.fillRect(-w / 2, -h / 2, w, h);
  ctx.restore();
};
/** Wedges pointing at the middle (manga speed lines). */
const spikes = (ctx: CanvasRenderingContext2D, w: number, h: number, n: number, inner: number, seed: number, colour: string) => {
  const R = Math.hypot(w, h) * 0.56;
  const r0 = Math.min(w, h) * inner;
  ctx.fillStyle = colour;
  for (let i = 0; i < n; i++) {
    const a = rnd(i, seed) * TAU;
    const r = r0 * (0.75 + 0.7 * rnd(i, seed + 3));
    const wid = 0.004 + 0.018 * rnd(i, seed + 5);
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    ctx.lineTo(Math.cos(a - wid) * R, Math.sin(a - wid) * R);
    ctx.lineTo(Math.cos(a + wid) * R, Math.sin(a + wid) * R);
    ctx.fill();
  }
};
const star = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number) => {
  ctx.beginPath();
  for (let k = 0; k < 8; k++) {
    const rr = k % 2 ? r * 0.16 : r;
    ctx.lineTo(x + Math.cos((k * TAU) / 8) * rr, y + Math.sin((k * TAU) / 8) * rr);
  }
  ctx.fill();
};
/** A light cone from (x, y) in direction `a` (radians, 0 = right). */
const cone = (ctx: CanvasRenderingContext2D, x: number, y: number, a: number, spread: number, len: number, colour: string, alpha: number) => {
  const g = ctx.createLinearGradient(x, y, x + Math.cos(a) * len, y + Math.sin(a) * len);
  g.addColorStop(0, rgba(colour, alpha));
  g.addColorStop(1, rgba(colour, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + Math.cos(a - spread) * len, y + Math.sin(a - spread) * len);
  ctx.lineTo(x + Math.cos(a + spread) * len, y + Math.sin(a + spread) * len);
  ctx.fill();
};

export const SCREEN_FX: Partial<Record<MotionStyle, FxPainter>> = {
  shockwave: ({ ctx, w, h, u, age, accent }) => {
    wash(ctx, w, h, "#ffffff", decay(age, 0, 0.16) * 0.85);
    const R = Math.hypot(w, h) * 0.6;
    for (let i = 0; i < 3; i++) {
      const p = (age - i * 0.1) / 0.75;
      if (p <= 0 || p >= 1) continue;
      ctx.globalAlpha = (1 - p) * (1 - p);
      ctx.strokeStyle = i === 1 ? accent : "#ffffff";
      ctx.lineWidth = (46 - i * 12) * u * (1 - p * 0.7);
      ctx.beginPath();
      ctx.arc(0, 0, easeOut(p) * R, 0, TAU);
      ctx.stroke();
    }
    // Debris streaks thrown out with the first ring.
    const p = age / 0.5;
    if (p < 1) {
      ctx.globalAlpha = 1 - p;
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 5 * u;
      for (let i = 0; i < 26; i++) {
        const a = rnd(i, 1) * TAU;
        const r = easeOut(p) * R * (0.5 + 0.5 * rnd(i, 2));
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * r * 0.82, Math.sin(a) * r * 0.82);
        ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        ctx.stroke();
      }
    }
  },
  impactframe: ({ ctx, w, h, age }) => {
    if (age < 0.26) {
      // "difference" with white turns the picture under the layer into its negative.
      ctx.globalCompositeOperation = "difference";
      wash(ctx, w, h, "#ffffff", 1);
      ctx.globalCompositeOperation = "source-over";
      spikes(ctx, w, h, 90, 0.2 + age * 0.5, Math.floor(age * 24), "#000000");
    } else wash(ctx, w, h, "#ffffff", decay(age, 0.26, 0.2));
  },
  shatter: ({ ctx, w, h, u, age }) => {
    wash(ctx, w, h, "#ffffff", decay(age, 0, 0.12) * 0.7);
    const R = Math.hypot(w, h) * 0.55;
    const grow = easeOut(age / 0.22);
    ctx.strokeStyle = "rgba(255,255,255,0.92)";
    ctx.shadowColor = "rgba(0,0,0,0.6)";
    ctx.shadowBlur = 4 * u;
    ctx.lineJoin = "bevel";
    const n = 13;
    const ang = (i: number) => (i / n) * TAU + (rnd(i, 4) - 0.5) * 0.3;
    for (let i = 0; i < n; i++) {
      ctx.lineWidth = (4 + 6 * rnd(i, 8)) * u;
      line(ctx, jagged(0, 0, Math.cos(ang(i)) * R, Math.sin(ang(i)) * R, i, R * 0.12, 4), grow);
    }
    // Two rough rings tie the rays into shards.
    ctx.lineWidth = 4 * u;
    for (const [k, share] of [[0, 0.16], [1, 0.36]] as const) {
      if (grow < share * 1.6) continue;
      ctx.beginPath();
      for (let i = 0; i <= n; i++) {
        const r = R * share * (0.8 + 0.5 * rnd(i % n, 20 + k));
        ctx.lineTo(Math.cos(ang(i % n)) * r, Math.sin(ang(i % n)) * r);
      }
      ctx.stroke();
    }
  },
  lightning: ({ ctx, w, h, u, age, accent }) => {
    [0, 0.34, 0.58].forEach((t0, i) => {
      const k = decay(age, t0, 0.24);
      if (k <= 0) return;
      wash(ctx, w, h, "#ffffff", k * k * 0.4);
      // The bolt flickers while it dies.
      ctx.globalAlpha = Math.floor(age * 40) % 3 === 1 ? k * 0.5 : k;
      const x0 = (rnd(i, 1) - 0.5) * w * 0.7;
      const pts = jagged(x0, -h / 2, x0 + (rnd(i, 2) - 0.5) * w * 0.5, h * (0.15 + 0.3 * rnd(i, 3)), i + 10, w * 0.22);
      ctx.lineJoin = "round";
      ctx.shadowColor = accent;
      ctx.shadowBlur = 40 * u;
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 9 * u;
      line(ctx, pts);
      ctx.lineWidth = 4 * u;
      const fork = pts[Math.floor(pts.length * 0.45)];
      line(ctx, jagged(fork[0], fork[1], fork[0] + (rnd(i, 5) - 0.5) * w * 0.6, fork[1] + h * 0.22, i + 30, w * 0.1, 4));
    });
  },
  sparks: ({ ctx, w, h, u, age }) => {
    wash(ctx, w, h, "#ffffff", decay(age, 0, 0.1) * 0.5);
    if (age > 1.6) return;
    const S = Math.min(w, h);
    ctx.lineCap = "round";
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < 110; i++) {
      const a = rnd(i, 1) * TAU;
      const sp = S * (0.5 + 1.4 * rnd(i, 2));
      // Air drag slows them, gravity pulls them down.
      const d = 1 - Math.exp(-age * 3);
      const x = (Math.cos(a) * sp * d) / 3;
      const y = (Math.sin(a) * sp * d) / 3 + S * 0.7 * age * age;
      const vx = Math.cos(a) * sp * Math.exp(-age * 3);
      const vy = Math.sin(a) * sp * Math.exp(-age * 3) + S * 1.4 * age;
      ctx.globalAlpha = clamp01(1.25 - age / (0.7 + 0.9 * rnd(i, 3)));
      ctx.strokeStyle = WARM[i % 3];
      ctx.lineWidth = (4 + 7 * rnd(i, 4)) * u;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - vx * 0.07, y - vy * 0.07);
      ctx.stroke();
    }
  },
  strobe: ({ ctx, w, h, age, accent }) => {
    for (let i = 0; i < 4; i++) wash(ctx, w, h, i % 2 ? accent : "#ffffff", decay(age, i * 0.13, 0.09) * 0.85);
  },
  glitchbars: ({ ctx, w, h, age }) => {
    // One tear at the start, a short echo every 2.4 s.
    const t = age % 2.4;
    const k = t < 0.5 ? 1 : 0;
    if (!k) return;
    const frame = Math.floor(age * 18);
    for (let i = 0; i < 14; i++) {
      const bh = h * (0.008 + 0.05 * rnd(i, frame));
      const y = (rnd(i, frame + 1) - 0.5) * h;
      const x = (rnd(i, frame + 2) - 0.5) * w * 0.5;
      ctx.globalCompositeOperation = i % 3 ? "screen" : "difference";
      ctx.fillStyle = ["#00f0ff", "#ff2bd6", "#ffffff"][i % 3];
      ctx.globalAlpha = 0.35 + 0.4 * rnd(i, frame + 3);
      ctx.fillRect(x - w * 0.5, y, w * (0.4 + 0.8 * rnd(i, frame + 4)), bh);
    }
  },
  shutter: ({ ctx, w, h, age }) => {
    const k = age < 0.14 ? easeOut(age / 0.14) : age < 0.18 ? 1 : decay(age, 0.18, 0.16);
    if (k <= 0) return;
    ctx.fillStyle = "#000000";
    ctx.fillRect(-w / 2, -h / 2, w, (h / 2) * k + 1);
    ctx.fillRect(-w / 2, h / 2 - (h / 2) * k - 1, w, (h / 2) * k + 1);
  },
  speedlines: ({ ctx, w, h, age }) => {
    ctx.globalAlpha *= 0.92;
    spikes(ctx, w, h, 70, 0.62 - 0.2 * easeOut(age / 0.2), Math.floor(age * 14), "#ffffff");
  },
  warp: ({ ctx, w, h, u, age }) => {
    const R = Math.hypot(w, h) * 0.55;
    ctx.strokeStyle = "#ffffff";
    ctx.lineCap = "round";
    for (let i = 0; i < 120; i++) {
      const a = rnd(i, 1) * TAU;
      const p = (age * (0.5 + 0.8 * rnd(i, 2)) + rnd(i, 3)) % 1;
      const r = p * p * R;
      ctx.globalAlpha = clamp01(p * 1.6) * clamp01(age / 0.3);
      ctx.lineWidth = (1 + 4 * p) * u;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * (r * 0.78 + R * 0.04), Math.sin(a) * (r * 0.78 + R * 0.04));
      ctx.lineTo(Math.cos(a) * (r + R * 0.05), Math.sin(a) * (r + R * 0.05));
      ctx.stroke();
    }
  },
  tunnel: ({ ctx, w, h, u, age, accent }) => {
    const R = Math.hypot(w, h) * 0.75;
    for (let i = 0; i < 9; i++) {
      const p = (i / 9 + age * 0.35) % 1;
      const s = R * p * p;
      ctx.save();
      ctx.rotate(p * 1.2 + age * 0.2);
      ctx.globalAlpha *= clamp01(p * 3) * 0.75 * clamp01(age / 0.3);
      ctx.strokeStyle = i % 2 ? accent : "#ffffff";
      ctx.lineWidth = (2 + 14 * p) * u;
      ctx.strokeRect(-s, -s, s * 2, s * 2);
      ctx.restore();
    }
  },
  fire: ({ ctx, w, h, age }) => {
    const rise = easeOut(age / 0.5);
    ctx.globalCompositeOperation = "lighter";
    const g = ctx.createLinearGradient(0, h / 2, 0, h * 0.1);
    g.addColorStop(0, "rgba(255,90,20,0.55)");
    g.addColorStop(1, "rgba(255,90,20,0)");
    ctx.fillStyle = g;
    ctx.fillRect(-w / 2, 0, w, h / 2);
    // Three layers of tongues: red behind, yellow in front, each swaying on its own rhythm.
    [["#e02d12", 1, 0.5], ["#ff8a1e", 0.78, 0.6], ["#ffe27a", 0.5, 0.75]].forEach(([colour, tall, alpha], layer) => {
      ctx.fillStyle = colour as string;
      ctx.globalAlpha = (alpha as number) * rise;
      const n = 15;
      for (let i = 0; i < n; i++) {
        const cx = -w / 2 + ((i + 0.5 + 0.3 * Math.sin(layer * 2 + i)) * w) / n;
        const flick = 0.72 + 0.28 * Math.sin(age * (5 + 3 * rnd(i, layer)) + i * 1.7 + layer);
        const fh = h * 0.2 * (tall as number) * (0.55 + 0.6 * rnd(i, layer + 5)) * flick * rise;
        const fw = (w / n) * 0.85;
        const sway = Math.sin(age * 3.1 + i + layer) * fw * 0.35;
        ctx.beginPath();
        ctx.moveTo(cx - fw, h / 2);
        ctx.quadraticCurveTo(cx - fw * 0.9, h / 2 - fh * 0.5, cx + sway, h / 2 - fh);
        ctx.quadraticCurveTo(cx + fw * 0.9, h / 2 - fh * 0.5, cx + fw, h / 2);
        ctx.fill();
      }
    });
  },
  embers: ({ ctx, w, h, u, age }) => {
    ctx.globalCompositeOperation = "lighter";
    const g = ctx.createLinearGradient(0, h / 2, 0, h * 0.15);
    g.addColorStop(0, `rgba(255,110,30,${0.4 * clamp01(age / 0.5)})`);
    g.addColorStop(1, "rgba(255,110,30,0)");
    ctx.fillStyle = g;
    ctx.fillRect(-w / 2, 0, w, h / 2);
    for (let i = 0; i < 110; i++) {
      const p = (age * (0.12 + 0.22 * rnd(i, 1)) + rnd(i, 2)) % 1;
      const x = (rnd(i, 3) - 0.5) * w + Math.sin(age * 1.5 + i) * w * 0.03;
      ctx.globalAlpha = (1 - p) * (0.5 + 0.5 * Math.sin(age * 9 + i));
      ctx.fillStyle = WARM[1 + (i % 3)];
      ctx.beginPath();
      ctx.arc(x, h / 2 - p * h * 0.95, (4 + 9 * rnd(i, 4)) * u * (1 - p * 0.5), 0, TAU);
      ctx.fill();
    }
  },
  fireworks: ({ ctx, w, h, u, age }) => {
    ctx.globalCompositeOperation = "lighter";
    ctx.lineCap = "round";
    for (let b = 0; b < 12; b++) {
      const t = age - b * 0.5;
      if (t < 0 || t > 1.7) continue;
      const bx = (rnd(b, 1) - 0.5) * w * 0.7;
      const by = -h * (0.08 + 0.3 * rnd(b, 2));
      const colour = PARTY[b % 5];
      if (t < 0.4) {
        // The rocket's trail.
        const p = easeOut(t / 0.4);
        ctx.globalAlpha = 0.9;
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 4 * u;
        ctx.beginPath();
        ctx.moveTo(bx, h / 2 + (by - h / 2) * Math.max(0, p - 0.12));
        ctx.lineTo(bx, h / 2 + (by - h / 2) * p);
        ctx.stroke();
        continue;
      }
      const k = t - 0.4;
      const R = Math.min(w, h) * 0.34 * (1 - Math.exp(-k * 4));
      ctx.strokeStyle = colour;
      ctx.lineWidth = 5 * u;
      ctx.globalAlpha = clamp01(1.3 - k);
      for (let i = 0; i < 40; i++) {
        const a = (i / 40) * TAU + rnd(i, b) * 0.3;
        const r = R * (0.55 + 0.45 * rnd(i, b + 7));
        const drop = h * 0.12 * k * k;
        ctx.beginPath();
        ctx.moveTo(bx + Math.cos(a) * r * 0.9, by + Math.sin(a) * r * 0.9 + drop);
        ctx.lineTo(bx + Math.cos(a) * r, by + Math.sin(a) * r + drop);
        ctx.stroke();
      }
    }
  },
  cannons: ({ ctx, w, h, u, age }) => {
    if (age > 3.6) return;
    for (let i = 0; i < 150; i++) {
      const left = i % 2 === 0;
      const a = -Math.PI / 2 + (left ? 1 : -1) * (0.25 + 0.5 * rnd(i, 1));
      const sp = h * (0.9 + 0.9 * rnd(i, 2));
      const d = (1 - Math.exp(-age * 2.2)) / 2.2;
      const x = (left ? -w / 2 : w / 2) + Math.cos(a) * sp * d + Math.sin(age * 3 + i) * 12 * u;
      const y = h / 2 + Math.sin(a) * sp * d + h * 0.16 * age * age;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(age * (3 + 6 * rnd(i, 3)) + i);
      // A turning paper flake shows its thin side now and then.
      ctx.scale(1, Math.cos(age * (4 + 5 * rnd(i, 4)) + i));
      ctx.globalAlpha *= clamp01(3.6 - age);
      ctx.fillStyle = PARTY[i % PARTY.length];
      ctx.fillRect(-9 * u, -5 * u, 18 * u, 10 * u);
      ctx.restore();
    }
  },
  sparkles: ({ ctx, w, h, age }) => {
    ctx.fillStyle = "#ffffff";
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < 22; i++) {
      const p = (age * 0.9 + rnd(i, 1) * 3) % 3;
      if (p > 0.6) continue;
      const round = Math.floor((age * 0.9 + rnd(i, 1) * 3) / 3);
      const k = Math.sin((p / 0.6) * Math.PI);
      ctx.globalAlpha = k;
      star(ctx, (rnd(i, 2 + round) - 0.5) * w * 0.9, (rnd(i, 9 + round) - 0.5) * h * 0.9, Math.min(w, h) * (0.02 + 0.045 * rnd(i, 5)) * k);
    }
  },
  elorain: ({ ctx, main, w, h, age, accent }) => {
    const word = main.trim() || "+8";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let i = 0; i < 44; i++) {
      const p = age * (0.35 + 0.4 * rnd(i, 1)) + rnd(i, 2) - 1;
      if (p < 0) continue;
      const sz = Math.min(w, h) * (0.035 + 0.05 * rnd(i, 3));
      ctx.save();
      ctx.translate((rnd(i, 4) - 0.5) * w, -h / 2 - sz + (p % 1) * (h + sz * 2));
      ctx.rotate((rnd(i, 5) - 0.5) * 0.5);
      ctx.globalAlpha *= 0.45 + 0.55 * rnd(i, 3);
      ctx.font = heavy(sz);
      ctx.fillStyle = i % 3 ? accent : "#ffffff";
      ctx.shadowColor = "rgba(0,0,0,0.5)";
      ctx.shadowBlur = sz * 0.2;
      ctx.fillText(word, 0, 0);
      ctx.restore();
    }
  },
  coderain: ({ ctx, w, h, age, accent }) => {
    const cols = Math.max(8, Math.round(w / (Math.min(w, h) * 0.085)));
    const sz = (w / cols) * 0.42;
    ctx.font = `700 ${sz}px ui-monospace, Menlo, Consolas, monospace`;
    ctx.textAlign = "center";
    for (let c = 0; c < cols; c++) {
      const head = ((age * (0.25 + 0.35 * rnd(c, 1)) + rnd(c, 2)) % 1.5) * (h / (sz * 1.5)) ;
      for (let k = 0; k < 12; k++) {
        const row = Math.floor(head) - k;
        if (row < 0) continue;
        ctx.globalAlpha = k === 0 ? 1 : 0.7 * (1 - k / 12);
        ctx.fillStyle = k === 0 ? "#ffffff" : accent;
        ctx.fillText(MOVES[Math.floor(rnd(c * 40 + row, 3) * MOVES.length)], -w / 2 + (c + 0.5) * (w / cols), -h / 2 + row * sz * 1.5);
      }
    }
  },
  bokeh: ({ ctx, w, h, age, accent }) => {
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < 26; i++) {
      const r = Math.min(w, h) * (0.03 + 0.09 * rnd(i, 1));
      const x = (((rnd(i, 2) + age * 0.02 * (rnd(i, 3) - 0.5)) % 1) - 0.5) * w;
      const y = (((rnd(i, 4) + 1 - age * 0.03 * rnd(i, 5)) % 1) - 0.5) * h;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const colour = i % 3 ? "#ffffff" : accent;
      const a = (0.1 + 0.16 * (0.5 + 0.5 * Math.sin(age * 1.3 + i))) * clamp01(age / 0.5);
      g.addColorStop(0, rgba(colour, a));
      g.addColorStop(0.7, rgba(colour, a * 0.8));
      g.addColorStop(1, rgba(colour, 0));
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
  },
  fog: ({ ctx, w, h, age }) => {
    for (let i = 0; i < 9; i++) {
      const r = w * (0.35 + 0.3 * rnd(i, 1));
      const x = (((rnd(i, 2) + age * 0.03 * (0.4 + rnd(i, 3))) % 1) - 0.5) * (w + r * 2);
      const y = h * (0.18 + 0.3 * rnd(i, 4));
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(235,238,245,${0.2 * clamp01(age / 0.8)})`);
      g.addColorStop(1, "rgba(235,238,245,0)");
      ctx.fillStyle = g;
      ctx.save();
      ctx.translate(0, y);
      ctx.scale(1, 0.45);
      ctx.translate(0, -y);
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
      ctx.restore();
    }
  },
  rays: ({ ctx, h, age }) => {
    ctx.globalCompositeOperation = "lighter";
    const k = easeOut(age / 0.6);
    for (let i = 0; i < 9; i++) {
      const a = Math.PI / 2 + (i - 4) * 0.2 + Math.sin(age * 0.5 + i) * 0.05;
      cone(ctx, 0, -h * 0.62, a, 0.035 + 0.03 * rnd(i, 1), h * 1.3, "#fff3c4", (0.16 + 0.14 * rnd(i, 2)) * k);
    }
  },
  searchlights: ({ ctx, w, h, age }) => {
    ctx.globalCompositeOperation = "lighter";
    const k = easeOut(age / 0.4);
    cone(ctx, -w * 0.42, h * 0.56, -Math.PI / 2 + 0.35 + Math.sin(age * 1.7) * 0.4, 0.09, h * 1.25, "#ffffff", 0.34 * k);
    cone(ctx, w * 0.42, h * 0.56, -Math.PI / 2 - 0.35 + Math.sin(age * 1.3 + 2) * 0.4, 0.09, h * 1.25, "#ffffff", 0.34 * k);
  },
  danger: ({ ctx, w, h, age }) => {
    const R = Math.hypot(w, h) / 2;
    const g = ctx.createRadialGradient(0, 0, R * 0.45, 0, 0, R);
    const a = (0.4 + 0.3 * Math.sin(age * 6)) * clamp01(age / 0.2);
    g.addColorStop(0, "rgba(239,43,43,0)");
    g.addColorStop(1, `rgba(239,43,43,${a})`);
    ctx.fillStyle = g;
    ctx.fillRect(-w / 2, -h / 2, w, h);
  },
  pulse: ({ ctx, w, h, u, age, accent }) => {
    // One heartbeat every 1.1 s runs left to right; the line behind the head fades.
    const y0 = h * 0.2;
    const amp = Math.min(w, h) * 0.16;
    const beat = (x: number) => {
      const p = ((x / w + 0.5) * 2) % 1;
      return p > 0.34 && p < 0.42 ? -0.25 : p >= 0.42 && p < 0.5 ? 1 : p >= 0.5 && p < 0.58 ? -0.6 : p >= 0.66 && p < 0.8 ? 0.18 : 0;
    };
    const head = ((age / 1.6) % 1) * w * 1.3 - w / 2;
    ctx.lineJoin = "round";
    ctx.lineWidth = 10 * u;
    ctx.strokeStyle = accent;
    ctx.shadowColor = accent;
    ctx.shadowBlur = 22 * u;
    const step = w / 50;
    for (let x = -w / 2; x < Math.min(head, w / 2); x += step) {
      ctx.globalAlpha = clamp01(1.15 - (head - x) / w);
      ctx.beginPath();
      ctx.moveTo(x, y0 - beat(x) * amp);
      ctx.lineTo(x + step, y0 - beat(x + step) * amp);
      ctx.stroke();
    }
  },
  synthgrid: ({ ctx, w, h, u, age, accent }) => {
    const top = h * 0.12;
    const k = clamp01(age / 0.4);
    ctx.save();
    ctx.beginPath();
    ctx.rect(-w / 2, top, w, h / 2 - top);
    ctx.clip();
    const g = ctx.createLinearGradient(0, top, 0, h / 2);
    g.addColorStop(0, rgba(accent, 0.5 * k));
    g.addColorStop(0.5, "rgba(10,6,30,0.55)");
    ctx.fillStyle = g;
    ctx.fillRect(-w / 2, top, w, h / 2 - top);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 3 * u;
    ctx.shadowColor = accent;
    ctx.shadowBlur = 12 * u;
    ctx.globalAlpha *= k;
    for (let i = -12; i <= 12; i++) {
      ctx.beginPath();
      ctx.moveTo(i * w * 0.02, top);
      ctx.lineTo(i * w * 0.3, h / 2);
      ctx.stroke();
    }
    // Cross lines come closer: equal steps in depth are growing steps on screen.
    for (let i = 0; i < 10; i++) {
      const z = (i + (age * 1.2) % 1) / 10;
      const y = top + (h / 2 - top) * z * z;
      ctx.beginPath();
      ctx.moveTo(-w / 2, y);
      ctx.lineTo(w / 2, y);
      ctx.stroke();
    }
    ctx.restore();
  },
  neonframe: ({ ctx, w, h, u, age, accent }) => {
    const m = 26 * u;
    const per = 2 * (w + h - 4 * m);
    ctx.lineWidth = 8 * u;
    ctx.strokeStyle = rgba(accent, 0.35 * clamp01(age / 0.3));
    ctx.strokeRect(-w / 2 + m, -h / 2 + m, w - 2 * m, h - 2 * m);
    ctx.shadowColor = accent;
    ctx.shadowBlur = 30 * u;
    ctx.strokeStyle = "#ffffff";
    ctx.setLineDash([per * 0.16, per * 0.34]);
    ctx.lineDashOffset = -age * per * 0.35;
    ctx.strokeRect(-w / 2 + m, -h / 2 + m, w - 2 * m, h - 2 * m);
  },
  letterbox: ({ ctx, w, h, age, life }) => {
    const k = Math.min(easeOut(age / 0.5), easeOut((life - age) / 0.4));
    const bar = h * 0.11 * k;
    ctx.fillStyle = "#000000";
    ctx.fillRect(-w / 2, -h / 2, w, bar);
    ctx.fillRect(-w / 2, h / 2 - bar, w, bar);
  },
  vhs: ({ ctx, main, w, h, u, age }) => {
    ctx.fillStyle = "rgba(0,0,0,0.16)";
    for (let y = -h / 2; y < h / 2; y += 6 * u) ctx.fillRect(-w / 2, y, w, 2 * u);
    // The tracking bar wanders down the picture.
    const by = (((age * 0.23) % 1) - 0.5) * h * 1.2;
    for (let i = 0; i < 22; i++) {
      ctx.fillStyle = `rgba(255,255,255,${0.05 + 0.22 * rnd(i, Math.floor(age * 30))})`;
      ctx.fillRect(-w / 2 + rnd(i, Math.floor(age * 30) + 1) * w * 0.1, by + i * 3 * u, w, 2 * u);
    }
    const x = -w / 2 + w * 0.09;
    const y = -h / 2 + h * 0.13;
    const sz = Math.min(w, h) * 0.042;
    if (Math.floor(age * 1.6) % 2 === 0) {
      ctx.fillStyle = "#ff2b2b";
      ctx.beginPath();
      ctx.arc(x, y, sz * 0.36, 0, TAU);
      ctx.fill();
    }
    ctx.font = `700 ${sz}px ui-monospace, Menlo, Consolas, monospace`;
    ctx.fillStyle = "#ffffff";
    ctx.textBaseline = "middle";
    ctx.shadowColor = "rgba(0,0,0,0.7)";
    ctx.shadowBlur = 6 * u;
    const two = (n: number) => String(Math.floor(n)).padStart(2, "0");
    ctx.fillText(`${main.trim() || "REC"}  00:${two(age % 60)}:${two((age * 30) % 30)}`, x + sz * 0.8, y);
  },
  tape: ({ ctx, main, w, h, age }) => {
    const word = (main.trim() || "BLUNDER").toUpperCase();
    const th = Math.min(w, h) * 0.085;
    const L = Math.hypot(w, h) * 1.3;
    [[-0.32, -0.1, 1], [0.24, 0.16, -1]].forEach(([rot, y, dir], i) => {
      const k = easeOut((age - i * 0.15) / 0.4);
      if (k <= 0) return;
      ctx.save();
      ctx.translate(0, y * h);
      ctx.rotate(rot);
      ctx.translate((1 - k) * L * -dir, 0);
      ctx.shadowColor = "rgba(0,0,0,0.5)";
      ctx.shadowBlur = th * 0.3;
      ctx.fillStyle = "#ffd60a";
      ctx.fillRect(-L / 2, -th / 2, L, th);
      ctx.shadowBlur = 0;
      ctx.fillStyle = "#0b0c10";
      ctx.font = heavy(th * 0.62);
      ctx.textBaseline = "middle";
      const step = ctx.measureText(word + "   /// ").width;
      const off = (age * th * 1.2 * dir) % step;
      for (let x = -L / 2 - step + off; x < L / 2; x += step) ctx.fillText(word + "   /// ", x, th * 0.04);
      ctx.restore();
    });
  },
  wordwall: ({ ctx, main, w, h, u, age, accent }) => {
    const word = (main.trim() || "CHECKMATE").toUpperCase() + " ";
    const rows = 7;
    const rh = h / rows;
    const sz = Math.min(rh * 0.82, w * 0.2);
    ctx.font = heavy(sz);
    ctx.textBaseline = "middle";
    const step = ctx.measureText(word).width;
    for (let r = 0; r < rows; r++) {
      const dir = r % 2 ? 1 : -1;
      const k = easeOut((age - r * 0.04) / 0.35);
      const off = ((age * sz * 0.9 * dir) % step) - step + (1 - k) * w * dir;
      const mid = r === 3;
      ctx.globalAlpha = k * (mid ? 1 : 0.55);
      ctx.lineWidth = 3 * u;
      ctx.strokeStyle = "#ffffff";
      ctx.fillStyle = accent;
      for (let x = -w / 2 + off; x < w / 2 + step; x += step) {
        if (mid) ctx.fillText(word, x, -h / 2 + (r + 0.5) * rh);
        else ctx.strokeText(word, x, -h / 2 + (r + 0.5) * rh);
      }
    }
  },
};

