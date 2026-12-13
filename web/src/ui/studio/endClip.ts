// The closing clip: three to four seconds at the end of any video that show what the site does and send people to it. A bare "free
// analysis, endgameking.com" card asks for a visit and gives no reason; these first show the thing (a search that types itself, an
// accuracy ring, a list of typical mistakes, a league table, a blunder on the board with the app's move badge) and only then the
// address. The statistic cards carry their "Example data" tag (offboard.ts): they illustrate how the app presents a number and never
// claim real figures. Texts claim only what the site really does (free, no limit, runs in the browser, chess.com and Lichess import).
// 24 variants so a feed of videos does not end the same way every time. Pure: builds scenes, tested headless.
import { BRAND_DOMAIN } from "../../brand";
import { fill, t } from "../../i18n";
import { EN } from "../../i18n/enAll";
import { cardSeconds, PITCH_SECONDS } from "./offboard";
import { PHONE_SECONDS } from "./phoneOutro";
import { scene, type Scene, type StudioProject } from "./model";

type Lang = "de" | "en";

// Closing clips are ALWAYS English (Tim, 2026-12-09), whatever the page or project language: the dictionary is imported here
// instead of waiting for the lazy loader, because a German page never loads it and tr("en") would fall back to German.
const tr = (_l: Lang, de: string, params?: Record<string, unknown>): string => fill(EN[de] ?? de, params);

/**
 * The pitch outros: ONE scene without a cut, about 3.6 s. A search bar types the address, a statistic panel builds under it and a
 * call to action pops in ("free now, try it"). They are what "auto" and "random" choose from; the older clips below (a card, then an
 * address card) stay selectable by hand.
 */
export const PITCH_END_IDS = [
  "pitch_accuracy",
  "pitch_bestmoves",
  "pitch_mistakes",
  "pitch_openings",
  "pitch_phases",
  "pitch_patterns",
  "pitch_free",
  "pitch_import",
  "pitch_nosignup",
  "pitch_league",
  "pitch_friends",
  "pitch_chips",
  "pitch_modes",
  "pitch_graph",
  "pitch_endgame",
] as const;

/** Handy outros: a phone spins in over the board (phoneOutro.ts), one scene. Manual choice, never picked by auto or random. */
export const PHONE_END_IDS = ["phone"] as const;

export const END_CLIP_IDS = [
  ...PHONE_END_IDS,
  ...PITCH_END_IDS,
  "search",
  "ask",
  "accuracy",
  "bestmoves",
  "mistakes",
  "openings",
  "phases",
  "league",
  "friends",
  "free",
  "import",
  "strike",
  "chat",
  "list",
  "graph",
  "split",
  "ticker",
  "blunder",
  "mate",
  "fork",
  "bestmove",
  "book",
  "backrank",
  "fool",
  "progress",
  "report",
  "training",
  "patterns",
  "askopening",
  "askpoints",
  "sources",
  "modes",
  "nosignup",
  "handwork",
  "guess",
  "follow",
  "smothered",
  "gift",
] as const;
export type PitchEndId = (typeof PITCH_END_IDS)[number];
export type EndClipId = (typeof END_CLIP_IDS)[number];
export const isPitchEnd = (id: EndClipId): id is PitchEndId => (PITCH_END_IDS as readonly string[]).includes(id);

/** Seconds the closing clip aims for (the sum of its scenes varies by about a second around it). */
export const END_CLIP_SECONDS = 4;

/** What the "Zufall" choice and "auto" stand for next to the variants. */
export type EndClipChoice = EndClipId | "auto" | "random" | "off";

