// What a photo, film or sound clip needs first: cut it to length, cut off the edges of a picture, set the volume and fades.
// Works on the TrackClip itself (position, start, end) and on its ClipFx (crop, fadeIn, fadeOut, volume, speed).
import { useState } from "preact/hooks";
import { t } from "../../../i18n";
import type { MediaItem } from "../media/mediaLibrary";
import { clipLength, type TrackClip } from "../tracks";
import { Slider, Toggle } from "../studioUi";
import { EQ_BANDS, EQ_LABEL, EQ_LIMIT, EQ_PRESETS, presetOf, sanitizeEq } from "./soundEq";
import { cleanCrop, clampSpeed, setSpeed, type ClipFx } from "./clipFx";
import { fxOf } from "./clipRender";
import { scaleFx } from "../clipLayer";
import { propAt } from "./clipFx";
import { AudioWaveEditor } from "./AudioWaveEditor";
import { gainDb, isSoundOff, normalizeGain } from "../media/audioEdit";

const r2 = (n: number) => Math.round(n * 100) / 100;
export const SPEED_CHOICES = [0.5, 0.75, 1, 1.25, 1.5, 2];

/** The clip with a new in point, out point or place, kept inside the file; a picture has no file length to respect. */
export function trimNumbers(c: TrackClip, item: Pick<MediaItem, "kind" | "duration"> | undefined, patch: Partial<Pick<TrackClip, "position" | "start" | "end">>): TrackClip {
  const limit = item && item.kind !== "image" && item.duration > 0 ? item.duration : Infinity;
  let start = patch.start ?? c.start;
  let end = patch.end ?? c.end;
  start = Math.max(0, Math.min(start, limit - 0.04));
  end = Math.min(limit, Math.max(end, start + 0.04));
  if (patch.start !== undefined && start >= end - 0.04) end = Math.min(limit, start + 0.04);
  return { ...c, position: Math.max(0, patch.position ?? c.position), start: r2(start), end: r2(end) };
}

function Num({ label, value, min, max, step = 0.05, onChange }: { label: string; value: number; min?: number; max?: number; step?: number; onChange: (v: number) => void }) {
  return (
    <label class="studio-field fx-num">
      <span class="studio-label">{label}</span>
      <input type="number" value={r2(value)} min={min} max={max} step={step} onChange={(e) => Number.isFinite(e.currentTarget.valueAsNumber) && onChange(e.currentTarget.valueAsNumber)} />
    </label>
  );
}

