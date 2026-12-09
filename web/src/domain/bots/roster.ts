// The bots: a ladder of standard opponents from beginner to full engine
// strength, and special bots with a character of their own. A bot is data
// (search depth, how blurry its judgement is, what it likes); engineBot.ts
// plays it.
//
// The Elo values are rough: a bot's strength comes from a shallow search plus
// deliberate slips, so they are labelled "about" everywhere and sorted by how
// the bots score against each other (tests/domain/bots.test.ts plays them out).
import { Chess, type Move } from "chess.js";

import { detectSacrifice } from "../classifier";
import { t } from "../../i18n";
import {
  brilliance,
  type Flavor,
  kingSquare,
  landsEnPrise,
  materialSwing,
  mirrorUci,
  pieceCount,
  PIECE_CP,
  squareDistance,
} from "./pick";
import type { BotSpec, OpeningFamily } from "./types";
import { SPECIAL_VOICES, standardVoice, type Tone } from "./voices";

const rankOf = (sq: string) => Number(sq[1]);

function std(
  id: string,
  name: string,
  title: string,
  tagline: string,
  elo: number | null,
  glyph: BotSpec["glyph"],
  hue: number,
  tone: Tone,
  greet: string[],
  plan: BotSpec["plan"],
  selection: BotSpec["selection"],
  extra: Partial<BotSpec> = {},
): BotSpec {
  return { id, kind: "standard", name, title, tagline, elo, glyph, hue, plan, selection, pace: { minMs: 500, maxMs: 1600 }, voice: standardVoice(tone, greet), ...extra };
}

const trade = (m: Move): number => (m.isCapture() && m.captured ? (PIECE_CP[m.captured] >= PIECE_CP[m.piece] - 60 ? 1 : 0.35) : 0);

/** The move offers an even exchange: it lands where an equal piece can take it and a defender takes back. */
function offersTrade(board: Chess, m: Move): number {
  const b = new Chess(board.fen());
  b.move(m.san);
  const enemy = b.attackers(m.to, b.turn());
  if (!enemy.length || !b.attackers(m.to, m.color).length) return 0;
  const cheapest = Math.min(...enemy.map((s) => PIECE_CP[b.get(s)!.type] || 20_000));
  return cheapest >= PIECE_CP[m.piece] - 60 && cheapest <= PIECE_CP[m.piece] + 60 ? 0.6 : 0;
}

const FLAVORS: Record<string, Flavor> = {
  brilla: (c, env) => brilliance(c, env),
  gerd: (c, env) => {
    const swing = materialSwing(env.fen, c.line.pv, 3);
    return swing <= -80 ? Math.min(1, -swing / 250) : 0;
  },
  attila: (_c, _env, board, m) => {
    const enemyKing = kingSquare(board, m.color === "w" ? "b" : "w");
    const near = m.piece !== "k" && enemyKing ? (1 - squareDistance(m.to, enemyKing) / 7) * 0.3 : 0;
    return (m.san.includes("+") ? 0.55 : 0) + (m.isCapture() ? 0.2 : 0) + near;
  },
  manfred: (c, env, board, m) => {
    let v = 0.45;
    if (m.isKingsideCastle() || m.isQueensideCastle()) v += 0.45;
    if (landsEnPrise(board, m)) v -= 0.4;
    if (detectSacrifice(env.fen, c.uci)) v -= 0.3;
    const advanced = m.color === "w" ? rankOf(m.to) >= 5 : rankOf(m.to) <= 4;
    if (m.piece === "p" && advanced && m.to[0] !== "d" && m.to[0] !== "e") v -= 0.2;
    if (env.bestWp >= 0.62) v += trade(m) * 0.3;
    return v;
  },
  tilda: (_c, _env, board, m) => Math.max(trade(m), offersTrade(board, m)),
  bruno: (_c, _env, _board, m) => {
    if (m.piece !== "p") return 0;
    const progress = m.color === "w" ? (rankOf(m.to) - 2) / 5 : (7 - rankOf(m.to)) / 5;
    return 0.45 + Math.max(0, Math.min(1, progress)) * 0.55;
  },
  sven: (_c, _env, _board, m) => (m.piece === "n" ? (m.isCapture() ? 1 : 0.8) : m.piece === "b" ? 0.15 : 0),
  dora: (_c, env, _board, m) => {
    if (m.piece !== "q") return 0;
    if (env.ply < 12) return m.isCapture() ? 1 : 0.9;
    return 0.5;
  },
  charlie: (_c, env) => env.rng(),
  cleo: (c, env) => (env.lastUci && c.uci === mirrorUci(env.lastUci) ? 1 : 0),
  edgar: (_c, _env, board, m) => (pieceCount(board) > 14 ? trade(m) : m.isCapture() ? 0.2 : 0),
  rolf: (c) => 1 - Math.min(1, Math.abs(c.wp - 0.5) * 3),
  frieda: (c, _env, board, m) => {
    if (c.wp < 0.45) return 0;
    const b = new Chess(board.fen());
    b.move(m.san);
    const reply = c.line.pv[1] ?? "";
    // Bait: a pawn or piece the opponent can take for free, but the engine says taking it is wrong.
    for (const r of b.moves({ verbose: true })) {
      if (!r.isCapture() || r.captured === undefined || PIECE_CP[r.captured] < 100) continue;
      if (r.from + r.to + (r.promotion ?? "") === reply) continue;
      if (b.attackers(r.to, m.color).length === 0) return 1;
    }
    return 0;
  },
};

