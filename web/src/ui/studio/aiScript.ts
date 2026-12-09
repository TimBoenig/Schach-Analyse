// Video scripts written by an external AI chat (ChatGPT, Claude, Gemini …).
// The studio hands out a prompt that describes a small JSON format; the AI's
// answer is pasted back and turned into a project: every move checked,
// variations resolved by "go back n half-moves", unknown values replaced by
// safe defaults with a note. Pure, so it is tested headless.
import { Chess, type Move } from "chess.js";

import { thinArrows } from "./arrowRules";
import {
  CAMERA_LABEL,
  DEFAULT_VIDEO,
  EFFECT_LABEL,
  ENV_LABEL,
  MAX_CAMERAS,
  normalizeProject,
  parseMoves,
  PLATFORM_LABEL,
  scene,
  START_FEN,
  styleFromTheme,
  THEMES,
  validFen,
  newId,
  type Badge,
  type BoardView,
  type ReelLook,
  type CameraPreset,
  type Card,
  type Effect,
  type Environment,
  type Mood,
  type Platform,
  type Scene,
  type Side,
  type StudioArrow,
  type StudioMark,
  type StudioProject,
  type ThemeId,
  type Material,
  type CaptionStyle,
  type Tone,
  type Format,
} from "./model";
import { compile, STUDIO_CHUNK } from "./timeline";
import type { MusicId } from "./music";
import { STYLE_LABEL, type StyleId } from "./musicGen";
import { tightenEdit } from "./editTools";
import { directEdit } from "./editDirector";
import { phrases, readSeconds } from "./captionFlow";
import { INSERT_ART, insertsOut, withInserts, type RawInsert } from "./aiInserts";
import { applyFromStart, fromStartState } from "./leadIn";
import { fitLength, movesLabel } from "./wizard";
import { lang, t, tr, type Lang } from "../../i18n";

// ---------- words the AI may use (German or English) ----------

