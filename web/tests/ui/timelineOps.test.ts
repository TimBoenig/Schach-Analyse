// Editing rules of the multi-track timeline (trackOps.ts), after the behaviour of desktop editing programs.
import { beforeAll, describe, expect, it } from "vitest";

import { normalizeProject, reelTemplate, scene, type StudioProject } from "../../src/ui/studio/model";
import { compile } from "../../src/ui/studio/timeline";
import {
  addTrack,
  copyItems,
  deleteItems,
  gapAt,
  moveItems,
  moveTrack,
  pasteItems,
  removeAllGaps,
  removeGap,
  removeTrack,
  sliceItems,
  snapEdge,
  snapMove,
  snapTargets,
  splitCaption,
  splitScene,
  stepMarker,
  toggleFlag,
  toggleMarker,
  trimClip,
  alignClips,
  linkClips,
} from "../../src/ui/studio/trackOps";
import type { TrackClip } from "../../src/ui/studio/tracks";
import { setLangNow } from "../../src/i18n";
import { EN } from "../../src/i18n/enAll";

beforeAll(() => setLangNow("de", EN));

const clip = (id: string, track: string, position: number, start: number, end: number): TrackClip => ({ id, track, position, start, end, media: "m" });

function withTracks(): StudioProject {
  const p = normalizeProject(reelTemplate());
  return {
    ...p,
    tracks: [
      { id: "v1", kind: "video", name: "Video 1" },
      { id: "v2", kind: "video", name: "Video 2" },
      { id: "a1", kind: "audio", name: "Audio 1" },
    ],
    clips: [clip("c1", "v1", 0, 0, 4), clip("c2", "v1", 6, 2, 5), clip("c3", "a1", 1, 0, 3)],
  };
}
const byId = (p: StudioProject, id: string) => p.clips!.find((c) => c.id === id)!;

describe("trim", () => {
  it("trims the left edge by moving position and in-point together, never before the file start", () => {
    const c = clip("x", "v1", 5, 1, 4);
    expect(trimClip(c, "start", 0.5)).toMatchObject({ position: 5.5, start: 1.5, end: 4 });
    expect(trimClip(c, "start", -3)).toMatchObject({ position: 4, start: 0 });
    // Never shorter than 0.1 s.
    expect(trimClip(c, "start", 10)).toMatchObject({ start: 3.9 });
  });
  it("stops the right edge at the file's end, a still picture can grow freely", () => {
    const c = clip("x", "v1", 0, 1, 4);
    expect(trimClip(c, "end", 5, 6).end).toBe(6);
    expect(trimClip(c, "end", 5, 0).end).toBe(9);
    expect(trimClip(c, "end", -10, 6).end).toBeCloseTo(1.1);
  });
});

describe("slice", () => {
  it("keeps both sides: two clips that play on without a jump", () => {
    const p = withTracks();
    const out = sliceItems(p, compile(p), [{ kind: "clip", id: "c1" }], 1.5, "both");
    const parts = out.clips!.filter((c) => c.track === "v1" && c.position < 5);
    expect(parts).toHaveLength(2);
    expect(parts[0]).toMatchObject({ id: "c1", position: 0, start: 0, end: 1.5 });
    expect(parts[1]).toMatchObject({ position: 1.5, start: 1.5, end: 4 });
    expect(parts[1].id).not.toBe("c1");
  });
  it("keep right with ripple pulls the rest of the track left by the removed part", () => {
    const p = withTracks();
    const out = sliceItems(p, compile(p), [{ kind: "clip", id: "c1" }], 1.5, "right", true);
    expect(byId(out, "c1")).toMatchObject({ position: 0, start: 1.5, end: 4 });
    expect(byId(out, "c2").position).toBe(4.5);
    // Other tracks stay where they are.
    expect(byId(out, "c3").position).toBe(1);
  });
  it("keep left with ripple closes the cut-off tail", () => {
    const p = withTracks();
    const out = sliceItems(p, compile(p), [{ kind: "clip", id: "c1" }], 1, "left", true);
    expect(byId(out, "c1")).toMatchObject({ end: 1 });
    expect(byId(out, "c2").position).toBe(3);
  });
  it("slices everything under the playhead when no selection is given, locked tracks excluded", () => {
    const p = toggleFlag(withTracks(), "a1", "locked");
    const out = sliceItems(p, compile(p), null, 2, "both");
    expect(out.clips!.filter((c) => c.track === "v1")).toHaveLength(3);
    expect(out.clips!.filter((c) => c.track === "a1")).toHaveLength(1);
  });
  it("shares a subtitle line's words out by time", () => {
    const parts = splitCaption({ id: "c", start: 0, end: 4, text: "eins zwei drei vier" }, 1);
    expect(parts?.map((c) => c.text)).toEqual(["eins", "zwei drei vier"]);
    expect(splitCaption({ id: "c", start: 0, end: 4, text: "x" }, 0.05)).toBeNull();
  });
});

