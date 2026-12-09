import { describe, expect, it } from "vitest";
import { boardSlot, lessonGeom } from "../../src/ui/studio/flat";
import { blankProject, normalizeProject } from "../../src/ui/studio/model";

describe("2D board size", () => {
  it("is unchanged at the default and grows with the setting on a lesson, the text panel making room", () => {
    const base = lessonGeom(1920, 1080, "left");
    const same = lessonGeom(1920, 1080, "left", false, 1);
    const big = lessonGeom(1920, 1080, "left", false, 1.3);
    expect(same.board.size).toBeCloseTo(base.board.size, 6);
    expect(big.board.size).toBeGreaterThan(base.board.size);
    expect(big.panel.w).toBeLessThanOrEqual(base.panel.w);
    expect(big.panel.w).toBeGreaterThanOrEqual(1920 * 0.2);
    // Where the board is wide enough already, the text keeps its width.
    const narrow = lessonGeom(1280, 1080, "left", false, 1.3);
    expect(narrow.panel.w).toBeLessThan(lessonGeom(1280, 1080, "left").panel.w);
  });

  it("scales the board in a tall video", () => {
    const small = boardSlot(1080, 1920, false, false, "all", undefined, 0.7).size;
    const normal = boardSlot(1080, 1920, false, false, "all", undefined, 1).size;
    expect(small).toBeLessThan(normal);
  });

  it("keeps a valid size in the project file and clamps it to 0.7..1.3", () => {
    const p = blankProject();
    const load = (boardSize: unknown) => normalizeProject({ ...p, video: { ...p.video, boardSize } }).video.boardSize;
    expect(load(2)).toBe(1.3);
    expect(load(0.1)).toBe(0.7);
    expect(load(undefined)).toBe(1);
  });
});
