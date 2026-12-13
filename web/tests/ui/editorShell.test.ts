// The editor shell: one action list for menus and keys, an OpenShot-like keymap the user can change, a named
// undo history with jumps, and dock layouts that survive storage from older and newer versions.
import { beforeAll, describe, expect, it } from "vitest";

import { mergeActions, menuRows, type StudioAction } from "../../src/ui/studio/shell/actions";
import { actionForEvent, comboIndex, comboLabel, conflicts, DEFAULT_KEYS, eventCombos, normalizeCombo, withOverrides } from "../../src/ui/studio/shell/keymap";
import { describeChange, entries, jump, newHistory, record, step } from "../../src/ui/studio/shell/history";
import { advancedLayout, DOCKS, cleanLayout, docksIn, frontOf, moveDock, resizeArea, showDock, simpleLayout, storableLayout, toggleDock } from "../../src/ui/studio/shell/docks";
import { reelTemplate, normalizeProject, type StudioProject } from "../../src/ui/studio/model";
import { setLangNow } from "../../src/i18n";
import { EN } from "../../src/i18n/enAll";

beforeAll(() => setLangNow("de", EN));

const act = (id: string, extra: Partial<StudioAction> = {}): StudioAction => ({ id, label: id, run: () => {}, ...extra });
const key = (k: string, mods: { ctrl?: boolean; shift?: boolean; alt?: boolean; meta?: boolean; code?: string; repeat?: boolean } = {}) => ({
  key: k,
  code: mods.code ?? (/^[a-z]$/i.test(k) ? `Key${k.toUpperCase()}` : /^\d$/.test(k) ? `Digit${k}` : ""),
  ctrlKey: !!mods.ctrl,
  metaKey: !!mods.meta,
  altKey: !!mods.alt,
  shiftKey: !!mods.shift,
  repeat: !!mods.repeat,
});

describe("actions", () => {
  it("a later part takes over an id in the place of the first, and menus group, separate and nest", () => {
    const merged = mergeActions(
      [act("undo", { menu: "edit", group: "h" }), act("copy", { menu: "edit", group: "c", label: "Szene kopieren" }), act("dockA", { menu: "view", sub: "Docks" }), act("dockB", { menu: "view", sub: "Docks" })],
      [act("copy", { menu: "edit", group: "c", label: "Clip kopieren" })],
    );
    expect(merged.map((a) => a.id)).toEqual(["undo", "copy", "dockA", "dockB"]);
    expect(merged[1].label).toBe("Clip kopieren");
    expect(menuRows(merged, "edit").map((r) => r.kind)).toEqual(["action", "sep", "action"]);
    const view = menuRows(merged, "view");
    expect(view).toHaveLength(1);
    expect(view[0].kind === "sub" && view[0].entries.length).toBe(2);
  });
});

describe("keymap", () => {
  it("spells combinations one way and matches letters by the physical key on any layout", () => {
    expect(normalizeCombo("shift+ctrl+z")).toBe("Ctrl+Shift+Z");
    expect(normalizeCombo("Strg+Umschalt+k")).toBe("Ctrl+Shift+K");
    expect(normalizeCombo("Ctrl++")).toBe("Ctrl++");
    expect(eventCombos(key("Z", { ctrl: true, shift: true }))).toEqual(["Ctrl+Shift+Z"]);
    // Mac: Cmd counts as Ctrl
    expect(eventCombos(key("z", { meta: true }))).toEqual(["Ctrl+Z"]);
    // German layout: Shift+1 types "!", still Shift+1
    expect(eventCombos(key("!", { shift: true, code: "Digit1" }))).toEqual(["Shift+1"]);
    // Shift+, on a German keyboard types ";": also tried without Shift
    expect(eventCombos(key(";", { shift: true, code: "Comma" }))).toEqual(["Shift+;", ";"]);
    expect(eventCombos(key(" ", { code: "Space" }))).toEqual(["Space"]);
    expect(eventCombos(key("Shift", { shift: true }))).toEqual([]);
    expect(comboLabel("Ctrl+Shift+Delete")).toBe("Strg+Umschalt+Entf");
    expect(comboLabel("Ctrl++")).toBe("Strg++");
  });

  it("keeps the OpenShot defaults, lets the user override them and finds double keys", () => {
    const km = withOverrides({ razor: ["X"], snapping: [] });
    expect(km.sliceSelected).toEqual(["Ctrl+K"]);
    expect(km.rippleDelete).toEqual(["Shift+Delete"]);
    expect(km.razor).toEqual(["X"]);
    expect(km.snapping).toEqual([]);
    // Ctrl+Y belongs to "add track" as in OpenShot, so redo is only Ctrl+Shift+Z
    expect(DEFAULT_KEYS.redo).toEqual(["Ctrl+Shift+Z"]);
    const acts = [act("razor"), act("cut")];
    expect(conflicts(withOverrides({ razor: ["Ctrl+X"] }), acts).get("Ctrl+X")).toEqual(["razor", "cut"]);
    // every default key of the plan is unique
    const all = Object.values(withOverrides({})).flat();
    expect(new Set(all).size).toBe(all.length);
  });

  it("runs the right action, keeps typing in fields and skips disabled ones", () => {
    const km = withOverrides({});
    const undo = act("undo", { inInput: true });
    const play = act("playToggle");
    const del = act("deleteItem", { enabled: false });
    const idx = comboIndex(km, [undo, play, del, act("nextFrame", { repeat: true })]);
    expect(actionForEvent(key("z", { ctrl: true }), idx, false)).toBe(undo);
    expect(actionForEvent(key("z", { ctrl: true }), idx, true)).toBe(undo);
    expect(actionForEvent(key(" ", { code: "Space" }), idx, false)).toBe(play);
    expect(actionForEvent(key(" ", { code: "Space" }), idx, true)).toBeNull();
    expect(actionForEvent(key("Delete"), idx, false)).toBeNull();
    expect(actionForEvent(key("ArrowRight", { repeat: true }), idx, false)?.id).toBe("nextFrame");
    expect(actionForEvent(key(" ", { code: "Space", repeat: true }), idx, false)).toBeNull();
  });
});