describe("move, delete and gaps", () => {
  it("moves between tracks of the same kind and never before 0", () => {
    const p = withTracks();
    const out = moveItems(p, [{ kind: "clip", id: "c2" }, { kind: "clip", id: "c3" }], -10, 1);
    // c3 (position 1) limits the move: the selection keeps its spacing.
    expect(byId(out, "c3").position).toBe(0);
    expect(byId(out, "c2")).toMatchObject({ position: 5, track: "v2" });
    // An audio clip does not land on a missing or video track.
    expect(byId(out, "c3").track).toBe("a1");
  });
  it("does not touch clips on a locked track", () => {
    const p = toggleFlag(withTracks(), "v1", "locked");
    expect(moveItems(p, [{ kind: "clip", id: "c1" }], 2)).toBe(p);
    expect(deleteItems(p, compile(p), [{ kind: "clip", id: "c1" }])).toBe(p);
  });
  it("ripple delete closes the hole on that track only", () => {
    const p = withTracks();
    const out = deleteItems(p, compile(p), [{ kind: "clip", id: "c1" }], true);
    expect(out.clips!.map((c) => c.id)).toEqual(["c2", "c3"]);
    expect(byId(out, "c2").position).toBe(2);
    expect(byId(out, "c3").position).toBe(1);
  });
  it("finds and removes gaps", () => {
    const p = withTracks();
    expect(gapAt(p, "v1", 5)).toEqual([4, 6]);
    expect(gapAt(p, "v1", 1)).toBeNull();
    expect(byId(removeGap(p, "v1", 5), "c2").position).toBe(4);
    const spread = { ...p, clips: [clip("a", "v2", 2, 0, 1), clip("b", "v2", 5, 0, 1), clip("c", "v2", 5.5, 0, 2)] };
    const closed = removeAllGaps(spread, "v2");
    expect(closed.clips!.map((c) => c.position)).toEqual([0, 1, 1.5]);
  });
  it("aligns clips to the leftmost start", () => {
    const out = alignClips(withTracks(), ["c2", "c3"], "left");
    expect(byId(out, "c2").position).toBe(1);
  });
});

describe("snapping", () => {
  it("collects edges, playhead and markers and snaps within 12 px", () => {
    const p = toggleMarker(withTracks(), 10);
    const tl = compile(p);
    const targets = snapTargets(p, tl, { playhead: 7.25, ignore: [{ kind: "clip", id: "c2" }] });
    expect(targets).toEqual(expect.arrayContaining([0, 4, 7.25, 10, 1]));
    expect(targets).not.toContain(9);
    // 100 px per second: 12 px = 0.12 s.
    expect(snapMove(6, 9, -1.95, targets, 100)).toEqual({ dt: -2, hit: 4 });
    expect(snapMove(6, 9, -1.5, targets, 100).hit).toBeNull();
  });
  it("holds an edge on a target within the tolerance and lets it go beyond", () => {
    expect(snapEdge(4, 0.05, [4], 100)).toEqual({ dt: 0, hit: 4 });
    expect(snapEdge(4, 0.2, [4], 100).hit).toBeNull();
    // Moving away from a nearby target does not pull the edge back to it.
    expect(snapEdge(4.05, 0.02, [4], 100).hit).toBeNull();
    expect(snapEdge(3.9, 0.15, [4], 100)).toEqual({ dt: 0.1, hit: 4 });
  });
});

describe("clipboard, tracks and markers", () => {
  it("pastes copies with new ids at the playhead, onto another track", () => {
    const p = withTracks();
    const cb = copyItems(p, compile(p), [{ kind: "clip", id: "c2" }])!;
    const { project, refs } = pasteItems(p, cb, 10, "v2");
    const n = project.clips!.find((c) => c.id === refs[0].id)!;
    expect(n).toMatchObject({ track: "v2", position: 10, start: 2, end: 5 });
    expect(project.clips).toHaveLength(4);
  });
  it("adds video tracks above audio, reorders and removes tracks with their clips", () => {
    const p = withTracks();
    const { project, id } = addTrack(p, "video");
    expect(project.tracks![0].id).toBe(id);
    expect(project.tracks![0].name).toBe("Video 3");
    const audio = addTrack(p, "audio").project;
    expect(audio.tracks!.at(-1)!.kind).toBe("audio");
    expect(moveTrack(p, "v2", -1).tracks!.map((x) => x.id)).toEqual(["v2", "v1", "a1"]);
    const gone = removeTrack(p, "v1");
    expect(gone.clips!.map((c) => c.id)).toEqual(["c3"]);
  });
  it("toggles lane flags and markers", () => {
    let p = toggleFlag(withTracks(), "voice", "muted");
    expect(p.lanes).toEqual({ voice: { muted: true } });
    p = toggleFlag(p, "voice", "muted");
    expect(p.lanes).toEqual({});
    p = toggleMarker(toggleMarker(p, 3), 8);
    expect(stepMarker(p, 4, 1)).toBe(8);
    expect(stepMarker(p, 4, -1)).toBe(3);
    expect(toggleMarker(p, 3.02).markers!.map((m) => m.at)).toEqual([8]);
  });
});