export const END_CLIP_LABEL: Record<EndClipId, () => string> = {
  phone: () => t("Handy mit der Seite"),
  pitch_accuracy: () => t("Suchleiste: Genauigkeit"),
  pitch_bestmoves: () => t("Suchleiste: Bestzüge"),
  pitch_mistakes: () => t("Suchleiste: Häufige Fehler"),
  pitch_openings: () => t("Suchleiste: Eröffnungen"),
  pitch_phases: () => t("Suchleiste: Partiephasen"),
  pitch_patterns: () => t("Suchleiste: Stärkste Muster"),
  pitch_free: () => t("Suchleiste: Gratis"),
  pitch_import: () => t("Suchleiste: Import"),
  pitch_nosignup: () => t("Suchleiste: Ohne Anmeldung"),
  pitch_league: () => t("Suchleiste: Rangliste"),
  pitch_friends: () => t("Suchleiste: Freunde"),
  pitch_chips: () => t("Suchleiste: Gratis, im Browser"),
  pitch_modes: () => t("Suchleiste: Drei Bereiche"),
  pitch_graph: () => t("Suchleiste: Bewertungskurve"),
  pitch_endgame: () => t("Suchleiste: Endspiel"),
  search: () => t("Suchleiste"),
  ask: () => t("Suchleiste: Fortschritt"),
  accuracy: () => t("Genauigkeit"),
  bestmoves: () => t("Beste Züge"),
  mistakes: () => t("Häufige Fehler"),
  openings: () => t("Eröffnungen"),
  phases: () => t("Partiephasen"),
  league: () => t("Rangliste"),
  friends: () => t("Freunde"),
  free: () => t("Gratis"),
  import: () => t("Import"),
  strike: () => t("Durchgestrichen"),
  chat: () => t("Coach-Chat"),
  list: () => t("Checkliste"),
  graph: () => t("Bewertungskurve"),
  split: () => t("Vorher und hier"),
  ticker: () => t("Schlagworte"),
  blunder: () => t("Brett: Patzer"),
  mate: () => t("Brett: Matt"),
  fork: () => t("Brett: Gabel"),
  bestmove: () => t("Brett: Bester Zug"),
  book: () => t("Brett: Eröffnung"),
  backrank: () => t("Brett: Grundreihe"),
  fool: () => t("Brett: Narrenmatt"),
  progress: () => t("30 Tage Entwicklung"),
  report: () => t("Spielerbericht"),
  training: () => t("Training heute"),
  patterns: () => t("Stärkste Muster"),
  askopening: () => t("Coach: Eröffnung"),
  askpoints: () => t("Coach: Punkte"),
  sources: () => t("Quellen"),
  modes: () => t("Drei Bereiche"),
  nosignup: () => t("Ohne Anmeldung"),
  handwork: () => t("Von Hand durchgestrichen"),
  guess: () => t("Raten oder wissen"),
  follow: () => t("Folgen"),
  smothered: () => t("Brett: Erstickungsmatt"),
  gift: () => t("Brett: Geschenk"),
};

const MIN_LEAD = 1.9;
const MAX_LEAD = 2.8;
const ADDRESS_SECONDS = 1.5;

/** The address card that closes every variant: the reason in a line, the address big. */
const address = (l: Lang, title: string): Scene =>
  scene({ card: "outro", title, text: tr(l, "Kostenlos auf *{site}*", { site: BRAND_DOMAIN }), duration: ADDRESS_SECONDS, camera: "corner", mood: "wow", transition: "zoom" });

/** The leading card scene sized to what the card needs to show all it has (but never a long wait). */
const card = (kind: "search" | "ring" | "bars" | "table" | "stat" | "strike" | "chat" | "list" | "graph" | "split" | "ticker", fields: Partial<Scene>, typed = ""): Scene => {
  const need = cardSeconds(kind, fields.options ?? [], typed || fields.title || "");
  return scene({ card: kind, duration: Math.round(Math.min(MAX_LEAD, Math.max(MIN_LEAD, need)) * 10) / 10, mood: "wow", ...fields });
};

/** One position from the app's analysis board with the move badge, as the proof. */
const board = (fields: Partial<Scene>): Scene => scene({ duration: 2.4, squeeze: true, mood: "wow", ...fields });

const LEGAL = "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4";

/** The calls to action, rotated over the pitch outros so a feed does not end on the same words every time. */
const call = (l: Lang, n: number): string => [tr(l, "Jetzt gratis ausprobieren"), tr(l, "Gratis starten"), tr(l, "Kostenlos testen")][n % 3];

/** One pitch outro: a single scene, no cut. `panel` names the statistic under the search bar, `rows` fill it. */
const pitch = (l: Lang, n: number, panel: "ring" | "bars" | "stat" | "table" | "chips" | "graph", rows: string[]): Scene[] => [
  scene({ card: "pitch", title: BRAND_DOMAIN, label: panel, options: rows, text: call(l, n), duration: PITCH_SECONDS, mood: "wow", camera: "corner" }),
];

