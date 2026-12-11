// Editing operations of the multi-track timeline, written after the behaviour of a desktop editing program:
// moving clips along and between tracks, trimming both ends, slicing at the playhead (keep both sides, keep the left
// or the right side, with or without ripple), ripple delete, closing gaps, nudging, aligning, copy and paste,
// track management (add, remove, reorder, rename, lock, mute, hide), markers and snapping to edges.
// Everything here is pure (project in, project out) so the timeline UI stays thin and the rules are testable.
import { moveTokens, newId, type Caption, type Engage, type Scene, type StudioProject } from "./model";
import type { SfxCue } from "./sfx";
import type { Timeline } from "./timeline";
import { overlayWindow } from "./overlays";
import { clipEnd, clipLength, clipSpeed, MAX_TRACKS, type Marker, type Track, type TrackClip, type TrackKind, type TrackTransition } from "./tracks";
import { t } from "../../i18n";

// ---------------------------------------------------------------- items and lanes

/** Things on the timeline that can be selected besides scenes. */
export type ItemKind = "clip" | "cap" | "sfx" | "engage" | "trans" | "layer";
export interface ItemRef {
  kind: ItemKind;
  id: string;
}

/** The built-in lanes: their lock/mute/hide lives in project.lanes. */
export type LaneId = "scenes" | "caps" | "layers" | "sfx" | "engage" | "voice" | "music";
export const LANE_IDS: LaneId[] = ["scenes", "caps", "layers", "sfx", "engage", "voice", "music"];
export type TrackFlag = "locked" | "muted" | "hidden";

const r3 = (x: number) => Math.round(x * 1000) / 1000;
const MIN_CLIP = 0.1;
const MIN_CAP = 0.2;

export const sameRef = (a: ItemRef, b: ItemRef) => a.kind === b.kind && a.id === b.id;
export const hasRef = (list: ItemRef[], r: ItemRef) => list.some((x) => sameRef(x, r));

/** Lane of a built-in item kind (free clips and transitions sit on free tracks instead). */
export function laneOf(kind: ItemKind): LaneId | null {
  return kind === "cap" ? "caps" : kind === "sfx" ? "sfx" : kind === "engage" ? "engage" : kind === "layer" ? "layers" : null;
}

export const trackOf = (p: StudioProject, id: string): Track | undefined => (p.tracks ?? []).find((tr) => tr.id === id);

/** Locked: the item cannot be moved, trimmed, sliced or deleted. */
export function isLocked(p: StudioProject, r: ItemRef): boolean {
  if (r.kind === "clip") {
    const c = (p.clips ?? []).find((x) => x.id === r.id);
    return !c || Boolean(trackOf(p, c.track)?.locked);
  }
  if (r.kind === "trans") {
    const w = (p.transitions ?? []).find((x) => x.id === r.id);
    return !w || Boolean(trackOf(p, w.track)?.locked);
  }
  const lane = laneOf(r.kind);
  return Boolean(lane && p.lanes?.[lane]?.locked);
}

export const laneFlag = (p: StudioProject, lane: LaneId, flag: TrackFlag): boolean => Boolean(p.lanes?.[lane]?.[flag]);

/** Start and end second of an item, or null when it is gone. */
export function spanOf(p: StudioProject, tl: Timeline, r: ItemRef): [number, number] | null {
  switch (r.kind) {
    case "clip": {
      const c = (p.clips ?? []).find((x) => x.id === r.id);
      return c ? [c.position, clipEnd(c)] : null;
    }
    case "trans": {
      const w = (p.transitions ?? []).find((x) => x.id === r.id);
      return w ? [w.position, w.position + w.duration] : null;
    }
    case "cap": {
      const c = (p.captions ?? []).find((x) => x.id === r.id);
      return c ? [c.start, c.end] : null;
    }
    case "sfx": {
      const s = (p.sfx ?? []).find((x) => x.id === r.id);
      return s ? [s.at, s.at + 0.6] : null;
    }
    case "engage": {
      const e = (p.engage ?? []).find((x) => x.id === r.id);
      return e ? [e.at, e.at + e.dur] : null;
    }
    case "layer": {
      const o = (p.overlays ?? []).find((x) => x.id === r.id);
      return o ? overlayWindow(o, p, tl) : null;
    }
  }
}

/** Every selectable item (Ctrl+A), locked ones left out. */
export function allItems(p: StudioProject, tl: Timeline): ItemRef[] {
  const out: ItemRef[] = [
    ...(p.clips ?? []).map((c) => ({ kind: "clip" as const, id: c.id })),
    ...(p.transitions ?? []).map((w) => ({ kind: "trans" as const, id: w.id })),
    ...(p.captions ?? []).map((c) => ({ kind: "cap" as const, id: c.id })),
    ...(p.sfx ?? []).map((s) => ({ kind: "sfx" as const, id: s.id })),
    ...(p.engage ?? []).map((e) => ({ kind: "engage" as const, id: e.id })),
    ...(p.overlays ?? []).map((o) => ({ kind: "layer" as const, id: o.id })),
  ];
  return out.filter((r) => !isLocked(p, r) && spanOf(p, tl, r));
}

/** Items under the playhead (D selects them). */
export function itemsAt(p: StudioProject, tl: Timeline, at: number): ItemRef[] {
  return allItems(p, tl).filter((r) => {
    const s = spanOf(p, tl, r);
    return s && s[0] <= at + 1e-6 && at < s[1] - 1e-6;
  });
}

// ---------------------------------------------------------------- snapping

/** Pixels within which an edge jumps onto a target, as in editing programs. */
export const SNAP_PX = 12;

