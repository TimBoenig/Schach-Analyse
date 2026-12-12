// Animated intro cards over the whole picture, each in a look that a board style of the gallery matches (presets.ts, group
// "intros"): royal gold, neon night, haunted dark, chalk on paper. Text convention as for the story cards: the main field is
// "piece; title", the second field the line under the title.
import { backOut, clamp01, easeOut, rgba, SANS, SERIF } from "../draw2d";
import { decay, fit, heavy, rnd, TAU, type FxPainter } from "./kit";
import type { MotionStyle } from "./ids";
import { EBONY, GOLD, piece, pieceOf } from "./modelFx";
import { drawSoft } from "./soft3d";
import { parts } from "./storyFx";

const MONO = 'ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace';

/** The title's letters, each arriving `gap` seconds after the one before; `draw` gets the letter's 0..1 arrival. */
function letters(ctx: CanvasRenderingContext2D, text: string, y: number, maxW: number, size: number, font: (sz: number) => string, age: number, gap: number, draw: (ch: string, x: number, k: number, i: number) => void): number {
  const sz = fit(ctx, text, maxW, size, font);
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  let x = -ctx.measureText(text).width / 2;
  [...text].forEach((ch, i) => {
    const k = clamp01((age - i * gap) / 0.22);
    if (k > 0) {
      ctx.save();
      ctx.translate(0, y);
      draw(ch, x, k, i);
      ctx.restore();
    }
    x += ctx.measureText(ch).width;
  });
  return sz;
}

/** The line under the title, fading up. */
function subline(ctx: CanvasRenderingContext2D, text: string, y: number, maxW: number, size: number, font: (sz: number) => string, colour: string, k: number): void {
  if (!text || k <= 0) return;
  fit(ctx, text, maxW, size, font);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.globalAlpha = clamp01(k);
  ctx.fillStyle = colour;
  ctx.fillText(text, 0, y + (1 - easeOut(k)) * size * 0.6);
  ctx.globalAlpha = 1;
}

