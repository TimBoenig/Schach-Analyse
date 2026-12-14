// Off-board cards: scenes where the chessboard leaves the picture and one idea takes the whole screen. A video that is only a board
// feels like a lesson; a video that cuts to a big claim, a message thread, a checklist or a collapsing evaluation curve in its first
// second reads as a story, and the board returns as the proof. Painted over every look by the viral kit (paintViral), so preview and
// export match. Pure drawing from the timeline's Frame; the layout helpers at the bottom are tested.
//   - "stat":   one huge claim slams in (title), the line under it fades up (subtitle), a kicker above (label).
//   - "strike": the pain (title) is struck out by a red line, then the answer (subtitle) slams in large.
//   - "chat":   a message thread; the options are the bubbles. "> text" = from you (right, accent), anything else from the other side
//               (left, grey) after typing dots.
//   - "list":   a checklist; the options are the lines, each ticked off in turn. The title is the question or claim above.
//   - "search": a search bar types the title letter by letter, the options are the suggestions, the subtitle is the answer card.
//   - "split":  two columns, one "left | right" row per option (the label "Left|Right" names the columns): the pain against the answer.
//   - "ticker": the options flash one after the other, full screen, one word per hard cut: the pace of a trailer.
//   - "bars":   statistics as horizontal bars, one "Label | 62%" row per option that fill up in turn ("!" starts a row that is shown red).
//   - "ring":   one big figure counting up inside a ring (the label, e.g. "74%"), the title above and the subtitle below say what it is, the first option is a chip.
//   - "table":  a league table, one "Name | 1530" row per option; a row that starts with ">" is yours and climbs to its place.
//               All three show a small "example data" tag: they illustrate how the app presents a number, they are not real players.
//   - "pitch":  one continuous scene for the end of a video: a search bar types the address, a statistic panel builds up under it
//               (the label picks it: ring | bars | stat | table | chips | graph; the options fill it) and the subtitle pops in as the call.
//   - "graph":  an evaluation curve that drifts along level and collapses at a blunder; the label names the moment. The curve is
//               drawn from a fixed shape, it stands for "a game", it is not any real game's data.
import { backOut, clamp01, easeOut, fitLine, fitText, roundRect, SANS, tokens, type Token } from "./draw2d";
import { lang, t, tr } from "../../i18n";
import { EN } from "../../i18n/enAll";
import type { Scene, StudioProject } from "./model";
import type { Frame } from "./timeline";

/** Where a line of text may sit at height y (beside the apps' button column when it reaches down there). */
export type Lane = (y: number, h: number, share: number) => { cx: number; max: number };

const INK = "#f4f6fb";
const SOFT = "#aab3c8";
const BAD = "#ef5b4c";
const GOOD = "#34d3a1";
const BG_TOP = "#05070c";
const BG_BOT = "#0e1424";

// When things happen inside a card (seconds since it started). The card sounds (timeline.ts) use the same numbers, so every
// hit, pop and tick of the sound track lands on the picture.
export const CHAT_AT = (i: number): number => 0.15 + i * 0.8;
export const LIST_AT = (i: number): number => 0.3 + i * 0.5;
export const TICKER_AT = (i: number): number => 0.1 + i * 0.5;
export const SPLIT_AT = (i: number): number => 0.35 + i * 0.55;
export const BARS_AT = (i: number): number => 0.25 + i * 0.4;
export const BARS_FILL = 0.7;
export const RING_FROM = 0.2;
export const RING_RUN = 1.2;
export const TABLE_AT = (i: number): number => 0.2 + i * 0.14;
export const TABLE_CLIMB_AT = 1.0;
export const TABLE_CLIMB = 0.7;
export const SEARCH_START = 0.3;
export const SEARCH_CPS = 16;
export const STRIKE_LINE_AT = 0.4;
export const STRIKE_ANSWER_AT = 0.85;
/** The graph's curve runs for 1.5 s from 0.15 s; the blunder is where it has covered this share of the width. */
export const GRAPH_DROP = 0.68;
export const GRAPH_DROP_AT = 0.15 + 1.5 * GRAPH_DROP;
/** The pitch card (closing clip): typing speed, when the panel builds, when the call pops, and the whole length. */
export const PITCH_START = 0.2;
export const PITCH_CPS = 22;
export const PITCH_PANEL_AT = (chars: number): number => PITCH_START + chars / PITCH_CPS + 0.15;
export const PITCH_CALL_AT = (chars: number): number => PITCH_PANEL_AT(chars) + 1.25;
export const PITCH_SECONDS = 3.6;
export const PITCH_PANELS = ["ring", "bars", "stat", "table", "chips", "graph"] as const;
export type PitchPanel = (typeof PITCH_PANELS)[number];
/** Which panel a pitch scene shows, from its label (unknown = bars). */
export const pitchPanel = (label: string): PitchPanel => (PITCH_PANELS as readonly string[]).includes(label.trim().toLowerCase()) ? (label.trim().toLowerCase() as PitchPanel) : "bars";

/** Seconds the search bar needs to type `chars` letters, and where the answer shows. */
export const searchTyped = (chars: number): number => SEARCH_START + chars / SEARCH_CPS;

const rgb = (hex: string): string => {
  const n = parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
};

/** The message lines of a chat card: who says it and what. "> " (or "you: ") starts a line of yours; the first line is always yours. */
export function chatLines(options: string[]): { mine: boolean; text: string }[] {
  const clean = options.map((o) => o.trim()).filter(Boolean);
  return clean.map((o, i) => {
    const m = /^(?:>|you:)\s*(.*)$/i.exec(o);
    if (m) return { mine: true, text: m[1] };
    // Without any marker the thread alternates, starting with you.
    const marked = clean.some((c) => /^(?:>|you:)/i.test(c));
    return { mine: marked ? false : i % 2 === 0, text: o };
  });
}

/**
 * The evaluation curve of a game in the picture: x and y both 0..1 (y up = better for you). It drifts level, edges ahead, then falls
 * apart at `drop` (0..1 of the width). Fixed numbers: it is a picture of the idea, not data.
 */
export function evalCurve(drop = 0.68): [number, number][] {
  const out: [number, number][] = [];
  const n = 48;
  for (let i = 0; i <= n; i++) {
    const x = i / n;
    const wob = Math.sin(x * 19) * 0.035 + Math.sin(x * 7.3 + 1) * 0.045;
    const edge = 0.52 + 0.16 * clamp01(x / drop);
    const fall = x > drop ? Math.min(1, (x - drop) / 0.07) : 0;
    const y = edge + wob * (1 - fall) - 0.62 * easeOut(fall);
    out.push([x, Math.max(0.04, Math.min(0.96, y))]);
  }
  return out;
}

/**
 * Elements of a card that can be picked in the preview and moved by hand (Scene.shift). A pitch card has three, every other
 * card moves as one block. Boxes are fractions of the picture, recorded while painting so the editor can hit-test them.
 */
export interface CardPart {
  id: string;
  /** Scene the box belongs to. */
  scene: string;
  x: number;
  y: number;
  w: number;
  h: number;
}
export const PITCH_PARTS = ["bar", "panel", "call"] as const;
export const CARD_PART_LABEL: Record<string, () => string> = {
  bar: () => t("Suchleiste"),
  panel: () => t("Feld darunter"),
  call: () => t("Aufruf"),
  all: () => t("Karte"),
};
let cardParts: CardPart[] = [];
let selectedPart: string | null = null;
export const cardPartBoxes = (): readonly CardPart[] => cardParts;
export const resetCardParts = (): void => {
  cardParts = [];
};
/** The part with an outline in the editor (null = none, also during export). */
export const selectCardPart = (id: string | null): void => {
  selectedPart = id;
};

/** The part of scene `sceneId` under the point (fractions of the picture); the smallest box wins so a button on a panel can be picked. */
export function cardPartAt(parts: readonly CardPart[], sceneId: string, x: number, y: number, slack = 0.015): CardPart | null {
  let best: CardPart | null = null;
  for (const p of parts) {
    if (p.scene !== sceneId) continue;
    if (x < p.x - slack || x > p.x + p.w + slack || y < p.y - slack || y > p.y + p.h + slack) continue;
    if (!best || p.w * p.h < best.w * best.h) best = p;
  }
  return best;
}

