// The merged statistics page shows one chapter at a time (StatsLayout.ts).
import { describe, expect, it } from "vitest";

import { chapterCss, chapterOf, STAT_SECTIONS, STATS_JUMPS } from "../../src/ui/StatsLayout";

describe("chapters of the statistics page", () => {
  it("puts every section into the chapter that starts at or before it", () => {
    expect(chapterOf("ueberblick")).toBe("ueberblick");
    expect(chapterOf("stil")).toBe("ueberblick");
    expect(chapterOf("resultate")).toBe("blick");
    expect(chapterOf("patterns")).toBe("bilanz");
    expect(chapterOf("glanz")).toBe("glanz");
    for (const s of [...STAT_SECTIONS.profile, ...STAT_SECTIONS.insights, ...STAT_SECTIONS.moves]) {
      expect(STATS_JUMPS.map((j) => j.id)).toContain(chapterOf(s.id));
    }
  });

  it("falls back to the chapter before when a part of the page is missing", () => {
    const noMoves = STATS_JUMPS.filter((j) => j.part !== "moves");
    expect(chapterOf("fehler", noMoves)).toBe("gewohnheiten");
    expect(chapterOf("unbekannt")).toBe("ueberblick");
  });

  it("hides what comes before the open chapter and from the next chapter on", () => {
    expect(chapterCss(STATS_JUMPS, "ueberblick")).toBe(
      ".st-chapters > :not(#s-ueberblick):not(#s-ueberblick ~ *), .st-chapters > #s-blick, .st-chapters > #s-blick ~ * { display: none !important; }",
    );
    // The last chapter has nothing after it.
    expect(chapterCss(STATS_JUMPS, "glanz")).toBe(".st-chapters > :not(#s-glanz):not(#s-glanz ~ *) { display: none !important; }");
  });
});
