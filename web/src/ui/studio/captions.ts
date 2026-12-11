// The free subtitle track: lines with their own start and end, independent of
// the scenes, for a voice-over that does not keep to the move rhythm. Reads and
// writes SRT (YouTube, CapCut, Premiere and Whisper all speak it) and turns the
// scene texts into a track to fine-tune. Pure, tested without a browser.
import { newId, type Caption, type StudioProject } from "./model";
import { planCues } from "./captionFlow";
import { textParts, type Timeline } from "./timeline";

const TIME = /(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})/;

function seconds(stamp: string): number | null {
  const m = stamp.match(TIME);
  if (!m) return null;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4].padEnd(3, "0")) / 1000;
}

/** Reads SRT (and WebVTT, which differs only in its header and the dot in the times). Broken blocks are skipped. */
export function parseSrt(text: string): Caption[] {
  const out: Caption[] = [];
  const blocks = text.replace(/^﻿/, "").replace(/\r/g, "").split(/\n\s*\n/);
  for (const block of blocks) {
    const lines = block.split("\n").filter((l) => l.trim() !== "");
    const at = lines.findIndex((l) => l.includes("-->"));
    if (at < 0) continue;
    const [a, b] = lines[at].split("-->");
    const start = seconds(a);
    const end = seconds(b);
    if (start === null || end === null || end <= start) continue;
    // Formatting tags (<i>, <b>, {\an8}) are not drawn: italics become the studio's *highlight*.
    const words = lines
      .slice(at + 1)
      .join(" ")
      .replace(/<\/?(i|em)>/gi, "*")
      .replace(/<[^>]+>/g, "")
      .replace(/\{\\[^}]*\}/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (words) out.push({ id: newId("c"), start, end, text: words });
  }
  return out.sort((x, y) => x.start - y.start);
}

function stamp(s: number): string {
  const ms = Math.max(0, Math.round(s * 1000));
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const sec = Math.floor((ms % 60000) / 1000);
  const pad = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${pad(h)}:${pad(m)}:${pad(sec)},${pad(ms % 1000, 3)}`;
}

/** SRT for an upload next to the video (YouTube shows it as switchable subtitles). Highlight stars are dropped. */
export function toSrt(captions: Caption[]): string {
  return captions
    .filter((c) => c.text.trim())
    .map((c, i) => `${i + 1}\n${stamp(c.start)} --> ${stamp(c.end)}\n${c.text.replace(/[*~]/g, "").replace(/\|/g, " ").trim()}\n`)
    .join("\n");
}

/** A track from one text per scene, planned like the on-screen subtitles: phrases by reading time, no gaps (captionFlow.ts). */
function trackFrom(timeline: Timeline, short: boolean, textOf: (c: Timeline["scenes"][number]) => string, cards: boolean): Caption[] {
  const scenes = timeline.scenes
    .map((c) => ({ start: c.start, dur: c.dur, text: cards || c.scene.card === "none" ? textOf(c) : "", card: false }));
  return planCues(scenes, timeline.scenesEnd, { mode: short ? "short" : "lesson", pages: (x) => textParts(x, short) }).map((q) => ({ id: newId("c"), start: round(q.start), end: round(q.end), text: q.text }));
}

/** The scene texts as a track (cards keep their own text). */
export function captionsFromScenes(timeline: Timeline, short: boolean): Caption[] {
  return trackFrom(timeline, short, (c) => c.scene.text, false);
}

/** The speaker notes as a track (what is said becomes what is read). */
export function captionsFromSpeech(timeline: Timeline, short: boolean): Caption[] {
  return trackFrom(timeline, short, (c) => c.scene.speech, true);
}

const round = (s: number) => Math.round(s * 100) / 100;

/** Gaps shorter than this between two lines of the free track are bridged: the earlier line stays until the next one. */
export const BRIDGE_GAP = 0.6;

/**
 * The line on screen at second t (the later one when two overlap). A short gap before the next line is bridged by the
 * line before it, so a hand-timed track does not blink off between two lines that belong together.
 */
export function captionAt(captions: readonly Caption[] | undefined, tk: number, bridge = 0): Caption | null {
  if (!captions?.length) return null;
  let hit: Caption | null = null;
  let last: Caption | null = null;
  let next: Caption | null = null;
  for (const c of captions) {
    if (c.start > tk) {
      next = c;
      break;
    }
    if (tk < c.end) hit = c;
    last = c;
  }
  if (hit || !bridge || !last || !next) return hit;
  return next.start - last.end <= bridge && tk >= last.end ? last : null;
}

/** Puts a line in at second t: the gap up to the next line, at most `len` seconds. */
export function insertCaption(captions: readonly Caption[], tk: number, text = "", len = 2.5): Caption[] {
  const next = captions.find((c) => c.start > tk + 0.05);
  const end = Math.max(tk + 0.1, Math.min(tk + len, next ? next.start - 0.05 : tk + len));
  return [...captions, { id: newId("c"), start: round(tk), end: round(end), text }].sort((a, b) => a.start - b.start);
}

/** Moves every line by `delta` seconds (the voice starts later than the picture), never before 0. */
export function shiftCaptions(captions: readonly Caption[], delta: number): Caption[] {
  return captions.map((c) => ({ ...c, start: round(Math.max(0, c.start + delta)), end: round(Math.max(0.1, c.end + delta)) }));
}

/** The track of a project (empty when there is none). */
export const trackOf = (p: StudioProject): Caption[] => p.captions ?? [];
