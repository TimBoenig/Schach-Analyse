// The gallery's motion layers: every style has a painter that draws at its peak and never throws at any age, sits in the gallery,
// and the 3D models really are meshes with their back faces dropped.
import { describe, expect, it } from "vitest";
import { Chess } from "chess.js";

import { applyPreset, presetById, PRESETS, type ScenesPreset } from "../../src/ui/studio/gallery/presets";
import { blankProject, scene, scenePositions, TEXT_STYLES } from "../../src/ui/studio/model";
import { FULL_VIDEOS } from "../../src/ui/studio/gallery/fullVideos";
import { parts, spokenWords } from "../../src/ui/studio/motion/storyFx";
import { hasPainter, paintMotion } from "../../src/ui/studio/motion";
import { clockSeconds, clockText } from "../../src/ui/studio/motion/hudFx";
import { isMotion, isScreenMotion, MOTION, MOTION_STYLES } from "../../src/ui/studio/motion/ids";
import { pieceOf } from "../../src/ui/studio/motion/modelFx";
import { jagged } from "../../src/ui/studio/motion/screenFx";
import { drawSoft, soften } from "../../src/ui/studio/motion/soft3d";
import { newTextOverlay } from "../../src/ui/studio/overlays";
import { pieceMesh } from "../../src/ui/studio/pieces";

const DRAWS = new Set(["fill", "stroke", "fillRect", "strokeRect", "fillText", "strokeText"]);

/** A canvas context that counts drawing calls and swallows everything else. */
function fakeCtx(): { ctx: CanvasRenderingContext2D; draws: () => number } {
  let n = 0;
  const gradient = { addColorStop: () => undefined };
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (store, key: string) => {
      if (key in store) return store[key];
      if (key === "measureText") return (s: string) => ({ width: s.length * 10 });
      if (key.startsWith("create")) return () => gradient;
      return () => {
        if (DRAWS.has(key)) n += 1;
      };
    },
    set: (store, key: string, value) => ((store[key] = value), true),
  });
  (ctx as { globalAlpha: number }).globalAlpha = 1;
  return { ctx: ctx as unknown as CanvasRenderingContext2D, draws: () => n };
}

