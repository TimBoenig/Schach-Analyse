// Client of the social media endpoint (api/social.ts). The browser only ever
// gets numbers and login links; tokens stay on the server.
import type { RedditPost } from "../domain/social/reddit";
import type { Platform, SocialData } from "../domain/social/types";
import { load, type StatsResult } from "./adminApi";

const ENDPOINT = "/api/social";

export interface SocialStatus {
  tokenKey: boolean;
  database: boolean;
  cron: boolean;
  platforms: Record<Platform, boolean>;
}

export const socialStatus = (): Promise<StatsResult<SocialStatus>> => load<SocialStatus>({ action: "status" }, ENDPOINT);
export const socialData = (): Promise<StatsResult<SocialData>> => load<SocialData>({ action: "data" }, ENDPOINT);
/** Runs the daily fetch now; results maps each connected platform to "ok <posts>" or its error. */
export const socialCronTest = (): Promise<StatsResult<{ cron: boolean; results: Record<string, string> }>> => load({ action: "cron-test" }, ENDPOINT);
export const socialConnect = (platform: Platform): Promise<StatsResult<{ url: string }>> => load<{ url: string }>({ action: "connect", platform }, ENDPOINT);
export const socialSync = (platform: Platform): Promise<StatsResult<{ posts: number; warnings: string[] }>> => load({ action: "sync", platform }, ENDPOINT);
export const socialDisconnect = (platform: Platform, wipe: boolean): Promise<StatsResult<{ ok: true }>> => load({ action: "disconnect", platform, wipe }, ENDPOINT);

/** What the OAuth callback reported in the address (?social=ok&p=youtube), read once and removed. */
export function takeCallbackResult(): { ok: boolean; platform: Platform | null; reason: string | null } | null {
  const q = new URLSearchParams(location.search);
  const s = q.get("social");
  if (!s) return null;
  history.replaceState(null, "", `${location.pathname}${location.hash}`);
  const p = q.get("p");
  return { ok: s === "ok", platform: p === "youtube" || p === "instagram" || p === "tiktok" ? p : null, reason: q.get("reason") };
}

export const redditScan = (subs: string[]): Promise<StatsResult<{ mode: "oauth" | "public"; posts: RedditPost[]; errors: Record<string, string> }>> => load({ action: "reddit-scan", subs }, ENDPOINT);

export interface RedditReply {
  skip: boolean;
  text: string;
  warnings: string[];
}
/** A copy-ready reply for one post (the server's AI writes it; nothing is posted). */
export const redditDraft = (post: RedditPost, facts: string[]): Promise<StatsResult<RedditReply>> => load({ action: "reddit-draft", post, facts }, ENDPOINT);
