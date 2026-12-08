// Clip properties, keyframes, speed and one-click animations (studio fx/).
import { describe, expect, it } from "vitest";

import { clipDuration, placement, propAt, sanitizeFx, setSpeed, sourceTime, toggleReverse, addFreeze, allKeyTimes, isNeutral, type ClipFx } from "../../src/ui/studio/fx/clipFx";
import { curveAt, cubicBezier, removeKey, reverseCurve, sanitizeCurve, setKey, setValue, type KeyPoint } from "../../src/ui/studio/fx/keyframes";
import { applyMotion, MOTION_PRESETS, zoneWindow } from "../../src/ui/studio/fx/motionPresets";
import { lumaAt, revealAt, transitionProgress, WIPE_KINDS } from "../../src/ui/studio/fx/clipTransitions";
import { EFFECT_KINDS, newEffect, paramAt, sanitizeEffects } from "../../src/ui/studio/fx/clipEffects";

describe("keyframe curves", () => {
  it("interpolates linear, bezier and constant segments and holds the ends", () => {
    const c: KeyPoint[] = [
      { t: 0, v: 0, ease: "linear" },
      { t: 1, v: 10, ease: "constant" },
      { t: 2, v: 20 },
      { t: 3, v: 40 },
    ];
    expect(curveAt(c, -1)).toBe(0);
    expect(curveAt(c, 0.25)).toBeCloseTo(2.5);
    expect(curveAt(c, 1.9)).toBe(10);
    // Default bezier is symmetric: half-way is half the value, a quarter is less than a quarter.
    expect(curveAt(c, 2.5)).toBeCloseTo(30, 3);
    expect(curveAt(c, 2.25)).toBeLessThan(25);
    expect(curveAt(c, 9)).toBe(40);
    expect(cubicBezier(0.42, 0, 0.58, 1, 0.5)).toBeCloseTo(0.5, 4);
  });

  it("turns a constant into an animation on the first key and back on the last removal", () => {
    const c = setKey(1, 2, 3);
    expect(c).toEqual([{ t: 0, v: 1 }, { t: 2, v: 3 }]);
    expect(setKey(1, 0, 5)).toBe(5);
    expect(removeKey(removeKey(c, 2), 0)).toBe(1);
    // Without auto-key the edit goes to the keyframe in force, timing untouched.
    expect(setValue(c, 1, 9, false)).toEqual([{ t: 0, v: 9 }, { t: 2, v: 3 }]);
  });

  it("mirrors a curve in time with its eases", () => {
    const c: KeyPoint[] = [
      { t: 0, v: 0, ease: "easeIn" },
      { t: 1, v: 1 },
    ];
    const r = reverseCurve(c, 0, 1) as KeyPoint[];
    expect(r.map((p) => [p.t, p.v])).toEqual([[0, 1], [1, 0]]);
    expect(r[0].ease).toBe("easeOut");
  });

  it("drops broken points from a project file", () => {
    expect(sanitizeCurve([{ t: 0, v: 1 }, { t: "x", v: 2 }, { t: 1, v: NaN }, null])).toBe(1);
    expect(sanitizeCurve([{ t: 1, v: 2, ease: "evil" }, { t: 0, v: 1, ease: "linear" }])).toEqual([{ t: 0, v: 1, ease: "linear" }, { t: 1, v: 2 }]);
  });
});

