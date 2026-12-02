// When a new app version may replace the running page. A reload must never
// cut off work: a running analysis, a video export or text being typed. Work
// that cannot be seen from the page itself registers a hold here; the update
// module (appUpdate.ts) asks canAutoApply() before reloading on its own.

export type HoldReason = "analysis" | "export";

const holds = new Map<HoldReason, number>();
const changeListeners = new Set<() => void>();

/** Marks work that a reload would cut off; call the returned function when it ends. */
export function holdUpdates(reason: HoldReason): () => void {
  holds.set(reason, (holds.get(reason) ?? 0) + 1);
  changeListeners.forEach((l) => l());
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const left = (holds.get(reason) ?? 1) - 1;
    if (left > 0) holds.set(reason, left);
    else holds.delete(reason);
    changeListeners.forEach((l) => l());
  };
}

export async function withUpdateHold<T>(reason: HoldReason, work: () => Promise<T>): Promise<T> {
  const release = holdUpdates(reason);
  try {
    return await work();
  } finally {
    release();
  }
}

export function isHeld(reason?: HoldReason): boolean {
  return reason ? holds.has(reason) : holds.size > 0;
}

/** Called whenever a hold starts or ends, so a waiting update can go in once all have ended. */
export function onHoldsChanged(cb: () => void): () => void {
  changeListeners.add(cb);
  return () => changeListeners.delete(cb);
}

/** What just happened when the update module considers reloading. */
export type UpdateTrigger =
  /** The new version finished downloading. */
  | "found"
  /** The user left the tab or app (switched away, locked the phone). */
  | "hidden"
  /** The user opened another page inside the app. */
  | "navigate";

export interface UpdateContext {
  trigger: UpdateTrigger;
  /** The page is not visible right now. */
  hidden: boolean;
  /** The user has tapped or typed since this page loaded. */
  interacted: boolean;
  /** Some work would be cut off (holds, the video studio, text being typed). */
  busy: boolean;
}

/**
 * Whether the new version may load without asking. It goes in at moments the
 * user does not notice or expects a page change anyway: right after opening
 * the app (before the first tap), while the app is in the background, or when
 * the user moves to another page. Otherwise a small notice offers it.
 */
export function canAutoApply(ctx: UpdateContext): boolean {
  if (ctx.busy) return false;
  if (ctx.hidden) return true;
  switch (ctx.trigger) {
    case "found":
      return !ctx.interacted;
    case "navigate":
      return true;
    case "hidden":
      return ctx.hidden;
  }
}