describe("history", () => {
  const base = normalizeProject(reelTemplate()) as StudioProject;
  const withMoves = (p: StudioProject, i: number, moves: string): StudioProject => ({ ...p, scenes: p.scenes.map((s, j) => (j === i ? { ...s, moves } : s)) });

  it("names what a change did", () => {
    expect(describeChange(base, withMoves(base, 1, "e4 e5"))).toBe("Szene 2: Züge");
    expect(describeChange(base, { ...base, scenes: [...base.scenes, base.scenes[0]] })).toBe("Szene hinzugefügt");
    expect(describeChange(base, { ...base, scenes: base.scenes.slice(1) })).toBe("Szene gelöscht");
    expect(describeChange(base, { ...base, scenes: [...base.scenes].reverse() })).toBe("Szenen umsortiert");
    expect(describeChange(base, { ...base, video: { ...base.video, speed: 2 } })).toBe("Video & Format");
  });

  it("joins bursts, walks undo/redo and jumps to any step", () => {
    const h = newHistory(base.id);
    const a = withMoves(base, 0, "e4");
    const b = withMoves(a, 0, "e4 e5");
    const c = { ...b, name: "Neu" };
    record(h, base, a, 1000);
    record(h, a, b, 1300); // same burst (typing)
    record(h, b, c, 5000);
    expect(h.past).toHaveLength(2);
    expect(entries(h).map((e) => e.label)).toEqual(["Projekt geöffnet", "Szene 1: Züge", "Name"]);
    expect(step(h, c, "past")).toBe(b);
    expect(entries(h).map((e) => e.state)).toEqual(["past", "now", "future"]);
    // jump to the start, then back to the newest step
    expect(jump(h, b, 0)).toBe(base);
    expect(h.past).toHaveLength(0);
    expect(jump(h, base, 2)).toBe(c);
    expect(h.future).toHaveLength(0);
    // a new change clears redo
    step(h, c, "past");
    record(h, b, { ...b, name: "X" }, 9000);
    expect(h.future).toHaveLength(0);
  });
});

describe("docks", () => {
  it("opens the simple view like OpenShot and the advanced view with everything", () => {
    const s = simpleLayout();
    expect(docksIn(s, "left").map((d) => d.id)).toEqual(["gallery", "media", "sounds", "effects", "transitions", "scenes", "tools"]);
    expect(frontOf(s, "left")).toBe("gallery");
    expect(docksIn(s, "right").map((d) => d.id)).toEqual(["properties"]);
    expect(docksIn(s, "bottom").map((d) => d.id)).toEqual(["timeline"]);
    expect(docksIn(advancedLayout(), "right").map((d) => d.id)).toEqual(["properties", "history"]);
  });

  it("closes, reopens, moves and resizes panels", () => {
    let l = simpleLayout();
    l = toggleDock(l, "gallery");
    expect(frontOf(l, "left")).toBe("media");
    l = showDock(l, "scenes");
    expect(frontOf(l, "left")).toBe("scenes");
    l = moveDock(l, "effects", "right");
    expect(docksIn(l, "right").map((d) => d.id).sort()).toEqual(["effects", "properties"]);
    expect(frontOf(l, "right")).toBe("effects");
    l = moveDock(l, "effects", "left");
    expect(l.moved.effects).toBeUndefined();
    expect(resizeArea(l, "left", 9999).size.left).toBe(520);
    expect(docksIn({ ...l, focus: true }, "left")).toEqual([]);
  });

  it("reads stored layouts safely and opens panels an older version did not know", () => {
    const old = { ...storableLayout(simpleLayout()), known: ["scenes", "properties", "timeline"], open: ["scenes", "properties", "timeline"], size: { left: 50, right: "x" } };
    const l = cleanLayout(JSON.parse(JSON.stringify(old)));
    expect(l.open).toEqual(expect.arrayContaining(["scenes", "properties", "timeline", "media", "effects", "transitions"]));
    expect(l.open).not.toContain("history");
    // The first panel it never heard of comes to the front of its area once.
    expect(frontOf(l, "left")).toBe("gallery");
    const known = cleanLayout(JSON.parse(JSON.stringify({ ...storableLayout(simpleLayout()), front: { left: "media" } })));
    expect(frontOf(known, "left")).toBe("media");
    expect(l.size.left).toBe(180);
    expect(l.size.right).toBe(simpleLayout().size.right);
    expect(cleanLayout("garbage")).toEqual(simpleLayout());
  });
});

