// One-click animations for a clip ("Animation" menu): entrances, exits,
// emphasis moves and camera moves, written as keyframes into the clip's
// properties so they stay editable afterwards. The menu and its grouping follow
// a desktop editor's motion menu (OpenShot's served as the model); the entrance
// / exit / emphasis keyframe shapes are taken from Animate.css (MIT licence,
// Copyright (c) 2020 Daniel Eden, https://animate.style/), translated into the
// studio's units: x/y in shares of the picture, scale 1 = 100 %, rotation in
// degrees, shear as a slope.
import { t } from "../../../i18n";
import { newEffect, type ClipEffect } from "./clipEffects";
import { FX_SPECS, propAt, resetTransform, type ClipFx, type FxKey } from "./clipFx";
import { removeRange, setKey, type Curve, type Ease } from "./keyframes";
import type { WipeKind } from "./clipTransitions";

/** Where an animation sits in the clip: its first second, its last second, at the playhead, or across the whole clip. */
export type MotionZone = "in" | "out" | "emphasis" | "whole";

type Track = [number, number, Ease?][];
export interface MotionPreset {
  id: string;
  label: () => string;
  zone: MotionZone;
  group: "fade" | "slide" | "back" | "bounce" | "zoom" | "special" | "emphasis" | "camera" | "wipe";
  /** Keyframes at 0..1 of the zone, values relative to the clip's own value (scale/alpha multiply, the rest add). */
  tracks?: Partial<Record<FxKey, Track>>;
  /** Camera moves set absolute values and cover the picture (fit "crop"). */
  absolute?: boolean;
  /** Blur or wipe entrances/exits: an effect is added whose parameter runs over the zone. */
  effect?: { kind: "blur"; from: number; to: number } | { kind: "mask"; shape: WipeKind; from: number; to: number };
}

const fade = (from: number, to: number): Track => [
  [0, from],
  [1, to],
];
const OC: Ease = "easeOutCubic";
const IQ: Ease = "easeInQuint";
/** Animate.css's "skewX(deg)" as a shear slope. */
const sk = (deg: number) => Math.tan((deg * Math.PI) / 180);

