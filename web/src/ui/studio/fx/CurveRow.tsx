// One keyframeable value row of the properties table: diamond (filled = keyframe at the playhead, outlined = animated), label,
// number, slider and the interpolation of the keyframe under the playhead.
import { t } from "../../../i18n";
import { EASE_NAMES, curveAt, hasKeyAt, isAnimated, removeKey, setEase, setKey, setValue, type Curve, type Ease } from "./keyframes";

export const EASE_LABEL: Record<Ease, () => string> = {
  bezier: () => t("Weich (Bezier)"),
  linear: () => t("Linear"),
  constant: () => t("Halten"),
  ease: () => "ease",
  easeIn: () => t("Langsam anfahren"),
  easeOut: () => t("Langsam auslaufen"),
  easeInOut: () => t("Anfahren und auslaufen"),
  easeInCubic: () => "ease-in cubic",
  easeOutCubic: () => "ease-out cubic",
  easeInQuint: () => "ease-in quint",
  easeOutQuint: () => "ease-out quint",
  easeInBack: () => t("Ausholen"),
  easeOutBack: () => t("Überschwingen"),
  easeInOutBack: () => t("Ausholen und überschwingen"),
  easeOutExpo: () => "ease-out expo",
};
export const EASES: Ease[] = ["bezier", "linear", "constant", ...EASE_NAMES.filter((e) => e !== "bezier")];

/** One keyframeable row: diamond, label, number, slider and the interpolation of the keyframe under the playhead. */
export function CurveRow({ label, curve, def, min, max, step, unit, kt, base, autoKey, onCurve, display = (v) => v, parse = (v) => v }: {
  label: string;
  curve: Curve | undefined;
  def: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  kt: number;
  /** Key time of the clip's first frame (a constant becomes animated from here). */
  base: number;
  autoKey: boolean;
  onCurve: (c: Curve | undefined) => void;
  display?: (v: number) => number;
  parse?: (v: number) => number;
}) {
  const v = Math.max(min, Math.min(max, curveAt(curve, kt, def)));
  const here = hasKeyAt(curve, kt);
  const anim = isAnimated(curve);
  const keyAt = anim ? (curve as { t: number; ease?: Ease }[]).find((p) => Math.abs(p.t - kt) <= 1 / 60) : undefined;
  const set = (nv: number) => onCurve(here ? setKey(curve, keyAt!.t, nv) : setValue(curve, kt, nv, autoKey));
  const toggle = () => {
    if (here) onCurve(removeKey(curve, keyAt!.t, def));
    else onCurve(setKey(curve, kt, v, undefined, base));
  };
  const dmin = display(min);
  const dmax = display(max);
  return (
    <div class={`fx-row${here ? " is-key" : anim ? " is-anim" : ""}`}>
      <button class="fx-diamond" onClick={toggle} title={here ? t("Keyframe entfernen") : t("Keyframe an der Abspielposition setzen")} aria-label={here ? t("Keyframe entfernen") : t("Keyframe setzen")}>
        <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
          <path d="M6 1 11 6 6 11 1 6z" fill={here ? "currentColor" : "none"} stroke="currentColor" stroke-width="1.4" />
        </svg>
      </button>
      <span class="fx-label">{label}</span>
      <input
        class="fx-num"
        type="number"
        step={step}
        min={dmin}
        max={dmax}
        value={Math.round(display(v) * 100) / 100}
        onChange={(e) => {
          const n = Number(e.currentTarget.value);
          if (Number.isFinite(n)) set(Math.max(min, Math.min(max, parse(n))));
        }}
        aria-label={label}
      />
      <span class="fx-unit">{unit}</span>
      <input class="fx-range" type="range" min={dmin} max={dmax} step={step} value={display(v)} onInput={(e) => set(parse(Number(e.currentTarget.value)))} aria-label={label} />
      {here && (
        <select class="fx-ease" value={keyAt?.ease ?? "bezier"} onChange={(e) => onCurve(setEase(curve, keyAt!.t, e.currentTarget.value as Ease))} title={t("Übergang bis zum nächsten Keyframe")}>
          {EASES.map((e) => (
            <option key={e} value={e}>
              {EASE_LABEL[e]()}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}