/**
 * Seconds a dragged edge can snap to: the start, the end, the playhead, markers, scene seams, and the edges of every
 * clip, transition, subtitle line, layer, effect sound and call (items in `ignore` are the ones being dragged).
 */
export function snapTargets(p: StudioProject, tl: Timeline, o: { playhead?: number; ignore?: ItemRef[]; beats?: boolean } = {}): number[] {
  const set = new Set<number>([0, r3(tl.total)]);
  if (o.playhead !== undefined) set.add(r3(o.playhead));
  for (const m of p.markers ?? []) set.add(r3(m.at));
  for (const c of tl.scenes) set.add(r3(c.start + c.dur));
  const ignore = o.ignore ?? [];
  for (const r of allItemsRaw(p)) {
    if (hasRef(ignore, r)) continue;
    const s = spanOf(p, tl, r);
    if (!s) continue;
    set.add(r3(s[0]));
    if (r.kind !== "sfx") set.add(r3(s[1]));
  }
  if (o.beats && tl.grid) {
    const g = tl.grid;
    for (let i = Math.ceil(-g.offset / g.period); ; i++) {
      const b = g.offset + i * g.period;
      if (b > tl.total || set.size > 5000) break;
      set.add(r3(b));
    }
  }
  return [...set].sort((a, b) => a - b);
}

function allItemsRaw(p: StudioProject): ItemRef[] {
  return [
    ...(p.clips ?? []).map((c) => ({ kind: "clip" as const, id: c.id })),
    ...(p.transitions ?? []).map((w) => ({ kind: "trans" as const, id: w.id })),
    ...(p.captions ?? []).map((c) => ({ kind: "cap" as const, id: c.id })),
    ...(p.sfx ?? []).map((s) => ({ kind: "sfx" as const, id: s.id })),
    ...(p.engage ?? []).map((e) => ({ kind: "engage" as const, id: e.id })),
    ...(p.overlays ?? []).map((o) => ({ kind: "layer" as const, id: o.id })),
  ];
}

/** The nearest target within the tolerance, or null. */
export function nearest(x: number, targets: number[], pps: number, tolPx = SNAP_PX): number | null {
  const tol = tolPx / Math.max(1e-6, pps);
  let best: number | null = null;
  for (const v of targets) if (Math.abs(v - x) <= tol && (best === null || Math.abs(v - x) < Math.abs(best - x))) best = v;
  return best;
}

/** A whole selection moved by `dt`: either its left or its right edge lands on a target, whichever is closer. */
export function snapMove(left: number, right: number, dt: number, targets: number[], pps: number): { dt: number; hit: number | null } {
  const a = nearest(left + dt, targets, pps);
  const b = nearest(right + dt, targets, pps);
  const da = a === null ? Infinity : a - (left + dt);
  const db = b === null ? Infinity : b - (right + dt);
  if (!Number.isFinite(da) && !Number.isFinite(db)) return { dt, hit: null };
  return Math.abs(da) <= Math.abs(db) ? { dt: r3(dt + da), hit: a } : { dt: r3(dt + db), hit: b };
}

/**
 * A trimmed edge moved by `dt`. It snaps only when it travels towards the target and has covered at least the tolerance
 * (or the whole way), so an edge that starts on a target can still be pulled off it.
 */
export function snapEdge(edge: number, dt: number, targets: number[], pps: number): { dt: number; hit: number | null } {
  const hit = nearest(edge + dt, targets, pps);
  if (hit === null) return { dt, hit: null };
  const dist = hit - edge;
  if (Math.abs(dist) > 1e-6) {
    if (Math.abs(dt) < 1e-6 || dt * dist < 0) return { dt, hit: null };
    if (Math.abs(dt) + 1e-6 < Math.min(Math.abs(dist), SNAP_PX / pps)) return { dt, hit: null };
  }
  return { dt: r3(dist), hit };
}

/** Every edit point (starts and ends of scenes and items), for jumping the playhead to the previous/next edit. */
export function editPoints(p: StudioProject, tl: Timeline): number[] {
  return snapTargets(p, tl);
}

export function stepEdit(p: StudioProject, tl: Timeline, at: number, dir: 1 | -1): number {
  const pts = editPoints(p, tl);
  if (dir > 0) return pts.find((x) => x > at + 1e-3) ?? tl.total;
  return [...pts].reverse().find((x) => x < at - 1e-3) ?? 0;
}

// ---------------------------------------------------------------- moving and trimming

/**
 * The selection moved by `dt` seconds and `dTrack` free tracks (clips and transitions only). Nothing moves before 0;
 * locked items stay; a clip whose target track is locked or of another kind stays on its own track.
 * Layers belong to scenes and are moved by the timeline with dragOverlay, not here.
 */