/** The scenes of one closing clip, 3 to 4.5 s long, in the language `l`. */
export function endClipScenes(id: EndClipId, l: Lang): Scene[] {
  switch (id) {
    case "phone":
      return [scene({ phone: true, fen: "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3", moves: "3. Bc4 Bc5", duration: PHONE_SECONDS, squeeze: true, mood: "wow", camera: "corner" })];
    case "pitch_accuracy":
      return pitch(l, 0, "ring", ["74%", tr(l, "Deine Genauigkeit")]);
    case "pitch_bestmoves":
      return pitch(l, 1, "ring", ["61%", tr(l, "Deine Bestzüge")]);
    case "pitch_endgame":
      return pitch(l, 2, "ring", ["82%", tr(l, "Genauigkeit im Endspiel")]);
    case "pitch_mistakes":
      return pitch(l, 1, "bars", [tr(l, "!Gabeln übersehen | 38%"), tr(l, "Figuren einstellen | 27%"), tr(l, "Zu spät rochiert | 19%")]);
    case "pitch_openings":
      return pitch(l, 2, "bars", [tr(l, "Italienisch | 61%"), tr(l, "Sizilianisch | 48%"), tr(l, "!Damengambit | 33%")]);
    case "pitch_phases":
      return pitch(l, 0, "bars", [tr(l, "Eröffnung | 12%"), tr(l, "!Mittelspiel | 54%"), tr(l, "Endspiel | 34%")]);
    case "pitch_patterns":
      return pitch(l, 1, "bars", [tr(l, "!Springergabel | 71%"), tr(l, "Grundreihe | 64%"), tr(l, "Spieß | 22%")]);
    case "pitch_free":
      return pitch(l, 0, "stat", ["0 EUR", tr(l, "Jede Partie, jeder Zug, ohne Limit.")]);
    case "pitch_import":
      return pitch(l, 2, "stat", [tr(l, "1 Klick"), tr(l, "Deine Partien von chess.com und Lichess.")]);
    case "pitch_nosignup":
      return pitch(l, 1, "stat", [tr(l, "Ohne Anmeldung"), tr(l, "Name eingeben, fertig.")]);
    case "pitch_league":
      return pitch(l, 0, "table", [tr(l, "Alex | 1640"), tr(l, "Sam | 1585"), tr(l, "> Du | 1510"), tr(l, "Kim | 1475")]);
    case "pitch_friends":
      return pitch(l, 2, "table", [tr(l, "Mia | 78%"), tr(l, "Leo | 74%"), tr(l, "> Du | 71%"), tr(l, "Jan | 66%")]);
    case "pitch_chips":
      return pitch(l, 0, "chips", [tr(l, "Gratis"), tr(l, "Ohne Anmeldung"), tr(l, "Im Browser")]);
    case "pitch_modes":
      return pitch(l, 1, "chips", [tr(l, "Analyse"), tr(l, "Training"), tr(l, "Liga")]);
    case "pitch_graph":
      return pitch(l, 2, "graph", [tr(l, "Der Patzer")]);
    case "search":
      return [card("search", { title: tr(l, "schach genauigkeit"), options: [tr(l, "wie genau spiele ich"), tr(l, "partie analysieren gratis")], text: `*${BRAND_DOMAIN}*`, mood: "think" }), address(l, tr(l, "Finde es in deinen Partien"))];
    case "ask":
      return [card("search", { title: tr(l, "schach besser werden"), options: [tr(l, "meine häufigsten fehler"), tr(l, "partie analysieren gratis")], text: `*${BRAND_DOMAIN}*`, mood: "think" }), address(l, tr(l, "Die Antwort steckt in deinen Partien"))];
    case "accuracy":
      return [card("ring", { title: tr(l, "Deine *Genauigkeit*"), label: "74%", text: tr(l, "Jede Partie, Zug für Zug."), options: [tr(l, "+6 diesen Monat")] }), address(l, tr(l, "Sieh deine Zahl"))];
    case "bestmoves":
      return [card("ring", { title: tr(l, "Deine *Bestzüge*"), label: "61%", text: tr(l, "So oft fandest du den besten Zug."), options: [tr(l, "+4 diesen Monat")] }), address(l, tr(l, "Wie oft findest du ihn?"))];
    case "mistakes":
      return [
        card("bars", { title: tr(l, "Deine häufigsten *Fehler*"), options: [tr(l, "!Gabeln übersehen | 38%"), tr(l, "Figuren einstellen | 27%"), tr(l, "Zu spät rochiert | 19%")], mood: "think" }),
        address(l, tr(l, "Finde dein Muster")),
      ];
    case "openings":
      return [
        card("bars", { title: tr(l, "Deine *Eröffnungen*"), options: [tr(l, "Italienisch | 61%"), tr(l, "Sizilianisch | 48%"), tr(l, "!Damengambit | 33%")], mood: "think" }),
        address(l, tr(l, "Welche Eröffnung trägt dich?")),
      ];
    case "phases":
      return [
        card("bars", { title: tr(l, "Wo du *Punkte* verlierst"), options: [tr(l, "Eröffnung | 12%"), tr(l, "!Mittelspiel | 54%"), tr(l, "Endspiel | 34%")], mood: "think" }),
        address(l, tr(l, "Sieh, wo es passiert")),
      ];
    case "league":
      return [card("table", { title: tr(l, "Wo stehst du?"), options: [tr(l, "Alex | 1640"), tr(l, "Sam | 1585"), tr(l, "Robin | 1530"), tr(l, "> Du | 1510"), tr(l, "Kim | 1475")] }), address(l, tr(l, "Klettere in der Liga"))];
    case "friends":
      return [card("table", { title: tr(l, "Dein Freundeskreis"), options: [tr(l, "Mia | 78%"), tr(l, "Leo | 74%"), tr(l, "> Du | 71%"), tr(l, "Jan | 66%")] }), address(l, tr(l, "Wer spielt am genauesten?"))];
    case "free":
      return [card("stat", { title: tr(l, "*0 EUR*"), text: tr(l, "Jede Partie, jeder Zug, ohne Limit."), label: tr(l, "Analyse") }), address(l, tr(l, "Probier es aus"))];
    case "import":
      return [card("stat", { title: tr(l, "*1 Klick*"), text: tr(l, "Deine Partien von chess.com und Lichess."), label: tr(l, "Import") }), address(l, tr(l, "Starte mit deinem Namen"))];
    case "strike":
      return [card("strike", { title: tr(l, "Bezahlte Partieanalyse"), text: tr(l, "Gratis. *Ohne Limit.*"), mood: "sad" }), address(l, tr(l, "Das geht auch gratis"))];
    case "chat":
      return [
        card("chat", { title: tr(l, "Lucena"), options: [tr(l, "> Warum verliere ich?"), tr(l, "Du übersiehst Gabeln. Ich zeige dir wo.")], mood: "think" }),
        address(l, tr(l, "Frag deine eigenen Partien")),
      ];
    case "list":
      return [
        card("list", { title: tr(l, "In drei Schritten"), options: [tr(l, "Name eingeben"), tr(l, "Partien analysieren"), tr(l, "Fehler üben")] }),
        address(l, tr(l, "Besser spielen, Schritt für Schritt")),
      ];
    case "graph":
      return [card("graph", { title: tr(l, "Wo kippt deine Partie?"), label: tr(l, "Der Patzer"), mood: "sad" }), address(l, tr(l, "Finde den Zug"))];
    case "split":
      return [
        card("split", { title: tr(l, "Vorher und hier"), label: tr(l, "Bisher|Hier"), options: [tr(l, "Limit | Kein Limit"), tr(l, "Bezahlt | Gratis")], mood: "think" }),
        address(l, tr(l, "Wechsle jetzt")),
      ];
    case "ticker":
      return [card("ticker", { title: "", options: [tr(l, "Gratis"), tr(l, "Ohne Limit"), tr(l, "Im Browser")], effects: ["flash"] }), address(l, tr(l, "Alles an einem Ort"))];
    case "blunder":
      return [
        board({ fen: LEGAL, moves: "4. Qxf7#", title: tr(l, "Jeder Patzer, erklärt"), badge: "blunder", effects: ["glitch"], arrows: [{ from: "h5", to: "f7", tone: "bad" }], marks: [{ square: "f7", tone: "bad" }] }),
        address(l, tr(l, "Sieh deine eigenen")),
      ];
    case "mate":
      return [
        board({ fen: "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1", moves: "1. Rd8#", title: tr(l, "Matt in einem Zug"), badge: "brilliant", arrows: [{ from: "d1", to: "d8", tone: "good" }] }),
        address(l, tr(l, "Sieh, was du übersiehst")),
      ];
    case "fork":
      return [
        board({ fen: "r3k2r/ppp2ppp/8/3N4/8/8/PPP2PPP/R3K2R w KQkq - 0 1", moves: "1. Nxc7+", title: tr(l, "Die Gabel"), badge: "brilliant", effects: ["spotlight"], arrows: [{ from: "c7", to: "e8", tone: "bad" }, { from: "c7", to: "a8", tone: "bad" }] }),
        address(l, tr(l, "Finde Taktik in deinen Partien")),
      ];
    case "bestmove":
      return [
        board({ fen: "r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3", moves: "3... g6", title: tr(l, "Der rettende Zug"), badge: "best", arrows: [{ from: "g6", to: "h5", tone: "good" }] }),
        address(l, tr(l, "Zu jedem Fehler der beste Zug")),
      ];
    case "book":
      return [board({ moves: "1. e4 e5 2. Nf3 Nc6", title: tr(l, "Kennst du deine Eröffnung?"), badge: "book" }), address(l, tr(l, "Sieh deinen Eröffnungsbaum"))];
    case "backrank":
      return [
        board({ fen: "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1", moves: "1. Rd8#", title: tr(l, "Der König hinter den eigenen Bauern"), badge: "great", arrows: [{ from: "d1", to: "d8", tone: "good" }] }),
        address(l, tr(l, "Lerne aus deinen Partien")),
      ];
    case "fool":
      return [
        board({ fen: "rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2", moves: "2... Qh4#", title: tr(l, "Zwei Züge, Partie vorbei"), badge: "brilliant", arrows: [{ from: "g8", to: "h4", tone: "good" }] }),
        address(l, tr(l, "Wo geht deine verloren?")),
      ];
    case "progress":
      return [card("stat", { title: tr(l, "*30 Tage*"), text: tr(l, "Dein Fortschritt, Woche für Woche."), label: tr(l, "Entwicklung") }), address(l, tr(l, "Sieh, wohin es geht"))];
    case "report":
      return [card("stat", { title: tr(l, "*Dein Bericht*"), text: tr(l, "Stärken, Schwächen und dein Profi-Zwilling."), label: tr(l, "Spielerbericht") }), address(l, tr(l, "Lass dich überraschen"))];
    case "training":
      return [
        card("list", { title: tr(l, "Dein Training heute"), options: [tr(l, "Aufwärmen"), tr(l, "Hauptübung"), tr(l, "Gemischte Runde")] }),
        address(l, tr(l, "Jeden Tag ein Schritt")),
      ];
    case "patterns":
      return [
        card("bars", { title: tr(l, "Deine stärksten *Muster*"), options: [tr(l, "!Springergabel | 71%"), tr(l, "Grundreihe | 64%"), tr(l, "Spieß | 22%")], mood: "think" }),
        address(l, tr(l, "Finde deine Stärken")),
      ];
    case "askopening":
      return [
        card("chat", { title: tr(l, "Lucena"), options: [tr(l, "> Welche Eröffnung passt zu mir?"), tr(l, "Dir liegt der Italiener. Ich zeige dir deine Partien damit.")], mood: "think" }),
        address(l, tr(l, "Frag deine eigenen Partien")),
      ];
    case "askpoints":
      return [
        card("chat", { title: tr(l, "Lucena"), options: [tr(l, "> Wo verliere ich Punkte?"), tr(l, "Im Mittelspiel. Ich markiere dir die Züge.")], mood: "think" }),
        address(l, tr(l, "Sieh, wo es passiert")),
      ];
    case "sources":
      return [card("ticker", { title: "", options: [tr(l, "chess.com"), tr(l, "Lichess"), tr(l, "Im Browser")], effects: ["flash"] }), address(l, tr(l, "Hol deine Partien rein"))];
    case "modes":
      return [card("ticker", { title: "", options: [tr(l, "Analyse"), tr(l, "Training"), tr(l, "Liga")], effects: ["flash"] }), address(l, tr(l, "Alles an einem Ort"))];
    case "nosignup":
      return [card("stat", { title: tr(l, "*Ohne Anmeldung*"), text: tr(l, "Name eingeben, fertig."), label: tr(l, "Start") }), address(l, tr(l, "Probier es aus"))];
    case "handwork":
      return [card("strike", { title: tr(l, "Partien von Hand durchgehen"), text: tr(l, "Lass den *Coach* rechnen."), mood: "sad" }), address(l, tr(l, "Das geht auch gratis"))];
    case "guess":
      return [
        card("split", { title: tr(l, "Raten oder wissen"), label: tr(l, "Raten|Wissen"), options: [tr(l, "Bauchgefühl | Zahlen"), tr(l, "Eine Partie | Alle Partien")], mood: "think" }),
        address(l, tr(l, "Wechsle jetzt")),
      ];
    case "follow":
      return [
        card("list", { title: tr(l, "Folge für mehr"), options: [tr(l, "Jeden Tag eine Falle"), tr(l, "Neue Tricks"), tr(l, "Analyse gratis")] }),
        address(l, tr(l, "Alles an einem Ort")),
      ];
    case "smothered":
      return [
        board({ fen: "6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1", moves: "1. Nf7#", title: tr(l, "Der König erstickt"), badge: "brilliant", arrows: [{ from: "g5", to: "f7", tone: "good" }], marks: [{ square: "h8", tone: "bad" }] }),
        address(l, tr(l, "Lerne aus deinen Partien")),
      ];
    case "gift":
      return [
        board({ fen: LEGAL, moves: "4. Qxf7#", title: tr(l, "Dieses Geschenk nimmt jeder"), badge: "blunder", effects: ["spotlight"], marks: [{ square: "f7", tone: "bad" }] }),
        address(l, tr(l, "Sieh deine eigenen")),
      ];
  }
}