/** "Schräg", "schraeg", "SCHRÄG" and "schräg!" all become "schraeg". */
const word = (v: unknown): string =>
  String(v ?? "")
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .replace(/[^a-z0-9!?#]/g, "");

const CAMERAS: Record<string, CameraPreset> = {
  normal: "white", standard: "white", eigeneseite: "white", hinten: "white",
  gegenueber: "black", vongegenueber: "black", gegner: "black", gegnersicht: "black",
  oben: "top", vonoben: "top", top: "top", draufsicht: "top",
  schraeg: "corner", ecke: "corner", corner: "corner", diagonal: "corner",
  seitlich: "side", seite: "side", side: "side",
  tief: "low", tiefdramatisch: "low", dramatisch: "low", low: "low",
  nah: "close", nahdran: "close", close: "close", closeup: "close",
  angled: "corner", opposite: "black", behind: "white",
};
const CARDS: Record<string, Card> = {
  keine: "none", none: "none",
  titel: "intro", titelkarte: "intro", intro: "intro", hook: "intro", title: "intro", titlecard: "intro",
  frage: "question", question: "question", raetsel: "question",
  umfrage: "poll", poll: "poll", abstimmung: "poll",
  abspann: "outro", outro: "outro", ende: "outro", cta: "outro",
  versus: "versus", duell: "versus", vs: "versus", duel: "versus", gegeneinander: "versus",
  aussage: "stat", stat: "stat", zahl: "stat", behauptung: "stat", claim: "stat",
  durchgestrichen: "strike", strike: "strike", streichen: "strike",
  chat: "chat", nachricht: "chat", nachrichten: "chat", dm: "chat",
  checkliste: "list", liste: "list", list: "list", checklist: "list",
  suche: "search", suchleiste: "search", search: "search",
  spalten: "split", vergleich: "split", split: "split",
  wortfolge: "ticker", ticker: "ticker", woerter: "ticker",
  balken: "bars", balkenstatistik: "bars", bars: "bars", statistik: "bars", statistic: "bars",
  ring: "ring", kreis: "ring", genauigkeit: "ring", accuracy: "ring",
  tabelle: "table", rangliste: "table", liga: "table", table: "table", league: "table",
  kurve: "graph", bewertungskurve: "graph", graph: "graph", verlauf: "graph", evalgraph: "graph",
};
const TONES: Record<string, Tone> = {
  akzent: "accent", accent: "accent", blau: "accent", lila: "accent", neutral: "accent",
  gut: "good", good: "good", gruen: "good", verteidigung: "good", richtig: "good",
  gefahr: "bad", danger: "bad", red: "bad", bad: "bad", rot: "bad", schlecht: "bad", drohung: "bad", fehler: "bad", angriff: "bad",
  idee: "idea", idea: "idea", gelb: "idea", orange: "idea", plan: "idea",
  weiss: "white", white: "white",
};
const MOODS: Record<string, Mood> = {
  froehlich: "happy", happy: "happy", freude: "happy",
  nachdenklich: "think", think: "think", denken: "think", thoughtful: "think",
  begeistert: "wow", wow: "wow", staunen: "wow", excited: "wow",
  traurig: "sad", sad: "sad",
};
const EFFECTS: Record<string, Effect> = {
  matt: "mate", schachmatt: "mate", mate: "mate", checkmate: "mate",
  drohung: "threat", threat: "threat", bedrohung: "threat",
  spotlight: "spotlight", scheinwerfer: "spotlight",
  wackeln: "shake", shake: "shake", beben: "shake",
  zoom: "zoom", reinzoomen: "zoom",
  blitz: "flash", flash: "flash",
  konfetti: "confetti", confetti: "confetti",
  zeitlupe: "slowmo", slowmo: "slowmo", slowmotion: "slowmo",
  hitstop: "hitstop", stillstand: "hitstop", freeze: "hitstop", freezeframe: "hitstop", standbild: "hitstop", einfrieren: "hitstop",
  invert: "invert", invertieren: "invert", negativ: "invert", umkehren: "invert", inverted: "invert",
  glitch: "glitch", rgb: "glitch", rgbsplit: "glitch", chromatic: "glitch", chromaticaberration: "glitch", aberration: "glitch", farbverschiebung: "glitch",
  schraeglage: "dutch", dutch: "dutch", dutchangle: "dutch", kippen: "dutch", schief: "dutch", kamerakippen: "dutch",
  punch: "punch", punchin: "punch", einschlag: "punch", schnellerzoom: "punch",
  riser: "riser", aufbau: "riser", spannungsaufbau: "riser", heranzoomen: "riser", creep: "riser", pushin: "riser",
  whip: "whip", whippan: "whip", schwenk: "whip", wischer: "whip", wisch: "whip",
  laser: "beam", beam: "beam", strahl: "beam", angriffslinie: "beam", laserstrahl: "beam",
  nahaufnahme: "portrait", portraet: "portrait", portrait: "portrait", closeup: "portrait", figurnah: "portrait",
  lichtleck: "flare", flare: "flare", lightleak: "flare", lensflare: "flare", lichtblitz: "flare",
};
const ENVS: Record<string, Environment> = {
  schwebend: "void", void: "void", keine: "void", nichts: "void", floating: "void", none: "void",
  buehne: "podium", podium: "podium", podest: "podium", stage: "podium",
  holztisch: "table", tisch: "table", table: "table", woodtable: "table", woodentable: "table",
  neon: "neon", neonarena: "neon", arena: "neon",
  turniersaal: "hall", saal: "hall", hall: "hall", turnier: "hall",
  bibliothek: "library", library: "library",
};
const PIECE_LOOKS: Record<string, Material> = { lack: "porcelain", porzellan: "porcelain", glanz: "porcelain", matt: "matte", matte: "matte", chrom: "chrome", chrome: "chrome", metall: "chrome", holz: "wood", wood: "wood", holzfiguren: "wood", gloss: "porcelain", glossy: "porcelain", porcelain: "porcelain" };
const CAPTIONS: Record<string, CaptionStyle> = { pop: "pop", popwoerter: "pop", popwords: "pop", schnell: "pop", wortkaesten: "words", woerter: "words", words: "words", wortweise: "words", kasten: "box", box: "box", kontur: "outline", outline: "outline", umriss: "outline", gross: "punch", punch: "punch", fett: "punch", big: "punch" };
const VIEWS: Record<string, BoardView> = { "2d": "2d", flach: "2d", buch: "2d", klar: "2d", "3d": "3d", show: "3d", plastisch: "3d", aufsteller: "billboard", billboard: "billboard", standees: "billboard", flat: "2d", mix: "billboard", "3d2d": "billboard", reel: "reel", schwarzweiss: "reel", mono: "reel", clip: "reel" };
/** The cuts of the reel look ("schnittstil"): close crop, classic tilted overview, cinema, neon, comic. */
const CUT_STYLES: Record<string, ReelLook> = {
  nah: "close", close: "close", eng: "close", vorbild: "close", referenz: "close", reference: "close",
  klassisch: "classic", classic: "classic", schraeg: "classic", ueberblick: "classic", overview: "classic",
  kino: "cinema", cinema: "cinema", film: "cinema", breitbild: "cinema", movie: "cinema",
  neon: "neon", nacht: "neon", cyber: "neon", night: "neon",
  comic: "comic", manga: "comic", cartoon: "comic", heft: "comic",
  aura: "aura", nebel: "aura", story: "aura", glut: "aura", rauch: "aura", smoke: "aura", fog: "aura", dunkel: "aura",
};
/** The word each cut is written back as in the AI format. */
const CUT_WORD: Record<ReelLook, string> = { close: "nah", classic: "klassisch", cinema: "kino", neon: "neon", comic: "comic", aura: "aura" };
const FONTS: Record<string, "sans" | "serif"> = { modern: "sans", sans: "sans", elegant: "serif", serif: "serif", klassisch: "serif" };
const MUSICS: Record<string, MusicId> = { calm: "lofi", keine: "none", none: "none", aus: "none", lofi: "lofi", ruhig: "lofi", spannung: "tension", tension: "tension", spannend: "tension", episch: "epic", epic: "epic", beat: "beat", phonk: "generated", generator: "generated", passend: "generated", auto: "generated" };
/** Looks under their English names (the ids stay German, they are stored in projects). */
const LOOKS: Record<string, ThemeId> = { nova: "nova", marmor: "marmor", marble: "marmor", holz: "holz", wood: "holz", walnuss: "walnuss", walnut: "walnuss", turnier: "turnier", tournament: "turnier", neon: "neon", mono: "mono", reel: "mono", schwarzweiss: "mono" };
/** Longest texts that still fit the frame at normal text size. */
export const FIT = { title: 30, subtitle: 95, label: 22, option: 14, lesson: STUDIO_CHUNK };

const PLATFORMS: Record<string, Platform> = {
  tiktok: "tiktok", reels: "reels", instagram: "reels", instagramreels: "reels", shorts: "shorts", youtubeshorts: "shorts", youtube: "youtube", youtubequer: "youtube",
};
/** What kind of video the script is: an explainer (slow, with captions) or an "edit" (fast reel cuts to a beat, almost no text). */
export type VideoArt = "explain" | "edit";
const ARTS: Record<string, VideoArt> = {
  erklaerung: "explain", erklaervideo: "explain", lernvideo: "explain", explainer: "explain", explain: "explain", lehrvideo: "explain", tutorial: "explain", lesson: "explain",
  edit: "edit", editvideo: "edit", reel: "edit", clip: "edit", schnitt: "edit", schnellerclip: "edit", montage: "edit", fastedit: "edit",
};
const BADGES: Record<string, Exclude<Badge, "">> = {
  brillant: "brilliant", brilliant: "brilliant", "!!": "brilliant",
  grossartig: "great", great: "great", greatfind: "great", "!": "great",
  bester: "best", besterzug: "best", best: "best", stern: "best",
  exzellent: "excellent", excellent: "excellent", "!?": "excellent",
  gut: "good", good: "good",
  buch: "book", buchzug: "book", book: "book", theorie: "book",
  ungenau: "inaccuracy", ungenauigkeit: "inaccuracy", inaccuracy: "inaccuracy", "?!": "inaccuracy",
  fehler: "mistake", mistake: "mistake", "?": "mistake",
  verpasst: "miss", miss: "miss", verpasstergewinn: "miss",
  patzer: "blunder", blunder: "blunder", "??": "blunder",
};

// ---------- the prompt ----------

export interface PromptOptions {
  topic: string;
  platform: Platform;
  /** Seconds. */
  length: number;
  notes: string;
  /** The side the video is about; "auto" lets the AI decide. */
  side?: Side | "auto";
  /** The kind of video; "auto" (the default) lets the AI decide from the topic and notes. */
  type?: VideoArt | "auto";
  /** The scenario asked for in the questions step; it decides the kind of video and adds its own brief. Wins over `type`. */
  scenario?: Scenario;
  /** The answers of the questions step. A missing answer adds nothing to the prompt. */
  answers?: PromptAnswers;
}

/** What the video is for. Edit and explainer map onto the two kinds of video; the others are explainers with their own brief. */
export type Scenario = "auto" | "edit" | "explain" | "lesson" | "opening" | "puzzle";
export const SCENARIOS: Scenario[] = ["edit", "explain", "lesson", "opening", "puzzle", "auto"];
export const scenarioArt = (s: Scenario): VideoArt | "auto" => (s === "edit" ? "edit" : s === "auto" ? "auto" : "explain");

export type Level = "beginner" | "club" | "strong";
export type Pace = "calm" | "normal" | "fast";
export type Hook = "auto" | "question" | "bold" | "result";
export type Ending = "auto" | "follow" | "question" | "part2" | "none";
export type Point = "auto" | "mate" | "sacrifice" | "blunder" | "turn";

/** The questions asked before the prompt is copied. Everything is optional; "auto" or an empty text means: the AI decides. */
export interface PromptAnswers {
  /** The user's own game (PGN) or position (FEN) the video is about. */
  game?: string;
  level?: Level;
  pace?: Pace;
  hook?: Hook;
  ending?: Ending;
  /** Edit only: the punch line. */
  point?: Point;
  /** Language of the texts in the video. */
  language?: "de" | "en";
  /** Music style the studio generates (told to the AI for pacing and mood only). */
  music?: StyleId | "auto";
  /** Explainers: write a voice-over / end with a poll. */
  voice?: boolean;
  poll?: boolean;
  /** Where the video starts: in the exciting position (default) or in the starting position, the game played up to it. */
  start?: "hook" | "start";
  /** The quick start the questions were filled from: its brief goes into the prompt. */
  recipe?: RecipeId;
}

/** Quick starts: a proven video format in one click. A recipe fills the questions and adds its own brief to the prompt. */
export type RecipeId = "trap" | "brilliant" | "blunder" | "findmove" | "opening" | "mygame";
export interface Recipe {
  id: RecipeId;
  label: () => string;
  hint: () => string;
  scenario: Scenario;
  /** Seconds (short vertical video). */
  length: number;
  answers: Partial<PromptAnswers>;
  brief: () => string;
}
export const RECIPES: Recipe[] = [
  { id: "trap", label: () => t("Falle in 15 s"), hint: () => t("Eine bekannte Eröffnungsfalle als Edit, endet mit Matt"), scenario: "edit", length: 15, answers: { hook: "auto", point: "mate", ending: "follow", pace: "normal" }, brief: () => t("REZEPT: FALLE IN 15 SEKUNDEN\n- Eine bekannte Eröffnungsfalle, die in echten Partien unter 1500 Elo ständig vorkommt (z. B. Légal-Falle, Fishing-Pole-Falle, Englund-Gambit-Falle, Blackburne-Shilling-Gambit). Die Partie ab Zug 1 in \"pgn\".\n- Hook: die Stellung, in der der Gegner gerade den natürlich aussehenden Fehler spielt.\n- Höhepunkt: das Matt oder der Damengewinn, 15 bis 18 Sekunden insgesamt.\n- posttext: \"Kennst du diese Falle?\" und der Nutzen (\"Spiel sie heute Abend\"). Das bringt Speichern und Teilen.") },
  { id: "brilliant", label: () => t("Brillantes Opfer"), hint: () => t("Berühmte Partie mit einem Opfer, das niemand erwartet"), scenario: "edit", length: 30, answers: { hook: "auto", point: "sacrifice", ending: "follow", pace: "normal" }, brief: () => t("REZEPT: BRILLANTES OPFER\n- Eine echte, berühmte Partie mit einem atemberaubenden Opfer (z. B. Morphy in der Opernpartie 1858, Anderssen in der Unsterblichen Partie 1851, Kasparov gegen Topalov 1999, Byrne gegen Fischer 1956). Züge exakt wie gespielt in \"pgn\".\n- Hook: die Stellung direkt vor dem Opfer, der Zuschauer soll denken \"Da ist doch nichts\".\n- Das Opfer ist der erste Aufprall, die Folgen kommen schnell hintereinander, der Höhepunkt ist das Matt oder der entscheidende Gewinn.\n- posttext: \"Hättest du die Dame gegeben?\" und wer gespielt hat. Staunen bringt Teilen und zweites Anschauen.") },
  { id: "blunder", label: () => t("Patzer, den jeder kennt"), hint: () => t("Ein typischer Fehler, in dem sich jeder wiedererkennt"), scenario: "edit", length: 15, answers: { hook: "auto", point: "blunder", ending: "question", pace: "fast" }, brief: () => t("REZEPT: PATZER, DEN JEDER KENNT\n- Ein Fehler, den fast jeder schon gemacht hat (Dame hängt, Grundreihenmatt, Gabel übersehen, zu früh rochiert ins Messer). Kurz und schnell.\n- Hook: die Stellung kurz vor dem Fehler. Der Patzer kommt früh, der Höhepunkt ist die gnadenlose Strafe.\n- posttext: \"Ehrlich: Wem ist das schon passiert?\" Wiedererkennen bringt Kommentare und Teilen (\"Das bist du\").") },
  { id: "findmove", label: () => t("Findest du den Zug?"), hint: () => t("Rätsel mit Countdown, die Lösung kommt erst am Ende"), scenario: "puzzle", length: 30, answers: { hook: "question", ending: "question", pace: "normal", poll: false, voice: true }, brief: () => t("REZEPT: FINDEST DU DEN ZUG?\n- Ein Rätsel mit genau einer Lösung, die schön ist, aber nicht zu schwer (Matt in 2, Damenopfer, Gabel): lösbar für Spieler um 1000 bis 1400 Elo in 5 Sekunden.\n- Erste Szene: die Stellung mit der Frage \"Weiß am Zug. Findest du es?\" (\"karte\": \"frage\" mit \"countdown\": 5).\n- Dann die Lösung mit Effekt, zum Schluss ein Satz, warum die anderen Züge nicht gehen.\n- posttext: \"Schreib deinen Zug in die Kommentare, bevor die Lösung kommt!\" Das bringt viele Kommentare.") },
  { id: "opening", label: () => t("Eröffnung in 30 s"), hint: () => t("Hauptzüge, die eine Idee und eine Falle zum Speichern"), scenario: "opening", length: 30, answers: { hook: "bold", ending: "part2", pace: "fast", poll: false, voice: true }, brief: () => t("REZEPT: ERÖFFNUNG IN 30 SEKUNDEN\n- Eine Eröffnung in drei Schritten: die ersten Züge (höchstens 4 Szenen), die EINE Idee dahinter in einem Satz, eine typische Falle, auf die Gegner hereinfallen.\n- Hook: das Versprechen (\"Mit dieser Eröffnung gewinnst du schnell\"), sofort mit Brett.\n- Abspann: \"Teil 2\" mit der nächsten Variante. So entsteht eine Serie.\n- posttext: \"Speicher dir das für deine nächste Partie\" und die Frage, welche Eröffnung als Nächstes kommen soll.") },
  { id: "mygame", label: () => t("Meine Partie als Edit"), hint: () => t("Deine eigene Partie (PGN einfügen) als Edit um den besten Moment"), scenario: "edit", length: 30, answers: { hook: "auto", point: "auto", ending: "follow", pace: "normal" }, brief: () => t("REZEPT: MEINE PARTIE ALS EDIT\n- Nimm genau die eingefügte Partie. Such den einen Moment, der auch Fremde packt (ein Opfer, ein Patzer des Gegners, ein Matt, eine Wende), und schneide den Edit um ihn herum.\n- Hook in der Stellung kurz vor diesem Moment, nicht bei Zug 1. Lieber 15 dichte Sekunden als die halbe Partie.\n- posttext: eine Frage aus Sicht des Spielers (\"Mein bester Zug bisher?\") und die Elo-Stufe der Partie, wenn sie in der PGN steht.") },
];

/** What the import takes from the questions when the script itself does not say. */
export interface ImportDefaults {
  /** The asked kind of video: an explicit choice wins over what the AI wrote, "auto" leaves it to the script. */
  art?: VideoArt | "auto";
  platform?: Platform;
  musicStyle?: StyleId | "auto";
  /** Make an edit short and dense as it comes in (hook start, squeezed middle, 1.3 s outro). The import dialog always does; false keeps the script as written. */
  tighten?: boolean;
  /** Start the video in the starting position: the game is played quickly up to the first scene (needs "pgn"). */
  fromStart?: boolean;
  /** Target seconds from the dialog: an explainer without its own "laenge" is fitted to it. */
  length?: number;
  /** The audience: club and strong players see notation without the move in words. */
  level?: Level;
}

/** Seconds to read a subtitle, phrase by phrase (the same reading speed the caption track uses). */
const readTime = (s: string) => (s.trim() ? phrases(s).reduce((sum, p) => sum + readSeconds(p), 0) : 0);

// The angles an explainer cycles through, one step per scene with a move; a mate is seen from low.
const AUTO_CAMERAS: CameraPreset[] = ["white", "corner", "side", "white", "close"];
function autoCamera(before: Scene[], moves: boolean, mate: boolean): CameraPreset {
  if (mate) return "low";
  const last = before[before.length - 1];
  if (!moves) return last?.camera ?? "white";
  const n = before.filter((x) => x.moves.trim() && x.card === "none").length;
  return AUTO_CAMERAS[n % AUTO_CAMERAS.length];
}

/** Fills {name} gaps of a text that was translated already. */
const sub = (s: string, p: Record<string, string | number>) => s.replace(/\{([A-Za-z0-9_]+)\}/g, (m, k: string) => (k in p ? String(p[k]) : m));

const BLACK_HINTS = /(f(ü|ue)r schwarz|mit schwarz|als schwarz|for black|as black|englund|sizilian|sicilian|caro|franz(ö|oe)sisch|french defen|skandinav|scandinav|pirc|k(ö|oe)nigsindisch|king'?s indian|gr(ü|ue)nfeld|nimzo|holl(ä|ae)ndisch|dutch|aljechin|alekhine|budapest|benoni|wolga|benko|stafford|elephant|elefanten)/i;

/** Which side a script is about when the AI forgot to say: defences and traps for Black are shown from Black. */
export function guessPerspective(content: string): Side {
  return BLACK_HINTS.test(content) ? "black" : "white";
}



const LONG_AUDIENCE_BEGINNER = () => t("11. Schreib für Anfänger: nenn die Figur beim Namen und das Feld (\"der Springer zieht nach f3\", \"der Läufer schlägt den Springer auf c6\") statt nur Notation wie \"Sf3\" oder \"Lxc6\". Begriffe wie Gabel, Fesselung oder Rochade erklärst du beim ersten Mal in einem halben Satz.\n");
const LONG_AUDIENCE_CLUB = () => t("11. Schreib für Vereinsspieler: Standard-Notation im Text ist erlaubt (z. B. \"3... Qa5\" oder \"...Bf5\", einheitlich deutsch oder englisch). Grundbegriffe wie Gabel, Fesselung oder Rochade erklärst du nicht. Konzentrier dich auf Pläne, Bauernstrukturen, Zugreihenfolgen (warum erst dieser Zug und dann jener) und typische Fallen.\n");
const LONG_QUESTION = () => t("Frage-Karte (\"karte\": \"frage\"): ein Pause-Rätsel zum Mitdenken. \"titel\" ist die Frage (höchstens {title} Zeichen, z. B. \"Wie bestrafst du 4. b4?\"), \"countdown\": 5 (Sekunden), kein \"zug\" in dieser Szene; im \"sprechtext\" stellst du die Frage ganz und sagst, dass man das Video anhalten kann. Die nächste Szene löst auf: der Zug mit Pfeilen und ein Satz zum Warum. Verrate die Lösung nicht vorher.");
const LONG_MOVECHECK_FREE = () => t("- Kein \"pgn\" und kein \"zugNr\": alle Züge stehen als \"zug\" in den Szenen.\n");
const LONG_CHESS_REST = () => t("- Eine Szene kann einen oder mehrere Züge haben (\"zug\"). Die Züge gehen in der Stellung weiter, in der die vorige Szene aufgehört hat. Eine Szene ohne \"zug\" zeigt dieselbe Stellung noch einmal, z. B. mit einem neuen Pfeil oder einer neuen Markierung.\n- Kein \"pgn\" und kein \"zugNr\" oben: Eröffnungs- und Konzeptvideos haben Varianten und Fehler, und die gehen nur mit \"zug\", \"variante\" und \"hauptvariante\". Schreib die Züge jeder Szene als \"zug\" (z. B. \"3. Lc4 Sf6\").\n- Variante: \"variante\": { \"zurueck\": n } geht vorher n Halbzüge zurück und spielt dann die Züge dieser Szene.\n- Zählhilfe: Ein Halbzug ist EIN Zug von Weiß ODER von Schwarz. \"1. e4 e5\" sind 2 Halbzüge, \"1. e4 e5 2. Sf3\" sind 3. Nach \"1. e4 e5 2. Sf3 Sc6 3. Lc4 Sf6\" stehen 6 Halbzüge auf dem Brett: \"zurueck\": 1 nimmt nur 3... Sf6 zurück, \"zurueck\": 6 geht zur Grundstellung. Gezählt wird über alle Szenen der laufenden Linie, auch über die Züge einer Variante. Rechne vor jedem \"zurueck\" nach, in welcher Stellung du danach stehst, damit die Züge der Szene legal sind.\n- Zurück zur Hauptvariante: \"hauptvariante\": true springt zur Stellung, bevor die Variante begann.\n- Eine besondere Startstellung (Rätsel, Endspiel) gibst du als \"startstellung\" (FEN) an.");
const SCENARIO_OPENING_LONG = () => t("SZENARIO: ERÖFFNUNG VORSTELLEN (YouTube)\n- Der Aufbau steht oben unter SO WIRD ES EIN GUTES LERNVIDEO: Hook mit der Vorschau auf die stärkste Falle, Kapitel 1 Hauptidee, Kapitel 2 Fehler bestrafen, Kapitel 3 Nebenvarianten, dann Fazit.\n- Zeig nur Theoriezüge, die du sicher kennst. Wenn du dir bei einer Variante nicht sicher bist, lass sie weg, statt zu raten. Keine erfundenen Namen, Zahlen oder Statistiken (kein \"meistgespielt\" oder \"80 Prozent\").\n- Setz \"perspektive\" auf die Seite, für die die Eröffnung gedacht ist (Eröffnung für Schwarz: \"schwarz\").\n- Nenn den Namen der Eröffnung und der Variante im Titel der ersten Szene und in den Kapitel-Zeilen (\"kleineZeile\").");
const LONG_POLL_ANSWER = () => t("- Ende das Video mit einer Frage-Karte (\"karte\": \"frage\").");
const EX_TITLE = (l: Lang) => tr(l, "Italienisch: Ein Zug, und der König muss raus");
const EX_POST = (l: Lang) => tr(l, "Die Italienische Partie: Idee, Falle und drei Merksätze.");
const EX_COMMENT = (l: Lang) => tr(l, "Welche Eröffnung soll ich als Nächstes erklären?");
const EX_HOOK_T = (l: Lang) => tr(l, "Opfer auf f7");
const EX_HOOK_S = (l: Lang) => tr(l, "Schwarz schlägt auf *d5* zurück, und der König muss raus.");
const EX_HOOK_V = (l: Lang) => tr(l, "Ein natürlicher Zug, und der schwarze König steht mitten im Brett. Am Ende weißt du, wie du diese Falle stellst und wie du ihr als Schwarzer entkommst.");
const EX_CARD_T = (l: Lang) => tr(l, "Italienisch verstehen");
const EX_CARD_S = (l: Lang) => tr(l, "Idee, Falle und die richtige Antwort");
const EX_CARD_V = (l: Lang) => tr(l, "Jetzt von vorn: erst die Idee, dann die Falle, dann die richtige Antwort.");
const EX_K1 = (l: Lang) => tr(l, "Kapitel 1: Das Zentrum");
const EX_K2 = (l: Lang) => tr(l, "Kapitel 2: Die Falle");
const EX_K3 = (l: Lang) => tr(l, "Kapitel 3: Das Fazit");
const EX_S1_T = (l: Lang) => tr(l, "Das Zentrum");
const EX_S1_S = (l: Lang) => tr(l, "Beide Seiten besetzen mit *e4* und *e5* das Zentrum.");
const EX_S1_V = (l: Lang) => tr(l, "Weiß und Schwarz besetzen mit den Bauern auf e4 und e5 sofort das Zentrum und öffnen Wege für ihre Läufer.");
const EX_S2_T = (l: Lang) => tr(l, "Angriff auf e5");
const EX_S2_S = (l: Lang) => tr(l, "Der Springer greift *e5* an und wird dabei entwickelt.");
const EX_S2_V = (l: Lang) => tr(l, "Der Springer auf f3 greift den Bauern auf e5 an. Schwarz muss ihn jetzt decken. Aber was, wenn Weiß noch mehr vorhat? Das siehst du gleich.");
const EX_S3_T = (l: Lang) => tr(l, "Ziel: f7");
const EX_S3_S = (l: Lang) => tr(l, "Läufer und Springer zielen auf *f7*, den schwächsten Punkt von Schwarz.");
const EX_S3_V = (l: Lang) => tr(l, "Der Läufer schaut auf f7, und jetzt kommt der Springer nach g5 dazu. Zwei Angreifer, aber nur der König deckt f7.");
const EX_TAKE_2 = (l: Lang) => tr(l, "Zwei Angreifer auf f7: Zähl immer die Verteidiger.");
const EX_S4_T = (l: Lang) => tr(l, "Der Gegenschlag");
const EX_S4_S = (l: Lang) => tr(l, "*4... d5* ist richtig: Schwarz schlägt im Zentrum zurück.");
const EX_S4_V = (l: Lang) => tr(l, "Schwarz schlägt im Zentrum zurück, und nach exd5 greift der Bauer den Springer auf c6 an. Jetzt will Schwarz auf d5 zurückschlagen. Genau hier wartet die Falle.");
const EX_Q_T = (l: Lang) => tr(l, "Darf Schwarz auf d5 schlagen?");
const EX_Q_V = (l: Lang) => tr(l, "Halt das Video kurz an: Darf Schwarz mit dem Springer auf d5 zurückschlagen? Du hast fünf Sekunden.");
const EX_S5_T = (l: Lang) => tr(l, "Nein: das Opfer auf f7");
const EX_S5_S = (l: Lang) => tr(l, "Nach *Sxd5* opfert Weiß auf *f7* und holt den König mit *Df3+* heraus.");
const EX_S5_V = (l: Lang) => tr(l, "Weiß opfert den Springer auf f7. Nach Kxf7 kommt die Dame mit Schach nach f3 und greift auch den Springer auf d5 an. Der König steht im Freien.");
const EX_TAKE_5 = (l: Lang) => tr(l, "Wenn f7 fällt, steht der König im Freien.");
const EX_S6_T = (l: Lang) => tr(l, "Richtig: 5... Sa5");
const EX_S6_S = (l: Lang) => tr(l, "Der Springer greift den Läufer auf *c4* an, statt auf *d5* zu schlagen.");
const EX_S6_V = (l: Lang) => tr(l, "Zurück vor den Fehler: Mit Springer a5 greift Schwarz den Läufer auf c4 an. Der Druck auf f7 verschwindet, und Schwarz bekommt für den Bauern gutes Spiel.");
const EX_TAKE_6 = (l: Lang) => tr(l, "Nach exd5 erst Sa5, nicht Sxd5.");
const EX_S7_T = (l: Lang) => tr(l, "Drei Merksätze");
const EX_S7_S = (l: Lang) => tr(l, "Zähl die Verteidiger auf *f7*, schlag nach *exd5* nicht mit dem Springer zurück, spiel *Sa5*.");
const EX_S7_V = (l: Lang) => tr(l, "Erstens: Zähl auf f7 immer die Verteidiger. Zweitens: Nach exd5 nicht mit dem Springer zurückschlagen. Drittens: Sa5 greift den Läufer an und nimmt den Druck raus. Und jetzt du: Ist dir diese Falle schon einmal passiert? Schreib es in die Kommentare.");
const EX_END_T = (l: Lang) => tr(l, "Danke fürs Zuschauen");
const EX_END_S = (l: Lang) => tr(l, "Im nächsten Video: das Giuoco Piano");
const EX_END_V = (l: Lang) => tr(l, "Danke fürs Zuschauen. Im nächsten Video schauen wir uns das Giuoco Piano an.");
const EX_MOVES_HOOK = (l: Lang) => tr(l, "6. Sxf7");
const EX_MOVES_2 = (l: Lang) => tr(l, "2. Sf3 Sc6");
const EX_MOVES_3 = (l: Lang) => tr(l, "3. Lc4 Sf6 4. Sg5");
const EX_MOVES_TRAP = (l: Lang) => tr(l, "5... Sxd5 6. Sxf7 Kxf7 7. Df3+");
const EX_HOOK_FEN = "r1bqkb1r/ppp2ppp/2n5/3np1N1/2B5/8/PPPP1PPP/RNBQK2R w KQkq - 0 6";
const EX_MOVES_FIX = (l: Lang) => tr(l, "5... Sa5");

/** Seconds and scenes per part of a long video: a hook, 2 or 3 chapters, a conclusion. One call that has to write 7 minutes loses the board logic in the back chapters, so every part gets its budget up front. */
export function longBudget(length: number): { intro: number; chapters: { sec: number; scenes: number }[]; outro: number } {
  const intro = length >= 240 ? 25 : 20;
  const outro = length >= 240 ? 30 : 20;
  const count = length >= 300 ? 3 : length >= 150 ? 2 : 1;
  const each = Math.floor((length - intro - outro) / count);
  // The last chapter takes the remainder, so the parts add up to the target exactly.
  const chapters = Array.from({ length: count }, (_, k) => {
    const sec = k === count - 1 ? length - intro - outro - each * (count - 1) : each;
    return { sec, scenes: Math.max(1, Math.round(sec / 10)) };
  });
  return { intro, chapters, outro };
}


/** A learning video that is not about the user's own game has no "pgn": variations and mistakes only work with "zug", "variante" and "hauptvariante". */
const longHasGame = (a: PromptAnswers | undefined, scenario: Scenario | undefined) => !!(a?.game ?? "").trim() || scenario === "puzzle";

function LONG_EXAMPLE(platform: Platform, vl: Lang) {
  // The texts are in the language of the video, whatever the language of the page; every scene, the title and outro cards included, has a voice-over.
  return {
    videoart: "erklaerung",
    titel: EX_TITLE(vl),
    plattform: platform,
    perspektive: "weiss",
    posttext: { text: EX_POST(vl), hashtags: ["#chess", tr(vl, "#schach"), tr(vl, "#eröffnung")], kommentar: EX_COMMENT(vl) },
    szenen: [
      // The preview starts right before the point (scene "fen") and plays only the key move; the title card sets the start position again.
      { fen: EX_HOOK_FEN, zug: EX_MOVES_HOOK(vl), titel: EX_HOOK_T(vl), untertitel: EX_HOOK_S(vl), sprechtext: EX_HOOK_V(vl), pfeile: ["f7-d8 gefahr", "f7-h8 gefahr"] },
      { karte: "titel", fen: START_FEN, titel: EX_CARD_T(vl), untertitel: EX_CARD_S(vl), sprechtext: EX_CARD_V(vl) },
      { kleineZeile: EX_K1(vl), zug: "1. e4 e5", titel: EX_S1_T(vl), untertitel: EX_S1_S(vl), sprechtext: EX_S1_V(vl), markierungen: ["e4 akzent", "e5 akzent"] },
      { kleineZeile: EX_K1(vl), zug: EX_MOVES_2(vl), titel: EX_S2_T(vl), untertitel: EX_S2_S(vl), sprechtext: EX_S2_V(vl), pfeile: ["f3-e5 idee"] },
      { kleineZeile: EX_K2(vl), zug: EX_MOVES_3(vl), titel: EX_S3_T(vl), untertitel: EX_S3_S(vl), sprechtext: EX_S3_V(vl), merksatz: EX_TAKE_2(vl), pfeile: ["g5-f7 gefahr", "c4-f7 gefahr"] },
      { kleineZeile: EX_K2(vl), zug: "4... d5 5. exd5", titel: EX_S4_T(vl), untertitel: EX_S4_S(vl), sprechtext: EX_S4_V(vl), pfeile: ["d5-c6 gefahr"], markierungen: ["d5 akzent"] },
      { kleineZeile: EX_K2(vl), karte: "frage", titel: EX_Q_T(vl), sprechtext: EX_Q_V(vl), countdown: 5 },
      { kleineZeile: EX_K2(vl), zug: EX_MOVES_TRAP(vl), titel: EX_S5_T(vl), untertitel: EX_S5_S(vl), sprechtext: EX_S5_V(vl), merksatz: EX_TAKE_5(vl), pfeile: ["f3-f7 gefahr", "f3-d5 gefahr"] },
      { kleineZeile: EX_K2(vl), variante: { zurueck: 4 }, zug: EX_MOVES_FIX(vl), titel: EX_S6_T(vl), untertitel: EX_S6_S(vl), sprechtext: EX_S6_V(vl), merksatz: EX_TAKE_6(vl), pfeile: ["a5-c4 gut"] },
      { kleineZeile: EX_K3(vl), titel: EX_S7_T(vl), untertitel: EX_S7_S(vl), sprechtext: EX_S7_V(vl) },
      { karte: "abspann", titel: EX_END_T(vl), untertitel: EX_END_S(vl), sprechtext: EX_END_V(vl) },
    ],
  };
}

const ART_EXPLAIN = () => t("VORAB: VIDEOART\nDas ist ein Erklärvideo. Setz \"videoart\": \"erklaerung\" ganz oben ins JSON.\n\n");
const MY_VIDEO = () => t("MEIN VIDEO\n- Thema: {topic}\n{side}- Plattform: {platform} ({orient})\n- Ziellänge: etwa {len}\n{notes}");
const CHESS_HEAD = () => t("SCHACH-REGELN (sehr wichtig)\n- Nur legale Züge in der richtigen Reihenfolge. Prüfe jeden Zug, bevor du ihn schreibst.\n- Standard-Notation, deutsch (S, L, T, D, K) oder englisch (N, B, R, Q, K), z. B. \"1. e4 e5 2. Sf3\" oder \"3... a6\".");
const CHESS_REST = () => t("- Eine Szene kann einen oder mehrere Züge haben (\"zug\"). Die Züge gehen in der Stellung weiter, in der die vorige Szene aufgehört hat.\n- Variante: \"variante\": { \"zurueck\": n } geht vorher n Halbzüge zurück (1 Halbzug = ein Zug von Weiß oder Schwarz) und spielt dann die Züge dieser Szene.\n- Zurück zur Hauptvariante: \"hauptvariante\": true springt zur Stellung, bevor die Variante begann.\n- Eine besondere Startstellung (Rätsel, Endspiel) gibst du als \"startstellung\" (FEN) an.\n- Besser bei einer ganzen Partie: gib sie oben einmal als \"pgn\" an (Zugliste, Kopfzeilen erlaubt) und schreib in den Szenen nur \"zugNr\" statt \"zug\". zugNr zählt Halbzüge ab 1: 1 ist 1. e4, 2 ist 1... e5, 3 ist 2. Sf3, 14 ist 7... (Zug von Schwarz). \"zugNr\": 14 zeigt diesen Zug, \"zugNr\": \"14-16\" drei Züge hintereinander. Eine Szene ohne zugNr zeigt dieselbe Stellung noch einmal, z. B. aus einem neuen Kamerawinkel. Springt zugNr nach vorn oder zurück, blendet das Studio zur Stellung vor diesem Zug über. So stimmen die Züge garantiert, und du kannst dich ganz auf Schnitt, Pfeile und Drama konzentrieren.");
const EXAMPLE_WRAP = () => t("BEISPIEL (nur für das Format, schreib dein eigenes Video):\n```json\n{example}\n```");

// ---------- scenario briefs and the answers of the questions step ----------

const SCENARIO_EXPLAIN = () => t("SZENARIO: KURZES ERKLÄRVIDEO (TikTok, Reels, Shorts)\n- EINE Idee pro Video (eine Falle, ein Plan, ein Prinzip), nicht mehr.\n- Aufbau: Hook in 2 Sekunden (Frage, Behauptung oder Ergebnis), dann 3 bis 5 Schritte mit je einem Zug und einem Satz Erklärung (4 bis 8 Sekunden pro Szene), dann die Pointe oder Auflösung, dann ein kurzer Abspann.\n- Kein Fachchinesisch: nenn Figur und Feld beim Namen, erkläre das Warum in einem Satz.\n- Pfeile für Drohungen und Pläne, Markierungen für wichtige Felder, Effekte nur an den ein, zwei Schlüsselmomenten.\n- Die ersten 2 Sekunden entscheiden: keine lange Einleitung und kein langes Titelbild, sondern sofort ein Bild und ein Satz, der neugierig macht.");
const SCENARIO_OPENING = () => t("SZENARIO: ERÖFFNUNG VORSTELLEN\n- Aufbau: Hook mit dem Namen und dem Versprechen (\"Das ist die Eröffnung, mit der du in 10 Zügen gut dastehst\"), dann die Hauptzüge Zug für Zug mit der IDEE hinter jedem Zug (Zentrum, Entwicklung, Rochade, Druck auf einen Punkt), dann 2 bis 3 typische Pläne für beide Seiten (mit Pfeilen), dann EINE bekannte Falle oder einen häufigen Fehler (als Variante mit \"variante\": { \"zurueck\": n }), am Ende eine Zusammenfassung mit den 3 wichtigsten Merksätzen.\n- Zeig nur Theoriezüge, die du sicher kennst. Wenn du dir bei einer Variante nicht sicher bist, lass sie weg, statt zu raten. Keine erfundenen Namen, Zahlen oder Statistiken (kein \"meistgespielt\" oder \"80 Prozent\").\n- Setz \"perspektive\" auf die Seite, für die die Eröffnung gedacht ist (Eröffnung für Schwarz: \"schwarz\").\n- Gib die Hauptlinie oben einmal als \"pgn\" an und nutze in den Szenen \"zugNr\".\n- Nenn den Namen der Eröffnung und der Variante im Titel der ersten Szene und in den Kapitel-Zeilen (\"kleineZeile\").");
const SCENARIO_PUZZLE = () => t("SZENARIO: RÄTSEL / TAKTIK\n- Genau ein Rätsel mit eindeutiger Lösung (Matt in 2, Gabel, Fesselung, Opfer). Prüfe die Lösung Zug für Zug, bevor du sie schreibst: jeder Zug legal, ein Matt muss wirklich Matt sein.\n- Die Stellung kommt als \"startstellung\" (FEN) oder als \"pgn\" mit \"zugNr\" vor dem Schlüsselzug.\n- Aufbau: Hook mit der Frage (\"Weiß zieht und gewinnt. Findest du es?\"), dann eine Szene mit \"karte\": \"frage\" und Countdown von 3 bis 5 Sekunden zum Mitdenken, danach die Auflösung: der Schlüsselzug mit \"bewertung\": \"brillant\", Pfeile auf die Idee, ein Satz zum Warum, dann die Folgezüge bis zum Ergebnis, dann der Abspann.\n- Falsche Alternativen darfst du als Variante zeigen (\"variante\": { \"zurueck\": n }), aber nur kurz.\n- Verrate die Lösung nicht vor der Auflösung: kein Pfeil auf den Schlüsselzug in den Szenen davor.");
const SCENARIO_LESSON = () => t("SZENARIO: YOUTUBE-LEKTION\nDas ist eine längere, ruhige Lektion. Halte dich besonders an die Lernvideo-Regeln unten: Kapitel mit gleichbleibender \"kleineZeile\", Erklärung in ganzen Sätzen rechts neben dem Brett, nach jedem Kapitel ein Merksatz, am Ende die Zusammenfassung.");

const LEVEL_TEXT = (l: Level) => l === "beginner" ? t("Anfänger (keine Notation voraussetzen, alles beim Namen nennen, Begriffe beim ersten Mal erklären)") : l === "club" ? t("Vereinsspieler (Grundlagen sind bekannt, Ideen und Pläne zählen)") : t("Fortgeschrittene (Theorie, Varianten und Feinheiten dürfen vorkommen)");
const HOOK_TEXT = (h: Exclude<Hook, "auto">) => h === "question" ? t("eine Frage an den Zuschauer (z. B. \"Siehst du das Matt?\")") : h === "bold" ? t("eine mutige Behauptung oder ein Fehler, den fast jeder macht") : t("das Ergebnis zuerst: die Pointe in den ersten Sekunden zeigen, danach erklären");
const ENDING_TEXT = (e: Exclude<Ending, "auto">) => e === "follow" ? t("Aufforderung zu folgen") : e === "question" ? t("eine Frage an die Zuschauer, die zu Kommentaren einlädt") : e === "part2" ? t("Teil 2 ankündigen") : t("kein Aufruf, das Video endet mit der Pointe");
const POINT_TEXT = (p: Exclude<Point, "auto">) => p === "mate" ? t("ein Mattzug") : p === "sacrifice" ? t("ein Opfer") : p === "blunder" ? t("ein Patzer") : t("ein Wendepunkt der Partie");
const PACE_TEXT = (p: Pace, edit: boolean) => (edit ? (p === "calm" ? t("etwas ruhiger: ein längerer Einstieg (5 bis 6 Halbzüge vor der Pointe)") : p === "fast" ? t("so schnell wie möglich: Einstieg 2 Halbzüge vor der Pointe, kein Köder") : t("normal")) : p === "calm" ? t("ruhig, mit Zeit zum Lesen und Nachdenken") : p === "fast" ? t("flott, kurze Szenen, kein Leerlauf") : t("normal"));
/** The audience of an edit is not taught anything: it decides how obvious the punchline has to be. */
const EDIT_LEVEL_TEXT = (l: Level) => l === "beginner" ? t("Anfänger (die Pointe muss ohne Schachwissen sofort klar sein: ein Matt, eine geschlagene Dame, keine feine Taktik)") : l === "club" ? t("Vereinsspieler (die Pointe darf eine Taktik sein, die man erst auf den zweiten Blick sieht)") : t("Fortgeschrittene (auch feine Taktiken und Stellungen mit mehreren Ideen, die Pointe darf tief liegen)");
/** An edit has no captions: a hook question or claim is one short "titel" in the hook scene, the ending is the outro card. */
const EDIT_HOOK_TEXT = (h: Exclude<Hook, "auto">) => h === "question" ? t("\"hook\" ist eine Frage an den Zuschauer (z. B. \"Siehst du das Matt?\")") : h === "bold" ? t("\"hook\" ist eine mutige Behauptung (z. B. \"Das gewinnt in 3 Zügen\")") : t("das Ergebnis zuerst: setz \"ergebnisZuerst\": true, dann zeigt der Clip die Pointe in der ersten Sekunde und spult zurück");
const EDIT_ENDING_TEXT = (e: Exclude<Ending, "auto">) => e === "follow" ? t("\"abspann\" fordert zum Folgen auf") : e === "question" ? t("\"abspann\" ist eine kurze Frage an die Zuschauer, die zu Kommentaren einlädt") : e === "part2" ? t("\"abspann\" kündigt Teil 2 an") : t("kein \"abspann\": der Clip endet auf dem Höhepunkt");
const START_EDIT = () => t("- Start: Das Video beginnt in der Grundstellung. Schreib in \"pgn\" die ganze Partie ab Zug 1 (keine \"startstellung\"). Das Studio spielt den Weg bis zu deinem \"start\" selbst im Zeitraffer ab.");
const START_EXPLAIN = () => t("- Start: Das Video beginnt in der Grundstellung. Schreib oben in \"pgn\" die ganze Partie ab Zug 1 oder lass die Szenen selbst ab Zug 1 spielen. Das Studio spielt den Weg bis zur ersten Szene im Zeitraffer ab.");
const LANG_TEXT = (l: "de" | "en") => (l === "en" ? t("Englisch") : t("Deutsch"));

/** The answers of the questions step as lines for "MEIN VIDEO"; nothing when nothing was answered. */
function answerLines(a: PromptAnswers | undefined, edit: boolean, long = false): string {
  if (!a) return "";
  const lines: string[] = [];
  const game = (a.game ?? "").trim().slice(0, 4000);
  if (game) lines.push(edit ? t("- Der Edit handelt von dieser Partie oder Stellung (PGN oder FEN). Schreib die Züge unverändert in \"pgn\" (bei einer FEN in \"startstellung\") und erfinde keine dazu. Such darin den spannendsten Moment (Opfer, Patzer, Matt) als Pointe und schneide um ihn herum, zeig nicht die ganze Partie:\n{x}", { x: game }) : t("- Das Video handelt von dieser Partie oder Stellung (PGN oder FEN). Nimm genau diese Züge und erfinde keine dazu:\n{x}", { x: game }));
  if (a.level) lines.push(t("- Zielgruppe: {x}", { x: (edit ? EDIT_LEVEL_TEXT : LEVEL_TEXT)(a.level) }));
  if (a.pace) lines.push(t("- Tempo: {x}", { x: PACE_TEXT(a.pace, edit) }));
  if (a.hook && a.hook !== "auto") lines.push(t("- Hook: {x}", { x: (edit ? EDIT_HOOK_TEXT : HOOK_TEXT)(a.hook) }));
  if (edit && a.point && a.point !== "auto") lines.push(t("- Die Pointe des Edits ist {x}.", { x: POINT_TEXT(a.point) }));
  if (a.ending && a.ending !== "auto") lines.push(t("- Schluss: {x}", { x: (edit ? EDIT_ENDING_TEXT : ENDING_TEXT)(a.ending) }));
  // An edit's music is made by the studio from the style chosen in the dialog: nothing for the AI to decide.
  if (!edit && a.music && a.music !== "auto") lines.push(t("- Musikstil: {x} (das Studio erzeugt die Musik, schreib sie nicht ins JSON, aber richte Tempo und Stimmung der Szenen danach aus)", { x: STYLE_LABEL[a.music] }));
  if (a.language) lines.push(edit ? t("- Sprache der Wörter im Video (Hook, Texte, Abspann): {x}. Die Feldnamen im JSON bleiben wie im Format unten.", { x: LANG_TEXT(a.language) }) : t("- Sprache der Texte im Video (Titel, Stempel, Abspann, Untertitel, Sprechtext): {x}. Die Feldnamen im JSON bleiben wie im Format unten.", { x: LANG_TEXT(a.language) }));
  if (!edit && a.voice !== undefined) lines.push(a.voice ? t("- Schreib zu jeder Szene einen Sprechtext.") : t("- Kein Sprechtext, nur Untertitel."));
  if (!edit && a.poll !== undefined && (!long || a.poll)) lines.push(long ? LONG_POLL_ANSWER() : a.poll ? t("- Ende das Video mit einer Umfrage.") : t("- Keine Umfrage."));
  if (a.start === "start") lines.push(edit ? START_EDIT() : START_EXPLAIN());
  const recipe = a.recipe && RECIPES.find((r) => r.id === a.recipe);
  if (recipe) lines.push("\n" + recipe.brief());
  return lines.length ? lines.join("\n") + "\n" : "";
}

/** The brief of a scenario that is an explainer with its own focus. */
function scenarioBrief(sc: Scenario | undefined, long = false): string {
  return sc === "explain" ? SCENARIO_EXPLAIN() : sc === "opening" ? (long ? SCENARIO_OPENING_LONG() : SCENARIO_OPENING()) : sc === "puzzle" ? SCENARIO_PUZZLE() : sc === "lesson" ? SCENARIO_LESSON() : "";
}




// ---------- the format in the studio's language ----------
// The prompt, its example and the "revise with AI" export use German field
// names on a German page and English ones on an English page; the reader
// above accepts both.

const KEY_EN: Record<string, string> = {
  titel: "title", untertitel: "subtitle", sprechtext: "voiceover", kleineZeile: "label", dauer: "duration", kamera: "camera",
  drehung: "rotation", fokus: "focus", pfeile: "arrows", markierungen: "highlights", effekte: "effects", bewertung: "rating",
  pause: "pause", abstand: "gap", zugzeiten: "moveTimes", zugtempo: "moveSpeed", stimmung: "mood", antworten: "answers", variante: "variation", zurueck: "back", hauptvariante: "mainLine",
  karte: "card", zug: "moves", szenen: "scenes", plattform: "platform", laenge: "length", perspektive: "perspective",
  geschwindigkeit: "speed", umgebung: "environment", ansicht: "view", figuren: "pieces", untertitelStil: "subtitleStyle",
  schrift: "font", akzent: "accent", textgroesse: "textSize", musik: "music", figurenRand: "pieceRim", startstellung: "startPosition",
  einstellungen: "settings", effektTon: "effectSound", zuganzeige: "moveDisplay", zugInWorten: "moveInWords",
  zuegeAusschreiben: "spellMoves", felderLeuchten: "glowSquares", fortschritt: "progress", koordinaten: "coordinates",
  kameraflug: "cameraFlight", spiegelung: "reflection", videoart: "videoType", schnittstil: "cutStyle",
  zugNr: "moveNo", kameras: "cameras", stempel: "stamp", merksatz: "takeaway", intensitaet: "intensity",
  posttext: "postText", einblendungen: "inserts", szene: "scene", art: "style", kommentar: "comment", kopfzeile: "headline", reaktion: "reaction", format: "format",
  momente: "moments", koeder: "bait", fehler: "mistake", pointe: "punch", ende: "end", texte: "words", abspann: "outro",
  ergebnisZuerst: "resultFirst",
};
// i18n: format words, not texts
const VALUE_EN: Record<string, Record<string, string>> = {
  videoart: { erklaerung: "explainer" },
  schnittstil: { nah: "close", klassisch: "classic", kino: "cinema" },
  perspektive: { weiss: "white", schwarz: "black" },
  look: { marmor: "marble", holz: "wood", walnuss: "walnut", turnier: "tournament" },
  umgebung: { schwebend: "floating", buehne: "stage", holztisch: "woodtable", turniersaal: "hall", bibliothek: "library" },
  ansicht: { aufsteller: "standees" },
  figuren: { lack: "gloss", matt: "matte", chrom: "chrome", holz: "wood" },
  untertitelStil: { pop: "pop", wortkaesten: "words", kasten: "box", kontur: "outline", gross: "big" },
  musik: { keine: "none", spannung: "tension", episch: "epic", beat: "beat" },
  karte: { titel: "title", frage: "question", umfrage: "poll", abspann: "outro", versus: "versus" },
  kamera: { schraeg: "angled", seitlich: "side", oben: "top", tief: "low", nah: "close", gegenueber: "opposite" },
  kameras: { schraeg: "angled", seitlich: "side", oben: "top", tief: "low", nah: "close", gegenueber: "opposite" },
  effekte: { matt: "mate", drohung: "threat", wackeln: "shake", blitz: "flash", konfetti: "confetti", zeitlupe: "slowmo", schraeglage: "dutch", laser: "beam", nahaufnahme: "portrait", lichtleck: "flare" },
  bewertung: { brillant: "brilliant", grossartig: "great", bester: "best", exzellent: "excellent", gut: "good", buch: "book", ungenau: "inaccuracy", fehler: "mistake", verpasst: "miss", patzer: "blunder" },
  stimmung: { froehlich: "happy", nachdenklich: "thoughtful", begeistert: "excited", traurig: "sad" },
};
// i18n: format words, not texts
const TONE_EN: Record<string, string> = { gefahr: "danger", gut: "good", idee: "idea", akzent: "accent", weiss: "white" };

/** Renames a script written with German field names and words for the page's language. */
function inFormatLanguage(v: unknown, key = ""): unknown {
  if (lang() !== "en") return v;
  if (Array.isArray(v)) return v.map((x) => inFormatLanguage(x, key));
  if (v && typeof v === "object") {
    // Effects with strengths are an object: its keys are effect words.
    const words = key === "effekte" ? VALUE_EN.effekte : null;
    return Object.fromEntries(Object.entries(v as Obj).map(([k, x]) => [words?.[k] ?? KEY_EN[k] ?? k, inFormatLanguage(x, k)]));
  }
  if (typeof v !== "string") return v;
  if (key === "pfeile" || key === "markierungen") return v.replace(/(\S+)$/, (w) => TONE_EN[w] ?? w);
  return VALUE_EN[key]?.[v] ?? v;
}

// ---------- the focused prompts ----------
// The AI makes only the creative decisions (story, moments, words, arrows); everything the studio can decide by rule it
// decides itself: durations, camera, effects and their strengths, stamps, subtitle timing, design, length. A long list
// of rules made the answers worse, so each prompt is a short task, the decisions with the craft behind them, one line of
// what to leave out, the format and one example.

const EDIT_TASK = () => t("DEIN AUFTRAG\nDu bist der Regisseur eines schnellen Schach-Edits für TikTok, Reels und Shorts. Du triffst nur die kreativen Entscheidungen: welche Partie, welche Momente, welche wenigen Wörter. Mein Studio schneidet daraus den fertigen Clip: Szenen im Beat, harte Kamera-Schnitte auf jeden Zug, Effekte und ihre Stärke, Stempel, Untertitel-Timing, Musik, Länge und Abspann. Antworte nur mit einem JSON-Codeblock.");
const EDIT_DECIDE = () => t("DEINE ENTSCHEIDUNGEN (darauf kommt es an)\n1. Die Partie: eine echte, bekannte Partie oder Falle mit korrekten Zügen, oder genau die Partie unter MEIN VIDEO. Nichts erfinden, auch keine Zahlen oder Namen.\n2. Die Pointe: EIN Moment, der auch Fremde packt (ein Opfer, ein bestrafter Patzer, ein Matt). Die meisten Zuschauer haben 600 bis 1600 Elo: Die Pointe muss ohne Rechnen sichtbar sein.\n3. Die Momente als Halbzüge der \"pgn\" (1 ist 1. e4, 2 ist 1... e5, 3 ist 2. Sf3):\n   - \"start\": hier steigt das Video ein, 2 bis 6 Halbzüge vor der Pointe, in einer schon spannenden Stellung.\n   - \"koeder\" (optional): der Zug, der harmlos aussieht oder etwas anbietet.\n   - \"fehler\" (optional): der Fehler, der bestraft wird.\n   - \"pointe\": der Schlüsselzug.\n   - \"ende\": der letzte Zug, am besten das Matt. Von \"start\" bis \"ende\" höchstens 10 Halbzüge.\n4. Die Wörter im Bild, ohne Emojis: \"hook\" ist die Zeile der ersten Sekunde (höchstens 5 Wörter), eine offene Frage oder freche Behauptung, die die Pointe nicht verrät. \"texte\" gibt einzelnen Halbzügen 1 bis 4 Wörter, nur an Köder, Fehler, Pointe und Ende. *Wort* wird gold, ~Wort~ koralle.\n5. \"abspann\" (optional): ein kurzer Satz zum Schluss, z. B. zum Folgen. Ohne \"abspann\" endet der Clip auf dem Höhepunkt und läuft nahtlos von vorn.\n6. Optional \"schnittstil\" passend zur Stimmung: neon (schnelle Fallen), aura (dunkel und episch), comic (Patzer, lustige Fallen), kino (berühmte Partien), nah (helles Brett, Kamera eng am Zug). Optional \"ergebnisZuerst\": true zeigt die Pointe schon in der ersten Sekunde und spult dann zurück.");
const EDIT_STUDIO = () => t("DAS MACHT DAS STUDIO SELBST, SCHREIB ES NICHT\nSzenen, Dauer, Kamera, Effekte, Stärken, Stempel, Bewertungs-Symbole, Pfeile, Musik, Untertitel-Timing und Länge. Die Ziellänge ist eine Obergrenze: Das Studio schneidet so kurz und dicht wie möglich.");
const EDIT_SCHEMA = () => t("FORMAT\nOben \"videoart\": \"edit\", \"titel\" (nur intern), \"perspektive\" (weiss oder schwarz: die Seite, um die es geht), \"pgn\" (die Partie ab Zug 1 bis zum Ende des Clips, Standard-Notation deutsch oder englisch), \"momente\", \"hook\", \"texte\", optional \"abspann\", \"schnittstil\" und \"ergebnisZuerst\", dazu \"posttext\".");
const EDIT_CHECK2 = () => t("PRÜF VOR DEM ANTWORTEN\n- Jeder Zug der \"pgn\" ist legal. Zähl die Halbzüge nach: Zeigt jede Zahl in \"momente\" und \"texte\" auf den gemeinten Zug?\n- Kein Wort verrät die Pointe vor der Zeit, nirgends Emojis.\n- Nur der JSON-Codeblock.");
const EDIT_LANG_DEFAULT = () => t("- Sprache der Wörter im Video: Englisch.");

const INSERTS_BLOCK = () => t("EINBLENDUNGEN UND KARTEN (optional, sparsam: höchstens eine alle paar Szenen)\nDamit das Video nicht nur aus Brett besteht, darfst du kurze Bilder setzen. Das Studio platziert, timt und animiert sie selbst.\n- Vollbild-Karten als \"karte\" einer eigenen Szene: aussage (große Behauptung in \"titel\", \"untertitel\" darunter), durchgestrichen, chat (\"antworten\": Nachrichten, \"> \" vorn = von dir), checkliste (\"antworten\": Zeilen), suche, spalten (\"antworten\": \"links | rechts\"), ticker (\"antworten\": einzelne Wörter), balken (\"antworten\": \"Name | 62%\"), ring (\"kleineZeile\": \"74%\"), tabelle (\"antworten\": \"Name | 1530\"), kurve.\n- Kurze Einblendungen über einer Szene als Liste \"einblendungen\": [{\"art\", \"text\", \"sub\", \"szene\" (Nummer ab 1), \"szenen\" (wie viele Szenen sie bleibt, Standard 1)}]. Arten: ring (text \"74%\", sub = Name), balken (text \"Fehler | 42%; Zeitnot | 31%\"), versus (text \"Du | Gegner\", sub \"1520 | 1480\"), bewertungsbalken (text \"+2.4\"), rating (text \"1530\", sub \"+42\"), serie (text \"3/5\", sub), haekchen (text \"Bester Zug\", sub \"Dxf7#\"), warnung (text \"Patzer\"), countdown (text \"3\"), medaille, banner (sub = Stichwort), laufband, einschlag (ein Wort), tippen, glitch, marker, zaehler (text \"+350 Elo\"), bauchbinde (Name, sub), namensbalken, zitat, notiz, etikett.\n- Zahlen und Namen darin nur, wenn sie aus meinem Thema oder der Partie stammen, sonst Wörter statt Zahlen. Keine Emojis.");
const EDIT_INSERTS = () => t("Optional \"einblendungen\" (höchstens 3 kurze Bilder über dem Clip): [{\"art\": \"einschlag\" (ein Wort), \"warnung\", \"haekchen\", \"zaehler\", \"ring\", \"balken\" oder \"versus\", \"text\", \"sub\", \"bei\": \"anfang\", \"mitte\" oder \"ende\"}]. Zahlen nur, wenn sie stimmen.");

const POST_BLOCK = () => t("\"posttext\" (kommt nicht ins Video, nur in den Beitrag): \"text\" mit der offenen Frage oder dem Versprechen, das zum Kommentieren bringt (1 bis 2 Sätze, höchstens 150 Zeichen, ohne die Pointe zu verraten), \"hashtags\" (3 bis 5, ein bis zwei große wie #chess und dazu genaue zum Thema) und \"kommentar\" (dein erster Kommentar, der eine Diskussion startet).");

const EXPLAIN_TASK = () => t("DEIN AUFTRAG\nDu schreibst die Geschichte für ein kurzes Schach-Erklärvideo ({platform}, Hochformat). Du entscheidest, was gezeigt und gesagt wird: Züge, Untertitel, Sprechtext, Pfeile und Markierungen. Mein Studio macht daraus das Video: Szenenlängen nach Lese- und Sprechzeit, Kamera, Effekte, Untertitel in gut lesbaren Häppchen, Design, Musik und die Länge. Antworte nur mit einem JSON-Codeblock.");
const EXPLAIN_DECIDE = () => t("DEINE ENTSCHEIDUNGEN (darauf kommt es an)\n1. EINE Idee pro Video (eine Falle, ein Plan, ein Prinzip). Nur echte Partien und Stellungen mit korrekten Zügen, keine erfundenen Zahlen.\n2. Der Hook in der ersten Szene: ein Satz, der in 2 Sekunden neugierig macht (eine Frage, eine freche Behauptung oder das Ergebnis zuerst), sofort mit Brett, ohne Begrüßung.\n3. Eine Szene pro Gedanke: ein Zug (oder wenige) und EIN kurzer, gesprochener Satz als \"untertitel\". Nenn Figur und Feld beim Namen (\"Der Springer greift f7 an\"), viele Zuschauer lesen keine Notation. *Wort* hebt ein Schlüsselwort hervor. Lange Sätze teilt das Studio selbst in lesbare Häppchen und lässt sie stehen, bis man sie gelesen hat.\n4. Pfeile für Drohungen und Pläne, Markierungen für wichtige Felder, sparsam und nicht bei jedem Zug. Farben: gefahr (rot), gut (grün), idee (gelb), akzent.\n5. Spannung bis zum Schluss: die Auflösung erst am Ende, davor höchstens eine Frage zum Mitraten (\"karte\": \"frage\" oder \"umfrage\").\n6. Ein \"merksatz\" (höchstens 70 Zeichen) in der Szene mit der wichtigsten Erkenntnis, als Aufforderung formuliert.\n7. Die letzte Szene ist ein \"abspann\" mit einer kurzen Aufforderung (folgen, kommentieren, speichern).");
const VOICE_TIMING = () => t("STIMME UND TAKT (ich spreche den Sprechtext später selbst über das Video, das Brett muss zu meinen Worten passen)\n- Das Studio rechnet mit 2,6 gesprochenen Wörtern pro Sekunde. Plan jede Szene so, dass der Zug fällt, wenn der Satz davon spricht.\n- \"dauer\" (Sekunden) ist hier DEINE Entscheidung: die Länge der Szene, also Sprechzeit plus Ruhe nach dem Zug. Ohne \"dauer\" rechnet das Studio nach Sprechtext.\n- \"pause\": Sekunden, die das Brett wartet, bevor der erste Zug der Szene kommt. Der Sprecher setzt an, dann kommt der Zug (Beispiel: \"Und jetzt kommt der Läufer ...\" mit \"pause\": 1.5).\n- \"abstand\": Sekunden Ruhe zwischen zwei Zügen derselben Szene (ohne Angabe etwa 0.3). Für eine Zugfolge, die der Sprecher Zug für Zug kommentiert, lieber jeden Zug in eine eigene Szene setzen.\n- Eine Szene ohne \"zug\" ist eine reine Sprechpause auf derselben Stellung: nutz sie zum Erklären, Nachdenken oder für Pfeile.\n- Zurücksetzen: \"fen\" setzt die Stellung neu, \"zugNr\" springt zu einer Stelle der Partie (\"zugNr\": 0 ist die Grundstellung), \"variante\" mit \"zurueck\" nimmt Züge zurück und \"hauptvariante\" kehrt zurück. Setz die Stellung immer dann zurück, wenn der Sprecher etwas noch einmal von vorn zeigt.\n- \"zugtempo\" 0.5 bis 1.5 macht einzelne Züge langsamer oder schneller.");
const EXPLAIN_STUDIO = () => t("DAS MACHT DAS STUDIO SELBST, SCHREIB ES NICHT\nDauer, Kamera, Zoom, Effekte, Stempel, Tempo, Design, Look, Musik, Einstellungen und Länge. Ein Mattzug bekommt seine Animation, ein Schach ein Beben, ein Patzer und ein brillanter Zug ihren Effekt, die Felder aus dem Untertitel leuchten auf.");
const EXPLAIN_SCHEMA = () => t("FORMAT\nOben: \"videoart\": \"erklaerung\", \"titel\", \"perspektive\" (weiss oder schwarz: die Seite, um die es geht), optional \"pgn\" (eine ganze Partie, dann in den Szenen \"zugNr\" statt \"zug\") oder \"startstellung\" (FEN), \"posttext\" und \"szenen\".\nSzene: \"zug\" oder \"zugNr\", \"untertitel\", \"sprechtext\" (was gesagt wird, natürlich gesprochen), \"pfeile\" (\"c4-f7 gefahr\"), \"markierungen\" (\"f7 gefahr\"), \"bewertung\" (brillant, bester, gut, buch, ungenau, fehler, patzer), \"merksatz\", \"karte\" (titel, frage, umfrage, abspann) mit \"titel\" (höchstens {title} Zeichen), bei \"umfrage\" \"antworten\" (bis zu 3 legale Züge, z. B. \"A) Sf6\").");
const EXPLAIN_CHECK2 = () => t("PRÜF VOR DEM ANTWORTEN\n- Spiel alle Züge im Kopf nach: legal, richtige Reihenfolge, richtige Seite am Zug.\n- Jeder Untertitel ist ein kurzer, gesprochener Satz ohne Fachchinesisch.\n- Nur der JSON-Codeblock.");

const LESSON_TASK = () => t("DEIN AUFTRAG\nDu schreibst das Drehbuch für ein lehrreiches YouTube-Video im Querformat, das geklickt und bis zum Ende geschaut wird. Du entscheidest Aufbau, Züge, Erklärungen, Sprechtext, Pfeile und Rätsel. Mein Studio macht daraus das Video: Szenenlängen nach Sprech- und Lesezeit, die Länge, Kamera, Effekte, Design, Kapitelleiste und das Mitlesen. Antworte nur mit einem JSON-Codeblock.");
const LESSON_RULES = () => t("SO WIRD ES EIN GUTES LERNVIDEO\nEin Lernvideo ist kein Lehrbuch: Es soll angeklickt, bis zum Ende geschaut und weitergeschickt werden. Der Ton bleibt ruhig und seriös, aber auf dem Brett passiert ständig etwas.\n1. HOOK (2 bis 3 Szenen, Payoff first): Fang nicht mit \"In diesem Video schauen wir uns … an\" an. Zeig zuerst die Vorschau auf die stärkste Falle oder die Traumstellung (die Szene startet mit \"fen\" direkt kurz vor der Pointe und spielt nur den Schlüsselzug als \"zug\", dazu Pfeile), stell eine mutige, wahre Behauptung auf und stell erst danach die Titelkarte mit \"fen\" auf die Grundstellung, damit das Video bei Zug 1 weitergeht. Die Vorschau zeigt eine Pointe, die später wirklich erklärt wird.\n2. KURZE BEATS: Alle paar Sätze passiert auf dem Brett etwas: ein Zug, ein neuer Pfeil (\"idee\" gelb, \"gefahr\" rot, \"gut\" grün) oder eine Markierung. Eine lange Erklärung teilst du in 2 bis 3 Szenen auf derselben Stellung auf (Szenen ohne \"zug\").\n3. OFFENE SCHLEIFEN: Jedes Kapitel endet mit einer Frage oder Überleitung, die das nächste Kapitel anteasert, im \"sprechtext\" der letzten Szene.\n4. PAUSE & SOLVE: Etwa alle zwei Minuten eine Frage-Karte, in der der Zuschauer einen Plan oder eine Bestrafung finden muss; die nächste Szene löst mit Pfeilen auf.\n5. AUFBAU: Kapitel 1 die Hauptidee (warum funktioniert es?), Kapitel 2 typische Fehler des Gegners sofort bestrafen, Kapitel 3 die wichtigsten Alternativen, dann das Fazit mit 3 goldenen Regeln und einer Frage für die Kommentare, dann ein kurzer Abspann. Bei anderen Themen derselbe Bogen: Idee, typische Fehler, Sonderfälle, Fazit.\n6. \"kleineZeile\" ist der Kapitelname im Format \"Kapitel 2: Die Falle\", gleich in allen Szenen des Kapitels (auch Frage-Karten); Hook und Titelkarte haben keine. Kurze Namen (höchstens 4 Wörter), sie stehen auch im Inhaltsverzeichnis der Titelkarte.\n7. Erkläre das Warum: Pläne, Bauernstruktur, Zugreihenfolge. Zeig auch, was passiert, wenn man es falsch macht (als Variante).\n8. \"untertitel\" ist die Erklärung neben dem Brett: 1 bis 3 kurze, ganze Sätze. *Sternchen* färben Schlüsselwörter und Felder.\n9. \"sprechtext\": JEDE Szene hat einen (außer ich verlange oben keinen), etwa 15 bis 30 Wörter, ausführlicher als der Untertitel. Das Studio richtet die Dauer jeder Szene danach.\n10. Keine erfundenen Zahlen, Statistiken oder Partien.\n");
const LESSON_PLAN = () => t("UMFANG (für etwa {len})\n{lines}\nSchreib das Video vollständig bis zum Abspann: wird es lang, kürz lieber Sprechtexte als ein Kapitel.");
const LESSON_PLAN_INTRO = () => t("- Einstieg (Hook und Titelkarte): 2 bis 3 Szenen");
const LESSON_PLAN_CHAPTER = () => t("- Kapitel {k}: etwa {n} Szenen");
const LESSON_PLAN_OUTRO = () => t("- Fazit und Abspann: 2 bis 3 Szenen");
const LESSON_LEARN = () => t("MERKSÄTZE\n- Gib jedem Kapitel genau einen \"merksatz\" (höchstens 90 Zeichen) in der Szene, in der die Idee klar wird, als Aufforderung formuliert (z. B. \"Zähl Angreifer und Verteidiger, bevor du schlägst.\"). Das Studio sammelt alle im Abspann als Rückblick. Nie im Hook.");
const LESSON_STUDIO = () => t("DAS MACHT DAS STUDIO SELBST, SCHREIB ES NICHT\nDauer, Länge, Kamera, Effekte, Tempo, Design, Look, Musik und Einstellungen. Kapitel-Zwischentitel, Kapitelleiste, Zugliste und das Mitlesen der Untertitel baut das Studio aus \"kleineZeile\" und den Zügen.");
const LESSON_SCHEMA = () => t("FORMAT\nOben: \"videoart\": \"erklaerung\", \"titel\" (höchstens 60 Zeichen: klarer Nutzen plus Neugier, ohne zu lügen), \"perspektive\" (weiss oder schwarz){pgnField}, \"posttext\" und \"szenen\".\nSzene: \"zug\"{plyField}, \"fen\" (nur für Hook und Titelkarte), \"titel\" (höchstens {title} Zeichen), \"untertitel\", \"sprechtext\", \"kleineZeile\", \"pfeile\" (\"f3-e5 gefahr\"), \"markierungen\" (\"e5 gut\"), \"bewertung\", \"merksatz\", \"karte\" (titel, frage, abspann), \"variante\" und \"hauptvariante\".");
const LESSON_CHECK2 = () => t("PRÜF VOR DEM ANTWORTEN\n- Spiel alle Züge im Kopf nach: legal, richtige Reihenfolge, richtige Seite am Zug. Zähl bei jedem \"zurueck\" die Halbzüge nach.\n{moveCheck}- Jedes Kapitel hat seine \"kleineZeile\", einen Merksatz und eine Überleitung.\n- Nur der JSON-Codeblock.");

/** The plan of a lesson in scenes (no seconds: the studio times each scene by its voice-over and fits the length). */
const lessonPlanText = (length: number, lenLabel: string) => {
  const b = longBudget(length);
  const lines = [LESSON_PLAN_INTRO(), ...b.chapters.map((c, k) => sub(LESSON_PLAN_CHAPTER(), { k: k + 1, n: c.scenes })), LESSON_PLAN_OUTRO()];
  return sub(LESSON_PLAN(), { len: lenLabel, lines: lines.join("\n") });
};

function EDIT_EXAMPLE2(platform: Platform) {
  // The compact edit: the game once, its moments as half-moves, the words of the hook and of two beats, an outro line.
  // Words on screen are English by default (Tim, 2026-11-29), whatever the page's language.
  return {
    videoart: "edit",
    titel: t("Schäfermatt"),
    plattform: platform,
    perspektive: "weiss",
    pgn: "1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7#",
    momente: { start: 3, fehler: 6, pointe: 7, ende: 7 },
    hook: "Can you see *the mate?*",
    texte: { "6": "~Big mistake.~", "7": "*Checkmate.*" },
    abspann: "Follow for more traps",
    posttext: { text: t("Hättest du das Matt gesehen?"), hashtags: ["#chess", t("#schach"), "#chesstactics"], kommentar: t("Was hätte Schwarz im 3. Zug spielen müssen?") },
  };
}

function EXPLAIN_EXAMPLE(platform: Platform) {
  return {
    videoart: "erklaerung",
    titel: t("Matt in 4 Zügen"),
    plattform: platform,
    perspektive: "weiss",
    posttext: { text: t("Kennst du diese Falle? Speicher sie dir für deine nächste Partie."), hashtags: ["#chess", t("#schach"), t("#schachfalle")], kommentar: t("Welche Falle soll ich als Nächstes zeigen?") },
    szenen: [
      { karte: "titel", titel: t("Fällst du darauf rein?"), untertitel: t("Matt in *4 Zügen*"), sprechtext: t("Auf diese Falle fallen viele Anfänger herein.") },
      { zug: "1. e4 e5", untertitel: t("Beide Bauern gehen ins *Zentrum*."), markierungen: ["e4 akzent", "e5 akzent"] }, // i18n: format words
      { zug: t("2. Lc4"), untertitel: t("Der Läufer zielt auf *f7*."), sprechtext: t("Der Läufer schaut schon auf f7."), pfeile: ["c4-f7 gefahr"] },
      { zug: t("2... Sc6 3. Dh5"), untertitel: t("Zwei Angreifer auf *f7*."), pfeile: ["h5-f7 gefahr", "c4-f7 gefahr"] },
      { karte: "umfrage", titel: t("Was spielt Schwarz?"), antworten: [t("A) Sf6"), "B) g6", t("C) De7")] },
      { zug: t("3... Sf6"), untertitel: t("Der Springer deckt *f7* nicht."), bewertung: "patzer" },
      { zug: t("4. Dxf7#"), untertitel: t("Schachmatt!") },
      { variante: { zurueck: 2 }, kleineZeile: t("Besser"), zug: "3... g6", untertitel: t("*g6* vertreibt die Dame."), merksatz: t("Greift die Dame früh an, vertreib sie mit Tempo."), pfeile: ["g6-h5 gut"], bewertung: "bester" },
      { karte: "abspann", titel: t("Folge für mehr Fallen"), untertitel: t("Teil 2 kommt morgen") },
    ],
  };
}

export function buildAiPrompt(o: PromptOptions): string {
  const long = o.platform === "youtube";
  const asked = o.scenario ? scenarioArt(o.scenario) : (o.type ?? "auto");
  // A long video is a learning video: the automatic choice never turns it into a reel edit.
  const type = long && asked === "auto" ? "explain" : asked;
  const side = o.side === "black" ? t("- Perspektive: schwarz (setz \"perspektive\": \"schwarz\")\n") : o.side === "white" ? t("- Perspektive: weiss (setz \"perspektive\": \"weiss\")\n") : "";
  const len = o.length >= 120 ? t("{0} Minuten ({length} Sekunden)", { 0: Math.round(o.length / 60), length: o.length }) : t("{length} Sekunden", { length: o.length });
  const myVideo = MY_VIDEO().replace("{topic}", () => o.topic.trim() || t("(such dir ein spannendes Thema aus)")).replace("{side}", () => side).replace("{platform}", () => PLATFORM_LABEL[o.platform]).replace("{orient}", () => (long ? t("Querformat") : t("Hochformat"))).replace("{len}", () => len).replace("{notes}", () => (o.notes.trim() ? t("- Das ist mir wichtig:\n{0}\n", { 0: o.notes.trim().split("\n").map((l) => `  ${l.trim()}`).join("\n") }) : ""));
  const example = (x: unknown) => EXAMPLE_WRAP().replace("{example}", () => JSON.stringify(inFormatLanguage(x), null, 2));
  const editBlock = () => [EDIT_DECIDE(), EDIT_STUDIO(), EDIT_SCHEMA() + "\n" + EDIT_INSERTS() + "\n" + POST_BLOCK(), CHESS_HEAD(), EDIT_CHECK2()];
  if (type === "edit") {
    const answers = answerLines(o.answers, true) + (o.answers?.language ? "" : EDIT_LANG_DEFAULT() + "\n");
    return [EDIT_TASK(), (myVideo + answers).trimEnd(), ...editBlock(), example(EDIT_EXAMPLE2(o.platform))].join("\n\n");
  }
  if (long) {
    const free = !longHasGame(o.answers, o.scenario);
    const brief = o.scenario === "explain" ? "" : scenarioBrief(o.scenario, true);
    const audience = o.answers?.level === "club" || o.answers?.level === "strong" ? LONG_AUDIENCE_CLUB() : LONG_AUDIENCE_BEGINNER();
    return [
      ART_EXPLAIN().trimEnd(),
      LESSON_TASK(),
      (myVideo + answerLines(o.answers, false, true)).trimEnd(),
      ...(brief ? [brief] : []),
      LESSON_RULES() + audience.replace(/^11\. /, "11. "),
      lessonPlanText(o.length, len),
      LESSON_LEARN() + "\n" + sub(LONG_QUESTION(), { title: FIT.title }),
      LESSON_STUDIO(),
      ...(o.answers?.voice ? [VOICE_TIMING()] : []),
      CHESS_HEAD() + "\n" + (free ? LONG_CHESS_REST() : CHESS_REST()),
      sub(LESSON_SCHEMA(), { title: FIT.title, pgnField: free ? "" : t(", optional \"pgn\""), plyField: free ? "" : t(" oder \"zugNr\"") }) + "\n" + POST_BLOCK(),
      sub(LESSON_CHECK2(), { moveCheck: free ? LONG_MOVECHECK_FREE() : "" }),
      example(LONG_EXAMPLE(o.platform, o.answers?.language ?? lang())),
    ].join("\n\n");
  }
  const brief = scenarioBrief(o.scenario);
  const explain = [
    sub(EXPLAIN_TASK(), { platform: PLATFORM_LABEL[o.platform] }),
    (myVideo + answerLines(o.answers, false)).trimEnd(),
    ...(brief ? [brief] : []),
    EXPLAIN_DECIDE(),
    INSERTS_BLOCK(),
    EXPLAIN_STUDIO(),
    ...(o.answers?.voice ? [VOICE_TIMING()] : []),
    CHESS_HEAD() + "\n" + CHESS_REST(),
    sub(EXPLAIN_SCHEMA(), { title: FIT.title }) + "\n" + POST_BLOCK(),
    EXPLAIN_CHECK2(),
  ];
  if (type === "explain") return [ART_EXPLAIN().trimEnd(), ...explain, example(EXPLAIN_EXAMPLE(o.platform))].join("\n\n");
  // The AI decides: both short formats, each in a few lines, the explainer as the default.
  return [ART_AUTO2(), ...explain, example(EXPLAIN_EXAMPLE(o.platform)), EDIT_ALT(), ...editBlock().slice(0, 3), example(EDIT_EXAMPLE2(o.platform))].join("\n\n");
}

const ART_AUTO2 = () => t("VORAB: WAS FÜR EIN VIDEO IST DAS?\nEntscheide zuerst, welche Art Video zu Thema und Wunsch passt, und schreib sie als \"videoart\" ganz oben ins JSON:\n- \"erklaerung\": Erklärvideo mit Untertiteln und Sprechtext (Eröffnung oder Plan erklären, etwas lernen). Dafür gilt der Teil direkt unten.\n- \"edit\": schneller Clip im TikTok-/Reel-Stil mit Beat und kaum Text (Falle, Opfer, Matt, \"Siehst du das Matt?\"). Dafür gilt nur der Teil EDIT ganz unten.\nKlingen Thema oder Wunsch nach kurz, knackig, viral, Edit oder Reel, nimm \"edit\", sonst \"erklaerung\".");
const EDIT_ALT = () => t("EDIT (nur wenn du \"videoart\": \"edit\" wählst)\nDu wählst nur die Partie, ihre Momente und die wenigen Wörter; das Studio schneidet den Clip selbst.");

// ---------- reading the answer ----------

export interface AiImport {
  project: StudioProject | null;
  errors: string[];
  warnings: string[];
  stats: { scenes: number; moves: number; variations: number; seconds: number } | null;
}

/** Every top-level {...} block of a text, braces inside strings ignored, so prose with braces around the JSON does not confuse it. */
function braceBlocks(text: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let from = -1;
  let quote = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = "";
    } else if (depth > 0 && (c === '"' || c === "“")) quote = c === "“" ? "”" : c;
    else if (c === "{") {
      if (depth === 0) from = i;
      depth++;
    } else if (c === "}" && depth > 0) {
      depth--;
      if (depth === 0) out.push(text.slice(from, i + 1));
    }
  }
  return out;
}

/** The repairs an AI answer needs most often, tried one after the other (each includes the ones before). */
function repairs(raw: string): string[] {
  const clean = raw.replace(/^\uFEFF/, "").replace(/[\u00A0\u2028\u2029]/g, " ");
  const noComments = clean.replace(/^\s*\/\/.*$/gm, "").replace(/(?<=[,{[\]}"]|\d|true|false|null)[ \t]*\/\/[^\n"]*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
  const noCommas = noComments.replace(/,\s*([}\]])/g, "$1");
  // Curly quotes as JSON quotes break only when the AI used them instead of ".
  const straight = noCommas.replace(/[“”„]/g, '"');
  // A raw line break inside a string (a long hook or post text wrapped by the chat window).
  const lines = straight.replace(/"((?:[^"\\\n]|\\.)*)\n((?:[^"\\]|\\.)*)"/g, (_m, x: string, y: string) => `"${x} ${y.replace(/\n/g, " ")}"`);
  // Keys without quotes and 'single quoted' strings (JavaScript object notation).
  const loose = lines.replace(/([{,]\s*)([A-Za-z_][\w-]*)\s*:/g, '$1"$2":').replace(/'([^'\n]*)'/g, (_m, x: string) => JSON.stringify(x));
  return [raw, clean, noCommas, straight, lines, loose];
}

/** Finds the JSON in an AI answer: code fences (any of them), text around it, comments, trailing commas, curly quotes, wrapped lines, loose keys. */
export function extractJson(text: string): unknown {
  const tk = text.trim();
  // Candidates: every code fence, then every {...} block of the whole answer (a fence may hold only a snippet, or not be closed).
  const fences = [...tk.matchAll(/```[A-Za-z]*\s*([\s\S]*?)(?:```|$)/g)].map((m) => m[1]);
  const candidates = [...fences.flatMap(braceBlocks), ...braceBlocks(tk)];
  if (!candidates.length) {
    const a = tk.indexOf("{");
    const b = tk.lastIndexOf("}");
    if (a < 0 || b <= a) throw new Error(t("Kein JSON gefunden"));
    candidates.push(tk.slice(a, b + 1));
  }
  // The biggest block that parses and looks like a video script wins; otherwise the biggest object that parses.
  const SCRIPT_KEYS = /"(?:pgn|partie|szenen|scenes|momente|moments)"\s*:/i;
  let fallback: unknown;
  let last: unknown;
  for (const c of [...new Set(candidates)].sort((x, y) => y.length - x.length)) {
    for (const x of repairs(c)) {
      try {
        const v = JSON.parse(x);
        if (!v || typeof v !== "object") continue;
        if (SCRIPT_KEYS.test(x)) return v;
        fallback ??= v;
        break;
      } catch (e) {
        last = e;
      }
    }
  }
  if (fallback !== undefined) return fallback;
  throw last instanceof Error ? last : new Error(t("JSON ist fehlerhaft"));
}