/** The scene with part `id` offset by (dx, dy) more; an offset back at 0 is dropped again. */
export function shiftPart(sc: Scene, id: string, dx: number, dy: number): Scene {
  const [x0, y0] = sc.shift?.[id] ?? [0, 0];
  const r = (n: number) => Math.round(Math.max(-1, Math.min(1, n)) * 1000) / 1000;
  const next = { ...(sc.shift ?? {}) };
  const v: [number, number] = [r(x0 + dx), r(y0 + dy)];
  if (v[0] === 0 && v[1] === 0) delete next[id];
  else next[id] = v;
  const { shift: _old, ...rest } = sc;
  void _old;
  return Object.keys(next).length ? { ...rest, shift: next } : rest;
}

/** Paints `draw` moved by the scene's own offset of part `id`, and records its box for picking. */
function part(ctx: CanvasRenderingContext2D, scene: Scene, id: string, box: [number, number, number, number], draw: () => void): void {
  const { width: W, height: H } = ctx.canvas;
  const [sx, sy] = scene.shift?.[id] ?? [0, 0];
  cardParts = cardParts.filter((p) => !(p.id === id && p.scene === scene.id));
  cardParts.push({ id, scene: scene.id, x: box[0] / W + sx, y: box[1] / H + sy, w: box[2] / W, h: box[3] / H });
  ctx.save();
  ctx.translate(sx * W, sy * H);
  draw();
  if (selectedPart === id) {
    const u = Math.min(W, H) / 1080;
    ctx.globalAlpha = 1;
    ctx.setLineDash([14 * u, 10 * u]);
    ctx.lineWidth = 4 * u;
    ctx.strokeStyle = "#ffffff";
    ctx.strokeRect(box[0] - 10 * u, box[1] - 10 * u, box[2] + 20 * u, box[3] + 20 * u);
  }
  ctx.restore();
}

/** Paints the card of `frame` when it is an off-board one. */
export function drawOffBoard(ctx: CanvasRenderingContext2D, frame: Frame, project: StudioProject, lane: Lane): void {
  const { width: W, height: H } = ctx.canvas;
  const u = Math.min(W, H) / 1080;
  const accent = project.style.accent;
  const kind = frame.card.kind;
  const age = frame.card.age;
  const k = project.style.textScale;
  ctx.save();
  ctx.globalAlpha = frame.card.alpha;
  background(ctx, W, H, u, accent, age);
  ctx.textBaseline = "alphabetic";
  const label = frame.label.trim();
  const title = frame.title.text.trim();
  const sub = frame.text.text.replace(/\|/g, " ").trim();
  if (kind === "pitch") pitch(ctx, title, label, frame.scene.options, frame.text.text.trim(), W, H, u, k, accent, age, lane, cardLang(project, frame.scene), frame.scene);
  else {
    part(ctx, frame.scene, "all", [W * 0.06, H * 0.14, W * 0.88, H * 0.72], () => {
      if (label && kind !== "graph" && kind !== "split" && kind !== "ring") kicker(ctx, label, lane, H * 0.24, accent, u, age);
      else if (kind === "stat") stat(ctx, title, sub, W, H, u, k, accent, age, lane);
      else if (kind === "strike") strike(ctx, title, sub, W, H, u, k, accent, age, lane);
      else if (kind === "chat") chat(ctx, title, frame.scene.options, H, u, k, accent, age, lane);
      else if (kind === "list") list(ctx, title, frame.scene.options, H, u, k, accent, age, lane);
      else if (kind === "search") search(ctx, title, frame.scene.options, sub, H, u, k, accent, age, lane);
      else if (kind === "split") split(ctx, title, label, frame.scene.options, H, u, k, accent, age, lane);
      else if (kind === "ticker") ticker(ctx, title, frame.scene.options, H, u, k, accent, age, lane);
      else if (kind === "graph") graph(ctx, title, label, sub, H, u, k, accent, age, lane);
      else if (kind === "bars") bars(ctx, title, frame.scene.options, H, u, k, accent, age, lane);
      else if (kind === "ring") ring(ctx, title, label, sub, frame.scene.options, H, u, k, accent, age, lane);
      else if (kind === "table") table(ctx, title, frame.scene.options, H, u, k, accent, age, lane);
      if (kind === "bars" || kind === "ring" || kind === "table") exampleTag(ctx, cardLang(project, frame.scene), H, u, age, lane);
    });
  }
  ctx.restore();
}

function background(ctx: CanvasRenderingContext2D, W: number, H: number, u: number, accent: string, age: number): void {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, BG_TOP);
  g.addColorStop(1, BG_BOT);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // A slow glow that breathes behind the content, and a faint grid sliding past: the picture is never dead.
  const pulse = 0.8 + 0.2 * Math.sin(age * 2.4);
  const r = Math.max(W, H) * 0.62 * pulse;
  const glow = ctx.createRadialGradient(W / 2, H * 0.46, 0, W / 2, H * 0.46, r);
  glow.addColorStop(0, `rgba(${rgb(accent)},0.28)`);
  glow.addColorStop(1, `rgba(${rgb(accent)},0)`);
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "rgba(255,255,255,0.045)";
  ctx.lineWidth = 2 * u;
  const step = 90 * u;
  const off = (age * 22 * u) % step;
  ctx.beginPath();
  for (let x = -off; x < W; x += step) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
  }
  for (let y = -off; y < H; y += step) {
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
  }
  ctx.stroke();
}

/** Draws fitted tokens centred on cx, *starred* words in `accent`. Returns the y below the last line. */
function drawLines(ctx: CanvasRenderingContext2D, lines: Token[][], cx: number, y: number, size: number, weight: number, colour: string, accent: string, lineH = 1.08): number {
  ctx.font = `${weight} ${size}px ${SANS}`;
  ctx.textAlign = "left";
  const space = ctx.measureText(" ").width;
  lines.forEach((line, i) => {
    const widths = line.map((tk) => ctx.measureText(tk.word).width);
    const total = widths.reduce((a, w, j) => a + w + (j && !line[j].glue ? space : 0), 0);
    let x = cx - total / 2;
    line.forEach((tk, j) => {
      if (j && !tk.glue) x += space;
      ctx.fillStyle = tk.emph ? accent : colour;
      ctx.fillText(tk.word, x, y + i * size * lineH);
      x += widths[j];
    });
  });
  return y + lines.length * size * lineH;
}

/** A block of text fitted into the lane at about height y; returns what is needed to place things under it. */
function block(ctx: CanvasRenderingContext2D, text: string, lane: Lane, y: number, maxLines: number, size: number, weight: number, share = 0.86) {
  const l = lane(y, size, share);
  const fit = fitText(ctx, tokens(text), l.max, maxLines, size, (sz) => `${weight} ${sz}px ${SANS}`);
  return { ...fit, cx: l.cx, height: fit.lines.length * fit.size * 1.08 };
}

