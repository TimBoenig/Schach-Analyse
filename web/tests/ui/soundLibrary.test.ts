// Sound library: many songs uploaded at once are listened to once and kept with
// their analysis; the studio picks the song that fits a video, shares songs out
// over a week without repeats, and library songs survive a project round trip.
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";

import type { BeatMap } from "../../src/ui/studio/beatDetect";
import { fitToSong } from "../../src/ui/studio/beatFit";
import { normalizeProject, reelTemplate, scene, START_FEN, type StudioProject } from "../../src/ui/studio/model";
import {
  addSoundFiles,
  allTags,
  assignSounds,
  autoPick,
  filterSounds,
  loadLibrary,
  markUsed,
  needOf,
  normalizeSound,
  parseTags,
  previewStart,
  rankSounds,
  removeSound,
  sortSounds,
  soundBuffer,
  soundName,
  updateSound,
  vibeOf,
  withSound,
  type LibrarySound,
  type SoundNeed,
} from "../../src/ui/studio/soundLibrary";
import { compile } from "../../src/ui/studio/timeline";

/** A made-up analysis: steady beat, quiet until `drop`, loud after. */
const map = (o: { bpm?: number; seconds?: number; drop?: number | null; quiet?: number } = {}): BeatMap => {
  const bpm = o.bpm ?? 120;
  const seconds = o.seconds ?? 40;
  const beats = Math.floor((seconds * bpm) / 60);
  const drop = o.drop === undefined ? 16 : o.drop;
  return {
    bpm,
    first: 0,
    bar: 0,
    energy: Array.from({ length: beats }, (_, i) => (drop === null ? 0.6 : i < drop ? (o.quiet ?? 0.2) : 0.95)),
    drops: drop === null ? [] : [drop],
    duration: seconds,
    confidence: 0.9,
  };
};

let n = 0;
const sound = (over: Partial<LibrarySound> & { map?: BeatMap } = {}): LibrarySound => ({
  id: `s${++n}`,
  name: `Song ${n}`,
  file: `song${n}.mp3`,
  folder: "",
  size: 1000 + n,
  tags: [],
  fav: false,
  added: n,
  lastUsed: 0,
  uses: 0,
  map: map(),
  ...over,
});

const NOW = 1_800_000_000_000;

/** A trap edit: build-up, a sacrifice with hit-stop, mate. */
const edit = (): StudioProject => ({
  ...reelTemplate(),
  startFen: START_FEN,
  scenes: [
    scene({ moves: "1. e4 e5 2. Nf3 d6 3. Bc4 Bg4 4. Nc3 g6", duration: 2.5 }),
    scene({ moves: "5. Nxe5", duration: 1.2, badge: "brilliant", effects: ["hitstop"] }),
    scene({ moves: "5... Bxd1 6. Bxf7+ Ke7 7. Nd5#", duration: 2, effects: ["mate"] }),
  ],
});

