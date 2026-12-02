// Sample data for the social media dashboard: shows what the dashboard does
// before any platform is connected. Deterministic (seeded), clearly flagged as
// demo, never mixed with real numbers. It has patterns built in (short clips,
// questions in the first line and evening posts do better) so every chart and
// finding has something to show.
import { isoDay } from "./overview";
import type { Platform, PostKind, SocialData, SocialDay, SocialPost, SocialPostDay } from "./types";

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let x = s;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

const HOOKS = [
  "Why 1. e4 players hate this trap?",
  "The Fried Liver in 30 seconds",
  "Never play this move in the Sicilian",
  "Can you find mate in 2?",
  "3 opening mistakes every beginner makes",
  "This gambit wins in 8 moves",
  "Stop losing to the London System",
  "How to beat 1. d4 as Black?",
  "The queen trap nobody sees",
  "Rate my brilliant move",
  "Endgame trick that saves half points",
  "Is this the best chess opening?",
  "Caro-Kann: the only line you need",
  "My worst blunder this week",
  "Knight fork masterclass",
  "Why do grandmasters play h4?",
  "5 checkmate patterns to know",
  "The Stafford Gambit explained",
  "Can you spot the blunder?",
  "Scholar's mate defence in 20 seconds",
];
const TAGS = ["#chess", "#chesstok", "#schach", "#chesspuzzle", "#chessopening", "#shorts", "#grandmaster", "#chesstips"];

