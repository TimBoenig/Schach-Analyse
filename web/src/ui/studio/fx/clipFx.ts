// Properties of one clip on the picture: size, position, rotation, opacity,
// shear, volume, speed and a stack of effects, each value a keyframe curve.
// Modelled on the clip properties of a desktop editor in the style of
// OpenShot (location, scale, rotation, alpha, gravity, scale mode, time and
// volume curves), written from scratch for the studio. Pure data and maths:
// the drawing lives in clipRender.ts.
//
// Used by scenes (Scene.fx), picture/text layers (Overlay.fx) and the free media clips of the multi-track timeline (clip.props).
//
// Time: every curve is indexed by the clip's KEY TIME = the clip's in-point (source second where it starts) plus the seconds since it
// came on the timeline. Trimming the start therefore leaves the animation on the content it belongs to; a speed change scales the key
// times (setSpeed), so the animation keeps its place in the clip. For scenes and layers the in-point is 0.
import { t } from "../../../i18n";
import { curveAt, isAnimated, reverseCurve, sanitizeCurve, scaleTimes, shiftTimes, type Curve } from "./keyframes";
import { sanitizeEffects, type ClipEffect } from "./clipEffects";
import { sanitizeEq, type SoundEq } from "./soundEq";

/** Animatable properties, in the order of the properties panel. */
export type FxKey = "x" | "y" | "scaleX" | "scaleY" | "rotation" | "alpha" | "shearX" | "shearY" | "originX" | "originY" | "volume";
export const FX_KEYS: FxKey[] = ["x", "y", "scaleX", "scaleY", "rotation", "alpha", "shearX", "shearY", "originX", "originY", "volume"];

/** How the clip is fitted into the picture before its own scale: inside (letterbox), covering, stretched, or at its natural size. */
export type Fit = "fit" | "crop" | "stretch" | "none";
export const FITS: Fit[] = ["fit", "crop", "stretch", "none"];
/** Where the fitted clip is anchored before its offset (nine places, like a layout's gravity). */
export type Gravity = "tl" | "t" | "tr" | "l" | "c" | "r" | "bl" | "b" | "br";
export const GRAVITIES: Gravity[] = ["tl", "t", "tr", "l", "c", "r", "bl", "b", "br"];

/** How a clip's picture mixes with what lies under it: normal, or like the blend modes of a photo editor (screen lightens, multiply darkens, add glows). */
export type Blend = "normal" | "screen" | "multiply" | "overlay" | "lighten" | "darken" | "add";
export const BLENDS: Blend[] = ["normal", "screen", "multiply", "overlay", "lighten", "darken", "add"];
export const BLEND_LABEL: Record<Blend, () => string> = {
  normal: () => t("Normal"),
  screen: () => t("Aufhellen (Screen)"),
  multiply: () => t("Abdunkeln (Multiply)"),
  overlay: () => t("Überlagern (Overlay)"),
  lighten: () => t("Heller"),
  darken: () => t("Dunkler"),
  add: () => t("Leuchten (Add)"),
};
/** The canvas composite operation of a blend mode. */
export const blendOp = (b: Blend | undefined): GlobalCompositeOperation => (!b || b === "normal" ? "source-over" : b === "add" ? "lighter" : b);

export interface Freeze {
  /** Second since the clip's start (timeline seconds) where the picture stops. */
  at: number;
  /** Seconds it stays still; the clip gets this much longer. */
  dur: number;
}

export interface ClipFx {
  x?: Curve;
  y?: Curve;
  scaleX?: Curve;
  scaleY?: Curve;
  rotation?: Curve;
  alpha?: Curve;
  shearX?: Curve;
  shearY?: Curve;
  originX?: Curve;
  originY?: Curve;
  volume?: Curve;
  /** Scale both axes together in the panel (one "Größe" row instead of two). */
  linked?: boolean;
  fit?: Fit;
  gravity?: Gravity;
  /** Mix with the picture below (default normal). */
  blend?: Blend;
  /** Rounded corners as a share of the clip's short side, 0..0.5 (0.5 = a circle for a square clip). */
  corner?: number;
  /** Crop: the share of the picture cut off at the left, top, right and bottom edge (each 0..0.9, left + right and top + bottom below 0.95). */
  crop?: [number, number, number, number];
  /** Sound fades in seconds at the start and at the end of the clip (films and audio clips). */
  fadeIn?: number;
  fadeOut?: number;
  /** The clip's own sound is switched off (its sound was detached onto an audio track, or the user silenced it). */
  audioOff?: boolean;
  /** Tone controls of the clip's sound (bass, voice, treble, rumble cut), soundEq.ts. */
  eq?: SoundEq;
  /** Playback speed of the media, 1 = normal (0.1..8). */
  speed?: number;
  reverse?: boolean;
  freeze?: Freeze;
  /** Time remap: the source second shown at each key time (overrides speed and reverse). */
  time?: Curve;
  effects?: ClipEffect[];
}

