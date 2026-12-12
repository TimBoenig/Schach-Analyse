// The editor's timeline, built like a desktop editing program: a tool bar (transport, pointer/razor, snapping, ripple,
// tracks, markers, zoom), a ruler with timecodes and markers, and a stack of tracks with a header each (name, lock,
// mute, hide, menu). Free video tracks lie on top, then the chess scenes as the base picture, the subtitle lines,
// the layers, calls and sound effects, the voice and the music, and the free audio tracks at the bottom.
// Clips are selected (click, Ctrl/Shift+click, box), moved along and between tracks, trimmed at both ends, slipped
// (Alt+drag), cut with the razor, and everything snaps to edges, markers and the playhead. The rules live in
// trackOps.ts; this file turns pointer and keys into those operations.
import { PRESET_DRAG_TYPE } from "./gallery/presets";
import type { ComponentChildren, RefObject } from "preact";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";

import { CARD_LABEL, type Caption, type Overlay, type StudioProject } from "./model";
import { TEXT_STYLE_LABEL } from "./GameTools";
import type { Timeline } from "./timeline";
import type { BeatGrid } from "./beatGrid";
import { dragCaption, dragOverlay, layerSpans, MAX_SCENE_SECONDS, peaks, rulerStep, snapLength, stackRows, timecode, type DragPart } from "./trackMath";
import {
  addTrack,
  alignClips,
  allItems,
  clampMove,
  copyItems,
  deleteItems,
  duplicateItems,
  gapAt,
  hasRef,
  isLocked,
  itemsAt,
  laneFlag,
  moveItems,
  linkClips,
  moveMarker,
  moveScene,
  moveTrack,
  pasteItems,
  removeAllGaps,
  removeGap,
  removeMarker,
  removeTrack,
  renameTrack,
  sameRef,
  sceneSlot,
  sliceItems,
  slipClip,
  snapEdge,
  snapMove,
  snapTargets,
  spanOf,
  splitScene,
  stepEdit,
  stepMarker,
  toggleFlag,
  toggleMarker,
  trimClip,
  trimEngage,
  trimTransition,
  type Clipboard,
  type ItemKind,
  type ItemRef,
  type LaneId,
  type SliceMode,
  type TrackFlag,
} from "./trackOps";
import { clipEnd, type Track, type TrackKind } from "./tracks";
import { keyMatches, TIMELINE_KEYS, timelineActions, type TimelineApi } from "./timelineActions";
import { comboLabel } from "./shell/keymap";
import type { MenuItem, useContextMenu } from "./ContextMenu";
import { dec, t } from "../../i18n";
import { Icon, type IconName } from "./studioIcons";
import { anchoredScroll, isFinger, isTap, pinchZoom, useCoarse } from "./touch";

const MIN_PPS = 2;
const MAX_PPS = 400;
/** Drag type of a media item from the library (media/MediaLibraryPanel.tsx MEDIA_DRAG): the item's id, or JSON { id, kind, name, duration }. */
export const MEDIA_DRAG_TYPE = "application/x-endgameking-media";

/** What the timeline knows about a media file (from the media library); all optional. */
export interface MediaInfo {
  kind?: "video" | "audio" | "image";
  name?: string;
  /** Seconds; 0 for still pictures (no end to trim against). */
  duration?: number;
  /** Small picture for the clip (URL or data URL). */
  thumb?: string;
  /** Loudness peaks 0..1 over the whole file, for the waveform. */
  peaks?: number[];
}

type MenuTarget = { kind: "scene"; i: number } | { kind: "layer"; id: string } | { kind: "lane"; at: number };

export interface EditTimelineProps {
  project: StudioProject;
  timeline: Timeline;
  time: number;
  sel: number;
  playing: boolean;
  /** Seconds of one beat in the reel look (scene lengths snap to it), 0 = free. */
  beat: number;
  overlay: string | null;
  voice: AudioBuffer | null;
  music: AudioBuffer | null;
  /** Second of the own song at which the video starts. */
  musicStart?: number;
  /** Filled by the timeline: moves the playhead straight in the DOM while playing (no redraw of the editor per frame). */
  headRef: RefObject<((t: number) => void) | null>;
  onSeek: (t: number) => void;
  onPlay: () => void;
  onSelect: (i: number) => void;
  onResize: (i: number, seconds: number) => void;
  onOverlay: (id: string | null) => void;
  onProject: (fn: (p: StudioProject) => StudioProject) => void;
  /** Extra controls at the right end of the transport bar. */
  children?: ComponentChildren;
  /** Right-click menus (ContextMenu.tsx): `bindMenu` makes the handlers, `menuFor` the entries for what was clicked. */
  bindMenu?: ReturnType<typeof useContextMenu>["bind"];
  menuFor?: (target: MenuTarget) => MenuItem[];
  /** Extra right-click entries for one free clip (its sound: detach, mute, level ...). */
  clipMenu?: (clipId: string) => MenuItem[];
  /** Filled by the timeline with its operations, for the editor's menus, tool bar and keymap (timelineActions.ts). */
  apiRef?: RefObject<TimelineApi | null>;
  /** The timeline answers its own default keys while it has the focus; switch off once the editor's keymap runs them. */
  localKeys?: boolean;
  /** false: no play buttons, clock and scene count in the tool row (the editor's player bar under the preview has them). */
  transport?: boolean;
  /** Facts about a media file of a free clip (length for trimming, name, picture, waveform). */
  media?: (id: string) => MediaInfo | undefined;
  /** Files dropped from the computer onto a track (the media library imports them): second and track id. */
  onDropFiles?: (files: File[], at: number, track: string | null) => void;
  /** A gallery preset (gallery/presets.ts) dropped at second `at`. */
  onDropPreset?: (id: string, at: number) => void;
  /** The selection of free clips changed (properties panel of the effects part). */
  onClipSelect?: (ids: string[]) => void;
  /** A free clip was double-clicked (open its properties). */
  onClipOpen?: (id: string) => void;
  /** Puts the music bed on an audio track as a clip (offered in the music lane's menu), so it can be cut. */
  onMusicToClip?: () => void;
}

type Row = { key: string; kind: "track"; track: Track; h: number } | { key: LaneId; kind: "lane"; h: number };

type Drag =
  | { kind: "scene"; i: number; x0: number; d0: number; pps: number; last: number }
  | { kind: "sceneMove"; i: number; x0: number; moved: boolean; to: number }
  | { kind: "move"; refs: ItemRef[]; orig: StudioProject; x0: number; row0: number; span: [number, number]; targets: number[]; pps: number; moved: boolean; click: ItemRef; additive: boolean }
  | { kind: "trim"; ref: ItemRef; edge: "start" | "end"; orig: StudioProject; x0: number; targets: number[]; pps: number }
  | { kind: "slip"; id: string; orig: StudioProject; x0: number; pps: number }
  | { kind: "layer"; id: string; part: DragPart; x0: number; t0: number; orig: Overlay; pps: number; moved: boolean }
  | { kind: "marker"; id: string; x0: number; at0: number; pps: number; moved: boolean; targets: number[] }
  | { kind: "box"; x0: number; y0: number; t0: number; moved: boolean; additive: boolean; base: ItemRef[] }
  | { kind: "scrub" }
  /** A finger went down on something not picked yet: a tap runs `run`, a swipe scrolls the timeline (the browser's pan cancels it). */
  | { kind: "tap"; x0: number; y0: number; run: () => void };

const fmtLen = (s: number) => `${s.toFixed(1).replace(".", dec())} s`;
const tc = (s: number) => timecode(s).replace(".", dec());
const SNAP_KEY = "studio.timeline.snap";
const RIPPLE_KEY = "studio.timeline.ripple";
const readFlag = (key: string, fallback: boolean) => {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : v === "1";
  } catch {
    return fallback;
  }
};
const writeFlag = (key: string, v: boolean) => {
  try {
    localStorage.setItem(key, v ? "1" : "0");
  } catch {
    /* private mode: the setting lasts for this visit */
  }
};

const LANE_NAME: Record<LaneId, () => string> = {
  scenes: () => t("Szenen"),
  caps: () => t("Untertitel"),
  layers: () => t("Ebenen"),
  engage: () => t("Aufrufe"),
  sfx: () => t("Geräusche"),
  voice: () => t("Stimme"),
  music: () => t("Musik"),
};
/** Icon in front of each track name, so picture, text and sound rows read apart at a glance. */
const LANE_ICON: Record<LaneId, IconName> = { scenes: "scene", caps: "text", layers: "layers", engage: "spark", sfx: "sound", voice: "sound", music: "sound" };

/** Which switches a built-in lane has: the scene track can be locked and muted (move sounds), not hidden. */
const LANE_FLAGS: Record<LaneId, TrackFlag[]> = {
  scenes: ["locked", "muted"],
  caps: ["locked", "hidden"],
  layers: ["locked", "hidden"],
  engage: ["locked", "hidden"],
  sfx: ["locked", "muted"],
  voice: ["muted"],
  music: ["muted"],
};

let clipboard: Clipboard | null = null;

