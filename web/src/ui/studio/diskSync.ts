// The sound libraries on the creator's own computer. The browser keeps a working copy (fast, and it is what the editor plays),
// but browser data can be cleared, so the studio also writes every sound into a folder the creator picks once:
//   <chosen folder>/Soundeffekte/<folders...>/<file>   and   <chosen folder>/Music/<folders...>/<file>
// The folder structure in the studio is the folder structure on disk. Files dropped into those folders with Explorer/Finder are
// picked up by "Abgleichen"; after a cleared browser, connecting the folder again brings everything back. Needs the File System
// Access API (Chrome, Edge, Opera on a computer); elsewhere the libraries stay browser-only. Tags and favourites go into a small
// file next to the folders (.endgameking-<kind>.json).
import { deleteMeta, loadMeta, saveMeta } from "./audioStore";
import { cleanPath, diskNameFor, folderOfRelative, type Foldered, type LibKind } from "./libFolders";

interface DirHandle {
  name: string;
  kind: "directory";
  getDirectoryHandle(name: string, o?: { create?: boolean }): Promise<DirHandle>;
  getFileHandle(name: string, o?: { create?: boolean }): Promise<{ getFile(): Promise<File>; createWritable(): Promise<{ write(b: Blob): Promise<void>; close(): Promise<void> }> }>;
  removeEntry(name: string, o?: { recursive?: boolean }): Promise<void>;
  values(): AsyncIterable<DirHandle | FileEntry>;
  queryPermission?(o: { mode: "readwrite" }): Promise<PermissionState>;
  requestPermission?(o: { mode: "readwrite" }): Promise<PermissionState>;
}
interface FileEntry {
  name: string;
  kind: "file";
  getFile(): Promise<File>;
}

// i18n: folder names on the disk, the same in every language
export const KIND_DIR: Record<LibKind, string> = { sfx: "Soundeffekte", music: "Music", media: "Medien" };
const META_KEY = "diskroot";
export const DISK_EVENT = "schach-disk-sync";

export const diskSupported = (): boolean => typeof window !== "undefined" && typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === "function";

export type DiskState = { state: "unsupported" } | { state: "none" } | { state: "ask"; name: string } | { state: "ready"; name: string };

let cached: DirHandle | null | undefined;

const changed = () => {
  try {
    window.dispatchEvent(new Event(DISK_EVENT));
  } catch {
    // no window (tests)
  }
};

async function savedHandle(): Promise<DirHandle | null> {
  if (cached === undefined) cached = await loadMeta<DirHandle>(META_KEY);
  return cached;
}

/** Where things stand: not supported, nothing chosen, chosen but the browser wants a click to allow it again, or ready. */
export async function diskState(): Promise<DiskState> {
  if (!diskSupported()) return { state: "unsupported" };
  const h = await savedHandle();
  if (!h) return { state: "none" };
  const ok = (await h.queryPermission?.({ mode: "readwrite" }).catch(() => "denied")) === "granted";
  return { state: ok ? "ready" : "ask", name: h.name };
}

/** Lets the creator pick the folder (needs a click). Remembered across visits. */
export async function chooseDiskFolder(): Promise<DiskState> {
  const pick = (window as unknown as { showDirectoryPicker: (o: { mode: "readwrite"; id: string }) => Promise<DirHandle> }).showDirectoryPicker;
  const h = await pick.call(window, { mode: "readwrite", id: "endgameking-sounds" });
  await saveMeta(META_KEY, h);
  cached = h;
  changed();
  return diskState();
}

/** Asks the browser again for the saved folder (needs a click: browsers forget the permission between visits). */
export async function allowDiskFolder(): Promise<DiskState> {
  const h = await savedHandle();
  if (h) await h.requestPermission?.({ mode: "readwrite" }).catch(() => "denied");
  changed();
  return diskState();
}

export async function forgetDiskFolder(): Promise<void> {
  await deleteMeta(META_KEY);
  cached = null;
  changed();
}

/** The folder when it is ready to write to, else null (every mirror call is a quiet no-op then). */
async function root(): Promise<DirHandle | null> {
  if (!diskSupported()) return null;
  const h = await savedHandle();
  if (!h) return null;
  return (await h.queryPermission?.({ mode: "readwrite" }).catch(() => "denied")) === "granted" ? h : null;
}

