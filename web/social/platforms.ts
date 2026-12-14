// Publishing through each platform's official API, as the brand account the
// keys belong to. One post per call, no retries in a loop, no tricks around
// limits: a refused post fails the run and Tim gets the error.
import { createHmac, randomBytes } from "node:crypto";

import type { Platform, PlatformPost } from "./content";

/** A post ready to send: texts plus the images it needs (public URL + bytes). */
export interface Outgoing {
  post: PlatformPost;
  images: { url: string; bytes: () => Promise<Uint8Array<ArrayBuffer>>; alt: string }[];
  /** Reels: one vertical MP4 posted instead of the images (main post only). */
  video?: { url: string; bytes: () => Promise<Uint8Array<ArrayBuffer>>; alt: string };
}

export interface Published {
  id: string;
  url: string;
}

type Env = Record<string, string | undefined>;

/** Platforms whose keys are set and that SOCIAL_PLATFORMS_OFF ("facebook,x") does not switch off. */
export function enabledPlatforms(env: Env): Platform[] {
  const off = (env.SOCIAL_PLATFORMS_OFF ?? "").split(/[\s,]+/);
  return keyedPlatforms(env).filter((p) => !off.includes(p));
}

function keyedPlatforms(env: Env): Platform[] {
  const out: Platform[] = [];
  if (env.X_API_KEY && env.X_API_SECRET && env.X_ACCESS_TOKEN && env.X_ACCESS_SECRET) out.push("x");
  if (env.THREADS_ACCESS_TOKEN) out.push("threads");
  if (env.INSTAGRAM_PAGE_TOKEN && env.INSTAGRAM_USER_ID) out.push("instagram");
  if (env.BLUESKY_HANDLE && env.BLUESKY_APP_PASSWORD) out.push("bluesky");
  if (env.INSTAGRAM_PAGE_TOKEN && env.FACEBOOK_PAGE_ID) out.push("facebook");
  return out;
}

