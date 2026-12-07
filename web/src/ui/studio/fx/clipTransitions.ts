// Wipe transitions as luma fields: each shape gives every point of the
// picture a number 0..1, the order in which it is revealed. At progress p the
// points below p show the new clip, with a soft edge of `softness`. This is the
// classic "luma wipe" of desktop editors (OpenShot ships them as grey mask
// images); here every shape is a small formula, so nothing has to be loaded,
// any size is sharp and the masks stay identical in preview and export.
// Used for scene seams (Scene.transition "wipe"), the mask effect and the
// transitions between free clips on the multi-track timeline.
import { t } from "../../../i18n";
import type { TrackTransition } from "../tracks";

export type { TrackTransition };

export type WipeKind =
  | "fade"
  | "dissolve"
  | "wipe-left"
  | "wipe-right"
  | "wipe-up"
  | "wipe-down"
  | "wipe-diagonal"
  | "barn-h"
  | "barn-v"
  | "circle-out"
  | "circle-in"
  | "rect-out"
  | "rect-in"
  | "diamond"
  | "clock"
  | "clock-ccw"
  | "blinds"
  | "blinds-v"
  | "checker"
  | "mosaic"
  | "cross"
  | "star"
  | "spiral"
  | "wave"
  | "hourglass"
  | "radial-blinds";

export interface WipeSpec {
  kind: WipeKind;
  label: () => string;
  group: "basic" | "shape" | "pattern";
}

export const WIPES: WipeSpec[] = [
  { kind: "fade", label: () => t("Überblenden"), group: "basic" },
  { kind: "dissolve", label: () => t("Auflösen"), group: "basic" },
  { kind: "wipe-left", label: () => t("Wischen nach rechts"), group: "basic" },
  { kind: "wipe-right", label: () => t("Wischen nach links"), group: "basic" },
  { kind: "wipe-down", label: () => t("Wischen nach unten"), group: "basic" },
  { kind: "wipe-up", label: () => t("Wischen nach oben"), group: "basic" },
  { kind: "wipe-diagonal", label: () => t("Diagonal wischen"), group: "basic" },
  { kind: "barn-h", label: () => t("Tor waagrecht"), group: "basic" },
  { kind: "barn-v", label: () => t("Tor senkrecht"), group: "basic" },
  { kind: "circle-out", label: () => t("Kreis auf"), group: "shape" },
  { kind: "circle-in", label: () => t("Kreis zu"), group: "shape" },
  { kind: "rect-out", label: () => t("Rechteck auf"), group: "shape" },
  { kind: "rect-in", label: () => t("Rechteck zu"), group: "shape" },
  { kind: "diamond", label: () => t("Raute"), group: "shape" },
  { kind: "cross", label: () => t("Kreuz"), group: "shape" },
  { kind: "star", label: () => t("Stern"), group: "shape" },
  { kind: "hourglass", label: () => t("Sanduhr"), group: "shape" },
  { kind: "clock", label: () => t("Uhr"), group: "pattern" },
  { kind: "clock-ccw", label: () => t("Uhr rückwärts"), group: "pattern" },
  { kind: "radial-blinds", label: () => t("Fächer"), group: "pattern" },
  { kind: "spiral", label: () => t("Spirale"), group: "pattern" },
  { kind: "blinds", label: () => t("Jalousie"), group: "pattern" },
  { kind: "blinds-v", label: () => t("Jalousie senkrecht"), group: "pattern" },
  { kind: "checker", label: () => t("Schachbrett"), group: "pattern" },
  { kind: "mosaic", label: () => t("Mosaik"), group: "pattern" },
  { kind: "wave", label: () => t("Welle"), group: "pattern" },
];
export const WIPE_KINDS = WIPES.map((w) => w.kind);
export const isWipe = (s: unknown): s is WipeKind => typeof s === "string" && (WIPE_KINDS as string[]).includes(s);
export const wipeLabel = (k: WipeKind): string => (WIPES.find((w) => w.kind === k)?.label ?? (() => k))();

