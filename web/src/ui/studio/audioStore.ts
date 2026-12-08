// Voice recordings and own music files are too big for localStorage, so they
// live in IndexedDB, one record per project and kind. They stay in this browser.
const DB = "schach.studio.audio";
const STORE = "clips";

// "voicesrc" = the whole voice file the scenes cut their own pieces from (Scene.voiceCut); "voice" = one finished voice track.
export type ClipKind = "music" | "voice" | "voicesrc";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

const key = (projectId: string, kind: ClipKind) => `${projectId}:${kind}`;

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const req = fn(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result as T);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

export async function saveClip(projectId: string, kind: ClipKind, blob: Blob): Promise<void> {
  await run("readwrite", (s) => s.put(blob, key(projectId, kind)));
}

export async function loadClip(projectId: string, kind: ClipKind): Promise<Blob | null> {
  try {
    return ((await run<Blob | undefined>("readonly", (s) => s.get(key(projectId, kind)))) ?? null) as Blob | null;
  } catch {
    return null;
  }
}

export async function deleteClip(projectId: string, kind: ClipKind): Promise<void> {
  try {
    await run("readwrite", (s) => s.delete(key(projectId, kind)));
  } catch {
    // nothing stored
  }
}

// Pictures for overlays live in the same store under "img:<id>". The id is not tied to one project: a duplicated
// project shows the same picture without a copy, so a picture is only deleted when no project uses it any more.
const assetKey = (id: string) => `img:${id}`;

export async function saveAsset(id: string, blob: Blob): Promise<void> {
  await run("readwrite", (s) => s.put(blob, assetKey(id)));
}

export async function loadAsset(id: string): Promise<Blob | null> {
  try {
    return ((await run<Blob | undefined>("readonly", (s) => s.get(assetKey(id)))) ?? null) as Blob | null;
  } catch {
    return null;
  }
}

export async function deleteAsset(id: string): Promise<void> {
  try {
    await run("readwrite", (s) => s.delete(assetKey(id)));
  } catch {
    // nothing stored
  }
}

/** Deletes stored pictures that no project uses any more (removing a picture keeps its file, so undo can bring it back). */
export async function sweepAssets(used: Set<string>): Promise<void> {
  try {
    const keys = await run<IDBValidKey[]>("readonly", (s) => s.getAllKeys());
    const stale = keys.map(String).filter((k) => k.startsWith("img:") && !used.has(k.slice(4)));
    for (const k of stale) await run("readwrite", (s) => s.delete(k));
  } catch {
    // no store yet
  }
}

// ---- sound library: the creator's recurring songs, kept for every project. The file lives under "snd:<id>", its details
// (name, tags, the beat analysis) under "sndinfo:<id>", so the list loads without reading thirty songs.
const soundKey = (id: string) => `snd:${id}`;
const infoKey = (id: string) => `sndinfo:${id}`;