describe("clip properties", () => {
  it("fits, scales, anchors and moves a clip", () => {
    // A 16:9 clip fitted into a 9:16 picture is as wide as the picture.
    const fit = placement(undefined, 0, 1920, 1080, 1080, 1920);
    expect(fit.w).toBeCloseTo(1080);
    expect(fit.px).toBeCloseTo(540);
    expect(fit.py).toBeCloseTo(960);
    const crop = placement({ fit: "crop" }, 0, 1920, 1080, 1080, 1920);
    expect(crop.h).toBeCloseTo(1920);
    // Half size in the top-left corner, then moved a tenth of the width to the right.
    const p = placement({ scaleX: 0.5, linked: true, gravity: "tl", x: 0.1 }, 0, 1080, 1920, 1080, 1920);
    expect(p.w).toBeCloseTo(540);
    expect(p.h).toBeCloseTo(960);
    expect(p.px - p.w / 2).toBeCloseTo(108);
    expect(p.py - p.h / 2).toBeCloseTo(0);
  });

  it("clamps values to their range and reads keyframes", () => {
    const fx: ClipFx = { alpha: [{ t: 0, v: 0, ease: "linear" }, { t: 2, v: 4 }] };
    expect(propAt(fx, "alpha", 0.5)).toBeCloseTo(1);
    expect(propAt(fx, "alpha", 0.25)).toBeCloseTo(0.5);
    expect(propAt(undefined, "volume", 3)).toBe(1);
  });

  it("maps speed, reverse and freeze frames to source seconds and lengths", () => {
    expect(clipDuration({ speed: 2 }, 10, 20)).toBe(5);
    expect(sourceTime({ speed: 2 }, 1, 10, 20)).toBe(12);
    expect(sourceTime({ reverse: true }, 1, 10, 20)).toBe(19);
    expect(sourceTime({ speed: 2 }, 100, 10, 20)).toBe(20);
    const frozen: ClipFx = { freeze: { at: 2, dur: 3 } };
    expect(clipDuration(frozen, 0, 10)).toBe(13);
    expect(sourceTime(frozen, 4, 0, 10)).toBe(2);
    expect(sourceTime(frozen, 6, 0, 10)).toBe(3);
  });

  it("keeps the animation on the content when the speed or direction changes", () => {
    const fx: ClipFx = { alpha: [{ t: 10, v: 0 }, { t: 12, v: 1 }] };
    const fast = setSpeed(fx, 2, 10);
    expect((fast.alpha as KeyPoint[]).map((p) => p.t)).toEqual([10, 11]);
    expect(setSpeed(fast, 1, 10).alpha).toEqual(fx.alpha);
    const back = toggleReverse(fx, 10, 4);
    expect(back.reverse).toBe(true);
    expect((back.alpha as KeyPoint[]).map((p) => [p.t, p.v])).toEqual([[12, 1], [14, 0]]);
    expect(toggleReverse(back, 10, 4).reverse).toBeUndefined();
    const fr = addFreeze(fx, 1, 2, 10);
    expect((fr.alpha as KeyPoint[]).map((p) => p.t)).toEqual([10, 14]);
  });

  it("reads clip properties safely from untyped JSON and knows a neutral clip", () => {
    const fx = sanitizeFx({ x: 0.2, alpha: [{ t: 0, v: 1 }, { t: 1, v: 0 }], fit: "bogus", speed: 99, effects: [{ kind: "blur", params: { radius: 0.5 } }, { kind: "nope" }], evil: "<script>" });
    expect(fx).toMatchObject({ x: 0.2, speed: 8 });
    expect(fx?.fit).toBeUndefined();
    expect(fx?.effects).toHaveLength(1);
    expect(sanitizeFx(null)).toBeUndefined();
    expect(isNeutral({ x: 0, alpha: 1 })).toBe(true);
    expect(isNeutral(fx)).toBe(false);
    expect(allKeyTimes(fx)).toEqual([0, 1]);
  });
});

describe("effects", () => {
  it("creates every effect with its defaults and cleans stored parameters", () => {
    for (const k of EFFECT_KINDS) expect(sanitizeEffects([newEffect(k)])).toHaveLength(1);
    const [e] = sanitizeEffects([{ kind: "tint", params: { color: "red;}", amount: [{ t: 0, v: 0 }, { t: 1, v: 9 }] } }]);
    expect(e.params.color).toBe("#3fd2ea");
    expect(paramAt(e, "amount", 1)).toBe(1);
  });
});

describe("wipes", () => {
  it("every shape stays in 0..1 and reveals all at progress 1, nothing at 0", () => {
    for (const k of WIPE_KINDS) {
      for (let i = 0; i < 50; i++) {
        const u = (i * 0.37) % 1;
        const v = (i * 0.61) % 1;
        const l = lumaAt(k, u, v, 9 / 16);
        expect(l, k).toBeGreaterThanOrEqual(0);
        expect(l, k).toBeLessThanOrEqual(1);
        expect(revealAt(l, 1, 0.08)).toBe(1);
        expect(revealAt(l, 0, 0.08)).toBe(0);
      }
    }
  });

  it("runs a track transition forwards or backwards over its window", () => {
    const tr = { position: 4, duration: 2 };
    expect(transitionProgress(tr, 3.9)).toBeNull();
    expect(transitionProgress(tr, 5)).toBeCloseTo(0.5);
    expect(transitionProgress({ ...tr, reverse: true }, 4.5)).toBeCloseTo(0.75);
    expect(transitionProgress(tr, 6)).toBeNull();
  });
});

