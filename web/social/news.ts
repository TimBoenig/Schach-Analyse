// Chess news as a post format: headlines from public feeds and live top events from
// Lichess' open broadcast API. The post is our own short line plus the title and a link to
// the source, never the article text. Fetched on the runner; a feed that fails is skipped.
import { Chess } from "chess.js";

import type { BoardSlide, Draft, NewsSlide, Slide } from "./content";
import { findPhoto, type Photo } from "./photos";
import { BANNED, HASHTAGS, pickText } from "./texts";

export interface NewsItem {
  title: string;
  url: string;
  source: string;
  /** Publication time in ms, when the feed gives one. */
  at?: number;
  /** Lichess broadcast round, for the live boards. */
  round?: string;
  games?: LiveGame[];
  /** Free-licence photo found by withPhotos. */
  photo?: Photo;
}

/** A running game of a broadcast: players and moves are facts from Lichess' open API, no photos. */
export interface LiveGame {
  white: string;
  black: string;
  whiteElo?: string;
  blackElo?: string;
  fen: string;
  lastMove?: { from: string; to: string };
  moves: number;
  result: string;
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
  const active = ((json as { active?: unknown[] })?.active ?? []) as { tour?: { name?: string; url?: string; tier?: number }; round?: { id?: string; name?: string; ongoing?: boolean } }[];
  return active
    .filter((a) => a.tour?.name && a.tour.url?.startsWith("https://") && (a.tour.tier ?? 0) >= 4 && a.round?.ongoing)
    .map((a) => ({ title: cleanTitle(`Live on Lichess: ${a.tour!.name}, ${a.round!.name ?? "current round"}`), url: a.tour!.url!, source: "Lichess", ...(a.round!.id ? { round: a.round!.id } : {}) }));
}

