// Narrow screens show one dock area at a time; picking one in the pane bar must never land on an empty place.
import { describe, expect, it } from "vitest";

import { docksIn, simpleLayout, toggleDock } from "../../src/ui/studio/shell/docks";
import { paneLayout } from "../../src/ui/studio/shell/PaneBar";

describe("pane bar", () => {
  it("unfolds a folded left panel", () => {
    const l = { ...simpleLayout(), fold: true };
    expect(paneLayout(l, "left").fold).toBe(false);
  });

  it("opens the first panel of an area that was closed", () => {
    let l = simpleLayout();
    for (const d of docksIn(l, "right")) l = toggleDock(l, d.id);
    expect(docksIn(l, "right")).toHaveLength(0);
    expect(docksIn(paneLayout(l, "right"), "right").length).toBeGreaterThan(0);
  });

  it("leaves an open area as it is", () => {
    const l = simpleLayout();
    expect(paneLayout(l, "bottom")).toBe(l);
  });
});
