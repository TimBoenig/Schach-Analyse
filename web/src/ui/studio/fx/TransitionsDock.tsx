// The transitions library (like a desktop editor's transitions dock): every
// seam the studio knows, the punchy edit transitions and the classic wipes,
// each with a small preview of its shape. A click puts it on the selected
// scene's start; the panel below sets its length and soft edge.
import { useEffect, useRef, useState } from "preact/hooks";
import { t } from "../../../i18n";
import { TRANSITION_LABEL, TRANSITIONS, type Scene, type Transition } from "../model";
import { TRANSITION_DUR, transitionOf } from "../transitions";
import { WIPES, lumaAt, revealAt, type WipeKind } from "./clipTransitions";

export interface TransitionPick {
  kind: Transition;
  wipe?: WipeKind;
}

/** A 64 x 40 picture of a wipe half-way: old picture dark, new picture in the accent colour. */
function WipeThumb({ kind }: { kind: WipeKind }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    const x = c?.getContext("2d");
    if (!c || !x) return;
    const img = x.createImageData(c.width, c.height);
    for (let j = 0; j < c.height; j++) {
      for (let i = 0; i < c.width; i++) {
        const r = kind === "fade" ? 0.5 : revealAt(lumaAt(kind, (i + 0.5) / c.width, (j + 0.5) / c.height, c.width / c.height), 0.5, 0.06);
        const k = (j * c.width + i) * 4;
        img.data[k] = Math.round(38 + (124 - 38) * r);
        img.data[k + 1] = Math.round(40 + (92 - 40) * r);
        img.data[k + 2] = Math.round(52 + (255 - 52) * r);
        img.data[k + 3] = 255;
      }
    }
    x.putImageData(img, 0, 0);
  }, [kind]);
  return <canvas ref={ref} class="fx-thumb" width={64} height={40} aria-hidden="true" />;
}

const EDIT_KINDS = TRANSITIONS.filter((k) => k !== "fade" && k !== "wipe");

export function TransitionsDock({ value, onPick }: { value?: TransitionPick; onPick: (p: TransitionPick) => void }) {
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const hit = (s: string) => !needle || s.toLowerCase().includes(needle);
  const isOn = (p: TransitionPick) => !!value && value.kind === p.kind && (p.kind !== "wipe" || value.wipe === p.wipe);
  return (
    <div class="fx-dock">
      <input class="fx-search" type="search" placeholder={t("Übergänge suchen")} value={q} onInput={(e) => setQ(e.currentTarget.value)} aria-label={t("Übergänge suchen")} />
      <div class="fx-dock-group">
        <span class="fx-dock-title">{t("Edit-Übergänge")}</span>
        <div class="fx-dock-grid">
          {EDIT_KINDS.filter((k) => hit(TRANSITION_LABEL[k])).map((k) => (
            <button key={k} class={`fx-dock-item${isOn({ kind: k }) ? " on" : ""}`} onClick={() => onPick({ kind: k })} aria-pressed={isOn({ kind: k })}>
              <span class={`fx-tr-icon fx-tr-${k}`} aria-hidden="true" />
              <b>{TRANSITION_LABEL[k]}</b>
            </button>
          ))}
        </div>
      </div>
      <div class="fx-dock-group">
        <span class="fx-dock-title">{t("Blenden und Wischer")}</span>
        <div class="fx-dock-grid">
          {WIPES.filter((w) => hit(w.label())).map((w) => {
            const p: TransitionPick = w.kind === "fade" ? { kind: "fade" } : { kind: "wipe", wipe: w.kind };
            return (
              <button key={w.kind} class={`fx-dock-item${isOn(p) ? " on" : ""}`} onClick={() => onPick(p)} aria-pressed={isOn(p)}>
                <WipeThumb kind={w.kind} />
                <b>{w.label()}</b>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** The selected scene's incoming transition: library, length and soft edge. */
export function SceneTransitionPanel({ scene, first, onChange }: { scene: Scene; first: boolean; onChange: (patch: Partial<Scene>) => void }) {
  if (first) return <p class="studio-hint">{t("Die erste Szene hat keinen Übergang. Wähle eine spätere Szene, um ihren Einstieg zu gestalten.")}</p>;
  const kind = transitionOf(scene);
  const dur = scene.transitionDur ?? TRANSITION_DUR[kind];
  return (
    <div class="fx-panel">
      <TransitionsDock
        value={{ kind, wipe: scene.transitionWipe }}
        onPick={(p) => onChange({ transition: p.kind === "cut" ? undefined : p.kind, transitionWipe: p.kind === "wipe" ? p.wipe : undefined })}
      />
      {kind !== "cut" && (
        <>
          <label class="studio-field">
            <span class="studio-label">
              {t("Länge")} <b>{`${dur.toFixed(2)} s`}</b>
            </span>
            <input type="range" min={0.05} max={2} step={0.05} value={dur} onInput={(e) => onChange({ transitionDur: Number(e.currentTarget.value) })} />
          </label>
          {kind === "wipe" && (
            <label class="studio-field">
              <span class="studio-label">
                {t("Weiche Kante")} <b>{`${Math.round((scene.transitionSoft ?? 0.08) * 100)} %`}</b>
              </span>
              <input type="range" min={0} max={0.5} step={0.01} value={scene.transitionSoft ?? 0.08} onInput={(e) => onChange({ transitionSoft: Number(e.currentTarget.value) })} />
            </label>
          )}
          <p class="studio-hint">{t("Ein Übergang ist höchstens so lang wie 80 % der kürzeren Nachbarszene.")}</p>
        </>
      )}
    </div>
  );
}
