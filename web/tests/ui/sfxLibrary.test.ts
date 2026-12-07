// Sound-effect library: a picked folder is sorted into categories from file and folder names, kept in the browser, and the
// studio (or the AI, with permission) places fitting effects on the video without touching the creator's own cues.
import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";

import { normalizeProject, reelTemplate, scene } from "../../src/ui/studio/model";
import { addSfxFiles, autoPlan, categorize, clearSfxLibrary, filterSfx, loadSfxLibrary, placeCues, readAiSfx, sfxPromptBlock, withAiSfx, withAutoCues, AI_SFX_KEY, type LibrarySfx } from "../../src/ui/studio/sfxLibrary";
import { compile } from "../../src/ui/studio/timeline";

// The tests run without a browser: a tiny localStorage is all the permission switch needs.
const store = new Map<string, string>();
Object.assign(globalThis, { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) } });

const fx = (id: string, tags: string[], over: Partial<LibrarySfx> = {}): LibrarySfx => ({ id, name: id, file: `${id}.wav`, size: 10, folder: "", dur: 1, tags, fav: false, added: 0, ...over });
const file = (name: string, rel = "") => Object.assign(new File([new Uint8Array(20)], name, { type: name.endsWith(".wav") ? "audio/wav" : "text/plain" }), rel ? { webkitRelativePath: rel } : {});
const decode = async () => ({ duration: 1.5 }) as AudioBuffer;

const project = () => {
  const p = reelTemplate();
  p.scenes = [scene({ moves: "e4 e5", effects: [] }), scene({ moves: "Qh5 Nc6 Bc4 Nf6 Qxf7#", effects: ["mate"] })];
  return normalizeProject(p) ?? p;
};

describe("categories", () => {
  it("read file name first, folder second, whole words and plurals only", () => {
    expect(categorize("Big_Whoosh-03.wav")).toEqual(["whoosh"]);
    expect(categorize("fx_017.wav", "Impacts")).toEqual(["impact"]);
    expect(categorize("Whooshes_hit.wav", "Clicks")).toEqual(expect.arrayContaining(["whoosh", "impact"]));
    expect(categorize("kickstart.wav")).toEqual([]);
    expect(categorize("hitsSmall.wav")).toEqual(["impact"]);
  });
  it("filter by search, category and favourite", () => {
    const list = [fx("a", ["whoosh"], { fav: true }), fx("b", ["impact"], { folder: "Cinematic" })];
    expect(filterSfx(list, { tag: "whoosh" }).map((s) => s.id)).toEqual(["a"]);
    expect(filterSfx(list, { q: "cinema" }).map((s) => s.id)).toEqual(["b"]);
    expect(filterSfx(list, { fav: true }).map((s) => s.id)).toEqual(["a"]);
  });
});

describe("folder upload", () => {
  it("keeps audio, skips duplicates and non-audio, reads the folder name, survives a reload of the list", async () => {
    await clearSfxLibrary();
    const res = await addSfxFiles([file("hit_01.wav", "Pack/Impacts/hit_01.wav"), file("hit_01.wav", "Pack/Impacts/hit_01.wav"), file("readme.txt", "Pack/readme.txt"), file("tick.wav", "Pack/tick.wav")], decode);
    expect(res.added.map((s) => [s.name, s.folder, s.tags])).toEqual([
      ["hit 01", "Pack/Impacts", ["impact"]],
      ["tick", "Pack", ["click"]],
    ]);
    expect(res.skipped).toEqual(["hit_01.wav"]);
    expect((await loadSfxLibrary()).length).toBe(2);
    const long = await addSfxFiles([file("loop.wav")], async () => ({ duration: 60 }) as AudioBuffer);
    expect(long.tooLong).toEqual(["loop.wav"]);
    await clearSfxLibrary();
    expect(await loadSfxLibrary()).toEqual([]);
  });
});

