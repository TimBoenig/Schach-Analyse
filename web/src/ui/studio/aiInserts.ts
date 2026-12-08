// Inserts the AI can place: short animated pictures over a scene (a ring with a number, bars, a versus badge, a slammed word ...).
// The AI names the look ("art"), the words ("text", "sub") and the scene; the studio decides where it sits (the apps' safe area),
// when it comes in and how long it stays. The looks are the text styles of overlays.ts; this file only maps names and builds layers.
import { newTextOverlay, spotPlace, TEXT_ASPECT, OVERLAY_SPOTS, type OverlaySpot } from "./overlays";
import { FORMAT_SIZE, TEXT_STYLES, type Overlay, type StudioProject, type TextStyle } from "./model";
import { t } from "../../i18n";

/** What the AI may write for each look (German or English, already reduced to a-z0-9 by the caller). */
export const INSERT_ART: Record<string, TextStyle> = {
  bauchbinde: "lower", name: "lower", lower: "lower", lowerthird: "lower",
  titel: "title", title: "title", notiz: "note", note: "note", zitat: "quote", quote: "quote",
  etikett: "tag", hinweis: "tag", tag: "tag", label: "tag", logo: "logo",
  kommentar: "comment", comment: "comment", folgen: "follow", follow: "follow",
  zaehler: "counter", zahl: "counter", counter: "counter", number: "counter",
  aufruf: "engage", engage: "engage", like: "engage",
  ring: "ring", kreis: "ring", genauigkeit: "ring", accuracy: "ring", progress: "ring",
  balken: "bars", statistik: "bars", bars: "bars", barchart: "bars", stats: "bars",
  versus: "versus", duell: "versus", vs: "versus", gegeneinander: "versus",
  bewertungsbalken: "eval", evalbar: "eval", eval: "eval", vorteil: "eval", evaluation: "eval",
  rating: "rating", elo: "rating", wertung: "rating",
  serie: "streak", streak: "streak", punkte: "streak", pips: "streak",
  haekchen: "check", check: "check", tick: "check", richtig: "check", bestmove: "check",
  warnung: "alert", alert: "alert", patzer: "alert", stempel: "alert", warning: "alert", blunder: "alert",
  countdown: "countdown", zaehlerab: "countdown", timer: "countdown",
  medaille: "badge", badge: "badge", abzeichen: "badge", medal: "badge",
  banner: "headline", nachrichten: "headline", news: "headline", headline: "headline", schlagzeile: "headline",
  laufband: "ticker", ticker: "ticker", newsticker: "ticker",
  einschlag: "burst", wort: "burst", burst: "burst", slam: "burst", wortslam: "burst",
  tippen: "typed", tippzeile: "typed", typed: "typed", schreibmaschine: "typed", typewriter: "typed",
  glitch: "glitch", glitchtext: "glitch",
  marker: "marker", textmarker: "marker", highlight: "marker", highlighter: "marker",
  namensbalken: "slab", slab: "slab", balkenvoll: "slab",
};

const SPOT_WORDS: Record<string, OverlaySpot> = {
  linksoben: "tl", topleft: "tl", tl: "tl", rechtsoben: "tr", topright: "tr", tr: "tr", linksunten: "bl", bottomleft: "bl", bl: "bl", rechtsunten: "br", bottomright: "br", br: "br",
  mitte: "center", center: "center", middle: "center", links: "left", left: "left", rechts: "right", right: "right", unten: "bl", oben: "tl",
};

/** One insert as the AI wrote it, fields already read. */
export interface RawInsert {
  art: string;
  text: string;
  sub: string;
  /** 1-based scene number it comes in with, "mid" / "last" for the middle and the last scene; null = the first scene. */
  scene: number | "mid" | "last" | null;
  /** Number of scenes it stays (1 = only that scene). */
  scenes: number;
  /** Seconds after the scene starts. */
  delay: number | null;
  spot: string;
}

/** Tim's rule for every video: no emojis, also not in what an AI wrote into an insert. */
const noEmoji = (x: string): string => x.replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, "").replace(/\s{2,}/g, " ").trim();

/** At most this many inserts per video: more would bury the board. */
export const MAX_INSERTS = 14;

/** Turns the AI's inserts into text layers over the project's scenes (unknown looks and unreadable ones are skipped with a note). */
export function withInserts(project: StudioProject, items: RawInsert[], word: (v: unknown) => string, warnings: string[]): StudioProject {
  if (!items.length) return project;
  const [W, H] = FORMAT_SIZE[project.video.format];
  const made: Overlay[] = [];
  items.slice(0, MAX_INSERTS).forEach((it, i) => {
    const style = INSERT_ART[word(it.art)];
    if (!style) {
      warnings.push(t("Einblendung {0}: Die Art „{1}“ kenne ich nicht, sie fehlt.", { 0: i + 1, 1: it.art || "?" }));
      return;
    }
    const n = project.scenes.length;
    const at = (it.scene === "last" ? n : it.scene === "mid" ? Math.ceil(n / 2) : Math.min(n, Math.max(1, Math.round(it.scene ?? 1)))) - 1;
    const to = Math.min(n - 1, at + Math.max(1, Math.round(it.scenes)) - 1);
    const o = newTextOverlay(style, project.scenes[at].id, W, H, noEmoji(it.text).slice(0, 160), noEmoji(it.sub).slice(0, 160), project.video.safeZone);
    const spot = SPOT_WORDS[word(it.spot)];
    if (spot && OVERLAY_SPOTS.includes(spot)) Object.assign(o, spotPlace(spot, TEXT_ASPECT[style], W, H, project.video.safeZone));
    made.push({ ...o, to: project.scenes[to].id, delay: it.delay === null ? 0.2 : Math.min(8, Math.max(0, it.delay)), name: "ai" });
  });
  if (items.length > MAX_INSERTS) warnings.push(t("Mehr als {0} Einblendungen decken das Brett zu, ich habe die ersten {0} genommen.", { 0: MAX_INSERTS }));
  return made.length ? { ...project, overlays: [...(project.overlays ?? []), ...made] } : project;
}

/** The inserts of a project for the export: text layers of the insert looks, with the scene number they sit on. */
export function insertsOut(project: StudioProject, nameOf: (s: TextStyle) => string): { art: string; text: string; sub?: string; szene: number; szenen?: number }[] {
  return (project.overlays ?? [])
    .filter((o) => o.kind === "text" && o.textStyle && TEXT_STYLES.includes(o.textStyle))
    .flatMap((o) => {
      const a = project.scenes.findIndex((s) => s.id === o.from);
      const b = project.scenes.findIndex((s) => s.id === o.to);
      if (a < 0) return [];
      return [{ art: nameOf(o.textStyle as TextStyle), text: o.text ?? "", ...(o.sub ? { sub: o.sub } : {}), szene: a + 1, ...(b > a ? { szenen: b - a + 1 } : {}) }];
    });
}
