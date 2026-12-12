// Contact form from the Impressum: POST /api/contact {name?, email, message, website?} → {ok:true}
// The message goes straight to the operator's mailbox via Resend with Reply-To
// set to the sender, so answering is a plain reply. Nothing is stored here.
// Env: RESEND_API_KEY (required), CONTACT_TO (optional, default support@ address).
import { LoginThrottle } from "./_admin.js";

const SUPPORT = "support@endgameking.com";
const FROM = "EndGameKing Kontakt <kontakt@endgameking.com>";
export const MAX_MESSAGE = 5000;
const MAX_BODY = 12_000;
const EMAIL = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;

export interface ContactEnv {
  RESEND_API_KEY?: string;
  CONTACT_TO?: string;
}

export interface Contact {
  name: string;
  email: string;
  message: string;
}

/** Checks the form; a string names the faulty field, `"spam"` means the hidden trap field was filled. */
export function parseContact(text: string): Contact | "email" | "message" | "spam" | "bad" {
  let b: { name?: unknown; email?: unknown; message?: unknown; website?: unknown };
  try {
    b = JSON.parse(text) as typeof b;
  } catch {
    return "bad";
  }
  if (!b || typeof b !== "object") return "bad";
  if (typeof b.website === "string" && b.website.trim()) return "spam";
  // Line breaks out of name and address: they end up in mail headers.
  const name = typeof b.name === "string" ? b.name.replace(/[\r\n]+/g, " ").trim().slice(0, 100) : "";
  const email = typeof b.email === "string" ? b.email.trim() : "";
  const message = typeof b.message === "string" ? b.message.trim() : "";
  if (email.length > 254 || !EMAIL.test(email)) return "email";
  if (message.length < 10 || message.length > MAX_MESSAGE) return "message";
  return { name, email, message };
}

const throttle = new LoginThrottle();

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

export async function POST(req: Request): Promise<Response> {
  const env = process.env as ContactEnv;
  if (!env.RESEND_API_KEY) return json(503, { error: "not-configured" });
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return json(403, { error: "forbidden" });
  if (Number(req.headers.get("content-length") ?? "0") > MAX_BODY) return json(413, { error: "too-large" });
  const text = await req.text().catch(() => "");
  if (text.length > MAX_BODY) return json(413, { error: "too-large" });
  const c = parseContact(text);
  // A bot that fills the trap field gets the same answer as a person, and nothing is sent.
  if (c === "spam") return json(200, { ok: true });
  if (typeof c === "string") return json(400, { error: c });

  // shortcut: in-memory limit per warm function instance, move to a store if spam gets through.
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || req.headers.get("x-real-ip") || "unknown";
  const wait = throttle.lockedFor(ip);
  if (wait > 0) return json(429, { error: "locked", retryAfter: wait });
  throttle.fail(ip);

  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: FROM,
      to: [env.CONTACT_TO || SUPPORT],
      reply_to: c.email,
      subject: `Kontaktformular: ${c.name || c.email}`,
      text: `Von: ${c.name ? `${c.name} <${c.email}>` : c.email}\n\n${c.message}\n\n-- \nGesendet über das Kontaktformular im Impressum. Antworten geht direkt an den Absender.`,
    }),
  }).catch(() => null);
  if (!r?.ok) return json(502, { error: "send-failed" });
  return json(200, { ok: true });
}
