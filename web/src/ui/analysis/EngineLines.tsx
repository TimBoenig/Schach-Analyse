import type { ComponentChildren } from "preact";

import { lineScoreWhite, pvToSan } from "../../domain/analyzer";
import type { PvLine } from "../../domain/types";
import { t } from "../../i18n";
import { formatEval } from "../labels";

/** The engine's best lines with their score; a tap plays one out on the board. */
export function EngineLines({
  fen,
  lines,
  label,
  onPlay,
  max = 2,
  head,
}: {
  fen: string;
  lines: PvLine[];
  label?: string;
  onPlay?: (pv: string[]) => void;
  max?: number;
  /** Replaces the default heading (used for the live engine switches). */
  head?: ComponentChildren;
}) {
  if (!lines.length && !head) return null;
  return (
    <div class="engine-lines">
      {head}
      {!head && label && (
        <div class="faint small engine-head">
          <span>{label}</span>
          {onPlay && <span>{t("Antippen zum Nachspielen")}</span>}
        </div>
      )}
      {lines.slice(0, max).map((l, k) => {
        const s = lineScoreWhite(fen, l);
        const whiteBetter = s.mate !== null ? s.mate > 0 : (s.cp ?? 0) >= 0;
        const body = (
          <>
            <span class={`ev ${whiteBetter ? "w" : "b"}`}>{formatEval(s.cp, s.mate)}</span>
            <span class="pv">{l.pv_san ?? pvToSan(fen, l.pv)}</span>
            {l.depth ? <span class="depth faint">T{l.depth}</span> : null}
          </>
        );
        return onPlay && l.pv.length ? (
          <button class="engine-line" key={k} onClick={() => onPlay(l.pv)} title={t("Variante auf dem Brett nachspielen")}>
            {body}
          </button>
        ) : (
          <div class="engine-line" key={k}>
            {body}
          </div>
        );
      })}
    </div>
  );
}
