// Overview tab: all channels at a glance, the most important findings, every
// post on one chart, growth and output per week, top and weak posts.
import { useMemo, useState } from "preact/hooks";

import { median, type PostStats } from "../../../domain/social/metrics";
import { postReasons, type SocialInsights } from "../../../domain/social/insights";
import { dailyReach, summaries, weekly } from "../../../domain/social/overview";
import { PLATFORM_NAMES, PLATFORMS, type Platform, type SocialData } from "../../../domain/social/types";
import { t } from "../../../i18n";
import { AreaChart, BarList, ColumnChart, Sparkline } from "../../charts";
import { FindingCard } from "./Insights";
import { PostDetail } from "./Posts";
import { fmtCompact, fmtDate, fmtNum, fmtPct, fmtSigned, IndexChip, Legend, Panel, PlatformBadge, PLATFORM_COLORS, PostScatter, StackedWeeks, Thumb, Tile } from "./parts";

/** YouTube traffic source keys in words. */
const SOURCE_LABELS: Record<string, string> = {
  SHORTS: t("Shorts-Feed"),
  YT_SEARCH: t("YouTube-Suche"),
  SUBSCRIBER: t("Abonnenten-Feed"),
  RELATED_VIDEO: t("Vorgeschlagene Videos"),
  BROWSE: t("Startseite und Feeds"),
  EXT_URL: t("Externe Seiten"),
  PLAYLIST: t("Playlists"),
  NOTIFICATION: t("Benachrichtigungen"),
  YT_CHANNEL: t("Kanalseite"),
  NO_LINK_OTHER: t("Direkt / unbekannt"),
  OTHER: t("Sonstiges"),
};

function PostRow({ s, all, onPick }: { s: PostStats; all: PostStats[]; onPick: (s: PostStats) => void }) {
  const reasons = postReasons(s, all).slice(0, 2);
  return (
    <button class="soc-post-row" onClick={() => onPick(s)}>
      <Thumb post={s.post} size={52} />
      <span class="soc-post-main">
        <span class="soc-post-title">{s.post.title || s.post.caption.split("\n")[0] || t("(ohne Titel)")}</span>
        <span class="small faint">
          <PlatformBadge platform={s.post.platform} /> · {fmtDate(s.post.publishedAt)} · {t("{n} Aufrufe", { n: fmtCompact(s.post.views) })}
        </span>
        {reasons.length > 0 && <span class={`small soc-reason ${reasons[0].tone}`}>{reasons.map((r) => r.text).join(" · ")}</span>}
      </span>
      <IndexChip index={s.index} />
    </button>
  );
}

