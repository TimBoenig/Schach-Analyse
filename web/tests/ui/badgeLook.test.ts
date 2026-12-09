import { describe, expect, it } from "vitest";
import { BADGE_LOOK_DEFAULT, isBadgeLookDefault, normalizeBadgeLook } from "../../src/ui/studio/badgeLook";
import { blankProject, normalizeProject } from "../../src/ui/studio/model";

describe("move badge look", () => {
  it("defaults to the analysis page's badge", () => {
    expect(BADGE_LOOK_DEFAULT).toMatchObject({ show: true, size: 1, dx: 0, dy: 0, ring: "none", label: false });
    expect(normalizeBadgeLook(undefined)).toEqual(BADGE_LOOK_DEFAULT);
    expect(isBadgeLookDefault(BADGE_LOOK_DEFAULT)).toBe(true);
  });

  it("clamps wild stored values and drops unknown choices", () => {
    const l = normalizeBadgeLook({ size: 99, dx: -7, dy: "x", ring: "neon", anim: "pop", show: false, label: true });
    expect(l).toEqual({ show: false, size: 4, dx: -1, dy: 0, ring: "none", anim: "pop", label: true });
    expect(isBadgeLookDefault(l)).toBe(false);
  });

  it("survives saving and loading a project", () => {
    const p = blankProject();
    p.video.badgeLook = { ...BADGE_LOOK_DEFAULT, size: 1.6, dx: 0.1, ring: "white" };
    const back = normalizeProject(JSON.parse(JSON.stringify(p)));
    expect(back.video.badgeLook).toEqual(p.video.badgeLook);
    delete (p.video as Partial<typeof p.video>).badgeLook;
    expect(normalizeProject(JSON.parse(JSON.stringify(p))).video.badgeLook).toEqual(BADGE_LOOK_DEFAULT);
  });
});
