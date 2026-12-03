// Daily sync of every connected platform, started by Vercel Cron (vercel.json).
// Vercel sends "Authorization: Bearer <CRON_SECRET>"; without that secret set on
// the server the endpoint does nothing.
import { safeEqual } from "./_admin.js";
import { cronSecretConfigured, syncAllConnected, type SocialEnv } from "./_social.js";

export const maxDuration = 300;

export async function GET(req: Request): Promise<Response> {
  const env = process.env as SocialEnv;
  if (!cronSecretConfigured(env) || !safeEqual(req.headers.get("authorization") ?? "", `Bearer ${env.CRON_SECRET}`)) return new Response(null, { status: 401 });
  return new Response(JSON.stringify(await syncAllConnected(env)), { status: 200, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
}