/** The variant a project gets when it is left to chance: always the same for the same project, different between neighbours. */
export function pickEndClip(seed: string): EndClipId {
  const n = [...seed].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 11);
  return PITCH_END_IDS[n % PITCH_END_IDS.length];
}

/** A variant by chance (`roll` 0..1, Math.random by default), different from `except` so a second roll really changes the clip. */
export function randomEndClip(except?: EndClipId, roll: () => number = Math.random): EndClipId {
  const pool = PITCH_END_IDS.filter((id) => id !== except);
  return pool[Math.min(pool.length - 1, Math.floor(roll() * pool.length))];
}

/** Whether a project already ends on a closing clip (so it is replaced, never stacked). */
export const hasEndClip = (project: StudioProject): boolean => project.scenes.some((s) => s.endClip);

/** The variant a project ends on now (its first closing scene matches one variant's), or null. */
export function currentEndClip(project: StudioProject): EndClipId | null {
  const now = project.scenes.find((s) => s.endClip);
  if (!now) return null;
  const key = (s: Scene) => JSON.stringify([s.card, s.title, s.label, s.options, s.fen, s.moves, s.phone ?? false]);
  return END_CLIP_IDS.find((id) => key(endClipScenes(id, project.lang ?? "en")[0]) === key(now)) ?? null;
}

