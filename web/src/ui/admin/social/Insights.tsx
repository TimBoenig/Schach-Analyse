// Findings tab: what to do next, what works, what does not, and every pattern
// behind it (length, posting time, first line, format, hashtags, platforms,
// retention). Only proven gaps become advice; big unproven ones are listed
// apart as trends.
import { useState } from "preact/hooks";

import { median } from "../../../domain/social/metrics";
import { formatFactor, KIND_LABELS, MIN_POSTS, TREND_POSTS, type Finding, type SocialInsights } from "../../../domain/social/insights";
import type { SocialData } from "../../../domain/social/types";
import { t } from "../../../i18n";
import { Foot } from "../../kit";
import { BarList, ColumnChart } from "../../charts";
import { PostDetail } from "./Posts";
import { fmtCompact, fmtNum, fmtPct, Panel, PlatformBadge, RetentionCurve, TimeHeatmap } from "./parts";
import { SupportTable } from "./Connections";
import type { PostStats } from "../../../domain/social/metrics";

const AREA_LABELS: Record<Finding["area"], string> = {
  format: t("Format"),
  length: t("Länge"),
  time: t("Uhrzeit"),
  hook: t("Einstieg"),
  hashtag: t("Hashtags"),
  retention: t("Zuschauerbindung"),
  engagement: t("Interaktion"),
  platform: t("Plattformen"),
};

export function FindingCard({ f }: { f: Finding }) {
  return (
    <article class={`soc-finding ${f.tone} ${f.strength}`}>
      <div class="soc-finding-top">
        <span class="soc-finding-area">{AREA_LABELS[f.area]}</span>
        {f.factor !== undefined && <span class={`soc-chip ${f.tone}`}>{`${f.factor >= 1 ? "×" : "÷"}${formatFactor(f.factor)}`}</span>}
        {f.strength === "trend" && <span class="soc-chip faint">{t("noch unsicher")}</span>}
      </div>
      <h4>{f.title}</h4>
      <p class="small muted">{f.detail}</p>
      {f.advice && <p class="small soc-advice">{f.advice}</p>}
    </article>
  );
}

/** Index of a group as a column height (×1 = typical); thin groups are drawn faint. */
const columnsOf = (groups: { label: string; n: number; index: number | null; sure: boolean }[]) =>
  groups.map((g) => ({ label: g.label, value: g.index, valueText: g.index !== null ? `×${fmtNum(g.index, 1)}` : "–", sub: t("{n} Beiträge", { n: g.n }), faint: g.n < MIN_POSTS }));

