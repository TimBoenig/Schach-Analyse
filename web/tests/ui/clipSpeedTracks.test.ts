// A clip on a free track that runs at another speed: its length on the timeline, trimming and the sound follow the speed.
import { describe, expect, it } from "vitest";

import { clipEnd, clipLength, type TrackClip } from "../../src/ui/studio/tracks";
import { trimClip } from "../../src/ui/studio/trackOps";
import { volumeEnvelope } from "../../src/ui/studio/fx/clipFx";

const clip = (props?: Record<string, unknown>): TrackClip => ({ id: "c", track: "v1", position: 10, start: 0, end: 8, media: "m", props });

describe("clips with speed", () => {
  it("a clip at 2x lasts half as long on the timeline and ends earlier", () => {
    expect(clipLength(clip())).toBe(8);
    expect(clipLength(clip({ speed: 2 }))).toBe(4);
    expect(clipEnd(clip({ speed: 2 }))).toBe(14);
  });

  it("trimming the end by timeline seconds moves the out-point by source seconds", () => {
    const t = trimClip(clip({ speed: 2 }), "end", -1);
    expect(t.end).toBe(6);
    expect(clipLength(t)).toBe(3);
  });

  it("trimming the start keeps the picture glued to the timeline", () => {
    const t = trimClip(clip({ speed: 2 }), "start", 1);
    expect(t.position).toBe(11);
    expect(t.start).toBe(2);
  });

  it("an animated volume becomes an envelope with the keyed levels", () => {
    const env = volumeEnvelope({ volume: [{ t: 0, v: 0 }, { t: 2, v: 1 }] } as never, 0, 2, 0.5);
    expect(env[0][1]).toBeCloseTo(0);
    expect(env[env.length - 1][1]).toBeCloseTo(1);
  });
});