export function moveItems(p: StudioProject, refs: ItemRef[], dt: number, dTrack = 0, tl?: Timeline): StudioProject {
  const live = refs.filter((r) => r.kind !== "layer" && !isLocked(p, r));
  if (!live.length) return p;
  // Clamp so the leftmost item lands at 0 at the earliest (the whole selection keeps its spacing).
  const pick = (kind: ItemKind) => new Set(live.filter((r) => r.kind === kind).map((r) => r.id));
  const clips = pick("clip");
  // Linked partners (a film and its detached sound) go along in time but stay on their own track.
  const along = linkedTo(p, clips);
  let min = Infinity;
  for (const r of [...live, ...[...along].map((id): ItemRef => ({ kind: "clip", id }))]) {
    const s = tl ? spanOf(p, tl, r) : spanNoTl(p, r);
    if (s) min = Math.min(min, s[0]);
  }
  if (Number.isFinite(min)) dt = Math.max(dt, -min);
  const shift = (id: string) => (dTrack ? shiftTrack(p, id, dTrack) : id);
  const trans = pick("trans");
  const caps = pick("cap");
  const sfx = pick("sfx");
  const eng = pick("engage");
  return {
    ...p,
    ...(clips.size ? { clips: (p.clips ?? []).map((c) => (clips.has(c.id) ? { ...c, position: r3(c.position + dt), track: shift(c.track) } : along.has(c.id) ? { ...c, position: r3(c.position + dt) } : c)) } : {}),
    ...(trans.size ? { transitions: (p.transitions ?? []).map((w) => (trans.has(w.id) ? { ...w, position: r3(w.position + dt), track: shift(w.track) } : w)) } : {}),
    ...(caps.size ? { captions: (p.captions ?? []).map((c) => (caps.has(c.id) ? { ...c, start: r3(c.start + dt), end: r3(c.end + dt) } : c)).sort((a, b) => a.start - b.start) } : {}),
    ...(sfx.size ? { sfx: (p.sfx ?? []).map((s) => (sfx.has(s.id) ? { ...s, at: r3(s.at + dt) } : s)).sort((a, b) => a.at - b.at) } : {}),
    ...(eng.size ? { engage: (p.engage ?? []).map((e) => (eng.has(e.id) ? { ...e, at: r3(e.at + dt) } : e)) } : {}),
  };
}

/** Ids of unlocked clips linked to any of `ids` (not in `ids` themselves). */
export function linkedTo(p: StudioProject, ids: Set<string>): Set<string> {
  const links = new Set((p.clips ?? []).filter((c) => ids.has(c.id) && c.link).map((c) => c.link));
  return new Set((p.clips ?? []).filter((c) => c.link && links.has(c.link) && !ids.has(c.id) && !trackOf(p, c.track)?.locked).map((c) => c.id));
}

/** Links clips so they move together (`on`), or unlinks them and every clip linked with them. */
export function linkClips(p: StudioProject, ids: string[], on: boolean): StudioProject {
  const set = new Set(ids);
  const links = new Set((p.clips ?? []).filter((c) => set.has(c.id) && c.link).map((c) => c.link));
  const link = newId("l");
  return {
    ...p,
    clips: (p.clips ?? []).map((c) => {
      if (on) return set.has(c.id) || (c.link && links.has(c.link)) ? { ...c, link } : c;
      if (!c.link || !links.has(c.link)) return c;
      const { link: _gone, ...rest } = c;
      return rest;
    }),
  };
}

/** The track `d` places below (+) or above (-) among the tracks of the same kind, or `id` when that one is missing or locked. */
export function shiftTrack(p: StudioProject, id: string, d: number): string {
  const own = trackOf(p, id);
  if (!own || !d) return id;
  const same = (p.tracks ?? []).filter((x) => x.kind === own.kind);
  const to = same[same.indexOf(own) + d];
  return to && !to.locked ? to.id : id;
}

function spanNoTl(p: StudioProject, r: ItemRef): [number, number] | null {
  if (r.kind === "layer") return null;
  return spanOf(p, { scenes: [], total: 0, scenesEnd: 0, flip: false, sounds: [] }, r);
}

/** How far a dragged selection may go: never before 0 (for the snapping preview). */
export function clampMove(p: StudioProject, tl: Timeline, refs: ItemRef[], dt: number): number {
  let min = Infinity;
  for (const r of refs) {
    const s = spanOf(p, tl, r);
    if (s) min = Math.min(min, s[0]);
  }
  return Number.isFinite(min) ? Math.max(dt, -min) : dt;
}

/**
 * A free clip trimmed at one edge by `dt`. The left edge moves the clip's start on the timeline and its in-point
 * together (the picture stays where it is in time); the in-point never goes before the file's start and the out-point
 * never past its end (`mediaDur`, 0 = unlimited, e.g. a still picture). A clip keeps at least 0.1 s.
 */
export function trimClip(c: TrackClip, edge: "start" | "end", dt: number, mediaDur = 0): TrackClip {
  if (edge === "start") {
    // dt is timeline seconds; the in-point moves by source seconds (a clip at 2x covers two source seconds per second).
    const spd = clipSpeed(c);
    let d = Math.max(dt, -c.start / spd, -c.position);
    d = Math.min(d, clipLength(c) - MIN_CLIP);
    return { ...c, position: r3(c.position + d), start: r3(c.start + d * spd) };
  }
  let end = c.end + dt * clipSpeed(c);
  if (mediaDur > 0) end = Math.min(end, mediaDur);
  end = Math.max(end, c.start + MIN_CLIP);
  return { ...c, end: r3(end) };
}

/** A transition trimmed at one edge (at least 0.1 s, never before 0). */
export function trimTransition(w: TrackTransition, edge: "start" | "end", dt: number): TrackTransition {
  if (edge === "start") {
    const d = Math.min(Math.max(dt, -w.position), w.duration - MIN_CLIP);
    return { ...w, position: r3(w.position + d), duration: r3(w.duration - d) };
  }
  return { ...w, duration: r3(Math.max(MIN_CLIP, w.duration + dt)) };
}

/** Slip: the clip's picture slides inside it (in and out move together), its place on the timeline stays. */
export function slipClip(c: TrackClip, dt: number, mediaDur = 0): TrackClip {
  let d = Math.max(dt, -c.start);
  if (mediaDur > 0) d = Math.min(d, mediaDur - c.end);
  return { ...c, start: r3(c.start + d), end: r3(c.end + d) };
}

