// Statistic cards (bars, ring, table) and the transition feels of the promo videos.
import { beforeAll, describe, expect, it } from "vitest";

import { setLangNow } from "../../src/i18n";
import { EN } from "../../src/i18n/enAll";
import { cardSeconds, ringFigure, statRows, tableSlots } from "../../src/ui/studio/offboard";
import { feelTransition, promoProject, PROMO_IDS } from "../../src/ui/studio/promo";
import { cardSounds } from "../../src/ui/studio/sfx";
import { compile } from "../../src/ui/studio/timeline";
import { TWO_FRAME } from "../../src/ui/studio/transitions";

beforeAll(() => setLangNow("en", EN));

describe("statistic cards", () => {
  it("reads rows with markers, sizes bars against the largest value and keeps the printed text", () => {
    const rows = statRows(["!Missed forks | 40%", "Hanging pieces | 20%", "> You | 1,5", "No number"]);
    expect(rows.map((r) => [r.label, r.text, r.bad, r.you])).toEqual([
      ["Missed forks", "40%", true, false],
      ["Hanging pieces", "20%", false, false],
      ["You", "1,5", false, true],
      ["No number", "", false, false],
    ]);
    expect(rows[0].share).toBe(1);
    expect(rows[1].share).toBeCloseTo(0.5);
    expect(rows[2].value).toBeCloseTo(1.5);
  });

  it("splits a ring figure into prefix, number and suffix, and gives up on text without a number", () => {
    expect(ringFigure("74%")).toEqual({ prefix: "", value: 74, suffix: "%" });
    expect(ringFigure("*+6,5* pts")).toEqual({ prefix: "+", value: 6.5, suffix: " pts" });
    expect(ringFigure("Great")).toBeNull();
  });

  it("lets your table row climb from last place to its own while those it passes move down", () => {
    const rows = statRows(["A | 3", "B | 2", "> You | 1.5", "C | 1"]);
    expect(tableSlots(rows, 0)).toEqual([0, 1, 3, 2]);
    expect(tableSlots(rows, 99)).toEqual([0, 1, 2, 3]);
    expect(tableSlots(statRows(["A | 3", "B | 2"]), 0)).toEqual([0, 1]);
  });

  it("sizes each card for what it shows and gives it sounds that fall inside that time", () => {
    const opts = ["a | 10", "b | 20", "c | 30"];
    for (const kind of ["bars", "ring", "table"]) {
      const secs = cardSeconds(kind, opts);
      const cues = cardSounds(kind as "bars", opts);
      expect(cues.length).toBeGreaterThan(0);
      for (const c of cues) expect(c.t).toBeLessThan(secs);
    }
  });
});

describe("promo transitions", () => {
  it("never tears under the default feel, cuts everywhere but on a mate under hard, and keeps the authored seams under punch", () => {
    expect(feelTransition("glitch", "smooth")).toBe("zoom");
    expect(feelTransition("whip", "smooth")).toBe("whip");
    expect(feelTransition("whip", "hard")).toBe("cut");
    expect(feelTransition("flash", "hard")).toBe("flash");
    expect(feelTransition("glitch", "punch")).toBe("glitch");
    for (const id of PROMO_IDS) {
      const kinds = promoProject(id, "en").scenes.map((s) => s.transition ?? "cut");
      expect(kinds).not.toContain("glitch");
      expect(promoProject(id, "en", "", { feel: "hard" }).scenes.every((s) => !s.transition || s.transition === "flash")).toBe(true);
    }
  });

  it("lets a seam be picked by hand and shows the outgoing scene in the same frame for the push kinds", () => {
    const p = promoProject("report", "en", "", { transitions: { 1: "iris" } });
    expect(p.scenes[1].transition).toBe("iris");
    expect(p.scenes[0].transition).toBeUndefined();
    for (const k of ["slide", "whip", "zoom", "flood", "iris"] as const) expect(TWO_FRAME.has(k)).toBe(true);
    expect(compile(p).total).toBeLessThan(24);
  });
});