export const INTRO_FX: Partial<Record<MotionStyle, FxPainter>> = {
  // Royal: light beams from above, gold dust, a golden piece rising and turning, the title dropping in letter by letter.
  introroyal: ({ ctx, main, sub, w, h, u, age }) => {
    const [who, title] = parts(main);
    const m = Math.min(w, h);
    const bg = ctx.createRadialGradient(0, -h * 0.5, 0, 0, 0, Math.max(w, h) * 0.8);
    bg.addColorStop(0, "#4a3210");
    bg.addColorStop(0.5, "#1a1006");
    bg.addColorStop(1, "#050302");
    ctx.fillStyle = bg;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < 9; i++) {
      const a = Math.PI / 2 + (i - 4) * 0.2 + Math.sin(age * 0.5 + i) * 0.05;
      ctx.fillStyle = rgba("#ffd166", (0.03 + 0.04 * rnd(i, 1)) * clamp01(age / 0.6));
      ctx.beginPath();
      ctx.moveTo(0, -h * 0.62);
      ctx.lineTo(Math.cos(a - 0.05) * h * 1.4, -h * 0.62 + Math.sin(a - 0.05) * h * 1.4);
      ctx.lineTo(Math.cos(a + 0.05) * h * 1.4, -h * 0.62 + Math.sin(a + 0.05) * h * 1.4);
      ctx.fill();
    }
    for (let i = 0; i < 46; i++) {
      const p = (age * (0.05 + 0.1 * rnd(i, 2)) + rnd(i, 3)) % 1;
      ctx.fillStyle = rgba("#ffe6a3", 0.5 * Math.sin(p * Math.PI) * (0.4 + 0.6 * rnd(i, 4)));
      ctx.beginPath();
      ctx.arc((rnd(i, 5) - 0.5) * w + Math.sin(age + i) * 8 * u, h * 0.5 - p * h, (1.5 + 3 * rnd(i, 6)) * u, 0, TAU);
      ctx.fill();
    }
    ctx.globalCompositeOperation = "source-over";
    const rise = easeOut(age / 0.9);
    const py = h * 0.2 + (1 - rise) * h * 0.5;
    const glow = ctx.createRadialGradient(0, py + h * 0.02, 0, 0, py + h * 0.02, m * 0.5);
    glow.addColorStop(0, rgba("#ffd166", 0.34 * rise));
    glow.addColorStop(1, rgba("#ffd166", 0));
    ctx.fillStyle = glow;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    drawSoft(ctx, piece(pieceOf(who ?? "")), { x: 0, y: py, size: Math.min(w * 0.8, h * 0.42), yaw: age * 1.1 + 0.4, pitch: 0.14, color: GOLD, metal: 1 });
    const size = m * 0.13;
    const serif = (sz: number) => `400 ${sz}px ${SERIF}`;
    const sz = letters(ctx, title ?? "", -h * 0.27, w * 0.84, size, serif, age - 0.45, 0.045, (ch, x, k) => {
      const g = ctx.createLinearGradient(0, -size / 2, 0, size / 2);
      g.addColorStop(0, "#fff3c4");
      g.addColorStop(1, "#d99a2b");
      ctx.fillStyle = g;
      ctx.shadowColor = "#ffb84d";
      ctx.shadowBlur = size * 0.3 * k;
      ctx.globalAlpha = k;
      ctx.fillText(ch, x, -(1 - backOut(k)) * size * 0.8);
    });
    // A fine rule that opens from the middle, then the line under it.
    const open = easeOut((age - 1) / 0.5);
    ctx.fillStyle = rgba("#ffd166", 0.8);
    ctx.fillRect(-w * 0.22 * open, -h * 0.27 + sz * 0.72, w * 0.44 * open, Math.max(1, 2 * u));
    subline(ctx, (sub ?? "").toUpperCase(), -h * 0.27 + sz * 1.25, w * 0.8, m * 0.036, (s) => `600 ${s}px ${SANS}`, "#f3deaa", (age - 1.2) / 0.4);
  },
  // Neon: a grid floor rolling at the viewer, the piece as a dark shape with a glowing edge, the title flickering on like a sign.
  introneon: ({ ctx, main, sub, w, h, u, age }) => {
    const [who, title] = parts(main);
    const m = Math.min(w, h);
    const sky = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
    sky.addColorStop(0, "#04030b");
    sky.addColorStop(0.55, "#1c0b3a");
    sky.addColorStop(0.56, "#07040f");
    sky.addColorStop(1, "#04030b");
    ctx.fillStyle = sky;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    const hz = h * 0.06;
    ctx.strokeStyle = "#ff4fd8";
    ctx.shadowColor = "#ff4fd8";
    ctx.shadowBlur = 8 * u;
    ctx.lineWidth = Math.max(1, 2 * u);
    for (let i = -10; i <= 10; i++) {
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.moveTo(i * w * 0.012, hz);
      ctx.lineTo(i * w * 0.3, h / 2);
      ctx.stroke();
    }
    for (let j = 0; j < 12; j++) {
      const z = ((j + age * 1.4) % 12) / 12;
      const y = hz + (h / 2 - hz) * z * z;
      ctx.globalAlpha = 0.15 + 0.6 * z;
      ctx.beginPath();
      ctx.moveTo(-w / 2, y);
      ctx.lineTo(w / 2, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
    const sun = ctx.createRadialGradient(0, hz, 0, 0, hz, m * 0.55);
    sun.addColorStop(0, "rgba(63,210,234,0.45)");
    sun.addColorStop(1, "rgba(63,210,234,0)");
    ctx.fillStyle = sun;
    ctx.fillRect(-w / 2, -h / 2, w, h / 2 + hz);
    // The sign flickers before it holds.
    const on = age > 0.7 ? 1 : rnd(Math.floor(age * 22), 7) > 0.45 ? 1 : 0.15;
    ctx.globalAlpha = on * clamp01(age / 0.15);
    drawSoft(ctx, piece(pieceOf(who ?? "")), { x: 0, y: hz + h * 0.03, size: Math.min(w * 0.7, h * 0.36), yaw: 0.5 + Math.sin(age * 0.9) * 0.5, pitch: 0.12, color: [0.08, 0.07, 0.16], metal: 1, outline: [5 * u, "#3fd2ea"] });
    const size = m * 0.13;
    letters(ctx, (title ?? "").toUpperCase(), -h * 0.28, w * 0.84, size, heavy, age - 0.2, 0.03, (ch, x, k, i) => {
      const lit = age > 1.1 || rnd(i + Math.floor(age * 18) * 31, 8) > 0.3;
      ctx.globalAlpha = k * (lit ? 1 : 0.2);
      ctx.shadowColor = "#ff4fd8";
      ctx.shadowBlur = size * 0.5;
      ctx.lineWidth = Math.max(2, size * 0.035);
      ctx.strokeStyle = "#ff8be6";
      ctx.strokeText(ch, x, 0);
      ctx.fillStyle = "rgba(255,255,255,0.92)";
      ctx.fillText(ch, x, 0);
    });
    ctx.shadowBlur = 0;
    subline(ctx, sub ?? "", -h * 0.28 + size * 0.95, w * 0.8, m * 0.042, (s) => `700 ${s}px ${SANS}`, "#7be9ff", (age - 1) / 0.35);
  },
  // Haunted: a dark piece in drifting fog under a red moon, eyes that open, lightning, a title that shivers.
  introhaunt: ({ ctx, main, sub, w, h, u, age }) => {
    const [who, title] = parts(main);
    const m = Math.min(w, h);
    ctx.fillStyle = "#030203";
    ctx.fillRect(-w / 2, -h / 2, w, h);
    const moon = ctx.createRadialGradient(0, -h * 0.12, 0, 0, -h * 0.12, m * 0.7);
    moon.addColorStop(0, "rgba(160,12,18,0.55)");
    moon.addColorStop(0.35, "rgba(90,6,12,0.28)");
    moon.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = moon;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    // The piece creeps closer and trembles.
    const size = Math.min(w * 0.86, h * 0.44) * (1 + 0.1 * clamp01(age / 3));
    const py = h * 0.2;
    const shake = (rnd(Math.floor(age * 30), 1) - 0.5) * 3 * u;
    drawSoft(ctx, piece(pieceOf(who ?? "")), { x: shake, y: py, size, yaw: 0.35 + Math.sin(age * 0.7) * 0.12, pitch: 0.1, color: EBONY, metal: 0.9 });
    // Eyes open after a beat, blink once, and burn.
    const open = clamp01((age - 0.7) / 0.25) * (age > 1.9 && age < 2.02 ? 0.1 : 1);
    if (open > 0) {
      ctx.globalCompositeOperation = "lighter";
      for (const sx of [-1, 1]) {
        // `py` is the piece's middle: the eyes sit in its head, whichever piece it is.
        const ex = shake + sx * size * 0.05;
        const ey = py - size * 0.27;
        const r = size * 0.08 * (1 + 0.15 * Math.sin(age * 9));
        const g = ctx.createRadialGradient(ex, ey, 0, ex, ey, r);
        g.addColorStop(0, `rgba(255,240,230,${open})`);
        g.addColorStop(0.18, `rgba(255,40,30,${0.9 * open})`);
        g.addColorStop(1, "rgba(255,0,0,0)");
        ctx.fillStyle = g;
        ctx.save();
        ctx.translate(ex, ey);
        ctx.scale(1, open);
        ctx.translate(-ex, -ey);
        ctx.fillRect(ex - r, ey - r, r * 2, r * 2);
        ctx.restore();
      }
      ctx.globalCompositeOperation = "source-over";
    }
    for (let i = 0; i < 9; i++) {
      const x = ((rnd(i, 2) + age * (0.02 + 0.03 * rnd(i, 3)) * (i % 2 ? 1 : -1) + 2) % 1 - 0.5) * w * 1.6;
      const y = h * (0.22 + 0.26 * rnd(i, 4));
      const r = m * (0.3 + 0.3 * rnd(i, 5));
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, "rgba(150,150,165,0.16)");
      g.addColorStop(1, "rgba(150,150,165,0)");
      ctx.fillStyle = g;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(1.8, 0.5);
      ctx.translate(-x, -y);
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
      ctx.restore();
    }
    const tsz = m * 0.12;
    letters(ctx, (title ?? "").toUpperCase(), -h * 0.28, w * 0.84, tsz, (s) => `400 ${s}px ${SERIF}`, age - 0.9, 0.05, (ch, x, k, i) => {
      ctx.globalAlpha = k * (0.75 + 0.25 * rnd(i + Math.floor(age * 14) * 17, 6));
      ctx.shadowColor = "#ff1a1a";
      ctx.shadowBlur = tsz * 0.35;
      ctx.fillStyle = "#e01212";
      ctx.fillText(ch, x + (rnd(i + Math.floor(age * 24) * 13, 7) - 0.5) * 3 * u, (rnd(i, 8) - 0.5) * tsz * 0.08);
    });
    ctx.shadowBlur = 0;
    const line = sub ?? "";
    subline(ctx, line.slice(0, Math.max(0, Math.floor((age - 1.5) * 22))), -h * 0.28 + tsz * 0.95, w * 0.8, m * 0.036, (s) => `500 ${s}px ${MONO}`, "#b9b4b4", 1);
    const vig = ctx.createRadialGradient(0, 0, m * 0.35, 0, 0, Math.max(w, h) * 0.72);
    vig.addColorStop(0, "rgba(0,0,0,0)");
    vig.addColorStop(1, "rgba(0,0,0,0.9)");
    ctx.fillStyle = vig;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    // Two lightning flashes.
    const flash = Math.max(decay(age, 0.62, 0.14), decay(age, 0.84, 0.3) * 0.6);
    if (flash > 0) {
      ctx.fillStyle = `rgba(235,235,255,${0.7 * flash})`;
      ctx.fillRect(-w / 2, -h / 2, w, h);
    }
  },
  // Chalk: a blackboard, the board's squares sketched in, the piece in chalk white, the title written with an underline.
  introchalk: ({ ctx, main, sub, w, h, u, age }) => {
    const [who, title] = parts(main);
    const m = Math.min(w, h);
    ctx.fillStyle = "#1d2b26";
    ctx.fillRect(-w / 2, -h / 2, w, h);
    for (let i = 0; i < 60; i++) {
      ctx.fillStyle = `rgba(255,255,255,${0.012 + 0.02 * rnd(i, 1)})`;
      ctx.fillRect((rnd(i, 2) - 0.5) * w, (rnd(i, 3) - 0.5) * h, w * (0.1 + 0.3 * rnd(i, 4)), 2 * u + 6 * u * rnd(i, 5));
    }
    // An 8x8 diagram draws itself, square by square.
    const q = Math.min(w * 0.8, h * 0.4) / 8;
    const top = h * 0.02;
    ctx.strokeStyle = "rgba(240,236,220,0.85)";
    ctx.lineWidth = Math.max(1, 2.5 * u);
    const n = Math.floor(clamp01(age / 1.1) * 64);
    for (let i = 0; i < n; i++) {
      const [c, r] = [i % 8, Math.floor(i / 8)];
      const [x, y] = [(c - 4) * q, top + r * q];
      ctx.strokeRect(x + (rnd(i, 6) - 0.5) * 2 * u, y + (rnd(i, 7) - 0.5) * 2 * u, q, q);
      if ((c + r) % 2) {
        ctx.globalAlpha = 0.28;
        ctx.beginPath();
        for (let k = 1; k < 5; k++) {
          ctx.moveTo(x + (q * k) / 5, y);
          ctx.lineTo(x, y + (q * k) / 5);
          ctx.moveTo(x + q, y + (q * k) / 5);
          ctx.lineTo(x + (q * k) / 5, y + q);
        }
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }
    const pop = backOut((age - 0.8) / 0.35);
    if (pop > 0) drawSoft(ctx, piece(pieceOf(who ?? "")), { x: 0, y: top + q * 4, size: q * 6.2 * pop, yaw: 0.5 + Math.sin(age * 0.8) * 0.25, pitch: 0.12, color: [0.93, 0.91, 0.84], metal: 0.1, outline: [4 * u, "#1d2b26"] });
    const size = m * 0.12;
    ctx.fillStyle = "#f3efe0";
    const sz = letters(ctx, title ?? "", -h * 0.27, w * 0.84, size, (s) => `400 ${s}px ${SERIF}`, age - 0.2, 0.04, (ch, x, k) => {
      ctx.globalAlpha = k;
      ctx.fillText(ch, x, 0);
    });
    ctx.globalAlpha = 1;
    // The underline is drawn by hand: a slightly wavy stroke.
    const len = easeOut((age - 1) / 0.45) * w * 0.5;
    if (len > 0) {
      ctx.strokeStyle = "#ffd166";
      ctx.lineWidth = Math.max(2, 5 * u);
      ctx.lineCap = "round";
      ctx.beginPath();
      for (let x = 0; x <= len; x += 6 * u) ctx.lineTo(-w * 0.25 + x, -h * 0.27 + sz * 0.62 + Math.sin(x * 0.02) * 3 * u);
      ctx.stroke();
    }
    subline(ctx, sub ?? "", -h * 0.27 + sz * 1.2, w * 0.8, m * 0.04, (s) => `italic 400 ${s}px ${SERIF}`, "#d8d3c0", (age - 1.2) / 0.4);
  },
};
