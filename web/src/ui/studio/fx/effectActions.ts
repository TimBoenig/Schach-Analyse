// Clip menu actions for the editor shell (menu bar, right-click menus, keys):
// keyframes at the playhead, jumping between keyframes, one-click animations
// and speed changes. The shell's keymap binds the OpenShot-style ids
// (insertKeyframe = Alt+Shift+K, …Position/Scale/Rotation/Alpha = Alt+Shift+P/S/R/T).
import { t } from "../../../i18n";
import { FX_KEYS, allKeyTimes, propAt, resetTransform, setSpeed, toggleReverse, addFreeze, clampSpeed, type ClipFx, type FxKey } from "./clipFx";
import { hasKeyAt, neighbourKey, removeKey, setKey } from "./keyframes";
import { applyMotion, clearMotion, MOTION_GROUPS, MOTION_PRESETS } from "./motionPresets";
import type { ClipTarget } from "./PropertiesPanel";

/** Same shape as the shell's StudioAction (shell/actions.ts), kept structural so this file does not depend on the shell. */
export interface FxAction {
  id: string;
  label: string;
  menu?: "clip";
  group?: string;
  sub?: string;
  run: () => void;
  enabled?: boolean;
  checked?: boolean;
}

export interface FxActionCtx {
  /** The clip the actions work on (selected scene, layer or media clip), or null. */
  target: () => ClipTarget | null;
}

const GROUPS: Record<string, FxKey[]> = {
  insertKeyframe: ["x", "y", "scaleX", "scaleY", "rotation", "alpha"],
  insertKeyframePosition: ["x", "y"],
  insertKeyframeScale: ["scaleX", "scaleY"],
  insertKeyframeRotation: ["rotation"],
  insertKeyframeAlpha: ["alpha"],
};

/** Sets keyframes with the current values at the playhead (what an editor's "insert keyframe" does). */
export function insertKeys(fx: ClipFx, keys: FxKey[], kt: number, base: number): ClipFx {
  const out: ClipFx = { ...fx };
  for (const k of keys) {
    if (k === "scaleY" && fx.linked) continue;
    out[k] = setKey(fx[k], kt, propAt(fx, k, kt), undefined, base);
  }
  return out;
}

/** Removes every keyframe at the playhead, effect parameters included. */
export function removeKeysAt(fx: ClipFx, kt: number): ClipFx {
  const out: ClipFx = { ...fx };
  for (const k of FX_KEYS) {
    if (hasKeyAt(fx[k], kt)) out[k] = removeKey(fx[k], kt);
  }
  if (fx.effects)
    out.effects = fx.effects.map((e) => ({
      ...e,
      params: Object.fromEntries(Object.entries(e.params).map(([key, v]) => [key, typeof v !== "string" && hasKeyAt(v, kt) ? removeKey(v, kt) : v])),
    }));
  return out;
}

export function effectActions(ctx: FxActionCtx): FxAction[] {
  const tg = ctx.target();
  const has = !!tg;
  const fx = tg?.fx ?? {};
  const run = (fn: (target: ClipTarget, fx: ClipFx) => ClipFx | undefined) => () => {
    const cur = ctx.target();
    if (cur) cur.onChange(fn(cur, cur.fx ?? {}));
  };
  const keys = allKeyTimes(fx);
  const labels: Record<string, string> = {
    insertKeyframe: t("Keyframe einfügen (alle)"),
    insertKeyframePosition: t("Keyframe: Position"),
    insertKeyframeScale: t("Keyframe: Größe"),
    insertKeyframeRotation: t("Keyframe: Drehung"),
    insertKeyframeAlpha: t("Keyframe: Deckkraft"),
  };
  const list: FxAction[] = Object.entries(GROUPS).map(([id, props]) => ({
    id,
    label: labels[id],
    menu: "clip",
    group: "keys",
    sub: id === "insertKeyframe" ? undefined : t("Keyframe einfügen"),
    enabled: has,
    run: run((c, f) => insertKeys(f, props, c.kt, c.span.inPoint)),
  }));
  list.push(
    { id: "removeKeyframes", label: t("Keyframes hier entfernen"), menu: "clip", group: "keys", enabled: has && keys.some((k) => Math.abs(k - (tg?.kt ?? 0)) <= 1 / 60), run: run((c, f) => removeKeysAt(f, c.kt)) },
    {
      id: "prevKeyframe",
      label: t("Vorheriger Keyframe"),
      menu: "clip",
      group: "keys",
      enabled: has && neighbourKey(keys, tg!.kt, -1) !== null,
      run: () => {
        const c = ctx.target();
        const k = c && neighbourKey(allKeyTimes(c.fx), c.kt, -1);
        if (c && k !== null && k !== undefined) c.onSeek?.(k);
      },
    },
    {
      id: "nextKeyframe",
      label: t("Nächster Keyframe"),
      menu: "clip",
      group: "keys",
      enabled: has && neighbourKey(keys, tg!.kt, 1) !== null,
      run: () => {
        const c = ctx.target();
        const k = c && neighbourKey(allKeyTimes(c.fx), c.kt, 1);
        if (c && k !== null && k !== undefined) c.onSeek?.(k);
      },
    },
  );
  for (const g of MOTION_GROUPS) {
    for (const m of MOTION_PRESETS.filter((x) => x.zone === g.zone)) {
      list.push({
        id: `motion.${m.id}`,
        label: m.label(),
        menu: "clip",
        group: "motion",
        sub: `${t("Animation")}: ${g.label()}`,
        enabled: has,
        run: run((c, f) => applyMotion(f, m.id, c.span, { at: c.kt - c.span.inPoint })),
      });
    }
  }
  list.push({ id: "motion.none", label: t("Keine Animation"), menu: "clip", group: "motion", enabled: has, run: run((_c, f) => clearMotion(f)) });
  list.push({ id: "resetClipProps", label: t("Eigenschaften zurücksetzen"), menu: "clip", group: "motion", enabled: has, run: run((_c, f) => resetTransform(f)) });
  if (tg?.media) {
    for (const s of [0.25, 0.5, 1, 2, 4]) {
      list.push({ id: `speed.${s}`, label: `${String(s).replace(".", ",")}x`, menu: "clip", group: "time", sub: t("Tempo"), checked: clampSpeed(fx.speed) === s, run: run((c, f) => setSpeed(f, s, c.span.inPoint)) });
    }
    list.push(
      { id: "speed.reverse", label: t("Rückwärts abspielen"), menu: "clip", group: "time", sub: t("Tempo"), checked: !!fx.reverse, run: run((c, f) => toggleReverse(f, c.span.inPoint, c.span.length)) },
      { id: "speed.freeze", label: t("Standbild hier (2 s)"), menu: "clip", group: "time", sub: t("Tempo"), run: run((c, f) => addFreeze(f, c.kt - c.span.inPoint, 2, c.span.inPoint)) },
    );
  }
  return list;
}