function kicker(ctx: CanvasRenderingContext2D, text: string, lane: Lane, y: number, accent: string, u: number, age: number): void {
  const l = lane(y, 40 * u, 0.8);
  ctx.save();
  ctx.globalAlpha *= clamp01(age / 0.25);
  ctx.font = `800 ${34 * u}px ${SANS}`;
  ctx.textAlign = "center";
  const s = text.toUpperCase().replace(/[*~]/g, "");
  // Letter-spaced capitals, drawn with the browser's own spacing where it has it.
  (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${6 * u}px`;
  ctx.fillStyle = accent;
  ctx.fillText(s, l.cx, y, l.max);
  ctx.restore();
}

function stat(ctx: CanvasRenderingContext2D, title: string, sub: string, W: number, H: number, u: number, k: number, accent: string, age: number, lane: Lane): void {
  const portrait = H / W > 1.2;
  const y = H * (portrait ? 0.4 : 0.44);
  const b = block(ctx, title, lane, y, 3, (portrait ? 190 : 150) * u * k, 900);
  const s = 1 + 0.45 * (1 - backOut(age / 0.26));
  ctx.save();
  ctx.translate(b.cx, y);
  ctx.scale(s, s);
  ctx.translate(-b.cx, -y);
  ctx.globalAlpha *= clamp01(age / 0.08);
  ctx.shadowColor = `rgba(${rgb(accent)},0.55)`;
  ctx.shadowBlur = 50 * u;
  const bottom = drawLines(ctx, b.lines, b.cx, y, b.size, 900, INK, accent);
  ctx.restore();
  // The bar under the claim draws itself out.
  const bw = Math.min(W * 0.4, 420 * u) * easeOut((age - 0.25) / 0.35);
  ctx.fillStyle = accent;
  roundRect(ctx, b.cx - bw / 2, bottom - b.size * 0.62, bw, 10 * u, 5 * u);
  ctx.fill();
  if (sub) {
    const sb = block(ctx, sub, lane, bottom + 40 * u, 3, 54 * u * k, 700, 0.8);
    ctx.save();
    ctx.globalAlpha *= clamp01((age - 0.4) / 0.3);
    ctx.translate(0, 18 * u * (1 - easeOut((age - 0.4) / 0.3)));
    drawLines(ctx, sb.lines, sb.cx, bottom + 40 * u + sb.size, sb.size, 700, SOFT, accent, 1.2);
    ctx.restore();
  }
}

function strike(ctx: CanvasRenderingContext2D, title: string, sub: string, W: number, H: number, u: number, k: number, accent: string, age: number, lane: Lane): void {
  const portrait = H / W > 1.2;
  const y = H * 0.4;
  const b = block(ctx, title, lane, y, 2, (portrait ? 128 : 104) * u * k, 800);
  // After the strike the pain steps back and the answer takes the middle.
  const back = easeOut((age - STRIKE_ANSWER_AT - 0.1) / 0.3);
  ctx.save();
  ctx.translate(0, -H * 0.1 * back);
  ctx.globalAlpha *= 1 - 0.55 * back;
  ctx.shadowBlur = 0;
  drawLines(ctx, b.lines, b.cx, y, b.size, 800, SOFT, accent);
  // The red line cuts through every line of the pain, left to right.
  const run = easeOut((age - STRIKE_LINE_AT) / 0.35);
  ctx.font = `800 ${b.size}px ${SANS}`;
  ctx.strokeStyle = BAD;
  ctx.lineCap = "round";
  ctx.lineWidth = Math.max(8 * u, b.size * 0.09);
  ctx.shadowColor = `rgba(${rgb(BAD)},0.8)`;
  ctx.shadowBlur = 24 * u;
  b.lines.forEach((line, i) => {
    const w = ctx.measureText(line.map((tk) => tk.word).join(" ")).width;
    const ly = y + i * b.size * 1.08 - b.size * 0.3;
    ctx.beginPath();
    ctx.moveTo(b.cx - w / 2 - 20 * u, ly + 6 * u);
    ctx.lineTo(b.cx - w / 2 - 20 * u + (w + 40 * u) * run, ly - 6 * u);
    ctx.stroke();
  });
  ctx.restore();
  if (sub && age > STRIKE_ANSWER_AT) {
    const a2 = age - STRIKE_ANSWER_AT;
    const sb = block(ctx, sub, lane, H * 0.5, 2, (portrait ? 150 : 120) * u * k, 900, 0.88);
    const s = 1 + 0.5 * (1 - backOut(a2 / 0.26));
    const sy = H * 0.52;
    ctx.save();
    ctx.translate(sb.cx, sy);
    ctx.scale(s, s);
    ctx.translate(-sb.cx, -sy);
    ctx.globalAlpha *= clamp01(a2 / 0.08);
    ctx.shadowColor = `rgba(${rgb(GOOD)},0.5)`;
    ctx.shadowBlur = 44 * u;
    drawLines(ctx, sb.lines, sb.cx, sy, sb.size, 900, GOOD, accent);
    ctx.restore();
  }
}

function chat(ctx: CanvasRenderingContext2D, title: string, options: string[], H: number, u: number, k: number, accent: string, age: number, lane: Lane): void {
  const msgs = chatLines(options);
  const top = H * 0.24;
  if (title) {
    const b = block(ctx, title, lane, top, 2, 58 * u * k, 800, 0.84);
    drawLines(ctx, b.lines, b.cx, top, b.size, 800, SOFT, accent);
  }
  const first = lane(H * 0.4, 0, 0.9);
  const maxW = first.max * 0.86;
  const size = 50 * u * k;
  const pad = 30 * u;
  let y = H * 0.34;
  msgs.forEach((m, i) => {
    const t = age - CHAT_AT(i);
    if (t < -0.55) return;
    const l = lane(y, size * 2, 0.9);
    const fit = fitText(ctx, tokens(m.text), maxW - pad * 2, 3, size, (sz) => `700 ${sz}px ${SANS}`);
    ctx.font = `700 ${fit.size}px ${SANS}`;
    const widest = Math.max(...fit.lines.map((line) => ctx.measureText(line.map((tk) => tk.word).join(" ")).width));
    const bw = widest + pad * 2;
    const bh = fit.lines.length * fit.size * 1.18 + pad * 1.2;
    const x = m.mine ? l.cx + l.max * 0.43 - bw : l.cx - l.max * 0.43;
    // The other side types for half a second first: three dots, then the message.
    const typing = !m.mine && t < 0 && t > -0.55;
    ctx.save();
    if (typing) {
      const dw = 170 * u;
      ctx.fillStyle = "#1c2438";
      roundRect(ctx, x, y, dw, 84 * u, 42 * u);
      ctx.fill();
      for (let d = 0; d < 3; d++) {
        const bob = Math.sin(age * 9 - d * 0.9) * 7 * u;
        ctx.fillStyle = SOFT;
        ctx.beginPath();
        ctx.arc(x + dw * 0.28 + d * dw * 0.22, y + 42 * u + bob, 9 * u, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }
    if (t < 0) {
      ctx.restore();
      return;
    }
    const pop = backOut(t / 0.22);
    ctx.globalAlpha *= clamp01(t / 0.1);
    ctx.translate(m.mine ? x + bw : x, y + bh);
    ctx.scale(0.7 + 0.3 * pop, 0.7 + 0.3 * pop);
    ctx.translate(m.mine ? -(x + bw) : -x, -(y + bh));
    ctx.fillStyle = m.mine ? accent : "#1c2438";
    roundRect(ctx, x, y, bw, bh, 34 * u);
    ctx.fill();
    drawLines(ctx, fit.lines, x + bw / 2, y + pad * 0.6 + fit.size * 0.92, fit.size, 700, m.mine ? "#06080d" : INK, m.mine ? "#06080d" : accent, 1.18);
    ctx.restore();
    y += bh + 26 * u;
  });
}

function list(ctx: CanvasRenderingContext2D, title: string, options: string[], H: number, u: number, k: number, accent: string, age: number, lane: Lane): void {
  const items = options.map((o) => o.trim()).filter(Boolean);
  const top = H * 0.28;
  let y = top;
  if (title) {
    const b = block(ctx, title, lane, top, 2, 92 * u * k, 900, 0.86);
    ctx.save();
    ctx.globalAlpha *= clamp01(age / 0.12);
    y = drawLines(ctx, b.lines, b.cx, top, b.size, 900, INK, accent) + 60 * u;
    ctx.restore();
  }
  const size = 62 * u * k;
  items.forEach((it, i) => {
    const t = age - LIST_AT(i);
    const l = lane(y, size * 2, 0.88);
    const fit = fitText(ctx, tokens(it), l.max - size * 1.8, 2, size, (sz) => `800 ${sz}px ${SANS}`);
    const rowH = Math.max(size * 1.5, fit.lines.length * fit.size * 1.12 + 10 * u);
    if (t > 0) {
      const slide = 1 - easeOut(t / 0.25);
      ctx.save();
      ctx.globalAlpha *= clamp01(t / 0.15);
      ctx.translate(-80 * u * slide, 0);
      const bx = l.cx - l.max * 0.44;
      const r = size * 0.62;
      // The tick box fills in and its tick draws itself.
      ctx.fillStyle = GOOD;
      ctx.beginPath();
      ctx.arc(bx + r, y + rowH / 2 - 6 * u, r * backOut(t / 0.22), 0, Math.PI * 2);
      ctx.fill();
      const tk = easeOut((t - 0.12) / 0.2);
      ctx.strokeStyle = "#04120d";
      ctx.lineWidth = r * 0.28;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      const cy = y + rowH / 2 - 6 * u;
      ctx.moveTo(bx + r * 0.5, cy);
      ctx.lineTo(bx + r * (0.5 + 0.35 * Math.min(1, tk * 2)), cy + r * 0.35 * Math.min(1, tk * 2));
      if (tk > 0.5) ctx.lineTo(bx + r * (0.85 + 0.6 * (tk - 0.5) * 2), cy + r * 0.35 - r * 0.8 * (tk - 0.5) * 2);
      ctx.stroke();
      drawLines(ctx, fit.lines, bx + r * 2 + 28 * u + (l.max * 0.88 - size * 1.8) / 2, y + rowH / 2 - 6 * u + fit.size * 0.34 - ((fit.lines.length - 1) * fit.size * 1.08) / 2, fit.size, 800, INK, accent);
      ctx.restore();
    }
    y += rowH + 30 * u;
  });
}

function graph(ctx: CanvasRenderingContext2D, title: string, label: string, sub: string, H: number, u: number, k: number, accent: string, age: number, lane: Lane): void {
  if (title) {
    const b = block(ctx, title, lane, H * 0.2, 2, 80 * u * k, 900, 0.86);
    drawLines(ctx, b.lines, b.cx, H * 0.2, b.size, 900, INK, accent);
  }
  const l = lane(H * 0.5, 0, 0.9);
  const gw = l.max * 0.96;
  const gh = Math.min(H * 0.34, gw * 0.9);
  const x0 = l.cx - gw / 2;
  const y0 = H * 0.36;
  const DROP = GRAPH_DROP;
  const curve = evalCurve(DROP);
  const run = clamp01((age - 0.15) / 1.5);
  const px = (p: [number, number]): [number, number] => [x0 + p[0] * gw, y0 + (1 - p[1]) * gh];
  // The frame of the graph and its middle line: level.
  ctx.strokeStyle = "rgba(255,255,255,0.14)";
  ctx.lineWidth = 3 * u;
  roundRect(ctx, x0 - 20 * u, y0 - 20 * u, gw + 40 * u, gh + 40 * u, 28 * u);
  ctx.stroke();
  ctx.setLineDash([14 * u, 14 * u]);
  ctx.beginPath();
  ctx.moveTo(x0, y0 + gh * 0.5);
  ctx.lineTo(x0 + gw, y0 + gh * 0.5);
  ctx.stroke();
  ctx.setLineDash([]);
  // The curve, drawn up to `run`; the part after the drop in red.
  const upto = curve.filter((p) => p[0] <= run);
  if (upto.length > 1) {
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = 9 * u;
    const calm = upto.filter((p) => p[0] <= DROP);
    // The fall starts from the last calm point so the two colours join without a gap.
    const fall = upto.slice(Math.max(0, calm.length - 1));
    for (const [part, red] of [[calm, false], [upto.length > calm.length ? fall : [], true]] as const) {
      if (part.length < 2) continue;
      ctx.strokeStyle = red ? BAD : accent;
      ctx.shadowColor = red ? `rgba(${rgb(BAD)},0.9)` : `rgba(${rgb(accent)},0.7)`;
      ctx.shadowBlur = 22 * u;
      ctx.beginPath();
      part.forEach((p, i) => {
        const [x, y] = px(p);
        if (i) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      });
      ctx.stroke();
    }
    ctx.shadowBlur = 0;
    const end = px(upto[upto.length - 1]);
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(end[0], end[1], 12 * u, 0, Math.PI * 2);
    ctx.fill();
  }
  // The blunder marker: a ring pulses where the curve falls, and the label stamps in under the graph.
  if (run >= DROP) {
    const at = px(curve.find((p) => p[0] >= DROP) ?? curve[curve.length - 1]);
    const t = (run - DROP) / (1 - DROP);
    const ring = (age * 1.6) % 1;
    ctx.strokeStyle = `rgba(${rgb(BAD)},${1 - ring})`;
    ctx.lineWidth = 6 * u;
    ctx.beginPath();
    ctx.arc(at[0], at[1], (26 + ring * 70) * u, 0, Math.PI * 2);
    ctx.stroke();
    if (label || sub) {
      const text = (label || sub).toUpperCase().replace(/[*~]/g, "");
      const s = backOut(t * 2.2);
      const ly = y0 + gh + 130 * u;
      ctx.save();
      ctx.translate(l.cx, ly);
      ctx.rotate(-0.04);
      ctx.scale(s, s);
      ctx.font = `900 ${112 * u * k}px ${SANS}`;
      ctx.textAlign = "center";
      ctx.lineWidth = 12 * u;
      ctx.strokeStyle = "#1a0305";
      ctx.lineJoin = "round";
      ctx.strokeText(text, 0, 0, l.max);
      ctx.fillStyle = BAD;
      ctx.fillText(text, 0, 0, l.max);
      ctx.restore();
    }
  }
}

/** The rows of a split card: "left | right", a missing side stays empty. */
export function splitRows(options: string[]): { left: string; right: string }[] {
  return options
    .map((o) => o.trim())
    .filter(Boolean)
    .map((o) => {
      const [left, ...rest] = o.split("|");
      return { left: left.trim(), right: rest.join("|").trim() };
    });
}

/** The words of a ticker card, and the colour each flashes in (the accent, white and the two signal colours in turn). */
export function tickerWords(options: string[]): string[] {
  return options.map((o) => o.trim()).filter(Boolean);
}

export interface StatRow {
  label: string;
  /** What is printed at the end of the row ("62%", "1530"). */
  text: string;
  /** 0..1 against the largest value of the card. */
  share: number;
  value: number;
  /** "!" in front (bars: shown red). */
  bad: boolean;
  /** ">" in front (table: your row). */
  you: boolean;
}

/** The rows of a bars or table card: "Label | value"; the number in the value sets the length, the text is printed as written. */
export function statRows(options: string[]): StatRow[] {
  const rows = options
    .map((o) => o.trim())
    .filter(Boolean)
    .map((o) => {
      const you = o.startsWith(">");
      const bad = o.startsWith("!");
      const body = you || bad ? o.slice(1).trim() : o;
      const [label, ...rest] = body.split("|");
      const text = rest.join("|").trim();
      const num = /-?\d+(?:[.,]\d+)?/.exec(text);
      return { label: label.trim(), text, value: num ? parseFloat(num[0].replace(",", ".")) : 0, bad, you, share: 0 };
    });
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.value)));
  return rows.map((r) => ({ ...r, share: clamp01(Math.abs(r.value) / max) }));
}

/** The figure of a ring card: "74%" counts up from 0 to 74 and keeps its "%"; a title without a number stays as it is. */
export function ringFigure(title: string): { value: number; prefix: string; suffix: string } | null {
  const m = /^(\D*?)(\d+(?:[.,]\d+)?)(.*)$/.exec(title.replace(/[*~]/g, "").trim());
  if (!m) return null;
  return { prefix: m[1], value: parseFloat(m[2].replace(",", ".")), suffix: m[3] };
}

/** The slot (fractional while moving) each row of a table card is drawn at: your row starts in last place and climbs to its own. */
export function tableSlots(rows: StatRow[], age: number): number[] {
  const youAt = rows.findIndex((r) => r.you);
  const climb = easeOut((age - TABLE_CLIMB_AT) / TABLE_CLIMB);
  return rows.map((_, i) => {
    if (youAt < 0 || youAt === rows.length - 1) return i;
    // You start in last place; everyone you pass moves down one slot.
    if (i === youAt) return youAt + (rows.length - 1 - youAt) * (1 - climb);
    if (i > youAt) return i - (1 - climb);
    return i;
  });
}

/** How long a card needs to show all it has (the editor and the promo templates use it to size a scene). */
export function cardSeconds(kind: string, options: string[], title = ""): number {
  const n = options.filter((o) => o.trim()).length;
  if (kind === "chat") return CHAT_AT(Math.max(0, n - 1)) + 1.2;
  if (kind === "list") return LIST_AT(Math.max(0, n - 1)) + 1;
  if (kind === "ticker") return TICKER_AT(n) + 0.3;
  if (kind === "split") return SPLIT_AT(Math.max(0, n - 1)) + 1;
  if (kind === "search") return searchTyped(title.length) + 1.4;
  if (kind === "pitch") return PITCH_SECONDS;
  if (kind === "graph") return GRAPH_DROP_AT + 1.2;
  if (kind === "bars") return BARS_AT(Math.max(0, n - 1)) + BARS_FILL + 0.9;
  if (kind === "ring") return RING_FROM + RING_RUN + 1;
  if (kind === "table") return TABLE_CLIMB_AT + TABLE_CLIMB + 0.9;
  if (kind === "strike") return STRIKE_ANSWER_AT + 1;
  return 1.6;
}

function search(ctx: CanvasRenderingContext2D, title: string, options: string[], sub: string, H: number, u: number, k: number, accent: string, age: number, lane: Lane): void {
  const y = H * 0.3;
  const l = lane(y, 120 * u, 0.9);
  const bw = l.max * 0.94;
  const bh = 120 * u;
  const x = l.cx - bw / 2;
  // The bar: a pill with a magnifier, the typed text and a blinking caret.
  const pop = backOut(age / 0.25);
  ctx.save();
  ctx.translate(l.cx, y + bh / 2);
  ctx.scale(0.85 + 0.15 * pop, 0.85 + 0.15 * pop);
  ctx.translate(-l.cx, -(y + bh / 2));
  ctx.globalAlpha *= clamp01(age / 0.12);
  ctx.fillStyle = "#f4f6fb";
  ctx.shadowColor = `rgba(${rgb(accent)},0.45)`;
  ctx.shadowBlur = 40 * u;
  roundRect(ctx, x, y, bw, bh, bh / 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  const mx = x + 58 * u;
  const my = y + bh / 2 - 4 * u;
  ctx.strokeStyle = "#6b7488";
  ctx.lineWidth = 7 * u;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(mx, my, 20 * u, 0, Math.PI * 2);
  ctx.moveTo(mx + 14 * u, my + 14 * u);
  ctx.lineTo(mx + 30 * u, my + 30 * u);
  ctx.stroke();
  const text = title.replace(/[*~]/g, "");
  const shown = text.slice(0, Math.max(0, Math.floor((age - SEARCH_START) * SEARCH_CPS)));
  const size = Math.min(54 * u * k, ((bw - 170 * u) / Math.max(8, text.length)) * 1.9);
  ctx.font = `700 ${size}px ${SANS}`;
  ctx.textAlign = "left";
  ctx.fillStyle = "#10131c";
  ctx.fillText(shown, x + 110 * u, y + bh / 2 + size * 0.34);
  const done = shown.length >= text.length;
  if (!done || Math.floor(age * 2.4) % 2 === 0) {
    const cx = x + 110 * u + ctx.measureText(shown).width + 4 * u;
    ctx.fillStyle = accent;
    ctx.fillRect(cx, y + bh / 2 - size * 0.6, 4 * u, size * 1.2);
  }
  ctx.restore();
  const typedAt = searchTyped(text.length);
  // The suggestions drop out under the bar as typing ends, one after the other.
  const items = options.map((o) => o.trim()).filter(Boolean);
  let by = y + bh + 30 * u;
  items.forEach((it, i) => {
    const t = age - (typedAt - 0.4 + i * 0.18);
    if (t <= 0) return;
    ctx.save();
    ctx.globalAlpha *= clamp01(t / 0.15);
    ctx.translate(0, -14 * u * (1 - easeOut(t / 0.2)));
    ctx.fillStyle = "rgba(255,255,255,0.1)";
    roundRect(ctx, x + 20 * u, by, bw - 40 * u, 84 * u, 22 * u);
    ctx.fill();
    ctx.font = `600 ${40 * u * k}px ${SANS}`;
    ctx.fillStyle = SOFT;
    ctx.textAlign = "left";
    ctx.fillText(it.replace(/[*~]/g, ""), x + 56 * u, by + 56 * u, bw - 110 * u);
    ctx.restore();
    by += 98 * u;
  });
  // The answer card slams in under the suggestions.
  if (sub) {
    const t = age - (typedAt + 0.5 + items.length * 0.18);
    if (t > 0) {
      const b = block(ctx, sub, lane, by + 70 * u, 3, 96 * u * k, 900, 0.9);
      const s = 1 + 0.4 * (1 - backOut(t / 0.26));
      const cy = by + 90 * u;
      ctx.save();
      ctx.translate(b.cx, cy);
      ctx.scale(s, s);
      ctx.translate(-b.cx, -cy);
      ctx.globalAlpha *= clamp01(t / 0.08);
      ctx.shadowColor = `rgba(${rgb(GOOD)},0.5)`;
      ctx.shadowBlur = 40 * u;
      drawLines(ctx, b.lines, b.cx, cy + b.size * 0.8, b.size, 900, GOOD, accent);
      ctx.restore();
    }
  }
}

function split(ctx: CanvasRenderingContext2D, title: string, label: string, options: string[], H: number, u: number, k: number, accent: string, age: number, lane: Lane): void {
  const rows = splitRows(options);
  const [headL, headR] = label.split("|").map((x) => x.trim().toUpperCase());
  let y = H * 0.22;
  if (title) {
    const b = block(ctx, title, lane, y, 2, 76 * u * k, 900, 0.86);
    ctx.save();
    ctx.globalAlpha *= clamp01(age / 0.12);
    y = drawLines(ctx, b.lines, b.cx, y, b.size, 900, INK, accent) + 50 * u;
    ctx.restore();
  }
  const l = lane(y, 120 * u, 0.94);
  const w = l.max;
  const colW = w / 2 - 14 * u;
  const lx = l.cx - w / 2;
  const rx = l.cx + 14 * u;
  const head = (text: string | undefined, x: number, colour: string) => {
    if (!text) return;
    ctx.save();
    ctx.globalAlpha *= clamp01(age / 0.2);
    ctx.font = `900 ${36 * u * k}px ${SANS}`;
    ctx.textAlign = "center";
    ctx.fillStyle = colour;
    (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${5 * u}px`;
    ctx.fillText(text, x + colW / 2, y, colW);
    ctx.restore();
  };
  head(headL, lx, BAD);
  head(headR, rx, GOOD);
  y += 30 * u;
  const rowH = 130 * u;
  rows.forEach((r, i) => {
    const t = age - SPLIT_AT(i);
    if (t <= 0) return;
    const slide = 1 - easeOut(t / 0.22);
    for (const [side, x, text, colour] of [
      ["l", lx, r.left, BAD],
      ["r", rx, r.right, GOOD],
    ] as const) {
      if (!text) continue;
      ctx.save();
      ctx.globalAlpha *= clamp01(t / 0.12);
      ctx.translate((side === "l" ? -1 : 1) * 70 * u * slide, 0);
      ctx.fillStyle = `rgba(${rgb(colour)},0.14)`;
      roundRect(ctx, x, y + i * (rowH + 16 * u), colW, rowH, 24 * u);
      ctx.fill();
      ctx.strokeStyle = `rgba(${rgb(colour)},0.7)`;
      ctx.lineWidth = 3 * u;
      ctx.stroke();
      const fit = fitText(ctx, tokens(text), colW - 40 * u, 2, 44 * u * k, (sz) => `800 ${sz}px ${SANS}`);
      drawLines(ctx, fit.lines, x + colW / 2, y + i * (rowH + 16 * u) + rowH / 2 + fit.size * 0.34 - ((fit.lines.length - 1) * fit.size * 1.08) / 2, fit.size, 800, INK, accent);
      ctx.restore();
    }
  });
}

