// Game videos from PGN files: reading annotated master games (tags, side lines, comments, symbols,
// drawing commands, clocks), building a voice-over project from them, the free subtitle track (SRT)
// and the timing of pictures over the video.
import { beforeAll, describe, expect, it } from "vitest";

import { captionAt, captionsFromScenes, insertCaption, parseSrt, shiftCaptions, toSrt } from "../../src/ui/studio/captions";
import { badgeOf, buildGameProject, defaultGameOptions, gameSubtitle, gameTitle, phaseOf } from "../../src/ui/studio/gameVideo";
import { clocksAt } from "../../src/ui/studio/gameChrome";
import { normalizeProject, scenePositions, START_FEN } from "../../src/ui/studio/model";
import { newOverlay, overlayState, spotPlace } from "../../src/ui/studio/overlays";
import { gameInfo, gameStats, parsePgnGames, readComment } from "../../src/ui/studio/pgnGame";
import { compile } from "../../src/ui/studio/timeline";
import { applyTaps } from "../../src/ui/studio/voiceSync";
import { setLangNow } from "../../src/i18n";
import { EN } from "../../src/i18n/enAll";

beforeAll(() => setLangNow("de", EN));

const OPERA = `[Event "Paris"]
[Site "Paris FRA"]
[Date "1858.??.??"]
[Round "?"]
[White "Morphy, Paul"]
[Black "Duke Karl / Count Isouard"]
[Result "1-0"]
[ECO "C41"]
[Opening "Philidor Defense"]

{The most famous game ever played.} 1. e4 e5 2. Nf3 d6 3. d4 Bg4?! {[%csl Rg4] Better is 3...exd4.} 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3! {[%cal Gb3f7,Gb3b7]} 7... Qe7 8. Nc3 (8. Qxb7 Qb4+ {and Black trades queens.}) 8... c6 9. Bg5 b5? 10. Nxb5! cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7! Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+!! Nxb8 17. Rd8# 1-0

[Event "Blitz"]
[White "A"]
[Black "B"]
[Result "0-1"]
[TimeControl "180+2"]

1. f3 { [%clk 0:03:00] } e5 { [%clk 0:02:59] } 2. g4 { [%clk 0:02:58] } Qh4# { [%clk 0:02:57] } 0-1
`;

describe("PGN games", () => {
  it("reads every game of a file with tags, comments, symbols, drawings and side lines", () => {
    const games = parsePgnGames(OPERA);
    expect(games).toHaveLength(2);
    const [opera, blitz] = games;
    expect(opera.error).toBeUndefined();
    expect(opera.moves).toHaveLength(33);
    expect(opera.intro).toBe("The most famous game ever played.");
    expect(opera.result).toBe("1-0");
    const bg4 = opera.moves[5];
    expect(bg4).toMatchObject({ san: "Bg4", color: "b", moveNo: 3, nags: [6], comment: "Better is 3...exd4." });
    expect(bg4.marks).toEqual([{ square: "g4", tone: "bad" }]);
    expect(opera.moves[12].arrows).toEqual([
      { from: "b3", to: "f7", tone: "good" },
      { from: "b3", to: "b7", tone: "good" },
    ]);
    // The side line replaces 8. Nc3 and starts from the position before it.
    const nc3 = opera.moves[14];
    expect(nc3.san).toBe("Nc3");
    expect(nc3.variations).toHaveLength(1);
    expect(nc3.variations[0].map((m) => m.san)).toEqual(["Qxb7", "Qb4+"]);
    expect(nc3.variations[0][0].fenBefore).toBe(nc3.fenBefore);
    expect(nc3.variations[0][1].comment).toBe("and Black trades queens.");
    expect(opera.moves[30].nags).toEqual([3]);
    expect(opera.moves[32].san).toBe("Rd8#");
    expect(gameStats(opera)).toEqual({ plies: 33, comments: 2, variations: 1, drawings: 2, clocks: false });
    expect(blitz.moves.map((m) => m.clock)).toEqual(["3:00", "2:59", "2:58", "2:57"]);
    expect(blitz.result).toBe("0-1");
  });

  it("reads German piece letters, 0-0 castling, symbols stuck to moves and stops at an illegal move", () => {
    const [g] = parsePgnGames("1. e4 e5 2. Sf3 Sc6 3. Lb5 a6 4. 0-0 Sf6!? 5. Dxd8 6. d4");
    expect(g.moves.map((m) => m.san)).toEqual(["e4", "e5", "Nf3", "Nc6", "Bb5", "a6", "O-O", "Nf6"]);
    expect(g.moves[7].nags).toEqual([5]);
    expect(g.error).toBe("Dxd8");
  });

  it("starts from the FEN tag and drops commands from comments", () => {
    const [g] = parsePgnGames(`[SetUp "1"]\n[FEN "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1"]\n\n1. Rd8# *`);
    expect(g.startFen).toBe("6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1");
    expect(g.moves[0].san).toBe("Rd8#");
    expect(readComment("Strong [%eval 1.2] move [%clk 1:02:03]")).toEqual({ text: "Strong move", arrows: [], marks: [], clock: "1:02:03" });
  });

  it("writes the tags the way a viewer reads them", () => {
    const info = gameInfo(parsePgnGames(OPERA)[0]);
    expect(info).toMatchObject({ white: "Paul Morphy", black: "Duke Karl / Count Isouard", year: "1858", round: "", site: "Paris FRA", eco: "C41" });
    expect(gameTitle(info)).toBe("Paul Morphy – Duke Karl / Count Isouard");
    expect(gameSubtitle(info)).toBe("Paris · Paris FRA 1858");
  });
});

