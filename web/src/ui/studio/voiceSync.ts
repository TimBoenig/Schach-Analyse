// Timing a video to the speaker: while the voice runs (recorded live or played
// from a file), a tap starts the next scene. The taps become the scenes'
// lengths, so every move lands when it is spoken about. Pure, tested.
import type { StudioProject } from "./model";
import type { Timeline } from "./timeline";

/**
 * New lengths from taps: `taps[k]` is the second (since the session started) at which scene `first + k` began; `end` is
 * when the session stopped. Scenes after the last tapped one keep their length. A scene tapped shorter than its moves
 * need is squeezed (played faster), never cut.
 */
export function applyTaps(project: StudioProject, timeline: Timeline, taps: number[], end: number, first = 0): StudioProject {
  if (!taps.length) return project;
  const speed = Math.max(0.3, project.video.speed || 1);
  const scenes = project.scenes.map((s, i) => {
    const k = i - first;
    if (k < 0 || k >= taps.length) return s;
    const until = k + 1 < taps.length ? taps[k + 1] : end;
    const real = Math.max(0.3, Math.min(30, until - taps[k]));
    const floor = timeline.scenes[i]?.floorDur ?? 0;
    return { ...s, duration: Math.round(real * speed * 100) / 100, squeeze: real < floor - 1e-6 };
  });
  return { ...project, scenes };
}