/** Small deterministic noise in 0..1. */
function hash2(a: number, b: number): number {
  const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Reveal order of the point (u, v) in 0..1 (y down) on a picture with the given aspect (width / height). 0 = revealed first, 1 = last.
 * Every field covers 0..1 fully, so progress 1 always shows the whole new picture.
 */
export function lumaAt(kind: WipeKind, u: number, v: number, aspect = 1): number {
  const dx = (u - 0.5) * aspect;
  const dy = v - 0.5;
  const maxR = Math.hypot(0.5 * aspect, 0.5);
  switch (kind) {
    case "fade":
      return 0.5;
    case "dissolve":
      return hash2(Math.floor(u * 160), Math.floor(v * 160));
    case "wipe-left":
      return u;
    case "wipe-right":
      return 1 - u;
    case "wipe-down":
      return v;
    case "wipe-up":
      return 1 - v;
    case "wipe-diagonal":
      return (u + v) / 2;
    case "barn-h":
      return Math.abs(u - 0.5) * 2;
    case "barn-v":
      return Math.abs(v - 0.5) * 2;
    case "circle-out":
      return Math.min(1, Math.hypot(dx, dy) / maxR);
    case "circle-in":
      return 1 - Math.min(1, Math.hypot(dx, dy) / maxR);
    case "rect-out":
      return Math.max(Math.abs(u - 0.5), Math.abs(v - 0.5)) * 2;
    case "rect-in":
      return 1 - Math.max(Math.abs(u - 0.5), Math.abs(v - 0.5)) * 2;
    case "diamond":
      return Math.min(1, Math.abs(u - 0.5) + Math.abs(v - 0.5));
    case "cross":
      // The arms of a plus first, the corners last.
      return Math.min(1, Math.min(Math.abs(u - 0.5), Math.abs(v - 0.5)) * 2);
    case "star": {
      const a = Math.atan2(dy, dx);
      const r = Math.hypot(dx, dy) / maxR;
      // Five points: the radius that is reached first wobbles with the angle.
      const k = 0.62 + 0.38 * Math.cos(5 * a);
      return Math.min(1, (r * (1.4 - 0.6 * k)) / 1.0);
    }
    case "hourglass":
      return Math.min(1, Math.abs(dx / aspect) * 2 * 0.4 + (1 - Math.abs(dy) * 2) * 0.6);
    case "clock":
    case "clock-ccw": {
      // From 12 o'clock round the dial.
      let a = Math.atan2(dx, -dy) / (Math.PI * 2);
      if (a < 0) a += 1;
      return kind === "clock" ? a : 1 - a;
    }
    case "radial-blinds": {
      let a = Math.atan2(dx, -dy) / (Math.PI * 2);
      if (a < 0) a += 1;
      return (a * 8) % 1;
    }
    case "spiral": {
      let a = Math.atan2(dy, dx) / (Math.PI * 2);
      if (a < 0) a += 1;
      const r = Math.hypot(dx, dy) / maxR;
      // Three turns from the middle outwards.
      const turns = 3;
      const ring = Math.min(turns - 1, Math.floor(r * turns - a + 1));
      return Math.max(0, Math.min(1, (ring + a) / turns));
    }
    case "blinds":
      return (v * 10) % 1;
    case "blinds-v":
      return (u * 10) % 1;
    case "checker": {
      // Eight by eight squares (a chess board): one colour first, then the other, each square filling from its corner.
      const cu = Math.floor(u * 8);
      const cv = Math.floor(v * 8);
      const local = ((u * 8) % 1 + (v * 8) % 1) / 2;
      return ((cu + cv) % 2) * 0.5 + local * 0.5;
    }
    case "mosaic":
      return hash2(Math.floor(u * 12) + 7, Math.floor(v * 12 * (1 / Math.max(0.3, aspect))) + 3);
    case "wave":
      return Math.max(0, Math.min(1, u * 0.85 + 0.075 + 0.075 * Math.sin(v * Math.PI * 6)));
  }
}

/**
 * How much of the new picture shows at a point: 0..1 from its luma, the progress and a soft edge. The progress is stretched by the
 * softness so that p = 0 shows nothing and p = 1 everything.
 */
export function revealAt(luma: number, p: number, softness: number): number {
  const s = Math.max(1e-3, softness);
  const edge = p * (1 + s);
  return Math.max(0, Math.min(1, (edge - luma) / s));
}

/** Progress 0..1 of a track transition at a timeline second, or null outside it. */
export function transitionProgress(tr: Pick<TrackTransition, "position" | "duration" | "reverse">, tk: number): number | null {
  if (!(tr.duration > 0) || tk < tr.position || tk >= tr.position + tr.duration) return null;
  const p = (tk - tr.position) / tr.duration;
  return tr.reverse ? 1 - p : p;
}