/** An engagement call trimmed at one edge (0.8 to 12 s). */
export function trimEngage(e: Engage, edge: "start" | "end", dt: number): Engage {
  if (edge === "start") {
    const d = Math.min(Math.max(dt, -e.at), e.dur - 0.8);
    return { ...e, at: r3(e.at + d), dur: r3(Math.min(12, e.dur - d)) };
  }
  return { ...e, dur: r3(Math.min(12, Math.max(0.8, e.dur + dt))) };
}

// ---------------------------------------------------------------- slicing

export type SliceMode = "both" | "left" | "right";

/** A subtitle line cut at second `at`: the words are shared out by time, so each side keeps the words spoken there. */
export function splitCaption(c: Caption, at: number): [Caption, Caption] | null {
  if (at <= c.start + MIN_CAP / 2 || at >= c.end - MIN_CAP / 2) return null;
  const words = c.text.split(/\s+/).filter(Boolean);
  const share = (at - c.start) / (c.end - c.start);
  const k = words.length > 1 ? Math.min(words.length - 1, Math.max(1, Math.round(words.length * share))) : words.length;
  return [
    { ...c, end: r3(at), text: words.slice(0, k).join(" ") },
    { ...c, id: newId("c"), start: r3(at), text: words.slice(k).join(" ") || c.text },
  ];
}

/**
 * Slices the given items (or, with `refs` = null, every unlocked item) where they cross second `at`.
 * "both" splits them in two, "left" keeps the part before the cut, "right" the part after. With ripple, the removed
 * part's time is taken out of that track: everything after the cut on the same track moves left by it.
 */
export function sliceItems(p: StudioProject, tl: Timeline, refs: ItemRef[] | null, at: number, mode: SliceMode, ripple = false): StudioProject {
  const list = (refs ?? allItems(p, tl)).filter((r) => !isLocked(p, r));
  const crosses = (r: ItemRef) => {
    const s = spanOf(p, tl, r);
    return s !== null && s[0] + 1e-6 < at && at < s[1] - 1e-6;
  };
  const cut = list.filter(crosses);
  if (!cut.length) return p;
  let out = p;
  // Ripple per track: the time removed after the cut on each free track / lane.
  const removed = new Map<string, number>();
  const note = (key: string, d: number) => removed.set(key, Math.max(removed.get(key) ?? 0, d));
  for (const r of cut) {
    if (r.kind === "clip") {
      const clips = out.clips ?? [];
      const c = clips.find((x) => x.id === r.id);
      if (!c) continue;
      const local = at - c.position;
      const srcAt = c.start + local * clipSpeed(c);
      const left: TrackClip = { ...c, end: r3(srcAt) };
      const right: TrackClip = { ...structuredClone(c), id: mode === "right" ? c.id : newId("k"), position: r3(at), start: r3(srcAt) };
      // The new piece of a split leaves the link: only one part keeps moving with the linked sound.
      if (mode === "both") delete right.link;
      let next: TrackClip[];
      if (mode === "both") next = clips.flatMap((x) => (x.id === c.id ? [left, right] : [x]));
      else if (mode === "left") {
        next = clips.map((x) => (x.id === c.id ? left : x));
        if (ripple) note(c.track, clipEnd(c) - at);
      } else {
        next = clips.map((x) => (x.id === c.id ? (ripple ? { ...right, position: c.position } : right) : x));
        if (ripple) note(`${c.track}@${c.id}`, local);
      }
      out = { ...out, clips: next };
    } else if (r.kind === "trans") {
      const ws = out.transitions ?? [];
      const w = ws.find((x) => x.id === r.id);
      if (!w) continue;
      const local = at - w.position;
      const left = { ...w, duration: r3(local) };
      const right = { ...w, id: mode === "right" ? w.id : newId("w"), position: r3(at), duration: r3(w.duration - local) };
      const next = mode === "both" ? ws.flatMap((x) => (x.id === w.id ? [left, right] : [x])) : ws.map((x) => (x.id === w.id ? (mode === "left" ? left : ripple ? { ...right, position: w.position } : right) : x));
      if (ripple && mode !== "both") note(mode === "left" ? w.track : `${w.track}@${w.id}`, mode === "left" ? w.position + w.duration - at : local);
      out = { ...out, transitions: next };
    } else if (r.kind === "cap") {
      const caps = out.captions ?? [];
      const c = caps.find((x) => x.id === r.id);
      const parts = c && splitCaption(c, at);
      if (!c || !parts) continue;
      const [a, b] = parts;
      const next = mode === "both" ? caps.flatMap((x) => (x.id === c.id ? [a, b] : [x])) : caps.map((x) => (x.id === c.id ? (mode === "left" ? a : ripple ? { ...b, id: c.id, start: c.start, end: r3(c.start + (b.end - b.start)) } : { ...b, id: c.id }) : x));
      if (ripple && mode !== "both") note(mode === "left" ? "caps" : `caps@${c.id}`, mode === "left" ? c.end - at : at - c.start);
      out = { ...out, captions: next };
    } else if (r.kind === "engage") {
      const es = out.engage ?? [];
      const e = es.find((x) => x.id === r.id);
      if (!e) continue;
      const local = at - e.at;
      if (mode === "both") continue; // a call is one animation; cutting it in two would play it twice
      const next = es.map((x) => (x.id === e.id ? (mode === "left" ? { ...e, dur: r3(Math.max(0.8, local)) } : { ...e, at: ripple ? e.at : r3(at), dur: r3(Math.max(0.8, e.dur - local)) }) : x));
      out = { ...out, engage: next };
    }
  }
  // Ripple: close the removed time on each touched track, after the cut.
  for (const [key, d] of removed) {
    if (d <= 0) continue;
    const [lane, keep] = key.split("@");
    out = rippleShift(out, lane, at - (keep ? d : 0), d, keep ? [keep] : []);
  }
  return out;
}