const FAMILIES: { white: OpeningFamily[]; black: OpeningFamily[] } = {
  white: [
    { match: /Italian Game|Giuoco/, label: t("Heute spiele ich die Italienische Partie.") },
    { match: /Ruy Lopez/, label: t("Heute spiele ich die Spanische Partie.") },
    { match: /London System/, label: t("Heute spiele ich das Londoner System.") },
    { match: /Queen's Gambit/, label: t("Heute spiele ich das Damengambit.") },
    { match: /English Opening/, label: t("Heute spiele ich Englisch.") },
    { match: /Scotch Game/, label: t("Heute spiele ich die Schottische Partie.") },
    { match: /Vienna Game/, label: t("Heute spiele ich die Wiener Partie.") },
  ],
  black: [
    { match: /Sicilian Defense/, label: t("Heute verteidige ich mich mit Sizilianisch.") },
    { match: /French Defense/, label: t("Heute verteidige ich mich mit Französisch.") },
    { match: /Caro-Kann/, label: t("Heute verteidige ich mich mit Caro-Kann.") },
    { match: /King's Indian/, label: t("Heute verteidige ich mich mit Königsindisch.") },
    { match: /Scandinavian/, label: t("Heute verteidige ich mich mit Skandinavisch.") },
    { match: /Slav Defense/, label: t("Heute verteidige ich mich mit Slawisch.") },
    { match: /Nimzo-Indian/, label: t("Heute verteidige ich mich mit Nimzo-Indisch.") },
  ],
};

function special(
  id: string,
  name: string,
  title: string,
  tagline: string,
  elo: number,
  glyph: BotSpec["glyph"],
  hue: number,
  plan: BotSpec["plan"],
  selection: BotSpec["selection"],
  extra: Partial<BotSpec> = {},
): BotSpec {
  return { id, kind: "special", name, title, tagline, elo, glyph, hue, plan, selection, pace: { minMs: 900, maxMs: 2600 }, voice: SPECIAL_VOICES[id](), ...extra };
}

let cache: BotSpec[] | null = null;

/** All bots, standard ladder first, then the special ones. Built once (texts follow the page language). */
export function roster(): BotSpec[] {
  cache ??= [
    std("emil", "Emil", t("Der Neuling"), t("Hat gerade gelernt, wie die Figuren ziehen. Übersieht fast alles."), 400, "p", 150, "beginner", [t("Hallo! Ich bin Emil. Ich habe gerade erst angefangen."), t("Hi! Ich weiß noch nicht viel, aber ich gebe mir Mühe.")], { depth: 1, multiPv: 8 }, { temperature: 0.18, slip: 0.25, wild: 0.25 }, { pace: { minMs: 600, maxMs: 1800 } }),
    std("mia", "Mia", t("Die Entdeckerin"), t("Spielt frei von der Leber weg und hängt gern mal eine Figur ein."), 650, "p", 170, "beginner", [t("Hallo, ich bin Mia! Wollen wir spielen?"), t("Los geht es, ich habe heute gute Laune.")], { depth: 1, multiPv: 8 }, { temperature: 0.12, slip: 0.15, wild: 0.1 }),
    std("jonas", "Jonas", t("Der Fleißige"), t("Kennt die Grundregeln, patzt aber noch oft."), 850, "n", 190, "beginner", [t("Hallo, ich bin Jonas. Ich übe viel."), t("Los, ich bin bereit. Aber sei bitte nett.")], { depth: 2, multiPv: 6 }, { temperature: 0.08, slip: 0.1, wild: 0.04 }, { bookPlies: 4 }),
    std("lena", "Lena", t("Die Solide"), t("Spielt ordentlich, sieht einfache Taktiken, übersieht aber die versteckten."), 1050, "b", 205, "club", [t("Hi, ich bin Lena. Viel Spaß!"), t("Schön, dass du da bist. Fangen wir an.")], { depth: 3, multiPv: 6 }, { temperature: 0.055, slip: 0.06 }, { bookPlies: 6 }),
    std("paul", "Paul", t("Der Vereinsanfänger"), t("Kennt Eröffnungsgrundsätze und sieht einfache Zweizüger."), 1250, "r", 220, "club", [t("Servus, ich bin Paul, frisch im Verein."), t("Auf eine faire Partie!")], { depth: 4, multiPv: 5 }, { temperature: 0.04, slip: 0.04 }, { bookPlies: 8 }),
    std("sophie", "Sophie", t("Die Taktikerin"), t("Sieht fast alle Gabeln und Fesselungen, nur die tiefen Pläne nicht."), 1450, "r", 235, "club", [t("Hallo, ich bin Sophie. Bring deine Taktik mit."), t("Gut, dass du da bist. Ich liebe Taktik.")], { depth: 5, multiPv: 5 }, { temperature: 0.03, slip: 0.025 }, { bookPlies: 10 }),
    std("max", "Max", t("Der Vereinsspieler"), t("Solides Vereinsniveau. Wer patzt, verliert."), 1650, "q", 250, "club", [t("Max hier. Zeig mal, was du kannst."), t("Eine Partie? Gerne.")], { depth: 6, movetimeMs: 300, multiPv: 4 }, { temperature: 0.02, slip: 0.012 }, { bookPlies: 10 }),
    std("clara", "Clara", t("Die Turnierspielerin"), t("Sehr sauber. Bestraft jede Ungenauigkeit."), 1850, "q", 265, "strong", [t("Clara. Ich bin vorbereitet."), t("Fangen wir an. Fehler kosten.")], { depth: 8, movetimeMs: 400, multiPv: 3 }, { temperature: 0.012 }, { bookPlies: 12, pace: { minMs: 700, maxMs: 2200 } }),
    std("viktor", "Viktor", t("Der Experte"), t("Spielt wie ein starker Turnierspieler und kennt die Theorie."), 2050, "k", 280, "strong", [t("Viktor. Viel Glück, du wirst es brauchen."), t("Ich spiele ernsthaft. Du auch?")], { depth: 10, movetimeMs: 600, multiPv: 3 }, { temperature: 0.008 }, { bookPlies: 14, pace: { minMs: 800, maxMs: 2600 } }),
    std("ivana", "Ivana", t("Die Meisterin"), t("Meisterniveau. Macht kaum Fehler und nutzt jeden deiner aus."), 2300, "k", 295, "strong", [t("Ivana. Wir werden sehen, wie weit du kommst."), t("Du wolltest ein echtes Spiel. Hier ist es.")], { depth: 12, movetimeMs: 900, multiPv: 2 }, { temperature: 0.004 }, { bookPlies: 16, pace: { minMs: 900, maxMs: 2800 } }),
    std("caissa", "Caissa", t("Die Engine"), t("Die Engine in voller Stärke. Kein Mensch kann sie schlagen."), null, "k", 320, "strong", [t("Ich bin die Engine. Keine Gnade."), t("Viel Erfolg. Ernsthaft.")], { depth: 40, movetimeMs: 1500, multiPv: 1 }, { temperature: 0.004 }, { pace: { minMs: 900, maxMs: 2500 } }),

    special("brilla", "Brilla", t("Die Brillante"), t("Spielt, wenn sie kann, nur brillante Opfer. Der gewöhnliche Zug interessiert sie nicht."), 2100, "q", 45, { depth: 10, movetimeMs: 700, multiPv: 6 }, { temperature: 0.02, give: 0.1, flavor: FLAVORS.brilla }),
    special("gerd", "Gambit-Gerd", t("Der Gambitspieler"), t("Opfert Material schon in der Eröffnung und lebt von der Entwicklung."), 1900, "p", 20, { depth: 9, movetimeMs: 500, multiPv: 6 }, { temperature: 0.02, give: 0.16, flavor: FLAVORS.gerd }, { bookPlies: 6 }),
    special("attila", "Attila", t("Der Königsjäger"), t("Gibt Schach, schlägt zu, rückt dem König auf den Leib."), 1700, "r", 5, { depth: 7, movetimeMs: 400, multiPv: 6 }, { temperature: 0.025, give: 0.12, flavor: FLAVORS.attila }),
    special("manfred", "Manfred", t("Die Mauer"), t("Rochiert früh, hält die Struktur zusammen und verliert selten die Geduld."), 1900, "r", 215, { depth: 9, movetimeMs: 500, multiPv: 5 }, { temperature: 0.015, give: 0.1, flavor: FLAVORS.manfred }, { draw: { fromPly: 30, maxWp: 0.55 } }),
    special("tilda", "Tilda", t("Die Tauscherin"), t("Tauscht bei jeder Gelegenheit, am liebsten die Damen."), 1600, "b", 175, { depth: 6, movetimeMs: 300, multiPv: 6 }, { temperature: 0.025, give: 0.2, flavor: FLAVORS.tilda }),
    special("bruno", "Bruno", t("Der Bauernsturm"), t("Schiebt die Bauern nach vorn und überrollt dich mit ihnen."), 1500, "p", 35, { depth: 6, movetimeMs: 300, multiPv: 6 }, { temperature: 0.03, give: 0.22, flavor: FLAVORS.bruno }),
    special("sven", "Sven", t("Der Springerfreund"), t("Liebt Springer über alles und sucht jede Gabel."), 1600, "n", 100, { depth: 6, movetimeMs: 300, multiPv: 6 }, { temperature: 0.025, give: 0.12, flavor: FLAVORS.sven }),
    special("dora", "Dora", t("Die Damenfreundin"), t("Bringt die Dame sofort ins Spiel und jagt Schäfermatt."), 1300, "q", 330, { depth: 4, multiPv: 6 }, { temperature: 0.04, give: 0.2, flavor: FLAVORS.dora }),
    special("charlie", "Charlie", t("Das Chaos"), t("Spielt nach Laune, aber nie ganz sinnlos. Unberechenbar."), 1200, "n", 280, { depth: 4, multiPv: 8 }, { temperature: 0.05, give: 0.3, flavor: FLAVORS.charlie, slip: 0.1 }),
    special("cleo", "Cleo", t("Der Spiegel"), t("Spiegelt jeden deiner Züge, solange es nicht zu teuer wird."), 1500, "b", 190, { depth: 7, movetimeMs: 350, multiPv: 12 }, { temperature: 0.02, give: 0.25, flavor: FLAVORS.cleo }),
    special("gustav", "Gustav", t("Der Großzügige"), t("Spielt stark, verschenkt aber gelegentlich eine Figur. Nimmst du sie?"), 1800, "n", 60, { depth: 9, movetimeMs: 500, multiPv: 3 }, { temperature: 0.012 }, { gifts: { max: 2, fromPly: 12, chance: 0.12 } }),
    special(
      "edgar",
      "Edgar",
      t("Der Endspieler"),
      t("Im Mittelspiel schwach, im Endspiel ein Uhrwerk. Er tauscht, bis du verlierst."),
      1900,
      "k",
      120,
      ({ pieces }) => (pieces > 14 ? { depth: 3, multiPv: 4 } : { depth: 14, movetimeMs: 900, multiPv: 2 }),
      { temperature: 0.02, give: 0.1, flavor: FLAVORS.edgar },
    ),
    special("berta", "Berta", t("Das Blitzkind"), t("Zieht nach Sekundenbruchteilen. Spielt schnell, gut und gnadenlos."), 1600, "p", 55, { depth: 4, movetimeMs: 120, multiPv: 4 }, { temperature: 0.03 }, { pace: { minMs: 120, maxMs: 420 } }),
    special("gregor", "Gregor", t("Der Grübler"), t("Denkt ewig nach. Stark, aber die Uhr läuft auch für ihn."), 2200, "k", 255, { depth: 12, movetimeMs: 2500, multiPv: 2 }, { temperature: 0.004 }, { pace: { minMs: 3500, maxMs: 7500, clockShare: 0.12 } }),
    special("olga", "Olga", t("Die Eröffnungsprofi"), t("Kommt mit einer festen Eröffnung und spielt sie bis zum Ende der Theorie."), 1900, "b", 340, { depth: 9, movetimeMs: 500, multiPv: 3 }, { temperature: 0.012 }, { repertoire: FAMILIES }),
    special(
      "sam",
      "Sam",
      t("Der Sparringspartner"),
      t("Passt sich dir an: lässt dich nicht abhängen, lässt dich aber auch nicht gewinnen."),
      1700,
      "r",
      160,
      { depth: 8, movetimeMs: 400, multiPv: 5 },
      ({ bestWp }) => (bestWp > 0.7 ? { temperature: 0.09, slip: 0.15 } : bestWp < 0.4 ? { temperature: 0.012 } : { temperature: 0.03 }),
    ),
    special("rolf", "Rolf", t("Der Pazifist"), t("Will Frieden. Bleibt im Gleichgewicht und nimmt Remis, wo er kann."), 2000, "k", 200, { depth: 10, movetimeMs: 600, multiPv: 5 }, { temperature: 0.015, give: 0.45, flavor: FLAVORS.rolf }, { draw: { fromPly: 6, maxWp: 0.8 } }),
    special("frieda", "Frieda", t("Die Fallenstellerin"), t("Lässt Bauern und Figuren hängen, die du lieber nicht nehmen solltest."), 1800, "q", 10, { depth: 9, movetimeMs: 500, multiPv: 6 }, { temperature: 0.015, give: 0.1, flavor: FLAVORS.frieda }),
  ];
  return cache;
}

export const botById = (id: string): BotSpec | undefined => roster().find((b) => b.id === id);
