// The quick video from the opening library: today's opening, the plan of its lines (main line plus sidelines that
// branch where they part), and the like / comment / save text layer.
import { Chess } from "chess.js";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { OPENING_LIBRARY } from "../../src/domain/training/library";
import { EN } from "../../src/i18n/enAll";
import { setLangNow } from "../../src/i18n";
import { TAP_LEN, TAPS, tapState } from "../../src/ui/studio/engageIcons";
import { buildScript, estimateSeconds, fitScript } from "../../src/ui/studio/quickLesson";
import { lineMoves, planFromOpening, quickOpening, teaserOpening, todaysOpening } from "../../src/ui/studio/quickVideo";

beforeAll(() => setLangNow("en", EN));
afterEach(() => setLangNow("en", EN));

const EMOJI = /\p{Extended_Pictographic}/u;

describe("quick video", () => {
  it("every library line is playable, so no opening can break the generator", () => {
    for (const o of OPENING_LIBRARY) {
      for (const l of o.lines) {
        const chess = new Chess();
        for (const san of lineMoves(l)) expect(() => chess.move(san), `${o.key}: ${l.name} ${san}`).not.toThrow();
      }
    }
  });

  it("builds a legal script for every opening: sidelines start where they leave the main line", () => {
    for (const o of OPENING_LIBRARY) {
      const plan = planFromOpening(o, [0, 1, 2].filter((i) => i < o.lines.length), "en");
      const { beats, errors } = buildScript(plan, { lang: "en", quiz: true, variations: true });
      expect(errors, o.key).toEqual([]);
      for (const b of beats) {
        const c = new Chess(b.fen);
        for (const m of b.moves) expect(() => c.move(m), `${o.key} ${m}`).not.toThrow();
        expect(EMOJI.test(b.say + b.title), o.key).toBe(false);
      }
    }
  });

  it("does not repeat the shared start: the Evans Gambit line begins with 4. b4", () => {
    const o = quickOpening("italian")!;
    const evans = o.lines.findIndex((l) => /Evans/.test(l.name));
    expect(evans).toBeGreaterThan(0);
    const plan = planFromOpening(o, [0, evans], "en");
    expect(plan.variations).toHaveLength(1);
    expect(plan.variations[0].title).toMatch(/Evans/);
    expect(plan.variations[0].beats[0].moves.split(" ")[0]).toBe("b4");
    const { beats } = buildScript(plan, { lang: "en", quiz: false, variations: true });
    const jump = beats.find((b) => b.kind === "variation" && b.jump)!;
    // The board jumps to the branch position (after 3...Bc5), not to the start.
    expect(new Chess(jump.fen).moveNumber()).toBe(4);
  });

  it("fits a three-line opening into a minute and asks which line the viewer plays", () => {
    const o = quickOpening("italian")!;
    const plan = planFromOpening(o, [0, 1, 2], "en", teaserOpening(o.key, [o.key]));
    const all = buildScript(plan, { lang: "en", quiz: true, variations: true }).beats;
    const beats = fitScript(all, "normal", 60);
    expect(estimateSeconds(beats, "normal")).toBeLessThanOrEqual(60);
    // Every line is still in it (each variation keeps the beat where it branches off), and so are hook and takeaway.
    expect(beats.filter((b) => b.kind === "variation" && b.jump)).toHaveLength(2);
    expect(beats[0].kind).toBe("hook");
    expect(beats[beats.length - 1].kind).toBe("takeaway");
    expect(fitScript(all, "normal", 0)).toEqual(all);
    expect(plan.hookTitle).toContain("*3*");
    expect(plan.question).toMatch(/Which line do you play\?/);
    expect(plan.takeaway.length).toBeLessThanOrEqual(90);
  });

  it("suggests an opening a day and teases one that is not made yet", () => {
    const first = todaysOpening([], 0);
    const next = todaysOpening([first.key], 0);
    expect(next.key).not.toBe(first.key);
    expect(teaserOpening(first.key, [first.key]).key).not.toBe(first.key);
    expect(todaysOpening(OPENING_LIBRARY.map((o) => o.key)).key).toBeTruthy();
  });
});

describe("call-out animation", () => {
  it("taps like, comment and save one after another with a burst on each", () => {
    expect(tapState(0, 0).done).toBe(false);
    for (let i = 0; i < 3; i++) {
      expect(tapState(i, TAPS[i] - 0.01).done).toBe(false);
      expect(tapState(i, TAPS[i] + TAP_LEN + 0.01).done).toBe(true);
      expect(tapState(i, TAPS[i] + 0.1).ring).toBeGreaterThanOrEqual(0);
    }
    // While the heart is pressed it dips below its size, then springs past it.
    const dip = tapState(0, TAPS[0] + TAP_LEN * 0.3).scale;
    expect(dip).toBeLessThan(1);
    expect(Math.max(...[0.5, 0.6, 0.7, 0.8].map((k) => tapState(0, TAPS[0] + TAP_LEN * k).scale))).toBeGreaterThan(1);
  });
});