export interface FxSpec {
  key: FxKey;
  label: () => string;
  /** Neutral value. */
  def: number;
  min: number;
  max: number;
  step: number;
  /** Shown in the panel as a percentage of this (1 = 100 %), or as degrees. */
  unit: "%" | "°" | "";
  /** Only for clips that carry sound. */
  audio?: boolean;
}

export const FX_SPECS: Record<FxKey, FxSpec> = {
  x: { key: "x", label: () => t("Position X"), def: 0, min: -2, max: 2, step: 0.005, unit: "%" },
  y: { key: "y", label: () => t("Position Y"), def: 0, min: -2, max: 2, step: 0.005, unit: "%" },
  scaleX: { key: "scaleX", label: () => t("Breite"), def: 1, min: 0, max: 6, step: 0.01, unit: "%" },
  scaleY: { key: "scaleY", label: () => t("Höhe"), def: 1, min: 0, max: 6, step: 0.01, unit: "%" },
  rotation: { key: "rotation", label: () => t("Drehung"), def: 0, min: -720, max: 720, step: 0.5, unit: "°" },
  alpha: { key: "alpha", label: () => t("Deckkraft"), def: 1, min: 0, max: 1, step: 0.01, unit: "%" },
  shearX: { key: "shearX", label: () => t("Scherung X"), def: 0, min: -2, max: 2, step: 0.01, unit: "" },
  shearY: { key: "shearY", label: () => t("Scherung Y"), def: 0, min: -2, max: 2, step: 0.01, unit: "" },
  originX: { key: "originX", label: () => t("Drehpunkt X"), def: 0.5, min: 0, max: 1, step: 0.01, unit: "%" },
  originY: { key: "originY", label: () => t("Drehpunkt Y"), def: 0.5, min: 0, max: 1, step: 0.01, unit: "%" },
  volume: { key: "volume", label: () => t("Lautstärke"), def: 1, min: 0, max: 2, step: 0.01, unit: "%", audio: true },
};

export const FIT_LABEL: Record<Fit, () => string> = {
  fit: () => t("Einpassen"),
  crop: () => t("Füllen (zuschneiden)"),
  stretch: () => t("Strecken"),
  none: () => t("Originalgröße"),
};
export const GRAVITY_LABEL: Record<Gravity, () => string> = {
  tl: () => t("Oben links"),
  t: () => t("Oben"),
  tr: () => t("Oben rechts"),
  l: () => t("Links"),
  c: () => t("Mitte"),
  r: () => t("Rechts"),
  bl: () => t("Unten links"),
  b: () => t("Unten"),
  br: () => t("Unten rechts"),
};

/** The value of one property at a key time (its neutral value when the clip has none). */
export function propAt(fx: ClipFx | null | undefined, key: FxKey, kt: number): number {
  const s = FX_SPECS[key];
  const v = curveAt(fx?.[key], kt, s.def);
  return Math.max(s.min, Math.min(s.max, v));
}

/** Key time of a clip at a second of the timeline. */
export const keyTime = (inPoint: number, position: number, tk: number): number => inPoint + (tk - position);

/** Whether a clip's properties change the picture or the sound at all (most clips: no, and they are drawn the cheap way). */
export function isNeutral(fx: ClipFx | null | undefined): boolean {
  if (!fx) return true;
  for (const k of FX_KEYS) {
    const c = fx[k];
    if (c === undefined) continue;
    if (typeof c === "number" ? c !== FX_SPECS[k].def : c.length) return false;
  }
  if (fx.effects?.some((e) => e.on !== false)) return false;
  if ((fx.speed ?? 1) !== 1 || fx.reverse || fx.freeze || isAnimated(fx.time)) return false;
  if ((fx.blend && fx.blend !== "normal") || (fx.corner ?? 0) > 0 || fx.crop || fx.fadeIn || fx.fadeOut) return false;
  return (fx.fit ?? "fit") === "fit" && (fx.gravity ?? "c") === "c";
}