/** Moves everything on one track (free track id or "caps") that starts at or after `from` left by `d` seconds. */
export function rippleShift(p: StudioProject, lane: string, from: number, d: number, except: string[] = []): StudioProject {
  const after = (x: number, id: string) => x >= from - 1e-6 && !except.includes(id);
  if (lane === "caps") return { ...p, captions: (p.captions ?? []).map((c) => (after(c.start, c.id) ? { ...c, start: r3(Math.max(0, c.start - d)), end: r3(Math.max(0.1, c.end - d)) } : c)) };
  if (lane === "sfx") return { ...p, sfx: (p.sfx ?? []).map((s) => (after(s.at, s.id) ? { ...s, at: r3(Math.max(0, s.at - d)) } : s)) };
  if (lane === "engage") return { ...p, engage: (p.engage ?? []).map((e) => (after(e.at, e.id) ? { ...e, at: r3(Math.max(0, e.at - d)) } : e)) };
  return {
    ...p,
    clips: (p.clips ?? []).map((c) => (c.track === lane && after(c.position, c.id) ? { ...c, position: r3(Math.max(0, c.position - d)) } : c)),
    transitions: (p.transitions ?? []).map((w) => (w.track === lane && after(w.position, w.id) ? { ...w, position: r3(Math.max(0, w.position - d)) } : w)),
  };
}

// ---------------------------------------------------------------- deleting and gaps

/** Track or lane key used for ripple and gaps. */
function laneKey(p: StudioProject, r: ItemRef): string | null {
  if (r.kind === "clip") return (p.clips ?? []).find((c) => c.id === r.id)?.track ?? null;
  if (r.kind === "trans") return (p.transitions ?? []).find((w) => w.id === r.id)?.track ?? null;
  return laneOf(r.kind);
}

/** Deletes the items (locked ones stay). Ripple delete also closes the hole: later items on the same track move left. */
export function deleteItems(p: StudioProject, tl: Timeline, refs: ItemRef[], ripple = false): StudioProject {
  const live = refs.filter((r) => !isLocked(p, r));
  if (!live.length) return p;
  const holes = ripple
    ? live
        .filter((r) => r.kind !== "layer")
        .map((r) => ({ lane: laneKey(p, r), span: spanOf(p, tl, r) }))
        .filter((h): h is { lane: string; span: [number, number] } => Boolean(h.lane && h.span))
        .sort((a, b) => b.span[0] - a.span[0])
    : [];
  const gone = (kind: ItemKind) => new Set(live.filter((r) => r.kind === kind).map((r) => r.id));
  const [clips, trans, caps, sfx, eng, lay] = (["clip", "trans", "cap", "sfx", "engage", "layer"] as ItemKind[]).map(gone);
  let out: StudioProject = {
    ...p,
    ...(clips.size ? { clips: (p.clips ?? []).filter((c) => !clips.has(c.id)) } : {}),
    ...(trans.size ? { transitions: (p.transitions ?? []).filter((w) => !trans.has(w.id)) } : {}),
    ...(caps.size ? { captions: (p.captions ?? []).filter((c) => !caps.has(c.id)) } : {}),
    ...(sfx.size ? { sfx: (p.sfx ?? []).filter((s) => !sfx.has(s.id)) } : {}),
    ...(eng.size ? { engage: (p.engage ?? []).filter((e) => !eng.has(e.id)) } : {}),
    ...(lay.size ? { overlays: (p.overlays ?? []).filter((o) => !lay.has(o.id)) } : {}),
  };
  // From the last hole backwards, so earlier shifts don't move the later holes.
  for (const h of holes) out = rippleShift(out, h.lane, h.span[1], h.span[1] - h.span[0]);
  return out;
}

/** Start and end seconds of what lies on one free track or lane, sorted. */
function laneSpans(p: StudioProject, lane: string): { id: string; start: number; end: number }[] {
  const out =
    lane === "caps"
      ? (p.captions ?? []).map((c) => ({ id: c.id, start: c.start, end: c.end }))
      : lane === "sfx"
        ? (p.sfx ?? []).map((s) => ({ id: s.id, start: s.at, end: s.at }))
        : lane === "engage"
          ? (p.engage ?? []).map((e) => ({ id: e.id, start: e.at, end: e.at + e.dur }))
          : [...(p.clips ?? []).filter((c) => c.track === lane).map((c) => ({ id: c.id, start: c.position, end: clipEnd(c) })), ...(p.transitions ?? []).filter((w) => w.track === lane).map((w) => ({ id: w.id, start: w.position, end: w.position + w.duration }))];
  return out.sort((a, b) => a.start - b.start);
}

/** The empty stretch on a track around second `at`, or null when something lies there. */
export function gapAt(p: StudioProject, lane: string, at: number): [number, number] | null {
  let start = 0;
  for (const s of laneSpans(p, lane)) {
    if (s.start > at + 1e-6) return s.start - start > 1e-3 ? [start, s.start] : null;
    start = Math.max(start, s.end);
    if (start > at) return null;
  }
  return null;
}

/** Removes the gap at `at` on a track: everything after it moves left (Remove Gap). */
export function removeGap(p: StudioProject, lane: string, at: number): StudioProject {
  const g = gapAt(p, lane, at);
  return g ? rippleShift(p, lane, g[1], g[1] - g[0]) : p;
}

