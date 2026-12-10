// Vercel function behind the social media dashboard (admin only): POST /api/social
//   {action:"status"}                    → which keys/platforms the server has
//   {action:"reddit-scan", subs}         → new posts of those subreddits (read-only)
//   {action:"data"}                      → accounts, posts, daily numbers (no tokens)
//   {action:"connect", platform}         → {url} to the platform's login page
//   {action:"sync", platform}            → fetches the platform now
//   {action:"disconnect", platform, wipe?} → forgets the access (and with wipe the numbers)
// Every action needs the admin token (Authorization: Bearer …). No CORS headers.
import { bearer, passwordConfigured, verifyToken } from "./_admin.js";
import { cleanSubs, scan, type RedditEnv } from "./_reddit.js";
import { authorizeUrl, configStatus, cronSecretConfigured, disconnect, syncAllConnected, isPlatform, loadData, redirectUriFor, SocialError, syncPlatform, tokenKeyConfigured, type SocialEnv } from "./_social.js";

/** A sync fetches up to a few hundred posts; give it room. */
export const maxDuration = 120;

const json = (status: number, body: unknown): Response => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

const failure = (e: unknown): Response => {
  if (e instanceof SocialError) return e.message === "missing-migration" ? json(501, { error: "missing-migration" }) : json(e.status, { error: "failed", detail: e.message });
  return json(502, { error: "failed", detail: e instanceof Error ? e.message.slice(0, 160) : "unknown" });
};

export async function POST(req: Request): Promise<Response> {
  const env = process.env as SocialEnv & RedditEnv;
  if (!passwordConfigured(env)) return json(503, { error: "not-configured" });
  if (!verifyToken(env, bearer(req.headers.get("authorization")))) return json(401, { error: "unauthorized" });
  let body: { action?: unknown; platform?: unknown; wipe?: unknown; subs?: unknown } = {};
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return json(400, { error: "bad-request" });
  }
  try {
    if (body.action === "reddit-scan") {
      const subs = cleanSubs(body.subs);
      return subs.length ? json(200, await scan(env, subs)) : json(400, { error: "bad-request" });
    }
    if (body.action === "status") return json(200, configStatus(env));
    if (body.action === "data") return json(200, await loadData(env));
    // Manual run of exactly what the daily cron does, so the setup can be checked without waiting for 4:15 UTC.
    if (body.action === "cron-test") return json(200, { cron: cronSecretConfigured(env), results: await syncAllConnected(env) });
    if (!isPlatform(body.platform)) return json(400, { error: "bad-request" });
    if (!tokenKeyConfigured(env)) return json(503, { error: "failed", detail: "SOCIAL_TOKEN_KEY fehlt oder ist kürzer als 32 Zeichen." });
    if (body.action === "connect") return json(200, { url: authorizeUrl(env, body.platform, redirectUriFor(env, req)) });
    if (body.action === "sync") return json(200, await syncPlatform(env, body.platform));
    if (body.action === "disconnect") {
      await disconnect(env, body.platform, body.wipe === true);
      return json(200, { ok: true });
    }
  } catch (e) {
    return failure(e);
  }
  return json(400, { error: "bad-request" });
}