async function dirAt(base: DirHandle, kind: LibKind, folder: string, create: boolean): Promise<DirHandle> {
  let d = await base.getDirectoryHandle(KIND_DIR[kind], { create });
  for (const part of folder.split("/").filter(Boolean)) d = await d.getDirectoryHandle(part, { create });
  return d;
}

async function namesIn(d: DirHandle): Promise<string[]> {
  const out: string[] = [];
  for await (const e of d.values()) if (e.kind === "file") out.push(e.name);
  return out;
}

/** Writes a library file into its folder on disk; returns the name it got there, or undefined without a ready folder. Never throws. */
export async function mirrorPut(kind: LibKind, item: Pick<Foldered, "id" | "folder" | "file">, blob: Blob): Promise<string | undefined> {
  try {
    const base = await root();
    if (!base) return undefined;
    const dir = await dirAt(base, kind, item.folder, true);
    const name = diskNameFor(item, await namesIn(dir));
    const w = await (await dir.getFileHandle(name, { create: true })).createWritable();
    await w.write(blob);
    await w.close();
    return name;
  } catch {
    return undefined;
  }
}

/** Removes a library file's copy from disk. Never throws. */
export async function mirrorRemove(kind: LibKind, item: Pick<Foldered, "folder" | "file" | "disk">): Promise<void> {
  try {
    const base = await root();
    if (!base) return;
    await (await dirAt(base, kind, item.folder, false)).removeEntry(item.disk ?? item.file);
  } catch {
    // already gone
  }
}

/** Moves a file to another folder on disk (copy, then remove); returns its new disk name, or undefined when nothing was done. */
export async function mirrorMove(kind: LibKind, item: Pick<Foldered, "id" | "folder" | "file" | "disk">, folder: string): Promise<string | undefined> {
  try {
    const base = await root();
    if (!base) return undefined;
    const from = await dirAt(base, kind, item.folder, false);
    const blob = await (await from.getFileHandle(item.disk ?? item.file)).getFile();
    const name = await mirrorPut(kind, { ...item, folder }, blob);
    if (name) await from.removeEntry(item.disk ?? item.file).catch(() => undefined);
    return name;
  } catch {
    return undefined;
  }
}

/** Makes a folder on disk (so empty folders exist there too). Never throws. */
export async function mirrorFolder(kind: LibKind, folder: string): Promise<void> {
  try {
    const base = await root();
    if (base) await dirAt(base, kind, folder, true);
  } catch {
    // ignore
  }
}

// ---------- sync ----------

/** A file found on disk: its folder inside the library kind's directory, and the file. */
export interface DiskFile {
  folder: string;
  file: File;
}

const AUDIO = /\.(mp3|wav|m4a|ogg|oga|flac|aac|webm|opus)$/i;

async function scan(d: DirHandle, folder: string, out: DiskFile[], depth: number): Promise<void> {
  for await (const e of d.values()) {
    if (e.kind === "directory") {
      if (depth < 6 && !e.name.startsWith(".")) await scan(e as DirHandle, cleanPath(`${folder}/${e.name}`), out, depth + 1);
    } else if (AUDIO.test(e.name)) out.push({ folder, file: await (e as FileEntry).getFile() });
  }
}

/** Every audio file in the kind's folder on disk, with its folder path. Empty list without a ready folder. */
export async function scanDisk(kind: LibKind): Promise<{ files: DiskFile[]; folders: string[] }> {
  const base = await root();
  if (!base) return { files: [], folders: [] };
  const top = await base.getDirectoryHandle(KIND_DIR[kind], { create: true });
  const files: DiskFile[] = [];
  await scan(top, "", files, 0);
  const folders = await listFolders(top, "", 0);
  return { files, folders };
}

async function listFolders(d: DirHandle, folder: string, depth: number): Promise<string[]> {
  const out: string[] = [];
  for await (const e of d.values()) {
    if (e.kind !== "directory" || e.name.startsWith(".") || depth >= 6) continue;
    const path = cleanPath(`${folder}/${e.name}`);
    out.push(path, ...(await listFolders(e as DirHandle, path, depth + 1)));
  }
  return out;
}

/** The tags/favourites file: a map from "folder/diskname" to what the creator set. Missing or damaged = empty. */
export interface SideInfo {
  name?: string;
  tags?: string[];
  fav?: boolean;
}
const sideName = (kind: LibKind) => `.endgameking-${kind}.json`;