async function ok<T>(res: Response, what: string): Promise<T> {
  const text = await res.text();
  if (!res.ok) throw new Error(`${what}: HTTP ${res.status} ${text.slice(0, 400)}`);
  return (text ? JSON.parse(text) : {}) as T;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------------- X ----

const enc = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/** OAuth 1.0a header (user context); JSON and multipart bodies are not part of the signature. */
export function oauthHeader(method: string, url: string, env: Env, nonce = randomBytes(16).toString("hex"), timestamp = Math.floor(Date.now() / 1000).toString()): string {
  const params: Record<string, string> = {
    oauth_consumer_key: env.X_API_KEY!,
    oauth_nonce: nonce,
    oauth_signature_method: "HMAC-SHA1",
    oauth_timestamp: timestamp,
    oauth_token: env.X_ACCESS_TOKEN!,
    oauth_version: "1.0",
  };
  const u = new URL(url);
  const all = { ...params, ...Object.fromEntries(u.searchParams) };
  const paramStr = Object.keys(all)
    .sort()
    .map((k) => `${enc(k)}=${enc(all[k])}`)
    .join("&");
  const base = [method.toUpperCase(), enc(`${u.origin}${u.pathname}`), enc(paramStr)].join("&");
  const key = `${enc(env.X_API_SECRET!)}&${enc(env.X_ACCESS_SECRET!)}`;
  params.oauth_signature = createHmac("sha1", key).update(base).digest("base64");
  return "OAuth " + Object.keys(params).sort().map((k) => `${enc(k)}="${enc(params[k])}"`).join(", ");
}

const X_API = "https://api.x.com/2";

async function xMedia(env: Env, img: Outgoing["images"][number]): Promise<string> {
  const url = `${X_API}/media/upload`;
  const form = new FormData();
  form.append("media", new Blob([await img.bytes()], { type: "image/jpeg" }), "card.jpg");
  form.append("media_category", "tweet_image");
  const up = await ok<{ data: { id: string } }>(await fetch(url, { method: "POST", headers: { Authorization: oauthHeader("POST", url, env) }, body: form }), "X media upload");
  const metaUrl = `${X_API}/media/metadata`;
  await ok(
    await fetch(metaUrl, {
      method: "POST",
      headers: { Authorization: oauthHeader("POST", metaUrl, env), "Content-Type": "application/json" },
      body: JSON.stringify({ id: up.data.id, metadata: { alt_text: { text: img.alt.slice(0, 1000) } } }),
    }),
    "X alt text",
  );
  return up.data.id;
}

async function xTweet(env: Env, text: string, mediaIds: string[], replyTo?: string): Promise<string> {
  const url = `${X_API}/tweets`;
  const body: Record<string, unknown> = { text };
  if (mediaIds.length) body.media = { media_ids: mediaIds };
  if (replyTo) body.reply = { in_reply_to_tweet_id: replyTo };
  const res = await ok<{ data: { id: string } }>(
    await fetch(url, { method: "POST", headers: { Authorization: oauthHeader("POST", url, env), "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    "X post",
  );
  return res.data.id;
}

async function publishX(env: Env, out: Outgoing): Promise<Published> {
  const pick = (idx: number[]) => Promise.all(idx.map((i) => xMedia(env, out.images[i])));
  const id = await xTweet(env, out.post.main.text, await pick(out.post.main.images));
  // The link goes into a reply: X shows posts with links in the main post to fewer people.
  if (out.post.reply) await xTweet(env, out.post.reply.text, await pick(out.post.reply.images), id);
  return { id, url: `https://x.com/i/web/status/${id}` };
}

// ----------------------------------------------------------------- Threads ----

const THREADS_API = "https://graph.threads.net/v1.0";

async function graphPost<T>(base: string, path: string, params: Record<string, string>, what: string): Promise<T> {
  return ok<T>(await fetch(`${base}${path}`, { method: "POST", body: new URLSearchParams(params) }), what);
}

async function waitFinished(base: string, id: string, token: string, field: "status" | "status_code", what: string, tries = 12): Promise<void> {
  // Meta processes images (and videos, which take minutes) before they can be published; it asks clients to check, not to hammer.
  for (let i = 0; i < tries; i++) {
    const r = await ok<Record<string, string>>(await fetch(`${base}/${id}?fields=${field}&access_token=${encodeURIComponent(token)}`), `${what} status`);
    if (r[field] === "FINISHED") return;
    if (r[field] === "ERROR" || r[field] === "EXPIRED") throw new Error(`${what}: container ${r[field]}`);
    await sleep(5000);
  }
  throw new Error(`${what}: container not ready after ${tries * 5} s`);
}

async function threadsContainer(token: string, text: string, imgs: Outgoing["images"], replyTo?: string): Promise<string> {
  // Communities cannot be posted to through the API; the (single) topic tag puts a post into the topic's feed.
  const base = { access_token: token, ...(replyTo ? { reply_to_id: replyTo } : { topic_tag: "Chess" }) };
  if (imgs.length === 0) return (await graphPost<{ id: string }>(THREADS_API, "/me/threads", { ...base, media_type: "TEXT", text }, "Threads text")).id;
  if (imgs.length === 1) return (await graphPost<{ id: string }>(THREADS_API, "/me/threads", { ...base, media_type: "IMAGE", image_url: imgs[0].url, alt_text: imgs[0].alt, text }, "Threads image")).id;
  const children: string[] = [];
  for (const img of imgs) {
    const id = (await graphPost<{ id: string }>(THREADS_API, "/me/threads", { access_token: token, media_type: "IMAGE", image_url: img.url, alt_text: img.alt, is_carousel_item: "true" }, "Threads carousel item")).id;
    // A child still processing is "invalid" to the carousel (HTTP 400, subcode 4279004 on 2026-12-13).
    await waitFinished(THREADS_API, id, token, "status", "Threads carousel item");
    children.push(id);
  }
  return (await graphPost<{ id: string }>(THREADS_API, "/me/threads", { ...base, media_type: "CAROUSEL", children: children.join(","), text }, "Threads carousel")).id;
}

async function threadsPublish(token: string, container: string, tries = 12): Promise<string> {
  await waitFinished(THREADS_API, container, token, "status", "Threads", tries);
  return (await graphPost<{ id: string }>(THREADS_API, "/me/threads_publish", { access_token: token, creation_id: container }, "Threads publish")).id;
}

async function publishThreads(env: Env, out: Outgoing): Promise<Published> {
  const token = env.THREADS_ACCESS_TOKEN!;
  const pick = (idx: number[]) => idx.map((i) => out.images[i]);
  const v = out.video;
  const id = v
    ? await threadsPublish(token, (await graphPost<{ id: string }>(THREADS_API, "/me/threads", { access_token: token, media_type: "VIDEO", video_url: v.url, alt_text: v.alt, topic_tag: "Chess", text: out.post.main.text }, "Threads video")).id, 60)
    : await threadsPublish(token, await threadsContainer(token, out.post.main.text, pick(out.post.main.images)));
  if (out.post.reply) await threadsPublish(token, await threadsContainer(token, out.post.reply.text, pick(out.post.reply.images), id));
  const link = await ok<{ permalink?: string }>(await fetch(`${THREADS_API}/${id}?fields=permalink&access_token=${encodeURIComponent(token)}`), "Threads permalink");
  return { id, url: link.permalink ?? `https://www.threads.net/post/${id}` };
}

// --------------------------------------------------------------- Instagram ----

/** Graph API through Facebook Login for Business (the only login new Meta apps get). */
const igApi = (env: Env) => `https://graph.facebook.com/${env.META_GRAPH_VERSION ?? "v23.0"}`;

async function publishInstagram(env: Env, out: Outgoing): Promise<Published> {
  const api = igApi(env);
  const token = env.INSTAGRAM_PAGE_TOKEN!;
  const user = env.INSTAGRAM_USER_ID!;
  const imgs = out.post.main.images.map((i) => out.images[i]);
  let container: string;
  if (out.video) {
    container = (await graphPost<{ id: string }>(api, `/${user}/media`, { access_token: token, media_type: "REELS", video_url: out.video.url, caption: out.post.main.text, share_to_feed: "true" }, "Instagram reel")).id;
  } else if (imgs.length === 1) {
    container = (await graphPost<{ id: string }>(api, `/${user}/media`, { access_token: token, image_url: imgs[0].url, alt_text: imgs[0].alt, caption: out.post.main.text }, "Instagram image")).id;
  } else {
    const children: string[] = [];
    for (const img of imgs) {
      children.push((await graphPost<{ id: string }>(api, `/${user}/media`, { access_token: token, image_url: img.url, alt_text: img.alt, is_carousel_item: "true" }, "Instagram carousel item")).id);
    }
    container = (await graphPost<{ id: string }>(api, `/${user}/media`, { access_token: token, media_type: "CAROUSEL", children: children.join(","), caption: out.post.main.text }, "Instagram carousel")).id;
  }
  await waitFinished(api, container, token, "status_code", "Instagram", out.video ? 60 : 12);
  const id = (await graphPost<{ id: string }>(api, `/${user}/media_publish`, { access_token: token, creation_id: container }, "Instagram publish")).id;
  const link = await ok<{ permalink?: string }>(await fetch(`${api}/${id}?fields=permalink&access_token=${encodeURIComponent(token)}`), "Instagram permalink");
  return { id, url: link.permalink ?? `https://www.instagram.com/` };
}

// ----------------------------------------------------------------- Bluesky ----

const BSKY = "https://bsky.social/xrpc";

/** Link facets: Bluesky only makes a URL clickable when the post marks its UTF-8 byte range. */
export function linkFacets(text: string): { index: { byteStart: number; byteEnd: number }; features: { $type: string; uri: string }[] }[] {
  const out = [];
  const bytes = (s: string) => Buffer.byteLength(s, "utf8");
  for (const m of text.matchAll(/https?:\/\/\S+/g)) {
    const start = bytes(text.slice(0, m.index));
    out.push({ index: { byteStart: start, byteEnd: start + bytes(m[0]) }, features: [{ $type: "app.bsky.richtext.facet#link", uri: m[0] }] });
  }
  return out;
}

async function publishBluesky(env: Env, out: Outgoing): Promise<Published> {
  const session = await ok<{ accessJwt: string; did: string; handle: string }>(
    await fetch(`${BSKY}/com.atproto.server.createSession`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ identifier: env.BLUESKY_HANDLE, password: env.BLUESKY_APP_PASSWORD }) }),
    "Bluesky login",
  );
  const auth = { Authorization: `Bearer ${session.accessJwt}` };
  const embed = async (idx: number[]) => {
    if (!idx.length) return undefined;
    const images = [];
    for (const i of idx) {
      const img = out.images[i];
      const up = await ok<{ blob: unknown }>(await fetch(`${BSKY}/com.atproto.repo.uploadBlob`, { method: "POST", headers: { ...auth, "Content-Type": "image/jpeg" }, body: await img.bytes() }), "Bluesky image upload");
      images.push({ alt: img.alt.slice(0, 1000), image: up.blob, aspectRatio: { width: 1080, height: 1350 } });
    }
    return { $type: "app.bsky.embed.images", images };
  };
  // A reel's video goes up as a blob like a picture; Bluesky's app view transcodes it.
  const videoEmbed = async () => {
    const v = out.video!;
    const up = await ok<{ blob: unknown }>(await fetch(`${BSKY}/com.atproto.repo.uploadBlob`, { method: "POST", headers: { ...auth, "Content-Type": "video/mp4" }, body: await v.bytes() }), "Bluesky video upload");
    return { $type: "app.bsky.embed.video", video: up.blob, alt: v.alt.slice(0, 1000), aspectRatio: { width: 1080, height: 1920 } };
  };
  const create = async (text: string, idx: number[], reply?: unknown, video = false) =>
    ok<{ uri: string; cid: string }>(
      await fetch(`${BSKY}/com.atproto.repo.createRecord`, {
        method: "POST",
        headers: { ...auth, "Content-Type": "application/json" },
        body: JSON.stringify({
          repo: session.did,
          collection: "app.bsky.feed.post",
          record: { $type: "app.bsky.feed.post", text, createdAt: new Date().toISOString(), langs: ["en"], facets: linkFacets(text), embed: video ? await videoEmbed() : await embed(idx), ...(reply ? { reply } : {}) },
        }),
      }),
      "Bluesky post",
    );
  const root = await create(out.post.main.text, out.post.main.images, undefined, !!out.video);
  if (out.post.reply) await create(out.post.reply.text, out.post.reply.images, { root, parent: root });
  return { id: root.uri, url: `https://bsky.app/profile/${session.handle}/post/${root.uri.split("/").pop()}` };
}

// ---------------------------------------------------------------- Facebook ----

/** Page post with the same page token Instagram uses (needs pages_manage_posts). */
async function publishFacebook(env: Env, out: Outgoing): Promise<Published> {
  const api = igApi(env);
  const token = env.INSTAGRAM_PAGE_TOKEN!;
  const page = env.FACEBOOK_PAGE_ID!;
  const imgs = out.post.main.images.map((i) => out.images[i]);
  const text = out.post.main.text;
  let id: string;
  if (out.video) {
    id = (await graphPost<{ id: string }>(api, `/${page}/videos`, { access_token: token, file_url: out.video.url, description: text }, "Facebook video")).id;
  } else if (imgs.length === 1) {
    id = (await graphPost<{ post_id?: string; id: string }>(api, `/${page}/photos`, { access_token: token, url: imgs[0].url, caption: text }, "Facebook photo")).post_id!;
  } else {
    const media: string[] = [];
    for (const img of imgs) media.push((await graphPost<{ id: string }>(api, `/${page}/photos`, { access_token: token, url: img.url, published: "false" }, "Facebook photo upload")).id);
    const attached = Object.fromEntries(media.map((m, i) => [`attached_media[${i}]`, JSON.stringify({ media_fbid: m })]));
    id = (await graphPost<{ id: string }>(api, `/${page}/feed`, { access_token: token, message: text, ...attached }, "Facebook post")).id;
  }
  // Links and solutions go into a comment, like on Threads.
  if (out.post.reply) await graphPost(api, `/${id}/comments`, { access_token: token, message: out.post.reply.text }, "Facebook comment");
  return { id, url: `https://www.facebook.com/${id}` };
}

// ------------------------------------------------------------------ shared ----

const PUBLISHERS: Record<Platform, (env: Env, out: Outgoing) => Promise<Published>> = {
  x: publishX,
  threads: publishThreads,
  instagram: publishInstagram,
  bluesky: publishBluesky,
  facebook: publishFacebook,
};

/** Posts to one platform; `dry` only describes the calls. */
export async function publish(platform: Platform, env: Env, out: Outgoing, dry: boolean): Promise<Published> {
  if (dry) {
    const parts = [out.post.main, out.post.reply].filter(Boolean).map((p, i) => `${i === 0 && out.video ? "a video" : `${p!.images.length} image(s)`}, ${p!.text.length} chars`);
    console.log(`[dry] ${platform}: would post ${parts.join(" + reply ")}`);
    return { id: "dry-run", url: `dry-run:${platform}` };
  }
  return PUBLISHERS[platform](env, out);
}

// ----------------------------------------------------------------- tokens ----

/** Threads long-lived tokens last 60 days; a refresh (token at least a day old) gives 60 new days. */
export async function refreshThreadsToken(token: string): Promise<{ token: string; expiresInDays: number }> {
  const r = await ok<{ access_token: string; expires_in: number }>(
    await fetch(`https://graph.threads.net/refresh_access_token?grant_type=th_refresh_token&access_token=${encodeURIComponent(token)}`),
    "Threads token refresh",
  );
  return { token: r.access_token, expiresInDays: Math.round(r.expires_in / 86400) };
}

/** Checks that the Instagram page token still works (page tokens from a long-lived user token do not expire). */
export async function checkInstagram(env: Env): Promise<void> {
  await ok(await fetch(`${igApi(env)}/${env.INSTAGRAM_USER_ID}?fields=username&access_token=${encodeURIComponent(env.INSTAGRAM_PAGE_TOKEN!)}`), "Instagram token check");
}

/** One-time setup: short-lived user token (Graph API Explorer) -> page token that does not expire + Instagram account id. */
export async function metaSetup(env: Env, userToken: string): Promise<{ page: string; pageToken: string; igUserId: string }[]> {
  const api = igApi(env);
  const long = await ok<{ access_token: string }>(
    await fetch(`${api}/oauth/access_token?grant_type=fb_exchange_token&client_id=${env.INSTAGRAM_APP_ID}&client_secret=${env.INSTAGRAM_APP_SECRET}&fb_exchange_token=${encodeURIComponent(userToken)}`),
    "Meta token exchange",
  );
  const pages = await ok<{ data: { name: string; access_token: string; instagram_business_account?: { id: string } }[] }>(
    await fetch(`${api}/me/accounts?fields=name,access_token,instagram_business_account&access_token=${encodeURIComponent(long.access_token)}`),
    "Meta pages",
  );
  return pages.data.filter((p) => p.instagram_business_account).map((p) => ({ page: p.name, pageToken: p.access_token, igUserId: p.instagram_business_account!.id }));
}
