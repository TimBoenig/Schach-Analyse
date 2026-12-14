// The fast lesson videos: the ready lessons are correct chess, the script has the hook first and resets the board where it
// must, the timing follows the voice, and the voice track lands each line on its scene.
import { Chess } from "chess.js";
import { beforeAll, describe, expect, it } from "vitest";

import { setLangNow } from "../../src/i18n";
import { EN } from "../../src/i18n/enAll";
import { LESSON_LIBRARY } from "../../src/ui/studio/lessonLibrary";
import {
  buildScript,
  estimateTiming,
  lessonProject,
  lessonPrompt,
  mainPositions,
  planFromAnswer,
  planFromTree,
  recordedTiming,
  speakingSheet,
  VOICE_PRE,
  VOICE_TAIL,
  type LessonPlan,
} from "../../src/ui/studio/quickLesson";
import { encodeWav, joinLines, trimSpeech } from "../../src/ui/studio/voiceTrack";
import { compile } from "../../src/ui/studio/timeline";
import { normalizeProject, START_FEN } from "../../src/ui/studio/model";
import { emptyTree, playMove } from "../../src/ui/studio/wizard";

beforeAll(() => setLangNow("de", EN));

/** Plays a beat's moves; fails the test on an illegal one. Returns the position after. */
function playAll(fen: string, moves: string, where: string): Chess {
  const chess = new Chess(fen);
  for (const tok of moves.split(/\s+/).filter(Boolean)) {
    let ok = true;
    try {
      chess.move(tok);
    } catch {
      ok = false;
    }
    expect(ok, `${where}: ${tok} in ${chess.fen()}`).toBe(true);
    // A move written with "#" must really mate, one with "+" must really check.
    if (tok.endsWith("#")) expect(chess.isCheckmate(), `${where}: ${tok} is mate`).toBe(true);
    else if (tok.endsWith("+")) expect(chess.inCheck(), `${where}: ${tok} is check`).toBe(true);
  }
  return chess;
}

describe("lesson library", () => {
  it.each(LESSON_LIBRARY.map((x) => [x.id, x] as const))("%s is correct chess in both languages", (_id, lesson) => {
    for (const l of ["de", "en"] as const) {
      const plan = lesson.plan(l);
      expect(plan.side).toBe(lesson.side);
      const { fens, errors } = mainPositions(plan);
      expect(errors).toEqual([]);
      plan.main.forEach((b, i) => {
        playAll(fens[i], b.moves, `${plan.id} main ${i}`);
        expect(b.say.split(/\s+/).length, `${plan.id} main ${i} is short enough to speak`).toBeLessThanOrEqual(24);
      });
      plan.variations.forEach((v, vi) => {
        let fen = fens[v.from];
        v.beats.forEach((b, k) => (fen = playAll(fen, b.moves, `${plan.id} variation ${vi} beat ${k}`).fen()));
      });
      // The quiz answers are legal where the quiz stands, and the right one is played next (main line or a variation from there).
      if (plan.quiz) {
        const q = plan.quiz;
        for (const o of q.options) playAll(fens[q.after], o, `${plan.id} quiz`);
        const right = new Chess(fens[q.after]).move(q.options[q.answer]).san;
        const next = [plan.main[q.after]?.moves.split(" ")[0], ...plan.variations.filter((v) => v.from === q.after).map((v) => v.beats[0].moves.split(" ")[0])].map((s) => (s ? new Chess(fens[q.after]).move(s).san : ""));
        expect(next, `${plan.id} quiz answer is shown`).toContain(right);
      }
      expect(plan.hookTitle.length).toBeLessThanOrEqual(44);
      expect(plan.takeaway.length).toBeLessThanOrEqual(90);
      // No emojis anywhere in Tim's videos.
      const all = JSON.stringify(plan);
      expect(/\p{Extended_Pictographic}/u.test(all)).toBe(false);
    }
  });

  it("has English texts that differ from the German ones", () => {
    const de = LESSON_LIBRARY[0].plan("de");
    const en = LESSON_LIBRARY[0].plan("en");
    expect(en.main[2].say).not.toBe(de.main[2].say);
    expect(en.hookSay).toMatch(/knight/i);
  });
});

