// The editor's timeline, laid out like a video editing program: transport and zoom on top,
// a ruler with timecodes, and one track each for the scenes, the subtitle lines, the
// layers (pictures and texts), the voice and the music. A red playhead runs over all of
// them. Scenes are trimmed at their right edge; subtitle lines and layers are dragged and
// trimmed; a click on the ruler or an empty spot moves the playhead.
import type { ComponentChildren, RefObject } from "preact";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";

import { CARD_LABEL, type Caption, type Overlay, type StudioProject } from "./model";
import { TEXT_STYLE_LABEL } from "./GameTools";
import type { Timeline } from "./timeline";
import type { BeatGrid } from "./beatGrid";
import { dragCaption, dragOverlay, layerSpans, MAX_SCENE_SECONDS, peaks, rulerStep, snapLength, stackRows, timecode, type DragPart } from "./trackMath";
import type { MenuItem, useContextMenu } from "./ContextMenu";
import { dec, t } from "../../i18n";

const MIN_PPS = 2;
const MAX_PPS = 400;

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
  menuFor?: (target: { kind: "scene"; i: number } | { kind: "layer"; id: string } | { kind: "lane"; at: number }) => MenuItem[];
}

type Drag =
  | { kind: "scene"; i: number; x0: number; d0: number; pps: number; last: number }
  | { kind: "cap"; id: string; part: DragPart; x0: number; orig: Caption; pps: number; moved: boolean }
  | { kind: "layer"; id: string; part: DragPart; x0: number; t0: number; orig: Overlay; pps: number; moved: boolean }
  | { kind: "scrub" };

const fmtLen = (s: number) => `${s.toFixed(1).replace(".", dec())} s`;
const tc = (s: number) => timecode(s).replace(".", dec());

