// The main pages stay mounted (hidden) after a visit, so going back to one
// shows it at once instead of building it again (see App). All statistics
// views share one page.
import type { Route } from "./router";

const KEPT = ["home", "games", "profile", "development", "players", "trophies", "openings", "training"] as const;
export type Slot = (typeof KEPT)[number];
export type Kept = Partial<Record<Slot, Route>>;

/** The kept page a view lives on, or null for pages built fresh each time (play, analysis, settings …). */
export function slotOf(view: Route["view"]): Slot | null {
  if (view === "insights" || view === "moves") return "profile";
  return (KEPT as readonly string[]).includes(view) ? (view as Slot) : null;
}

/** Only the page on screen stays; the same object back when nothing is dropped. */
export function dropHidden(kept: Kept, shown: Slot | null): Kept {
  const only: Kept = shown && kept[shown] ? { [shown]: kept[shown] } : {};
  return Object.keys(kept).length === Object.keys(only).length ? kept : only;
}
