// The editor's gallery of ready-made pieces: every preset builds a valid piece (legal moves, known styles, no emojis), lands where
// the playhead says, and its thumbnail plan compiles.
import { beforeAll, describe, expect, it } from "vitest";

import { setLangNow } from "../../src/i18n";
import { EN } from "../../src/i18n/enAll";
import { END_CLIP_IDS } from "../../src/ui/studio/endClip";
import { applyPreset, boundaryAt, findPresets, GALLERY_GROUPS, presetById, PRESETS, previewOf, sceneIndexAt, type InsertContext } from "../../src/ui/studio/gallery/presets";
import { blankProject, scene, TEXT_STYLES, type StudioProject } from "../../src/ui/studio/model";
import { sceneTextLayers } from "../../src/ui/studio/overlays";
import { compile } from "../../src/ui/studio/timeline";

beforeAll(() => setLangNow("en", EN));

const EMOJI = /\p{Extended_Pictographic}/u;

function base(): StudioProject {
  const p = blankProject();
  return { ...p, scenes: [scene({ moves: "1. e4", duration: 2 }), scene({ moves: "1... e5", duration: 2 }), scene({ moves: "2. Nf3", duration: 2 })] };
}
const ctx = (p: StudioProject, time: number): InsertContext => ({ time, spans: compile(p).scenes.map((c) => ({ start: c.start, dur: c.dur })), size: [1080, 1920] });

describe("gallery catalog", () => {
  it("has unique ids, a known group for every entry, every group filled and all outros", () => {
    const ids = PRESETS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const g of GALLERY_GROUPS) expect(PRESETS.some((p) => p.group === g.id)).toBe(true);
    expect(PRESETS.filter((p) => p.kind === "outro").length).toBe(END_CLIP_IDS.length);
  });

  it("every preset's scenes play without move errors and its texts carry no emojis", () => {
    for (const p of PRESETS) {
      const plan = previewOf(p, base());
      const tl = compile(plan.project);
      const bad = tl.scenes.filter((c) => c.error).map((c) => `${p.id}: ${c.error}`);
      expect(bad).toEqual([]);
      expect(tl.total).toBeGreaterThan(1);
      const text = JSON.stringify({ s: plan.project.scenes, o: plan.project.overlays, e: plan.project.engage });
      expect(EMOJI.test(text), p.id).toBe(false);
      if (p.kind === "layer") expect(TEXT_STYLES).toContain(p.style);
    }
  });

  it("search matches every word against name, line and tags, inside the chosen group", () => {
    expect(findPresets("all", "mate").map((p) => p.id)).toEqual(expect.arrayContaining(["m_backrank", "m_smothered", "m_fool"]));
    expect(findPresets("moments", "back rank").map((p) => p.id)).toEqual(["m_backrank"]);
    expect(findPresets("text", "smothered")).toEqual([]);
    expect(findPresets("transitions", "").every((p) => p.group === "transitions")).toBe(true);
  });
});

