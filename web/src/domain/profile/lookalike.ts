// "Wer spielt wie du?": the player's measured style (style.ts axes) set
// beside a hand-picked list of famous players. The players' values are our
// reading of their well-known way of playing (attacking genius, endgame
// grinder, safety first), not a measurement of their games, and the report
// says so. The match only names a player when the user's style rests on
// enough games (STYLE_MIN_GAMES) and says plainly where the two differ.

import type { StyleProfile } from "./models";
import { t } from "../../i18n";

export type StyleKey = "aggression" | "tactical" | "trading" | "risk" | "endgame";
export const STYLE_KEYS: readonly StyleKey[] = ["aggression", "tactical", "trading", "risk", "endgame"];

export interface Legend {
  id: string;
  name: string;
  /** World champion years or what the player is known for, one short line. */
  known: string;
  /** One sentence on the style that made the player famous. */
  style: string;
  /** Our reading of the style on the axes of style.ts, 0..100. */
  axes: Record<StyleKey, number>;
  /** First moves the player preferred with White. */
  first: string[];
  /** Opening families the player is known for (matched against the user's opening names). */
  openings: string[];
}

export const LEGENDS: readonly Legend[] = [
  {
    id: "tal",
    name: "Mikhail Tal",
    known: t("Weltmeister 1960, der Magier aus Riga"),
    style: t("Opferte Figuren für den Angriff und zog Gegner in Stellungen, in denen nur Rechnen half."),
    axes: { aggression: 95, tactical: 95, trading: 20, risk: 92, endgame: 30 },
    first: ["e4"],
    openings: ["Sicilian", "King's Indian", "Benoni"],
  },
  {
    id: "kasparov",
    name: "Garry Kasparov",
    known: t("Weltmeister 1985 bis 2000"),
    style: t("Dynamisch und energisch: Initiative um fast jeden Preis, tief vorbereitet."),
    axes: { aggression: 85, tactical: 80, trading: 35, risk: 70, endgame: 45 },
    first: ["e4", "d4"],
    openings: ["Sicilian", "King's Indian", "Grunfeld", "Queen's Gambit"],
  },
  {
    id: "fischer",
    name: "Bobby Fischer",
    known: t("Weltmeister 1972"),
    style: t("Klar und kompromisslos: aktive Figuren, saubere Technik, spielte immer auf Sieg."),
    axes: { aggression: 70, tactical: 65, trading: 55, risk: 50, endgame: 70 },
    first: ["e4"],
    openings: ["Ruy Lopez", "Sicilian", "King's Indian", "Grunfeld"],
  },
  {
    id: "carlsen",
    name: "Magnus Carlsen",
    known: t("Weltmeister 2013 bis 2023"),
    style: t("Universell: spielt jede Stellung und quetscht aus kleinen Vorteilen im Endspiel Siege."),
    axes: { aggression: 50, tactical: 50, trading: 62, risk: 45, endgame: 90 },
    first: ["e4", "d4", "Nf3", "c4"],
    openings: ["Ruy Lopez", "Catalan", "Sicilian", "Italian", "London"],
  },
  {
    id: "capablanca",
    name: "José Raúl Capablanca",
    known: t("Weltmeister 1921 bis 1927"),
    style: t("Einfach und klar: vereinfachte gern und gewann die Endspiele fast mühelos."),
    axes: { aggression: 35, tactical: 35, trading: 80, risk: 20, endgame: 95 },
    first: ["d4", "e4"],
    openings: ["Queen's Gambit", "Ruy Lopez"],
  },
  {
    id: "karpov",
    name: "Anatoly Karpov",
    known: t("Weltmeister 1975 bis 1985"),
    style: t("Würgegriff statt Feuerwerk: nahm dem Gegner Zug um Zug alle Möglichkeiten."),
    axes: { aggression: 30, tactical: 35, trading: 70, risk: 15, endgame: 80 },
    first: ["e4", "d4"],
    openings: ["Caro-Kann", "Ruy Lopez", "Queen's Indian"],
  },
  {
    id: "petrosian",
    name: "Tigran Petrosian",
    known: t("Weltmeister 1963 bis 1969"),
    style: t("Sicherheit zuerst: erkannte Gefahren, bevor sie entstanden, und verlor fast nie."),
    axes: { aggression: 15, tactical: 30, trading: 65, risk: 10, endgame: 70 },
    first: ["d4", "c4", "Nf3"],
    openings: ["French", "Caro-Kann", "English", "King's Indian Attack"],
  },
  {
    id: "nakamura",
    name: "Hikaru Nakamura",
    known: t("einer der stärksten Blitzspieler der Welt"),
    style: t("Schnell, kreativ und taktisch scharf, mit einem Händchen für verrückte Stellungen."),
    axes: { aggression: 75, tactical: 85, trading: 40, risk: 75, endgame: 55 },
    first: ["e4", "d4"],
    openings: ["Sicilian", "King's Indian", "London", "Berlin"],
  },
  {
    id: "firouzja",
    name: "Alireza Firouzja",
    known: t("jüngster Spieler, der 2800 erreichte"),
    style: t("Furchtlos und angriffslustig: sucht die Komplikation statt der sicheren Variante."),
    axes: { aggression: 85, tactical: 80, trading: 30, risk: 82, endgame: 40 },
    first: ["e4"],
    openings: ["Sicilian", "Ruy Lopez", "Italian"],
  },
  {
    id: "kramnik",
    name: "Vladimir Kramnik",
    known: t("Weltmeister 2000 bis 2007"),
    style: t("Solide und tief: neutralisierte sogar Kasparov und gewann mit feiner Technik."),
    axes: { aggression: 30, tactical: 40, trading: 75, risk: 25, endgame: 75 },
    first: ["d4", "Nf3"],
    openings: ["Berlin", "Catalan", "Petrov", "Queen's Gambit"],
  },
  {
    id: "anand",
    name: "Viswanathan Anand",
    known: t("Weltmeister 2007 bis 2013"),
    style: t("Blitzschnelles Verständnis: spielte ausgewogen und schlug zu, sobald sich eine Chance bot."),
    axes: { aggression: 60, tactical: 70, trading: 50, risk: 50, endgame: 55 },
    first: ["e4", "d4"],
    openings: ["Sicilian", "Semi-Slav", "Ruy Lopez"],
  },
  {
    id: "morphy",
    name: "Paul Morphy",
    known: t("inoffizieller Weltmeister der 1850er"),
    style: t("Entwicklung, offene Linien, Angriff: seine Partien sind bis heute Lehrbeispiele."),
    axes: { aggression: 90, tactical: 85, trading: 30, risk: 70, endgame: 25 },
    first: ["e4"],
    openings: ["Italian", "Evans Gambit", "King's Gambit", "Philidor"],
  },
  {
    id: "polgar",
    name: "Judit Polgár",
    known: t("stärkste Spielerin der Geschichte"),
    style: t("Kompromisslose Angriffe auf den König, gewann gegen fast alle Weltmeister ihrer Zeit."),
    axes: { aggression: 90, tactical: 90, trading: 25, risk: 80, endgame: 35 },
    first: ["e4"],
    openings: ["Sicilian", "King's Indian", "Ruy Lopez"],
  },
  {
    id: "rubinstein",
    name: "Akiba Rubinstein",
    known: t("Meister der Turmendspiele"),
    style: t("Ruhiger Aufbau und unvergleichliche Endspieltechnik, vor allem mit Türmen."),
    axes: { aggression: 35, tactical: 35, trading: 70, risk: 25, endgame: 92 },
    first: ["d4"],
    openings: ["Queen's Gambit", "Nimzo-Indian", "French"],
  },
  {
    id: "ding",
    name: "Ding Liren",
    known: t("Weltmeister 2023"),
    style: t("Geduldig und flexibel: hält die Stellung lange im Gleichgewicht und wartet auf seinen Moment."),
    axes: { aggression: 45, tactical: 55, trading: 60, risk: 35, endgame: 62 },
    first: ["d4", "Nf3"],
    openings: ["Catalan", "Queen's Gambit", "Ruy Lopez", "Slav"],
  },
];

