// After a deploy, a page that was opened before it may ask for code files
// (page chunks) that no longer exist: their names carry a content hash and the
// new build has other ones. Instead of an error page, the app reloads once and
// gets the current version. A short guard stops a reload loop when the files
// are really unreachable (offline without the service worker cache).

const KEY = "schach.chunkReload";
const GUARD_MS = 60_000;

const CHUNK_ERROR =
  /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Unable to preload CSS|Loading (CSS )?chunk .* failed|is not a valid JavaScript MIME type/i;

export function isChunkError(e: unknown): boolean {
  const message = e instanceof Error ? e.message : typeof e === "string" ? e : "";
  return CHUNK_ERROR.test(message);
}

/** Whether a reload is allowed now (none in the last minute); records it if so. */
export function claimChunkReload(now = Date.now()): boolean {
  return claimReloadSlot(KEY, now);
}

/** Loop guard for automatic reloads: at most one per minute and reason (key) in this tab. */
export function claimReloadSlot(key: string, now = Date.now()): boolean {
  try {
    const last = Number(sessionStorage.getItem(key) || 0);
    if (now - last < GUARD_MS) return false;
    sessionStorage.setItem(key, String(now));
    return true;
  } catch {
    // Storage blocked: without the guard a loop is possible, so do not reload.
    return false;
  }
}

/** Waits until `reg` has a downloaded new version, or gives up after `ms`. */
function waitForWaiting(reg: ServiceWorkerRegistration, ms: number): Promise<ServiceWorker | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(reg.waiting), ms);
    const check = () => {
      const sw = reg.installing;
      if (reg.waiting || !sw) {
        clearTimeout(timer);
        resolve(reg.waiting);
        return;
      }
      sw.addEventListener("statechange", check, { once: true });
    };
    check();
  });
}

/** Reloads into the current version, activating a downloaded update first. */
async function reloadToCurrent(): Promise<void> {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) {
      // The page is older than the server. If the service worker has not even
      // noticed the new version yet, a plain reload would bring back the same
      // old page from its cache: ask the server first.
      if (!reg.waiting && !reg.installing) await Promise.race([reg.update().catch(() => undefined), new Promise((r) => setTimeout(r, 5000))]);
      const waiting = await waitForWaiting(reg, 20_000);
      if (waiting) {
        // The old service worker would serve the old files again: let the new one take over first.
        const done = new Promise<void>((resolve) => {
          navigator.serviceWorker.addEventListener("controllerchange", () => resolve(), { once: true });
          setTimeout(resolve, 3000);
        });
        waiting.postMessage({ type: "SKIP_WAITING" });
        await done;
      }
    }
  } catch {
    // No service worker: a plain reload fetches the new page.
  }
  location.reload();
}

/**
 * Last resort when a reload did not help within the guard time: the service
 * worker's cache itself is broken (a phone evicted part of it). Without the
 * worker the next load comes straight from the server, which registers a
 * fresh one. Once per guard time, like the reload.
 */
async function resetServiceWorker(): Promise<void> {
  try {
    const regs = (await navigator.serviceWorker?.getRegistrations()) ?? [];
    await Promise.all(regs.map((r) => r.unregister()));
  } catch {
    // Nothing to reset.
  }
  location.reload();
}

/** Handles a failed code download: true when the page reloads to fix it. */
export function recoverFromChunkError(e: unknown): boolean {
  if (!isChunkError(e)) return false;
  if (claimChunkReload()) {
    void reloadToCurrent();
    return true;
  }
  if (typeof navigator !== "undefined" && navigator.serviceWorker && claimReloadSlot("schach.chunkReset")) {
    void resetServiceWorker();
    return true;
  }
  return false;
}

/** Catches chunk errors that no caller handles (preloads, stray dynamic imports). */
export function initChunkRecovery(): void {
  window.addEventListener("vite:preloadError", (event) => {
    const payload = (event as Event & { payload?: unknown }).payload;
    if (recoverFromChunkError(payload ?? new Error("Unable to preload CSS"))) event.preventDefault();
  });
  window.addEventListener("unhandledrejection", (event) => {
    if (recoverFromChunkError(event.reason)) event.preventDefault();
  });
}
