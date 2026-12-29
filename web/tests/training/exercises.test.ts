import { expect, it } from "vitest";

import { BASIC_ENDGAMES, buildExercisePool, LIBRARY_DRILLS } from "../../src/domain/training";

// The training pages work before a player name is set: this pool is what they show then.
it("offers the endgame school and the opening library without any games", () => {
  const pool = buildExercisePool([]);
  expect(pool).toEqual([...BASIC_ENDGAMES, ...LIBRARY_DRILLS]);
});
