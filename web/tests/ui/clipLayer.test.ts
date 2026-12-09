// Photos and films as layers: found, moved and resized in the preview, ready-made places, fades, blend and rounded corners.
import { describe, expect, it } from "vitest";

import { blendOp, propAt, sanitizeFx, isNeutral } from "../../src/ui/studio/fx/clipFx";
import { boxHandle, clipAt, clipBox, insideBox, layerFx, moveFx, scaleFx, spotFx, withFades } from "../../src/ui/studio/clipLayer";
import type { StudioProject } from "../../src/ui/studio/model";
import { END_CLIP_IDS, endClipScenes } from "../../src/ui/studio/endClip";
import { outroGroup } from "../../src/ui/studio/OutroGallery";
import { Chess } from "chess.js";

const W = 1080;
const H = 1920;

describe("clip box", () => {
  it("a plain 16:9 film is fitted into the middle of a phone picture and scale grows it around its centre", () => {
    const b = clipBox(undefined, 0, 1920, 1080, W, H);
    expect(b.w).toBeCloseTo(W);
    expect(b.cx).toBeCloseTo(W / 2);
    expect(b.cy).toBeCloseTo(H / 2);
    const big = clipBox(scaleFx(undefined, 0, 1.5), 0, 1920, 1080, W, H);
    expect(big.w).toBeCloseTo(W * 1.5);
    expect(big.cx).toBeCloseTo(b.cx);
  });

  it("moving by a share of the picture moves the box by that many pixels; a turned clip is hit in its own frame", () => {
    const fx = moveFx(undefined, 0, 0.1, -0.05);
    const b = clipBox(fx, 0, 1000, 1000, W, H);
    expect(b.cx).toBeCloseTo(W / 2 + 0.1 * W);
    expect(b.cy).toBeCloseTo(H / 2 - 0.05 * H);
    const turned = clipBox({ rotation: 90, scaleX: 0.5, linked: true }, 0, 2000, 1000, W, H);
    // 540 x 270 box turned a quarter: it is now tall, so a point above the centre is inside and one to the side is not.
    expect(insideBox(turned, turned.cx, turned.cy - 200)).toBe(true);
    expect(insideBox(turned, turned.cx + 200, turned.cy)).toBe(false);
    const h = boxHandle(turned);
    expect(Math.hypot(h.x - turned.cx, h.y - turned.cy)).toBeCloseTo(Math.hypot(turned.w, turned.h) / 2);
  });

  it("an animated position gets a key at the playhead, a still one stays one value", () => {
    const still = moveFx({ x: 0.1 }, 2, 0.1, 0);
    expect(still.x).toBeCloseTo(0.2);
    const anim = moveFx({ x: [{ t: 0, v: 0 }, { t: 4, v: 0.4 }] }, 2, 0.1, 0);
    expect(Array.isArray(anim.x) && anim.x.length).toBe(3);
    expect(propAt(anim, "x", 2)).toBeCloseTo(0.3);
  });

  it("the topmost clip under the mouse is found, hidden or finished ones are not", () => {
    const project: Pick<StudioProject, "tracks" | "clips"> = {
      tracks: [{ id: "t1", kind: "video", name: "V1" }, { id: "t2", kind: "video", name: "V2" }],
      clips: [
        { id: "back", track: "t2", position: 0, start: 0, end: 5, media: "m" },
        { id: "front", track: "t1", position: 0, start: 0, end: 5, media: "m", props: spotFx("tl", 1000, 1000, W, H) as Record<string, unknown> },
      ],
    };
    const kinds = new Map([["m", "image" as const]]);
    const sizes = () => [1000, 1000] as [number, number];
    // Top left window belongs to the front clip, the middle only to the clip behind it.
    expect(clipAt(project, kinds, sizes, 1, 0.2, 0.1, W, H)?.id).toBe("front");
    expect(clipAt(project, kinds, sizes, 1, 0.5, 0.5, W, H)?.id).toBe("back");
    expect(clipAt(project, kinds, sizes, 6, 0.5, 0.5, W, H)).toBeNull();
  });
});

describe("ready-made places", () => {
  it.each(["tl", "tr", "bl", "br", "left", "right", "center"] as const)("%s stays inside the picture", (spot) => {
    for (const [sw, sh] of [[1920, 1080], [1080, 1920], [1000, 1000]]) {
      const fx = spotFx(spot, sw, sh, W, H);
      const b = clipBox(fx, 0, sw, sh, W, H);
      expect(b.cx - b.w / 2).toBeGreaterThanOrEqual(-1);
      expect(b.cx + b.w / 2).toBeLessThanOrEqual(W + 1);
      expect(b.cy - b.h / 2).toBeGreaterThanOrEqual(-1);
      expect(b.cy + b.h / 2).toBeLessThanOrEqual(H + 1);
    }
  });

  it("a layer fades in and out over its own length and a full-frame layer keeps square corners", () => {
    const clip = { start: 2, end: 6, props: undefined };
    const fx = layerFx({ width: 1920, height: 1080 }, "tr", W, H, clip);
    expect(fx.corner).toBeGreaterThan(0);
    expect(propAt(fx, "alpha", 2)).toBe(0);
    expect(propAt(fx, "alpha", 4)).toBe(1);
    expect(propAt(fx, "alpha", 6)).toBe(0);
    expect(layerFx({ width: 1920, height: 1080 }, "full", W, H, clip).corner).toBeUndefined();
    // A one second clip still gets fades that fit.
    const short = withFades(undefined, { start: 0, end: 1 });
    expect(Array.isArray(short.alpha) && short.alpha[1].t).toBeLessThanOrEqual(1 / 3 + 1e-9);
  });
});

describe("blend and rounded corners", () => {
  it("are kept from a project file, bad values dropped, and make a clip count as changed", () => {
    expect(sanitizeFx({ blend: "screen", corner: 0.2 })).toEqual({ blend: "screen", corner: 0.2 });
    expect(sanitizeFx({ blend: "nonsense", corner: -1 })).toBeUndefined();
    expect(sanitizeFx({ corner: 9 })?.corner).toBe(0.5);
    expect(isNeutral({ blend: "multiply" })).toBe(false);
    expect(isNeutral({ corner: 0.1 })).toBe(false);
    expect(blendOp("add")).toBe("lighter");
    expect(blendOp(undefined)).toBe("source-over");
  });
});

describe("outro gallery", () => {
  it("offers many outros, each sorted into a group and all with legal board positions", () => {
    expect(END_CLIP_IDS.length).toBeGreaterThanOrEqual(50);
    for (const id of END_CLIP_IDS) {
      expect(["phone", "pitch", "numbers", "lists", "chat", "words", "board"]).toContain(outroGroup(id));
      const lead = endClipScenes(id, "en")[0];
      if (lead.moves) {
        // The moves of every board outro can really be played from its position.
        const g = new Chess(lead.fen || undefined);
        for (const mv of lead.moves.replace(/\d+\.(\.\.)?/g, " ").split(/\s+/).filter(Boolean)) expect(() => g.move(mv)).not.toThrow();
      }
    }
  });
});
