// Client of the admin endpoint (api/admin.ts). The password is only ever sent
// to the server; this device keeps just the signed token it gets back, valid
// for about 30 days ("quick login"). Whether data may be shown is always
// decided by the server: a token edited here is simply refused there.
import { BRAND_DOMAIN } from "../brand";

const TOKEN_KEY = "schach.admin.token";
const ENDPOINT = "/api/admin";

interface Stored {
  token: string;
  expiresAt: number;
}

function stored(now = Date.now()): Stored | null {
  try {
    const s = JSON.parse(localStorage.getItem(TOKEN_KEY) ?? "null") as Stored | null;
    return s && typeof s.token === "string" && s.expiresAt > now ? s : null;
  } catch {
    return null;
  }
}

/** Whether this device holds a token that has not run out (the server still decides). */
export const hasAdminToken = (): boolean => stored() !== null;

export function clearAdmin(): void {
  try {
    localStorage.removeItem(TOKEN_KEY);
  } catch {
    // storage blocked: nothing was saved either
  }
}

function save(s: Stored): void {
  try {
    localStorage.setItem(TOKEN_KEY, JSON.stringify(s));
  } catch {
    // private mode: the password is asked again next time
  }
}

async function call(body: object, token?: string, endpoint = ENDPOINT): Promise<Response> {
  return fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
    cache: "no-store",
  });
}

export type LoginResult = { ok: true } | { ok: false; reason: "wrong" | "locked" | "unconfigured" | "network"; retryAfter?: number };

export async function adminLogin(password: string): Promise<LoginResult> {
  try {
    const r = await call({ action: "login", password });
    if (r.ok) {
      save((await r.json()) as Stored);
      return { ok: true };
    }
    const body = (await r.json().catch(() => ({}))) as { retryAfter?: number };
    if (r.status === 401) return { ok: false, reason: "wrong" };
    if (r.status === 429) return { ok: false, reason: "locked", retryAfter: body.retryAfter };
    if (r.status === 503) return { ok: false, reason: "unconfigured" };
    return { ok: false, reason: "network" };
  } catch {
    return { ok: false, reason: "network" };
  }
}

/**
 * Checks the stored token with the server. "offline" (no connection) is not
 * "invalid": the studio runs offline, so there the unexpired token counts.
 */
export async function adminVerify(): Promise<"valid" | "invalid" | "offline"> {
  const s = stored();
  if (!s) return "invalid";
  try {
    const r = await call({ action: "verify" }, s.token);
    if (r.ok) return "valid";
    if (r.status === 401) {
      clearAdmin();
      return "invalid";
    }
    return "offline";
  } catch {
    return "offline";
  }
}

export interface DayCount {
  day: string;
  n: number;
}

export interface WeekCount {
  week: string;
  n: number;
}

export interface HourCount {
  h: number;
  n: number;
}

/** Aggregated numbers only, as returned by the SQL function admin_stats(). */
export interface AdminStats {
  generatedAt: number;
  users: { total: number; confirmed: number; signups1d: number; signups7d: number; signups30d: number; signupsByDay: DayCount[]; signupsByWeek?: WeekCount[] };
  activity: { active1d: number; active7d: number; active30d: number; oldUsers: number; oldUsersActive7d: number; activeByDay: DayCount[]; byHour?: HourCount[] };
  /** Only present once migration 20261123b_admin_stats_v2.sql is applied. */
  retention?: { cohort: number; back1d: number; back7d: number };
  funnel: { signedUp: number; synced: number; analysed: number; analysedMany: number };
  games: {
    total: number;
    analysed: number;
    perUserAvg: number;
    perUserMedian: number;
    analysedPerUserMedian: number;
    buckets: { label: string; n: number }[];
    syncedByDay: DayCount[];
  };
  storage: { records: number; tableBytes: number; deletedGames: number };
}

/** Anonymous visitor numbers from the SQL function admin_funnel() (visitor-days, Berlin days). */
export interface AdminFunnel {
  days: number;
  from: string;
  to: string;
  /** Every counted visitor-day and how many reached each step (returning devices included). */
  all: { visitors: number; landing: number; import: number; imported?: number; analysed: number; signup: number };
  /** Visitors who saw the front door, followed through the rest of that day. imported: from migration 20261211_site_areas.sql. */
  landing: { visitors: number; import: number; imported?: number; analysed: number; signup: number; converted: number };
  /** New accounts in the period, from the account table (also those made on a later day). */
  accounts: number;
  byDay: { day: string; visitors: number; landing: number; converted: number }[];
  sources: { source: string; visitors: number; landing: number; converted: number }[];
  /** landing/converted/tracked/bounced arrive from migration 20261211_site_areas.sql on; tracked = new visitors since areas are counted. */
  devices: { device: string; visitors: number; landing?: number; converted?: number; tracked?: number; bounced?: number }[];
  /** Fields below: migration 20261211_site_areas.sql; missing on the older SQL function. */
  areas?: { area: string; visitors: number; landing: number }[];
  /** Visitor-days by number of app areas opened; zero = left on the first screen. */
  depth?: { zero: number; one: number; two: number; more: number };
  /** First day with area counts (null: none yet). */
  areasSince?: string | null;
  /** The same number of days just before the period. */
  prev?: { visitors: number; landing: number; converted: number; signup: number };
}

