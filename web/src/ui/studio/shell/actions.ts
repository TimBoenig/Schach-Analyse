// One list of everything the editor can do, as in a desktop editing program: the menu bar, the tool bar, the
// right-click menus and the keyboard all run the same actions. Each part of the studio (timeline, effects,
// media library) contributes its own actions; StudioView merges them in order and the last action with an id
// wins, so a part can take over a default (for example copy and paste of timeline clips instead of scenes).
// The keys come from the keymap (keymap.ts), never from the action itself, so the user can change them. Pure.
import type { IconName } from "../studioIcons";

export type MenuId = "file" | "edit" | "view" | "title" | "scene" | "clip" | "timeline" | "help";

export const MENUS: MenuId[] = ["file", "edit", "view", "title", "scene", "clip", "timeline", "help"];

export interface StudioAction {
  /** Stable id: the keymap and the user's own keys refer to it. */
  id: string;
  label: string;
  /** Menu bar entry it belongs to; without one it lives only on the keyboard (and in the shortcut list). */
  menu?: MenuId;
  /** Entries with another group get a separator between them; groups keep the order of their first entry. */
  group?: string;
  /** Sub-menu title inside the menu (one level deep, like "Docks" under "Ansicht"). */
  sub?: string;
  run: () => void;
  enabled?: boolean;
  /** A toggle shows a tick when true (snapping, docks, safe zone). */
  checked?: boolean;
  icon?: IconName;
  desc?: string;
  /** Also runs while a text field has the focus (only for combinations with Ctrl, like undo or save). */
  inInput?: boolean;
  /** Runs again while the key is held (frame steps, nudges). */
  repeat?: boolean;
}

/** Later actions replace earlier ones with the same id, in the place of the first one. */
export function mergeActions(...lists: (StudioAction[] | null | undefined)[]): StudioAction[] {
  const out: StudioAction[] = [];
  const at = new Map<string, number>();
  for (const list of lists) {
    for (const a of list ?? []) {
      const i = at.get(a.id);
      if (i === undefined) {
        at.set(a.id, out.length);
        out.push(a);
      } else out[i] = a;
    }
  }
  return out;
}

export interface MenuEntry {
  kind: "action";
  action: StudioAction;
}
export interface MenuSep {
  kind: "sep";
}
export interface MenuSub {
  kind: "sub";
  label: string;
  entries: (MenuEntry | MenuSep)[];
}
export type MenuRow = MenuEntry | MenuSep | MenuSub;

/** Rows of one menu: grouped, separated, with sub-menus in the place of their first entry. Pure. */
export function menuRows(actions: StudioAction[], menu: MenuId): MenuRow[] {
  const mine = actions.filter((a) => a.menu === menu);
  const groups: string[] = [];
  for (const a of mine) if (!groups.includes(a.group ?? "")) groups.push(a.group ?? "");
  const rows: MenuRow[] = [];
  for (const g of groups) {
    if (rows.length) rows.push({ kind: "sep" });
    const subs = new Map<string, MenuSub>();
    for (const a of mine.filter((x) => (x.group ?? "") === g)) {
      if (!a.sub) {
        rows.push({ kind: "action", action: a });
        continue;
      }
      let sub = subs.get(a.sub);
      if (!sub) {
        sub = { kind: "sub", label: a.sub, entries: [] };
        subs.set(a.sub, sub);
        rows.push(sub);
      }
      sub.entries.push({ kind: "action", action: a });
    }
  }
  return rows;
}
