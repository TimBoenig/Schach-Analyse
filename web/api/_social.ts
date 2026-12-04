// Server side of the social media dashboard (admin only). Runs only in the
// Vercel functions api/social.ts, api/social-callback.ts and api/social-cron.ts.
//
// Security:
// - The platforms' app secrets live in the server environment; the access and
//   refresh tokens are encrypted (AES-256-GCM, key from SOCIAL_TOKEN_KEY) before
//   they are written to Supabase, in tables only the service role can read
//   (RLS on, no policies, no grants for anon/authenticated).
// - The browser never sees a token: it gets the numbers, and an authorize link
//   whose `state` is an encrypted, expiring blob only this server can open
//   (that is also the CSRF protection of the OAuth callback).
// - Every other action needs the admin token (api/_admin.ts).
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

import type { Platform, PostKind, SocialAccount, SocialData, SocialDay, SocialPost, SocialPostDay } from "../src/domain/social/types";
import { supabaseServer, type AdminEnv } from "./_admin.js";

export const SOCIAL_PLATFORMS: Platform[] = ["youtube", "instagram", "tiktok"];

export interface SocialEnv extends AdminEnv {
  SOCIAL_TOKEN_KEY?: string;
  SOCIAL_REDIRECT_URI?: string;
  YOUTUBE_CLIENT_ID?: string;
  YOUTUBE_CLIENT_SECRET?: string;
  INSTAGRAM_APP_ID?: string;
  INSTAGRAM_APP_SECRET?: string;
  INSTAGRAM_CONFIG_ID?: string;
  TIKTOK_CLIENT_KEY?: string;
  TIKTOK_CLIENT_SECRET?: string;
  CRON_SECRET?: string;
}

type Fetch = typeof fetch;
const DAY_MS = 86_400_000;
/** Shorter keys are refused: they would make the stored tokens guessable. */
export const MIN_KEY_LENGTH = 32;
/** How long an authorize link stays valid. */
export const STATE_TTL_MS = 15 * 60 * 1000;

/** A problem worth showing the admin, in words, never containing a secret. */
export class SocialError extends Error {
  constructor(
    message: string,
    readonly status = 502,
  ) {
    super(message);
  }
}

// ---------------------------------------------------------------- crypto

export const tokenKeyConfigured = (env: SocialEnv): boolean => (env.SOCIAL_TOKEN_KEY ?? "").length >= MIN_KEY_LENGTH;

const aesKey = (env: SocialEnv, purpose: string): Buffer => createHash("sha256").update(`${purpose}\0${env.SOCIAL_TOKEN_KEY ?? ""}`).digest();

/** Encrypts text with AES-256-GCM: "v1.<iv>.<tag>.<ciphertext>", all base64url. */
export function seal(env: SocialEnv, text: string, purpose = "token"): string {
  if (!tokenKeyConfigured(env)) throw new SocialError("SOCIAL_TOKEN_KEY fehlt oder ist kürzer als 32 Zeichen.", 503);
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", aesKey(env, purpose), iv);
  const body = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return ["v1", iv.toString("base64url"), c.getAuthTag().toString("base64url"), body.toString("base64url")].join(".");
}

/** Opens a sealed text; null when it was tampered with, sealed with another key or is malformed. */
export function unseal(env: SocialEnv, sealed: unknown, purpose = "token"): string | null {
  if (!tokenKeyConfigured(env) || typeof sealed !== "string" || sealed.length > 8000) return null;
  const [v, iv, tag, body] = sealed.split(".");
  if (v !== "v1" || !iv || !tag || body === undefined) return null;
  try {
    const d = createDecipheriv("aes-256-gcm", aesKey(env, purpose), Buffer.from(iv, "base64url"));
    d.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([d.update(Buffer.from(body, "base64url")), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}

interface State {
  p: Platform;
  /** redirect URI used for the authorize step; the code exchange must repeat it */
  r: string;
  e: number;
  n: string;
}

export function makeState(env: SocialEnv, platform: Platform, redirectUri: string, now = Date.now()): string {
  return seal(env, JSON.stringify({ p: platform, r: redirectUri, e: now + STATE_TTL_MS, n: randomBytes(9).toString("base64url") } satisfies State), "state");
}

export function readState(env: SocialEnv, state: unknown, now = Date.now()): State | null {
  const raw = unseal(env, state, "state");
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as State;
    return SOCIAL_PLATFORMS.includes(s.p) && typeof s.r === "string" && s.e > now ? s : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- http

async function api<T>(f: Fetch, url: string, init: RequestInit = {}, label = ""): Promise<T> {
  let r: Response;
  try {
    r = await f(url, { ...init, signal: AbortSignal.timeout(20_000) });
  } catch (e) {
    throw new SocialError(`${label}: ${e instanceof Error ? e.name : "network"}`);
  }
  const text = await r.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    // not JSON
  }
  const tkErr = (body as { error?: { code?: string } } | null)?.error;
  // TikTok answers 200 with error.code "ok" on success.
  if (!r.ok || (tkErr && typeof tkErr === "object" && tkErr.code && tkErr.code !== "ok")) throw new SocialError(`${label}: ${r.status} ${errorText(body)}`.trim());
  return body as T;
}

/** The platform's own short error text, cut and stripped of anything token-like. */
function errorText(body: unknown): string {
  const b = body as { error?: unknown; error_description?: unknown; message?: unknown } | null;
  const e = b?.error as { message?: unknown; status?: unknown; code?: unknown } | string | undefined;
  const msg = typeof e === "string" ? [e, b?.error_description].filter(Boolean).join(" ") : (e?.message ?? e?.status ?? e?.code ?? b?.message ?? "");
  return String(msg)
    .replace(/[A-Za-z0-9_\-.]{40,}/g, "…")
    .slice(0, 180);
}

const qs = (o: Record<string, string | number | undefined>) =>
  Object.entries(o)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join("&");

const form = (o: Record<string, string>) => ({ method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: qs(o) });

/** Runs tasks with at most `n` at a time (the platforms limit parallel calls). */
async function pool<T, R>(items: T[], n: number, task: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await task(items[i]);
      }
    }),
  );
  return out;
}

const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const num = (v: unknown): number | null => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

