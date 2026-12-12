import { describe, expect, it } from "vitest";

import { rateReadout, scoreReadout } from "../../src/domain/profile";

describe("score readout", () => {
  // 100 games at 50 %: evenings clearly strong, mornings thin, midday ordinary.
  const total = { games: 100, score_pct: 50 };
  const bars = [
    { label: "Abends", games: 40, score_pct: 75 },
    { label: "Morgens", games: 4, score_pct: 25 },
    { label: "Mittags", games: 30, score_pct: 45 },
  ];

  it("turns a picked bar into points out of ten and compares it with the other games", () => {
    const r = scoreReadout(bars, total, 0)!;
    expect(r.tone).toBe("good");
    expect(r.text).toContain("7,5 von 10");
    // The other 60 games hold 20 of the 50 points: 3,3 of 10.
    expect(r.text).toContain("3,3 von 10");
  });

  it("gives no verdict on a thin bar and none on a gap within chance", () => {
    expect(scoreReadout(bars, total, 1)).toMatchObject({ tone: "" });
    expect(scoreReadout(bars, total, 1)!.text).toContain("4×");
    expect(scoreReadout(bars, total, 2)).toMatchObject({ tone: "" });
  });

  it("names the bar that stands out when nothing is picked, or says that none does", () => {
    expect(scoreReadout(bars, total, null)).toMatchObject({ tone: "good" });
    expect(scoreReadout(bars, total, null)!.text).toContain("Abends");
    const flat = [
      { label: "Weiß", games: 50, score_pct: 52 },
      { label: "Schwarz", games: 50, score_pct: 48 },
    ];
    expect(scoreReadout(flat, total, null)).toMatchObject({ tone: "" });
    expect(scoreReadout(flat.slice(0, 1), total, null)).toBeNull();
    expect(scoreReadout(bars, total, 7)).toBeNull();
  });
});

describe("error rate readout", () => {
  const bars = [
    { label: "Zeitnot", moves: 400, errors: 48, per100: 12 },
    { label: "Genug Zeit", moves: 2000, errors: 60, per100: 3 },
    { label: "Kaum Daten", moves: 20, errors: 5, per100: 25 },
  ];

  it("reads a rate as every n-th move", () => {
    expect(rateReadout(bars, 0)!.text).toContain("jeder 8. Zug");
    expect(rateReadout(bars, 2)!.text).toContain("erst 20 Züge");
  });

  it("names the worst bar only among bars with enough moves and a clear gap", () => {
    const r = rateReadout(bars, null)!;
    expect(r.tone).toBe("bad");
    expect(r.text).toContain("Zeitnot");
    const close = [
      { label: "A", moves: 400, errors: 13, per100: 3.25 },
      { label: "B", moves: 400, errors: 12, per100: 3 },
    ];
    expect(rateReadout(close, null)).toMatchObject({ tone: "" });
  });
});