describe("inserting at the playhead", () => {
  it("finds the scene under the playhead and the nearest boundary", () => {
    const spans = [
      { start: 0, dur: 2 },
      { start: 2, dur: 2 },
    ];
    expect(sceneIndexAt(spans, 0.5)).toBe(0);
    expect(sceneIndexAt(spans, 2.1)).toBe(1);
    expect(sceneIndexAt(spans, 99)).toBe(1);
    expect([boundaryAt(spans, 0.4), boundaryAt(spans, 1.6), boundaryAt(spans, 3.9)]).toEqual([0, 1, 2]);
  });

  it("puts scenes at the nearest boundary, fresh ids each time, and keeps them before a closing clip", () => {
    const p = base();
    const r = applyPreset(p, presetById("m_fork")!, ctx(p, 2.6));
    expect(r.project.scenes.length).toBe(4);
    expect(r.scene).toBe(1);
    expect(r.project.scenes[1].moves).toBe("1. Nxc7+");
    expect(r.project.scenes.slice(0, 1).concat(r.project.scenes.slice(2))).toEqual(p.scenes);
    const again = applyPreset(r.project, presetById("m_fork")!, ctx(r.project, 0));
    expect(again.project.scenes[0].id).not.toBe(r.project.scenes[1].id);
    // Past the end with an outro in place: the new scene goes before it.
    const withOutro = applyPreset(p, presetById("outro_pitch_free")!, ctx(p, 0)).project;
    const end = applyPreset(withOutro, presetById("card_ring")!, ctx(withOutro, 999));
    expect(end.project.scenes[end.project.scenes.length - 1].endClip).toBe(true);
    expect(end.project.scenes[end.scene!].card).toBe("ring");
  });

  it("lays a text layer on the scene under the playhead, coming in at the playhead but not too late to read", () => {
    const p = base();
    const r = applyPreset(p, presetById("layer_lower")!, ctx(p, 3.0));
    const o = r.project.overlays!.find((x) => x.id === r.overlay)!;
    expect(o.from).toBe(p.scenes[1].id);
    expect(o.delay).toBeCloseTo(0.5, 5);
    expect(o.text).toBe("Magnus Carlsen");
    // Scene 2 runs 2.5 s to 4.75 s: a layer dropped at 4.7 s comes in early enough to stay 1.2 s.
    const late = applyPreset(p, presetById("layer_ring")!, ctx(p, 4.7));
    expect(late.project.overlays![0].delay).toBeCloseTo(1.1, 5);
  });

  it("puts a call at the playhead's second and applies effects and transitions to the scene under it", () => {
    const p = base();
    const c = applyPreset(p, presetById("call_comment")!, ctx(p, 3.3));
    expect(c.project.engage).toEqual([expect.objectContaining({ kind: "comment", at: 3.3, text: "Which move would you play?" })]);
    const fx = applyPreset(p, presetById("fx_shake")!, ctx(p, 5.5));
    expect(fx.project.scenes[2].effects).toEqual(["shake"]);
    const twice = applyPreset(fx.project, presetById("fx_shake")!, ctx(fx.project, 5.5));
    expect(twice.project.scenes[2].effects).toEqual(["shake"]);
    const tr = applyPreset(p, presetById("tr_wipe_clock")!, ctx(p, 2.7));
    expect([tr.project.scenes[1].transition, tr.project.scenes[1].transitionWipe]).toEqual(["wipe", "clock"]);
  });

  it("replaces the closing clip instead of stacking a second one", () => {
    const p = base();
    const a = applyPreset(p, presetById("outro_pitch_free")!, ctx(p, 0)).project;
    const b = applyPreset(a, presetById("outro_fork")!, ctx(a, 0));
    expect(b.project.scenes.filter((s) => s.endClip).length).toBe(2);
    expect(b.project.scenes.slice(0, 3)).toEqual(p.scenes);
    expect(b.scene).toBe(3);
  });

  it("a board style changes the look of the whole video and keeps its other settings", () => {
    const p = { ...base(), style: { ...base().style, textScale: 1.2, captionStyle: "pop" as const } };
    const r = applyPreset(p, presetById("board_haunt")!, ctx(p, 3));
    expect([r.project.style.view, r.project.style.reelLook, r.project.style.theme]).toEqual(["reel", "aura", "mono"]);
    expect([r.project.style.textScale, r.project.style.captionStyle]).toEqual([1.2, "pop"]);
    expect(r.project.scenes).toEqual(p.scenes);
    // Every intro has its board, and the thumbnail shows that board.
    for (const id of ["royal", "neon", "haunt", "chalk"]) {
      expect(presetById(`layer_intro${id}`), id).toBeTruthy();
      expect(previewOf(presetById(`board_${id}`)!, p).project.style).toEqual(applyPreset(p, presetById(`board_${id}`)!, ctx(p, 0)).project.style);
    }
  });

  it("a whole-video template brings intro, camera cuts and its board style, and the intro's words are found on its scene", () => {
    const p = base();
    const r = applyPreset(p, presetById("tpl_video_royal")!, ctx(p, 99));
    expect(r.project.style.theme).toBe("walnuss");
    const fresh = r.project.scenes.slice(3);
    expect(fresh.some((s) => s.cameras.length > 1)).toBe(true);
    expect(new Set(fresh.map((s) => s.camera)).size).toBeGreaterThan(2);
    // The intro is a text layer on the first new scene: the scene editor lists it, so its words can be changed there.
    const words = sceneTextLayers(r.project, fresh[0].id);
    expect(words.map((o) => [o.textStyle, o.text])).toEqual([["introroyal", "queen; Legal's trap"]]);
    expect(sceneTextLayers(r.project, fresh[1].id)).toEqual([]);
    expect(sceneTextLayers({}, "x")).toEqual([]);
  });
});