export function Insights({ data, insights: ins }: { data: SocialData; insights: SocialInsights }) {
  const [pick, setPick] = useState<PostStats | null>(null);
  const sure = ins.findings.filter((f) => f.strength === "sure");
  const trends = ins.findings.filter((f) => f.strength === "trend");
  const advice = sure.filter((f) => f.advice);
  const good = sure.filter((f) => f.tone === "good");
  const bad = sure.filter((f) => f.tone === "bad");
  const info = sure.filter((f) => f.tone === "info");
  const ytCurves = (kind: "short" | "video") => {
    const list = ins.stats.filter((s) => s.post.kind === kind && s.post.retention);
    return list.length >= 3 ? { n: list.length, values: Array.from({ length: 21 }, (_, i) => median(list.map((s) => (s.post.retention as number[])[i] ?? 0)) ?? 0) } : null;
  };
  const shortCurve = ytCurves("short");
  const videoCurve = ytCurves("video");

  return (
    <div class="soc-grid">
      <Panel wide title={t("Was du als Nächstes tun solltest")} sub={t("Nur Empfehlungen, die deine Zahlen klar belegen. Grundlage: {n} Beiträge, die älter als 3 Tage sind.", { n: ins.settled })}>
        {advice.length ? (
          <ol class="soc-advice-list">
            {advice.slice(0, 6).map((f) => (
              <li key={f.id}>
                <strong>{f.advice}</strong>
                <span class="small muted">{f.detail}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p class="small muted">
            {t("Noch keine Empfehlung ist sicher belegt. Dafür braucht jede Gruppe mindestens {n} Beiträge und einen Abstand, der kein Zufall sein kann. Die Auffälligkeiten unten zeigen, wohin es geht.", { n: MIN_POSTS })}
          </p>
        )}
        <Foot>
          <p class="small">
            {t("Jeder Beitrag wird mit deinem typischen Beitrag derselben Plattform und Form verglichen (Median der Aufrufe). ×2 heißt: doppelt so viele Aufrufe wie üblich. So lassen sich YouTube, Instagram und TikTok gemeinsam auswerten, und ein Ausreißer zieht keine Gruppe nach oben (verglichen wird auf logarithmischer Skala).")}
          </p>
          <p class="small">
            {t("Belegt heißt: mindestens {min} Beiträge je Seite und ein Abstand, den der Zufall selten erzeugt (Welch-Test, 95 %; bei vielen Gruppen gleichzeitig strenger). „Noch unsicher“: ab {trend} Beiträgen und mindestens ×1,3 Abstand, aber noch nicht belegt.", { min: MIN_POSTS, trend: TREND_POSTS })}
          </p>
        </Foot>
      </Panel>

      <Panel title={t("Was funktioniert")} sub={t("Belegt besser als der Rest")}>
        <div class="soc-findings">{good.length ? good.map((f) => <FindingCard key={f.id} f={f} />) : <p class="small muted">{t("Noch nichts belegt.")}</p>}</div>
      </Panel>
      <Panel title={t("Was nicht funktioniert")} sub={t("Belegt schwächer als der Rest")}>
        <div class="soc-findings">{bad.length ? bad.map((f) => <FindingCard key={f.id} f={f} />) : <p class="small muted">{t("Noch nichts belegt.")}</p>}</div>
      </Panel>
      {info.length > 0 && (
        <Panel wide title={t("Zusammenhänge")} sub={t("Was bei dir mit mehr Reichweite einhergeht")}>
          <div class="soc-findings cols">
            {info.map((f) => (
              <FindingCard key={f.id} f={f} />
            ))}
          </div>
        </Panel>
      )}
      {trends.length > 0 && (
        <Panel wide title={t("Noch unsicher")} sub={t("Große Abstände, aber zu wenige Beiträge für einen Beleg. Beobachten, nicht danach handeln.")}>
          <div class="soc-findings cols faint">
            {trends.map((f) => (
              <FindingCard key={f.id} f={f} />
            ))}
          </div>
        </Panel>
      )}

      <Panel title={t("Länge")} sub={t("Leistung nach Videolänge (×1 = typisch). Instagram liefert keine Länge.")}>
        {ins.lengths.length ? <ColumnChart columns={columnsOf(ins.lengths)} format={(v) => `×${fmtNum(v, 1)}`} reference={{ value: 1, label: t("typisch") }} /> : <p class="small muted">{t("Keine Längen vorhanden.")}</p>}
      </Panel>

      <Panel title={t("Wochentag")} sub={t("Leistung nach Tag der Veröffentlichung (deutsche Zeit)")}>
        <ColumnChart columns={columnsOf(ins.weekdays)} format={(v) => `×${fmtNum(v, 1)}`} reference={{ value: 1, label: t("typisch") }} />
      </Panel>

      <Panel wide title={t("Wann posten?")} sub={t("Leistung nach Wochentag und Tageszeit. Grün: besser als typisch, rot: schwächer. Felder mit weniger als 3 Beiträgen bleiben leer (nur Anzahl).")}>
        <TimeHeatmap heat={ins.heat} />
      </Panel>

      <Panel title={t("Einstieg: Titel und erste Zeile")} sub={t("Leistung mit und ohne dieses Merkmal")}>
        {ins.hooks.length ? (
          <BarList
            max={Math.max(2, ...ins.hooks.map((h) => h.with.index ?? 0))}
            rows={ins.hooks.map((h) => ({
              label: h.label,
              value: h.with.index,
              reference: h.without.index,
              valueText: h.with.index !== null ? `×${fmtNum(h.with.index, 1)}` : "–",
              note: t("{a} mit, {b} ohne (ohne: ×{x})", { a: h.with.n, b: h.without.n, x: h.without.index !== null ? fmtNum(h.without.index, 1) : "–" }),
              faint: h.with.n < MIN_POSTS,
              color: (h.with.index ?? 1) >= (h.without.index ?? 1) ? "var(--good)" : "var(--loss)",
            }))}
            ownLabel={t("mit Merkmal")}
            referenceLabel={t("ohne Merkmal")}
          />
        ) : (
          <p class="small muted">{t("Noch zu wenige Beiträge.")}</p>
        )}
      </Panel>

      <Panel title={t("Format je Plattform")} sub={t("Typische Aufrufe und Interaktionsrate")}>
        <table class="soc-mini-table small">
          <thead>
            <tr>
              <th>{t("Format")}</th>
              <th class="tnum">{t("Beiträge")}</th>
              <th class="tnum">{t("Typ. Aufrufe")}</th>
              <th class="tnum">{t("Interaktion")}</th>
            </tr>
          </thead>
          <tbody>
            {ins.kinds.map((k) => (
              <tr key={`${k.platform}${k.kind}`}>
                <td>
                  <PlatformBadge platform={k.platform} label={false} /> {KIND_LABELS[k.kind]}
                </td>
                <td class="tnum">{fmtNum(k.n)}</td>
                <td class="tnum">{fmtCompact(k.medianViews)}</td>
                <td class="tnum">{fmtPct(k.engagement, 1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>

      <Panel title={t("Hashtags")} sub={t("Leistung der Beiträge mit diesem Hashtag (ab {n} Beiträgen)", { n: TREND_POSTS })}>
        {ins.tags.length ? (
          <BarList
            max={Math.max(2, ...ins.tags.map((g) => g.index ?? 0))}
            rows={ins.tags.map((g) => ({ label: g.label, value: g.index, valueText: g.index !== null ? `×${fmtNum(g.index, 1)}` : "–", note: t("{n} Beiträge", { n: g.n }), faint: g.n < MIN_POSTS, color: (g.index ?? 1) >= 1 ? "var(--good)" : "var(--loss)" }))}
          />
        ) : (
          <p class="small muted">{t("Kein Hashtag kommt oft genug vor.")}</p>
        )}
      </Panel>

      <Panel title={t("Gleiches Video, verschiedene Plattformen")} sub={t("Erkannt am Titelanfang und an der Veröffentlichung innerhalb von 3 Tagen")}>
        {ins.cross.length ? (
          <div class="soc-cross">
            {ins.cross.slice(0, 8).map((c) => (
              <div key={c.title} class="soc-cross-row">
                <span class="soc-post-title small">{c.title}</span>
                <span class="soc-cross-bars">
                  {c.posts.map((s) => (
                    <button key={s.post.platform} class="soc-cross-item small" onClick={() => setPick(s)}>
                      <PlatformBadge platform={s.post.platform} label={false} />
                      <span class="tnum">{fmtCompact(s.post.views)}</span>
                    </button>
                  ))}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p class="small muted">{t("Keine Videos gefunden, die auf mehreren Plattformen gepostet wurden.")}</p>
        )}
      </Panel>

      {(shortCurve || videoCurve) && (
        <Panel title={t("Zuschauerbindung auf YouTube")} sub={t("Typischer Verlauf (Median) deiner neuesten Videos: Anteil der Zuschauer, die an dieser Stelle noch schauen")}>
          {shortCurve && (
            <>
              <p class="small">
                <strong>{KIND_LABELS.short}</strong> <span class="faint">{t("{n} Beiträge", { n: shortCurve.n })}</span>
              </p>
              <RetentionCurve values={shortCurve.values} height={140} />
            </>
          )}
          {videoCurve && (
            <>
              <p class="small">
                <strong>{KIND_LABELS.video}</strong> <span class="faint">{t("{n} Beiträge", { n: videoCurve.n })}</span>
              </p>
              <RetentionCurve values={videoCurve.values} height={140} />
            </>
          )}
        </Panel>
      )}

      <Panel wide title={t("Was die Schnittstellen liefern")} sub={t("Nicht jede Plattform gibt alle Zahlen heraus. Fehlende Werte sind keine Fehler.")}>
        <SupportTable />
      </Panel>

      {pick && <PostDetail s={pick} all={ins.stats} data={data} onClose={() => setPick(null)} />}
    </div>
  );
}
