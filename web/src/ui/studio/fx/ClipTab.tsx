// The inspector's "Clip" group: what is selected (the scene under the playhead
// or the selected picture/text layer) as a clip with properties, keyframes,
// animations and effects, plus the scene's incoming transition.
import { useEffect, useState } from "preact/hooks";
import { t } from "../../../i18n";
import type { Overlay, Scene, StudioProject } from "../model";
import { clipLength } from "../tracks";
import type { MediaItem } from "../media/mediaLibrary";
import { fxOf } from "./clipRender";
import { overlayWindow } from "../overlays";
import type { Timeline } from "../timeline";
import { Seg } from "../studioUi";
import type { ClipFx } from "./clipFx";
import { PropertiesPanel, type ClipTarget } from "./PropertiesPanel";
import { SceneTransitionPanel } from "./TransitionsDock";
import { ClipTrimPanel } from "./ClipTrimPanel";
import { canDetach } from "../media/audioEdit";
import { sourceTime } from "./clipFx";

export interface ClipTabProps {
  project: StudioProject;
  timeline: Timeline;
  sel: number;
  overlay: string | null;
  /** The selected free media clip (a photo or film from the library) and the library, for its size and sound. */
  clip?: string | null;
  library?: MediaItem[];
  /** Size of the video picture. */
  size?: [number, number];
  time: number;
  onProject: (fn: (p: StudioProject) => StudioProject) => void;
  onSeek: (tk: number) => void;
  /** Detaches the selected film's sound onto an audio track (media/audioEdit.ts). */
  onDetachAudio?: (clipId: string) => void;
  /** Saves the selected film's sound into the media library as a WAV file. */
  onExtractAudio?: (clipId: string) => Promise<string>;
}

/** The selected scene or layer as a clip target for the properties panel and the clip actions; null when nothing fits. */
export function clipTarget(p: Omit<ClipTabProps, "overlay"> & { overlay?: string | null }, which: "scene" | "layer" | "clip" = p.clip ? "clip" : p.overlay ? "layer" : "scene"): ClipTarget | null {
  const { project, timeline, sel, time, onProject, onSeek } = p;
  if (which === "clip" && p.clip) {
    const c = project.clips?.find((x) => x.id === p.clip);
    const item = c && p.library?.find((m) => m.id === c.media && !m.source);
    if (c) {
      const len = clipLength(c);
      const setFx = (fx: ClipFx | undefined) => onProject((pr) => ({ ...pr, clips: (pr.clips ?? []).map((x) => (x.id === c.id ? withProps(x, fx) : x)) }));
      return {
        title: t("Foto oder Film: {name}", { name: c.name || item?.name || t("Clip") }),
        fx: fxOf(c.props),
        onChange: setFx,
        kt: c.start + Math.max(0, Math.min(len, time - c.position)),
        span: { inPoint: c.start, length: len },
        audio: !!item?.hasAudio,
        media: true,
        place: item ? { sw: item.width, sh: item.height, W: p.size?.[0] ?? 1080, H: p.size?.[1] ?? 1920, clip: c } : undefined,
        onSeek: (kt) => onSeek(c.position + (kt - c.start)),
      };
    }
  }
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

function withProps<T extends { props?: Record<string, unknown> }>(x: T, fx: ClipFx | undefined): T {
  const { props: _old, ...rest } = x;
  void _old;
  return (fx && Object.keys(fx).length ? { ...rest, props: fx as Record<string, unknown> } : rest) as T;
}

function withFx<T extends { fx?: ClipFx }>(x: T, fx: ClipFx | undefined): T {
  const { fx: _old, ...rest } = x;
  void _old;
  return (fx && Object.keys(fx).length ? { ...rest, fx } : rest) as T;
}

export function ClipTab(props: ClipTabProps) {
  const [which, setWhich] = useState<"scene" | "layer" | "clip" | "transition">(props.clip ? "clip" : props.overlay ? "layer" : "scene");
  // A photo or film picked in the timeline or in the preview takes the panel over.
  useEffect(() => {
    if (props.clip) setWhich("clip");
  }, [props.clip]);
  const mode = which === "layer" && !props.overlay ? "scene" : which === "clip" && !props.clip ? (props.overlay ? "layer" : "scene") : which;
  const target = mode === "transition" ? null : clipTarget(props, mode);
  const scene = props.project.scenes[props.sel];
  const clip = props.clip ? props.project.clips?.find((x) => x.id === props.clip) : undefined;
  const clipItem = clip ? props.library?.find((m) => m.id === clip.media && !m.source) : undefined;
  return (
    <div class="fx-tab">
      <Seg
        value={mode}
        options={[["scene", t("Szene als Clip")], ...(props.clip ? ([["clip", t("Foto oder Film")]] as ["clip", string][]) : []), ...(props.overlay ? ([["layer", t("Ausgewählte Ebene")]] as ["layer", string][]) : []), ["transition", t("Übergang")]]}
        onChange={setWhich}
      />
      {mode === "transition" && scene && (
        <SceneTransitionPanel
          scene={scene}
          first={props.sel === 0}
          onChange={(patch) => props.onProject((pr) => ({ ...pr, scenes: pr.scenes.map((x, i) => (i === props.sel ? { ...x, ...patch } : x)) }))}
        />
      )}
      {mode === "clip" && clip && (
        <ClipTrimPanel
          key={clip.id}
          clip={clip}
          item={clipItem}
          kt={clip.start + Math.max(0, Math.min(clipLength(clip), props.time - clip.position))}
          onClip={(fn) => props.onProject((pr) => ({ ...pr, clips: (pr.clips ?? []).map((x) => (x.id === clip.id ? fn(x) : x)) }))}
          playhead={props.time >= clip.position && props.time < clip.position + clipLength(clip) ? sourceTime(fxOf(clip.props), props.time - clip.position, clip.start, clip.end) : null}
          onSeek={(s) => props.onSeek(clip.position + Math.max(0, Math.min(clipLength(clip), (s - clip.start) / Math.max(0.01, fxOf(clip.props)?.speed ?? 1))))}
          onDetach={props.onDetachAudio && canDetach(props.project, clip.id, clipItem) ? () => props.onDetachAudio!(clip.id) : undefined}
          onExtract={props.onExtractAudio && clipItem?.kind === "video" && clipItem.hasAudio ? () => props.onExtractAudio!(clip.id) : undefined}
        />
      )}
      {target && !(mode === "clip" && clipItem?.kind === "audio") && <PropertiesPanel key={target.title} target={target} />}
    </div>
  );
}
