// Media library ("Projektdateien"): files are sorted into video, audio and picture, filtered and searched like an editor's
// project files, a part of a file is kept without copying it, library items go onto free tracks of the right kind, and the
// clips' pictures and sounds respect hidden and muted tracks. Waveforms keep the loudest sample of each slice.
import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";

import {
  addMediaFiles,
  addToTimeline,
  filterMedia,
  freeTrackFor,
  loadMediaLibrary,
  makePart,
  mediaKindOf,
  normalizeMedia,
  parseTimecode,
  rangeOf,
  removeMedia,
  savePart,
  sortMedia,
  timecode,
  type MediaItem,
} from "../../src/ui/studio/media/mediaLibrary";
import { clipSounds, fitRect, sourceSecond, visibleClips } from "../../src/ui/studio/media/mediaFrames";
import { computePeaks, normalizePeaks, peakRate, waveColumns, MAX_PEAKS } from "../../src/ui/studio/media/waveform";
import { reelTemplate } from "../../src/ui/studio/model";
import type { Track, TrackClip } from "../../src/ui/studio/tracks";

const item = (id: string, over: Partial<MediaItem> = {}): MediaItem => ({
  id,
  name: id,
  file: `${id}.mp4`,
  mime: "video/mp4",
  size: 100,
  kind: "video",
  duration: 10,
  width: 1080,
  height: 1920,
  hasAudio: true,
  folder: "",
  tags: [],
  fav: false,
  added: 0,
  lastUsed: 0,
  uses: 0,
  thumb: "",
  peaks: null,
  ...over,
});

let n = 0;
const nextId = (prefix: string) => `${prefix}${++n}`;

describe("kinds, names and stored records", () => {
  it("tells films, sounds and pictures apart by type or file name and refuses the rest", () => {
    expect(mediaKindOf("video/mp4", "a.mp4")).toBe("video");
    expect(mediaKindOf("", "clip.MOV")).toBe("video");
    expect(mediaKindOf("audio/mpeg", "x")).toBe("audio");
    expect(mediaKindOf("", "voice.m4a")).toBe("audio");
    expect(mediaKindOf("image/png", "a.png")).toBe("image");
    expect(mediaKindOf("image/svg+xml", "logo.svg")).toBeNull();
    expect(mediaKindOf("application/pdf", "doc.pdf")).toBeNull();
  });

  it("repairs a damaged record and keeps a part only with a valid range", () => {
    expect(normalizeMedia({ id: "x" })).toBeNull();
    const m = normalizeMedia({ id: "a", kind: "image", duration: 12, thumb: "javascript:alert(1)", tags: ["Intro", "intro", " B "], peaks: { data: [300, -4, 7], rate: 999 } })!;
    expect(m.duration).toBe(0);
    expect(m.thumb).toBe("");
    expect(m.tags).toEqual(["intro", "b"]);
    expect(m.peaks).toEqual({ data: [255, 0, 7], rate: 50 });
    const part = normalizeMedia({ id: "p", kind: "video", duration: 10, source: "a", start: 8, end: 30 })!;
    expect(part.source).toBe("a");
    expect([part.start, part.end]).toEqual([8, 10]);
    expect(normalizeMedia({ id: "q", kind: "video", duration: 10, source: "a", start: 5, end: 5 })!.source).toBeUndefined();
  });

  it("writes and reads timecodes with hundredths", () => {
    expect(timecode(65.4)).toBe("1:05.40");
    expect(parseTimecode("1:05.4")).toBeCloseTo(65.4);
    expect(parseTimecode("65,5")).toBeCloseTo(65.5);
    expect(parseTimecode("abc")).toBeNull();
  });
});

describe("filter, sort and parts", () => {
  const list = [
    item("intro", { tags: ["hook"], added: 3 }),
    item("music", { kind: "audio", file: "beat.mp3", added: 2, folder: "Sounds/Phonk" }),
    item("photo", { kind: "image", added: 1, fav: true }),
  ];

  it("filters by kind toggles, folder, favourites and searches name, file and tags", () => {
    expect(filterMedia(list, { kinds: ["audio", "image"] }).map((m) => m.id)).toEqual(["music", "photo"]);
    expect(filterMedia(list, { q: "HOOK" }).map((m) => m.id)).toEqual(["intro"]);
    expect(filterMedia(list, { q: "beat" }).map((m) => m.id)).toEqual(["music"]);
    expect(filterMedia(list, { folder: "Sounds" }).map((m) => m.id)).toEqual(["music"]);
    expect(filterMedia(list, { fav: true }).map((m) => m.id)).toEqual(["photo"]);
  });

  it("keeps a part as its own entry under its file, sharing the file's data", () => {
    const part = makePart(list[0], 2, 4.5, "", "p1", 99);
    expect(part.source).toBe("intro");
    expect(rangeOf(part)).toEqual([2, 4.5]);
    expect(part.name).toContain("0:02.00");
    // A part of a part still points at the real file.
    expect(makePart(part, 3, 4, "x", "p2").source).toBe("intro");
    const sorted = sortMedia([...list, part], "name");
    expect(sorted.map((m) => m.id)).toEqual(["intro", "p1", "music", "photo"]);
  });

  it("stores, lists and removes files with their parts", async () => {
    const files = [new File([new Uint8Array(10)], "a.mp4", { type: "video/mp4" }), new File([new Uint8Array(5)], "notes.txt", { type: "text/plain" }), new File([new Uint8Array(10)], "a.mp4", { type: "video/mp4" })];
    const probe = async () => ({ kind: "video" as const, duration: 8, width: 1920, height: 1080, hasAudio: false, thumb: "", peaks: null });
    const r = await addMediaFiles(
      files.map((file) => ({ file, folder: "Clips" })),
      probe,
      () => nextId("m"),
    );
    expect(r.added).toHaveLength(1);
    expect(r.skipped.map((s) => s.name)).toEqual(["notes.txt", "a.mp4"]);
    const [a] = r.added;
    expect(a.folder).toBe("Clips");
    await savePart(makePart(a, 1, 3, "cut", "part1"));
    expect((await loadMediaLibrary()).map((m) => m.id).sort()).toEqual([a.id, "part1"].sort());
    await removeMedia(a.id);
    expect(await loadMediaLibrary()).toEqual([]);
  });
});

