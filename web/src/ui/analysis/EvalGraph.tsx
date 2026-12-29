import { getWinProbability } from "../../domain/math";
import type { MoveData } from "../../domain/types";
import { t } from "../../i18n";
import { classLabel } from "../labels";

/** White win chance (0..1) after `idx` moves have been played. */
export function winChanceAt(moves: MoveData[], idx: number): number | null {
  if (idx === 0) {
    const m = moves[0];
    return m && (m.eval_before_cp !== null || m.eval_before_mate !== null) ? getWinProbability(m.eval_before_cp, m.eval_before_mate) : null;
  }
  const m = moves[idx - 1];
  if (!m?.classification) return null;
  return m.win_chance_after;
}

/**
 * The line of winning chance. It is a picture, not a slider: tapping or
 * dragging it never moves the game (a touch on a tablet used to skip dozens of
 * moves at once). The marker
 * and the line below only say which move the board shows.
 */
export function EvalGraph({ moves, idx, userColor, readonly = false }: { moves: MoveData[]; idx: number; userColor: "white" | "black" | null; readonly?: boolean }) {
  const n = moves.length;
  if (!n) return null;
  const pts: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const wc = winChanceAt(moves, i);
    if (wc !== null) pts.push([i, wc]);
  }
  if (pts.length < 2) return null;
  const W = 400;
  const H = 120;
  const x = (i: number) => (i / n) * W;
  const y = (wc: number) => (1 - wc) * H;
  const line = pts.map(([i, wc], k) => `${k ? "L" : "M"}${x(i).toFixed(2)},${y(wc).toFixed(2)}`).join(" ");
  const area = `M0,${H} ` + pts.map(([i, wc]) => `L${x(i).toFixed(2)},${y(wc).toFixed(2)}`).join(" ") + ` L${x(pts[pts.length - 1][0])},${H} Z`;
  const errors = moves
    .map((m, i) => ({ m, i }))
    .filter(({ m }) => m.classification === "Blunder" || m.classification === "Mistake" || m.classification === "Miss");
  const bookEnd = moves.findIndex((m) => m.classification && m.classification !== "Book");
  // The index can outlive a switch to a shorter game (palette, links), so clamp it.
  const shown = Math.max(0, Math.min(n, idx));
  const hm = shown > 0 ? moves[shown - 1] : null;
  const hwc = winChanceAt(moves, shown);
  const userSide = userColor === "black" ? "b" : "w";
  return (
    <div class={`eval-graph-wrap${readonly ? " ro" : ""}`}>
      <svg class="eval-graph" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={t("Gewinnchance Weiß")}>
        <rect class="eg-bg" x="0" y="0" width={W} height={H} />
        <path class="eg-area" d={area} />
        <path class="eg-line" d={line} />
        <line class="eg-mid" x1="0" y1={H / 2} x2={W} y2={H / 2} />
        {bookEnd > 0 && <line class="eg-book" x1={x(bookEnd)} y1="0" x2={x(bookEnd)} y2={H} />}
        {errors.map(({ m, i }) => (
          <circle
            key={i}
            cx={x(i + 1)}
            cy={y(m.win_chance_after)}
            r={m.fen_before.split(" ")[1] === userSide ? 4 : 3}
            class={`eg-dot ${m.classification.toLowerCase()}${m.fen_before.split(" ")[1] === userSide ? " own" : ""}`}
          />
        ))}
        <line class="eg-cursor" x1={x(shown)} y1="0" x2={x(shown)} y2={H} />
      </svg>
      <div class="eg-legend faint">
        <span class="eg-now">
          <strong>{hm ? `${hm.move_number}${hm.fen_before.split(" ")[1] === "w" ? "." : "..."} ${hm.san}` : t("Start")}</strong>
          {hm?.classification && hm.classification !== "Book" ? ` · ${classLabel(hm.classification)}` : ""}
          {hwc !== null && ` ${t("· Weiß {n} %", { n: Math.round(hwc * 100) })}`}
        </span>
        {bookEnd > 0 && <span>{t("┆ Ende der Theorie")}</span>}
        <span>
          <i class="eg-key blunder" /> {t("Patzer")} <i class="eg-key mistake" /> {t("Fehler")}
        </span>
      </div>
    </div>
  );
}
