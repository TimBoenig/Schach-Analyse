// Export profiles: each target offers sizes and frame rates it plays best, sizes stay even for the H.264 encoder, the
// bitrate follows picture size and frame rate, the range is cut from scenes or in/out points, and the window warns when the
// shape or length does not suit the platform. The sound-only export writes a valid WAV file.
import { describe, expect, it } from "vitest";

import { defaultSettings, encodeWav, estimateBytes, fileName, planExport, PROFILES, sizeFor, videoBitrate, withTarget } from "../../src/ui/studio/media/exportProfiles";

const scenes = [
  { start: 0, dur: 4 },
  { start: 4, dur: 6 },
  { start: 10, dur: 5 },
];

describe("export profiles", () => {
  it("makes even sizes for every shape", () => {
    expect(sizeFor("9:16", 1080)).toEqual({ w: 1080, h: 1920 });
    expect(sizeFor("16:9", 2160)).toEqual({ w: 3840, h: 2160 });
    expect(sizeFor("4:5", 720)).toEqual({ w: 720, h: 900 });
    expect(sizeFor("9:16", 541)).toEqual({ w: 542, h: 962 });
  });

  it("starts from the project's platform and snaps size and frame rate to a new target", () => {
    const s = defaultSettings("9:16", "reels", 60, "clip", 15);
    expect(s.target).toBe("reels");
    expect(s.fps).toBe(60);
    expect(defaultSettings("16:9", "tiktok", 30, "x", 1).target).toBe("youtube");
    const k = withTarget({ ...s, side: 720, fps: 24 }, "youtube4k");
    expect([k.side, k.fps]).toEqual([2160, 30]);
  });

  it("scales the bitrate with pixels and frame rate", () => {
    const p = PROFILES.tiktok;
    const full = videoBitrate(p, "high", { w: 1080, h: 1920 }, 30);
    expect(full).toBe(8_000_000);
    expect(videoBitrate(p, "high", { w: 720, h: 1280 }, 30)).toBeLessThan(full);
    expect(videoBitrate(p, "high", { w: 1080, h: 1920 }, 60)).toBeGreaterThan(full);
  });

  it("cuts the range from scenes or in/out points and warns about shape, length and an empty range", () => {
    const base = defaultSettings("9:16", "tiktok", 30, "My: clip?", 15);
    expect(planExport(base, "9:16", scenes, 15)).toMatchObject({ from: 0, to: 15, w: 1080, h: 1920, ext: "mp4", file: "My clip.mp4", warnings: [] });
    expect(planExport({ ...base, range: "scenes", sceneFrom: 2, sceneTo: 1 }, "9:16", scenes, 15)).toMatchObject({ from: 4, to: 15 });
    expect(planExport({ ...base, range: "marks", markIn: 9, markOut: 3 }, "9:16", scenes, 15)).toMatchObject({ from: 3, to: 9 });
    expect(planExport({ ...base, kind: "audio" }, "9:16", scenes, 15).ext).toBe("wav");
    const wrong = planExport(withTarget(base, "youtube"), "9:16", scenes, 15);
    expect(wrong.warnings).toHaveLength(1);
    const long = planExport(withTarget(base, "reels"), "9:16", [{ start: 0, dur: 200 }], 200);
    expect(long.warnings.join()).toContain("180");
    expect(planExport({ ...base, range: "marks", markIn: 5, markOut: 5 }, "9:16", scenes, 15).warnings).toHaveLength(1);
    expect(estimateBytes(planExport(base, "9:16", scenes, 15))).toBeCloseTo((15 * (8_000_000 + 160_000)) / 8);
    expect(fileName("  ")).toBe("video");
  });

  it("writes a playable 16-bit stereo WAV", async () => {
    const blob = encodeWav([new Float32Array([0, 1, -1]), new Float32Array([0.5, 0, 0])], 48000);
    const v = new DataView(await blob.arrayBuffer());
    expect(blob.size).toBe(44 + 3 * 2 * 2);
    expect(String.fromCharCode(v.getUint8(0), v.getUint8(1), v.getUint8(2), v.getUint8(3))).toBe("RIFF");
    expect(v.getUint16(22, true)).toBe(2);
    expect(v.getUint32(24, true)).toBe(48000);
    expect(v.getInt16(44 + 4, true)).toBe(0x7fff);
    expect(v.getInt16(44 + 8, true)).toBe(-0x8000);
  });
});