describe("onto the timeline", () => {
  it("uses a free track of the right kind and makes a new one when all are busy", () => {
    let p = reelTemplate();
    const film = item("f");
    const r1 = addToTimeline(p, film, 0, nextId);
    p = r1.project;
    expect(p.tracks).toHaveLength(1);
    expect(r1.clip).toMatchObject({ position: 0, start: 0, end: 10, media: "f" });
    // Same spot again: the first video track is busy, a second one goes on top.
    const r2 = addToTimeline(p, film, 5, nextId);
    expect(r2.project.tracks![0].id).toBe(r2.clip.track);
    expect(r2.project.tracks).toHaveLength(2);
    // After the first clip ends, the first track is free again.
    expect(freeTrackFor(r2.project, "video", 10, 2)).toBe(p.tracks![0].id);
    // Sound goes on an audio track at the bottom; a picture lasts the default length.
    const r3 = addToTimeline(r2.project, item("s", { kind: "audio" }), 0, nextId);
    expect(r3.project.tracks!.at(-1)!.kind).toBe("audio");
    const r4 = addToTimeline(r3.project, item("i", { kind: "image", duration: 0 }), 0, nextId);
    expect(r4.clip.end - r4.clip.start).toBe(5);
  });

  it("draws the top track last, leaves out hidden tracks and mixes only unmuted sound", () => {
    const tracks: Track[] = [
      { id: "top", kind: "video", name: "V2" },
      { id: "low", kind: "video", name: "V1" },
      { id: "off", kind: "video", name: "V0", hidden: true, muted: true },
      { id: "snd", kind: "audio", name: "A1" },
    ];
    const clip = (id: string, track: string, media: string, position = 0): TrackClip => ({ id, track, position, start: 2, end: 6, media });
    const clips = [clip("a", "top", "f"), clip("b", "low", "f"), clip("c", "off", "f"), clip("d", "snd", "s", 1), clip("e", "low", "f", 20)];
    const kinds = new Map<string, MediaItem["kind"]>([
      ["f", "video"],
      ["s", "audio"],
    ]);
    expect(visibleClips({ tracks, clips }, kinds, 1).map((c) => c.id)).toEqual(["b", "a"]);
    expect(sourceSecond(clips[0], 1.5)).toBe(3.5);
    const items = new Map([
      ["f", item("f")],
      ["s", item("s", { kind: "audio" })],
    ]);
    const buf = {} as AudioBuffer;
    const sounds = clipSounds({ tracks, clips }, items, new Map([["f", buf], ["s", buf]]));
    expect(sounds.map((s) => s.t)).toEqual([0, 0, 1, 20]);
    expect(sounds.every((s) => s.offset === 2 && s.dur === 4)).toBe(true);
  });

  it("fits a picture inside the frame without stretching it", () => {
    expect(fitRect(1920, 1080, 1080, 1920)).toEqual({ x: 0, y: 656.25, w: 1080, h: 607.5 });
    expect(fitRect(1920, 1080, 1080, 1920, "fill").h).toBe(1920);
  });
});

describe("waveform", () => {
  it("keeps the loudest sample of each slice and never more than the cap", () => {
    const rate = 1000;
    const ch = new Float32Array(1000);
    ch[10] = 0.5;
    ch[990] = -1;
    const p = computePeaks([ch], rate);
    expect(p.rate).toBe(50);
    expect(p.data).toHaveLength(50);
    expect(p.data[0]).toBe(128);
    expect(p.data[49]).toBe(255);
    expect(peakRate(3600)).toBe(Math.floor(MAX_PEAKS / 3600));
    // Columns over the first half second: the loud start, then silence; quiet parts are lifted (square root).
    const cols = waveColumns(p, 0, 0.5, 5);
    expect(cols[0]).toBeCloseTo(Math.sqrt(128 / 255));
    expect(cols.slice(1)).toEqual([0, 0, 0, 0]);
    expect(normalizePeaks({ data: "x", rate: 1 })).toBeNull();
  });
});
