import { describe, expect, it } from "vitest";
import { clearEffects, hasEffects } from "../../src/ui/studio/clearEffects";
import { blankProject, normalizeProject, scene, type StudioProject } from "../../src/ui/studio/model";
import { compile, frameAt } from "../../src/ui/studio/timeline";
import { phoneSeconds } from "../../src/ui/studio/phoneOutro";

const busy = () => {
  const p = blankProject();
  const s = { ...scene(), moves: "1. e4", text: "A subtitle", effects: ["shake" as const], stamp: "WOW", react: "x", transition: "flash" as const, arrows: [{ from: "e2", to: "e4", tone: "good" as const }], marks: [{ square: "e4", tone: "good" as const }] };
  return { ...p, scenes: [s], sfx: [{ id: "a", at: 1, kind: "boom" }] } as unknown as StudioProject;
};

describe("clearEffects", () => {
  it("drops everything but the moves in one step, and reports when there is nothing left to drop", () => {
    const p = busy();
    expect(hasEffects(p)).toBe(true);
    const c = clearEffects(p);
    const s = c.scenes[0];
    expect(s.moves).toBe("1. e4");
    expect([s.effects, s.arrows, s.marks, s.stamp, s.react, s.text, s.transition]).toEqual([[], [], [], "", "", "", "cut"]);
    expect(c.sfx).toBeUndefined();
    expect(hasEffects(c)).toBe(false);
  });
});

describe("markings switch", () => {
  it("hides move arrows, marks and last-move highlight, but keeps the setting through save and load", () => {
    const p = busy();
        const off = { ...p, video: { ...p.video, markings: false } };
    const frame = frameAt(compile(off), off, 2);
    const shown = frameAt(compile(p), p, 2);
    expect(shown?.arrows.some((a) => !a.colour)).toBe(true);
    expect(frame?.arrows.filter((a) => !a.colour)).toEqual([]);
    expect(frame?.marks).toEqual([]);
    expect(frame?.lastMove).toBeNull();
    expect(normalizeProject(JSON.parse(JSON.stringify(off))).video.markings).toBe(false);
  });
});

describe("phone animation speed", () => {
  it("a faster phone needs a shorter scene and the rate survives save and load", () => {
    expect(phoneSeconds(2.2)).toBeLessThan(phoneSeconds(1));
    const p = busy();
    const q = { ...p, scenes: [{ ...p.scenes[0], phone: true, phoneRate: 2.2 }] };
    expect(normalizeProject(JSON.parse(JSON.stringify(q))).scenes[0].phoneRate).toBe(2.2);
  });
});

describe("landing ring", () => {
  it("is drawn only while the markings are on", () => {
    const p = busy();
    const landed = frameAt(compile(p), p, 1.9);
    const off = { ...p, video: { ...p.video, markings: false } };
    expect(frameAt(compile(off), off, 1.9)?.landingRing).toBe(false);
    expect(landed?.landingRing).toBe(true);
  });
});
