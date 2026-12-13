// Anonymous visitor count: only well-formed steps from the app's own pages
// reach the database, bots are skipped, and the raw address never leaves the
// function (only a hash that the database salts per day).
import { afterEach, describe, expect, it, vi } from "vitest";

import { POST } from "../../api/hit";
import { POST as adminPOST } from "../../api/admin";
import { fingerprint, isBot, parseHit } from "../../api/_site";
import { issueToken, type AdminEnv } from "../../api/_admin";

const env: AdminEnv = { ADMIN_PASSWORD: "correct horse battery staple", SUPABASE_URL: "https://x.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "service-key" };
const BROWSER = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1";

const hit = (body: unknown, headers: Record<string, string> = {}) =>
  POST(
    new Request("https://endgameking.com/api/hit", {
      method: "POST",
      headers: { "Content-Type": "application/json", "user-agent": BROWSER, "x-forwarded-for": "203.0.113.7, 10.0.0.1", "sec-fetch-site": "same-origin", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );

afterEach(() => vi.unstubAllGlobals());

describe("hit parsing", () => {
  it.each([
    ['{"e":"visit","src":"TikTok!","d":"phone"}', { event: "visit", source: "tiktok", device: "phone" }],
    ['{"e":"signup","d":"fridge"}', { event: "signup", source: null, device: null }],
    ['{"e":"area-training","d":"phone"}', { event: "area-training", source: null, device: "phone" }],
    ['{"e":"run-crash","d":"phone"}', { event: "run-crash", source: null, device: "phone" }],
    ['{"e":"area-secret"}', null],
    ['{"e":"delete-all"}', null],
    ["not json", null],
    [`{"e":"visit","src":"${"x".repeat(600)}"}`, null],
  ])("%s", (text, want) => expect(parseHit(text)).toEqual(want));

  it("treats crawlers, previews and empty agents as bots", () => {
    expect(isBot(BROWSER)).toBe(false);
    for (const ua of [null, "", "Googlebot/2.1 (+http://www.google.com/bot.html)", "facebookexternalhit/1.1", "Mozilla/5.0 HeadlessChrome/120.0 Safari"]) expect(isBot(ua)).toBe(true);
  });
});

describe("hit endpoint", () => {
  it("passes a hash, never the address, to site_track and always answers 204", async () => {
    vi.stubGlobal("process", { env: { ...env } });
    const f = vi.fn(async () => new Response("", { status: 204 }));
    vi.stubGlobal("fetch", f);
    const r = await hit({ e: "landing", src: "tiktok", d: "phone" });
    expect(r.status).toBe(204);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://x.supabase.co/rest/v1/rpc/site_track");
    const body = String(init.body);
    expect(body).not.toContain("203.0.113.7");
    expect(JSON.parse(body)).toEqual({ p_fp: fingerprint("203.0.113.7", BROWSER, ""), p_event: "landing", p_source: "tiktok", p_device: "phone" });
  });

  it("ignores bots, other sites, bad bodies and a missing database, still with 204", async () => {
    vi.stubGlobal("process", { env: { ...env } });
    const f = vi.fn(async () => new Response("", { status: 204 }));
    vi.stubGlobal("fetch", f);
    expect((await hit({ e: "visit" }, { "user-agent": "Googlebot/2.1" })).status).toBe(204);
    expect((await hit({ e: "visit" }, { "sec-fetch-site": "cross-site" })).status).toBe(204);
    expect((await hit({ e: "nope" })).status).toBe(204);
    expect(f).not.toHaveBeenCalled();
    vi.stubGlobal("process", { env: {} });
    expect((await hit({ e: "visit" })).status).toBe(204);
    vi.stubGlobal("process", { env: { ...env } });
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("down"))));
    expect((await hit({ e: "visit" })).status).toBe(204);
  });
});

describe("admin funnel action", () => {
  it("asks admin_funnel only with a valid token and a known period", async () => {
    vi.stubGlobal("process", { env: { ...env } });
    const f = vi.fn(async () => new Response(JSON.stringify({ days: 30 }), { status: 200 }));
    vi.stubGlobal("fetch", f);
    const call = (body: unknown, auth?: string) =>
      adminPOST(new Request("https://endgameking.com/api/admin", { method: "POST", headers: { "Content-Type": "application/json", ...(auth ? { Authorization: `Bearer ${auth}` } : {}) }, body: JSON.stringify(body) }));
    expect((await call({ action: "funnel", days: 7 })).status).toBe(401);
    expect(f).not.toHaveBeenCalled();
    const { token } = issueToken(env);
    expect((await call({ action: "funnel", days: 7 }, token)).status).toBe(200);
    expect((await call({ action: "funnel", days: 99999 }, token)).status).toBe(200);
    const bodies = f.mock.calls.map((c) => JSON.parse(String((c as unknown as [string, RequestInit])[1].body)));
    expect(bodies).toEqual([{ p_days: 7 }, { p_days: 30 }]);
    expect(String((f.mock.calls[0] as unknown as [string])[0])).toMatch(/rpc\/admin_funnel$/);
    expect((await call({ action: "reliability", days: 90 }, token)).status).toBe(200);
    expect(String((f.mock.calls[2] as unknown as [string])[0])).toMatch(/rpc\/admin_reliability$/);
  });
});
