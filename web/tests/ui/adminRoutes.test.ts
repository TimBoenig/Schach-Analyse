// The admin area has its own addresses; the video studio lives under it and old studio links still work.
import { describe, expect, it } from "vitest";

import { parseHash, toHash, type Route } from "../../src/ui/router";

describe("admin routes", () => {
  it("round-trips every admin page and keeps the old studio address", () => {
    const routes: [string, Route][] = [
      ["#/admin", { view: "admin" }],
      ["#/admin/social", { view: "admin", section: "social" }],
      ["#/admin/social/beitraege", { view: "admin", section: "posts" }],
      ["#/admin/social/erkenntnisse", { view: "admin", section: "findings" }],
      ["#/admin/social/vergleich", { view: "admin", section: "compare" }],
      ["#/admin/social/feedback", { view: "admin", section: "feedback" }],
      ["#/admin/social/export", { view: "admin", section: "export" }],
      ["#/admin/social/verbindungen", { view: "admin", section: "connections" }],
      ["#/admin/studio", { view: "studio" }],
    ];
    for (const [hash, route] of routes) {
      expect(parseHash(hash)).toEqual(route);
      expect(toHash(route)).toBe(hash);
    }
    expect(parseHash("#/studio")).toEqual({ view: "studio" });
    expect(parseHash("#/admin/social/unknown")).toEqual({ view: "admin", section: "social" });
    expect(toHash({ view: "admin", section: "usage" })).toBe("#/admin");
  });
});
