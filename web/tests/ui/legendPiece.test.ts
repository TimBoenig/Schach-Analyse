// Famous players get a style piece, never a photo (no portraits of real people).
import { describe, expect, it } from "vitest";

import { LEGENDS } from "../../src/domain/profile/lookalike";
import { legendPiece } from "../../src/ui/wrapped/pictures";

describe("legendPiece", () => {
  it("picks the piece of the strongest style axis, in text form", () => {
    expect(legendPiece("tal")).toBe("♛︎"); // aggression 95 beats tactical 95 by order
    expect(LEGENDS.every((l) => /^[♚-♞]︎$/.test(legendPiece(l.id)))).toBe(true);
    expect(legendPiece("nobody")).toBe("♚︎");
  });
});