/** Closes every gap on a track from the start; overlapping items move together as one group (Remove All Gaps). */
export function removeAllGaps(p: StudioProject, lane: string): StudioProject {
  const spans = laneSpans(p, lane);
  const shift = new Map<string, number>();
  let end = 0;
  let offset = 0;
  let groupEnd = -Infinity;
  for (const s of spans) {
    if (s.start > groupEnd + 1e-6) {
      // A new group: close the space before it.
      const startAfter = s.start - offset;
      if (startAfter > end + 1e-6) offset += startAfter - end;
    }
    shift.set(s.id, offset);
    groupEnd = Math.max(groupEnd, s.end);
    end = Math.max(end, s.end - offset);
  }
  const by = (id: string, x: number) => r3(x - (shift.get(id) ?? 0));
  if (lane === "caps") return { ...p, captions: (p.captions ?? []).map((c) => ({ ...c, start: by(c.id, c.start), end: by(c.id, c.end) })) };
  if (lane === "sfx") return { ...p, sfx: (p.sfx ?? []).map((s) => ({ ...s, at: by(s.id, s.at) })) };
  if (lane === "engage") return { ...p, engage: (p.engage ?? []).map((e) => ({ ...e, at: by(e.id, e.at) })) };
  return {
    ...p,
    clips: (p.clips ?? []).map((c) => (c.track === lane ? { ...c, position: by(c.id, c.position) } : c)),
    transitions: (p.transitions ?? []).map((w) => (w.track === lane ? { ...w, position: by(w.id, w.position) } : w)),
  };
}

/** Aligns the selected free clips to the leftmost start or the rightmost end of the selection. */
export function alignClips(p: StudioProject, ids: string[], side: "left" | "right"): StudioProject {
  const sel = (p.clips ?? []).filter((c) => ids.includes(c.id) && !trackOf(p, c.track)?.locked);
  if (sel.length < 2) return p;
  const left = Math.min(...sel.map((c) => c.position));
  const right = Math.max(...sel.map(clipEnd));
  return { ...p, clips: (p.clips ?? []).map((c) => (sel.includes(c) ? { ...c, position: r3(side === "left" ? left : right - clipLength(c)) } : c)) };
}

// ---------------------------------------------------------------- clipboard

export interface Clipboard {
  /** Second the copied selection starts at; pasted items keep their distance to it. */
  origin: number;
  clips: TrackClip[];
  transitions: TrackTransition[];
  captions: Caption[];
  sfx: SfxCue[];
  engage: Engage[];
}

export function copyItems(p: StudioProject, tl: Timeline, refs: ItemRef[]): Clipboard | null {
  const ids = (kind: ItemKind) => new Set(refs.filter((r) => r.kind === kind).map((r) => r.id));
  const cb: Clipboard = {
    origin: 0,
    clips: structuredClone((p.clips ?? []).filter((c) => ids("clip").has(c.id))),
    transitions: structuredClone((p.transitions ?? []).filter((w) => ids("trans").has(w.id))),
    captions: structuredClone((p.captions ?? []).filter((c) => ids("cap").has(c.id))),
    sfx: structuredClone((p.sfx ?? []).filter((s) => ids("sfx").has(s.id))),
    engage: structuredClone((p.engage ?? []).filter((e) => ids("engage").has(e.id))),
  };
  const starts = refs.map((r) => spanOf(p, tl, r)?.[0]).filter((x): x is number => x !== undefined);
  if (!starts.length || !(cb.clips.length + cb.transitions.length + cb.captions.length + cb.sfx.length + cb.engage.length)) return null;
  cb.origin = Math.min(...starts);
  return cb;
}

/**
 * Pastes a clipboard at second `at` with fresh ids. With `track`, free clips go onto that track (and the ones below it
 * keep their distance); a track that is missing or locked keeps the original track. Returns the project and the new items.
 */
export function pasteItems(p: StudioProject, cb: Clipboard, at: number, track?: string): { project: StudioProject; refs: ItemRef[] } {
  const d = Math.max(0, at) - cb.origin;
  const tracks = p.tracks ?? [];
  const firstTrack = cb.clips[0]?.track ?? cb.transitions[0]?.track;
  const first = firstTrack ? trackOf(p, firstTrack) : undefined;
  const target = track ? trackOf(p, track) : undefined;
  const same = first ? tracks.filter((x) => x.kind === first.kind) : [];
  const dTrack = first && target && target.kind === first.kind ? same.indexOf(target) - same.indexOf(first) : 0;
  const remap = (id: string) => shiftTrack(p, id, dTrack);
  const exists = (id: string) => tracks.some((x) => x.id === id);
  const refs: ItemRef[] = [];
  // Pasted clips keep their links among themselves, never with the originals.
  const links = new Map<string, string>();
  const relink = (l: string) => links.get(l) ?? (links.set(l, newId("l")), links.get(l)!);
  const clips = cb.clips.filter((c) => exists(c.track)).map((c) => {
    const n = { ...structuredClone(c), id: newId("k"), position: r3(c.position + d), track: remap(c.track), ...(c.link ? { link: relink(c.link) } : {}) };
    refs.push({ kind: "clip", id: n.id });
    return n;
  });
  const transitions = cb.transitions.filter((w) => exists(w.track)).map((w) => {
    const n = { ...w, id: newId("w"), position: r3(w.position + d), track: remap(w.track) };
    refs.push({ kind: "trans", id: n.id });
    return n;
  });
  const captions = cb.captions.map((c) => {
    const n = { ...c, id: newId("c"), start: r3(c.start + d), end: r3(c.end + d) };
    refs.push({ kind: "cap", id: n.id });
    return n;
  });
  const sfx = cb.sfx.map((s) => {
    const n = { ...s, id: newId("x"), at: r3(s.at + d), auto: undefined };
    delete n.auto;
    refs.push({ kind: "sfx", id: n.id });
    return n;
  });
  const engage = cb.engage.map((e) => {
    const n = { ...e, id: newId("e"), at: r3(e.at + d) };
    refs.push({ kind: "engage", id: n.id });
    return n;
  });
  return {
    project: {
      ...p,
      ...(clips.length ? { clips: [...(p.clips ?? []), ...clips] } : {}),
      ...(transitions.length ? { transitions: [...(p.transitions ?? []), ...transitions] } : {}),
      ...(captions.length ? { captions: [...(p.captions ?? []), ...captions].sort((a, b) => a.start - b.start) } : {}),
      ...(sfx.length ? { sfx: [...(p.sfx ?? []), ...sfx].sort((a, b) => a.at - b.at) } : {}),
      ...(engage.length ? { engage: [...(p.engage ?? []), ...engage] } : {}),
    },
    refs,
  };
}

