// Promotion videos for the site, the site call, and the AI editor's new powers (timing, voice offset, engagement calls).
import { beforeAll, describe, expect, it } from "vitest";

import { BRAND_DOMAIN } from "../../src/brand";
import { setLangNow } from "../../src/i18n";
import { EN } from "../../src/i18n/enAll";
import { applyEditAnswer, buildEditPrompt, editDocument } from "../../src/ui/studio/aiEdit";
import { autoEngage, engageText, newEngage } from "../../src/ui/studio/engage";
import { normalizeProject, scene, START_FEN, type StudioProject } from "../../src/ui/studio/model";
import { chatLines, evalCurve } from "../../src/ui/studio/offboard";
import { isOffBoard } from "../../src/ui/studio/model";
import { cardSounds, splitCues } from "../../src/ui/studio/sfx";
import { promoBeats, promoScript, promoSpeech, withVoiceLines } from "../../src/ui/studio/promoVoice";
import { promoSeries, seriesPool, seriesPosts, SERIES_THEMES } from "../../src/ui/studio/promoSeries";
import { promoHooks, promoMovesLegal, promoProject, PROMO_IDS } from "../../src/ui/studio/promo";
import { compile } from "../../src/ui/studio/timeline";
import { LESSON_LIBRARY } from "../../src/ui/studio/lessonLibrary";
import { buildScript, lessonProject } from "../../src/ui/studio/quickLesson";

beforeAll(() => setLangNow("en", EN));

const EMOJI = /\p{Extended_Pictographic}/u;

describe("promo videos", () => {
  it.each(PROMO_IDS)("%s: legal moves, short, ends on the site, no emojis, short titles, address in the post", (id) => {
    expect(promoMovesLegal(id)).toBe(true);
    const p = promoProject(id, "en");
    const tl = compile(p);
    expect(tl.scenes.every((c) => !c.error)).toBe(true);
    expect(tl.total).toBeGreaterThan(8);
    expect(tl.total).toBeLessThan(24);
    expect(p.video.headline).toBe("");
    expect(p.scenes[p.scenes.length - 1].card).toBe("outro");
    expect(p.engage?.some((e) => e.kind === "site")).toBe(true);
    expect(p.post).toContain(BRAND_DOMAIN);
    const words = p.scenes.flatMap((s) => [s.title, s.text, s.stamp]).join(" ") + (p.post ?? "");
    expect(EMOJI.test(words)).toBe(false);
    for (const s of p.scenes) expect(s.title.replace(/[*~]/g, "").split(/\s+/).filter(Boolean).length).toBeLessThanOrEqual(6);
  });

  it("takes the creator's own hook", () => {
    const p = promoProject("locked", "en", "Tired of *paywalls*?");
    expect(p.scenes[0].title).toBe("Tired of *paywalls*?");
    expect(p.post?.startsWith("Tired of paywalls?")).toBe(true);
  });
});

describe("site call", () => {
  it("types the site's address and has an English default line; the automatic plan can place it", () => {
    const p = promoProject("reasons", "en");
    const site = p.engage!.find((e) => e.kind === "site")!;
    expect(engageText(site, "en")).toBe("Free, no sign-up needed");
    expect(site.options).toEqual(["high"]);
    expect(engageText(newEngage("site", 1), "en")).toBe("Analyse your games for free");
    const plan = autoEngage(compile(p), { kinds: ["site"] });
    expect(plan.map((e) => e.kind)).toEqual(["site"]);
  });

  it("goes over the scene before the takeaway in a lesson video, clear of the comment question", () => {
    const plan = LESSON_LIBRARY[0].plan("en");
    const { beats } = buildScript(plan, { lang: "en", quiz: true, variations: true });
    const p = lessonProject(beats, { lang: "en", pace: "normal", look: "clean", subtitles: false, music: false, engage: ["comment", "site"], question: plan.question, name: plan.name, side: plan.side });
    const tl = compile(p);
    const site = p.engage!.find((e) => e.kind === "site")!;
    const comment = p.engage!.find((e) => e.kind === "comment")!;
    const before = tl.scenes[tl.scenes.length - 2];
    expect(site.at).toBeGreaterThanOrEqual(before.start);
    expect(site.at + site.dur).toBeLessThanOrEqual(comment.at);
  });
});

