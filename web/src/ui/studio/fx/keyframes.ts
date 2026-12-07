// Keyframe curves for clip properties (size, position, rotation, opacity,
// volume, effect strengths). The behaviour follows a classic NLE property
// model in the style of OpenShot (a value is either one number or a list of
// points with an interpolation each), written from scratch for the studio:
// pure data and maths, no browser APIs, so it is tested headless.
//
// Conventions:
//  - A point's `ease` governs the segment that STARTS at it (like a CSS keyframe's timing function). Missing = the default bezier.
//  - Times are seconds of the clip (see clipFx.ts for what a clip's second is). Points are kept sorted by time.
//  - A curve with a single point, or a plain number, is constant.

/** Interpolation of the segment after a point: smooth (cubic bezier), straight, or a hold until the next point. */
export type Interp = "bezier" | "linear" | "constant";

/** Named bezier shapes (CSS cubic-bezier control points). "bezier" is the default smooth in-and-out. */
export const EASINGS = {
  bezier: [0.42, 0, 0.58, 1],
  ease: [0.25, 0.1, 0.25, 1],
  easeIn: [0.42, 0, 1, 1],
  easeOut: [0, 0, 0.58, 1],
  easeInOut: [0.42, 0, 0.58, 1],
  easeInCubic: [0.55, 0.055, 0.675, 0.19],
  easeOutCubic: [0.215, 0.61, 0.355, 1],
  easeInQuint: [0.755, 0.05, 0.855, 0.06],
  easeOutQuint: [0.23, 1, 0.32, 1],
  easeInBack: [0.6, -0.28, 0.735, 0.045],
  easeOutBack: [0.175, 0.885, 0.32, 1.275],
  easeInOutBack: [0.68, -0.55, 0.265, 1.55],
  easeOutExpo: [0.19, 1, 0.22, 1],
} as const satisfies Record<string, readonly [number, number, number, number]>;
export type EaseName = keyof typeof EASINGS;
export type Ease = Interp | EaseName;
export const EASE_NAMES = Object.keys(EASINGS) as EaseName[];

export interface KeyPoint {
  /** Second of the clip. */
  t: number;
  v: number;
  ease?: Ease;
}

/** A property value: one number, or keyframes. */
export type Curve = number | KeyPoint[];

export const isAnimated = (c: Curve | undefined): c is KeyPoint[] => Array.isArray(c) && c.length > 1;

/** Solves a CSS cubic-bezier for x in 0..1 (Newton with a bisection fallback) and returns y. */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number, x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const sx = (u: number) => ((ax * u + bx) * u + cx) * u;
  const dx = (u: number) => (3 * ax * u + 2 * bx) * u + cx;
  let u = x;
  for (let i = 0; i < 8; i++) {
    const err = sx(u) - x;
    if (Math.abs(err) < 1e-6) return ((ay * u + by) * u + cy) * u;
    const d = dx(u);
    if (Math.abs(d) < 1e-6) break;
    u -= err / d;
  }
  let lo = 0;
  let hi = 1;
  u = x;
  for (let i = 0; i < 40; i++) {
    const v = sx(u);
    if (Math.abs(v - x) < 1e-6) break;
    if (v < x) lo = u;
    else hi = u;
    u = (lo + hi) / 2;
  }
  return ((ay * u + by) * u + cy) * u;
}

/** Progress 0..1 through a segment shaped by an ease. */
export function eased(ease: Ease | undefined, x: number): number {
  const e = ease ?? "bezier";
  if (e === "linear") return x;
  if (e === "constant") return 0;
  const p = EASINGS[e] ?? EASINGS.bezier;
  return cubicBezier(p[0], p[1], p[2], p[3], x);
}