describe("picking a song for a video", () => {
  const hype: SoundNeed = { total: 12, movePeriod: 0.5, hype: 0.85 };
  const calm: SoundNeed = { total: 12, movePeriod: 1, hype: 0.25 };

  it("reads an explosive edit as needing a hard-hitting song", () => {
    const p = edit();
    const need = needOf(p, compile(p));
    expect(need.hype).toBeGreaterThanOrEqual(0.85);
    expect(need.total).toBeGreaterThan(3);
    expect(need.movePeriod).toBeGreaterThan(0);
  });

  it("prefers a long-enough song with a drop for a hype edit and a flat one for a calm video", () => {
    const short = sound({ name: "short", map: map({ bpm: 140, seconds: 8, drop: 4 }) });
    const banger = sound({ name: "banger", map: map({ bpm: 140, seconds: 40, drop: 16, quiet: 0.1 }) });
    const flat = sound({ name: "flat", map: map({ bpm: 80, seconds: 60, drop: null }) });
    expect(rankSounds([short, flat, banger], hype, NOW)[0].name).toBe("banger");
    expect(rankSounds([short, banger, flat], calm, NOW)[0].name).toBe("flat");
    // A song shorter than the video comes last for both.
    expect(rankSounds([short, banger, flat], hype, NOW).at(-1)?.name).toBe("short");
    expect(vibeOf(banger.map)).toBe("hype");
    expect(vibeOf(flat.map)).toBe("calm");
  });

  it("lets favourites win close calls and rests songs used in the last two days", () => {
    const a = sound({ name: "a" });
    const b = sound({ name: "b", fav: true });
    expect(rankSounds([a, b], hype, NOW)[0].name).toBe("b");
    const used = { ...b, lastUsed: NOW - 3_600_000 };
    expect(rankSounds([a, used], hype, NOW)[0].name).toBe("a");
  });

  it("shuffles only among good fits and never hands back the current song", () => {
    const list = [sound(), sound(), sound(), sound({ map: map({ seconds: 5 }) })];
    const cur = autoPick(list, hype, { now: NOW })!;
    for (let i = 0; i < 20; i++) {
      const s = autoPick(list, hype, { shuffle: true, current: cur.id, rand: () => i / 20, now: NOW })!;
      expect(s.id).not.toBe(cur.id);
    }
    // Songs another video of the batch has are skipped while others are left.
    expect(autoPick(list, hype, { avoid: new Set(list.slice(0, 3).map((s) => s.id)), now: NOW })?.id).toBe(list[3].id);
    expect(autoPick([], hype)).toBeNull();
  });

  it("gives every video of a week its own song, the best pairs first, and reuses only when the library runs short", () => {
    const banger = sound({ name: "banger", map: map({ bpm: 140, drop: 16, quiet: 0.1 }) });
    const flat = sound({ name: "flat", map: map({ bpm: 80, seconds: 60, drop: null }) });
    const ids = assignSounds([calm, hype], [banger, flat], NOW);
    expect(ids).toEqual([flat.id, banger.id]);
    const many = assignSounds([hype, hype, hype], [banger, flat], NOW);
    expect(new Set(many.slice(0, 2)).size).toBe(2);
    expect(many[2]).not.toBeNull();
    expect(assignSounds([hype], [], NOW)).toEqual([null]);
  });

  it("previews from a bar before the drop, else from the loudest bar", () => {
    expect(previewStart(map({ bpm: 120, drop: 16 }))).toBeCloseTo(6, 6);
    const loudLate = { ...map({ drop: null }), energy: Array.from({ length: 80 }, (_, i) => (i >= 40 && i < 44 ? 1 : 0.3)) };
    expect(previewStart(loudLate)).toBeCloseTo(20, 6);
  });

  it("cuts an edit onto a library song and keeps the song through a save", () => {
    const s = sound({ map: map({ bpm: 120, seconds: 60, drop: 40 }) });
    const r = fitToSong(withSound(edit(), s), s.map);
    expect(r.onDrop).toBe(true);
    const back = normalizeProject(JSON.parse(JSON.stringify(r.project)));
    expect(back.video).toMatchObject({ music: "file", soundId: s.id, musicName: s.name, beatSync: true });
    expect(back.video.musicStart).toBeCloseTo(r.project.video.musicStart, 6);
  });
});