async function many(fn: (s: IDBObjectStore) => void): Promise<void> {
  const db = await open();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

/** Stores a song and its details together: either both are kept or neither. */
export async function saveSound(id: string, blob: Blob, info: unknown): Promise<void> {
  await many((s) => {
    s.put(blob, soundKey(id));
    s.put(info, infoKey(id));
  });
}

export async function saveSoundInfo(id: string, info: unknown): Promise<void> {
  await run("readwrite", (s) => s.put(info, infoKey(id)));
}

export async function loadSound(id: string): Promise<Blob | null> {
  try {
    return ((await run<Blob | undefined>("readonly", (s) => s.get(soundKey(id)))) ?? null) as Blob | null;
  } catch {
    return null;
  }
}

/** The details of every stored song (unchecked, see soundLibrary.ts normalizeSound). */
export async function listSoundInfos(): Promise<unknown[]> {
  try {
    return await run<unknown[]>("readonly", (s) => s.getAll(IDBKeyRange.bound("sndinfo:", "sndinfo:￿")));
  } catch {
    return [];
  }
}

export async function deleteSound(id: string): Promise<void> {
  try {
    await many((s) => {
      s.delete(soundKey(id));
      s.delete(infoKey(id));
    });
  } catch {
    // nothing stored
  }
}

// The creator's own sound effects (any short audio file) live under "sfx:<id>", shared between projects like pictures.
const sfxKey = (id: string) => `sfx:${id}`;

export async function saveSfxClip(id: string, blob: Blob): Promise<void> {
  await run("readwrite", (s) => s.put(blob, sfxKey(id)));
}

export async function loadSfxClip(id: string): Promise<Blob | null> {
  try {
    return ((await run<Blob | undefined>("readonly", (s) => s.get(sfxKey(id)))) ?? null) as Blob | null;
  } catch {
    return null;
  }
}

// The sound-effect library (sfxLibrary.ts): the file is the same "sfx:<id>" record the timeline cues read, its details
// (name, folder, category tags, length) live under "sfxinfo:<id>" so the list loads without reading hundreds of clips.
const sfxInfoKey = (id: string) => `sfxinfo:${id}`;

/** Stores a library effect and its details together: either both are kept or neither. */
export async function saveSfxSound(id: string, blob: Blob, info: unknown): Promise<void> {
  await many((s) => {
    s.put(blob, sfxKey(id));
    s.put(info, sfxInfoKey(id));
  });
}

export async function saveSfxInfo(id: string, info: unknown): Promise<void> {
  await run("readwrite", (s) => s.put(info, sfxInfoKey(id)));
}

/** The details of every library effect (unchecked, see sfxLibrary.ts normalizeSfx). */
export async function listSfxInfos(): Promise<unknown[]> {
  try {
    return await run<unknown[]>("readonly", (s) => s.getAll(IDBKeyRange.bound("sfxinfo:", "sfxinfo:￿")));
  } catch {
    return [];
  }
}

export async function deleteSfxSound(id: string): Promise<void> {
  try {
    await many((s) => {
      s.delete(sfxKey(id));
      s.delete(sfxInfoKey(id));
    });
  } catch {
    // nothing stored
  }
}

// Small settings that cannot live in localStorage because they are not text: the handle of the folder on the computer where the
// sound libraries are kept (diskSync.ts), under "meta:<name>".
export async function saveMeta(name: string, value: unknown): Promise<void> {
  await run("readwrite", (s) => s.put(value, `meta:${name}`));
}

export async function loadMeta<T>(name: string): Promise<T | null> {
  try {
    return ((await run<T | undefined>("readonly", (s) => s.get(`meta:${name}`))) ?? null) as T | null;
  } catch {
    return null;
  }
}

export async function deleteMeta(name: string): Promise<void> {
  try {
    await run("readwrite", (s) => s.delete(`meta:${name}`));
  } catch {
    // nothing stored
  }
}

// The media library (media/mediaLibrary.ts): the creator's own films, sound files and pictures, kept for every project. The file
// lives under "media:<id>", its details (kind, length, size, thumbnail, waveform) under "mediainfo:<id>", so the library opens
// without reading every film.
const mediaKey = (id: string) => `media:${id}`;
const mediaInfoKey = (id: string) => `mediainfo:${id}`;

/** Stores a media file and its details together: either both are kept or neither. */
export async function saveMediaFile(id: string, blob: Blob, info: unknown): Promise<void> {
  await many((s) => {
    s.put(blob, mediaKey(id));
    s.put(info, mediaInfoKey(id));
  });
}

export async function saveMediaInfo(id: string, info: unknown): Promise<void> {
  await run("readwrite", (s) => s.put(info, mediaInfoKey(id)));
}

export async function loadMediaFile(id: string): Promise<Blob | null> {
  try {
    return ((await run<Blob | undefined>("readonly", (s) => s.get(mediaKey(id)))) ?? null) as Blob | null;
  } catch {
    return null;
  }
}

/** The details of every library file (unchecked, see mediaLibrary.ts normalizeMedia). */
export async function listMediaInfos(): Promise<unknown[]> {
  try {
    return await run<unknown[]>("readonly", (s) => s.getAll(IDBKeyRange.bound("mediainfo:", "mediainfo:￿")));
  } catch {
    return [];
  }
}

/** Removes details and, when `file` is set, the stored file too (a part of a file shares its parent's file). */
export async function deleteMediaEntry(id: string, file: boolean): Promise<void> {
  try {
    await many((s) => {
      if (file) s.delete(mediaKey(id));
      s.delete(mediaInfoKey(id));
    });
  } catch {
    // nothing stored
  }
}