function ticker(ctx: CanvasRenderingContext2D, title: string, options: string[], H: number, u: number, k: number, accent: string, age: number, lane: Lane): void {
  const words = tickerWords(options);
  if (!words.length) return;
  const colours = [accent, INK, GOOD, BAD];
  const i = Math.max(0, Math.min(words.length - 1, Math.floor((age - TICKER_AT(0)) / (TICKER_AT(1) - TICKER_AT(0)))));
  const t = age - TICKER_AT(i);
  const y = H * 0.46;
  const b = block(ctx, words[i], lane, y, 2, 230 * u * k, 900, 0.9);
  // Each word is slammed in from too big and settles; a hard cut to the next one.
  const s = 1 + 0.5 * (1 - backOut(t / 0.16));
  ctx.save();
  ctx.translate(b.cx, y);
  ctx.scale(s, s);
  ctx.translate(-b.cx, -y);
  ctx.globalAlpha *= clamp01(t / 0.04);
  ctx.shadowColor = `rgba(${rgb(colours[i % colours.length])},0.6)`;
  ctx.shadowBlur = 60 * u;
  drawLines(ctx, b.lines, b.cx, y, b.size, 900, colours[i % colours.length], accent);
  ctx.restore();
  if (title) {
    const l = lane(H * 0.22, 40 * u, 0.8);
    ctx.font = `800 ${34 * u}px ${SANS}`;
    ctx.textAlign = "center";
    ctx.fillStyle = SOFT;
    ctx.fillText(title.replace(/[*~]/g, "").toUpperCase(), l.cx, H * 0.22, l.max);
  }
  // A row of dots under the word counts through the list.
  const dotY = H * 0.74;
  const gap = 36 * u;
  words.forEach((_, d) => {
    ctx.fillStyle = d <= i ? accent : "rgba(255,255,255,0.2)";
    ctx.beginPath();
    ctx.arc(lane(dotY, 0, 1).cx + (d - (words.length - 1) / 2) * gap, dotY, 8 * u, 0, Math.PI * 2);
    ctx.fill();
  });
}

