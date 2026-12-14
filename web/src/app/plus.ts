// EndGameKing Plus in the browser. Off until the build sets VITE_PLUS_ENABLED=1
// (and the server PLUS_ENABLED=1): then the account page offers Plus and every
// page footer links to the cancel and withdraw forms.
import { supabase } from "../storage/sync";

export const PLUS_ENABLED = import.meta.env.VITE_PLUS_ENABLED === "1";

export interface PlusState {
  status: string;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
}

async function token(): Promise<string | null> {
  const sb = await supabase();
  return sb ? ((await sb.auth.getSession()).data.session?.access_token ?? null) : null;
}

async function post(body: Record<string, unknown>): Promise<Response | null> {
  const tk = await token().catch(() => null);
  return fetch("/api/plus", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(tk ? { Authorization: `Bearer ${tk}` } : {}) },
    body: JSON.stringify(body),
  }).catch(() => null);
}

/** The own subscription row, or null without account / without Plus. */
export async function myPlus(): Promise<PlusState | null> {
  const sb = await supabase();
  if (!sb) return null;
  const { data } = await sb.from("plus_subscriptions").select("status,current_period_end,cancel_at_period_end").maybeSingle();
  return (data as PlusState | null) ?? null;
}

/** Sends the browser to Stripe Checkout; resolves with an error code when that fails. */
export async function startCheckout(): Promise<string> {
  const r = await post({ action: "checkout" });
  const b = ((await r?.json().catch(() => null)) ?? {}) as { url?: string; error?: string };
  if (b.url) window.location.assign(b.url);
  return b.error ?? (r ? "" : "offline");
}

export interface DeclarationResult {
  ok: boolean;
  error?: string;
  at?: string;
  receipt?: string;
}

/** Cancel (§ 312k BGB) or withdraw (§ 356a BGB). */
export async function sendDeclaration(body: Record<string, string>): Promise<DeclarationResult> {
  const r = await post(body);
  const b = ((await r?.json().catch(() => null)) ?? {}) as DeclarationResult;
  return { ...b, ok: Boolean(r?.ok), error: r?.ok ? undefined : (b.error ?? "offline") };
}
