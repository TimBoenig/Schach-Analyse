// Comparison tab: the platforms side by side and the development over time.
// Everything here is descriptive; groups with fewer than MIN_POSTS settled
// posts are drawn faint and trends only count as proven when the evidence
// check says so.
import { useMemo } from "preact/hooks";

import { bestDna, development, platformCompare } from "../../../domain/social/coaching";
import { MIN_POSTS, type SocialInsights } from "../../../domain/social/insights";
import { PLATFORM_NAMES, type SocialData } from "../../../domain/social/types";
import { t } from "../../../i18n";
import { ColumnChart } from "../../charts";
import { Foot } from "../../kit";
import { fmtCompact, fmtNum, fmtPct, Panel, PlatformBadge } from "./parts";

export function Compare({ data, insights }: { data: SocialData; insights: SocialInsights }) {
  const now = Date.now();
  const rows = useMemo(() => platformCompare(data, insights, now), [data, insights]);
  const dev = useMemo(() => development(insights, now), [insights]);
  const dna = useMemo(() => bestDna(insights), [insights]);
  const enough = dev.windows.some((w) => w.settled >= TREND_MIN);

  return (
    <div class="soc-grid">
      <Panel wide title={t("Plattformen nebeneinander")} sub={t("Was ein typischer Beitrag auf jeder Plattform erreicht. Reichweite je Follower: typische Aufrufe in Prozent der Follower, also wie weit ein Beitrag über das eigene Publikum hinausgeht.")}>
        <div class="soc-table-wrap">
          <table class="soc-mini-table small">
            <thead>
              <tr>
                <th>{t("Plattform")}</th>
                <th class="tnum">{t("Follower")}</th>
                <th class="tnum">{t("Beiträge")}</th>
                <th class="tnum">{t("je Woche")}</th>
                <th class="tnum">{t("Typ. Aufrufe")}</th>
                <th class="tnum">{t("Reichweite je Follower")}</th>
                <th class="tnum">{t("Interaktion")}</th>
                <th class="tnum">{t("Dran geblieben")}</th>
                <th class="tnum">{t("Follower je 1000 Aufrufe")}</th>
                <th>{t("Stärkstes Format")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.platform} class={r.settled < MIN_POSTS ? "faint" : ""}>
                  <td>
                    <PlatformBadge platform={r.platform} />
                  </td>
                  <td class="tnum">{fmtCompact(r.followers)}</td>
                  <td class="tnum">{t("{a} ({b} ausgewertet)", { a: r.posts, b: r.settled })}</td>
                  <td class="tnum">{fmtNum(r.perWeek, 1)}</td>
                  <td class="tnum">{fmtCompact(r.medianViews)}</td>
                  <td class="tnum">{fmtPct(r.reachPct)}</td>
                  <td class="tnum">{fmtPct(r.engagement, 1)}</td>
                  <td class="tnum">{fmtPct(r.stayed)}</td>
                  <td class="tnum">{fmtNum(r.followersPerK, 1)}</td>
                  <td>{r.bestKind ? `${r.bestKind.label} (${fmtCompact(r.bestKind.medianViews)})` : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Foot>
          <p class="small">{t("Ausgewertet sind Beiträge, die älter als 3 Tage sind. Plattformen mit weniger als {n} solchen Beiträgen stehen blass: ihre Zahlen sind nur ein erster Eindruck. „–“ heißt, dass die Plattform den Wert nicht liefert (TikTok gibt keine Follower je Beitrag und keine Zuschauerbindung heraus).", { n: MIN_POSTS })}</p>
        </Foot>
      </Panel>

      <Panel wide title={t("Entwicklung der letzten sechs Monate")} sub={t("Leistung deiner Beiträge je 30 Tage Veröffentlichungszeit (×1 = typisch für deine ganze Historie). Steigt die Säule, werden deine Beiträge besser.")}>
        {enough ? (
          <ColumnChart
            columns={dev.windows.map((w) => ({ label: w.to.slice(5), value: w.index, valueText: w.index !== null ? `×${fmtNum(w.index, 1)}` : "–", sub: t("{n} Beiträge", { n: w.settled }), faint: w.settled < MIN_POSTS }))}
            format={(v) => `×${fmtNum(v, 1)}`}
            reference={{ value: 1, label: t("typisch") }}
          />
        ) : (
          <p class="small muted">{t("Noch zu wenige ausgewertete Beiträge für einen Verlauf.")}</p>
        )}
        {dev.verdicts.length > 0 && (
          <ul class="soc-verdicts small">
            {dev.verdicts.map((v) => (
              <li key={v.scope}>
                <strong>{v.scope === "all" ? t("Alle Plattformen") : PLATFORM_NAMES[v.scope]}:</strong>{" "}
                {v.factor >= 1 ? t("letzte 90 Tage ×{f} gegenüber den 90 davor", { f: fmtNum(v.factor, 2) }) : t("letzte 90 Tage ÷{f} gegenüber den 90 davor", { f: fmtNum(1 / v.factor, 2) })}{" "}
                <span class="faint">{v.sure ? t("(belegt, {a} gegen {b} Beiträge)", { a: v.n[0], b: v.n[1] }) : t("(noch unsicher, {a} gegen {b} Beiträge)", { a: v.n[0], b: v.n[1] })}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel wide title={t("Was deine besten Beiträge gemeinsam haben")} sub={t("Beschreibung des besten Viertels deiner Beiträge. Kein Beweis: belegte Muster stehen unter Erkenntnisse.")}>
        {dna ? (
          dna.traits.length ? (
            <ul class="soc-verdicts small">
              {dna.traits.map((x) => (
                <li key={x.label}>
                  <strong>{x.label}</strong> {t("bei {a} % der besten {n} Beiträge, bei den übrigen nur {b} %", { a: fmtNum(x.topPct), n: dna.topN, b: fmtNum(x.restPct) })}
                </li>
              ))}
            </ul>
          ) : (
            <p class="small muted">{t("Deine besten Beiträge haben kein gemeinsames Merkmal, das bei den übrigen deutlich seltener ist.")}</p>
          )
        ) : (
          <p class="small muted">{t("Dafür braucht es mindestens 12 ausgewertete Beiträge.")}</p>
        )}
      </Panel>
    </div>
  );
}

/** A window needs this many settled posts before the development chart is worth drawing. */
const TREND_MIN = 3;
