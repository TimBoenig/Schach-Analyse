// Statistik · Entwicklung, over all games: accuracy and errors per block of
// games, and which figures clearly moved between the older and newer half.
import type { DeepInsights } from "../../domain/profile";
import { dec, t } from "../../i18n";
import { AreaChart } from "../charts";
import { Foot } from "../kit";
import { Tile } from "../stats/Tile";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const fmtChange = (v: number, unit: string) => (unit ? `${v.toFixed(1).replace(".", dec())} ${unit}` : v.toFixed(2).replace(".", dec()));

/** Development over time: accuracy per block of games and a before/after test per metric. */
export function EvolutionTiles({ d }: { d: DeepInsights }) {
  const evo = d.evolution;
  const points = evo.blocks
    .filter((b) => b.accuracy !== null)
    .map((b) => ({ label: b.label.split("–")[0], value: b.accuracy as number, detail: `${b.label} · ${plural(b.games, t("Partie"), t("Partien"))}` }));
  const phaseRow = (label: string, pick: (b: (typeof evo.blocks)[number]) => number | null) => (
    <tr>
      <th>{label}</th>
      {evo.blocks.map((b, i) => {
        const v = pick(b);
        return (
          <td key={i} class="tnum">
            {v !== null ? v.toFixed(1).replace(".", dec()) : "–"}
          </td>
        );
      })}
    </tr>
  );
  return (
    <>
      <Tile title={t("Genauigkeit in Abschnitten")} sub={evo.blocks.length ? t("deine Partien in {length} gleich großen Teilen", { length: evo.blocks.length }) : undefined} span={8}>
        {points.length >= 2 ? (
          <>
            <AreaChart points={points} format={(v) => `${Math.round(v)} %`} height={200} />
            <div class="table-scroll">
              <table class="evo-table">
                <thead>
                  <tr>
                    <th>{t("Schwere Fehler je 100 Züge")}</th>
                    {evo.blocks.map((b, i) => (
                      <th key={i} class="tnum">
                        {b.label.split("–")[0]}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {phaseRow(t("Eröffnung"), (b) => b.opening_errors)}
                  {phaseRow(t("Mittelspiel"), (b) => b.middlegame_errors)}
                  {phaseRow(t("Endspiel"), (b) => b.endgame_errors)}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <p class="muted small">{t("Ab etwa zehn analysierten Partien siehst du hier, wie sich dein Spiel entwickelt.")}</p>
        )}
      </Tile>
      <Tile title={t("Was sich verändert hat")} sub={evo.half ? t("letzte {half} gegen die {half2} davor", { half: evo.half, half2: evo.half }) : undefined} span={4}>
        {evo.changes.length ? (
          <ul class="change-list">
            {evo.changes.map((c) => (
              <li key={c.key} class={c.significant ? (c.improved ? "up" : "down") : "flat"}>
                <span class="change-icon" aria-hidden="true">
                  {c.significant ? (c.improved ? "▲" : "▼") : "•"}
                </span>
                <span class="change-label">
                  {c.label}
                  <span class="faint small">
                    {fmtChange(c.earlier, c.unit)} → {fmtChange(c.recent, c.unit)}
                  </span>
                </span>
                <span class="change-tag small">{c.significant ? (c.improved ? t("besser") : t("schlechter")) : t("im Rauschen")}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p class="muted small">{t("Für einen belastbaren Vorher-nachher-Vergleich braucht es mindestens zehn analysierte Partien.")}</p>
        )}
        <Foot>{t("„Besser“ oder „schlechter“ steht nur da, wo der Unterschied größer ist als normale Schwankung.")}</Foot>
      </Tile>
    </>
  );
}
