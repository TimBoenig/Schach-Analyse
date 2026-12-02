// Social media analysis: posts are compared fairly (same platform and form,
// settled posts only), and a pattern only becomes advice with enough posts and
// a gap beyond chance.
import { describe, expect, it } from "vitest";

import { demoData } from "../../src/domain/social/demo";
import { analyse, crossPosts, MIN_POSTS, postReasons } from "../../src/domain/social/insights";
import { MATURE_HOURS, postStats, retentionAt, stayedPct } from "../../src/domain/social/metrics";
import { followerChange, followerSeries, weekly } from "../../src/domain/social/overview";
import type { SocialDay, SocialPost } from "../../src/domain/social/types";

const NOW = Date.UTC(2026, 11, 2, 12);
const H = 3_600_000;

function post(over: Partial<SocialPost>): SocialPost {
  return {
    platform: "tiktok",
    id: Math.random().toString(36).slice(2),
    publishedAt: NOW - 10 * 24 * H,
    title: "A chess clip",
    caption: "",
    kind: "clip",
    durationS: 20,
    permalink: null,
    thumbUrl: null,
    views: 1000,
    likes: 50,
    comments: 5,
    shares: 2,
    saves: null,
    reach: null,
    avgWatchS: null,
    avgViewPct: null,
    engagedViews: null,
    skipRate: null,
    followersGained: null,
    retention: null,
    updatedAt: NOW,
    ...over,
  };
}

describe("per-post numbers", () => {
  it("measures each post against the typical post of its own platform and form, and leaves young posts out", () => {
    const posts = [
      post({ views: 1000 }),
      post({ views: 2000 }),
      post({ views: 4000 }),
      // A long YouTube video with fewer views is typical for its own form.
      post({ platform: "youtube", kind: "video", durationS: 600, views: 100 }),
      post({ platform: "youtube", kind: "video", durationS: 600, views: 100 }),
      post({ platform: "youtube", kind: "video", durationS: 600, views: 100 }),
      post({ views: 99_999, publishedAt: NOW - (MATURE_HOURS - 1) * H }),
    ];
    const s = postStats(posts, NOW);
    expect(s[1].index).toBeCloseTo(1);
    expect(s[2].index).toBeCloseTo(2);
    expect(s[3].index).toBeCloseTo(1);
    expect(s[6].index).toBeNull();
    expect(s[6].mature).toBe(false);
  });

  it("reads 'stayed past the opening' from whichever source the platform offers", () => {
    expect(stayedPct(post({ views: 1000, engagedViews: 700 }))).toEqual({ pct: 70, source: "engaged" });
    expect(stayedPct(post({ skipRate: 35 }))).toEqual({ pct: 65, source: "skip" });
    const curve = post({ durationS: 20, retention: Array.from({ length: 21 }, (_, i) => 1 - i * 0.04) });
    // 3 s of 20 s = the 15 % point, the 4th of 21 values.
    expect(retentionAt(curve, 3)).toBeCloseTo(0.88);
    expect(stayedPct(curve)?.source).toBe("curve");
    expect(stayedPct(post({}))).toBeNull();
  });

  it("explains a post with the numbers that stand out against its platform", () => {
    const peers = Array.from({ length: 6 }, () => post({ shares: 2, views: 1000 }));
    const star = post({ shares: 40, views: 1000 });
    const all = postStats([...peers, star], NOW);
    const reasons = postReasons(all[all.length - 1], all);
    expect(reasons[0]).toEqual({ tone: "good", text: expect.stringContaining("40") });
  });
});

describe("findings", () => {
  it("finds the patterns built into the sample data, as proven advice", () => {
    const ins = analyse(demoData(NOW), NOW);
    const ids = ins.findings.filter((f) => f.strength === "sure").map((f) => f.id);
    expect(ids).toContain("hook:question");
    expect(ids.some((id) => id.startsWith("length:"))).toBe(true);
    for (const f of ins.findings.filter((x) => x.strength === "sure" && x.n)) expect(Math.min(...(f.n as [number, number]))).toBeGreaterThanOrEqual(MIN_POSTS);
    expect(ins.top).toHaveLength(5);
    expect(ins.top[0].index as number).toBeGreaterThanOrEqual(ins.top[4].index as number);
  });

  it("never turns a handful of posts into advice, however big the gap", () => {
    const posts = [
      post({ title: "Can you find mate?", views: 50_000 }),
      post({ title: "Why does this work?", views: 40_000 }),
      post({ title: "Is this the best move?", views: 60_000 }),
      ...Array.from({ length: 4 }, () => post({ title: "Plain chess clip", views: 500 })),
    ];
    const ins = analyse({ accounts: [], posts, days: [], postDays: [] }, NOW);
    expect(ins.findings.filter((f) => f.strength === "sure")).toEqual([]);
    expect(ins.findings.find((f) => f.id === "hook:question")?.strength).toBe("trend");
    expect(ins.findings.every((f) => !f.advice)).toBe(true);
  });

  it("matches the same video across platforms by title start and date", () => {
    const a = post({ platform: "tiktok", title: "Never play this move in the Sicilian", views: 9000 });
    const b = post({ platform: "youtube", kind: "short", title: "Never play this move in the Sicilian #shorts", views: 3000, publishedAt: a.publishedAt + 5 * H });
    const c = post({ platform: "instagram", kind: "reel", title: "", caption: "Never play this move in the Sicilian\n#chess", views: 4000, publishedAt: a.publishedAt + 40 * 24 * H });
    const cross = crossPosts(postStats([a, b, c], NOW));
    expect(cross).toHaveLength(1);
    expect(cross[0].posts.map((s) => s.post.platform)).toEqual(["tiktok", "youtube"]);
  });
});

describe("account numbers", () => {
  it("rebuilds the follower curve from daily gains and losses, anchored at the latest count", () => {
    const days: SocialDay[] = [
      { platform: "youtube", day: "2026-11-29", followers: null, views: 1, watchMinutes: 1, followersGained: 10, followersLost: 2, reach: null },
      { platform: "youtube", day: "2026-11-30", followers: null, views: 1, watchMinutes: 1, followersGained: 5, followersLost: 0, reach: null },
      { platform: "youtube", day: "2026-12-01", followers: 1000, views: 1, watchMinutes: 1, followersGained: 20, followersLost: 5, reach: null },
    ];
    const s = followerSeries(days, "youtube", 1000);
    expect(s).toEqual([
      { day: "2026-11-29", followers: 980 },
      { day: "2026-11-30", followers: 985 },
      { day: "2026-12-01", followers: 1000 },
    ]);
    expect(followerChange(s, 2, Date.UTC(2026, 11, 1, 12))).toBe(20);
    expect(followerChange(s, 30, Date.UTC(2026, 11, 1, 12))).toBeNull();
  });

  it("counts posts and their views per publishing week", () => {
    const rows = weekly({ accounts: [], posts: [post({ publishedAt: NOW - H, views: 300 }), post({ platform: "youtube", publishedAt: NOW - 2 * H, views: 50 })], days: [], postDays: [] }, 4, NOW);
    expect(rows).toHaveLength(4);
    expect(rows[3].posts).toEqual({ youtube: 1, instagram: 0, tiktok: 1 });
    expect(rows[3].views.tiktok).toBe(300);
  });
});
