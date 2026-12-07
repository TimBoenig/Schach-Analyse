// The sound library: the creator's recurring songs (TikTok sounds), uploaded
// once, many at a time, and kept in this browser for every project. Each song is
// listened to once on upload (tempo, beats, drops, loudness: beatDetect.ts) and
// that analysis is stored with it, so picking a song later is instant. The pure
// part below picks the song that fits a video (length, energy, tempo against the
// pace of the moves), spreads songs over a week of videos without repeats, and
// finds where a song is worth hearing. Tested in tests/ui/soundLibrary.test.ts.
import { deleteSound, listSoundInfos, loadSound, saveSound, saveSoundInfo } from "./audioStore";
import { analyzeBeats, BEAT_VERSION, beatTime, monoOf, type BeatMap } from "./beatDetect";
import { normalizeBeatMap, type StudioProject } from "./model";
import { mirrorMove, mirrorPut, mirrorRemove, refreshSide, type SyncAdapter } from "./diskSync";
import { cleanPath, folderOfRelative, inFolder, renamedFolder } from "./libFolders";
import type { Timeline } from "./timeline";

export interface LibrarySound {
  id: string;
  /** Shown name, from the file name until the creator renames it. */
  name: string;
  /** The original file name, to spot the same file uploaded twice. */
  file: string;
  size: number;
  /** Folder path inside the library ("Phonk/Drops"), "" for none (libFolders.ts). */
  folder: string;
  /** Name of its file inside that folder on the computer (diskSync.ts), when it differs from `file`. */
  disk?: string;
  tags: string[];
  fav: boolean;
  /** Milliseconds since 1970: when it was added, when a video last used it. */
  added: number;
  lastUsed: number;
  uses: number;
  map: BeatMap;
}

const MAX_TAGS = 8;

const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const n0 = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : 0);