type Obj = Record<string, unknown>;
/** Looks a field up under any spelling: "kleineZeile", "kleine_zeile", "Kleine Zeile". */
const field = (o: Obj, ...names: string[]): unknown => {
  const wanted = new Set(names.map(word));
  for (const [k, v] of Object.entries(o)) if (wanted.has(word(k))) return v;
  return undefined;
};
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : typeof v === "number" ? String(v) : "");
const number = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.replace(",", ".").replace(/[^\d.-]/g, "")) : NaN;
  return Number.isFinite(n) ? n : null;
};
const bool = (v: unknown): boolean | null => (typeof v === "boolean" ? v : v === "ja" || v === "yes" || v === "true" ? true : v === "nein" || v === "no" || v === "false" ? false : null);
const asList = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined || v === null || v === "" ? [] : typeof v === "string" ? v.split(/[,;]/) : [v]);
const SQ = /^[a-h][1-8]$/;

function arrowOf(v: unknown): StudioArrow | null {
  let from = "";
  let to = "";
  let tone: unknown = "accent";
  if (typeof v === "string") {
    const m = v.toLowerCase().match(/([a-h][1-8])\s*(?:-|–|>|->|→|\s|nach|bis|to)?\s*([a-h][1-8])\s*(.*)$/);
    if (!m) return null;
    [, from, to, tone] = m;
  } else if (Array.isArray(v)) {
    [from, to, tone] = [String(v[0] ?? "").toLowerCase(), String(v[1] ?? "").toLowerCase(), v[2]];
  } else if (v && typeof v === "object") {
    const o = v as Obj;
    from = String(field(o, "von", "from", "start") ?? "").toLowerCase();
    to = String(field(o, "nach", "to", "ziel", "bis") ?? "").toLowerCase();
    tone = field(o, "farbe", "tone", "color", "art");
  }
  if (!SQ.test(from) || !SQ.test(to) || from === to) return null;
  return { from, to, tone: TONES[word(tone)] ?? "accent" };
}