describe("AI editor: timing, voice and calls", () => {
  const voiced = (): StudioProject =>
    normalizeProject({
      id: "p1",
      name: "v",
      startFen: START_FEN,
      scenes: [scene({ moves: "1. e4 e5", duration: 3, speech: "Pawn to e4, and e5.", voiceCut: { from: 0, to: 2.4, at: 0.15, words: [["Pawn", 0.15], ["e4", 0.9], ["e5", 1.9]] } }), scene({ moves: "2. Nf3", duration: 2 })],
      engage: [{ id: "e1", kind: "like", at: 1, dur: 2.6, text: "", options: [] }],
    });

  it("shows the AI how each scene plays, its voice words and the calls", () => {
    const doc = editDocument(voiced()) as { scenes: Record<string, unknown>[]; calls: Record<string, unknown>[] };
    expect(doc.scenes[0].voice).toBe("0.15-2.55s: Pawn@0.15 e4@0.9 e5@1.9");
    expect(doc.scenes[0].movesTakeOffAt).toHaveLength(2);
    expect(doc.calls).toEqual([{ n: 1, kind: "like", at: 1, dur: 2.6 }]);
    expect(buildEditPrompt(voiced(), "sync the moves")).toContain("moveTimes");
  });

  it("applies move times, pauses, a voice offset and changes to the calls", () => {
    const answer = JSON.stringify({
      summary: ["synced"],
      ops: [
        { op: "scene", n: 1, set: { moveTimes: [0.8, 1.8], voiceAt: 0.4 } },
        { op: "scene", n: 2, set: { pause: 0.5, gap: 0.3 } },
        { op: "engage", add: { kind: "site", at: 4, text: "Free analysis" } },
        { op: "engage", n: 1, set: { at: 1.5 } },
        { op: "engage", add: { kind: "banner", at: 2 } },
      ],
    });
    const r = applyEditAnswer(voiced(), answer);
    if ("error" in r) throw new Error(r.error);
    expect(r.project.scenes[0].moveTimes).toEqual([0.8, 1.8]);
    expect(r.project.scenes[0].voiceCut).toMatchObject({ from: 0, to: 2.4, at: 0.4 });
    expect(r.project.scenes[1]).toMatchObject({ pause: 0.5, gap: 0.3 });
    expect(r.project.engage?.map((e) => [e.kind, e.at])).toEqual([
      ["like", 1.5],
      ["site", 4],
    ]);
    // The unknown call kind is reported, not applied.
    expect(r.problems).toEqual(["#5 engage"]);
    const tl = compile(r.project);
    expect(tl.scenes[0].steps[0].t0).toBeCloseTo(0.8, 2);
    // The voice moved later inside its scene, so the scene grew with it.
    expect(tl.scenes[0].dur).toBeGreaterThanOrEqual(0.4 + 2.4);
  });

  it("removes a call by its number and can clear them", () => {
    const r = applyEditAnswer(voiced(), '{"ops": [{"op": "engage", "add": {"kind": "save", "at": 3}}, {"op": "engage", "remove": 1}]}');
    if ("error" in r) throw new Error(r.error);
    expect(r.project.engage?.map((e) => e.kind)).toEqual(["save"]);
    const cleared = applyEditAnswer(voiced(), '{"ops": [{"op": "engage", "clear": true}]}');
    if ("error" in cleared) throw new Error(cleared.error);
    expect(cleared.project.engage ?? []).toEqual([]);
  });
});