describe("motion layers", () => {
  it("every style is a text style with a painter and a gallery card, in English without emojis", () => {
    expect(MOTION_STYLES.length).toBeGreaterThanOrEqual(55);
    for (const st of MOTION_STYLES) {
      expect(TEXT_STYLES).toContain(st);
      expect([st, hasPainter(st)]).toEqual([st, true]);
      expect(PRESETS.some((p) => p.id === `layer_${st}`), st).toBe(true);
      expect(/\p{Extended_Pictographic}/u.test(JSON.stringify(MOTION[st])), st).toBe(false);
    }
    expect(isMotion("lower")).toBe(false);
    expect(isScreenMotion("shockwave")).toBe(true);
    expect(isScreenMotion("ko")).toBe(false);
  });

  it("paints every style at its peak and survives any age, empty words included", () => {
    for (const st of MOTION_STYLES) {
      const meta = MOTION[st];
      const size: [number, number] = meta.aspect ? [600, 600 / meta.aspect] : [1080, 1920];
      const peak = fakeCtx();
      expect(paintMotion(st, { ctx: peak.ctx, main: meta.text, sub: meta.sub, w: size[0], h: size[1], u: 1, accent: "#8d9aff", age: meta.peak, life: 3 })).toBe(true);
      expect([st, peak.draws() > 0]).toEqual([st, true]);
      for (const age of [0, 0.01, 0.3, 1, 2.9, 30]) {
        const c = fakeCtx();
        expect(() => paintMotion(st, { ctx: c.ctx, main: "", sub: "", w: size[0], h: size[1], u: 1, accent: "#8d9aff", age, life: 3 }), `${st} at ${age}`).not.toThrow();
      }
    }
    expect(paintMotion("lower", { ctx: fakeCtx().ctx, main: "", sub: "", w: 1, h: 1, u: 1, accent: "#ffffff", age: 0, life: 1 })).toBe(false);
  });

  it("puts boxed ones inside the picture and whole-picture ones over all of it", () => {
    for (const [W, H] of [[1080, 1920], [1920, 1080], [1080, 1080]]) {
      const full = newTextOverlay("shockwave", "s", W, H, "");
      expect([full.x, full.y, full.size]).toEqual([0.5, 0.5, 1]);
      const o = newTextOverlay("piece3d", "s", W, H, "king", "", "tiktok");
      const h = (o.size * W) / MOTION.piece3d.aspect / H;
      expect(o.y - h / 2).toBeGreaterThanOrEqual(0);
      expect(o.y + h / 2).toBeLessThanOrEqual(1);
    }
  });

  it("reads piece names and clock times from the layer's text", () => {
    expect(["queen", "Knight", "rook", "bishop", "pawn", "king", "", "Dame", "Springer"].map(pieceOf)).toEqual(["q", "n", "r", "b", "p", "k", "k", "q", "n"]);
    expect([clockSeconds("0:05"), clockSeconds("1:24"), clockSeconds("x")]).toEqual([5, 84, 0]);
    expect([clockText(84), clockText(-3)]).toEqual(["1:24", "0:00"]);
    const pts = jagged(0, 0, 100, 0, 1, 20, 3);
    expect(pts).toHaveLength(9);
    expect([pts[0], pts[8]]).toEqual([[0, 0], [100, 0]]);
    // Fixed by its seed: the same bolt in every frame and every export.
    expect(jagged(0, 0, 100, 0, 1, 20, 3)).toEqual(pts);
  });

  it("reads a story card's parts and lights the narration word by word, starred words marked", () => {
    expect(parts("pawn;  Evil pawn ;was born")).toEqual(["pawn", "Evil pawn", "was born"]);
    const w = spokenWords("The pawn was the *nicest piece.* Really", 0.5);
    expect(w.map((x) => x.word)).toEqual(["The", "pawn", "was", "the", "nicest", "piece.", "Really"]);
    expect(w.map((x) => x.key)).toEqual([false, false, false, false, true, true, false]);
    expect(w.map((x) => x.lit)).toEqual([true, true, false, false, false, false, false]);
    expect(spokenWords("a b c", 30).every((x) => x.lit)).toBe(true);
  });

  it("templates bring their cards as layers on their own fresh scenes", () => {
    const tpl = presetById("tpl_story_pawn") as ScenesPreset;
    const p = { ...blankProject(), scenes: [scene({ moves: "1. e4", duration: 2 })] };
    const r = applyPreset(p, tpl, { time: 99, spans: [{ start: 0, dur: 2 }], size: [1080, 1920] });
    expect(r.project.scenes).toHaveLength(9);
    const layers = r.project.overlays ?? [];
    expect(layers.map((o) => o.textStyle)).toEqual(["storyhero", "storyroster", "storyroster", "storytitle", "storyduel"]);
    // Each card lives on exactly its scene of the inserted block, and a second insert makes new ones.
    expect(layers.map((o) => r.project.scenes.findIndex((s) => s.id === o.from))).toEqual([1, 2, 5, 6, 8]);
    expect(layers.every((o) => o.from === o.to && o.size === 1)).toBe(true);
    const again = applyPreset(r.project, tpl, { time: 0, spans: [{ start: 0, dur: 2 }], size: [1080, 1920] });
    expect(again.project.overlays).toHaveLength(10);
    expect(PRESETS.filter((x) => x.group === "templates").length).toBeGreaterThanOrEqual(6);
  });

  it("ships whole collage and giant videos: legal moves to a mate, a card on top of every quiet scene", () => {
    for (const [id] of FULL_VIDEOS) {
      const tpl = presetById(`tpl_${id}`) as ScenesPreset;
      const scenes = tpl.make();
      const positions = scenePositions({ ...blankProject(), scenes });
      positions.forEach((pos) => expect(pos.parsed.error, id).toBeUndefined());
      expect(new Chess(positions.at(-1)!.after).isCheckmate(), id).toBe(true);
      // Every scene without moves carries exactly one card; card texts stay English without emojis.
      const cards = tpl.layers ?? [];
      scenes.forEach((s, i) => expect(cards.filter((c) => c[0] === i).length, `${id} ${i}`).toBe(s.moves ? 0 : 1));
      expect(cards.every((c) => ["collage", "giantworld"].includes(c[1]) && !/\p{Extended_Pictographic}/u.test(c[2] + c[3])), id).toBe(true);
      const seconds = scenes.reduce((a, s) => a + s.duration, 0);
      expect(seconds, id).toBeGreaterThan(17);
      expect(seconds, id).toBeLessThan(36);
    }
  });

  it("draws a 3D piece as shaded triangles, back faces dropped, far ones first", () => {
    const king = soften(pieceMesh("k"));
    const all = king.tri.length / 3;
    expect(all).toBeGreaterThan(500);
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 1; i < king.pos.length; i += 3) {
      minY = Math.min(minY, king.pos[i]);
      maxY = Math.max(maxY, king.pos[i]);
    }
    expect(minY).toBeCloseTo(-0.5, 5);
    expect(maxY).toBeCloseTo(0.5, 5);
    const c = fakeCtx();
    const painted = drawSoft(c.ctx, king, { x: 0, y: 0, size: 100, yaw: 0.7, pitch: 0.2, color: [1, 1, 1] });
    expect(painted).toBeGreaterThan(all * 0.3);
    expect(painted).toBeLessThan(all * 0.7);
    const depth = (t: number) => king.tp[king.tri[t] * 3 + 2] + king.tp[king.tri[t + 1] * 3 + 2] + king.tp[king.tri[t + 2] * 3 + 2];
    expect(king.order.every((t, i) => i === 0 || depth(king.order[i - 1]) <= depth(t))).toBe(true);
  });
});
