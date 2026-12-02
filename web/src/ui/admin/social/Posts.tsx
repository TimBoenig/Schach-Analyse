// Posts tab: every post with its numbers, filters and sorting, and a detail
// sheet that explains why a post did well or badly.
import { useEffect, useMemo, useState } from "preact/hooks";

import { median, stayedPct, type PostStats } from "../../../domain/social/metrics";
import { KIND_LABELS, postReasons, postTraits, type SocialInsights } from "../../../domain/social/insights";
import { METRIC_SUPPORT } from "../../../domain/social/overview";
import { PLATFORM_NAMES, PLATFORMS, type Platform, type PostKind, type SocialData } from "../../../domain/social/types";
import { t } from "../../../i18n";
import { fmtCompact, fmtDate, fmtDuration, fmtNum, fmtPct, GrowthLine, IndexChip, PlatformBadge, RetentionCurve, Thumb } from "./parts";

type Sort = "new" | "views" | "index" | "engagement" | "stayed" | "completion";

const SORTS: { key: Sort; label: string }[] = [
  { key: "new", label: t("Neueste") },
  { key: "index", label: t("Leistung") },
  { key: "views", label: t("Aufrufe") },
  { key: "engagement", label: t("Interaktion") },
  { key: "stayed", label: t("Dranbleiben") },
  { key: "completion", label: t("Angesehen") },
];

const sortValue = (s: PostStats, k: Sort): number => {
  const v = k === "new" ? s.post.publishedAt : k === "views" ? s.post.views : k === "index" ? s.index : k === "engagement" ? s.engagement : k === "stayed" ? s.stayed : s.completion;
  return v ?? -Infinity;
};

/** Which metric keys the platform delivers, so a missing number can say "the API does not offer this". */
const offers = (platform: Platform, key: string) => METRIC_SUPPORT.find((m) => m.key === key)?.support[platform] !== "no";

function Metric({ label, value, platform, metric, hint }: { label: string; value: string; platform: Platform; metric: string; hint?: string }) {
  const missing = value === "–";
  return (
    <div class={`soc-metric${missing ? " missing" : ""}`} title={missing && !offers(platform, metric) ? t("Liefert die Schnittstelle von {platform} nicht.", { platform: PLATFORM_NAMES[platform] }) : hint}>
      <span>{label}</span>
      <strong class="tnum">{value}</strong>
      {missing && !offers(platform, metric) && <em>{t("nicht in der API")}</em>}
    </div>
  );
}