export function ClipTrimPanel({
  clip,
  item,
  kt,
  onClip,
  playhead,
  onSeek,
  onDetach,
  onExtract,
}: {
  clip: TrackClip;
  item?: MediaItem;
  /** The clip's own time now (source seconds), where a size change is keyed if the size is animated. */
  kt: number;
  onClip: (fn: (c: TrackClip) => TrackClip) => void;
  /** Second of the file under the playhead while the playhead is inside the clip. */
  playhead?: number | null;
  /** Moves the playhead to a second of the clip's file. */
  onSeek?: (fileSecond: number) => void;
  /** Detaches a film's sound onto an audio track (offered only where that is possible). */
  onDetach?: () => void;
  /** Saves the film's sound into the media library as a WAV file. */
  onExtract?: () => Promise<string>;
}) {
  const [saved, setSaved] = useState("");
  const fx = fxOf(clip.props) ?? {};
  const kind = item?.kind ?? "video";
  const setFx = (patch: Partial<ClipFx>) =>
    onClip((c) => {
      const next: ClipFx = { ...(fxOf(c.props) ?? {}), ...patch };
      for (const k of Object.keys(next) as (keyof ClipFx)[]) if (next[k] === undefined) delete next[k];
      const { props: _old, ...rest } = c;
      void _old;
      return Object.keys(next).length ? { ...rest, props: next as Record<string, unknown> } : rest;
    });
  const crop = fx.crop ?? [0, 0, 0, 0];
  const setCrop = (i: number, v: number) => {
    const next = [...crop] as [number, number, number, number];
    next[i] = v;
    setFx({ crop: cleanCrop(next) });
  };
  const len = clipLength(clip);
  const vc = fx.volume;
  const vol: number | null = Array.isArray(vc) ? (vc.length > 1 ? null : (vc[0]?.v ?? 1)) : (vc ?? 1);
  const sound = kind === "audio" || item?.hasAudio;
  const speed = clampSpeed(fx.speed);
  const off = isSoundOff(clip);
  const norm = sound && item?.peaks ? normalizeGain(item.peaks, clip.start, clip.end) : null;
  const size = Math.round(propAt(fx, "scaleX", kt) * 100);
  // One number for the size: the picture scales around its own centre, shape kept. Steps of 10 % for fingers on a tablet.
  const setSize = (pct: number) =>
    onClip((c) => {
      const cur = fxOf(c.props) ?? {};
      const now = propAt(cur, "scaleX", kt) || 1;
      const next = scaleFx(cur, kt, Math.max(0.05, Math.min(6, pct / 100)) / now);
      return { ...c, props: next as Record<string, unknown> };
    });
  return (
    <section class="studio-section fx-trim">
      {kind !== "audio" && (
        <>
          <h4>{t("Größe")}</h4>
          <div class="fx-size">
            <button class="btn ghost" onClick={() => setSize(size - 10)} aria-label={t("Kleiner")}>
              −
            </button>
            <input type="range" min={5} max={400} step={1} value={Math.min(400, Math.max(5, size))} aria-label={t("Größe")} onInput={(e) => setSize(Number(e.currentTarget.value))} />
            <button class="btn ghost" onClick={() => setSize(size + 10)} aria-label={t("Größer")}>
              +
            </button>
            <b>{size}%</b>
          </div>
          <p class="studio-hint">{t("Im Vorschaubild: Mausrad drehen oder mit zwei Fingern ziehen. Verschieben: das Bild anfassen.")}</p>
        </>
      )}
      <h4>{t("Zuschneiden")}</h4>
      <div class="fx-trim-grid">
        <Num label={t("Beginnt bei (s)")} value={clip.position} min={0} onChange={(v) => onClip((c) => trimNumbers(c, item, { position: v }))} />
        {kind !== "image" && <Num label={t("Anfang in der Datei (s)")} value={clip.start} min={0} onChange={(v) => onClip((c) => trimNumbers(c, item, { start: v }))} />}
        {kind !== "image" && <Num label={t("Ende in der Datei (s)")} value={clip.end} min={0} onChange={(v) => onClip((c) => trimNumbers(c, item, { end: v }))} />}
        {kind === "image" && <Num label={t("Dauer (s)")} value={len} min={0.1} onChange={(v) => onClip((c) => trimNumbers(c, item, { end: c.start + Math.max(0.1, v) * speed }))} />}
      </div>
      <p class="studio-hint">{kind === "image" ? t("Wie lange das Foto im Video steht. Den Balken in der Zeitleiste kannst du auch an den Enden ziehen.") : t("Oder in der Zeitleiste an den Enden des Balkens ziehen. Die Länge im Video: {s} s.", { s: r2(len) })}</p>

      {kind !== "audio" && (
        <>
          <h4>{t("Bildrand abschneiden")}</h4>
          <Slider label={t("Links")} value={Math.round(crop[0] * 100)} min={0} max={90} step={1} unit="%" onChange={(v) => setCrop(0, v / 100)} />
          <Slider label={t("Oben")} value={Math.round(crop[1] * 100)} min={0} max={90} step={1} unit="%" onChange={(v) => setCrop(1, v / 100)} />
          <Slider label={t("Rechts")} value={Math.round(crop[2] * 100)} min={0} max={90} step={1} unit="%" onChange={(v) => setCrop(2, v / 100)} />
          <Slider label={t("Unten")} value={Math.round(crop[3] * 100)} min={0} max={90} step={1} unit="%" onChange={(v) => setCrop(3, v / 100)} />
          {fx.crop && (
            <button class="studio-link" onClick={() => setFx({ crop: undefined })}>
              {t("Zuschnitt zurücksetzen")}
            </button>
          )}
        </>
      )}

      {sound && (
        <>
          <h4>{t("Ton")}</h4>
          {item?.peaks && item.duration > 0 && (
            <AudioWaveEditor
              peaks={item.peaks}
              duration={item.duration}
              start={clip.start}
              end={clip.end}
              fadeIn={fx.fadeIn ?? 0}
              fadeOut={fx.fadeOut ?? 0}
              speed={speed}
              playhead={playhead}
              off={off}
              onTrim={(patch) => onClip((c) => trimNumbers(c, item, patch))}
              onFades={(patch) => setFx({ ...(patch.fadeIn !== undefined ? { fadeIn: patch.fadeIn > 0 ? patch.fadeIn : undefined } : {}), ...(patch.fadeOut !== undefined ? { fadeOut: patch.fadeOut > 0 ? patch.fadeOut : undefined } : {}) })}
              onSeek={onSeek}
            />
          )}
          <div class="fx-sound-row">
            <button class={`btn small ${off ? "primary" : "ghost"}`} aria-pressed={off} onClick={() => setFx({ audioOff: off ? undefined : true })}>
              {off ? t("Ton wieder an") : t("Clip stumm")}
            </button>
            {onDetach && (
              <button class="btn ghost small" onClick={onDetach} title={t("Den Ton des Films als eigenen Clip auf eine Tonspur legen")}>
                {t("Ton abtrennen")}
              </button>
            )}
            {onExtract && (
              <button class="btn ghost small" disabled={saved === "…"} onClick={() => (setSaved("…"), void onExtract().then(setSaved))} title={t("Den Ton des Films als WAV in die Medienbibliothek legen")}>
                {t("Als Audiodatei speichern")}
              </button>
            )}
          </div>
          {saved && saved !== "…" && <p class="studio-hint">{saved}</p>}
          {off && kind === "video" && <p class="studio-hint">{t("Der Ton dieses Films ist aus. Abgetrennter Ton liegt als eigener Clip auf einer Tonspur.")}</p>}
          {vol === null ? (
            <p class="studio-hint">{t("Die Lautstärke ist animiert (Keyframes in den Eigenschaften).")}</p>
          ) : (
            <>
              <Slider label={t("Lautstärke")} value={Math.round(vol * 100)} min={0} max={200} step={1} unit="%" onChange={(v) => setFx({ volume: v === 100 ? undefined : v / 100 })} />
              <div class="fx-sound-row">
                <span class="fx-db">{gainDb(vol)}</span>
                {norm !== null && Math.abs(norm - vol) > 0.01 && (
                  <button class="btn ghost small" onClick={() => setFx({ volume: norm === 1 ? undefined : norm })} title={t("Den lautesten Punkt des Clips auf −1 dB bringen")}>
                    {t("Lautstärke angleichen")}
                  </button>
                )}
              </div>
            </>
          )}
          <Slider label={t("Einblenden")} value={r2(fx.fadeIn ?? 0)} min={0} max={Math.max(1, Math.min(10, r2(len / 2)))} step={0.1} unit="s" onChange={(v) => setFx({ fadeIn: v > 0 ? v : undefined })} />
          <Slider label={t("Ausblenden")} value={r2(fx.fadeOut ?? 0)} min={0} max={Math.max(1, Math.min(10, r2(len / 2)))} step={0.1} unit="s" onChange={(v) => setFx({ fadeOut: v > 0 ? v : undefined })} />

          <h4>{t("Klang")}</h4>
          <div class="fx-eq-presets" role="group" aria-label={t("Klang")}>
            {EQ_PRESETS.map((pr) => (
              <button key={pr.id} class={`btn small ${presetOf(fx.eq) === pr.id ? "primary" : "ghost"}`} aria-pressed={presetOf(fx.eq) === pr.id} onClick={() => setFx({ eq: pr.eq ? { ...pr.eq } : undefined })}>
                {pr.label()}
              </button>
            ))}
          </div>
          {EQ_BANDS.map((b) => (
            <Slider key={b} label={EQ_LABEL[b]()} value={fx.eq?.[b] ?? 0} min={-EQ_LIMIT} max={EQ_LIMIT} step={0.5} unit=" dB" onChange={(v) => setFx({ eq: sanitizeEq({ ...fx.eq, [b]: v }) })} />
          ))}
          <Toggle label={t("Rumpeln entfernen (unter 80 Hz)")} checked={!!fx.eq?.rumble} onChange={(v) => setFx({ eq: sanitizeEq({ ...fx.eq, rumble: v }) })} />
        </>
      )}

      {kind !== "image" && (
        <>
          <h4>{t("Tempo")}</h4>
          <div class="segmented studio-seg" role="group" aria-label={t("Tempo")}>
            {SPEED_CHOICES.map((s) => (
              <button
                key={s}
                class={speed === s ? "active" : ""}
                aria-pressed={speed === s}
                onClick={() =>
                  onClip((c) => {
                    const next = setSpeed(fxOf(c.props) ?? {}, s, c.start);
                    const { props: _old, ...rest } = c;
                    void _old;
                    return Object.keys(next).length ? { ...rest, props: next as Record<string, unknown> } : rest;
                  })
                }
              >
                {s}×
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
