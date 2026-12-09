// The clip properties table of a desktop editor (OpenShot's "Properties" dock
// was the model): one row per property with its value at the playhead, a
// keyframe diamond (filled = keyframe here, outlined = animated, faint = still)
// and the interpolation of the keyframe under the playhead. Edits at the
// playhead set keyframes automatically on animated rows ("Auto-Keyframe").
// Works for any clip: a scene, a picture/text layer or a free media clip.
import { useState } from "preact/hooks";
import { t } from "../../../i18n";
import { Section, Seg, Toggle } from "../studioUi";
import { BLEND_LABEL, BLENDS, FIT_LABEL, FITS, FX_KEYS, FX_SPECS, GRAVITIES, GRAVITY_LABEL, addFreeze, allKeyTimes, clampSpeed, resetTransform, setSpeed, toggleReverse, type ClipFx, type Blend, type Fit, type FxKey, type Gravity } from "./clipFx";
import { CLIP_SPOTS, hasFades, spotFx, withFades, withoutFades, type ClipSpot } from "../clipLayer";
import { neighbourKey } from "./keyframes";
import { applyMotion, clearMotion, MOTION_GROUPS, MOTION_PRESETS, type ClipSpan } from "./motionPresets";
import { EffectStack } from "./EffectStack";
import { CurveRow } from "./CurveRow";

export interface ClipTarget {
  /** Shown above the table ("Szene 3", "Ebene: Foto"). */
  title: string;
  fx: ClipFx | undefined;
  onChange: (fx: ClipFx | undefined) => void;
  /** Key time at the playhead. */
  kt: number;
  span: ClipSpan;
  /** Rows to show: volume only for clips with sound; fit and speed only for media clips. */
  audio?: boolean;
  media?: boolean;
  /** Free media clips: source size, picture size and trim, for the ready-made places and fades. */
  place?: { sw: number; sh: number; W: number; H: number; clip: { start: number; end: number; props?: Record<string, unknown> } };
  /** Moves the playhead to a key time of this clip. */
  onSeek?: (kt: number) => void;
}

const SPOT_LABEL: Record<ClipSpot, () => string> = {
  full: () => t("Ganzes Bild"),
  tl: () => t("Oben links"),
  tr: () => t("Oben rechts"),
  bl: () => t("Unten links"),
  br: () => t("Unten rechts"),
  left: () => t("Linke Hälfte"),
  right: () => t("Rechte Hälfte"),
  center: () => t("Mitte"),
};

const AUTO_KEY = "schach.studio.autokey";
function readAuto(): boolean {
  try {
    return localStorage.getItem(AUTO_KEY) !== "0";
  } catch {
    return true;
  }
}

/** Value shown in the table: percentages and degrees the way an editor shows them. */
function shown(key: FxKey, v: number): number {
  const u = FX_SPECS[key].unit;
  return u === "%" ? Math.round(v * 1000) / 10 : Math.round(v * 100) / 100;
}
const stored = (key: FxKey, v: number): number => (FX_SPECS[key].unit === "%" ? v / 100 : v);