function markOf(v: unknown): StudioMark | null {
  let square = "";
  let tone: unknown = "accent";
  if (typeof v === "string") {
    const m = v.toLowerCase().match(/([a-h][1-8])\s*(.*)$/);
    if (!m) return null;
    [, square, tone] = m;
  } else if (Array.isArray(v)) {
    [square, tone] = [String(v[0] ?? "").toLowerCase(), v[1]];
  } else if (v && typeof v === "object") {
    const o = v as Obj;
    square = String(field(o, "feld", "square", "auf") ?? "").toLowerCase();
    tone = field(o, "farbe", "tone", "color", "art");
  }
  return SQ.test(square) ? { square, tone: TONES[word(tone)] ?? "accent" } : null;
}

/** "14" → 14..14, "14-16" or [14, 16] → 14..16, "7." → White's 7th move, "7..." → Black's 7th move (all as half-moves counted from 1). */
function plyRange(v: unknown): [number, number] | null {
  const nums: number[] = [];
  const take = (x: unknown) => {
    if (typeof x === "number") nums.push(Math.round(x));
    else if (typeof x === "string") {
      const str = x.trim();
      const mm = str.match(/^(\d+)\s*(\.{3}|…|\.)$/);
      if (mm) nums.push(mm[2] === "." ? Number(mm[1]) * 2 - 1 : Number(mm[1]) * 2);
      else for (const part of str.split(/\s*(?:-|–|—|bis|to|\.\.|,|;)\s*/)) if (/^\d+$/.test(part)) nums.push(Number(part));
    }
  };
  if (Array.isArray(v)) v.forEach(take);
  else take(v);
  return nums.length && nums.every((n) => Number.isFinite(n)) ? [Math.min(...nums), Math.max(...nums)] : null;
}

