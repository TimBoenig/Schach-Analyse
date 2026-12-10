// Finished profiles kept on the device between visits. Building a profile from
// a thousand analysed games takes a second on a PC and ten or more on a phone,
// and it used to start from zero on every page load, so the start page,
// statistics and training sat on skeletons each time the app was opened. The
// key names everything a profile depends on (the games' versions, filters,
// language, day and app build), so an entry is only reused when the result
// would be the same. Its own database: the synced one keeps its schema, and
// this one can be thrown away at any time.
const DB_NAME = "schach-analyse-profiles";
const STORE = "profiles";
// Enough for own profile in a few filter combinations plus the friends ranking.
const MAX_ENTRIES = 40;

interface Entry {
  key: string;
  at: number;
  value: unknown;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openStore(): Promise<IDBDatabase | null> {
  dbPromise ??= new Promise((resolve) => {
    try {
      // The dev server keeps one file name while the profile code changes under it.
      if (typeof indexedDB === "undefined" || import.meta.env?.MODE === "development") return resolve(null);
      const open = indexedDB.open(DB_NAME, 1);
      open.onupgradeneeded = () => {
        if (!open.result.objectStoreNames.contains(STORE)) open.result.createObjectStore(STORE, { keyPath: "key" }).createIndex("at", "at");
      };
      open.onsuccess = () => resolve(open.result);
      // A missing cache only costs speed.
      open.onerror = () => resolve(null);
      open.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

export async function readStoredProfile<T>(key: string): Promise<T | undefined> {
  const db = await openStore();
  if (!db) return undefined;
  return new Promise((resolve) => {
    try {
      const r = db.transaction(STORE).objectStore(STORE).get(key);
      r.onsuccess = () => resolve((r.result as Entry | undefined)?.value as T | undefined);
      r.onerror = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

export async function writeStoredProfile(key: string, value: unknown): Promise<void> {
  const db = await openStore();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE, "readwrite");
      const store = tx.objectStore(STORE);
      store.put({ key, at: Date.now(), value } satisfies Entry);
      // Drop the oldest entries beyond the limit.
      const count = store.count();
      count.onsuccess = () => {
        let extra = count.result - MAX_ENTRIES;
        if (extra <= 0) return;
        const cursor = store.index("at").openKeyCursor();
        cursor.onsuccess = () => {
          const c = cursor.result;
          if (!c || extra-- <= 0) return;
          store.delete(c.primaryKey);
          c.continue();
        };
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

/** For tests: forget the connection. */
export function resetProfileStore(): void {
  dbPromise = null;
}
