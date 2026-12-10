import { describe, expect, it } from "vitest";

import { anchoredScroll, isTap, pinchZoom, TAP_SLOP } from "../../src/ui/studio/touch";

describe("studio touch helpers", () => {
  it("pinch scales the zoom with the finger spread and stays in range", () => {
    expect(pinchZoom(20, 100, 200, 2, 400)).toBe(40);
    expect(pinchZoom(20, 100, 50, 2, 400)).toBe(10);
    expect(pinchZoom(300, 100, 1000, 2, 400)).toBe(400);
    expect(pinchZoom(4, 100, 10, 2, 400)).toBe(2);
    // Fingers on one spot (no spread to measure) keep the zoom.
    expect(pinchZoom(20, 0, 80, 2, 400)).toBe(20);
  });

  it("keeps the time under the fingers in place and never scrolls before the start", () => {
    // 10 s under a midpoint 300 px into the view at 50 px/s: scroll to 200.
    expect(anchoredScroll(10, 50, 300)).toBe(200);
    expect(anchoredScroll(1, 50, 300)).toBe(0);
  });

  it("tells a tap from a swipe", () => {
    expect(isTap(100, 100, 100 + TAP_SLOP, 100)).toBe(true);
    expect(isTap(100, 100, 100 + TAP_SLOP + 1, 100)).toBe(false);
  });
});
