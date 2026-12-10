// The sound of one clip as a waveform you can work on with the mouse or a finger: the stretch the clip plays is lit, the
// rest of the file is dimmed; the two edges trim the in and out point, the small squares at the top set the fade in and
// fade out (drawn as ramps), a tap elsewhere moves the playhead there. "Clip" zooms onto the played stretch, "File"
// shows the whole file to pick another stretch. Everything is in seconds of the file; fades are timeline seconds
// (the clip's speed converts between them).
import { useEffect, useRef, useState } from "preact/hooks";
import { t } from "../../../i18n";
import { drawWaveform, type Peaks } from "../media/waveform";

export interface AudioWaveEditorProps {
  peaks: Peaks;
  /** Length of the file in seconds. */
  duration: number;
  start: number;
  end: number;
  fadeIn: number;
  fadeOut: number;
  /** Clip speed (source seconds per timeline second). */
  speed: number;
  /** Second of the file under the playhead, when the playhead is inside the clip. */
  playhead?: number | null;
  /** The clip's sound is switched off (drawn grey). */
  off?: boolean;
  onTrim: (patch: { start?: number; end?: number }) => void;
  onFades: (patch: { fadeIn?: number; fadeOut?: number }) => void;
  onSeek?: (fileSecond: number) => void;
}

type Drag = "in" | "out" | "fadeIn" | "fadeOut";
const r2 = (n: number) => Math.round(n * 100) / 100;

/** The part of the file shown: the clip with some room around it, or the whole file. */
export function waveView(start: number, end: number, duration: number, zoom: boolean): [number, number] {
  const total = Math.max(duration, end, 0.1);
  if (!zoom) return [0, total];
  const pad = (end - start) * 0.25 + 0.5;
  return [Math.max(0, start - pad), Math.min(total, end + pad)];
}

export function AudioWaveEditor(p: AudioWaveEditorProps) {
  const [zoom, setZoom] = useState(true);
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ what: Drag; view: [number, number] } | null>(null);
  const [frozen, setFrozen] = useState<[number, number] | null>(null);
  const view = frozen ?? waveView(p.start, p.end, p.duration, zoom);
  const [from, to] = view;
  const span = Math.max(0.01, to - from);
  const pct = (s: number) => `${(Math.max(0, Math.min(1, (s - from) / span)) * 100).toFixed(3)}%`;
  const len = Math.max(0.04, (p.end - p.start) / Math.max(0.01, p.speed));
  const fadeInEnd = p.start + Math.min(p.fadeIn, len) * p.speed;
  const fadeOutStart = p.end - Math.min(p.fadeOut, len) * p.speed;

  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const draw = () => {
      const w = Math.max(1, Math.round(c.clientWidth * devicePixelRatio));
      const h = Math.max(1, Math.round(c.clientHeight * devicePixelRatio));
      if (c.width !== w) c.width = w;
      if (c.height !== h) c.height = h;
      const ctx = c.getContext("2d");
      if (!ctx) return;
      ctx.clearRect(0, 0, w, h);
      drawWaveform(ctx, p.peaks, { x: 0, y: 0, w, h }, from, to, getComputedStyle(c).color || "#7c8cff");
    };
    draw();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(draw) : null;
    ro?.observe(c);
    return () => ro?.disconnect();
  }, [p.peaks, from, to]);

  const secondAt = (clientX: number, v: [number, number]) => {
    const r = box.current!.getBoundingClientRect();
    return v[0] + (Math.max(0, Math.min(r.width, clientX - r.left)) / Math.max(1, r.width)) * (v[1] - v[0]);
  };
  const apply = (what: Drag, s: number) => {
    if (what === "in") p.onTrim({ start: r2(Math.min(s, p.end - 0.05)) });
    else if (what === "out") p.onTrim({ end: r2(Math.max(s, p.start + 0.05)) });
    else if (what === "fadeIn") p.onFades({ fadeIn: r2(Math.max(0, Math.min(len / 2, (s - p.start) / p.speed))) });
    else p.onFades({ fadeOut: r2(Math.max(0, Math.min(len / 2, (p.end - s) / p.speed))) });
  };
  const grab = (what: Drag) => (e: PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    // The view stays put while dragging, so the edge does not run away under the pointer.
    drag.current = { what, view };
    setFrozen(view);
  };
  const move = (e: PointerEvent) => {
    const d = drag.current;
    if (d) apply(d.what, secondAt(e.clientX, d.view));
  };
  const release = () => {
    drag.current = null;
    setFrozen(null);
  };
  const handle = (what: Drag, at: number, cls: string, label: string) => (
    <div class={`awe-h ${cls}`} style={{ left: pct(at) }} role="slider" aria-label={label} aria-valuenow={r2(at)} onPointerDown={grab(what)} onPointerMove={move} onPointerUp={release} onPointerCancel={release} />
  );

  return (
    <div class={`awe ${p.off ? "off" : ""}`}>
      <div class="awe-bar">
        <div class="segmented studio-seg" role="group" aria-label={t("Ansicht")}>
          <button class={zoom ? "active" : ""} aria-pressed={zoom} onClick={() => setZoom(true)}>
            {t("Clip")}
          </button>
          <button class={!zoom ? "active" : ""} aria-pressed={!zoom} onClick={() => setZoom(false)}>
            {t("Ganze Datei")}
          </button>
        </div>
        <span class="awe-read">
          {r2(p.start)} – {r2(p.end)} s
        </span>
      </div>
      <div ref={box} class="awe-box" onPointerDown={(e) => p.onSeek && !drag.current && p.onSeek(secondAt(e.clientX, view))}>
        <canvas ref={canvas} class="awe-wave" />
        <div class="awe-dim" style={{ left: 0, width: pct(p.start) }} />
        <div class="awe-dim" style={{ left: pct(p.end), right: 0 }} />
        <svg class="awe-fades" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <polyline
            points={[
              [p.start, 100],
              [fadeInEnd, 0],
              [fadeOutStart, 0],
              [p.end, 100],
            ]
              .map(([s, y]) => `${((s - from) / span) * 100},${y}`)
              .join(" ")}
          />
        </svg>
        {p.playhead != null && p.playhead >= from && p.playhead <= to && <div class="awe-play" style={{ left: pct(p.playhead) }} />}
        {handle("in", p.start, "edge in", t("Anfang"))}
        {handle("out", p.end, "edge out", t("Ende"))}
        {handle("fadeIn", fadeInEnd, "fade", t("Einblenden"))}
        {handle("fadeOut", fadeOutStart, "fade", t("Ausblenden"))}
      </div>
    </div>
  );
}
