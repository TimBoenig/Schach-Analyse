// Mass production of promo videos: a series is many promo videos in one go, every one different. The pool is every template
// times its hook variants times the chosen languages; the order spreads them so two videos in a row never share a template, and
// each video gets its own colour theme and music style so a feed of them does not look copied. Pure: tested headless.
import { FILE_PREFIX } from "../../brand";
import { tr } from "../../i18n";
import type { ThemeId } from "./model";
import type { StyleId } from "./musicGen";
import { promoScript } from "./promoVoice";
import { promoHooks, promoPost, promoProject, PROMO_IDS, type PromoId, type PromoLook } from "./promo";
import type { StudioProject } from "./model";

type Lang = "de" | "en";

/** Colour themes a series rotates through (the wood themes stay out: they read as a chess shop, not a tool). */
// i18n: theme ids, not text
export const SERIES_THEMES: ThemeId[] = ["nova", "neon", "marmor", "turnier"];
/** Music styles a series rotates through; "ambient" and "chill" are too slow for a hook-first clip, so they come last. */
export const SERIES_MUSIC: StyleId[] = ["phonk", "epic", "thriller", "chill", "ambient"];

export interface SeriesItem {
  n: number;
  id: PromoId;
  hook: string;
  lang: Lang;
  look: PromoLook;
  file: string;
  project: StudioProject;
}

/** The whole pool in spread order: first every template with its best hook, then every template with the second hook, and so on. */
export function seriesPool(langs: Lang[], ids: PromoId[] = PROMO_IDS): { id: PromoId; hook: string; lang: Lang }[] {
  const out: { id: PromoId; hook: string; lang: Lang }[] = [];
  const rounds = Math.max(...ids.map((id) => promoHooks(id, "en").length));
  for (let h = 0; h < rounds; h++)
    for (const lang of langs)
      for (const id of ids) {
        const hook = promoHooks(id, lang)[h];
        if (hook) out.push({ id, hook, lang });
      }
  return out;
}

/** The first `count` videos of the series (never more than the pool holds). */
export function promoSeries(count: number, langs: Lang[], ids: PromoId[] = PROMO_IDS): SeriesItem[] {
  const pool = seriesPool(langs.length ? langs : ["en"], ids).slice(0, Math.max(0, count));
  return pool.map((p, i) => {
    const look: PromoLook = { theme: SERIES_THEMES[i % SERIES_THEMES.length], musicStyle: SERIES_MUSIC[i % SERIES_MUSIC.length] };
    const project = promoProject(p.id, p.lang, p.hook, look);
    return { n: i + 1, ...p, look, file: `${FILE_PREFIX}-promo-${String(i + 1).padStart(2, "0")}-${p.id}-${p.lang}.mp4`, project };
  });
}

/** One text file with the post text and the voice script of every video, headed by its file name. */
export function seriesPosts(items: SeriesItem[]): string {
  return items.map((it) => `${it.file}\n\n${promoPost(it.id, it.lang, it.hook)}\n\n--- ${tr(it.lang, "Sprechtext für die Stimme")} ---\n${promoScript(it.project, it.lang)}`).join("\n\n==========\n\n");
}