// ---------------------------------------------------------------- providers

export interface Tokens {
  access: string;
  refresh: string | null;
  accessExpiresAt: number | null;
  refreshExpiresAt: number | null;
  scopes: string | null;
  accountId: string | null;
}

export interface Snapshot {
  account: Pick<SocialAccount, "handle" | "name" | "avatarUrl" | "followers" | "following" | "postsCount" | "totalViews" | "totalLikes" | "sources" | "onlineHours"> & { accountId: string | null };
  posts: SocialPost[];
  /** daily numbers the platform reports (without the follower snapshot, which the sync adds) */
  days: Omit<SocialDay, "platform" | "followers">[];
  /** parts that failed without stopping the sync */
  warnings: string[];
}

interface Provider {
  configured(env: SocialEnv): boolean;
  authorizeUrl(env: SocialEnv, redirectUri: string, state: string): string;
  exchange(env: SocialEnv, code: string, redirectUri: string, f: Fetch, now: number): Promise<Tokens>;
  /** New tokens when the access token is (nearly) expired; null when it is still good. */
  refresh(env: SocialEnv, t: Tokens, f: Fetch, now: number): Promise<Tokens | null>;
  fetch(t: Tokens, f: Fetch, now: number): Promise<Snapshot>;
  revoke?(env: SocialEnv, t: Tokens, f: Fetch): Promise<void>;
}

/** "PT1H2M3S" → 3723 */
export function isoDuration(s: string | undefined): number | null {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(s ?? "");
  if (!m) return null;
  return Number(m[1] ?? 0) * 86400 + Number(m[2] ?? 0) * 3600 + Number(m[3] ?? 0) * 60 + Number(m[4] ?? 0);
}

/** YouTube Analytics answers columns + rows; this turns them into objects. */
export function analyticsRows(r: { columnHeaders?: { name: string }[]; rows?: unknown[][] } | null): Record<string, unknown>[] {
  const names = (r?.columnHeaders ?? []).map((c) => c.name);
  return (r?.rows ?? []).map((row) => Object.fromEntries(names.map((n, i) => [n, row[i]])));
}

/** 100 points of (elapsed ratio, audience watch ratio) → 21 values at 0 %, 5 % … 100 %. */
export function resampleRetention(rows: Record<string, unknown>[]): number[] | null {
  const pts = rows
    .map((r) => [num(r.elapsedVideoTimeRatio), num(r.audienceWatchRatio)] as const)
    .filter((p): p is readonly [number, number] => p[0] !== null && p[1] !== null)
    .sort((a, b) => a[0] - b[0]);
  if (pts.length < 5) return null;
  return Array.from({ length: 21 }, (_, k) => {
    const x = k / 20;
    const after = pts.findIndex((p) => p[0] >= x);
    if (after <= 0) return Math.round((after === 0 ? pts[0][1] : pts[pts.length - 1][1]) * 1000) / 1000;
    const [x0, y0] = pts[after - 1];
    const [x1, y1] = pts[after];
    return Math.round((y0 + ((y1 - y0) * (x - x0)) / Math.max(1e-9, x1 - x0)) * 1000) / 1000;
  });
}

const GOOGLE_SCOPES = ["https://www.googleapis.com/auth/youtube.readonly", "https://www.googleapis.com/auth/yt-analytics.readonly"];
/** Newest videos that get a retention curve (one Analytics call each). */
const RETENTION_VIDEOS = 15;