export const MOTION_PRESETS: MotionPreset[] = [
  // Entrances
  { id: "fadeIn", label: () => t("Einblenden"), zone: "in", group: "fade", tracks: { alpha: fade(0, 1) } },
  { id: "fadeInLeft", label: () => t("Einblenden von links"), zone: "in", group: "fade", tracks: { alpha: fade(0, 1), x: [[0, -0.25, OC], [1, 0]] } },
  { id: "fadeInRight", label: () => t("Einblenden von rechts"), zone: "in", group: "fade", tracks: { alpha: fade(0, 1), x: [[0, 0.25, OC], [1, 0]] } },
  { id: "fadeInUp", label: () => t("Einblenden von unten"), zone: "in", group: "fade", tracks: { alpha: fade(0, 1), y: [[0, 0.2, OC], [1, 0]] } },
  { id: "fadeInDown", label: () => t("Einblenden von oben"), zone: "in", group: "fade", tracks: { alpha: fade(0, 1), y: [[0, -0.2, OC], [1, 0]] } },
  { id: "slideInLeft", label: () => t("Hereinschieben von links"), zone: "in", group: "slide", tracks: { x: [[0, -1, OC], [1, 0]] } },
  { id: "slideInRight", label: () => t("Hereinschieben von rechts"), zone: "in", group: "slide", tracks: { x: [[0, 1, OC], [1, 0]] } },
  { id: "slideInUp", label: () => t("Hereinschieben von unten"), zone: "in", group: "slide", tracks: { y: [[0, 1, OC], [1, 0]] } },
  { id: "slideInDown", label: () => t("Hereinschieben von oben"), zone: "in", group: "slide", tracks: { y: [[0, -1, OC], [1, 0]] } },
  {
    id: "backInUp",
    label: () => t("Zurück von unten"),
    zone: "in",
    group: "back",
    tracks: { alpha: [[0, 0.7], [0.8, 0.7], [1, 1]], scaleX: [[0, 0.7], [0.8, 0.7], [1, 1]], scaleY: [[0, 0.7], [0.8, 0.7], [1, 1]], y: [[0, 1.2], [0.8, 0]] },
  },
  {
    id: "backInLeft",
    label: () => t("Zurück von links"),
    zone: "in",
    group: "back",
    tracks: { alpha: [[0, 0.7], [0.8, 0.7], [1, 1]], scaleX: [[0, 0.7], [0.8, 0.7], [1, 1]], scaleY: [[0, 0.7], [0.8, 0.7], [1, 1]], x: [[0, -1.2], [0.8, 0]] },
  },
  {
    id: "bounceIn",
    label: () => t("Hineinhüpfen"),
    zone: "in",
    group: "bounce",
    tracks: {
      alpha: [[0, 0, OC], [0.6, 1]],
      scaleX: [[0, 0.3, OC], [0.2, 1.1, OC], [0.4, 0.9, OC], [0.6, 1.03, OC], [0.8, 0.97, OC], [1, 1]],
      scaleY: [[0, 0.3, OC], [0.2, 1.1, OC], [0.4, 0.9, OC], [0.6, 1.03, OC], [0.8, 0.97, OC], [1, 1]],
    },
  },
  {
    id: "bounceInDown",
    label: () => t("Von oben hüpfen"),
    zone: "in",
    group: "bounce",
    tracks: { alpha: [[0, 0, OC], [0.6, 1]], y: [[0, -1.2, OC], [0.6, 0.04, OC], [0.75, -0.015, OC], [0.9, 0.008, OC], [1, 0]], scaleY: [[0, 2, OC], [0.6, 0.92, OC], [0.75, 0.97, OC], [0.9, 0.99], [1, 1]] },
  },
  {
    id: "bounceInUp",
    label: () => t("Von unten hüpfen"),
    zone: "in",
    group: "bounce",
    tracks: { alpha: [[0, 0, OC], [0.6, 1]], y: [[0, 1.2, OC], [0.6, -0.04, OC], [0.75, 0.015, OC], [0.9, -0.008, OC], [1, 0]], scaleY: [[0, 2, OC], [0.6, 0.92, OC], [0.75, 0.97, OC], [0.9, 0.99], [1, 1]] },
  },
  { id: "zoomIn", label: () => t("Hineinzoomen"), zone: "in", group: "zoom", tracks: { alpha: [[0, 0], [0.5, 1]], scaleX: [[0, 0.3, OC], [1, 1]], scaleY: [[0, 0.3, OC], [1, 1]] } },
  {
    id: "popIn",
    label: () => t("Aufploppen"),
    zone: "in",
    group: "zoom",
    tracks: { alpha: [[0, 0], [0.4, 1]], scaleX: [[0, 0, "easeOutBack"], [0.8, 1.1], [1, 1]], scaleY: [[0, 0, "easeOutBack"], [0.8, 1.1], [1, 1]] },
  },
  { id: "spiralIn", label: () => t("Hineindrehen"), zone: "in", group: "special", tracks: { rotation: [[0, -360, OC], [1, 0]], scaleX: [[0, 0, OC], [1, 1]], scaleY: [[0, 0, OC], [1, 1]], alpha: fade(0, 1) } },
  { id: "rotateIn", label: () => t("Eindrehen"), zone: "in", group: "special", tracks: { rotation: [[0, -200, OC], [1, 0]], alpha: fade(0, 1) } },
  { id: "rollIn", label: () => t("Hereinrollen"), zone: "in", group: "special", tracks: { x: [[0, -1, OC], [1, 0]], rotation: [[0, -120, OC], [1, 0]], alpha: fade(0, 1) } },
  {
    id: "lightSpeedIn",
    label: () => t("Lichtgeschwindigkeit"),
    zone: "in",
    group: "special",
    tracks: { x: [[0, 1, "easeOut"], [0.6, 0]], shearX: [[0, sk(-30)], [0.6, sk(20)], [0.8, sk(-5)], [1, 0]], alpha: [[0, 0], [0.6, 1]] },
  },
  { id: "blurIn", label: () => t("Aus der Unschärfe"), zone: "in", group: "special", tracks: { alpha: fade(0, 1) }, effect: { kind: "blur", from: 1, to: 0 } },
  { id: "wipeInLeft", label: () => t("Aufwischen von links"), zone: "in", group: "wipe", effect: { kind: "mask", shape: "wipe-left", from: 0, to: 1 } },
  { id: "wipeInCircle", label: () => t("Kreis öffnen"), zone: "in", group: "wipe", effect: { kind: "mask", shape: "circle-out", from: 0, to: 1 } },
  { id: "wipeInClock", label: () => t("Uhr aufdecken"), zone: "in", group: "wipe", effect: { kind: "mask", shape: "clock", from: 0, to: 1 } },
  { id: "wipeInChecker", label: () => t("Schachbrett aufdecken"), zone: "in", group: "wipe", effect: { kind: "mask", shape: "checker", from: 0, to: 1 } },

  // Exits
  { id: "fadeOut", label: () => t("Ausblenden"), zone: "out", group: "fade", tracks: { alpha: fade(1, 0) } },
  { id: "fadeOutLeft", label: () => t("Ausblenden nach links"), zone: "out", group: "fade", tracks: { alpha: fade(1, 0), x: [[0, 0, IQ], [1, -0.25]] } },
  { id: "fadeOutRight", label: () => t("Ausblenden nach rechts"), zone: "out", group: "fade", tracks: { alpha: fade(1, 0), x: [[0, 0, IQ], [1, 0.25]] } },
  { id: "fadeOutUp", label: () => t("Ausblenden nach oben"), zone: "out", group: "fade", tracks: { alpha: fade(1, 0), y: [[0, 0, IQ], [1, -0.2]] } },
  { id: "fadeOutDown", label: () => t("Ausblenden nach unten"), zone: "out", group: "fade", tracks: { alpha: fade(1, 0), y: [[0, 0, IQ], [1, 0.2]] } },
  { id: "slideOutLeft", label: () => t("Hinausschieben nach links"), zone: "out", group: "slide", tracks: { x: [[0, 0, "easeIn"], [1, -1]] } },
  { id: "slideOutRight", label: () => t("Hinausschieben nach rechts"), zone: "out", group: "slide", tracks: { x: [[0, 0, "easeIn"], [1, 1]] } },
  { id: "slideOutUp", label: () => t("Hinausschieben nach oben"), zone: "out", group: "slide", tracks: { y: [[0, 0, "easeIn"], [1, -1]] } },
  { id: "slideOutDown", label: () => t("Hinausschieben nach unten"), zone: "out", group: "slide", tracks: { y: [[0, 0, "easeIn"], [1, 1]] } },
  {
    id: "backOutDown",
    label: () => t("Zurück nach unten"),
    zone: "out",
    group: "back",
    tracks: { alpha: [[0, 1], [0.2, 0.7], [1, 0.7]], scaleX: [[0, 1], [0.2, 0.7], [1, 0.7]], scaleY: [[0, 1], [0.2, 0.7], [1, 0.7]], y: [[0.2, 0], [1, 1.2]] },
  },
  { id: "bounceOut", label: () => t("Hinaushüpfen"), zone: "out", group: "bounce", tracks: { alpha: [[0.5, 1], [1, 0]], scaleX: [[0, 1], [0.2, 0.9], [0.5, 1.1], [0.55, 1.1], [1, 0.3]], scaleY: [[0, 1], [0.2, 0.9], [0.5, 1.1], [0.55, 1.1], [1, 0.3]] } },
  { id: "zoomOut", label: () => t("Hinauszoomen"), zone: "out", group: "zoom", tracks: { alpha: [[0, 1], [0.5, 0]], scaleX: [[0, 1, "easeIn"], [0.5, 0.3]], scaleY: [[0, 1, "easeIn"], [0.5, 0.3]] } },
  { id: "popOut", label: () => t("Wegploppen"), zone: "out", group: "zoom", tracks: { alpha: [[0, 1], [1, 0]], scaleX: [[0, 1], [0.2, 1.1, "easeInBack"], [1, 0]], scaleY: [[0, 1], [0.2, 1.1, "easeInBack"], [1, 0]] } },
  { id: "spiralOut", label: () => t("Hinausdrehen"), zone: "out", group: "special", tracks: { rotation: [[0, 0, "easeIn"], [1, 360]], scaleX: [[0, 1, "easeIn"], [1, 0]], scaleY: [[0, 1, "easeIn"], [1, 0]], alpha: fade(1, 0) } },
  { id: "blurOut", label: () => t("In die Unschärfe"), zone: "out", group: "special", tracks: { alpha: fade(1, 0) }, effect: { kind: "blur", from: 0, to: 1 } },
  { id: "wipeOutRight", label: () => t("Wegwischen nach rechts"), zone: "out", group: "wipe", effect: { kind: "mask", shape: "wipe-left", from: 1, to: 0 } },
  { id: "wipeOutCircle", label: () => t("Kreis schließen"), zone: "out", group: "wipe", effect: { kind: "mask", shape: "circle-out", from: 1, to: 0 } },

  // Emphasis (one second from the playhead)
  {
    id: "bounce",
    label: () => t("Hüpfen"),
    zone: "emphasis",
    group: "emphasis",
    tracks: {
      y: [[0, 0, OC], [0.2, 0, OC], [0.4, -0.06, IQ], [0.43, -0.06, IQ], [0.53, 0, OC], [0.7, -0.03, IQ], [0.8, 0, OC], [0.9, -0.008], [1, 0]],
      scaleY: [[0, 1, OC], [0.2, 1, OC], [0.4, 1.1, IQ], [0.43, 1.1, IQ], [0.53, 1, OC], [0.7, 1.05, IQ], [0.8, 0.95], [0.9, 1.02], [1, 1]],
    },
  },
  { id: "flash", label: () => t("Blinken"), zone: "emphasis", group: "emphasis", tracks: { alpha: [[0, 1], [0.25, 0], [0.5, 1], [0.75, 0], [1, 1]] } },
  { id: "pulse", label: () => t("Pulsieren"), zone: "emphasis", group: "emphasis", tracks: { scaleX: [[0, 1], [0.5, 1.05], [1, 1]], scaleY: [[0, 1], [0.5, 1.05], [1, 1]] } },
  { id: "heartBeat", label: () => t("Herzschlag"), zone: "emphasis", group: "emphasis", tracks: { scaleX: [[0, 1], [0.14, 1.3], [0.28, 1], [0.42, 1.3], [0.7, 1]], scaleY: [[0, 1], [0.14, 1.3], [0.28, 1], [0.42, 1.3], [0.7, 1]] } },
  {
    id: "rubberBand",
    label: () => t("Gummiband"),
    zone: "emphasis",
    group: "emphasis",
    tracks: {
      scaleX: [[0, 1], [0.3, 1.25], [0.4, 0.75], [0.5, 1.15], [0.65, 0.95], [0.75, 1.05], [1, 1]],
      scaleY: [[0, 1], [0.3, 0.75], [0.4, 1.25], [0.5, 0.85], [0.65, 1.05], [0.75, 0.95], [1, 1]],
    },
  },
  { id: "shakeX", label: () => t("Schütteln"), zone: "emphasis", group: "emphasis", tracks: { x: [[0, 0], ...[0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9].map((k, i): [number, number] => [k, i % 2 ? 0.01 : -0.01]), [1, 0]] } },
  { id: "shakeY", label: () => t("Rütteln"), zone: "emphasis", group: "emphasis", tracks: { y: [[0, 0], ...[0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9].map((k, i): [number, number] => [k, i % 2 ? 0.01 : -0.01]), [1, 0]] } },
  { id: "swing", label: () => t("Schwingen"), zone: "emphasis", group: "emphasis", tracks: { rotation: [[0, 0], [0.2, 15], [0.4, -10], [0.6, 5], [0.8, -5], [1, 0]], originY: [[0, -0.5], [1, -0.5]] } },
  {
    id: "tada",
    label: () => t("Tada"),
    zone: "emphasis",
    group: "emphasis",
    tracks: {
      scaleX: [[0, 1], [0.1, 0.9], [0.2, 0.9], [0.3, 1.1], [0.9, 1.1], [1, 1]],
      scaleY: [[0, 1], [0.1, 0.9], [0.2, 0.9], [0.3, 1.1], [0.9, 1.1], [1, 1]],
      rotation: [[0, 0], [0.1, -3], [0.2, -3], [0.3, 3], [0.4, -3], [0.5, 3], [0.6, -3], [0.7, 3], [0.8, -3], [0.9, 3], [1, 0]],
    },
  },
  {
    id: "wobble",
    label: () => t("Wackeln"),
    zone: "emphasis",
    group: "emphasis",
    tracks: { x: [[0, 0], [0.15, -0.06], [0.3, 0.05], [0.45, -0.04], [0.6, 0.025], [0.75, -0.012], [1, 0]], rotation: [[0, 0], [0.15, -5], [0.3, 3], [0.45, -3], [0.6, 2], [0.75, -1], [1, 0]] },
  },
  {
    id: "jello",
    label: () => t("Wackelpudding"),
    zone: "emphasis",
    group: "emphasis",
    tracks: {
      shearX: [[0, 0], [0.111, 0], [0.222, sk(-12.5)], [0.333, sk(6.25)], [0.444, sk(-3.125)], [0.555, sk(1.5625)], [0.666, sk(-0.78)], [0.777, sk(0.39)], [0.888, sk(-0.195)], [1, 0]],
      shearY: [[0, 0], [0.111, 0], [0.222, sk(-12.5)], [0.333, sk(6.25)], [0.444, sk(-3.125)], [0.555, sk(1.5625)], [0.666, sk(-0.78)], [0.777, sk(0.39)], [0.888, sk(-0.195)], [1, 0]],
    },
  },

  // Camera moves across the whole clip (the clip covers the picture, so no edge ever shows)
  { id: "pushIn", label: () => t("Kamera: heranfahren"), zone: "whole", group: "camera", absolute: true, tracks: { scaleX: [[0, 1, "linear"], [1, 1.2]], scaleY: [[0, 1, "linear"], [1, 1.2]] } },
  { id: "pullOut", label: () => t("Kamera: zurückfahren"), zone: "whole", group: "camera", absolute: true, tracks: { scaleX: [[0, 1.2, "linear"], [1, 1]], scaleY: [[0, 1.2, "linear"], [1, 1]] } },
  { id: "panLeft", label: () => t("Kamera: Schwenk nach links"), zone: "whole", group: "camera", absolute: true, tracks: { scaleX: [[0, 1.25], [1, 1.25]], scaleY: [[0, 1.25], [1, 1.25]], x: [[0, -0.12, "linear"], [1, 0.12]] } },
  { id: "panRight", label: () => t("Kamera: Schwenk nach rechts"), zone: "whole", group: "camera", absolute: true, tracks: { scaleX: [[0, 1.25], [1, 1.25]], scaleY: [[0, 1.25], [1, 1.25]], x: [[0, 0.12, "linear"], [1, -0.12]] } },
  { id: "panUp", label: () => t("Kamera: Schwenk nach oben"), zone: "whole", group: "camera", absolute: true, tracks: { scaleX: [[0, 1.25], [1, 1.25]], scaleY: [[0, 1.25], [1, 1.25]], y: [[0, -0.12, "linear"], [1, 0.12]] } },
  { id: "panDown", label: () => t("Kamera: Schwenk nach unten"), zone: "whole", group: "camera", absolute: true, tracks: { scaleX: [[0, 1.25], [1, 1.25]], scaleY: [[0, 1.25], [1, 1.25]], y: [[0, 0.12, "linear"], [1, -0.12]] } },
  {
    id: "kenBurnsIn",
    label: () => t("Ken Burns: hinein"),
    zone: "whole",
    group: "camera",
    absolute: true,
    tracks: { scaleX: [[0, 1.05, "easeInOut"], [1, 1.28]], scaleY: [[0, 1.05, "easeInOut"], [1, 1.28]], x: [[0, 0.02, "easeInOut"], [1, -0.08]], y: [[0, 0.01, "easeInOut"], [1, -0.03]] },
  },
  {
    id: "kenBurnsOut",
    label: () => t("Ken Burns: heraus"),
    zone: "whole",
    group: "camera",
    absolute: true,
    tracks: { scaleX: [[0, 1.28, "easeInOut"], [1, 1.05]], scaleY: [[0, 1.28, "easeInOut"], [1, 1.05]], x: [[0, -0.08, "easeInOut"], [1, 0.02]], y: [[0, -0.03, "easeInOut"], [1, 0.01]] },
  },
];

