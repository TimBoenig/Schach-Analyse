import type { AiExportInput, AiExportResult } from "../domain/aiExport";
import type { ExportInput, FullExport } from "../domain/export";
import type { PlayerProfile } from "../domain/profile";
import type { StoredGame } from "../domain/types";
import type { ProfileRequest } from "./profile.worker";
import { lang, t } from "../i18n";
<<<<<<< HEAD
import { localDay } from "../domain/training/progress";
import { recoverFromChunkError } from "./chunkReload";
import { readStoredProfile, writeStoredProfile } from "./profileStore";
=======
import { recoverFromChunkError } from "./chunkReload";
>>>>>>> origin/master

let worker: Worker | null = null;
let seq = 0;
const pending = new Map<number, { resolve: (r: unknown) => void; reject: (e: Error) => void }>();

// Profile and training both need the same profile; building it costs ~50 ms per
// game, so results are reused until the games or filters change.
const cache = new Map<string, Promise<PlayerProfile>>();
// The friends ranking builds one profile per player, so keep a few more around.
const CACHE_SIZE = 16;

export interface ProfileInput {
  games: StoredGame[];
  usernames: string[];
  format: string;
  date: string;
  color: string;
}

// The game objects the worker already holds, by id. `listGames` hands out the
// same objects until a game is saved again, so identity tells what changed.
const sent = new Map<string, StoredGame>();

function cacheKey(req: ProfileInput): string {
  // Every game's version goes in, not only the newest: a game that arrives by
  // sync keeps its older time stamp, and the stored profile outlives the page.
  let versions = 0;
  for (const g of req.games) versions = (Math.imul(versions, 31) + ((g.updated_at ?? 0) % 1_000_000_007)) | 0;
  return JSON.stringify([req.usernames, req.format, req.date, req.color, req.games.length, versions]);
}

// The stored copy also depends on the day (relative periods, "today"), the
// language of the labels and the app build (the profile code may have changed).
// `import.meta.url` names this file's chunk, whose hash changes with any build
// that changes the worker, since the worker's file name is written into it.
const storedKey = (key: string) => JSON.stringify([key, lang(), localDay(), import.meta.url]);

export function buildProfileInWorker(req: ProfileInput): Promise<PlayerProfile> {
  const key = cacheKey(req);
  const hit = cache.get(key);
  if (hit) return hit;
  const p = (async () => {
    const stored = await readStoredProfile<PlayerProfile>(storedKey(key));
    if (stored) return stored;
    const { games, ...rest } = req;
    const upserts: StoredGame[] = [];
    for (const g of games) {
      if (sent.get(g.id) !== g) {
        upserts.push(g);
        sent.set(g.id, g);
      }
    }
    const msg: Omit<ProfileRequest, "id"> = { ...rest, gameIds: games.map((g) => g.id), upserts };
    const profile = await runInWorker<PlayerProfile>(msg);
    void writeStoredProfile(storedKey(key), profile);
    return profile;
  })();
  cache.set(key, p);
  p.catch(() => cache.delete(key));
  if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value!);
  return p;
}

/** Full export (profile, reviews, training) built off the main thread. */
export function buildExportInWorker(input: ExportInput): Promise<FullExport> {
  return runInWorker<FullExport>({ kind: "export", input });
}

/** Markdown file for AI chats (profile, per-game evidence) built off the main thread. */
export function buildAiExportInWorker(input: AiExportInput): Promise<AiExportResult> {
  return runInWorker<AiExportResult>({ kind: "ai-export", input });
}

// The worker's code is in once it says "ready". Until then a failed download
// (see profile.entry.ts) or a fetch that never ends would leave every waiting
// page on its skeleton; past this time the requests fail instead.
const READY_TIMEOUT_MS = 60_000;

/** Ends the worker and fails what waits on it; the next request starts a fresh one. */
function failWorker(message: string): void {
  worker?.terminate();
  worker = null;
  sent.clear();
  cache.clear();
  for (const p of pending.values()) p.reject(new Error(message));
  pending.clear();
}

function startWorker(): Worker {
  const w = new Worker(new URL("./profile.entry.ts", import.meta.url), { type: "module" });
  let readyTimer: ReturnType<typeof setTimeout> | undefined = setTimeout(() => {
    if (worker === w) failWorker(t("Profil konnte nicht berechnet werden."));
  }, READY_TIMEOUT_MS);
  w.postMessage({ kind: "lang", lang: lang() });
  w.onmessage = (e: MessageEvent<{ id?: number; kind?: string; result?: unknown; error?: string }>) => {
    if (e.data.kind === "ready") {
      clearTimeout(readyTimer);
      readyTimer = undefined;
      return;
    }
    if (e.data.kind === "fatal") {
      clearTimeout(readyTimer);
      if (worker === w) failWorker(t("Profil konnte nicht berechnet werden."));
      // Code from an older version that the server no longer has: reload into the current one.
      recoverFromChunkError(new Error(e.data.error ?? ""));
      return;
    }
    const p = pending.get(e.data.id!);
    if (!p) return;
    pending.delete(e.data.id!);
    if (e.data.result !== undefined) p.resolve(e.data.result);
    else p.reject(new Error(e.data.error ?? t("Profil konnte nicht berechnet werden.")));
  };
  // A crashed worker (out of memory, say) or a missing entry file loses the games it held: start over.
  w.onerror = (e) => {
    e.preventDefault();
    clearTimeout(readyTimer);
    if (worker === w) failWorker(t("Profil konnte nicht berechnet werden."));
  };
  return w;
}

function runInWorker<T>(msg: object): Promise<T> {
  worker ??= startWorker();
  const id = ++seq;
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve: resolve as (r: unknown) => void, reject });
    worker!.postMessage({ ...msg, id });
  });
}
