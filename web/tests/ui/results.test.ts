import { describe, expect, it } from "vitest";

import { streaks } from "../../src/ui/stats/Results";

describe("streaks", () => {
  it("reads the current run from the newest end and the best winning run anywhere", () => {
    const r = streaks(["win", "win", "win", "loss", "win", "loss", "loss"]);
    expect(r.current).toEqual({ kind: "loss", length: 2 });
    expect(r.bestWin).toBe(3);
  });

  it("has no run without games", () => {
    expect(streaks([])).toEqual({ current: null, bestWin: 0 });
  });
});
