// The coach's lines are German/English pairs picked at random. Guards that every
// pair is complete, keeps its placeholders in both languages, reads like speech
// (no emoji) and that the library stays as rich as promised.
import { describe, expect, it } from "vitest";

import { DRAW, GAME_END, GREETING, HINT, HINT_IDEA, REMATCH, STATUS, TAKEBACK, THINKING } from "../../src/domain/coach/lines/moments";
import { SITUATION } from "../../src/domain/coach/lines/context";
import { OPENING_IDEAS } from "../../src/domain/coach/lines/reactions2";
import { OCCASION, REACTION, STREAK } from "../../src/domain/coach/lines/reactions";
import { BETTER, LEFT_BOOK, OPENING_NAME, QUIET } from "../../src/domain/coach/lines/reasons";
import { BAND, BEST_MOMENT, CLEAN, HOMEWORK_LEAD, THEME_NAME, WEAK_THEME, WORST_MOMENT } from "../../src/domain/coach/lines/review";
import { OWN_HURT, OWN_MOVE } from "../../src/domain/coach/lines/moments";
import { TIP_INTRO, TIP_THEMES, TIPS } from "../../src/domain/coach/lines/tips";
import type { Pool } from "../../src/domain/coach/pair";

const record = (name: string, r: Record<string, Pool>) => Object.entries(r).map(([k, p]) => [`${name}.${k}`, p] as const);
const POOLS: (readonly [string, Pool])[] = [
  ...record("REACTION", REACTION),
  ...record("OCCASION", OCCASION),
  ...record("STREAK", STREAK),
  ...record("SITUATION", SITUATION),
  ...record("QUIET", QUIET),
  ...record("TIPS", TIPS),
  ...record("GREETING", GREETING),
  ...record("STATUS", STATUS),
  ...record("OWN_MOVE", OWN_MOVE),
  ...record("OWN_HURT", OWN_HURT),
  ...record("HINT", HINT),
  ...record("HINT_IDEA", HINT_IDEA),
  ...record("TAKEBACK", TAKEBACK),
  ...record("DRAW", DRAW),
  ...record("GAME_END", GAME_END),
  ...record("BAND", BAND),
  ["OPENING_IDEAS", OPENING_IDEAS.map(([, p]) => p)],
  ["BETTER", BETTER],
  ["OPENING_NAME", OPENING_NAME],
  ["LEFT_BOOK", LEFT_BOOK],
  ["BEST_MOMENT", BEST_MOMENT],
  ["WORST_MOMENT", WORST_MOMENT],
  ["WEAK_THEME", WEAK_THEME],
  ["CLEAN", CLEAN],
  ["HOMEWORK_LEAD", HOMEWORK_LEAD],
  ["REMATCH", REMATCH],
  ["THINKING", THINKING],
  ["TIP_INTRO", TIP_INTRO],
];

const holes = (s: string) => (s.match(/\{[A-Za-z0-9_]+\}/g) ?? []).sort().join();
const EMOJI = /\p{Extended_Pictographic}/u;

describe("coach lines", () => {
  it("has a German and an English text in every pair, with the same placeholders", () => {
    const bad: string[] = [];
    for (const [name, pool] of POOLS) {
      pool.forEach(([de, en], i) => {
        if (de.trim().length < 3 || en.trim().length < 3 || holes(de) !== holes(en) || de === en && /\p{L}{5,}/u.test(de) && name !== "THINKING") bad.push(`${name}[${i}] ${de}`);
        if (EMOJI.test(de) || EMOJI.test(en)) bad.push(`${name}[${i}] emoji`);
      });
    }
    expect(bad).toEqual([]);
  });

  it("repeats no line inside a pool", () => {
    const dupes: string[] = [];
    for (const [name, pool] of POOLS) {
      const seen = new Set<string>();
      for (const [de] of pool) {
        if (seen.has(de)) dupes.push(`${name}: ${de}`);
        seen.add(de);
      }
    }
    expect(dupes).toEqual([]);
  });

  it("covers every rating, every tip theme and a library of several hundred lines", () => {
    for (const rating of ["brilliant", "great", "best", "excellent", "good", "book", "inaccuracy", "mistake", "miss", "blunder"]) {
      expect(REACTION[rating].length).toBeGreaterThanOrEqual(14);
    }
    for (const theme of TIP_THEMES) {
      expect(TIPS[theme].length).toBeGreaterThanOrEqual(3);
      expect(THEME_NAME[theme]).toBeDefined();
    }
    const total = POOLS.reduce((n, [, p]) => n + p.length, 0);
    expect(total).toBeGreaterThanOrEqual(600);
  });
});