export function EditTimeline(p: EditTimelineProps) {
  const { project, timeline, time, sel } = p;
  const total = Math.max(0.1, timeline.total);
  const scrollRef = useRef<HTMLDivElement>(null);
  const originRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const headLine = useRef<HTMLDivElement>(null);
  const headCap = useRef<HTMLSpanElement>(null);
  const clock = useRef<HTMLSpanElement>(null);
  const rowRefs = useRef(new Map<string, HTMLDivElement>());
  const drag = useRef<Drag | null>(null);
  const [width, setWidth] = useState(800);
  const [zoom, setZoom] = useState<number | null>(null);
  const [items, setItems] = useState<ItemRef[]>([]);
  const [live, setLive] = useState(false);
  const [razor, setRazor] = useState(false);
  const [snap, setSnapState] = useState(() => readFlag(SNAP_KEY, true));
  const [ripple, setRippleState] = useState(() => readFlag(RIPPLE_KEY, false));
  const [hover, setHover] = useState<number | null>(null);
  const [snapLine, setSnapLine] = useState<number | null>(null);
  const [box, setBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [slot, setSlot] = useState<number | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [dropAt, setDropAt] = useState<{ row: string; at: number } | null>(null);
  const setSnap = (v: boolean) => (setSnapState(v), writeFlag(SNAP_KEY, v));
  const setRipple = (v: boolean) => (setRippleState(v), writeFlag(RIPPLE_KEY, v));

  // "Fit" fills the visible width with the whole video; a zoom level is pixels per second.
  const fit = Math.max(MIN_PPS, (width - 16) / total);
  const pps = zoom ?? fit;
  const full = Math.max(width - 16, total * pps);
  const fps = Math.max(24, project.video.fps || 30);
  // Finger use: taller rows and wider trim handles, so a fingertip hits them.
  const coarse = useCoarse();
  const LAYER_ROW = coarse ? 32 : 24;
  const EDGE_MIN = coarse ? 56 : 24;
  const rowH = (h: number) => (coarse ? Math.round(h * 1.3) : h);
  const ppsRef = useRef(pps);
  ppsRef.current = pps;

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth - headWidth(el)));
    ro.observe(el);
    setWidth(el.clientWidth - headWidth(el));
    return () => ro.disconnect();
  }, []);

  // Two fingers zoom the timeline around their midpoint (the page itself never zooms, see noZoom.ts).
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    let pinch: { d0: number; pps0: number; at: number } | null = null;
    const span = (e: TouchEvent) => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
    const mid = (e: TouchEvent) => (e.touches[0].clientX + e.touches[1].clientX) / 2;
    const viewX = (x: number) => x - el.getBoundingClientRect().left - headWidth(el);
    const start = (e: TouchEvent) => {
      if (e.touches.length !== 2) return;
      // A one-finger drag that turned into a pinch stops where it is.
      drag.current = null;
      setLive(false);
      pinch = { d0: span(e), pps0: ppsRef.current, at: (el.scrollLeft + viewX(mid(e))) / ppsRef.current };
    };
    const moveT = (e: TouchEvent) => {
      if (!pinch || e.touches.length !== 2) return;
      e.preventDefault();
      const next = pinchZoom(pinch.pps0, pinch.d0, span(e), MIN_PPS, MAX_PPS);
      const left = anchoredScroll(pinch.at, next, viewX(mid(e)));
      setZoom(next);
      requestAnimationFrame(() => (el.scrollLeft = left));
    };
    const stop = (e: TouchEvent) => {
      if (e.touches.length < 2) pinch = null;
    };
    el.addEventListener("touchstart", start, { passive: true });
    el.addEventListener("touchmove", moveT, { passive: false });
    el.addEventListener("touchend", stop);
    el.addEventListener("touchcancel", stop);
    return () => {
      el.removeEventListener("touchstart", start);
      el.removeEventListener("touchmove", moveT);
      el.removeEventListener("touchend", stop);
      el.removeEventListener("touchcancel", stop);
    };
  }, []);

  // Items that no longer exist drop out of the selection (undo, deleting in a panel).
  useEffect(() => {
    const keep = items.filter((r) => spanOf(project, timeline, r));
    if (keep.length !== items.length) setItems(keep);
  }, [project, timeline]);
  useEffect(() => {
    p.onClipSelect?.(items.filter((r) => r.kind === "clip").map((r) => r.id));
  }, [items]);

  // The playhead while playing: moved in the DOM, and the view scrolls along like in an editing program.
  const place = (tk: number) => {
    const x = tk * pps;
    if (headLine.current) headLine.current.style.transform = `translateX(${x}px)`;
    if (headCap.current) headCap.current.style.transform = `translateX(${x}px)`;
    if (clock.current) clock.current.textContent = tc(tk);
    const el = scrollRef.current;
    if (el && zoom !== null) {
      const view = el.clientWidth - headWidth(el);
      if (x > el.scrollLeft + view - 40 || x < el.scrollLeft) el.scrollLeft = Math.max(0, x - 60);
    }
  };
  p.headRef.current = place;
  useLayoutEffect(() => place(time));

  // Keep the playhead in view when zooming in.
  const zoomTo = (next: number | null) => {
    const el = scrollRef.current;
    setZoom(next === null ? null : Math.max(MIN_PPS, Math.min(MAX_PPS, next)));
    if (el && next !== null) requestAnimationFrame(() => (el.scrollLeft = Math.max(0, time * next - (el.clientWidth - headWidth(el)) / 2)));
  };

  const timeAt = (clientX: number) => {
    const r = originRef.current?.getBoundingClientRect();
    return r ? Math.max(0, Math.min(total, (clientX - r.left) / pps)) : 0;
  };

  // ---- rows: free video tracks on top, the built-in lanes, free audio tracks at the bottom
  const caps = project.captions ?? [];
  const showCaps = caps.length > 0 || project.video.subtitles === "track";
  const layers = project.overlays ?? [];
  const spans = useMemo(() => layerSpans(project, timeline), [project, timeline]);
  const layerRowsOf = useMemo(() => {
    const order = spans.map((s, i) => ({ i, s })).filter((x) => x.s) as { i: number; s: { start: number; end: number } }[];
    order.sort((a, b) => a.s.start - b.s.start);
    const r = stackRows(order.map((x) => x.s));
    const out = new Array<number>(spans.length).fill(0);
    order.forEach((x, k) => (out[x.i] = r[k]));
    return out;
  }, [spans]);
  const layerRows = Math.max(1, ...layerRowsOf.map((r) => r + 1));
  const tracks = project.tracks ?? [];
  const rows: Row[] = useMemo(() => {
    const out: Row[] = [];
    for (const tr of tracks) if (tr.kind === "video") out.push({ key: tr.id, kind: "track", track: tr, h: rowH(44) });
    out.push({ key: "scenes", kind: "lane", h: rowH(46) });
    if (showCaps) out.push({ key: "caps", kind: "lane", h: rowH(30) });
    out.push({ key: "layers", kind: "lane", h: layerRows * LAYER_ROW + 8 });
    if ((project.engage ?? []).length) out.push({ key: "engage", kind: "lane", h: rowH(26) });
    if ((project.sfx ?? []).length) out.push({ key: "sfx", kind: "lane", h: rowH(26) });
    if (p.voice) out.push({ key: "voice", kind: "lane", h: rowH(36) });
    if (p.music) out.push({ key: "music", kind: "lane", h: rowH(36) });
    for (const tr of tracks) if (tr.kind === "audio") out.push({ key: tr.id, kind: "track", track: tr, h: rowH(38) });
    return out;
  }, [tracks, showCaps, layerRows, project.engage, project.sfx, p.voice, p.music, coarse]);

  /** The row under a screen point. */
  const rowAt = (clientY: number): Row | null => {
    for (const r of rows) {
      const el = rowRefs.current.get(r.key);
      if (!el) continue;
      const b = el.getBoundingClientRect();
      if (clientY >= b.top && clientY < b.bottom) return r;
    }
    return null;
  };
  /** Index of a free track among the tracks of its kind (for moving clips up and down). */
  const kindIndex = (trackId: string) => {
    const tr = tracks.find((x) => x.id === trackId);
    return tr ? tracks.filter((x) => x.kind === tr.kind).indexOf(tr) : -1;
  };

  // ---- selection
  const select = (r: ItemRef, additive: boolean) => {
    setItems((cur) => (additive ? (hasRef(cur, r) ? cur.filter((x) => !sameRef(x, r)) : [...cur, r]) : [r]));
    if (r.kind === "layer" && !additive) p.onOverlay(r.id);
  };
  const isSel = (kind: ItemKind, id: string) => items.some((r) => r.kind === kind && r.id === id);
  const playheadTargets = (ignore: ItemRef[]) => (snap ? snapTargets(project, timeline, { playhead: time, ignore, beats: Boolean(timeline.grid) }) : []);

  // ---- editing helpers
  const commit = (fn: (x: StudioProject) => StudioProject) => p.onProject(fn);
  const doSlice = (mode: SliceMode, all: boolean, rip: boolean, at = time, only?: ItemRef[]) => {
    const refs = only ?? (all || !items.length ? null : items);
    // The razor on the scene track (or a slice with nothing selected) also cuts the scene under the playhead.
    const sceneCut = refs === null && !laneFlag(project, "scenes", "locked") && mode === "both";
    commit((x) => {
      let out = sliceItems(x, timeline, refs, at, mode, rip);
      if (sceneCut) {
        const i = timeline.scenes.findIndex((c) => at > c.start && at < c.start + c.dur);
        if (i >= 0) out = splitScene(out, timeline, i, at) ?? out;
      }
      return out;
    });
  };
  const doDelete = (rip: boolean) => {
    if (!items.length) return;
    const refs = items;
    commit((x) => deleteItems(x, timeline, refs, rip));
    setItems([]);
    if (refs.some((r) => r.kind === "layer")) p.onOverlay(null);
  };
  const doCopy = () => {
    const cb = copyItems(project, timeline, items);
    if (cb) clipboard = cb;
    return cb;
  };
  const doPaste = (at = time, track?: string) => {
    if (!clipboard) return;
    const { project: next, refs } = pasteItems(project, clipboard, at, track);
    commit(() => next);
    setItems(refs);
  };
  const doAddTrack = (kind: TrackKind, index?: number) => commit((x) => addTrack(x, kind, index).project);

  // ---- the operations, for menus, tool bar and keys
  const api: TimelineApi = {
    isRazor: () => razor,
    setRazor,
    isSnapping: () => snap,
    setSnapping: setSnap,
    isRipple: () => ripple,
    setRipple,
    hasSelection: () => items.length > 0,
    canPaste: () => clipboard !== null,
    slice: (mode, all, rip) => doSlice(mode, all, rip),
    deleteSelection: doDelete,
    removeGap: () => {
      const lane = items[0] ? laneOfRef(project, items[0]) : tracks[0]?.id ?? "caps";
      commit((x) => removeGap(x, lane, time));
    },
    addTrack: (kind) => doAddTrack(kind),
    toggleMarker: () => commit((x) => toggleMarker(x, time)),
    stepMarker: (dir) => {
      const at = stepMarker(project, time, dir);
      if (at !== null) p.onSeek(at);
    },
    stepEdit: (dir) => p.onSeek(stepEdit(project, timeline, time, dir)),
    zoom: (f) => zoomTo(pps * f),
    zoomFit: () => zoomTo(null),
    centerPlayhead: () => {
      const el = scrollRef.current;
      if (el) el.scrollLeft = Math.max(0, time * pps - (el.clientWidth - headWidth(el)) / 2);
    },
    selectAtPlayhead: (extend) => {
      const at = itemsAt(project, timeline, time);
      setItems((cur) => (extend ? [...cur, ...at.filter((r) => !hasRef(cur, r))] : at));
    },
    selectAll: () => setItems(allItems(project, timeline)),
    selectNone: () => setItems([]),
    selectEdge: (edge) => {
      const s = items[0] && spanOf(project, timeline, items[0]);
      if (s) p.onSeek(Math.min(total, edge === "start" ? s[0] : Math.max(0, s[1] - 1 / fps)));
    },
    nudge: (frames) => commit((x) => moveItems(x, items, frames / fps, 0, timeline)),
    copy: () => void doCopy(),
    cut: () => {
      if (doCopy()) doDelete(ripple);
    },
    paste: () => doPaste(),
    duplicate: () => {
      const { project: next, refs } = duplicateItems(project, timeline, items);
      if (refs.length) {
        commit(() => next);
        setItems(refs);
      }
    },
    alignSelection: (side) =>
      commit((x) =>
        alignClips(
          x,
          items.filter((r) => r.kind === "clip").map((r) => r.id),
          side,
        ),
      ),
  };
  if (p.apiRef) p.apiRef.current = api;

  // The timeline's own keys while it has the focus (the editor's keymap takes over when it runs these actions).
  const onKeyDown = (e: KeyboardEvent) => {
    if (p.localKeys === false || (e.target as HTMLElement | null)?.closest?.("input, textarea, select")) return;
    const list = timelineActions(api);
    for (const a of list) {
      const keys = TIMELINE_KEYS[a.id];
      if (!keys?.some((k) => keyMatches(e, k))) continue;
      if (a.enabled === false) {
        // Nudge keys without a selection step the playhead frame by frame (the editor's own "," and ".").
        if (a.id.startsWith("nudge")) return;
        continue;
      }
      if (a.id === "selectNone" && e.key === "Escape" && !items.length) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat && !a.repeat) return;
      a.run();
      return;
    }
  };

  // ---- dragging
  const begin = (e: PointerEvent, d: Drag) => {
    e.preventDefault();
    e.stopPropagation();
    rootRef.current?.focus({ preventScroll: true });
    drag.current = d;
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    setLive(true);
  };
  /** A finger on something not picked yet: wait for a tap, let a swipe scroll. */
  const tapFirst = (e: PointerEvent, run: () => void) => {
    e.stopPropagation();
    drag.current = { kind: "tap", x0: e.clientX, y0: e.clientY, run };
  };
  /** Pointer down on a free clip, transition, subtitle line, call or sound: select, razor, move or trim. */
  const grab = (e: PointerEvent, r: ItemRef, part: DragPart) => {
    if (e.button !== 0) return;
    const additive = e.ctrlKey || e.metaKey || e.shiftKey;
    if (razor) {
      e.preventDefault();
      e.stopPropagation();
      const at = snapPoint(timeAt(e.clientX), [r]);
      const mode: SliceMode = e.ctrlKey || e.metaKey ? "left" : e.shiftKey ? "right" : "both";
      doSlice(mode, false, e.altKey || (ripple && mode !== "both"), at, [r]);
      return;
    }
    if (isFinger(e) && !hasRef(items, r)) {
      tapFirst(e, () => select(r, false));
      return;
    }
    if (isLocked(project, r)) {
      select(r, additive);
      return;
    }
    if (part !== "body") {
      select(r, false);
      begin(e, { kind: "trim", ref: r, edge: part, orig: project, x0: e.clientX, targets: playheadTargets([r]), pps });
      return;
    }
    if (e.altKey && r.kind === "clip") {
      select(r, false);
      begin(e, { kind: "slip", id: r.id, orig: project, x0: e.clientX, pps });
      return;
    }
    const selNow = hasRef(items, r) ? items : additive ? [...items, r] : [r];
    if (!hasRef(items, r)) select(r, additive);
    const movable = selNow.filter((x) => x.kind !== "layer" && !isLocked(project, x));
    const ss = movable.map((x) => spanOf(project, timeline, x)).filter((s): s is [number, number] => Boolean(s));
    const span: [number, number] = ss.length ? [Math.min(...ss.map((s) => s[0])), Math.max(...ss.map((s) => s[1]))] : [0, 0];
    const row = rowAt(e.clientY);
    begin(e, { kind: "move", refs: movable, orig: project, x0: e.clientX, row0: row?.kind === "track" ? kindIndex(row.key) : -1, span, targets: playheadTargets(movable), pps, moved: false, click: r, additive });
  };
  const snapPoint = (at: number, ignore: ItemRef[]) => {
    if (!snap) return at;
    const targets = snapTargets(project, timeline, { playhead: time, ignore });
    const tol = 12 / pps;
    let best = at;
    for (const v of targets) if (Math.abs(v - at) <= tol && Math.abs(v - at) < Math.abs(best - at)) best = v;
    return best === at ? at : best;
  };

  const move = (e: PointerEvent) => {
    const d = drag.current;
    if (razor && !d) setHover(timeAt(e.clientX));
    if (!d || d.kind === "tap") return;
    if (d.kind === "scrub") {
      p.onSeek(timeAt(e.clientX));
      return;
    }
    if (d.kind === "scene") {
      const v = snapLength(d.d0 + (e.clientX - d.x0) / d.pps, p.beat);
      if (Math.abs(v - d.last) < 1e-6) return;
      d.last = v;
      p.onResize(d.i, v);
      return;
    }
    if (d.kind === "sceneMove") {
      if (!d.moved && Math.abs(e.clientX - d.x0) < 6) return;
      d.moved = true;
      d.to = sceneSlot(timeline, timeAt(e.clientX));
      setSlot(d.to);
      return;
    }
    if (d.kind === "box") {
      const r = originRef.current?.getBoundingClientRect();
      const s = scrollRef.current?.getBoundingClientRect();
      if (!r || !s) return;
      if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 5) return;
      d.moved = true;
      const x0 = Math.min(d.x0, e.clientX);
      const y0 = Math.min(d.y0, e.clientY);
      setBox({ x: x0 - r.left, y: y0 - s.top + (scrollRef.current?.scrollTop ?? 0), w: Math.abs(e.clientX - d.x0), h: Math.abs(e.clientY - d.y0) });
      const t0 = Math.min(d.t0, timeAt(e.clientX));
      const t1 = Math.max(d.t0, timeAt(e.clientX));
      const hitRows = rows.filter((row) => {
        const el = rowRefs.current.get(row.key);
        if (!el) return false;
        const b = el.getBoundingClientRect();
        return b.bottom > y0 && b.top < Math.max(d.y0, e.clientY);
      });
      const found = allItems(project, timeline).filter((ref) => {
        const sp = spanOf(project, timeline, ref);
        if (!sp || sp[1] < t0 || sp[0] > t1) return false;
        const key = laneOfRef(project, ref);
        return hitRows.some((row) => row.key === key);
      });
      setItems(d.additive ? [...d.base, ...found.filter((x) => !hasRef(d.base, x))] : found);
      return;
    }
    if (d.kind === "marker") {
      if (!d.moved && Math.abs(e.clientX - d.x0) < 3) return;
      d.moved = true;
      let at = Math.max(0, d.at0 + (e.clientX - d.x0) / d.pps);
      if (snap) {
        const s = snapMove(at, at, 0, d.targets, d.pps);
        at += s.dt;
        setSnapLine(s.hit);
      }
      p.onProject((x) => moveMarker(x, d.id, at));
      return;
    }
    if (d.kind === "layer") {
      const dt = (e.clientX - d.x0) / d.pps;
      if (!d.moved && Math.abs(e.clientX - d.x0) < 3) return;
      d.moved = true;
      const next = dragOverlay(d.orig, project, timeline, d.part, d.t0, d.t0 + dt);
      p.onProject((x) => ({ ...x, overlays: (x.overlays ?? []).map((o) => (o.id === d.id ? { ...o, ...next } : o)) }));
      return;
    }
    if (d.kind === "slip") {
      const dt = (e.clientX - d.x0) / d.pps;
      const c = (d.orig.clips ?? []).find((x) => x.id === d.id);
      if (!c) return;
      const next = slipClip(c, -dt, p.media?.(c.media)?.duration ?? 0);
      p.onProject((x) => ({ ...x, clips: (x.clips ?? []).map((k) => (k.id === d.id ? next : k)) }));
      return;
    }
    if (d.kind === "trim") {
      let dt = (e.clientX - d.x0) / d.pps;
      const sp = spanOf(d.orig, timeline, d.ref);
      if (!sp) return;
      if (snap) {
        const s = snapEdge(d.edge === "start" ? sp[0] : sp[1], dt, d.targets, d.pps);
        dt = s.dt;
        setSnapLine(s.hit);
      }
      p.onProject((x) => applyTrim(x, d.orig, d.ref, d.edge, dt, total, p.media));
      return;
    }
    if (d.kind === "move") {
      if (!d.moved && Math.abs(e.clientX - d.x0) < 3 && d.row0 < 0) return;
      let dt = (e.clientX - d.x0) / d.pps;
      const row = rowAt(e.clientY);
      const dTrack = d.row0 >= 0 && row?.kind === "track" ? kindIndex(row.key) - d.row0 : 0;
      if (!d.moved && Math.abs(e.clientX - d.x0) < 3 && !dTrack) return;
      d.moved = true;
      // Shift freezes the time (only up and down), as in editing programs.
      if (e.shiftKey && dTrack) dt = 0;
      else if (snap) {
        const s = snapMove(d.span[0], d.span[1], dt, d.targets, d.pps);
        dt = s.dt;
        setSnapLine(s.hit);
      }
      dt = clampMove(d.orig, timeline, d.refs, dt);
      const next = moveItems(d.orig, d.refs, dt, dTrack, timeline);
      p.onProject((x) => ({ ...x, clips: next.clips, transitions: next.transitions, captions: next.captions, sfx: next.sfx, engage: next.engage }));
    }
  };
  const end = (e: PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    setLive(false);
    setSnapLine(null);
    setBox(null);
    if (!d) return;
    if (d.kind === "tap") {
      if (isTap(d.x0, d.y0, e.clientX, e.clientY)) d.run();
      return;
    }
    if (d.kind === "sceneMove") {
      setSlot(null);
      if (d.moved && d.to !== d.i) {
        p.onProject((x) => moveScene(x, d.i, d.to));
        p.onSelect(d.to);
      } else if (!d.moved) p.onSelect(d.i);
      return;
    }
    if (d.kind === "box" && !d.moved) {
      // A click on an empty spot: playhead there, selection cleared.
      if (!d.additive) setItems([]);
      p.onSeek(timeAt(e.clientX));
      return;
    }
    if (d.kind === "marker" && !d.moved) {
      p.onSeek((project.markers ?? []).find((m) => m.id === d.id)?.at ?? time);
      return;
    }
    // A click without a drag selects the item alone and puts the playhead on it (subtitle lines and layers).
    if (d.kind === "move" && !d.moved && !d.additive) {
      setItems([d.click]);
      if (d.click.kind === "cap") {
        const c = caps.find((x) => x.id === d.click.id);
        if (c) p.onSeek(Math.min(total, c.start + 0.05));
      }
    } else if (d.kind === "layer" && !d.moved) {
      p.onOverlay(d.id);
      setItems([{ kind: "layer", id: d.id }]);
      const span = layerSpans(project, timeline)[(project.overlays ?? []).findIndex((o) => o.id === d.id)];
      if (span) p.onSeek(Math.min(span.end - 0.05, span.start + Math.min(1, (span.end - span.start) / 2)));
    }
  };
  /** The browser took the touch over (it scrolls): a waiting tap is dropped, a drag keeps what it did. */
  const cancel = (e: PointerEvent) => {
    if (drag.current?.kind === "tap") drag.current = null;
    else end(e);
  };
  const handlers = { onPointerMove: move, onPointerUp: end, onPointerCancel: cancel };
  /** Pointer down on an empty spot of a lane: playhead there on a click, box selection on a drag. */
  const laneDown = (e: PointerEvent) => {
    if (e.target !== e.currentTarget || e.button !== 0) return;
    if (razor) {
      // The razor on an empty spot of the scene lane cuts the scene there.
      return;
    }
    // A finger on an empty spot scrolls the timeline; a tap puts the playhead there and clears the selection.
    if (isFinger(e)) {
      const at = timeAt(e.clientX);
      return tapFirst(e, () => (setItems([]), p.onSeek(at)));
    }
    begin(e, { kind: "box", x0: e.clientX, y0: e.clientY, t0: timeAt(e.clientX), moved: false, additive: e.ctrlKey || e.metaKey || e.shiftKey, base: items });
  };

  // Ctrl + wheel zooms around the pointer, as in editing programs; a plain wheel scrolls sideways.
  const onWheel = (e: WheelEvent) => {
    const el = scrollRef.current;
    if (!el) return;
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const at = timeAt(e.clientX);
      const next = Math.max(MIN_PPS, Math.min(MAX_PPS, pps * (e.deltaY < 0 ? 1.2 : 1 / 1.2)));
      const offset = e.clientX - (originRef.current?.getBoundingClientRect().left ?? 0) - at * pps;
      setZoom(next);
      requestAnimationFrame(() => (el.scrollLeft = Math.max(0, at * next - (e.clientX - el.getBoundingClientRect().left - headWidth(el)) + offset * 0)));
    } else if (e.shiftKey || (Math.abs(e.deltaY) > Math.abs(e.deltaX) && el.scrollWidth > el.clientWidth && !e.altKey && el.scrollHeight <= el.clientHeight)) {
      e.preventDefault();
      el.scrollLeft += e.deltaY || e.deltaX;
    }
  };

  // ---- drag and drop from the media library (or files from the computer)
  const onDragOver = (e: DragEvent, row: Row) => {
    const types = e.dataTransfer?.types ?? [];
    if (!types.includes(MEDIA_DRAG_TYPE) && !(types.includes(PRESET_DRAG_TYPE) && p.onDropPreset) && !(types.includes("Files") && p.onDropFiles)) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    setDropAt({ row: row.key, at: snapPoint(timeAt(e.clientX), []) });
  };
  const onDrop = (e: DragEvent, row: Row | null) => {
    setDropAt(null);
    const dt = e.dataTransfer;
    if (!dt) return;
    const at = snapPoint(timeAt(e.clientX), []);
    const preset = dt.getData(PRESET_DRAG_TYPE);
    if (preset && p.onDropPreset) {
      e.preventDefault();
      p.onDropPreset(preset, at);
      return;
    }
    const raw = dt.getData(MEDIA_DRAG_TYPE);
    if (raw) {
      e.preventDefault();
      let m: { id?: string; kind?: string; name?: string; duration?: number };
      try {
        m = raw.trim().startsWith("{") ? (JSON.parse(raw) as typeof m) : { id: raw.trim() };
      } catch {
        return;
      }
      if (!m.id) return;
      const info = p.media?.(m.id);
      m = { kind: info?.kind, name: info?.name, duration: info?.duration, ...m };
      const kind: TrackKind = m.kind === "audio" ? "audio" : "video";
      const len = m.duration && m.duration > 0 ? m.duration : 5;
      commit((x) => {
        let out = x;
        let track = row?.kind === "track" && row.track.kind === kind && !row.track.locked ? row.track.id : "";
        if (!track) {
          const made = addTrack(out, kind);
          out = made.project;
          track = made.id;
        }
        return { ...out, clips: [...(out.clips ?? []), { id: `k${Math.random().toString(36).slice(2, 10)}`, track, position: Math.round(at * 1000) / 1000, start: 0, end: Math.round(len * 1000) / 1000, media: m.id!, ...(m.name ? { name: m.name.slice(0, 120) } : {}) }] };
      });
      return;
    }
    if (dt.files?.length && p.onDropFiles) {
      e.preventDefault();
      p.onDropFiles([...dt.files], at, row?.kind === "track" ? row.track.id : null);
    }
  };

  // ---- menus
  const bind = (items: () => MenuItem[]) => (p.bindMenu ? p.bindMenu(items) : {});
  const sliceMenu = (refs: ItemRef[] | null, at: number): MenuItem[] => [
    { label: t("Teilen: beide Seiten behalten"), hint: comboLabel("Ctrl+K"), onClick: () => doSlice("both", refs === null, false, at, refs ?? undefined) },
    { label: t("Teilen: linke Seite behalten"), hint: comboLabel("Ctrl+J"), onClick: () => doSlice("left", refs === null, false, at, refs ?? undefined) },
    { label: t("Teilen: rechte Seite behalten"), hint: comboLabel("Ctrl+L"), onClick: () => doSlice("right", refs === null, false, at, refs ?? undefined) },
    { label: t("Teilen: links behalten (Ripple)"), hint: "W", onClick: () => doSlice("left", refs === null, true, at, refs ?? undefined) },
    { label: t("Teilen: rechts behalten (Ripple)"), hint: "Q", onClick: () => doSlice("right", refs === null, true, at, refs ?? undefined) },
  ];
  const itemMenu = (r: ItemRef): MenuItem[] => {
    const refs = hasRef(items, r) ? items : [r];
    const s = spanOf(project, timeline, r);
    const inside = s && time > s[0] && time < s[1];
    const locked = isLocked(project, r);
    return [
      ...(inside && !locked ? [...sliceMenu(refs, time), { sep: true as const }] : []),
      { label: t("Kopieren"), hint: comboLabel("Ctrl+C"), onClick: () => (setItems(refs), (clipboard = copyItems(project, timeline, refs) ?? clipboard)) },
      { label: t("Ausschneiden"), hint: comboLabel("Ctrl+X"), disabled: locked, onClick: () => ((clipboard = copyItems(project, timeline, refs) ?? clipboard), commit((x) => deleteItems(x, timeline, refs, ripple)), setItems([])) },
      {
        label: t("Duplizieren"),
        disabled: locked,
        onClick: () => {
          const out = duplicateItems(project, timeline, refs);
          commit(() => out.project);
          setItems(out.refs);
        },
      },
      ...(refs.filter((x) => x.kind === "clip").length > 1
        ? [
            { label: t("Links ausrichten"), onClick: () => commit((x) => alignClips(x, refs.filter((y) => y.kind === "clip").map((y) => y.id), "left")) },
            { label: t("Rechts ausrichten"), onClick: () => commit((x) => alignClips(x, refs.filter((y) => y.kind === "clip").map((y) => y.id), "right")) },
          ]
        : []),
      ...(() => {
        const ids = refs.filter((x) => x.kind === "clip").map((x) => x.id);
        const linked = (project.clips ?? []).some((c) => ids.includes(c.id) && c.link);
        if (locked || !ids.length) return [];
        return [
          ...(ids.length > 1 ? [{ label: t("Verknüpfen"), desc: t("Bewegen sich dann zusammen"), onClick: () => commit((x) => linkClips(x, ids, true)) }] : []),
          ...(linked ? [{ label: t("Verknüpfung lösen"), onClick: () => commit((x) => linkClips(x, ids, false)) }] : []),
        ];
      })(),
      ...(r.kind === "clip" && p.onClipOpen ? [{ label: t("Eigenschaften"), onClick: () => p.onClipOpen!(r.id) }] : []),
      ...(() => {
        const extra = r.kind === "clip" && p.clipMenu && !locked ? p.clipMenu(r.id) : [];
        return extra.length ? [{ sep: true as const }, ...extra] : [];
      })(),
      { sep: true },
      { label: t("Löschen"), hint: comboLabel("Delete"), danger: true, disabled: locked, onClick: () => (commit((x) => deleteItems(x, timeline, refs, false)), setItems([])) },
      { label: t("Ripple-Löschen"), hint: comboLabel("Shift+Delete"), danger: true, disabled: locked, onClick: () => (commit((x) => deleteItems(x, timeline, refs, true)), setItems([])) },
    ];
  };
  const laneMenu = (row: Row, at: number): MenuItem[] => {
    const lane = row.key;
    const gap = row.kind === "track" || lane === "caps" || lane === "sfx" || lane === "engage" ? gapAt(project, lane, at) : null;
    const locked = row.kind === "track" ? row.track.locked : laneFlag(project, lane as LaneId, "locked");
    const own: MenuItem[] = [
      ...(gap && !locked ? [{ label: t("Lücke entfernen"), onClick: () => commit((x) => removeGap(x, lane, at)) }] : []),
      ...(clipboard && !locked ? [{ label: t("Hier einfügen"), hint: comboLabel("Ctrl+V"), onClick: () => doPaste(at, row.kind === "track" ? row.track.id : undefined) }] : []),
      { label: t("Marker hier setzen"), hint: "M", onClick: () => commit((x) => toggleMarker(x, at)) },
      { label: t("Alles hier teilen"), hint: comboLabel("Ctrl+Shift+K"), onClick: () => doSlice("both", true, false, at) },
    ];
    const outer = p.menuFor && row.key === "scenes" ? p.menuFor({ kind: "lane", at }) : p.menuFor && row.key === "layers" ? p.menuFor({ kind: "lane", at }) : [];
    return outer.length ? [...outer, { sep: true }, ...own] : own;
  };
  const trackMenu = (row: Row): MenuItem[] => {
    if (row.kind === "lane") {
      const lane = row.key;
      const items: MenuItem[] = LANE_FLAGS[lane].map((f) => ({ label: flagLabel(f, laneFlag(project, lane, f)), checked: laneFlag(project, lane, f), onClick: () => commit((x) => toggleFlag(x, lane, f)) }));
      if (lane === "caps" || lane === "sfx" || lane === "engage") items.push({ sep: true }, { label: t("Alle Lücken entfernen"), onClick: () => commit((x) => removeAllGaps(x, lane)) });
      if (lane === "music" && p.onMusicToClip) items.push({ sep: true }, { label: t("Musik schneiden (auf Audiospur legen)"), onClick: p.onMusicToClip });
      items.push({ sep: true }, { label: t("Videospur hinzufügen"), onClick: () => doAddTrack("video") }, { label: t("Audiospur hinzufügen"), onClick: () => doAddTrack("audio") });
      return items;
    }
    const tr = row.track;
    const idx = tracks.indexOf(tr);
    return [
      { label: t("Spur darüber hinzufügen"), onClick: () => doAddTrack(tr.kind, idx) },
      { label: t("Spur darunter hinzufügen"), onClick: () => doAddTrack(tr.kind, idx + 1) },
      { label: t("Umbenennen"), onClick: () => setRenaming(tr.id) },
      { label: t("Nach oben"), onClick: () => commit((x) => moveTrack(x, tr.id, -1)) },
      { label: t("Nach unten"), onClick: () => commit((x) => moveTrack(x, tr.id, 1)) },
      { sep: true },
      { label: t("Alle Lücken entfernen"), disabled: tr.locked, onClick: () => commit((x) => removeAllGaps(x, tr.id)) },
      { label: flagLabel("locked", Boolean(tr.locked)), checked: Boolean(tr.locked), onClick: () => commit((x) => toggleFlag(x, tr.id, "locked")) },
      { label: flagLabel("muted", Boolean(tr.muted)), checked: Boolean(tr.muted), onClick: () => commit((x) => toggleFlag(x, tr.id, "muted")) },
      ...(tr.kind === "video" ? [{ label: flagLabel("hidden", Boolean(tr.hidden)), checked: Boolean(tr.hidden), onClick: () => commit((x) => toggleFlag(x, tr.id, "hidden")) }] : []),
      { sep: true },
      { label: t("Spur entfernen"), danger: true, disabled: tr.locked, onClick: () => commit((x) => removeTrack(x, tr.id)) },
    ];
  };
  const markerMenu = (id: string): MenuItem[] => [{ label: t("Marker entfernen"), danger: true, onClick: () => commit((x) => removeMarker(x, id)) }];

  // ---- drawing
  const step = rulerStep(pps);
  const marks = useMemo(() => {
    const out: number[] = [];
    for (let s = 0; s <= total + 1e-6; s += step) out.push(Math.round(s * 1000) / 1000);
    return out;
  }, [total, step]);
  const buckets = Math.max(100, Math.min(3000, Math.round(full / 3)));
  const sceneLocked = laneFlag(project, "scenes", "locked");

  const head = (row: Row) => {
    const flags: TrackFlag[] = row.kind === "lane" ? LANE_FLAGS[row.key] : row.track.kind === "video" ? ["locked", "muted", "hidden"] : ["locked", "muted"];
    const on = (f: TrackFlag) => (row.kind === "lane" ? laneFlag(project, row.key, f) : Boolean(row.track[f]));
    const name = row.kind === "lane" ? LANE_NAME[row.key]() : row.track.name;
    return (
      <div class={`etl-h ${row.kind === "track" ? `is-track is-${row.track.kind}` : `is-lane lane-${row.key}`}`} style={{ height: `${row.h}px` }} {...bind(() => trackMenu(row))}>
        <span class="etl-h-icon">
          <Icon name={row.kind === "lane" ? LANE_ICON[row.key] : row.track.kind === "audio" ? "sound" : "media"} size={13} />
        </span>
        {row.kind === "track" && renaming === row.track.id ? (
          <input
            class="etl-rename"
            value={row.track.name}
            ref={(el) => el?.focus()}
            aria-label={t("Name der Spur")}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
              if (e.key === "Escape") setRenaming(null);
              e.stopPropagation();
            }}
            onBlur={(e) => {
              const v = e.currentTarget.value;
              commit((x) => renameTrack(x, row.track.id, v));
              setRenaming(null);
            }}
          />
        ) : (
          <span class="etl-h-name" title={name} onDblClick={() => row.kind === "track" && setRenaming(row.track.id)}>
            {name}
          </span>
        )}
        <span class="etl-h-flags">
          {flags.map((f) => (
            <button
              key={f}
              class={`etl-flag f-${f} ${on(f) ? "on" : ""}`}
              aria-pressed={on(f)}
              title={flagLabel(f, on(f))}
              aria-label={`${name}: ${flagLabel(f, on(f))}`}
              onClick={() => commit((x) => toggleFlag(x, row.key, f))}
            >
              <FlagIcon flag={f} on={on(f)} />
            </button>
          ))}
        </span>
      </div>
    );
  };

  const laneProps = (row: Row, cls: string) => ({
    class: `etl-lane ${cls} ${(row.kind === "track" ? row.track.locked : laneFlag(project, row.key as LaneId, "locked")) ? "locked" : ""} ${(row.kind === "track" ? row.track.hidden || row.track.muted : laneFlag(project, row.key as LaneId, "hidden") || laneFlag(project, row.key as LaneId, "muted")) ? "dim" : ""} ${dropAt?.row === row.key ? "drop" : ""}`,
    style: { height: `${row.h}px` },
    ref: (el: HTMLDivElement | null) => {
      if (el) rowRefs.current.set(row.key, el);
      else rowRefs.current.delete(row.key);
    },
    onPointerDown: laneDown,
    onContextMenu: (e: MouseEvent) => {
      if (e.target !== e.currentTarget || !p.bindMenu) return;
      p.bindMenu(() => laneMenu(row, timeAt(e.clientX))).onContextMenu(e);
    },
    onDragOver: (e: DragEvent) => onDragOver(e, row),
    onDragLeave: () => setDropAt(null),
    onDrop: (e: DragEvent) => onDrop(e, row),
    ...handlers,
  });

  /** A block on a lane: a free clip, transition, subtitle line, call or sound. */
  const block = (r: ItemRef, start: number, end: number, cls: string, label: ComponentChildren, title: string, extra?: ComponentChildren, top?: number) => {
    const w = Math.max(r.kind === "sfx" ? 12 : 4, (end - start) * pps);
    const edges = r.kind !== "sfx" && w >= EDGE_MIN;
    return (
      <div
        key={`${r.kind}${r.id}`}
        class={`etl-item ${cls} ${isSel(r.kind, r.id) ? "on" : ""}`}
        style={{ left: `${start * pps}px`, width: `${w}px`, ...(top !== undefined ? { top: `${top}px` } : {}) }}
        title={title}
        onPointerDown={(e) => grab(e, r, "body")}
        onDblClick={() => r.kind === "clip" && p.onClipOpen?.(r.id)}
        {...(p.bindMenu ? { onContextMenu: p.bindMenu(() => itemMenu(r)).onContextMenu } : {})}
        {...handlers}
      >
        {extra}
        {edges && <span class="etl-edge start" onPointerDown={(e) => grab(e, r, "start")} {...handlers} />}
        <span class="etl-item-text">{label}</span>
        {edges && <span class="etl-edge end" onPointerDown={(e) => grab(e, r, "end")} {...handlers} />}
      </div>
    );
  };

  const trackLane = (row: Extract<Row, { kind: "track" }>) => {
    const tr = row.track;
    const clips = (project.clips ?? []).filter((c) => c.track === tr.id);
    const trans = (project.transitions ?? []).filter((w) => w.track === tr.id);
    return (
      <div {...laneProps(row, `track is-${tr.kind}`)}>
        {!clips.length && !trans.length && <span class="etl-empty">{tr.kind === "video" ? t("Bilder und Filme aus der Medienbibliothek hierher ziehen") : t("Töne aus der Medienbibliothek hierher ziehen")}</span>}
        {clips.map((c) => {
          const info = p.media?.(c.media);
          const name = c.name || info?.name || t("Clip");
          const w = (clipEnd(c) - c.position) * pps;
          return block(
            { kind: "clip", id: c.id },
            c.position,
            clipEnd(c),
            `etl-mclip is-${info?.kind ?? tr.kind}`,
            <>
              {c.link && (
                <span class="etl-link" role="img" aria-label={t("Verknüpft: bewegt sich mit seinem Ton oder Bild")}>
                  <ToolIcon name="link" />
                </span>
              )}
              <span class="etl-item-name">{name}</span>
              {w > 120 && <span class="etl-clip-len">{fmtLen(clipEnd(c) - c.position)}</span>}
            </>,
            `${name} · ${tc(c.position)} – ${tc(clipEnd(c))} · ${t("Quelle")} ${tc(c.start)} – ${tc(c.end)}`,
            <>
              {info?.thumb && tr.kind === "video" && <span class="etl-thumb" style={{ backgroundImage: `url("${info.thumb}")` }} />}
              {info?.peaks && info.peaks.length > 1 && (info.duration ?? 0) > 0 && <ClipWave peaks={info.peaks} duration={info.duration!} from={c.start} to={c.end} />}
            </>,
          );
        })}
        {trans.map((w) =>
          block({ kind: "trans", id: w.id }, w.position, w.position + w.duration, "etl-trans", w.duration * pps > 50 ? w.kind : "", `${t("Übergang")} ${w.kind} · ${fmtLen(w.duration)}`),
        )}
      </div>
    );
  };

  const laneRow = (row: Extract<Row, { kind: "lane" }>) => {
    switch (row.key) {
      case "scenes":
        return (
          <div {...laneProps(row, "scenes")}>
            {timeline.scenes.map((c, i) => {
              const label = c.scene.moves.trim() || c.scene.title.trim() || (c.scene.card !== "none" ? CARD_LABEL[c.scene.card] : "");
              const side = /^(variante|variation|untervariante)/i.test(c.scene.label.trim());
              const w = c.dur * pps;
              return (
                <div
                  key={c.scene.id}
                  class={`etl-clip ${i === sel ? "on" : ""} ${c.scene.card !== "none" ? "is-card" : ""} ${side ? "is-side" : ""} ${c.mate ? "mate" : ""} ${w < 34 ? "tiny" : ""} ${w < 18 ? "dot" : ""} ${slot === i ? "slot" : ""}`}
                  style={{ left: `${c.start * pps}px`, width: `${w}px` }}
                  {...(p.bindMenu && p.menuFor ? p.bindMenu(() => [...p.menuFor!({ kind: "scene", i }), ...sceneExtra(i)]) : {})}
                >
                  <button
                    class="etl-clip-main"
                    onPointerDown={(e) => {
                      if (e.button !== 0) return;
                      if (razor) {
                        e.preventDefault();
                        e.stopPropagation();
                        if (sceneLocked) return;
                        const at = snapPoint(timeAt(e.clientX), []);
                        commit((x) => splitScene(x, timeline, i, at) ?? x);
                        return;
                      }
                      if (isFinger(e) && i !== sel) return tapFirst(e, () => (setItems([]), p.onSelect(i)));
                      setItems([]);
                      if (sceneLocked) return p.onSelect(i);
                      begin(e, { kind: "sceneMove", i, x0: e.clientX, moved: false, to: i });
                    }}
                    {...handlers}
                    onClick={(e) => e.detail === 0 && p.onSelect(i)}
                    title={`${t("Szene {0}", { 0: i + 1 })} · ${fmtLen(c.dur)}${label ? ` · ${label}` : ""}`}
                  >
                    <span class="etl-clip-no">{i + 1}</span>
                    {w > 46 && label && <span class="etl-clip-label">{label}</span>}
                    {w > 120 && <span class="etl-clip-len">{fmtLen(c.dur)}</span>}
                  </button>
                  {!sceneLocked && (
                    <span
                      class="etl-edge end"
                      role="slider"
                      tabIndex={0}
                      aria-label={t("Länge von Szene {0}", { 0: i + 1 })}
                      aria-valuenow={Math.round(c.dur * 10) / 10}
                      aria-valuemin={p.beat || 0.5}
                      aria-valuemax={MAX_SCENE_SECONDS}
                      title={t("Ziehen ändert die Länge")}
                      onPointerDown={(e) => {
                        p.onSelect(i);
                        begin(e, { kind: "scene", i, x0: e.clientX, d0: c.dur, pps, last: c.dur });
                      }}
                      onKeyDown={(e) => {
                        const dir = e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : 0;
                        if (!dir) return;
                        e.preventDefault();
                        e.stopPropagation();
                        p.onResize(i, snapLength(c.dur + dir * (p.beat || 0.1), p.beat));
                      }}
                      {...handlers}
                    />
                  )}
                </div>
              );
            })}
          </div>
        );
      case "caps":
        return (
          <div {...laneProps(row, "caps")}>
            {caps.map((c) => block({ kind: "cap", id: c.id }, c.start, c.end, "etl-cap", c.text, `${tc(c.start)} – ${tc(c.end)} · ${c.text}`))}
          </div>
        );
      case "layers":
        return (
          <div {...laneProps(row, "layers")}>
            {!layers.length && <span class="etl-empty">{t("Bilder und Texte fügst du im Tab „Ebenen“ hinzu.")}</span>}
            {layers.map((o, i) => {
              const s = spans[i];
              if (!s) return null;
              const text = o.kind === "text";
              // Too short to grab an edge: the whole block moves (zoom in to trim it).
              const wide = (s.end - s.start) * pps >= EDGE_MIN;
              const picked = p.overlay === o.id || isSel("layer", o.id);
              const locked = laneFlag(project, "layers", "locked");
              const down = (part: DragPart) => (e: PointerEvent) => {
                if (e.button !== 0) return;
                if (isFinger(e) && !picked) return tapFirst(e, () => (p.onOverlay(o.id), setItems([{ kind: "layer", id: o.id }])));
                if (locked) return (e.stopPropagation(), p.onOverlay(o.id));
                begin(e, { kind: "layer", id: o.id, part, x0: e.clientX, t0: timeAt(e.clientX), orig: o, pps, moved: part !== "body" });
              };
              return (
                <div
                  key={o.id}
                  class={`etl-layer ${text ? "is-text" : "is-image"} ${picked ? "on" : ""}`}
                  style={{ left: `${s.start * pps}px`, width: `${Math.max(6, (s.end - s.start) * pps)}px`, top: `${4 + layerRowsOf[i] * LAYER_ROW}px` }}
                  onContextMenu={p.bindMenu && p.menuFor ? p.bindMenu(() => p.menuFor!({ kind: "layer", id: o.id })).onContextMenu : undefined}
                  onPointerDown={down("body")}
                  {...handlers}
                >
                  {wide && !locked && <span class="etl-edge start" onPointerDown={down("start")} {...handlers} />}
                  <span class="etl-layer-text">{text ? o.text || TEXT_STYLE_LABEL[o.textStyle ?? "lower"]() : o.name || t("Bild")}</span>
                  {wide && !locked && <span class="etl-edge end" onPointerDown={down("end")} {...handlers} />}
                </div>
              );
            })}
          </div>
        );
      case "engage":
        return <div {...laneProps(row, "engage")}>{(project.engage ?? []).map((e) => block({ kind: "engage", id: e.id }, e.at, e.at + e.dur, "etl-engage", e.text || e.kind, `${e.kind} · ${tc(e.at)}`))}</div>;
      case "sfx":
        return <div {...laneProps(row, "sfx")}>{(project.sfx ?? []).map((s) => block({ kind: "sfx", id: s.id }, s.at, s.at, "etl-sfx", "", `${s.name || s.kind} · ${tc(s.at)}`))}</div>;
      case "voice":
        return p.voice ? (
          <div {...laneProps(row, "audio voice")}>
            <Wave buffer={p.voice} total={total} buckets={buckets} loop={false} />
          </div>
        ) : null;
      case "music":
        return p.music ? (
          <div {...laneProps(row, "audio music")}>
            <Wave buffer={p.music} total={total} buckets={buckets} loop start={p.musicStart ?? 0} beats={timeline.grid ? beatTicks(timeline.grid, total) : undefined} />
          </div>
        ) : null;
    }
  };
  const sceneExtra = (i: number): MenuItem[] => {
    const c = timeline.scenes[i];
    const inside = c && time > c.start + 0.2 && time < c.start + c.dur - 0.2;
    return [
      { sep: true },
      { label: t("Szene am Abspielkopf teilen"), disabled: !inside || sceneLocked, onClick: () => commit((x) => splitScene(x, timeline, i, time) ?? x) },
      { label: t("Szene nach links"), disabled: i === 0 || sceneLocked, onClick: () => (commit((x) => moveScene(x, i, i - 1)), p.onSelect(i - 1)) },
      { label: t("Szene nach rechts"), disabled: i >= project.scenes.length - 1 || sceneLocked, onClick: () => (commit((x) => moveScene(x, i, i + 1)), p.onSelect(i + 1)) },
    ];
  };

  return (
    <div class={`etl ${live ? "dragging" : ""} ${razor ? "razor" : ""} ${coarse ? "touch" : ""}`} ref={rootRef} tabIndex={-1} onKeyDown={onKeyDown}>
      <div class="etl-bar">
        {p.transport !== false && (
          <>
        <div class="etl-transport" role="group" aria-label={t("Wiedergabe")}>
          <button onClick={() => p.onSeek(0)} title={t("Zum Anfang (Pos1)")} aria-label={t("Zum Anfang (Pos1)")}>
            ⏮
          </button>
          <button onClick={() => p.onSelect(Math.max(0, sel - 1))} title={t("Vorige Szene (←)")} aria-label={t("Vorige Szene (←)")}>
            ◂
          </button>
          <button class="etl-play" onClick={p.onPlay} title={t("Abspielen / Pause (Leertaste)")} aria-label={p.playing ? t("Pause") : t("Abspielen")}>
            {p.playing ? "❚❚" : "▶"}
          </button>
          <button onClick={() => p.onSelect(Math.min(project.scenes.length - 1, sel + 1))} title={t("Nächste Szene (→)")} aria-label={t("Nächste Szene (→)")}>
            ▸
          </button>
          <button onClick={() => p.onSeek(total)} title={t("Zum Ende (Ende)")} aria-label={t("Zum Ende (Ende)")}>
            ⏭
          </button>
        </div>
        <span class="etl-clock">
          <span ref={clock}>{tc(time)}</span>
          <span class="faint"> / {tc(total)}</span>
        </span>
        <span class="etl-scene faint">{t("Szene {a} von {b}", { a: sel + 1, b: project.scenes.length })}</span>
          </>
        )}
        <div class="etl-tools" role="group" aria-label={t("Werkzeuge")}>
          <button class={!razor ? "on" : ""} aria-pressed={!razor} onClick={() => setRazor(false)} title={t("Auswahl: Clips wählen, ziehen und zuschneiden")}>
            <ToolIcon name="pointer" />
          </button>
          <button class={razor ? "on" : ""} aria-pressed={razor} onClick={() => setRazor(!razor)} title={t("Rasierklinge (C): Klick schneidet, Strg = links behalten, Umschalt = rechts behalten, Alt = Ripple")}>
            <ToolIcon name="razor" />
          </button>
          <button class={snap ? "on" : ""} aria-pressed={snap} onClick={() => setSnap(!snap)} title={t("Einrasten (S): Kanten springen an Clips, Marker und den Abspielkopf")}>
            <ToolIcon name="snap" />
          </button>
          <button class={ripple ? "on" : ""} aria-pressed={ripple} onClick={() => setRipple(!ripple)} title={t("Ripple: Löschen schließt die Lücke dahinter")}>
            <ToolIcon name="ripple" />
          </button>
          <span class="etl-sep" />
          <button onClick={() => doSlice("both", !items.length, false)} title={t("Am Abspielkopf teilen (Strg+K)")}>
            <ToolIcon name="split" />
          </button>
          <button onClick={() => commit((x) => toggleMarker(x, time))} title={t("Marker setzen (M)")}>
            <ToolIcon name="marker" />
          </button>
          {!!project.markers?.length && (
            <>
            <button onClick={() => api.stepMarker(-1)} title={t("Vorheriger Marker")} aria-label={t("Vorheriger Marker")}>
              ‹
            </button>
            <button onClick={() => api.stepMarker(1)} title={t("Nächster Marker")} aria-label={t("Nächster Marker")}>
              ›
            </button>
            </>
          )}
          <span class="etl-sep" />
          <button onClick={() => doAddTrack("video")} title={t("Videospur hinzufügen")}>
            <ToolIcon name="addv" />
          </button>
          <button onClick={() => doAddTrack("audio")} title={t("Audiospur hinzufügen")}>
            <ToolIcon name="adda" />
          </button>
        </div>
        {p.children}
        <span class="etl-gap" />
        <div class="etl-zoom" role="group" aria-label={t("Zoom der Zeitleiste")}>
          <button onClick={() => zoomTo(pps / 1.5)} title={t("Herauszoomen (−)")} aria-label={t("Herauszoomen (−)")}>
            −
          </button>
          <input
            type="range"
            min={Math.log(MIN_PPS)}
            max={Math.log(MAX_PPS)}
            step={0.01}
            value={Math.log(pps)}
            onInput={(e) => zoomTo(Math.exp(Number(e.currentTarget.value)))}
            aria-label={t("Zoom der Zeitleiste")}
          />
          <button onClick={() => zoomTo(pps * 1.5)} title={t("Hineinzoomen (+)")} aria-label={t("Hineinzoomen (+)")}>
            +
          </button>
          <button class={zoom === null ? "on" : ""} onClick={() => zoomTo(null)} title={t("Ganzes Video zeigen (0)")}>
            {t("Einpassen")}
          </button>
        </div>
      </div>

      <div class="etl-scroll" ref={scrollRef} onWheel={onWheel} onPointerMove={(e) => razor && !drag.current && setHover(timeAt(e.clientX))} onPointerLeave={() => setHover(null)}>
        <div class="etl-rows" style={{ width: `calc(var(--etl-head) + ${full + 16}px)` }}>
          <div class="etl-row ruler-row">
            <div class="etl-h corner">
              <span class="faint">{items.length ? t("{0} ausgewählt", { 0: items.length }) : ""}</span>
            </div>
            <div
              class="etl-ruler"
              style={{ backgroundSize: `${(step * pps) / 5}px 7px`, width: `${full}px` }}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                begin(e, { kind: "scrub" });
                p.onSeek(timeAt(e.clientX));
              }}
              onDblClick={(e) => commit((x) => toggleMarker(x, timeAt(e.clientX)))}
              {...handlers}
            >
              {marks.map((s) => (
                <span key={s} class="etl-mark" style={{ left: `${s * pps}px` }}>
                  {timecode(s, step < 1)}
                </span>
              ))}
              {(project.markers ?? []).map((m) => (
                <span
                  key={m.id}
                  class="etl-marker"
                  style={{ left: `${m.at * pps}px` }}
                  title={`${m.label || t("Marker")} · ${tc(m.at)}`}
                  onPointerDown={(e) => e.button === 0 && begin(e, { kind: "marker", id: m.id, x0: e.clientX, at0: m.at, pps, moved: false, targets: snapTargets(project, timeline, { playhead: time }) })}
                  onDblClick={(e) => (e.stopPropagation(), commit((x) => removeMarker(x, m.id)))}
                  {...bind(() => markerMenu(m.id))}
                  {...handlers}
                />
              ))}
              <span class="etl-headcap" ref={headCap} aria-hidden="true" />
              <input
                class="etl-scrub"
                type="range"
                min={0}
                max={timeline.total}
                step={0.01}
                value={time}
                onInput={(e) => p.onSeek(Number(e.currentTarget.value))}
                aria-label={t("Zeit")}
              />
            </div>
          </div>
          {rows.map((row) => (
            <div class="etl-row" key={row.key}>
              {head(row)}
              {row.kind === "track" ? trackLane(row) : laneRow(row)}
            </div>
          ))}
          <div class="etl-row etl-newtrack" onDragOver={(e) => (e.dataTransfer?.types.includes(MEDIA_DRAG_TYPE) || e.dataTransfer?.types.includes(PRESET_DRAG_TYPE)) && e.preventDefault()} onDrop={(e) => onDrop(e, null)}>
            <div class="etl-h corner">
              <button class="etl-add" onClick={() => doAddTrack("video")}>
                + {t("Spur")}
              </button>
            </div>
            <div class="etl-lane ghost" style={{ width: `${full}px` }} onPointerDown={laneDown} {...handlers}>
              <span class="etl-empty">{t("Hierher ziehen legt eine neue Spur an")}</span>
            </div>
          </div>

          <div class="etl-origin" ref={originRef} aria-hidden="true">
            {(project.markers ?? []).map((m) => (
              <span key={m.id} class="etl-marker-line" style={{ left: `${m.at * pps}px` }} />
            ))}
            {snapLine !== null && <span class="etl-snapline" style={{ left: `${snapLine * pps}px` }} />}
            {razor && hover !== null && <span class="etl-razorline" style={{ left: `${hover * pps}px` }} />}
            {dropAt && <span class="etl-snapline" style={{ left: `${dropAt.at * pps}px` }} />}
            <div class="etl-head" ref={headLine} />
          </div>
          {box && <div class="etl-box" style={{ left: `calc(var(--etl-head) + ${box.x}px)`, top: `${box.y}px`, width: `${box.w}px`, height: `${box.h}px` }} />}
        </div>
      </div>
    </div>
  );
}