export function PostDetail({ s, all, data, onClose }: { s: PostStats; all: PostStats[]; data: SocialData; onClose: () => void }) {
  const p = s.post;
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  const reasons = postReasons(s, all);
  const stayed = stayedPct(p);
  const peers = all.filter((o) => o.post.platform === p.platform && o.post.kind === p.kind && o.post.retention && o !== s);
  const avgCurve = peers.length >= 3 ? Array.from({ length: 21 }, (_, i) => median(peers.map((o) => (o.post.retention as number[])[i] ?? 0)) ?? 0) : null;
  const growth = data.postDays
    .filter((d) => d.platform === p.platform && d.id === p.id && d.views !== null)
    .sort((a, b) => a.day.localeCompare(b.day))
    .map((d) => ({ day: d.day, views: d.views as number }));
  return (
    <div class="soc-sheet-wrap" onClick={onClose}>
      <aside class="soc-sheet card" role="dialog" aria-modal="true" aria-label={t("Beitrag im Detail")} onClick={(e) => e.stopPropagation()}>
        <button class="soc-sheet-x" onClick={onClose} aria-label={t("Schließen")}>
          ×
        </button>
        <div class="soc-sheet-head">
          <Thumb post={p} size={96} />
          <div>
            <PlatformBadge platform={p.platform} />
            <h3>{p.title || p.caption.split("\n")[0] || t("(ohne Titel)")}</h3>
            <p class="small muted">
              {KIND_LABELS[p.kind]} · {fmtDate(p.publishedAt, true)}
              {p.durationS ? ` · ${fmtDuration(p.durationS)}` : ""}
            </p>
            {p.permalink && (
              <a class="small" href={p.permalink} target="_blank" rel="noopener noreferrer">
                {t("Auf {platform} öffnen", { platform: PLATFORM_NAMES[p.platform] })}
              </a>
            )}
          </div>
        </div>

        <div class="soc-sheet-index">
          <IndexChip index={s.index} />
          <span class="small muted">
            {s.index === null
              ? t("Noch keine 3 Tage alt: wird erst danach mit anderen verglichen.")
              : t("{n} Aufrufe, dein typischer Beitrag hier hat {m}.", { n: fmtNum(p.views), m: fmtNum(s.baseline) })}
          </span>
        </div>

        {reasons.length > 0 && (
          <ul class="soc-reasons">
            {reasons.map((r) => (
              <li key={r.text} class={r.tone}>
                {r.text}
              </li>
            ))}
          </ul>
        )}

        <div class="soc-metrics">
          <Metric label={t("Aufrufe")} value={fmtNum(p.views)} platform={p.platform} metric="views" />
          <Metric label={t("Likes")} value={fmtNum(p.likes)} platform={p.platform} metric="likes" />
          <Metric label={t("Kommentare")} value={fmtNum(p.comments)} platform={p.platform} metric="likes" />
          <Metric label={t("Geteilt")} value={fmtNum(p.shares)} platform={p.platform} metric="shares" />
          <Metric label={t("Gespeichert")} value={fmtNum(p.saves)} platform={p.platform} metric="saves" />
          <Metric label={t("Erreichte Konten")} value={fmtNum(p.reach)} platform={p.platform} metric="reach" />
          <Metric label={t("Ø Wiedergabe")} value={p.avgWatchS !== null ? fmtDuration(p.avgWatchS) : "–"} platform={p.platform} metric="watch" />
          <Metric label={t("Ø angesehen")} value={fmtPct(s.completion)} platform={p.platform} metric="watch" hint={t("Mehr als 100 % heißt: Das Video wurde im Schnitt mehrfach geschaut (Schleife).")} />
          <Metric
            label={t("Dranbleiben")}
            value={fmtPct(stayed?.pct ?? null)}
            platform={p.platform}
            metric="swipe"
            hint={stayed?.source === "engaged" ? t("Engagierte Aufrufe von YouTube: nicht sofort weggewischt") : stayed?.source === "skip" ? t("100 % minus Instagram-Überspringrate") : t("Aus der Bindungskurve bei 3 Sekunden")}
          />
          <Metric label={t("Interaktionsrate")} value={fmtPct(s.engagement, 1)} platform={p.platform} metric="likes" />
          <Metric label={t("Neue Follower")} value={fmtNum(p.followersGained)} platform={p.platform} metric="followersGained" />
        </div>

        {p.retention && (
          <section class="soc-sheet-block">
            <h4>{t("Zuschauerbindung")}</h4>
            <p class="small muted">{avgCurve ? t("Durchgezogen: dieses Video. Gestrichelt: deine übrigen {kind} im Median.", { kind: KIND_LABELS[p.kind] }) : t("Anteil der Zuschauer, die an dieser Stelle noch schauen.")}</p>
            <RetentionCurve values={p.retention} compare={avgCurve} />
          </section>
        )}

        <section class="soc-sheet-block">
          <h4>{t("Aufrufe nach Veröffentlichung")}</h4>
          <GrowthLine points={growth} />
        </section>

        <section class="soc-sheet-block">
          <h4>{t("Merkmale")}</h4>
          <div class="soc-traits">
            {postTraits(p).map((x) => (
              <span key={x} class="soc-chip">
                {x}
              </span>
            ))}
          </div>
        </section>
      </aside>
    </div>
  );
}