export type StatsResult<T = AdminStats> = { ok: true; stats: T } | { ok: false; reason: "unauthorized" | "unconfigured" | "migration" | "failed"; detail?: string };

/** Sends an admin request (stats, social media …) with this device's token. */
export async function load<T>(body: object, endpoint = ENDPOINT): Promise<StatsResult<T>> {
  const s = stored();
  if (!s) return { ok: false, reason: "unauthorized" };
  try {
    const r = await call(body, s.token, endpoint);
    if (r.ok) return { ok: true, stats: (await r.json()) as T };
    if (r.status === 401) {
      clearAdmin();
      return { ok: false, reason: "unauthorized" };
    }
    if (r.status === 503) return { ok: false, reason: "unconfigured" };
    if (r.status === 501) return { ok: false, reason: "migration" };
    const b = (await r.json().catch(() => ({}))) as { detail?: string };
    return { ok: false, reason: "failed", detail: b.detail ?? `HTTP ${r.status}` };
  } catch (e) {
    // fetch itself failed: offline, or the request left the app's own address
    // (an old bookmark/installed app on a redirected domain is blocked by CORS).
    const where = location.host === BRAND_DOMAIN ? "" : ` (${location.host})`;
    return { ok: false, reason: "failed", detail: `${e instanceof Error ? e.message : "network"}${where}` };
  }
}

export const adminStats = (): Promise<StatsResult> => load<AdminStats>({ action: "stats" });

/** Visitors and conversion over the last `days` days (7, 30, 90 or 365). */
/** How regularly accounts are active (SQL admin_activity, migration 20261212_account_activity.sql). */
export interface AdminActivity {
  /** First day with activity rows (null: none yet). */
  since: string | null;
  accounts: number;
  dau: number;
  wau: number;
  mau: number;
  avgDaily28: number;
  /** Accounts active in the last 28 days by number of active days. */
  activeDays: { d1: number; d2_3: number; d4_7: number; d8_14: number; d15: number };
  /** Accounts by days since they were last active. */
  lastSeen: { today: number; week: number; month: number; gone: number; never: number };
  byDay: { day: string; n: number }[];
  /** Per sign-up week: accounts, and how many came back in week 1..4 after sign-up (null = week not over). */
  cohorts: { week: string; size: number; back: (number | null)[] }[];
}

export const adminActivity = (): Promise<StatsResult<AdminActivity>> => load<AdminActivity>({ action: "activity" });

export const adminFunnel = (days: number): Promise<StatsResult<AdminFunnel>> => load<AdminFunnel>({ action: "funnel", days });

/** How game analyses end, per device class (SQL admin_reliability, migration 20261213_analysis_reliability.sql); counts are visitor-days. */
export interface AdminReliability {
  days: number;
  /** First day an analysis start was counted (null: none yet). */
  since: string | null;
  /** left: closed mid-run without finishing any game that day. */
  devices: { device: string; started: number; done: number; crashed: number; failed: number; left: number }[];
}

export const adminReliability = (days: number): Promise<StatsResult<AdminReliability>> => load<AdminReliability>({ action: "reliability", days });

/** Whether the server has a key for the studio's AI editor (ANTHROPIC_API_KEY). */
export const adminAiStatus = (): Promise<StatsResult<{ configured: boolean }>> => load<{ configured: boolean }>({ action: "ai-status" });

export interface AiImagePart {
  data: string;
  media_type: "image/jpeg" | "image/png";
}

/** One request to the studio's AI editor on the server; the answer is the model's text. */
export const adminAi = (prompt: string, images: AiImagePart[] = [], effort: "low" | "medium" | "high" = "medium"): Promise<StatsResult<{ text: string; model: string }>> =>
  load<{ text: string; model: string }>({ action: "ai", prompt, images, effort });

/** Whether the server has an ElevenLabs key (ELEVENLABS_API_KEY) for generated voices and exact word times. */
export const adminVoiceStatus = (): Promise<StatsResult<{ configured: boolean }>> => load<{ configured: boolean }>({ action: "voice-status" });

/** The ElevenLabs account's voices and the one used when none is picked. */
export const adminVoices = (): Promise<StatsResult<{ voices: { id: string; name: string }[]; default: string }>> => load({ action: "voices" });

/** The script spoken by an ElevenLabs voice: MP3 (base64) and a start and end second per character of `text`. */
export const adminTts = (text: string, voiceId = "", speed = 1): Promise<StatsResult<{ audio: string; characters: string[]; starts: number[]; ends: number[] }>> =>
  load({ action: "tts", text, voiceId, speed });

/** An uploaded voice file (base64) read against its script: each word with its seconds. */
export const adminAlign = (audio: string, mime: string, text: string): Promise<StatsResult<{ words: { text: string; start: number; end: number }[] }>> => load({ action: "align", audio, mime, text });
