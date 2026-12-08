// The media library ("Projektdateien" in an editing program): the creator's
// own films, sound files and pictures, imported once and kept in this browser
// for every project. Each file is looked at once on import (kind, length,
// size, a thumbnail, its waveform: probe.ts) and those details are stored
// beside it, so the library opens instantly. Like an editor's project files
// the list can be filtered by kind (video, audio, picture), searched by name
// and tags, sorted and put into folders; a stretch of a file can be kept as a
// part of its own ("Teilclip", a split file that shares its parent's data).
// Files go onto the timeline as TrackClips (tracks.ts). The pure part is
// tested in tests/ui/mediaLibrary.test.ts.
import { t } from "../../../i18n";
import { deleteMediaEntry, listMediaInfos, loadMediaFile, saveMediaFile, saveMediaInfo } from "../audioStore";
import { cleanPath, inFolder, renamedFolder } from "../libFolders";
import type { StudioProject } from "../model";
import { clipEnd, type Track, type TrackClip } from "../tracks";
import { normalizePeaks, type Peaks } from "./waveform";

export type MediaKind = "video" | "audio" | "image";
// i18n: ids, not text
export const MEDIA_KINDS: MediaKind[] = ["video", "audio", "image"];

export const MEDIA_KIND_LABEL: Record<MediaKind, () => string> = { video: () => t("Video"), audio: () => t("Audio"), image: () => t("Bild") };

export interface MediaItem {
  id: string;
  /** Shown name, from the file name until the creator renames it. */
  name: string;
  /** Original file name, to spot the same file imported twice. */
  file: string;
  mime: string;
  size: number;
  kind: MediaKind;
  /** Seconds (pictures: 0, they last as long as their clip). */
  duration: number;
  width: number;
  height: number;
  /** The file carries sound (films with a sound track, every audio file). */
  hasAudio: boolean;
  /** Folder path in the library ("B-Roll/Turnier"), "" for none (libFolders.ts). */
  folder: string;
  tags: string[];
  fav: boolean;
  /** Milliseconds since 1970. */
  added: number;
  lastUsed: number;
  uses: number;
  /** Small JPEG (data URL) for the grid; audio files get a picture of their waveform. */
  thumb: string;
  peaks: Peaks | null;
  /** A part of another file (split file): its data is the parent's, it shows only `start`..`end`. */
  source?: string;
  start?: number;
  end?: number;
}

/** How long a picture lasts when it is dropped on the timeline (an editor's default image length). */
export const IMAGE_SECONDS = 5;
export const MAX_TAGS = 8;
/** Bigger files are refused: the browser keeps everything in its own storage. */
export const MEDIA_MAX_BYTES = 2_000_000_000;
export const MEDIA_MAX_COUNT = 2000;

const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const n0 = (v: unknown, max = 1e15) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.min(max, v) : 0);

/** Kind of a file from its type, else from its name; null for anything the studio cannot show or play. */
export function mediaKindOf(mime: string, name: string): MediaKind | null {
  const m = mime.toLowerCase();
  if (m.startsWith("video/")) return "video";
  if (m.startsWith("audio/")) return "audio";
  if (m.startsWith("image/") && !m.includes("svg")) return "image";
  const ext = name.toLowerCase().split(".").pop() ?? "";
  if (["mp4", "m4v", "mov", "webm", "mkv", "ogv", "avi"].includes(ext)) return "video";
  if (["mp3", "wav", "m4a", "aac", "ogg", "oga", "opus", "flac", "weba"].includes(ext)) return "audio";
  if (["png", "jpg", "jpeg", "gif", "webp", "avif", "bmp"].includes(ext)) return "image";
  return null;
}

/** "my_clip-final.mp4" → "my clip-final". */
export function mediaName(file: string): string {
  return (
    file
      .replace(/\.[a-z0-9]{2,4}$/i, "")
      .replace(/[_]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 120) || t("Datei")
  );
}

