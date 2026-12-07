// Folders for the sound libraries (effects and music): a folder is a path like "Pack/Impacts" kept on every item. The
// same helpers serve both libraries. Empty folders (made with "Neuer Ordner" before anything is in them) are remembered in
// this browser. Tested in tests/ui/libFolders.test.ts.

export type LibKind = "sfx" | "music" | "media";

/** What a library item needs for folders and for its copy on disk (diskSync.ts). */
export interface Foldered {
  id: string;
  /** Folder path, "" = no folder. */
  folder: string;
  /** Original file name. */
  file: string;
  size: number;
  /** Name of its file inside the folder on disk, when it was written there (differs from `file` on a name clash). */
  disk?: string;
}

const MAX_DEPTH = 6;
const MAX_SEGMENT = 60;

/** A clean folder path: no empty parts, no "..", no characters a disk would refuse. "" for nothing usable. */
export function cleanPath(text: string): string {
  return text
    .split(/[\\/]+/)
    .map((p) => p.replace(/[<>:"|?*\u0000-\u001f]/g, "_").trim())
    .filter((p) => p && p !== "." && p !== "..")
    .slice(0, MAX_DEPTH)
    .map((p) => p.slice(0, MAX_SEGMENT))
    .join("/");
}

/** Folder of a picked file: its relative path without the file name ("Pack/Impacts/hit.wav" -> "Pack/Impacts"). */
export const folderOfRelative = (relative: string): string => cleanPath(relative.split("/").slice(0, -1).join("/"));

export const parentOf = (path: string): string => path.split("/").slice(0, -1).join("/");
export const nameOf = (path: string): string => path.split("/").pop() ?? "";

/** True when an item's folder is `current` or inside it; `null` means everything. */
export const inFolder = (itemFolder: string, current: string | null): boolean => current === null || itemFolder === current || itemFolder.startsWith(`${current}/`);

/** Every folder in use or made empty, with all their parents, sorted. */
export function allFolders(items: Pick<Foldered, "folder">[], empties: string[] = []): string[] {
  const set = new Set<string>();
  for (const p of [...items.map((i) => i.folder), ...empties]) {
    const parts = p.split("/").filter(Boolean);
    for (let i = 1; i <= parts.length; i++) set.add(parts.slice(0, i).join("/"));
  }
  return [...set].sort((a, b) => a.localeCompare(b));
}

/** The folders directly inside `current` (null = top level) with how many items sit in each, deeper ones included. */
export function subfolders(items: Pick<Foldered, "folder">[], empties: string[], current: string | null): { path: string; name: string; n: number }[] {
  const base = current ?? "";
  return allFolders(items, empties)
    .filter((p) => parentOf(p) === base)
    .map((path) => ({ path, name: nameOf(path), n: items.filter((i) => inFolder(i.folder, path)).length }));
}

/** The path as a trail: "A/B" -> [{A}, {A/B}]. */
export const trail = (path: string): { path: string; name: string }[] => path.split("/").filter(Boolean).map((name, i, a) => ({ name, path: a.slice(0, i + 1).join("/") }));

/** New folder path of an item when `from` is renamed or moved to `to`. */
export const renamedFolder = (folder: string, from: string, to: string): string => (folder === from ? to : folder.startsWith(`${from}/`) ? `${to}${folder.slice(from.length)}` : folder);

/** A folder name that is free inside `parent` ("Neu", "Neu 2" ...). */
export function freeName(taken: string[], parent: string, wanted: string): string {
  const clean = cleanPath(wanted).replace(/\//g, "_") || "Folder";
  const used = new Set(taken.filter((p) => parentOf(p) === parent).map((p) => nameOf(p).toLowerCase()));
  let name = clean;
  for (let i = 2; used.has(name.toLowerCase()); i++) name = `${clean} ${i}`;
  return parent ? `${parent}/${name}` : name;
}

/** The file name inside its folder on disk: the original, or with the item id in front when another file of the folder already uses it. */
export function diskNameFor(item: Pick<Foldered, "id" | "file">, taken: string[]): string {
  const lower = new Set(taken.map((n) => n.toLowerCase()));
  const safe = item.file.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").slice(0, 150) || "sound";
  return lower.has(safe.toLowerCase()) ? `${item.id}_${safe}` : safe;
}

// ---------- empty folders, remembered per library ----------

const emptyKey = (kind: LibKind) => `schach.lib.folders.${kind}`;

export function loadEmpties(kind: LibKind): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(emptyKey(kind)) ?? "[]");
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string").map(cleanPath).filter(Boolean).slice(0, 200) : [];
  } catch {
    return [];
  }
}

export function saveEmpties(kind: LibKind, paths: string[]): void {
  try {
    localStorage.setItem(emptyKey(kind), JSON.stringify([...new Set(paths.map(cleanPath).filter(Boolean))].slice(0, 200)));
  } catch {
    // storage blocked: the empty folders last until the page closes only
  }
}
