// Icons for the engagement call-out (like, comment, save), drawn as canvas paths so
// they stay sharp at every video size and need no emoji or image file.

/** A heart centred at (cx, cy), `s` = half its width. */
export function heartPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number): void {
  ctx.beginPath();
  ctx.moveTo(cx, cy + s * 0.9);
  ctx.bezierCurveTo(cx - s * 1.5, cy - s * 0.1, cx - s * 0.9, cy - s * 1.1, cx, cy - s * 0.45);
  ctx.bezierCurveTo(cx + s * 0.9, cy - s * 1.1, cx + s * 1.5, cy - s * 0.1, cx, cy + s * 0.9);
  ctx.closePath();
}

/** A speech bubble with a tail at the lower left. */
export function bubblePath(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number): void {
  const w = s * 2;
  const h = s * 1.5;
  const x = cx - w / 2;
  const y = cy - h / 2 - s * 0.1;
  const r = s * 0.42;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + s * 0.95, y + h);
  ctx.lineTo(x + s * 0.4, y + h + s * 0.5);
  ctx.lineTo(x + s * 0.5, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/** A bookmark ribbon with a notch at the bottom. */
export function bookmarkPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number): void {
  const w = s * 1.4;
  const h = s * 1.9;
  ctx.beginPath();
  ctx.moveTo(cx - w / 2, cy - h / 2);
  ctx.lineTo(cx + w / 2, cy - h / 2);
  ctx.lineTo(cx + w / 2, cy + h / 2);
  ctx.lineTo(cx, cy + h * 0.2);
  ctx.lineTo(cx - w / 2, cy + h / 2);
  ctx.closePath();
}

/** When each icon of the call-out is "tapped", in seconds after the layer came in, and how long its press lasts. */
export const TAPS = [0.55, 1.1, 1.65] as const;
export const TAP_LEN = 0.28;

/** Press state of icon `i` at `age`: scale (dips, then springs past 1), whether it has been tapped, and the ring burst 0..1 (-1 = none). */
export function tapState(i: number, age: number): { scale: number; done: boolean; ring: number } {
  const at = TAPS[i] ?? TAPS[TAPS.length - 1];
  if (age < at) return { scale: 1, done: false, ring: -1 };
  const k = (age - at) / TAP_LEN;
  if (k >= 1) return { scale: 1, done: true, ring: age - at < 0.7 ? (age - at) / 0.7 : -1 };
  // Quick dip to 0.82, then a spring up to 1.18 and back to 1.
  const scale = k < 0.35 ? 1 - 0.18 * (k / 0.35) : 0.82 + 0.36 * Math.sin(((k - 0.35) / 0.65) * Math.PI * 0.5) - 0.18 * Math.max(0, (k - 0.7) / 0.3);
  return { scale, done: true, ring: (age - at) / 0.7 };
}
