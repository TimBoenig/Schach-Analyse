// Hourly kick for the social posts (Tim, 2026-12-13): GitHub drops or delays its own scheduled runs by hours,
// so Vercel Cron (one daily entry per hour in vercel.json, allowed on every plan) starts the workflow instead.
// The workflow still decides everything: drafts once a day, a post only when a slot is due and a draft is
// approved or its 4-hour veto window has passed. Needs CRON_SECRET and SOCIAL_DISPATCH_TOKEN (fine-grained,
// this repository only, "Actions: read and write"); without the token it does nothing.
import { safeEqual } from "./_admin.js";
import { cronSecretConfigured, type SocialEnv } from "./_social.js";

type Env = SocialEnv & { SOCIAL_DISPATCH_TOKEN?: string; SOCIAL_REPO?: string };

/** Which workflow command the run at this UTC hour starts: drafts at 06 (fallback 09), posting checks 07-22. */
export function tickCommand(hourUtc: number): "draft" | "publish" | null {
  if (hourUtc === 6 || hourUtc === 9) return "draft";
  return hourUtc >= 7 && hourUtc <= 22 ? "publish" : null;
}

export async function GET(req: Request): Promise<Response> {
  const env = process.env as Env;
  if (!cronSecretConfigured(env) || !safeEqual(req.headers.get("authorization") ?? "", `Bearer ${env.CRON_SECRET}`)) return new Response(null, { status: 401 });
  const command = tickCommand(new Date().getUTCHours());
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
  if (!command) return json({ skipped: "no job this hour" });
  if (!env.SOCIAL_DISPATCH_TOKEN) return json({ skipped: "SOCIAL_DISPATCH_TOKEN not set" });
  const repo = env.SOCIAL_REPO ?? "TimBoenig/Schach-Analyse";
  const res = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/social.yml/dispatches`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.SOCIAL_DISPATCH_TOKEN}`, Accept: "application/vnd.github+json", "User-Agent": "endgameking-social-tick" },
    body: JSON.stringify({ ref: "master", inputs: { command, timed: true } }),
  });
  // A 5xx makes Vercel's cron log show the failure; GitHub's own schedule stays as the backup.
  if (!res.ok) return json({ command, error: `GitHub HTTP ${res.status} ${(await res.text()).slice(0, 300)}` }, 502);
  return json({ command, dispatched: true });
}
