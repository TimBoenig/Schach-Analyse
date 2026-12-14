// Element effects of the promo video director (web/video/elements.ts): paths get speeds, landings are found once, and every
// element paints its trail, its aura and its landing without throwing.
import { describe, expect, it } from "vitest";

import { ELEMENTS, hitsOf, parseTrail, STEP, withSpeed, type Body } from "../../video/elements";
import { lookAt } from "../../src/ui/studio/motion/worldFx";

const DRAWS = new Set(["fill", "stroke", "fillRect", "drawImage"]);
function fakeCtx(): { ctx: CanvasRenderingContext2D; draws: () => number } {
  let n = 0;
  const gradient = { addColorStop: () => undefined };
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (store, key: string) => {
      if (key in store) return store[key];
      if (key.startsWith("create")) return () => gradient;
      return () => {
        if (DRAWS.has(key)) n += 1;
      };
    },
    set: (store, key: string, value) => ((store[key] = value), true),
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, draws: () => n };
}

/** A piece falling from 2 squares onto (0, 0) by t = 0.4 and standing there until t = 0.8 (newest first). */
const fall = () => {
  const path = [];
  for (let t = 0.8; t >= 0; t -= STEP) path.push({ t, x: 0, y: t < 0.4 ? 2 * (1 - (t / 0.4) ** 2) : 0, z: 0 });
  return path;
};

describe("video elements", () => {
  it("reads the trail option", () => {
    expect(parseTrail("fire ice all")).toEqual({ names: ["fire", "ice"], all: true });
    expect(parseTrail("lava")).toEqual({ names: [], all: false });
    expect(parseTrail(undefined).names).toEqual([]);
  });

  it("finds a landing once and cuts paths at teleports", () => {
    const past = withSpeed(fall());
    expect(past[0].v).toBe(0);
    const hits = hitsOf(past);
    expect(hits).toHaveLength(1);
    expect(hits[0].ago).toBeCloseTo(0.4, 1);
    expect(hits[0].power).toBeGreaterThan(5);
    const jump = withSpeed([{ t: 1, x: 9, y: 0, z: 0 }, { t: 1 - STEP, x: 0, y: 0, z: 0 }, { t: 1 - 2 * STEP, x: 0, y: 0, z: 0 }]);
    expect(jump).toHaveLength(1);
  });

  it("paints every element", () => {
    const past = withSpeed(fall().map((s) => ({ ...s, x: s.t * 3 })));
    const body: Body = { type: "q", color: [1, 1, 1], scale: 1.3, yaw: 0, h: 1.5, past, hits: [{ ago: 0.2, x: 0, y: 0, z: 0, power: 8 }] };
    const cam = lookAt(1, 2, -5, 1, 0.5, 0, 1200);
    for (const [name, el] of Object.entries(ELEMENTS)) {
      const { ctx, draws } = fakeCtx();
      for (const age of [0.05, 0.5, 1.3]) {
        const e = { ctx, cam, age, accent: "#c6ff3d", flash: 1 };
        el.under?.(e, body);
        el.over?.(e, body);
        for (const ago of [0, 0.1, 0.3, 0.7, 0.99]) el.hit?.(e, body, { ...body.hits[0], ago });
      }
      expect(draws(), name).toBeGreaterThan(20);
    }
  });
});
