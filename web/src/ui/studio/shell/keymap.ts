// The editor's keyboard plan. The defaults follow the shortcuts of the big desktop editing programs (OpenShot's
// keyboard preferences above all: J/K/L shuttle, C razor, S snapping, Ctrl+K split, Shift+Delete ripple delete,
// M marker, Shift+1/3/7/8 dock focus), adapted where a browser reserves a key (Ctrl+N, Ctrl+T and Ctrl+W never
// reach a web page, so those actions get a second key). The user can change any key in the shortcut dialog;
// the changes live in this browser only. Pure apart from load/save.
import { t } from "../../../i18n";
import type { StudioAction } from "./actions";

export type Keymap = Record<string, string[]>;

export const KEYS_STORAGE = "schach.studio.keys";

/** Default keys per action id. An id may belong to another part of the studio (timeline, effects, media). */
export const DEFAULT_KEYS: Keymap = {
  // file
  newVideo: ["Ctrl+N", "Ctrl+Alt+N"],
  quickVideo: ["Ctrl+Shift+N"],
  aiImport: ["Ctrl+Alt+K"],
  openFile: ["Ctrl+O"],
  save: ["Ctrl+S"],
  saveAs: ["Ctrl+Shift+S"],
  importFiles: ["Ctrl+I"],
  profile: ["Ctrl+Alt+P"],
  saveFrame: ["Shift+E"],
  exportVideo: ["Ctrl+E", "Ctrl+M"],
  exportFiles: ["Ctrl+Shift+E"],
  previewFile: ["Alt+P"],
  fileProperties: ["Alt+I"],
  // edit
  undo: ["Ctrl+Z"],
  redo: ["Ctrl+Shift+Z"],
  copy: ["Ctrl+C"],
  cut: ["Ctrl+X"],
  paste: ["Ctrl+V"],
  duplicate: ["Ctrl+Shift+/", "Ctrl+D"],
  deleteItem: ["Delete", "Backspace"],
  selectAll: ["Ctrl+A"],
  selectNone: ["Ctrl+Shift+A"],
  clearHistory: ["Ctrl+Shift+H"],
  preferences: ["Ctrl+P"],
  // view
  simpleView: ["Alt+Shift+0"],
  advancedView: ["Alt+Shift+1"],
  previewView: ["Alt+Shift+2"],
  toggleToolbar: ["Ctrl+Shift+B"],
  fullscreen: ["F11"],
  properties: ["U"],
  focusProjectFiles: ["Shift+1"],
  focusPreview: ["Shift+2"],
  focusTimeline: ["Shift+3"],
  focusTransitions: ["Shift+7"],
  focusEffects: ["Shift+8"],
  focusHistory: ["Shift+9"],
  // title
  addTitle: ["Ctrl+T", "Ctrl+Alt+T"],
  addText: ["Shift+T"],
  editTitle: ["Alt+T"],
  // scene
  newScene: ["Ctrl+Enter"],
  sceneEarlier: ["Ctrl+Alt+Left"],
  sceneLater: ["Ctrl+Alt+Right"],
  arrowTool: ["A"],
  markTool: ["F"],
  cancel: ["Escape"],
  // timeline and playback
  playToggle: ["Space"],
  rewind: ["J"],
  playbackStop: ["K"],
  fastForward: ["L"],
  jumpStart: ["Home"],
  jumpEnd: ["End"],
  prevFrame: ["Left"],
  nextFrame: ["Right"],
  prevFiveFrames: ["Shift+Left"],
  nextFiveFrames: ["Shift+Right"],
  prevEdit: ["Up"],
  nextEdit: ["Down"],
  razor: ["C", "B", "R"],
  snapping: ["S"],
  timing: ["T"],
  sliceAll: ["Ctrl+Shift+K"],
  sliceSelected: ["Ctrl+K"],
  sliceKeepLeft: ["Ctrl+J"],
  sliceKeepRight: ["Ctrl+L"],
  rippleDelete: ["Shift+Delete"],
  rippleSliceLeft: ["W"],
  rippleSliceRight: ["Q"],
  removeGap: [],
  addTrack: ["Ctrl+Y"],
  addMarker: ["M"],
  prevMarker: ["Ctrl+Shift+M", "Alt+Left"],
  nextMarker: ["Shift+M", "Alt+Right"],
  centerPlayhead: ["Shift+C"],
  zoomIn: ["=", "Ctrl+="],
  zoomOut: ["-", "Ctrl+-"],
  zoomFit: ["\\", "Shift+\\"],
  selectAtPlayhead: ["D"],
  selectLeftEdge: ["["],
  selectRightEdge: ["]"],
  nudgeLeft: [","],
  nudgeRight: ["."],
  nudgeLeftBig: ["Shift+,"],
  nudgeRightBig: ["Shift+."],
  // clip (effects and keyframes)
  insertKeyframe: ["Alt+Shift+K"],
  insertKeyframePosition: ["Alt+Shift+P"],
  insertKeyframeScale: ["Alt+Shift+S"],
  insertKeyframeRotation: ["Alt+Shift+R"],
  insertKeyframeAlpha: ["Alt+Shift+T"],
  // help
  showShortcuts: ["F1", "Ctrl+/"],
  tutorial: ["F2"],
};

