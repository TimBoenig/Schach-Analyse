// Shapes of the social media data the admin dashboard works with. The server
// (api/_social.ts) fetches them from the platforms' official APIs, stores them
// in Supabase and hands exactly these records to the dashboard; tokens never
// leave the server.

export type Platform = "youtube" | "instagram" | "tiktok";
export const PLATFORMS: Platform[] = ["youtube", "instagram", "tiktok"];

export const PLATFORM_NAMES: Record<Platform, string> = { youtube: "YouTube", instagram: "Instagram", tiktok: "TikTok" };

/** short = YouTube Short (≤ 3 min), video = long YouTube video, reel/image/carousel = Instagram, clip = TikTok video. */
export type PostKind = "short" | "video" | "reel" | "image" | "carousel" | "clip";

/** One published post with everything its platform's API reports. Missing = the API does not provide it. */
export interface SocialPost {
  platform: Platform;
  id: string;
  /** ms since epoch */
  publishedAt: number;
  title: string;
  caption: string;
  kind: PostKind;
  /** seconds; Instagram does not report it */
  durationS: number | null;
  permalink: string | null;
  thumbUrl: string | null;
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
  /** distinct accounts reached (Instagram) */
  reach: number | null;
  /** average seconds watched per view */
  avgWatchS: number | null;
  /** average share of the video watched, 0..100 (YouTube; loops can exceed 100 on Shorts) */
  avgViewPct: number | null;
  /** YouTube "engaged views": views that were not swiped away right at the start */
  engagedViews: number | null;
  /** share of plays skipped within the first seconds, 0..100 (Instagram Reels skip rate) */
  skipRate: number | null;
  followersGained: number | null;
  /**
   * Audience retention: share of viewers still watching at 0 %, 5 %, … 100 %
   * of the video (21 values, 0..1+, loops on Shorts can exceed 1). YouTube only.
   */
  retention: number[] | null;
  /** ms since epoch, when the numbers were fetched */
  updatedAt: number;
}

/** One connected (or connectable) account. */
export interface SocialAccount {
  platform: Platform;
  /** The server has the app keys for this platform. */
  configured: boolean;
  connected: boolean;
  handle: string | null;
  name: string | null;
  avatarUrl: string | null;
  followers: number | null;
  following: number | null;
  postsCount: number | null;
  totalViews: number | null;
  totalLikes: number | null;
  connectedAt: number | null;
  syncedAt: number | null;
  /** Last sync problem in words for the admin, never a token. */
  syncError: string | null;
  /** Where views come from over the last 28 days (YouTube traffic sources), share 0..1. */
  sources?: { key: string; views: number }[] | null;
  /** When followers are online, per hour of the day 0..23 (Instagram, if the API answers). */
  onlineHours?: number[] | null;
}

/** One day of an account: a follower snapshot plus what the platform reports for that day. */
export interface SocialDay {
  platform: Platform;
  /** YYYY-MM-DD */
  day: string;
  followers: number | null;
  views: number | null;
  watchMinutes: number | null;
  followersGained: number | null;
  followersLost: number | null;
  reach: number | null;
}

/** A post's numbers on one day (saved at every sync), for growth after publishing. */
export interface SocialPostDay {
  platform: Platform;
  id: string;
  day: string;
  views: number | null;
}

export interface SocialData {
  accounts: SocialAccount[];
  posts: SocialPost[];
  days: SocialDay[];
  postDays: SocialPostDay[];
  /** true for the built-in sample data */
  demo?: boolean;
}

/**
 * What each platform's official API exposes. Shown in the dashboard so no
 * empty column looks like a bug: "yes" = delivered, "partly" = with limits,
 * "no" = the API does not offer it.
 */
export type Support = "yes" | "partly" | "no";

export interface MetricSupport {
  key: string;
  label: string;
  support: Record<Platform, Support>;
  /** short note on the limits, per platform */
  note?: Partial<Record<Platform, string>>;
}
