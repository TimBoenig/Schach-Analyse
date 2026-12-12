// Whole-picture cards for ready-made video templates, modelled on formats that do well as chess shorts: the story explainer (a
// character card, a roster, a turn, a duel with a yes/no question), the giant-board world, the paper collage edit and the
// "day N" series look. The characters are the studio's own 3D pieces, so nothing needs a photo or anyone's likeness.
// Text convention: the main field holds the card's parts separated by ";", the second field is the narration, shown as a
// caption whose words light up as they are spoken (*starred* words in yellow).
import type { PieceSymbol } from "chess.js";

import { backOut, clamp01, easeOut, rgba, roundRect, SANS } from "../draw2d";
import { sides } from "../insertStyles";
import { decay, fit, heavy, rnd, TAU, type FxArgs, type FxPainter } from "./kit";
import { ALL, EBONY, IVORY, piece, pieceOf } from "./modelFx";
import { drawSoft } from "./soft3d";
import type { MotionStyle } from "./ids";

const RED = "#ff3b30";
const GREEN = "#3ddc84";
const YELLOW = "#ffd60a";
const BLUE = "#59b8ff";
const MONO = 'ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace';

/** The card's parts ("a; b; c"), trimmed; missing ones are empty. */
export const parts = (main: string): string[] => main.split(";").map((s) => s.trim());

/** Narration words with their state at `age`: spoken (lit) or still to come, and whether the word was starred. */
export function spokenWords(text: string, age: number, perSecond = 3.4): { word: string; lit: boolean; key: boolean }[] {
  let key = false;
  const out: { word: string; lit: boolean; key: boolean }[] = [];
  for (const raw of text.split(/\s+/).filter(Boolean)) {
    const starts = raw.startsWith("*");
    const ends = /\*[.,!?]*$/.test(raw);
    if (starts) key = true;
    out.push({ word: raw.replace(/\*/g, ""), lit: out.length < Math.floor(age * perSecond) + 1, key });
    if (ends) key = false;
  }
  return out;
}

const backdrop = (ctx: CanvasRenderingContext2D, w: number, h: number, glow: string) => {
  ctx.fillStyle = "#0b0908";
  ctx.fillRect(-w / 2, -h / 2, w, h);
  const g = ctx.createRadialGradient(0, -h * 0.1, 0, 0, -h * 0.1, Math.max(w, h) * 0.6);
  g.addColorStop(0, rgba(glow, 0.16));
  g.addColorStop(1, rgba(glow, 0));
  ctx.fillStyle = g;
  ctx.fillRect(-w / 2, -h / 2, w, h);
};

/** The caption low in the picture (above the apps' own caption block): up to three centred lines. */
function narration(ctx: CanvasRenderingContext2D, text: string, w: number, h: number, age: number): void {
  const words = spokenWords(text, age);
  if (!words.length) return;
  const sz = Math.min(w, h) * 0.05;
  ctx.font = `800 ${sz}px ${SANS}`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  const space = ctx.measureText(" ").width;
  const lines: (typeof words)[] = [[]];
  let lw = 0;
  for (const it of words) {
    const ww = ctx.measureText(it.word).width;
    if (lw + ww > w * 0.78 && lines[lines.length - 1].length) {
      lines.push([]);
      lw = 0;
    }
    lines[lines.length - 1].push(it);
    lw += ww + space;
  }
  lines.slice(0, 3).forEach((line, li) => {
    const total = line.reduce((a, it) => a + ctx.measureText(it.word).width, 0) + space * (line.length - 1);
    let x = -total / 2;
    for (const it of line) {
      ctx.fillStyle = it.key && it.lit ? YELLOW : it.lit ? "#ffffff" : "rgba(255,255,255,0.32)";
      ctx.fillText(it.word, x, h * 0.25 + li * sz * 1.3);
      x += ctx.measureText(it.word).width + space;
    }
  });
}

/** A glowing heading line. */
function heading(ctx: CanvasRenderingContext2D, text: string, y: number, w: number, size: number, colour: string, age: number): void {
  if (!text) return;
  const k = backOut(age / 0.3);
  if (k <= 0) return;
  ctx.save();
  ctx.translate(0, y);
  ctx.scale(k, k);
  fit(ctx, text.toUpperCase(), w * 0.86, size);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.shadowColor = colour;
  ctx.shadowBlur = size * 0.5;
  ctx.fillStyle = colour;
  ctx.fillText(text.toUpperCase(), 0, 0);
  ctx.restore();
}

