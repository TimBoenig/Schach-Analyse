// Dock layout of the editor, modelled on the dock windows of a desktop editing program: panels sit in a left,
// a right and a bottom area around the preview, several panels in one area become tabs, every panel can be
// closed, moved to another area and opened again from Ansicht › Docks, the areas can be resized, and the user
// can save layouts under a name ("Meine Ansichten"). The built-in views mirror OpenShot's Simple and Advanced
// views. Pure apart from load/save; the panels' content is rendered by StudioView (see DockId there).
import { t } from "../../../i18n";
import type { IconName } from "../studioIcons";

export type DockArea = "left" | "right" | "bottom";

/** Every panel the editor knows. Parts of the studio add theirs here (media, effects, transitions). */
export interface DockDef {
  id: string;
  title: () => string;
  icon: IconName;
  /** Where it opens in the simple view. */
  area: DockArea;
  /** Hidden in the simple view (opened from the menu or in the advanced view). */
  advanced?: boolean;
  /** Short line for the Docks menu. */
  desc?: () => string;
  /** One-word label under the icon in the left rail (the title when missing). */
  short?: () => string;
  /** Starts a new group in the left rail (a thin line above it). */
  sep?: boolean;
}

export const DOCKS: DockDef[] = [
  // Library first (what goes into the video), then the project itself, as in a desktop editing program.
  { id: "gallery", title: () => t("Vorlagen"), icon: "gallery", area: "left", short: () => t("Vorlagen"), desc: () => t("Fertige Szenen, Karten, Texte, Grafiken, Effekte und Outros") },
  { id: "media", title: () => t("Projektdateien"), icon: "media", area: "left", short: () => t("Medien"), desc: () => t("Eigene Videos, Bilder und Töne des Projekts") },
  { id: "sounds", title: () => t("Soundeffekte"), icon: "sound", area: "left", short: () => t("Töne"), desc: () => t("Eigene Effekt-Töne auf die Zeitleiste legen") },
  { id: "effects", title: () => t("Effekte"), icon: "spark", area: "left", short: () => t("Effekte"), desc: () => t("Effekte zum Ziehen auf Szenen und Ebenen") },
  { id: "transitions", title: () => t("Übergänge"), icon: "bolt", area: "left", short: () => t("Übergänge"), desc: () => t("Blenden zwischen den Szenen") },
  { id: "scenes", title: () => t("Szenen"), icon: "scene", area: "left", sep: true, short: () => t("Szenen"), desc: () => t("Alle Szenen des Videos in ihrer Reihenfolge") },
  { id: "tools", title: () => t("Werkzeuge"), icon: "magic", area: "left", short: () => t("Werkzeuge"), desc: () => t("Partie und Stimme, Edit-Hilfen, KI und Video-Check") },
  { id: "history", title: () => t("Verlauf"), icon: "history", area: "left", advanced: true, short: () => t("Verlauf"), desc: () => t("Jeder Schritt zum Zurückspringen") },
  { id: "properties", title: () => t("Eigenschaften"), icon: "tools", area: "right", desc: () => t("Szene, Ebenen, Clip, Look und Ton") },
  { id: "timeline", title: () => t("Zeitleiste"), icon: "clock", area: "bottom", desc: () => t("Spuren, Schnitte und Abspielkopf") },
];

export interface DockLayout {
  /** Panels shown, in tab order per area. */
  open: string[];
  /** Area of each panel that is not in its default area. */
  moved: Record<string, DockArea>;
  /** Tab in front per area. */
  front: Partial<Record<DockArea, string>>;
  /** Widths of the side areas and height of the bottom area, in pixels. */
  size: { left: number; right: number; bottom: number };
  toolbar: boolean;
  statusbar: boolean;
  /** Preview-only view: all docks out of the way until the user leaves it. */
  focus?: boolean;
  /** Left panel folded away: only its icon rail stays (a click on a rail icon opens it again). */
  fold?: boolean;
}

export interface SavedView {
  id: string;
  name: string;
  layout: DockLayout;
}

// v2 (2026-12-10): the editor got a new arrangement (icon rail, one header row, full-width timeline), so older stored
// layouts start fresh once instead of carrying sizes and toolbars of the old window.
export const LAYOUT_STORAGE = "schach.studio.docks.v2";
export const VIEWS_STORAGE = "schach.studio.views";

export const SIZE_LIMITS = { left: [180, 520], right: [280, 560], bottom: [140, 560] } as const;

export function simpleLayout(defs: DockDef[] = DOCKS): DockLayout {
  return {
    open: defs.filter((d) => !d.advanced).map((d) => d.id),
    moved: {},
    front: { left: "gallery", right: "properties", bottom: "timeline" },
    size: { left: 300, right: 360, bottom: 236 },
    toolbar: true,
    statusbar: false,
  };
}

/** Everything open; the history sits next to the properties so the left column stays for the library. */
export function advancedLayout(defs: DockDef[] = DOCKS): DockLayout {
  const simple = simpleLayout(defs);
  return { ...simple, open: [...simple.open, ...defs.filter((d) => d.advanced).map((d) => d.id)], moved: { history: "right" } };
}

export function areaOf(layout: DockLayout, id: string, defs: DockDef[] = DOCKS): DockArea {
  return layout.moved[id] ?? defs.find((d) => d.id === id)?.area ?? "left";
}

/** Open panels of one area in tab order (only panels the editor knows right now). */
export function docksIn(layout: DockLayout, area: DockArea, defs: DockDef[] = DOCKS): DockDef[] {
  if (layout.focus) return [];
  const known = new Map(defs.map((d) => [d.id, d]));
  return layout.open.filter((id) => known.has(id) && areaOf(layout, id, defs) === area).map((id) => known.get(id) as DockDef);
}