describe("studio actions", () => {
  it("keeps the AI import, quick video, promo and sounds in the menus and gives each a key from the plan", async () => {
    const { studioActions } = await import("../../src/ui/studio/shell/studioActions");
    const { compile } = await import("../../src/ui/studio/timeline");
    const project = normalizeProject(reelTemplate()) as StudioProject;
    const opened: string[] = [];
    const noop = () => {};
    const api = new Proxy(
      {
        project,
        projects: [project],
        timeline: compile(project),
        time: 0,
        sel: 0,
        playing: false,
        tool: "none",
        safe: true,
        hasLayer: false,
        canUndo: false,
        canRedo: false,
        canPaste: false,
        canExport: true,
        fullscreen: false,
        layout: simpleLayout(),
        docks: simpleLayout().open.map((id) => ({ id, title: () => id, icon: "scene", area: "left" })),
        views: [],
        lang: "auto",
        openDialog: (d: string) => opened.push(d),
      } as Record<string, unknown>,
      { get: (t, k: string) => (k in t ? t[k] : noop) },
    );
    const list = studioActions(api as never);
    const byId = new Map(list.map((a) => [a.id, a]));
    for (const id of ["aiImport", "quickVideo", "promo", "pgnImport", "soundLibrary"]) {
      expect(byId.get(id)?.menu).toBe("file");
      byId.get(id)?.run();
    }
    expect(opened).toEqual(["ai", "quick", "promo", "pgn", "sounds"]);
    const km = withOverrides({});
    for (const id of ["undo", "redo", "playToggle", "exportVideo", "saveFrame", "addTitle", "jumpStart", "prevEdit"]) expect(km[id]?.length).toBeGreaterThan(0);
    // ids are unique, so the keymap reaches each action
    expect(new Set(list.map((a) => a.id)).size).toBe(list.length);
  });
});

describe("left rail (2026-12-10 layout)", () => {
  it("folds the left panel and opens it again from any rail icon, remembered in storage", () => {
    const folded = { ...simpleLayout(), fold: true };
    // A rail click opens the picked panel in front and unfolds the area.
    const open = showDock(folded, "effects");
    expect(open.fold).toBe(false);
    expect(frontOf(open, "left")).toBe("effects");
    // Opening a panel of another area leaves the fold as it is.
    expect(showDock(folded, "timeline").fold).toBe(true);
    // The fold survives a reload; the status bar is off unless the user turned it on.
    expect(cleanLayout(storableLayout(folded)).fold).toBe(true);
    expect(cleanLayout({}).statusbar).toBe(false);
    expect(cleanLayout({ statusbar: true }).statusbar).toBe(true);
  });
});

describe("tidy menus", () => {
  it("the menu bar has no entry twice and no menu for a single entry", async () => {
    const { studioActions } = await import("../../src/ui/studio/shell/studioActions");
    const api = new Proxy({ project: { id: "p", scenes: [{}], video: { fps: 30, format: "9:16" } }, projects: [], timeline: { scenes: [], total: 0 }, docks: DOCKS, views: [], layout: simpleLayout() } as Record<string, unknown>, { get: (o, k: string) => (k in o ? o[k] : () => {}) });
    const acts = studioActions(api as never);
    const view = menuRows(acts, "view").flatMap((r) => (r.kind === "action" ? [r.action.id] : r.kind === "sub" ? [r.label] : []));
    expect(view).not.toContain("properties");
    expect(view).not.toContain("toggleToolbar");
    expect(menuRows(acts, "help")).toEqual([]);
    // the seven ways to start a video are one row
    expect(menuRows(acts, "file")[0].kind).toBe("sub");
    expect(acts.find((a) => a.id === "showShortcuts")).toBeTruthy();
  });
});