/** The value of a curve at second t: before the first point the first value, after the last the last value. */
export function curveAt(c: Curve | undefined, t: number, fallback = 0): number {
  if (c === undefined || c === null) return fallback;
  if (typeof c === "number") return Number.isFinite(c) ? c : fallback;
  if (!c.length) return fallback;
  if (c.length === 1 || t <= c[0].t) return c[0].v;
  const last = c[c.length - 1];
  if (t >= last.t) return last.v;
  // Binary search for the segment [i, i+1] holding t.
  let lo = 0;
  let hi = c.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (c[mid].t <= t) lo = mid;
    else hi = mid;
  }
  const a = c[lo];
  const b = c[hi];
  const span = b.t - a.t;
  if (span <= 0) return b.v;
  return a.v + (b.v - a.v) * eased(a.ease, (t - a.t) / span);
}

const EPS = 1e-4;
const sorted = (pts: KeyPoint[]): KeyPoint[] => [...pts].sort((a, b) => a.t - b.t);
/** A list of one point collapses back to a number, so constant values stay plain in the project file. */
const tidy = (pts: KeyPoint[]): Curve => (pts.length === 1 ? pts[0].v : sorted(pts));

/** Times of all keyframes (empty for a constant). */
export const keyTimes = (c: Curve | undefined): number[] => (Array.isArray(c) ? c.map((p) => p.t) : []);

/** Whether a curve has a keyframe at second t (within a frame's tolerance). */
export const hasKeyAt = (c: Curve | undefined, t: number, tol = 1 / 60): boolean => Array.isArray(c) && c.some((p) => Math.abs(p.t - t) <= tol);

/**
 * Adds or replaces the keyframe at second t. A constant becomes animated: its old value is kept as a keyframe at `base` (the clip's
 * first second), so the value only changes from there to t, the way an editor's "auto keyframe" mode works.
 */
export function setKey(c: Curve | undefined, t: number, v: number, ease?: Ease, base = 0): Curve {
  if (!Array.isArray(c) || !c.length) {
    const old = typeof c === "number" ? c : v;
    if (Math.abs(t - base) <= EPS) return v;
    return tidy([{ t: base, v: old }, { t, v, ...(ease ? { ease } : {}) }]);
  }
  const rest = c.filter((p) => Math.abs(p.t - t) > EPS);
  const prior = c.find((p) => Math.abs(p.t - t) <= EPS);
  const keep = ease ?? prior?.ease;
  return tidy([...rest, { t, v, ...(keep ? { ease: keep } : {}) }]);
}

/**
 * Sets the value at second t. With `autoKey` (the default) this is setKey on an animated curve and a plain value on a constant one.
 * Without it the edit goes to the keyframe in force at t (the last one before it), so the animation keeps its timing.
 */
export function setValue(c: Curve | undefined, t: number, v: number, autoKey = true): Curve {
  if (!isAnimated(c)) return v;
  if (autoKey) return setKey(c, t, v);
  const before = c.filter((p) => p.t <= t + EPS);
  const target = before.length ? before[before.length - 1] : c[0];
  return tidy(c.map((p) => (p === target ? { ...p, v } : p)));
}

/** Removes the keyframe at second t; the last one left turns the curve into its constant value. */
export function removeKey(c: Curve | undefined, t: number, fallback = 0): Curve {
  if (!Array.isArray(c)) return c ?? fallback;
  const rest = c.filter((p) => Math.abs(p.t - t) > EPS);
  if (!rest.length) return curveAt(c, t, fallback);
  return tidy(rest);
}

/** Removes every keyframe in [a, b]; keeps the value the curve had at a when nothing is left. */
export function removeRange(c: Curve | undefined, a: number, b: number, fallback = 0): Curve {
  if (!Array.isArray(c)) return c ?? fallback;
  const rest = c.filter((p) => p.t < a - EPS || p.t > b + EPS);
  if (!rest.length) return curveAt(c, a, fallback);
  return tidy(rest);
}

/** Changes the interpolation of the segment starting at the keyframe at second t. */
export function setEase(c: Curve | undefined, t: number, ease: Ease): Curve | undefined {
  if (!Array.isArray(c)) return c;
  return c.map((p) => (Math.abs(p.t - t) <= EPS ? { ...p, ease } : p));
}

