import { useEffect, useState } from "preact/hooks";

/** Phone widths: below this a page shows the compact layout (folded sections, rows instead of columns). */
export const NARROW_MAX = 640;

const query = (max: number) => `(max-width: ${max}px)`;

const matches = (max: number): boolean => typeof window !== "undefined" && Boolean(window.matchMedia?.(query(max)).matches);

/** True on phone-sized screens (or up to `max` px); follows rotation and window resizes. */
export function useNarrow(max = NARROW_MAX): boolean {
  const [narrow, setNarrow] = useState(() => matches(max));
  useEffect(() => {
    const mq = window.matchMedia?.(query(max));
    if (!mq) return;
    const on = () => setNarrow(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [max]);
  return narrow;
}