const youtube: Provider = {
  configured: (env) => Boolean(env.YOUTUBE_CLIENT_ID && env.YOUTUBE_CLIENT_SECRET),
  authorizeUrl: (env, redirectUri, state) =>
    `https://accounts.google.com/o/oauth2/v2/auth?${qs({
      client_id: env.YOUTUBE_CLIENT_ID,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: GOOGLE_SCOPES.join(" "),
      // offline + consent: Google hands out a refresh token, so daily syncs work without a new login.
      access_type: "offline",
      prompt: "consent",
      include_granted_scopes: "true",
      state,
    })}`,
  async exchange(env, code, redirectUri, f, now) {
    const r = await api<{ access_token: string; refresh_token?: string; expires_in: number; scope?: string }>(
      f,
      "https://oauth2.googleapis.com/token",
      form({ code, client_id: env.YOUTUBE_CLIENT_ID ?? "", client_secret: env.YOUTUBE_CLIENT_SECRET ?? "", redirect_uri: redirectUri, grant_type: "authorization_code" }),
      "Google-Anmeldung",
    );
    return { access: r.access_token, refresh: r.refresh_token ?? null, accessExpiresAt: now + r.expires_in * 1000, refreshExpiresAt: null, scopes: r.scope ?? null, accountId: null };
  },
  async refresh(env, t, f, now) {
    if (t.accessExpiresAt && t.accessExpiresAt - now > 5 * 60_000) return null;
    if (!t.refresh) throw new SocialError("YouTube: kein Refresh-Token. Bitte neu verbinden.", 401);
    const r = await api<{ access_token: string; expires_in: number; scope?: string }>(
      f,
      "https://oauth2.googleapis.com/token",
      form({ refresh_token: t.refresh, client_id: env.YOUTUBE_CLIENT_ID ?? "", client_secret: env.YOUTUBE_CLIENT_SECRET ?? "", grant_type: "refresh_token" }),
      "Google-Token erneuern",
    );
    return { ...t, access: r.access_token, accessExpiresAt: now + r.expires_in * 1000, scopes: r.scope ?? t.scopes };
  },
  async fetch(t, f, now) {
    const auth = { headers: { Authorization: `Bearer ${t.access}` } };
    const warnings: string[] = [];
    const data = <T>(path: string, params: Record<string, string>) => api<T>(f, `https://www.googleapis.com/youtube/v3/${path}?${qs(params)}`, auth, `YouTube ${path}`);
    const report = (params: Record<string, string>) =>
      api<{ columnHeaders?: { name: string }[]; rows?: unknown[][] }>(f, `https://youtubeanalytics.googleapis.com/v2/reports?${qs({ ids: "channel==MINE", ...params })}`, auth, "YouTube Analytics").then(analyticsRows);

    type Channel = { id: string; snippet: { title: string; customUrl?: string; publishedAt: string; thumbnails?: { default?: { url: string } } }; statistics: Record<string, string>; contentDetails: { relatedPlaylists: { uploads: string } } };
    const ch = (await data<{ items?: Channel[] }>("channels", { part: "snippet,statistics,contentDetails", mine: "true" })).items?.[0];
    if (!ch) throw new SocialError("Zu diesem Google-Konto gibt es keinen YouTube-Kanal.", 404);

    const ids: string[] = [];
    let page: string | undefined;
    for (let i = 0; i < 4; i++) {
      const r = await data<{ items?: { contentDetails: { videoId: string } }[]; nextPageToken?: string }>("playlistItems", {
        part: "contentDetails",
        playlistId: ch.contentDetails.relatedPlaylists.uploads,
        maxResults: "50",
        ...(page ? { pageToken: page } : {}),
      });
      ids.push(...(r.items ?? []).map((x) => x.contentDetails.videoId));
      page = r.nextPageToken;
      if (!page) break;
    }

    type Video = { id: string; snippet: { title: string; description: string; publishedAt: string; thumbnails?: Record<string, { url: string }> }; statistics: Record<string, string>; contentDetails: { duration: string } };
    const videos: Video[] = [];
    for (let i = 0; i < ids.length; i += 50) videos.push(...((await data<{ items?: Video[] }>("videos", { part: "snippet,statistics,contentDetails", id: ids.slice(i, i + 50).join(",") })).items ?? []));

    // Analytics: whole lifetime per video. "engagedViews" (Shorts views that
    // were not swiped away at once) is newer; without it the report is asked again.
    const start = ch.snippet.publishedAt.slice(0, 10);
    const end = isoDay(now);
    const base = "views,estimatedMinutesWatched,averageViewDuration,averageViewPercentage,likes,comments,shares,subscribersGained";
    let perVideo: Record<string, unknown>[] = [];
    try {
      perVideo = await report({ startDate: start, endDate: end, dimensions: "video", metrics: `${base},engagedViews`, sort: "-views", maxResults: "200" });
    } catch {
      try {
        perVideo = await report({ startDate: start, endDate: end, dimensions: "video", metrics: base, sort: "-views", maxResults: "200" });
      } catch (e) {
        warnings.push(e instanceof Error ? e.message : "YouTube Analytics");
      }
    }
    const stats = new Map(perVideo.map((r) => [String(r.video), r]));

    const posts: SocialPost[] = videos.map((v) => {
      const a = stats.get(v.id);
      const duration = isoDuration(v.contentDetails.duration);
      const title = v.snippet.title ?? "";
      // Since October 2024 Shorts may run up to 3 minutes; the API does not say which uploads are Shorts.
      const kind: PostKind = (duration !== null && duration <= 180) || /#shorts?\b/i.test(`${title} ${v.snippet.description}`) ? "short" : "video";
      const thumbs = v.snippet.thumbnails ?? {};
      return {
        platform: "youtube",
        id: v.id,
        publishedAt: Date.parse(v.snippet.publishedAt),
        title,
        caption: (v.snippet.description ?? "").slice(0, 2000),
        kind,
        durationS: duration,
        permalink: kind === "short" ? `https://www.youtube.com/shorts/${v.id}` : `https://www.youtube.com/watch?v=${v.id}`,
        thumbUrl: (thumbs.medium ?? thumbs.high ?? thumbs.default)?.url ?? null,
        views: num(v.statistics.viewCount),
        likes: num(v.statistics.likeCount),
        comments: num(v.statistics.commentCount),
        shares: num(a?.shares),
        saves: null,
        reach: null,
        avgWatchS: num(a?.averageViewDuration),
        avgViewPct: num(a?.averageViewPercentage),
        engagedViews: kind === "short" ? num(a?.engagedViews) : null,
        skipRate: null,
        followersGained: num(a?.subscribersGained),
        retention: null,
        updatedAt: now,
      };
    });

    const fresh = [...posts].sort((a, b) => b.publishedAt - a.publishedAt).filter((p) => (p.views ?? 0) >= 30).slice(0, RETENTION_VIDEOS);
    let retentionFailed = false;
    await pool(fresh, 4, async (p) => {
      if (retentionFailed) return;
      try {
        p.retention = resampleRetention(await report({ startDate: start, endDate: end, dimensions: "elapsedVideoTimeRatio", metrics: "audienceWatchRatio", filters: `video==${p.id}` }));
      } catch (e) {
        retentionFailed = true;
        warnings.push(e instanceof Error ? e.message : "YouTube retention");
      }
    });

    const days: Snapshot["days"] = [];
    try {
      for (const r of await report({ startDate: isoDay(now - 90 * DAY_MS), endDate: end, dimensions: "day", metrics: "views,estimatedMinutesWatched,subscribersGained,subscribersLost", sort: "day" }))
        days.push({ day: String(r.day), views: num(r.views), watchMinutes: num(r.estimatedMinutesWatched), followersGained: num(r.subscribersGained), followersLost: num(r.subscribersLost), reach: null });
    } catch (e) {
      warnings.push(e instanceof Error ? e.message : "YouTube daily");
    }

    let sources: Snapshot["account"]["sources"] = null;
    try {
      sources = (await report({ startDate: isoDay(now - 28 * DAY_MS), endDate: end, dimensions: "insightTrafficSourceType", metrics: "views", sort: "-views" })).map((r) => ({ key: String(r.insightTrafficSourceType), views: num(r.views) ?? 0 }));
    } catch {
      // optional
    }

    return {
      account: {
        accountId: ch.id,
        handle: ch.snippet.customUrl ?? null,
        name: ch.snippet.title,
        avatarUrl: ch.snippet.thumbnails?.default?.url ?? null,
        followers: num(ch.statistics.subscriberCount),
        following: null,
        postsCount: num(ch.statistics.videoCount),
        totalViews: num(ch.statistics.viewCount),
        totalLikes: null,
        sources,
        onlineHours: null,
      },
      posts,
      days,
      warnings,
    };
  },
  async revoke(_env, t, f) {
    await f(`https://oauth2.googleapis.com/revoke?${qs({ token: t.refresh ?? t.access })}`, { method: "POST" }).catch(() => undefined);
  },
};

