// The viral kit: the devices the most-watched chess clips share, drawn over any look (2D, 3D or reel)
// after the look itself, so every style gets them the same way and preview and export match.
//  - a pinned hook line at the top for the whole video ("Die frechste Eröffnung 💀"),
//  - spoken captions in word boxes: two or three words at a time, each word boxed, *gold* and ~coral~ key words,
//  - the versus card: two sides in two colours, split by a lightning line, a "VS" slammed into the middle,
//  - the laser: a glowing line from the piece that moved to what it hits,
//  - the close-up: a cut to the piece, huge, in a cloud of coloured light (over the fallen king at a mate),
//  - the light leak: warm light wiping through the picture like a film transition,
//  - the reaction emoji that pops up at the impact.
// Timing comes from the timeline (Frame); this file only draws, apart from a few pure helpers that are tested.
import type { Assets } from "./compose";
import { BADGE_GLOW } from "./reel";
import { pieceKey } from "./flat";
import { backOut, clamp01, easeOut, fitText, roundRect, SANS, tokens, type Token } from "./draw2d";
import { drawOffBoard } from "./offboard";
import { headlineFade, headlineShown, isOffBoard, KEY_COLOR_HEX, type StudioProject } from "./model";
import { drawPopCaption } from "./popCaption";
import type { SafeArea } from "./safeZones";
import { PORTRAIT_AT, PORTRAIT_T, xzSquare, type Frame, type FramePiece } from "./timeline";

const EMOJI_FONT = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
/** The two key-word colours of word-box captions: your own pieces and moves gold, the opponent and danger coral. */
export const WORD_GOLD = "#f5b82e";
export const WORD_CORAL = "#ef6a4c";
/** The two sides of a versus card. */
export const VS_LEFT = "#19d3e6";
export const VS_RIGHT = "#ff2d55";
const LASER = "#ff2a4a";

