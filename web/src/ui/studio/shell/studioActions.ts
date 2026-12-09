// The studio's own actions for the menu bar and the keyboard (OpenShot's File / Edit / View / Title menus, plus
// the chess parts: scenes, arrows, marks). Timeline, effects and media add theirs on top (see mergeActions).
// Pure: StudioView passes its state and callbacks in.
import { t, LANG_NAMES, LANGS, type StudioLang } from "../../../i18n";
import { FORMAT_SIZE, type Format, type StudioProject, type TextStyle } from "../model";
import type { Timeline } from "../timeline";
import type { StudioAction } from "./actions";
import { isOpen, type DockDef, type DockLayout, type SavedView } from "./docks";

export type StudioDialog = "new" | "templates" | "script" | "board" | "ai" | "pgn" | "sounds" | "quick" | "promo";

export interface StudioActionApi {
  project: StudioProject;
  projects: StudioProject[];
  timeline: Timeline;
  time: number;
  sel: number;
  playing: boolean;
  tool: "none" | "arrow" | "mark";
  safe: boolean;
  hasLayer: boolean;
  canUndo: boolean;
  canRedo: boolean;
  canPaste: boolean;
  canExport: boolean;
  fullscreen: boolean;
  layout: DockLayout;
  docks: DockDef[];
  views: SavedView[];
  lang: StudioLang;
  undo: () => void;
  redo: () => void;
  clearHistory: () => void;
  setPlaying: (on: boolean) => void;
  seekTo: (s: number) => void;
  openDialog: (d: StudioDialog) => void;
  openFile: () => void;
  saveNow: () => void;
  saveAs: () => void;
  duplicateProject: () => void;
  deleteProject: () => void;
  openProject: (id: string) => void;
  setFormat: (f: Format) => void;
  setSpeed: (s: number) => void;
  fitLength: (seconds: number) => void;
  saveFrame: () => void;
  speechSheet: () => void;
  exportVideo: () => void;
  leave: () => void;
  copy: () => void;
  cut: () => void;
  paste: () => void;
  duplicate: () => void;
  deleteItem: () => void;
  addScene: () => void;
  /** The outro gallery (ready-made closing clips). */
  openOutros: () => void;
  moveScene: (d: -1 | 1) => void;
  sceneLength: (d: number) => void;
  cameraToAll: () => void;
  autoText: () => void;
  editPosition: () => void;
  setTool: (tool: "none" | "arrow" | "mark") => void;
  cancel: () => void;
  addText: (style: TextStyle) => void;
  editLayer: () => void;
  setSafe: (on: boolean) => void;
  setLayout: (fn: (l: DockLayout) => DockLayout) => void;
  simpleView: () => void;
  advancedView: () => void;
  toggleDock: (id: string) => void;
  showDock: (id: string) => void;
  saveView: () => void;
  applyView: (id: string) => void;
  clearViews: () => void;
  toggleFullscreen: () => void;
  showShortcuts: () => void;
  setLang: (l: StudioLang) => void;
}

