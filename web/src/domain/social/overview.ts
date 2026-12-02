// Account-level numbers for the overview: follower curves, growth, weekly
// output and reach, and what each platform's API exposes at all.
import { t } from "../../i18n";
import { ageHours } from "./metrics";
import { PLATFORMS, type MetricSupport, type Platform, type SocialData, type SocialDay } from "./types";

const DAY_MS = 86_400_000;
export const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/**
 * Followers per day. Days with a stored snapshot use it; where the platform
 * reports daily gains and losses (YouTube), the curve is filled backwards from
 * the newest known count, so the history starts long before the first sync.
 */
export function followerSeries(days: SocialDay[], platform: Platform, current: number | null): { day: string; followers: number }[] {
  const mine = days.filter((d) => d.platform === platform).sort((a, b) => a.day.localeCompare(b.day));
  const net = mine.filter((d) => d.followersGained !== null && d.followersLost !== null);
  const out = new Map<string, number>();
  for (const d of mine) if (d.followers !== null) out.set(d.day, d.followers);
  if (net.length >= 2) {
    // Anchor: the newest snapshot, else the account's current count at the newest day.
    const lastSnap = [...mine].reverse().find((d) => d.followers !== null);
    let anchorDay = lastSnap?.day ?? net[net.length - 1].day;
    let level = lastSnap?.followers ?? current;
    if (level !== null) {
      for (let i = net.length - 1; i >= 0; i--) {
        const d = net[i];
        if (d.day > anchorDay) continue;
        if (!out.has(d.day)) out.set(d.day, level);
        level -= (d.followersGained as number) - (d.followersLost as number);
        anchorDay = d.day;
      }
    }
  }
  return [...out].sort((a, b) => a[0].localeCompare(b[0])).map(([day, followers]) => ({ day, followers: Math.max(0, followers) }));
}

/** Follower change over the last `n` days, or null when the curve does not reach back that far. */
export function followerChange(series: { day: string; followers: number }[], n: number, now = Date.now()): number | null {
  if (series.length < 2) return null;
  const from = isoDay(now - n * DAY_MS);
  const before = [...series].reverse().find((p) => p.day <= from);
  return before ? series[series.length - 1].followers - before.followers : null;
}

/** Monday of the week of a moment (UTC days), as YYYY-MM-DD. */
export function weekOf(ms: number): string {
  const d = new Date(ms);
  const wd = (d.getUTCDay() + 6) % 7;
  return isoDay(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - wd));
}

export interface WeekRow {
  week: string;
  posts: Record<Platform, number>;
  /** views of the posts published in that week (to date) */
  views: Record<Platform, number>;
}

/** Posts and the views they collected, per publishing week, for the last `weeks` weeks. */
export function weekly(data: SocialData, weeks = 12, now = Date.now()): WeekRow[] {
  const zero = (): Record<Platform, number> => ({ youtube: 0, instagram: 0, tiktok: 0 });
  const rows = new Map<string, WeekRow>();
  for (let i = weeks - 1; i >= 0; i--) {
    const w = weekOf(now - i * 7 * DAY_MS);
    rows.set(w, { week: w, posts: zero(), views: zero() });
  }
  for (const p of data.posts) {
    const row = rows.get(weekOf(p.publishedAt));
    if (!row) continue;
    row.posts[p.platform]++;
    row.views[p.platform] += p.views ?? 0;
  }
  return [...rows.values()];
}

export interface PlatformSummary {
  platform: Platform;
  followers: number | null;
  change7: number | null;
  change30: number | null;
  posts30: number;
  views30: number;
  medianViews: number | null;
  daysSinceLast: number | null;
  series: { day: string; followers: number }[];
}

