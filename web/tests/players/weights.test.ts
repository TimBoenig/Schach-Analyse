import { describe, expect, it } from "vitest";

import { FACTOR_WEIGHTS } from "../../src/domain/players";

describe("weights", () => {
  it("add up to 100 % and give the rating and raw points nothing", () => {
    expect(Object.values(FACTOR_WEIGHTS).reduce((a, b) => a + b, 0)).toBeCloseTo(100, 9);
    expect([FACTOR_WEIGHTS.rating, FACTOR_WEIGHTS.score]).toEqual([0, 0]);
  });
});
