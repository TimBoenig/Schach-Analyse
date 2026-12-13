// POST /api/plus {action}: "checkout" (signed in) → {url} of a Stripe Checkout
// page; "cancel" (§ 312k BGB) and "withdraw" (§ 356a BGB) work without login
// and answer {ok, at}. Answers 404 while PLUS_ENABLED is not "1".
// A cancel or withdrawal is carried out at Stripe only when the browser is signed
// in to the account that holds the subscription; otherwise the operator gets the
// declaration by mail and handles it by hand. The customer always gets the receipt.
import { bearer, LoginThrottle } from "./_admin.js";
import { json, mail, operatorOf, parseDeclaration, plusOn, receiptText, rowOf, siteUrl, stripe, table, userOf, WITHDRAW_DAYS, type PlusEnv, type PlusRow } from "./_plus.js";

const MAX_BODY = 8_000;
const throttle = new LoginThrottle();
const LIVE = new Set(["active", "trialing", "past_due"]);

export async function POST(req: Request): Promise<Response> {
  const env = process.env as PlusEnv;
  if (!plusOn(env)) return json(404, { error: "off" });
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return json(403, { error: "forbidden" });
  const text = await req.text().catch(() => "");
  if (text.length > MAX_BODY) return json(413, { error: "too-large" });
  let action: unknown;
  try {
    action = (JSON.parse(text) as { action?: unknown }).action;
  } catch {
    return json(400, { error: "bad" });
  }
  const user = await userOf(env, bearer(req.headers.get("authorization")));

  if (action === "checkout") {
    if (!user) return json(401, { error: "login" });
    if (!env.STRIPE_SECRET_KEY || !env.STRIPE_PRICE_ID) return json(503, { error: "not-configured" });
    const row = await rowOf(env, user.id).catch(() => null);
    if (row && LIVE.has(row.status ?? "")) return json(409, { error: "already" });
    const s = await stripe(env, "checkout/sessions", {
      mode: "subscription",
      "line_items[0][price]": env.STRIPE_PRICE_ID,
      "line_items[0][quantity]": "1",
      client_reference_id: user.id,
      ...(row?.stripe_customer ? { customer: row.stripe_customer } : { customer_email: user.email }),
      locale: "de",
      // The AGB link itself is set in the Stripe dashboard (Public details → Terms of service).
      "consent_collection[terms_of_service]": "required",
      success_url: `${siteUrl}/#/konto?plus=ok`,
      cancel_url: `${siteUrl}/#/konto`,
    }).catch(() => null);
    return typeof s?.url === "string" ? json(200, { url: s.url }) : json(502, { error: "stripe" });
  }

  const d = parseDeclaration(text);
  if (typeof d === "string") return json(400, { error: d });
  if (!env.RESEND_API_KEY) return json(503, { error: "not-configured" });
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  if (throttle.lockedFor(ip) > 0) return json(429, { error: "locked" });
  throttle.fail(ip);

  const at = new Date();
  let row: PlusRow | null = null;
  if (user) row = await rowOf(env, user.id).catch(() => null);
  const sub = row?.stripe_subscription && LIVE.has(row.status ?? "") ? row.stripe_subscription : null;
  const fresh = row?.created_at ? at.getTime() - Date.parse(row.created_at) <= WITHDRAW_DAYS * 86_400_000 : false;
  let endsAt: Date | null = null;
  let done = false;
  try {
    if (sub && d.kind === "cancel" && d.mode === "ordentlich") {
      const s = await stripe(env, `subscriptions/${sub}`, { cancel_at_period_end: "true" });
      const item = ((s.items as { data?: { current_period_end?: number }[] } | undefined)?.data ?? [])[0];
      const end = (s.current_period_end as number | undefined) ?? item?.current_period_end;
      endsAt = end ? new Date(end * 1000) : null;
      done = true;
    } else if (sub && d.kind === "withdraw" && fresh) {
      await stripe(env, `subscriptions/${sub}`, {}, "DELETE");
      done = true;
    }
    if (done) await table(env, `user_id=eq.${encodeURIComponent(user!.id)}`, { method: "PATCH", body: JSON.stringify({ cancel_at_period_end: true, updated_at: at.toISOString() }) }).catch(() => []);
  } catch {
    done = false;
  }

  const receipt = receiptText(d, at, endsAt);
  const subject = d.kind === "cancel" ? "Deine Kündigung von EndGameKing Plus" : "Eingang deines Widerrufs (EndGameKing Plus)";
  const sent = await mail(env, d.email, subject, receipt);
  const todo = done
    ? d.kind === "withdraw"
      ? `Abo bei Stripe sofort beendet. ERSTATTUNG im Stripe-Dashboard auslösen (spätestens 14 Tage nach ${at.toISOString()}).`
      : "Abo bei Stripe zum Periodenende gekündigt. Nichts weiter zu tun."
    : "NICHT automatisch erledigt (nicht angemeldet, kein passendes Abo oder Fehler). Bitte von Hand im Stripe-Dashboard prüfen und erledigen.";
  await mail(env, operatorOf(env), `[Plus] ${d.kind === "cancel" ? "Kündigung" : "Widerruf"}: ${d.email}`, `${todo}\nKonto: ${user?.email ?? "nicht angemeldet"}\nBeleg an Kunden: ${sent ? "gesendet" : "FEHLGESCHLAGEN"}\n\n${receipt}`, d.email);
  if (!sent) return json(502, { error: "send-failed" });
  return json(200, { ok: true, at: at.toISOString(), endsAt: endsAt?.toISOString() ?? null, receipt });
}