describe("game video", () => {
  const opera = parsePgnGames(OPERA)[0];

  it("builds a lesson with one scene per half-move, side lines played out and taken back", () => {
    const p = buildGameProject(opera, { ...defaultGameOptions(opera), quickUntil: 0 });
    expect(p.video).toMatchObject({ format: "16:9", lesson: true, platform: "youtube", music: "none", nameplates: true, spellMoves: false });
    expect(p.players?.white).toBe("Paul Morphy");
    expect(p.scenes[0]).toMatchObject({ card: "intro", title: "Paul Morphy – Duke Karl / Count Isouard", speech: "The most famous game ever played." });
    // Intro, 33 moves, 2 side-line moves, result.
    expect(p.scenes).toHaveLength(1 + 33 + 2 + 1);
    const positions = scenePositions(p);
    expect(positions.every((x) => !x.parsed.error)).toBe(true);
    const side = p.scenes.findIndex((s) => s.label === "Variante");
    expect(p.scenes[side].moves).toContain("Dxb7");
    // The main line comes back to the position after 8. Nc3.
    expect(positions[side + 2].before).toBe(opera.moves[14].fenAfter);
    expect(p.scenes.find((s) => s.moves.includes("Lg4"))).toMatchObject({ badge: "inaccuracy", speech: "Better is 3...exd4.", marks: [{ square: "g4", tone: "bad" }] });
    expect(p.scenes.find((s) => s.moves.includes("Db8+"))?.badge).toBe("brilliant");
    const last = p.scenes[p.scenes.length - 1];
    expect(last).toMatchObject({ title: "1–0", text: "Paul Morphy gewinnt" });
    expect(positions[positions.length - 1].after).toBe(opera.moves[32].fenAfter);
    // Commented moves stay longer than plain ones.
    const plain = p.scenes.find((s) => s.moves.includes("Sf3"))!;
    expect(p.scenes.find((s) => s.moves.includes("Lg4"))!.duration).toBeGreaterThan(plain.duration);
    // Chapters by phase for the lesson look.
    expect(p.scenes.filter((s) => /^Kapitel \d+:/.test(s.label)).map((s) => s.label)).toEqual(["Kapitel 1: Philidor Defense", "Kapitel 2: Mittelspiel"]);
  });

  it("cuts out a range with a quick run-up, puts comments into subtitles and survives storage", () => {
    const o = { ...defaultGameOptions(opera), format: "portrait" as const, from: 10, to: 13, comments: "subtitle" as const, variations: "off" as const, intro: false, view: "3d" as const };
    const p = buildGameProject(opera, o);
    expect(p.video.format).toBe("9:16");
    expect(p.scenes[0]).toMatchObject({ leadIn: true, fen: START_FEN, squeeze: true });
    expect(p.scenes.slice(1).map((s) => s.moves)).toEqual(["10. Sxb5", "10… cxb5", "11. Lxb5+", "11… Sbd7", "12. O-O-O", "12… Td8", "13. Txd7", "13… Txd7"]);
    expect(p.scenes.some((s) => s.card === "intro" || s.title === "1–0")).toBe(false);
    const back = normalizeProject(JSON.parse(JSON.stringify(p)));
    expect(back.scenes).toHaveLength(p.scenes.length);
    expect(back.players).toEqual(p.players);
    expect(scenePositions(back).every((x) => !x.parsed.error)).toBe(true);
  });

  it("keeps the clocks on the scenes for the name plates", () => {
    const blitz = parsePgnGames(OPERA)[1];
    const p = buildGameProject(blitz, defaultGameOptions(blitz));
    expect(p.video.clocks).toBe(true);
    const moves = p.scenes.filter((s) => s.moves);
    expect(moves.map((s) => s.clocks)).toEqual([
      ["3:00", ""],
      ["3:00", "2:59"],
      ["2:58", "2:59"],
      ["2:58", "2:57"],
    ]);
    expect(clocksAt(p, 0)).toBeNull();
    expect(clocksAt(p, p.scenes.length - 1)).toEqual(["2:58", "2:57"]);
  });

  it("maps symbols to badges and tells the phase", () => {
    expect(badgeOf([1, 3])).toBe("brilliant");
    expect(badgeOf([2])).toBe("mistake");
    expect(badgeOf([14])).toBe("");
    expect(phaseOf(START_FEN, 5)).toBe("opening");
    expect(phaseOf(START_FEN, 14)).toBe("middlegame");
    expect(phaseOf("6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 30", 30)).toBe("endgame");
  });
});