export const MOTION_GROUPS: { zone: MotionZone; label: () => string }[] = [
  { zone: "in", label: () => t("Eingang") },
  { zone: "out", label: () => t("Ausgang") },
  { zone: "emphasis", label: () => t("Betonung") },
  { zone: "whole", label: () => t("Kamera") },
];

export const motionPreset = (id: string): MotionPreset | undefined => MOTION_PRESETS.find((m) => m.id === id);

export interface ClipSpan {
  /** In-point (key time of the clip's first frame; 0 for scenes and layers). */
  inPoint: number;
  /** Length on the timeline in seconds. */
  length: number;
}

/** The key-time window an animation of this zone covers: its first/last `dur` seconds, `dur` from the playhead, or all of it. */
export function zoneWindow(zone: MotionZone, span: ClipSpan, dur = 1, at = 0): [number, number] {
  const a = span.inPoint;
  const b = span.inPoint + Math.max(0.04, span.length);
  const d = Math.min(Math.max(0.1, dur), b - a);
  if (zone === "in") return [a, a + d];
  if (zone === "out") return [b - d, b];
  if (zone === "emphasis") {
    const s = Math.max(a, Math.min(b - d, a + at));
    return [s, s + d];
  }
  return [a, b];
}

const MULTIPLY = new Set<FxKey>(["scaleX", "scaleY", "alpha"]);

