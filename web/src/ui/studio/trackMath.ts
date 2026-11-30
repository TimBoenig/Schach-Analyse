// Pure helpers of the editor's multi-track timeline (EditTimeline.tsx): ruler steps,
// stacking of layers that overlap, dragging subtitle lines and layers, waveform peaks.
// Kept free of the DOM so they can be tested.
import type { Caption, Overlay, StudioProject } from "./model";
import { overlayWindow } from "./overlays";
import type { Timeline } from "./timeline";

/** Longest scene the timeline lets you drag to. */
export const MAX_SCENE_SECONDS = 30;

/** The length a drag lands on: on the grid (a beat in the reel look, else 0.1 s), never below one step or beyond the maximum. */
export function snapLength(seconds: number, beat: number): number {
  const step = beat || 0.1;
  const min = beat || 0.5;
  const v = Math.round(seconds / step) * step;
  return Math.round(Math.min(MAX_SCENE_SECONDS, Math.max(min, v)) * 1000) / 1000;
}

/** Seconds between labelled ruler marks, so labels stay at least ~70 px apart at this zoom. */
export function rulerStep(pxPerSecond: number): number {
  const steps = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300];
  return steps.find((s) => s * pxPerSecond >= 70) ?? 600;
}

/** "1:05.3": minutes, seconds and tenths, like the timecode of an editing program. */
export function timecode(seconds: number, tenths = true): string {
  const s = Math.max(0, seconds);
  const m = Math.floor(s / 60);
  const rest = s - m * 60;
  return tenths ? `${m}:${rest.toFixed(1).padStart(4, "0")}` : `${m}:${String(Math.floor(rest)).padStart(2, "0")}`;
}

/** Index of the scene playing at second t (the last one at or after the end). */
export function sceneAt(timeline: Timeline, t: number): number {
  const list = timeline.scenes;
  if (!list.length) return -1;
  for (let i = 0; i < list.length; i++) if (t < list[i].start + list[i].dur) return i;
  return list.length - 1;
}

/** Puts overlapping blocks into rows (first row that is free), so none hides another. */
export function stackRows(items: { start: number; end: number }[]): number[] {
  const ends: number[] = [];
  return items.map((it) => {
    let row = ends.findIndex((e) => e <= it.start + 1e-6);
    if (row < 0) {
      row = ends.length;
      ends.push(it.end);
    } else ends[row] = it.end;
    return row;
  });
}

export type DragPart = "body" | "start" | "end";

const snap = (x: number, step: number) => Math.round(x / step) * step;
const round = (x: number) => Math.round(x * 1000) / 1000;

/**
 * A subtitle line after dragging by `dt` seconds: the body moves the whole line, an edge trims it.
 * The line stays inside the video and at least 0.2 s long; times land on a 0.05 s grid.
 */
export function dragCaption(c: Caption, part: DragPart, dt: number, total: number): Pick<Caption, "start" | "end"> {
  const len = c.end - c.start;
  const min = 0.2;
  if (part === "body") {
    const start = Math.min(Math.max(0, snap(c.start + dt, 0.05)), Math.max(0, total - len));
    return { start: round(start), end: round(start + len) };
  }
  if (part === "start") return { start: round(Math.min(Math.max(0, snap(c.start + dt, 0.05)), c.end - min)), end: c.end };
  return { start: c.start, end: round(Math.max(c.start + min, Math.min(total, snap(c.end + dt, 0.05)))) };
}

/**
 * A layer after dragging in the timeline. Layers belong to scenes (they follow the moves when timings change),
 * so a drag moves them by whole scenes; dragging the start edge also sets the delay into the scene, to the 0.1 s.
 */
export function dragOverlay(o: Overlay, project: StudioProject, timeline: Timeline, part: DragPart, t0: number, t1: number): Pick<Overlay, "from" | "to" | "delay"> {
  const ids = project.scenes.map((s) => s.id);
  const a = ids.indexOf(o.from);
  const b = Math.max(a, ids.indexOf(o.to));
  if (a < 0) return { from: o.from, to: o.to, delay: o.delay };
  const at = sceneAt(timeline, Math.max(0, t1));
  if (part === "body") {
    const d = Math.max(-a, Math.min(ids.length - 1 - b, at - sceneAt(timeline, Math.max(0, t0))));
    return { from: ids[a + d], to: ids[b + d], delay: o.delay };
  }
  if (part === "end") return { from: o.from, to: ids[Math.max(a, at)], delay: o.delay };
  const i = Math.min(at, b);
  const c = timeline.scenes[i];
  const delay = c ? Math.max(0, Math.min(c.dur - 0.2, Math.round((t1 - c.start) * 10) / 10)) : 0;
  return { from: ids[i], to: ids[b], delay };
}

/** Start and end second of every layer, or null for a layer whose scene is gone. */
export function layerSpans(project: StudioProject, timeline: Timeline): ({ start: number; end: number } | null)[] {
  return (project.overlays ?? []).map((o) => {
    const w = overlayWindow(o, project, timeline);
    return w ? { start: w[0], end: w[1] } : null;
  });
}

/** Loudness peaks of a sound (0..1) in `buckets` slices, for drawing its waveform. */
export function peaks(data: Float32Array, buckets: number): Float32Array {
  const out = new Float32Array(Math.max(0, buckets));
  if (!data.length || buckets <= 0) return out;
  const per = data.length / buckets;
  let top = 0;
  for (let b = 0; b < buckets; b++) {
    const from = Math.floor(b * per);
    const to = Math.min(data.length, Math.floor((b + 1) * per));
    // Every sample in short slices, a stride in long ones: a 10-minute voice has 26 million samples.
    const stride = Math.max(1, Math.floor((to - from) / 400));
    let m = 0;
    for (let i = from; i < to; i += stride) {
      const v = Math.abs(data[i]);
      if (v > m) m = v;
    }
    out[b] = m;
    if (m > top) top = m;
  }
  if (top > 0) for (let b = 0; b < buckets; b++) out[b] /= top;
  return out;
}