/** The whole game of a script: its moves and the position after every half-move (index 0 = before the first). PGN headers, comments, variations and NAGs are skipped. */
/** The text for the post under the video: a plain text, or an object with caption, hashtags and a first comment. */
function postText(v: unknown): string {
  if (typeof v === "string") return v.trim().slice(0, 2200);
  if (!v || typeof v !== "object") return "";
  const o = v as Obj;
  const caption = text(field(o, "text", "caption", "beschreibung", "titel"), 600);
  const tags = asList(field(o, "hashtags", "tags")).map((x) => String(x).trim()).filter(Boolean).map((x) => (x.startsWith("#") ? x : `#${x}`)).slice(0, 8).join(" ");
  const comment = text(field(o, "kommentar", "ersterkommentar", "comment", "firstcomment"), 300);
  return [caption, tags, comment ? t("Erster Kommentar: {x}", { x: comment }) : ""].filter(Boolean).join("\n\n");
}

function readGame(pgn: string, start: string): { moves: Move[]; fens: string[]; error?: string } {
  let body = pgn.replace(/^\s*\[[^\]]*\]\s*$/gm, " ").replace(/;[^\n]*/g, " ").replace(/\$\d+/g, " ");
  for (let i = 0; i < 6; i++) body = body.replace(/\([^()]*\)/g, " ");
  const parsed = parseMoves(start, body);
  const fens = [start];
  const walk = new Chess(start);
  for (const m of parsed.moves) {
    walk.move(m.san);
    fens.push(walk.fen());
  }
  return { moves: parsed.moves, fens, error: parsed.error };
}

