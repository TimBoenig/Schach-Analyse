// Free tracks of the timeline (tracks.ts) survive saving and loading; broken entries are dropped.
import { describe, expect, it } from "vitest";

import { normalizeProject, reelTemplate } from "../../src/ui/studio/model";

describe("free tracks", () => {
  it("keeps tracks, clips, transitions, markers and lane states through normalizeProject", () => {
    const base = reelTemplate();
    const p = normalizeProject({
      ...base,
      tracks: [{ id: "v1", kind: "video", name: "Video 1", locked: true }, { id: "a1", kind: "audio", name: "Ton", muted: true }, { id: "v1", kind: "video", name: "doppelt" }],
      clips: [
        { id: "c1", track: "v1", position: 2, start: 1, end: 4, media: "m1", props: { alpha: [{ t: 0, v: 1 }] } },
        { id: "c2", track: "gone", position: 0, start: 0, end: 1, media: "m2" },
        { id: "c3", track: "a1", position: 0, start: 3, end: 1, media: "m3" },
      ],
      transitions: [{ id: "w1", track: "v1", position: 3, duration: 1, kind: "fade" }],
      markers: [{ id: "b", at: 5 }, { id: "a", at: 1, label: "Hook" }, { at: "x" }],
      lanes: { voice: { muted: true }, scenes: { locked: false } },
    });
    expect(p.tracks).toEqual([
      { id: "v1", kind: "video", name: "Video 1", locked: true },
      { id: "a1", kind: "audio", name: "Ton", muted: true },
    ]);
    expect(p.clips?.map((c) => c.id)).toEqual(["c1", "c3"]);
    expect(p.clips?.[0].props).toEqual({ alpha: [{ t: 0, v: 1 }] });
    // A clip whose out lies before its in still gets a playable length.
    expect(p.clips?.[1].end).toBeGreaterThan(p.clips![1].start);
    expect(p.transitions).toHaveLength(1);
    expect(p.markers?.map((m) => m.at)).toEqual([1, 5]);
    expect(p.lanes).toEqual({ voice: { muted: true } });
  });

  it("leaves old projects without track fields", () => {
    const p = normalizeProject(reelTemplate());
    expect(p.tracks).toBeUndefined();
    expect(p.clips).toBeUndefined();
  });
});
