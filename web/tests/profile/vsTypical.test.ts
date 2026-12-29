// A skill the table calls "wie deine Gegner" must not be named a weakness.
import { describe, expect, it } from "vitest";

import { type SkillScore, vsTypical } from "../../src/domain/profile";

const skill = (score: number, typical: number | null, margin: number) => ({ score, typical, margin }) as SkillScore;

describe("vsTypical", () => {
  it("needs a gap wider than the score's own margin, however low the score is", () => {
    expect(vsTypical(skill(27, 25, 5))).toBe(0);
    expect(vsTypical(skill(27, 33, 5))).toBe(-1);
    expect(vsTypical(skill(80, 78, 1))).toBe(0);
    expect(vsTypical(skill(80, 70, 9))).toBe(1);
    expect(vsTypical(skill(20, null, 5))).toBeNull();
  });
});