export const clampSpeed = (s: number | undefined): number => (s && Number.isFinite(s) ? Math.max(0.1, Math.min(8, s)) : 1);

/** Length of a clip on the timeline in seconds, from its source range and its speed/freeze. */
export function clipDuration(fx: ClipFx | null | undefined, inPoint: number, outPoint: number): number {
  const src = Math.max(0, outPoint - inPoint);
  if (fx && isAnimated(fx.time)) {
    const keys = fx.time;
    return Math.max(0.04, keys[keys.length - 1].t - inPoint);
  }
  return src / clampSpeed(fx?.speed) + Math.max(0, fx?.freeze?.dur ?? 0);
}

/**
 * The source second a clip shows `local` seconds after it came on the timeline: speed, reverse, a freeze frame or a time remap curve.
 * Always inside [inPoint, outPoint].
 */
export function sourceTime(fx: ClipFx | null | undefined, local: number, inPoint: number, outPoint: number): number {
  const clamp = (v: number) => Math.max(inPoint, Math.min(outPoint, v));
  if (!fx) return clamp(inPoint + local);
  if (isAnimated(fx.time)) return clamp(curveAt(fx.time, inPoint + local, inPoint + local));
  let l = Math.max(0, local);
  const fr = fx.freeze;
  if (fr && fr.dur > 0) l = l < fr.at ? l : l < fr.at + fr.dur ? fr.at : l - fr.dur;
  const s = clampSpeed(fx.speed);
  return clamp(fx.reverse ? outPoint - l * s : inPoint + l * s);
}

/** Volume factor at a key time (1 = as recorded); 0 while a freeze frame holds or the speed is far from 1 is left to the mixer. */
export const volumeAt = (fx: ClipFx | null | undefined, kt: number): number => propAt(fx, "volume", kt);

/**
 * Changes the speed and keeps the animation on the content: the clip gets longer or shorter by old/new, and every key time after the
 * in-point is scaled by the same factor (what a retime does in a desktop editor).
 */
export function setSpeed(fx: ClipFx, speed: number, inPoint = 0): ClipFx {
  const old = clampSpeed(fx.speed);
  const next = clampSpeed(speed);
  const f = old / next;
  return mapCurves({ ...fx, speed: next === 1 ? undefined : next }, (c) => scaleTimes(c, f, inPoint));
}

/** Plays the clip backwards (or forwards again); its animation is mirrored inside the clip so it still fits the picture. */
export function toggleReverse(fx: ClipFx, inPoint: number, length: number): ClipFx {
  const next = mapCurves(fx, (c) => reverseCurve(c, inPoint, inPoint + length));
  return { ...next, reverse: fx.reverse ? undefined : true };
}

/** Holds the picture for `dur` seconds at `at` (seconds since the clip's start); later keyframes move back by the same amount. */
export function addFreeze(fx: ClipFx, at: number, dur: number, inPoint = 0): ClipFx {
  const shifted = mapCurves(fx, (c) => (Array.isArray(c) ? c.map((p) => (p.t > inPoint + at ? { ...p, t: p.t + dur } : p)) : c));
  return { ...shifted, freeze: { at: Math.max(0, at), dur: Math.max(0.04, dur) } };
}

/** Applies a function to every curve of the clip, its effects' parameters included. */
export function mapCurves(fx: ClipFx, fn: (c: Curve | undefined) => Curve | undefined): ClipFx {
  const out: ClipFx = { ...fx };
  for (const k of FX_KEYS) if (fx[k] !== undefined) out[k] = fn(fx[k]);
  if (fx.time !== undefined) out.time = fn(fx.time);
  if (fx.effects) {
    out.effects = fx.effects.map((e) => {
      const params: ClipEffect["params"] = {};
      for (const [k, v] of Object.entries(e.params)) params[k] = typeof v === "string" ? v : (fn(v) ?? v);
      return { ...e, params };
    });
  }
  return out;
}

