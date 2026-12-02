// Daily sync of every connected platform, started by Vercel Cron (vercel.json).
// Vercel sends "Authorization: Bearer <CRON_SECRET>"; without that secret set on
// the server the endpoint does nothing.
import { safeEqual } from "./_admin.js";
import { loadData, SOCIAL_PLATFORMS, syncPlatform, type SocialEnv } from "./_social.js";

export const maxDuration = 300;

export async function GET(req: Request): Promise<Response> {
  const env = process.env as SocialEnv;
  const secret = env.CRON_SECRET ?? "";
  if (secret.length < 16 || !safeEqual(req.headers.get("authorization") ?? "", `Bearer ${secret}`)) return new Response(null, { status: 401 });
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
  return new Response(JSON.stringify(out), { status: 200, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
}