describe("animation presets", () => {
  const span = { inPoint: 0, length: 4 };

  it("places zones at the start, end, playhead or across the clip", () => {
    expect(zoneWindow("in", span, 1)).toEqual([0, 1]);
    expect(zoneWindow("out", span, 1)).toEqual([3, 4]);
    expect(zoneWindow("emphasis", span, 1, 3.5)).toEqual([3, 4]);
    expect(zoneWindow("whole", span)).toEqual([0, 4]);
  });

  it("builds an entrance on the clip's own size and keeps the rest of the clip", () => {
    const fx = applyMotion({ scaleX: 0.5, linked: true }, "zoomIn", span, { dur: 1 });
    expect(propAt(fx, "scaleX", 0)).toBeCloseTo(0.15);
    expect(propAt(fx, "scaleX", 1)).toBeCloseTo(0.5);
    expect(propAt(fx, "scaleX", 3)).toBeCloseTo(0.5);
    expect(propAt(fx, "alpha", 0)).toBe(0);
    expect(propAt(fx, "alpha", 2)).toBe(1);
  });

  it("frames camera moves absolutely and covers the picture", () => {
    const fx = applyMotion({}, "pushIn", span);
    expect(fx.fit).toBe("crop");
    expect(propAt(fx, "scaleX", 0)).toBeCloseTo(1);
    expect(propAt(fx, "scaleX", 4)).toBeCloseTo(1.2);
  });

  it("adds a mask or blur effect for wipe and blur entrances", () => {
    const fx = applyMotion({}, "wipeInCircle", span, { dur: 1 });
    expect(fx.effects?.[0].kind).toBe("mask");
    expect(paramAt(fx.effects![0], "progress", 0)).toBe(0);
    expect(paramAt(fx.effects![0], "progress", 1)).toBe(1);
  });

  it("every preset applies without throwing and keeps values in range", () => {
    for (const m of MOTION_PRESETS) {
      const fx = applyMotion({}, m.id, span, { at: 1 });
      expect(sanitizeFx(fx), m.id).toBeDefined();
    }
  });
});

describe("clip menu actions", () => {
  it("inserts keyframes for the OpenShot ids and offers speed only on media clips", async () => {
    const { effectActions, insertKeys, removeKeysAt } = await import("../../src/ui/studio/fx/effectActions");
    let fx: ClipFx | undefined = { rotation: 10 };
    const target = (media: boolean) => () => ({ title: "x", fx, onChange: (n: ClipFx | undefined) => (fx = n), kt: 2, span: { inPoint: 0, length: 4 }, media });
    const ids = effectActions({ target: target(false) }).map((a) => a.id);
    expect(ids).toEqual(expect.arrayContaining(["insertKeyframe", "insertKeyframePosition", "insertKeyframeScale", "insertKeyframeRotation", "insertKeyframeAlpha", "motion.fadeIn", "nextKeyframe"]));
    expect(ids.some((i) => i.startsWith("speed."))).toBe(false);
    expect(effectActions({ target: target(true) }).some((a) => a.id === "speed.2")).toBe(true);
    effectActions({ target: target(false) }).find((a) => a.id === "insertKeyframeRotation")!.run();
    expect(fx?.rotation).toEqual([{ t: 0, v: 10 }, { t: 2, v: 10 }]);
    expect(removeKeysAt(insertKeys({}, ["alpha"], 2, 0), 2).alpha).toBe(1);
  });

  it("samples an animated volume for the mixer", async () => {
    const { volumeEnvelope } = await import("../../src/ui/studio/fx/clipFx");
    expect(volumeEnvelope({ volume: 0.5 }, 0, 3)).toEqual([[0, 0.5]]);
    const env = volumeEnvelope({ volume: [{ t: 10, v: 0, ease: "linear" }, { t: 11, v: 1 }] }, 10, 2, 0.5);
    expect(env.map((p) => p[1])).toEqual([0, 0.5, 1, 1, 1]);
  });
});