describe("off-board hooks", () => {
  it.each(PROMO_IDS)("%s: opens within two seconds on a hook card without the chessboard, and every hook variant is short and emoji-free", (id) => {
    const p = promoProject(id, "en");
    const tl = compile(p);
    expect(p.scenes[0].card).not.toBe("none");
    expect(tl.scenes[0].dur).toBeLessThanOrEqual(3.6);
    if (id !== "challenge") expect(isOffBoard(p.scenes[0].card) || p.scenes[0].card === "versus").toBe(true);
    const hooks = promoHooks(id, "en");
    expect(hooks.length).toBeGreaterThanOrEqual(3);
    for (const h of hooks) {
      expect(EMOJI.test(h)).toBe(false);
      expect(h.replace(/[*~]/g, "").split(/\s+/).length).toBeLessThanOrEqual(6);
      expect(promoProject(id, "en", h).scenes[0].title).toBe(h);
    }
  });

  it("opens the friends promo as a duel card when the hook names two sides, otherwise as a claim", () => {
    expect(promoProject("friends", "en", "You *vs* your friends").scenes[0].card).toBe("versus");
    expect(promoProject("friends", "en", "Who is the best?").scenes[0].card).toBe("stat");
  });

  it("keeps a chat's bubbles in order, yours marked with > and alternating when nothing is marked", () => {
    expect(chatLines(["> Why?", "Same mistake.", "", "> Show me."])).toEqual([
      { mine: true, text: "Why?" },
      { mine: false, text: "Same mistake." },
      { mine: true, text: "Show me." },
    ]);
    expect(chatLines(["a", "b", "c"]).map((m) => m.mine)).toEqual([true, false, true]);
  });

  it("draws an evaluation curve that stays level, edges ahead and then falls at the drop, inside the picture", () => {
    const c = evalCurve(0.68);
    const at = (x: number) => c.reduce((best, p) => (Math.abs(p[0] - x) < Math.abs(best[0] - x) ? p : best))[1];
    expect(at(0.6)).toBeGreaterThan(0.5);
    expect(at(0.98)).toBeLessThan(0.3);
    expect(c.every(([x, y]) => x >= 0 && x <= 1 && y > 0 && y < 1)).toBe(true);
  });

  it("survives a project round trip: the new cards and their lines are kept", () => {
    const p = promoProject("repeat", "en");
    const back = normalizeProject(JSON.parse(JSON.stringify(p)));
    expect(back?.scenes[0].card).toBe("chat");
    expect(back?.scenes[0].options).toHaveLength(3);
  });
});

describe("promo series", () => {
  it("makes every video different: no template twice in a row, every file name and hook once, looks rotating", () => {
    const items = promoSeries(36, ["en"]);
    expect(items).toHaveLength(36);
    expect(new Set(items.map((i) => i.file)).size).toBe(36);
    expect(new Set(items.map((i) => `${i.id}|${i.hook}`)).size).toBe(36);
    for (let i = 1; i < items.length; i++) expect(items[i].id).not.toBe(items[i - 1].id);
    expect(new Set(items.slice(0, 4).map((i) => i.look.theme)).size).toBe(SERIES_THEMES.length);
    expect(items[0].project.style.theme).toBe(items[0].look.theme);
    expect(items[0].project.video.musicStyle).toBe(items[0].look.musicStyle);
    for (const it of items) {
      const tl = compile(it.project);
      expect(tl.scenes.every((c) => !c.error)).toBe(true);
      expect(tl.total).toBeLessThan(24);
      expect(it.project.scenes[0].title).toBe(it.hook);
    }
  });

  it("never offers more videos than the pool holds, doubles it for two languages and writes one post per file", () => {
    expect(promoSeries(500, ["en"])).toHaveLength(seriesPool(["en"]).length);
    expect(seriesPool(["en", "de"])).toHaveLength(seriesPool(["en"]).length * 2);
    const items = promoSeries(4, ["en", "de"]);
    const sheet = seriesPosts(items);
    for (const it of items) expect(sheet).toContain(it.file);
    expect(sheet.split("==========")).toHaveLength(4);
    expect(sheet).toContain(BRAND_DOMAIN);
  });
});