/** One opening of the user with its games, as the report hands it in. */
export interface OpeningUse {
  name: string;
  games: number;
}

export interface Trait {
  key: StyleKey;
  /** The axis' word for this side, e.g. "angriffslustig". */
  label: string;
}

export interface LookalikeMatch {
  legend: Legend;
  /** 0..100: how close the style vectors are (100 = identical), openings add a little. */
  closeness: number;
  /** Clear sides of the user's style that the player shares. */
  shared: Trait[];
  /** The clearest difference, so the comparison stays honest. */
  differs: (Trait & { legendLabel: string }) | null;
  /** Opening families the user plays that the player is known for. */
  openings: string[];
  /** Same favourite first move with White. */
  sameFirst: string | null;
}

export interface Lookalike {
  best: LookalikeMatch;
  /** The next two, for "auch nah dran". */
  runners: LookalikeMatch[];
  /** False when every axis of the user sits close to the middle: then the match is a balanced player by nature. */
  pronounced: boolean;
}

// An axis counts as a clear side of the user once it is this far from 50 and
// further than its own uncertainty.
const CLEAR = 10;
// The player's reading counts as a side from this distance.
const LEGEND_CLEAR = 15;
// Root-mean-square gap to closeness: 0 points apart = 100, 50 apart = 0.
const CLOSENESS_SCALE = 2;
// Openings can add at most this much: style decides, openings break ties.
const OPENING_BONUS = 8;
const FIRST_BONUS = 3;

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Whether a user opening name belongs to a family ("Sicilian Defense: Najdorf" → "Sicilian"). */
export function openingMatches(name: string, family: string): boolean {
  const n = ` ${norm(name)} `;
  const f = norm(family);
  // "Ruy Lopez" is also called the Spanish game; "Grunfeld" is spelled with an umlaut in some books.
  const aliases: Record<string, string[]> = { "ruy lopez": ["ruy lopez", "spanish"], grunfeld: ["grunfeld", "gruenfeld"], "king s indian": ["king s indian defense", "king s indian defence"], "king s indian attack": ["king s indian attack"] };
  return (aliases[f] ?? [f]).some((a) => n.includes(` ${a} `) || n.startsWith(` ${a}`));
}

