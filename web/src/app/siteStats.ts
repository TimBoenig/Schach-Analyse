// Anonymous visitor count (privacy notice, "Anonyme Besuchszählung"): the app
// tells its own server that a step happened: a visit, the front door, an
// import started, the first finished analysis, a new account, an app area opened,
// whether an analysis crashed, failed or was left unfinished. No id, no
// cookie, nothing stored on the device for it; the server makes a daily hash
// that cannot be traced back after the day ends (api/_site.ts).
// Not counted: Do-Not-Track / Global Privacy Control, the admin's own devices,
// anyone who switched it off in the privacy notice, and every host except
// the live site (local development, preview deployments).
import { BRAND_DOMAIN } from "../brand";
import { hasAdminToken } from "./adminApi";

export type SiteArea = "home" | "play" | "games" | "stats" | "training" | "players" | "settings";
/** run-*: how game analyses end (started, engine crashed, gave up with an error, tab closed while running). */
export type SiteEvent = "visit" | "landing" | "import" | "imported" | "analysed" | "signup" | `area-${SiteArea}` | "run-start" | "run-crash" | "run-error" | "run-left";

const ENDPOINT = "/api/hit";
/** Set by the visitor's own choice in the privacy notice. */
export const OPT_OUT_KEY = "schach.stats.off";
export const COUNTED_HOSTS = [BRAND_DOMAIN, `www.${BRAND_DOMAIN}`, "schach-analyse.vercel.app"];

/** Known sources by referring domain, so the dashboard reads "tiktok" instead of "vm.tiktok.com". */
const SOURCES: [RegExp, string][] = [
  [/(^|\.)tiktok\.com$/, "tiktok"],
  [/(^|\.)instagram\.com$/, "instagram"],
  [/(^|\.)(youtube\.com|youtu\.be)$/, "youtube"],
  [/(^|\.)(facebook\.com|fb\.com)$/, "facebook"],
  [/(^|\.)(x\.com|twitter\.com|t\.co)$/, "x"],
  [/(^|\.)reddit\.com$/, "reddit"],
  [/(^|\.)chess\.com$/, "chess.com"],
  [/(^|\.)lichess\.org$/, "lichess"],
  [/(^|\.)google\.[a-z.]+$/, "google"],
  [/(^|\.)bing\.com$/, "bing"],
  [/(^|\.)duckduckgo\.com$/, "duckduckgo"],
  [/(^|\.)(whatsapp\.com|wa\.me)$/, "whatsapp"],
  [/(^|\.)discord(app)?\.com$/, "discord"],
];

/**
 * Where a visit came from: utm_source / ref from the link, else the referring
 * site's domain mapped to a short name, else null ("direct"). Never a full URL.
 */
export function visitSource(href: string, referrer: string, ownHost: string): string | null {
  try {
    const url = new URL(href);
    // Links may carry ?utm_source=… before or inside the hash route.
    const hashQuery = url.hash.includes("?") ? new URLSearchParams(url.hash.slice(url.hash.indexOf("?") + 1)) : null;
    const tag = url.searchParams.get("utm_source") ?? url.searchParams.get("ref") ?? hashQuery?.get("utm_source") ?? hashQuery?.get("ref");
    if (tag) return clean(tag);
  } catch {
    // not a URL: fall through to the referrer
  }
  if (!referrer) return null;
  try {
    const host = new URL(referrer).hostname.toLowerCase().replace(/^www\./, "");
    if (!host || host === ownHost.replace(/^www\./, "")) return null;
    for (const [re, name] of SOURCES) if (re.test(host)) return name;
    return clean(host);
  } catch {
    return null;
  }
}

const clean = (s: string): string | null => s.toLowerCase().replace(/[^a-z0-9.-]/g, "").slice(0, 40) || null;

export function deviceClass(width: number): "phone" | "tablet" | "desktop" {
  return width < 640 ? "phone" : width < 1100 ? "tablet" : "desktop";
}

function stored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Whether this browser asks not to be counted (Do-Not-Track, Global Privacy Control). */
function browserSaysNo(): boolean {
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean; msDoNotTrack?: string };
  return nav.globalPrivacyControl === true || nav.doNotTrack === "1" || nav.msDoNotTrack === "1";
}

/** Whether visits on this device are counted at all. */
export function countingActive(host = location.hostname): boolean {
  if (!COUNTED_HOSTS.includes(host)) return false;
  if (browserSaysNo()) return false;
  if (stored(OPT_OUT_KEY) === "1") return false;
  // The admin's own visits would skew small numbers.
  if (hasAdminToken()) return false;
  return true;
}

/** Whether the visitor switched counting off on this device (privacy notice). */
export const countingOptedOut = (): boolean => stored(OPT_OUT_KEY) === "1" || browserSaysNo();

export function setCountingOptOut(off: boolean): void {
  try {
    if (off) localStorage.setItem(OPT_OUT_KEY, "1");
    else localStorage.removeItem(OPT_OUT_KEY);
  } catch {
    // storage blocked: nothing to remember, and without storage the choice cannot be kept
  }
}

const sent = new Set<SiteEvent>();

/** Counts a step once per page load. Fire and forget: never throws, never waits. */
export function track(event: SiteEvent): void {
  if (sent.has(event)) return;
  sent.add(event);
  try {
    if (!countingActive()) return;
    const body = JSON.stringify({
      e: event,
      src: event === "visit" || event === "landing" ? visitSource(location.href, document.referrer, location.hostname) : undefined,
      d: deviceClass(window.innerWidth),
    });
    const blob = new Blob([body], { type: "application/json" });
    if (navigator.sendBeacon?.(ENDPOINT, blob)) return;
    void fetch(ENDPOINT, { method: "POST", body, headers: { "Content-Type": "application/json" }, keepalive: true, credentials: "omit" }).catch(() => undefined);
  } catch {
    // counting must never break the app
  }
}

/** Test hook: forget which steps this page load already counted. */
export function resetTrackedForTests(): void {
  sent.clear();
}
