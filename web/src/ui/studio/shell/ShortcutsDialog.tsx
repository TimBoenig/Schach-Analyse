// Keyboard shortcuts of the editor, like the keyboard page of a desktop editor's preferences: every action with
// its keys, a search, "Ändern" records the next key press, double keys are marked, everything can go back to
// the defaults. Changes are saved in this browser at once.
import { useEffect, useMemo, useState } from "preact/hooks";

import { t } from "../../../i18n";
import { MENUS, type StudioAction } from "./actions";
import { BROWSER_KEYS, DEFAULT_KEYS, comboLabel, conflicts, eventCombos, normalizeCombo, type Keymap } from "./keymap";
import { MENU_LABEL } from "./MenuBar";

export function ShortcutsDialog(p: { actions: StudioAction[]; keymap: Keymap; overrides: Keymap; onOverrides: (o: Keymap) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [rec, setRec] = useState<string | null>(null);
  const clash = useMemo(() => conflicts(p.keymap, p.actions), [p.keymap, p.actions]);

  useEffect(() => {
    if (!rec) return;
    const on = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") return setRec(null);
      const combo = eventCombos(e)[0];
      if (!combo) return;
      const keys = p.keymap[rec] ?? [];
      if (!keys.includes(combo)) p.onOverrides({ ...p.overrides, [rec]: [...keys, combo] });
      setRec(null);
    };
    window.addEventListener("keydown", on, true);
    return () => window.removeEventListener("keydown", on, true);
  }, [rec, p.keymap, p.overrides]);

  const setKeys = (id: string, keys: string[]) => {
    const next = { ...p.overrides };
    const def = (DEFAULT_KEYS[id] ?? []).map(normalizeCombo);
    if (keys.length === def.length && keys.every((k, i) => k === def[i])) delete next[id];
    else next[id] = keys;
    p.onOverrides(next);
  };

  const needle = q.trim().toLowerCase();
  // Entries for one project, format or view (ids with ":") come and go; they get no keys.
  const visible = p.actions.filter((a) => !a.id.includes(":")).filter((a) => !needle || a.label.toLowerCase().includes(needle) || (p.keymap[a.id] ?? []).some((k) => comboLabel(k).toLowerCase().includes(needle)));
  const groups: [string, StudioAction[]][] = [...MENUS.map((m) => [MENU_LABEL[m](), visible.filter((a) => a.menu === m)] as [string, StudioAction[]]), [t("Nur Tastatur"), visible.filter((a) => !a.menu)]];

  return (
    <div class="studio-modal" role="dialog" aria-modal="true" aria-label={t("Tastenkürzel")} onClick={(e) => e.target === e.currentTarget && !rec && p.onClose()}>
      <div class="studio-modal-card wide nle-keys">
        <div class="nle-keys-head">
          <h3>{t("Tastenkürzel")}</h3>
          <input type="search" placeholder={t("Aktion oder Taste suchen")} value={q} onInput={(e) => setQ(e.currentTarget.value)} aria-label={t("Aktion oder Taste suchen")} />
        </div>
        <p class="nle-keys-note">
          {t("Wie in Schnittprogrammen: J/K/L spulen, C schneidet, S schaltet das Einrasten, Strg+K teilt. Strg+N, Strg+T und Strg+W behält der Browser für sich, dafür gibt es eine zweite Taste.")}
        </p>
        <div class="nle-keys-list">
          {groups
            .filter(([, list]) => list.length)
            .map(([name, list]) => (
              <section key={name}>
                <h4>{name}</h4>
                {list.map((a) => {
                  const keys = p.keymap[a.id] ?? [];
                  return (
                    <div class="nle-keys-row" key={a.id}>
                      <span class="lab">{a.label}</span>
                      <span class="keys">
                        {keys.map((k) => (
                          <kbd key={k} class={`${clash.has(k) ? "clash" : ""} ${BROWSER_KEYS.has(k) ? "browser" : ""}`} title={clash.has(k) ? t("Doppelt belegt: {ids}", { ids: (clash.get(k) ?? []).join(", ") }) : BROWSER_KEYS.has(k) ? t("Diese Taste behält der Browser meistens für sich") : undefined}>
                            {comboLabel(k)}
                            <button onClick={() => setKeys(a.id, keys.filter((x) => x !== k))} aria-label={t("Taste entfernen")}>
                              ×
                            </button>
                          </kbd>
                        ))}
                        {rec === a.id ? <em>{t("Taste drücken … (Esc bricht ab)")}</em> : null}
                      </span>
                      <button class="studio-link" onClick={() => setRec(a.id)}>
                        {t("Hinzufügen")}
                      </button>
                      {p.overrides[a.id] && (
                        <button class="studio-link" onClick={() => setKeys(a.id, (DEFAULT_KEYS[a.id] ?? []).map(normalizeCombo))}>
                          {t("Standard")}
                        </button>
                      )}
                    </div>
                  );
                })}
              </section>
            ))}
        </div>
        <div class="studio-modal-actions">
          <button class="btn ghost" onClick={() => p.onOverrides({})} disabled={!Object.keys(p.overrides).length}>
            {t("Alle zurücksetzen")}
          </button>
          <button class="btn primary" onClick={p.onClose}>
            {t("Fertig")}
          </button>
        </div>
      </div>
    </div>
  );
}
