import { describe, expect, it } from "vitest";

import { markDone, markShown, mayShowSocial, parseSocialState, recordVisit, EMPTY_SOCIAL_STATE, MAX_SHOWS, PAUSE_DAYS } from "../../src/domain/socialNote";

const DAY = 86400000;
const visited = (n: number) => Array.from({ length: n }, (_, i) => `2026-11-0${i + 1}`).reduce(recordVisit, EMPTY_SOCIAL_STATE);

describe("social note", () => {
  it("waits for returning visitors, then paces itself and stops for good", () => {
    const now = Date.now();
    expect(mayShowSocial(visited(2), now, 4)).toBe(false);
    let s = visited(3);
    expect(mayShowSocial(s, now, 4)).toBe(true);
    expect(mayShowSocial(s, now, 0)).toBe(false);
    s = markShown(s, now);
    expect(mayShowSocial(s, now + (PAUSE_DAYS - 1) * DAY, 4)).toBe(false);
    expect(mayShowSocial(s, now + PAUSE_DAYS * DAY, 4)).toBe(true);
    expect(mayShowSocial(markDone(s), now + 99 * DAY, 4)).toBe(false);
    for (let i = 1; i < MAX_SHOWS; i++) s = markShown(s, now);
    expect(mayShowSocial(s, now + 999 * DAY, 4)).toBe(false);
  });

  it("counts a visit day once and survives garbage in storage", () => {
    expect(recordVisit(visited(1), "2026-11-01").days).toHaveLength(1);
    expect(parseSocialState({ days: [1, "2026-11-01"], shows: "x", done: "yes" })).toEqual({ days: ["2026-11-01"], shows: 0, lastShown: 0, done: false });
  });
});