/** Top boards of a round PGN (Lichess lists board 1 first); games without moves are skipped. */
export function parseRoundPgn(pgn: string, max = 3): LiveGame[] {
  const out: LiveGame[] = [];
  for (const text of pgn.replace(/\r\n/g, "\n").split(/\n\n(?=\[Event )/)) {
    if (out.length >= max) break;
    const c = new Chess();
    try {
      c.loadPgn(text);
    } catch {
      continue;
    }
    const h = c.getHeaders();
    const hist = c.history({ verbose: true });
    if (!h.White || !h.Black || hist.length < 2) continue;
    const last = hist.at(-1)!;
    out.push({ white: cleanTitle(h.White, 40), black: cleanTitle(h.Black, 40), whiteElo: h.WhiteElo, blackElo: h.BlackElo, fen: c.fen(), lastMove: { from: last.from, to: last.to }, moves: Math.ceil(hist.length / 2), result: h.Result ?? "*" });
  }
  return out;
}

/** Fresh, postable items: live events first, then headlines from the last 36 hours, newest first. */
export async function fetchNews(now = Date.now(), get: (url: string) => Promise<string> = defaultGet): Promise<NewsItem[]> {
  const live: NewsItem[] = [];
  try {
    for (const b of parseBroadcasts(JSON.parse(await get("https://lichess.org/api/broadcast/top")))) {
      if (b.round) b.games = parseRoundPgn(await get(`https://lichess.org/api/broadcast/round/${b.round}.pgn`).catch(() => ""));
      live.push(b);
    }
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

/** Gives each item a photo (event, else stock), never the same picture twice in one post. */
export async function withPhotos(items: NewsItem[], get: (url: string) => Promise<string> = defaultGet): Promise<NewsItem[]> {
  const used: string[] = [];
  for (const i of items) {
    i.photo = await findPhoto(i.title, get, used);
    if (i.photo) used.push(i.photo.url);
  }
  return items;
}

async function defaultGet(url: string): Promise<string> {
  const r = await fetch(url, { headers: { "User-Agent": "EndGameKing-news/1.0 (+https://endgameking.com)", Accept: "application/json, application/xml, text/xml, */*" } });
  if (!r.ok) throw new Error(`HTTP ${r.status} ${url}`);
  return r.text();
}

export const newsKey = (i: NewsItem) => `news:${i.url}`;

const newsSlide = (i: NewsItem, kicker: string): NewsSlide => ({ kind: "news", kicker, title: i.title, source: i.source, ...(i.photo ? { photo: { url: i.photo.url, credit: i.photo.credit } } : {}), page: 0, pages: 0 });

/** Slideshow: photo cover with the headline, live boards or more headlines (each with its photo), closing card. Links go to the source. */
export function newsDraft(item: NewsItem, recent: string[], also: NewsItem[] = []): Draft {
  const used: string[] = [];
  const pick = (slot: string): string => {
    const p = pickText("news", slot, { title: item.title, source: item.source, url: item.url }, [...recent, ...used]);
    used.push(p.id);
    return p.text;
  };
  const hashtags = HASHTAGS.news.slice(0, 3).map((t) => `#${t}`).join(" ");
  const boards = (item.games ?? []).map(gameSlide);
  // A headline alone is thin: more fresh headlines follow, one slide each (titles and sources only).
  const more = boards.length ? [] : also.filter((o) => o.url !== item.url && !o.games?.length).slice(0, 3);
  const slides: Slide[] = [newsSlide(item, item.games ? "Live now" : "Chess news"), ...boards, ...more.map((o) => newsSlide(o, "Also today"))];
  slides.push({ kind: "cta", title: "Chess news, every day", lines: [...new Set([item, ...more].map((i) => `Source: ${i.source}`))], url: "endgameking.com" });
  slides.forEach((s, i) => s.kind === "news" && Object.assign(s, { page: i + 1, pages: slides.length }));
  const credits = [...new Set([item, ...more].flatMap((i) => (i.photo ? [i.photo.credit] : [])))];
  const card = slides.map((_, i) => i).slice(0, 4);
  // Instagram captions carry no links, so the source is named instead.
  const ig = [item.title, `Source: ${item.source}, link in their feed.`, ...credits, hashtags].join("\n\n");
  const photoAlt = (i: NewsItem) => (i.photo ? (i.photo.event ? " Photo from the event." : " Symbolic chess photo.") : "");
  return {
    key: newsKey(item),
    format: "news",
    title: item.title,
    slides,
    alt: [`News headline: ${item.title}. Source: ${item.source}.${photoAlt(item)}`, ...(item.games ?? []).map((g) => `Live position after move ${g.moves}: ${g.white} against ${g.black}.`), ...more.map((o) => `More news: ${o.title}. Source: ${o.source}.${photoAlt(o)}`), "Closing card: chess news every day on endgameking.com."],
    posts: {
      x: { main: { text: pick("x"), images: card } },
      threads: { main: { text: pick("threads"), images: card } },
      instagram: { main: { text: ig, images: slides.map((_, i) => i) } },
      bluesky: { main: { text: pick("bluesky"), images: card } },
      facebook: { main: { text: pick("threads"), images: card } },
    },
    templates: used,
    ...(credits.length ? { credit: credits.join("; ") } : {}),
  };
}

/** "Carlsen, Magnus" (PGN order) to "Carlsen". */
const surname = (n: string) => n.split(",")[0].trim();
const elo = (e?: string) => (e && /^\d+$/.test(e) ? ` (${e})` : "");

function gameSlide(g: LiveGame, i: number): BoardSlide {
  const done = g.result !== "*";
  return {
    kind: "board",
    fen: g.fen,
    flipped: false,
    lastMove: g.lastMove,
    chip: `Board ${i + 1}`,
    title: `${surname(g.white)} vs ${surname(g.black)}`,
    sub: `${g.white}${elo(g.whiteElo)} - ${g.black}${elo(g.blackElo)}. ${done ? `Result ${g.result}` : `Live after move ${g.moves}`}`,
  };
}