// Instagram goes through Facebook Login for Business ("Unified Login"): Meta no
// longer offers new apps the separate Instagram Login with its own app id.
// INSTAGRAM_APP_ID / INSTAGRAM_APP_SECRET are therefore the Meta app's id and
// secret; the optional INSTAGRAM_CONFIG_ID is the id of the Facebook Login for
// Business configuration (it decides which permissions are asked for).
const FB = "https://graph.facebook.com/v23.0";
const IG_SCOPES = "instagram_basic,instagram_manage_insights,pages_show_list,pages_read_engagement";

type IgInsight = { name: string; values?: { value: unknown; end_time?: string }[]; total_value?: { value: unknown } };
const igValue = (list: IgInsight[], name: string): number | null => {
  const m = list.find((x) => x.name === name);
  return num(m?.total_value?.value ?? m?.values?.[0]?.value);
};

const instagram: Provider = {
  configured: (env) => Boolean(env.INSTAGRAM_APP_ID && env.INSTAGRAM_APP_SECRET),
  authorizeUrl: (env, redirectUri, state) =>
    `https://www.facebook.com/v23.0/dialog/oauth?${qs({
      client_id: env.INSTAGRAM_APP_ID,
      redirect_uri: redirectUri,
      response_type: "code",
      state,
      // Meta's own generated login link for a configuration carries override_default_response_type too.
      ...(env.INSTAGRAM_CONFIG_ID ? { config_id: env.INSTAGRAM_CONFIG_ID, override_default_response_type: "true" } : { scope: IG_SCOPES }),
    })}`,
  async exchange(env, code, redirectUri, f, now) {
    type Tok = { access_token: string; expires_in?: number };
    const app = { client_id: env.INSTAGRAM_APP_ID ?? "", client_secret: env.INSTAGRAM_APP_SECRET ?? "" };
    let tok = await api<Tok>(f, `${FB}/oauth/access_token?${qs({ ...app, redirect_uri: redirectUri, code })}`, {}, "Instagram-Anmeldung");
    // A user token is good for about an hour; traded for a long-lived one (60 days), renewed by every sync.
    // A system user token (Business Login configuration) has no expiry and stays as it is.
    if (tok.expires_in !== undefined) {
      const long = await api<Tok>(f, `${FB}/oauth/access_token?${qs({ ...app, grant_type: "fb_exchange_token", fb_exchange_token: tok.access_token })}`, {}, "Instagram-Token").catch(() => null);
      if (long) tok = long;
    }

    // The Instagram account the person picked in the dialog: debug_token lists it per permission,
    // the pages' linked accounts are the fallback for plain user tokens.
    type Dbg = { data?: { scopes?: string[]; granular_scopes?: { scope: string; target_ids?: string[] }[] } };
    const dbg = await api<Dbg>(f, `${FB}/debug_token?${qs({ input_token: tok.access_token, access_token: `${app.client_id}|${app.client_secret}` })}`, {}, "Instagram-Token prüfen").catch(() => null);
    const granular = dbg?.data?.granular_scopes ?? [];
    let accountId = granular.find((g) => g.scope === "instagram_basic")?.target_ids?.[0] ?? null;
    if (!accountId) {
      const pages = await api<{ data?: { instagram_business_account?: { id: string } }[] }>(
        f,
        `${FB}/me/accounts?${qs({ fields: "instagram_business_account", access_token: tok.access_token })}`,
        {},
        "Instagram-Seiten",
      ).catch(() => null);
      accountId = pages?.data?.find((p) => p.instagram_business_account)?.instagram_business_account?.id ?? null;
    }
    if (!accountId) throw new SocialError("Instagram: Kein Instagram-Konto gefunden. Es muss ein Creator- oder Business-Konto sein, das mit einer Facebook-Seite verknüpft ist.", 400);
    return {
      access: tok.access_token,
      refresh: null,
      accessExpiresAt: tok.expires_in !== undefined ? now + tok.expires_in * 1000 : null,
      refreshExpiresAt: null,
      scopes: dbg?.data?.scopes?.join(",") ?? null,
      accountId,
    };
  },
  async refresh(env, t, f, now) {
    // Long-lived user tokens are renewed by trading them in again while they are still valid;
    // two weeks before the end keeps them alive. Tokens without expiry need nothing.
    if (!t.accessExpiresAt || t.accessExpiresAt - now > 15 * DAY_MS) return null;
    if (t.accessExpiresAt < now) throw new SocialError("Instagram: Zugang abgelaufen. Bitte neu verbinden.", 401);
    const r = await api<{ access_token: string; expires_in?: number }>(
      f,
      `${FB}/oauth/access_token?${qs({ grant_type: "fb_exchange_token", client_id: env.INSTAGRAM_APP_ID ?? "", client_secret: env.INSTAGRAM_APP_SECRET ?? "", fb_exchange_token: t.access })}`,
      {},
      "Instagram-Token erneuern",
    );
    return { ...t, access: r.access_token, accessExpiresAt: r.expires_in !== undefined ? now + r.expires_in * 1000 : null };
  },
  async fetch(t, f, now) {
    const warnings: string[] = [];
    if (!t.accountId) throw new SocialError("Instagram: Konto unbekannt. Bitte neu verbinden.", 401);
    const igId = t.accountId;
    const get = <T>(path: string, params: Record<string, string>) => api<T>(f, `${FB}/${path}?${qs({ ...params, access_token: t.access })}`, {}, `Instagram ${path.split("/")[0]}`);
    const me = await get<{ id: string; username: string; name?: string; profile_picture_url?: string; followers_count?: number; follows_count?: number; media_count?: number }>(igId, {
      fields: "username,name,profile_picture_url,followers_count,follows_count,media_count",
    });

    type Media = { id: string; caption?: string; media_type: string; media_product_type?: string; permalink?: string; thumbnail_url?: string; media_url?: string; timestamp: string; like_count?: number; comments_count?: number };
    const media: Media[] = [];
    let url: string | null = `${FB}/${igId}/media?${qs({ fields: "id,caption,media_type,media_product_type,permalink,thumbnail_url,media_url,timestamp,like_count,comments_count", limit: 50, access_token: t.access })}`;
    for (let i = 0; i < 4 && url; i++) {
      const r: { data?: Media[]; paging?: { next?: string } } = await api(f, url, {}, "Instagram media");
      media.push(...(r.data ?? []));
      url = r.paging?.next ?? null;
    }

    // Insights per post. Newer metrics (Reels skip rate, follows) are asked
    // for once; when the API refuses them, the rest is asked without them.
    let skipOk = true;
    let followsOk = true;
    const insights = async (m: Media, reel: boolean): Promise<IgInsight[]> => {
      const baseList = reel ? "views,reach,saved,shares,total_interactions,ig_reels_avg_watch_time,ig_reels_video_view_total_time" : "views,reach,saved,shares,total_interactions";
      const extra = reel ? (skipOk ? ",reels_skip_rate" : "") : followsOk ? ",follows" : "";
      try {
        return (await get<{ data?: IgInsight[] }>(`${m.id}/insights`, { metric: baseList + extra })).data ?? [];
      } catch (e) {
        if (!extra) throw e;
        if (reel) skipOk = false;
        else followsOk = false;
        return (await get<{ data?: IgInsight[] }>(`${m.id}/insights`, { metric: baseList })).data ?? [];
      }
    };

    const kept = media.filter((m) => m.media_product_type !== "STORY");
    let insightFails = 0;
    const posts = await pool(kept, 6, async (m): Promise<SocialPost> => {
      const reel = m.media_product_type === "REELS" || m.media_type === "VIDEO";
      const kind: PostKind = reel ? "reel" : m.media_type === "CAROUSEL_ALBUM" ? "carousel" : "image";
      let ins: IgInsight[] = [];
      try {
        ins = await insights(m, reel);
      } catch (e) {
        if (insightFails++ === 0) warnings.push(e instanceof Error ? e.message : "Instagram insights");
      }
      const caption = m.caption ?? "";
      const avgMs = igValue(ins, "ig_reels_avg_watch_time");
      return {
        platform: "instagram",
        id: m.id,
        publishedAt: Date.parse(m.timestamp),
        title: "",
        caption: caption.slice(0, 2200),
        kind,
        durationS: null,
        permalink: m.permalink ?? null,
        thumbUrl: m.thumbnail_url ?? (m.media_type === "IMAGE" || m.media_type === "CAROUSEL_ALBUM" ? (m.media_url ?? null) : null),
        views: igValue(ins, "views"),
        likes: num(m.like_count),
        comments: num(m.comments_count),
        shares: igValue(ins, "shares"),
        saves: igValue(ins, "saved"),
        reach: igValue(ins, "reach"),
        avgWatchS: avgMs !== null ? Math.round(avgMs / 100) / 10 : null,
        avgViewPct: null,
        engagedViews: null,
        skipRate: igValue(ins, "reels_skip_rate"),
        followersGained: igValue(ins, "follows"),
        retention: null,
        updatedAt: now,
      };
    });

    // Account per day (last 30 days): reach, and new followers (only from 100 followers on).
    const since = Math.floor((now - 29 * DAY_MS) / 1000);
    const until = Math.floor(now / 1000);
    const byDay = new Map<string, Snapshot["days"][number]>();
    const dayRow = (day: string) => byDay.get(day) ?? (byDay.set(day, { day, views: null, watchMinutes: null, followersGained: null, followersLost: null, reach: null }), byDay.get(day))!;
    for (const metric of ["reach", "follower_count"]) {
      try {
        const r = await get<{ data?: IgInsight[] }>(`${igId}/insights`, { metric, period: "day", since: String(since), until: String(until) });
        for (const v of r.data?.[0]?.values ?? []) {
          if (!v.end_time) continue;
          // end_time is the end of the day (midnight after it): the day before.
          const day = isoDay(Date.parse(v.end_time) - 3_600_000);
          if (metric === "reach") dayRow(day).reach = num(v.value);
          else dayRow(day).followersGained = num(v.value);
        }
      } catch (e) {
        if (metric === "reach") warnings.push(e instanceof Error ? e.message : "Instagram account");
      }
    }

    let onlineHours: number[] | null = null;
    try {
      const r = await get<{ data?: IgInsight[] }>(`${igId}/insights`, { metric: "online_followers", period: "lifetime" });
      const v = r.data?.[0]?.values?.[r.data[0].values.length - 1]?.value as Record<string, number> | undefined;
      if (v && typeof v === "object") onlineHours = Array.from({ length: 24 }, (_, h) => num(v[String(h)]) ?? 0);
    } catch {
      // optional, not offered for every account
    }

    return {
      account: {
        accountId: me.id,
        handle: me.username,
        name: me.name ?? null,
        avatarUrl: me.profile_picture_url ?? null,
        followers: num(me.followers_count),
        following: num(me.follows_count),
        postsCount: num(me.media_count),
        totalViews: null,
        totalLikes: null,
        sources: null,
        onlineHours,
      },
      posts,
      days: [...byDay.values()],
      warnings,
    };
  },
};