/** Keys a browser keeps for itself: shown in the shortcut dialog, and never the only key of an action. */
export const BROWSER_KEYS = new Set(["Ctrl+N", "Ctrl+T", "Ctrl+W", "Ctrl+Shift+N", "Ctrl+Shift+T", "Ctrl+Shift+W", "Ctrl+Tab"]);

// i18n: key names, not texts
const MOD_ORDER = ["Ctrl", "Alt", "Shift"] as const;

const NAMED: Record<string, string> = {
  " ": "Space",
  Spacebar: "Space",
  ArrowLeft: "Left",
  ArrowRight: "Right",
  ArrowUp: "Up",
  ArrowDown: "Down",
  Esc: "Escape",
  Del: "Delete",
  Return: "Enter",
  PageUp: "PageUp",
  PageDown: "PageDown",
};

/** One combination in a fixed spelling: modifiers in the order Ctrl, Alt, Shift, letters upper case. */
export function normalizeCombo(combo: string): string {
  // "Ctrl++" (the plus key): the last plus is the key, not a separator
  const plusKey = combo.trim().endsWith("++") || combo.trim() === "+";
  const parts = (plusKey ? combo.trim().replace(/\+$/, "") : combo).split("+").map((p) => p.trim()).filter((p) => p !== "");
  if (plusKey) parts.push("+");
  const mods = new Set<string>();
  let key = "";
  for (const raw of parts) {
    const p = raw.toLowerCase();
    if (p === "ctrl" || p === "control" || p === "cmd" || p === "meta" || p === "strg") mods.add("Ctrl");
    // i18n: key names, not texts
    else if (p === "alt" || p === "option") mods.add("Alt");
    else if (p === "shift" || p === "umschalt") mods.add("Shift");
    else key = keyName(raw);
  }
  return [...MOD_ORDER.filter((m) => mods.has(m)), key].filter(Boolean).join("+");
}

function keyName(raw: string): string {
  if (NAMED[raw]) return NAMED[raw];
  if (raw.length === 1) return raw.toUpperCase();
  const lower = raw.toLowerCase();
  if (/^f\d{1,2}$/.test(lower)) return lower.toUpperCase();
  const named: Record<string, string> = { space: "Space", left: "Left", right: "Right", up: "Up", down: "Down", escape: "Escape", delete: "Delete", backspace: "Backspace", enter: "Enter", home: "Home", end: "End", tab: "Tab", "page up": "PageUp", pageup: "PageUp", "page down": "PageDown", pagedown: "PageDown", return: "Enter" };
  return named[lower] ?? raw;
}