describe("browsing the library", () => {
  it("cleans names and tags, filters and keeps favourites on top", () => {
    expect(soundName("my_sound  final.MP3")).toBe("my sound final");
    expect(parseTags("Phonk, drop,#phonk ; Slow  Mo")).toEqual(["phonk", "drop", "slow mo"]);
    const list = [sound({ name: "Alpha", tags: ["phonk"] }), sound({ name: "Beta", tags: ["phonk", "slow"], fav: true }), sound({ name: "Gamma", map: map({ bpm: 90 }) })];
    expect(filterSounds(list, { tag: "slow" }).map((s) => s.name)).toEqual(["Beta"]);
    expect(filterSounds(list, { q: "gam" }).map((s) => s.name)).toEqual(["Gamma"]);
    expect(filterSounds(list, { q: "phonk" }).length).toBe(2);
    expect(filterSounds(list, { fav: true }).map((s) => s.name)).toEqual(["Beta"]);
    expect(sortSounds(list, "name").map((s) => s.name)).toEqual(["Beta", "Alpha", "Gamma"]);
    expect(sortSounds(list, "tempo")[1].name).toBe("Alpha");
    expect(allTags(list)).toEqual(["phonk", "slow"]);
  });

  it("drops damaged records and repairs odd fields", () => {
    expect(normalizeSound({ id: "x", map: { bpm: "fast" } })).toBeNull();
    expect(normalizeSound(null)).toBeNull();
    const s = normalizeSound({ id: "x", name: 7, tags: ["A", "a", 3], fav: "yes", uses: -2, map: map() });
    expect(s).toMatchObject({ id: "x", name: "Sound", tags: ["a"], fav: false, uses: 0 });
  });
});

describe("stored library", () => {
  /** A fake decoder: every file "plays" as a click track whose tempo is its size in bytes. */
  const fakeDecode = async (data: ArrayBuffer) => {
    const bpm = data.byteLength;
    if (bpm < 60) throw new Error("not audio");
    const rate = 8000;
    const pcm = new Float32Array(rate * 20);
    for (let t = 0; t < 20; t += 60 / bpm) {
      const s0 = Math.round(t * rate);
      for (let k = 0; k < 400 && s0 + k < pcm.length; k++) pcm[s0 + k] += Math.sin(k / 3) * Math.exp(-k / 80);
    }
    return { numberOfChannels: 1, sampleRate: rate, length: pcm.length, duration: 20, getChannelData: () => pcm } as unknown as AudioBuffer;
  };
  const file = (name: string, bytes: number) => new File([new Uint8Array(bytes)], name, { type: "audio/mpeg" });

  beforeEach(async () => {
    for (const s of await loadLibrary()) await removeSound(s.id);
  });

  it("adds many songs at once, listens to each once, skips doubles and keeps going past a broken file", async () => {
    const progress: number[] = [];
    const r = await addSoundFiles([file("a.mp3", 120), file("b.mp3", 100), file("broken.mp3", 10), file("a.mp3", 120)], fakeDecode, (done) => progress.push(done));
    expect(r.added.map((s) => s.name)).toEqual(["a", "b"]);
    expect(r.skipped).toEqual(["a.mp3"]);
    expect(r.failed).toEqual(["broken.mp3"]);
    expect(progress.at(-1)).toBe(4);
    const lib = await loadLibrary();
    expect(lib).toHaveLength(2);
    const a = lib.find((s) => s.name === "a")!;
    expect(Math.abs(a.map.bpm - 120)).toBeLessThan(1);
    // Uploading the same file again later is skipped too.
    const again = await addSoundFiles([file("a.mp3", 120)], fakeDecode);
    expect(again.skipped).toEqual(["a.mp3"]);
  });

  it("renames, tags, counts uses, hands back the file and deletes it", async () => {
    const [s] = (await addSoundFiles([file("x.mp3", 128)], fakeDecode)).added;
    await updateSound({ ...s, name: "Main sound", tags: ["drop"], fav: true });
    await markUsed([s.id], NOW);
    const [back] = await loadLibrary();
    expect(back).toMatchObject({ name: "Main sound", tags: ["drop"], fav: true, uses: 1, lastUsed: NOW });
    expect(back.map).toEqual(s.map);
    const buf = await soundBuffer(s.id, fakeDecode);
    expect(buf?.sampleRate).toBe(8000);
    await removeSound(s.id);
    expect(await loadLibrary()).toEqual([]);
    expect(await soundBuffer(s.id, fakeDecode)).toBeNull();
  });
});