const TT = "https://open.tiktokapis.com/v2";

const tiktok: Provider = {
  configured: (env) => Boolean(env.TIKTOK_CLIENT_KEY && env.TIKTOK_CLIENT_SECRET),
  authorizeUrl: (env, redirectUri, state) =>
    `https://www.tiktok.com/v2/auth/authorize/?${qs({
      client_key: env.TIKTOK_CLIENT_KEY,
      response_type: "code",
      scope: "user.info.basic,user.info.profile,user.info.stats,video.list",
      redirect_uri: redirectUri,
      state,
    })}`,
  async exchange(env, code, redirectUri, f, now) {
    const r = await api<{ access_token: string; expires_in: number; refresh_token: string; refresh_expires_in: number; open_id: string; scope: string }>(
      f,
      `${TT}/oauth/token/`,
      form({ client_key: env.TIKTOK_CLIENT_KEY ?? "", client_secret: env.TIKTOK_CLIENT_SECRET ?? "", code, grant_type: "authorization_code", redirect_uri: redirectUri }),
      "TikTok-Anmeldung",
    );
    return { access: r.access_token, refresh: r.refresh_token, accessExpiresAt: now + r.expires_in * 1000, refreshExpiresAt: now + r.refresh_expires_in * 1000, scopes: r.scope, accountId: r.open_id };
  },
  async refresh(env, t, f, now) {
    if (t.accessExpiresAt && t.accessExpiresAt - now > 10 * 60_000) return null;
    if (!t.refresh || (t.refreshExpiresAt && t.refreshExpiresAt < now)) throw new SocialError("TikTok: Zugang abgelaufen. Bitte neu verbinden.", 401);
    const r = await api<{ access_token: string; expires_in: number; refresh_token: string; refresh_expires_in: number; scope: string }>(
      f,
      `${TT}/oauth/token/`,
      form({ client_key: env.TIKTOK_CLIENT_KEY ?? "", client_secret: env.TIKTOK_CLIENT_SECRET ?? "", grant_type: "refresh_token", refresh_token: t.refresh }),
      "TikTok-Token erneuern",
    );
    return { ...t, access: r.access_token, refresh: r.refresh_token, accessExpiresAt: now + r.expires_in * 1000, refreshExpiresAt: now + r.refresh_expires_in * 1000, scopes: r.scope };
  },
  async fetch(t, f, now) {
    const auth = { Authorization: `Bearer ${t.access}` };
    type User = { open_id: string; avatar_url?: string; display_name?: string; username?: string; follower_count?: number; following_count?: number; likes_count?: number; video_count?: number };
    const u = (await api<{ data: { user: User } }>(f, `${TT}/user/info/?${qs({ fields: "open_id,avatar_url,display_name,username,follower_count,following_count,likes_count,video_count" })}`, { headers: auth }, "TikTok user")).data.user;

    type Video = { id: string; title?: string; video_description?: string; duration?: number; create_time: number; cover_image_url?: string; share_url?: string; view_count?: number; like_count?: number; comment_count?: number; share_count?: number };
    const videos: Video[] = [];
    let cursor: number | undefined;
    for (let i = 0; i < 6; i++) {
      const r = await api<{ data: { videos?: Video[]; cursor?: number; has_more?: boolean } }>(
        f,
        `${TT}/video/list/?${qs({ fields: "id,title,video_description,duration,create_time,cover_image_url,share_url,view_count,like_count,comment_count,share_count" })}`,
        { method: "POST", headers: { ...auth, "Content-Type": "application/json" }, body: JSON.stringify(cursor ? { max_count: 20, cursor } : { max_count: 20 }) },
        "TikTok videos",
      );
      videos.push(...(r.data.videos ?? []));
      if (!r.data.has_more) break;
      cursor = r.data.cursor;
    }

    const posts: SocialPost[] = videos.map((v) => ({
      platform: "tiktok",
      id: v.id,
      publishedAt: v.create_time * 1000,
      title: v.title ?? "",
      caption: (v.video_description ?? "").slice(0, 2200),
      kind: "clip",
      durationS: num(v.duration),
      permalink: v.share_url ?? null,
      thumbUrl: v.cover_image_url ?? null,
      views: num(v.view_count),
      likes: num(v.like_count),
      comments: num(v.comment_count),
      shares: num(v.share_count),
      saves: null,
      reach: null,
      avgWatchS: null,
      avgViewPct: null,
      engagedViews: null,
      skipRate: null,
      followersGained: null,
      retention: null,
      updatedAt: now,
    }));

    return {
      account: {
        accountId: u.open_id,
        handle: u.username ?? null,
        name: u.display_name ?? null,
        avatarUrl: u.avatar_url ?? null,
        followers: num(u.follower_count),
        following: num(u.following_count),
        postsCount: num(u.video_count),
        totalViews: null,
        totalLikes: num(u.likes_count),
        sources: null,
        onlineHours: null,
      },
      posts,
      days: [],
      warnings: [],
    };
  },
  async revoke(env, t, f) {
    await f(`${TT}/oauth/revoke/`, form({ client_key: env.TIKTOK_CLIENT_KEY ?? "", client_secret: env.TIKTOK_CLIENT_SECRET ?? "", token: t.access })).catch(() => undefined);
  },
};

