// Undo history with names, like the history list of a desktop editing program: every burst of changes (typing
// in one field is one burst) keeps a snapshot of the project before it, named after what the burst changed
// ("Szene 3: Züge", "Ebene verschoben", "Look"). The history panel jumps to any step; undo and redo walk one step.
// Pure: StudioView owns one History per open project and passes snapshots in.
import { t } from "../../../i18n";
import type { Scene, StudioProject } from "../model";

export interface HistoryStep {
  project: StudioProject;
  /** What the change after (past) or before (future) this snapshot did. */
  label: string;
  at: number;
}

export interface History {
  id: string;
  past: HistoryStep[];
  future: HistoryStep[];
  /** When the last change was recorded; a change within BURST_MS joins it. */
  at: number;
}

export const BURST_MS = 700;
export const HISTORY_LIMIT = 80;

export function newHistory(id: string): History {
  return { id, past: [], future: [], at: 0 };
}

const SCENE_FIELD: Partial<Record<keyof Scene, () => string>> = {
  moves: () => t("Züge"),
  fen: () => t("Stellung"),
  title: () => t("Titel"),
  text: () => t("Text"),
  duration: () => t("Länge"),
  squeeze: () => t("Länge"),
  camera: () => t("Kamera"),
  cameras: () => t("Kamera"),
  zoom: () => t("Kamera"),
  orbit: () => t("Kamera"),
  focus: () => t("Kamera"),
  arrows: () => t("Pfeile"),
  marks: () => t("Markierungen"),
  card: () => t("Karte"),
  label: () => t("Karte"),
  options: () => t("Karte"),
  countdown: () => t("Karte"),
  mood: () => t("Stimmung"),
  effects: () => t("Effekte"),
  badge: () => t("Bewertung"),
  speech: () => t("Sprechtext"),
  tempo: () => t("Tempo"),
  pause: () => t("Stimme"),
  gap: () => t("Stimme"),
  moveTimes: () => t("Stimme"),
  voiceCut: () => t("Stimme"),
  takeaway: () => t("Merksatz"),
};

const PROJECT_FIELD: Partial<Record<keyof StudioProject, () => string>> = {
  name: () => t("Name"),
  startFen: () => t("Startstellung"),
  style: () => t("Brett & Stil"),
  video: () => t("Video & Format"),
  captions: () => t("Untertitel"),
  overlays: () => t("Ebenen"),
  engage: () => t("Aufrufe"),
  sfx: () => t("Soundeffekte"),
  post: () => t("Posttext"),
  game: () => t("Partie"),
  players: () => t("Partie"),
  lang: () => t("Sprache"),
};

/** A short name for what changed between two versions of a project. */
export function describeChange(before: StudioProject, after: StudioProject): string {
  if (before.scenes.length !== after.scenes.length) {
    const d = after.scenes.length - before.scenes.length;
    return d > 0 ? (d === 1 ? t("Szene hinzugefügt") : t("{n} Szenen hinzugefügt", { n: d })) : d === -1 ? t("Szene gelöscht") : t("{n} Szenen gelöscht", { n: -d });
  }
  const changedScenes: number[] = [];
  for (let i = 0; i < after.scenes.length; i++) if (before.scenes[i] !== after.scenes[i]) changedScenes.push(i);
  if (changedScenes.length > 1 && changedScenes.every((i) => before.scenes[i].id !== after.scenes[i].id)) return t("Szenen umsortiert");
  if (changedScenes.length === 1) {
    const i = changedScenes[0];
    const a = before.scenes[i];
    const b = after.scenes[i];
    if (a.id !== b.id) return t("Szenen umsortiert");
    const fields = new Set<string>();
    for (const k of Object.keys({ ...a, ...b }) as (keyof Scene)[]) if (a[k] !== b[k]) fields.add(SCENE_FIELD[k]?.() ?? t("Einstellungen"));
    return t("Szene {n}: {what}", { n: i + 1, what: [...fields].slice(0, 2).join(", ") || t("Einstellungen") });
  }
  if (changedScenes.length > 1) return t("{n} Szenen geändert", { n: changedScenes.length });
  const parts = new Set<string>();
  for (const k of Object.keys({ ...before, ...after }) as (keyof StudioProject)[]) {
    if (k === "updatedAt" || k === "scenes" || k === "id") continue;
    if (before[k] !== after[k]) parts.add(PROJECT_FIELD[k]?.() ?? t("Projekt"));
  }
  if (before.overlays !== after.overlays && (before.overlays?.length ?? 0) === (after.overlays?.length ?? 0) && parts.size === 1) return t("Ebene bearbeitet");
  return [...parts].slice(0, 2).join(", ") || t("Projekt geändert");
}

/**
 * Records a change from `before` to `after`. A change shortly after the last one (typing, dragging) joins its
 * burst and keeps that burst's name; any change clears the redo steps.
 */
export function record(h: History, before: StudioProject, after: StudioProject, now: number, label?: string): void {
  if (!h.past.length || now - h.at > BURST_MS) {
    h.past.push({ project: before, label: label ?? describeChange(before, after), at: now });
    if (h.past.length > HISTORY_LIMIT) h.past.shift();
  }
  h.at = now;
  h.future = [];
}

/** One step back (undo) or forward (redo); returns the project to show, or null when there is none. */
export function step(h: History, current: StudioProject, from: "past" | "future", now = Date.now()): StudioProject | null {
  const target = h[from].pop();
  if (!target) return null;
  h[from === "past" ? "future" : "past"].push({ project: current, label: target.label, at: now });
  h.at = 0;
  return target.project;
}

/**
 * Jumps to a step of the list `entries` shows: index 0 is the oldest snapshot, `past.length` is now, higher
 * indexes are redo steps. Returns the project at that step, or null when it is the current one.
 */
export function jump(h: History, current: StudioProject, index: number, now = Date.now()): StudioProject | null {
  let at = h.past.length;
  let project: StudioProject | null = null;
  let shown = current;
  while (index < at) {
    project = step(h, shown, "past", now);
    if (!project) break;
    shown = project;
    at--;
  }
  while (index > at) {
    project = step(h, shown, "future", now);
    if (!project) break;
    shown = project;
    at++;
  }
  return project;
}

export interface HistoryEntry {
  label: string;
  at: number;
  state: "past" | "now" | "future";
}

/** Rows of the history panel, oldest first: the start, every change, and the redo steps greyed out. */
export function entries(h: History): HistoryEntry[] {
  const rows: HistoryEntry[] = [];
  // Row i stands for the project after change i; row 0 is the project as it was opened.
  rows.push({ label: t("Projekt geöffnet"), at: h.past[0]?.at ?? 0, state: h.past.length ? "past" : "now" });
  h.past.forEach((s, i) => rows.push({ label: s.label, at: s.at, state: i === h.past.length - 1 ? "now" : "past" }));
  for (let i = h.future.length - 1; i >= 0; i--) rows.push({ label: h.future[i].label, at: h.future[i].at, state: "future" });
  return rows;
}