export async function readSide(kind: LibKind): Promise<Record<string, SideInfo>> {
  try {
    const base = await root();
    if (!base) return {};
    const raw = JSON.parse(await (await (await base.getFileHandle(sideName(kind))).getFile()).text());
    return raw && typeof raw === "object" && raw.items && typeof raw.items === "object" ? (raw.items as Record<string, SideInfo>) : {};
  } catch {
    return {};
  }
}

export async function writeSide(kind: LibKind, items: Record<string, SideInfo>): Promise<void> {
  try {
    const base = await root();
    if (!base) return;
    const w = await (await base.getFileHandle(sideName(kind), { create: true })).createWritable();
    await w.write(new Blob([JSON.stringify({ version: 1, items })], { type: "application/json" }));
    await w.close();
  } catch {
    // the sounds are safe, only the tags are not written this time
  }
}

export const diskKey = (i: Pick<Foldered, "folder" | "file" | "disk">) => `${i.folder ? `${i.folder}/` : ""}${i.disk ?? i.file}`;

/** What a library needs to sync with the disk (soundLibrary.ts and sfxLibrary.ts each give theirs). */
export interface SyncAdapter<T extends Foldered & { name: string; tags: string[]; fav: boolean }> {
  kind: LibKind;
  load: () => Promise<T[]>;
  blob: (id: string) => Promise<Blob | null>;
  /** Adds files that came from disk (no copy back to disk); the folder of each is its `webkitRelativePath`. */
  addFromDisk: (files: File[]) => Promise<{ added: T[]; failed: string[] }>;
  update: (item: T) => Promise<void>;
  onProgress?: (done: number, total: number, name: string) => void;
}

export interface SyncResult {
  /** New from disk, written to disk, failed to read. */
  imported: number;
  written: number;
  failed: number;
  folders: string[];
}

/**
 * Brings library and disk together: sounds on disk that the library lacks are added (tags and favourites from the side file),
 * sounds only in the library are written to disk, then the side file is rewritten. Nothing is deleted on either side.
 */
export async function syncWithDisk<T extends Foldered & { name: string; tags: string[]; fav: boolean }>(a: SyncAdapter<T>): Promise<SyncResult> {
  const res: SyncResult = { imported: 0, written: 0, failed: 0, folders: [] };
  const base = await root();
  if (!base) return res;
  const [lib, found, side] = await Promise.all([a.load(), scanDisk(a.kind), readSide(a.kind)]);
  res.folders = found.folders;
  const known = new Set(lib.map(diskKey));
  const fresh = found.files.filter((f) => !known.has(`${f.folder ? `${f.folder}/` : ""}${f.file.name}`));
  const named = fresh.map((f) => Object.assign(f.file, { webkitRelativePath: `${f.folder ? `${f.folder}/` : ""}${f.file.name}` }));
  if (named.length) {
    const r = await a.addFromDisk(named);
    res.imported = r.added.length;
    res.failed += r.failed.length;
    for (const s of r.added) {
      const info = side[diskKey({ ...s, disk: s.file })];
      if (info) await a.update({ ...s, name: info.name || s.name, tags: info.tags ?? s.tags, fav: info.fav ?? s.fav });
    }
  }
  const onDisk = new Set(found.files.map((f) => `${f.folder ? `${f.folder}/` : ""}${f.file.name}`));
  for (const s of await a.load()) {
    if (onDisk.has(diskKey(s))) continue;
    const blob = await a.blob(s.id);
    if (!blob) continue;
    const disk = await mirrorPut(a.kind, s, blob);
    if (disk) {
      res.written++;
      if (disk !== s.disk) await a.update({ ...s, disk });
    } else res.failed++;
  }
  const items: Record<string, SideInfo> = {};
  for (const s of await a.load()) items[diskKey(s)] = { name: s.name, tags: s.tags, fav: s.fav };
  await writeSide(a.kind, items);
  changed();
  return res;
}

/** Keeps the side file current after the creator changed names, tags or favourites (called by the libraries after an update). */
export async function refreshSide<T extends Foldered & { name: string; tags: string[]; fav: boolean }>(kind: LibKind, list: T[]): Promise<void> {
  const items: Record<string, SideInfo> = {};
  for (const s of list) items[diskKey(s)] = { name: s.name, tags: s.tags, fav: s.fav };
  await writeSide(kind, items);
}

export { folderOfRelative };

/** Uses a folder handle without asking the browser (tests and the restored saved handle). */
export function attachDiskHandle(h: unknown): void {
  cached = h as DirHandle;
}