export const PROVIDERS: Record<Platform, Provider> = { youtube, instagram, tiktok };

export function authorizeUrl(env: SocialEnv, platform: Platform, redirectUri: string, now = Date.now()): string {
  const p = PROVIDERS[platform];
  if (!p.configured(env)) throw new SocialError(`${platform}: App-Schlüssel fehlen auf dem Server.`, 503);
  return p.authorizeUrl(env, redirectUri, makeState(env, platform, redirectUri, now));
}

// ---------------------------------------------------------------- storage

async function db<T = unknown>(env: SocialEnv, path: string, init: RequestInit = {}, f: Fetch = fetch): Promise<T> {
  const sb = supabaseServer(env);
  if (!sb) throw new SocialError("Supabase ist auf dem Server nicht eingerichtet (SUPABASE_SERVICE_ROLE_KEY).", 503);
  const r = await f(`${sb.base}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(20_000),
  });
  // 404 / 42P01: the tables do not exist yet, the migration is missing.
  if (r.status === 404) throw new SocialError("missing-migration", 501);
  const text = await r.text();
  if (!r.ok) {
    if (/42P01|PGRST205/.test(text)) throw new SocialError("missing-migration", 501);
    let body: unknown = null;
    try {
      body = JSON.parse(text);
    } catch {
      // not JSON
    }
    throw new SocialError(`Supabase ${r.status} ${errorText(body)}`.trim());
  }
  return (text ? JSON.parse(text) : null) as T;
}

function upsert(env: SocialEnv, table: string, conflict: string, rows: object[], f?: Fetch): Promise<unknown> {
  if (!rows.length) return Promise.resolve(null);
  return db(env, `${table}?on_conflict=${conflict}`, { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(rows) }, f);
}

interface AccountRow {
  platform: Platform;
  account_id: string | null;
  handle: string | null;
  name: string | null;
  avatar_url: string | null;
  followers: number | null;
  following: number | null;
  posts_count: number | null;
  total_views: number | null;
  total_likes: number | null;
  access_enc: string | null;
  refresh_enc: string | null;
  access_expires_at: string | null;
  refresh_expires_at: string | null;
  scopes: string | null;
  connected_at: string | null;
  synced_at: string | null;
  sync_error: string | null;
  extra: { sources?: SocialAccount["sources"]; onlineHours?: number[] | null } | null;
}

const PUBLIC_ACCOUNT_COLUMNS = "platform,account_id,handle,name,avatar_url,followers,following,posts_count,total_views,total_likes,connected_at,synced_at,sync_error,extra,access_enc";
const ms = (s: string | null) => (s ? Date.parse(s) : null);
const ts = (v: number | null) => (v === null ? null : new Date(v).toISOString());

function tokensOf(env: SocialEnv, row: AccountRow): Tokens | null {
  const access = unseal(env, row.access_enc);
  if (!access) return null;
  return {
    access,
    refresh: row.refresh_enc ? unseal(env, row.refresh_enc) : null,
    accessExpiresAt: ms(row.access_expires_at),
    refreshExpiresAt: ms(row.refresh_expires_at),
    scopes: row.scopes,
    accountId: row.account_id,
  };
}

const tokenColumns = (env: SocialEnv, t: Tokens) => ({
  access_enc: seal(env, t.access),
  refresh_enc: t.refresh ? seal(env, t.refresh) : null,
  access_expires_at: ts(t.accessExpiresAt),
  refresh_expires_at: ts(t.refreshExpiresAt),
  scopes: t.scopes,
});

/** Stores the tokens of a fresh connection (OAuth callback). */
export async function saveConnection(env: SocialEnv, platform: Platform, t: Tokens, now = Date.now(), f?: Fetch): Promise<void> {
  await upsert(env, "social_accounts", "platform", [{ platform, account_id: t.accountId, ...tokenColumns(env, t), connected_at: ts(now), sync_error: null }], f);
}

export async function exchangeCode(env: SocialEnv, platform: Platform, code: string, redirectUri: string, f: Fetch = fetch, now = Date.now()): Promise<void> {
  const tokens = await PROVIDERS[platform].exchange(env, code, redirectUri, f, now);
  await saveConnection(env, platform, tokens, now, f);
}

const postRow = (p: SocialPost) => ({
  platform: p.platform,
  post_id: p.id,
  published_at: new Date(p.publishedAt).toISOString(),
  title: p.title,
  caption: p.caption,
  kind: p.kind,
  duration_s: p.durationS,
  permalink: p.permalink,
  thumb_url: p.thumbUrl,
  views: p.views,
  likes: p.likes,
  comments: p.comments,
  shares: p.shares,
  saves: p.saves,
  reach: p.reach,
  avg_watch_s: p.avgWatchS,
  avg_view_pct: p.avgViewPct,
  engaged_views: p.engagedViews,
  skip_rate: p.skipRate,
  followers_gained: p.followersGained,
  retention: p.retention,
  updated_at: new Date(p.updatedAt).toISOString(),
});

/** Fetches one platform and stores everything. Returns the number of posts. */
export async function syncPlatform(env: SocialEnv, platform: Platform, f: Fetch = fetch, now = Date.now()): Promise<{ posts: number; warnings: string[] }> {
  const rows = await db<AccountRow[]>(env, `social_accounts?platform=eq.${platform}&select=*`, {}, f);
  const row = rows[0];
  if (!row?.access_enc) throw new SocialError("Nicht verbunden.", 409);
  let tokens = tokensOf(env, row);
  if (!tokens) throw new SocialError("Gespeicherter Zugang lässt sich nicht öffnen (SOCIAL_TOKEN_KEY geändert?). Bitte neu verbinden.", 401);
  const provider = PROVIDERS[platform];
  try {
    const renewed = await provider.refresh(env, tokens, f, now);
    if (renewed) {
      tokens = renewed;
      await upsert(env, "social_accounts", "platform", [{ platform, ...tokenColumns(env, tokens) }], f);
    }
    const snap = await provider.fetch(tokens, f, now);
    const a = snap.account;
    await upsert(
      env,
      "social_accounts",
      "platform",
      [
        {
          platform,
          account_id: a.accountId ?? row.account_id,
          handle: a.handle,
          name: a.name,
          avatar_url: a.avatarUrl,
          followers: a.followers,
          following: a.following,
          posts_count: a.postsCount,
          total_views: a.totalViews,
          total_likes: a.totalLikes,
          extra: { sources: a.sources ?? null, onlineHours: a.onlineHours ?? null },
          synced_at: ts(now),
          sync_error: snap.warnings.length ? `Teilweise: ${snap.warnings.join(" · ").slice(0, 400)}` : null,
        },
      ],
      f,
    );
    for (let i = 0; i < snap.posts.length; i += 200) await upsert(env, "social_posts", "platform,post_id", snap.posts.slice(i, i + 200).map(postRow), f);
    // Daily numbers the platform reports, then today's follower count as its own
    // upsert, so neither overwrites the other's columns.
    await upsert(
      env,
      "social_days",
      "platform,day",
      snap.days.map((d) => ({ platform, day: d.day, views: d.views, watch_minutes: d.watchMinutes, followers_gained: d.followersGained, followers_lost: d.followersLost, reach: d.reach })),
      f,
    );
    if (a.followers !== null) await upsert(env, "social_days", "platform,day", [{ platform, day: isoDay(now), followers: a.followers }], f);
    const today = isoDay(now);
    const stamps = snap.posts.filter((p) => p.views !== null && now - p.publishedAt <= 60 * DAY_MS).map((p) => ({ platform, post_id: p.id, day: today, views: p.views }));
    await upsert(env, "social_post_days", "platform,post_id,day", stamps, f);
    return { posts: snap.posts.length, warnings: snap.warnings };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "unbekannter Fehler";
    if (msg !== "missing-migration") await upsert(env, "social_accounts", "platform", [{ platform, sync_error: msg.slice(0, 400), synced_at: ts(now) }], f).catch(() => undefined);
    throw e;
  }
}

/** Removes the stored access (revoking it where the platform allows); with `wipe` also every stored number. */
export async function disconnect(env: SocialEnv, platform: Platform, wipe: boolean, f: Fetch = fetch): Promise<void> {
  const rows = await db<AccountRow[]>(env, `social_accounts?platform=eq.${platform}&select=*`, {}, f);
  const tokens = rows[0] ? tokensOf(env, rows[0]) : null;
  if (tokens) await PROVIDERS[platform].revoke?.(env, tokens, f);
  if (wipe) {
    for (const table of ["social_post_days", "social_posts", "social_days", "social_accounts"]) await db(env, `${table}?platform=eq.${platform}`, { method: "DELETE", headers: { Prefer: "return=minimal" } }, f);
    return;
  }
  await upsert(env, "social_accounts", "platform", [{ platform, access_enc: null, refresh_enc: null, access_expires_at: null, refresh_expires_at: null, scopes: null, sync_error: null }], f);
}

interface PostRowDb {
  platform: Platform;
  post_id: string;
  published_at: string;
  title: string | null;
  caption: string | null;
  kind: PostKind;
  duration_s: number | null;
  permalink: string | null;
  thumb_url: string | null;
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
  reach: number | null;
  avg_watch_s: number | null;
  avg_view_pct: number | null;
  engaged_views: number | null;
  skip_rate: number | null;
  followers_gained: number | null;
  retention: number[] | null;
  updated_at: string;
}

/** Everything the dashboard shows, without any token. */
export async function loadData(env: SocialEnv, f: Fetch = fetch, now = Date.now()): Promise<SocialData> {
  const [accounts, posts, days, postDays] = await Promise.all([
    db<AccountRow[]>(env, `social_accounts?select=${PUBLIC_ACCOUNT_COLUMNS}`, {}, f),
    db<PostRowDb[]>(env, "social_posts?select=*&order=published_at.desc&limit=1000", {}, f),
    db<{ platform: Platform; day: string; followers: number | null; views: number | null; watch_minutes: number | null; followers_gained: number | null; followers_lost: number | null; reach: number | null }[]>(
      env,
      `social_days?select=*&day=gte.${isoDay(now - 400 * DAY_MS)}&order=day.asc`,
      {},
      f,
    ),
    db<{ platform: Platform; post_id: string; day: string; views: number | null }[]>(env, `social_post_days?select=*&day=gte.${isoDay(now - 60 * DAY_MS)}&limit=5000`, {}, f),
  ]);
  return {
    accounts: SOCIAL_PLATFORMS.map((platform) => {
      const r = accounts.find((a) => a.platform === platform);
      return {
        platform,
        configured: PROVIDERS[platform].configured(env),
        connected: Boolean(r?.access_enc),
        handle: r?.handle ?? null,
        name: r?.name ?? null,
        avatarUrl: r?.avatar_url ?? null,
        followers: r?.followers ?? null,
        following: r?.following ?? null,
        postsCount: r?.posts_count ?? null,
        totalViews: r?.total_views ?? null,
        totalLikes: r?.total_likes ?? null,
        connectedAt: ms(r?.connected_at ?? null),
        syncedAt: ms(r?.synced_at ?? null),
        syncError: r?.sync_error ?? null,
        sources: r?.extra?.sources ?? null,
        onlineHours: r?.extra?.onlineHours ?? null,
      };
    }),
    posts: posts.map((p) => ({
      platform: p.platform,
      id: p.post_id,
      publishedAt: Date.parse(p.published_at),
      title: p.title ?? "",
      caption: p.caption ?? "",
      kind: p.kind,
      durationS: p.duration_s,
      permalink: p.permalink,
      thumbUrl: p.thumb_url,
      views: p.views,
      likes: p.likes,
      comments: p.comments,
      shares: p.shares,
      saves: p.saves,
      reach: p.reach,
      avgWatchS: p.avg_watch_s,
      avgViewPct: p.avg_view_pct,
      engagedViews: p.engaged_views,
      skipRate: p.skip_rate,
      followersGained: p.followers_gained,
      retention: p.retention,
      updatedAt: Date.parse(p.updated_at),
    })),
    days: days.map((d) => ({ platform: d.platform, day: d.day, followers: d.followers, views: d.views, watchMinutes: d.watch_minutes, followersGained: d.followers_gained, followersLost: d.followers_lost, reach: d.reach })),
    postDays: postDays.map((d): SocialPostDay => ({ platform: d.platform, id: d.post_id, day: d.day, views: d.views })),
  };
}

/** Which platforms have app keys; works before the migration, so setup can be checked first. */
/** Vercel Cron authenticates with this secret; shorter than 16 characters counts as not set. */
export const cronSecretConfigured = (env: SocialEnv): boolean => (env.CRON_SECRET ?? "").length >= 16;

/** Result per connected platform ("ok <posts>" or the error); platforms nobody connected are left out. */
export async function syncAllConnected(env: SocialEnv): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  try {
    const data = await loadData(env);
    for (const p of SOCIAL_PLATFORMS) {
      if (!data.accounts.find((a) => a.platform === p)?.connected) continue;
      try {
        const r = await syncPlatform(env, p);
        out[p] = `ok ${r.posts}`;
      } catch (e) {
        out[p] = e instanceof Error ? e.message.slice(0, 120) : "failed";
      }
    }
  } catch (e) {
    out.error = e instanceof Error ? e.message.slice(0, 120) : "failed";
  }
  return out;
}

export function configStatus(env: SocialEnv): { tokenKey: boolean; database: boolean; cron: boolean; platforms: Record<Platform, boolean> } {
  return {
    tokenKey: tokenKeyConfigured(env),
    cron: cronSecretConfigured(env),
    database: supabaseServer(env) !== null,
    platforms: { youtube: youtube.configured(env), instagram: instagram.configured(env), tiktok: tiktok.configured(env) },
  };
}

/** The callback address the platforms send the user back to. */
export function redirectUriFor(env: SocialEnv, req: Request): string {
  if (env.SOCIAL_REDIRECT_URI) return env.SOCIAL_REDIRECT_URI;
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  const origin = host ? `${host.startsWith("localhost") ? "http" : "https"}://${host}` : new URL(req.url).origin;
  return `${origin}/api/social-callback`;
}

export const isPlatform = (v: unknown): v is Platform => typeof v === "string" && (SOCIAL_PLATFORMS as string[]).includes(v);