export function Overview({ data, insights, onTab }: { data: SocialData; insights: SocialInsights; onTab: (t: "findings" | "connections" | "posts") => void }) {
  const [pick, setPick] = useState<PostStats | null>(null);
  const [curve, setCurve] = useState<Platform | null>(null);
  const [weekMetric, setWeekMetric] = useState<"posts" | "views">("views");
  const now = Date.now();
  const sums = useMemo(() => summaries(data, now), [data]);
  const weeks = useMemo(() => weekly(data, 12, now), [data]);
  const active = sums.filter((s) => data.accounts.find((a) => a.platform === s.platform)?.connected || data.posts.some((p) => p.platform === s.platform));
  const totalFollowers = active.reduce((s, x) => s + (x.followers ?? 0), 0);
  const change30 = active.every((x) => x.change30 === null) ? null : active.reduce((s, x) => s + (x.change30 ?? 0), 0);
  const recent = insights.stats.filter((s) => now - s.post.publishedAt <= 30 * 86_400_000);
  const eng = median(insights.stats.filter((s) => s.mature).map((s) => s.engagement).filter((x): x is number => x !== null));
  const curvePlatform = curve ?? active.find((s) => s.series.length > 1)?.platform ?? "youtube";
  const curveSeries = sums.find((s) => s.platform === curvePlatform)?.series ?? [];
  const yt = data.accounts.find((a) => a.platform === "youtube");
  const ig = data.accounts.find((a) => a.platform === "instagram");
  const ytDaily = dailyReach(data.days, "youtube", 90, now);
  const igDaily = dailyReach(data.days, "instagram", 30, now);
  const key = insights.findings.filter((f) => f.strength === "sure").slice(0, 3);
  const keyFallback = key.length ? key : insights.findings.slice(0, 3);

  return (
    <div class="soc-grid">
      <div class="soc-tiles wide">
        <Tile label={t("Follower gesamt")} value={fmtCompact(totalFollowers)} sub={change30 !== null ? t("{n} in 30 Tagen", { n: fmtSigned(change30) }) : t("Verlauf entsteht ab der Verbindung")} tone={change30 !== null && change30 > 0 ? "good" : ""} />
        <Tile label={t("Aufrufe neuer Beiträge")} value={fmtCompact(recent.reduce((s, x) => s + (x.post.views ?? 0), 0))} sub={t("Beiträge der letzten 30 Tage")} />
        <Tile label={t("Beiträge")} value={fmtNum(recent.length)} sub={t("in den letzten 30 Tagen")} />
        <Tile label={t("Interaktionsrate")} value={fmtPct(eng, 1)} sub={t("Likes, Kommentare, Geteilt je Aufruf (Median)")} />
        <Tile label={t("Ausgewertet")} value={fmtNum(insights.settled)} sub={t("Beiträge älter als 3 Tage")} />
      </div>

      <div class="soc-platforms wide">
        {PLATFORMS.map((p) => {
          const s = sums.find((x) => x.platform === p);
          const acc = data.accounts.find((a) => a.platform === p);
          if (!s) return null;
          const live = acc?.connected || data.posts.some((x) => x.platform === p);
          return (
            <section key={p} data-in="" class={`card soc-platform${live ? "" : " off"}`} style={{ "--pc": PLATFORM_COLORS[p] }}>
              <header>
                <PlatformBadge platform={p} />
                <span class="small faint">{acc?.handle ?? ""}</span>
              </header>
              {live ? (
                <>
                  <div class="soc-platform-big">
                    <strong class="tnum">{fmtCompact(s.followers)}</strong>
                    <span class="small muted">{p === "youtube" ? t("Abonnenten") : t("Follower")}</span>
                  </div>
                  <div class="soc-platform-change small">
                    <span class={s.change7 !== null && s.change7 > 0 ? "good" : s.change7 !== null && s.change7 < 0 ? "bad" : ""}>{t("7 Tage: {n}", { n: fmtSigned(s.change7) })}</span>
                    <span class={s.change30 !== null && s.change30 > 0 ? "good" : s.change30 !== null && s.change30 < 0 ? "bad" : ""}>{t("30 Tage: {n}", { n: fmtSigned(s.change30) })}</span>
                  </div>
                  {s.series.length > 2 && <Sparkline values={s.series.slice(-60).map((x) => x.followers)} width={220} height={34} color={PLATFORM_COLORS[p]} />}
                  <dl class="soc-platform-facts small">
                    <div>
                      <dt>{t("Beiträge (30 T.)")}</dt>
                      <dd class="tnum">{fmtNum(s.posts30)}</dd>
                    </div>
                    <div>
                      <dt>{t("Typische Aufrufe")}</dt>
                      <dd class="tnum">{fmtCompact(s.medianViews)}</dd>
                    </div>
                    <div>
                      <dt>{t("Letzter Beitrag")}</dt>
                      <dd class={`tnum${s.daysSinceLast !== null && s.daysSinceLast > 7 ? " bad" : ""}`}>{s.daysSinceLast === null ? "–" : s.daysSinceLast === 0 ? t("heute") : t("vor {n} T.", { n: s.daysSinceLast })}</dd>
                    </div>
                  </dl>
                </>
              ) : (
                <div class="soc-platform-off">
                  <p class="small muted">{t("Nicht verbunden.")}</p>
                  <button class="btn small" onClick={() => onTab("connections")}>
                    {t("Verbinden")}
                  </button>
                </div>
              )}
            </section>
          );
        })}
      </div>

      <Panel
        wide
        title={t("Das Wichtigste")}
        sub={key.length ? t("Belegte Erkenntnisse aus deinen Beiträgen") : t("Noch nichts sicher belegt. Das sind die größten Auffälligkeiten bisher.")}
        actions={
          <button class="btn ghost small" onClick={() => onTab("findings")}>
            {t("Alle Erkenntnisse")}
          </button>
        }
      >
        {keyFallback.length ? (
          <div class="soc-findings">
            {keyFallback.map((f) => (
              <FindingCard key={f.id} f={f} />
            ))}
          </div>
        ) : (
          <p class="small muted">{t("Mit mehr Beiträgen erscheinen hier Muster: welche Länge, Uhrzeit und welcher Einstieg bei dir funktionieren.")}</p>
        )}
      </Panel>

      <Panel wide title={t("Jeder Beitrag")} sub={t("Aufrufe je Beitrag nach Veröffentlichungsdatum (logarithmisch). Blasse Punkte sind jünger als 3 Tage.")} actions={<Legend />}>
        <PostScatter stats={insights.stats.filter((s) => now - s.post.publishedAt <= 200 * 86_400_000)} onPick={setPick} />
      </Panel>

      <Panel
        title={t("Follower-Verlauf")}
        sub={curvePlatform === "youtube" ? t("Aus den täglichen Zu- und Abgängen von YouTube zurückgerechnet") : t("Ein Wert je Abruf, dazwischen verbunden")}
        actions={
          <div class="segmented small-seg">
            {PLATFORMS.map((p) => (
              <button key={p} class={p === curvePlatform ? "active" : ""} onClick={() => setCurve(p)}>
                {PLATFORM_NAMES[p]}
              </button>
            ))}
          </div>
        }
      >
        <AreaChart points={curveSeries.map((x) => ({ label: fmtDate(Date.parse(x.day)), value: x.followers, t: Date.parse(x.day) / 1000 }))} format={(v) => fmtNum(v)} color={PLATFORM_COLORS[curvePlatform]} />
      </Panel>

      <Panel
        title={weekMetric === "views" ? t("Aufrufe je Veröffentlichungswoche") : t("Beiträge pro Woche")}
        sub={weekMetric === "views" ? t("Aufrufe, die die Beiträge einer Woche bis heute gesammelt haben") : t("Wie regelmäßig du postest")}
        actions={
          <div class="segmented small-seg">
            <button class={weekMetric === "views" ? "active" : ""} onClick={() => setWeekMetric("views")}>
              {t("Aufrufe")}
            </button>
            <button class={weekMetric === "posts" ? "active" : ""} onClick={() => setWeekMetric("posts")}>
              {t("Beiträge")}
            </button>
          </div>
        }
      >
        <StackedWeeks rows={weeks} metric={weekMetric} />
        <Legend />
      </Panel>

      <Panel
        title={t("Top-Beiträge")}
        sub={t("Gemessen an deinem typischen Beitrag derselben Plattform und Form")}
        actions={
          <button class="btn ghost small" onClick={() => onTab("posts")}>
            {t("Alle Beiträge")}
          </button>
        }
      >
        <div class="soc-post-list">
          {insights.top.map((s) => (
            <PostRow key={`${s.post.platform}${s.post.id}`} s={s} all={insights.stats} onPick={setPick} />
          ))}
          {!insights.top.length && <p class="small muted">{t("Noch keine Beiträge, die älter als 3 Tage sind.")}</p>}
        </div>
      </Panel>

      <Panel title={t("Schwächste Beiträge")} sub={t("Daraus lässt sich am meisten lernen")}>
        <div class="soc-post-list">
          {insights.flop.map((s) => (
            <PostRow key={`${s.post.platform}${s.post.id}`} s={s} all={insights.stats} onPick={setPick} />
          ))}
          {!insights.flop.length && <p class="small muted">{t("Erst ab 10 ausgewerteten Beiträgen.")}</p>}
        </div>
      </Panel>

      {ytDaily.length > 1 && (
        <Panel title={t("YouTube: Aufrufe pro Tag")} sub={t("Alle Videos zusammen, laut YouTube Analytics")}>
          <AreaChart points={ytDaily.map((d) => ({ label: fmtDate(Date.parse(d.day)), value: d.value, t: Date.parse(d.day) / 1000 }))} format={(v) => fmtNum(v)} color={PLATFORM_COLORS.youtube} />
        </Panel>
      )}
      {igDaily.length > 1 && (
        <Panel title={t("Instagram: Reichweite pro Tag")} sub={t("Erreichte Konten je Tag, letzte 30 Tage")}>
          <AreaChart points={igDaily.map((d) => ({ label: fmtDate(Date.parse(d.day)), value: d.value, t: Date.parse(d.day) / 1000 }))} format={(v) => fmtNum(v)} color={PLATFORM_COLORS.instagram} />
        </Panel>
      )}
      {yt?.sources && yt.sources.length > 0 && (
        <Panel title={t("Woher die YouTube-Aufrufe kommen")} sub={t("Letzte 28 Tage")}>
          <BarList
            max={100}
            rows={(() => {
              const total = yt.sources.reduce((s, x) => s + x.views, 0) || 1;
              return yt.sources.slice(0, 7).map((x) => ({ label: SOURCE_LABELS[x.key] ?? x.key, value: (x.views / total) * 100, valueText: `${Math.round((x.views / total) * 100)} %`, color: PLATFORM_COLORS.youtube }));
            })()}
          />
        </Panel>
      )}
      {ig?.onlineHours && ig.onlineHours.some((v) => v > 0) && (
        <Panel title={t("Wann deine Instagram-Follower online sind")} sub={t("Durchschnitt je Stunde, in der Zeitzone, die Instagram liefert")}>
          <ColumnChart columns={ig.onlineHours.map((v, h) => ({ label: h % 3 === 0 ? String(h) : "", value: v, valueText: fmtNum(v) }))} format={(v) => fmtCompact(v)} />
        </Panel>
      )}

      {pick && <PostDetail s={pick} all={insights.stats} data={data} onClose={() => setPick(null)} />}
    </div>
  );
}
