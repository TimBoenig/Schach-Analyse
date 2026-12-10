// Thumbnails and hover previews of the gallery's presets, painted by the studio's own stage (the same picture the video gets), in
// the style and format of the video being edited. One hidden stage serves the whole gallery: stills are made one after another in
// idle time and kept per preset and look, and the card under the mouse plays its preset live on a small canvas.
import { compile, type Timeline } from "../timeline";
import { FORMAT_SIZE, type StudioProject } from "../model";
import { StudioStage } from "../stage";
import { previewOf, type Preset, type PreviewPlan } from "./presets";

/** Width of a thumbnail in pixels (the height follows the video's format). */
const THUMB_W = 216;

let stage: StudioStage | null = null;
let ready: Promise<StudioStage | null> | null = null;
const cache = new Map<string, string>();
let chain: Promise<unknown> = Promise.resolve();

function getStage(): Promise<StudioStage | null> {
  if (!ready) {
    ready = (async () => {
      try {
        const st = new StudioStage(document.createElement("canvas"));
        await st.load();
        stage = st;
        return st;
      } catch {
        // No WebGL: the gallery shows names without pictures.
        return null;
      }
    })();
  }
  return ready;
}

export function thumbSize(format: StudioProject["video"]["format"]): [number, number] {
  const [w, h] = FORMAT_SIZE[format];
  return [THUMB_W, Math.round((THUMB_W * h) / w)];
}

/** What a still depends on: the preset and the video's look (theme, view, colours, format). */
export function lookKey(base: Pick<StudioProject, "style" | "video">): string {
  const s = base.style;
  return [s.theme, s.view, s.reelLook, s.accent, s.light, s.dark, s.bgTop, s.material, s.titleFont, base.video.format, base.video.safeZone].join("|");
}

/** The second of the plan's project the still is taken at. */
export function stillTime(plan: PreviewPlan, tl: Timeline): number {
  const c = tl.scenes[Math.min(plan.scene, tl.scenes.length - 1)];
  if (!c) return 0;
  if (plan.at === "seam") return c.start + 0.12;
  if (plan.at === "fx") return Math.min(c.start + c.dur - 0.05, c.start + c.fxAt + 0.3);
  return c.start + c.dur * plan.at;
}

export const cachedThumb = (preset: Preset, base: Pick<StudioProject, "style" | "video">): string | undefined => cache.get(`${preset.id}#${lookKey(base)}`);

/** A still of the preset as a data URL (null without WebGL); made once per look, queued behind the others. */
export function thumbFor(preset: Preset, base: Pick<StudioProject, "style" | "video" | "players">): Promise<string | null> {
  const key = `${preset.id}#${lookKey(base)}`;
  const hit = cache.get(key);
  if (hit) return Promise.resolve(hit);
  const job = chain.then(async () => {
    const again = cache.get(key);
    if (again) return again;
    const st = await getStage();
    if (!st) return null;
    // Let the editor breathe between stills.
    await new Promise<void>((r) => (typeof requestIdleCallback === "function" ? requestIdleCallback(() => r(), { timeout: 300 }) : setTimeout(r, 16)));
    const plan = previewOf(preset, base);
    const tl = compile(plan.project);
    const [w, h] = thumbSize(base.video.format);
    st.setSize(w * 2, h * 2);
    st.paint(tl, plan.project, stillTime(plan, tl));
    const url = st.out.toDataURL("image/jpeg", 0.82);
    cache.set(key, url);
    return url;
  });
  chain = job.catch(() => null);
  return job.catch(() => null);
}

/** Plays the preset on `canvas` in a loop until the returned stop function is called. */
export function playPreview(preset: Preset, base: Pick<StudioProject, "style" | "video" | "players">, canvas: HTMLCanvasElement): () => void {
  let stop = false;
  let raf = 0;
  void getStage().then((st) => {
    if (!st || stop) return;
    const plan = previewOf(preset, base);
    const tl = compile(plan.project);
    const [w, h] = thumbSize(base.video.format);
    canvas.width = w * 2;
    canvas.height = h * 2;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    // Scenes and outros play whole; a layer, call or effect plays its one scene; a transition starts just before its seam.
    const from = plan.at === "seam" ? Math.max(0, (tl.scenes[plan.scene]?.start ?? 0) - 0.8) : 0;
    const to = Math.max(from + 1, tl.total);
    const t0 = performance.now();
    const frame = () => {
      if (stop) return;
      const tk = from + (((performance.now() - t0) / 1000) % (to - from));
      st.setSize(w * 2, h * 2);
      st.paint(tl, plan.project, tk);
      ctx.drawImage(st.out, 0, 0, canvas.width, canvas.height);
      raf = requestAnimationFrame(frame);
    };
    frame();
  });
  return () => {
    stop = true;
    cancelAnimationFrame(raf);
  };
}

/** Frees the hidden stage (when the editor closes). */
export function releaseThumbs(): void {
  stage?.destroy();
  stage = null;
  ready = null;
}
