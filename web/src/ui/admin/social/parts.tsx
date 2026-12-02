// Small building blocks of the social media dashboard: number formats,
// platform badges, thumbnails and the charts the shared chart kit lacks
// (post scatter, posting-time heatmap, retention curve, stacked weeks).
import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";

import { DAYPARTS, type Daypart, type PostStats } from "../../../domain/social/metrics";
import { DAYPART_LABELS, formatFactor, WEEKDAY_SHORT } from "../../../domain/social/insights";
import type { WeekRow } from "../../../domain/social/overview";
import { PLATFORM_NAMES, PLATFORMS, type Platform, type SocialPost } from "../../../domain/social/types";
import { locale, t } from "../../../i18n";
import { useWidth } from "../../charts";

export const PLATFORM_COLORS: Record<Platform, string> = { youtube: "var(--p3)", instagram: "var(--p0)", tiktok: "var(--p1)" };

export const fmtNum = (v: number | null | undefined, digits = 0): string => (v === null || v === undefined ? "–" : new Intl.NumberFormat(locale(), { maximumFractionDigits: digits }).format(v));

/** 12.345 → "12,3 Tsd." / "12.3K" */
export const fmtCompact = (v: number | null | undefined): string =>
  v === null || v === undefined ? "–" : new Intl.NumberFormat(locale(), { notation: "compact", maximumFractionDigits: v >= 100_000 ? 0 : 1 }).format(v);

export const fmtSigned = (v: number | null): string => (v === null ? "–" : `${v > 0 ? "+" : v < 0 ? "−" : "±"}${fmtCompact(Math.abs(v))}`);

export const fmtPct = (v: number | null, digits = 0): string => (v === null ? "–" : `${fmtNum(v, digits)} %`);