describe("scene razor", () => {
  it("splits a scene's moves at the cut and keeps the total length", () => {
    const base = normalizeProject(reelTemplate());
    const p: StudioProject = { ...base, video: { ...base.video, speed: 1 }, scenes: [scene({ moves: "e4 e5 Nf3 Nc6", duration: 8, title: "Start", arrows: [{ from: "e2", to: "e4", tone: "accent" }] as never })] };
    const tl = compile(p);
    const c = tl.scenes[0];
    const mid = c.steps[1].t1 + 0.05;
    const out = splitScene(p, tl, 0, mid)!;
    expect(out.scenes).toHaveLength(2);
    expect(out.scenes[0].moves.split(" ")).toHaveLength(2);
    expect(out.scenes[1].moves.split(" ")).toHaveLength(2);
    expect(out.scenes[0].title).toBe("Start");
    expect(out.scenes[1].title).toBe("");
    expect(out.scenes[1].arrows).toHaveLength(1);
    expect(out.scenes[0].duration + out.scenes[1].duration).toBeCloseTo(c.dur, 2);
    const again = compile(out);
    expect(again.scenes.every((s) => !s.error)).toBe(true);
    expect(splitScene(p, tl, 0, 0.1)).toBeNull();
  });
});

describe("timeline keys", () => {
  const ev = (key: string, code: string, mods: Partial<{ ctrlKey: boolean; shiftKey: boolean; altKey: boolean; metaKey: boolean }> = {}) => ({ key, code, ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, ...mods });
  it("matches editing-program shortcuts on any keyboard layout", async () => {
    const { keyMatches } = await import("../../src/ui/studio/timelineActions");
    expect(keyMatches(ev("k", "KeyK", { ctrlKey: true }), "Ctrl+K")).toBe(true);
    expect(keyMatches(ev("K", "KeyK", { ctrlKey: true, shiftKey: true }), "Ctrl+K")).toBe(false);
    expect(keyMatches(ev("Delete", "Delete", { shiftKey: true }), "Shift+Delete")).toBe(true);
    expect(keyMatches(ev("Delete", "Delete"), "Shift+Delete")).toBe(false);
    // On a German layout Shift+, gives ";" – the key code still says comma.
    expect(keyMatches(ev(";", "Comma", { shiftKey: true }), "Shift+,")).toBe(true);
    expect(keyMatches(ev("ArrowLeft", "ArrowLeft", { altKey: true }), "Alt+Left")).toBe(true);
    expect(keyMatches(ev("+", "BracketRight"), "+")).toBe(true);
    // Ctrl+Z (undo) must not trigger the razor letters or anything else.
    expect(keyMatches(ev("c", "KeyC", { ctrlKey: true }), "C")).toBe(false);
  });
  it("offers every timeline action once, with a key for each", async () => {
    const { timelineActions, TIMELINE_KEYS } = await import("../../src/ui/studio/timelineActions");
    const noop = () => {};
    const api = new Proxy({}, { get: (_t, k) => (String(k).startsWith("is") || k === "hasSelection" || k === "canPaste" ? () => false : noop) });
    const list = timelineActions(api as never);
    expect(new Set(list.map((a) => a.id)).size).toBe(list.length);
    const keyless = list.filter((a) => !TIMELINE_KEYS[a.id]).map((a) => a.id);
    expect(keyless).toEqual(["rippleMode", "removeGap", "alignLeft", "alignRight", "addTrack", "addAudioTrack"]);
  });
});

describe("linked clips", () => {
  it("moves a linked partner in time on its own track, and unlinks the whole group", () => {
    const p = linkClips(withTracks(), ["c1", "c3"], true);
    expect(byId(p, "c1").link).toBe(byId(p, "c3").link);
    const moved = moveItems(p, [{ kind: "clip", id: "c1" }], 2, 1);
    expect(byId(moved, "c1")).toMatchObject({ position: 2, track: "v2" });
    expect(byId(moved, "c3")).toMatchObject({ position: 3, track: "a1" });
    expect(byId(moved, "c2").position).toBe(6);
    // The partner never goes before 0 either.
    expect(byId(moveItems(p, [{ kind: "clip", id: "c3" }], -5), "c1").position).toBe(0);
    const off = linkClips(p, ["c3"], false);
    expect(byId(off, "c1").link).toBeUndefined();
    expect(byId(moveItems(off, [{ kind: "clip", id: "c1" }], 2), "c3").position).toBe(1);
  });

  it("pastes linked clips linked to each other, not to the originals, and a split piece leaves the link", () => {
    const p = linkClips(withTracks(), ["c1", "c3"], true);
    const tl = compile(p);
    const cb = copyItems(p, tl, [{ kind: "clip", id: "c1" }, { kind: "clip", id: "c3" }])!;
    const out = pasteItems(p, cb, 20);
    const [a, b] = out.refs.map((r) => byId(out.project, r.id));
    expect(a.link).toBe(b.link);
    expect(a.link).not.toBe(byId(p, "c1").link);
    const cut = sliceItems(p, tl, [{ kind: "clip", id: "c1" }], 2, "both");
    expect(cut.clips!.filter((c) => c.link).map((c) => c.id).sort()).toEqual(["c1", "c3"]);
  });
});