export function PropertiesPanel({ target }: { target: ClipTarget }) {
  const { fx = {}, onChange, kt, span, onSeek } = target;
  const [autoKey, setAutoKey] = useState(readAuto);
  const [motion, setMotion] = useState(MOTION_PRESETS[0].id);
  const [motionDur, setMotionDur] = useState(0.6);
  const base = span.inPoint;
  const patch = (p: Partial<ClipFx>) => onChange({ ...fx, ...p });
  const keys = allKeyTimes(fx);
  const prev = neighbourKey(keys, kt, -1);
  const next = neighbourKey(keys, kt, 1);
  const rows = FX_KEYS.filter((k) => (k !== "volume" || target.audio) && !(fx.linked && k === "scaleY"));
  const preset = MOTION_PRESETS.find((m) => m.id === motion);

  return (
    <div class="fx-panel">
      <div class="fx-head">
        <b>{target.title}</b>
        <span class="fx-time">{`${(kt - base).toFixed(2)} s`}</span>
        <button class="btn btn-ghost fx-jump" disabled={prev === null} onClick={() => prev !== null && onSeek?.(prev)} title={t("Vorheriger Keyframe")} aria-label={t("Vorheriger Keyframe")}>
          ◆‹
        </button>
        <button class="btn btn-ghost fx-jump" disabled={next === null} onClick={() => next !== null && onSeek?.(next)} title={t("Nächster Keyframe")} aria-label={t("Nächster Keyframe")}>
          ›◆
        </button>
      </div>
      <Toggle
        label={t("Auto-Keyframe: Änderungen an animierten Werten setzen einen Keyframe")}
        checked={autoKey}
        onChange={(v) => {
          setAutoKey(v);
          try {
            localStorage.setItem(AUTO_KEY, v ? "1" : "0");
          } catch {
            /* private mode: the switch just is not remembered */
          }
        }}
      />
      {target.place && (
        <Section id="fx-place" title={t("Platzieren und einblenden")} defaultOpen>
          <div class="fx-spots" role="group" aria-label={t("Platz im Bild")}>
            {CLIP_SPOTS.map((sp) => (
              <button key={sp} class="btn btn-ghost" onClick={() => onChange({ ...spotFx(sp, target.place!.sw || target.place!.W, target.place!.sh || target.place!.H, target.place!.W, target.place!.H, fx), ...(sp === "full" ? { corner: undefined } : { corner: fx.corner ?? 0.05 }) })}>
                {SPOT_LABEL[sp]()}
              </button>
            ))}
          </div>
          <Toggle label={t("Weich ein- und ausblenden")} checked={hasFades(fx)} onChange={(on) => onChange(on ? withFades(fx, target.place!.clip) : withoutFades(fx))} />
          <label class="studio-field">
            <span class="studio-label">{t("Mischen mit dem Bild darunter")}</span>
            <select value={fx.blend ?? "normal"} onChange={(e) => patch({ blend: e.currentTarget.value === "normal" ? undefined : (e.currentTarget.value as Blend) })}>
              {BLENDS.map((b) => (
                <option key={b} value={b}>
                  {BLEND_LABEL[b]()}
                </option>
              ))}
            </select>
          </label>
          <label class="studio-field">
            <span class="studio-label">
              {t("Runde Ecken")} <b>{`${Math.round((fx.corner ?? 0) * 200)} %`}</b>
            </span>
            <input type="range" min={0} max={0.5} step={0.01} value={fx.corner ?? 0} onInput={(e) => patch({ corner: Number(e.currentTarget.value) || undefined })} />
          </label>
          <p class="studio-hint">{t("Im Vorschaubild ziehst du das Foto oder den Film mit der Maus und änderst die Größe am runden Griff in der Ecke.")}</p>
        </Section>
      )}
      <Section id="fx-props" title={t("Eigenschaften")} defaultOpen>
        <Toggle label={t("Breite und Höhe gekoppelt")} checked={!!fx.linked} onChange={(v) => patch({ linked: v || undefined })} />
        {rows.map((k) => {
          const s = FX_SPECS[k];
          return (
            <CurveRow
              key={k}
              label={k === "scaleX" && fx.linked ? t("Größe") : s.label()}
              curve={fx[k]}
              def={s.def}
              min={s.min}
              max={s.max}
              step={s.unit === "%" ? 0.5 : s.step}
              unit={s.unit}
              kt={kt}
              base={base}
              autoKey={autoKey}
              display={(v) => shown(k, v)}
              parse={(v) => stored(k, v)}
              onCurve={(c) => patch({ [k]: c })}
            />
          );
        })}
        {target.media && (
          <label class="studio-field">
            <span class="studio-label">{t("Einpassen")}</span>
            <select value={fx.fit ?? "fit"} onChange={(e) => patch({ fit: e.currentTarget.value === "fit" ? undefined : (e.currentTarget.value as Fit) })}>
              {FITS.map((f) => (
                <option key={f} value={f}>
                  {FIT_LABEL[f]()}
                </option>
              ))}
            </select>
          </label>
        )}
        <label class="studio-field">
          <span class="studio-label">{t("Ausrichtung")}</span>
          <div class="fx-gravity" role="radiogroup" aria-label={t("Ausrichtung")}>
            {GRAVITIES.map((g) => (
              <button key={g} role="radio" aria-checked={(fx.gravity ?? "c") === g} class={(fx.gravity ?? "c") === g ? "on" : ""} title={GRAVITY_LABEL[g]()} onClick={() => patch({ gravity: g === "c" ? undefined : (g as Gravity) })} />
            ))}
          </div>
        </label>
        <button class="btn btn-ghost" onClick={() => onChange(resetTransform(fx))}>
          {t("Eigenschaften zurücksetzen")}
        </button>
      </Section>

      <Section id="fx-motion" title={t("Animation")} summary={t("{n} Vorlagen", { n: MOTION_PRESETS.length })}>
        <label class="studio-field">
          <span class="studio-label">{t("Vorlage")}</span>
          <select value={motion} onChange={(e) => setMotion(e.currentTarget.value)}>
            {MOTION_GROUPS.map((g) => (
              <optgroup key={g.zone} label={g.label()}>
                {MOTION_PRESETS.filter((m) => m.zone === g.zone).map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label()}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        {preset && preset.zone !== "whole" && (
          <label class="studio-field">
            <span class="studio-label">
              {t("Dauer")} <b>{`${motionDur.toFixed(1)} s`}</b>
            </span>
            <input type="range" min={0.2} max={3} step={0.1} value={motionDur} onInput={(e) => setMotionDur(Number(e.currentTarget.value))} />
          </label>
        )}
        <div class="fx-buttons">
          <button class="btn btn-primary" onClick={() => onChange(applyMotion(fx, motion, span, { dur: preset?.zone === "emphasis" ? Math.max(0.4, motionDur) : motionDur, at: kt - base }))}>
            {preset?.zone === "emphasis" ? t("An der Abspielposition anwenden") : t("Anwenden")}
          </button>
          <button class="btn btn-ghost" onClick={() => onChange(clearMotion(fx))}>
            {t("Keine Animation")}
          </button>
        </div>
      </Section>

      {target.media && (
        <Section id="fx-time" title={t("Tempo und Zeit")} summary={`${clampSpeed(fx.speed)}x${fx.reverse ? " ↺" : ""}`}>
          <Seg
            value={clampSpeed(fx.speed)}
            options={[0.25, 0.5, 1, 2, 4].map((s): [number, string] => [s, `${String(s).replace(".", ",")}x`])}
            onChange={(s) => onChange(setSpeed(fx, s, base))}
          />
          <label class="studio-field">
            <span class="studio-label">
              {t("Geschwindigkeit")} <b>{`${clampSpeed(fx.speed).toFixed(2)}x`}</b>
            </span>
            <input type="range" min={0.1} max={8} step={0.05} value={clampSpeed(fx.speed)} onInput={(e) => onChange(setSpeed(fx, Number(e.currentTarget.value), base))} />
          </label>
          <Toggle label={t("Rückwärts abspielen")} checked={!!fx.reverse} onChange={() => onChange(toggleReverse(fx, base, span.length))} />
          <div class="fx-buttons">
            <button class="btn btn-ghost" onClick={() => onChange(addFreeze(fx, kt - base, 2, base))}>
              {t("Standbild hier (2 s)")}
            </button>
            {fx.freeze && (
              <button class="btn btn-ghost" onClick={() => patch({ freeze: undefined })}>
                {t("Standbild entfernen")}
              </button>
            )}
          </div>
        </Section>
      )}

      <EffectStack effects={fx.effects ?? []} kt={kt} base={base} autoKey={autoKey} onChange={(effects) => patch({ effects: effects.length ? effects : undefined })} />
    </div>
  );
}