export function Posts({ data, insights }: { data: SocialData; insights: SocialInsights }) {
  const [platform, setPlatform] = useState<Platform | "all">("all");
  const [kind, setKind] = useState<PostKind | "all">("all");
  const [sort, setSort] = useState<Sort>("new");
  const [query, setQuery] = useState("");
  const [pick, setPick] = useState<PostStats | null>(null);
  const kinds = useMemo(() => [...new Set(insights.stats.filter((s) => platform === "all" || s.post.platform === platform).map((s) => s.post.kind))], [insights, platform]);
  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return insights.stats
      .filter((s) => (platform === "all" || s.post.platform === platform) && (kind === "all" || s.post.kind === kind) && (!q || `${s.post.title} ${s.post.caption}`.toLowerCase().includes(q)))
      .sort((a, b) => sortValue(b, sort) - sortValue(a, sort));
  }, [insights, platform, kind, sort, query]);
  const shown = list.slice(0, 200);
  return (
    <>
      <div class="soc-filters">
        <div class="segmented small-seg" role="radiogroup" aria-label={t("Plattform")}>
          <button class={platform === "all" ? "active" : ""} onClick={() => setPlatform("all")}>
            {t("Alle")}
          </button>
          {PLATFORMS.filter((p) => insights.stats.some((s) => s.post.platform === p)).map((p) => (
            <button key={p} class={platform === p ? "active" : ""} onClick={() => (setPlatform(p), setKind("all"))}>
              {PLATFORM_NAMES[p]}
            </button>
          ))}
        </div>
        <select value={kind} onChange={(e) => setKind(e.currentTarget.value as PostKind | "all")} aria-label={t("Format")}>
          <option value="all">{t("Alle Formate")}</option>
          {kinds.map((k) => (
            <option key={k} value={k}>
              {KIND_LABELS[k]}
            </option>
          ))}
        </select>
        <select value={sort} onChange={(e) => setSort(e.currentTarget.value as Sort)} aria-label={t("Sortieren")}>
          {SORTS.map((s) => (
            <option key={s.key} value={s.key}>
              {t("Sortiert: {label}", { label: s.label })}
            </option>
          ))}
        </select>
        <input type="search" placeholder={t("Titel suchen …")} value={query} onInput={(e) => setQuery(e.currentTarget.value)} aria-label={t("Titel suchen …")} />
        <span class="small faint">{t("{n} Beiträge", { n: fmtNum(list.length) })}</span>
      </div>

      <div class="card soc-table-wrap">
        <table class="soc-table">
          <thead>
            <tr>
              <th>{t("Beitrag")}</th>
              <th class="tnum">{t("Aufrufe")}</th>
              <th class="tnum">{t("Leistung")}</th>
              <th class="tnum">{t("Interaktion")}</th>
              <th class="tnum">{t("Dranbleiben")}</th>
              <th class="tnum">{t("Angesehen")}</th>
              <th class="tnum">{t("Geteilt")}</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((s) => (
              <tr key={`${s.post.platform}${s.post.id}`} onClick={() => setPick(s)} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && setPick(s)}>
                <td>
                  <div class="soc-cell-post">
                    <Thumb post={s.post} size={44} />
                    <div>
                      <span class="soc-post-title">{s.post.title || s.post.caption.split("\n")[0] || t("(ohne Titel)")}</span>
                      <span class="small faint">
                        <PlatformBadge platform={s.post.platform} label={false} /> {KIND_LABELS[s.post.kind]} · {fmtDate(s.post.publishedAt)}
                        {s.post.durationS ? ` · ${fmtDuration(s.post.durationS)}` : ""}
                      </span>
                    </div>
                  </div>
                </td>
                <td class="tnum" data-label={t("Aufrufe")}>
                  {fmtCompact(s.post.views)}
                </td>
                <td class="tnum" data-label={t("Leistung")}>
                  <IndexChip index={s.index} />
                </td>
                <td class="tnum" data-label={t("Interaktion")}>
                  {fmtPct(s.engagement, 1)}
                </td>
                <td class="tnum" data-label={t("Dranbleiben")}>
                  {fmtPct(s.stayed)}
                </td>
                <td class="tnum" data-label={t("Angesehen")}>
                  {fmtPct(s.completion)}
                </td>
                <td class="tnum" data-label={t("Geteilt")}>
                  {fmtCompact(s.post.shares)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!shown.length && <p class="small muted" style={{ padding: "16px" }}>{t("Keine Beiträge für diese Auswahl.")}</p>}
        {list.length > shown.length && <p class="small faint" style={{ padding: "10px 16px" }}>{t("Die ersten 200 von {n} Beiträgen.", { n: fmtNum(list.length) })}</p>}
      </div>
      {pick && <PostDetail s={pick} all={insights.stats} data={data} onClose={() => setPick(null)} />}
    </>
  );
}
