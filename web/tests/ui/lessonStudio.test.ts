// Second editor round (2026-11-30): the studio lesson layout (big board, slim panel), text layers
// (lower thirds, notes, logo) and the multi-track timeline's pure helpers (dragging, stacking, ruler).
import { isScreenMotion } from "../../src/ui/studio/motion/ids";
import { beforeAll, describe, expect, it } from "vitest";

import { lessonGeom } from "../../src/ui/studio/flat";
import { buildGameProject, defaultGameOptions } from "../../src/ui/studio/gameVideo";
import { scoreRows } from "../../src/ui/studio/lessonLook";
import { normalizeProject, TEXT_STYLES, type Caption, type StudioProject } from "../../src/ui/studio/model";
import { newOverlay, newTextOverlay, overlayRect, overlayWindow, TEXT_ASPECT } from "../../src/ui/studio/overlays";
import { parsePgnGames } from "../../src/ui/studio/pgnGame";
import { compile, frameAt, STUDIO_CHUNK } from "../../src/ui/studio/timeline";
import { dragCaption, dragOverlay, peaks, rulerStep, sceneAt, stackRows, timecode } from "../../src/ui/studio/trackMath";
import { setLangNow } from "../../src/i18n";
import { EN } from "../../src/i18n/enAll";

beforeAll(() => setLangNow("de", EN));

const LONG = "Weiß opfert hier die Qualität, um den König im Zentrum festzuhalten. Der Läufer fesselt den Springer, und Schwarz kann nicht mehr rochieren. Nach dem nächsten Zug bricht die Stellung zusammen, weil beide Türme auf die offene Linie kommen.";
const PGN = `[Event "Test"]\n[White "A"]\n[Black "B"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 {${LONG}} 3... a6 4. Ba4 Nf6 1-0\n`;

function game(): StudioProject {
  const g = parsePgnGames(PGN, 1)[0];
  return buildGameProject(g, { ...defaultGameOptions(g), format: "lesson", quickUntil: 0, comments: "subtitle" });
}

describe("studio lesson layout", () => {
  it("gives the board the height and keeps the panel slim, on either side", () => {
    const page = lessonGeom(1920, 1080, "page");
    for (const side of ["right", "left"] as const) {
      const g = lessonGeom(1920, 1080, side);
      const left = g.board.cx - g.board.size / 2;
      const right = g.board.cx + g.board.size / 2;
      // The panel is under a third of the picture and never touches the board.
      expect(g.panel.w).toBeLessThanOrEqual(1920 * 0.33);
      if (side === "right") expect(right).toBeLessThan(g.panel.x);
      else expect(left).toBeGreaterThan(g.panel.x + g.panel.w);
      expect(g.board.size).toBeGreaterThan(page.board.size);
      expect(g.board.cy - g.board.size / 2).toBeGreaterThanOrEqual(0);
      expect(g.board.cy + g.board.size / 2).toBeLessThanOrEqual(1080);
      // Name plates take room above and below.
      expect(lessonGeom(1920, 1080, side, true).board.size).toBeLessThan(g.board.size);
    }
  });

  it("is the default for new and old projects, and keeps the classic page as an option", () => {
    const p = game();
    expect(p.video.lessonLayout).toBe("studio");
    const old = normalizeProject({ ...p, video: { ...p.video, lessonLayout: undefined, lessonSide: "middle", panelTone: 3 } });
    expect([old.video.lessonLayout, old.video.lessonSide, old.video.panelTone, old.video.lessonBackdrop]).toEqual(["studio", "right", "dark", "soft"]);
    expect(normalizeProject({ ...p, video: { ...p.video, lessonLayout: "page" } }).video.lessonLayout).toBe("page");
  });

  it("turns long explanations into short pages in the studio panel, the book page shows them whole", () => {
    const p = game();
    const i = p.scenes.findIndex((s) => s.text.includes("Qualität"));
    expect(i).toBeGreaterThan(0);
    const texts = (proj: StudioProject) => {
      const tl = compile(proj);
      const c = tl.scenes[i];
      // Pages get their reading time and may run on over the next scenes without text (captionFlow.ts).
      const until = tl.scenes.slice(i + 1).find((x) => x.scene.text)?.start ?? tl.total;
      const seen = new Set<string>();
      for (let k = 0; k < 80; k++) seen.add(frameAt(tl, proj, c.start + ((until - c.start) * (k + 0.5)) / 80)!.text.text);
      return [...seen].filter((x) => x && LONG.includes(x.slice(0, 20)));
    };
    const studio = texts(p);
    expect(studio.length).toBeGreaterThan(1);
    for (const part of studio) expect(part.length).toBeLessThanOrEqual(STUDIO_CHUNK);
    expect(texts({ ...p, video: { ...p.video, lessonLayout: "page" } })).toEqual([LONG]);
    expect(frameAt(compile(p), p, 1)!.lessonKind).toBe("right");
  });

  it("writes the moves as score-sheet rows, also when a line starts with Black", () => {
    expect(scoreRows(["1. e4", "1… e5", "2. Sf3"])).toEqual([
      { no: "1", w: "e4", b: "e5", cur: "" },
      { no: "2", w: "Sf3", b: "", cur: "w" },
    ]);
    expect(scoreRows(["14... Sf6", "15. Lg5"])).toEqual([
      { no: "14", w: "", b: "Sf6", cur: "" },
      { no: "15", w: "Lg5", b: "", cur: "w" },
    ]);
    expect(scoreRows(["3. Lb5", "3… a6"]).at(-1)!.cur).toBe("b");
  });
});