/** The tab in front of an area: the remembered one when it is still open there, else the first. */
export function frontOf(layout: DockLayout, area: DockArea, defs: DockDef[] = DOCKS): string | null {
  const list = docksIn(layout, area, defs);
  const want = layout.front[area];
  return list.find((d) => d.id === want)?.id ?? list[0]?.id ?? null;
}

export function isOpen(layout: DockLayout, id: string): boolean {
  return layout.open.includes(id);
}

/** Opens a panel (in front of its area) or closes it. */
export function toggleDock(layout: DockLayout, id: string, defs: DockDef[] = DOCKS): DockLayout {
  if (isOpen(layout, id)) return { ...layout, open: layout.open.filter((x) => x !== id) };
  return showDock(layout, id, defs);
}

/** Opens a panel and brings it to the front (Shift+1 and friends); leaves the preview-only view. */
export function showDock(layout: DockLayout, id: string, defs: DockDef[] = DOCKS): DockLayout {
  const open = isOpen(layout, id) ? layout.open : [...layout.open, id];
  const area = areaOf(layout, id, defs);
  return { ...layout, focus: false, fold: area === "left" ? false : layout.fold, open, front: { ...layout.front, [area]: id } };
}

export function moveDock(layout: DockLayout, id: string, area: DockArea, defs: DockDef[] = DOCKS): DockLayout {
  const home = defs.find((d) => d.id === id)?.area;
  const moved = { ...layout.moved };
  if (home === area) delete moved[id];
  else moved[id] = area;
  const open = isOpen(layout, id) ? layout.open : [...layout.open, id];
  return { ...layout, moved, open, front: { ...layout.front, [area]: id } };
}

export function resizeArea(layout: DockLayout, area: DockArea, px: number): DockLayout {
  const [lo, hi] = SIZE_LIMITS[area];
  return { ...layout, size: { ...layout.size, [area]: Math.round(Math.min(hi, Math.max(lo, px))) } };
}

/** A stored layout made safe: unknown fields dropped, sizes clamped, missing parts from the simple view. */
export function cleanLayout(raw: unknown, defs: DockDef[] = DOCKS): DockLayout {
  const base = simpleLayout(defs);
  if (!raw || typeof raw !== "object") return base;
  const r = raw as Partial<DockLayout>;
  const areas: DockArea[] = ["left", "right", "bottom"];
  // Panels the stored layout never heard of (added by a later version) open in their default place.
  const seen = Array.isArray((r as { known?: unknown }).known) ? new Set((r as { known: string[] }).known) : null;
  const open = Array.isArray(r.open) ? r.open.filter((id): id is string => typeof id === "string") : base.open;
  // A new panel also comes to the front of its area once, so an update shows what it brought.
  const fresh: Partial<Record<DockArea, string>> = {};
  for (const d of defs)
    if (seen && !seen.has(d.id) && !d.advanced && !open.includes(d.id)) {
      open.push(d.id);
      fresh[d.area] ??= d.id;
    }
  const moved: Record<string, DockArea> = {};
  for (const [id, a] of Object.entries(r.moved ?? {})) if (areas.includes(a as DockArea)) moved[id] = a as DockArea;
  const size = { ...base.size };
  for (const a of areas) {
    const v = Number(r.size?.[a]);
    if (Number.isFinite(v)) size[a] = Math.min(SIZE_LIMITS[a][1], Math.max(SIZE_LIMITS[a][0], Math.round(v)));
  }
  return {
    open: open.filter((id, i) => open.indexOf(id) === i),
    moved,
    front: { ...(typeof r.front === "object" && r.front ? r.front : base.front), ...fresh },
    size,
    toolbar: r.toolbar !== false,
    statusbar: r.statusbar === true,
    focus: false,
    fold: r.fold === true,
  };
}

/** The layout as stored, with the panels this version knows (so later versions can open their new ones). */
export function storableLayout(layout: DockLayout, defs: DockDef[] = DOCKS): DockLayout & { known: string[] } {
  return { ...layout, focus: false, known: defs.map((d) => d.id) };
}

export function loadLayout(defs: DockDef[] = DOCKS): DockLayout {
  try {
    const raw = localStorage.getItem(LAYOUT_STORAGE);
    return raw ? cleanLayout(JSON.parse(raw), defs) : simpleLayout(defs);
  } catch {
    return simpleLayout(defs);
  }
}

export function saveLayout(layout: DockLayout, defs: DockDef[] = DOCKS): void {
  try {
    localStorage.setItem(LAYOUT_STORAGE, JSON.stringify(storableLayout(layout, defs)));
  } catch {
    // layout stays for this visit
  }
}

export function loadViews(defs: DockDef[] = DOCKS): SavedView[] {
  try {
    const raw = JSON.parse(localStorage.getItem(VIEWS_STORAGE) ?? "[]") as unknown;
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((v): v is SavedView => !!v && typeof v === "object" && typeof (v as SavedView).id === "string" && typeof (v as SavedView).name === "string")
      .map((v) => ({ id: v.id, name: v.name.slice(0, 60), layout: cleanLayout(v.layout, defs) }));
  } catch {
    return [];
  }
}

export function saveViews(views: SavedView[], defs: DockDef[] = DOCKS): void {
  try {
    localStorage.setItem(VIEWS_STORAGE, JSON.stringify(views.map((v) => ({ ...v, layout: storableLayout(v.layout, defs) }))));
  } catch {
    // views stay for this visit
  }
}
