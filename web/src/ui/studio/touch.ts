// Finger use of the studio editor (iPad, phone). A finger can't hover and has no
// right button, and on a timeline it must both scroll and drag: so on touch an
// item is picked with a tap first, and only a picked item moves under the finger
// (the rest of the timeline pans as a list does). Two fingers zoom the timeline.
import { useEffect, useState } from "preact/hooks";

const COARSE = "(pointer: coarse)";

/** True on a touch screen without a mouse (iPad, phone). Follows along when a trackpad is attached or removed. */
export function useCoarse(): boolean {
  const [coarse, setCoarse] = useState(() => typeof matchMedia === "function" && matchMedia(COARSE).matches);
  useEffect(() => {
    if (typeof matchMedia !== "function") return;
    const mq = matchMedia(COARSE);
    const on = () => setCoarse(mq.matches);
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, []);
  return coarse;
}

/** A finger, not a mouse or a pen. */
export const isFinger = (e: PointerEvent): boolean => e.pointerType === "touch";

/** Farther than this (px) from where it went down, a finger is scrolling, not tapping. */
export const TAP_SLOP = 10;

export const isTap = (x0: number, y0: number, x: number, y: number): boolean => Math.hypot(x - x0, y - y0) <= TAP_SLOP;

/** The zoom a pinch asks for: the start zoom scaled by how far the fingers spread, kept in range. */
export function pinchZoom(pps0: number, dist0: number, dist: number, min: number, max: number): number {
  if (!(dist0 > 0) || !(dist > 0)) return pps0;
  return Math.max(min, Math.min(max, (pps0 * dist) / dist0));
}

/** The scroll position that keeps the time under the fingers' midpoint in place after a zoom. */
export function anchoredScroll(at: number, pps: number, viewX: number): number {
  return Math.max(0, at * pps - viewX);
}