export function fmtDuration(s: number | null): string {
  if (s === null) return "–";
  if (s < 60) return `${Math.round(s)} s`;
  const m = Math.floor(s / 60);
  const r = Math.round(s % 60);
  return m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}:${String(r).padStart(2, "0")}` : `${m}:${String(r).padStart(2, "0")}`;
}

export const fmtDate = (ms: number, withTime = false): string =>
  new Intl.DateTimeFormat(locale(), { day: "2-digit", month: "2-digit", year: "2-digit", ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}), timeZone: "Europe/Berlin" }).format(new Date(ms));

export function fmtAgo(ms: number | null, now = Date.now()): string {
  if (ms === null) return t("noch nie");
  const min = Math.round((now - ms) / 60_000);
  if (min < 2) return t("gerade eben");
  if (min < 60) return t("vor {n} Min.", { n: min });
  const h = Math.round(min / 60);
  if (h < 36) return t("vor {n} Std.", { n: h });
  return t("vor {n} Tagen", { n: Math.round(h / 24) });
}

export function PlatformBadge({ platform, label = true }: { platform: Platform; label?: boolean }) {
  return (
    <span class="soc-badge" style={{ "--pc": PLATFORM_COLORS[platform] }}>
      <i />
      {label && PLATFORM_NAMES[platform]}
    </span>
  );
}

export function Thumb({ post, size = 56 }: { post: SocialPost; size?: number }) {
  const [broken, setBroken] = useState(false);
  const vertical = post.kind === "short" || post.kind === "reel" || post.kind === "clip";
  const style = { width: `${Math.round(size * 0.75)}px`, height: `${size}px`, "--pc": PLATFORM_COLORS[post.platform] };
  return (
    <span class={`soc-thumb${vertical ? " tall" : ""}`} style={style}>
      {post.thumbUrl && !broken ? <img src={post.thumbUrl} alt="" loading="lazy" referrerpolicy="no-referrer" onError={() => setBroken(true)} /> : <i />}
    </span>
  );
}

export function IndexChip({ index }: { index: number | null }) {
  if (index === null) return <span class="soc-chip faint" title={t("Noch keine 3 Tage alt: sammelt noch Aufrufe.")}>{t("frisch")}</span>;
  const tone = index >= 1.25 ? "good" : index <= 0.8 ? "bad" : "";
  const text = index >= 1 ? `×${formatFactor(index)}` : `÷${formatFactor(index)}`;
  return (
    <span class={`soc-chip ${tone}`} title={t("Aufrufe im Vergleich zu deinem typischen Beitrag derselben Plattform und Form")}>
      {text}
    </span>
  );
}

export function Tile({ label, value, sub, tone, children }: { label: string; value: ComponentChildren; sub?: ComponentChildren; tone?: "good" | "bad" | ""; children?: ComponentChildren }) {
  return (
    <div class={`soc-tile${tone ? ` ${tone}` : ""}`}>
      <span class="soc-tile-label">{label}</span>
      <span class="soc-tile-value tnum">{value}</span>
      {sub && <span class="soc-tile-sub">{sub}</span>}
      {children}
    </div>
  );
}

export function Panel({ title, sub, actions, children, wide, id }: { title: string; sub?: ComponentChildren; actions?: ComponentChildren; children: ComponentChildren; wide?: boolean; id?: string }) {
  return (
    <section class={`card soc-panel${wide ? " wide" : ""}`} id={id} data-in="">
      <header class="soc-panel-head">
        <div>
          <h3>{title}</h3>
          {sub && <p class="small muted">{sub}</p>}
        </div>
        {actions}
      </header>
      {children}
    </section>
  );
}

export function Legend({ platforms = PLATFORMS }: { platforms?: Platform[] }) {
  return (
    <div class="soc-legend small">
      {platforms.map((p) => (
        <PlatformBadge key={p} platform={p} />
      ))}
    </div>
  );
}

/** Every post as a dot: publishing date across, views up (log scale), coloured by platform. */
export function PostScatter({ stats, onPick, height = 240 }: { stats: PostStats[]; onPick?: (s: PostStats) => void; height?: number }) {
  const [ref, W] = useWidth<HTMLDivElement>(640);
  const [hover, setHover] = useState<PostStats | null>(null);
  const pts = stats.filter((s) => s.post.views !== null && s.post.views > 0);
  if (pts.length < 2) return <p class="small muted">{t("Noch zu wenige Beiträge für das Diagramm.")}</p>;
  const pad = { l: 44, r: 12, t: 10, b: 24 };
  const xs = pts.map((s) => s.post.publishedAt);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs, x0 + 86_400_000);
  const ly = pts.map((s) => Math.log10(s.post.views as number));
  const y0 = Math.floor(Math.min(...ly));
  const y1 = Math.max(y0 + 1, Math.ceil(Math.max(...ly)));
  const X = (v: number) => pad.l + ((v - x0) / (x1 - x0)) * (W - pad.l - pad.r);
  const Y = (v: number) => height - pad.b - ((v - y0) / (y1 - y0)) * (height - pad.t - pad.b);
  const ticks = Array.from({ length: y1 - y0 + 1 }, (_, i) => y0 + i);
  const months: number[] = [];
  const d = new Date(x0);
  for (let m = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)).getTime(); m < x1; m = Date.UTC(new Date(m).getUTCFullYear(), new Date(m).getUTCMonth() + 1, 1)) months.push(m);
  return (
    <div class="soc-chart" ref={ref}>
      <svg width={W} height={height} role="img" aria-label={t("Aufrufe je Beitrag über die Zeit")}>
        {ticks.map((tk) => (
          <g key={tk}>
            <line x1={pad.l} x2={W - pad.r} y1={Y(tk)} y2={Y(tk)} class="soc-grid" />
            <text x={pad.l - 6} y={Y(tk) + 4} text-anchor="end" class="soc-axis">
              {fmtCompact(10 ** tk)}
            </text>
          </g>
        ))}
        {months.map((m) => (
          <text key={m} x={X(m)} y={height - 6} text-anchor="middle" class="soc-axis">
            {new Intl.DateTimeFormat(locale(), { month: "short" }).format(new Date(m))}
          </text>
        ))}
        {pts.map((s) => (
          <circle
            key={`${s.post.platform}${s.post.id}`}
            cx={X(s.post.publishedAt)}
            cy={Y(Math.log10(s.post.views as number))}
            r={hover === s ? 7 : 5}
            fill={PLATFORM_COLORS[s.post.platform]}
            fill-opacity={s.mature ? 0.85 : 0.35}
            stroke="var(--bg)"
            stroke-width={1}
            style={{ cursor: onPick ? "pointer" : "default" }}
            onMouseEnter={() => setHover(s)}
            onMouseLeave={() => setHover(null)}
            onClick={() => onPick?.(s)}
          />
        ))}
      </svg>
      {hover && (
        <div class="soc-tip small">
          <strong>{hover.post.title || hover.post.caption.split("\n")[0] || t("(ohne Titel)")}</strong>
          <span>
            {PLATFORM_NAMES[hover.post.platform]} · {fmtDate(hover.post.publishedAt)} · {t("{n} Aufrufe", { n: fmtNum(hover.post.views) })}
          </span>
        </div>
      )}
    </div>
  );
}

/** Colour of a performance index: teal above typical, coral below, strength by the size of the gap. */
export function indexColor(index: number | null): string {
  if (index === null) return "transparent";
  const l = Math.max(-1, Math.min(1, Math.log(index) / Math.log(3)));
  const a = 0.12 + Math.abs(l) * 0.7;
  return `color-mix(in srgb, var(${l >= 0 ? "--good" : "--loss"}) ${Math.round(a * 100)}%, transparent)`;
}

/** Weekday × time of day: how posts published in each slot did (geometric mean index). */
export function TimeHeatmap({ heat }: { heat: { weekday: number; daypart: Daypart; n: number; index: number | null }[] }) {
  return (
    <div class="soc-heat" role="table" aria-label={t("Leistung nach Wochentag und Tageszeit")}>
      <div class="soc-heat-row head" role="row">
        <span />
        {DAYPARTS.map((d) => (
          <span key={d} role="columnheader">
            {DAYPART_LABELS[d].split(" ")[0]}
          </span>
        ))}
      </div>
      {WEEKDAY_SHORT.map((wd, i) => (
        <div class="soc-heat-row" role="row" key={wd}>
          <span role="rowheader">{wd}</span>
          {DAYPARTS.map((d) => {
            const c = heat.find((h) => h.weekday === i && h.daypart === d);
            const thin = !c || c.n < 3;
            return (
              <span
                key={d}
                role="cell"
                class={`soc-heat-cell${thin ? " thin" : ""}`}
                style={{ background: thin ? undefined : indexColor(c?.index ?? null) }}
                title={c?.n ? t("{n} Beiträge, Leistung ×{i}", { n: c.n, i: c.index !== null ? fmtNum(c.index, 2) : "–" }) : t("keine Beiträge")}
              >
                {c?.n ? (c.index !== null && !thin ? `×${fmtNum(c.index, 1)}` : c.n) : ""}
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
}

/** Audience retention: share of viewers still watching across the video. */
export function RetentionCurve({ values, compare, height = 170 }: { values: number[]; compare?: number[] | null; height?: number }) {
  const [ref, W] = useWidth<HTMLDivElement>(420);
  const pad = { l: 36, r: 10, t: 10, b: 22 };
  const top = Math.max(1, ...values, ...(compare ?? [])) * 1.05;
  const X = (i: number, n: number) => pad.l + (i / (n - 1)) * (W - pad.l - pad.r);
  const Y = (v: number) => height - pad.b - (v / top) * (height - pad.t - pad.b);
  const line = (vs: number[]) => vs.map((v, i) => `${i ? "L" : "M"}${X(i, vs.length).toFixed(1)},${Y(v).toFixed(1)}`).join(" ");
  return (
    <div class="soc-chart" ref={ref}>
      <svg width={W} height={height} role="img" aria-label={t("Zuschauerbindung über die Videolänge")}>
        {[0, 0.5, 1].map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={W - pad.r} y1={Y(v)} y2={Y(v)} class="soc-grid" />
            <text x={pad.l - 6} y={Y(v) + 4} text-anchor="end" class="soc-axis">
              {Math.round(v * 100)} %
            </text>
          </g>
        ))}
        {[0, 0.5, 1].map((f) => (
          <text key={f} x={pad.l + f * (W - pad.l - pad.r)} y={height - 5} text-anchor="middle" class="soc-axis">
            {Math.round(f * 100)} %
          </text>
        ))}
        {compare && <path d={line(compare)} fill="none" stroke="var(--text-3)" stroke-width={1.5} stroke-dasharray="4 4" />}
        <path d={`${line(values)} L${X(values.length - 1, values.length)},${Y(0)} L${X(0, values.length)},${Y(0)} Z`} fill="var(--accent-soft)" />
        <path d={line(values)} fill="none" stroke="var(--accent)" stroke-width={2.2} />
      </svg>
    </div>
  );
}

/** Weekly columns stacked by platform: posts published, or the views they collected. */
export function StackedWeeks({ rows, metric, height = 170 }: { rows: WeekRow[]; metric: "posts" | "views"; height?: number }) {
  const [ref, W] = useWidth<HTMLDivElement>(560);
  const totals = rows.map((r) => PLATFORMS.reduce((s, p) => s + r[metric][p], 0));
  const top = Math.max(1, ...totals);
  const pad = { l: 40, b: 22, t: 8 };
  const slot = (W - pad.l) / rows.length;
  const bw = Math.max(6, Math.min(34, slot * 0.62));
  const H = height - pad.b - pad.t;
  return (
    <div class="soc-chart" ref={ref}>
      <svg width={W} height={height} role="img" aria-label={metric === "posts" ? t("Beiträge pro Woche") : t("Aufrufe der Beiträge je Woche")}>
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={pad.l} x2={W} y1={pad.t + H * (1 - f)} y2={pad.t + H * (1 - f)} class="soc-grid" />
            <text x={pad.l - 6} y={pad.t + H * (1 - f) + 4} text-anchor="end" class="soc-axis">
              {fmtCompact(top * f)}
            </text>
          </g>
        ))}
        {rows.map((r, i) => {
          let y = pad.t + H;
          const x = pad.l + i * slot + (slot - bw) / 2;
          return (
            <g key={r.week}>
              <title>{`${fmtDate(Date.parse(r.week))}: ${PLATFORMS.map((p) => `${PLATFORM_NAMES[p]} ${fmtNum(r[metric][p])}`).join(", ")}`}</title>
              {PLATFORMS.map((p) => {
                const h = (r[metric][p] / top) * H;
                y -= h;
                return h > 0 ? <rect key={p} x={x} y={y} width={bw} height={Math.max(1, h - 1)} rx={2} fill={PLATFORM_COLORS[p]} /> : null;
              })}
              {(i % Math.max(1, Math.ceil(rows.length / 6)) === 0 || i === rows.length - 1) && (
                <text x={x + bw / 2} y={height - 6} text-anchor="middle" class="soc-axis">
                  {`${r.week.slice(8, 10)}.${r.week.slice(5, 7)}.`}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/** Views of one post on the days after publishing (from the daily snapshots). */
export function GrowthLine({ points, height = 90 }: { points: { day: string; views: number }[]; height?: number }) {
  const [ref, W] = useWidth<HTMLDivElement>(300);
  if (points.length < 2) return <p class="small muted">{t("Der Verlauf entsteht mit jedem täglichen Abruf.")}</p>;
  const top = Math.max(1, ...points.map((p) => p.views));
  const X = (i: number) => 4 + (i / (points.length - 1)) * (W - 8);
  const Y = (v: number) => height - 4 - (v / top) * (height - 8);
  return (
    <div class="soc-chart" ref={ref}>
      <svg width={W} height={height} role="img" aria-label={t("Aufrufe nach Veröffentlichung")}>
        <path d={points.map((p, i) => `${i ? "L" : "M"}${X(i)},${Y(p.views)}`).join(" ")} fill="none" stroke="var(--accent)" stroke-width={2} />
      </svg>
    </div>
  );
}