describe("sound effects", () => {
  it("gives every off-board card its own sounds inside its length, one per beat of its picture", () => {
    expect(cardSounds("chat", ["> a", "b", "> c"]).map((x) => x.kind)).toEqual(["pop", "notify", "pop"]);
    expect(cardSounds("list", ["a", "b", "c"]).map((x) => x.kind)).toEqual(["ding", "ding", "success"]);
    expect(cardSounds("graph", []).map((x) => x.kind)).toEqual(["riser", "error"]);
    expect(cardSounds("ticker", ["a", "b", "c", "d"])).toHaveLength(4);
    expect(cardSounds("search", ["x"], "why do I lose").filter((x) => x.kind === "click")).toHaveLength(13);
    expect(cardSounds("none", [])).toEqual([]);
    for (const id of PROMO_IDS) {
      const p = promoProject(id, "en");
      const tl = compile(p);
      p.scenes.forEach((s, i) => {
        const c = tl.scenes[i];
        for (const cs of cardSounds(s.card, s.options, s.title)) expect(cs.t).toBeLessThan(c.dur);
      });
      expect(tl.sounds.length).toBeGreaterThan(0);
    }
  });

  it("puts the creator's cues on the timeline, own files apart, and drops cues past the end and broken ones on load", () => {
    const p = promoProject("ticker", "en");
    const cues = [
      { id: "a", at: 1, kind: "pop" as const, volume: 0.5 },
      { id: "b", at: 2, kind: "file" as const, file: "f1", name: "hit.mp3", volume: 1 },
      { id: "c", at: 999, kind: "pop" as const, volume: 1 },
    ];
    const tl = compile({ ...p, sfx: cues });
    expect(tl.sounds.some((x) => x.t === 1 && x.kind === "pop" && x.vol === 0.5)).toBe(true);
    expect(tl.fileSfx).toEqual([{ t: 2, file: "f1", vol: 1 }]);
    expect(tl.sounds.every((x, i, all) => i === 0 || all[i - 1].t <= x.t)).toBe(true);
    expect(splitCues(cues).synth).toHaveLength(2);
    const back = normalizeProject(JSON.parse(JSON.stringify({ ...p, sfx: [...cues, { id: "d", at: 1, kind: "bogus", volume: 1 }, { id: "e", at: 1, kind: "file", volume: 1 }] })));
    expect(back?.sfx?.map((c) => c.id)).toEqual(["a", "b", "c"]);
  });
});

describe("voice under a promo", () => {
  it("has something to say over every scene, says the address as words and gives the voice app one block per scene", () => {
    for (const id of PROMO_IDS) {
      const p = promoProject(id, "en");
      const said = promoSpeech(p, "en");
      expect(said.every((x) => x.trim().length > 0)).toBe(true);
      expect(said.join(" ")).not.toContain(BRAND_DOMAIN);
      expect(promoScript(p, "en").split("\n\n")).toHaveLength(p.scenes.length);
      // Writing the script must not change the video's pace: only a voice file does.
      expect(p.scenes.every((s) => s.speech === "")).toBe(true);
    }
    const closing = promoSpeech(promoProject("coach", "en"), "en");
    expect(closing[closing.length - 1]).toContain("endgameking dot com");
    expect(promoSpeech(promoProject("coach", "en"), "en")[0]).toBe("Why did I lose? You missed the fork. Show me.");
    expect(promoSpeech(promoProject("import", "en"), "en")[0]).toContain("Enter your username.");
  });

  it("lays a voice file onto the scenes: a piece per scene, no scene shorter than its piece, a voice track as long as the video", () => {
    const p = promoProject("repeat", "en");
    const n = p.scenes.length;
    const rate = 8000;
    // A fake file: scene k speaks for 2 s, one second apart.
    const lines = p.scenes.map((_s, k) => ({ span: { start: k * 3, end: k * 3 + 2 }, moveAt: [], words: [["x", k * 3 + 0.5] as [string, number]] }));
    const r = withVoiceLines(p, lines, { samples: new Float32Array(rate * 3 * n).fill(0.2), rate }, promoSpeech(p, "en"));
    expect(r.project.scenes.every((s) => s.voiceCut)).toBe(true);
    expect(r.project.video.voice).toBe(true);
    const tl = compile(r.project);
    tl.scenes.forEach((c) => expect(c.dur).toBeGreaterThanOrEqual(2));
    expect(r.track.length).toBeGreaterThanOrEqual(Math.floor(tl.total * r.rate));
    expect(r.track.reduce((m, x) => Math.max(m, x), 0)).toBeGreaterThan(0.05);
    expect(r.project.scenes.every((s) => s.speech === "")).toBe(true);
    expect(promoBeats(p, promoSpeech(p, "en")).map((b) => b.say)).toEqual(promoSpeech(p, "en"));
  });

  it("puts the voice script of every video into the series' text file", () => {
    const items = promoSeries(3, ["en"]);
    const sheet = seriesPosts(items);
    for (const it of items) expect(sheet).toContain(promoScript(it.project, it.lang).split("\n\n")[0]);
    expect(sheet).toContain("Voice script");
  });
});
