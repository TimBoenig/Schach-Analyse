// The sound-effect library: a whole folder of effects (whooshes, hits, clicks ...) uploaded once and kept in this browser for
// every project. Each file is sorted into a category from its name and folder ("big_whoosh_03.wav" in "Impacts" -> whoosh /
// impact), so the creator finds one by category, and the studio (or the AI, if the creator allows it) can place a fitting
// effect at the right second of a video: a whoosh into each new scene, a hit where an effect lands, a rise before a mate.
// The pure part (categories, filters, placement) is tested in tests/ui/sfxLibrary.test.ts; the store part keeps the files.
import { deleteSfxSound, listSfxInfos, loadSfxClip, saveSfxInfo, saveSfxSound } from "./audioStore";
import type { EffectKind } from "./audio";
import { newId, type StudioProject } from "./model";
import { mirrorMove, mirrorPut, mirrorRemove, refreshSide, type SyncAdapter } from "./diskSync";
import { cleanPath, folderOfRelative, inFolder, renamedFolder } from "./libFolders";
import type { SfxCue } from "./sfx";
import { compile, type Timeline } from "./timeline";
import { extractJson } from "./aiScript";
import { t } from "../../i18n";

export interface LibrarySfx {
  id: string;
  /** Shown name, from the file name. */
  name: string;
  /** The original file name and size, to spot the same file uploaded twice. */
  file: string;
  size: number;
  /** Folder path inside the library ("Pack/Impacts"), "" for none (libFolders.ts). */
  folder: string;
  /** Name of its file inside that folder on the computer (diskSync.ts), when it differs from `file`. */
  disk?: string;
  /** Seconds. */
  dur: number;
  /** Category ids (CATEGORIES) found from name and folder; the creator may add more. */
  tags: string[];
  fav: boolean;
  added: number;
}

/** What an effect is for. `words` are matched against the file name and folder; `kind` is the built-in sound used when the library has none. */
export const CATEGORIES = [
  { id: "whoosh", words: ["whoosh", "swoosh", "swish", "swipe", "transition", "woosh", "fly by", "flyby", "wind"], kind: "whoosh" },
  { id: "impact", words: ["impact", "hit", "boom", "punch", "slam", "thud", "bass drop", "drop", "explosion", "crash", "kick"], kind: "boom" },
  { id: "stamp", words: ["stamp", "stomp", "seal"], kind: "stamp" },
  { id: "click", words: ["click", "tick", "key", "type", "typing", "tap", "button"], kind: "click" },
  { id: "pop", words: ["pop", "bubble", "blip", "bloop"], kind: "pop" },
  { id: "ding", words: ["ding", "bell", "chime", "notification", "notify", "ping", "message"], kind: "ding" },
  { id: "success", words: ["success", "win", "tada", "ta da", "level up", "achievement", "reward", "correct", "fanfare"], kind: "success" },
  { id: "error", words: ["error", "fail", "wrong", "buzzer", "buzz", "negative", "lose", "incorrect"], kind: "error" },
  { id: "riser", words: ["riser", "rise", "build up", "buildup", "tension", "swell", "sweep up", "uplifter"], kind: "riser" },
  { id: "sparkle", words: ["sparkle", "glitter", "shimmer", "magic", "twinkle", "glint"], kind: "sparkle" },
  { id: "glitch", words: ["glitch", "static", "distort", "digital", "vhs", "tv off"], kind: "error" },
  { id: "shatter", words: ["shatter", "glass", "break", "smash", "crack"], kind: "boom" },
] as const satisfies readonly { id: string; words: readonly string[]; kind: EffectKind }[];
export type SfxCategory = (typeof CATEGORIES)[number]["id"];
export const CATEGORY_IDS: string[] = CATEGORIES.map((c) => c.id);

const MAX_TAGS = 6;
const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const n0 = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : 0);

/** "Big_Whoosh-03 (final).wav" -> "big whoosh 03 final": words only, for matching. */
const wordsOf = (s: string) =>
  ` ${s
    .replace(/\.[a-z0-9]{2,4}$/i, "")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()} `;

