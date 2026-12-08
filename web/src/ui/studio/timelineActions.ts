// The timeline's actions for the editor's menu bar, tool bar and keyboard (shell/actions.ts StudioAction shape):
// razor, snapping, slicing, ripple delete, gaps, tracks, markers, zoom, selection, nudging and the clipboard,
// with the ids and default keys of a desktop editing program. EditTimeline fills a TimelineApi; this file only
// turns it into actions, so it stays free of the DOM.
import type { SliceMode } from "./trackOps";
import type { TrackKind } from "./tracks";
import { t } from "../../i18n";

/** What EditTimeline offers to the outside (filled into `apiRef`). */
export interface TimelineApi {
  isRazor(): boolean;
  setRazor(on: boolean): void;
  isSnapping(): boolean;
  setSnapping(on: boolean): void;
  isRipple(): boolean;
  setRipple(on: boolean): void;
  hasSelection(): boolean;
  canPaste(): boolean;
  slice(mode: SliceMode, all: boolean, ripple: boolean): void;
  deleteSelection(ripple: boolean): void;
  removeGap(): void;
  addTrack(kind: TrackKind): void;
  toggleMarker(): void;
  stepMarker(dir: 1 | -1): void;
  stepEdit(dir: 1 | -1): void;
  zoom(factor: number): void;
  zoomFit(): void;
  centerPlayhead(): void;
  selectAtPlayhead(extend: boolean): void;
  selectAll(): void;
  selectNone(): void;
  selectEdge(edge: "start" | "end"): void;
  nudge(frames: number): void;
  copy(): void;
  cut(): void;
  paste(): void;
  duplicate(): void;
  alignSelection(side: "left" | "right"): void;
}

/** Same shape as shell/actions.ts StudioAction (kept structural so the timeline does not depend on the shell). */
export interface TimelineAction {
  id: string;
  label: string;
  menu?: "edit" | "view" | "timeline" | "clip";
  group?: string;
  sub?: string;
  run: () => void;
  enabled?: boolean;
  checked?: boolean;
  desc?: string;
  repeat?: boolean;
}

/** Default keys of the timeline actions, as in the shell's keymap; used by the timeline itself while it has the focus. */
export const TIMELINE_KEYS: Record<string, string[]> = {
  razor: ["C", "B", "R"],
  snapping: ["S"],
  sliceAll: ["Ctrl+Shift+K"],
  sliceSelected: ["Ctrl+K"],
  sliceKeepLeft: ["Ctrl+J"],
  sliceKeepRight: ["Ctrl+L"],
  rippleSliceLeft: ["W"],
  rippleSliceRight: ["Q"],
  deleteItem: ["Delete", "Backspace"],
  rippleDelete: ["Shift+Delete", "Shift+Backspace"],
  addMarker: ["M"],
  prevMarker: ["Ctrl+Shift+M", "Alt+Left"],
  nextMarker: ["Shift+M", "Alt+Right"],
  prevEdit: ["Up"],
  nextEdit: ["Down"],
  zoomIn: ["=", "+", "Ctrl+="],
  zoomOut: ["-", "Ctrl+-"],
  zoomFit: ["\\", "Shift+\\", "0"],
  centerPlayhead: ["Shift+C"],
  selectAtPlayhead: ["D"],
  extendAtPlayhead: ["Ctrl+Shift+D"],
  selectLeftEdge: ["["],
  selectRightEdge: ["]"],
  nudgeLeft: [","],
  nudgeRight: ["."],
  nudgeLeftBig: ["Shift+,", "<"],
  nudgeRightBig: ["Shift+.", ">"],
  copy: ["Ctrl+C"],
  cut: ["Ctrl+X"],
  paste: ["Ctrl+V"],
  duplicate: ["Ctrl+Shift+/", "Ctrl+D"],
  selectAll: ["Ctrl+A"],
  selectNone: ["Ctrl+Shift+A", "Escape"],
};

