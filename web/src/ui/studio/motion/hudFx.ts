// Motion layers that sit in a box over the picture: game-style graphics (health bars, K.O., level up), pointers (target lock,
// scribble, arrow), small meters and clocks, and words that move (letter slam, 3D word, neon sign).
// Text convention as for the inserts: "A | B" = two sides, a number in the text is the value.
import { backOut, block, clamp01, easeOut, rgba, roundRect, SANS } from "../draw2d";
import { numberIn, sides } from "../insertStyles";
import { decay, fit, heavy, rnd, TAU, type FxPainter } from "./kit";
import type { MotionStyle } from "./ids";

const INK = "#ffffff";
const DARK = "#0b0c10";
const GLASS = "rgba(12,13,17,0.9)";
const GOOD = "#34d3a1";
const BAD = "#ef5b4c";
const mid = (sz: number) => `600 ${sz}px ${SANS}`;

/** Seconds "m:ss" of a clock text ("0:05" -> 5). */
export const clockSeconds = (text: string): number => {
  const m = /(\d+):(\d{1,2})/.exec(text);
  return m ? Number(m[1]) * 60 + Number(m[2]) : 0;
};
export const clockText = (s: number): string => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, "0")}`;

/** Each letter of a word on its own, centred as a row: calls draw(letter, x of its centre, index, font size). */
function letters(ctx: CanvasRenderingContext2D, word: string, w: number, size: number, draw: (ch: string, x: number, i: number, sz: number) => void): void {
  const sz = fit(ctx, word, w * 0.94, size);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  let x = -ctx.measureText(word).width / 2;
  [...word].forEach((ch, i) => {
    const cw = ctx.measureText(ch).width;
    if (ch.trim()) draw(ch, x + cw / 2, i, sz);
    x += cw;
  });
}
const centred = (ctx: CanvasRenderingContext2D) => {
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
};
/** A small cup drawn from paths (no emoji). */
function cup(ctx: CanvasRenderingContext2D, r: number, colour: string): void {
  ctx.fillStyle = colour;
  ctx.strokeStyle = colour;
  ctx.lineWidth = r * 0.16;
  ctx.beginPath();
  ctx.moveTo(-r * 0.55, -r * 0.7);
  ctx.lineTo(r * 0.55, -r * 0.7);
  ctx.quadraticCurveTo(r * 0.5, r * 0.25, 0, r * 0.3);
  ctx.quadraticCurveTo(-r * 0.5, r * 0.25, -r * 0.55, -r * 0.7);
  ctx.fill();
  ctx.fillRect(-r * 0.09, r * 0.25, r * 0.18, r * 0.3);
  ctx.fillRect(-r * 0.4, r * 0.55, r * 0.8, r * 0.16);
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(s * r * 0.6, -r * 0.35, r * 0.24, 0, TAU);
    ctx.stroke();
  }
}

export const HUD_FX: Partial<Record<MotionStyle, FxPainter>> = {
  lockon: ({ ctx, main, w, h, u, age, accent }) => {
    // Four corner brackets fly in from far out, turn, and snap to the box; then the label blinks.
    const k = easeOut(age / 0.45);
    const s = (Math.min(w, h) / 2) * (2.6 - 1.7 * k);
    const locked = age > 0.5;
    ctx.strokeStyle = locked ? BAD : accent;
    ctx.lineWidth = 7 * u;
    ctx.save();
    ctx.rotate((1 - k) * 1.2);
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2);
      ctx.beginPath();
      ctx.moveTo(s, s * 0.55);
      ctx.lineTo(s, s);
      ctx.lineTo(s * 0.55, s);
      ctx.stroke();
    }
    ctx.restore();
    ctx.globalAlpha *= k;
    ctx.lineWidth = 3 * u;
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.42, 0, TAU);
    for (let i = 0; i < 4; i++) {
      const a = (i * TAU) / 4;
      ctx.moveTo(Math.cos(a) * s * 0.3, Math.sin(a) * s * 0.3);
      ctx.lineTo(Math.cos(a) * s * 0.6, Math.sin(a) * s * 0.6);
    }
    ctx.stroke();
    if (locked && main.trim() && Math.floor(age * 5) % 2 === 0) {
      fit(ctx, main.toUpperCase(), w * 1.4, h * 0.16);
      centred(ctx);
      ctx.fillStyle = BAD;
      ctx.fillText(main.toUpperCase(), 0, s + h * 0.16);
    }
  },
  scribble: ({ ctx, w, h, u, age, accent }) => {
    // Two loose loops, like a marker going round twice.
    const p = easeOut(age / 0.7);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 9 * u;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    const n = Math.floor(120 * p);
    for (let i = 0; i <= n; i++) {
      const a = (i / 60) * TAU - 2;
      const wob = 1 + 0.05 * Math.sin(a * 3 + 1) - (i / 120) * 0.07;
      ctx.lineTo(Math.cos(a) * (w / 2) * 0.93 * wob, Math.sin(a) * (h / 2) * 0.93 * wob);
    }
    ctx.stroke();
  },
  pointer: ({ ctx, main, w, h, u, age, accent }) => {
    const k = backOut(age / 0.35);
    const bob = Math.abs(Math.sin(age * 5)) * h * 0.1;
    ctx.scale(k, k);
    if (main.trim()) {
      const sz = fit(ctx, main, w * 0.9, h * 0.2, (s) => `800 ${s}px ${SANS}`);
      const tw = ctx.measureText(main).width;
      roundRect(ctx, -tw / 2 - sz * 0.5, -h / 2, tw + sz, sz * 1.7, sz * 0.5);
      ctx.fillStyle = accent;
      ctx.fill();
      centred(ctx);
      ctx.fillStyle = DARK;
      ctx.fillText(main, 0, -h / 2 + sz * 0.9);
    }
    ctx.translate(0, bob - h * 0.06);
    ctx.fillStyle = accent;
    ctx.strokeStyle = DARK;
    ctx.lineWidth = 4 * u;
    ctx.lineJoin = "round";
    const a = h * 0.3;
    ctx.beginPath();
    ctx.moveTo(-a * 0.3, -a * 0.6);
    ctx.lineTo(a * 0.3, -a * 0.6);
    ctx.lineTo(a * 0.3, a * 0.3);
    ctx.lineTo(a * 0.7, a * 0.3);
    ctx.lineTo(0, a * 1.25);
    ctx.lineTo(-a * 0.7, a * 0.3);
    ctx.lineTo(-a * 0.3, a * 0.3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  },
  hpbars: ({ ctx, main, sub, w, h, u, age, accent }) => {
    // Fighting-game bars: names over two bars that meet in the middle; they drain from full to the numbers in the second line.
    const [a, b] = sides(main);
    const [va, vb] = sides(sub).map((s) => clamp01((parseFloat(s) || 0) / 100));
    const drain = easeOut((age - 0.5) / 0.9);
    const slide = easeOut(age / 0.35);
    const bw = w * 0.44;
    const bh = h * 0.34;
    const by = h * 0.08;
    [-1, 1].forEach((side) => {
      const v = 1 - (1 - (side < 0 ? va : vb)) * drain;
      const x0 = side < 0 ? -w / 2 : w / 2 - bw;
      ctx.save();
      ctx.translate(side * (1 - slide) * w * 0.4, 0);
      ctx.globalAlpha *= slide;
      ctx.fillStyle = GLASS;
      ctx.fillRect(x0 - 4 * u, by - 4 * u, bw + 8 * u, bh + 8 * u);
      // The loss lingers in white for a moment behind the bar, like a hit just taken.
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      const lag = 1 - (1 - (side < 0 ? va : vb)) * easeOut((age - 0.8) / 1.1);
      ctx.fillRect(side < 0 ? x0 + bw * (1 - lag) : x0, by, bw * lag, bh);
      ctx.fillStyle = v < 0.25 ? BAD : side < 0 ? GOOD : accent;
      ctx.fillRect(side < 0 ? x0 + bw * (1 - v) : x0, by, bw * v, bh);
      ctx.font = heavy(h * 0.36);
      ctx.textAlign = side < 0 ? "left" : "right";
      ctx.textBaseline = "alphabetic";
      ctx.fillStyle = INK;
      ctx.shadowColor = "rgba(0,0,0,0.7)";
      ctx.shadowBlur = 8 * u;
      ctx.fillText((side < 0 ? a : b).toUpperCase(), side < 0 ? x0 : x0 + bw, by - h * 0.12, bw);
      ctx.restore();
    });
    const s = backOut((age - 0.2) / 0.3);
    ctx.scale(s, s);
    ctx.beginPath();
    ctx.arc(0, by + bh / 2, h * 0.36, 0, TAU);
    ctx.fillStyle = INK;
    ctx.fill();
    ctx.font = heavy(h * 0.34);
    centred(ctx);
    ctx.fillStyle = DARK;
    ctx.fillText("VS", 0, by + bh / 2 + h * 0.02);
  },
  ko: ({ ctx, main, w, h, u, age, accent }) => {
    const word = main.trim() || "K.O.";
    const shake = decay(age, 0.12, 0.35);
    ctx.translate((rnd(Math.floor(age * 60), 1) - 0.5) * 30 * u * shake, (rnd(Math.floor(age * 60), 2) - 0.5) * 30 * u * shake);
    ctx.transform(1, 0, -0.18, 1, 0, 0);
    letters(ctx, word, w, h * 0.92, (ch, x, i, sz) => {
      const t = age - i * 0.09;
      if (t <= 0) return;
      const s = 1 + 2.4 * (1 - easeOut(t / 0.16));
      ctx.save();
      ctx.translate(x, 0);
      ctx.scale(s, s);
      ctx.globalAlpha *= clamp01(t / 0.08);
      ctx.font = heavy(sz);
      ctx.lineJoin = "round";
      ctx.lineWidth = sz * 0.16;
      ctx.strokeStyle = DARK;
      ctx.strokeText(ch, 0, 0);
      const g = ctx.createLinearGradient(0, -sz / 2, 0, sz / 2);
      g.addColorStop(0, "#fff3c4");
      g.addColorStop(0.5, accent);
      g.addColorStop(1, BAD);
      ctx.fillStyle = g;
      ctx.fillText(ch, 0, 0);
      ctx.restore();
    });
  },
  levelup: ({ ctx, main, sub, w, h, u, age, accent }) => {
    // The bar fills, flashes, and the level number (second line) jumps up by one.
    const fill = easeOut((age - 0.15) / 0.8);
    const done = age > 1;
    const n = numberIn(sub);
    roundRect(ctx, -w / 2, -h / 2, w, h, h * 0.2);
    ctx.fillStyle = GLASS;
    ctx.fill();
    const d = h * 0.62;
    const pop = done ? 1 + 0.25 * decay(age, 1, 0.3) : 1;
    ctx.save();
    ctx.translate(-w / 2 + h * 0.5, 0);
    ctx.scale(pop, pop);
    ctx.beginPath();
    ctx.arc(0, 0, d / 2, 0, TAU);
    ctx.fillStyle = accent;
    ctx.fill();
    centred(ctx);
    fit(ctx, String(n.target + (done ? 0 : -1)), d * 0.7, d * 0.5);
    ctx.fillStyle = DARK;
    ctx.fillText(String(Math.max(0, n.target - (done ? 0 : 1))), 0, d * 0.03);
    ctx.restore();
    const bx = -w / 2 + h * 0.98;
    const bw = w - h * 1.22;
    block(ctx, main, bx, -h * 0.36, bw, 1, h * 0.3, heavy, done ? accent : INK);
    roundRect(ctx, bx, h * 0.1, bw, h * 0.2, h * 0.1);
    ctx.fillStyle = "rgba(255,255,255,0.14)";
    ctx.fill();
    roundRect(ctx, bx, h * 0.1, Math.max(h * 0.2, bw * fill), h * 0.2, h * 0.1);
    ctx.fillStyle = accent;
    ctx.shadowColor = accent;
    ctx.shadowBlur = 18 * u * (done ? 1 + decay(age, 1, 0.4) * 2 : 0.5);
    ctx.fill();
  },
  achievement: ({ ctx, main, sub, w, h, u, age, accent }) => {
    const k = backOut(age / 0.45);
    ctx.translate(0, -(1 - k) * h * 1.5);
    ctx.shadowColor = "rgba(0,0,0,0.5)";
    ctx.shadowBlur = 24 * u;
    roundRect(ctx, -w / 2, -h / 2, w, h, h / 2);
    ctx.fillStyle = GLASS;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 3 * u;
    ctx.strokeStyle = rgba(accent, 0.8);
    ctx.stroke();
    ctx.save();
    ctx.translate(-w / 2 + h / 2, 0);
    const s = backOut((age - 0.3) / 0.35);
    ctx.scale(s, s);
    ctx.beginPath();
    ctx.arc(0, 0, h * 0.38, 0, TAU);
    ctx.fillStyle = accent;
    ctx.fill();
    cup(ctx, h * 0.24, DARK);
    ctx.restore();
    const tx = -w / 2 + h * 1.02;
    block(ctx, main.toUpperCase(), tx, -h * 0.34, w - h * 1.4, 1, h * 0.2, heavy, accent);
    block(ctx, sub, tx, -h * 0.06, w - h * 1.4, 1, h * 0.32, heavy, INK);
    // A glint runs over the banner once.
    const g = (age - 0.6) / 0.5;
    if (g > 0 && g < 1) {
      ctx.save();
      roundRect(ctx, -w / 2, -h / 2, w, h, h / 2);
      ctx.clip();
      ctx.transform(1, 0, -0.5, 1, 0, 0);
      ctx.fillStyle = "rgba(255,255,255,0.3)";
      ctx.fillRect(-w / 2 + g * w * 1.3 - h * 0.3, -h, h * 0.5, h * 2);
      ctx.restore();
    }
  },
  notify: ({ ctx, main, sub, w, h, u, age, accent }) => {
    const k = backOut(age / 0.4);
    ctx.translate(0, -(1 - k) * h * 2.2);
    ctx.shadowColor = "rgba(0,0,0,0.45)";
    ctx.shadowBlur = 30 * u;
    ctx.shadowOffsetY = 8 * u;
    roundRect(ctx, -w / 2, -h / 2, w, h, h * 0.26);
    ctx.fillStyle = "rgba(245,246,250,0.96)";
    ctx.fill();
    ctx.shadowColor = "transparent";
    roundRect(ctx, -w / 2 + h * 0.16, -h * 0.34, h * 0.68, h * 0.68, h * 0.16);
    ctx.fillStyle = DARK;
    ctx.fill();
    // App icon: a small crown, so no brand is imitated.
    ctx.fillStyle = accent;
    ctx.beginPath();
    const ix = -w / 2 + h * 0.5;
    [[-0.2, 0.14], [-0.24, -0.12], [-0.1, 0.02], [0, -0.18], [0.1, 0.02], [0.24, -0.12], [0.2, 0.14]].forEach(([px, py]) => ctx.lineTo(ix + px * h, py * h));
    ctx.fill();
    const tx = -w / 2 + h * 1.0;
    block(ctx, main, tx, -h * 0.36, w - h * 1.7, 1, h * 0.26, (s) => `700 ${s}px ${SANS}`, DARK);
    block(ctx, sub, tx, -h * 0.04, w - h * 1.2, 1, h * 0.25, (s) => `500 ${s}px ${SANS}`, "rgba(11,12,16,0.72)");
    ctx.font = `500 ${h * 0.16}px ${SANS}`;
    ctx.textAlign = "right";
    ctx.fillStyle = "rgba(11,12,16,0.45)";
    ctx.fillText("now", w / 2 - h * 0.22, -h * 0.18);
  },
  odometer: ({ ctx, main, sub, w, h, age, accent }) => {
    // Every digit is a wheel that spins and settles, the left ones first.
    const digits = (/\d+/.exec(main)?.[0] ?? "0").split("");
    roundRect(ctx, -w / 2, -h / 2, w, h, h * 0.16);
    ctx.fillStyle = GLASS;
    ctx.fill();
    const dh = h * (sub.trim() ? 0.62 : 0.8);
    const dw = Math.min(dh * 0.66, (w * 0.9) / digits.length);
    const top = -h / 2 + h * 0.1;
    ctx.font = heavy(dh * 0.86);
    centred(ctx);
    digits.forEach((d, i) => {
      const x = (i - (digits.length - 1) / 2) * dw * 1.08;
      const settle = 0.7 + i * 0.28;
      const turn = (1 - easeOut(age / settle)) * (14 + i * 6);
      ctx.save();
      roundRect(ctx, x - dw / 2, top, dw, dh, dw * 0.14);
      ctx.fillStyle = "rgba(255,255,255,0.08)";
      ctx.fill();
      ctx.clip();
      const pos = Number(d) + turn;
      const frac = pos - Math.floor(pos);
      ctx.fillStyle = age >= settle ? accent : INK;
      for (const k of [0, 1]) ctx.fillText(String((Math.floor(pos) + k) % 10), x, top + dh * 0.54 + (frac - k) * dh);
      ctx.restore();
    });
    if (sub.trim()) block(ctx, sub.toUpperCase(), 0, top + dh + h * 0.03, w * 0.9, 1, h * 0.15, heavy, "rgba(255,255,255,0.7)", "center");
  },
  gauge: ({ ctx, main, sub, w, h, u, age, accent }) => {
    const n = numberIn(main);
    const v = clamp01(n.target / 100);
    // The needle overshoots and trembles a little at its value.
    const p = backOut(age / 1) * v + (age > 1 ? Math.sin(age * 30) * 0.006 : 0);
    const R = Math.min(w / 2, h * 0.78) * 0.94;
    const cy = h / 2 - h * 0.2;
    ctx.lineWidth = R * 0.16;
    ctx.lineCap = "butt";
    const seg = (from: number, to: number, colour: string) => {
      ctx.strokeStyle = colour;
      ctx.beginPath();
      ctx.arc(0, cy, R * 0.9, Math.PI + from * Math.PI, Math.PI + to * Math.PI);
      ctx.stroke();
    };
    seg(0, 0.5, GOOD);
    seg(0.5, 0.8, "#ffd166");
    seg(0.8, 1, BAD);
    ctx.save();
    ctx.translate(0, cy);
    ctx.rotate(Math.PI + p * Math.PI);
    ctx.fillStyle = INK;
    ctx.shadowColor = "rgba(0,0,0,0.6)";
    ctx.shadowBlur = 8 * u;
    ctx.beginPath();
    ctx.moveTo(0, -R * 0.05);
    ctx.lineTo(R * 0.86, 0);
    ctx.lineTo(0, R * 0.05);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, R * 0.09, 0, TAU);
    ctx.fill();
    ctx.restore();
    ctx.shadowColor = "rgba(0,0,0,0.7)";
    ctx.shadowBlur = 10 * u;
    block(ctx, n.before + Math.round(n.target * clamp01(p / (v || 1))) + n.after, 0, cy - R * 0.62, R, 1, R * 0.3, heavy, INK, "center");
    block(ctx, sub.toUpperCase(), 0, cy + R * 0.02, w, 1, h * 0.15, heavy, v > 0.8 ? BAD : accent, "center");
  },
  clock: ({ ctx, main, w, h, age }) => {
    // A chess clock: the left time runs down while the layer is shown; at zero it turns red and blinks.
    const [a, b] = sides(main);
    const left = clockSeconds(a) - age;
    const flag = left <= 0;
    [-1, 1].forEach((side) => {
      const x = side < 0 ? -w / 2 : w * 0.02;
      const run = side < 0;
      roundRect(ctx, x, -h / 2, w * 0.48, h, h * 0.16);
      ctx.fillStyle = run ? (flag ? (Math.floor(age * 4) % 2 ? BAD : "#7a1d16") : "#f2f3f7") : GLASS;
      ctx.fill();
      ctx.font = `800 ${h * 0.62}px ui-monospace, Menlo, Consolas, monospace`;
      centred(ctx);
      ctx.fillStyle = run && !flag ? DARK : INK;
      ctx.fillText(run ? clockText(Math.ceil(left)) : b || "1:00", x + w * 0.24, h * 0.04, w * 0.42);
    });
  },
  loading: ({ ctx, main, sub, w, h, age, accent }) => {
    // The bar loads in 1.4 s with dots after the word, then the answer pops in.
    const p = clamp01(age / 1.4);
    const done = p >= 1;
    roundRect(ctx, -w / 2, -h / 2, w, h, h * 0.2);
    ctx.fillStyle = GLASS;
    ctx.fill();
    if (!done || !sub.trim()) {
      block(ctx, main + ".".repeat(1 + (Math.floor(age * 4) % 3)), -w / 2 + h * 0.3, -h * 0.38, w * 0.7, 1, h * 0.3, mid, INK);
      ctx.font = heavy(h * 0.26);
      ctx.textAlign = "right";
      ctx.fillStyle = accent;
      ctx.fillText(`${Math.round(p * 100)}%`, w / 2 - h * 0.3, -h * 0.1);
      roundRect(ctx, -w / 2 + h * 0.3, h * 0.12, w - h * 0.6, h * 0.16, h * 0.08);
      ctx.fillStyle = "rgba(255,255,255,0.14)";
      ctx.fill();
      // It stalls and jumps like a real loading bar.
      const jumpy = Math.min(1, Math.floor(p * 7) / 7 + 0.05);
      roundRect(ctx, -w / 2 + h * 0.3, h * 0.12, Math.max(h * 0.16, (w - h * 0.6) * (done ? 1 : jumpy)), h * 0.16, h * 0.08);
      ctx.fillStyle = accent;
      ctx.fill();
    } else {
      const s = backOut((age - 1.4) / 0.3);
      ctx.scale(s, s);
      block(ctx, sub, 0, -h * 0.3, w * 0.9, 1, h * 0.5, heavy, accent, "center");
    }
  },
  stamp: ({ ctx, main, w, h, u, age }) => {
    const word = (main.trim() || "REFUTED").toUpperCase();
    const s = 1 + 2.2 * (1 - easeOut(age / 0.18));
    ctx.rotate(-0.16);
    ctx.scale(s, s);
    ctx.globalAlpha *= clamp01(age / 0.1) * 0.92;
    ctx.strokeStyle = BAD;
    ctx.fillStyle = BAD;
    ctx.lineWidth = 10 * u;
    roundRect(ctx, -w * 0.46, -h * 0.4, w * 0.92, h * 0.8, h * 0.08);
    ctx.stroke();
    ctx.lineWidth = 3 * u;
    roundRect(ctx, -w * 0.43, -h * 0.33, w * 0.86, h * 0.66, h * 0.05);
    ctx.stroke();
    fit(ctx, word, w * 0.78, h * 0.48);
    centred(ctx);
    ctx.fillText(word, 0, h * 0.03);
    // Worn ink: small gaps eaten out of the stamp.
    ctx.globalCompositeOperation = "destination-out";
    for (let i = 0; i < 60; i++) {
      ctx.beginPath();
      ctx.arc((rnd(i, 1) - 0.5) * w * 0.92, (rnd(i, 2) - 0.5) * h * 0.8, (1 + 5 * rnd(i, 3)) * u, 0, TAU);
      ctx.fill();
    }
  },
  comic: ({ ctx, main, w, h, u, age, accent }) => {
    const s = backOut(age / 0.25) * (1 + 0.03 * Math.sin(age * 12));
    ctx.rotate(-0.08);
    ctx.scale(s, s);
    const burst = (rx: number, ry: number) => {
      ctx.beginPath();
      for (let i = 0; i < 28; i++) {
        const a = (i / 28) * TAU;
        const r = i % 2 ? 0.7 + 0.08 * rnd(i, 1) : 1;
        ctx.lineTo(Math.cos(a) * rx * r, Math.sin(a) * ry * r);
      }
      ctx.closePath();
    };
    ctx.lineJoin = "round";
    ctx.translate(8 * u, 8 * u);
    burst(w / 2, h / 2);
    ctx.fillStyle = DARK;
    ctx.fill();
    ctx.translate(-8 * u, -8 * u);
    burst(w / 2, h / 2);
    ctx.fillStyle = "#ffd60a";
    ctx.fill();
    ctx.lineWidth = 6 * u;
    ctx.strokeStyle = DARK;
    ctx.stroke();
    // Halftone dots in the lower half.
    ctx.save();
    burst(w * 0.34, h * 0.34);
    ctx.clip();
    ctx.fillStyle = rgba(accent, 0.5);
    for (let y = 0; y < h * 0.4; y += 14 * u) for (let x = -w * 0.4; x < w * 0.4; x += 14 * u) {
      ctx.beginPath();
      ctx.arc(x + ((y / (14 * u)) % 2) * 7 * u, y, (2 + (y / (h * 0.4)) * 4) * u, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
    const sz = fit(ctx, main, w * 0.6, h * 0.36);
    centred(ctx);
    ctx.lineWidth = sz * 0.14;
    ctx.strokeStyle = DARK;
    ctx.strokeText(main, 0, 0);
    ctx.fillStyle = BAD;
    ctx.fillText(main, 0, 0);
  },
  floaty: ({ ctx, main, w, h, u, age }) => {
    // Pops, then drifts up and fades within 1.6 s (a material gain or a rating change).
    const k = clamp01(age / 1.6);
    if (k >= 1) return;
    const bad = main.trim().startsWith("-");
    const s = backOut(age / 0.2);
    ctx.translate(0, h * 0.3 - easeOut(k) * h * 0.7);
    ctx.scale(s, s);
    ctx.globalAlpha *= 1 - k * k;
    const sz = fit(ctx, main, w * 0.9, h * 0.7);
    centred(ctx);
    ctx.lineJoin = "round";
    ctx.lineWidth = sz * 0.14;
    ctx.strokeStyle = DARK;
    ctx.strokeText(main, 0, 0);
    ctx.fillStyle = bad ? BAD : GOOD;
    ctx.shadowColor = bad ? BAD : GOOD;
    ctx.shadowBlur = 20 * u;
    ctx.fillText(main, 0, 0);
  },
  slam: ({ ctx, main, w, h, u, age, accent }) => {
    letters(ctx, main, w, h * 0.8, (ch, x, i, sz) => {
      const t = age - i * 0.07;
      if (t <= 0) return;
      const k = easeOut(t / 0.14);
      // A dust ring where the letter lands.
      const ring = (t - 0.14) / 0.3;
      if (ring > 0 && ring < 1) {
        ctx.save();
        ctx.globalAlpha *= (1 - ring) * 0.7;
        ctx.strokeStyle = INK;
        ctx.lineWidth = 3 * u;
        ctx.beginPath();
        ctx.ellipse(x, sz * 0.42, sz * 0.5 * ring + sz * 0.1, sz * 0.12 * ring, 0, 0, TAU);
        ctx.stroke();
        ctx.restore();
      }
      ctx.save();
      ctx.translate(x, -(1 - k) * h * 1.6);
      // It squashes on impact and springs back.
      const sq = 1 + 0.3 * decay(t, 0.14, 0.14);
      ctx.scale(sq, 1 / sq);
      ctx.font = heavy(sz);
      ctx.lineJoin = "round";
      ctx.lineWidth = sz * 0.12;
      ctx.strokeStyle = DARK;
      ctx.strokeText(ch, 0, 0);
      ctx.fillStyle = /[#+!x]/.test(ch) ? accent : INK;
      ctx.fillText(ch, 0, 0);
      ctx.restore();
    });
  },
  wavy: ({ ctx, main, w, h, age, accent }) => {
    letters(ctx, main, w, h * 0.62, (ch, x, i, sz) => {
      const k = easeOut((age - i * 0.03) / 0.3);
      ctx.save();
      ctx.translate(x, Math.sin(age * 5 - i * 0.55) * h * 0.14);
      ctx.rotate(Math.cos(age * 5 - i * 0.55) * 0.12);
      ctx.globalAlpha *= k;
      ctx.font = heavy(sz);
      ctx.lineJoin = "round";
      ctx.lineWidth = sz * 0.14;
      ctx.strokeStyle = DARK;
      ctx.strokeText(ch, 0, 0);
      ctx.fillStyle = i % 2 ? INK : accent;
      ctx.fillText(ch, 0, 0);
      ctx.restore();
    });
  },
  text3d: ({ ctx, main, w, h, age, accent }) => {
    // A word with thickness: copies stacked toward the back, the stack swinging as the word turns to face the viewer.
    const turn = (1 - easeOut(age / 0.7)) * 1.35 + Math.sin(age * 1.6) * 0.1;
    const sz = fit(ctx, main, w * 0.86, h * 0.72);
    centred(ctx);
    ctx.scale(Math.max(0.05, Math.cos(turn)), 1);
    const depth = Math.round(sz * 0.2);
    for (let d = depth; d >= 0; d--) {
      const shade = 0.35 + 0.4 * (1 - d / depth);
      ctx.fillStyle = d ? accent : INK;
      ctx.save();
      ctx.translate(-Math.sin(turn) * d * 1.6 - d * 0.35, d * 0.7);
      if (d) {
        ctx.fillText(main, 0, 0);
        ctx.fillStyle = `rgba(0,0,0,${1 - shade})`;
      }
      ctx.fillText(main, 0, 0);
      ctx.restore();
    }
  },
  echo: ({ ctx, main, w, h, u, age, accent }) => {
    const sz = fit(ctx, main, w * 0.7, h * 0.6);
    centred(ctx);
    ctx.lineJoin = "round";
    for (let i = 4; i >= 1; i--) {
      const p = ((age * 0.9 + i / 4) % 1);
      ctx.save();
      ctx.scale(1 + p * 0.5, 1 + p * 0.5);
      ctx.globalAlpha *= (1 - p) * 0.8;
      ctx.lineWidth = 3 * u;
      ctx.strokeStyle = accent;
      ctx.strokeText(main, 0, 0);
      ctx.restore();
    }
    const s = backOut(age / 0.25);
    ctx.scale(s, s);
    ctx.lineWidth = sz * 0.12;
    ctx.strokeStyle = DARK;
    ctx.strokeText(main, 0, 0);
    ctx.fillStyle = INK;
    ctx.fillText(main, 0, 0);
  },
  split: ({ ctx, main, sub, w, h, age, accent }) => {
    // The word is cut along its middle; the halves slide apart and the second line appears in the gap.
    const open = easeOut((age - 0.55) / 0.35);
    const gap = h * 0.3 * open;
    const sz = fit(ctx, main, w * 0.92, h * 0.46);
    const enter = backOut(age / 0.25);
    ctx.scale(enter, enter);
    centred(ctx);
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(-w, side < 0 ? -h : 0, w * 2, h);
      ctx.clip();
      ctx.translate(side * open * w * 0.03, side * gap);
      ctx.font = heavy(sz);
      ctx.lineJoin = "round";
      ctx.lineWidth = sz * 0.1;
      ctx.strokeStyle = DARK;
      ctx.strokeText(main, 0, 0);
      ctx.fillStyle = INK;
      ctx.fillText(main, 0, 0);
      ctx.restore();
    }
    if (open > 0 && sub.trim()) {
      ctx.globalAlpha *= open;
      ctx.fillStyle = accent;
      ctx.fillRect(-w * 0.46 * open, -gap * 0.62, w * 0.92 * open, gap * 1.24);
      fit(ctx, sub, w * 0.8, gap * 0.95);
      centred(ctx);
      ctx.fillStyle = DARK;
      ctx.fillText(sub, 0, gap * 0.06);
    }
  },
  neon: ({ ctx, main, w, h, u, age, accent }) => {
    // The tube stutters on: off, on, off, then steady with a faint hum.
    const on = age < 0.12 ? 0 : age < 0.2 ? 1 : age < 0.34 ? 0.15 : age < 0.42 ? 1 : age < 0.5 ? 0.3 : 0.92 + 0.08 * Math.sin(age * 40);
    const sz = fit(ctx, main, w * 0.86, h * 0.56, (s) => `700 ${s}px ${SANS}`);
    centred(ctx);
    ctx.lineJoin = "round";
    roundRect(ctx, -w / 2 + 6 * u, -h / 2 + 6 * u, w - 12 * u, h - 12 * u, h * 0.22);
    ctx.lineWidth = 5 * u;
    ctx.strokeStyle = rgba(accent, 0.25 + 0.75 * on);
    ctx.shadowColor = accent;
    ctx.shadowBlur = 30 * u * on;
    ctx.stroke();
    ctx.lineWidth = sz * 0.05;
    ctx.strokeStyle = on > 0.5 ? "#ffffff" : rgba(accent, 0.4);
    ctx.shadowBlur = 40 * u * on;
    ctx.strokeText(main, 0, 0);
    ctx.strokeText(main, 0, 0);
  },
  pov: ({ ctx, main, w, h, age }) => {
    // The apps' own caption look: black words on white rounded bars, one per line, popping in line by line.
    const words = main.trim().split(/\s+/);
    const sz = h * 0.3;
    ctx.font = `700 ${sz}px ${SANS}`;
    const lines: string[] = [];
    for (const word of words) {
      const last = lines[lines.length - 1];
      if (last !== undefined && ctx.measureText(`${last} ${word}`).width <= w * 0.92) lines[lines.length - 1] = `${last} ${word}`;
      else lines.push(word);
    }
    const lh = sz * 1.5;
    centred(ctx);
    lines.slice(0, 3).forEach((ln, i) => {
      const k = backOut((age - i * 0.12) / 0.25);
      if (k <= 0) return;
      const y = (i - (Math.min(3, lines.length) - 1) / 2) * lh;
      const tw = Math.min(w, ctx.measureText(ln).width + sz * 0.9);
      ctx.save();
      ctx.translate(0, y);
      ctx.scale(k, k);
      roundRect(ctx, -tw / 2, -lh / 2, tw, lh + 1, sz * 0.3);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.fillStyle = "#0b0c10";
      ctx.fillText(ln, 0, sz * 0.04, w * 0.94);
      ctx.restore();
    });
  },
};