describe("the script", () => {
  const plan = LESSON_LIBRARY.find((x) => x.id === "fried-liver")!.plan("de");

  it("opens on the payoff, resets to the start, plays the main line, asks the quiz, resets for the trap and ends on the question", () => {
    const { beats, errors } = buildScript(plan, { lang: "de", quiz: true, variations: true });
    expect(errors).toEqual([]);
    const kinds = beats.map((b) => b.kind);
    expect(kinds[0]).toBe("hook");
    expect(kinds[1]).toBe("intro");
    expect(kinds.at(-1)).toBe("takeaway");
    // Hook: the knight sacrifice on f7, from the trap position.
    expect(beats[0].jump).toBe(true);
    expect(beats[0].moves).toEqual(["Nxf7"]);
    expect(beats[1]).toMatchObject({ jump: true, fen: START_FEN });
    // The quiz comes right before Na5 and shows both answers as arrows.
    const qi = kinds.indexOf("quiz");
    expect(beats[qi].options).toEqual(["A) Sxd5", "B) Sa5"]);
    expect(beats[qi].arrows).toHaveLength(2);
    expect(beats[qi + 1].moves).toEqual(["Na5"]);
    // The trap starts with a jump back to the branch point.
    const vi = kinds.indexOf("variation");
    expect(beats[vi].jump).toBe(true);
    expect(beats[vi].fen).toBe(beats[qi].fen);
    expect(beats.at(-1)!.say).toContain(plan.question);
  });

  it("leaves out the quiz and the variations when asked", () => {
    const { beats } = buildScript(plan, { lang: "de", quiz: false, variations: false });
    expect(beats.some((b) => b.kind === "quiz" || b.kind === "variation")).toBe(false);
    expect(beats.filter((b) => b.kind === "main")).toHaveLength(plan.main.length);
  });

  it("a system lesson without a climax opens on its end position", () => {
    const london = LESSON_LIBRARY.find((x) => x.id === "london-system")!.plan("de");
    const { beats } = buildScript(london, { lang: "de", quiz: true, variations: true });
    expect(beats[0].moves).toEqual([]);
    expect(beats[0].fen).toBe(mainPositions(london).fens.at(-1));
  });
});

describe("timing", () => {
  const plan = LESSON_LIBRARY.find((x) => x.id === "legal-trap")!.plan("de");
  const { beats } = buildScript(plan, { lang: "de", quiz: true, variations: true });

  it("gives calm beats more time than brisk ones and spreads several moves over the sentence", () => {
    const b = beats.find((x) => x.moves.length === 2)!;
    const calm = estimateTiming(b, "calm");
    const brisk = estimateTiming(b, "brisk");
    expect(calm.dur).toBeGreaterThan(brisk.dur);
    expect(calm.moveAt[1] - calm.moveAt[0]).toBeGreaterThanOrEqual(1.5);
  });

  it("a recorded line sets the scene length, and the moves take off when they were tapped", () => {
    const b = beats.find((x) => x.moves.length === 1)!;
    const tm = recordedTiming(b, "normal", { start: 0.6, end: 3.6, taps: [1.4] });
    expect(tm.dur).toBeCloseTo(VOICE_PRE + 3 + VOICE_TAIL, 5);
    expect(tm.moveAt[0]).toBeCloseTo(1.4 - 0.6 + VOICE_PRE, 5);
  });

  it("reel looks use the edit board with the chosen camera; other looks keep the lesson board", () => {
    const base = { lang: "en" as const, pace: "normal" as const, subtitles: false, music: false, engage: [], question: plan.question, name: plan.name, side: plan.side };
    const neon = lessonProject(beats, { ...base, look: "neon", camera: "cuts" });
    expect([neon.style.view, neon.style.reelLook, neon.video.reelCamera]).toEqual(["reel", "neon", "cuts"]);
    const clean = lessonProject(beats, { ...base, look: "clean", camera: "cuts" });
    expect([clean.style.view, clean.video.reelCamera]).toEqual(["2d", "look"]);
  });

  it("builds a project whose scenes follow the recording exactly and whose moves take off at the tapped seconds", () => {
    const timing = beats.map((b) => recordedTiming(b, "normal", { start: 0.2, end: 0.2 + Math.max(2.5, b.say.split(" ").length / 2.6), taps: b.moves.map((_, k) => 0.9 + k * 1.2) }));
    const p = lessonProject(beats, { lang: "de", pace: "normal", look: "clean", subtitles: false, music: true, engage: ["like", "comment", "quiz", "follow"], timing, question: plan.question, name: plan.name, side: plan.side });
    const tl = compile(p);
    tl.scenes.forEach((c, i) => {
      // Never shorter than the line; longer only where the moves need it.
      expect(c.dur).toBeGreaterThanOrEqual(timing[i].dur - 0.01);
      if (c.steps.length) expect(c.steps[0].t0).toBeCloseTo(timing[i].moveAt[0], 2);
    });
    expect(p.video.subtitles).toBe("off");
    expect(p.video.perspective).toBe("white");
    // Engagement calls are placed and survive storage.
    expect(p.engage?.map((e) => e.kind)).toEqual(expect.arrayContaining(["quiz", "like", "comment"]));
    const back = normalizeProject(JSON.parse(JSON.stringify(p)));
    expect(back.engage).toEqual(p.engage);
    expect(back.scenes[2].moveTimes).toEqual(p.scenes[2].moveTimes);
    // The comment call sits on the last beat, where the question is spoken.
    const last = tl.scenes.at(-1)!;
    const comment = p.engage!.find((e) => e.kind === "comment")!;
    expect(comment.at).toBeGreaterThanOrEqual(last.start);
    for (const [a, b] of p.engage!.map((e, i, l) => [e, l[i + 1]] as const).filter(([, b]) => b)) expect(a.at + a.dur).toBeLessThanOrEqual(b!.at + 1e-6);
  });

  it("writes a speaking sheet with times", () => {
    const sheet = speakingSheet(beats, beats.map((b) => estimateTiming(b, "normal")));
    expect(sheet.split("\n")).toHaveLength(beats.length);
    expect(sheet.startsWith("1. [0:00]")).toBe(true);
  });
});

