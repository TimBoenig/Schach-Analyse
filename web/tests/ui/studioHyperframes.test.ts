// The HyperFrames round (Dec 2026): scene transitions, colour looks, the video check, quick commands, the AI editor
// and review, and the new text layers.
import { beforeAll, describe, expect, it } from "vitest";

import { applyEditAnswer, extractJson, parseReview, sheetTimes } from "../../src/ui/studio/aiEdit";
import { commandIdeas, runCommand } from "../../src/ui/studio/commands";
import { grainOffset } from "../../src/ui/studio/looks";
import { blankProject, normalizeProject, reelTemplate, scene, START_FEN, type StudioProject } from "../../src/ui/studio/model";
import { counterParts } from "../../src/ui/studio/overlays";
import { compile } from "../../src/ui/studio/timeline";
import { autoTransitions, TRANSITION_DUR, transitionAt, transitionOf, windowOf, withTransition } from "../../src/ui/studio/transitions";
import { applyAllFixes, applyFix, checkVideo, readSeconds } from "../../src/ui/studio/videoCheck";
import { setLangNow } from "../../src/i18n";
import { EN } from "../../src/i18n/enAll";

beforeAll(() => setLangNow("de", EN));

/** Four plain scenes from the starting position: e4, e5, Nf3, Nc6. */
const fourMoves = (): StudioProject => ({
  ...blankProject(),
  startFen: START_FEN,
  scenes: [scene({ moves: "1. e4", duration: 2 }), scene({ moves: "1... e5", duration: 2 }), scene({ moves: "2. Nf3", duration: 2 }), scene({ moves: "2... Nc6", duration: 2 })],
});

describe("scene transitions", () => {
  it("keeps the hard cut as default and only stores real transitions", () => {
    const p = fourMoves();
    expect(p.scenes.map(transitionOf)).toEqual(["cut", "cut", "cut", "cut"]);
    const s = withTransition(p.scenes[1], "flash");
    expect(s.transition).toBe("flash");
    expect("transition" in withTransition(s, "cut")).toBe(false);
    // Saved and loaded again, a cut is not written and an unknown kind is dropped.
    const back = normalizeProject(JSON.parse(JSON.stringify({ ...p, scenes: [p.scenes[0], s, { ...p.scenes[2], transition: "spin" }, p.scenes[3]] })));
    expect(back.scenes.map(transitionOf)).toEqual(["cut", "flash", "cut", "cut"]);
  });

  it("plays each transition around its seam, the dip wholly before it, and never past half a short scene", () => {
    expect(windowOf("dip", 4, 10)).toEqual([4 - TRANSITION_DUR.dip, 4]);
    const [a, b] = windowOf("zoom", 4, 10);
    expect(a).toBeLessThan(4);
    expect(b).toBeGreaterThan(4);
    expect(b - a).toBeCloseTo(TRANSITION_DUR.zoom);
    const p = fourMoves();
    p.scenes[2] = withTransition(p.scenes[2], "zoom");
    const tl = compile(p);
    const seam = tl.scenes[2].start;
    expect(transitionAt(tl, seam - 0.5)).toBeNull();
    const at = transitionAt(tl, seam);
    expect(at).toMatchObject({ kind: "zoom", index: 2, p: 0 });
    expect(transitionAt(tl, seam - 0.05)!.p).toBeLessThan(0);
    expect(transitionAt(tl, seam + 0.05)!.p).toBeGreaterThan(0);
    // The first scene never has a transition into it.
    expect(transitionAt(tl, 0.01)).toBeNull();
  });

  it("picks transitions by content and keeps move to move a hard cut", () => {
    const p = fourMoves();
    p.scenes[0] = { ...p.scenes[0], card: "intro" };
    p.scenes[2] = { ...p.scenes[2], badge: "blunder" };
    p.scenes[3] = { ...p.scenes[3], card: "outro" };
    const auto = autoTransitions(p);
    expect(auto.map(transitionOf)).toEqual(["cut", "zoom", "glitch", "flood"]);
    // A whoosh sits on a moving seam.
    const q = { ...p, scenes: p.scenes.map((s, i) => (i === 2 ? withTransition(s, "whip") : s)) };
    const seam = compile(q).scenes[2].start;
    expect(compile(q).sounds.some((x) => x.kind === "whoosh" && Math.abs(x.t - seam) < 0.1)).toBe(true);
  });
});

describe("colour looks", () => {
  it("moves the grain on whole film frames, the same at every export", () => {
    expect(grainOffset(1)).toEqual(grainOffset(1 + 0.01));
    expect(grainOffset(1)).not.toEqual(grainOffset(1 + 1 / 24));
    const p = normalizeProject(JSON.parse(JSON.stringify({ ...fourMoves(), video: { ...fourMoves().video, look: "film", grain: 3, vignette: -1 } })));
    expect(p.video).toMatchObject({ look: "film", grain: 1, vignette: 0 });
    expect(normalizeProject(JSON.parse(JSON.stringify({ ...fourMoves(), video: { ...fourMoves().video, look: "sepia" } }))).video.look).toBe("none");
  });
});