/** Duplicates the selection right after its end. */
export function duplicateItems(p: StudioProject, tl: Timeline, refs: ItemRef[]): { project: StudioProject; refs: ItemRef[] } {
  const cb = copyItems(p, tl, refs);
  if (!cb) return { project: p, refs: [] };
  const end = Math.max(...refs.map((r) => spanOf(p, tl, r)?.[1] ?? 0));
  return pasteItems(p, cb, end);
}

// ---------------------------------------------------------------- tracks

/** A new free track: inserted at `index` (0 = top), named "Video 2" / "Audio 1" after the ones of its kind. */
export function addTrack(p: StudioProject, kind: TrackKind, index?: number): { project: StudioProject; id: string } {
  const tracks = p.tracks ?? [];
  if (tracks.length >= MAX_TRACKS) return { project: p, id: "" };
  const n = tracks.filter((x) => x.kind === kind).length + 1;
  const track: Track = { id: newId("t"), kind, name: kind === "video" ? t("Video {0}", { 0: n }) : t("Audio {0}", { 0: n }) };
  // Video tracks above the audio tracks by default, like in editing programs.
  const at = index ?? (kind === "video" ? tracks.filter((x) => x.kind === "video").length ? tracks.findIndex((x) => x.kind === "video") : 0 : tracks.length);
  const next = [...tracks];
  next.splice(Math.max(0, Math.min(next.length, at)), 0, track);
  return { project: { ...p, tracks: next }, id: track.id };
}

/** Removes a free track with everything on it (a locked track stays). */
export function removeTrack(p: StudioProject, id: string): StudioProject {
  const tr = trackOf(p, id);
  if (!tr || tr.locked) return p;
  return {
    ...p,
    tracks: (p.tracks ?? []).filter((x) => x.id !== id),
    clips: (p.clips ?? []).filter((c) => c.track !== id),
    transitions: (p.transitions ?? []).filter((w) => w.track !== id),
  };
}

/** Moves a free track one place up (-1) or down (+1) among the tracks of its kind. */
export function moveTrack(p: StudioProject, id: string, dir: -1 | 1): StudioProject {
  const list = [...(p.tracks ?? [])];
  const i = list.findIndex((x) => x.id === id);
  if (i < 0) return p;
  // The next track of the same kind (video and audio tracks are shown in their own groups).
  let j = i + dir;
  while (j >= 0 && j < list.length && list[j].kind !== list[i].kind) j += dir;
  if (j < 0 || j >= list.length) return p;
  [list[i], list[j]] = [list[j], list[i]];
  return { ...p, tracks: list };
}

export function renameTrack(p: StudioProject, id: string, name: string): StudioProject {
  return { ...p, tracks: (p.tracks ?? []).map((x) => (x.id === id ? { ...x, name: name.trim().slice(0, 40) || x.name } : x)) };
}

/** Switches lock, mute or hide of a free track or a built-in lane. */
export function toggleFlag(p: StudioProject, id: string, flag: TrackFlag): StudioProject {
  if ((LANE_IDS as string[]).includes(id)) {
    const cur = p.lanes?.[id] ?? {};
    const next = { ...cur, [flag]: !cur[flag] };
    if (!next[flag]) delete next[flag];
    const lanes = { ...(p.lanes ?? {}), [id]: next };
    if (!Object.keys(next).length) delete lanes[id];
    return { ...p, lanes };
  }
  return {
    ...p,
    tracks: (p.tracks ?? []).map((x) => {
      if (x.id !== id) return x;
      const n = { ...x, [flag]: !x[flag] };
      if (!n[flag]) delete n[flag];
      return n;
    }),
  };
}

// ---------------------------------------------------------------- markers

/** Adds a marker at `at`; one already there (within 0.05 s) is removed instead, so M toggles. */
export function toggleMarker(p: StudioProject, at: number): StudioProject {
  const list = p.markers ?? [];
  const near = list.find((m) => Math.abs(m.at - at) < 0.05);
  const next: Marker[] = near ? list.filter((m) => m !== near) : [...list, { id: newId("m"), at: r3(Math.max(0, at)) }].sort((a, b) => a.at - b.at);
  return { ...p, markers: next };
}

export function removeMarker(p: StudioProject, id: string): StudioProject {
  return { ...p, markers: (p.markers ?? []).filter((m) => m.id !== id) };
}

export function moveMarker(p: StudioProject, id: string, at: number): StudioProject {
  return { ...p, markers: (p.markers ?? []).map((m) => (m.id === id ? { ...m, at: r3(Math.max(0, at)) } : m)).sort((a, b) => a.at - b.at) };
}

/** The next marker after `at` (dir 1) or the one before it (dir -1), or null. */
export function stepMarker(p: StudioProject, at: number, dir: 1 | -1): number | null {
  const list = (p.markers ?? []).map((m) => m.at);
  if (dir > 0) return list.find((x) => x > at + 1e-3) ?? null;
  return [...list].reverse().find((x) => x < at - 1e-3) ?? null;
}

