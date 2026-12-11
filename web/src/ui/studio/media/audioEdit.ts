// Sound of the free timeline clips as something of its own, the way an editing program treats it: a film's sound can be
// detached onto an audio track (the film goes quiet, the new audio clip plays the same stretch of the same file and can be
// trimmed, faded, sped up and moved on its own), switched off, levelled to a common loudness, or saved from the library as
// a WAV file of its own for other videos. Pure except extractAudioFile (decoding) and nothing here touches the screen.
// Tested in tests/ui/audioEdit.test.ts.
import { t } from "../../../i18n";
import type { StudioProject } from "../model";
import { clipLength, type Track, type TrackClip } from "../tracks";
import type { ClipFx } from "../fx/clipFx";
import { fxOf } from "../fx/clipRender";
import { encodeWav } from "./exportProfiles";
import { freeTrackFor, mediaName, type MediaItem } from "./mediaLibrary";
import type { Peaks } from "./waveform";

/** Loudest point a levelled clip reaches: -1 dBFS, a little room below clipping like the export's limiter. */
export const NORMALIZE_PEAK = 0.89;

const trackOf = (project: Pick<StudioProject, "tracks">, c: TrackClip): Track | undefined => project.tracks?.find((x) => x.id === c.track);

/** The clip's ClipFx with a patch applied; empty values are dropped and no props are kept when nothing is left. */
export function withFx(c: TrackClip, patch: Partial<ClipFx>): TrackClip {
  const next: ClipFx = { ...(fxOf(c.props) ?? {}), ...patch };
  for (const k of Object.keys(next) as (keyof ClipFx)[]) if (next[k] === undefined || next[k] === false) delete next[k];
  const { props: _old, ...rest } = c;
  void _old;
  return Object.keys(next).length ? { ...rest, props: next as Record<string, unknown> } : rest;
}

/** Whether the clip's own sound is switched off. */
export const isSoundOff = (c: Pick<TrackClip, "props">): boolean => fxOf(c.props)?.audioOff === true;

/** The clip with its own sound switched off or on again. */
export const setSoundOff = (c: TrackClip, off: boolean): TrackClip => withFx(c, { audioOff: off || undefined });

/** Whether a clip is a film on a video track whose sound can still be detached. */
export function canDetach(project: Pick<StudioProject, "tracks" | "clips">, clipId: string, item: Pick<MediaItem, "kind" | "hasAudio"> | undefined): boolean {
  const c = project.clips?.find((x) => x.id === clipId);
  if (!c || !item || item.kind !== "video" || !item.hasAudio || isSoundOff(c)) return false;
  return trackOf(project, c)?.kind === "video";
}

/** The sound settings an audio clip takes over from the film it came from (picture settings stay with the film). */
function soundFx(fx: ClipFx | null | undefined): ClipFx {
  const out: ClipFx = {};
  if (!fx) return out;
  if (fx.volume !== undefined) out.volume = JSON.parse(JSON.stringify(fx.volume)) as ClipFx["volume"];
  if (fx.fadeIn) out.fadeIn = fx.fadeIn;
  if (fx.fadeOut) out.fadeOut = fx.fadeOut;
  if (fx.speed && fx.speed !== 1) out.speed = fx.speed;
  if (fx.eq) out.eq = { ...fx.eq };
  return out;
}

/**
 * Detaches a film's sound: the film is silenced and an audio clip with the same file, in point, out point, place, volume,
 * fades and speed goes onto the first free audio track (or a new one at the bottom). Null when the clip cannot be detached.
 */
export function detachAudio(project: StudioProject, clipId: string, item: Pick<MediaItem, "kind" | "hasAudio" | "name"> | undefined, newId: (prefix: string) => string): { project: StudioProject; clip: TrackClip } | null {
  if (!canDetach(project, clipId, item)) return null;
  const film = project.clips!.find((x) => x.id === clipId)!;
  const length = clipLength(film);
  let tracks: Track[] = project.tracks ?? [];
  let track = freeTrackFor(project, "audio", film.position, length);
  if (!track) {
    const n = tracks.filter((x) => x.kind === "audio").length + 1;
    const fresh: Track = { id: newId("t"), kind: "audio", name: t("Audio {n}", { n }) };
    tracks = [...tracks, fresh];
    track = fresh.id;
  }
  const fx = soundFx(fxOf(film.props));
  const base = film.name || item?.name || t("Clip");
  const clip: TrackClip = {
    id: newId("k"),
    track,
    position: film.position,
    start: film.start,
    end: film.end,
    media: film.media,
    name: t("{name} (Ton)", { name: base }).slice(0, 120),
    link: film.link ?? newId("l"),
    ...(Object.keys(fx).length ? { props: fx as Record<string, unknown> } : {}),
  };
  const clips = (project.clips ?? []).map((x) => (x.id === film.id ? { ...setSoundOff(x, true), link: clip.link } : x));
  return { project: { ...project, tracks, clips: [...clips, clip] }, clip };
}

