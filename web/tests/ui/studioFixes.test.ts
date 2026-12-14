// Fixes of 2026-12-05: pasted AI answers that were not recognised, the long Fischer game, the start-only headline and
// the switched-off subtitles.
import { beforeAll, describe, expect, it } from "vitest";

import { buildAiPrompt, extractJson, importAiScript, toAiScript } from "../../src/ui/studio/aiScript";
import { compile } from "../../src/ui/studio/timeline";
import { blankProject, headlineFade, headlineShown, normalizeProject } from "../../src/ui/studio/model";
import { setLangNow } from "../../src/i18n";
import { EN } from "../../src/i18n/enAll";

beforeAll(() => setLangNow("de", EN));

// Byrne - Fischer style game: 41 moves, 82 half-moves, ends with a mate.
const FISCHER =
  "1. Nf3 Nf6 2. c4 g6 3. Nc3 Bg7 4. d4 O-O 5. Bf4 d5 6. Qb3 dxc4 7. Qxc4 c6 8. e4 Nbd7 9. Rd1 Nb6 10. Qc5 Bg4 11. Bg5 Na4 12. Qa3 Nxc3 13. bxc3 Nxe4 14. Bxe7 Qb6 15. Bc4 Nxc3 16. Bc5 Rfe8+ 17. Kf1 Be6 18. Bxb6 Bxc4+ 19. Kg1 Ne2+ 20. Kf1 Nxd4+ 21. Kg1 Ne2+ 22. Kf1 Nc3+ 23. Kg1 axb6 24. Qb4 Ra4 25. Qxb6 Nxd1 26. h3 Rxa2 27. Kh2 Nxf2 28. Re1 Rxe1 29. Qd8+ Bf8 30. Nxe1 Bd5 31. Nf3 Ne4 32. Qb8 b5 33. h4 h5 34. Ne5 Kg7 35. Kg1 Bc5+ 36. Kf1 Ng3+ 37. Ke1 Bb4+ 38. Kd1 Bb3+ 39. Kc1 Ne2+ 40. Kb1 Nc3+ 41. Kc1 Rc2#";

const script = (moments: Record<string, number>, extra: Record<string, unknown> = {}) => ({
  videoType: "edit",
  title: "Fischer Game of the Century Full Edit",
  platform: "tiktok",
  perspective: "black",
  pgn: FISCHER,
  moments,
  hook: "He sacrificed his *queen* at 13",
  words: {},
  outro: "Analyze your games & playstyle for free — get personal tips",
  cutStyle: "neon",
  resultFirst: false,
  ...extra,
});

