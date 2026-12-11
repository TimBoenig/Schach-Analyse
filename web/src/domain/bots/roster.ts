// The bots: a ladder of standard opponents from beginner to full engine
// strength, and special bots with a character of their own. A bot is data
// (search depth, how blurry its judgement is, what it likes); engineBot.ts
// plays it.
//
// The Elo values are rough: a bot's strength comes from a shallow search plus
// deliberate slips, so they are labelled "about" everywhere and sorted by how
// the bots score against each other (tests/domain/bots.test.ts plays them out).
import { Chess, type Move } from "chess.js";

import { t } from "../../i18n";
import {
  brilliance,
  type Flavor,
  kingSquare,
  materialSwing,
  mirrorUci,
  PIECE_CP,
  squareDistance,
} from "./pick";
import type { BotSpec } from "./types";
import { SPECIAL_VOICES, standardVoice, type Tone } from "./voices";

/** Dr. Hyde: the mood changes every six of his moves (12 half-moves). */
const hydePhase = (ply: number): number => Math.floor(ply / 12) % 2;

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

const FLAVORS: Record<string, Flavor> = {
  brilla: (c, env) => brilliance(c, env),
  attila: (c, env, board, m) => {
    const enemyKing = kingSquare(board, m.color === "w" ? "b" : "w");
    const near = m.piece !== "k" && enemyKing ? (1 - squareDistance(m.to, enemyKing) / 7) * 0.3 : 0;
    // A piece thrown at the king counts double: the hunter pays material for the attack.
    const swing = materialSwing(env.fen, c.line.pv, 3);
    const thrown = swing <= -150 && enemyKing && squareDistance(m.to, enemyKing) <= 3 ? 0.4 : 0;
    return (m.san.includes("+") ? 0.55 : 0) + (m.isCapture() ? 0.2 : 0) + near + thrown;
  },
  cleo: (c, env) => (env.lastUci && c.uci === mirrorUci(env.lastUci) ? 1 : 0),
  // The draw bot: the nearer the line stays to equal, the better, and even trades are welcome.
  // Being better is no reason to leave the drawn path, so winning chances above 50% are not rewarded.
  remy: (c, _env, _board, m) => {
    const equal = 1 - Math.min(1, Math.abs(c.wp - 0.5) * 2.2);
    const evenTrade = m.isCapture() && m.captured && PIECE_CP[m.captured] >= PIECE_CP[m.piece] - 60 ? 0.35 : 0;
    return Math.min(1, equal * 0.75 + evenTrade);
  },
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

/** The pacifist never starts a capture; only taking back on the square where his piece was just taken is allowed. */
const paxForbids = (m: Move, _board: Chess, last: { capture: boolean; to: string | null }): boolean => m.isCapture() && !(last.capture && last.to === m.to);

/** A repertoire: the book lines (matched on the English opening names) a bot plays as White and as Black. */
function repertoire(label: { white: string; black: string }, white: RegExp[], black: RegExp[]): BotSpec["repertoire"] {
  return { white: white.map((match) => ({ match, label: label.white })), black: black.map((match) => ({ match, label: label.black })) };
}

const TRAITS: Record<string, () => string> = {
  selma: () => t("Nie der beste Zug"),
  brilla: () => t("Opfert für die Schönheit"),
  attila: () => t("Jagt deinen König"),
  remy: () => t("Spielt auf Remis"),
  pax: () => t("Schlägt nie zuerst"),
  hyde: () => t("Zwei Gesichter"),
  cleo: () => t("Spiegelt dich"),
  frieda: () => t("Stellt Fallen"),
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
  return { id, kind: "special", name, title, tagline, trait: TRAITS[id]?.(), elo, glyph, hue, plan, selection, pace: { minMs: 900, maxMs: 2600 }, voice: SPECIAL_VOICES[id](), ...extra };
}

let cache: BotSpec[] | null = null;

/** All bots, standard ladder first, then the special ones. Built once (texts follow the page language). */
export function roster(): BotSpec[] {
  cache ??= [
    std("emil", "Spark", t("Der Neuling"), t("Hat gerade gelernt, wie die Figuren ziehen. Übersieht fast alles."), 400, "p", 150, "beginner", [t("Hallo! Ich bin Spark. Ich habe gerade erst angefangen."), t("Hi! Ich weiß noch nicht viel, aber ich gebe mir Mühe.")], { depth: 1, multiPv: 8 }, { temperature: 0.18, slip: 0.25, wild: 0.25 }, { pace: { minMs: 600, maxMs: 1800 } }),
    std("mia", "Wildcat", t("Die Entdeckerin"), t("Spielt frei von der Leber weg und hängt gern mal eine Figur ein."), 750, "n", 170, "beginner", [t("Ich bin Wildcat. Ich beiße, aber nicht immer richtig."), t("Los geht es, ich habe heute gute Laune.")], { depth: 2, multiPv: 7 }, { temperature: 0.1, slip: 0.12, wild: 0.07 }, { bookPlies: 4 }),
    std("lena", "Blade", t("Die Solide"), t("Spielt ordentlich, sieht einfache Taktiken, übersieht aber die versteckten."), 1050, "b", 205, "club", [t("Blade. Scharf, sauber, ohne Schnörkel."), t("Schön, dass du da bist. Fangen wir an.")], { depth: 3, multiPv: 6 }, { temperature: 0.055, slip: 0.06 }, { bookPlies: 6 }),
    std("max", "Raptor", t("Der Vereinsspieler"), t("Solides Vereinsniveau. Wer patzt, verliert."), 1650, "q", 250, "club", [t("Raptor hier. Zeig mal, was du kannst."), t("Eine Partie? Gerne.")], { depth: 6, movetimeMs: 300, multiPv: 4 }, { temperature: 0.02, slip: 0.012 }, { bookPlies: 10 }),
    std("clara", "Valkyrie", t("Die Turnierspielerin"), t("Sehr sauber. Bestraft jede Ungenauigkeit."), 1850, "r", 265, "strong", [t("Valkyrie. Ich bin vorbereitet."), t("Fangen wir an. Fehler kosten.")], { depth: 8, movetimeMs: 400, multiPv: 3 }, { temperature: 0.012 }, { bookPlies: 12, pace: { minMs: 700, maxMs: 2200 } }),
    std("ivana", "Tsarina", t("Die Meisterin"), t("Meisterniveau. Macht kaum Fehler und nutzt jeden deiner aus."), 2300, "k", 295, "strong", [t("Tsarina. Wir werden sehen, wie weit du kommst."), t("Du wolltest ein echtes Spiel. Hier ist es.")], { depth: 12, movetimeMs: 900, multiPv: 2 }, { temperature: 0.004 }, { bookPlies: 16, pace: { minMs: 900, maxMs: 2800 } }),
    std("caissa", "Leviathan", t("Die Engine"), t("Die Engine in voller Stärke. Kein Mensch kann sie schlagen."), null, "k", 320, "strong", [t("Ich bin Leviathan. Keine Gnade."), t("Viel Erfolg. Ernsthaft.")], { depth: 40, movetimeMs: 1500, multiPv: 1 }, { temperature: 0.004 }, { pace: { minMs: 900, maxMs: 2500 } }),

    special("selma", "Shadow", t("Die Zweite Wahl"), t("Spielt immer den zweitbesten Zug. Niemals den besten."), 1900, "b", 215, { depth: 12, movetimeMs: 800, multiPv: 3 }, { temperature: 0.01, rank: 1 }),
    special(
      "brilla",
      "Mr. Brilliant",
      t("Der Brillante"),
      t("Opfert Figuren für echte Brillanz, aber nur, wenn das Opfer hält: Er will gewinnen, nicht verlieren."),
      2000,
      "q",
      45,
      // Sound sacrifices only show up with depth; a wide but shallow search found plenty of sacrifices and no brilliant one.
      { depth: 14, movetimeMs: 1400, multiPv: 6 },
      // Only a move the classifier itself calls Brilliant is forced; lines heading for a sacrifice are preferred, plain sacrifices barely.
      { temperature: 0.015, give: 0.05, flavor: FLAVORS.brilla, must: { minFlavor: 1, maxLoss: 0.05, minWp: 0.4 } },
      {
        repertoire: repertoire(
          { white: t("Ich eröffne mit einem Gambit. Ohne Opfer kein Spiel."), black: t("Ich verteidige mich mit einem Gegengambit. Mut wird belohnt.") },
          [/King's Gambit/, /Danish Gambit/, /Evans Gambit/, /Smith-Morra/, /Vienna Gambit/, /Scotch Gambit/, /Blackmar-Diemer/, /Fried Liver/],
          [/Latvian/, /Englund/, /Albin Countergambit/, /Budapest/, /Benko/, /Schliemann/, /Elephant/],
        ),
      },
    ),
    special(
      "attila",
      "Kingslayer",
      t("Der Königsjäger"),
      t("Gibt Schach, wo er kann, wirft Figuren auf deinen König und fragt nie nach den Kosten."),
      1700,
      "r",
      5,
      { depth: 8, movetimeMs: 450, multiPv: 10 },
      { temperature: 0.025, give: 0.1, flavor: FLAVORS.attila, must: { minFlavor: 0.55, maxLoss: 0.08, minWp: 0.42 } },
      {
        repertoire: repertoire(
          { white: t("Ich greife direkt an. Dein König hat keine Zeit."), black: t("Ich verteidige mich scharf und greife von der Seite an.") },
          [/King's Gambit/, /Danish Gambit/, /Vienna Gambit/, /Grand Prix/, /Scotch Gambit/, /Bishop's Opening/],
          [/Sicilian Defense: (Accelerated )?Dragon/, /Latvian/, /Alekhine Defense: Four Pawns/, /King's Indian Defense: (Four Pawns|Sämisch)/, /Benko/],
        ),
      },
    ),
    special(
      "remy",
      "Iceman",
      t("Der Remiskönig"),
      t("Will nur eines: Remis. Wählt die drögsten Eröffnungen, tauscht alles ab und nimmt jedes Remisangebot an."),
      1900,
      "k",
      200,
      { depth: 10, movetimeMs: 600, multiPv: 8 },
      { temperature: 0.012, give: 0.55, flavor: FLAVORS.remy },
      {
        draw: { fromPly: 2, maxWp: 1 },
        repertoire: repertoire(
          { white: t("Heute wird es ruhig. Ich spiele auf ein sicheres Remis."), black: t("Ich verteidige mich bombenfest. Mehr als Remis brauche ich nicht.") },
          [/Exchange Variation/, /Giuoco Pianissimo/, /London System/, /Catalan/, /Four Knights/, /Petrov/, /Berlin/],
          [/Petrov/, /Berlin Defense/, /Exchange Variation/, /Caro-Kann/, /Slav Defense/, /Queen's Gambit Declined/, /Four Knights/],
        ),
      },
    ),
    special(
      "pax",
      "Monk",
      t("Der Pazifist"),
      t("Schlägt nie zuerst. Er nimmt nur zurück, wenn du ihm etwas genommen hast, und dann ohne Gnade."),
      1700,
      "p",
      130,
      { depth: 12, movetimeMs: 900, multiPv: 14 },
      { temperature: 0.008, forbid: paxForbids },
      {
        draw: { fromPly: 4, maxWp: 0.85 },
        repertoire: repertoire(
          { white: t("Ich baue eine geschlossene Stellung auf. Hier wird nichts geschlagen."), black: t("Ich mache die Stellung dicht. Geschlagen wird bei mir nicht.") },
          [/London System/, /Colle System/, /Stonewall/, /Torre Attack/, /King's Indian Attack/, /Réti/, /Bird/],
          [/Slav Defense/, /Caro-Kann/, /French Defense/, /Queen's Gambit Declined/, /Philidor/, /Stonewall/, /Old Indian/],
        ),
      },
    ),
    special(
      "hyde",
      "Dr. Hyde",
      t("Die Verwandlung"),
      t("Sechs Züge lang ein Meister, sechs Züge lang ein Monster. Wer gerade spielt, weiß er selbst nicht."),
      1700,
      "n",
      335,
      ({ ply }) => (hydePhase(ply) === 0 ? { depth: 11, movetimeMs: 600, multiPv: 3 } : { depth: 3, multiPv: 8 }),
      ({ ply }) => (hydePhase(ply) === 0 ? { temperature: 0.01 } : { temperature: 0.3, slip: 0.45, wild: 0.2 }),
      { phase: hydePhase },
    ),
    special("cleo", "Mirage", t("Der Spiegel"), t("Spiegelt jeden deiner Züge, wenn es irgendwie geht."), 1500, "b", 190, { depth: 7, movetimeMs: 350, multiPv: 14 }, { temperature: 0.02, give: 0.1, flavor: FLAVORS.cleo, must: { minFlavor: 1, maxLoss: 0.1, minWp: 0.4 } }),
    special(
      "frieda",
      "Black Widow",
      t("Die Fallenstellerin"),
      t("Spielt Fallen-Eröffnungen und lässt Bauern und Figuren hängen, die du lieber nicht nehmen solltest."),
      1800,
      "q",
      10,
      { depth: 9, movetimeMs: 500, multiPv: 8 },
      { temperature: 0.015, give: 0.08, flavor: FLAVORS.frieda, must: { minFlavor: 1, maxLoss: 0.08, minWp: 0.42 } },
      {
        gifts: { max: 1, fromPly: 14, chance: 0.06 },
        repertoire: repertoire(
          { white: t("Heute stelle ich dir gleich in der Eröffnung eine Falle."), black: t("Ich spiele eine Eröffnung mit vielen Fallen. Pass gut auf.") },
          [/Blackmar-Diemer/, /Fried Liver/, /Danish Gambit/, /Vienna Gambit/, /Halloween/, /Wayward Queen/, /Légal|Legal/],
          [/Englund/, /Budapest/, /Elephant/, /Latvian/, /Albin Countergambit/, /Fajarowicz/, /Traxler/],
        ),
      },
    ),
  ];
  return cache;
}

export const botById = (id: string): BotSpec | undefined => roster().find((b) => b.id === id);
