// Pop captions: the subtitle style of fast short videos. One to three words stand big in the lower third, heavy white letters with a
// dark edge and no box; each new chunk pops in at once (a quick overshoot), the word being said is in the key colour, the words
// still to come are dimmed. The planner (captionFlow.ts, POP_CHARS) cuts the text into chunks of about 20 characters and times
// them by speaking pace, so the picture never shows a long sentence to read: a glance takes in the whole chunk.
// Drawn by the viral kit over every look (the looks draw no subtitle of their own for this style).
import { backOut, clamp01, SANS } from "./draw2d";
import type { SafeArea } from "./safeZones";
import type { Frame } from "./timeline";

/** Where a text of height h at y may sit and how wide it may be (beside the apps' button column when it reaches down there). */
type Lane = (y: number, h: number, share: number) => { cx: number; max: number };
type Tone = "plain" | "gold" | "coral";

const CORAL = "#ef6a4c";

/** Words of a chunk with the tone their *star* or ~tilde~ marks give them. */
export function popWords(text: string): { word: string; tone: Tone }[] {
  const out: { word: string; tone: Tone }[] = [];
  let gold = false;
  let coral = false;
  for (const part of text.split(/([*~])/)) {
    if (part === "*") gold = !gold;
    else if (part === "~") coral = !coral;
    else
      for (const w of part.split(/\s+/)) {
        if (!w) continue;
        if (/^[.,!?:;…"»”')]+$/.test(w) && out.length) out[out.length - 1].word += w;
        else out.push({ word: w, tone: coral ? "coral" : gold ? "gold" : "plain" });
      }
  }
  return out;
}

/** The second (0..1 of the chunk's speaking time) at which each word starts: longer words take longer to say. */
export function wordStarts(words: { word: string }[]): number[] {
  const w = words.map((x) => x.word.replace(/[^\p{L}\p{N}]/gu, "").length + 2);
  const sum = w.reduce((s, x) => s + x, 0) || 1;
  let acc = 0;
  return w.map((x) => {
    const at = acc / sum;
    acc += x;
    return at;
  });
}

/** Splits words into two lines of about equal length when they are too wide for one. */
export function popLines<T extends { word: string }>(words: T[]): T[][] {
  if (words.length < 2) return [words];
  const total = words.reduce((s, x) => s + x.word.length + 1, 0);
  let acc = 0;
  let cut = 1;
  for (let i = 0; i < words.length; i++) {
    acc += words[i].word.length + 1;
    if (acc >= total / 2) {
      cut = i + 1;
      break;
    }
  }
  cut = Math.min(words.length - 1, Math.max(1, cut));
  return [words.slice(0, cut), words.slice(cut)];
}

export function drawPopCaption(ctx: CanvasRenderingContext2D, frame: Frame, W: number, H: number, u: number, textScale: number, quiet: number, captionY: number | undefined, key: string, safe: SafeArea | undefined, lane: Lane): void {
  const words = popWords(frame.text.text);
  if (!words.length) return;
  const portrait = H / W > 1.4;
  const age = frame.text.age;
  const speak = Math.max(0.25, frame.text.dur);
  const starts = wordStarts(words);
  const now = clamp01(age / speak);
  let current = 0;
  starts.forEach((s, i) => {
    if (now >= s - 0.02) current = i;
  });
  let size = (portrait ? 92 : 70) * u * textScale;
  const font = (sz: number) => `900 ${sz}px ${SANS}`;
  const cy = captionY ?? (safe?.active ? H - safe.bottom - 130 * u : portrait ? H - 560 * u : H - 150 * u);
  const room = lane(cy, size * 1.3, 0.92);
  ctx.save();
  ctx.font = font(size);
  const space = size * 0.28;
  const widthOf = (list: { word: string }[]) => list.reduce((s, x, k) => s + ctx.measureText(x.word).width + (k ? space : 0), 0);
  // One line when it fits at a good size, else two balanced lines, else shrink.
  let lines = [words];
  if (widthOf(words) > room.max * 1.02 && words.length > 1) lines = popLines(words);
  const widest = Math.max(...lines.map(widthOf));
  if (widest > room.max) {
    size *= room.max / widest;
    ctx.font = font(size);
  }
  const pop = backOut(age / 0.13);
  const scale = 0.78 + 0.22 * pop;
  ctx.globalAlpha = quiet * frame.text.alpha * clamp01(age / 0.04 + 0.35);
  ctx.translate(room.cx, cy);
  ctx.scale(scale, scale);
  ctx.rotate(((Math.round(frame.text.run * 10) % 3) - 1) * 0.012);
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.lineJoin = "round";
  ctx.lineWidth = size * 0.17;
  ctx.shadowColor = "rgba(0,0,0,0.5)";
  ctx.shadowBlur = size * 0.2;
  const lineH = size * 1.08;
  let n = 0;
  lines.forEach((line, li) => {
    ctx.font = font(size);
    let x = -widthOf(line) / 2;
    const y = (li - (lines.length - 1) / 2) * lineH;
    for (const w of line) {
      const tw = ctx.measureText(w.word).width;
      const said = n <= current;
      const speaking = n === current && words.length > 1;
      const fill = w.tone === "gold" ? key : w.tone === "coral" ? CORAL : speaking ? key : "#ffffff";
      ctx.strokeStyle = "rgba(8,8,10,0.95)";
      ctx.shadowColor = "transparent";
      ctx.strokeText(w.word, x, y);
      ctx.globalAlpha = quiet * frame.text.alpha * (said ? 1 : 0.55) * clamp01(age / 0.04 + 0.35);
      ctx.fillStyle = fill;
      ctx.fillText(w.word, x, y);
      x += tw + space;
      n++;
    }
  });
  ctx.restore();
}