describe("text layers", () => {
  it("place every style inside the picture, in wide and tall videos, and survive saving", () => {
    const p = game();
    for (const [W, H] of [
      [1920, 1080],
      [1080, 1920],
    ]) {
      // Whole-picture motion layers cover the picture on purpose and have no box of their own.
      for (const st of TEXT_STYLES.filter((x) => !isScreenMotion(x))) {
        const o = newTextOverlay(st, p.scenes[0].id, W, H, "Magnus Carlsen", "GM");
        const r = overlayRect(o, TEXT_ASPECT[st], W, H);
        expect([r.x >= 0, r.y >= 0, r.x + r.w <= W + 1, r.y + r.h <= H + 1]).toEqual([true, true, true, true]);
      }
    }
    const lower = newTextOverlay("lower", p.scenes[2].id, 1920, 1080, "Magnus Carlsen", "GM · 2870");
    const back = normalizeProject({ ...p, overlays: [lower, { ...newOverlay("", "x", p.scenes[0].id, { x: 0.5, y: 0.5, size: 0.3 }) }] });
    // A text layer needs no picture file; a picture without one is dropped.
    expect(back.overlays).toHaveLength(1);
    expect(back.overlays![0]).toMatchObject({ kind: "text", text: "Magnus Carlsen", sub: "GM · 2870", textStyle: "lower", anim: "slide" });
  });
});

describe("multi-track timeline", () => {
  it("labels the ruler every few seconds depending on the zoom, with editing-program timecodes", () => {
    expect(rulerStep(200)).toBe(0.5);
    expect(rulerStep(30)).toBe(5);
    expect(rulerStep(3)).toBe(30);
    expect(timecode(65.34)).toBe("1:05.3");
    expect(timecode(9.9, false)).toBe("0:09");
  });

  it("stacks overlapping layers into rows and finds the scene under the playhead", () => {
    expect(stackRows([
      { start: 0, end: 4 },
      { start: 1, end: 2 },
      { start: 2, end: 3 },
      { start: 4, end: 6 },
    ])).toEqual([0, 1, 1, 0]);
    const p = game();
    const tl = compile(p);
    expect(sceneAt(tl, 0)).toBe(0);
    expect(sceneAt(tl, tl.scenes[3].start + 0.01)).toBe(3);
    expect(sceneAt(tl, tl.total + 5)).toBe(tl.scenes.length - 1);
  });

  it("drags and trims subtitle lines on a 0.05 s grid without leaving the video", () => {
    const c: Caption = { id: "c", start: 2, end: 4, text: "x" };
    expect(dragCaption(c, "body", 1.03, 10)).toEqual({ start: 3.05, end: 5.05 });
    expect(dragCaption(c, "body", -5, 10)).toEqual({ start: 0, end: 2 });
    expect(dragCaption(c, "body", 20, 10)).toEqual({ start: 8, end: 10 });
    expect(dragCaption(c, "start", 3, 10)).toEqual({ start: 3.8, end: 4 });
    expect(dragCaption(c, "end", -9, 10)).toEqual({ start: 2, end: 2.2 });
    expect(dragCaption(c, "end", 9, 10)).toEqual({ start: 2, end: 10 });
  });

  it("moves layers by whole scenes, trims them to scenes and sets the delay from the start edge", () => {
    const p = game();
    const tl = compile(p);
    const ids = p.scenes.map((s) => s.id);
    const o = { ...newTextOverlay("lower", ids[2], 1920, 1080, "A"), to: ids[3] };
    const mid = (i: number) => tl.scenes[i].start + tl.scenes[i].dur / 2;
    expect(dragOverlay(o, p, tl, "body", mid(2), mid(4))).toEqual({ from: ids[4], to: ids[5], delay: 0 });
    // Never beyond the last scene.
    expect(dragOverlay(o, p, tl, "body", mid(2), tl.total)).toEqual({ from: ids[ids.length - 2], to: ids[ids.length - 1], delay: 0 });
    expect(dragOverlay(o, p, tl, "end", 0, mid(6)).to).toBe(ids[6]);
    // The end never goes before the start.
    expect(dragOverlay(o, p, tl, "end", 0, 0).to).toBe(ids[2]);
    const start = dragOverlay(o, p, tl, "start", 0, tl.scenes[1].start + 0.43);
    expect(start).toEqual({ from: ids[1], to: ids[3], delay: 0.4 });
    const w = overlayWindow({ ...o, ...start }, p, tl)!;
    expect(w[0]).toBeCloseTo(tl.scenes[1].start + 0.4, 5);
  });

  it("draws waveforms from loudness peaks scaled to the loudest part", () => {
    const data = new Float32Array(1000);
    data[100] = 0.5;
    data[900] = -0.25;
    const pk = peaks(data, 10);
    expect(pk[1]).toBe(1);
    expect(pk[9]).toBe(0.5);
    expect(pk[5]).toBe(0);
    expect(peaks(new Float32Array(0), 4)).toEqual(new Float32Array(4));
  });
});