describe("placing effects", () => {
  it("whoosh into later scenes, rise + hit at the mate; library file when the category exists, built-in sound otherwise", () => {
    const tl = compile(project());
    const plan = autoPlan(tl);
    expect(plan.filter((s) => s.category === "whoosh").map((s) => s.scene)).toEqual([1]);
    expect(plan.some((s) => s.category === "impact" && s.scene === 1)).toBe(true);
    const cues = placeCues(tl, [fx("w1", ["whoosh"])], plan, { seed: 3 });
    expect(cues.every((c) => c.auto)).toBe(true);
    expect(cues.find((c) => c.file === "w1")?.at).toBeCloseTo(tl.scenes[1].start, 1);
    expect(cues.find((c) => c.kind === "boom")).toBeTruthy();
    expect(placeCues(tl, [], plan, { fallback: false })).toEqual([]);
    const rise = cues.find((c) => c.kind === "riser");
    const hit = cues.find((c) => c.kind === "boom");
    expect(rise && hit && rise.at < hit.at).toBe(true);
  });
  it("never repeats a file back to back while others exist, and favourites are picked", () => {
    const tl = compile(project());
    const plan = Array.from({ length: 6 }, () => ({ scene: 1, when: "start" as const, category: "pop" }));
    const spread = placeCues({ ...tl, total: 99 }, [fx("a", ["pop"]), fx("b", ["pop"])], plan.map((s, i) => ({ ...s, scene: 1, when: "end" as const, volume: 1 + i * 0 })), { seed: 5 });
    expect(spread.length).toBe(1); // same second and category merge into one effect
    expect(placeCues(tl, [fx("a", ["whoosh"], { fav: true }), fx("b", ["whoosh"])], [{ scene: 1, when: "start", category: "whoosh" }], { seed: 1 })[0].file).toMatch(/^[ab]$/);
  });
  it("a new automatic run replaces earlier automatic cues and keeps hand-placed ones", () => {
    const hand = { id: "h", at: 1, kind: "pop" as const, volume: 1 };
    const old = { id: "o", at: 2, kind: "boom" as const, volume: 1, auto: true };
    const fresh = { id: "n", at: 3, kind: "whoosh" as const, volume: 1, auto: true };
    expect(withAutoCues([old, hand], [fresh]).map((c) => c.id)).toEqual(["h", "n"]);
  });
  it("the auto flag survives saving and loading a project", () => {
    const p = project();
    p.sfx = [{ id: "o", at: 2, kind: "boom", volume: 1, auto: true }, { id: "h", at: 1, kind: "pop", volume: 1 }];
    const back = normalizeProject(JSON.parse(JSON.stringify(p)));
    expect(back?.sfx?.map((c) => [c.id, c.auto ?? false])).toEqual([["h", false], ["o", true]]);
  });
});

describe("the AI's part", () => {
  const lib = [fx("w", ["whoosh"]), fx("i", ["impact"])];
  it("tells the AI only the categories the library has", () => {
    expect(sfxPromptBlock([])).toBe("");
    const block = sfxPromptBlock(lib);
    expect(block).toContain("whoosh (1)");
    expect(block).not.toContain("riser");
  });
  it("reads its requests, dropping unknown categories and bad scenes", () => {
    const answer = JSON.stringify({ szenen: [], soundeffekte: [{ szene: 2, wann: "treffer", art: "impact", lautstaerke: 5 }, { szene: 0, wann: "start", art: "whoosh" }, { szene: 1, wann: "start", art: "riser" }, { szene: 1, wann: "ende", art: "whoosh" }] });
    expect(readAiSfx(answer, lib)).toEqual([
      { scene: 1, when: "hit", category: "impact", volume: 1.5 },
      { scene: 0, when: "end", category: "whoosh" },
    ]);
    expect(readAiSfx("not json", lib)).toEqual([]);
  });
  it("only adds effects to an imported video when the creator allowed it", async () => {
    await clearSfxLibrary();
    await addSfxFiles([file("whoosh_1.wav"), file("boom_1.wav")], decode);
    const p = project();
    localStorage.removeItem(AI_SFX_KEY);
    expect((await withAiSfx(p, "{}")).sfx).toBeUndefined();
    localStorage.setItem(AI_SFX_KEY, "1");
    const out = await withAiSfx(p, "{}");
    expect(out.sfx?.length).toBeGreaterThan(0);
    expect(out.sfx?.every((c) => c.auto)).toBe(true);
    await clearSfxLibrary();
    localStorage.removeItem(AI_SFX_KEY);
  });
});
