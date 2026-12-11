// What every motion layer painter gets, and the few helpers they share. Painters are pure functions of `age`: the export renders
// frame by frame, so nothing may depend on real time or Math.random.
import { SANS } from "../draw2d";

export interface FxArgs {
  ctx: CanvasRenderingContext2D;
  /** The layer's two text fields. */
  main: string;
  sub: string;
  /** Box size in pixels; the origin is its centre. A whole-picture layer's box is the picture. */
  w: number;
  h: number;
  /** Pixels per 1/1080 of the picture's short side. */
  u: number;
  accent: string;
  /** Seconds since the layer came in, and how long it stays. */
  age: number;
  life: number;
}
export type FxPainter = (a: FxArgs) => void;

export const TAU = Math.PI * 2;
/** A fixed "random" number 0..1 for item i (same in every frame and every export). */
export const rnd = (i: number, salt = 0): number => {
  const x = Math.sin(i * 127.1 + salt * 311.7 + 1.3) * 43758.5453;
  return x - Math.floor(x);
};
export const heavy = (sz: number) => `900 ${sz}px ${SANS}`;
export const WARM = ["#fff3c4", "#ffd166", "#ff9f43", "#ef5b4c"];
export const PARTY = ["#ffd166", "#ef5b4c", "#6ee7ff", "#34d3a1", "#c084fc", "#ffffff"];
/** 1 at `from`, falling to 0 over `dur` seconds (0 before `from`). */
export const decay = (age: number, from: number, dur: number): number => (age < from ? 0 : Math.max(0, 1 - (age - from) / dur));
/** Font size at which `text` fits `maxW` (never above `size`). */
export function fit(ctx: CanvasRenderingContext2D, text: string, maxW: number, size: number, font: (sz: number) => string = heavy): number {
  ctx.font = font(size);
  const tw = ctx.measureText(text).width;
  const sz = tw > maxW ? (size * maxW) / tw : size;
  ctx.font = font(sz);
  return sz;
}