/** Width of the sticky track headers (CSS variable on the scroll box). */
function headWidth(el: HTMLElement): number {
  const v = parseFloat(getComputedStyle(el).getPropertyValue("--etl-head"));
  return Number.isFinite(v) ? v : 0;
}

/** Track (free track id) or lane an item lives on. */
function laneOfRef(p: StudioProject, r: ItemRef): string {
  if (r.kind === "clip") return (p.clips ?? []).find((c) => c.id === r.id)?.track ?? "";
  if (r.kind === "trans") return (p.transitions ?? []).find((w) => w.id === r.id)?.track ?? "";
  return r.kind === "cap" ? "caps" : r.kind === "layer" ? "layers" : r.kind;
}

/** One edge of an item moved by `dt` from where it was when the drag began. */
function applyTrim(x: StudioProject, orig: StudioProject, r: ItemRef, edge: "start" | "end", dt: number, total: number, media?: (id: string) => MediaInfo | undefined): StudioProject {
  switch (r.kind) {
    case "clip": {
      const c = (orig.clips ?? []).find((k) => k.id === r.id);
      if (!c) return x;
      const next = trimClip(c, edge, dt, media?.(c.media)?.duration ?? 0);
      return { ...x, clips: (x.clips ?? []).map((k) => (k.id === r.id ? next : k)) };
    }
    case "trans": {
      const w = (orig.transitions ?? []).find((k) => k.id === r.id);
      if (!w) return x;
      const next = trimTransition(w, edge, dt);
      return { ...x, transitions: (x.transitions ?? []).map((k) => (k.id === r.id ? next : k)) };
    }
    case "cap": {
      const c = (orig.captions ?? []).find((k) => k.id === r.id) as Caption | undefined;
      if (!c) return x;
      const next = dragCaption(c, edge, dt, Math.max(total, c.end));
      return { ...x, captions: (x.captions ?? []).map((k) => (k.id === r.id ? { ...k, ...next } : k)).sort((a, b) => a.start - b.start) };
    }
    case "engage": {
      const e = (orig.engage ?? []).find((k) => k.id === r.id);
      if (!e) return x;
      const next = trimEngage(e, edge, dt);
      return { ...x, engage: (x.engage ?? []).map((k) => (k.id === r.id ? next : k)) };
    }
    default:
      return x;
  }
}

