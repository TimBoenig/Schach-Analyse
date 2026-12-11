// A film's sound as a clip of its own: detaching silences the film and lays the same stretch on an audio track, the mix
// follows the mute flag, levelling uses the stored peaks, and a sound stretch is cut out of decoded audio for a WAV.
import { describe, expect, it } from "vitest";

import { audioActions, canDetach, detachAudio, gainDb, isSoundOff, normalizeGain, setSoundOff, sliceChannels } from "../../src/ui/studio/media/audioEdit";
import { clipSounds, soundFiles } from "../../src/ui/studio/media/mediaFrames";
import type { MediaItem } from "../../src/ui/studio/media/mediaLibrary";
import { sanitizeFx } from "../../src/ui/studio/fx/clipFx";
import { EQ_PRESETS, eqFilters, presetOf, sanitizeEq } from "../../src/ui/studio/fx/soundEq";
import type { StudioProject } from "../../src/ui/studio/model";
import type { TrackClip } from "../../src/ui/studio/tracks";

const film = { id: "m1", kind: "video", hasAudio: true, name: "Blitz game" } as MediaItem;
const song = { id: "m2", kind: "audio", hasAudio: true, name: "Beat" } as MediaItem;
const silent = { id: "m3", kind: "video", hasAudio: false, name: "Screen" } as MediaItem;

const filmClip: TrackClip = { id: "k1", track: "v1", position: 3, start: 2, end: 6, media: "m1", props: { volume: 0.5, fadeIn: 0.4, speed: 2, alpha: 0.7 } };

function project(extra: Partial<StudioProject> = {}): StudioProject {
  return {
    tracks: [
      { id: "v1", kind: "video", name: "Video 1" },
      { id: "a1", kind: "audio", name: "Audio 1" },
    ],
    clips: [filmClip],
    ...extra,
  } as StudioProject;
}

let n = 0;
const newId = (p: string) => `${p}${++n}`;

describe("detaching a film's sound", () => {
  it("silences the film and puts the same stretch with its sound settings on a free audio track", () => {
    const out = detachAudio(project(), "k1", film, newId)!;
    const filmAfter = out.project.clips!.find((c) => c.id === "k1")!;
    expect(isSoundOff(filmAfter)).toBe(true);
    // Picture settings stay on the film.
    expect(filmAfter.props?.alpha).toBe(0.7);
    expect(out.clip).toMatchObject({ track: "a1", position: 3, start: 2, end: 6, media: "m1" });
    expect(out.clip.props).toEqual({ volume: 0.5, fadeIn: 0.4, speed: 2 });
    expect(out.project.tracks).toHaveLength(2);
    // Film and sound are linked, so they move together.
    expect(out.clip.link).toBeTruthy();
    expect(filmAfter.link).toBe(out.clip.link);
  });

  it("makes a new audio track at the bottom when the audio tracks are busy there", () => {
    const busy: TrackClip = { id: "k9", track: "a1", position: 0, start: 0, end: 10, media: "m2" };
    const out = detachAudio(project({ clips: [filmClip, busy] }), "k1", film, newId)!;
    const tracks = out.project.tracks!;
    expect(tracks).toHaveLength(3);
    expect(tracks[2].kind).toBe("audio");
    expect(out.clip.track).toBe(tracks[2].id);
  });

  it("is refused for audio files, silent films, films already detached and clips on audio tracks", () => {
    expect(canDetach(project(), "k1", film)).toBe(true);
    expect(canDetach(project(), "k1", silent)).toBe(false);
    expect(canDetach(project(), "k1", song)).toBe(false);
    expect(canDetach(project({ clips: [setSoundOff(filmClip, true)] }), "k1", film)).toBe(false);
    expect(canDetach(project({ clips: [{ ...filmClip, track: "a1" }] }), "k1", film)).toBe(false);
    expect(detachAudio(project(), "nope", film, newId)).toBeNull();
  });

  it("keeps the mix to one sound: the silenced film drops out, the audio clip plays", () => {
    const out = detachAudio(project(), "k1", film, newId)!;
    const items = new Map([[film.id, film]]);
    const buffers = new Map([["m1", {} as AudioBuffer]]);
    const sounds = clipSounds(out.project, items, buffers);
    expect(sounds).toHaveLength(1);
    expect(sounds[0]).toMatchObject({ t: 3, offset: 2, rate: 2 });
    expect(clipSounds(project(), items, buffers)).toHaveLength(1);
    expect(soundFiles({ ...project(), clips: [setSoundOff(filmClip, true)] }, items)).toEqual([]);
  });
});

