// The viral kit from the analysis of nine viral chess clips: word-box captions, versus card, laser, portrait cut, reaction
// emoji, pinned headline, 4:5 feed format, the aura look and the four templates built from them.
import { beforeAll, describe, expect, it } from "vitest";

import { importAiScript, toAiScript } from "../../src/ui/studio/aiScript";
import { tightenEdit } from "../../src/ui/studio/editTools";
import { captionY } from "../../src/ui/studio/stage";
import { layout } from "../../src/ui/studio/compose";
import { FORMAT_SIZE, memeTemplate, normalizeProject, scene, storyTemplate, TEMPLATES, tutorialTemplate, versusTemplate, type StudioProject } from "../../src/ui/studio/model";
import { isKnightJump, knightPath } from "../../src/ui/studio/reel";
import { compile, frameAt, PORTRAIT_AT, PORTRAIT_T } from "../../src/ui/studio/timeline";
import { captionChunks, captionWords, chunkAt, versusSides } from "../../src/ui/studio/viral";
import { setLangNow } from "../../src/i18n";
import { EN } from "../../src/i18n/enAll";

beforeAll(() => setLangNow("de", EN));

const words = (chunks: ReturnType<typeof captionChunks>) => chunks.map((c) => c.map((w) => w.word).join(" "));

describe("word-box captions", () => {
  it("colours *gold* and ~coral~ key words and drops the markers", () => {
    expect(captionWords("Spiel *g6* und ~nie Sf6~")).toEqual([
      { word: "Spiel", tone: "plain" },
      { word: "g6", tone: "gold" },
      { word: "und", tone: "plain" },
      { word: "nie", tone: "coral" },
      { word: "Sf6", tone: "coral" },
    ]);
    // A full stop after a highlight stays on the highlighted word's box.
    expect(captionWords("ins *Zentrum*.").map((w) => w.word)).toEqual(["ins", "Zentrum."]);
  });

  it("cuts into even bites of at most n words, breaks at spoken pauses and never leaves one word alone", () => {
    expect(words(captionChunks("Next game, open with your knight."))).toEqual(["Next game,", "open with", "your knight."]);
    expect(words(captionChunks("one two three four"))).toEqual(["one two", "three four"]);
    expect(words(captionChunks("eins zwei, drei vier fünf"))).toEqual(["eins zwei,", "drei vier fünf"]);
    expect(words(captionChunks("a b c d e"))).toEqual(["a b c", "d e"]);
    // The studio shows bites of four: a five-word hook is 3 + 2, never 4 + a lonely word.
    expect(words(captionChunks("Most players *fall for this*", 4))).toEqual(["Most players fall", "for this"]);
    expect(words(captionChunks("Checkmate.", 4))).toEqual(["Checkmate."]);
  });

  it("walks through the chunks in order within the part, longer bites stay longer", () => {
    const chunks = captionChunks("Der Springer opfert sich, die Dame fällt sofort.");
    const seen = Array.from({ length: 40 }, (_, i) => chunkAt(chunks, (i / 40) * 3, 3));
    expect(seen[0]).toBe(0);
    expect(seen[seen.length - 1]).toBe(chunks.length - 1);
    expect(seen.every((v, i) => i === 0 || v >= seen[i - 1])).toBe(true);
    expect(chunkAt(chunks, 99, 3)).toBe(chunks.length - 1);
  });
});

describe("versus card", () => {
  it.each([
    ["Springer vs Dame", "Wer gewinnt?", { left: "Springer", right: "Dame", sub: "Wer gewinnt?" }],
    ["Ich gegen den Bot", "", { left: "Ich", right: "den Bot", sub: "" }],
    ["Carlsen VS. Hikaru", "Blitz", { left: "Carlsen", right: "Hikaru", sub: "Blitz" }],
    ["Weiß", "Schwarz", { left: "Weiß", right: "Schwarz", sub: "" }],
  ])("splits %s into two sides", (title, text, sides) => {
    expect(versusSides(title, text)).toEqual(sides);
  });

  it("stays the hook in front when the Edit tab tightens the clip", () => {
    const p = versusTemplate();
    const out = tightenEdit(p).project;
    expect(out.scenes[0].card).toBe("versus");
    expect(out.scenes[0].duration).toBeLessThanOrEqual(2);
    expect(out.scenes.filter((s) => s.card === "versus")).toHaveLength(1);
  });
});