export function EditTimeline(p: EditTimelineProps) {
  const { project, timeline, time, sel } = p;
  const total = Math.max(0.1, timeline.total);
  const scrollRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const headLine = useRef<HTMLDivElement>(null);
  const clock = useRef<HTMLSpanElement>(null);
  const drag = useRef<Drag | null>(null);
  const [width, setWidth] = useState(800);
  const [zoom, setZoom] = useState<number | null>(null);
  const [capSel, setCapSel] = useState<string | null>(null);
  const [live, setLive] = useState(false);

  // "Fit" fills the visible width with the whole video; a zoom level is pixels per second.
  const fit = Math.max(MIN_PPS, (width - 16) / total);
  const pps = zoom ?? fit;
  const full = Math.max(width - 16, total * pps);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  // The playhead while playing: moved in the DOM, and the view scrolls along like in an editing program.
  const place = (tk: number) => {
    const x = tk * pps;
    if (headLine.current) headLine.current.style.transform = `translateX(${x}px)`;
    if (clock.current) clock.current.textContent = tc(tk);
    const el = scrollRef.current;
    if (el && zoom !== null) {
      if (x > el.scrollLeft + el.clientWidth - 40 || x < el.scrollLeft) el.scrollLeft = Math.max(0, x - 60);
    }
  };
  p.headRef.current = place;
  useLayoutEffect(() => place(time));

  // Keep the playhead in view when zooming in.
  const zoomTo = (next: number | null) => {
    const el = scrollRef.current;
    setZoom(next === null ? null : Math.max(MIN_PPS, Math.min(MAX_PPS, next)));
    if (el && next !== null) requestAnimationFrame(() => (el.scrollLeft = Math.max(0, time * next - el.clientWidth / 2)));
  };

  const timeAt = (clientX: number) => {
    const r = innerRef.current?.getBoundingClientRect();
    return r ? Math.max(0, Math.min(total, (clientX - r.left) / pps)) : 0;
  };

  // ---- dragging
  const begin = (e: PointerEvent, d: Drag) => {
    e.preventDefault();
    e.stopPropagation();
    drag.current = d;
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    setLive(true);
  };
  const move = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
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
    const dt = (e.clientX - d.x0) / d.pps;
    if (!d.moved && Math.abs(e.clientX - d.x0) < 3) return;
    d.moved = true;
    if (d.kind === "cap") {
      const next = dragCaption(d.orig, d.part, dt, total);
      p.onProject((x) => ({ ...x, captions: (x.captions ?? []).map((c) => (c.id === d.id ? { ...c, ...next } : c)).sort((a, b) => a.start - b.start) }));
    } else {
      const next = dragOverlay(d.orig, project, timeline, d.part, d.t0, d.t0 + dt);
      p.onProject((x) => ({ ...x, overlays: (x.overlays ?? []).map((o) => (o.id === d.id ? { ...o, ...next } : o)) }));
    }
  };
  const end = () => {
    const d = drag.current;
    drag.current = null;
    setLive(false);
    if (!d) return;
    // A click without a drag selects the line or layer and puts the playhead on it.
    if (d.kind === "cap" && !d.moved) {
      setCapSel(d.id);
      p.onSeek(Math.min(total, d.orig.start + 0.05));
    } else if (d.kind === "layer" && !d.moved) {
      p.onOverlay(d.id);
      const span = layerSpans(project, timeline)[(project.overlays ?? []).findIndex((o) => o.id === d.id)];
      if (span) p.onSeek(Math.min(span.end - 0.05, span.start + Math.min(1, (span.end - span.start) / 2)));
    }
  };
  const handlers = { onPointerMove: move, onPointerUp: end, onPointerCancel: end };

  // + and - zoom, 0 fits the whole video; Delete removes the subtitle line picked in the timeline.
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest?.("input, textarea, select") || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "+" || e.key === "=") zoomTo(pps * 1.5);
      else if (e.key === "-") zoomTo(pps / 1.5);
      else if (e.key === "0") zoomTo(null);
      else if (!capSel) return;
      else if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        p.onProject((x) => ({ ...x, captions: (x.captions ?? []).filter((c) => c.id !== capSel) }));
        setCapSel(null);
      } else if (e.key === "Escape") setCapSel(null);
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  });

  // Ctrl + wheel zooms around the pointer, as in editing programs; a plain wheel scrolls sideways.
  const onWheel = (e: WheelEvent) => {
    const el = scrollRef.current;
    if (!el) return;
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const at = timeAt(e.clientX);
      const next = Math.max(MIN_PPS, Math.min(MAX_PPS, pps * (e.deltaY < 0 ? 1.2 : 1 / 1.2)));
      const offset = e.clientX - el.getBoundingClientRect().left;
      setZoom(next);
      requestAnimationFrame(() => (el.scrollLeft = Math.max(0, at * next - offset)));
    } else if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && el.scrollWidth > el.clientWidth) {
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    }
  };

  // ---- tracks
  const step = rulerStep(pps);
  const marks = useMemo(() => {
    const out: number[] = [];
    for (let s = 0; s <= total + 1e-6; s += step) out.push(Math.round(s * 1000) / 1000);
    return out;
  }, [total, step]);
  const caps = project.captions ?? [];
  const showCaps = caps.length > 0 || project.video.subtitles === "track";
  const layers = project.overlays ?? [];
  const spans = useMemo(() => layerSpans(project, timeline), [project, timeline]);
  const rows = useMemo(() => {
    const order = spans.map((s, i) => ({ i, s })).filter((x) => x.s) as { i: number; s: { start: number; end: number } }[];
    order.sort((a, b) => a.s.start - b.s.start);
    const r = stackRows(order.map((x) => x.s));
    const out = new Array<number>(spans.length).fill(0);
    order.forEach((x, k) => (out[x.i] = r[k]));
    return out;
  }, [spans]);
  const layerRows = Math.max(1, ...rows.map((r) => r + 1));
  const buckets = Math.max(100, Math.min(3000, Math.round(full / 3)));

  return (
    <div class={`etl ${live ? "dragging" : ""}`}>
      <div class="etl-bar">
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
        <span class="etl-gap" />
        {p.children}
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

      <div class="etl-body">
        <div class="etl-heads" aria-hidden="true">
          <span class="etl-h ruler" />
          <span class="etl-h scenes">{t("Szenen")}</span>
          {showCaps && <span class="etl-h caps">{t("Untertitel")}</span>}
          <span class="etl-h layers" style={{ height: `${layerRows * 24 + 8}px` }}>
            {t("Ebenen")}
          </span>
          {p.voice && <span class="etl-h audio">{t("Stimme")}</span>}
          {p.music && <span class="etl-h audio">{t("Musik")}</span>}
        </div>
        <div class="etl-scroll" ref={scrollRef} onWheel={onWheel}>
          <div class="etl-inner" ref={innerRef} style={{ width: `${full}px` }}>
            <div
              class="etl-ruler"
              style={{ backgroundSize: `${(step * pps) / 5}px 7px` }}
              onPointerDown={(e) => {
                begin(e, { kind: "scrub" });
                p.onSeek(timeAt(e.clientX));
              }}
              {...handlers}
            >
              {marks.map((s) => (
                <span key={s} class="etl-mark" style={{ left: `${s * pps}px` }}>
                  {timecode(s, step < 1)}
                </span>
              ))}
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

            <div class="etl-lane scenes" onContextMenu={(e) => {
              if (e.target !== e.currentTarget || !p.bindMenu || !p.menuFor) return;
              p.bindMenu(() => p.menuFor!({ kind: "lane", at: timeAt(e.clientX) })).onContextMenu(e);
            }} onPointerDown={(e) => e.target === e.currentTarget && (begin(e, { kind: "scrub" }), p.onSeek(timeAt(e.clientX)))} {...handlers}>
              {timeline.scenes.map((c, i) => {
                const label = c.scene.moves.trim() || c.scene.title.trim() || (c.scene.card !== "none" ? CARD_LABEL[c.scene.card] : "");
                const side = /^(variante|variation|untervariante)/i.test(c.scene.label.trim());
                const w = c.dur * pps;
                return (
                  <div
                    key={c.scene.id}
                    class={`etl-clip ${i === sel ? "on" : ""} ${c.scene.card !== "none" ? "is-card" : ""} ${side ? "is-side" : ""} ${c.mate ? "mate" : ""} ${w < 34 ? "tiny" : ""} ${w < 18 ? "dot" : ""}`}
                    style={{ left: `${c.start * pps}px`, width: `${w}px` }}
                    {...(p.bindMenu && p.menuFor ? p.bindMenu(() => p.menuFor!({ kind: "scene", i })) : {})}
                  >
                    <button class="etl-clip-main" onClick={() => p.onSelect(i)} title={`${t("Szene {0}", { 0: i + 1 })} · ${fmtLen(c.dur)}${label ? ` · ${label}` : ""}`}>
                      <span class="etl-clip-no">{i + 1}</span>
                      {w > 46 && label && <span class="etl-clip-label">{label}</span>}
                      {w > 120 && <span class="etl-clip-len">{fmtLen(c.dur)}</span>}
                    </button>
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
                  </div>
                );
              })}
            </div>

            {showCaps && (
              <div class="etl-lane caps" onPointerDown={(e) => e.target === e.currentTarget && (setCapSel(null), begin(e, { kind: "scrub" }), p.onSeek(timeAt(e.clientX)))} {...handlers}>
                {caps.map((c) => (
                  <div
                    key={c.id}
                    class={`etl-cap ${capSel === c.id ? "on" : ""}`}
                    style={{ left: `${c.start * pps}px`, width: `${Math.max(4, (c.end - c.start) * pps)}px` }}
                    title={`${tc(c.start)} – ${tc(c.end)} · ${c.text}`}
                    onPointerDown={(e) => begin(e, { kind: "cap", id: c.id, part: "body", x0: e.clientX, orig: c, pps, moved: false })}
                    {...handlers}
                  >
                    {(c.end - c.start) * pps >= 24 && <span class="etl-edge start" onPointerDown={(e) => begin(e, { kind: "cap", id: c.id, part: "start", x0: e.clientX, orig: c, pps, moved: true })} {...handlers} />}
                    <span class="etl-cap-text">{c.text}</span>
                    {(c.end - c.start) * pps >= 24 && <span class="etl-edge end" onPointerDown={(e) => begin(e, { kind: "cap", id: c.id, part: "end", x0: e.clientX, orig: c, pps, moved: true })} {...handlers} />}
                  </div>
                ))}
              </div>
            )}

            <div class="etl-lane layers" style={{ height: `${layerRows * 24 + 8}px` }} onContextMenu={(e) => {
              if (e.target !== e.currentTarget || !p.bindMenu || !p.menuFor) return;
              p.bindMenu(() => p.menuFor!({ kind: "lane", at: timeAt(e.clientX) })).onContextMenu(e);
            }} onPointerDown={(e) => e.target === e.currentTarget && (begin(e, { kind: "scrub" }), p.onSeek(timeAt(e.clientX)))} {...handlers}>
              {!layers.length && <span class="etl-empty">{t("Bilder und Texte fügst du im Tab „Ebenen“ hinzu.")}</span>}
              {layers.map((o, i) => {
                const s = spans[i];
                if (!s) return null;
                const text = o.kind === "text";
                // Too short to grab an edge: the whole block moves (zoom in to trim it).
                const wide = (s.end - s.start) * pps >= 24;
                return (
                  <div
                    key={o.id}
                    class={`etl-layer ${text ? "is-text" : "is-image"} ${p.overlay === o.id ? "on" : ""}`}
                    style={{ left: `${s.start * pps}px`, width: `${Math.max(6, (s.end - s.start) * pps)}px`, top: `${4 + rows[i] * 24}px` }}
                    onContextMenu={p.bindMenu && p.menuFor ? p.bindMenu(() => p.menuFor!({ kind: "layer", id: o.id })).onContextMenu : undefined}
                    onPointerDown={(e) => begin(e, { kind: "layer", id: o.id, part: "body", x0: e.clientX, t0: timeAt(e.clientX), orig: o, pps, moved: false })}
                    {...handlers}
                  >
                    {wide && <span class="etl-edge start" onPointerDown={(e) => begin(e, { kind: "layer", id: o.id, part: "start", x0: e.clientX, t0: timeAt(e.clientX), orig: o, pps, moved: true })} {...handlers} />}
                    <span class="etl-layer-text">{text ? o.text || TEXT_STYLE_LABEL[o.textStyle ?? "lower"]() : o.name || t("Bild")}</span>
                    {wide && <span class="etl-edge end" onPointerDown={(e) => begin(e, { kind: "layer", id: o.id, part: "end", x0: e.clientX, t0: timeAt(e.clientX), orig: o, pps, moved: true })} {...handlers} />}
                  </div>
                );
              })}
            </div>

            {p.voice && <Wave buffer={p.voice} total={total} buckets={buckets} loop={false} kind="voice" />}
            {p.music && <Wave buffer={p.music} total={total} buckets={buckets} loop kind="music" start={p.musicStart ?? 0} beats={timeline.grid ? beatTicks(timeline.grid, total) : undefined} />}

            <div class="etl-head" ref={headLine} aria-hidden="true">
              <span />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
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

/** A sound's waveform under the video's time: the voice from the start, music looping like in the mix. */
function Wave({ buffer, total, buckets, loop, kind, start = 0, beats }: { buffer: AudioBuffer; total: number; buckets: number; loop: boolean; kind: "voice" | "music"; start?: number; beats?: { t: number; down: boolean }[] }) {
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
    <div class={`etl-lane audio ${kind}`}>
      <svg viewBox="0 0 1000 100" preserveAspectRatio="none" style={{ width: `${path.share * 100}%` }} aria-hidden="true">
        <path d={path.d} />
        {beats?.map((b) => {
          const x = ((b.t / total) * 1000) / path.share;
          return <line key={b.t} class={b.down ? "etl-beat down" : "etl-beat"} x1={x} x2={x} y1={b.down ? 0 : 30} y2={b.down ? 100 : 70} />;
        })}
      </svg>
    </div>
  );
}