/** What a key event can be called. Letters and digits come from the physical key, so Shift+1 is Shift+1 on every layout; punctuation is matched as typed and also without Shift (a German "Shift+," types ";"). */
export function eventCombos(e: Pick<KeyboardEvent, "key" | "code" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">): string[] {
  if (e.key === "Control" || e.key === "Shift" || e.key === "Alt" || e.key === "Meta" || e.key === "AltGraph") return [];
  let key: string;
  const code = e.code ?? "";
  if (/^Key[A-Z]$/.test(code)) key = code.slice(3);
  else if (/^Digit\d$/.test(code)) key = code.slice(5);
  else if (/^Numpad\d$/.test(code)) key = code.slice(6);
  else key = keyName(e.key);
  // i18n: key names, not texts
  const mods = [e.ctrlKey || e.metaKey ? "Ctrl" : "", e.altKey ? "Alt" : "", e.shiftKey ? "Shift" : ""].filter(Boolean);
  const out = [[...mods, key].join("+")];
  if (e.shiftKey && key.length === 1 && !/[A-Z0-9]/.test(key)) out.push([...mods.filter((m) => m !== "Shift"), key].join("+"));
  return out;
}

/** The user's keys over the defaults (an empty list switches an action's keys off). */
export function withOverrides(overrides: Keymap | null | undefined, base: Keymap = DEFAULT_KEYS): Keymap {
  const out: Keymap = {};
  for (const [id, keys] of Object.entries(base)) out[id] = keys.map(normalizeCombo);
  for (const [id, keys] of Object.entries(overrides ?? {})) if (Array.isArray(keys)) out[id] = keys.filter((k) => typeof k === "string").map(normalizeCombo);
  return out;
}

/** combination → action ids, only for the actions that exist right now. */
export function comboIndex(keymap: Keymap, actions: StudioAction[]): Map<string, StudioAction[]> {
  const idx = new Map<string, StudioAction[]>();
  for (const a of actions) {
    for (const k of keymap[a.id] ?? []) {
      const list = idx.get(k) ?? [];
      list.push(a);
      idx.set(k, list);
    }
  }
  return idx;
}

/** Combinations that two or more present actions share (shown in red in the shortcut dialog). */
export function conflicts(keymap: Keymap, actions: StudioAction[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const [k, list] of comboIndex(keymap, actions)) if (list.length > 1) out.set(k, list.map((a) => a.id));
  return out;
}

/**
 * The action a key event runs, or null. In a text field only combinations with Ctrl run, and only actions that
 * allow it (undo, save): typing must stay typing. Disabled actions let the key fall through to the next one.
 */
export function actionForEvent(
  e: Pick<KeyboardEvent, "key" | "code" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey" | "repeat">,
  idx: Map<string, StudioAction[]>,
  inField: boolean,
): StudioAction | null {
  for (const combo of eventCombos(e)) {
    for (const a of idx.get(combo) ?? []) {
      if (a.enabled === false) continue;
      if (inField && !(combo.startsWith("Ctrl+") && a.inInput) && combo !== "Escape") continue;
      if (e.repeat && !a.repeat) return null;
      return a;
    }
  }
  return null;
}

/** A combination as people read it: German key names in the German studio, symbols for the arrows. */
export function comboLabel(combo: string): string {
  const words: Record<string, () => string> = {
    Ctrl: () => t("Strg"),
    Shift: () => t("Umschalt"),
    Space: () => t("Leertaste"),
    Delete: () => t("Entf"),
    Backspace: () => t("Rücktaste"),
    Home: () => t("Pos1"),
    End: () => t("Ende"),
    PageUp: () => t("Bild auf"),
    PageDown: () => t("Bild ab"),
    Left: () => "←",
    Right: () => "→",
    Up: () => "↑",
    Down: () => "↓",
  };
  const plus = combo.endsWith("++") || combo === "+";
  const parts = (plus ? combo.replace(/\+$/, "") : combo).split("+").filter((p) => p !== "");
  if (plus) parts.push("+");
  return parts.map((p) => words[p]?.() ?? p).join("+");
}

export function loadOverrides(): Keymap {
  try {
    const raw = localStorage.getItem(KEYS_STORAGE);
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Keymap) : {};
  } catch {
    return {};
  }
}

export function saveOverrides(map: Keymap): void {
  try {
    if (Object.keys(map).length) localStorage.setItem(KEYS_STORAGE, JSON.stringify(map));
    else localStorage.removeItem(KEYS_STORAGE);
  } catch {
    // a full or locked storage keeps the keys for this visit only
  }
}