describe("laser, portrait cut and reaction on the timeline", () => {
  const at = (p: StudioProject, i: number, after: number) => {
    const tl = compile(p);
    return { tl, f: frameAt(tl, p, tl.scenes[i].start + tl.scenes[i].fxAt + after)! };
  };

  it("aims the laser from the checking piece to the king, and from the mating piece to the mated king", () => {
    const p = versusTemplate();
    const check = p.scenes.findIndex((s) => s.moves === "6. Bxf7+");
    expect(at(p, check, 0.2).f.beam).toMatchObject({ from: "f7", to: "e8" });
    const story = storyTemplate();
    const qb8 = story.scenes.findIndex((s) => s.moves === "16. Qb8+");
    expect(at(story, qb8, 0.2).f.beam).toMatchObject({ from: "b8", to: "e8" });
  });

  it("falls back to the first danger arrow without a check, and draws nothing without a target", () => {
    const base = memeTemplate();
    const withArrow: StudioProject = { ...base, scenes: [scene({ moves: "1. e4", duration: 2, effects: ["beam"], arrows: [{ from: "d1", to: "h5", tone: "idea" }, { from: "f1", to: "b5", tone: "bad" }] })] };
    expect(at(withArrow, 0, 0.1).f.beam).toMatchObject({ from: "f1", to: "b5" });
    const plain: StudioProject = { ...base, scenes: [scene({ moves: "1. e4", duration: 2, effects: ["flare"] })] };
    expect(at(plain, 0, 0.1).f.beam).toBeNull();
  });

  it("gives the portrait cut and the reaction their time, so a short scene is lengthened instead of cutting them off", () => {
    const p: StudioProject = { ...memeTemplate(), scenes: [scene({ moves: "1. e4", duration: 0.6, effects: ["portrait"], react: "💀" })] };
    const { tl, f } = at(p, 0, 0.3);
    const c = tl.scenes[0];
    expect(c.dur - c.fxAt).toBeGreaterThanOrEqual(PORTRAIT_AT + PORTRAIT_T - 0.01);
    expect(f.react).toMatchObject({ emoji: "💀" });
    expect(f.react!.age).toBeCloseTo(0.3, 1);
    // Before the piece lands there is nothing to react to.
    expect(frameAt(tl, p, c.start + c.fxAt * 0.5)!.react).toBeNull();
  });
});

describe("project fields", () => {
  it("keeps the feed format, a short headline and a short reaction, and drops the rest", () => {
    const raw = { ...memeTemplate(), video: { ...memeTemplate().video, format: "4:5", headline: "x".repeat(200) }, scenes: [{ ...scene({ moves: "1. e4" }), react: "💀😱🤯😭🗿🔥👽😳🙈🙉" }] };
    const p = normalizeProject(raw);
    expect(p.video.format).toBe("4:5");
    expect(FORMAT_SIZE[p.video.format]).toEqual([1080, 1350]);
    expect(p.video.headline).toHaveLength(80);
    expect([...p.scenes[0].react]).toHaveLength(8);
    expect(normalizeProject({ ...raw, video: { ...raw.video, format: "5:4" } }).video.format).toBe("9:16");
  });

  it("keeps the caption, colour and lesson page options, repairs broken ones", () => {
    const base = memeTemplate();
    const p = normalizeProject({ ...base, video: { ...base.video, captionPos: "middle", keyColor: "cyan", saturation: 1.4, contrast: 9, lessonDark: true, lessonMoves: false } });
    expect(p.video).toMatchObject({ captionPos: "middle", keyColor: "cyan", saturation: 1.4, contrast: 1.4, lessonDark: true, lessonMoves: false, lessonChapters: true, lessonReadAlong: true });
    const broken = normalizeProject({ ...base, video: { ...base.video, captionPos: "left", keyColor: "#fff", saturation: "x" } });
    expect(broken.video).toMatchObject({ captionPos: "auto", keyColor: "gold", saturation: 1, contrast: 1 });
  });

  it("places word captions where asked, inside the apps' safe area in a phone video", () => {
    const tall = layout(1080, 1920);
    expect(captionY("auto", tall, 1920)).toBeUndefined();
    // Under the top bar of the strictest app (Reels, 220) and above the caption block of the strictest app (440).
    expect(captionY("top", tall, 1920)).toBe(330);
    expect(captionY("middle", tall, 1920)).toBe(815);
    expect(captionY("bottom", tall, 1920)).toBe(1300);
    // TikTok alone leaves more room at the bottom.
    expect(captionY("bottom", layout(1080, 1920, "tiktok"), 1920)).toBe(1340);
    expect(captionY("bottom", layout(1080, 1080), 1080)).toBe(930);
  });
});