function sideOf(value: number, margin: number, clear: number): -1 | 0 | 1 {
  const d = value - 50;
  if (Math.abs(d) < Math.max(clear, margin)) return 0;
  return d > 0 ? 1 : -1;
}

/**
 * The famous player whose style is closest to the user's. Null without a
 * style (too few analysed games) or without the five axes.
 */
export function findLookalike(style: StyleProfile | null, openings: OpeningUse[] = [], firstMove: string | null = null, legends: readonly Legend[] = LEGENDS): Lookalike | null {
  if (!style) return null;
  const axes = new Map(style.axes.map((a) => [a.key, a]));
  if (!STYLE_KEYS.every((k) => axes.has(k))) return null;
  const total = openings.reduce((s, o) => s + o.games, 0);

  const matches = legends.map((legend): LookalikeMatch => {
    const sq = STYLE_KEYS.reduce((s, k) => s + (axes.get(k)!.value - legend.axes[k]) ** 2, 0) / STYLE_KEYS.length;
    const families = legend.openings.filter((f) => openings.some((o) => openingMatches(o.name, f)));
    const share = total ? openings.filter((o) => legend.openings.some((f) => openingMatches(o.name, f))).reduce((s, o) => s + o.games, 0) / total : 0;
    const sameFirst = firstMove && legend.first.includes(firstMove) ? firstMove : null;
    const closeness = Math.max(0, Math.min(100, 100 - Math.sqrt(sq) * CLOSENESS_SCALE + share * OPENING_BONUS + (sameFirst ? FIRST_BONUS : 0)));

    const shared: Trait[] = [];
    let differs: LookalikeMatch["differs"] = null;
    let widest = 0;
    for (const k of STYLE_KEYS) {
      const a = axes.get(k)!;
      const mine = sideOf(a.value, a.margin ?? 0, CLEAR);
      const theirs = sideOf(legend.axes[k], 0, LEGEND_CLEAR);
      if (mine !== 0 && mine === theirs) shared.push({ key: k, label: mine > 0 ? a.high_label : a.low_label });
      const gap = Math.abs(a.value - legend.axes[k]);
      // A difference is only named where the two stand on opposite sides of the middle.
      if (mine !== 0 && theirs !== 0 && mine !== theirs && gap > widest) {
        widest = gap;
        differs = { key: k, label: mine > 0 ? a.high_label : a.low_label, legendLabel: theirs > 0 ? a.high_label : a.low_label };
      }
    }
    return { legend, closeness: Math.round(closeness), shared, differs, openings: families, sameFirst };
  });
  matches.sort((a, b) => b.closeness - a.closeness || a.legend.name.localeCompare(b.legend.name));
  const pronounced = STYLE_KEYS.some((k) => sideOf(axes.get(k)!.value, axes.get(k)!.margin ?? 0, CLEAR) !== 0);
  return { best: matches[0], runners: matches.slice(1, 3), pronounced };
}
