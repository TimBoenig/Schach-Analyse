// The moves of the game: the full list with the side lines the player tried,
// and the strip under the board on narrow screens.
import { useEffect, useRef } from "preact/hooks";

import type { MoveData } from "../../domain/types";
import { t } from "../../i18n";
import { badgeFor, classLabel } from "../labels";
import { lineMoveNumber, type Explore } from "../sideLines";

export const ERROR_CLASSES = new Set(["Blunder", "Mistake", "Miss", "Inaccuracy"]);

interface VariationProps {
  lines: Explore[];
  active: { line: Explore; ply: number } | null;
  onPick: (line: Explore, ply: number) => void;
  onDrop: (line: Explore) => void;
}

/** One kept side line, shown under the game move it replaces (lichess move tree style). */
function VariationRow({ line, active, onPick, onDrop }: { line: Explore } & Omit<VariationProps, "lines">) {
  const isActive = active?.line === line;
  return (
    <div class={`variation${isActive ? " current" : ""}`}>
      <span class="var-moves">
        {line.sans.map((san, k) => {
          const num = lineMoveNumber(line, k);
          return (
            <button key={k} class={isActive && active!.ply === k ? "active" : ""} onClick={() => onPick(line, k)} data-var-ply={isActive ? k : undefined}>
              {num && <span class="faint">{num}</span>}
              {san}
            </button>
          );
        })}
      </span>
      <button class="var-drop" onClick={() => onDrop(line)} aria-label={t("Variante entfernen")} title={t("Variante entfernen")}>
        ×
      </button>
    </div>
  );
}

export function MoveList({ moves, idx, onPick, variations }: { moves: MoveData[]; idx: number; onPick: (i: number) => void; variations: VariationProps }) {
  const ref = useRef<HTMLDivElement>(null);
  const rows = [];
  const startBlack = moves[0] && moves[0].fen_before.split(" ")[1] === "b";
  const items: (MoveData | null)[] = startBlack ? [null, ...moves] : [...moves];
  for (let r = 0; r < items.length; r += 2) {
    const num = (moves[0]?.move_number ?? 1) + r / 2;
    rows.push(
      <span class="num" key={`n${r}`}>
        {num}.
      </span>,
    );
    for (const k of [r, r + 1]) {
      const m = items[k];
      if (!m) {
        rows.push(<span key={`e${k}`} />);
        continue;
      }
      const moveIdx = startBlack ? k : k + 1;
      const badge = badgeFor(m.classification);
      rows.push(
        <button
          key={`m${k}`}
          class={`${moveIdx === idx ? "active" : ""}${ERROR_CLASSES.has(m.classification) ? ` err ${m.classification.toLowerCase()}` : ""}`}
          onClick={() => onPick(moveIdx)}
          data-ply={moveIdx}
        >
          {badge && <img src={badge} alt={classLabel(m.classification)} />}
          {m.san}
        </button>,
      );
    }
    // Side lines branch off before a game move: list them under that move's row.
    for (const k of [r, r + 1]) {
      const base = startBlack ? k - 1 : k;
      for (const line of variations.lines.filter((l) => l.base === base && items[k])) {
        rows.push(<VariationRow key={`v${base}-${line.ucis.join("")}`} line={line} active={variations.active} onPick={variations.onPick} onDrop={variations.onDrop} />);
      }
    }
  }
  useEffect(() => {
    // Scroll inside the list only; scrollIntoView would also scroll the page on phones.
    const list = ref.current;
    const el = list?.querySelector<HTMLElement>(".variation.current button.active") ?? list?.querySelector<HTMLElement>(`[data-ply="${idx}"]`);
    if (!list || !el) return;
    const top = el.offsetTop - list.offsetTop;
    if (top < list.scrollTop || top + el.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = top - list.clientHeight / 2;
    }
  }, [idx, variations.active?.ply, variations.active?.line]);
  return (
    <div class="movelist" ref={ref}>
      {rows}
    </div>
  );
}

/** Horizontal strip of moves under the board on tablets and phones (the full list sits further down). */
export function MoveStrip({ moves, idx, onPick }: { moves: MoveData[]; idx: number; onPick: (i: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const list = ref.current;
    const el = list?.querySelector<HTMLElement>(`[data-ply="${idx}"]`);
    if (!list) return;
    if (!el) {
      list.scrollLeft = 0;
      return;
    }
    list.scrollLeft = el.offsetLeft - list.clientWidth / 2 + el.offsetWidth / 2;
  }, [idx]);
  return (
    <div class="move-strip" ref={ref}>
      {moves.map((m, k) => {
        const white = m.fen_before.split(" ")[1] === "w";
        return (
          <button
            key={k}
            data-ply={k + 1}
            class={`${k + 1 === idx ? "active" : ""}${ERROR_CLASSES.has(m.classification) ? ` err ${m.classification.toLowerCase()}` : ""}`}
            onClick={() => onPick(k + 1)}
          >
            {white || k === 0 ? <span class="faint">{m.move_number}{white ? "." : "..."}</span> : null}
            {m.san}
          </button>
        );
      })}
    </div>
  );
}
