// Small notes of the game page: counts per rating, theory moves, analysis depth.
import { openingParts } from "../../domain/profile";
import { DEPTH_PRESETS, deeperPreset, settingsLabel, type DepthPreset } from "../../domain/analysisDepth";
import { nextStop, stopsOf, type JumpSide } from "../../domain/moveJump";
import type { Classification, GameAnalysis, MoveData } from "../../domain/types";
import { t, tj } from "../../i18n";
import { badgeFor, CLASS_COLOR, CLASSIFICATION_ORDER, classLabel } from "../labels";

/**
 * Counts per classification for both sides. Each number is a button: it jumps
 * to that move on the board, and further clicks walk through the others.
 */
export function ClassTable({ game, idx, onJump }: { game: GameAnalysis; idx: number; onJump: (stop: number) => void }) {
  const w = game.summary.white;
  const b = game.summary.black;
  if (!w || !b) return null;
  const cell = (c: Classification, side: JumpSide, count: number) => {
    const stops = stopsOf(game.moves, [c], side);
    const cls = side === "white" ? "w" : "b";
    if (!stops.length) return <span class={cls} style={{ color: CLASS_COLOR[c] }}>{count}</span>;
    const at = stops.indexOf(idx);
    const who = side === "white" ? t("Weiß") : t("Schwarz");
    return (
      <button
        class={`${cls} cls-jump${at >= 0 ? " on" : ""}`}
        style={{ color: CLASS_COLOR[c] }}
        onClick={() => onJump(nextStop(stops, idx)!)}
        title={t("Zum Zug springen")}
        aria-label={t("{classLabel}, {who}: {count}. Zum {3}Zug springen", { classLabel: classLabel(c), who, count, 3: at >= 0 && stops.length > 1 ? t("nächsten ") : "" })}
      >
        {at >= 0 && stops.length > 1 ? `${at + 1}/${stops.length}` : count}
      </button>
    );
  };
  return (
    <div class="class-wrap">
      <div class="class-table">
        <span class="muted small">{t("Zugbewertung")}</span>
        <span class="w muted small">{t("Weiß")}</span>
        <span />
        <span class="b muted small">{t("Schwarz")}</span>
        {CLASSIFICATION_ORDER.map((c) => (
          <>
            <span>{classLabel(c)}</span>
            {cell(c, "white", Number(w[c] ?? 0))}
            <img src={badgeFor(c) ?? ""} alt="" />
            {cell(c, "black", Number(b[c] ?? 0))}
          </>
        ))}
      </div>
      <p class="faint small class-hint">{t("Tippe auf eine Zahl, um zu diesen Zügen zu springen.")}</p>
    </div>
  );
}

/** A theory move: the opening it belongs to and the known continuations. */
export function BookNote({ move, next }: { move: MoveData; next: [string, string, string[]] | undefined }) {
  // The live book wins over the stored name, which older analyses got wrong.
  const name = next?.[1] || move.opening_name;
  const parts = name ? openingParts(name) : null;
  const continuations = next?.[2] ?? move.candidate_continuations ?? [];
  return (
    <div>
      {parts ? (
        <>
          
          {tj("Theorie: {main}", { main: <strong>{parts.main}</strong> })}
          {parts.variation && <span class="muted"> · {parts.variation}</span>}
        </>
      ) : (
        t("Ein bekannter Eröffnungszug.")
      )}
      {continuations.length > 0 && (
        <div class="small muted" style={{ marginTop: "4px" }}>
          
          {t("Bekannte Fortsetzungen: {n}{n2}", { n: continuations.slice(0, 6).join(", "), n2: continuations.length > 6 ? " …" : "" })}
        </div>
      )}
    </div>
  );
}

/** Which depth the game was analysed with, and a deeper re-run for close calls. */
export function DepthNote({ game, queued, onDeeper }: { game: GameAnalysis; queued: boolean; onDeeper: (p: DepthPreset) => void }) {
  const depth = Number(game.summary.analysis_depth) || null;
  const movetimeMs = Number(game.summary.analysis_movetime_ms) || null;
  // Games analysed before the depth was stored count as "Normal".
  const next = deeperPreset({ depth: depth ?? DEPTH_PRESETS.normal.settings.depth });
  if (!depth && !next) return null;
  return (
    <div class="analysis-depth-note small">
      <span class="faint">{depth && movetimeMs ? t("Analysiert mit {settingsLabel}", { settingsLabel: settingsLabel({ depth, movetimeMs }) }) : t("Analysetiefe nicht gespeichert")}</span>
      {next && (
        <button class="btn small" disabled={queued} onClick={() => onDeeper(next)}>
          {queued ? t("In der Warteschlange") : t("Genauer: {name} (Tiefe {depth})", { name: DEPTH_PRESETS[next].name, depth: DEPTH_PRESETS[next].settings.depth })}
        </button>
      )}
    </div>
  );
}
