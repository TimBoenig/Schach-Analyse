// Menu bar of the editor (Datei, Bearbeiten, Ansicht …) like a desktop editing program: a click opens a menu,
// moving the mouse over the bar while one is open switches menus, every entry shows its keys, toggles show a
// tick, one level of sub-menus opens to the side. Entries come from the action list (actions.ts).
import { useEffect, useRef, useState } from "preact/hooks";

import { t } from "../../../i18n";
import { Icon } from "../studioIcons";
import { menuRows, type MenuId, type MenuRow, type StudioAction } from "./actions";
import { comboLabel, type Keymap } from "./keymap";

export const MENU_LABEL: Record<MenuId, () => string> = {
  file: () => t("Datei"),
  edit: () => t("Bearbeiten"),
  view: () => t("Ansicht"),
  title: () => t("Titel"),
  scene: () => t("Szene"),
  clip: () => t("Clip"),
  timeline: () => t("Zeitleiste"),
  help: () => t("Hilfe"),
};

export function keysLabel(keymap: Keymap, id: string): string {
  const k = keymap[id]?.[0];
  return k ? comboLabel(k) : "";
}

export function MenuBar({ actions, keymap, menus }: { actions: StudioAction[]; keymap: Keymap; menus: MenuId[] }) {
  const [open, setOpen] = useState<MenuId | null>(null);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      if (!root.current?.contains(e.target as Node)) setOpen(null);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(null);
      } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        const i = shown.indexOf(open);
        const next = shown[(i + (e.key === "ArrowRight" ? 1 : -1) + shown.length) % shown.length];
        e.preventDefault();
        e.stopPropagation();
        setOpen(next);
      }
    };
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("keydown", key, true);
    };
  });
  const shown = menus.filter((m) => actions.some((a) => a.menu === m));
  const run = (a: StudioAction) => {
    setOpen(null);
    // After the menu is gone, so a dialog the action opens gets the focus.
    window.setTimeout(a.run, 0);
  };
  return (
    <div class="nle-menubar" role="menubar" ref={root}>
      {shown.map((m) => (
        <div class="nle-menu" key={m}>
          <button
            role="menuitem"
            aria-haspopup="menu"
            aria-expanded={open === m}
            class={open === m ? "on" : ""}
            onClick={() => setOpen(open === m ? null : m)}
            onPointerEnter={(e) => e.pointerType === "mouse" && open && open !== m && setOpen(m)}
          >
            {MENU_LABEL[m]()}
          </button>
          {open === m && <MenuList rows={menuRows(actions, m)} keymap={keymap} onRun={run} />}
        </div>
      ))}
    </div>
  );
}

function MenuList({ rows, keymap, onRun, side }: { rows: MenuRow[]; keymap: Keymap; onRun: (a: StudioAction) => void; side?: boolean }) {
  const [sub, setSub] = useState<number | null>(null);
  return (
    <div class={`nle-menu-list ${side ? "nle-side" : ""}`} role="menu">
      {rows.map((r, i) => {
        if (r.kind === "sep") return <hr key={`s${i}`} />;
        if (r.kind === "sub")
          return (
            <div key={`u${i}`} class="nle-menu-sub" onPointerEnter={() => setSub(i)} onPointerLeave={() => setSub((s) => (s === i ? null : s))}>
              <button role="menuitem" aria-haspopup="menu" aria-expanded={sub === i} onClick={() => setSub(sub === i ? null : i)}>
                <span class="tick" />
                <span class="lab">{r.label}</span>
                <span class="arrow">›</span>
              </button>
              {sub === i && <MenuList rows={r.entries} keymap={keymap} onRun={onRun} side />}
            </div>
          );
        const a = r.action;
        return (
          <button
            key={a.id}
            role={a.checked === undefined ? "menuitem" : "menuitemcheckbox"}
            aria-checked={a.checked === undefined ? undefined : a.checked}
            disabled={a.enabled === false}
            title={a.desc}
            onPointerEnter={() => setSub(null)}
            onClick={() => onRun(a)}
          >
            <span class="tick">{a.checked ? "✓" : a.icon ? <Icon name={a.icon} size={15} /> : null}</span>
            <span class="lab">{a.label}</span>
            <kbd>{keysLabel(keymap, a.id)}</kbd>
          </button>
        );
      })}
    </div>
  );
}