/** Loudest stored peak of the file between two of its seconds, 0..1. */
export function peakIn(peaks: Peaks | null | undefined, from: number, to: number): number {
  if (!peaks?.data.length) return 0;
  const a = Math.max(0, Math.floor(from * peaks.rate));
  const b = Math.min(peaks.data.length, Math.max(a + 1, Math.ceil(to * peaks.rate)));
  let best = 0;
  for (let i = a; i < b; i++) best = Math.max(best, peaks.data[i]);
  return best / 255;
}

/** The volume factor that lifts (or lowers) a clip's loudest point to -1 dBFS, kept in the studio's 0..200 % range; null for silence. */
export function normalizeGain(peaks: Peaks | null | undefined, from: number, to: number): number | null {
  const peak = peakIn(peaks, from, to);
  if (peak < 0.004) return null;
  return Math.round(Math.max(0.05, Math.min(2, NORMALIZE_PEAK / peak)) * 100) / 100;
}

/** A volume factor in decibels for the panel ("+3.5 dB", "-inf" for silence). */
export function gainDb(v: number): string {
  if (!(v > 0)) return "−∞ dB";
  const db = Math.round(20 * Math.log10(v) * 10) / 10;
  return `${db > 0 ? "+" : db < 0 ? "−" : "±"}${Math.abs(db).toFixed(1)} dB`;
}

/** Name of the WAV file made from a film's sound. */
export const soundFileName = (m: Pick<MediaItem, "name" | "file">): string => `${mediaName(m.name || m.file)} (sound).wav`;

/** Seconds `from`..`to` of decoded sound as plain channel arrays (the whole file when no range is given). */
export function sliceChannels(buf: Pick<AudioBuffer, "numberOfChannels" | "sampleRate" | "length" | "getChannelData">, from = 0, to = Infinity): Float32Array[] {
  const a = Math.max(0, Math.min(buf.length, Math.floor(from * buf.sampleRate)));
  const b = Math.max(a, Math.min(buf.length, Math.ceil(to * buf.sampleRate)));
  const out: Float32Array[] = [];
  for (let c = 0; c < Math.min(2, buf.numberOfChannels); c++) out.push(buf.getChannelData(c).slice(a, b));
  return out;
}

/**
 * The sound of a library film (or of the stretch a part covers) as a WAV file, ready to import into the library as an audio
 * file of its own. Throws when the file has no decodable sound.
 */
export async function extractAudioFile(item: Pick<MediaItem, "name" | "file" | "start" | "end">, blob: Blob, decode: (d: ArrayBuffer) => Promise<AudioBuffer>): Promise<File> {
  const buf = await decode(await blob.arrayBuffer());
  const channels = sliceChannels(buf, item.start ?? 0, item.end ?? Infinity);
  if (!channels.length || !channels[0].length) throw new Error("no sound");
  return new File([encodeWav(channels, buf.sampleRate)], soundFileName(item), { type: "audio/wav" });
}

/** Same shape as the shell's StudioAction (shell/actions.ts), kept structural so this file does not depend on the shell. */
export interface AudioAction {
  id: string;
  label: string;
  menu?: "clip";
  group?: string;
  run: () => void;
  enabled?: boolean;
  checked?: boolean;
  desc?: string;
}

export interface AudioActionCtx {
  /** The selected free clip and its library file, or null. */
  clip: () => { clip: TrackClip; item?: MediaItem; project: StudioProject } | null;
  detach: () => void;
  toggleSound: () => void;
  normalize: () => void;
  /** Saves the selected clip's file sound into the library as a WAV file. */
  extract: () => void;
}

/** The clip menu's sound entries (menu bar "Clip", right-click menu of a timeline clip, keys from the keymap). */
export function audioActions(ctx: AudioActionCtx): AudioAction[] {
  const cur = ctx.clip();
  const sound = !!cur?.item?.hasAudio;
  return [
    {
      id: "detachAudio",
      label: t("Ton abtrennen"),
      menu: "clip",
      group: "audio",
      run: ctx.detach,
      enabled: !!cur && canDetach(cur.project, cur.clip.id, cur.item),
      desc: t("Den Ton des Films als eigenen Clip auf eine Tonspur legen"),
    },
    { id: "extractAudio", label: t("Ton als Audiodatei speichern"), menu: "clip", group: "audio", run: ctx.extract, enabled: !!cur && cur.item?.kind === "video" && sound, desc: t("Den Ton des Films als WAV in die Medienbibliothek legen") },
    { id: "clipSoundOff", label: t("Clip stumm"), menu: "clip", group: "audio", run: ctx.toggleSound, enabled: !!cur && sound, checked: !!cur && isSoundOff(cur.clip) },
    { id: "normalizeAudio", label: t("Lautstärke angleichen"), menu: "clip", group: "audio", run: ctx.normalize, enabled: !!cur && sound && !!cur.item?.peaks, desc: t("Den lautesten Punkt des Clips auf −1 dB bringen") },
  ];
}