export function demoData(now = Date.now()): SocialData {
  const r = rng(20261202);
  const posts: SocialPost[] = [];
  const postDays: SocialPostDay[] = [];
  const DAY = 86_400_000;
  const base: Record<Platform, number> = { youtube: 1800, instagram: 2400, tiktok: 5200 };

  const make = (platform: Platform, kind: PostKind, i: number, hook: string, publishedAt: number) => {
    const duration = kind === "image" || kind === "carousel" ? null : kind === "video" ? 300 + Math.floor(r() * 900) : 9 + Math.floor(r() * 70);
    const { hour } = { hour: new Date(publishedAt).getUTCHours() + 1 };
    let mult = Math.exp((r() - 0.5) * 1.4);
    if (hook.includes("?")) mult *= 1.7;
    if (duration !== null && duration <= 30) mult *= 1.6;
    if (duration !== null && duration > 60 && kind !== "video") mult *= 0.6;
    if (hour >= 18 && hour < 22) mult *= 1.5;
    if (hour < 11) mult *= 0.7;
    if (kind === "video") mult *= 0.45;
    if (kind === "image") mult *= 0.35;
    if (kind === "carousel") mult *= 0.8;
    const ageDays = (now - publishedAt) / DAY;
    const grown = Math.min(1, 0.35 + ageDays / 6);
    const views = Math.round(base[platform] * mult * grown);
    const stayed = Math.min(95, 38 + 22 * Math.log(mult + 1) + r() * 10);
    const completion = duration ? Math.min(140, (kind === "video" ? 32 : 55) + 20 * Math.log(mult + 1) - (duration > 40 && kind !== "video" ? 15 : 0) + r() * 8) : null;
    const likes = Math.round(views * (0.035 + r() * 0.03) * Math.sqrt(mult));
    const tags = TAGS.filter(() => r() < 0.35);
    const post: SocialPost = {
      platform,
      id: `${platform}-${i}`,
      publishedAt,
      title: platform === "instagram" ? "" : hook,
      caption: platform === "instagram" ? `${hook}\n\n${tags.join(" ")}` : tags.join(" "),
      kind,
      durationS: platform === "instagram" ? null : duration,
      permalink: null,
      thumbUrl: null,
      views,
      likes,
      comments: Math.round(likes * (0.04 + r() * 0.05)),
      shares: Math.round(views * (0.002 + r() * 0.006) * mult),
      saves: platform === "instagram" ? Math.round(views * (0.004 + r() * 0.01)) : null,
      reach: platform === "instagram" ? Math.round(views * 0.72) : null,
      avgWatchS: duration !== null && completion !== null ? Math.round((duration * completion) / 100) : kind === "reel" ? Math.round(6 + r() * 14) : null,
      avgViewPct: platform === "youtube" && completion !== null ? Math.round(completion) : null,
      engagedViews: platform === "youtube" && kind === "short" ? Math.round((views * stayed) / 100) : null,
      skipRate: platform === "instagram" && kind === "reel" ? Math.round(100 - stayed) : null,
      followersGained: platform === "youtube" ? Math.round(views * 0.004 * mult) : null,
      retention:
        platform === "youtube" && duration
          ? Array.from({ length: 21 }, (_, k) => {
              const x = k / 20;
              const hold = stayed / 100;
              return Math.max(0.05, k === 0 ? 1 : hold * Math.exp(-x * (kind === "video" ? 1.6 : 0.9)) + (kind === "short" && k === 20 ? 0.1 : 0));
            })
          : null,
      updatedAt: now,
    };
    posts.push(post);
    for (let d = 0; d <= Math.min(14, Math.floor(ageDays)); d++)
      postDays.push({ platform, id: post.id, day: isoDay(publishedAt + d * DAY), views: Math.round(views * Math.min(1, 0.35 + d / 6)) });
    return post;
  };

  const slot = () => {
    // Evening posts are more common, as they usually are.
    const hours = [8, 12, 16, 19, 19, 20, 21, 23];
    return hours[Math.floor(r() * hours.length)];
  };
  const at = (daysAgo: number) => {
    const d = new Date(now - daysAgo * DAY);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), slot() - 1, Math.floor(r() * 60));
  };

  let n = 0;
  for (let i = 0; i < 48; i++) {
    const daysAgo = Math.floor(i * 2.4 + r() * 2);
    const hook = HOOKS[Math.floor(r() * HOOKS.length)];
    const when = at(daysAgo);
    make("tiktok", "clip", n++, hook, when);
    // About half of the clips also go to Shorts and Reels, a few hours later.
    if (r() < 0.55) make("youtube", "short", n++, hook, when + 3 * 3_600_000);
    if (r() < 0.5) make("instagram", "reel", n++, hook, when + 5 * 3_600_000);
  }
  for (let i = 0; i < 14; i++) make("youtube", "video", n++, HOOKS[Math.floor(r() * HOOKS.length)].replace("in 30 seconds", "explained"), at(3 + i * 8));
  for (let i = 0; i < 12; i++) make("instagram", r() < 0.6 ? "carousel" : "image", n++, HOOKS[Math.floor(r() * HOOKS.length)], at(2 + i * 9));

  const days: SocialDay[] = [];
  const followers: Record<Platform, number> = { youtube: 2140, instagram: 3380, tiktok: 8920 };
  for (const platform of ["youtube", "instagram", "tiktok"] as Platform[]) {
    let level = followers[platform];
    for (let d = 0; d < 90; d++) {
      const day = isoDay(now - d * DAY);
      const gained = Math.round((platform === "tiktok" ? 40 : 14) * (0.5 + r()));
      const lost = Math.round(gained * (0.15 + r() * 0.2));
      days.push({
        platform,
        day,
        followers: platform === "tiktok" && d % 7 !== 0 ? null : level,
        views: platform === "youtube" ? Math.round(1600 + r() * 2400 + (90 - d) * 18) : null,
        watchMinutes: platform === "youtube" ? Math.round(900 + r() * 1200) : null,
        followersGained: platform === "tiktok" ? null : gained,
        followersLost: platform === "youtube" ? lost : null,
        reach: platform === "instagram" ? Math.round(2000 + r() * 3000 + (90 - d) * 25) : null,
      });
      level -= gained - lost;
    }
  }

  const account = (platform: Platform, handle: string, extra: object = {}) => ({
    platform,
    configured: true,
    connected: true,
    handle,
    name: "EndGameKing",
    avatarUrl: null,
    followers: followers[platform],
    following: platform === "youtube" ? null : 120,
    postsCount: posts.filter((p) => p.platform === platform).length,
    totalViews: posts.filter((p) => p.platform === platform).reduce((s, p) => s + (p.views ?? 0), 0),
    totalLikes: platform === "tiktok" ? posts.filter((p) => p.platform === platform).reduce((s, p) => s + (p.likes ?? 0), 0) : null,
    connectedAt: now - 30 * DAY,
    syncedAt: now - 2 * 3_600_000,
    syncError: null,
    ...extra,
  });

  return {
    demo: true,
    posts,
    postDays,
    days,
    accounts: [
      account("youtube", "@endgameking", {
        sources: [
          { key: "SHORTS", views: 61 },
          { key: "YT_SEARCH", views: 14 },
          { key: "SUBSCRIBER", views: 9 },
          { key: "RELATED_VIDEO", views: 8 },
          { key: "EXT_URL", views: 4 },
          { key: "OTHER", views: 4 },
        ],
      }),
      account("instagram", "endgameking", { onlineHours: Array.from({ length: 24 }, (_, h) => Math.round(300 + 900 * Math.exp(-((h - 20) ** 2) / 18) + 200 * Math.exp(-((h - 12) ** 2) / 6))) }),
      account("tiktok", "endgameking"),
    ],
  };
}
