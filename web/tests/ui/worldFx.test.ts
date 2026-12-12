// The 3D worlds: the camera maths, and the templates' advert scenes that the gallery's switch leaves out.
import { describe, expect, it } from "vitest";

import { PRESETS, withoutPromo, type ScenesPreset } from "../../src/ui/studio/gallery/presets";
import { lookAt, project } from "../../src/ui/studio/motion/worldFx";

describe("world camera", () => {
  it("centres what it looks at, shrinks with distance and drops what is behind", () => {
    const cam = lookAt(3, 2, -4, 0, 1, 0, 1000);
    const hit = project(cam, 0, 1, 0)!;
    expect(Math.abs(hit.x)).toBeLessThan(1e-6);
    expect(Math.abs(hit.y)).toBeLessThan(1e-6);
    expect(hit.d).toBeCloseTo(Math.hypot(3, 1, 4));
    const flat = { x: 0, y: 1, z: 0, yaw: 0, pitch: 0, f: 1000 };
    expect(project(flat, 0, 1, 10)!.s).toBeCloseTo(project(flat, 0, 1, 5)!.s / 2);
    expect(project(flat, 1, 1, 5)!.x).toBeGreaterThan(0);
    expect(project(flat, 0, 2, 5)!.y).toBeLessThan(0);
    expect(project(flat, 0, 1, -3)).toBeNull();
    // Turning right moves a point straight ahead to the left; looking down moves the ground up the picture.
    expect(project({ ...flat, yaw: 0.3 }, 0, 1, 5)!.x).toBeLessThan(0);
    expect(project({ ...flat, pitch: 0.3 }, 0, 0, 5)!.y).toBeLessThan(project(flat, 0, 0, 5)!.y);
  });
});

describe("templates with an advert", () => {
  const withAd = PRESETS.filter((p): p is ScenesPreset => p.kind === "scenes" && !!p.promo);
  it("end on the EndGameKing sign, and lose exactly that when the advert is switched off", () => {
    expect(withAd.map((p) => p.id)).toEqual(["tpl_spooky_graveyard", "tpl_spooky_king", "tpl_spooky_world", "tpl_xmas", "tpl_xmas_world"]);
    for (const p of withAd) {
      const n = p.make().length;
      const signs = p.layers!.filter(([, style]) => style === "kingsign");
      expect(signs.map(([i]) => i), p.id).toEqual([n - 1]);
      expect(signs[0][2]).toContain("EndGameKing");
      const bare = withoutPromo(p) as ScenesPreset;
      expect(bare.make().length).toBe(n - 1);
      expect(bare.layers!.length).toBe(p.layers!.length - 1);
      expect(bare.layers!.some(([i, style]) => style === "kingsign" || i >= n - 1)).toBe(false);
      expect(bare.key!).toBeLessThan(n - 1);
    }
    const plain = PRESETS.find((p) => p.id === "tpl_giant")!;
    expect(withoutPromo(plain)).toBe(plain);
  });
});