/** Categories of a file from its name first, its folder second (a folder called "Whooshes" tags everything inside, unless the name says better). */
export function categorize(file: string, folder = ""): string[] {
  const match = (text: string) => {
    const w = wordsOf(text);
    // Whole words, or a plural of one ("whooshes", "hits"): "kick" must not match "kickstart" but "hits" matches "hit".
    return CATEGORIES.filter((c) => c.words.some((k) => new RegExp(`\\b${k}(?:e?s)?\\b`).test(w.replace(/ +/g, " ")))).map((c) => c.id as string);
  };
  const byName = match(file);
  if (byName.length) return byName.slice(0, 3);
  return match(folder).slice(0, 2);
}

export function parseSfxTags(text: string | unknown[]): string[] {
  const parts = Array.isArray(text) ? text.map((x) => (typeof x === "string" ? x : "")) : text.split(/[,;#\n]+/);
  const out: string[] = [];
  for (const p of parts) {
    const tag = p.trim().toLowerCase().replace(/\s+/g, " ").slice(0, 24);
    if (tag && !out.includes(tag)) out.push(tag);
  }
  return out.slice(0, MAX_TAGS);
}

export function normalizeSfx(x: unknown): LibrarySfx | null {
  if (!x || typeof x !== "object") return null;
  const r = x as Record<string, unknown>;
  const id = str(r.id, 64);
  if (!id) return null;
  return {
    id,
    name: str(r.name, 100) || "Sound",
    file: str(r.file, 200),
    size: n0(r.size),
    folder: cleanPath(str(r.folder, 400)),
    ...(str(r.disk, 200) ? { disk: str(r.disk, 200) } : {}),
    dur: n0(r.dur),
    tags: parseSfxTags(Array.isArray(r.tags) ? r.tags : []),
    fav: r.fav === true,
    added: n0(r.added),
  };
}

/** "Big_Whoosh-03 (final).wav" -> "Big Whoosh-03 (final)". */
export function sfxName(file: string): string {
  return (
    file
      .replace(/\.[a-z0-9]{2,4}$/i, "")
      .replace(/_+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 100) || "Sound"
  );
}

export const sameSfx = (s: Pick<LibrarySfx, "file" | "size" | "folder">, f: { file: string; size: number; folder: string }) => s.file === f.file && s.size === f.size && s.folder === f.folder;

export function filterSfx(list: LibrarySfx[], f: { q?: string; tag?: string | null; fav?: boolean; folder?: string | null }): LibrarySfx[] {
  const q = (f.q ?? "").trim().toLowerCase();
  return list.filter((s) => inFolder(s.folder, f.folder ?? null) && (!f.fav || s.fav) && (!f.tag || s.tags.includes(f.tag)) && (!q || `${s.name} ${s.folder} ${s.tags.join(" ")}`.toLowerCase().includes(q)));
}

/** Every category in use with its count, most common first (for the filter chips and the AI's list). */
export function tagCounts(list: LibrarySfx[]): { tag: string; n: number }[] {
  const m = new Map<string, number>();
  for (const s of list) for (const t of s.tags) m.set(t, (m.get(t) ?? 0) + 1);
  return [...m].map(([tag, n]) => ({ tag, n })).sort((a, b) => b.n - a.n || a.tag.localeCompare(b.tag));
}

// ---------- placing effects on a video ----------

/** Where in a scene an effect goes: its first second, the moment its effect lands, or just before its end. */
export type Moment = "start" | "hit" | "end";
export interface SfxStep {
  /** Scene number, counted from 0. */
  scene: number;
  when: Moment;
  category: string;
  volume?: number;
}

/** Shortest distance between two placed effects: closer ones blur into one smear. */
const MIN_GAP = 0.3;

/**
 * The rule-based plan for a video: a whoosh into every scene after the first, a hit where a hit-stop or the mate lands, a rise
 * before the mate. The studio already plays its own sounds for moves and effects, so this only adds the layer on top.
 */
export function autoPlan(timeline: Pick<Timeline, "scenes">): SfxStep[] {
  const plan: SfxStep[] = [];
  timeline.scenes.forEach((c, i) => {
    if (i > 0) plan.push({ scene: i, when: "start", category: "whoosh", volume: 0.8 });
    if (c.mate && !c.mateCarried) {
      plan.push({ scene: i, when: "hit", category: "riser", volume: 0.7 });
      plan.push({ scene: i, when: "hit", category: "impact", volume: 1 });
    } else if (c.hit !== null) plan.push({ scene: i, when: "hit", category: "impact", volume: 0.9 });
  });
  return plan;
}

const momentAt = (c: Pick<Timeline["scenes"][number], "start" | "dur" | "fxAt" | "hit">, when: Moment, category: string): number => {
  if (when === "start") return c.start;
  if (when === "end") return c.start + Math.max(0, c.dur - 0.4);
  const at = c.start + (c.hit ?? c.fxAt);
  // A rise leads into the hit: it ends where the hit lands.
  return category === "riser" ? Math.max(c.start, at - 0.9) : at;
};

export interface PlaceOptions {
  /** Fall back to the built-in sound when the library has no effect of the category (default true). */
  fallback?: boolean;
  /** Same seed, same picks. */
  seed?: number;
}

/** A small deterministic random in [0,1) from a seed. */
const rand = (seed: number) => {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
};

/** Turns a plan into cues: a library file of the category (favourites first, never the same one twice in a row), else the built-in sound. */
export function placeCues(timeline: Pick<Timeline, "scenes" | "total">, lib: LibrarySfx[], plan: SfxStep[], o: PlaceOptions = {}): SfxCue[] {
  const next = rand(o.seed ?? 1);
  const last = new Map<string, string>();
  const cues: SfxCue[] = [];
  const placed: { category: string; at: number }[] = [];
  for (const step of plan) {
    const c = timeline.scenes[step.scene];
    if (!c) continue;
    const at = Math.round(Math.min(timeline.total - 0.05, momentAt(c, step.when, step.category)) * 100) / 100;
    if (at < 0) continue;
    // Two effects of one kind closer than MIN_GAP would blur into one smear.
    if (placed.some((q) => q.category === step.category && Math.abs(q.at - at) < MIN_GAP)) continue;
    placed.push({ category: step.category, at });
    const pool = lib.filter((s) => s.tags.includes(step.category));
    const volume = Math.min(1.5, Math.max(0, step.volume ?? 1));
    if (pool.length) {
      // Favourites weigh triple; the file just used for this category is skipped while others exist.
      const weighted = pool.flatMap((s) => (s.fav ? [s, s, s] : [s])).filter((s) => pool.length === 1 || s.id !== last.get(step.category));
      const pick = weighted[Math.floor(next() * weighted.length)] ?? pool[0];
      last.set(step.category, pick.id);
      cues.push({ id: newId("x"), at, kind: "file", file: pick.id, name: `${step.category}: ${pick.name}`.slice(0, 80), volume, auto: true });
      continue;
    }
    const kind = CATEGORIES.find((k) => k.id === step.category)?.kind;
    if (kind && o.fallback !== false) cues.push({ id: newId("x"), at, kind, volume, auto: true });
  }
  return cues.sort((a, b) => a.at - b.at);
}

/** Replaces the earlier automatic effects of a project with new ones; the creator's own hand-placed cues stay. */
export const withAutoCues = (cues: SfxCue[] | undefined, auto: SfxCue[]): SfxCue[] => [...(cues ?? []).filter((c) => !c.auto), ...auto].sort((a, b) => a.at - b.at);

// ---------- the AI's part ----------

/** The block of the AI prompt that lists what the library offers and how to ask for an effect. Empty without a library. */
export function sfxPromptBlock(list: LibrarySfx[]): string {
  const counts = tagCounts(list).filter((c) => CATEGORY_IDS.includes(c.tag));
  if (!counts.length) return "";
  return t("SOUNDEFFEKTE: Der Ersteller hat eine Bibliothek mit Soundeffekten. Du kannst optional oben eine Liste \"soundeffekte\" ergänzen. Jeder Eintrag: {\"szene\": <Szenennummer ab 1>, \"wann\": \"start\" | \"treffer\" | \"ende\", \"art\": <Art>, \"lautstaerke\": 0.3-1.2 (optional)}.\nVerfügbare Arten (Anzahl): {kinds}. Nimm nur diese Arten. Sparsam setzen: höchstens ein Effekt pro Szene, nur wo er das Bild stützt (ein Wusch in eine neue Szene, ein Schlag, wo ein Zug oder Effekt trifft, ein Anstieg vor dem Matt). Die Datei sucht das Studio selbst aus.", { kinds: counts.map((c) => `${c.tag} (${c.n})`).join(", ") });
}

const WHEN: Record<string, Moment> = { start: "start", anfang: "start", treffer: "hit", hit: "hit", aufprall: "hit", ende: "end", end: "end" };

/** The effects the AI asked for in its answer (unreadable or unknown entries are dropped). */
export function readAiSfx(answer: string, list: LibrarySfx[]): SfxStep[] {
  let raw: unknown;
  try {
    raw = extractJson(answer);
  } catch {
    return [];
  }
  const root = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const arr = root.soundeffekte ?? root.sfx ?? root.soundEffects;
  if (!Array.isArray(arr)) return [];
  const have = new Set(list.flatMap((s) => s.tags));
  const out: SfxStep[] = [];
  for (const e of arr.slice(0, 60)) {
    if (!e || typeof e !== "object") continue;
    const r = e as Record<string, unknown>;
    const scene = Number(r.szene ?? r.scene);
    const category = String(r.art ?? r.category ?? r.kategorie ?? "").toLowerCase();
    const when = WHEN[String(r.wann ?? r.when ?? "start").toLowerCase()];
    if (!Number.isFinite(scene) || scene < 1 || !when || !have.has(category)) continue;
    const vol = Number(r.lautstaerke ?? r.volume);
    out.push({ scene: Math.floor(scene) - 1, when, category, ...(Number.isFinite(vol) ? { volume: Math.min(1.5, Math.max(0.1, vol)) } : {}) });
  }
  return out;
}

/**
 * An imported AI video with effects from the library, when the creator allowed it: the ones the AI asked for ("soundeffekte"),
 * else the studio's own rule-based plan. Without a library, or without permission, the project comes back unchanged.
 */
export async function withAiSfx(project: StudioProject, answer: string): Promise<StudioProject> {
  if (!aiMayUse()) return project;
  try {
    const lib = await loadSfxLibrary();
    if (!lib.length) return project;
    const timeline = compile(project);
    const asked = readAiSfx(answer, lib);
    const cues = placeCues(timeline, lib, asked.length ? asked : autoPlan(timeline), { seed: Date.now() });
    return cues.length ? { ...project, sfx: withAutoCues(project.sfx, cues) } : project;
  } catch {
    return project;
  }
}

/** Whether the AI may use the library (and the studio's automatic placement after an import). Stays in this browser. */
export const AI_SFX_KEY = "schach.sfx.ai";
export const aiMayUse = (): boolean => {
  try {
    return localStorage.getItem(AI_SFX_KEY) === "1";
  } catch {
    return false;
  }
};
export const setAiMayUse = (on: boolean): void => {
  try {
    localStorage.setItem(AI_SFX_KEY, on ? "1" : "0");
  } catch {
    // storage blocked: the choice lasts until the page closes only
  }
};

// ---------- the stored library ----------

/** Fired on window whenever the library changes, so every open panel shows the same list. */
export const SFX_EVENT = "schach-sfx-library";
const changed = () => {
  try {
    window.dispatchEvent(new Event(SFX_EVENT));
  } catch {
    // no window (tests)
  }
};

export async function loadSfxLibrary(): Promise<LibrarySfx[]> {
  return (await listSfxInfos()).map(normalizeSfx).filter((s): s is LibrarySfx => s !== null);
}

export type SfxDecode = (data: ArrayBuffer) => Promise<AudioBuffer>;
/** Decodes with a throwaway offline context (no user gesture needed). */
export const sfxOfflineDecode: SfxDecode = (data) => new OfflineAudioContext(1, 1, 44100).decodeAudioData(data);

/** Longest effect and biggest file kept: a long file is music, and would swamp the video. */
export const SFX_MAX_SECONDS = 20;
export const SFX_MAX_BYTES = 8_000_000;
export const SFX_MAX_COUNT = 1500;

export interface SfxAddResult {
  added: LibrarySfx[];
  skipped: string[];
  tooLong: string[];
  failed: string[];
}

let counter = 0;
const newSfxId = () => `fx${Date.now().toString(36)}${(counter++).toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;

const AUDIO = /\.(mp3|wav|m4a|ogg|oga|flac|aac|webm|opus)$/i;

/** Adds many files at once (a picked folder: the path is read from `webkitRelativePath`). Non-audio files in the folder are ignored silently. */
export async function addSfxFiles(
  files: File[],
  decode: SfxDecode = sfxOfflineDecode,
  onProgress?: (done: number, total: number, name: string) => void,
  isCancelled?: () => boolean,
  /** `into`: the folder the files go into (a picked folder keeps its own structure below it); `fromDisk`: they come from the computer's folder, so no copy goes back. */
  opts: { into?: string; fromDisk?: boolean } = {},
): Promise<SfxAddResult> {
  const have = await loadSfxLibrary();
  const res: SfxAddResult = { added: [], skipped: [], tooLong: [], failed: [] };
  const audio = files.filter((f) => AUDIO.test(f.name) || f.type.startsWith("audio/"));
  for (const [i, f] of audio.entries()) {
    if (isCancelled?.()) break;
    onProgress?.(i, audio.length, f.name);
    const folder = cleanPath(`${opts.into ?? ""}/${folderOfRelative((f as File & { webkitRelativePath?: string }).webkitRelativePath ?? "")}`);
    const key = { file: f.name, size: f.size, folder };
    if (have.length + res.added.length >= SFX_MAX_COUNT) {
      res.failed.push(f.name);
      continue;
    }
    if (have.some((s) => sameSfx(s, key)) || res.added.some((s) => sameSfx(s, key))) {
      res.skipped.push(f.name);
      continue;
    }
    if (f.size > SFX_MAX_BYTES) {
      res.tooLong.push(f.name);
      continue;
    }
    // A frame for the progress to paint between decodes.
    if (i % 5 === 4) await new Promise((r) => setTimeout(r, 0));
    try {
      const buf = await decode(await f.arrayBuffer());
      if (buf.duration > SFX_MAX_SECONDS) {
        res.tooLong.push(f.name);
        continue;
      }
      const id = newSfxId();
      // A copy goes to the computer's folder at once (when one is connected); a file that came from there is already in place.
      const disk = opts.fromDisk ? undefined : await mirrorPut("sfx", { id, folder, file: f.name }, f);
      const s: LibrarySfx = { id, name: sfxName(f.name), ...key, ...(disk && disk !== f.name ? { disk } : {}), dur: Math.round(buf.duration * 100) / 100, tags: categorize(f.name, folder), fav: false, added: Date.now() + i };
      await saveSfxSound(s.id, f, s);
      res.added.push(s);
    } catch {
      res.failed.push(f.name);
    }
  }
  onProgress?.(audio.length, audio.length, "");
  if (res.added.length) changed();
  return res;
}

export async function updateSfx(s: LibrarySfx): Promise<void> {
  await saveSfxInfo(s.id, s);
  changed();
  void loadSfxLibrary().then((l) => refreshSide("sfx", l));
}

/** Deletes an effect, its copy on the computer too. */
export async function removeSfx(id: string): Promise<void> {
  const s = (await loadSfxLibrary()).find((x) => x.id === id);
  await deleteSfxSound(id);
  if (s) await mirrorRemove("sfx", s);
  changed();
}

/** Moves effects to a folder (also on the computer); "" = no folder. */
export async function moveSfx(ids: string[], folder: string): Promise<void> {
  const target = cleanPath(folder);
  const want = new Set(ids);
  for (const s of (await loadSfxLibrary()).filter((x) => want.has(x.id) && x.folder !== target)) {
    const disk = await mirrorMove("sfx", s, target);
    await saveSfxInfo(s.id, { ...s, folder: target, ...(disk ? { disk } : {}) });
  }
  changed();
  void loadSfxLibrary().then((l) => refreshSide("sfx", l));
}

/** Renames or moves a whole folder: every effect inside follows. */
export async function renameSfxFolder(from: string, to: string): Promise<void> {
  const target = cleanPath(to);
  if (target === from || target.startsWith(`${from}/`)) return;
  for (const s of (await loadSfxLibrary()).filter((x) => inFolder(x.folder, from))) await moveSfx([s.id], renamedFolder(s.folder, from, target));
}

/** Removes every effect from the browser's library; copies on the computer stay. Cues of projects that used them stay in the list, silent, until removed. */
export async function clearSfxLibrary(): Promise<void> {
  for (const s of await loadSfxLibrary()) await deleteSfxSound(s.id);
  changed();
}

/** What the sync with the computer's folder needs from this library (diskSync.ts). */
export const sfxAdapter: SyncAdapter<LibrarySfx> = {
  kind: "sfx",
  load: loadSfxLibrary,
  blob: loadSfxClip,
  addFromDisk: async (files) => {
    const r = await addSfxFiles(files, sfxOfflineDecode, undefined, undefined, { fromDisk: true });
    return { added: r.added, failed: [...r.failed, ...r.tooLong] };
  },
  update: updateSfx,
};