/**
 * Writes a preset into the clip's keyframes. Relative presets build on what the clip already does at the edge of the zone (a clip made
 * half as big pops in to half size); camera presets frame absolutely. Keyframes already inside the zone on the same properties are
 * replaced, everything else stays.
 */
export function applyMotion(fx: ClipFx, presetId: string, span: ClipSpan, opts: { dur?: number; at?: number } = {}): ClipFx {
  const m = motionPreset(presetId);
  if (!m) return fx;
  const [a, b] = zoneWindow(m.zone, span, opts.dur ?? (m.zone === "emphasis" ? 1 : m.zone === "whole" ? span.length : 0.6), opts.at ?? 0);
  // The resting moment the relative values build on: the end of an entrance, the start of an exit or emphasis.
  const rest = m.zone === "in" ? b : a;
  let out: ClipFx = { ...fx };
  if (m.absolute) out.fit = out.fit === "none" || out.fit === undefined || out.fit === "fit" ? "crop" : out.fit;
  if (m.tracks?.scaleX && m.tracks?.scaleY) out.linked = out.linked ?? true;
  for (const [key, track] of Object.entries(m.tracks ?? {}) as [FxKey, Track][]) {
    const base = propAt(fx, key, rest);
    const spec = FX_SPECS[key];
    let curve: Curve | undefined = removeRange(out[key], a, b, spec.def);
    for (const [k, v, ease] of track) {
      const val = m.absolute ? v : MULTIPLY.has(key) ? v * base : v + base;
      curve = setKey(curve, a + k * (b - a), val, ease, a);
    }
    // A keyframe just outside the zone keeps the rest of the clip at its resting value.
    out[key] = curve;
  }
  if (m.effect) {
    const fxEffects = [...(out.effects ?? [])];
    const kind = m.effect.kind;
    let e: ClipEffect | undefined = fxEffects.find((x) => x.kind === kind && (kind !== "mask" || x.params.shape === (m.effect as { shape: string }).shape));
    if (!e) {
      e = newEffect(kind);
      if (m.effect.kind === "mask") e.params.shape = m.effect.shape;
      fxEffects.push(e);
    }
    const key = kind === "blur" ? "radius" : "progress";
    let c: Curve = removeRange(e.params[key] as Curve, a, b, 0);
    c = setKey(c, a, m.effect.from, "easeOut", a);
    c = setKey(c, b, m.effect.to, undefined, a);
    e = { ...e, params: { ...e.params, [key]: c } };
    if (m.effect.kind === "mask") e.params.softness = 0.06;
    out.effects = fxEffects.map((x) => (x.id === e!.id ? e! : x));
  }
  return out;
}

/** "No animation": removes every keyframe and camera framing, keeps effects that were not made by an animation. */
export function clearMotion(fx: ClipFx): ClipFx {
  return resetTransform(fx);
}