function flagLabel(f: TrackFlag, on: boolean): string {
  if (f === "locked") return on ? t("Entsperren") : t("Sperren");
  if (f === "muted") return on ? t("Ton an") : t("Stumm");
  return on ? t("Einblenden") : t("Ausblenden");
}

function FlagIcon({ flag, on }: { flag: TrackFlag; on: boolean }) {
  const common = { width: 13, height: 13, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", "stroke-width": 1.6, "stroke-linecap": "round" as const, "stroke-linejoin": "round" as const, "aria-hidden": true };
  if (flag === "locked")
    return (
      <svg {...common}>
        <rect x="3.5" y="7" width="9" height="6.5" rx="1.5" />
        <path d={on ? "M5.5 7V5a2.5 2.5 0 0 1 5 0v2" : "M5.5 7V5a2.5 2.5 0 0 1 4.6-1.4"} />
      </svg>
    );
  if (flag === "muted")
    return (
      <svg {...common}>
        <path d="M3 6h2.5L9 3v10L5.5 10H3z" />
        {on ? <path d="M11 6l3 4M14 6l-3 4" /> : <path d="M11.5 5.5a3.5 3.5 0 0 1 0 5" />}
      </svg>
    );
  return (
    <svg {...common}>
      <path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z" />
      {on ? <path d="M3 13L13 3" /> : <circle cx="8" cy="8" r="2" />}
    </svg>
  );
}

function ToolIcon({ name }: { name: "pointer" | "razor" | "snap" | "ripple" | "split" | "marker" | "addv" | "adda" | "link" }) {
  const common = { width: 16, height: 16, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", "stroke-width": 1.5, "stroke-linecap": "round" as const, "stroke-linejoin": "round" as const, "aria-hidden": true };
  switch (name) {
    case "pointer":
      return (
        <svg {...common}>
          <path d="M4 2.5l8 6-3.6.6 2 4-1.6.8-2-4L4 12.5z" />
        </svg>
      );
    case "razor":
      return (
        <svg {...common}>
          <circle cx="4.5" cy="11.5" r="2" />
          <circle cx="11.5" cy="11.5" r="2" />
          <path d="M5.8 10L12 2.5M10.2 10L4 2.5" />
        </svg>
      );
    case "snap":
      return (
        <svg {...common}>
          <path d="M3.5 2.5v6a4.5 4.5 0 0 0 9 0v-6" />
          <path d="M3.5 5h3M9.5 5h3" />
          <path d="M6.5 2.5v6a1.5 1.5 0 0 0 3 0v-6" />
        </svg>
      );
    case "ripple":
      return (
        <svg {...common}>
          <rect x="1.5" y="5" width="4" height="6" rx="1" />
          <rect x="10.5" y="5" width="4" height="6" rx="1" />
          <path d="M9.5 8H6.5M7.8 6.6L6.4 8l1.4 1.4" />
        </svg>
      );
    case "split":
      return (
        <svg {...common}>
          <rect x="1.5" y="5" width="5" height="6" rx="1" />
          <rect x="9.5" y="5" width="5" height="6" rx="1" />
          <path d="M8 2v12" />
        </svg>
      );
    case "link":
      return (
        <svg {...common}>
          <path d="M6.5 9.5l3-3M7 4.5l1-1a2.5 2.5 0 0 1 3.5 3.5l-1 1M9 11.5l-1 1a2.5 2.5 0 0 1-3.5-3.5l1-1" />
        </svg>
      );
    case "marker":
      return (
        <svg {...common}>
          <path d="M4.5 14V2.5h7l-2 3 2 3h-7" />
        </svg>
      );
    case "addv":
      return (
        <svg {...common}>
          <rect x="1.5" y="4" width="9" height="8" rx="1.5" />
          <path d="M10.5 7l3-1.5v5l-3-1.5M13 1.5v3M11.5 3h3" />
        </svg>
      );
    case "adda":
      return (
        <svg {...common}>
          <path d="M2 9.5v-3M5 12V4M8 10.5v-5M11 9V7" />
          <path d="M13.5 1.5v4M11.5 3.5h4" />
        </svg>
      );
  }
}

/** The song's beats inside the video (beat sync), for the ticks over the music lane. */
function beatTicks(g: BeatGrid, total: number): { t: number; down: boolean }[] {
  const out: { t: number; down: boolean }[] = [];
  for (let i = Math.ceil(-g.offset / g.period - 1e-6); ; i++) {
    const tk = g.offset + i * g.period;
    if (tk > total || out.length > 2000) break;
    out.push({ t: Math.round(tk * 1000) / 1000, down: (((i - g.bar) % 4) + 4) % 4 === 0 });
  }
  return out;
}

/** Waveform of a free audio or video clip: the part of the file between its in and out points. */
function ClipWave({ peaks: pk, duration, from, to }: { peaks: number[]; duration: number; from: number; to: number }) {
  const d = useMemo(() => {
    const a = Math.max(0, Math.floor((from / duration) * pk.length));
    const b = Math.min(pk.length, Math.max(a + 2, Math.ceil((to / duration) * pk.length)));
    const part = pk.slice(a, b);
    const n = part.length;
    let path = "M0 50";
    for (let i = 0; i < n; i++) path += ` L${((i / (n - 1)) * 1000).toFixed(1)} ${(50 - part[i] * 44).toFixed(1)}`;
    for (let i = n - 1; i >= 0; i--) path += ` L${((i / (n - 1)) * 1000).toFixed(1)} ${(50 + part[i] * 44).toFixed(1)}`;
    return path + " Z";
  }, [pk, duration, from, to]);
  return (
    <svg class="etl-cwave" viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

/** A sound's waveform under the video's time: the voice from the start, music looping like in the mix. */
function Wave({ buffer, total, buckets, loop, start = 0, beats }: { buffer: AudioBuffer; total: number; buckets: number; loop: boolean; start?: number; beats?: { t: number; down: boolean }[] }) {
  const path = useMemo(() => {
    const len = loop ? total : Math.min(total, buffer.duration);
    const n = Math.max(10, Math.round((buckets * len) / total));
    const data = buffer.getChannelData(0);
    // The sound's peaks, laid over the part of the video it plays under (music repeats).
    const per = peaks(data, Math.max(10, Math.round((n * buffer.duration) / Math.max(0.01, len))));
    // The song may start further in (beat sync puts its drop on the key move): shift the peaks by that much.
    const shift = Math.round((start / Math.max(0.01, buffer.duration)) * per.length);
    let d = "M0 50";
    const pts: string[] = [];
    for (let i = 0; i < n; i++) {
      const v = per[(i + shift) % per.length] ?? 0;
      pts.push(`${((i / n) * 1000).toFixed(1)} ${(50 - v * 46).toFixed(1)}`);
    }
    d += " L" + pts.join(" L");
    for (let i = n - 1; i >= 0; i--) {
      const v = per[(i + shift) % per.length] ?? 0;
      d += ` L${((i / n) * 1000).toFixed(1)} ${(50 + v * 46).toFixed(1)}`;
    }
    return { d: d + " Z", share: len / total };
  }, [buffer, total, buckets, loop, start]);
  return (
    <svg viewBox="0 0 1000 100" preserveAspectRatio="none" style={{ width: `${path.share * 100}%` }} aria-hidden="true">
      <path d={path.d} />
      {beats?.map((b) => {
        const x = ((b.t / total) * 1000) / path.share;
        return <line key={b.t} class={b.down ? "etl-beat down" : "etl-beat"} x1={x} x2={x} y1={b.down ? 0 : 30} y2={b.down ? 100 : 70} />;
      })}
    </svg>
  );
}