describe("plans from other sources", () => {
  it("turns played moves with a key move and a variation into a plan", () => {
    let tree = emptyTree();
    let cursor = { line: "main" as const, ply: 0 } as { line: number | "main"; ply: number };
    for (const [from, to] of [["e2", "e4"], ["e7", "e5"], ["g1", "f3"], ["b8", "c6"], ["f1", "c4"]]) ({ tree, cursor } = playMove(tree, cursor, { from, to })!);
    tree = { ...tree, keyPly: 4, variations: [{ from: 3, moves: ["d6"] }] };
    const plan = planFromTree(tree, "Italienisch", "white", "de");
    expect(plan.climax).toEqual({ main: plan.main.length - 1 });
    expect(plan.main.at(-1)!.moves).toBe("Bc4");
    expect(plan.variations[0].beats[0].moves).toBe("d6");
    const { beats, errors } = buildScript(plan, { lang: "de", quiz: false, variations: true });
    expect(errors).toEqual([]);
    expect(beats[0].moves).toEqual(["Bc4"]);
  });

  it("reads a lesson plan from an AI answer and reports wrong moves instead of showing them", () => {
    const answer = "Here you go:\n```json\n" + JSON.stringify({ name: "Test", side: "black", hookTitle: "Hook", hookSay: "Say", intro: "Intro", main: [{ moves: "e4 e5", say: "One" }, { moves: "Ke3", say: "Bad" }], variations: [], climax: { main: 0 }, takeaway: "T", question: "Q?" }) + "\n```";
    const { plan } = planFromAnswer(answer);
    expect(plan?.side).toBe("black");
    expect(plan?.climax).toEqual({ main: 0 });
    const { errors } = buildScript(plan as LessonPlan, { lang: "de", quiz: false, variations: true });
    expect(errors.join(" ")).toContain("Ke3");
    expect(planFromAnswer("no json here").plan).toBeNull();
  });

  it("the prompt names the topic, the language and the format", () => {
    const p = lessonPrompt("Italienisch", "en", "white");
    expect(p).toContain("Italienisch");
    expect(p).toContain("Englisch");
    expect(p).toContain("\"hookTitle\"");
  });
});

describe("voice track", () => {
  const rate = 8000;
  const tone = (secs: number, at: number, len: number) => {
    const s = new Float32Array(Math.round(secs * rate));
    for (let i = Math.round(at * rate); i < Math.round((at + len) * rate); i++) s[i] = 0.5 * Math.sin(i * 0.3);
    return s;
  };

  it("finds the speech inside a take and keeps a little air around it", () => {
    const tr = trimSpeech(tone(3, 0.8, 1.5), rate);
    expect(tr.start).toBeGreaterThan(0.6);
    expect(tr.start).toBeLessThan(0.8);
    expect(tr.end).toBeGreaterThan(2.3);
    expect(tr.end).toBeLessThan(2.45);
  });

  it("places each line at its offset, normalised, and writes a valid WAV", () => {
    const a = tone(2, 0.5, 1);
    const line = { samples: a, rate, trim: trimSpeech(a, rate) };
    const out = joinLines([line, null, line], [0.1, 1.5, 3], 5, rate);
    expect(out.length).toBe(5 * rate);
    const loud = (from: number, to: number) => Math.max(...Array.from(out.slice(Math.round(from * rate), Math.round(to * rate))).map(Math.abs));
    expect(loud(0.2, 1)).toBeGreaterThan(0.8);
    expect(loud(1.4, 2.9)).toBeLessThan(0.01);
    expect(loud(3.1, 3.9)).toBeGreaterThan(0.8);
    const wav = new DataView(encodeWav(out, rate));
    expect(String.fromCharCode(wav.getUint8(0), wav.getUint8(1), wav.getUint8(2), wav.getUint8(3))).toBe("RIFF");
    expect(wav.getUint32(24, true)).toBe(rate);
    expect(wav.byteLength).toBe(44 + out.length * 2);
  });
});