describe("AI format", () => {
  const script = (extra: object, last: object = { effekte: ["laser", "nahaufnahme", "lichtleck", "matt"], reaktion: "💀" }) =>
    JSON.stringify({ videoart: "edit", pgn: "1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7#", szenen: [{ karte: "duell", titel: "Dame vs König", dauer: 1.3 }, { zugNr: "1-6" }, { zugNr: "7", ...last }], ...extra });

  it("reads headline, versus, the new effects, reaction, word boxes, aura and the feed format", () => {
    const r = importAiScript(script({ kopfzeile: "Die *frechste* Falle 💀", schnittstil: "aura", untertitelStil: "wortkaesten", format: "4:5" }));
    expect(r.errors).toEqual([]);
    const p = r.project!;
    expect(p.video.headline).toBe("Die *frechste* Falle 💀");
    expect(p.video.format).toBe("4:5");
    expect(p.style.reelLook).toBe("aura");
    expect(p.style.captionStyle).toBe("words");
    expect(p.scenes[0].card).toBe("versus");
    const last = p.scenes[p.scenes.length - 1];
    expect(last.effects).toEqual(expect.arrayContaining(["beam", "portrait", "flare", "mate"]));
    expect(last.react).toBe("💀");
  });

  it("reads the English words too", () => {
    const p = importAiScript(script({ headline: "Hook", cutStyle: "aura", subtitleStyle: "words", format: "feed" }, { effects: ["beam", "portrait", "flare"], reaction: "🤯" })).project!;
    expect([p.video.headline, p.video.format, p.style.reelLook, p.style.captionStyle]).toEqual(["Hook", "4:5", "aura", "words"]);
    expect(p.scenes[p.scenes.length - 1].effects).toEqual(expect.arrayContaining(["beam", "portrait", "flare"]));
    expect(p.scenes[p.scenes.length - 1].react).toBe("🤯");
  });

  it("writes every new field back so an AI can revise the video without losing it", () => {
    for (const make of [memeTemplate, versusTemplate, tutorialTemplate, storyTemplate]) {
      const p = make();
      const back = importAiScript(toAiScript(p)).project!;
      expect(back.video.headline).toBe(p.video.headline);
      expect(back.video.format).toBe(p.video.format);
      expect(back.style.captionStyle).toBe(p.style.captionStyle);
      if (p.style.view === "reel") expect(back.style.reelLook).toBe(p.style.reelLook);
      expect(back.scenes.map((s) => [s.card, s.react, [...s.effects].sort()])).toEqual(p.scenes.map((s) => [s.card, s.react, [...s.effects].sort()]));
    }
  });
});

describe("templates", () => {
  it("compile without broken moves and land in the length the viral clips had", () => {
    for (const { id, make } of TEMPLATES) {
      const p = make();
      const tl = compile(p);
      expect(tl.total, id).toBeGreaterThan(3);
      for (const c of tl.scenes) if (c.scene.moves) expect(c.steps.length, `${id}: ${c.scene.moves}`).toBeGreaterThan(0);
    }
    for (const make of [memeTemplate, versusTemplate, tutorialTemplate, storyTemplate]) expect(compile(make()).total).toBeLessThanOrEqual(35);
  });

  it("ends the story and the duel on a real mate", () => {
    for (const make of [versusTemplate, storyTemplate]) {
      const tl = compile(make());
      const mateScene = tl.scenes.find((c) => c.scene.effects.includes("mate"))!;
      expect(mateScene.mate).toBeTruthy();
    }
  });
});

describe("knight arrows", () => {
  it("are drawn as an L along the long leg, and only for knight jumps", () => {
    expect(isKnightJump([1, 0], [2, 2])).toBe(true);
    expect(isKnightJump([1, 0], [3, 2])).toBe(false);
    const [start, corner, tip] = knightPath([1, 0], [2, 2]);
    expect(corner).toEqual([1, 2]);
    expect(start[0]).toBeCloseTo(1);
    expect(start[1]).toBeGreaterThan(0);
    expect(tip[1]).toBeCloseTo(2);
    expect(tip[0]).toBeLessThan(2);
  });
});
