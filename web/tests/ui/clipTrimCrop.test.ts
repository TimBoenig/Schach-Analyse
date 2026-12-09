// Cutting clips: numeric trim stays inside the file, the crop reshapes the picture, sound fades shape the volume curve.
import { describe, expect, it } from "vitest";

import { cleanCrop, placement, sanitizeFx, volumeEnvelope } from "../../src/ui/studio/fx/clipFx";
import { trimNumbers } from "../../src/ui/studio/fx/ClipTrimPanel";
import type { TrackClip } from "../../src/ui/studio/tracks";

const clip: TrackClip = { id: "c", track: "t", position: 2, start: 1, end: 5, media: "m" };

describe("numeric trim", () => {
  it("keeps in and out point inside the file and apart", () => {
    const file = { kind: "audio" as const, duration: 8 };
    expect(trimNumbers(clip, file, { end: 20 }).end).toBe(8);
    expect(trimNumbers(clip, file, { start: -3 }).start).toBe(0);
    const late = trimNumbers(clip, file, { start: 7.99 });
    expect(late.end - late.start).toBeGreaterThanOrEqual(0.04);
    expect(trimNumbers(clip, file, { position: -1 }).position).toBe(0);
  });
  it("lets a photo last as long as wanted", () => {
    expect(trimNumbers({ ...clip, start: 0, end: 5 }, { kind: "image", duration: 0 }, { end: 12 }).end).toBe(12);
  });
});

describe("crop", () => {
  it("is cleaned: edges 0..0.9, something always left, nothing = no crop", () => {
    expect(cleanCrop([0, 0, 0, 0])).toBeUndefined();
    const c = cleanCrop([2, 0, 0.5, 0])!;
    expect(c[0]).toBe(0.9);
    expect(c[2]).toBeCloseTo(0.05);
    expect(cleanCrop([0.2, "x", 0, 0])).toEqual([0.2, 0, 0, 0]);
    expect(sanitizeFx({ crop: [0.1, 0.1, 0.1, 0.1], fadeIn: 2, fadeOut: -1 })).toEqual({ crop: [0.1, 0.1, 0.1, 0.1], fadeIn: 2 });
  });
  it("fits what is left of the picture, not the whole file", () => {
    // A square photo with its right half cut off is a tall picture: fitted into a square frame it is half as wide as high.
    const whole = placement({}, 0, 1000, 1000, 1000, 1000);
    const half = placement({ crop: [0, 0, 0.5, 0] }, 0, 1000, 1000, 1000, 1000);
    expect(whole.w).toBe(1000);
    expect(half.w).toBeCloseTo(500);
    expect(half.h).toBeCloseTo(1000);
  });
});

describe("sound fades", () => {
  it("rise from silence and fall to silence around the level", () => {
    const env = volumeEnvelope({ fadeIn: 1, fadeOut: 2, volume: 0.8 }, 0, 10);
    const at = (s: number) => env.find(([t]) => Math.abs(t - s) < 1e-6)?.[1];
    expect(at(0)).toBe(0);
    expect(at(1)).toBeCloseTo(0.8);
    expect(env[env.length - 1]).toEqual([10, 0]);
    expect(env.every(([, v]) => v >= 0 && v <= 0.8 + 1e-9)).toBe(true);
    expect(volumeEnvelope({ volume: 0.5 }, 0, 10)).toEqual([[0, 0.5]]);
  });
});
