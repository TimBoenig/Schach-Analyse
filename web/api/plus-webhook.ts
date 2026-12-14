// POST /api/plus-webhook: Stripe sends subscription events here (set the URL and
// the events checkout.session.completed, customer.subscription.updated/deleted in
// the Stripe dashboard). Only signed events change plus_subscriptions.
import { changeOf, json, plusOn, table, verifyStripe, type PlusEnv } from "./_plus.js";

export async function POST(req: Request): Promise<Response> {
  const env = process.env as PlusEnv;
  if (!plusOn(env)) return json(404, { error: "off" });
  const payload = await req.text().catch(() => "");
  if (!verifyStripe(payload, req.headers.get("stripe-signature"), env.STRIPE_WEBHOOK_SECRET ?? "")) return json(400, { error: "signature" });
  const change = changeOf(JSON.parse(payload) as Parameters<typeof changeOf>[0]);
  if (!change) return json(200, { ok: true, ignored: true });
  const now = new Date().toISOString();
  try {
    if ("upsert" in change) await table(env, "on_conflict=user_id", { method: "POST", body: JSON.stringify({ ...change.upsert, created_at: now, updated_at: now }) });
    else await table(env, `stripe_subscription=eq.${encodeURIComponent(change.sub)}`, { method: "PATCH", body: JSON.stringify({ ...change.patch, updated_at: now }) });
  } catch {
    // A non-2xx answer makes Stripe retry the event later.
    return json(500, { error: "store" });
  }
  return json(200, { ok: true });
}