export function timelineActions(api: TimelineApi): TimelineAction[] {
  const sel = api.hasSelection();
  return [
    { id: "razor", label: t("Rasierklinge"), menu: "timeline", group: "tools", run: () => api.setRazor(!api.isRazor()), checked: api.isRazor(), desc: t("Ein Klick schneidet den Clip an dieser Stelle") },
    { id: "snapping", label: t("Einrasten"), menu: "timeline", group: "tools", run: () => api.setSnapping(!api.isSnapping()), checked: api.isSnapping(), desc: t("Kanten springen an Clips, Marker und den Abspielkopf") },
    { id: "rippleMode", label: t("Ripple-Modus"), menu: "timeline", group: "tools", run: () => api.setRipple(!api.isRipple()), checked: api.isRipple(), desc: t("Löschen und Schneiden schließen die Lücke dahinter") },
    { id: "sliceSelected", label: t("Auswahl teilen (beide Seiten)"), menu: "timeline", group: "slice", run: () => api.slice("both", false, false), enabled: sel },
    { id: "sliceKeepLeft", label: t("Auswahl teilen, linke Seite behalten"), menu: "timeline", group: "slice", run: () => api.slice("left", false, false), enabled: sel },
    { id: "sliceKeepRight", label: t("Auswahl teilen, rechte Seite behalten"), menu: "timeline", group: "slice", run: () => api.slice("right", false, false), enabled: sel },
    { id: "sliceAll", label: t("Alles am Abspielkopf teilen"), menu: "timeline", group: "slice", run: () => api.slice("both", true, false) },
    { id: "rippleSliceLeft", label: t("Teilen, links behalten (Ripple)"), menu: "timeline", group: "slice", run: () => api.slice("left", !sel, true) },
    { id: "rippleSliceRight", label: t("Teilen, rechts behalten (Ripple)"), menu: "timeline", group: "slice", run: () => api.slice("right", !sel, true) },
    { id: "deleteItem", label: t("Löschen"), menu: "edit", group: "delete", run: () => api.deleteSelection(api.isRipple()), enabled: sel },
    { id: "rippleDelete", label: t("Ripple-Löschen"), menu: "edit", group: "delete", run: () => api.deleteSelection(true), enabled: sel },
    { id: "removeGap", label: t("Lücke am Abspielkopf entfernen"), menu: "timeline", group: "gap", run: () => api.removeGap() },
    { id: "alignLeft", label: t("Links ausrichten"), menu: "timeline", group: "gap", run: () => api.alignSelection("left"), enabled: sel },
    { id: "alignRight", label: t("Rechts ausrichten"), menu: "timeline", group: "gap", run: () => api.alignSelection("right"), enabled: sel },
    { id: "addTrack", label: t("Videospur hinzufügen"), menu: "timeline", group: "track", run: () => api.addTrack("video") },
    { id: "addAudioTrack", label: t("Audiospur hinzufügen"), menu: "timeline", group: "track", run: () => api.addTrack("audio") },
    { id: "addMarker", label: t("Marker setzen / entfernen"), menu: "timeline", group: "marker", run: () => api.toggleMarker() },
    { id: "prevMarker", label: t("Vorheriger Marker"), menu: "timeline", group: "marker", run: () => api.stepMarker(-1) },
    { id: "nextMarker", label: t("Nächster Marker"), menu: "timeline", group: "marker", run: () => api.stepMarker(1) },
    { id: "prevEdit", label: t("Vorheriger Schnittpunkt"), menu: "timeline", group: "marker", run: () => api.stepEdit(-1), repeat: true },
    { id: "nextEdit", label: t("Nächster Schnittpunkt"), menu: "timeline", group: "marker", run: () => api.stepEdit(1), repeat: true },
    { id: "zoomIn", label: t("Hineinzoomen"), menu: "view", group: "zoom", run: () => api.zoom(1.5), repeat: true },
    { id: "zoomOut", label: t("Herauszoomen"), menu: "view", group: "zoom", run: () => api.zoom(1 / 1.5), repeat: true },
    { id: "zoomFit", label: t("Ganzes Video zeigen"), menu: "view", group: "zoom", run: () => api.zoomFit() },
    { id: "centerPlayhead", label: t("Auf Abspielkopf zentrieren"), menu: "view", group: "zoom", run: () => api.centerPlayhead() },
    { id: "selectAtPlayhead", label: t("Clips am Abspielkopf auswählen"), menu: "edit", group: "select", run: () => api.selectAtPlayhead(false) },
    { id: "extendAtPlayhead", label: t("Clips am Abspielkopf dazunehmen"), menu: "edit", group: "select", run: () => api.selectAtPlayhead(true) },
    { id: "selectAll", label: t("Alles auswählen"), menu: "edit", group: "select", run: () => api.selectAll() },
    { id: "selectNone", label: t("Nichts auswählen"), menu: "edit", group: "select", run: () => api.selectNone(), enabled: sel },
    { id: "selectLeftEdge", label: t("Linke Kante wählen"), group: "select", run: () => api.selectEdge("start"), enabled: sel },
    { id: "selectRightEdge", label: t("Rechte Kante wählen"), group: "select", run: () => api.selectEdge("end"), enabled: sel },
    { id: "nudgeLeft", label: t("Einen Frame nach links"), menu: "clip", group: "nudge", run: () => api.nudge(-1), enabled: sel, repeat: true },
    { id: "nudgeRight", label: t("Einen Frame nach rechts"), menu: "clip", group: "nudge", run: () => api.nudge(1), enabled: sel, repeat: true },
    { id: "nudgeLeftBig", label: t("Fünf Frames nach links"), menu: "clip", group: "nudge", run: () => api.nudge(-5), enabled: sel, repeat: true },
    { id: "nudgeRightBig", label: t("Fünf Frames nach rechts"), menu: "clip", group: "nudge", run: () => api.nudge(5), enabled: sel, repeat: true },
    { id: "copy", label: t("Kopieren"), menu: "edit", group: "clipboard", run: () => api.copy(), enabled: sel },
    { id: "cut", label: t("Ausschneiden"), menu: "edit", group: "clipboard", run: () => api.cut(), enabled: sel },
    { id: "paste", label: t("Einfügen"), menu: "edit", group: "clipboard", run: () => api.paste(), enabled: api.canPaste() },
    { id: "duplicate", label: t("Duplizieren"), menu: "edit", group: "clipboard", run: () => api.duplicate(), enabled: sel },
  ];
}