describe("subtitle track", () => {
  it("reads and writes SRT with highlights", () => {
    const srt = "1\n00:00:01,000 --> 00:00:03,500\nMorphy plays <i>Qb3</i>\n\n2\r\n00:00:04,000 --> 00:00:06,250\r\nDouble attack\r\non f7 and b7\r\n";
    const caps = parseSrt(srt);
    expect(caps.map(({ start, end, text }) => ({ start, end, text }))).toEqual([
      { start: 1, end: 3.5, text: "Morphy plays *Qb3*" },
      { start: 4, end: 6.25, text: "Double attack on f7 and b7" },
    ]);
    expect(toSrt(caps)).toBe("1\n00:00:01,000 --> 00:00:03,500\nMorphy plays Qb3\n\n2\n00:00:04,000 --> 00:00:06,250\nDouble attack on f7 and b7\n");
    expect(captionAt(caps, 2)?.text).toBe("Morphy plays *Qb3*");
    expect(captionAt(caps, 3.7)).toBeNull();
    const moved = shiftCaptions(caps, -1.5);
    expect(moved.map((c) => [c.start, c.end])).toEqual([
      [0, 2],
      [2.5, 4.75],
    ]);
    // A new line fills the gap up to the next one.
    const more = insertCaption(caps, 3.6, "x");
    expect(more.map((c) => [c.start, c.end])).toEqual([
      [1, 3.5],
      [3.6, 3.95],
      [4, 6.25],
    ]);
  });

  it("turns scene texts into a timed track", () => {
    const p = buildGameProject(parsePgnGames(OPERA)[0], { ...defaultGameOptions(), comments: "subtitle", intro: false });
    const tl = compile(p);
    const caps = captionsFromScenes(tl, false);
    expect(caps.length).toBe(p.scenes.filter((s) => s.text.trim()).length);
    const first = caps[0];
    const i = p.scenes.findIndex((s) => s.text.trim());
    expect(first.start).toBeCloseTo(tl.scenes[i].start, 1);
  });
});

describe("pictures over the video", () => {
  it("come in with a scene, stay to another and fade", () => {
    const p = buildGameProject(parsePgnGames(OPERA)[0], defaultGameOptions());
    const tl = compile(p);
    const o = { ...newOverlay("a1", "hall.jpg", p.scenes[1].id, spotPlace("tr", 1.5, 1920, 1080)), to: p.scenes[3].id, delay: 0.5, fade: 0.4 };
    const start = tl.scenes[1].start + 0.5;
    const end = tl.scenes[3].start + tl.scenes[3].dur;
    expect(overlayState(o, p, tl, start - 0.01)).toBeNull();
    expect(overlayState(o, p, tl, start + 0.2)?.alpha).toBeCloseTo(0.5, 1);
    expect(overlayState(o, p, tl, (start + end) / 2)?.alpha).toBe(1);
    expect(overlayState(o, p, tl, end)).toBeNull();
    // A picture whose scene was deleted is dropped when the project is read back.
    const stored = normalizeProject({ ...p, overlays: [o, { ...o, id: "gone", from: "nope" }] });
    expect(stored.overlays?.map((x) => x.id)).toEqual([o.id]);
    const place = spotPlace("tr", 1.5, 1920, 1080);
    expect(place.x).toBeGreaterThan(0.8);
    expect(place.y).toBeLessThan(0.3);
  });
});

describe("voice timing", () => {
  it("sets each scene to the time between two taps", () => {
    const p = buildGameProject(parsePgnGames(OPERA)[1], { ...defaultGameOptions(), intro: false, result: false });
    const out = applyTaps(p, compile(p), [0, 2.5, 3.1, 7], 9);
    expect(out.scenes.map((s) => Number(s.duration.toFixed(2)))).toEqual([2.5, 0.6, 3.9, 2]);
    // Shorter than its moves need: squeezed.
    expect(out.scenes[1].squeeze).toBe(true);
  });
});