describe("reading a pasted AI answer", () => {
  const obj = { pgn: "1. e4 e5", moments: { start: 1, punch: 2, end: 2 }, hook: "Watch" };
  const json = JSON.stringify(obj, null, 2);

  it.each([
    ["a plain code block", "Here you go:\n```json\n" + json + "\n```\nHave fun!"],
    ["a first fence that holds only a snippet", "Use this:\n```\nnpm run x\n```\nand the script:\n```json\n" + json + "\n```"],
    ["prose with braces around the JSON", "Note {important}: see below.\n" + json + "\nThat is {all}."],
    ["a code block that was never closed", "```json\n" + json],
    ["a label copied from the chat window", "json\n" + json],
    ["comments and trailing commas", json.replace('"hook": "Watch"', '/* x */ "hook": "Watch", // first second').replace(/\n}$/, ",\n}")],
    ["curly quotes", json.replace(/"/g, "”").replace(/”(\w+)”:/g, '"$1":').replace(/: ”/g, ': "').replace(/”,/g, '",').replace(/”\n/g, '"\n')],
    ["a string wrapped over two lines", json.replace('"Watch"', '"Watch\nthis"')],
    ["keys without quotes and single quotes", "{ pgn: '1. e4 e5', moments: { start: 1, punch: 2, end: 2 }, hook: 'Watch' }"],
    ["non-breaking spaces", json.replace(/\n  /g, "\n  ")],
  ])("finds the script in %s", (_name, answer) => {
    const v = extractJson(answer) as typeof obj;
    expect(v.pgn).toBe("1. e4 e5");
    expect(v.moments.punch).toBe(2);
  });

  it("takes the script, not a smaller object that comes first", () => {
    const v = extractJson('Settings: {"a": 1}\n```json\n' + json + "\n```") as typeof obj;
    expect(v.pgn).toBe("1. e4 e5");
  });

  it("still says so when there is no JSON at all", () => {
    expect(() => extractJson("Sorry, I cannot do that.")).toThrow();
  });
});

describe("the long Fischer game", () => {
  it("reads all 82 half-moves: scenes can point at the very end", () => {
    const r = importAiScript(JSON.stringify({ videoart: "edit", perspektive: "schwarz", pgn: FISCHER, szenen: [{ zugNr: "80-82", dauer: 4 }, { zugNr: 81 }] }));
    expect(r.errors).toEqual([]);
    expect(r.stats?.moves).toBe(4);
    expect(r.warnings.join(" ")).not.toMatch(/ignoriere/);
  });

  it("shows the last 10 half-moves of a 'start 1' edit and says what fell away", () => {
    const r = importAiScript(JSON.stringify(script({ start: 1, bait: 34, mistake: 35, punch: 82, end: 82 })));
    expect(r.errors).toEqual([]);
    expect(r.stats?.moves).toBe(10);
    const note = r.warnings.find((w) => w.includes("73"));
    expect(note).toBeTruthy();
    expect(note).toContain("82");
    expect(note).toContain("72");
  });

  it("raises no cut-away note for a clip that fits", () => {
    const r = importAiScript(JSON.stringify(script({ start: 73, punch: 82, end: 82 })));
    expect(r.warnings.join(" ")).not.toMatch(/höchstens 10|at most 10/);
    expect(r.stats?.moves).toBe(10);
  });
});

describe("headline and subtitles", () => {
  it("is off by default and stays the whole video when no start-only time is set", () => {
    const p = blankProject();
    expect(p.video.headline).toBe("");
    expect(headlineShown(p, 0)).toBe(false);
    const on = { video: { ...p.video, headline: "Watch this" } };
    expect(headlineShown(on, 40)).toBe(true);
    expect(headlineFade(on, 40)).toBe(1);
  });

  it("shows a start-only headline for its seconds, fades out and then leaves", () => {
    const v = { ...blankProject().video, headline: "Watch this", headlineSecs: 2.5 };
    expect(headlineShown({ video: v }, 1)).toBe(true);
    expect(headlineFade({ video: v }, 1)).toBe(1);
    expect(headlineFade({ video: v }, 2.4)).toBeLessThan(0.5);
    expect(headlineShown({ video: v }, 2.6)).toBe(false);
  });

  it("an AI script can ask for both, and a saved project keeps them", () => {
    const r = importAiScript(JSON.stringify(script({ start: 73, punch: 82, end: 82 }, { headline: "He gave the *queen*", headlineSeconds: 2, subtitles: "off" })));
    expect(r.project?.video.headline).toContain("queen");
    expect(r.project?.video.headlineSecs).toBe(2);
    expect(r.project?.video.subtitles).toBe("off");
    const back = normalizeProject(JSON.parse(JSON.stringify(r.project)));
    expect([back.video.headlineSecs, back.video.subtitles]).toEqual([2, "off"]);
  });

  it("an answer without headline stays free of one", () => {
    const r = importAiScript(JSON.stringify(script({ start: 73, punch: 82, end: 82 })));
    expect(r.project?.video.headline).toBe("");
    // An edit keeps its few words on screen.
    expect(r.project?.video.subtitles).toBe("scenes");
  });

  it("a standard explainer has no subtitles unless the script asks for them, and the choice survives export", () => {
    const base = { videoart: "erklaerung", titel: "T", pgn: "1. e4 e5 2. Nf3", szenen: [{ zug: "e4", untertitel: "Center" }] };
    const off = importAiScript(JSON.stringify(base));
    expect(off.project?.video.subtitles).toBe("off");
    const on = importAiScript(JSON.stringify({ ...base, subtitles: "on" }));
    expect(on.project?.video.subtitles).toBe("scenes");
    expect(importAiScript(toAiScript(on.project!)).project?.video.subtitles).toBe("scenes");
  });
});

describe("voice-over timing", () => {
  const script = (extra: Record<string, unknown>) => ({ videoart: "erklaerung", titel: "T", pgn: "1. e4 e5 2. Nf3 Nc6", szenen: [{ zug: "e4 e5", dauer: 6, ...extra }] });

  it("pause delays the first move and abstand spaces the moves, and both survive export", () => {
    const plain = compile(importAiScript(JSON.stringify(script({}))).project!);
    const r = importAiScript(JSON.stringify(script({ pause: 2, abstand: 1.5 })));
    expect([r.project?.scenes[0].pause, r.project?.scenes[0].gap]).toEqual([2, 1.5]);
    const timed = compile(r.project!).scenes[0].steps;
    const base = plain.scenes[0].steps;
    expect(timed[0].t0 - base[0].t0).toBeCloseTo(2, 1);
    expect(timed[1].t0 - timed[0].t1).toBeGreaterThan(base[1].t0 - base[0].t1 + 1);
    const back = importAiScript(toAiScript(r.project!)).project!;
    expect([back.scenes[0].pause, back.scenes[0].gap]).toEqual([2, 1.5]);
  });

  it("the explainer prompt teaches the timing only when a voice-over is wanted", () => {
    const o = { type: "explain" as const, platform: "tiktok" as const, topic: "Fork", length: 30, notes: "" };
    expect(buildAiPrompt({ ...o, answers: { voice: true } })).toContain("STIMME UND TAKT");
    expect(buildAiPrompt({ ...o, answers: { voice: false } })).not.toContain("STIMME UND TAKT");
  });
});