const TEXT_ITEMS: [TextStyle, () => string][] = [
  ["title", () => t("Titel")],
  ["lower", () => t("Bauchbinde (Name)")],
  ["note", () => t("Notiz")],
  ["tag", () => t("Hinweis")],
  ["quote", () => t("Zitat")],
  ["comment", () => t("Kommentar")],
  ["follow", () => t("Folgen-Karte")],
  ["counter", () => t("Zähler")],
  ["engage", () => t("Aufruf")],
  ["logo", () => t("Logo")],
  ["ring", () => t("Ring mit Zahl")],
  ["bars", () => t("Balken-Statistik")],
  ["versus", () => t("Versus-Schild")],
  ["eval", () => t("Bewertungsbalken")],
  ["rating", () => t("Rating-Chip")],
  ["streak", () => t("Serien-Punkte")],
  ["check", () => t("Häkchen")],
  ["alert", () => t("Patzer-Stempel")],
  ["countdown", () => t("Countdown")],
  ["badge", () => t("Medaille")],
  ["headline", () => t("Nachrichten-Banner")],
  ["ticker", () => t("Laufband")],
  ["burst", () => t("Wort-Einschlag")],
  ["typed", () => t("Tipp-Zeile")],
  ["glitch", () => t("Glitch-Text")],
  ["marker", () => t("Textmarker")],
  ["slab", () => t("Namensbalken (voll)")],
];

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export function studioActions(a: StudioActionApi): StudioAction[] {
  const fps = Math.max(24, a.project.video.fps || 30);
  const n = a.project.scenes.length;
  const starts = a.timeline.scenes.map((c) => c.start);
  const sub = (label: string) => label;
  const list: StudioAction[] = [];
  const add = (x: StudioAction) => list.push(x);

  // ---- Datei
  add({ id: "newVideo", menu: "file", group: "new", label: t("Neues Video …"), icon: "file", run: () => a.openDialog("new") });
  add({ id: "templates", menu: "file", group: "new", label: t("Aus Vorlage …"), run: () => a.openDialog("templates") });
  add({ id: "aiImport", menu: "file", group: "new", label: t("Mit KI erstellen …"), icon: "spark", desc: t("Prompt für ChatGPT, Claude oder Gemini holen und das fertige Skript übernehmen"), run: () => a.openDialog("ai") });
  add({ id: "quickVideo", menu: "file", group: "new", label: t("Schnellvideo …"), icon: "bolt", run: () => a.openDialog("quick") });
  add({ id: "promo", menu: "file", group: "new", label: t("Werbung …"), run: () => a.openDialog("promo") });
  add({ id: "pgnImport", menu: "file", group: "new", label: t("PGN importieren …"), run: () => a.openDialog("pgn") });
  add({ id: "scriptImport", menu: "file", group: "new", label: t("Skript einfügen …"), run: () => a.openDialog("script") });
  add({ id: "openFile", menu: "file", group: "open", label: t("Datei öffnen …"), icon: "folder", run: a.openFile });
  for (const p of a.projects.slice(0, 15))
    add({ id: `project:${p.id}`, menu: "file", group: "open", sub: sub(t("Zuletzt geöffnet")), label: p.name || t("Ohne Namen"), checked: p.id === a.project.id, run: () => a.openProject(p.id) });
  add({ id: "save", menu: "file", group: "save", label: t("Speichern"), icon: "save", desc: t("Sofort in diesem Browser sichern (passiert sonst automatisch)"), inInput: true, run: a.saveNow });
  add({ id: "saveAs", menu: "file", group: "save", label: t("Als Datei sichern …"), inInput: true, run: a.saveAs });
  add({ id: "duplicateProject", menu: "file", group: "save", label: t("Projekt duplizieren"), run: a.duplicateProject });
  for (const f of Object.keys(FORMAT_SIZE) as Format[])
    add({ id: `format:${f}`, menu: "file", group: "profile", sub: sub(t("Videoformat")), label: `${f} · ${FORMAT_SIZE[f].join("×")}`, checked: a.project.video.format === f, run: () => a.setFormat(f) });
  add({ id: "saveFrame", menu: "file", group: "profile", label: t("Aktuelles Bild speichern"), run: a.saveFrame });
  add({ id: "speechSheet", menu: "file", group: "profile", label: t("Sprechtext mit Zeiten"), run: a.speechSheet });
  add({ id: "soundLibrary", menu: "file", group: "profile", label: t("Sound-Bibliothek …"), icon: "sound", run: () => a.openDialog("sounds") });
  add({ id: "exportVideo", menu: "file", group: "export", label: t("Video exportieren …"), icon: "export", enabled: a.canExport, run: a.exportVideo });
  add({ id: "deleteProject", menu: "file", group: "end", label: t("Projekt löschen"), run: a.deleteProject });
  add({ id: "leave", menu: "file", group: "end", label: t("Studio verlassen"), icon: "back", run: a.leave });

  // ---- Bearbeiten
  add({ id: "undo", menu: "edit", group: "history", label: t("Rückgängig"), icon: "undo", enabled: a.canUndo, run: a.undo });
  add({ id: "redo", menu: "edit", group: "history", label: t("Wiederholen"), icon: "redo", enabled: a.canRedo, run: a.redo });
  add({ id: "cut", menu: "edit", group: "clip", label: a.hasLayer ? t("Ebene ausschneiden") : t("Szene ausschneiden"), run: a.cut, enabled: a.hasLayer || n > 1 });
  add({ id: "copy", menu: "edit", group: "clip", label: a.hasLayer ? t("Ebene kopieren") : t("Szene kopieren"), run: a.copy });
  add({ id: "paste", menu: "edit", group: "clip", label: t("Einfügen"), run: a.paste, enabled: a.canPaste });
  add({ id: "duplicate", menu: "edit", group: "clip", label: a.hasLayer ? t("Ebene duplizieren") : t("Szene duplizieren"), run: a.duplicate });
  add({ id: "deleteItem", menu: "edit", group: "clip", label: a.hasLayer ? t("Ebene löschen") : t("Szene löschen"), run: a.deleteItem, enabled: a.hasLayer || n > 1 });
  add({ id: "clearHistory", menu: "edit", group: "more", label: t("Verlauf leeren"), enabled: a.canUndo || a.canRedo, run: a.clearHistory });
  add({ id: "preferences", menu: "edit", group: "more", label: t("Tastenkürzel …"), icon: "keyboard", run: a.showShortcuts });
  add({ id: "lang:auto", menu: "edit", group: "more", sub: sub(t("Sprache der Videos")), label: t("Wie die Website"), checked: a.lang === "auto", run: () => a.setLang("auto") });
  for (const l of LANGS) add({ id: `lang:${l}`, menu: "edit", group: "more", sub: sub(t("Sprache der Videos")), label: LANG_NAMES[l], checked: a.lang === l, run: () => a.setLang(l) });

  // ---- Ansicht
  add({ id: "simpleView", menu: "view", group: "views", label: t("Einfache Ansicht"), run: a.simpleView });
  add({ id: "advancedView", menu: "view", group: "views", label: t("Erweiterte Ansicht"), run: a.advancedView });
  add({ id: "previewView", menu: "view", group: "views", label: t("Nur Vorschau"), checked: !!a.layout.focus, run: () => a.setLayout((l) => ({ ...l, focus: !l.focus })) });
  for (const v of a.views) add({ id: `view:${v.id}`, menu: "view", group: "views", sub: sub(t("Meine Ansichten")), label: v.name, run: () => a.applyView(v.id) });
  add({ id: "saveView", menu: "view", group: "views", sub: sub(t("Meine Ansichten")), label: t("Aktuelle Ansicht speichern …"), run: a.saveView });
  add({ id: "clearViews", menu: "view", group: "views", sub: sub(t("Meine Ansichten")), label: t("Gespeicherte Ansichten löschen"), enabled: a.views.length > 0, run: a.clearViews });
  for (const d of a.docks) add({ id: `dock:${d.id}`, menu: "view", group: "docks", sub: sub(t("Docks")), label: d.title(), desc: d.desc?.(), checked: isOpen(a.layout, d.id), run: () => a.toggleDock(d.id) });
  add({ id: "properties", menu: "view", group: "docks", label: t("Eigenschaften"), checked: isOpen(a.layout, "properties"), run: () => a.toggleDock("properties") });
  add({ id: "toggleToolbar", menu: "view", group: "bars", label: t("Werkzeugleiste"), checked: a.layout.toolbar, run: () => a.setLayout((l) => ({ ...l, toolbar: !l.toolbar })) });
  add({ id: "toggleStatusbar", menu: "view", group: "bars", label: t("Statusleiste"), checked: a.layout.statusbar, run: () => a.setLayout((l) => ({ ...l, statusbar: !l.statusbar })) });
  add({ id: "safeZone", menu: "view", group: "bars", label: t("Sichere Zone zeigen"), checked: a.safe, run: () => a.setSafe(!a.safe) });
  add({ id: "fullscreen", menu: "view", group: "bars", label: t("Vollbild"), icon: "fullscreen", checked: a.fullscreen, run: a.toggleFullscreen });
  for (const sp of [0.75, 1, 1.25, 1.5, 2])
    add({ id: `speed:${sp}`, menu: "view", group: "tempo", sub: sub(t("Tempo")), label: `${String(sp).replace(".", ",")}×`, checked: Math.abs(a.project.video.speed - sp) < 0.01, run: () => a.setSpeed(sp) });
  for (const s of [15, 30, 45, 60, 90]) add({ id: `fit:${s}`, menu: "view", group: "tempo", sub: sub(t("Auf Länge kürzen")), label: t("auf {n} s anpassen", { n: s }), run: () => a.fitLength(s) });
  const focus = (id: string, dockId: string) => add({ id, label: t("Dock „{name}“ zeigen", { name: a.docks.find((d) => d.id === dockId)?.title() ?? dockId }), enabled: a.docks.some((d) => d.id === dockId), run: () => a.showDock(dockId) });
  focus("focusProjectFiles", a.docks.some((d) => d.id === "media") ? "media" : "scenes");
  focus("focusTimeline", "timeline");
  focus("focusTransitions", "transitions");
  focus("focusEffects", "effects");
  focus("focusHistory", "history");
  add({ id: "focusPreview", label: t("Nur Vorschau an/aus"), run: () => a.setLayout((l) => ({ ...l, focus: !l.focus })) });

  // ---- Titel
  add({ id: "addTitle", menu: "title", group: "main", label: t("Titel hinzufügen"), icon: "text", run: () => a.addText("title") });
  add({ id: "addText", menu: "title", group: "main", label: t("Text hinzufügen"), run: () => a.addText("note") });
  for (const [style, label] of TEXT_ITEMS.filter(([s]) => s !== "title" && s !== "note"))
    add({ id: `text:${style}`, menu: "title", group: "kinds", sub: sub(t("Weitere Textebenen")), label: label(), run: () => a.addText(style) });
  add({ id: "editTitle", menu: "title", group: "edit", label: t("Ebene bearbeiten"), enabled: a.hasLayer, run: a.editLayer });

  // ---- Szene (chess)
  add({ id: "outros", menu: "scene", group: "add", label: t("Outro einfügen …"), icon: "plus", run: a.openOutros, desc: t("Fertige Schlussclips, ein Klick hängt sie ans Ende") });
  add({ id: "newScene", menu: "scene", group: "add", label: t("Neue Szene danach"), icon: "plus", run: a.addScene });
  add({ id: "sceneEarlier", menu: "scene", group: "order", label: t("Szene nach vorn"), enabled: a.sel > 0, run: () => a.moveScene(-1) });
  add({ id: "sceneLater", menu: "scene", group: "order", label: t("Szene nach hinten"), enabled: a.sel < n - 1, run: () => a.moveScene(1) });
  add({ id: "sceneLonger", menu: "scene", group: "length", label: t("0,5 s länger"), run: () => a.sceneLength(0.5) });
  add({ id: "sceneShorter", menu: "scene", group: "length", label: t("0,5 s kürzer"), run: () => a.sceneLength(-0.5) });
  add({ id: "arrowTool", menu: "scene", group: "draw", label: t("Pfeil zeichnen"), icon: "arrow", checked: a.tool === "arrow", run: () => a.setTool(a.tool === "arrow" ? "none" : "arrow") });
  add({ id: "markTool", menu: "scene", group: "draw", label: t("Felder markieren"), checked: a.tool === "mark", run: () => a.setTool(a.tool === "mark" ? "none" : "mark") });
  add({ id: "autoText", menu: "scene", group: "draw", label: t("Text und Pfeile automatisch"), run: a.autoText });
  add({ id: "editPosition", menu: "scene", group: "draw", label: t("Stellung bearbeiten …"), run: a.editPosition });
  add({ id: "cameraToAll", menu: "scene", group: "cam", label: t("Kamera für alle Szenen übernehmen"), enabled: n > 1, run: a.cameraToAll });
  add({ id: "cancel", label: t("Werkzeug und Auswahl aufheben"), run: a.cancel });

  // ---- Zeitleiste: playback (the timeline part adds cutting, tracks and markers)
  const step = (d: number) => a.seekTo(Math.min(a.timeline.total, Math.max(0, a.time + d)));
  add({ id: "playToggle", menu: "timeline", group: "play", label: a.playing ? t("Pause") : t("Abspielen"), icon: a.playing ? "pause" : "play", run: () => a.setPlaying(!a.playing) });
  add({ id: "rewind", menu: "timeline", group: "play", label: t("Zurückspulen (1 s)"), repeat: true, run: () => step(-1) });
  add({ id: "playbackStop", menu: "timeline", group: "play", label: t("Stopp"), icon: "stop", run: () => a.setPlaying(false) });
  add({ id: "fastForward", menu: "timeline", group: "play", label: t("Vorspulen (1 s)"), repeat: true, run: () => step(1) });
  add({ id: "jumpStart", menu: "timeline", group: "jump", label: t("Zum Anfang"), icon: "skipBack", run: () => a.seekTo(0) });
  add({ id: "jumpEnd", menu: "timeline", group: "jump", label: t("Zum Ende"), icon: "skipFwd", run: () => a.seekTo(a.timeline.total) });
  add({ id: "prevFrame", menu: "timeline", group: "jump", label: t("Ein Bild zurück"), icon: "back", repeat: true, run: () => step(-1 / fps) });
  add({ id: "nextFrame", menu: "timeline", group: "jump", label: t("Ein Bild vor"), icon: "forward", repeat: true, run: () => step(1 / fps) });
  add({ id: "prevFiveFrames", label: t("Fünf Bilder zurück"), repeat: true, run: () => step(-5 / fps) });
  add({ id: "nextFiveFrames", label: t("Fünf Bilder vor"), repeat: true, run: () => step(5 / fps) });
  add({ id: "prevEdit", menu: "timeline", group: "jump", label: t("Vorheriger Schnitt"), repeat: true, run: () => a.seekTo([...starts].reverse().find((s) => s < a.time - 0.02) ?? 0) });
  add({ id: "nextEdit", menu: "timeline", group: "jump", label: t("Nächster Schnitt"), repeat: true, run: () => a.seekTo(starts.find((s) => s > a.time + 0.02) ?? a.timeline.total) });

  // ---- Hilfe
  add({ id: "showShortcuts", menu: "help", group: "help", label: t("Tastenkürzel"), icon: "keyboard", run: a.showShortcuts });
  add({ id: "lengthInfo", menu: "help", group: "info", label: t("Video: {n} Szenen, {len}", { n, len: fmt(a.timeline.total) }), enabled: false, run: () => {} });
  return list;
}