describe("video check", () => {
  it("finds Tim's rule breaks and fixes them in one go", () => {
    const p = fourMoves();
    p.video = { ...p.video, headline: "Watch this", music: "none", voice: false, sound: false };
    p.scenes[1] = { ...p.scenes[1], title: "Big trap \u{1F525}" };
    p.scenes = [...p.scenes, scene({ moves: "3. Bb5", duration: 12 })];
    const issues = checkVideo(p);
    const ids = issues.map((x) => x.id);
    expect(ids).toEqual(expect.arrayContaining(["emoji", "headline", "silent"]));
    // Must-fix comes first.
    expect(issues[0].level).toBe("fix");
    const fixed = applyAllFixes(p);
    expect(fixed.video.headline).toBe("");
    expect(fixed.scenes[1].title).toBe("Big trap");
    expect(fixed.video.music).not.toBe("none");
    const left = checkVideo(fixed).map((x) => x.id);
    expect(left).not.toContain("emoji");
    expect(left).not.toContain("headline");
    expect(left).not.toContain("silent");
  });

  it("gives a subtitle the time a first-time viewer needs to read it", () => {
    const p = fourMoves();
    const text = "The knight jumps to f3 and attacks the pawn on e5 right away";
    p.scenes[2] = { ...p.scenes[2], text, duration: 1 };
    const issue = checkVideo(p).find((x) => x.id === "unread-2");
    expect(issue?.fix).toBe("lengthen-read");
    const fixed = applyFix(p, issue!);
    const c = compile(fixed).scenes[2];
    expect(c.dur + 0.05).toBeGreaterThanOrEqual(readSeconds(text.split(" ").length));
    expect(checkVideo(fixed).some((x) => x.id === "unread-2")).toBe(false);
  });

  it("holds a short to how the apps play it: 9:16, something in the first 1.5 s, sound", () => {
    const p = fourMoves();
    p.video = { ...p.video, platform: "tiktok", format: "1:1", music: "none", voice: false, sound: false };
    p.scenes = [scene({ duration: 2.5 }), ...p.scenes];
    const ids = checkVideo(p).map((x) => x.id);
    // Short and silent: the feed rule applies at any length, the 15 s floor only to long videos.
    expect(compile(p).total).toBeLessThan(15);
    expect(ids).toEqual(expect.arrayContaining(["portrait", "hook-late", "silent"]));
    expect(ids).not.toContain("first-frame");
    const fixed = applyAllFixes(p);
    expect(fixed.video.format).toBe("9:16");
    // A hook line in the first scene is enough.
    const hooked = { ...fixed, scenes: fixed.scenes.map((s, i) => (i === 0 ? { ...s, title: "One move wins" } : s)) };
    expect(checkVideo(hooked).map((x) => x.id)).not.toContain("hook-late");
    // A long YouTube video keeps its own format and the 15 s floor.
    expect(checkVideo({ ...p, video: { ...p.video, platform: "youtube", format: "16:9" } }).map((x) => x.id)).not.toEqual(expect.arrayContaining(["portrait"]));
  });

  it("reports an illegal move and an edit that runs too long", () => {
    const p = fourMoves();
    p.scenes[1] = { ...p.scenes[1], moves: "1... Ke2" };
    expect(checkVideo(p).find((x) => x.level === "fix")?.id).toBe("illegal-1");
    const edit = { ...reelTemplate(), scenes: Array.from({ length: 12 }, (_, i) => scene({ duration: 2.6, title: i === 0 ? "Trap" : "" })) };
    const issue = checkVideo(edit).find((x) => x.id === "edit-long");
    expect(issue?.fix).toBe("tighten");
    expect(compile(applyFix(edit, issue!)).total).toBeLessThan(compile(edit).total);
  });
});

describe("quick commands", () => {
  it("does several wishes in one sentence, in German and English", () => {
    const p = fourMoves();
    const de = runCommand("schneller, Filmlook und keine Emojis", p);
    expect(de).not.toBeNull();
    expect(de!.project.video.speed).toBeGreaterThan(p.video.speed);
    expect(de!.project.video.look).toBe("film");
    expect(de!.changes).toHaveLength(3);
    const en = runCommand("black and white, film grain", p);
    expect(en!.project.video).toMatchObject({ look: "mono" });
    expect(en!.project.video.grain).toBeGreaterThan(0);
    expect(runCommand("teal und orange", p)!.project.video.look).toBe("teal");
    expect(runCommand("Musik leiser", p)!.project.video.musicVolume).toBeLessThan(p.video.musicVolume);
    expect(runCommand("Übergänge mit Glitch", p)!.project.scenes.map(transitionOf)).toEqual(["cut", "glitch", "glitch", "glitch"]);
    expect(runCommand("no transitions", { ...p, scenes: autoTransitions(p) })!.project.scenes.every((s) => transitionOf(s) === "cut")).toBe(true);
  });

  it("hands anything it does not fully understand to the AI", () => {
    const p = fourMoves();
    expect(runCommand("mach den Hook neugieriger", p)).toBeNull();
    // Half known is not done half: the whole wish goes to the AI.
    expect(runCommand("schneller und mach den Hook neugieriger", p)).toBeNull();
    expect(runCommand("   ", p)).toBeNull();
  });

  it("understands every suggestion chip in both languages", () => {
    const p = fourMoves();
    for (const lang of ["de", "en"] as const) {
      setLangNow(lang, EN);
      for (const idea of commandIdeas()) expect(runCommand(idea, p), `${lang}: ${idea}`).not.toBeNull();
    }
    setLangNow("de", EN);
  });

  it("brings an edit to the asked length", () => {
    const p = fourMoves();
    const before = compile(p).total;
    const r = runCommand("auf 11 Sekunden", p)!;
    expect(Math.abs(compile(r.project).total - 11)).toBeLessThan(1);
    expect(compile(runCommand("6s", p)!.project).total).toBeLessThan(before);
  });
});

