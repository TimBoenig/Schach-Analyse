// A scene can lead its own edit camera (Scene.reelCamera) instead of the video's "Kameraführung".
import { beforeAll, describe, expect, it } from "vitest";

import { FORMAT_SIZE, reelTemplate, normalizeProject, type StudioProject } from "../../src/ui/studio/model";
import { reelCamera } from "../../src/ui/studio/reel";
import { compile, frameAt } from "../../src/ui/studio/timeline";
import { setLangNow } from "../../src/i18n";
import { EN } from "../../src/i18n/enAll";

beforeAll(() => setLangNow("de", EN));

const withMode = (p: StudioProject, video: "wide" | "look", scene: Record<number, "cuts" | "close">): StudioProject => ({
  ...p,
  style: { ...p.style, view: "reel" },
  video: { ...p.video, reelCamera: video },
  scenes: p.scenes.map((s, i) => (scene[i] ? { ...s, reelCamera: scene[i] } : s)),
});

/** Camera zoom samples over one scene. */
function zooms(p: StudioProject, index: number): number[] {
  const tl = compile(p);
  const [W, H] = FORMAT_SIZE[p.video.format];
  const c = tl.scenes[index];
  const out: number[] = [];
  for (let tk = c.start + 0.05; tk < c.start + c.dur - 0.05; tk += 0.1) {
    const f = frameAt(tl, p, tk);
    if (f) out.push(reelCamera(f, W, H, p.style.reelLook, p.video.reelCamera).S);
  }
  return out;
}

describe("camera per scene", () => {
  const base = reelTemplate();
  const moves = base.scenes.findIndex((s) => s.moves.trim() !== "");

  it("a scene's own mode changes only the picture of that scene's framing, the video mode rules the rest", () => {
    const allWide = withMode(base, "wide", {});
    const mixed = withMode(base, "wide", { [moves]: "cuts" });
    expect(moves).toBeGreaterThan(-1);
    const a = zooms(allWide, moves);
    const b = zooms(mixed, moves);
    expect(a.length).toBeGreaterThan(3);
    // "wide" keeps the whole board almost still; "cuts" jumps in on the moves, so the zoom spread is clearly larger.
    const spread = (v: number[]) => Math.max(...v) / Math.min(...v);
    expect(spread(b)).toBeGreaterThan(spread(a) * 1.2);
  });

  it("survives saving and loading, and a wrong value is dropped", () => {
    const p = withMode(base, "look", { [moves]: "close" });
    const back = normalizeProject(JSON.parse(JSON.stringify(p)));
    expect(back.scenes[moves].reelCamera).toBe("close");
    const broken = JSON.parse(JSON.stringify(p));
    broken.scenes[moves].reelCamera = "spin";
    expect(normalizeProject(broken).scenes[moves].reelCamera).toBeUndefined();
  });
});