const rnd = (seed: number) => {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

// ---------- pure helpers ----------

/** A word of a word-box caption: `gold` for *starred* words, `coral` for ~tilde~ words. */
export interface CaptionWord {
  word: string;
  tone: "plain" | "gold" | "coral";
}

/** Words of a caption with their key-word colour: *stars* make gold, ~tildes~ coral. */
export function captionWords(text: string): CaptionWord[] {
  const out: CaptionWord[] = [];
  let gold = false;
  let coral = false;
  for (const part of text.split(/([*~])/)) {
    if (part === "*") {
      gold = !gold;
      continue;
    }
    if (part === "~") {
      coral = !coral;
      continue;
    }
    for (const w of part.split(/\s+/)) {
      if (!w) continue;
      // Punctuation right after a *highlight* stays with its word instead of getting a box of its own.
      if (/^[.,!?:;…"»”')]+$/.test(w) && out.length) out[out.length - 1].word += w;
      else out.push({ word: w, tone: coral ? "coral" : gold ? "gold" : "plain" });
    }
  }
  return out;
}

/**
 * Splits a caption into the chunks shown one after another: at most `most` words, cut at spoken pauses (punctuation)
 * first, and a stretch between pauses is shared out evenly, so "a b c d e" reads "a b c" / "d e" and no word is left
 * alone at the end: "Next game, open with your knight." reads "Next game," / "open with" / "your knight.".
 */
export function captionChunks(text: string, most = 3): CaptionWord[][] {
  const chunks: CaptionWord[][] = [];
  let run: CaptionWord[] = [];
  const flush = () => {
    if (!run.length) return;
    const n = Math.ceil(run.length / most);
    // Even shares, the longer ones first: 5 words in bites of 3 are 3 + 2, 7 in bites of 4 are 4 + 3.
    let at = 0;
    for (let k = 0; k < n; k++) {
      const size = Math.ceil((run.length - at) / (n - k));
      chunks.push(run.slice(at, at + size));
      at += size;
    }
    run = [];
  };
  for (const w of captionWords(text)) {
    run.push(w);
    if (/[.,!?:;…]$/.test(w.word)) flush();
  }
  flush();
  // A lonely word after a pause still joins the bite before it when that one has room.
  for (let i = chunks.length - 1; i > 0; i--)
    if (chunks[i].length === 1 && chunks[i - 1].length < most && !/[.!?…]$/.test(chunks[i - 1].slice(-1)[0].word)) chunks.splice(i - 1, 2, [...chunks[i - 1], ...chunks[i]]);
  return chunks;
}

/** Which chunk is on screen `age` seconds into a caption part that lasts `dur`: each chunk gets time by how long its words are to say. */
export function chunkAt(chunks: CaptionWord[][], age: number, dur: number): number {
  if (chunks.length <= 1) return 0;
  const weights = chunks.map((c) => c.reduce((s, w) => s + w.word.replace(/[^\p{L}\p{N}]/gu, "").length + 3, 0));
  const total = weights.reduce((s, x) => s + x, 0) || 1;
  // Spoken captions lead the voice a hair and are all through a little before the part ends.
  const span = Math.max(0.3, dur * 0.94);
  let acc = 0;
  for (let i = 0; i < chunks.length; i++) {
    acc += weights[i];
    if (age < (acc / total) * span) return i;
  }
  return chunks.length - 1;
}

/** The two names of a versus card: the title split at "vs", "versus" or "gegen"; without one the title and the subtitle. */
export function versusSides(title: string, text: string): { left: string; right: string; sub: string } {
  const m = title.split(/\s+(?:vs\.?|versus|gegen|against)\s+/i);
  if (m.length >= 2 && m[0].trim() && m[1].trim()) return { left: m[0].trim(), right: m.slice(1).join(" ").trim(), sub: text.trim() };
  return { left: title.trim(), right: text.trim(), sub: "" };
}

// ---------- drawing ----------

/** How the board was painted, so the kit can find squares on the picture. */
export interface ViralView {
  /** Pixel position of a square's centre (a little above it, where the piece stands), or null when it is off the picture. */
  toPx(square: string): [number, number] | null;
  /** Rough size of one square in pixels at the middle of the board. */
  squarePx: number;
  /** Pixels from the top the hook line starts at, below the brand. */
  headlineTop: number;
  /** Centre line of the word-box captions, when the look wants them somewhere else than low in the picture. */
  captionY?: number;
  /** The area the apps leave free; low text keeps left of their button column and above their caption block. */
  safe?: SafeArea;
}

/** Centre and width for a line of text at height y: beside the button column when it reaches down there. */
function laneAt(safe: SafeArea | undefined, W: number, y: number, h: number, u: number, share: number): { cx: number; max: number } {
  if (!safe?.active || y + h / 2 < safe.rightFrom) return { cx: W / 2, max: W * share };
  return { cx: safe.cx, max: Math.min(W * share, safe.width - 40 * u) };
}

/** Paints the viral kit over the finished look. */
export function paintViral(ctx: CanvasRenderingContext2D, frame: Frame, project: StudioProject, assets: Assets, view: ViralView): void {
  const { width: W, height: H } = ctx.canvas;
  const u = Math.min(W, H) / 1080;
  const card = frame.card;
  const quiet = card.kind === "none" ? 1 : 1 - card.alpha;
  const fx = (kind: string) => frame.fx.find((f) => f.kind === kind)?.age;

  if (frame.beam && quiet > 0.01) drawBeam(ctx, frame.beam, view, u, quiet);
  const flare = fx("flare");
  if (flare !== undefined && flare < 0.9) drawFlare(ctx, flare, W, H, frame.index);
  const portrait = fx("portrait");
  // The outro lies over the mate as an overlay: the cutaway ends there so the call to action is seen.
  const inPortrait = portrait !== undefined && portrait >= PORTRAIT_AT && portrait < PORTRAIT_AT + PORTRAIT_T && card.kind === "none";
  if (inPortrait) drawPortrait(ctx, frame, project, assets, portrait! - PORTRAIT_AT, W, H, u);
  if (!frame.lesson) {
    const headline = project.video.headline.trim();
    if (headline && headlineShown(project, frame.time)) drawHeadline(ctx, headline, frame, view.headlineTop, W, H, u, project.style.textScale, quiet * headlineFade(project, frame.time));
    // A question card keeps the word boxes: they carry the question itself ("White to move. Find it.") over the countdown.
    const words = card.kind === "question" ? 1 : quiet;
    if (project.style.captionStyle === "pop" && frame.text.text.trim() && words > 0.01 && !inPortrait) drawPopCaption(ctx, frame, W, H, u, project.style.textScale, words, view.captionY, KEY_COLOR_HEX[project.video.keyColor] ?? WORD_GOLD, view.safe, (y, h, share) => laneAt(view.safe, W, y, h, u, share));
    if (project.style.captionStyle === "words" && frame.text.text.trim() && words > 0.01 && !inPortrait) drawWordCaption(ctx, frame, W, H, u, project.style.textScale, words, view.captionY, KEY_COLOR_HEX[project.video.keyColor] ?? WORD_GOLD, view.safe);
  }
  if (frame.react && quiet > 0.01) drawReact(ctx, frame.react, frame, view, W, H, u, quiet);
  if (card.kind === "versus" && card.alpha > 0.01) drawVersus(ctx, frame, assets, W, H, u, project.style.textScale, view.safe);
  // Off-board cards take the whole picture, the board included.
  if (isOffBoard(card.kind) && card.alpha > 0.01) drawOffBoard(ctx, frame, project, (y, h, share) => laneAt(view.safe, W, y, h, u, share));
}

/** The hook line pinned to the top: heavy white letters with a black edge, *starred* words red. It drops in at the very start and steps aside for cards. */
function drawHeadline(ctx: CanvasRenderingContext2D, text: string, frame: Frame, top: number, W: number, H: number, u: number, textScale: number, quiet: number): void {
  const portrait = H / W > 1.4;
  const k = backOut(frame.time / 0.35);
  const a = quiet * clamp01(frame.time / 0.12);
  if (a <= 0.01) return;
  const size = (portrait ? 74 : 58) * u * textScale;
  const list = tokens(text);
  const font = (sz: number) => `900 ${sz}px ${SANS}`;
  const fit = fitText(ctx, list, W * (portrait ? 0.88 : 0.86), 2, size, font);
  ctx.save();
  ctx.globalAlpha = a;
  ctx.font = font(fit.size);
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.lineJoin = "round";
  const lh = fit.size * 1.12;
  const space = ctx.measureText(" ").width;
  ctx.translate(W / 2, top + lh * 0.5);
  ctx.scale(0.85 + 0.15 * k, 0.85 + 0.15 * k);
  ctx.translate(-W / 2, -(top + lh * 0.5));
  fit.lines.forEach((line, i) => {
    const widths = line.map((tq) => ctx.measureText(tq.word).width);
    const total = widths.reduce((s, w, j) => s + w + (j && !line[j].glue ? space : 0), 0);
    let x = W / 2 - total / 2;
    const y = top + fit.size * 0.92 + i * lh;
    line.forEach((tq: Token, j) => {
      if (j && !tq.glue) x += space;
      ctx.shadowColor = "rgba(0,0,0,0.55)";
      ctx.shadowBlur = 18 * u;
      ctx.strokeStyle = "#000000";
      ctx.lineWidth = fit.size * 0.16;
      ctx.strokeText(tq.word, x, y);
      ctx.shadowBlur = 0;
      ctx.fillStyle = tq.emph ? "#ff3b3b" : "#ffffff";
      ctx.fillText(tq.word, x, y);
      x += widths[j];
    });
  });
  ctx.restore();
}

/** Words a word-box chunk holds: four still sit on one line on a phone and read as a phrase, not as flashing single words. */
export const WORD_CHUNK = 4;

/**
 * Spoken captions in word boxes: the current chunk of up to four words, every word on its own dark box, key words on
 * gold or coral. The whole caption keeps one size (sized for its widest chunk), so the boxes do not jump between chunks;
 * only the first chunk of a gapless run pops in, later chunks take over in place. Within a chunk the word being said is
 * lit and the words still to come are dimmed, so the eye follows the voice.
 */
function drawWordCaption(ctx: CanvasRenderingContext2D, frame: Frame, W: number, H: number, u: number, textScale: number, quiet: number, captionY?: number, key = WORD_GOLD, safe?: SafeArea): void {
  const chunks = captionChunks(frame.text.text, WORD_CHUNK);
  if (!chunks.length) return;
  const i = chunkAt(chunks, frame.text.age, frame.text.dur);
  const words = chunks[i];
  // When this chunk came up and when each of its words is said.
  const weights = chunks.map((c) => c.reduce((s, w) => s + w.word.replace(/[^\p{L}\p{N}]/gu, "").length + 3, 0));
  const total = weights.reduce((s, x) => s + x, 0) || 1;
  const span = Math.max(0.3, frame.text.dur * 0.94);
  const start = (weights.slice(0, i).reduce((s, x) => s + x, 0) / total) * span;
  const len = (weights[i] / total) * span;
  const since = Math.max(0, frame.text.age - (chunks.length > 1 ? start : 0));
  const wordW = words.map((w) => w.word.replace(/[^\p{L}\p{N}]/gu, "").length + 3);
  const wordSum = wordW.reduce((s, x) => s + x, 0) || 1;
  let acc = 0;
  const saidAt = wordW.map((x) => {
    const at = (acc / wordSum) * len;
    acc += x;
    return at;
  });
  const portrait = H / W > 1.4;
  let size = (portrait ? 66 : 54) * u * textScale;
  const font = (sz: number) => `800 ${sz}px ${SANS}`;
  ctx.save();
  ctx.font = font(size);
  const widthOf = (list: CaptionWord[]) => list.reduce((s, w, k) => s + ctx.measureText(w.word).width + 2 * 0.26 * size + (k ? 0.16 * size : 0), 0);
  const cy = captionY ?? (safe?.active ? H - safe.bottom - 110 * u : portrait ? H - 560 * u : H - 150 * u);
  const lane = laneAt(safe, W, cy, size * 1.32, u, 0.9);
  const maxW = lane.max;
  const wide = Math.max(...chunks.map(widthOf));
  if (wide > maxW) {
    size *= maxW / wide;
    ctx.font = font(size);
  }
  const width = widthOf(words);
  // The pop belongs to the start of a run; inside a run the boxes stay put and only their words change.
  const fresh = i === 0 && frame.text.run < 0.3;
  const k = fresh ? backOut(frame.text.run / 0.16) : 1;
  ctx.globalAlpha = quiet * frame.text.alpha * (fresh ? 1 : clamp01(since / 0.05 + 0.7));
  ctx.translate(lane.cx, cy);
  ctx.scale(0.92 + 0.08 * k, 0.92 + 0.08 * k);
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  let x = -width / 2;
  const h = size * 1.32;
  const base = ctx.globalAlpha;
  for (const [n, w] of words.entries()) {
    if (n) x += 0.16 * size;
    const tw = ctx.measureText(w.word).width;
    const bw = tw + 2 * 0.26 * size;
    const said = since >= saidAt[n] - 0.02;
    const speaking = said && (n + 1 >= words.length || since < saidAt[n + 1]);
    ctx.globalAlpha = base * (said ? 1 : 0.62);
    roundRect(ctx, x, -h / 2, bw, h, 0.12 * size);
    ctx.fillStyle = w.tone === "gold" ? key : w.tone === "coral" ? WORD_CORAL : "rgba(10,10,12,0.92)";
    ctx.fill();
    if (speaking && w.tone === "plain") {
      // The word being said gets a thin line in the key colour under it: the voice's place in the line.
      ctx.fillStyle = key;
      ctx.fillRect(x + 0.18 * size, h / 2 - 0.12 * size, bw - 0.36 * size, 0.07 * size);
    }
    ctx.fillStyle = w.tone === "plain" ? "#ffffff" : "#111111";
    ctx.fillText(w.word, x + 0.26 * size, size * 0.04);
    x += bw;
  }
  ctx.restore();
}

/** The laser: drawn out from the piece in a quarter second, flickering hot, a burst where it hits; then it stays, dimmer, pulsing. */
function drawBeam(ctx: CanvasRenderingContext2D, beam: NonNullable<Frame["beam"]>, view: ViralView, u: number, quiet: number): void {
  const a = view.toPx(beam.from);
  const b = view.toPx(beam.to);
  if (!a || !b) return;
  const grow = easeOut(beam.age / 0.25);
  const ex = a[0] + (b[0] - a[0]) * grow;
  const ey = a[1] + (b[1] - a[1]) * grow;
  const hot = beam.age < 0.9 ? 1 : 0.55 + 0.15 * Math.sin(beam.age * 9);
  const flick = 0.85 + 0.15 * Math.sin(beam.age * 61);
  const sq = view.squarePx;
  ctx.save();
  ctx.globalAlpha = quiet * hot;
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "round";
  for (const [width, colour, blur] of [
    [0.42 * sq, "rgba(255,42,74,0.35)", 0.6 * sq],
    [0.18 * sq, LASER, 0.3 * sq],
    [0.06 * sq * flick, "#ffffff", 0.12 * sq],
  ] as const) {
    ctx.strokeStyle = colour;
    ctx.shadowColor = LASER;
    ctx.shadowBlur = blur;
    ctx.lineWidth = Math.max(2 * u, width);
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(ex, ey);
    ctx.stroke();
  }
  // Where it hits: a hot core and a ring that spreads once.
  if (grow > 0.98) {
    const t = beam.age - 0.25;
    const g = ctx.createRadialGradient(b[0], b[1], 0, b[0], b[1], 0.9 * sq);
    g.addColorStop(0, `rgba(255,255,255,${0.9 * flick})`);
    g.addColorStop(0.35, "rgba(255,42,74,0.7)");
    g.addColorStop(1, "rgba(255,42,74,0)");
    ctx.fillStyle = g;
    ctx.fillRect(b[0] - sq, b[1] - sq, 2 * sq, 2 * sq);
    if (t < 0.5) {
      const k = t / 0.5;
      ctx.beginPath();
      ctx.arc(b[0], b[1], (0.4 + 1.4 * easeOut(k)) * sq, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255,120,140,${0.9 * (1 - k)})`;
      ctx.lineWidth = Math.max(2 * u, 0.08 * sq * (1 - k));
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** A light leak: two soft warm blobs wipe from one side to the other, brightest in the middle of their way. */
function drawFlare(ctx: CanvasRenderingContext2D, age: number, W: number, H: number, seed: number): void {
  const k = age / 0.9;
  const fromLeft = seed % 2 === 0;
  const x = (fromLeft ? -0.3 + 1.6 * easeOut(k) : 1.3 - 1.6 * easeOut(k)) * W;
  const a = Math.sin(Math.PI * clamp01(k)) * 0.85;
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  for (const [dy, r, colour] of [
    [0.35, 0.75, "255,150,60"],
    [0.62, 0.55, "255,60,140"],
    [0.2, 0.35, "255,240,210"],
  ] as const) {
    const g = ctx.createRadialGradient(x, H * dy, 0, x, H * dy, Math.max(W, H) * r);
    g.addColorStop(0, `rgba(${colour},${a})`);
    g.addColorStop(1, `rgba(${colour},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  ctx.restore();
}

/** The colour of the light round a close-up: the rating's glow, red at a mate, the accent otherwise. */
function auraColour(frame: Frame, project: StudioProject): string {
  if (frame.mate && frame.fx.some((f) => f.kind === "mate")) return "#ff2a4a";
  if (frame.badge) return BADGE_GLOW[frame.badge.kind] ?? project.style.accent;
  return project.style.accent;
}

function rgbOf(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
}

const pieceAt = (frame: Frame, sq: string | null | undefined): FramePiece | undefined => (sq ? frame.pieces.find((p) => !p.flight && p.alpha > 0.5 && xzSquare(p.x, p.z) === sq) : undefined);

/**
 * The close-up cut: the picture leaves the board for a moment and shows the piece that matters, huge, in a cloud of light of its rating's
 * colour, with embers rising and a slow push-in. At a mate the mating piece towers over the fallen king. Starts with a white pop, ends with a fade.
 */
function drawPortrait(ctx: CanvasRenderingContext2D, frame: Frame, project: StudioProject, assets: Assets, age: number, W: number, H: number, u: number): void {
  const mateOn = frame.mate && frame.fx.some((f) => f.kind === "mate");
  const hero = mateOn ? pieceAt(frame, frame.mate!.by) : pieceAt(frame, frame.badge?.square ?? frame.focus?.to ?? frame.fxSquare);
  if (!hero) return;
  const img = assets.pieces[pieceKey(hero.color, hero.type)];
  if (!img) return;
  const colour = auraColour(frame, project);
  const rgb = rgbOf(colour);
  const inA = clamp01(age / 0.1);
  const outA = clamp01((PORTRAIT_T - age) / 0.18);
  const a = Math.min(inA, outA);
  const m = Math.min(W, H);
  ctx.save();
  ctx.globalAlpha = a;
  // Deep dark room with coloured fog.
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#0b0910");
  bg.addColorStop(1, "#030305");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 4; i++) {
    const fx = W * (0.2 + 0.6 * rnd(i * 3.1 + frame.index)) + Math.sin(age * 0.8 + i) * 40 * u;
    const fy = H * (0.25 + 0.5 * rnd(i * 5.3 + frame.index));
    const r = m * (0.45 + 0.25 * rnd(i * 7.7));
    const g = ctx.createRadialGradient(fx, fy, 0, fx, fy, r);
    g.addColorStop(0, `rgba(${rgb},${0.16 + 0.06 * i})`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  const cx = W / 2;
  const cy = H * (mateOn ? 0.44 : 0.48);
  const push = 1 + 0.1 * easeOut(age / PORTRAIT_T);
  const size = m * (mateOn ? 0.62 : 0.72) * push;
  // The fallen king lies in front, dark, in a red pool.
  if (mateOn) {
    const king = pieceAt(frame, frame.mate!.king) ?? frame.pieces.find((p) => p.type === "k" && p.color !== hero.color);
    const kimg = king ? assets.pieces[pieceKey(king.color, "k")] : null;
    if (kimg) {
      const ks = m * 0.34;
      const ky = cy + size * 0.52;
      const pool = ctx.createRadialGradient(cx + ks * 0.2, ky + ks * 0.2, 0, cx + ks * 0.2, ky + ks * 0.2, ks * 1.3);
      pool.addColorStop(0, "rgba(255,30,60,0.55)");
      pool.addColorStop(1, "rgba(255,30,60,0)");
      ctx.fillStyle = pool;
      ctx.fillRect(cx - ks * 1.6, ky - ks * 1.2, ks * 3.4, ks * 2.6);
      ctx.save();
      ctx.translate(cx + ks * 0.25, ky);
      ctx.rotate(Math.PI / 2 - 0.12);
      ctx.globalAlpha = a * 0.85;
      ctx.drawImage(kimg, -ks / 2, -ks / 2, ks, ks);
      ctx.restore();
    }
  }
  // The aura: the piece's silhouette blurred in its colour, three times, then the piece.
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(((hero.id % 2 ? 1 : -1) * (3 - 5 * easeOut(age / PORTRAIT_T)) * Math.PI) / 180);
  for (const blur of [0.22, 0.11, 0.04]) {
    ctx.shadowColor = colour;
    ctx.shadowBlur = blur * size;
    ctx.drawImage(img, -size / 2, -size / 2, size, size);
  }
  ctx.shadowBlur = 0;
  ctx.drawImage(img, -size / 2, -size / 2, size, size);
  // A rim of light from the top left.
  ctx.globalCompositeOperation = "source-atop";
  const rim = ctx.createLinearGradient(-size / 2, -size / 2, size / 2, size / 2);
  rim.addColorStop(0, "rgba(255,255,255,0.35)");
  rim.addColorStop(0.45, "rgba(255,255,255,0)");
  rim.addColorStop(1, `rgba(${rgb},0.25)`);
  ctx.fillStyle = rim;
  ctx.fillRect(-size / 2, -size / 2, size, size);
  ctx.restore();
  // The rating's badge rides on the piece's shoulder.
  const badge = frame.badge ? assets.badges[frame.badge.kind] : null;
  if (badge && !mateOn) {
    const bs = size * 0.2 * backOut(age / 0.3);
    ctx.drawImage(badge, cx + size * 0.24, cy - size * 0.42, bs, bs);
  }
  // Embers rising through the light.
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < 46; i++) {
    const sx = rnd(i * 1.37) * W;
    const speed = 0.12 + rnd(i * 2.71) * 0.25;
    const sy = H * (1.05 - ((rnd(i * 4.13) + age * speed) % 1.1));
    const r = (2 + rnd(i * 9.1) * 5) * u;
    ctx.fillStyle = `rgba(${rgb},${0.5 + 0.5 * rnd(i * 3.3)})`;
    ctx.beginPath();
    ctx.arc(sx + Math.sin(age * 2 + i) * 12 * u, sy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // A diagonal streak of light crosses once.
  const sweep = age / 0.5;
  if (sweep < 1) {
    const x = (-0.3 + 1.6 * sweep) * W;
    const g = ctx.createLinearGradient(x - 160 * u, 0, x + 160 * u, 0);
    g.addColorStop(0, "rgba(255,255,255,0)");
    g.addColorStop(0.5, `rgba(255,255,255,${0.35 * (1 - sweep)})`);
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.save();
    ctx.translate(x, H / 2);
    ctx.rotate(0.35);
    ctx.translate(-x, -H / 2);
    ctx.fillStyle = g;
    ctx.fillRect(x - 160 * u, -H, 320 * u, 3 * H);
    ctx.restore();
  }
  ctx.globalCompositeOperation = "source-over";
  // Thin film bars: a cut to another camera.
  const bar = H * 0.055;
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, W, bar);
  ctx.fillRect(0, H - bar, W, bar);
  ctx.restore();
  // The white pop of the cut in.
  if (age < 0.12) {
    ctx.save();
    ctx.fillStyle = `rgba(255,255,255,${0.7 * (1 - age / 0.12)})`;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }
}

/** The reaction emoji: pops up beside the square of the impact with a wobble, floats up a little and fades. */
function drawReact(ctx: CanvasRenderingContext2D, react: NonNullable<Frame["react"]>, frame: Frame, view: ViralView, W: number, H: number, u: number, quiet: number): void {
  const age = react.age;
  if (age > 1.8) return;
  const k = backOut(age / 0.32);
  const fade = 1 - clamp01((age - 1.35) / 0.45);
  if (k <= 0.01 || fade <= 0.01) return;
  const at = view.toPx(frame.badge?.square ?? frame.focus?.to ?? frame.fxSquare ?? "e4");
  const size = 210 * u;
  let x = at ? at[0] + view.squarePx * 1.1 : W * 0.72;
  let y = at ? at[1] - view.squarePx * 1.3 : H * 0.35;
  x = Math.max(size * 0.7, Math.min(W - size * 0.7, x));
  y = Math.max(H * 0.18 + size * 0.5, Math.min(H * 0.78, y)) - 50 * u * easeOut(age / 1.8);
  ctx.save();
  ctx.globalAlpha = quiet * fade;
  ctx.translate(x, y);
  ctx.rotate(Math.sin(age * 9) * 0.18 * Math.exp(-age * 1.6));
  ctx.scale(k, k);
  ctx.font = `${size}px ${EMOJI_FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.shadowColor = "rgba(0,0,0,0.55)";
  ctx.shadowBlur = 26 * u;
  ctx.shadowOffsetY = 10 * u;
  ctx.fillText(react.emoji, 0, 0);
  ctx.restore();
}

/** One lightning line from top to bottom through the middle, a new zigzag every 1/12 s. */
function lightning(ctx: CanvasRenderingContext2D, x: number, H: number, u: number, seed: number, width: number): void {
  ctx.beginPath();
  const steps = 16;
  for (let i = 0; i <= steps; i++) {
    const y = (i / steps) * H;
    const dx = i === 0 || i === steps ? 0 : (rnd(seed * 31 + i) - 0.5) * 70 * u;
    if (i === 0) ctx.moveTo(x + dx, y);
    else ctx.lineTo(x + dx, y);
  }
  ctx.lineWidth = width;
  ctx.stroke();
}

/** The versus card: the two sides slide in from the edges in their colours, the lightning splits them, "VS" slams into the middle. */
function drawVersus(ctx: CanvasRenderingContext2D, frame: Frame, assets: Assets, W: number, H: number, u: number, textScale: number, safe?: SafeArea): void {
  const a = frame.card.alpha;
  const age = frame.card.age;
  const { left, right, sub } = versusSides(frame.title.text, frame.text.text);
  const slide = 1 - easeOut(age / 0.3);
  const portrait = H / W > 1.4;
  ctx.save();
  ctx.globalAlpha = a;
  ctx.fillStyle = "rgba(0,0,0,0.62)";
  ctx.fillRect(0, 0, W, H);
  // The two halves.
  for (const side of [-1, 1] as const) {
    const colour = side < 0 ? VS_LEFT : VS_RIGHT;
    const off = side * slide * W * 0.5;
    const g = side < 0 ? ctx.createLinearGradient(0, 0, W / 2, 0) : ctx.createLinearGradient(W, 0, W / 2, 0);
    g.addColorStop(0, `rgba(${rgbOf(colour)},0.85)`);
    g.addColorStop(0.75, `rgba(${rgbOf(colour)},0.25)`);
    g.addColorStop(1, `rgba(${rgbOf(colour)},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(side < 0 ? off : W / 2 + off, 0, W / 2, H);
    // A big glow behind each side's king.
    const cx = W / 2 + side * W * 0.25 + off;
    const glow = ctx.createRadialGradient(cx, H * 0.5, 0, cx, H * 0.5, Math.min(W, H) * 0.42);
    glow.addColorStop(0, `rgba(${rgbOf(colour)},0.55)`);
    glow.addColorStop(1, `rgba(${rgbOf(colour)},0)`);
    ctx.fillStyle = glow;
    ctx.fillRect(cx - W * 0.5, 0, W, H);
    const king = assets.pieces[pieceKey(side < 0 ? "w" : "b", "k")];
    const ks = Math.min(W, H) * (portrait ? 0.3 : 0.24);
    if (king) {
      ctx.save();
      ctx.shadowColor = colour;
      ctx.shadowBlur = 40 * u;
      ctx.drawImage(king, cx - ks / 2, H * 0.5 - ks * 1.25, ks, ks);
      ctx.restore();
    }
    const name = side < 0 ? left : right;
    if (name) {
      // Each name keeps clear of the VS medal in the middle: a long single word is made smaller instead of running into it.
      const room = W * 0.3;
      const fit = fitText(ctx, tokens(name.toUpperCase()), room, 2, (portrait ? 82 : 70) * u * textScale, (sz) => `900 ${sz}px ${SANS}`);
      ctx.font = `900 ${fit.size}px ${SANS}`;
      const widest = Math.max(...fit.lines.map((line) => ctx.measureText(line.map((tk) => tk.word).join(" ")).width));
      if (widest > room) fit.size *= room / widest;
      ctx.font = `900 ${fit.size}px ${SANS}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      ctx.lineJoin = "round";
      fit.lines.forEach((line, i) => {
        const s = line.map((tk) => tk.word).join(" ");
        const y = H * 0.5 + fit.size * (0.6 + i * 1.08);
        ctx.strokeStyle = "#000000";
        ctx.lineWidth = fit.size * 0.16;
        ctx.strokeText(s, cx, y);
        ctx.fillStyle = "#ffffff";
        ctx.fillText(s, cx, y);
      });
    }
  }
  // The lightning between them.
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.strokeStyle = "#ffffff";
  ctx.lineJoin = "round";
  const seed = Math.floor(age * 12);
  ctx.shadowColor = "#bfe9ff";
  ctx.shadowBlur = 30 * u;
  lightning(ctx, W / 2, H, u, seed, 9 * u);
  ctx.shadowBlur = 0;
  lightning(ctx, W / 2, H, u, seed, 3 * u);
  ctx.restore();
  // The VS medal slams in a moment later.
  const k = backOut((age - 0.22) / 0.3);
  if (k > 0.01) {
    const r = 92 * u;
    ctx.save();
    ctx.translate(W / 2, H * 0.5);
    ctx.scale(k * (1 + 0.6 * (1 - clamp01((age - 0.22) / 0.3))), k * (1 + 0.6 * (1 - clamp01((age - 0.22) / 0.3))));
    ctx.rotate(-0.08);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = "#0b0b0d";
    ctx.shadowColor = "rgba(255,255,255,0.6)";
    ctx.shadowBlur = 30 * u;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 7 * u;
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();
    ctx.font = `900 italic ${r * 0.95}px ${SANS}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#ffffff";
    ctx.fillText("VS", -2 * u, 4 * u);
    ctx.restore();
  }
  // The kicker on top, the line under it at the bottom.
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (frame.label.trim()) {
    const fit = fitText(ctx, tokens(frame.label.toUpperCase()), W * 0.86, 1, (portrait ? 64 : 52) * u * textScale, (sz) => `900 ${sz}px ${SANS}`);
    ctx.font = `900 ${fit.size}px ${SANS}`;
    const y = portrait ? H * 0.2 : H * 0.12;
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#000000";
    ctx.lineWidth = fit.size * 0.16;
    const s = fit.lines.map((l) => l.map((tk) => tk.word).join(" ")).join(" ");
    ctx.strokeText(s, W / 2, y);
    ctx.fillStyle = VS_RIGHT;
    ctx.fillText(s, W / 2, y);
  }
  if (sub) {
    // Low in the picture, but above the app's caption block and left of its buttons.
    const base = safe?.active ? Math.min(H * 0.8, H - safe.bottom - 130 * u) : portrait ? H * 0.8 : H * 0.88;
    const lane = laneAt(safe, W, base, 0, u, 0.84);
    const fit = fitText(ctx, tokens(sub), lane.max, 2, (portrait ? 44 : 38) * u * textScale, (sz) => `800 ${sz}px ${SANS}`);
    ctx.font = `800 ${fit.size}px ${SANS}`;
    ctx.fillStyle = "#ffffff";
    fit.lines.forEach((line, i) => ctx.fillText(line.map((tk) => tk.word).join(" "), lane.cx, base + i * fit.size * 1.2));
  }
  ctx.restore();
}