describe("mute flag", () => {
  it("survives saving and is dropped when switched back on", () => {
    expect(sanitizeFx({ audioOff: true, audioOff2: 1 })).toEqual({ audioOff: true });
    const on = setSoundOff(setSoundOff({ ...filmClip, props: undefined }, true), false);
    expect(on.props).toBeUndefined();
  });
});

describe("levelling and readouts", () => {
  const peaks = { rate: 10, data: [0, 50, 100, 200, 25, 0, 0, 255, 0, 0] };
  it("lifts the loudest point inside the clip to -1 dB, within 0..200 %", () => {
    // Loudest in 0.1..0.5 s is 200/255 → factor 0.89 / 0.784.
    expect(normalizeGain(peaks, 0.1, 0.5)).toBeCloseTo(1.13, 2);
    // A quiet stretch is lifted only up to 200 %.
    expect(normalizeGain({ rate: 10, data: [10, 10] }, 0, 0.2)).toBe(2);
    expect(normalizeGain(peaks, 0.5, 0.7)).toBeNull();
  });
  it("shows the gain in decibels", () => {
    expect(gainDb(1)).toBe("±0.0 dB");
    expect(gainDb(2)).toBe("+6.0 dB");
    expect(gainDb(0.5)).toBe("−6.0 dB");
    expect(gainDb(0)).toBe("−∞ dB");
  });
});

describe("sound stretch for a WAV", () => {
  it("cuts the seconds of a part out of decoded sound, at most two channels", () => {
    const ch = Float32Array.from({ length: 100 }, (_, i) => i);
    const buf = { numberOfChannels: 3, sampleRate: 10, length: 100, getChannelData: () => ch };
    const out = sliceChannels(buf, 2, 4.5);
    expect(out).toHaveLength(2);
    expect(Array.from(out[0])).toEqual(Array.from({ length: 25 }, (_, i) => 20 + i));
    expect(sliceChannels(buf)[0]).toHaveLength(100);
  });
});

describe("menu entries", () => {
  it("offer detaching only where it works and tick the mute entry", () => {
    const noop = () => {};
    const ctx = (clip: TrackClip, item: MediaItem) => ({ clip: () => ({ clip, item, project: project({ clips: [clip] }) }), detach: noop, extract: noop, toggleSound: noop, normalize: noop });
    const a = new Map(audioActions(ctx(filmClip, film)).map((x) => [x.id, x]));
    expect(a.get("detachAudio")!.enabled).toBe(true);
    expect(a.get("extractAudio")!.enabled).toBe(true);
    const muted = new Map(audioActions(ctx(setSoundOff(filmClip, true), film)).map((x) => [x.id, x]));
    expect(muted.get("detachAudio")!.enabled).toBe(false);
    expect(muted.get("clipSoundOff")!.checked).toBe(true);
    const s = new Map(audioActions(ctx({ ...filmClip, track: "a1", media: "m2" }, song)).map((x) => [x.id, x]));
    expect(s.get("detachAudio")!.enabled).toBe(false);
    expect(s.get("extractAudio")!.enabled).toBe(false);
  });
});

describe("tone controls", () => {
  it("are cleaned on load: ±12 dB in half steps, flat bands dropped", () => {
    expect(sanitizeEq({ low: 20, mid: 0, high: -3.3, rumble: "yes" })).toEqual({ low: 12, high: -3.5 });
    expect(sanitizeEq({ mid: 0 })).toBeUndefined();
    expect(sanitizeFx({ eq: { mid: 4, rumble: true } })).toEqual({ eq: { mid: 4, rumble: true } });
  });
  it("become a filter chain only for what is set, rumble cut first", () => {
    expect(eqFilters(undefined)).toEqual([]);
    expect(eqFilters({ rumble: true, high: 3 }).map((f) => `${f.type}@${f.frequency}:${f.gain}`)).toEqual(["highpass@80:0", "highshelf@8000:3"]);
  });
  it("reach the mix and travel with detached sound", () => {
    const clip = { ...filmClip, props: { eq: { low: -4 } } };
    const items = new Map([[film.id, film]]);
    const [snd] = clipSounds(project({ clips: [clip] }), items, new Map([["m1", {} as AudioBuffer]]));
    expect(snd.eq?.[0]).toMatchObject({ type: "lowshelf", gain: -4 });
    expect(detachAudio(project({ clips: [clip] }), "k1", film, newId)!.clip.props?.eq).toEqual({ low: -4 });
  });
  it("name the preset a setting matches", () => {
    expect(presetOf(undefined)).toBe("flat");
    expect(presetOf(EQ_PRESETS.find((p) => p.id === "voice")!.eq)).toBe("voice");
    expect(presetOf({ low: 1 })).toBeNull();
  });
});