// ---------------------------------------------------------------- scenes

/**
 * Splits scene `i` at second `at` of the video, like the razor on the scene track. The moves are shared out at the
 * last move that has landed before the cut; the right part continues from the position the left part ends in.
 * Title, card, text and speech stay on the left; arrows, marks, effects, badge and the closing look go right,
 * because they belong to the moment after the moves. Returns null when the cut is too close to an edge.
 */
export function splitScene(p: StudioProject, tl: Timeline, i: number, at: number): StudioProject | null {
  const c = tl.scenes[i];
  const s = p.scenes[i];
  if (!c || !s) return null;
  const local = at - c.start;
  if (local < 0.2 || local > c.dur - 0.2) return null;
  const speed = Math.max(0.3, p.video.speed || 1);
  const tokens = moveTokens(s.moves);
  const landed = c.steps.filter((st) => st.t1 <= local + 1e-3).length;
  const k = Math.min(tokens.length, landed);
  const leftMoves = tokens.slice(0, k).join(" ");
  const rightMoves = tokens.slice(k).join(" ");
  const leftDur = r3(local * speed);
  const rightDur = r3((c.dur - local) * speed);
  const voice = s.voiceCut;
  let leftVoice: Scene["voiceCut"];
  let rightVoice: Scene["voiceCut"];
  if (voice) {
    const len = voice.to - voice.from;
    if (voice.at >= local) rightVoice = { ...voice, at: r3(voice.at - local), words: voice.words?.map(([w, x]) => [w, r3(x - local)] as [string, number]) };
    else if (voice.at + len <= local) leftVoice = voice;
    else {
      const mid = r3(voice.from + (local - voice.at));
      leftVoice = { from: voice.from, to: mid, at: voice.at, words: voice.words?.filter(([, x]) => x < local) };
      rightVoice = { from: mid, to: voice.to, at: 0, words: voice.words?.filter(([, x]) => x >= local).map(([w, x]) => [w, r3(x - local)] as [string, number]) };
    }
  }
  const left: Scene = {
    ...s,
    moves: leftMoves,
    duration: leftDur,
    squeeze: false,
    arrows: [],
    marks: [],
    effects: [],
    badge: "",
    stamp: "",
    react: "",
    takeaway: "",
    moveTimes: s.moveTimes?.slice(0, k),
    voiceCut: leftVoice,
  };
  if (!left.voiceCut) delete left.voiceCut;
  if (!left.moveTimes) delete left.moveTimes;
  const right: Scene = {
    ...structuredClone(s),
    id: newId(),
    moves: rightMoves,
    fen: "",
    title: "",
    text: "",
    speech: "",
    label: "",
    card: "none",
    options: [],
    countdown: 0,
    duration: rightDur,
    squeeze: false,
    transition: undefined,
    leadIn: undefined,
    endClip: s.endClip,
    moveTimes: s.moveTimes?.slice(k).map((x) => Math.max(0, r3(x - local))),
    voiceCut: rightVoice,
  };
  for (const key of ["transition", "leadIn", "endClip", "moveTimes", "voiceCut"] as const) if (right[key] === undefined) delete right[key];
  const scenes = [...p.scenes];
  scenes.splice(i, 1, left, right);
  // Layers that ended on the split scene now end on its right part.
  const overlays = p.overlays?.map((o) => (o.to === s.id ? { ...o, to: right.id } : o));
  return { ...p, scenes, ...(overlays ? { overlays } : {}) };
}

/** Moves scene `from` to position `to` in the scene track (the board then plays them in the new order). */
export function moveScene(p: StudioProject, from: number, to: number): StudioProject {
  if (from === to || from < 0 || to < 0 || from >= p.scenes.length || to >= p.scenes.length) return p;
  const scenes = [...p.scenes];
  const [s] = scenes.splice(from, 1);
  scenes.splice(to, 0, s);
  return { ...p, scenes };
}

/** Index a scene dragged to second `at` lands on (the scene under that second). */
export function sceneSlot(tl: Timeline, at: number): number {
  const list = tl.scenes;
  for (let i = 0; i < list.length; i++) if (at < list[i].start + list[i].dur / 2) return i;
  return Math.max(0, list.length - 1);
}

// ---------------------------------------------------------------- lane switches in preview and export

const shownCache = new WeakMap<StudioProject, StudioProject>();

/**
 * The project as preview and export show it: hidden lanes (subtitle lines, layers, calls) and muted placed sounds
 * are left out; voice, music and move sounds are muted in the mix (laneMutes). Cached per project object, so painting every frame costs nothing.
 */
export function applyLanes(p: StudioProject): StudioProject {
  const l = p.lanes;
  if (!l || !(l.caps?.hidden || l.layers?.hidden || l.engage?.hidden || l.sfx?.muted)) return p;
  const hit = shownCache.get(p);
  if (hit) return hit;
  const out: StudioProject = {
    ...p,
    ...(l.caps?.hidden ? { captions: [] } : {}),
    ...(l.layers?.hidden ? { overlays: [] } : {}),
    ...(l.engage?.hidden ? { engage: [] } : {}),
    ...(l.sfx?.muted ? { sfx: [] } : {}),
  };
  shownCache.set(p, out);
  return out;
}

/** Which built-in sounds are muted: move and effect sounds (scene lane), placed sounds, voice, music. */
export function laneMutes(p: StudioProject): { scenes: boolean; sfx: boolean; voice: boolean; music: boolean } {
  const l = p.lanes ?? {};
  return { scenes: Boolean(l.scenes?.muted), sfx: Boolean(l.sfx?.muted), voice: Boolean(l.voice?.muted), music: Boolean(l.music?.muted) };
}