/** Which camera angle a word means; "weiss"/"schwarz" are sides: the video's own side is the normal view, the other one is "von gegenüber". */
function cameraOf(w: string, perspective: Side): CameraPreset | null {
  if (w === "weiss" || w === "white" || w === "weisssicht") return perspective === "white" ? "white" : "black";
  if (w === "schwarz" || w === "black" || w === "schwarzsicht") return perspective === "black" ? "white" : "black";
  return CAMERAS[w] ?? null;
}

/** Effect strengths: 0..1 like 0.3; a number between 10 and 100 is read as a percentage, anything from 1 to 10 as full power. */
const strength = (v: unknown): number => {
  const x = number(v);
  return x === null ? 1 : x > 1 ? (x <= 10 ? 1 : Math.min(1, x / 100)) : Math.max(0, x);
};

/**
 * The effects of a scene with their strengths. Accepted: a list ("effekte": ["wackeln"]), a list with strengths
 * ("wackeln:0.3", {"effekt": "wackeln", "staerke": 0.3}), an object ({"wackeln": 0.3}), and a number straight on the
 * scene ("wackeln": 0.3). "intensitaet" sets the strength of every effect of the scene that has none of its own.
 * A strength of 0 (or false) leaves the effect out, which also switches off the reel look's automatic ones.
 */
function readEffects(o: Obj, n: number, warnings: string[]): { effects: Effect[]; power: Partial<Record<Effect, number>>; given: boolean } {
  const raw = field(o, "effekte", "effects", "effekt");
  const entries: [unknown, unknown][] = [];
  if (raw && typeof raw === "object" && !Array.isArray(raw)) entries.push(...Object.entries(raw));
  else {
    for (const e of asList(raw)) {
      if (e && typeof e === "object") {
        const eo = e as Obj;
        const name = field(eo, "effekt", "name", "art", "typ", "effect", "id");
        if (name !== undefined) entries.push([name, field(eo, "staerke", "intensitaet", "intensity", "power", "wert", "strength", "value", "level")]);
        else entries.push(...Object.entries(eo));
      } else if (typeof e === "string") {
        const m = e.match(/^\s*([^\d:=\s][^:=]*?)\s*[:=\s]\s*(\d*[.,]?\d+)\s*$/);
        entries.push(m ? [m[1], Number(m[2].replace(",", "."))] : [e, 1]);
      } else entries.push([e, 1]);
    }
  }
  // A strength straight on the scene ("wackeln": 0.3). "zoom" stays the camera's zoom there.
  for (const [k, v] of Object.entries(o)) if ((typeof v === "number" || typeof v === "boolean") && EFFECTS[word(k)] && word(k) !== "zoom") entries.push([k, v]);
  const given = raw !== undefined || entries.length > 0;
  const general = number(field(o, "intensitaet", "intensity", "staerke", "strength"));
  const effects: Effect[] = [];
  const power: Partial<Record<Effect, number>> = {};
  for (const [name, p] of entries) {
    const id = EFFECTS[word(name)];
    if (!id) {
      warnings.push(t("Szene {n}: Effekt „{1}“ gibt es nicht.", { n, 1: String(name).trim() }));
      continue;
    }
    const k = typeof p === "boolean" ? (p ? 1 : 0) : strength(p);
    if (k <= 0) power[id] = 0;
    else {
      effects.push(id);
      if (k < 1) power[id] = k;
    }
  }
  if (general !== null) for (const id of effects) if (power[id] === undefined && general < 1) power[id] = Math.max(0, strength(general));
  return { effects: [...new Set(effects)], power, given };
}

/** The words of the scenes' texts, for guessing the side: effect names such as "dutch" must not read as the Dutch Defence. */
function storyText(scenes: unknown[]): string {
  return scenes
    .map((x) => (x && typeof x === "object" ? ["titel", "title", "untertitel", "subtitle", "text", "sprechtext", "voiceover", "kleinezeile", "label"].map((k) => field(x as Obj, k)).filter((v) => typeof v === "string").join(" ") : ""))
    .join(" ")
    .slice(0, 4000);
}