/** A label pill that pops in. */
function chip(ctx: CanvasRenderingContext2D, text: string, y: number, w: number, size: number, bg: string, ink: string, age: number): void {
  if (!text) return;
  const k = backOut(age / 0.25);
  if (k <= 0) return;
  ctx.save();
  ctx.translate(0, y);
  ctx.scale(k, k);
  fit(ctx, text.toUpperCase(), w * 0.8, size);
  const tw = ctx.measureText(text.toUpperCase()).width;
  ctx.shadowColor = bg;
  ctx.shadowBlur = size * 0.6;
  roundRect(ctx, -tw / 2 - size * 0.7, -size * 0.85, tw + size * 1.4, size * 1.7, size * 0.85);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = ink;
  ctx.fillText(text.toUpperCase(), 0, size * 0.05);
  ctx.restore();
}

interface CardLook {
  frame: string;
  halo?: boolean;
  evil?: boolean;
  /** 0..1: the character is gone, a red blot grows in its place. */
  out?: number;
  name?: string;
}
/** A character card: a neon frame with a 3D piece in it. */
function card(ctx: CanvasRenderingContext2D, type: PieceSymbol, x: number, y: number, s: number, age: number, look: CardLook): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.shadowColor = look.frame;
  ctx.shadowBlur = s * 0.14;
  roundRect(ctx, -s / 2, -s / 2, s, s, s * 0.08);
  const g = ctx.createLinearGradient(0, -s / 2, 0, s / 2);
  g.addColorStop(0, look.evil ? "#1c0606" : "#1c2430");
  g.addColorStop(1, "#08090c");
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = s * 0.025;
  ctx.strokeStyle = look.frame;
  ctx.stroke();
  ctx.shadowBlur = 0;
  const out = look.out ?? 0;
  if (out < 1) {
    ctx.save();
    ctx.globalAlpha *= 1 - out;
    drawSoft(ctx, piece(type), { x: 0, y: s * 0.04, size: s * 0.8, yaw: 0.5 + Math.sin(age * 1.3 + x) * 0.5, pitch: 0.16, roll: look.evil ? Math.sin(age * 9) * 0.02 : 0, color: look.evil ? EBONY : IVORY, metal: 0.6 });
    ctx.restore();
  }
  if (out > 0) {
    // A blot: a rough star with drops around it.
    ctx.fillStyle = RED;
    ctx.beginPath();
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * TAU;
      const r = s * 0.36 * easeOut(out) * (i % 2 ? 0.45 + 0.2 * rnd(i, x) : 0.8 + 0.2 * rnd(i, x + 1));
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.fill();
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.arc((rnd(i, x + 2) - 0.5) * s * 0.8, (rnd(i, x + 3) - 0.5) * s * 0.8, s * 0.03 * easeOut(out) * (0.5 + rnd(i, 4)), 0, TAU);
      ctx.fill();
    }
  }
  if (look.halo) {
    ctx.strokeStyle = YELLOW;
    ctx.shadowColor = YELLOW;
    ctx.shadowBlur = s * 0.1;
    ctx.lineWidth = s * 0.022;
    ctx.beginPath();
    ctx.ellipse(0, -s * 0.6 + Math.sin(age * 2) * s * 0.012, s * 0.2, s * 0.045, 0, 0, TAU);
    ctx.stroke();
  }
  if (look.name) {
    ctx.shadowBlur = 0;
    ctx.font = `700 ${s * 0.13}px ${SANS}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = out > 0.5 ? RED : "#ffffff";
    ctx.fillText(look.name, 0, s * 0.62);
  }
  ctx.restore();
}

const NAMES: Record<PieceSymbol, string> = { k: "King", q: "Queen", r: "Rook", b: "Bishop", n: "Knight", p: "Pawn" };

export const STORY_FX: Partial<Record<MotionStyle, FxPainter>> = {
  // "piece; first label; second label" + narration: one character introduced.
  storyhero: ({ ctx, main, sub, w, h, age }) => {
    const [who, a, b] = parts(main);
    backdrop(ctx, w, h, BLUE);
    const s = Math.min(w * 0.5, h * 0.3);
    const k = backOut(age / 0.35);
    ctx.save();
    ctx.scale(k, k);
    card(ctx, pieceOf(who ?? ""), 0, -h * 0.14, s, age, { frame: BLUE, halo: true });
    ctx.restore();
    chip(ctx, a ?? "", -h * 0.14 + s * 0.74, w, s * 0.085, BLUE, "#06121c", age - 0.5);
    chip(ctx, b ?? "", -h * 0.14 + s * 0.96, w, s * 0.075, "#ffffff", "#0b0c10", age - 1.1);
    narration(ctx, sub, w, h, age);
  },
  // "heading; picked piece; label; out" + narration: all six pieces, one picked. With "out" the others vanish one by one.
  storyroster: ({ ctx, main, sub, w, h, age }) => {
    const [head, who, label, mode] = parts(main);
    const out = (mode ?? "").toLowerCase() === "out";
    backdrop(ctx, w, h, out ? RED : BLUE);
    heading(ctx, head ?? "", -h * 0.36, w, Math.min(w, h) * 0.055, out ? RED : BLUE, age);
    const s = Math.min(w * 0.24, h * 0.14);
    const pick = pieceOf(who ?? "");
    let gone = 0;
    ALL.forEach((type, i) => {
      const x = ((i % 3) - 1) * s * 1.28;
      const y = -h * 0.2 + Math.floor(i / 3) * s * 1.5;
      const k = backOut((age - i * 0.06) / 0.3);
      if (k <= 0) return;
      const mine = type === pick;
      const t = out && !mine ? clamp01((age - 0.7 - gone++ * 0.4) / 0.25) : 0;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(k, k);
      card(ctx, type, 0, 0, s, age, { frame: out ? (mine ? "#ffffff" : RED) : mine && age > 0.9 ? GREEN : "rgba(255,255,255,0.25)", out: t, name: NAMES[type] });
      ctx.restore();
    });
    chip(ctx, label ?? "", -h * 0.2 + s * 2.55, w, s * 0.2, out ? RED : GREEN, "#06120a", age - 1.1);
    narration(ctx, sub, w, h, age);
  },
  // "piece; big line; second line" + narration: the turn of the story, in red.
  storytitle: ({ ctx, main, sub, w, h, u, age }) => {
    const [who, big, small] = parts(main);
    backdrop(ctx, w, h, RED);
    const shake = decay(age, 0, 0.4) * 18 * u;
    ctx.translate((rnd(Math.floor(age * 60), 1) - 0.5) * shake, (rnd(Math.floor(age * 60), 2) - 0.5) * shake);
    heading(ctx, big ?? "", -h * 0.33, w, Math.min(w, h) * 0.1, RED, age);
    heading(ctx, small ?? "", -h * 0.33 + Math.min(w, h) * 0.1, w, Math.min(w, h) * 0.06, "#ffffff", age - 0.25);
    const s = Math.min(w * 0.5, h * 0.3);
    const k = backOut((age - 0.15) / 0.35) * (1 + 0.02 * Math.sin(age * 8));
    ctx.save();
    ctx.translate(0, h * 0.0);
    ctx.scale(k, k);
    card(ctx, pieceOf(who ?? ""), 0, 0, s, age, { frame: RED, evil: true });
    ctx.restore();
    narration(ctx, sub, w, h, age);
  },
  // "piece | piece; heading; YES | NO" + narration: two characters and a question for the comments.
  storyduel: ({ ctx, main, sub, w, h, age }) => {
    const [who, head, answers] = parts(main);
    const [l, r] = sides(who ?? "");
    const [yes, no] = sides(answers ?? "");
    backdrop(ctx, w, h, RED);
    heading(ctx, head ?? "", -h * 0.33, w, Math.min(w, h) * 0.1, RED, age);
    const s = Math.min(w * 0.36, h * 0.22);
    const slide = easeOut(age / 0.4);
    card(ctx, pieceOf(l), -s * 0.62 - (1 - slide) * w, -h * 0.08, s, age, { frame: RED, evil: true });
    card(ctx, pieceOf(r || l), s * 0.62 + (1 - slide) * w, -h * 0.08, s, age, { frame: "#ff9ad5" });
    const v = backOut((age - 0.35) / 0.3);
    ctx.save();
    ctx.translate(0, -h * 0.08);
    ctx.scale(v, v);
    ctx.font = heavy(s * 0.26);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.lineWidth = s * 0.06;
    ctx.strokeStyle = "#0b0908";
    ctx.strokeText("VS", 0, 0);
    ctx.fillStyle = "#ffffff";
    ctx.fillText("VS", 0, 0);
    ctx.restore();
    [[yes, GREEN, -1], [no, RED, 1]].forEach(([text, colour, side], i) => {
      ctx.save();
      ctx.translate((side as number) * s * 0.55, 0);
      chip(ctx, text as string, -h * 0.08 + s * 0.82, w * 0.4, s * 0.13, colour as string, "#0b0908", age - 1 - i * 0.2);
      ctx.restore();
    });
    narration(ctx, sub, w, h, age);
  },
  // "piece; word": a dark world of giant pieces on a board that bends away, numbers raining, the camera creeping in.
  giantworld: ({ ctx, main, sub, w, h, u, age }) => {
    const [who, word] = parts(main);
    const zoom = 1 + age * 0.035;
    ctx.fillStyle = "#07080a";
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.save();
    ctx.scale(zoom, zoom);
    // The wall: a checker pattern that bulges, as if the room were a bowl.
    const horizon = h * 0.06;
    const cols = 16;
    const rows = 14;
    const wall = (i: number, j: number): [number, number] => {
      const px = (i / cols - 0.5) * 2;
      const py = j / rows;
      return [px * w * 0.75 * (1 + 0.25 * py), horizon - py * h * 0.7 * (1 - 0.22 * px * px) + Math.sin(px * 2.2 + age * 0.3) * h * 0.02 * py];
    };
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      if ((i + j) % 2) continue;
      const shade = 0.75 - 0.4 * (j / rows);
      ctx.fillStyle = `rgba(232,232,238,${shade})`;
      ctx.beginPath();
      [wall(i, j), wall(i + 1, j), wall(i + 1, j + 1), wall(i, j + 1)].forEach(([x, y]) => ctx.lineTo(x, y));
      ctx.fill();
    }
    // The floor: squares running to the horizon.
    const floor = (i: number, z: number): [number, number] => [((i - 4) * w * 0.3) / (0.35 + z * 0.75) * 0.45, horizon + (h * 0.62) / (0.6 + z * 1.6) - h * 0.24];
    for (let z = 0; z < 9; z++) for (let i = -4; i < 12; i++) {
      ctx.fillStyle = (i + z + 8) % 2 ? "#2a1f16" : "#8a7458";
      ctx.beginPath();
      [floor(i, z / 3), floor(i + 1, z / 3), floor(i + 1, (z + 1) / 3), floor(i, (z + 1) / 3)].forEach(([x, y]) => ctx.lineTo(x, y));
      ctx.fill();
    }
    const fade = ctx.createLinearGradient(0, horizon - h * 0.1, 0, horizon + h * 0.2);
    fade.addColorStop(0, "rgba(7,8,10,0)");
    fade.addColorStop(0.5, "rgba(7,8,10,0.75)");
    fade.addColorStop(1, "rgba(7,8,10,0)");
    ctx.fillStyle = fade;
    ctx.fillRect(-w, horizon - h * 0.1, w * 2, h * 0.3);
    // Giants in the dark on both sides, the hero small in the light between them.
    const hero = pieceOf(who ?? "");
    const glowAt = (x: number, y: number, r: number, a: number) => {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(255,255,255,${a})`);
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    };
    glowAt(0, h * 0.1, h * 0.3, 0.5 * clamp01(age / 0.5));
    drawSoft(ctx, piece("b"), { x: -w * 0.3, y: h * 0.12, size: h * 0.3, yaw: 0.4, pitch: 0.1, color: [0.5, 0.5, 0.55], metal: 0.4 });
    drawSoft(ctx, piece("r"), { x: w * 0.3, y: h * 0.13, size: h * 0.3, yaw: -0.5, pitch: 0.1, color: [0.5, 0.5, 0.55], metal: 0.4 });
    drawSoft(ctx, piece(hero), { x: 0, y: h * 0.12, size: h * 0.26, yaw: Math.sin(age * 0.6) * 0.4, pitch: 0.12, color: IVORY, metal: 0.8, outline: [5 * u, "rgba(255,255,255,0.9)"] });
    drawSoft(ctx, piece("q"), { x: -w * 0.44, y: h * 0.3, size: h * 0.74, yaw: 0.7, pitch: 0.08, color: [0.07, 0.07, 0.09], metal: 0.9 });
    drawSoft(ctx, piece("n"), { x: w * 0.46, y: h * 0.33, size: h * 0.66, yaw: -1.9, pitch: 0.08, color: [0.07, 0.07, 0.09], metal: 0.9 });
    ctx.restore();
    // Numbers rain past, like an engine counting.
    ctx.font = `600 ${Math.min(w, h) * 0.03}px ${MONO}`;
    ctx.textAlign = "left";
    ctx.fillStyle = "#ffffff";
    for (let i = 0; i < 16; i++) {
      const p = (age * (0.1 + 0.2 * rnd(i, 1)) + rnd(i, 2)) % 1;
      ctx.globalAlpha = 0.14 + 0.3 * rnd(i, 3);
      ctx.fillText(String(Math.floor(rnd(i, 4 + Math.floor(age * 6)) * 1e9)), (rnd(i, 5) - 0.5) * w, -h / 2 + p * h * 0.5);
    }
    ctx.globalAlpha = 1;
    if (word) {
      // The word arrives letter by letter out of a blur.
      const text = word.toUpperCase();
      const sz = fit(ctx, text, w * 0.8, Math.min(w, h) * 0.12);
      const n = Math.min(text.length, Math.floor(age * 12));
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.shadowColor = "#ffffff";
      ctx.shadowBlur = sz * 0.4;
      ctx.fillStyle = "#ffffff";
      ctx.fillText(text.slice(0, n), 0, -h * 0.22);
      ctx.shadowBlur = 0;
    }
    narration(ctx, sub, w, h, age);
  },
  // "piece; headline": a black-and-white paper collage, the piece cut out like a sticker and hung on strings; the second field is a lyric-style line.
  collage: ({ ctx, main, sub, w, h, u, age }) => {
    const [who, headline] = parts(main);
    ctx.fillStyle = "#101010";
    ctx.fillRect(-w / 2, -h / 2, w, h);
    // Scraps: checker patches, columns of notation, torn white strips, each pasted at its own angle.
    for (let i = 0; i < 14; i++) {
      const sw = w * (0.25 + 0.35 * rnd(i, 1));
      const sh = h * (0.08 + 0.16 * rnd(i, 2));
      ctx.save();
      ctx.translate((rnd(i, 3) - 0.5) * w, (rnd(i, 4) - 0.5) * h);
      ctx.rotate((rnd(i, 5) - 0.5) * 0.5);
      ctx.globalAlpha = 0.3 + 0.35 * rnd(i, 6);
      const kind = i % 3;
      if (kind === 0) {
        const q = sh / 4;
        for (let y = 0; y < 4; y++) for (let x = 0; x < Math.floor(sw / q); x++) {
          ctx.fillStyle = (x + y) % 2 ? "#d9d9d9" : "#2b2b2b";
          ctx.fillRect(-sw / 2 + x * q, -sh / 2 + y * q, q, q);
        }
      } else if (kind === 1) {
        ctx.fillStyle = "#e6e2d8";
        ctx.fillRect(-sw / 2, -sh / 2, sw, sh);
        ctx.fillStyle = "#222222";
        ctx.font = `600 ${sh * 0.13}px ${MONO}`;
        ctx.textAlign = "left";
        for (let l = 0; l < 5; l++) ctx.fillText(["1. e4 e5 2. Nf3 Nc6", "3. Bc4 Nd4 4. Nxe5", "Qg5 5. Nxf7 Qxg2", "6. Rf1 Qxe4+ 7. Be2", "Nf3# 0-1"][(l + i) % 5], -sw / 2 + sh * 0.1, -sh / 2 + sh * (0.22 + l * 0.17), sw * 0.9);
      } else {
        ctx.fillStyle = "#3a3a3a";
        ctx.fillRect(-sw / 2, -sh / 4, sw, sh / 2);
      }
      ctx.restore();
    }
    if (headline) {
      ctx.save();
      ctx.rotate(-0.05);
      ctx.globalAlpha = 0.9 * clamp01(age / 0.2);
      fit(ctx, headline.toUpperCase(), w * 0.96, h * 0.12, (s) => `900 ${s}px Georgia, serif`);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#f2efe6";
      ctx.fillText(headline.toUpperCase(), 0, -h * 0.3);
      ctx.restore();
    }
    // The cut-out swings a little on its strings.
    const swing = Math.sin(age * 1.8) * 0.05;
    const drop = (1 - backOut(age / 0.45)) * -h * 0.5;
    const size = Math.min(w * 0.9, h * 0.46);
    const type = pieceOf(who ?? "");
    ctx.save();
    ctx.translate(0, -h / 2);
    ctx.rotate(swing);
    ctx.translate(0, h / 2 + drop);
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 5 * u;
    for (const sx of [-0.14, -0.05, 0.06, 0.15]) {
      ctx.beginPath();
      ctx.moveTo(sx * w * 2.2, -h / 2 - h * 0.1);
      ctx.lineTo(sx * size, -size * 0.2);
      ctx.stroke();
    }
    drawSoft(ctx, piece(type), { x: 0, y: h * 0.02, size, yaw: 0.5, pitch: 0.12, color: [0.62, 0.62, 0.62], metal: 0.5, outline: [9 * u, "#ffffff"] });
    ctx.restore();
    if (sub.trim()) {
      // One lyric line at a time: lower case, typewriter face, on black.
      const line = sub.trim().toLowerCase();
      const sz = fit(ctx, line, w * 0.86, Math.min(w, h) * 0.045, (s) => `600 ${s}px ${MONO}`);
      const tw = ctx.measureText(line).width;
      ctx.fillStyle = "#000000";
      ctx.fillRect(-tw / 2 - sz * 0.4, h * 0.3 - sz * 0.8, tw + sz * 0.8, sz * 1.6);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#ffffff";
      ctx.fillText(line, 0, h * 0.3);
    }
  },
  // A slow wash of changing colour over the picture (transparent).
  tint: ({ ctx, w, h, age }) => {
    const g = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
    for (let i = 0; i <= 3; i++) g.addColorStop(i / 3, `hsla(${(age * 90 + i * 80) % 360},90%,55%,${0.42 * clamp01(age / 0.3)})`);
    ctx.globalCompositeOperation = "color";
    ctx.fillStyle = g;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.globalCompositeOperation = "soft-light";
    ctx.fillRect(-w / 2, -h / 2, w, h);
  },
};