export function summaries(data: SocialData, now = Date.now()): PlatformSummary[] {
  return PLATFORMS.map((platform) => {
    const acc = data.accounts.find((a) => a.platform === platform);
    const series = followerSeries(data.days, platform, acc?.followers ?? null);
    const posts = data.posts.filter((p) => p.platform === platform);
    const recent = posts.filter((p) => ageHours(p, now) <= 30 * 24);
    const views = posts.map((p) => p.views).filter((v): v is number => v !== null).sort((a, b) => a - b);
    const last = Math.max(...posts.map((p) => p.publishedAt), -Infinity);
    return {
      platform,
      followers: acc?.followers ?? series[series.length - 1]?.followers ?? null,
      change7: followerChange(series, 7, now),
      change30: followerChange(series, 30, now),
      posts30: recent.length,
      views30: recent.reduce((s, p) => s + (p.views ?? 0), 0),
      medianViews: views.length ? views[views.length >> 1] : null,
      daysSinceLast: Number.isFinite(last) ? Math.floor((now - last) / DAY_MS) : null,
      series,
    };
  });
}

/** Daily reach the platform reports for the account (YouTube views, Instagram reach). */
export function dailyReach(days: SocialDay[], platform: Platform, last = 90, now = Date.now()): { day: string; value: number }[] {
  const from = isoDay(now - last * DAY_MS);
  return days
    .filter((d) => d.platform === platform && d.day >= from && (d.views ?? d.reach) !== null)
    .sort((a, b) => a.day.localeCompare(b.day))
    .map((d) => ({ day: d.day, value: (d.views ?? d.reach) as number }));
}

/** What the official APIs expose; the dashboard shows this table so a missing value never looks like a bug. */
export const METRIC_SUPPORT: MetricSupport[] = [
  { key: "followers", label: t("Follower / Abonnenten"), support: { youtube: "yes", instagram: "yes", tiktok: "yes" } },
  {
    key: "followerHistory",
    label: t("Follower-Verlauf"),
    support: { youtube: "yes", instagram: "partly", tiktok: "partly" },
    note: { instagram: t("neue Follower je Tag, letzte 30 Tage, ab 100 Followern"), tiktok: t("nur ab der Verbindung, ein Wert pro Abruf") },
  },
  { key: "views", label: t("Aufrufe je Beitrag"), support: { youtube: "yes", instagram: "yes", tiktok: "yes" } },
  { key: "likes", label: t("Likes und Kommentare"), support: { youtube: "yes", instagram: "yes", tiktok: "yes" } },
  { key: "shares", label: t("Geteilt"), support: { youtube: "yes", instagram: "yes", tiktok: "yes" } },
  { key: "saves", label: t("Gespeichert"), support: { youtube: "no", instagram: "yes", tiktok: "no" } },
  { key: "reach", label: t("Reichweite (erreichte Konten)"), support: { youtube: "no", instagram: "yes", tiktok: "no" } },
  {
    key: "watch",
    label: t("Wiedergabezeit, Ø angesehen"),
    support: { youtube: "yes", instagram: "partly", tiktok: "no" },
    note: { instagram: t("nur Reels, Ø Sekunden ohne Videolänge"), tiktok: t("nur über die Business API für Business-Konten") },
  },
  {
    key: "retention",
    label: t("Zuschauerbindung (Kurve)"),
    support: { youtube: "yes", instagram: "no", tiktok: "no" },
    note: { youtube: t("für die neuesten Videos"), tiktok: t("nur in TikTok Studio, nicht in der API") },
  },
  {
    key: "swipe",
    label: t("Weggewischt / übersprungen"),
    support: { youtube: "partly", instagram: "partly", tiktok: "no" },
    note: { youtube: t("aus „engagierten Aufrufen“ der Shorts, falls Google sie liefert"), instagram: t("Reels-Überspringrate, falls Meta sie liefert"), tiktok: t("nur in TikTok Studio, nicht in der API") },
  },
  { key: "length", label: t("Videolänge"), support: { youtube: "yes", instagram: "no", tiktok: "yes" } },
  { key: "followersGained", label: t("Neue Follower je Beitrag"), support: { youtube: "yes", instagram: "partly", tiktok: "no" }, note: { instagram: t("nur Bilder und Karussells") } },
  { key: "sources", label: t("Herkunft der Aufrufe"), support: { youtube: "yes", instagram: "no", tiktok: "no" }, note: { youtube: t("letzte 28 Tage") } },
];