/** Closing clips and pitch cards are always English; other cards follow the project (or page) language. */
function cardLang(project: { lang?: string }, scene: { card?: string; endClip?: boolean }): "de" | "en" {
  if (scene.endClip || scene.card === "pitch") return "en";
  return (project.lang ?? lang()) as "de" | "en";
}

/** A small tag on the statistic cards: the numbers on them show how the app presents a figure, they are not anyone's real result. */
function exampleTag(ctx: CanvasRenderingContext2D, l: "de" | "en", H: number, u: number, age: number, lane: Lane): void {
  const y = H * 0.9;
  const at = lane(y, 40 * u, 0.7);
  ctx.save();
  ctx.globalAlpha *= clamp01((age - 0.4) / 0.3) * 0.7;
  ctx.font = `700 ${28 * u}px ${SANS}`;
  ctx.textAlign = "center";
  ctx.fillStyle = SOFT;
  ctx.fillText((l === "en" ? EN[tr("de", "Beispieldaten")] : tr("de", "Beispieldaten")).toUpperCase(), at.cx, y, at.max);
  ctx.restore();
}

function heading(ctx: CanvasRenderingContext2D, title: string, y: number, u: number, k: number, accent: string, age: number, lane: Lane): number {
  if (!title) return y;
  const b = block(ctx, title, lane, y, 2, 80 * u * k, 900, 0.86);
  ctx.save();
  ctx.globalAlpha *= clamp01(age / 0.12);
  const bottom = drawLines(ctx, b.lines, b.cx, y, b.size, 900, INK, accent);
  ctx.restore();
  return bottom;
}

