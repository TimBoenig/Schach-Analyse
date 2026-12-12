// Photos for the news slides from Wikimedia Commons: free licences only (public domain,
// CC0, CC BY, CC BY-SA), each with author and licence for the credit line. First a photo
// of the event itself (tournament or names from the headline), else a generic chess photo
// (our "stock"), else none and the slide falls back to the own graphic. No news-site photos.

export interface Photo {
  /** Thumbnail URL on upload.wikimedia.org, 1280 px wide. */
  url: string;
  /** "Photo: Author, CC BY-SA 4.0, Wikimedia Commons" (the licence asks for author + licence + source). */
  credit: string;
  /** File page on Commons (licence link for the issue). */
  page: string;
  /** True when it shows the event or people of the headline, false for a generic chess photo. */
  event: boolean;
}

type Get = (url: string) => Promise<string>;

interface CommonsPage {
  title?: string;
  imageinfo?: { thumburl?: string; descriptionurl?: string; mime?: string; width?: number; height?: number; extmetadata?: Record<string, { value?: string }> }[];
}

const FREE = /^(public domain|pd\b|cc0|cc by(-sa)? \d(\.\d)?)/i;
const strip = (html = "") =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&[a-z#0-9]+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Free, big enough photos of a Commons search answer, best first; `must` = words the file name has to contain. */
export function parseCommons(json: unknown, must: string[] = []): Omit<Photo, "event">[] {
  const pages = Object.values(((json as { query?: { pages?: Record<string, CommonsPage> } })?.query?.pages ?? {}) as Record<string, CommonsPage>);
  const out: Omit<Photo, "event">[] = [];
  for (const p of pages) {
    const ii = p.imageinfo?.[0];
    const meta = ii?.extmetadata ?? {};
    const licence = strip(meta.LicenseShortName?.value);
    if (!ii?.thumburl || !ii.descriptionurl || !/^image\/(jpeg|png)$/.test(ii.mime ?? "") || (ii.width ?? 0) < 1000 || (ii.height ?? 0) < 600) continue;
    if (!FREE.test(licence) || /\b(nc|nd)\b/i.test(licence)) continue;
    const name = (p.title ?? "").toLowerCase();
    if (!must.every((w) => name.includes(w.toLowerCase()))) continue;
    const author = strip(meta.Artist?.value).slice(0, 60) || "unknown author";
    out.push({ url: ii.thumburl, page: ii.descriptionurl, credit: `Photo: ${author}, ${licence}, Wikimedia Commons` });
  }
  return out;
}

const commonsUrl = (q: string) =>
  `https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=20&gsrsearch=${encodeURIComponent(`${q} filetype:bitmap`)}&prop=imageinfo&iiprop=url|mime|size|extmetadata&iiurlwidth=1280`;

const STOP = new Set(["The", "A", "An", "And", "Of", "In", "On", "At", "For", "To", "With", "Live", "Lichess", "Chess", "Round", "Day", "Game", "Games", "News", "New", "Why", "How", "What", "Who", "Is", "Are", "Wins", "Win", "Leads", "Takes", "After", "Before", "Final", "Open", "World", "Top", "Best", "Week", "Today", "Here", "This", "That", "Your", "Our", "Vs"]);

/** Search terms for a photo of the event: the tournament part of a broadcast title, else proper names of the headline. */
export function eventTerms(title: string): string[] {
  const live = /^Live on Lichess: (.+?)(,|$)/.exec(title)?.[1];
  const base = (live ?? title).replace(/[^\p{L}\p{N}' -]/gu, " ");
  const names = base.split(/\s+/).filter((w) => /^\p{Lu}[\p{L}'-]{2,}$/u.test(w) && !STOP.has(w));
  const year = /\b20\d\d\b/.exec(base)?.[0];
  return [...new Set(names)].slice(0, 3).concat(year ? [year] : []);
}

/** Generic chess photos for headlines nobody photographed under a free licence. */
export const STOCK_QUERIES = ["chess tournament players", "chessboard pieces close-up", "chess game hands", "chess pieces"];

/** Simple string hash, so one headline always gets the same stock photo but different headlines differ. */
const pick = <T>(list: T[], seed: string): T | undefined => {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return list[(h >>> 0) % Math.max(list.length, 1)];
};

/** Event photo, else stock photo, else undefined. `avoid` = photo URLs already used in this post. */
export async function findPhoto(title: string, get: Get, avoid: string[] = []): Promise<Photo | undefined> {
  const fresh = (list: Omit<Photo, "event">[]) => list.filter((p) => !avoid.includes(p.url));
  const terms = eventTerms(title);
  // Names must be in the file name, so a search hit about something else is not shown as the event.
  const names = terms.filter((t) => !/^\d+$/.test(t));
  if (names.length) {
    for (const q of [terms.join(" "), names.join(" ")]) {
      try {
        const hit = fresh(parseCommons(JSON.parse(await get(commonsUrl(`${q} chess`))), names.slice(0, 1)))[0];
        if (hit) return { ...hit, event: true };
      } catch (e) {
        console.warn(`photos: event search failed: ${(e as Error).message}`);
      }
    }
  }
  for (const q of new Set([pick(STOCK_QUERIES, title)!, ...STOCK_QUERIES])) {
    try {
      const hit = pick(fresh(parseCommons(JSON.parse(await get(commonsUrl(q))))), title);
      if (hit) return { ...hit, event: false };
    } catch (e) {
      console.warn(`photos: stock search failed: ${(e as Error).message}`);
    }
  }
  return undefined;
}
