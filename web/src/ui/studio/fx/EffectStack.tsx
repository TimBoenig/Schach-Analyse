// A clip's effect stack (on/off, order, remove, keyframeable parameters) and
// the effects library to add from, laid out like a desktop editor's effects
// dock: searchable, grouped, one click adds the effect to the selected clip.
import { useState } from "preact/hooks";
import { t } from "../../../i18n";
import { Section } from "../studioUi";
import { EFFECT_GROUPS, EFFECT_KINDS, EFFECT_SPECS, moveEffect, newEffect, type ClipEffect, type EffectKind } from "./clipEffects";
import type { Curve } from "./keyframes";
import { CurveRow } from "./CurveRow";

/** The effects library: every effect with its line, grouped and searchable; a click adds it. */
export function EffectsDock({ onAdd, compact = false }: { onAdd: (kind: EffectKind) => void; compact?: boolean }) {
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const match = (k: EffectKind) => !needle || EFFECT_SPECS[k].label().toLowerCase().includes(needle) || EFFECT_SPECS[k].note().toLowerCase().includes(needle);
  return (
    <div class={`fx-dock${compact ? " is-compact" : ""}`}>
      <input class="fx-search" type="search" placeholder={t("Effekte suchen")} value={q} onInput={(e) => setQ(e.currentTarget.value)} aria-label={t("Effekte suchen")} />
      {EFFECT_GROUPS.map((g) => {
        const list = EFFECT_KINDS.filter((k) => EFFECT_SPECS[k].group === g.id && match(k));
        if (!list.length) return null;
        return (
          <div key={g.id} class="fx-dock-group">
            <span class="fx-dock-title">{g.label()}</span>
            <div class="fx-dock-grid">
              {list.map((k) => (
                <button key={k} class="fx-dock-item" onClick={() => onAdd(k)} title={EFFECT_SPECS[k].note()}>
                  <span class={`fx-swatch fx-swatch-${k}`} aria-hidden="true" />
                  <b>{EFFECT_SPECS[k].label()}</b>
                  {!compact && <small>{EFFECT_SPECS[k].note()}</small>}
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function EffectStack({ effects, kt, base, autoKey, onChange }: { effects: ClipEffect[]; kt: number; base: number; autoKey: boolean; onChange: (list: ClipEffect[]) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const set = (id: string, fn: (e: ClipEffect) => ClipEffect) => onChange(effects.map((e) => (e.id === id ? fn(e) : e)));
  return (
    <Section id="fx-effects" title={t("Effekte")} summary={effects.length ? String(effects.length) : t("keine")} defaultOpen={effects.length > 0}>
      {effects.length === 0 && <p class="studio-hint">{t("Noch keine Effekte. Sie wirken von oben nach unten, jeder Regler lässt sich mit Keyframes animieren.")}</p>}
      <ol class="fx-stack">
        {effects.map((e, i) => {
          const spec = EFFECT_SPECS[e.kind];
          const isOpen = open === e.id;
          return (
            <li key={e.id} class={`fx-effect${e.on === false ? " is-off" : ""}`}>
              <div class="fx-effect-head">
                <button class="fx-eye" aria-pressed={e.on !== false} onClick={() => set(e.id, (x) => ({ ...x, on: x.on === false ? undefined : false }))} title={e.on === false ? t("Effekt einschalten") : t("Effekt ausschalten")}>
                  {e.on === false ? "○" : "●"}
                </button>
                <button class="fx-effect-name" onClick={() => setOpen(isOpen ? null : e.id)} aria-expanded={isOpen}>
                  {spec.label()}
                </button>
                <button class="btn btn-ghost fx-mini" disabled={i === 0} onClick={() => onChange(moveEffect(effects, e.id, -1))} aria-label={t("Nach oben")} title={t("Nach oben")}>
                  ↑
                </button>
                <button class="btn btn-ghost fx-mini" disabled={i === effects.length - 1} onClick={() => onChange(moveEffect(effects, e.id, 1))} aria-label={t("Nach unten")} title={t("Nach unten")}>
                  ↓
                </button>
                <button class="btn btn-ghost fx-mini" onClick={() => onChange(effects.filter((x) => x.id !== e.id))} aria-label={t("Effekt entfernen")} title={t("Effekt entfernen")}>
                  ✕
                </button>
              </div>
              {isOpen && (
                <div class="fx-effect-body">
                  {spec.params.map((p) => {
                    const v = e.params[p.key];
                    if (p.kind === "color")
                      return (
                        <label key={p.key} class="fx-row">
                          <span class="fx-label">{p.label()}</span>
                          <input type="color" value={typeof v === "string" ? v : String(p.def)} onInput={(ev) => set(e.id, (x) => ({ ...x, params: { ...x.params, [p.key]: ev.currentTarget.value } }))} />
                        </label>
                      );
                    if (p.kind === "choice")
                      return (
                        <label key={p.key} class="fx-row">
                          <span class="fx-label">{p.label()}</span>
                          <select value={typeof v === "string" ? v : String(p.def)} onChange={(ev) => set(e.id, (x) => ({ ...x, params: { ...x.params, [p.key]: ev.currentTarget.value } }))}>
                            {p.choices?.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.label()}
                              </option>
                            ))}
                          </select>
                        </label>
                      );
                    const min = p.min ?? 0;
                    const max = p.max ?? 1;
                    const pct = max - min <= 2 && (p.step ?? 0.01) < 0.05;
                    return (
                      <CurveRow
                        key={p.key}
                        label={p.label()}
                        curve={typeof v === "string" ? undefined : (v as Curve)}
                        def={p.def as number}
                        min={min}
                        max={max}
                        step={pct ? 0.5 : (p.step ?? 0.01)}
                        unit={pct ? "%" : p.key === "hue" ? "°" : ""}
                        kt={kt}
                        base={base}
                        autoKey={autoKey}
                        display={pct ? (x) => Math.round(x * 1000) / 10 : undefined}
                        parse={pct ? (x) => x / 100 : undefined}
                        onCurve={(c) => set(e.id, (x) => ({ ...x, params: { ...x.params, [p.key]: c ?? (p.def as number) } }))}
                      />
                    );
                  })}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <button class="btn btn-ghost" aria-expanded={adding} onClick={() => setAdding(!adding)}>
        {adding ? t("Bibliothek schließen") : t("Effekt hinzufügen")}
      </button>
      {adding && (
        <EffectsDock
          compact
          onAdd={(k) => {
            const e = newEffect(k);
            onChange([...effects, e]);
            setOpen(e.id);
            setAdding(false);
          }}
        />
      )}
    </Section>
  );
}