function bars(ctx: CanvasRenderingContext2D, title: string, options: string[], H: number, u: number, k: number, accent: string, age: number, lane: Lane): void {
  const rows = statRows(options);
  let y = heading(ctx, title, H * 0.2, u, k, accent, age, lane) + 70 * u;
  const size = 46 * u * k;
  const step = Math.min(190 * u, (H * 0.84 - y) / Math.max(1, rows.length));
  rows.forEach((r, i) => {
    const t = age - BARS_AT(i);
    const l = lane(y, size * 2, 0.9);
    const w = l.max * 0.92;
    const x = l.cx - w / 2;
    if (t > 0) {
      const colour = r.bad ? BAD : accent;
      ctx.save();
      ctx.globalAlpha *= clamp01(t / 0.15);
      ctx.textAlign = "left";
      ctx.font = `800 ${size}px ${SANS}`;
      ctx.fillStyle = INK;
      ctx.fillText(r.label, x, y + size, w * 0.7);
      const fill = easeOut(t / BARS_FILL);
      ctx.textAlign = "right";
      ctx.fillStyle = colour;
      ctx.fillText(r.text.replace(/[\d.,]+/, (n) => String(Math.round(parseFloat(n.replace(",", ".")) * fill * 10) / 10)), x + w, y + size, w * 0.3);
      const by = y + size + 22 * u;
      const bh = 34 * u;
      ctx.fillStyle = "rgba(255,255,255,0.1)";
      roundRect(ctx, x, by, w, bh, bh / 2);
      ctx.fill();
      ctx.fillStyle = colour;
      ctx.shadowColor = `rgba(${rgb(colour)},0.6)`;
      ctx.shadowBlur = 24 * u;
      roundRect(ctx, x, by, Math.max(bh, w * r.share * fill), bh, bh / 2);
      ctx.fill();
      ctx.restore();
    }
    y += step;
  });
}

function ring(ctx: CanvasRenderingContext2D, title: string, figure: string, sub: string, options: string[], H: number, u: number, k: number, accent: string, age: number, lane: Lane): void {
  heading(ctx, title, H * 0.17, u, k, accent, age, lane);
  const l = lane(H * 0.46, 0, 0.9);
  const R = Math.min(l.max * 0.34, H * 0.15);
  const cy = H * 0.44;
  const fig = ringFigure(figure);
  const run = easeOut((age - RING_FROM) / RING_RUN);
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineWidth = 46 * u;
  ctx.strokeStyle = "rgba(255,255,255,0.1)";
  ctx.beginPath();
  ctx.arc(l.cx, cy, R, 0, Math.PI * 2);
  ctx.stroke();
  const share = fig ? clamp01(fig.value / 100) : 1;
  ctx.strokeStyle = accent;
  ctx.shadowColor = `rgba(${rgb(accent)},0.7)`;
  ctx.shadowBlur = 30 * u;
  ctx.beginPath();
  ctx.arc(l.cx, cy, R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * share * run);
  ctx.stroke();
  ctx.shadowBlur = 0;
  // The figure inside counts up with the ring.
  const shown = fig ? `${fig.prefix}${Math.round(fig.value * run * 10) / 10}${fig.suffix}` : figure.replace(/[*~]/g, "");
  ctx.fillStyle = INK;
  ctx.textAlign = "center";
  const size = fitLine(ctx, shown, R * 1.5, 150 * u * k, (sz) => `900 ${sz}px ${SANS}`);
  ctx.font = `900 ${size}px ${SANS}`;
  ctx.fillText(shown, l.cx, cy + size * 0.35);
  ctx.restore();
  const chip = options.map((o) => o.trim()).find(Boolean);
  let y = cy + R + 150 * u;
  if (sub) {
    const b = block(ctx, sub, lane, y, 2, 66 * u * k, 800, 0.84);
    ctx.save();
    ctx.globalAlpha *= clamp01((age - 0.5) / 0.25);
    y = drawLines(ctx, b.lines, b.cx, y, b.size, 800, INK, accent) + 50 * u;
    ctx.restore();
  }
  if (chip) {
    const t = age - (RING_FROM + RING_RUN);
    if (t > 0) {
      const s = backOut(t / 0.3);
      ctx.save();
      ctx.font = `800 ${46 * u}px ${SANS}`;
      const w = ctx.measureText(chip).width + 70 * u;
      ctx.translate(l.cx, y + 30 * u);
      ctx.scale(s, s);
      ctx.fillStyle = GOOD;
      roundRect(ctx, -w / 2, -45 * u, w, 90 * u, 45 * u);
      ctx.fill();
      ctx.fillStyle = "#04120d";
      ctx.textAlign = "center";
      ctx.fillText(chip, 0, 16 * u, w);
      ctx.restore();
    }
  }
}