// A paper card with a request and two buttons that both mean yes (boxed, not whole-picture).
export const followAsk: FxPainter = ({ ctx, main, sub, w, h, u, age }: FxArgs) => {
  const [a, b] = sides(sub);
  const k = backOut(age / 0.35);
  ctx.rotate(-0.04 + Math.sin(age * 2) * 0.01);
  ctx.scale(k, k);
  ctx.shadowColor = "rgba(0,0,0,0.5)";
  ctx.shadowBlur = 30 * u;
  roundRect(ctx, -w / 2, -h / 2, w, h, h * 0.06);
  ctx.fillStyle = "#fbf7ee";
  ctx.fill();
  ctx.shadowBlur = 0;
  fit(ctx, main.toUpperCase(), w * 0.84, h * 0.2, (s) => `700 ${s}px ${SANS}`);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#3d4a44";
  ctx.fillText(main.toUpperCase(), 0, -h * 0.17);
  ctx.strokeStyle = "rgba(0,0,0,0.25)";
  ctx.lineWidth = 2 * u;
  ctx.beginPath();
  ctx.moveTo(-w / 2, h * 0.12);
  ctx.lineTo(w / 2, h * 0.12);
  ctx.moveTo(0, h * 0.12);
  ctx.lineTo(0, h / 2);
  ctx.stroke();
  // The buttons take turns being pressed.
  const turn = Math.floor(age * 2) % 2;
  [[a || "Accept", "#2aa876", -1], [b || "YES", "#e0245e", 1]].forEach(([text, colour, side], i) => {
    ctx.save();
    ctx.translate((side as number) * w * 0.25, h * 0.31);
    const s = age > 0.6 && turn === i ? 1.12 : 1;
    ctx.scale(s, s);
    fit(ctx, text as string, w * 0.4, h * 0.2, (z) => `800 ${z}px ${SANS}`);
    ctx.fillStyle = colour as string;
    ctx.fillText(text as string, 0, 0);
    ctx.restore();
  });
};
