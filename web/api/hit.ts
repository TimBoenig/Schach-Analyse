// Anonymous visitor count: POST /api/hit {e, src?, d?} → 204, always.
// See api/_site.ts and the privacy notice (section "Anonyme Besuchszählung").
// No cookies are read or set, nothing about the visitor is sent back, and the
// answer is the same whether the count was kept or not.
import { isBot, fingerprint, MAX_BODY, parseHit, recordHit } from "./_site.js";
import type { AdminEnv } from "./_admin.js";

const done = (): Response => new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });

export async function POST(req: Request): Promise<Response> {
  const ua = req.headers.get("user-agent");
  if (isBot(ua)) return done();
  // Only the app's own pages count; a form or script elsewhere cannot add numbers through a visitor's browser.
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return done();
  const length = Number(req.headers.get("content-length") ?? "0");
  if (length > MAX_BODY) return done();
  const hit = parseHit(await req.text().catch(() => ""));
  if (!hit) return done();
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || req.headers.get("x-real-ip") || "";
  if (!ip) return done();
  const lang = (req.headers.get("accept-language") ?? "").slice(0, 64);
  await recordHit(process.env as AdminEnv, hit, fingerprint(ip, ua as string, lang)).catch(() => false);
  return done();
}
