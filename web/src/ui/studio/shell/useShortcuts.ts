// The one keyboard listener of the editor: looks the key up in the keymap and runs the action. Nothing else in
// the studio listens to window keys (dialogs that record or trap keys listen in the capture phase and stop them).
import { useEffect, useMemo, useRef, useState } from "preact/hooks";

import type { StudioAction } from "./actions";
import { actionForEvent, comboIndex, loadOverrides, saveOverrides, withOverrides, type Keymap } from "./keymap";

/** The keymap with the user's own keys, and a setter that saves them. */
export function useKeymap(): { keymap: Keymap; overrides: Keymap; setOverrides: (o: Keymap) => void } {
  const [overrides, set] = useState<Keymap>(() => loadOverrides());
  const keymap = useMemo(() => withOverrides(overrides), [overrides]);
  const setOverrides = (o: Keymap) => {
    saveOverrides(o);
    set(o);
  };
  return { keymap, overrides, setOverrides };
}

/** Runs actions from the keyboard while `active` (off while a dialog or a recording owns the keys). */
export function useShortcuts(actions: StudioAction[], keymap: Keymap, active: boolean): void {
  const ref = useRef({ actions, keymap, active });
  ref.current = { actions, keymap, active };
  const idx = useMemo(() => comboIndex(keymap, actions), [keymap, actions]);
  const idxRef = useRef(idx);
  idxRef.current = idx;
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (!ref.current.active || e.defaultPrevented) return;
      const target = e.target as HTMLElement | null;
      const inField = !!target?.closest?.("input, textarea, select, [contenteditable=''], [contenteditable='true']");
      // Enter on a focused button presses it; Space plays even after a click left the focus on a button (as in editors).
      if (!inField && e.key === "Enter" && target?.closest?.("button, [role=tab], [role=menuitem], a")) return;
      if (target?.closest?.(".studio-modal")) return;
      const a = actionForEvent(e, idxRef.current, inField);
      if (!a) return;
      e.preventDefault();
      a.run();
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);
}