function table(ctx: CanvasRenderingContext2D, title: string, options: string[], H: number, u: number, k: number, accent: string, age: number, lane: Lane): void {
  const rows = statRows(options).slice(0, 7);
  const top = heading(ctx, title, H * 0.2, u, k, accent, age, lane) + 60 * u;
  const rowH = Math.min(124 * u, (H * 0.86 - top) / Math.max(1, rows.length));
  const slots = tableSlots(rows, age);
  const size = Math.min(46 * u * k, rowH * 0.42);
  // Draw the others first so that your row passes over them.
  const order = rows.map((_, i) => i).sort((a, b) => Number(rows[a].you) - Number(rows[b].you));
  for (const i of order) {
    const r = rows[i];
    const t = age - TABLE_AT(i);
    if (t <= 0) continue;
    const y = top + slots[i] * rowH;
    const l = lane(y, rowH, 0.92);
    const w = l.max * 0.94;
    const x = l.cx - w / 2;
    ctx.save();
    ctx.globalAlpha *= clamp01(t / 0.15);
    ctx.translate((1 - easeOut(t / 0.3)) * 120 * u, 0);
    ctx.fillStyle = r.you ? accent : "rgba(255,255,255,0.07)";
    if (r.you) {
      ctx.shadowColor = `rgba(${rgb(accent)},0.55)`;
      ctx.shadowBlur = 26 * u;
    }
    roundRect(ctx, x, y, w, rowH - 14 * u, 26 * u);
    ctx.fill();
    ctx.shadowBlur = 0;
    const ink = r.you ? "#06080d" : INK;
    ctx.font = `900 ${size}px ${SANS}`;
    ctx.textAlign = "left";
    ctx.fillStyle = r.you ? ink : SOFT;
    // The rank follows the slot the row sits in at this moment.
    ctx.fillText(String(Math.round(slots[i]) + 1), x + 34 * u, y + (rowH - 14 * u) / 2 + size * 0.35);
    ctx.fillStyle = ink;
    ctx.font = `800 ${size}px ${SANS}`;
    ctx.fillText(r.label, x + 34 * u + size * 1.6, y + (rowH - 14 * u) / 2 + size * 0.35, w * 0.5);
    ctx.textAlign = "right";
    ctx.font = `900 ${size}px ${SANS}`;
    ctx.fillText(r.text, x + w - 34 * u, y + (rowH - 14 * u) / 2 + size * 0.35, w * 0.3);
    ctx.restore();
  }
}

/**
 * The closing pitch, one scene without a cut: the search bar pops in and types the address, the panel under it builds up (the same
 * way as the stat cards, only smaller), then the call to action pops and pulses until the scene ends.
 */
