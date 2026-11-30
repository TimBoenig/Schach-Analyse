// The public name and address of the site. One place, so a rename never has to
// hunt through the views again. Storage keys (IndexedDB name, backup format,
// localStorage) deliberately keep their old "schach" ids: renaming them would
// cut existing users off from their saved games.
export const BRAND = "EndGameKing";
export const BRAND_DOMAIN = "endgameking.com";
export const SITE_URL = `https://${BRAND_DOMAIN}`;
/** Prefix of downloaded files (backup, CSV, PGN, AI export). */
export const FILE_PREFIX = "endgameking";
/** Contact address shown in the Impressum and privacy notice; must receive mail. */
export const SUPPORT_EMAIL = `support@${BRAND_DOMAIN}`;

export type SocialId = "youtube" | "tiktok" | "x" | "instagram";

/**
 * EndGameKing's own profiles. An empty link hides that platform everywhere
 * (the follow note, Settings › Über), so nothing points to a wrong account.
 */
export const SOCIAL_LINKS: Record<SocialId, string> = {
  youtube: "https://www.youtube.com/@endgamekingofficial",
  tiktok: "https://www.tiktok.com/@endgamekingofficial",
  x: "https://x.com/endgamekingcom",
  instagram: "https://www.instagram.com/endgameking.official",
};

export const SOCIAL_NAMES: Record<SocialId, string> = { youtube: "YouTube", tiktok: "TikTok", x: "X", instagram: "Instagram" };

/** The platforms with a link, in display order. */
export function socialLinks(links: Record<SocialId, string> = SOCIAL_LINKS): { id: SocialId; name: string; url: string }[] {
  return (Object.keys(SOCIAL_NAMES) as SocialId[]).filter((id) => /^https:\/\//.test(links[id])).map((id) => ({ id, name: SOCIAL_NAMES[id], url: links[id] }));
}
