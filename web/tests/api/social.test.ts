// Social media endpoints: tokens are sealed before they reach the database,
// the OAuth state cannot be forged or reused late, every action needs the
// admin token, and a sync stores what the platform answered.
import { afterEach, describe, expect, it, vi } from "vitest";

import { issueToken } from "../../api/_admin";
import { analyticsRows, authorizeUrl, isoDuration, makeState, readState, resampleRetention, saveConnection, seal, STATE_TTL_MS, syncPlatform, unseal, type SocialEnv } from "../../api/_social";
import { POST } from "../../api/social";
import { GET as callback } from "../../api/social-callback";
import { GET as cron } from "../../api/social-cron";

const env: SocialEnv = {
  ADMIN_PASSWORD: "correct horse battery staple",
  SUPABASE_URL: "https://x.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "service-key",
  SOCIAL_TOKEN_KEY: "k".repeat(40),
  TIKTOK_CLIENT_KEY: "tt-key",
  TIKTOK_CLIENT_SECRET: "tt-secret",
  YOUTUBE_CLIENT_ID: "yt-id",
  YOUTUBE_CLIENT_SECRET: "yt-secret",
  CRON_SECRET: "c".repeat(20),
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("token sealing and OAuth state", () => {
  it("seals tokens so only the same key opens them, and refuses tampering", () => {
    const sealed = seal(env, "secret-access-token");
    expect(sealed).not.toContain("secret-access-token");
    expect(unseal(env, sealed)).toBe("secret-access-token");
    expect(unseal({ ...env, SOCIAL_TOKEN_KEY: "z".repeat(40) }, sealed)).toBeNull();
    const parts = sealed.split(".");
    parts[3] = parts[3].slice(0, -2) + (parts[3].endsWith("A") ? "BB" : "AA");
    expect(unseal(env, parts.join("."))).toBeNull();
    // A sealed token is no valid state, and vice versa.
    expect(unseal(env, sealed, "state")).toBeNull();
    expect(() => seal({ ...env, SOCIAL_TOKEN_KEY: "short" }, "x")).toThrow();
  });

  it("issues states that expire and carry the redirect address", () => {
    const now = 1_800_000_000_000;
    const s = makeState(env, "youtube", "https://endgameking.com/api/social-callback", now);
    expect(readState(env, s, now + 1000)).toMatchObject({ p: "youtube", r: "https://endgameking.com/api/social-callback" });
    expect(readState(env, s, now + STATE_TTL_MS + 1)).toBeNull();
    expect(readState(env, "v1.x.y.z", now)).toBeNull();
  });

  it("builds the platform login links with the needed scopes, only when the app keys exist", () => {
    const yt = new URL(authorizeUrl(env, "youtube", "https://a.test/cb"));
    expect(yt.searchParams.get("scope")).toContain("yt-analytics.readonly");
    expect(yt.searchParams.get("access_type")).toBe("offline");
    expect(readState(env, yt.searchParams.get("state"))?.p).toBe("youtube");
    const tt = new URL(authorizeUrl(env, "tiktok", "https://a.test/cb"));
    expect(tt.searchParams.get("scope")).toBe("user.info.basic,user.info.profile,user.info.stats,video.list");
    expect(() => authorizeUrl(env, "instagram", "https://a.test/cb")).toThrow(/App-Schlüssel/);
    // Instagram runs through Facebook Login: a configuration id replaces the scopes when set.
    const igEnv = { ...env, INSTAGRAM_APP_ID: "meta-app", INSTAGRAM_APP_SECRET: "meta-secret" };
    const ig = new URL(authorizeUrl(igEnv, "instagram", "https://a.test/cb"));
    expect(ig.hostname).toBe("www.facebook.com");
    expect(ig.searchParams.get("client_id")).toBe("meta-app");
    expect(ig.searchParams.get("scope")).toContain("instagram_manage_insights");
    const igCfg = new URL(authorizeUrl({ ...igEnv, INSTAGRAM_CONFIG_ID: "cfg1" }, "instagram", "https://a.test/cb"));
    expect(igCfg.searchParams.get("config_id")).toBe("cfg1");
    expect(igCfg.searchParams.has("scope")).toBe(false);
  });
});

describe("parsers", () => {
  it("reads ISO durations, analytics tables and retention curves", () => {
    expect(isoDuration("PT1H2M3S")).toBe(3723);
    expect(isoDuration("PT45S")).toBe(45);
    expect(isoDuration("bogus")).toBeNull();
    expect(analyticsRows({ columnHeaders: [{ name: "video" }, { name: "views" }], rows: [["abc", 12]] })).toEqual([{ video: "abc", views: 12 }]);
    const rows = Array.from({ length: 100 }, (_, i) => ({ elapsedVideoTimeRatio: (i + 1) / 100, audienceWatchRatio: 1 - (i + 1) / 200 }));
    const curve = resampleRetention(rows) as number[];
    expect(curve).toHaveLength(21);
    expect(curve[10]).toBeCloseTo(0.75, 2);
    expect(resampleRetention([])).toBeNull();
  });
});

describe("storage and sync", () => {
  it("never sends a plain token to the database", async () => {
    const f = vi.fn(async () => new Response(null, { status: 201 }));
    await saveConnection(env, "tiktok", { access: "plain-access", refresh: "plain-refresh", accessExpiresAt: 1, refreshExpiresAt: 2, scopes: "video.list", accountId: "open1" }, 0, f as unknown as typeof fetch);
    const body = String((f.mock.calls[0] as unknown as [string, RequestInit])[1].body);
    expect(body).not.toContain("plain-");
    const row = JSON.parse(body)[0];
    expect(unseal(env, row.access_enc)).toBe("plain-access");
    expect(unseal(env, row.refresh_enc)).toBe("plain-refresh");
  });

  it("syncs TikTok: profile, videos and today's follower snapshot", async () => {
    const now = Date.UTC(2026, 11, 2, 9);
    const writes: { url: string; body: unknown[] }[] = [];
    const f = vi.fn(async (input: string, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/rest/v1/social_accounts?platform=eq.tiktok&select=*"))
        return json([{ platform: "tiktok", access_enc: seal(env, "acc"), refresh_enc: seal(env, "ref"), access_expires_at: new Date(now + 3_600_000).toISOString(), refresh_expires_at: null, account_id: "o1", scopes: null }]);
      if (url.includes("/rest/v1/")) {
        writes.push({ url, body: JSON.parse(String(init?.body ?? "[]")) });
        return new Response(null, { status: 201 });
      }
      if (url.startsWith("https://open.tiktokapis.com/v2/user/info/")) {
        expect((init?.headers as Record<string, string>).Authorization).toBe("Bearer acc");
        return json({ data: { user: { open_id: "o1", username: "egk", display_name: "EGK", follower_count: 1234, likes_count: 99 } }, error: { code: "ok" } });
      }
      if (url.startsWith("https://open.tiktokapis.com/v2/video/list/"))
        return json({ data: { videos: [{ id: "v1", title: "Trap", duration: 21, create_time: now / 1000 - 86400, view_count: 5000, like_count: 300, comment_count: 12, share_count: 40 }], has_more: false }, error: { code: "ok" } });
      return json({}, 404);
    });
    const r = await syncPlatform(env, "tiktok", f as unknown as typeof fetch, now);
    expect(r.posts).toBe(1);
    const posts = writes.find((w) => w.url.includes("social_posts"))?.body as Record<string, unknown>[];
    expect(posts[0]).toMatchObject({ platform: "tiktok", post_id: "v1", kind: "clip", duration_s: 21, views: 5000, shares: 40 });
    const snap = writes.filter((w) => w.url.includes("social_days")).flatMap((w) => w.body) as Record<string, unknown>[];
    expect(snap).toContainEqual({ platform: "tiktok", day: "2026-12-02", followers: 1234 });
    const account = writes.find((w) => w.url.includes("social_accounts") && (w.body[0] as Record<string, unknown>).handle)?.body[0] as Record<string, unknown>;
    expect(account).toMatchObject({ handle: "egk", followers: 1234, total_likes: 99, sync_error: null });
  });
});

describe("Instagram via Facebook Login", () => {
  it("reads profile, posts and insights of the stored Instagram account id", async () => {
    const now = Date.UTC(2026, 11, 2, 9);
    const igEnv = { ...env, INSTAGRAM_APP_ID: "meta-app", INSTAGRAM_APP_SECRET: "meta-secret" };
    const writes: { url: string; body: unknown[] }[] = [];
    const f = vi.fn(async (input: string, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/rest/v1/social_accounts?platform=eq.instagram&select=*"))
        return json([{ platform: "instagram", access_enc: seal(igEnv, "fbtok"), refresh_enc: null, access_expires_at: null, refresh_expires_at: null, account_id: "ig1", scopes: null }]);
      if (url.includes("/rest/v1/")) {
        writes.push({ url, body: JSON.parse(String(init?.body ?? "[]")) });
        return new Response(null, { status: 201 });
      }
      expect(url).toContain("access_token=fbtok");
      if (url.startsWith("https://graph.facebook.com/v23.0/ig1?")) return json({ id: "ig1", username: "egk", followers_count: 50, media_count: 1 });
      if (url.startsWith("https://graph.facebook.com/v23.0/ig1/media?"))
        return json({ data: [{ id: "m1", media_type: "VIDEO", media_product_type: "REELS", timestamp: new Date(now - 86_400_000).toISOString(), like_count: 7, comments_count: 1 }] });
      if (url.startsWith("https://graph.facebook.com/v23.0/m1/insights?")) return json({ data: [{ name: "views", values: [{ value: 900 }] }, { name: "shares", values: [{ value: 4 }] }] });
      return json({ data: [] });
    });
    const r = await syncPlatform(igEnv, "instagram", f as unknown as typeof fetch, now);
    expect(r.posts).toBe(1);
    const posts = writes.find((w) => w.url.includes("social_posts"))?.body as Record<string, unknown>[];
    expect(posts[0]).toMatchObject({ platform: "instagram", post_id: "m1", kind: "reel", views: 900, shares: 4, likes: 7 });
  });
});

describe("endpoints", () => {
  const stub = () => {
    for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v as string);
  };
  const call = (body: unknown, token?: string) =>
    POST(new Request("https://endgameking.com/api/social", { method: "POST", headers: { "Content-Type": "application/json", host: "endgameking.com", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) }));

  it("answers nothing without the admin token and hands out login links with it", async () => {
    stub();
    expect((await call({ action: "status" })).status).toBe(401);
    expect((await call({ action: "status" }, "v1.123.forged")).status).toBe(401);
    const { token } = issueToken(env);
    expect(await (await call({ action: "status" }, token)).json()).toEqual({ tokenKey: true, database: true, cron: true, platforms: { youtube: true, instagram: false, tiktok: true } });
    const r = await (await call({ action: "connect", platform: "tiktok" }, token)).json();
    expect(new URL(r.url).searchParams.get("redirect_uri")).toBe("https://endgameking.com/api/social-callback");
    expect((await call({ action: "connect", platform: "myspace" }, token)).status).toBe(400);
  });

  it("sends the browser back with a reason when the state is missing or the login was cancelled", async () => {
    stub();
    const bad = await callback(new Request("https://endgameking.com/api/social-callback?code=x&state=forged"));
    expect(bad.status).toBe(302);
    expect(bad.headers.get("location")).toBe("https://endgameking.com/?social=error&reason=state#/admin/social/verbindungen");
    const state = makeState(env, "tiktok", "https://endgameking.com/api/social-callback");
    const denied = await callback(new Request(`https://endgameking.com/api/social-callback?error=access_denied&state=${encodeURIComponent(state)}`));
    expect(denied.headers.get("location")).toContain("social=error&p=tiktok&reason=denied");
  });

  it("runs the daily sync only with the cron secret", async () => {
    stub();
    expect((await cron(new Request("https://endgameking.com/api/social-cron"))).status).toBe(401);
    expect((await cron(new Request("https://endgameking.com/api/social-cron", { headers: { Authorization: "Bearer wrong" } }))).status).toBe(401);
    vi.stubGlobal("fetch", vi.fn(async () => json([])));
    const ok = await cron(new Request("https://endgameking.com/api/social-cron", { headers: { Authorization: `Bearer ${env.CRON_SECRET}` } }));
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({});
    // the admin "test now" button runs the same fetch and reports whether the secret is set
    const { token } = issueToken(env);
    expect(await (await call({ action: "cron-test" }, token)).json()).toEqual({ cron: true, results: {} });
  });
});