function pitch(ctx: CanvasRenderingContext2D, title: string, label: string, options: string[], call: string, W: number, H: number, u: number, k: number, accent: string, age: number, lane: Lane, l: "de" | "en", sc: Scene): void {
  const portrait = H / W > 1.2;
  const text = title.replace(/[*~]/g, "");
  const typed = PITCH_PANEL_AT(text.length) - 0.15;
  const panelAt = PITCH_PANEL_AT(text.length);
  const bh = (portrait ? 118 : 100) * u;
  const y = H * (portrait ? 0.24 : 0.17);
  const at = lane(y, bh, 0.9);
  const bw = at.max * 0.94;
  const x = at.cx - bw / 2;
  // The bar: a pill with a magnifier, the typed address and a caret.
  const pop = backOut(age / 0.22);
  part(ctx, sc, "bar", [x, y, bw, bh], () => {
  ctx.save();
  ctx.translate(at.cx, y + bh / 2);
  ctx.scale(0.88 + 0.12 * pop, 0.88 + 0.12 * pop);
  ctx.translate(-at.cx, -(y + bh / 2));
  ctx.globalAlpha *= clamp01(age / 0.1);
  ctx.fillStyle = "#f4f6fb";
  ctx.shadowColor = `rgba(${rgb(accent)},0.5)`;
  ctx.shadowBlur = 44 * u;
  roundRect(ctx, x, y, bw, bh, bh / 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  const mx = x + 56 * u;
  const my = y + bh / 2 - 4 * u;
  ctx.strokeStyle = "#6b7488";
  ctx.lineWidth = 7 * u;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(mx, my, 19 * u, 0, Math.PI * 2);
  ctx.moveTo(mx + 13 * u, my + 13 * u);
  ctx.lineTo(mx + 28 * u, my + 28 * u);
  ctx.stroke();
  const shown = text.slice(0, Math.max(0, Math.floor((age - PITCH_START) * PITCH_CPS)));
  const size = Math.min(58 * u * k, ((bw - 170 * u) / Math.max(8, text.length)) * 1.9);
  ctx.font = `800 ${size}px ${SANS}`;
  ctx.textAlign = "left";
  ctx.fillStyle = "#10131c";
  ctx.fillText(shown, x + 106 * u, y + bh / 2 + size * 0.34);
  if (age < typed + 0.5 || Math.floor(age * 2.4) % 2 === 0) {
    const cx = x + 106 * u + ctx.measureText(shown).width + 4 * u;
    ctx.fillStyle = accent;
    ctx.fillRect(cx, y + bh / 2 - size * 0.6, 4 * u, size * 1.2);
  }
  ctx.restore();
  });

  // The panel region lies between the bar and the call.
  const top = y + bh + (portrait ? 80 : 44) * u;
  const bottom = H * (portrait ? 0.76 : 0.7);
  const t = age - panelAt;
  const pl = lane(top + (bottom - top) / 2, 0, 0.9);
  part(ctx, sc, "panel", [pl.cx - pl.max / 2, top, pl.max, bottom - top], () => {
    if (t <= 0) return;
    const kind = pitchPanel(label);
    ctx.save();
    ctx.globalAlpha *= clamp01(t / 0.15);
    ctx.translate(0, (1 - easeOut(t / 0.3)) * 26 * u);
    pitchPanelDraw(ctx, kind, options, top, bottom, u, k * (portrait ? 1.35 : 1), accent, t, lane);
    ctx.restore();
    if (kind !== "chips" && kind !== "stat") exampleTag(ctx, l, (H * (portrait ? 0.94 : 0.93)) / 0.9, u, t + 0.4, lane);
  });

  // The call to action: a green pill that pops, then pulses softly.
  const ct = age - PITCH_CALL_AT(text.length);
  const callText = call.replace(/[*~]/g, "");
  if (callText) {
    const cy = H * (portrait ? 0.84 : 0.8);
    const cl = lane(cy, 100 * u, 0.9);
    const fit = fitLine(ctx, callText, cl.max * 0.86 - 90 * u, 56 * u * k, (sz) => `900 ${sz}px ${SANS}`);
    ctx.font = `900 ${fit}px ${SANS}`;
    const w = Math.min(cl.max * 0.96, ctx.measureText(callText).width + 90 * u);
    part(ctx, sc, "call", [cl.cx - w / 2, cy - fit * 0.95, w, fit * 1.9], () => {
      if (ct <= 0) return;
      const s = backOut(ct / 0.3) * (1 + 0.035 * Math.sin(ct * 7));
      ctx.save();
      ctx.translate(cl.cx, cy);
      ctx.scale(s, s);
      ctx.shadowColor = `rgba(${rgb(GOOD)},0.55)`;
      ctx.shadowBlur = 36 * u;
      ctx.fillStyle = GOOD;
      roundRect(ctx, -w / 2, -fit * 0.95, w, fit * 1.9, fit * 0.95);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = "#04120d";
      ctx.textAlign = "center";
      ctx.font = `900 ${fit}px ${SANS}`;
      ctx.fillText(callText, 0, fit * 0.34, w - 40 * u);
      ctx.restore();
    });
  }
}

/** The panel of a pitch: `t` = seconds since it began to build. */
function pitchPanelDraw(ctx: CanvasRenderingContext2D, kind: PitchPanel, options: string[], top: number, bottom: number, u: number, k: number, accent: string, t: number, lane: Lane): void {
  const h = bottom - top;
  const mid = top + h / 2;
  const items = options.map((o) => o.trim()).filter(Boolean);
  if (kind === "ring" || kind === "stat") {
    const figure = items[0] ?? "";
    const cap = items[1] ?? "";
    const l = lane(mid, 0, 0.9);
    if (kind === "ring") {
      const R = Math.min(l.max * 0.3, h * 0.38);
      const cy = top + R + 20 * u;
      const run = easeOut(t / 1.0);
      const fig = ringFigure(figure);
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineWidth = 36 * u;
      ctx.strokeStyle = "rgba(255,255,255,0.1)";
      ctx.beginPath();
      ctx.arc(l.cx, cy, R, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = accent;
      ctx.shadowColor = `rgba(${rgb(accent)},0.7)`;
      ctx.shadowBlur = 26 * u;
      ctx.beginPath();
      ctx.arc(l.cx, cy, R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (fig ? clamp01(fig.value / 100) : 1) * run);
      ctx.stroke();
      ctx.shadowBlur = 0;
      const shown = fig ? `${fig.prefix}${Math.round(fig.value * run * 10) / 10}${fig.suffix}` : figure.replace(/[*~]/g, "");
      const size = fitLine(ctx, shown, R * 1.45, 120 * u * k, (sz) => `900 ${sz}px ${SANS}`);
      ctx.font = `900 ${size}px ${SANS}`;
      ctx.fillStyle = INK;
      ctx.textAlign = "center";
      ctx.fillText(shown, l.cx, cy + size * 0.35);
      ctx.restore();
      if (cap) {
        ctx.save();
        ctx.globalAlpha *= clamp01((t - 0.4) / 0.25);
        ctx.font = `800 ${46 * u * k}px ${SANS}`;
        ctx.textAlign = "center";
        ctx.fillStyle = INK;
        ctx.fillText(cap.replace(/[*~]/g, ""), l.cx, cy + R + 66 * u, l.max);
        ctx.restore();
      }
      return;
    }
    // stat: a huge figure that slams in, the line under it fades up.
    const s = 1 + 0.4 * (1 - backOut(t / 0.26));
    const size = fitLine(ctx, figure.replace(/[*~]/g, ""), l.max * 0.9, 190 * u * k, (sz) => `900 ${sz}px ${SANS}`);
    const cy = mid - (cap ? 30 * u : 0);
    ctx.save();
    ctx.translate(l.cx, cy);
    ctx.scale(s, s);
    ctx.font = `900 ${size}px ${SANS}`;
    ctx.textAlign = "center";
    ctx.fillStyle = accent;
    ctx.shadowColor = `rgba(${rgb(accent)},0.6)`;
    ctx.shadowBlur = 50 * u;
    ctx.fillText(figure.replace(/[*~]/g, ""), 0, size * 0.35);
    ctx.restore();
    if (cap) {
      ctx.save();
      ctx.globalAlpha *= clamp01((t - 0.35) / 0.25);
      const b = block(ctx, cap, lane, cy + size * 0.6, 2, 52 * u * k, 800, 0.84);
      drawLines(ctx, b.lines, b.cx, cy + size * 0.6, b.size, 800, INK, accent);
      ctx.restore();
    }
    return;
  }
  if (kind === "chips") {
    const colours = [accent, GOOD, INK];
    const size = 50 * u * k;
    const rowH = Math.min(120 * u * k, h / Math.max(1, items.length));
    items.slice(0, 4).forEach((it, i) => {
      const ti = t - i * 0.22;
      if (ti <= 0) return;
      const y = top + i * rowH + rowH / 2;
      const l = lane(y, rowH, 0.8);
      ctx.save();
      ctx.font = `900 ${size}px ${SANS}`;
      const w = Math.min(l.max * 0.9, ctx.measureText(it.replace(/[*~]/g, "")).width + 110 * u);
      const s = backOut(ti / 0.28);
      ctx.translate(l.cx, y);
      ctx.scale(s, s);
      ctx.fillStyle = `rgba(${rgb(colours[i % colours.length])},0.16)`;
      roundRect(ctx, -w / 2, -rowH * 0.36, w, rowH * 0.72, rowH * 0.36);
      ctx.fill();
      ctx.strokeStyle = colours[i % colours.length];
      ctx.lineWidth = 4 * u;
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.textAlign = "center";
      ctx.fillText(it.replace(/[*~]/g, ""), 0, size * 0.34, w - 40 * u);
      ctx.restore();
    });
    return;
  }
  if (kind === "graph") {
    const l = lane(mid, 0, 0.9);
    const w = l.max * 0.9;
    const x0 = l.cx - w / 2;
    const run = clamp01(t / 1.1);
    const pts = evalCurve(GRAPH_DROP);
    ctx.save();
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    roundRect(ctx, x0, top, w, h * 0.86, 28 * u);
    ctx.fill();
    ctx.beginPath();
    ctx.rect(x0, top, w * run, h * 0.86);
    ctx.clip();
    ctx.lineWidth = 8 * u;
    ctx.lineJoin = "round";
    ctx.strokeStyle = run > GRAPH_DROP ? BAD : accent;
    ctx.shadowColor = `rgba(${rgb(run > GRAPH_DROP ? BAD : accent)},0.6)`;
    ctx.shadowBlur = 22 * u;
    ctx.beginPath();
    pts.forEach(([px, py], i) => {
      const gx = x0 + 24 * u + px * (w - 48 * u);
      const gy = top + 24 * u + (1 - py) * (h * 0.86 - 48 * u);
      if (i) ctx.lineTo(gx, gy);
      else ctx.moveTo(gx, gy);
    });
    ctx.stroke();
    ctx.restore();
    const cap = items[0];
    if (cap && run >= 1) {
      ctx.save();
      ctx.globalAlpha *= clamp01((t - 1.1) / 0.2);
      ctx.font = `900 ${44 * u * k}px ${SANS}`;
      ctx.textAlign = "center";
      ctx.fillStyle = BAD;
      ctx.fillText(cap.replace(/[*~]/g, "").toUpperCase(), l.cx, top + h * 0.86 + 50 * u, l.max);
      ctx.restore();
    }
    return;
  }
  // bars and table: compact rows that build in one after the other.
  const rows = statRows(items).slice(0, kind === "table" ? 5 : 3);
  const rowH = Math.min((kind === "table" ? 96 : 150) * u * k, h / Math.max(1, rows.length));
  const size = Math.min(44 * u * k, rowH * (kind === "table" ? 0.4 : 0.3));
  rows.forEach((r, i) => {
    const ti = t - i * 0.18;
    if (ti <= 0) return;
    const y = top + i * rowH;
    const l = lane(y, rowH, 0.92);
    const w = l.max * 0.92;
    const x = l.cx - w / 2;
    ctx.save();
    ctx.globalAlpha *= clamp01(ti / 0.15);
    if (kind === "table") {
      ctx.translate((1 - easeOut(ti / 0.3)) * 90 * u, 0);
      ctx.fillStyle = r.you ? accent : "rgba(255,255,255,0.07)";
      roundRect(ctx, x, y, w, rowH - 12 * u, 22 * u);
      ctx.fill();
      const ink = r.you ? "#06080d" : INK;
      ctx.fillStyle = r.you ? ink : SOFT;
      ctx.font = `900 ${size}px ${SANS}`;
      ctx.textAlign = "left";
      ctx.fillText(String(i + 1), x + 28 * u, y + (rowH - 12 * u) / 2 + size * 0.35);
      ctx.fillStyle = ink;
      ctx.font = `800 ${size}px ${SANS}`;
      ctx.fillText(r.label, x + 28 * u + size * 1.5, y + (rowH - 12 * u) / 2 + size * 0.35, w * 0.5);
      ctx.textAlign = "right";
      ctx.font = `900 ${size}px ${SANS}`;
      ctx.fillText(r.text, x + w - 28 * u, y + (rowH - 12 * u) / 2 + size * 0.35, w * 0.3);
    } else {
      const colour = r.bad ? BAD : accent;
      ctx.textAlign = "left";
      ctx.font = `800 ${size}px ${SANS}`;
      ctx.fillStyle = INK;
      ctx.fillText(r.label, x, y + size, w * 0.7);
      const fill = easeOut(ti / 0.7);
      ctx.textAlign = "right";
      ctx.fillStyle = colour;
      ctx.fillText(r.text.replace(/[\d.,]+/, (n) => String(Math.round(parseFloat(n.replace(",", ".")) * fill * 10) / 10)), x + w, y + size, w * 0.3);
      const by = y + size + 16 * u;
      const bh = 26 * u;
      ctx.fillStyle = "rgba(255,255,255,0.1)";
      roundRect(ctx, x, by, w, bh, bh / 2);
      ctx.fill();
      ctx.fillStyle = colour;
      roundRect(ctx, x, by, Math.max(bh, w * r.share * fill), bh, bh / 2);
      ctx.fill();
    }
    ctx.restore();
  });
}