/** Does a key event match a key name like "Ctrl+Shift+K", "Shift+Delete", "Alt+Left" or "\\"? */
export function keyMatches(e: Pick<KeyboardEvent, "key" | "code" | "ctrlKey" | "metaKey" | "shiftKey" | "altKey">, spec: string): boolean {
  const parts = spec.split("+");
  // "+" itself and "Ctrl+=" style specs: the last part is the key, an empty last part means "+".
  let key = parts.pop() ?? "";
  if (key === "" && spec.endsWith("+")) {
    key = "+";
    if (parts.at(-1) === "") parts.pop();
  }
  const ctrl = parts.includes("Ctrl");
  const shift = parts.includes("Shift");
  const alt = parts.includes("Alt");
  if ((e.ctrlKey || e.metaKey) !== ctrl || e.altKey !== alt) return false;
  const named: Record<string, string> = { Left: "ArrowLeft", Right: "ArrowRight", Up: "ArrowUp", Down: "ArrowDown" };
  const want = named[key] ?? key;
  if (want.length === 1 && /[A-Za-z]/.test(want)) return e.shiftKey === shift && e.code === `Key${want.toUpperCase()}`;
  // Punctuation: Shift changes the character on most layouts ("," becomes "<"), so compare the code as well.
  const codes: Record<string, string> = { ",": "Comma", ".": "Period", "[": "BracketLeft", "]": "BracketRight", "\\": "Backslash", "/": "Slash", "=": "Equal", "-": "Minus", "0": "Digit0" };
  if (codes[want]) return e.shiftKey === shift && (e.code === codes[want] || (!shift && e.key === want));
  if (want.length === 1) return e.key === want;
  return e.shiftKey === shift && e.key === want;
}
