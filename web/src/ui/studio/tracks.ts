// The editor's free tracks, modelled on how an editing program keeps its timeline: a list of tracks (top = in front),
// clips that sit on a track at a timeline second and play a trimmed piece of a media file, markers on the ruler and
// transitions that lie on a track. The chess scenes stay the base picture under every free track (scene track); free
// clips are drawn over it, top track last. Shared by the timeline (EditTimeline.tsx, trackOps.ts), the media library
// and preview/export (media thread) and clip properties/effects (clipFx.ts, which owns `TrackClip.props`).
import type { StudioProject } from "./model";
import { clampSpeed, clipDuration } from "./fx/clipFx";
import { fxOf } from "./fx/clipRender";

export type TrackKind = "video" | "audio";

export interface Track {
  id: string;
  /** "video" tracks hold pictures and films (their sound plays too), "audio" tracks only sound. */
  kind: TrackKind;
  name: string;
  /** Clips on it cannot be moved, trimmed, cut or deleted. */
  locked?: boolean;
  /** No sound from it in preview and export. */
  muted?: boolean;
  /** Not drawn in preview and export. */
  hidden?: boolean;
}

export interface TrackClip {
  id: string;
  /** Track.id it sits on. */
  track: string;
  /** Second of the video at which the clip begins. */
  position: number;
  /** Trim in and out, seconds of the source file; the clip lasts end - start (at normal speed). */
  start: number;
  end: number;
  /** Id of the file in the media library. */
  media: string;
  name?: string;
  /** Linked clips (a film and its detached sound) share this id and move together. */
  link?: string;
  /** Clip properties, keyframes and effects (clipFx.ts ClipFx); keyframe times are source seconds since `start`. */
  props?: Record<string, unknown>;
}

/** A transition lying on a track: where it overlaps clips it blends from the lower to the upper picture (clipFx). */
export interface TrackTransition {
  id: string;
  track: string;
  position: number;
  duration: number;
  /** Wipe or blend id (clipTransitions.ts). */
  kind: string;
  reverse?: boolean;
  softness?: number;
}

/** A marker on the ruler (M), to jump between and to snap to. */
export interface Marker {
  id: string;
  at: number;
  label?: string;
}

/** Lock, mute and hide for the built-in lanes (scenes, subtitles, layers, effects, voice, music), keyed by lane id. */
export type LaneState = Partial<Record<string, { locked?: boolean; muted?: boolean; hidden?: boolean }>>;

export const MAX_TRACKS = 24;
export const MAX_CLIPS = 600;

/** Length of a clip on the timeline: its source range at its speed, plus a freeze frame (fx/clipFx.ts clipDuration). */
export const clipLength = (c: Pick<TrackClip, "start" | "end"> & { props?: Record<string, unknown> }): number => (c.props ? clipDuration(fxOf(c.props), c.start, c.end) : Math.max(0, c.end - c.start));
/** Speed of a clip (1 = normal): source seconds per timeline second. */
export const clipSpeed = (c: { props?: Record<string, unknown> }): number => clampSpeed(typeof c.props?.speed === "number" ? c.props.speed : undefined);
/** Second of the video at which the clip ends. */
export const clipEnd = (c: Pick<TrackClip, "position" | "start" | "end"> & { props?: Record<string, unknown> }): number => c.position + clipLength(c);

const num = (v: unknown, lo: number, hi: number, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback);
const str = (v: unknown, fallback = "", max = 120) => (typeof v === "string" ? v.slice(0, max) : fallback);
const rec = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const id = (v: unknown, prefix: string) => str(v, "", 60) || `${prefix}${Math.random().toString(36).slice(2, 10)}`;

/** Tracks, clips, transitions, markers and lane states of a stored project; anything broken is dropped, never thrown. */
export function normalizeTracks(r: Record<string, unknown>): Pick<StudioProject, "tracks" | "clips" | "transitions" | "markers" | "lanes"> {
  const out: Pick<StudioProject, "tracks" | "clips" | "transitions" | "markers" | "lanes"> = {};
  const seen = new Set<string>();
  if (Array.isArray(r.tracks)) {
    const list: Track[] = [];
    for (const raw of r.tracks.slice(0, MAX_TRACKS)) {
      const t = rec(raw);
      const tid = id(t.id, "t");
      if (seen.has(tid)) continue;
      seen.add(tid);
      list.push({
        id: tid,
        kind: t.kind === "audio" ? "audio" : "video",
        name: str(t.name, "", 40),
        ...(t.locked === true ? { locked: true } : {}),
        ...(t.muted === true ? { muted: true } : {}),
        ...(t.hidden === true ? { hidden: true } : {}),
      });
    }
    if (list.length) out.tracks = list;
  }
  if (Array.isArray(r.clips) && seen.size) {
    const list = r.clips
      .map(rec)
      .filter((c) => seen.has(String(c.track)) && typeof c.media === "string" && c.media)
      .slice(0, MAX_CLIPS)
      .map((c): TrackClip => {
        const start = num(c.start, 0, 36000, 0);
        return {
          id: id(c.id, "k"),
          track: String(c.track),
          position: num(c.position, 0, 36000, 0),
          start,
          end: Math.max(start + 0.04, num(c.end, 0, 36000, start + 5)),
          media: str(c.media, "", 80),
          ...(typeof c.name === "string" && c.name ? { name: c.name.slice(0, 120) } : {}),
          ...(typeof c.link === "string" && c.link ? { link: c.link.slice(0, 60) } : {}),
          ...(c.props && typeof c.props === "object" && !Array.isArray(c.props) ? { props: JSON.parse(JSON.stringify(c.props)) as Record<string, unknown> } : {}),
        };
      });
    if (list.length) out.clips = list;
  }
  if (Array.isArray(r.transitions) && seen.size) {
    const list = r.transitions
      .map(rec)
      .filter((x) => seen.has(String(x.track)) && typeof x.kind === "string")
      .slice(0, 300)
      .map((x): TrackTransition => ({
        id: id(x.id, "w"),
        track: String(x.track),
        position: num(x.position, 0, 36000, 0),
        duration: num(x.duration, 0.04, 60, 1),
        kind: str(x.kind, "fade", 60),
        ...(x.reverse === true ? { reverse: true } : {}),
        ...(typeof x.softness === "number" ? { softness: num(x.softness, 0, 1, 0) } : {}),
      }));
    if (list.length) out.transitions = list;
  }
  if (Array.isArray(r.markers)) {
    const list = r.markers
      .map(rec)
      .filter((m) => typeof m.at === "number" && Number.isFinite(m.at))
      .slice(0, 200)
      .map((m): Marker => ({ id: id(m.id, "m"), at: num(m.at, 0, 36000, 0), ...(typeof m.label === "string" && m.label ? { label: m.label.slice(0, 60) } : {}) }))
      .sort((a, b) => a.at - b.at);
    if (list.length) out.markers = list;
  }
  if (r.lanes && typeof r.lanes === "object") {
    const lanes: LaneState = {};
    for (const [k, raw] of Object.entries(rec(r.lanes)).slice(0, 40)) {
      const v = rec(raw);
      const s = { ...(v.locked === true ? { locked: true } : {}), ...(v.muted === true ? { muted: true } : {}), ...(v.hidden === true ? { hidden: true } : {}) };
      if (Object.keys(s).length) lanes[k.slice(0, 40)] = s;
    }
    if (Object.keys(lanes).length) out.lanes = lanes;
  }
  return out;
}
