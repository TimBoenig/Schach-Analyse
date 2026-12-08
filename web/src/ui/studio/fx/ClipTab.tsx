// The inspector's "Clip" group: what is selected (the scene under the playhead
// or the selected picture/text layer) as a clip with properties, keyframes,
// animations and effects, plus the scene's incoming transition.
import { useState } from "preact/hooks";
import { t } from "../../../i18n";
import type { Overlay, Scene, StudioProject } from "../model";
import { overlayWindow } from "../overlays";
import type { Timeline } from "../timeline";
import { Seg } from "../studioUi";
import type { ClipFx } from "./clipFx";
import { PropertiesPanel, type ClipTarget } from "./PropertiesPanel";
import { SceneTransitionPanel } from "./TransitionsDock";

export interface ClipTabProps {
  project: StudioProject;
  timeline: Timeline;
  sel: number;
  overlay: string | null;
  time: number;
  onProject: (fn: (p: StudioProject) => StudioProject) => void;
  onSeek: (tk: number) => void;
}

/** The selected scene or layer as a clip target for the properties panel and the clip actions; null when nothing fits. */
export function clipTarget(p: Omit<ClipTabProps, "overlay"> & { overlay?: string | null }, which: "scene" | "layer" = p.overlay ? "layer" : "scene"): ClipTarget | null {
  const { project, timeline, sel, time, onProject, onSeek } = p;
  if (which === "layer" && p.overlay) {
    const o = project.overlays?.find((x) => x.id === p.overlay);
    const w = o && overlayWindow(o, project, timeline);
    if (o && w) {
      const setFx = (fx: ClipFx | undefined) => onProject((pr) => ({ ...pr, overlays: (pr.overlays ?? []).map((x): Overlay => (x.id === o.id ? withFx(x, fx) : x)) }));
      return {
        title: t("Ebene: {name}", { name: o.kind === "text" ? o.text || t("Text") : o.name || t("Bild") }),
        fx: o.fx,
        onChange: setFx,
        kt: Math.max(0, Math.min(w[1] - w[0], time - w[0])),
        span: { inPoint: 0, length: w[1] - w[0] },
        onSeek: (kt) => onSeek(w[0] + kt),
      };
    }
  }
  const c = timeline.scenes[sel];
  const s = project.scenes[sel];
  if (!c || !s) return null;
  return {
    title: t("Szene {n}", { n: sel + 1 }) + (s.title ? `: ${s.title}` : ""),
    fx: s.fx,
    onChange: (fx) => onProject((pr) => ({ ...pr, scenes: pr.scenes.map((x, i): Scene => (i === sel ? withFx(x, fx) : x)) })),
    kt: Math.max(0, Math.min(c.dur, time - c.start)),
    span: { inPoint: 0, length: c.dur },
    onSeek: (kt) => onSeek(c.start + kt),
  };
}

function withFx<T extends { fx?: ClipFx }>(x: T, fx: ClipFx | undefined): T {
  const { fx: _old, ...rest } = x;
  void _old;
  return (fx && Object.keys(fx).length ? { ...rest, fx } : rest) as T;
}

export function ClipTab(props: ClipTabProps) {
  const [which, setWhich] = useState<"scene" | "layer" | "transition">(props.overlay ? "layer" : "scene");
  const mode = which === "layer" && !props.overlay ? "scene" : which;
  const target = mode === "transition" ? null : clipTarget(props, mode);
  const scene = props.project.scenes[props.sel];
  return (
    <div class="fx-tab">
      <Seg
        value={mode}
        options={[["scene", t("Szene als Clip")], ...(props.overlay ? ([["layer", t("Ausgewählte Ebene")]] as ["layer", string][]) : []), ["transition", t("Übergang")]]}
        onChange={setWhich}
      />
      {mode === "transition" && scene && (
        <SceneTransitionPanel
          scene={scene}
          first={props.sel === 0}
          onChange={(patch) => props.onProject((pr) => ({ ...pr, scenes: pr.scenes.map((x, i) => (i === props.sel ? { ...x, ...patch } : x)) }))}
        />
      )}
      {target && <PropertiesPanel key={target.title} target={target} />}
    </div>
  );
}