/** Moves the whole animation in time (a clip trimmed with "slip"). */
export const shiftFx = (fx: ClipFx, dt: number): ClipFx => mapCurves(fx, (c) => shiftTimes(c, dt));

/** Every key time used by the clip (for the diamonds on the timeline and previous/next keyframe), sorted and unique. */
export function allKeyTimes(fx: ClipFx | null | undefined): number[] {
  if (!fx) return [];
  const set = new Set<number>();
  const add = (c: Curve | undefined) => Array.isArray(c) && c.length > 1 && c.forEach((p) => set.add(Math.round(p.t * 1000) / 1000));
  FX_KEYS.forEach((k) => add(fx[k]));
  fx.effects?.forEach((e) => Object.values(e.params).forEach((v) => typeof v !== "string" && add(v)));
  return [...set].sort((a, b) => a - b);
}

/** A clip's properties back to neutral; effects and time stay unless asked. */
export function resetTransform(fx: ClipFx): ClipFx {
  const out: ClipFx = { ...fx };
  for (const k of FX_KEYS) if (k !== "volume") delete out[k];
  delete out.fit;
  delete out.gravity;
  return out;
}

export interface Placement {
  /** Pivot point on the picture in pixels (where rotation and scaling happen). */
  px: number;
  py: number;
  /** Drawn size before rotation/shear, in pixels. */
  w: number;
  h: number;
  /** Pivot inside the clip, 0..1. */
  ox: number;
  oy: number;
  rotation: number;
  shearX: number;
  shearY: number;
  alpha: number;
}

/**
 * Where and how big a clip of srcW x srcH is drawn on a W x H picture at a key time. The clip is first fitted (fit/crop/stretch/none),
 * then scaled by scaleX/scaleY, anchored by its gravity and moved by x/y (1 = the picture's full width/height).
 */
export function placement(fx: ClipFx | null | undefined, kt: number, srcW: number, srcH: number, W: number, H: number): Placement {
  const [sw, sh] = cropSize(fx, srcW > 0 ? srcW : W, srcH > 0 ? srcH : H);
  let bw: number;
  let bh: number;
  switch (fx?.fit ?? "fit") {
    case "crop": {
      const k = Math.max(W / sw, H / sh);
      bw = sw * k;
      bh = sh * k;
      break;
    }
    case "stretch":
      bw = W;
      bh = H;
      break;
    case "none": {
      // Natural size as if the picture were 1080 px on its short side (a phone photo looks the same in every export size).
      const k = Math.min(W, H) / 1080;
      bw = sw * k;
      bh = sh * k;
      break;
    }
    default: {
      const k = Math.min(W / sw, H / sh);
      bw = sw * k;
      bh = sh * k;
    }
  }
  const sx = propAt(fx, "scaleX", kt);
  const sy = fx?.linked ? sx : propAt(fx, "scaleY", kt);
  const w = bw * sx;
  const h = bh * sy;
  const g = fx?.gravity ?? "c";
  const gx = g.includes("l") ? 0 : g.includes("r") ? 1 : 0.5;
  const gy = g.startsWith("t") ? 0 : g.startsWith("b") ? 1 : 0.5;
  // The box's top-left corner from the gravity: the box hugs that side of the picture.
  const left = (W - w) * gx + propAt(fx, "x", kt) * W;
  const top = (H - h) * gy + propAt(fx, "y", kt) * H;
  const ox = propAt(fx, "originX", kt);
  const oy = propAt(fx, "originY", kt);
  return {
    px: left + ox * w,
    py: top + oy * h,
    w,
    h,
    ox,
    oy,
    rotation: propAt(fx, "rotation", kt),
    shearX: propAt(fx, "shearX", kt),
    shearY: propAt(fx, "shearY", kt),
    alpha: propAt(fx, "alpha", kt),
  };
}

/** The size of what is left of a w x h picture after the clip's crop. */
export function cropSize(fx: ClipFx | null | undefined, w: number, h: number): [number, number] {
  const c = fx?.crop;
  return c ? [Math.max(1, w * (1 - c[0] - c[2])), Math.max(1, h * (1 - c[1] - c[3]))] : [w, h];
}

