// Per-post numbers that can be compared across posts and platforms.
//
// Raw views are not comparable: a YouTube video and an Instagram picture live
// in different worlds, and the account grows over time. Every post is
// therefore measured against the typical post of the same platform and the
// same form (short video, long video, picture): the performance index is its
// views divided by the median views of that group. 1.0 = typical, 2.0 = twice
// as many views. Posts younger than three days are still collecting views and
// are left out of every comparison.
import type { Platform, PostKind, SocialPost } from "./types";

/** Hours after publishing before a post counts as settled. */
export const MATURE_HOURS = 72;
/** Settled posts a group needs before its own median is used as the baseline. */
const MIN_BASELINE = 3;

export type Family = "shortform" | "longform" | "static";

export function familyOf(kind: PostKind): Family {
  return kind === "video" ? "longform" : kind === "image" || kind === "carousel" ? "static" : "shortform";
}

export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export const ageHours = (p: SocialPost, now: number): number => (now - p.publishedAt) / 3_600_000;

const ratio = (a: number | null, b: number | null): number | null => (a !== null && b !== null && b > 0 ? a / b : null);

/** Likes, comments, shares and saves per view, in percent. */
export function engagementPct(p: SocialPost): number | null {
  if (!p.views || p.likes === null) return null;
  return ((p.likes + (p.comments ?? 0) + (p.shares ?? 0) + (p.saves ?? 0)) / p.views) * 100;
}

/** Share of the retention curve at a given second (linear between its 5 % steps). */
export function retentionAt(p: SocialPost, seconds: number): number | null {
  const r = p.retention;
  if (!r || r.length < 2 || !p.durationS) return null;
  const x = Math.min(1, Math.max(0, seconds / p.durationS)) * (r.length - 1);
  const i = Math.min(r.length - 2, Math.floor(x));
  return r[i] + (r[i + 1] - r[i]) * (x - i);
}

/**
 * Share of viewers who stayed past the first seconds, in percent: the opposite
 * of swiping away. Each platform reports it differently, so the source is part
 * of the answer: YouTube Shorts "engaged views" against all views, the
 * Instagram Reels skip rate, or YouTube's retention curve at 3 seconds.
 */
export function stayedPct(p: SocialPost): { pct: number; source: "engaged" | "skip" | "curve" } | null {
  if (p.engagedViews !== null && p.views) return { pct: Math.min(100, (p.engagedViews / p.views) * 100), source: "engaged" };
  if (p.skipRate !== null) return { pct: 100 - p.skipRate, source: "skip" };
  const at3 = retentionAt(p, 3);
  return at3 !== null ? { pct: Math.min(100, at3 * 100), source: "curve" } : null;
}

export interface PostStats {
  post: SocialPost;
  family: Family;
  mature: boolean;
  /** views ÷ typical views of the same platform and form; null while young or without views */
  index: number | null;
  /** the typical views it is measured against */
  baseline: number | null;
  engagement: number | null;
  /** shares and saves per 1000 views */
  sharesPerK: number | null;
  savesPerK: number | null;
  commentsPerK: number | null;
  stayed: number | null;
  /** average share watched, percent */
  completion: number | null;
}

const groupKey = (platform: Platform, family: Family) => `${platform}/${family}`;

/** Typical views per platform and form, from settled posts only. */
export function baselines(posts: SocialPost[], now: number): Map<string, number> {
  const groups = new Map<string, number[]>();
  const perPlatform = new Map<string, number[]>();
  for (const p of posts) {
    if (p.views === null || ageHours(p, now) < MATURE_HOURS) continue;
    const k = groupKey(p.platform, familyOf(p.kind));
    groups.set(k, [...(groups.get(k) ?? []), p.views]);
    perPlatform.set(p.platform, [...(perPlatform.get(p.platform) ?? []), p.views]);
  }
  const out = new Map<string, number>();
  for (const p of posts) {
    const k = groupKey(p.platform, familyOf(p.kind));
    if (out.has(k)) continue;
    const own = groups.get(k) ?? [];
    // A form with too few settled posts is measured against the whole platform.
    const m = median(own.length >= MIN_BASELINE ? own : (perPlatform.get(p.platform) ?? []));
    if (m !== null) out.set(k, Math.max(1, m));
  }
  return out;
}

