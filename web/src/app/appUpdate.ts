// New versions reach users on their own. The service worker serves the app
// from its cache (fast, offline), so a deploy alone changes nothing on an open
// or freshly opened page: the new version has to be downloaded in the
// background and then swapped in with a reload. This module checks for it
// regularly and swaps it in at a moment that interrupts nothing (see
// updateGate.ts); otherwise a small notice offers "Aktualisieren".
import { registerSW } from "virtual:pwa-register";

import { claimReloadSlot } from "./chunkReload";
import { canAutoApply, isHeld, onHoldsChanged, type UpdateTrigger } from "./updateGate";

// A long-open tab or installed app looks for a new version this often.
const CHECK_EVERY_MS = 10 * 60_000;
// Coming back to the app checks again, but not more often than this.
const RECHECK_ON_RETURN_MS = 60_000;

export interface UpdateState {
  /** A new version is downloaded and waits for a reload. */
  ready: boolean;
  /** A video export runs: the notice stays out of the way until it ends. */
  exporting: boolean;
}

let state: UpdateState = { ready: false, exporting: false };
const listeners = new Set<(s: UpdateState) => void>();
let updateSW: ((reload?: boolean) => Promise<void>) | null = null;
let registration: ServiceWorkerRegistration | null = null;
// The new version already took over (from another tab); this page only needs a reload.
let takenOver = false;
let interacted = false;
let applying = false;
let lastCheck = 0;

function emit(patch: Partial<UpdateState>): void {
  state = { ...state, ...patch };
  listeners.forEach((l) => l(state));
}

export function subscribeUpdate(cb: (s: UpdateState) => void): () => void {
  listeners.add(cb);
  cb(state);
  return () => listeners.delete(cb);
}

/** Text the user is typing (a PGN, a video script) would be lost by a reload. */
function editing(): boolean {
  const el = document.activeElement as HTMLElement | null;
  if (el && (el.isContentEditable || el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && !["button", "checkbox", "radio", "range", "submit"].includes((el as HTMLInputElement).type)))) {
    return true;
  }
  return [...document.querySelectorAll("textarea")].some((t) => t.value.trim().length > 0);
}

function busy(): boolean {
  // The video studio keeps a lot of unsaved state (preview, timeline position, recordings).
  return isHeld() || location.hash.startsWith("#/studio") || editing();
}

function consider(trigger: UpdateTrigger): void {
  if (!state.ready || applying) return;
  if (canAutoApply({ trigger, hidden: document.visibilityState === "hidden", interacted, busy: busy() })) applyUpdate();
}

/** Loads the new version now (the notice's button, or an automatic moment). */
export function applyUpdate(): void {
  if (applying) return;
  applying = true;
  if (takenOver || !updateSW) {
    location.reload();
    return;
  }
  // The waiting service worker takes over and the page reloads on "controlling" (see onNeedReload).
  void updateSW(true);
  // If the switch never reports back, reload anyway, but only once a minute so it cannot loop.
  setTimeout(() => {
    if (claimReloadSlot("schach.updateReload")) location.reload();
    else applying = false;
  }, 5000);
}

function check(): void {
  if (!registration || document.visibilityState !== "visible" || navigator.onLine === false) return;
  lastCheck = Date.now();
  // Fails quietly offline or when the server is briefly unreachable; the next check retries.
  registration.update().catch(() => undefined);
}

export function initAppUpdate(): void {
  const markInteracted = () => (interacted = true);
  window.addEventListener("pointerdown", markInteracted, { once: true, capture: true });
  window.addEventListener("keydown", markInteracted, { once: true, capture: true });

  // A first visit (no worker yet) registers once the page has loaded and gone idle:
  // installing caches the whole app (several MB), which on a phone would compete
  // with the first screen. Returning visits register at once to find updates early.
  const register = () => (updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      emit({ ready: true });
      consider("found");
    },
    // The new version took over (from this page's button or from another tab).
    onNeedReload() {
      takenOver = true;
      if (applying || !busy()) location.reload();
      else emit({ ready: true });
    },
    onRegisteredSW(_url, reg) {
      registration = reg ?? null;
      lastCheck = Date.now();
      setInterval(check, CHECK_EVERY_MS);
    },
  }));
  if (navigator.serviceWorker?.controller) register();
  else whenSettled(register);

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") consider("hidden");
    else if (Date.now() - lastCheck > RECHECK_ON_RETURN_MS) check();
  });
  window.addEventListener("hashchange", () => consider("navigate"));
  window.addEventListener("online", check);
  onHoldsChanged(() => {
    if (state.exporting !== isHeld("export")) emit({ exporting: isHeld("export") });
    // Work ended while the app sat in the background: the waiting version can go in now.
    if (!isHeld()) consider("hidden");
  });
}

/** Runs `fn` after the load event, a short pause and an idle moment. */
function whenSettled(fn: () => void, pauseMs = 4000): void {
  const idle = (cb: () => void) => ("requestIdleCallback" in window ? requestIdleCallback(cb, { timeout: 5000 }) : setTimeout(cb, 0));
  const later = () => setTimeout(() => idle(fn), pauseMs);
  if (document.readyState === "complete") later();
  else window.addEventListener("load", later, { once: true });
}