/**
 * The project with a closing clip at its end: an outro card (and any earlier closing clip) is replaced by it. `id` "auto" picks by the
 * project's id, "random" by chance. The scenes carry `endClip` so the clip can be swapped or removed later without touching the video before it.
 */
export function withEndClip(project: StudioProject, id: EndClipId | "auto" | "random", _l?: Lang): StudioProject {
  const before = currentEndClip(project);
  const body = removeEndClip(project).scenes;
  let n = body.length;
  while (n > 1 && body[n - 1].card === "outro") n--;
  const picked = id === "auto" ? pickEndClip(project.id) : id === "random" ? randomEndClip(before ?? undefined) : id;
  const clip = endClipScenes(picked, "en").map((s) => ({ ...s, endClip: true }));
  return { ...project, scenes: [...body.slice(0, n), ...clip] };
}

/** The project without its closing clip. */
export function removeEndClip(project: StudioProject): StudioProject {
  return hasEndClip(project) ? { ...project, scenes: project.scenes.filter((s) => !s.endClip) } : project;
}

/** The variant after the one a project has now (so repeated clicks walk through all of them). */
export function nextEndClip(project: StudioProject): EndClipId {
  const cur = currentEndClip(project);
  return END_CLIP_IDS[((cur ? END_CLIP_IDS.indexOf(cur) : -1) + 1) % END_CLIP_IDS.length];
}