export function postStats(posts: SocialPost[], now: number): PostStats[] {
  const base = baselines(posts, now);
  return posts.map((post) => {
    const family = familyOf(post.kind);
    const mature = ageHours(post, now) >= MATURE_HOURS;
    const baseline = base.get(groupKey(post.platform, family)) ?? null;
    const perK = (v: number | null) => (v !== null && post.views ? (v / post.views) * 1000 : null);
    return {
      post,
      family,
      mature,
      index: mature && post.views !== null ? ratio(Math.max(post.views, 1), baseline) : null,
      baseline,
      engagement: engagementPct(post),
      sharesPerK: perK(post.shares),
      savesPerK: perK(post.saves),
      commentsPerK: perK(post.comments),
      stayed: stayedPct(post)?.pct ?? null,
      completion: post.avgViewPct ?? (post.avgWatchS !== null && post.durationS ? Math.min(100, (post.avgWatchS / post.durationS) * 100) : null),
    };
  });
}

/** Berlin weekday (0 = Monday) and hour of a moment. */
export function berlinTime(ms: number): { weekday: number; hour: number } {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Berlin", weekday: "short", hour: "2-digit", hourCycle: "h23" }).formatToParts(new Date(ms));
  const wd = parts.find((x) => x.type === "weekday")?.value ?? "Mon";
  const hour = Number(parts.find((x) => x.type === "hour")?.value ?? 0) % 24;
  return { weekday: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(wd), hour };
}

export type Daypart = "morning" | "noon" | "afternoon" | "evening" | "night";
export const DAYPARTS: Daypart[] = ["morning", "noon", "afternoon", "evening", "night"];

export function daypartOf(hour: number): Daypart {
  return hour >= 6 && hour < 11 ? "morning" : hour >= 11 && hour < 15 ? "noon" : hour >= 15 && hour < 18 ? "afternoon" : hour >= 18 && hour < 22 ? "evening" : "night";
}

export type LengthBucket = "s15" | "s30" | "s60" | "s180" | "m10" | "long";
export const LENGTH_BUCKETS: LengthBucket[] = ["s15", "s30", "s60", "s180", "m10", "long"];

export function lengthBucket(seconds: number): LengthBucket {
  return seconds <= 15 ? "s15" : seconds <= 30 ? "s30" : seconds <= 60 ? "s60" : seconds <= 180 ? "s180" : seconds <= 600 ? "m10" : "long";
}

/** The text a viewer sees first: the title, or the first line of the caption. */
export function hookText(p: SocialPost): string {
  const t = p.title.trim() || p.caption.trim().split("\n")[0] || "";
  return t.replace(/#[\p{L}\p{N}_]+/gu, "").trim();
}

export function hashtags(p: SocialPost): string[] {
  const all = `${p.title} ${p.caption}`.toLowerCase().match(/#[\p{L}\p{N}_]+/gu) ?? [];
  return [...new Set(all)];
}

/** Features of the first line that may decide whether people stop scrolling. */
export type HookFeature = "question" | "number" | "you" | "short" | "caps" | "emoji" | "warning" | "manyTags";
export const HOOK_FEATURES: HookFeature[] = ["question", "number", "you", "short", "caps", "emoji", "warning", "manyTags"];

export function hookFeatures(p: SocialPost): Set<HookFeature> {
  const text = hookText(p);
  const out = new Set<HookFeature>();
  if (!text) return out;
  if (text.includes("?")) out.add("question");
  if (/\d/.test(text)) out.add("number");
  if (/\b(du|dich|dir|dein\w*|you|your)\b/i.test(text)) out.add("you");
  if (text.length <= 40) out.add("short");
  if (/\b[A-ZÄÖÜ]{3,}\b/.test(text)) out.add("caps");
  if (/\p{Extended_Pictographic}/u.test(text)) out.add("emoji");
  if (/(nie\b|niemals|fehler|falle|never|mistake|trap|stop\b|don'?t|verboten)/i.test(text)) out.add("warning");
  if (hashtags(p).length >= 5) out.add("manyTags");
  return out;
}