export function parseTags(text: string | unknown[]): string[] {
  const parts = Array.isArray(text) ? text.map((x) => (typeof x === "string" ? x : "")) : text.split(/[,;#\n]+/);
  const out: string[] = [];
  for (const p of parts) {
    const tag = p.trim().toLowerCase().replace(/\s+/g, " ").slice(0, 24);
    if (tag && !out.includes(tag)) out.push(tag);
  }
  return out.slice(0, MAX_TAGS);
}

/** A stored record checked field by field (the store may hold an older or damaged one). */
export function normalizeSound(x: unknown): LibrarySound | null {
  if (!x || typeof x !== "object") return null;
  const r = x as Record<string, unknown>;
  const map = normalizeBeatMap(r.map);
  const id = str(r.id, 64);
  if (!id || !map) return null;
  return {
    id,
    name: str(r.name, 120) || "Sound",
    file: str(r.file, 200),
    size: n0(r.size),
    folder: cleanPath(str(r.folder, 400)),
    ...(str(r.disk, 200) ? { disk: str(r.disk, 200) } : {}),
    tags: parseTags(Array.isArray(r.tags) ? r.tags : []),
    fav: r.fav === true,
    added: n0(r.added),
    lastUsed: n0(r.lastUsed),
    uses: Math.round(n0(r.uses)),
    map,
  };
}

/** "my_sound-final (slowed).mp3" → "my sound-final (slowed)". */
export function soundName(file: string): string {
  return (
    file
      .replace(/\.[a-z0-9]{2,4}$/i, "")
      .replace(/[_]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 120) || "Sound"
  );
}

/** The same file uploaded again: same file name and size. */
export const sameFile = (s: Pick<LibrarySound, "file" | "size" | "folder">, f: { name: string; size: number; folder?: string }) => s.file === f.name && s.size === f.size && s.folder === (f.folder ?? s.folder);

// ---------- what a song is like ----------

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

export interface SoundTraits {
  /** How hard the song hits: the jump of its best drop over the bars before (0 = flat, 1 = from silence to full). */
  punch: number;
  /** Energy 0..1 from tempo and punch: what kind of edit it suits. */
  drive: number;
  /** Seconds from the best drop to the end of the song (the whole song without a drop). */
  afterDrop: number;
}

export function traitsOf(map: BeatMap): SoundTraits {
  const e = map.energy;
  let punch = 0;
  let best: number | null = null;
  for (const d of map.drops) {
    const jump = mean(e.slice(d, d + 4)) - mean(e.slice(Math.max(0, d - 8), d));
    if (best === null || jump > punch) {
      punch = jump;
      best = d;
    }
  }
  const tempo = clamp01((map.bpm - 80) / 80);
  const drive = clamp01(0.45 * tempo + 0.55 * clamp01(punch * 1.6) + (map.drops.length ? 0.1 : 0));
  const afterDrop = best === null ? map.duration : Math.max(0, map.duration - beatTime(map, best));
  return { punch: clamp01(punch), drive, afterDrop };
}

/** Where a preview should start: a bar before the first drop, else at the loudest bar. */
export function previewStart(map: BeatMap): number {
  const bar = (60 / map.bpm) * 4;
  if (map.drops.length) return Math.max(0, beatTime(map, map.drops[0]) - bar);
  let best = { i: 0, e: -1 };
  for (let i = map.bar; i < map.energy.length; i += 4) {
    const e = mean(map.energy.slice(i, i + 4));
    if (e > best.e + 1e-9) best = { i, e };
  }
  return Math.max(0, beatTime(map, best.i));
}

export const SOUND_VIBES = ["calm", "groove", "hype"] as const;
export type SoundVibe = (typeof SOUND_VIBES)[number];
export const vibeOf = (map: BeatMap): SoundVibe => {
  const d = traitsOf(map).drive;
  return d >= 0.6 ? "hype" : d >= 0.35 ? "groove" : "calm";
};

// ---------- what a video needs ----------

export interface SoundNeed {
  /** Length of the video in seconds. */
  total: number;
  /** Seconds between two moves on average (0 without moves). */
  movePeriod: number;
  /** How explosive the video is, 0..1: a mate or an impact wants a song that hits hard. */
  hype: number;
}

export function needOf(project: StudioProject, timeline: Timeline): SoundNeed {
  const moves = timeline.scenes.reduce((a, c) => a + c.steps.length, 0);
  let hype = project.style.view === "reel" ? 0.45 : 0.25;
  for (const c of timeline.scenes) {
    const s = c.scene;
    if (c.hit !== null || (c.mate && !c.mateCarried) || s.effects.includes("invert")) hype = Math.max(hype, 0.85);
    else if (s.badge === "brilliant" || s.badge === "blunder") hype = Math.max(hype, 0.7);
  }
  return { total: timeline.total, movePeriod: moves ? timeline.total / moves : 0, hype };
}

/** How well a song fits a video; higher is better. */
export function scoreSound(s: LibrarySound, need: SoundNeed, now = Date.now()): number {
  const m = s.map;
  const tr = traitsOf(m);
  let score = 0;
  // Long enough: the edit is laid so that its key move hits the drop, so the song must run on after the drop.
  const room = Math.max(tr.afterDrop + Math.min(need.total * 0.6, m.duration - tr.afterDrop), 0);
  if (m.duration < need.total - 0.05) score -= 4;
  else if (room < need.total) score -= 1.5;
  else score += 1;
  // Energy: an explosive video wants a song that kicks in; a calm one a song without a hard drop.
  score -= 2.5 * Math.abs(tr.drive - need.hype);
  if (need.hype >= 0.7 && m.drops.length) score += 1;
  // Tempo against the pace of the moves: a move every beat, every second beat or every half beat sits naturally.
  if (need.movePeriod > 0) {
    const r = need.movePeriod / (60 / m.bpm);
    const off = Math.min(...[0.5, 1, 2].map((k) => Math.abs(Math.log2(r / k))));
    score -= 1.5 * Math.min(1, off * 2);
  }
  score += 0.6 * m.confidence;
  if (s.fav) score += 0.6;
  // Variety: a song used in the last two days steps back a little.
  if (s.lastUsed && now - s.lastUsed < 2 * 86_400_000) score -= 0.8;
  return score;
}

export function rankSounds(list: LibrarySound[], need: SoundNeed, now = Date.now()): LibrarySound[] {
  return list
    .map((s) => ({ s, k: scoreSound(s, need, now) }))
    .sort((a, b) => b.k - a.k || a.s.uses - b.s.uses || a.s.name.localeCompare(b.s.name))
    .map((x) => x.s);
}

/**
 * The song for a video: the best fit, or with `shuffle` a random one of the best few (never the current one). Songs in
 * `avoid` (already used by other videos of the batch) are only taken when nothing else is left.
 */
export function autoPick(list: LibrarySound[], need: SoundNeed, opts: { shuffle?: boolean; current?: string | null; avoid?: Set<string>; rand?: () => number; now?: number } = {}): LibrarySound | null {
  const avoid = opts.avoid ?? new Set<string>();
  const ranked = rankSounds(list, need, opts.now);
  const fresh = ranked.filter((s) => !avoid.has(s.id));
  const pool = fresh.length ? fresh : ranked;
  if (!pool.length) return null;
  if (!opts.shuffle) return pool[0];
  const top = pool.filter((s) => s.id !== opts.current).slice(0, 5);
  if (!top.length) return pool[0];
  return top[Math.floor((opts.rand ?? Math.random)() * top.length) % top.length];
}

/**
 * Songs for a batch of videos (the week of the video plan): every video its own song while there are enough, best pairs
 * first, so the song that fits one video best is not spent on another it only half fits. null for videos left without.
 */
export function assignSounds(needs: SoundNeed[], list: LibrarySound[], now = Date.now()): (string | null)[] {
  const out: (string | null)[] = needs.map(() => null);
  if (!list.length) return out;
  const pairs: { v: number; s: LibrarySound; k: number }[] = [];
  needs.forEach((need, v) => list.forEach((s) => pairs.push({ v, s, k: scoreSound(s, need, now) })));
  pairs.sort((a, b) => b.k - a.k || a.s.uses - b.s.uses);
  const taken = new Set<string>();
  // Round after round: once every song is used, the next round may use them again.
  while (out.some((x) => x === null)) {
    let placed = false;
    for (const p of pairs) {
      if (out[p.v] !== null || taken.has(p.s.id)) continue;
      out[p.v] = p.s.id;
      taken.add(p.s.id);
      placed = true;
    }
    if (!placed) break;
    taken.clear();
  }
  return out;
}

// ---------- browsing ----------

export const SOUND_SORTS = ["new", "name", "tempo", "energy", "used"] as const;
export type SoundSort = (typeof SOUND_SORTS)[number];

export function filterSounds(list: LibrarySound[], f: { q?: string; tag?: string | null; fav?: boolean; vibe?: SoundVibe | null; folder?: string | null }): LibrarySound[] {
  const q = (f.q ?? "").trim().toLowerCase();
  return list.filter(
    (s) =>
      inFolder(s.folder, f.folder ?? null) &&
      (!f.fav || s.fav) &&
      (!f.tag || s.tags.includes(f.tag)) &&
      (!f.vibe || vibeOf(s.map) === f.vibe) &&
      (!q || s.name.toLowerCase().includes(q) || s.tags.some((t) => t.includes(q))),
  );
}

export function sortSounds(list: LibrarySound[], by: SoundSort): LibrarySound[] {
  const out = [...list];
  const cmp: Record<SoundSort, (a: LibrarySound, b: LibrarySound) => number> = {
    new: (a, b) => b.added - a.added,
    name: (a, b) => a.name.localeCompare(b.name),
    tempo: (a, b) => b.map.bpm - a.map.bpm,
    energy: (a, b) => traitsOf(b.map).drive - traitsOf(a.map).drive,
    used: (a, b) => b.uses - a.uses || b.lastUsed - a.lastUsed,
  };
  // Favourites stay on top whatever the order.
  return out.sort((a, b) => Number(b.fav) - Number(a.fav) || cmp[by](a, b) || a.name.localeCompare(b.name));
}

export function allTags(list: LibrarySound[]): string[] {
  const count = new Map<string, number>();
  for (const s of list) for (const t of s.tags) count.set(t, (count.get(t) ?? 0) + 1);
  return [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([t]) => t);
}

// ---------- the stored library ----------

/** Fired on window whenever the library changes, so every open panel shows the same list. */
export const LIBRARY_EVENT = "schach-sound-library";
const changed = () => {
  try {
    window.dispatchEvent(new Event(LIBRARY_EVENT));
  } catch {
    // no window (tests)
  }
};

export async function loadLibrary(): Promise<LibrarySound[]> {
  const infos = await listSoundInfos();
  return infos.map(normalizeSound).filter((s): s is LibrarySound => s !== null);
}

export type Decode = (data: ArrayBuffer) => Promise<AudioBuffer>;

/** Decodes with a throwaway offline context (no user gesture needed, works in the background export too). */
export const offlineDecode: Decode = (data) => new OfflineAudioContext(2, 1, 44100).decodeAudioData(data);

/** Listens to a decoded song once: its beat map, kept with it. */
export function listenTo(buf: AudioBuffer): BeatMap {
  const channels = Array.from({ length: buf.numberOfChannels }, (_, i) => buf.getChannelData(i));
  return analyzeBeats(monoOf(channels), buf.sampleRate);
}

let idCounter = 0;
const newSoundId = () => `snd${Date.now().toString(36)}${(idCounter++).toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;

export interface AddResult {
  added: LibrarySound[];
  /** Already in the library (same file name and size). */
  skipped: string[];
  /** Not playable or not storable. */
  failed: string[];
}

/** Asks the browser to keep the library when space runs low (granted silently in most browsers once the site is used). */
async function keepStored(): Promise<void> {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch {
    // not supported: the library still stays unless the browser clears site data
  }
}

/**
 * Adds many files at once, one after the other (each is decoded, listened to and stored before the next, so thirty
 * songs never sit decoded in memory together). `onProgress(done, total, name)` paints the progress.
 */
export async function addSoundFiles(
  files: File[],
  decode: Decode = offlineDecode,
  onProgress?: (done: number, total: number, name: string) => void,
  isCancelled?: () => boolean,
  /** `into`: the folder the songs go into (a picked folder keeps its own structure below it); `fromDisk`: they come from the computer's folder, so no copy goes back. */
  opts: { into?: string; fromDisk?: boolean } = {},
): Promise<AddResult> {
  const have = await loadLibrary();
  const res: AddResult = { added: [], skipped: [], failed: [] };
  void keepStored();
  for (const [i, f] of files.entries()) {
    if (isCancelled?.()) break;
    onProgress?.(i, files.length, f.name);
    const folder = cleanPath(`${opts.into ?? ""}/${folderOfRelative((f as File & { webkitRelativePath?: string }).webkitRelativePath ?? "")}`);
    const key = { name: f.name, size: f.size, folder };
    if (have.some((s) => sameFile(s, key)) || res.added.some((s) => sameFile(s, key))) {
      res.skipped.push(f.name);
      continue;
    }
    // A frame for the progress to paint: listening takes a moment of CPU per song.
    await new Promise((r) => setTimeout(r, 20));
    try {
      const buf = await decode(await f.arrayBuffer());
      const map = listenTo(buf);
      const now = Date.now();
      const id = newSoundId();
      // A copy goes to the computer's folder at once (when one is connected); a file that came from there is already in place.
      const disk = opts.fromDisk ? undefined : await mirrorPut("music", { id, folder, file: f.name }, f);
      const s: LibrarySound = { id, name: soundName(f.name), file: f.name, size: f.size, folder, ...(disk && disk !== f.name ? { disk } : {}), tags: [], fav: false, added: now + i, lastUsed: 0, uses: 0, map };
      await saveSound(s.id, f, s);
      res.added.push(s);
    } catch {
      res.failed.push(f.name);
    }
  }
  onProgress?.(files.length, files.length, "");
  if (res.added.length) changed();
  return res;
}

export async function updateSound(s: LibrarySound): Promise<void> {
  await saveSoundInfo(s.id, s);
  changed();
  void loadLibrary().then((l) => refreshSide("music", l));
}

/** Moves songs to a folder (also on the computer); "" = no folder. */
export async function moveSounds(ids: string[], folder: string): Promise<void> {
  const target = cleanPath(folder);
  const want = new Set(ids);
  for (const s of (await loadLibrary()).filter((x) => want.has(x.id) && x.folder !== target)) {
    const disk = await mirrorMove("music", s, target);
    await saveSoundInfo(s.id, { ...s, folder: target, ...(disk ? { disk } : {}) });
  }
  changed();
  void loadLibrary().then((l) => refreshSide("music", l));
}

/** Renames or moves a whole folder: every song inside follows. */
export async function renameSoundFolder(from: string, to: string): Promise<void> {
  const target = cleanPath(to);
  if (target === from || target.startsWith(`${from}/`)) return;
  for (const s of (await loadLibrary()).filter((x) => inFolder(x.folder, from))) await moveSounds([s.id], renamedFolder(s.folder, from, target));
}

/** Deletes a song, its copy on the computer too. */
export async function removeSound(id: string): Promise<void> {
  buffers.delete(id);
  const s = (await loadLibrary()).find((x) => x.id === id);
  await deleteSound(id);
  if (s) await mirrorRemove("music", s);
  changed();
}

/** Counts a use for each song (the variety rule and the "most used" order read it). */
export async function markUsed(ids: string[], now = Date.now()): Promise<void> {
  const list = await loadLibrary();
  const want = new Set(ids);
  const hit = list.filter((s) => want.has(s.id));
  for (const s of hit) await saveSoundInfo(s.id, { ...s, uses: s.uses + 1, lastUsed: now });
  if (hit.length) changed();
}

// A few decoded songs stay in memory: switching back and forth between two songs or exporting a week does not decode again.
const buffers = new Map<string, Promise<AudioBuffer | null>>();
const KEEP = 6;

export function soundBuffer(id: string, decode: Decode = offlineDecode): Promise<AudioBuffer | null> {
  const have = buffers.get(id);
  if (have) {
    buffers.delete(id);
    buffers.set(id, have);
    return have;
  }
  const p = (async () => {
    const blob = await loadSound(id);
    if (!blob) return null;
    try {
      return await decode(await blob.arrayBuffer());
    } catch {
      return null;
    }
  })();
  buffers.set(id, p);
  void p.then((b) => b === null && buffers.get(id) === p && buffers.delete(id));
  while (buffers.size > KEEP) buffers.delete(buffers.keys().next().value as string);
  return p;
}

/** Whether a stored song was listened to by an older analysis (it hears phonk worse: tempo octave, drops, hard beats). */
export const needsRelisten = (s: LibrarySound): boolean => (s.map.v ?? 1) < BEAT_VERSION;

let upgrading: Promise<number> | null = null;
/**
 * Listens again, once per page visit and one song after the other, to every song an older analysis heard. Runs in the
 * background when the studio opens; returns how many songs got a new beat map.
 */
export function relistenOld(decode: Decode = offlineDecode): Promise<number> {
  if (upgrading) return upgrading;
  upgrading = (async () => {
    let done = 0;
    for (const s of (await loadLibrary()).filter(needsRelisten)) {
      // A breath between songs, so the page stays smooth while it works.
      await new Promise((r) => setTimeout(r, 40));
      try {
        const blob = await loadSound(s.id);
        if (!blob) continue;
        const map = listenTo(await decode(await blob.arrayBuffer()));
        // The song may have changed meanwhile (renamed, tagged): only the map is replaced.
        const now = (await loadLibrary()).find((x) => x.id === s.id);
        if (!now) continue;
        await saveSoundInfo(s.id, { ...now, map });
        done++;
      } catch {
        // stays on the old map
      }
    }
    if (done) changed();
    return done;
  })();
  return upgrading;
}

/** Puts a library song on a project: music "file" from the library; the caller lays the edit onto it (fitToSong). */
export function withSound(project: StudioProject, s: LibrarySound): StudioProject {
  return { ...project, video: { ...project.video, music: "file", soundId: s.id, musicName: s.name, beatMap: s.map } };
}

/** What the sync with the computer's folder needs from this library (diskSync.ts). */
export const soundAdapter: SyncAdapter<LibrarySound> = {
  kind: "music",
  load: loadLibrary,
  blob: loadSound,
  addFromDisk: async (files) => {
    const r = await addSoundFiles(files, undefined, undefined, undefined, { fromDisk: true });
    return { added: r.added, failed: r.failed };
  },
  update: updateSound,
};
