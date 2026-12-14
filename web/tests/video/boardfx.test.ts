import { describe, expect, it } from "vitest";
import { EVENTS, place, setBoard } from "../../video/boardfx";

describe("board events", () => {
  it("leave pieces alone without an event or before boardAt", () => {
    const p = { x: 0, z: 0 };
    setBoard({}, 1);
    expect(place(p)).toBe(p);
    setBoard({ board: "quake", boardAt: 2 }, 1);
    expect(place(p)).toBe(p);
  });
  it("move pieces with their square", () => {
    setBoard({ board: "quake", beat: 0.5 }, 0);
    expect(place({ x: 0, y: 0, z: 0 }).y).toBeGreaterThan(0.2);
    setBoard({ board: "fall", beat: 0.5 }, 3);
    expect(place({ x: 5, y: 0, z: 5 }).y).toBeLessThan(-5);
    setBoard({ board: "tilt" }, 2.5);
    const slid = place({ x: 2, y: 0, z: 1 });
    expect(slid.x).toBeGreaterThan(2);
    expect(slid.y).toBeLessThan(-1);
  });
  it("every event paints something somewhere in its first beats", () => {
    for (const [name, ev] of Object.entries(EVENTS)) {
      let moved = false;
      for (let t = 0; t < 2 && !moved; t += 0.1) for (let x = -6; x < 6 && !moved; x++) for (let z = -6; z < 6; z++) if (ev.sq(x, z, t, 0.5)) moved = true;
      expect(moved, name).toBe(true);
    }
  });
});
