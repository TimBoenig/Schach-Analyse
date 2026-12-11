// The evaluation bar beside a board: White's share from the bottom (top when flipped).
import { useRef } from "preact/hooks";

import { t } from "../i18n";

/** "+12.4" -> "12": the phone bar is 16 px wide, the colour already says who is ahead. */
export function shortEval(label: string): string {
  const s = label.replace(/^\+/, "");
  const n = Number(s);
  return Number.isFinite(n) && Math.abs(n) >= 10 ? String(Math.round(n)) : s;
}

/**
 * `hold`: the engine is still scoring the new position. The bar then keeps the
 * last known value instead of dropping to the middle (or to a stale game value)
 * and jumping again a moment later.
 */
export function EvalBar({ wc, flipped, label, hold = false }: { wc: number | null; flipped: boolean; label: string; hold?: boolean }) {
  const last = useRef(0.5);
  if (!hold && wc !== null) last.current = wc;
  const shown = hold ? last.current : (wc ?? 0.5);
  const pct = Math.round(shown * 100);
  const whiteAhead = pct >= 50;
  return (
    <div class={`evalbar${flipped ? " flipped" : ""}`} style={{ gridRow: "2" }} aria-label={t("Bewertung {label}", { label })}>
      <div class="white" style={{ height: `${pct}%` }} />
      <div class="mid" />
      <span class={whiteAhead ? "on-white" : "on-black"} style={{ [whiteAhead !== flipped ? "bottom" : "top"]: "5px" }}>
        <span class="eval-long">{label}</span>
        <span class="eval-short">{shortEval(label)}</span>
      </span>
    </div>
  );
}