export function parseMediaTags(text: string | unknown[]): string[] {
  const parts = Array.isArray(text) ? text.map((x) => (typeof x === "string" ? x : "")) : text.split(/[,;#\n]+/);
  const out: string[] = [];
  for (const p of parts) {
    const tag = p.trim().toLowerCase().replace(/\s+/g, " ").slice(0, 24);
    if (tag && !out.includes(tag)) out.push(tag);
  }
  return out.slice(0, MAX_TAGS);
}

/** A stored record checked field by field (the store may hold an older or damaged one). */
export function normalizeMedia(x: unknown): MediaItem | null {
  if (!x || typeof x !== "object") return null;
  const r = x as Record<string, unknown>;
  const id = str(r.id, 64);
  const kind = (MEDIA_KINDS as string[]).includes(String(r.kind)) ? (r.kind as MediaKind) : null;
  if (!id || !kind) return null;
  const duration = kind === "image" ? 0 : n0(r.duration, 36000);
  const part = typeof r.source === "string" && r.source && typeof r.start === "number" && typeof r.end === "number";
  const start = part ? Math.max(0, Math.min(duration, n0(r.start, 36000))) : 0;
  const end = part ? Math.max(start, Math.min(duration || Infinity, n0(r.end, 36000))) : 0;
  return {
    id,
    name: str(r.name, 120) || t("Datei"),
    file: str(r.file, 200),
    mime: str(r.mime, 80),
    size: n0(r.size),
    kind,
    duration,
    width: Math.round(n0(r.width, 16384)),
    height: Math.round(n0(r.height, 16384)),
    hasAudio: kind === "audio" || r.hasAudio === true,
    folder: cleanPath(str(r.folder, 400)),
    tags: parseMediaTags(Array.isArray(r.tags) ? r.tags : []),
    fav: r.fav === true,
    added: n0(r.added),
    lastUsed: n0(r.lastUsed),
    uses: Math.round(n0(r.uses)),
    thumb: str(r.thumb, 400_000).startsWith("data:image/") ? str(r.thumb, 400_000) : "",
    peaks: normalizePeaks(r.peaks),
    ...(part && end > start ? { source: str(r.source, 64), start, end } : {}),
  };
}

/** The stored file an item plays: its own, or its parent's for a part. */
export const fileIdOf = (m: Pick<MediaItem, "id" | "source">): string => m.source ?? m.id;

/** The stretch of the file an item stands for: the whole file, or the part's in and out point. Pictures: 0..IMAGE_SECONDS. */
export function rangeOf(m: Pick<MediaItem, "kind" | "duration" | "start" | "end">): [number, number] {
  if (m.kind === "image") return [0, IMAGE_SECONDS];
  if (typeof m.start === "number" && typeof m.end === "number" && m.end > m.start) return [m.start, m.end];
  return [0, m.duration];
}

export const lengthOf = (m: Pick<MediaItem, "kind" | "duration" | "start" | "end">): number => {
  const [a, b] = rangeOf(m);
  return Math.max(0, b - a);
};

/** The same file imported again: same name and size. */
export const sameMedia = (m: Pick<MediaItem, "file" | "size" | "source">, f: { name: string; size: number }) => !m.source && m.file === f.name && m.size === f.size;

export type MediaSort = "added" | "name" | "length" | "kind" | "used";
// i18n: ids, not text
export const MEDIA_SORTS: MediaSort[] = ["added", "name", "length", "kind", "used"];
export const MEDIA_SORT_LABEL: Record<MediaSort, () => string> = {
  added: () => t("Neueste zuerst"),
  name: () => t("Name"),
  length: () => t("Länge"),
  kind: () => t("Art"),
  used: () => t("Zuletzt benutzt"),
};

export interface MediaFilter {
  /** Kinds shown; empty = all (like the editor's video/audio/picture toggles). */
  kinds?: MediaKind[];
  q?: string;
  folder?: string | null;
  fav?: boolean;
  tag?: string | null;
}

/** Filter like an editor's project files: kind toggles, then the search text against name, file name and tags. */
export function filterMedia(list: MediaItem[], f: MediaFilter): MediaItem[] {
  const q = (f.q ?? "").trim().toLowerCase();
  return list.filter(
    (m) =>
      (!f.kinds?.length || f.kinds.includes(m.kind)) &&
      inFolder(m.folder, f.folder ?? null) &&
      (!f.fav || m.fav) &&
      (!f.tag || m.tags.includes(f.tag)) &&
      (!q || m.name.toLowerCase().includes(q) || m.file.toLowerCase().includes(q) || m.tags.some((tg) => tg.includes(q))),
  );
}

export function sortMedia(list: MediaItem[], by: MediaSort): MediaItem[] {
  const out = [...list];
  const kindOrder = (k: MediaKind) => MEDIA_KINDS.indexOf(k);
  out.sort((a, b) => {
    switch (by) {
      case "name":
        return a.name.localeCompare(b.name);
      case "length":
        return lengthOf(b) - lengthOf(a) || a.name.localeCompare(b.name);
      case "kind":
        return kindOrder(a.kind) - kindOrder(b.kind) || a.name.localeCompare(b.name);
      case "used":
        return b.lastUsed - a.lastUsed || b.added - a.added;
      default:
        return b.added - a.added;
    }
  });
  // Parts stay right under their file whatever the order, like the split files of an editor.
  const parents = out.filter((m) => !m.source || !out.some((p) => p.id === m.source));
  return parents.flatMap((p) => [p, ...out.filter((c) => c.source === p.id)]);
}

/** Counts per kind, for the filter buttons. */
export function kindCounts(list: MediaItem[]): Record<MediaKind, number> {
  const out: Record<MediaKind, number> = { video: 0, audio: 0, image: 0 };
  for (const m of list) out[m.kind]++;
  return out;
}

/** "1:05.40" / "12.5 s" style timecode with hundredths, as the trim window shows it. */
export function timecode(seconds: number): string {
  const s = Math.max(0, seconds);
  const m = Math.floor(s / 60);
  const rest = s - m * 60;
  const whole = Math.floor(rest);
  const cs = Math.min(99, Math.round((rest - whole) * 100));
  return `${m}:${String(whole).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
}

/** Reads "1:05.4", "65.4", "1:05" back to seconds; null when it is no time. */
export function parseTimecode(text: string): number | null {
  const s = text.trim().replace(",", ".");
  if (!s) return null;
  const parts = s.split(":");
  if (parts.length > 3 || parts.some((p) => !/^\d+(\.\d+)?$/.test(p))) return null;
  return parts.reduce((acc, p) => acc * 60 + Number(p), 0);
}

/** A part of a file from `start` to `end` (seconds of the file), with a name saying which stretch it is. */
export function makePart(parent: MediaItem, start: number, end: number, name: string, id: string, now = Date.now()): MediaItem {
  const a = Math.max(0, Math.min(start, end));
  const b = Math.min(parent.duration || end, Math.max(start, end));
  return {
    ...parent,
    id,
    name: name.trim().slice(0, 120) || `${mediaName(parent.file || parent.name)} (${timecode(a)} – ${timecode(b)})`,
    source: fileIdOf(parent),
    start: a,
    end: b,
    added: now,
    lastUsed: 0,
    uses: 0,
    fav: false,
  };
}

/** A media item on a track, from second `position`: the clip plays the item's stretch (whole file or part). */
export function clipFromMedia(m: MediaItem, track: string, position: number, id: string): TrackClip {
  const [start, end] = rangeOf(m);
  return { id, track, position: Math.max(0, position), start, end: Math.max(start + 0.04, end), media: fileIdOf(m), name: m.name };
}

/**
 * The track a new clip of this kind goes on: the first unlocked track of the right kind that is free from `position` for
 * `length` seconds; null when none is (a new track is then made).
 */
export function freeTrackFor(project: Pick<StudioProject, "tracks" | "clips">, kind: MediaKind, position: number, length: number): string | null {
  const want = kind === "audio" ? "audio" : "video";
  for (const tr of project.tracks ?? []) {
    if (tr.kind !== want || tr.locked) continue;
    const busy = (project.clips ?? []).some((c) => c.track === tr.id && c.position < position + length - 1e-3 && clipEnd(c) > position + 1e-3);
    if (!busy) return tr.id;
  }
  return null;
}

/**
 * The project with a library item added to the timeline at `position`: on a free track of the right kind, or on a new one
 * (video tracks go on top, audio tracks at the bottom, like an editor). Returns the project and the new clip.
 */
export function addToTimeline(project: StudioProject, m: MediaItem, position: number, newId: (prefix: string) => string): { project: StudioProject; clip: TrackClip } {
  const length = lengthOf(m);
  let tracks: Track[] = project.tracks ?? [];
  let track = freeTrackFor(project, m.kind, position, length);
  if (!track) {
    const kind = m.kind === "audio" ? "audio" : "video";
    const n = tracks.filter((x) => x.kind === kind).length + 1;
    const fresh: Track = { id: newId("t"), kind, name: kind === "audio" ? t("Audio {n}", { n }) : t("Video {n}", { n }) };
    tracks = kind === "audio" ? [...tracks, fresh] : [fresh, ...tracks];
    track = fresh.id;
  }
  const clip = clipFromMedia(m, track, position, newId("k"));
  return { project: { ...project, tracks, clips: [...(project.clips ?? []), clip] }, clip };
}

/** Library files the project's clips play (by stored file id). */
export const usedFiles = (project: Pick<StudioProject, "clips">): Set<string> => new Set((project.clips ?? []).map((c) => c.media));

// ---------- the store ----------

/** Fired on window whenever the library changes, so every open panel reloads. */
export const MEDIA_EVENT = "schach-media-library";
const changed = () => {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(MEDIA_EVENT));
};

export async function loadMediaLibrary(): Promise<MediaItem[]> {
  return (await listMediaInfos()).map(normalizeMedia).filter((m): m is MediaItem => !!m);
}

/** The stored file of a library item or clip (a part's id gives its parent's file). */
export async function mediaFile(id: string): Promise<Blob | null> {
  return loadMediaFile(id);
}

/** What probe.ts finds out about a file. */
export interface Probed {
  kind: MediaKind;
  duration: number;
  width: number;
  height: number;
  hasAudio: boolean;
  thumb: string;
  peaks: Peaks | null;
}

export interface MediaAddResult {
  added: MediaItem[];
  skipped: { name: string; why: string }[];
}

/**
 * Imports files into the library, one after another (a film is decoded once for its waveform). Files that are no film,
 * sound or picture, too big, already there or unreadable are skipped with the reason.
 */
export async function addMediaFiles(
  files: { file: File; folder?: string }[],
  probe: (f: File, kind: MediaKind) => Promise<Probed>,
  newId: () => string,
  onProgress?: (done: number, total: number) => void,
): Promise<MediaAddResult> {
  const out: MediaAddResult = { added: [], skipped: [] };
  const have = await loadMediaLibrary();
  for (let i = 0; i < files.length; i++) {
    const { file, folder } = files[i];
    onProgress?.(i, files.length);
    const kind = mediaKindOf(file.type, file.name);
    if (!kind) {
      out.skipped.push({ name: file.name, why: t("kein Video, Ton oder Bild") });
      continue;
    }
    if (file.size > MEDIA_MAX_BYTES) {
      out.skipped.push({ name: file.name, why: t("größer als 2 GB") });
      continue;
    }
    if (have.length + out.added.length >= MEDIA_MAX_COUNT) {
      out.skipped.push({ name: file.name, why: t("Bibliothek ist voll") });
      continue;
    }
    if ([...have, ...out.added].some((m) => sameMedia(m, file))) {
      out.skipped.push({ name: file.name, why: t("schon in der Bibliothek") });
      continue;
    }
    try {
      const p = await probe(file, kind);
      const item: MediaItem = {
        id: newId(),
        name: mediaName(file.name),
        file: file.name.slice(0, 200),
        mime: file.type.slice(0, 80),
        size: file.size,
        kind: p.kind,
        duration: p.kind === "image" ? 0 : p.duration,
        width: p.width,
        height: p.height,
        hasAudio: p.kind === "audio" || p.hasAudio,
        folder: cleanPath(folder ?? ""),
        tags: [],
        fav: false,
        added: Date.now() + i,
        lastUsed: 0,
        uses: 0,
        thumb: p.thumb,
        peaks: p.peaks,
      };
      await saveMediaFile(item.id, file, item);
      out.added.push(item);
    } catch {
      out.skipped.push({ name: file.name, why: t("ließ sich nicht lesen") });
    }
  }
  onProgress?.(files.length, files.length);
  if (out.added.length) changed();
  return out;
}

export async function updateMedia(m: MediaItem): Promise<void> {
  await saveMediaInfo(m.id, m);
  changed();
}

/** Keeps a part of a file as its own library entry (no copy of the data). */
export async function savePart(part: MediaItem): Promise<void> {
  await saveMediaInfo(part.id, part);
  changed();
}

/** Removes an item; a file takes its parts with it (they have no data of their own). */
export async function removeMedia(id: string): Promise<void> {
  const all = await loadMediaLibrary();
  const item = all.find((m) => m.id === id);
  if (!item) return;
  if (item.source) await deleteMediaEntry(id, false);
  else {
    for (const part of all.filter((m) => m.source === id)) await deleteMediaEntry(part.id, false);
    await deleteMediaEntry(id, true);
  }
  changed();
}

export async function moveMedia(ids: string[], folder: string): Promise<void> {
  const all = await loadMediaLibrary();
  for (const m of all.filter((x) => ids.includes(x.id))) await saveMediaInfo(m.id, { ...m, folder: cleanPath(folder) });
  changed();
}

export async function renameMediaFolder(from: string, to: string): Promise<void> {
  const all = await loadMediaLibrary();
  for (const m of all) {
    const next = cleanPath(renamedFolder(m.folder, from, to));
    if (next !== m.folder) await saveMediaInfo(m.id, { ...m, folder: next });
  }
  changed();
}

/** Marks items as used by a video (for "recently used" sorting). */
export async function touchMedia(ids: string[]): Promise<void> {
  const all = await loadMediaLibrary();
  const now = Date.now();
  for (const m of all.filter((x) => ids.includes(x.id))) await saveMediaInfo(m.id, { ...m, lastUsed: now, uses: m.uses + 1 });
  changed();
}
