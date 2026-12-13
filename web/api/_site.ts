// Server-side core of the anonymous visitor count (api/hit.ts). The browser
// sends only which step happened (visit, front door, import, first analysis,
// account, an app area opened) plus a coarse source and device class. The server turns IP address
// and browser string into a fingerprint that exists for this request only;
// the database salts it with a value made per day and deleted at midnight
// (migration 20261130_site_visits.sql). Nothing is stored on the device.
import { createHash } from "node:crypto";

import { callRpc, type AdminEnv } from "./_admin.js";

export const SITE_EVENTS = [
  "visit",
  "landing",
  "import",
  "imported",
  "analysed",
  "signup",
  // App areas opened (migration 20261211_site_areas.sql).
  "area-home",
  "area-play",
  "area-games",
  "area-stats",
  "area-training",
  "area-players",
  "area-settings",
  // How analyses end (migration 20261213_analysis_reliability.sql).
  "run-start",
  "run-crash",
  "run-error",
  "run-left",
] as const;
export type SiteEvent = (typeof SITE_EVENTS)[number];
const DEVICES = ["phone", "tablet", "desktop"] as const;
/** Bodies are a few dozen bytes; anything larger is not from the app. */
export const MAX_BODY = 512;

export interface Hit {
  event: SiteEvent;
  source: string | null;
  device: (typeof DEVICES)[number] | null;
}

/** Lower-case letters, digits, dots and dashes only, at most 40 characters. */
export function cleanSource(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.toLowerCase().replace(/[^a-z0-9.-]/g, "").slice(0, 40);
  return s || null;
}

/** Reads and checks the browser's message; null for anything malformed. */
export function parseHit(text: string): Hit | null {
  if (!text || text.length > MAX_BODY) return null;
  let b: { e?: unknown; src?: unknown; d?: unknown };
  try {
    b = JSON.parse(text) as typeof b;
  } catch {
    return null;
  }
  if (!b || typeof b !== "object" || !SITE_EVENTS.includes(b.e as SiteEvent)) return null;
  return {
    event: b.e as SiteEvent,
    source: cleanSource(b.src),
    device: DEVICES.includes(b.d as Hit["device"] & string) ? (b.d as Hit["device"]) : null,
  };
}

/** Crawlers, link previews and headless browsers are not visitors. */
const BOT = /bot|crawl|spider|slurp|preview|headless|lighthouse|pingdom|monitor|curl|wget|python|node-fetch|axios|facebookexternalhit|embedly|vercel/i;

export function isBot(userAgent: string | null): boolean {
  return !userAgent || userAgent.length < 20 || BOT.test(userAgent);
}

/**
 * Request-only fingerprint: a hash of address, browser string and language.
 * It is not stored; the database salts and truncates it before saving.
 */
export function fingerprint(ip: string, userAgent: string, language: string): string {
  return createHash("sha256").update(`${ip}\n${userAgent}\n${language}`).digest("hex");
}

/** Hands one count to the SQL function site_track(). Failures are swallowed: counting must never bother a visitor. */
export async function recordHit(env: AdminEnv, hit: Hit, fp: string, fetchImpl: typeof fetch = fetch): Promise<boolean> {
  const r = await callRpc(env, "site_track", { p_fp: fp, p_event: hit.event, p_source: hit.source, p_device: hit.device }, fetchImpl);
  return r.ok;
}
