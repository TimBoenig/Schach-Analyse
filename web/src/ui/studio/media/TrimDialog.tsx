// The trim window (an editor's "split clip" dialog): a player for one library
// file with a range bar under it showing the film's frames or the sound's
// waveform. Drag the two handles (or press I and O at the playhead) to set the
// in and out point, play just that stretch on repeat, and keep it as a part of
// its own in the library. The file itself stays untouched. Opened without
// trimming it is the preview player of the library.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";

import { t } from "../../../i18n";
import { mediaFile, parseTimecode, rangeOf, timecode, type MediaItem } from "./mediaLibrary";
import { filmstrip } from "./probe";
import { drawWaveform } from "./waveform";

const STRIP = 10;

export function TrimDialog(p: { item: MediaItem; preview?: boolean; onSave: (start: number, end: number, name: string) => void; onClose: () => void }) {
  const { item } = p;
  const [range0, range1] = rangeOf(item);
  const total = item.kind === "image" ? 0 : item.duration;
  const [url, setUrl] = useState<string | null>(null);
  const [a, setA] = useState(range0);
  const [b, setB] = useState(range1 || total);
  const [now, setNow] = useState(range0);
  const [playing, setPlaying] = useState(false);
  const [loop, setLoop] = useState(true);
  const [name, setName] = useState("");
  const [strip, setStrip] = useState<string[]>([]);
  const [inText, setInText] = useState(timecode(range0));
  const [outText, setOutText] = useState(timecode(range1 || total));
  const media = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const wave = useRef<HTMLCanvasElement>(null);
  const card = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    let made: string | null = null;
    void mediaFile(item.source ?? item.id).then((blob) => {
      if (!live || !blob) return;
      made = URL.createObjectURL(blob);
      setUrl(made);
      if (item.kind === "video") void filmstrip(blob, 0, total, STRIP).then((s) => live && setStrip(s));
    });
    card.current?.focus();
    return () => {
      live = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [item.id]);

  // The waveform of a sound file (and of a film's sound) behind the range bar.
  useEffect(() => {
    const c = wave.current;
    if (!c || !item.peaks || !total) return;
    c.width = c.clientWidth * (window.devicePixelRatio || 1);
    c.height = c.clientHeight * (window.devicePixelRatio || 1);
    const g = c.getContext("2d");
    if (!g) return;
    g.clearRect(0, 0, c.width, c.height);
    drawWaveform(g, item.peaks, { x: 0, y: 0, w: c.width, h: c.height }, 0, total, item.kind === "audio" ? "#8f9bff" : "rgba(255,255,255,.55)");
  }, [item.id, url]);

  // Playback: the playhead follows the player; at the out point it jumps back to the in point (repeat) or stops.
  useEffect(() => {
    const el = media.current;
    if (!el || !playing) return;
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      setNow(el.currentTime);
      if (!p.preview && el.currentTime >= b) {
        if (loop) el.currentTime = a;
        else {
          el.pause();
          setPlaying(false);
        }
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, a, b, loop]);

  const seek = (x: number) => {
    const v = Math.max(0, Math.min(total, x));
    setNow(v);
    if (media.current) media.current.currentTime = v;
  };
  const toggle = () => {
    const el = media.current;
    if (!el) return;
    if (playing) {
      el.pause();
      setPlaying(false);
    } else {
      if (!p.preview && (el.currentTime < a || el.currentTime >= b - 0.02)) el.currentTime = a;
      void el.play().then(() => setPlaying(true));
    }
  };
  const setIn = (v: number) => {
    const x = Math.max(0, Math.min(v, b - 0.05));
    setA(x);
    setInText(timecode(x));
  };
  const setOut = (v: number) => {
    const x = Math.min(total, Math.max(v, a + 0.05));
    setB(x);
    setOutText(timecode(x));
  };

  const secAt = (clientX: number) => {
    const r = bar.current?.getBoundingClientRect();
    if (!r || !total) return 0;
    return ((clientX - r.left) / r.width) * total;
  };
  /** Dragging on the bar: near a handle moves it, otherwise it scrubs the playhead. */
  const down = (e: PointerEvent) => {
    if (!total) return;
    const at = secAt(e.clientX);
    const r = bar.current!.getBoundingClientRect();
    const near = (x: number) => Math.abs(((x - at) / total) * r.width) < 12;
    const what = p.preview ? "head" : near(a) ? "in" : near(b) ? "out" : "head";
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const move = (x: number) => (what === "in" ? setIn(x) : what === "out" ? setOut(x) : seek(x));
    move(at);
    const onMove = (ev: PointerEvent) => move(secAt(ev.clientX));
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const keys = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement).tagName === "INPUT") return;
    const k = e.key.toLowerCase();
    if (k === " ") toggle();
    else if (k === "i" && !p.preview) setIn(now);
    else if (k === "o" && !p.preview) setOut(now);
    else if (k === "arrowleft") seek(now - (e.shiftKey ? 1 : 1 / 30));
    else if (k === "arrowright") seek(now + (e.shiftKey ? 1 : 1 / 30));
    else if (k === "home") seek(p.preview ? 0 : a);
    else if (k === "end") seek(p.preview ? total : b);
    else if (k === "escape") p.onClose();
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  const pct = (x: number) => `${total ? (x / total) * 100 : 0}%`;
  const len = useMemo(() => Math.max(0, b - a), [a, b]);

  return (
    <div class="studio-modal" role="dialog" aria-modal="true" aria-label={p.preview ? t("Vorschau") : t("Zuschneiden")} onClick={(e) => e.target === e.currentTarget && p.onClose()}>
      <div class="studio-modal-card mx-trim" ref={card} tabIndex={-1} onKeyDown={keys}>
        <h3>
          {p.preview ? t("Vorschau") : t("Zuschneiden")} · {item.name}
        </h3>
        <div class={`mx-player ${item.kind}`}>
          {url && item.kind === "video" && <video ref={media} src={url} playsInline preload="auto" onPause={() => setPlaying(false)} onLoadedData={() => seek(range0)} />}
          {url && item.kind === "audio" && <audio ref={media} src={url} preload="auto" onPause={() => setPlaying(false)} onLoadedData={() => seek(range0)} />}
          {url && item.kind === "image" && <img src={url} alt={item.name} />}
          {item.kind === "audio" && item.thumb && <img class="mx-player-wave" src={item.thumb} alt="" />}
        </div>

        {total > 0 && (
          <>
            <div class="mx-transport">
              <button class="btn ghost small" onClick={() => seek(p.preview ? 0 : a)} title={t("Zum Anfang (Pos1)")}>
                |◀
              </button>
              <button class="btn primary small" onClick={toggle} title={t("Abspielen / Pause (Leertaste)")}>
                {playing ? t("Pause") : t("Abspielen")}
              </button>
              <button class="btn ghost small" onClick={() => seek(p.preview ? total : b)} title={t("Zum Ende (Ende)")}>
                ▶|
              </button>
              <span class="mx-time">
                {timecode(now)} / {timecode(total)}
              </span>
              {!p.preview && (
                <label class="mx-check">
                  <input type="checkbox" checked={loop} onChange={(e) => setLoop(e.currentTarget.checked)} />
                  {t("Bereich wiederholen")}
                </label>
              )}
            </div>
            <div class="mx-rangebar" ref={bar} onPointerDown={down}>
              <div class="mx-strip">
                {strip.map((src, i) => (
                  <img key={i} src={src} alt="" />
                ))}
              </div>
              <canvas ref={wave} class="mx-wave" />
              {!p.preview && (
                <>
                  <div class="mx-shade" style={{ left: 0, width: pct(a) }} />
                  <div class="mx-shade" style={{ left: pct(b), right: 0 }} />
                  <div class="mx-sel" style={{ left: pct(a), width: pct(b - a) }} />
                  <div class="mx-handle in" style={{ left: pct(a) }} aria-label={t("Anfang")} />
                  <div class="mx-handle out" style={{ left: pct(b) }} aria-label={t("Ende")} />
                </>
              )}
              <div class="mx-head" style={{ left: pct(now) }} />
            </div>
          </>
        )}

        {!p.preview && total > 0 && (
          <>
            <div class="mx-inline">
              <label>
                {t("Anfang")}
                <input value={inText} onInput={(e) => setInText(e.currentTarget.value)} onBlur={() => setIn(parseTimecode(inText) ?? a)} />
              </label>
              <button class="btn ghost small" onClick={() => setIn(now)} title={t("Taste I")}>
                {t("Anfang hier (I)")}
              </button>
              <label>
                {t("Ende")}
                <input value={outText} onInput={(e) => setOutText(e.currentTarget.value)} onBlur={() => setOut(parseTimecode(outText) ?? b)} />
              </label>
              <button class="btn ghost small" onClick={() => setOut(now)} title={t("Taste O")}>
                {t("Ende hier (O)")}
              </button>
              <span class="small muted">{t("Länge {len}", { len: timecode(len) })}</span>
            </div>
            <label class="mx-field mx-name">
              <span>{t("Name des Teilclips")}</span>
              <input value={name} placeholder={`${item.name} (${timecode(a)} – ${timecode(b)})`} onInput={(e) => setName(e.currentTarget.value)} />
            </label>
            <p class="small muted">{t("Der Teilclip erscheint als eigener Eintrag in der Bibliothek. Die Originaldatei bleibt unverändert.")}</p>
          </>
        )}

        <div class="studio-modal-actions">
          {!p.preview && total > 0 && (
            <button class="btn primary" onClick={() => p.onSave(a, b, name)} disabled={len < 0.05}>
              {t("Als Teilclip speichern")}
            </button>
          )}
          <button class="btn ghost" onClick={p.onClose}>
            {t("Schließen")}
          </button>
        </div>
      </div>
    </div>
  );
}

