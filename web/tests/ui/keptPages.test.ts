import { describe, expect, it } from "vitest";

import { dropHidden, slotOf } from "../../src/ui/keptPages";

describe("kept pages", () => {
  it("maps views to kept pages", () => {
    expect(slotOf("moves")).toBe("profile");
    expect(slotOf("training")).toBe("training");
    expect(slotOf("play")).toBeNull();
    expect(slotOf("analysis")).toBeNull();
  });

  it("drops every hidden page but the one on screen", () => {
    const kept = { home: { view: "home" as const }, games: { view: "games" as const } };
    expect(dropHidden(kept, "games")).toEqual({ games: kept.games });
    expect(dropHidden(kept, null)).toEqual({});
    const one = { games: kept.games };
    expect(dropHidden(one, "games")).toBe(one);
  });
});
