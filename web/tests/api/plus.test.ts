// EndGameKing Plus server: off by default, signed Stripe events only, the legal cancel/withdraw forms and their receipts.
import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";

import { POST } from "../../api/plus";
import { POST as HOOK } from "../../api/plus-webhook";
import { changeOf, parseDeclaration, receiptText, verifyStripe } from "../../api/_plus";
import { json, mockFetch } from "./helpers";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const req = (path: string, body: string, headers: Record<string, string> = {}) =>
  new Request(`https://endgameking.com${path}`, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body });

describe("plus switch", () => {
  it("answers 404 everywhere while PLUS_ENABLED is not set", async () => {
    expect((await POST(req("/api/plus", '{"action":"checkout"}'))).status).toBe(404);
    expect((await HOOK(req("/api/plus-webhook", "{}"))).status).toBe(404);
  });
});

describe("declarations", () => {
  it.each([
    [{ action: "cancel", name: "Ann", email: "ann@x.de" }, { kind: "cancel", name: "Ann", email: "ann@x.de", contract: "ann@x.de", mode: "ordentlich" }],
    [{ action: "cancel", name: "Ann", email: "ann@x.de", mode: "ausserordentlich" }, "reason"],
    [{ action: "withdraw", name: "Ann", email: "ann@x.de", reason: "egal" }, { kind: "withdraw", name: "Ann", email: "ann@x.de", contract: "ann@x.de" }],
    [{ action: "withdraw", name: "", email: "ann@x.de" }, "name"],
    [{ action: "cancel", name: "Ann", email: "ann@x.de\nBcc: y@z.de" }, "email"],
    [{ action: "checkout" }, "bad"],
  ])("%j", (body, want) => expect(parseDeclaration(JSON.stringify(body))).toEqual(want));

  it("a withdrawal receipt confirms receipt only, a cancel receipt names the end", () => {
    const at = new Date("2026-12-20T10:00:00Z");
    const w = receiptText({ kind: "withdraw", name: "Ann", email: "a@x.de", contract: "a@x.de" }, at, null);
    expect(w).toContain("bestätigt nur den Eingang");
    expect(w).toContain("20. Dezember 2026 um 11:00");
    const c = receiptText({ kind: "cancel", name: "Ann", email: "a@x.de", contract: "a@x.de", mode: "ordentlich" }, at, new Date("2027-01-20T10:00:00Z"));
    expect(c).toContain("Wirksam zum: 20. Januar 2027");
  });

  it("cancels at Stripe for the signed-in owner and mails customer and operator", async () => {
    vi.stubEnv("PLUS_ENABLED", "1");
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test");
    vi.stubEnv("SUPABASE_URL", "https://sb.test");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service");
    const calls = mockFetch((url) => {
      if (url.pathname === "/auth/v1/user") return json({ id: "u1", email: "ann@x.de" });
      if (url.pathname === "/rest/v1/plus_subscriptions") return json([{ user_id: "u1", stripe_subscription: "sub_1", status: "active", created_at: "2026-12-01T00:00:00Z" }]);
      if (url.hostname === "api.stripe.com") return json({ items: { data: [{ current_period_end: 1800000000 }] } });
      return json({ id: "m" });
    });
    const r = await POST(req("/api/plus", JSON.stringify({ action: "cancel", name: "Ann", email: "ann@x.de" }), { authorization: "Bearer tok", "x-forwarded-for": "203.0.113.5" }));
    expect(r.status).toBe(200);
    const stripeCall = calls.find((c) => c.url.hostname === "api.stripe.com")!;
    expect(stripeCall.url.pathname).toBe("/v1/subscriptions/sub_1");
    expect(String(stripeCall.init?.body)).toBe("cancel_at_period_end=true");
    const mails = calls.filter((c) => c.url.hostname === "api.resend.com").map((c) => JSON.parse(String(c.init?.body)));
    expect(mails.map((m) => m.to[0])).toEqual(["ann@x.de", "support@endgameking.com"]);
    expect(mails[1].text).toContain("Nichts weiter zu tun");
  });

  it("without login nothing happens at Stripe, the operator gets a to-do", async () => {
    vi.stubEnv("PLUS_ENABLED", "1");
    vi.stubEnv("RESEND_API_KEY", "re_test");
    const calls = mockFetch(() => json({ id: "m" }));
    const r = await POST(req("/api/plus", JSON.stringify({ action: "withdraw", name: "Ann", email: "ann@x.de" }), { "x-forwarded-for": "203.0.113.6" }));
    expect(r.status).toBe(200);
    expect(calls.some((c) => c.url.hostname === "api.stripe.com")).toBe(false);
    expect(JSON.parse(String(calls[1].init?.body)).text).toContain("NICHT automatisch");
  });
});

describe("stripe webhook", () => {
  const secret = "whsec_test";
  const sign = (payload: string, t = Math.floor(Date.now() / 1000)) => `t=${t},v1=${createHmac("sha256", secret).update(`${t}.${payload}`).digest("hex")}`;

  it("accepts only fresh, correctly signed payloads", () => {
    expect(verifyStripe("{}", sign("{}"), secret)).toBe(true);
    expect(verifyStripe("{}", sign("{ }"), secret)).toBe(false);
    expect(verifyStripe("{}", sign("{}", 1000), secret)).toBe(false);
    expect(verifyStripe("{}", null, secret)).toBe(false);
  });

  it("maps checkout and subscription events to table changes", () => {
    expect(changeOf({ type: "checkout.session.completed", data: { object: { mode: "subscription", client_reference_id: "u1", customer: "cus_1", subscription: "sub_1", customer_details: { email: "a@x.de" } } } })).toEqual({
      upsert: { user_id: "u1", email: "a@x.de", stripe_customer: "cus_1", stripe_subscription: "sub_1", status: "active" },
    });
    expect(changeOf({ type: "customer.subscription.deleted", data: { object: { id: "sub_1", items: { data: [{ current_period_end: 0 }] } } } })).toEqual({
      sub: "sub_1",
      patch: { status: "canceled", current_period_end: "1970-01-01T00:00:00.000Z", cancel_at_period_end: false },
    });
    expect(changeOf({ type: "invoice.paid", data: { object: {} } })).toBeNull();
  });

  it("stores a signed event and refuses an unsigned one", async () => {
    vi.stubEnv("PLUS_ENABLED", "1");
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", secret);
    vi.stubEnv("SUPABASE_URL", "https://sb.test");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service");
    const calls = mockFetch(() => json([]));
    const payload = JSON.stringify({ type: "customer.subscription.updated", data: { object: { id: "sub_1", status: "active", cancel_at_period_end: true } } });
    expect((await HOOK(req("/api/plus-webhook", payload))).status).toBe(400);
    expect((await HOOK(req("/api/plus-webhook", payload, { "stripe-signature": sign(payload) }))).status).toBe(200);
    expect(calls[0].url.search).toBe("?stripe_subscription=eq.sub_1");
    expect(calls[0].init?.method).toBe("PATCH");
  });
});