export function importAiScript(input: string, defaults: ImportDefaults = {}): AiImport {
  const errors: string[] = [];
  const warnings: string[] = [];
  let raw: unknown;
  try {
    raw = extractJson(input);
  } catch (e) {
    return { project: null, errors: [t("Die Antwort ist kein lesbares JSON ({0}). Bitte die KI, nur den JSON-Codeblock zu schicken.", { 0: e instanceof Error ? e.message : t("Fehler") })], warnings, stats: null };
  }
  let root = (Array.isArray(raw) ? { szenen: raw } : raw) as Obj;
  // The compact edit: the AI only chose the game and its moments, the edit director cuts the scenes (editDirector.ts).
  const moments = field(root, "momente", "moments");
  if (moments && typeof moments === "object" && !asList(field(root, "szenen", "scenes")).length) {
    const sf0 = text(field(root, "startstellung", "startposition", "startfen", "fen"), 120);
    const g = readGame(text(field(root, "pgn", "partie", "game"), 12000), sf0 && validFen(sf0) ? sf0 : START_FEN);
    const directed = directEdit(root, g.moves.map((m) => m.san));
    if (!directed) return { project: null, errors: [t("Für die Momente fehlt die Partie („pgn“) mit lesbaren Zügen.")], warnings, stats: null };
    if (directed.cutAway > 0) warnings.push(t("Ein schneller Edit zeigt höchstens 10 Halbzüge. Von deinen Momenten bleiben die Halbzüge {a} bis {b} übrig, die davor ({n} Halbzüge) fallen weg. Die Partie selbst wurde vollständig gelesen ({total} Halbzüge).", { a: directed.range[0], b: directed.range[1], n: directed.cutAway, total: g.moves.length }));
    else if (directed.repaired.length) warnings.push(t("Einige Momente passten nicht zur Partie und wurden aus den Zügen ergänzt."));
    root = directed.script;
  }
  const rawScenes = asList(field(root, "szenen", "scenes", "szene", "scene"));
  if (!rawScenes.length) return { project: null, errors: [t("Im Skript stehen keine Szenen („szenen“).")], warnings, stats: null };

  let startFen = START_FEN;
  const sf = text(field(root, "startstellung", "startposition", "startfen", "fen", "stellung"), 120);
  if (sf) {
    if (validFen(sf)) startFen = sf;
    else warnings.push(t("Die Startstellung (FEN) ist ungültig, ich nehme die Grundstellung."));
  }
  // The whole game once on top ("pgn"); scenes then only name a half-move ("zugNr") instead of spelling out moves.
  const pgnText = text(field(root, "pgn", "partie", "game"), 12000);
  const pgnFen = pgnText.match(/\[FEN\s+"([^"]+)"\]/i)?.[1];
  if (pgnFen && !sf && validFen(pgnFen)) startFen = pgnFen;
  const game = pgnText ? readGame(pgnText, startFen) : null;
  if (game?.error) errors.push(t("Die Partie („pgn“) hat nach Halbzug {n} einen unmöglichen Zug: „{error}“. Nur die Züge davor werden benutzt.", { n: game.moves.length, error: game.error }));

  const perspWord = word(field(root, "perspektive", "perspective", "sicht", "seite"));
  const perspective: Side = perspWord ? (["schwarz", "black", "s", "b"].includes(perspWord) ? "black" : "white") : guessPerspective(`${text(field(root, "titel", "title"), 200)} ${pgnText.slice(0, 600)} ${storyText(rawScenes)}`);
  if (!perspWord && perspective === "black") warnings.push(t("Keine Perspektive angegeben. Das Video ist für Schwarz, darum zeige ich es aus Sicht von Schwarz."));

  const artWord = word(field(root, "videoart", "videotype", "art", "videokind", "kind"));
  if (artWord && !ARTS[artWord]) warnings.push(t("Videoart „{String}“ kenne ich nicht, ich nehme ein Erklärvideo.", { String: String(field(root, "videoart", "videotype", "art", "videokind", "kind")) }));
  const lookWord = word(field(root, "look", "theme", "stil"));
  // An edit is the fast black-and-white reel; so is a script that asks for the reel board without saying so.
  // What was asked for in the questions step wins over what the AI wrote (an AI that forgets "videoart" must not turn an edit into a slow explainer).
  const asked = defaults.art && defaults.art !== "auto" ? defaults.art : null;
  const edit = asked ? asked === "edit" : ARTS[artWord] === "edit" || (!artWord && (word(field((field(root, "design", "aussehen") ?? {}) as Obj, "ansicht", "brett", "view")) === "reel" || lookWord === "reel"));
  // The positions along the line being shown; variations cut it back, the main line is kept aside.
  let line: string[] = [startFen];
  let mainLine: string[] | null = null;
  let moveCount = 0;
  let variations = 0;
  const scenes: Scene[] = [];
  // A script that names effects anywhere (an export of a finished video, a deliberate AI choice) keeps exactly those.
  const anyEffects = rawScenes.some((x) => x && typeof x === "object" && field(x as Obj, "effekte", "effects", "effekt") !== undefined);
  rawScenes.slice(0, 80).forEach((x, i) => {
    const n = i + 1;
    if (!x || typeof x !== "object") {
      warnings.push(t("Szene {n} ist leer und fehlt.", { n }));
      return;
    }
    const o = x as Obj;
    const here = line[line.length - 1];
    let jump = "";
    const fen = text(field(o, "fen", "stellung"), 120);
    const variant = field(o, "variante", "variation", "variant");
    const back = number(variant && typeof variant === "object" ? field(variant as Obj, "zurueck", "back", "halbzuege", "plies") : (field(o, "zurueck", "back") ?? (typeof variant === "number" ? variant : null)));
    const toMain = bool(field(o, "hauptvariante", "zurueckzurhauptvariante", "mainline", "backtomainline")) === true;
    if (fen) {
      if (validFen(fen)) {
        line = [fen];
        jump = fen;
      } else warnings.push(t("Szene {n}: Die FEN ist ungültig und wird ignoriert.", { n }));
    } else if (back !== null && back > 0) {
      if (!mainLine) mainLine = line.slice();
      const keep = Math.max(1, line.length - Math.round(back));
      if (line.length - Math.round(back) < 1) warnings.push(t("Szene {n}: So weit kann ich nicht zurück, ich starte bei der ersten Stellung.", { n }));
      line = line.slice(0, keep);
      jump = line[line.length - 1];
      variations += 1;
    } else if (toMain) {
      if (mainLine) {
        line = mainLine;
        mainLine = null;
        jump = line[line.length - 1];
      } else warnings.push(t("Szene {n}: „hauptvariante“ ohne vorherige Variante wird ignoriert.", { n }));
    }
    // With a game on top the scene names its half-moves ("zugNr": 14, "14-16"): the picture jumps to the position before them when the line is not there already.
    let pgnMoves: string | null = null;
    const plyRaw = field(o, "zugnr", "zugnummer", "halbzug", "ply", "moveno", "movenumber");
    if (plyRaw !== undefined && plyRaw !== null && plyRaw !== "") {
      const range = plyRange(plyRaw);
      if (!game) warnings.push(t("Szene {n}: zugNr gibt es nur mit einer ganzen Partie („pgn“) oben im Skript, ich ignoriere es.", { n }));
      else if (!range) warnings.push(t("Szene {n}: zugNr „{String}“ ist keine Zugnummer.", { n, String: String(plyRaw) }));
      else if (range[1] > game.moves.length) warnings.push(t("Szene {n}: zugNr {0} gibt es nicht, die Partie hat {1} Halbzüge.", { n, 0: range[1], 1: game.moves.length }));
      else {
        // 0 = the starting position without a move.
        const first = Math.max(1, range[0]);
        const target = game.fens[first - 1];
        if (line[line.length - 1] !== target) {
          line = [target];
          jump = target;
        }
        pgnMoves = range[1] === 0 ? "" : game.moves.slice(first - 1, Math.min(range[1], first + 7)).map((m) => m.san).join(" ");
      }
    }
    const before = line[line.length - 1];

    // Moves: checked one by one, an illegal one ends the scene's moves.
    const movesText = pgnMoves ?? text(field(o, "zug", "zuege", "moves", "move"), 600);
    const parsed = parseMoves(before, pgnMoves === null && Array.isArray(field(o, "zuege", "moves")) ? (field(o, "zuege", "moves") as unknown[]).join(" ") : movesText);
    if (parsed.error) errors.push(t("Szene {n}: „{error}“ ist in dieser Stellung nicht möglich{2}.", { n, error: parsed.error, 2: parsed.moves.length ? t(", nur {movesLabel} wird gezeigt", { movesLabel: movesLabel(parsed.moves, before) }) : "" }));
    const walk = new Chess(before);
    for (const m of parsed.moves) {
      walk.move(m.san);
      line.push(walk.fen());
    }
    moveCount += parsed.moves.length;

    const cardWord = word(field(o, "karte", "card", "typ", "type"));
    const card = cardWord ? CARDS[cardWord] : "none";
    if (cardWord && !card) warnings.push(t("Szene {n}: Karte „{String}“ kenne ich nicht.", { n, String: String(field(o, "karte", "card", "typ", "type")) }));
    const camWord = word(field(o, "kamera", "camera", "perspektive"));
    // Several angles cut through the scene on the beat ("kameras": ["nah", "tief", "oben"]).
    const cameras: CameraPreset[] = [];
    for (const c of asList(field(o, "kameras", "cameras", "winkel", "angles"))) {
      const preset = cameraOf(word(c), perspective);
      if (preset) cameras.push(preset);
      else warnings.push(t("Szene {n}: Kamera „{String}“ kenne ich nicht, ich lasse sie weg.", { n, String: String(c).trim() }));
    }
    cameras.length = Math.min(cameras.length, MAX_CAMERAS);
    const sideCam = camWord ? cameraOf(camWord, perspective) : null;
    // Without a camera from the AI an explainer gets the studio's own: a new angle with each new move, a card faces the viewer.
    const camera = sideCam ?? (camWord ? null : cameras[0]) ?? (card === "outro" ? "corner" : edit || card !== "none" ? "white" : autoCamera(scenes, parsed.moves.length > 0, walk.isCheckmate()));
    if (camWord && !sideCam) warnings.push(t("Szene {n}: Kamera „{String}“ kenne ich nicht, ich nehme {2}.", { n, String: String(field(o, "kamera", "camera")), 2: CAMERA_LABEL[camera] }));

    const { effects, power, given } = readEffects(o, n, warnings);
    // A mate on the board gets its animation even when the AI forgot it.
    if (!given && parsed.moves.length && walk.isCheckmate()) effects.push("mate");
    const badgeEarly: Badge = BADGES[text(field(o, "bewertung", "badge", "symbol", "rating"), 30)] ?? BADGES[word(text(field(o, "bewertung", "badge", "symbol", "rating"), 30))] ?? "";
    // An explainer without effects gets the studio's: a check shakes softly, a key move is spotlit, a mistake shows the threat.
    if (!given && !anyEffects && !edit && parsed.moves.length) {
      if (!walk.isCheckmate() && walk.inCheck()) {
        effects.push("shake");
        power.shake = 0.3;
      }
      if (["brilliant", "great", "best"].includes(badgeEarly)) effects.push("spotlight");
      if (["blunder", "mistake", "miss"].includes(badgeEarly)) effects.push("threat");
    }

    const badgeRaw = text(field(o, "bewertung", "badge", "symbol", "rating"), 30);
    const badge: Badge = BADGES[badgeRaw] ?? BADGES[word(badgeRaw)] ?? "";
    if (badgeRaw && !badge) warnings.push(t("Szene {n}: Bewertung „{badgeRaw}“ gibt es nicht.", { n, badgeRaw }));

    const arrows = asList(field(o, "pfeile", "arrows", "pfeil", "arrow")).map(arrowOf);
    const marks = asList(field(o, "markierungen", "marks", "markierung", "felder", "highlights", "highlight", "squares")).map(markOf);
    if (arrows.includes(null) || marks.includes(null)) warnings.push(t("Szene {n}: Ein Pfeil oder eine Markierung war unlesbar und fehlt.", { n }));

    const label = parsed.moves.length ? movesLabel(parsed.moves, before) : "";
    const options = asList(field(o, "antworten", "optionen", "options", "answers"))
      .map((a) => text(a, 40))
      .filter(Boolean)
      .slice(0, 6);
    const countdown = number(field(o, "countdown", "timer"));
    // Voice-over timing: how long the board waits before the first move, and the rest between two moves (edits are cut by the studio alone).
    const pauseSecs = edit ? 0 : Math.min(20, Math.max(0, number(field(o, "pause", "warten", "wartezeit", "delay")) ?? 0));
    const gapSecs = edit ? 0 : Math.min(10, Math.max(0, number(field(o, "abstand", "zugabstand", "zugpause", "gap", "movegap")) ?? 0));
    const timesRaw = edit ? [] : asList(field(o, "zugzeiten", "movetimes"));
    const moveTimes = timesRaw.map((x) => Number(x)).filter((x) => Number.isFinite(x) && x >= 0 && x <= 60).slice(0, 16);
    scenes.push(
      scene({
        moves: label,
        fen: jump && jump !== here ? jump : "",
        // An edit shows no text but its stamps and the outro: a scene without a title does not fall back to the move's name.
        title: text(field(o, "titel", "title", "ueberschrift"), 120) || (edit ? "" : label),
        text: text(field(o, "untertitel", "text", "subtitle", "untertext"), 900),
        speech: text(field(o, "sprechtext", "sprecher", "voiceover", "sagen", "speech"), 1200),
        label: text(field(o, "kleinezeile", "label", "kicker", "zeile"), 40) || (back ? t("Variante {variations}", { variations }) : toMain && jump ? t("Zurück zur Hauptvariante") : ""),
        // An edit cuts every beat (two thirds of a second); the timeline rounds up to whole beats.
        // Without a duration an explainer scene lasts as long as its moves and the reading of its subtitle take (the voice-over is added by the timeline).
        duration: Math.min(30, Math.max(edit ? 0.3 : 1, number(field(o, "dauer", "duration", "sekunden")) ?? (card === "outro" ? 4 : card === "intro" ? (edit ? 1.3 : 3) : edit ? Math.max(0.6, cameras.length * 0.4) : Math.max(2.8 + parsed.moves.length * 0.6, 0.4 + parsed.moves.length * 0.6 + readTime(text(field(o, "untertitel", "text", "subtitle", "untertext"), 900)))))),
        camera,
        cameras,
        stamp: text(field(o, "stempel", "stamp", "impacttext"), 14).toUpperCase(),
        // A reaction emoji pops up beside the move (the faces the viral clips cut to); a short string, not a sentence.
        react: [...text(field(o, "reaktion", "react", "reaction", "emoji"), 16)].slice(0, 8).join(""),
        takeaway: text(field(o, "merksatz", "takeaway", "merke", "keypoint"), 140),
        power,
        // The edit's camera flies by itself: an own zoom, turn or focus of the AI only made the framing worse.
        zoom: edit ? 1 : Math.min(1.6, Math.max(0.45, number(field(o, "zoom")) ?? 1)),
        orbit: edit ? 0 : Math.min(30, Math.max(-30, number(field(o, "drehung", "orbit", "kamerafahrt", "rotation", "rotate")) ?? 0)),
        focus: edit ? false : bool(field(o, "fokus", "focus")) === true,
        arrows: arrows.filter((a): a is StudioArrow => !!a).slice(0, 12),
        marks: marks.filter((m): m is StudioMark => !!m).slice(0, 16),
        card: card ?? "none",
        options: card === "poll" ? options.slice(0, 3) : card === "chat" || card === "list" || card === "search" || card === "split" || card === "ticker" || card === "bars" || card === "ring" || card === "table" || card === "pitch" ? options : [],
        countdown: card === "question" || card === "poll" ? Math.min(10, Math.max(0, countdown ?? 3)) : 0,
        mood: MOODS[word(field(o, "stimmung", "mood"))] ?? (effects.includes("mate") ? "wow" : "happy"),
        effects: [...new Set(effects)],
        badge,
        tempo: Math.min(3, Math.max(0.3, number(field(o, "zugtempo", "tempo", "movespeed")) ?? 1)),
        ...(pauseSecs ? { pause: pauseSecs } : {}),
        ...(gapSecs ? { gap: gapSecs } : {}),
        ...(moveTimes.length ? { moveTimes } : {}),
      }),
    );
  });
  if (!scenes.length) return { project: null, errors: errors.length ? errors : [t("Keine lesbare Szene gefunden.")], warnings, stats: null };

  // ---- look and video options
  const theme = LOOKS[lookWord] ?? (Object.keys(THEMES) as ThemeId[]).find((tk) => tk === lookWord) ?? (edit ? "mono" : "nova");
  const envWord = word(field(root, "umgebung", "environment", "hintergrund"));
  const environment = ENVS[envWord] ?? (edit ? "void" : "podium");
  if (envWord && !ENVS[envWord]) warnings.push(t("Umgebung „{String}“ kenne ich nicht, ich nehme {1}.", { String: String(field(root, "umgebung", "environment")), 1: ENV_LABEL[environment] }));
  const design = (field(root, "design", "aussehen") ?? {}) as Obj;
  const dfield = (...names: string[]) => field(design, ...names) ?? field(root, ...names);
  const pick = <T,>(map: Record<string, T>, label: string, ...names: string[]): T | undefined => {
    const w = word(dfield(...names));
    if (!w) return undefined;
    if (!(w in map)) warnings.push(t("{label} „{String}“ kenne ich nicht, ich nehme den Standard.", { label, String: String(dfield(...names)) }));
    return map[w];
  };
  const material = pick(PIECE_LOOKS, t("Figuren"), "figuren", "pieces", "material");
  const captionStyle = pick(CAPTIONS, t("Untertitel-Stil"), "untertitelstil", "captionstyle", "subtitlestyle", "untertitel");
  const titleFont = pick(FONTS, t("Schrift"), "schrift", "font");
  const view = pick(VIEWS, t("Ansicht"), "ansicht", "brett", "view");
  const cutStyle = pick(CUT_STYLES, t("Schnitt-Stil"), "schnittstil", "cutstyle", "editstil", "reellook");
  const music = pick(MUSICS, t("Musik"), "musik", "music");
  const accentRaw = text(dfield("akzent", "akzentfarbe", "accent"), 12);
  const accent = /^#[0-9a-f]{6}$/i.test(accentRaw) ? accentRaw : undefined;
  if (accentRaw && !accent) warnings.push(t("Akzentfarbe „{accentRaw}“ ist kein Farbcode wie #8d9aff.", { accentRaw }));
  const textScale = number(dfield("textgroesse", "textscale", "schriftgroesse", "textsize"));
  const rim = bool(dfield("figurenrand", "piecerim", "rand"));
  const settings = (field(root, "einstellungen", "settings", "optionen") ?? {}) as Obj;
  const setting = (fallback: boolean, ...names: string[]) => bool(field(settings, ...names)) ?? fallback;
  const platform = PLATFORMS[word(field(root, "plattform", "platform"))] ?? defaults.platform ?? "tiktok";
  const formatWord = String(field(root, "format", "seitenverhaeltnis", "aspect") ?? "").trim().toLowerCase();
  const format: Format | undefined = formatWord === "4:5" || formatWord === "feed" ? "4:5" : formatWord === "9:16" ? "9:16" : formatWord === "16:9" ? "16:9" : formatWord === "1:1" ? "1:1" : undefined;
  const headline = text(field(root, "kopfzeile", "headline", "pinnedtitle", "ueberschrift"), 80);
  // The pinned headline is off unless asked for; "headlineSeconds" shows it only at the very start.
  const headlineSecs = number(field(root, "kopfzeilesekunden", "headlineseconds", "headlinesecs"));
  const subsWord = word(field(root, "subtitles", "untertitelquelle", "captions"));
  const speed = number(field(root, "geschwindigkeit", "speed", "gesamttempo"));
  const tempo = number(field(root, "zugtempo", "tempo", "movespeed"));
  let project: StudioProject = normalizeProject({
    id: newId("p"),
    name: text(field(root, "titel", "title", "name"), 80) || t("KI-Video"),
    startFen,
    scenes,
    style: {
      ...styleFromTheme(theme, { environment, coords: setting(true, "koordinaten", "coords", "coordinates"), reflection: setting(true, "spiegelung", "reflection") }),
      ...(material ? { material } : {}),
      ...(captionStyle ? { captionStyle } : !edit && platform !== "youtube" ? { captionStyle: "pop" as const } : {}),
      ...(titleFont ? { titleFont } : {}),
      // YouTube lessons default to the flat board: it is the easiest to follow for a long explanation.
      view: edit ? "reel" : (view ?? (platform === "youtube" ? "2d" : "3d")),
      ...(edit ? { titleFont: cutStyle === "close" ? ("sans" as const) : ("serif" as const) } : {}),
      ...(edit && cutStyle ? { reelLook: cutStyle } : {}),
      ...(accent ? { accent } : {}),
      ...(textScale !== null ? { textScale } : {}),
      ...(rim !== null ? { pieceRim: rim } : {}),
    },
    video: {
      ...DEFAULT_VIDEO,
      format: format ?? (platform === "youtube" ? "16:9" : "9:16"),
      headline,
      ...(headline && headlineSecs !== null ? { headlineSecs } : {}),
      // Subtitles only on request: an explainer without "subtitles" has none. An edit keeps the few words it is told with (hook, key words) unless it says "off".
      subtitles: ["aus", "off", "none", "no", "false", "keine"].includes(subsWord) ? ("off" as const) : ["an", "on", "ja", "yes", "true", "szenen", "scenes"].includes(subsWord) ? ("scenes" as const) : ["spur", "track"].includes(subsWord) ? ("track" as const) : edit ? ("scenes" as const) : ("off" as const),
      perspective,
      // Club players read notation; for everyone else the move is also written out in words.
      plainMoves: setting(defaults.level !== "club" && defaults.level !== "strong", "zuginworten", "plainmoves", "moveinwords"),
      squareHints: setting(true, "felderleuchten", "squarehints", "glowsquares"),
      spellMoves: setting(true, "zuegeausschreiben", "spellmoves"),
      platform,
      speed: speed ?? 1,
      // Lessons move the pieces more calmly so the viewer can follow every move.
      tempo: tempo ?? (edit ? 2.4 : platform === "youtube" ? 0.8 : 1),
      lucena: setting(!edit, "lucena", "kugel", "orb"),
      sound: setting(true, "effektTon", "ton", "sound", "sounds", "effectsound"),
      movePill: setting(!edit, "zuganzeige", "movepill", "movedisplay"),
      progress: setting(true, "fortschritt", "progress"),
      // The opening flight from above takes seconds; it stays a choice for lessons only, a short clip starts on the board.
      introFly: setting(platform === "youtube" && !edit, "kameraflug", "introfly", "cameraflight"),
      ...(edit ? { music: "generated" as const } : {}),
      ...(defaults.musicStyle && defaults.musicStyle !== "auto" ? { musicStyle: defaults.musicStyle } : {}),
      ...(music ? { music } : {}),
      lesson: platform === "youtube" && setting(true, "lernlayout", "lesson"),
    },
    updatedAt: Date.now(),
  });
  // Texts longer than the frame holds get cut on screen, so say which scene to shorten.
  project.scenes.forEach((sc, i) => {
    const max = FIT.title / Math.max(0.8, project.style.textScale);
    if (sc.title.length > max) warnings.push(t("Szene {0}: Titel ist {length} Zeichen lang, ins Bild passen etwa {2}.", { 0: i + 1, length: sc.title.length, 2: Math.round(max) }));
    const plain = sc.text.replace(/[*~|]/g, "");
    if (project.video.lesson && plain.length > FIT.lesson) warnings.push(t("Szene {0}: Erklärung ist lang ({length} Zeichen), rechts passen etwa {lesson}. Sie wird deshalb in Teilen nacheinander gezeigt.", { 0: i + 1, length: plain.length, lesson: FIT.lesson }));
  });
  // The AI no longer has to add up durations: without a "laenge" the length asked in the dialog is the target.
  const length = number(field(root, "laenge", "length", "dauer")) ?? (defaults.length && !edit ? defaults.length : null);
  // An edit keeps its beat: stretching its cuts to a length would turn it back into a slow video.
  if (length && length >= 5 && speed === null && !edit) project = fitLength(project, length);
  // An edit is made short and dense whatever the AI wrote: start in the critical position with a hook,
  // the forced exchange between sacrifice and mate squeezed, the outro a 1.3 s overlay (see tightenEdit).
  // But a "laenge" the script states is a decision, not a guess: a script whose scenes fit into it keeps
  // its build-up and its durations (the Edit tab still tightens on request).
  const stated = !!length && length >= 5 && compile(project).total <= length * 1.3;
  // An arrow on every move makes an edit look like a lesson: only the important moments keep theirs, whatever the script wrote.
  if (edit) project = thinArrows(project).project;
  if (edit && defaults.tighten && !stated) project = tightenEdit(project, { lang: lang() }).project;
  // The game the video is cut from, kept so the video can start from move 1 ("Aus der Grundstellung starten").
  if (game && game.moves.length && startFen.split(" ").slice(0, 4).join(" ") === START_FEN.split(" ").slice(0, 4).join(" ")) project = { ...project, game: game.moves.map((m) => m.san).join(" ") };
  // Inserts: short animated pictures over a scene (ring, bars, versus badge, slammed word ...), as a list at the top and/or per scene.
  const rawInserts: RawInsert[] = [];
  // A scene number, or a word for the place in a video whose scenes the AI does not know (a compact edit).
  const placeOf = (v: unknown): number | "mid" | "last" | null => {
    const w = word(v);
    if (/^(ende|end|schluss|pointe|punch|last|letzte)/.test(w)) return "last";
    if (/^(mitte|middle|mid)/.test(w)) return "mid";
    if (/^(anfang|start|hook|first|erste)/.test(w)) return 1;
    return number(v);
  };
  const readInsert = (v: unknown, scene: number | null) => {
    if (!v || typeof v !== "object") return;
    const o = v as Obj;
    rawInserts.push({
      art: text(field(o, "art", "style", "typ", "type", "look", "kind"), 30),
      text: text(field(o, "text", "titel", "title", "zahl", "wert", "value"), 160),
      sub: text(field(o, "sub", "untertitel", "zweite", "zweitezeile", "label", "zeile"), 160),
      scene: placeOf(field(o, "szene", "scene", "bei", "at")) ?? scene,
      scenes: number(field(o, "szenen", "scenes", "laenge", "span")) ?? 1,
      delay: number(field(o, "verzoegerung", "delay", "nach", "after")),
      spot: text(field(o, "ort", "spot", "position", "platz"), 20),
    });
  };
  asList(field(root, "einblendungen", "inserts", "overlays", "einblendung")).forEach((v) => readInsert(v, null));
  rawScenes.forEach((o, i) => {
    if (o && typeof o === "object") asList(field(o as Obj, "einblendung", "einblendungen", "insert", "inserts")).forEach((v) => readInsert(v, i + 1));
  });
  project = withInserts(project, rawInserts, word, warnings);
  const post = postText(field(root, "posttext", "post", "beitrag", "beitragstext", "caption"));
  if (post) project = { ...project, post };
  const fromStart = bool(field(root, "vongrundstellung", "ausgrundstellung", "fromstart", "startfromstart")) ?? defaults.fromStart ?? false;
  if (fromStart) {
    project = applyFromStart(project, true);
    if (fromStartState(project).kind === "unknown") warnings.push(t("Der Weg von der Grundstellung zur ersten Szene ist nicht bekannt (keine ganze Partie oben im Skript). Das Video startet deshalb in der ersten Szene."));
  }
  const seconds = compile(project).total;
  // The target length of an edit is an upper limit: a shorter edit is what was asked for.
  if (length && (edit && defaults.tighten ? seconds > length * 1.3 : Math.abs(seconds - length) > length * 0.3)) warnings.push(t("Das Video dauert {0} s statt {1} s. Mit „auf N s anpassen“ lässt es sich angleichen.", { 0: Math.round(seconds), 1: Math.round(length) }));
  return { project, errors, warnings, stats: { scenes: project.scenes.length, moves: moveCount, variations, seconds } };
}