/** A crop kept inside the picture: each edge 0..0.9, and at least 5 % of the picture left in each direction. */
export function cleanCrop(raw: unknown): [number, number, number, number] | undefined {
  if (!Array.isArray(raw) || raw.length !== 4) return undefined;
  const v = raw.map((n) => (typeof n === "number" && Number.isFinite(n) ? Math.max(0, Math.min(0.9, n)) : 0));
  if (v[0] + v[2] > 0.95) v[2] = Math.max(0, 0.95 - v[0]);
  if (v[1] + v[3] > 0.95) v[3] = Math.max(0, 0.95 - v[1]);
  return v.some((n) => n > 0.0005) ? [v[0], v[1], v[2], v[3]] : undefined;
}

/** Reads clip properties from a project file: unknown keys dropped, bad values ignored, nothing thrown. */
export function sanitizeFx(raw: unknown): ClipFx | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  const out: ClipFx = {};
  for (const k of FX_KEYS) {
    const c = sanitizeCurve(r[k]);
    if (c !== undefined) out[k] = c;
  }
  if (typeof r.linked === "boolean") out.linked = r.linked;
  if (typeof r.fit === "string" && (FITS as string[]).includes(r.fit)) out.fit = r.fit as Fit;
  if (typeof r.gravity === "string" && (GRAVITIES as string[]).includes(r.gravity)) out.gravity = r.gravity as Gravity;
  if (typeof r.blend === "string" && r.blend !== "normal" && (BLENDS as string[]).includes(r.blend)) out.blend = r.blend as Blend;
  if (typeof r.corner === "number" && Number.isFinite(r.corner) && r.corner > 0) out.corner = Math.min(0.5, r.corner);
  const crop = cleanCrop(r.crop);
  if (crop) out.crop = crop;
  for (const k of ["fadeIn", "fadeOut"] as const) {
    const v = r[k];
    if (typeof v === "number" && Number.isFinite(v) && v > 0) out[k] = Math.min(30, v);
  }
  if (r.audioOff === true) out.audioOff = true;
  const eq = sanitizeEq(r.eq);
  if (eq) out.eq = eq;
  if (typeof r.speed === "number" && Number.isFinite(r.speed) && r.speed !== 1) out.speed = clampSpeed(r.speed);
  if (r.reverse === true) out.reverse = true;
  const fr = r.freeze as Record<string, unknown> | undefined;
  if (fr && typeof fr.at === "number" && typeof fr.dur === "number" && fr.dur > 0) out.freeze = { at: Math.max(0, fr.at), dur: fr.dur };
  const time = sanitizeCurve(r.time);
  if (time !== undefined) out.time = time;
  const effects = sanitizeEffects(r.effects);
  if (effects.length) out.effects = effects;
  return Object.keys(out).length ? out : undefined;
}

/**
 * The volume curve of a clip as points for a Web Audio gain (setValueAtTime / linearRampToValueAtTime): seconds since the clip came on
 * the timeline and the factor there. A still volume is one point; an animated one is sampled every `step` seconds so bezier and hold
 * segments come out right with plain linear ramps.
 */
export function volumeEnvelope(fx: ClipFx | null | undefined, inPoint: number, length: number, step = 0.05): [number, number][] {
  const fadeIn = Math.min(fx?.fadeIn ?? 0, length);
  const fadeOut = Math.min(fx?.fadeOut ?? 0, length);
  const animated = !!fx && isAnimated(fx.volume);
  if (!animated && !fadeIn && !fadeOut) return [[0, volumeAt(fx, inPoint)]];
  // The curve is sampled finely; a fade adds its own corner points so a short fade is not stepped over.
  const times = new Set<number>([0, length]);
  const n = Math.max(1, Math.ceil(length / step));
  if (animated) for (let i = 0; i <= n; i++) times.add(Math.min(length, i * step));
  if (fadeIn) for (let i = 1; i <= 10; i++) times.add((fadeIn * i) / 10);
  if (fadeOut) for (let i = 0; i < 10; i++) times.add(length - (fadeOut * i) / 10);
  return [...times]
    .sort((a, b) => a - b)
    .map((s): [number, number] => {
      const fin = fadeIn > 0 ? Math.min(1, s / fadeIn) : 1;
      const fout = fadeOut > 0 ? Math.min(1, (length - s) / fadeOut) : 1;
      return [s, volumeAt(fx, inPoint + s) * fin * fout];
    });
}
