// Where Google, Instagram and TikTok send the browser back after the login:
// GET /api/social-callback?code=…&state=…  (register exactly this address in each developer app).
// The state is an encrypted, expiring blob the server made for an admin
// (api/social.ts "connect"), so nobody else can attach an account here.
// The browser is sent back to the dashboard with only "ok" or a short reason.
import { exchangeCode, readState, SocialError, type SocialEnv } from "./_social.js";

const back = (req: Request, params: Record<string, string>): Response => {
  const url = new URL(req.url);
  const q = new URLSearchParams(params).toString();
  return new Response(null, { status: 302, headers: { Location: `${url.origin}/?${q}#/admin/social/verbindungen`, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
};

export async function GET(req: Request): Promise<Response> {
  const env = process.env as SocialEnv;
  const url = new URL(req.url);
  const state = readState(env, url.searchParams.get("state"));
  if (!state) return back(req, { social: "error", reason: "state" });
  // The user cancelled on the platform's page.
  if (url.searchParams.get("error") || !url.searchParams.get("code")) return back(req, { social: "error", p: state.p, reason: "denied" });
  try {
    await exchangeCode(env, state.p, url.searchParams.get("code") as string, state.r);
    return back(req, { social: "ok", p: state.p });
  } catch (e) {
    const reason = e instanceof SocialError && e.message === "missing-migration" ? "migration" : "exchange";
    return back(req, { social: "error", p: state.p, reason });
  }
}
