// EndGameKing Plus on the server: Stripe Checkout, the Stripe webhook and the
// two legal buttons, cancel (§ 312k BGB) and withdraw (§ 356a BGB). Everything
// stays off until PLUS_ENABLED=1 is set on the server; no Stripe library, the
// few calls go straight to the REST API.
// Env: PLUS_ENABLED, STRIPE_SECRET_KEY, STRIPE_PRICE_ID, STRIPE_WEBHOOK_SECRET,
// SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY, RESEND_API_KEY, CONTACT_TO (optional).
import { createHmac } from "node:crypto";

import { safeEqual, supabaseServer, type AdminEnv } from "./_admin.js";

export interface PlusEnv extends AdminEnv {
  PLUS_ENABLED?: string;
  STRIPE_SECRET_KEY?: string;
  STRIPE_PRICE_ID?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  RESEND_API_KEY?: string;
  CONTACT_TO?: string;
}

export const plusOn = (env: PlusEnv) => env.PLUS_ENABLED === "1";

const SUPPORT = "support@endgameking.com";
const FROM = "EndGameKing <kontakt@endgameking.com>";
const SITE = "https://endgameking.com";
export const WITHDRAW_DAYS = 14;
const EMAIL = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;

export const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

// ---- Stripe ----

export async function stripe(env: PlusEnv, path: string, params: Record<string, string> = {}, method = "POST"): Promise<Record<string, unknown>> {
  const r = await fetch(`https://api.stripe.com/v1/${path}`, {
    method,
    headers: { Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: method === "GET" ? undefined : new URLSearchParams(params).toString(),
  });
  const body = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  if (!r.ok) throw new Error(`stripe ${r.status}`);
  return body;
}

/** Checks the Stripe-Signature header (t=…,v1=…): HMAC-SHA256 of "t.payload", at most 5 minutes old. */
export function verifyStripe(payload: string, header: string | null, secret: string, nowSec = Date.now() / 1000): boolean {
  const parts = (header ?? "").split(",").map((p) => p.trim().split("="));
  const t = Number(parts.find(([k]) => k === "t")?.[1]);
  if (!secret || !Number.isFinite(t) || Math.abs(nowSec - t) > 300) return false;
  const want = createHmac("sha256", secret).update(`${t}.${payload}`).digest("hex");
  return parts.some(([k, v]) => k === "v1" && typeof v === "string" && safeEqual(v, want));
}

export interface PlusRow {
  user_id?: string;
  email?: string;
  stripe_customer?: string;
  stripe_subscription?: string;
  status?: string;
  current_period_end?: string | null;
  cancel_at_period_end?: boolean;
  created_at?: string;
  updated_at?: string;
}

const str = (v: unknown) => (typeof v === "string" ? v : undefined);
const iso = (sec: unknown) => (typeof sec === "number" ? new Date(sec * 1000).toISOString() : null);

/** What a Stripe event changes in plus_subscriptions, or null for events we ignore. */
export function changeOf(event: { type?: string; data?: { object?: Record<string, unknown> } }): { upsert: PlusRow } | { sub: string; patch: PlusRow } | null {
  const o = event.data?.object ?? {};
  if (event.type === "checkout.session.completed") {
    const user = str(o.client_reference_id);
    const details = (o.customer_details ?? {}) as Record<string, unknown>;
    if (!user || o.mode !== "subscription") return null;
    return { upsert: { user_id: user, email: str(details.email) ?? str(o.customer_email) ?? "", stripe_customer: str(o.customer), stripe_subscription: str(o.subscription), status: "active" } };
  }
  if (event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") {
    const id = str(o.id);
    if (!id) return null;
    // Newer API versions keep the period end on the subscription item.
    const item = ((o.items as { data?: Record<string, unknown>[] } | undefined)?.data ?? [])[0] ?? {};
    return {
      sub: id,
      patch: {
        status: event.type === "customer.subscription.deleted" ? "canceled" : (str(o.status) ?? "active"),
        current_period_end: iso(o.current_period_end ?? item.current_period_end),
        cancel_at_period_end: o.cancel_at_period_end === true,
      },
    };
  }
  return null;
}

// ---- Supabase (service role) ----

/** The signed-in account behind a browser access token, checked by Supabase itself. */
export async function userOf(env: PlusEnv, token: string | null): Promise<{ id: string; email: string } | null> {
  const sb = supabaseServer(env);
  if (!sb || !token) return null;
  const r = await fetch(`${sb.base}/auth/v1/user`, { headers: { apikey: sb.key, Authorization: `Bearer ${token}` } }).catch(() => null);
  if (!r?.ok) return null;
  const u = (await r.json()) as { id?: unknown; email?: unknown };
  return typeof u.id === "string" ? { id: u.id, email: typeof u.email === "string" ? u.email : "" } : null;
}

export async function table(env: PlusEnv, query: string, init: RequestInit = {}): Promise<PlusRow[]> {
  const sb = supabaseServer(env);
  if (!sb) throw new Error("supabase not configured");
  const r = await fetch(`${sb.base}/rest/v1/plus_subscriptions?${query}`, {
    ...init,
    headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}`, "Content-Type": "application/json", Prefer: "return=representation,resolution=merge-duplicates" },
  });
  if (!r.ok) throw new Error(`supabase ${r.status}`);
  return (await r.json().catch(() => [])) as PlusRow[];
}

export const rowOf = async (env: PlusEnv, userId: string) => (await table(env, `select=*&user_id=eq.${encodeURIComponent(userId)}`))[0] ?? null;

// ---- Cancel and withdraw ----

export interface Declaration {
  kind: "cancel" | "withdraw";
  name: string;
  email: string;
  /** Free text that identifies the contract, e.g. the account address. */
  contract: string;
  /** Cancel only: ordinary (end of the period) or extraordinary (with reason). */
  mode?: "ordentlich" | "ausserordentlich";
  reason?: string;
}

const line = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\r\n]+/g, " ").trim().slice(0, max) : "");

/** Checks a cancel or withdraw form; a string names the faulty field. Withdrawals never carry a reason (§ 356a BGB). */
export function parseDeclaration(text: string): Declaration | "name" | "email" | "reason" | "bad" {
  let b: Record<string, unknown>;
  try {
    b = JSON.parse(text) as Record<string, unknown>;
  } catch {
    return "bad";
  }
  if (!b || typeof b !== "object" || (b.action !== "cancel" && b.action !== "withdraw")) return "bad";
  const name = line(b.name, 100);
  const email = line(b.email, 254);
  if (!name) return "name";
  if (!EMAIL.test(email)) return "email";
  const d: Declaration = { kind: b.action, name, email, contract: line(b.contract, 200) || email };
  if (d.kind === "cancel") {
    d.mode = b.mode === "ausserordentlich" ? "ausserordentlich" : "ordentlich";
    if (d.mode === "ausserordentlich") {
      d.reason = typeof b.reason === "string" ? b.reason.trim().slice(0, 2000) : "";
      if (!d.reason) return "reason";
    }
  }
  return d;
}

const berlin = (d: Date) => d.toLocaleString("de-DE", { timeZone: "Europe/Berlin", dateStyle: "long", timeStyle: "short" });

/** Receipt for the customer (§ 312k Abs. 4, § 356a BGB): content, date and time; a withdrawal receipt confirms receipt only. */
export function receiptText(d: Declaration, at: Date, endsAt: Date | null): string {
  const head = [`Name: ${d.name}`, `E-Mail: ${d.email}`, `Vertrag: EndGameKing Plus (${d.contract})`, `Eingegangen am: ${berlin(at)} Uhr`];
  if (d.kind === "withdraw")
    return [
      "Hallo,",
      "",
      "wir bestätigen den Eingang deines Widerrufs mit diesem Inhalt:",
      "",
      ...head,
      "Erklärung: Ich widerrufe den Vertrag über EndGameKing Plus.",
      "",
      "Diese Nachricht bestätigt nur den Eingang. Wir melden uns, sobald wir den Widerruf bearbeitet haben.",
      "",
      "EndGameKing",
    ].join("\n");
  return [
    "Hallo,",
    "",
    "wir bestätigen deine Kündigung mit diesem Inhalt:",
    "",
    ...head,
    `Art: ${d.mode === "ausserordentlich" ? `außerordentliche Kündigung, Grund: ${d.reason}` : "ordentliche Kündigung zum nächstmöglichen Zeitpunkt"}`,
    `Wirksam zum: ${endsAt ? `${berlin(endsAt)} Uhr` : d.mode === "ausserordentlich" ? "sofort nach Prüfung des Grundes" : "Ende des laufenden Abrechnungszeitraums"}`,
    "",
    "Bis dahin bleibt Plus für dich aktiv. Danke, dass du EndGameKing Plus genutzt hast.",
    "",
    "EndGameKing",
  ].join("\n");
}

export async function mail(env: PlusEnv, to: string, subject: string, text: string, replyTo?: string): Promise<boolean> {
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: FROM, to: [to], subject, text, ...(replyTo ? { reply_to: replyTo } : {}) }),
  }).catch(() => null);
  return Boolean(r?.ok);
}

export const operatorOf = (env: PlusEnv) => env.CONTACT_TO || SUPPORT;
export const siteUrl = SITE;
