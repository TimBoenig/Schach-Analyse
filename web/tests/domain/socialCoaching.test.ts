// Deeper social analysis: platform comparison, development, feedback on own
// posts and the AI export. Every statement keeps the evidence rules: too few
// posts never turn into advice.
import { describe, expect, it } from "vitest";

import { bestDna, development, personalFeedback, platformCompare } from "../../src/domain/social/coaching";
import { demoData } from "../../src/domain/social/demo";
import { analyse, MIN_POSTS } from "../../src/domain/social/insights";
import { buildSocialExport, buildSocialExportJson, postNumbers } from "../../src/domain/social/socialExport";
import type { SocialData, SocialPost } from "../../src/domain/social/types";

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

const wrap = (posts: SocialPost[]): SocialData => ({ accounts: [], posts, days: [], postDays: [] });

describe("platform comparison and development", () => {
  const data = demoData(NOW);
  const ins = analyse(data, NOW);

  it("measures every platform on settled posts only and flags thin groups", () => {
    const rows = platformCompare(data, ins, NOW);
    expect(rows.map((r) => r.platform).sort()).toEqual(["instagram", "tiktok", "youtube"]);
    for (const r of rows) {
      expect(r.settled).toBeLessThanOrEqual(r.posts);
      expect(r.medianViews).toBeGreaterThan(0);
    }
    expect(rows.find((r) => r.platform === "tiktok")?.followersPerK).toBeNull();
  });

  it("builds six windows and only reports a trend with enough posts on both sides", () => {
    const dev = development(ins, NOW);
    expect(dev.windows).toHaveLength(6);
    const thin = development(analyse(wrap([post({}), post({}), post({})]), NOW), NOW);
    expect(thin.verdicts).toEqual([]);
    // 8 weak posts 100–180 days ago, 8 strong ones in the last 90 days.
    const weak = Array.from({ length: 8 }, (_, i) => post({ publishedAt: NOW - (100 + i * 8) * 24 * H, views: 300 }));
    const strong = Array.from({ length: 8 }, (_, i) => post({ publishedAt: NOW - (5 + i * 9) * 24 * H, views: 3000 }));
    const rising = development(analyse(wrap([...weak, ...strong]), NOW), NOW).verdicts.find((v) => v.scope === "all");
    expect(rising?.sure).toBe(true);
    expect(rising?.factor).toBeGreaterThan(2);
  });

  it("describes the best posts only from 12 settled posts", () => {
    expect(bestDna(analyse(wrap(Array.from({ length: 8 }, () => post({}))), NOW))).toBeNull();
    expect(bestDna(ins)?.topN).toBeGreaterThanOrEqual(3);
  });
});

describe("feedback on own posts", () => {
  it("names the real posts, never gives advice without proven patterns, and says what is missing", () => {
    const few = analyse(wrap(Array.from({ length: 5 }, (_, i) => post({ title: `Clip ${i}`, publishedAt: NOW - (5 + i) * 24 * H }))), NOW);
    const items = personalFeedback(wrap(few.stats.map((s) => s.post)), few, NOW);
    expect(items.find((i) => i.id === "data")).toBeTruthy();
    expect(items.find((i) => i.id === "recipe")).toBeUndefined();
  });

  it("calls a fresh post too young instead of judging it", () => {
    const posts = [post({ title: "Brand new trap", publishedAt: NOW - 20 * H }), ...Array.from({ length: 6 }, (_, i) => post({ publishedAt: NOW - (5 + i) * 24 * H }))];
    const d = wrap(posts);
    const item = personalFeedback(d, analyse(d, NOW), NOW).find((i) => i.id === "newest:young");
    expect(item?.text).toContain("Brand new trap");
  });

  it("warns when a platform went quiet compared with the usual rhythm", () => {
    // Every 3 days, the last one 20 days ago.
    const posts = Array.from({ length: 8 }, (_, i) => post({ publishedAt: NOW - (20 + i * 3) * 24 * H }));
    const d = wrap(posts);
    expect(personalFeedback(d, analyse(d, NOW), NOW).some((i) => i.id === "rhythm:tiktok")).toBe(true);
  });

  it("builds a recipe and cites posts from the sample data", () => {
    const d = demoData(NOW);
    const ins = analyse(d, NOW);
    const items = personalFeedback(d, ins, NOW);
    expect(items.find((i) => i.id === "best")?.posts?.length).toBe(1);
    expect(ins.settled).toBeGreaterThan(MIN_POSTS * 2);
    expect(items.find((i) => i.id === "recipe")?.text.length).toBeGreaterThan(20);
  });
});

describe("social export", () => {
  const d = demoData(NOW);
  const ins = analyse(d, NOW);

  it("numbers posts newest first and keeps the sections in order", () => {
    const nums = postNumbers(ins.stats);
    const newest = [...ins.stats].sort((a, b) => b.post.publishedAt - a.post.publishedAt)[0];
    expect(nums.get(newest)).toBe("V001");
    const md = buildSocialExport(d, ins, "full", NOW);
    const heads = [...md.matchAll(/^## (\d+)\./gm)].map((m) => Number(m[1]));
    expect(heads).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(md).toContain("V001");
    expect(md).toContain("Beitragsnummer");
  });

  it("compact is shorter than full and the JSON carries the same posts without tokens", () => {
    expect(buildSocialExport(d, ins, "compact", NOW).length).toBeLessThan(buildSocialExport(d, ins, "full", NOW).length);
    const json = JSON.parse(buildSocialExportJson(d, ins, "full", NOW));
    expect(json.posts.length).toBe(d.posts.length);
    expect(json.posts[0].nr).toBe("V001");
    expect(JSON.stringify(json)).not.toMatch(/token|secret/i);
    expect(json.evidence.minPostsForProof).toBe(MIN_POSTS);
  });
});