/** Moves a keyframe in time (dragging a diamond); it may not pass its neighbours. */
export function moveKey(c: Curve | undefined, from: number, to: number): Curve | undefined {
  if (!Array.isArray(c)) return c;
  const i = c.findIndex((p) => Math.abs(p.t - from) <= EPS);
  if (i < 0) return c;
  const lo = i > 0 ? c[i - 1].t + EPS * 2 : -Infinity;
  const hi = i < c.length - 1 ? c[i + 1].t - EPS * 2 : Infinity;
  const t = Math.max(lo, Math.min(hi, to));
  return c.map((p, k) => (k === i ? { ...p, t } : p));
}

/** Stretches the keyframe times after `from` by a factor (a retimed clip keeps its animation in step). */
export function scaleTimes(c: Curve | undefined, factor: number, from = 0): Curve | undefined {
  if (!Array.isArray(c) || !(factor > 0)) return c;
  return c.map((p) => (p.t < from ? p : { ...p, t: from + (p.t - from) * factor }));
}

/** Shifts all keyframes by dt seconds. */
export function shiftTimes(c: Curve | undefined, dt: number): Curve | undefined {
  if (!Array.isArray(c)) return c;
  return c.map((p) => ({ ...p, t: p.t + dt }));
}

/**
 * Mirrors a curve in time inside [a, b] (a reversed clip). Each segment's ease moves with its segment: the ease that shaped the way
 * from p to q now sits on q's mirror, which starts the reversed segment, and an asymmetric bezier is flipped.
 */
export function reverseCurve(c: Curve | undefined, a: number, b: number): Curve | undefined {
  if (!Array.isArray(c) || c.length < 2) return c;
  const pts = sorted(c);
  const out: KeyPoint[] = pts.map((p) => ({ t: a + b - p.t, v: p.v })).reverse();
  for (let i = 0; i < out.length - 1; i++) {
    const src = pts[pts.length - 2 - i].ease;
    const flip = flipEase(src);
    if (flip) out[i].ease = flip;
  }
  return out;
}

/** The ease that traces the same segment backwards: ease-in becomes ease-out, symmetric ones stay. */
export function flipEase(e: Ease | undefined): Ease | undefined {
  if (!e || e === "linear" || e === "bezier" || e === "easeInOut") return e;
  if (e === "constant") return "constant";
  const swap: Partial<Record<EaseName, EaseName>> = {
    easeIn: "easeOut",
    easeOut: "easeIn",
    easeInCubic: "easeOutCubic",
    easeOutCubic: "easeInCubic",
    easeInQuint: "easeOutQuint",
    easeOutQuint: "easeInQuint",
    easeInBack: "easeOutBack",
    easeOutBack: "easeInBack",
  };
  return swap[e] ?? e;
}

/** The keyframe time before / after t (for "previous / next keyframe" jumps), or null. */
export function neighbourKey(times: number[], t: number, dir: -1 | 1): number | null {
  let best: number | null = null;
  for (const k of times) {
    if (dir < 0 ? k < t - EPS && (best === null || k > best) : k > t + EPS && (best === null || k < best)) best = k;
  }
  return best;
}

/** Makes an unknown value from a project file a safe curve (numbers and well-formed points only), or undefined. */
export function sanitizeCurve(raw: unknown): Curve | undefined {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : undefined;
  if (!Array.isArray(raw)) return undefined;
  const pts: KeyPoint[] = [];
  for (const p of raw) {
    if (!p || typeof p !== "object") continue;
    const { t, v, ease } = p as Record<string, unknown>;
    if (typeof t !== "number" || typeof v !== "number" || !Number.isFinite(t) || !Number.isFinite(v)) continue;
    const ok = typeof ease === "string" && (ease === "linear" || ease === "constant" || ease in EASINGS);
    pts.push(ok ? { t, v, ease: ease as Ease } : { t, v });
  }
  if (!pts.length) return undefined;
  return tidy(pts);
}
