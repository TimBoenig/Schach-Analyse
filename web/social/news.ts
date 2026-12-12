// Chess news as a post format: headlines from public feeds and live top events from
// Lichess' open broadcast API. The post is our own short line plus the title and a link to
// the source, never the article text. Fetched on the runner; a feed that fails is skipped.
import type { Draft } from "./content";
import { BANNED, HASHTAGS, pickText } from "./texts";

export interface NewsItem {
  title: string;
  url: string;
  source: string;
  /** Publication time in ms, when the feed gives one. */
  at?: number;
}

export const FEEDS = [
  { source: "Chess.com", url: "https://www.chess.com/rss/news" },
  { source: "FIDE", url: "https://www.fide.com/feed/" },
  { source: "Lichess", url: "https://lichess.org/blog.atom" },
];

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"', ndash: "-", mdash: "-", hellip: "..." };

/** Plain one-line headline: entities decoded, no emojis or dashes the templates ban, shortened. */
export function cleanTitle(raw: string, max = 130): string {
  const t = raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&(\w+);/g, (m, n) => ENTITIES[n] ?? m)
    .replace(/[–—]/g, "-")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\p{Extended_Pictographic}/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  if (t.length <= max) return t;
  return t.slice(0, max).replace(/\s+\S*$/, "") + "...";
}

/** Topics we do not turn into engagement: deaths, cheating claims, legal fights, war. */
const SENSITIVE = /\b(died|dies|death|dead|obituary|passed away|cheat\w*|banned|ban|lawsuit|sues?|accus\w*|scandal|war|killed|abuse|harass\w*)\b/i;

export const postable = (title: string): boolean => title.length >= 15 && !SENSITIVE.test(title) && !BANNED.some((re) => re.test(title));

const tag = (block: string, name: string): string | undefined => new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, "i").exec(block)?.[1];

/** RSS 2.0 <item> or Atom <entry>. */
export function parseFeed(xml: string, source: string): NewsItem[] {
  const out: NewsItem[] = [];
  for (const m of xml.matchAll(/<(item|entry)[\s>][\s\S]*?<\/\1>/gi)) {
    const b = m[0];
    const title = tag(b, "title");
    const link = tag(b, "link")?.replace(/<!\[CDATA\[|\]\]>/g, "").trim() || /<link[^>]*href="([^"]+)"/i.exec(b)?.[1];
    const date = tag(b, "pubDate") ?? tag(b, "published") ?? tag(b, "updated");
    if (!title || !link || !/^https:\/\//.test(link)) continue;
    const at = date ? Date.parse(date.trim()) : NaN;
    out.push({ title: cleanTitle(title), url: link, source, ...(Number.isNaN(at) ? {} : { at }) });
  }
  return out;
}

/** Lichess /api/broadcast/top: only running rounds of top-tier events (tier 4 and up). */
export function parseBroadcasts(json: unknown): NewsItem[] {
  const active = ((json as { active?: unknown[] })?.active ?? []) as { tour?: { name?: string; url?: string; tier?: number }; round?: { name?: string; ongoing?: boolean } }[];
  return active
    .filter((a) => a.tour?.name && a.tour.url?.startsWith("https://") && (a.tour.tier ?? 0) >= 4 && a.round?.ongoing)
    .map((a) => ({ title: cleanTitle(`Live on Lichess: ${a.tour!.name}, ${a.round!.name ?? "current round"}`), url: a.tour!.url!, source: "Lichess" }));
}

/** Fresh, postable items: live events first, then headlines from the last 36 hours, newest first. */
export async function fetchNews(now = Date.now(), get: (url: string) => Promise<string> = defaultGet): Promise<NewsItem[]> {
  const live: NewsItem[] = [];
  try {
    live.push(...parseBroadcasts(JSON.parse(await get("https://lichess.org/api/broadcast/top"))));
  } catch (e) {
    console.warn(`news: broadcasts failed: ${(e as Error).message}`);
  }
  const heads: NewsItem[] = [];
  for (const f of FEEDS) {
    try {
      heads.push(...parseFeed(await get(f.url), f.source));
    } catch (e) {
      console.warn(`news: ${f.source} failed: ${(e as Error).message}`);
    }
  }
  const fresh = heads.filter((i) => i.at !== undefined && now - i.at < 36 * 3600_000 && i.at <= now + 3600_000).sort((a, b) => b.at! - a.at!);
  return [...live, ...fresh].filter((i) => postable(i.title));
}

async function defaultGet(url: string): Promise<string> {
  const r = await fetch(url, { headers: { "User-Agent": "EndGameKing-news/1.0 (+https://endgameking.com)", Accept: "application/json, application/xml, text/xml, */*" } });
  if (!r.ok) throw new Error(`HTTP ${r.status} ${url}`);
  return r.text();
}

export const newsKey = (i: NewsItem) => `news:${i.url}`;

/** One card (headline + source) and the texts per platform; links go to the source. */
export function newsDraft(item: NewsItem, recent: string[]): Draft {
  const used: string[] = [];
  const pick = (slot: string): string => {
    const p = pickText("news", slot, { title: item.title, source: item.source, url: item.url }, [...recent, ...used]);
    used.push(p.id);
    return p.text;
  };
  const hashtags = HASHTAGS.news.slice(0, 3).map((t) => `#${t}`).join(" ");
  const card = [0];
  const slide = { kind: "cta" as const, title: item.title, lines: [`Source: ${item.source}`, "Chess news, every day"], url: "endgameking.com" };
  // Instagram captions carry no links, so the source is named instead.
  const ig = `${item.title}\n\nSource: ${item.source}, link in their feed.\n\n${hashtags}`;
  return {
    key: newsKey(item),
    format: "news",
    title: item.title,
    slides: [slide],
    alt: [`News card: ${item.title}. Source: ${item.source}.`],
    posts: {
      x: { main: { text: pick("x"), images: card } },
      threads: { main: { text: pick("threads"), images: card } },
      instagram: { main: { text: ig, images: card } },
      bluesky: { main: { text: pick("bluesky"), images: card } },
      facebook: { main: { text: pick("threads"), images: card } },
    },
    templates: used,
  };
}