// ---------- the other way round ----------

const rev = <T extends string>(map: Record<string, T>, value: T) => Object.keys(map).find((k) => map[k] === value) ?? value;
const TONE_WORD: Record<Tone, string> = { accent: "akzent", good: "gut", bad: "gefahr", idea: "idee", white: "weiss" };

/** The effects of a scene for the export: a plain list, or an object with strengths when some effect is not at full power. */
function effectsOut(s: Scene): string[] | Record<string, number> {
  if (!Object.keys(s.power).length) return s.effects.map((e) => rev(EFFECTS, e));
  const map: Record<string, number> = {};
  for (const e of s.effects) map[rev(EFFECTS, e)] = s.power[e] ?? 1;
  for (const [k, v] of Object.entries(s.power)) if (v === 0) map[rev(EFFECTS, k as Effect)] = 0;
  return map;
}

/** The current project in the AI format, to let an AI revise it. Variations become plain position jumps (FEN). */
export function toAiScript(project: StudioProject): string {
  const out = {
    ...(project.style.view === "reel" ? { videoart: "edit", schnittstil: CUT_WORD[project.style.reelLook] } : {}),
    titel: project.name,
    plattform: project.video.platform,
    perspektive: project.video.perspective === "black" ? "schwarz" : "weiss",
    geschwindigkeit: project.video.speed,
    zugtempo: project.video.tempo,
    look: project.style.theme,
    umgebung: rev(ENVS, project.style.environment),
    design: {
      ansicht: project.style.view === "billboard" ? "aufsteller" : project.style.view,
      figuren: rev(PIECE_LOOKS, project.style.material),
      untertitelStil: rev(CAPTIONS, project.style.captionStyle),
      schrift: rev(FONTS, project.style.titleFont),
      akzent: project.style.accent,
      textgroesse: project.style.textScale,
      figurenRand: project.style.pieceRim,
      musik: project.video.music === "file" ? "keine" : rev(MUSICS, project.video.music),
    },
    ...(project.startFen !== START_FEN ? { startstellung: project.startFen } : {}),
    ...(project.post ? { posttext: project.post } : {}),
    ...(project.video.headline ? { kopfzeile: project.video.headline } : {}),
    subtitles: project.video.subtitles === "scenes" ? "on" : project.video.subtitles,
    ...(insertsOut(project, (st) => Object.keys(INSERT_ART).find((k) => INSERT_ART[k] === st) ?? st).length ? { einblendungen: insertsOut(project, (st) => Object.keys(INSERT_ART).find((k) => INSERT_ART[k] === st) ?? st) } : {}),
    ...(project.video.format !== (project.video.platform === "youtube" ? "16:9" : "9:16") ? { format: project.video.format } : {}),
    szenen: project.scenes.map((s) => ({
      ...(s.card !== "none" ? { karte: rev(CARDS, s.card) } : {}),
      ...(s.fen ? { fen: s.fen } : {}),
      ...(s.moves ? { zug: s.moves } : {}),
      titel: s.title,
      ...(s.text ? { untertitel: s.text } : {}),
      ...(s.speech ? { sprechtext: s.speech } : {}),
      ...(s.label ? { kleineZeile: s.label } : {}),
      dauer: s.duration,
      kamera: rev(CAMERAS, s.camera),
      ...(s.zoom !== 1 ? { zoom: s.zoom } : {}),
      ...(s.orbit ? { drehung: s.orbit } : {}),
      ...(s.focus ? { fokus: true } : {}),
      ...(s.arrows.length ? { pfeile: s.arrows.map((a) => `${a.from}-${a.to} ${TONE_WORD[a.tone]}`) } : {}),
      ...(s.marks.length ? { markierungen: s.marks.map((m) => `${m.square} ${TONE_WORD[m.tone]}`) } : {}),
      ...(s.cameras.length ? { kameras: s.cameras.map((c) => rev(CAMERAS, c)) } : {}),
      ...(s.effects.length || Object.keys(s.power).length ? { effekte: effectsOut(s) } : {}),
      ...(s.stamp ? { stempel: s.stamp } : {}),
      ...(s.react ? { reaktion: s.react } : {}),
      ...(s.takeaway ? { merksatz: s.takeaway } : {}),
      ...(s.badge ? { bewertung: rev(BADGES, s.badge) } : {}),
      ...(s.tempo !== 1 ? { zugtempo: s.tempo } : {}),
      ...(s.pause ? { pause: s.pause } : {}),
      ...(s.gap ? { abstand: s.gap } : {}),
      ...(s.moveTimes?.length ? { zugzeiten: s.moveTimes } : {}),
      ...(s.options.length ? { antworten: s.options } : {}),
      ...(s.countdown ? { countdown: s.countdown } : {}),
      stimmung: rev(MOODS, s.mood),
    })),
  };
  return "```json\n" + JSON.stringify(inFormatLanguage(out), null, 2) + "\n```";
}

/** The speaker's lines with their time in the video, to read along while recording the voice-over. */
export function speechSheet(project: StudioProject): string {
  const tl = compile(project);
  const fmt = (tk: number) => `${Math.floor(tk / 60)}:${String(Math.floor(tk % 60)).padStart(2, "0")}`;
  return tl.scenes
    .map((c, i) => {
      const say = c.scene.speech.trim() || c.scene.text.replace(/[*~]/g, "").replace(/\s*\|\s*/g, " ").trim();
      return t("{fmt}–{fmt2}  Szene {2}{3}\n{4}", { fmt: fmt(c.start), fmt2: fmt(c.start + c.dur), 2: i + 1, 3: c.scene.title ? ` (${c.scene.title})` : "", 4: say || "—" });
    })
    .join("\n\n");
}

export const EFFECT_IDS = Object.keys(EFFECT_LABEL) as Effect[];