describe("AI editor", () => {
  it("reads JSON in a code block or loose in the text", () => {
    expect(extractJson('Here:\n```json\n{"ops": []}\n```')).toEqual({ ops: [] });
    expect(extractJson('sure {"a": 1} done')).toEqual({ a: 1 });
    expect(extractJson("no json [1,2]")).toBeNull();
  });

  it("applies only the asked operations and keeps the rest", () => {
    const p = { ...fourMoves(), captions: [{ id: "c1", text: "Hi", start: 0, end: 1 }] } as StudioProject;
    const answer = JSON.stringify({
      ops: [
        { op: "scene", n: 2, set: { title: "Black answers", arrows: ["g1-f3 good"], bogus: 1 } },
        { op: "insert", after: 4, scene: { moves: "3. Bb5", title: "The Spanish" } },
        { op: "remove", n: 99 },
        { op: "video", set: { look: "warm", headline: "Nope", secret: true } },
        { op: "post", text: "Learn the Spanish in 10 seconds" },
      ],
      summary: ["Titel geändert"],
    });
    const r = applyEditAnswer(p, answer);
    if ("error" in r) throw new Error(r.error);
    expect(r.applied).toBe(4);
    expect(r.problems).toEqual(["#3 remove"]);
    expect(r.project.id).toBe(p.id);
    expect(r.project.scenes).toHaveLength(5);
    expect(r.project.scenes[1]).toMatchObject({ title: "Black answers", moves: "1... e5" });
    expect(r.project.scenes[1].arrows).toEqual([expect.objectContaining({ from: "g1", to: "f3", tone: "good" })]);
    expect(r.project.scenes[4].title).toBe("The Spanish");
    expect(r.project.scenes[4].id).toBeTruthy();
    expect(r.project.video.look).toBe("warm");
    expect(r.project.post).toBe("Learn the Spanish in 10 seconds");
    expect(r.project.captions).toEqual(p.captions);
    expect(r.summary).toEqual(["Titel geändert"]);
  });

  it("names a move the AI made illegal and refuses an answer without operations", () => {
    const p = fourMoves();
    const r = applyEditAnswer(p, '{"ops": [{"op": "scene", "n": 3, "set": {"moves": "2. Nf6"}}]}');
    if ("error" in r) throw new Error(r.error);
    expect(r.problems.some((x) => x.startsWith("scene 3"))).toBe(true);
    expect(applyEditAnswer(p, "I made it better!")).toEqual({ error: "no-json" });
    expect(applyEditAnswer(p, '{"summary": []}')).toEqual({ error: "no-ops" });
  });
});

describe("AI review", () => {
  it("takes two frames from longer scenes and spreads long videos evenly", () => {
    const tl = compile(fourMoves());
    const times = sheetTimes(tl);
    expect(times.map((x) => x.scene)).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
    const few = sheetTimes(tl, 4);
    expect(few).toHaveLength(4);
    expect(few[0]).toEqual(times[0]);
    expect(few[3]).toEqual(times[times.length - 1]);
  });

  it("reads the review notes defensively", () => {
    const notes = parseReview('```json\n{"notes": [{"level": "P0", "scene": 2, "at": 3.4, "problem": "Text too small", "change": "Bigger text"}, {"level": "X", "problem": "Hook weak", "wish": "Make the hook a question"}, {"problem": ""}]}\n```');
    expect(notes).toEqual([
      { level: "P0", scene: 1, at: 3.4, problem: "Text too small", change: "Bigger text", wish: "Bigger text" },
      { level: "P2", scene: null, at: null, problem: "Hook weak", change: "", wish: "Make the hook a question" },
    ]);
    expect(parseReview("looks great")).toBeNull();
  });
});

describe("new text layers", () => {
  it("counts up to the number in the text and keeps the words around it", () => {
    expect(counterParts("+350 Elo")).toEqual({ before: "+", target: 350, decimals: 0, after: " Elo" });
    expect(counterParts("Accuracy 92,5 %")).toEqual({ before: "Accuracy ", target: 92.5, decimals: 1, after: " %" });
    expect(counterParts("no number")).toEqual({ before: "no number", target: 0, decimals: 0, after: "" });
  });
});
