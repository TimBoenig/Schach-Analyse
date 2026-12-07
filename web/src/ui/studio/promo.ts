// Promotion videos for the site itself: short, fast clips (12 to 20 seconds, 9:16) that give a chess player one reason to try
// EndGameKing and end on the address. Each template is one proven short-video shape:
//   - "locked":    the pain first (a game review that stops after one game), then the answer: every move, every game, free.
//   - "whylost":   POV of a lost game: the move that lost it, the mate, then "this is what you get for every game".
//   - "repeat":    you do not lose to openings, you lose to the same mistake again; the site finds it.
//   - "reasons":   three reasons in three cuts, each on its own board moment.
//   - "challenge": a puzzle with a countdown (comments), the answer, then "your own games hide more of these".
//   - "friends":   the friends league: who is the best in your group, settled with real games.
//   - "rating":    stuck at the same rating? it is your repeating mistakes: claim, checklist of the way out, one fork as proof.
//   - "blunders":  a collapsing curve, then three blunders in three hard cuts, then "see every one of yours".
//   - "coach":     a chat with a coach that has seen every game you played; the board shows what it found.
//   - "import":    username in, report out: a three-step checklist and the proof on the board.
//   - "fourmoves": the four-move mate as a hook (a claim off the board), played once, then "do you see these in your games?".
//   - "search":    a search bar types the question every player has, the answer card follows, the board proves it.
//   - "split":     two columns, "until now" against "here", row by row, then a mate as proof.
//   - "ticker":    four words flashing full screen (free, no limit, no sign-up, in your browser), then the proof.
//   - "report":    a ring with an accuracy figure counting up, bars of the most common mistakes, a mate as proof (statistics as the hook).
//   - "league":    a league table where your row climbs to first place, then the friends league in two boards.
//   - "nolimit":   four claims in four hard cuts (every game, free, in the browser), then one mate as proof.
// Every template opens on a pattern-interrupt hook in the first second, and most open OFF the board (offboard.ts): a struck-out pain, a
// collapsing evaluation curve, a message thread, a checklist, a versus card. The board comes second, as the proof.
// Only true claims (what the app really does: free unlimited analysis in the browser, chess.com and Lichess import, error
// patterns, training from own mistakes, a league with friends, no account needed to start). No other site's name in the picture, no imitation of anyone's
// screens, no invented numbers. No emojis, no pinned headline, English by default (Tim's rules). Pure: tested headless.
import { BRAND_DOMAIN } from "../../brand";
import { t, tr } from "../../i18n";
import { newEngage } from "./engage";
import { DEFAULT_VIDEO, newId, parseMoves, scene, START_FEN, styleFromTheme, type Engage, type Scene, type StudioProject, type ThemeId, type Transition } from "./model";
import type { StyleId } from "./musicGen";
import { withTransition } from "./transitions";
import { compile } from "./timeline";

type Lang = "de" | "en";

export type PromoId = "guess" | "story" | "twin" | "funfact" | "locked" | "whylost" | "repeat" | "reasons" | "challenge" | "friends" | "nolimit" | "rating" | "blunders" | "coach" | "import" | "fourmoves" | "search" | "split" | "ticker" | "report" | "league";
export const PROMO_IDS: PromoId[] = ["guess", "story", "twin", "funfact", "locked", "whylost", "repeat", "reasons", "challenge", "friends", "nolimit", "rating", "blunders", "coach", "import", "fourmoves", "search", "split", "ticker", "report", "league"];

export interface PromoTemplate {
  id: PromoId;
  label: () => string;
  /** What the video says, in one line, for the picker. */
  idea: () => string;
}

export const PROMOS: PromoTemplate[] = [
  { id: "guess", label: () => t("Welcher Zug gewinnt?"), idea: () => t("Ein Rätsel mit Countdown zum Mitraten, die Auflösung, ein Augenzwinkern und erst dann die Seite. Unterhaltung zuerst.") },
  { id: "story", label: () => t("Streit unter Freunden"), idea: () => t("Ein kurzer Chat-Streit, wer besser spielt, wird mit echten Partien geklärt. Eine kleine Geschichte statt Werbetext.") },
  { id: "twin", label: () => t("Welcher Profi bist du?"), idea: () => t("Wem ähnelt dein Stil? Eine Vergleichstabelle und eine berühmte Partie, dann der Hinweis auf deinen eigenen Bericht.") },
  { id: "funfact", label: () => t("Wusstest du das?"), idea: () => t("Ein echter Schach-Fakt (das schnellste Matt), am Brett gezeigt, dann ein leiser Hinweis auf die Seite.") },
  { id: "locked", label: () => t("Analyse gesperrt?"), idea: () => t("Der Schmerz zuerst: die Analyse ist nach einer Partie zu. Dann die Lösung: jede Partie, jeder Zug, kostenlos.") },
  { id: "whylost", label: () => t("POV: warum du verloren hast"), idea: () => t("Eine echte Falle in drei Schnitten, der eine Zug, der alles verliert, dann: das bekommst du für jede deiner Partien.") },
  { id: "repeat", label: () => t("Immer derselbe Fehler"), idea: () => t("Du verlierst nicht wegen Eröffnungen, sondern wegen desselben Fehlers. Die Seite findet dein Muster.") },
  { id: "reasons", label: () => t("3 Gründe"), idea: () => t("Drei harte Schnitte: ohne Limit, läuft im Browser, Training aus deinen eigenen Fehlern.") },
  { id: "challenge", label: () => t("Findest du den Fehler?"), idea: () => t("Rätsel mit Countdown für die Kommentare, Auflösung, dann: in deinen Partien stecken mehr davon.") },
  { id: "friends", label: () => t("Wer ist der Beste?"), idea: () => t("Die Freundes-Liga: wer in deiner Gruppe wirklich am besten spielt, aus echten Partien.") },
  { id: "rating", label: () => t("Wertung hängt fest"), idea: () => t("Deine Wertung hängt nicht fest, deine Fehler wiederholen sich. Checkliste zum Ausweg, eine Gabel als Beweis.") },
  { id: "blunders", label: () => t("Jeder Patzer erklärt"), idea: () => t("Kurve stürzt ab, drei Patzer in drei harten Schnitten, dann: sieh jeden aus deinen Partien.") },
  { id: "coach", label: () => t("Trainer im Chat"), idea: () => t("Ein Chat mit einem Trainer, der jede deiner Partien kennt; das Brett zeigt, was er gefunden hat.") },
  { id: "import", label: () => t("Name rein, Bericht raus"), idea: () => t("Drei Schritte als Checkliste: Name eingeben, Partien holen, Fehler sehen. Dazu der Beweis am Brett.") },
  { id: "fourmoves", label: () => t("Matt in vier Zügen"), idea: () => t("Das Schäfermatt als Hook, einmal gespielt, dann: siehst du solche Dinge in deinen Partien?") },
  { id: "search", label: () => t("Suchleiste"), idea: () => t("Eine Suchleiste tippt die Frage, die jeder Spieler hat; die Antwort schlägt ein, das Brett beweist sie.") },
  { id: "split", label: () => t("Bisher gegen Hier"), idea: () => t("Zwei Spalten, Zeile für Zeile: bisher gegen hier. Dann ein Matt als Beweis.") },
  { id: "ticker", label: () => t("Wortfolge"), idea: () => t("Vier Wörter blitzen nacheinander vollflächig auf: gratis, ohne Limit, ohne Anmeldung, im Browser.") },
  { id: "report", label: () => t("Dein Bericht in Zahlen"), idea: () => t("Ein Ring zählt die Genauigkeit hoch, Balken zeigen die häufigsten Fehler, ein Matt beweist es. Statistik als Hook.") },
  { id: "league", label: () => t("Liga-Tabelle"), idea: () => t("Eine Liga-Tabelle, in der deine Zeile nach oben klettert, dann die Freundes-Liga am Brett.") },
  { id: "nolimit", label: () => t("Kein Limit"), idea: () => t("Vier Aussagen in vier harten Schnitten ohne Brett: jede Partie, kostenlos, im Browser. Dann ein Matt als Beweis.") },
];

/**
 * The hook lines of each template, best first (the creator may write their own). Each one is a pattern interrupt, short enough to read
 * in a second: a pain, a claim, a challenge or a question the viewer wants answered. No numbers that are not true.
 */
export function promoHooks(id: PromoId, l: Lang): string[] {
  switch (id) {
    case "guess":
      return [tr(l, "Matt in *einem*. Welcher Zug?"), tr(l, "Schnell: welcher Zug *gewinnt*?"), tr(l, "Finde ihn vor dem *Countdown*")];
    case "story":
      return [tr(l, "Mein Freund sagt, er ist *besser*"), tr(l, "Wer ist hier *wirklich* besser?"), tr(l, "Der *Streit* ist endlich geklärt")];
    case "twin":
      return [tr(l, "Welcher Profi spielt wie *du*?"), tr(l, "Triff deinen *Stil-Zwilling*"), tr(l, "Du spielst wie eine *Legende*")];
    case "funfact":
      return [tr(l, "Spiele enden nach *2 Zügen*"), tr(l, "Das *schnellste* Schachmatt"), tr(l, "Kennst du dieses *Matt*?")];
    case "locked":
      return [tr(l, "Dein Review nach *einer* Partie?"), tr(l, "Das Review, das *weiterläuft*"), tr(l, "Dein Partie-Review hat ein *Limit*?")];
    case "whylost":
      return [tr(l, "POV: du weißt endlich, *warum*"), tr(l, "Dieser Zug hat dich das *Spiel* gekostet"), tr(l, "Hier hast du *verloren*")];
    case "repeat":
      return [tr(l, "Du verlierst nicht wegen der *Eröffnung*"), tr(l, "Immer derselbe *Fehler*"), tr(l, "Warum verlierst du *immer*?")];
    case "reasons":
      return [tr(l, "3 Gründe, *hier* zu analysieren"), tr(l, "Kostenlos. Ohne Limit. *Im Browser.*"), tr(l, "Schachanalyse ohne *Haken*")];
    case "challenge":
      return [tr(l, "Finde den Zug in *3 Sekunden*"), tr(l, "Matt in *einem*. Siehst du es?"), tr(l, "Kannst du ihn *finden*?")];
    case "friends":
      return [tr(l, "Wer ist der *Beste* in deiner Gruppe?"), tr(l, "Du *vs* deine Freunde"), tr(l, "Klärt es mit *echten Partien*")];
    case "rating":
      return [tr(l, "Deine Wertung hängt nicht *fest*"), tr(l, "Warum du *nicht* besser wirst"), tr(l, "Dein Limit sind deine *Fehler*")];
    case "blunders":
      return [tr(l, "Jeder *Patzer*, erklärt"), tr(l, "Drei Patzer. *Kennst* du sie?"), tr(l, "So sieht ein *Patzer* aus")];
    case "coach":
      return [tr(l, "Ein Trainer, der *alles* gesehen hat"), tr(l, "Frag, *warum* du verloren hast"), tr(l, "Dein Trainer. *Jede* Partie.")];
    case "import":
      return [tr(l, "Name rein. *Bericht* raus."), tr(l, "Deine Partien, *kostenlos* analysiert"), tr(l, "So holst du deine *Fehler*")];
    case "fourmoves":
      return [tr(l, "Matt in *4 Zügen*"), tr(l, "Fällst du *darauf* rein?"), tr(l, "Das schnellste *Matt*")];
    case "search":
      return [tr(l, "warum verliere ich immer"), tr(l, "meine fehler finden"), tr(l, "partie analysieren gratis")];
    case "split":
      return [tr(l, "Bisher *gegen* hier"), tr(l, "So *sollte* Analyse sein"), tr(l, "Der *Unterschied*")];
    case "ticker":
      return [tr(l, "Schachanalyse"), tr(l, "Dein Review"), tr(l, "Alle deine Partien")];
    case "report":
      return [tr(l, "So sieht dein *Bericht* aus"), tr(l, "Deine Partien in *Zahlen*"), tr(l, "Wie *genau* spielst du?")];
    case "league":
      return [tr(l, "Wo stehst du in der *Liga*?"), tr(l, "Dein Platz in der *Tabelle*"), tr(l, "Klettere auf *Platz 1*")];
    case "nolimit":
      return [tr(l, "Schachanalyse ohne *Limit*"), tr(l, "Dein Review. *Gratis.*"), tr(l, "Analyse ohne *Anmeldung*")];
  }
}

/** The default hook line of a template. */
export const promoHook = (id: PromoId, l: Lang): string => promoHooks(id, l)[0];

const LEGAL = "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4";

/** Looks a series rotates through so the videos do not all look the same. */
export interface PromoLook {
  theme?: ThemeId;
  musicStyle?: StyleId | "auto";
  /** How the scenes are joined (default "smooth"). */
  feel?: PromoFeel;
  /** A transition chosen by hand for a scene (by its number in the finished video, 0 = first scene); beats the feel. */
  transitions?: Record<number, Transition>;
}

/**
 * How the seams of a promo look. "hard": plain cuts (only a white flash on a mate), the pace of a trailer. "smooth": clean pushes,
 * scale-throughs and wipes, no tearing (default; the tearing "glitch" seams looked like errors on a phone). "punch": the seams as
 * the template authors them, with glitch tears on blunders.
 */
export type PromoFeel = "hard" | "smooth" | "punch";
export const PROMO_FEELS: PromoFeel[] = ["smooth", "hard", "punch"];

/** The transition a seam gets under a feel. */
export function feelTransition(kind: Transition | undefined, feel: PromoFeel): Transition {
  const k = kind ?? "cut";
  if (feel === "punch") return k;
  if (feel === "hard") return k === "flash" ? "flash" : "cut";
  return k === "glitch" || k === "blur" || k === "dip" ? "zoom" : k;
}

function base(name: string, scenes: Scene[], l: Lang, startFen = START_FEN, look: PromoLook = {}): StudioProject {
  return {
    id: newId("p"),
    name,
    startFen,
    scenes,
    style: styleFromTheme(look.theme ?? "nova", { view: "3d", captionStyle: "punch", titleFont: "sans" }),
    video: {
      ...DEFAULT_VIDEO,
      format: "9:16",
      platform: "tiktok",
      brandless: false,
      brand: true,
      lucena: false,
      introFly: false,
      subtitles: "scenes",
      music: "generated",
      musicStyle: look.musicStyle ?? "auto",
      musicIntensity: 0.75,
      musicVolume: 0.45,
      progress: false,
    },
    lang: l,
    updatedAt: Date.now(),
  };
}

/** The end card: the reason in one line, the address big. */
const end = (l: Lang, title: string) =>
  scene({ card: "outro", title, text: tr(l, "Kostenlos auf *{site}*", { site: BRAND_DOMAIN }), duration: 3.2, camera: "corner", mood: "wow", transition: "flood" });

function scenesOf(id: PromoId, l: Lang, hook: string): { scenes: Scene[]; startFen?: string } {
  switch (id) {
    case "guess": {
      // Poll arrows come from the legal moves among the answers. The wrong ones are quiet jokes, never a sales line.
      const fen = "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1";
      return {
        startFen: fen,
        scenes: [
          scene({ card: "stat", title: hook, text: tr(l, "Weiß zieht."), duration: 1.6, mood: "think" }),
          scene({ card: "poll", title: tr(l, "Welcher Zug gewinnt?"), text: tr(l, "Tipp in den Kommentaren."), options: ["A) g3", "B) Rd8#", "C) Rd7"], countdown: 3, duration: 4.2, camera: "top", mood: "think", transition: "whip" }),
          scene({ moves: "1. Rd8#", title: tr(l, "B. Natürlich."), text: tr(l, "Der König sitzt hinter *seinen eigenen Bauern*."), duration: 2.4, badge: "brilliant", effects: ["mate"], arrows: [{ from: "d1", to: "d8", tone: "good" }], transition: "flash" }),
          scene({ title: tr(l, "Und in deinen eigenen Partien?"), text: tr(l, "Dort versteckt sich *mehr* davon. Die Seite zeigt sie dir."), duration: 2.4, transition: "zoom" }),
          end(l, tr(l, "Neugierig auf deine Partien?")),
        ],
      };
    }
    case "story":
      return {
        scenes: [
          // A tiny story told as a chat: a claim, a dare, the answer. The league card is the punchline.
          scene({ card: "chat", title: hook, options: [tr(l, "> Ich spiele besser als du."), tr(l, "Beweis es."), tr(l, "> Gerne. Mit echten Partien.")], duration: 3.4, mood: "think" }),
          scene({ card: "table", title: tr(l, "Das Ergebnis: *Liga*"), options: [tr(l, "Alex | 1640"), tr(l, "Sam | 1585"), tr(l, "> Du | 1560"), tr(l, "Kim | 1475")], duration: 3.4, transition: "slide", mood: "wow" }),
          scene({ title: tr(l, "Ihr bekommt eure eigene Liga"), text: tr(l, "Aus euren echten Partien, *fair verglichen*."), duration: 2.2, transition: "zoom" }),
          end(l, tr(l, "Wer gewinnt bei euch?")),
        ],
      };
    case "twin":
      return {
        scenes: [
          scene({ card: "stat", title: hook, text: tr(l, "Dein Stil verrät es."), duration: 1.8, effects: ["flash"], mood: "think" }),
          scene({ card: "table", title: tr(l, "Dein *Stil-Zwilling*"), options: [tr(l, "Tal | 91%"), tr(l, "Petrosian | 84%"), tr(l, "Capablanca | 77%"), tr(l, "Karpov | 71%")], duration: 3.2, transition: "slide", mood: "wow" }),
          scene({ moves: "1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3", title: tr(l, "So spielt eine Legende"), text: tr(l, "Morphys *Opernpartie*."), duration: 3, squeeze: true, badge: "brilliant", transition: "whip" }),
          scene({ title: tr(l, "Und wie spielst du?"), text: tr(l, "Dein Bericht zeigt, wem du *ähnelst*."), duration: 2.2, transition: "zoom" }),
          end(l, tr(l, "Wer ist dein Zwilling?")),
        ],
      };
    case "funfact":
      return {
        scenes: [
          scene({ card: "stat", title: hook, text: tr(l, "Wirklich. Schau zu."), duration: 1.7, effects: ["flash"], mood: "think" }),
          scene({ moves: "1. f3 e5 2. g4 Qh4#", title: tr(l, "Das Narrenmatt"), text: tr(l, "Der weiße König hat *nie* gezogen."), duration: 3.4, squeeze: true, effects: ["mate", "shake"], badge: "blunder", transition: "whip" }),
          scene({ title: tr(l, "Deine Partien sind spannender"), text: tr(l, "Finde die *seltsamsten* Momente darin. Gratis."), duration: 2.4, transition: "zoom" }),
          end(l, tr(l, "Was steckt in deinen Partien?")),
        ],
      };
    case "locked":
      return {
        scenes: [
          // Off the board first: the pain is struck out and the answer slams in. The blunder on the board comes second, as the proof.
          scene({ card: "strike", title: hook, text: tr(l, "Jede Partie, *gratis*."), duration: 2.2, effects: ["flash"], mood: "sad" }),
          scene({ fen: LEGAL, moves: "4. Qxf7#", title: tr(l, "Jede Partie. Jeder Zug."), text: tr(l, "Analysiert in deinem Browser, *ohne Limit*."), duration: 2.4, badge: "blunder", effects: ["glitch"], transition: "whip", arrows: [{ from: "h5", to: "f7", tone: "bad" }], marks: [{ square: "f7", tone: "bad" }] }),
          scene({ fen: "r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3", moves: "3... g6", title: tr(l, "Der rettende Zug"), text: tr(l, "Mit Pfeil und Erklärung, *für jeden Fehler*."), duration: 2.4, badge: "best", arrows: [{ from: "g6", to: "h5", tone: "good" }], transition: "flash" }),
          scene({ title: tr(l, "Holt deine Partien mit einem Klick"), text: tr(l, "Von chess.com und Lichess, kostenlos."), duration: 2.2, transition: "slide" }),
          end(l, tr(l, "Neugierig auf deine Partien?")),
        ],
      };
    case "whylost": {
      // Legal's mate: the queen is taken, and it does not matter.
      return {
        scenes: [
          // The curve drifts ahead and falls off a cliff: the viewer waits for the drop.
          scene({ card: "graph", title: hook, label: tr(l, "Der Patzer"), duration: 2.4, effects: ["glitch"], mood: "sad" }),
          scene({ moves: "1. e4 e5 2. Nf3 d6 3. Bc4 Bg4 4. Nc3 g6", title: tr(l, "Das war die Stellung"), duration: 1.6, squeeze: true, transition: "whip" }),
          scene({ moves: "5. Nxe5", title: tr(l, "Du denkst: gratis Dame"), duration: 1.8, badge: "brilliant", arrows: [{ from: "g4", to: "d1", tone: "idea" }] }),
          scene({ moves: "5... Bxd1", title: tr(l, "Der Fehler"), duration: 1.6, badge: "blunder", effects: ["hitstop"], stamp: tr(l, "FEHLER") }),
          scene({ moves: "6. Bxf7+ Ke7 7. Nd5#", title: tr(l, "Matt in zwei"), duration: 2.6, effects: ["mate", "shake"], transition: "flash" }),
          scene({ title: tr(l, "Das bekommst du für jede Partie"), text: tr(l, "Der Zug, der verloren hat, und der bessere. *Kostenlos.*"), duration: 2, transition: "zoom" }),
          end(l, tr(l, "Finde deinen Fehler")),
        ],
      };
    }
    case "repeat": {
      const fork = "r3k2r/ppp2ppp/8/3N4/8/8/PPP2PPP/R3K2R w KQkq - 0 1";
      return {
        startFen: fork,
        scenes: [
          // A message thread: the question every player has asked, answered.
          scene({ card: "chat", title: hook, options: [tr(l, "> Warum verliere ich immer?"), tr(l, "Derselbe Fehler. Immer wieder."), tr(l, "> Zeig es mir.")], duration: 3.2, mood: "think" }),
          scene({ moves: "1. Nxc7+", title: tr(l, "Gabel übersehen"), duration: 1.8, badge: "brilliant", effects: ["spotlight"], arrows: [{ from: "c7", to: "e8", tone: "bad" }, { from: "c7", to: "a8", tone: "bad" }] }),
          scene({ title: tr(l, "Schon wieder"), text: tr(l, "Dieselbe Art Fehler wie letzte Woche."), duration: 1.8, transition: "glitch", arrows: [{ from: "c7", to: "a8", tone: "bad" }] }),
          scene({ title: tr(l, "Die Seite findet dein Muster"), text: tr(l, "Deine häufigsten Fehler, mit *Übungen* aus deinen eigenen Partien."), duration: 2.8, transition: "whip" }),
          end(l, tr(l, "Welcher Fehler ist deiner?")),
        ],
      };
    }
    case "reasons":
      return {
        scenes: [
          // The three reasons tick off on a checklist first; each one then gets one quick board moment as the proof.
          scene({ card: "list", title: hook, options: [tr(l, "Jede Partie, ohne Limit"), tr(l, "Läuft in deinem Browser"), tr(l, "Training aus deinen Fehlern")], duration: 3, mood: "wow" }),
          scene({ moves: "1. e4 e5 2. Nf3 Nc6", label: "1", title: tr(l, "Ohne Limit"), text: tr(l, "Jede Partie, jeder Zug, *kostenlos*."), duration: 1.9, squeeze: true, transition: "whip" }),
          scene({ moves: "3. Bc4 Nf6 4. Ng5", label: "2", title: tr(l, "Läuft im Browser"), text: tr(l, "Die Engine rechnet *auf deinem Gerät*."), duration: 1.9, squeeze: true, transition: "slide", arrows: [{ from: "g5", to: "f7", tone: "bad" }] }),
          scene({ moves: "4... d5 5. exd5 Nxd5", label: "3", title: tr(l, "Training aus deinen Fehlern"), text: tr(l, "Übungen aus *deinen* Partien, nicht aus irgendwelchen."), duration: 2.2, squeeze: true, transition: "zoom", badge: "mistake" }),
          end(l, tr(l, "Probier es mit deinen Partien")),
        ],
      };
    case "challenge": {
      const fen = "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1";
      return {
        startFen: fen,
        scenes: [
          // The challenge is the first frame; the board with its countdown follows at once.
          scene({ card: "stat", title: hook, text: tr(l, "Weiß zieht."), duration: 1.5, mood: "think" }),
          scene({ card: "question", title: tr(l, "Dein Zug?"), text: tr(l, "Schreib ihn in die Kommentare."), duration: 4, countdown: 3, mood: "think", transition: "whip" }),
          scene({ moves: "1. Rd8#", title: tr(l, "Grundreihenmatt"), text: tr(l, "Der König ist von den *eigenen Bauern* eingesperrt."), duration: 2.4, badge: "brilliant", effects: ["mate"], arrows: [{ from: "d1", to: "d8", tone: "good" }], transition: "flash" }),
          scene({ title: tr(l, "In deinen Partien stecken mehr davon"), text: tr(l, "Die Seite findet sie und macht *Rätsel* daraus."), duration: 2.6, transition: "whip" }),
          end(l, tr(l, "Finde die Rätsel in deinen Partien")),
        ],
      };
    }
    case "report":
      return {
        scenes: [
          // The figure counts up in a ring, then the mistakes show as bars: the report as the viewer would see it for their own games.
          scene({ card: "ring", title: hook, label: tr(l, "74%"), text: tr(l, "Deine *Genauigkeit*, jede Partie."), options: [tr(l, "+6 diesen Monat")], duration: 3, effects: ["flash"], mood: "wow" }),
          scene({ card: "bars", title: tr(l, "Deine häufigsten *Fehler*"), options: [tr(l, "!Gabeln übersehen | 38%"), tr(l, "Figuren einstellen | 27%"), tr(l, "Zu spät rochiert | 19%"), tr(l, "Endspiel-Patzer | 11%")], duration: 3.4, transition: "slide", mood: "think" }),
          scene({ fen: LEGAL, moves: "4. Qxf7#", title: tr(l, "Jeder Fehler, erklärt"), duration: 2.2, badge: "blunder", effects: ["mate", "shake"], transition: "flash", arrows: [{ from: "h5", to: "f7", tone: "bad" }] }),
          end(l, tr(l, "Dein Bericht, kostenlos")),
        ],
      };
    case "league":
      return {
        scenes: [
          scene({ card: "table", title: hook, options: [tr(l, "Alex | 1640"), tr(l, "Sam | 1585"), tr(l, "Robin | 1530"), tr(l, "> Du | 1510"), tr(l, "Kim | 1475")], duration: 3.4, mood: "wow" }),
          scene({ moves: "1. d4 d5 2. c4 e6 3. Nc3 Nf6", title: tr(l, "Alle Partien deiner Freunde"), text: tr(l, "Genauigkeit, Fehler, Stil. *Fair verglichen.*"), duration: 2.4, squeeze: true, transition: "slide" }),
          end(l, tr(l, "Wer gewinnt eure Liga?")),
        ],
      };
    case "nolimit":
      return {
        scenes: [
          // Four claims, four hard cuts, no board: the pace of a trailer. The mate is the proof.
          scene({ card: "stat", title: hook, text: tr(l, "Wirklich."), duration: 1.6, effects: ["flash"] }),
          scene({ card: "stat", title: tr(l, "*Jede* Partie"), text: tr(l, "Jeder Zug. Jedes Mal."), duration: 1.3, transition: "whip" }),
          scene({ card: "stat", title: tr(l, "*Gratis*"), text: tr(l, "Ohne Anmeldung starten."), duration: 1.3, transition: "flash" }),
          scene({ card: "stat", title: tr(l, "Im *Browser*"), text: tr(l, "Die Engine läuft auf deinem Gerät."), duration: 1.4, transition: "whip" }),
          scene({ fen: LEGAL, moves: "4. Qxf7#", title: tr(l, "Dann siehst du jeden Fehler"), duration: 2.4, effects: ["mate", "shake"], badge: "blunder", transition: "flash" }),
          end(l, tr(l, "Neugierig auf deine Partien?")),
        ],
      };
    case "rating":
      return {
        startFen: "r3k2r/ppp2ppp/8/3N4/8/8/PPP2PPP/R3K2R w KQkq - 0 1",
        scenes: [
          scene({ card: "stat", title: hook, text: tr(l, "Es sind die *gleichen Fehler*."), duration: 2, effects: ["flash"], mood: "think" }),
          scene({ card: "bars", title: tr(l, "Dein Muster *wiederholt* sich"), options: [tr(l, "!Gabeln übersehen | 38%"), tr(l, "Figuren einstellen | 27%"), tr(l, "Zu spät rochiert | 19%")], duration: 2.8, transition: "whip" }),
          scene({ card: "list", title: tr(l, "Der Ausweg"), options: [tr(l, "Fehler finden"), tr(l, "Muster erkennen"), tr(l, "Genau das üben")], duration: 2.8, transition: "slide" }),
          scene({ moves: "1. Nxc7+", title: tr(l, "Gabel übersehen"), duration: 1.8, badge: "brilliant", effects: ["spotlight"], arrows: [{ from: "c7", to: "e8", tone: "bad" }, { from: "c7", to: "a8", tone: "bad" }], transition: "zoom" }),
          end(l, tr(l, "Finde deine Muster")),
        ],
      };
    case "blunders":
      return {
        scenes: [
          scene({ card: "graph", title: hook, label: tr(l, "Der Patzer"), duration: 2.4, effects: ["glitch"], mood: "sad" }),
          scene({ fen: LEGAL, moves: "4. Qxf7#", title: tr(l, "Patzer eins"), duration: 1.8, badge: "blunder", effects: ["glitch"], transition: "whip", arrows: [{ from: "h5", to: "f7", tone: "bad" }] }),
          scene({ fen: "rnbqkb1r/pppp1ppp/5n2/4p3/2B1P3/5Q2/PPPP1PPP/RNB1K1NR b KQkq - 0 3", moves: "3... Nxe4", title: tr(l, "Patzer zwei"), duration: 1.8, badge: "blunder", effects: ["hitstop"], transition: "glitch", arrows: [{ from: "f3", to: "f7", tone: "bad" }] }),
          scene({ title: tr(l, "Und deine?"), text: tr(l, "Jeder Patzer aus *deinen* Partien, erklärt."), duration: 2.4, transition: "flash" }),
          end(l, tr(l, "Welche Patzer sind deine?")),
        ],
      };
    case "coach":
      return {
        scenes: [
          scene({ card: "chat", title: hook, options: [tr(l, "> Warum habe ich verloren?"), tr(l, "Du hast die Gabel übersehen."), tr(l, "> Zeig sie mir.")], duration: 3.2, mood: "think" }),
          scene({ fen: "r3k2r/ppp2ppp/8/3N4/8/8/PPP2PPP/R3K2R w KQkq - 0 1", moves: "1. Nxc7+", title: tr(l, "Die Gabel"), duration: 1.9, badge: "brilliant", effects: ["spotlight"], arrows: [{ from: "c7", to: "e8", tone: "bad" }, { from: "c7", to: "a8", tone: "bad" }], transition: "whip" }),
          scene({ title: tr(l, "Für jede deiner Partien"), text: tr(l, "Dein Trainer *im Browser*."), duration: 2.2, transition: "zoom" }),
          end(l, tr(l, "Was würde er dir sagen?")),
        ],
      };
    case "import":
      return {
        scenes: [
          scene({ card: "list", title: hook, options: [tr(l, "Deinen Namen eingeben"), tr(l, "Partien holen"), tr(l, "Fehler sehen")], duration: 3, mood: "wow" }),
          scene({ fen: LEGAL, moves: "4. Qxf7#", title: tr(l, "Von chess.com und Lichess"), text: tr(l, "Jeder Fehler *erklärt*."), duration: 2.4, badge: "blunder", effects: ["glitch"], transition: "whip", arrows: [{ from: "h5", to: "f7", tone: "bad" }] }),
          end(l, tr(l, "Wie sieht dein Bericht aus?")),
        ],
      };
    case "fourmoves":
      return {
        scenes: [
          scene({ card: "stat", title: hook, text: tr(l, "Siehst du, *wie*?"), duration: 1.6, effects: ["flash"], mood: "think" }),
          scene({ moves: "1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7#", title: tr(l, "Das Schäfermatt"), duration: 4, squeeze: true, effects: ["mate", "shake"], transition: "whip" }),
          scene({ title: tr(l, "Siehst du das in deinen Partien?"), text: tr(l, "Die Seite *findet* es für dich."), duration: 2.4, transition: "flash" }),
          end(l, tr(l, "Was steckt in deinen Partien?")),
        ],
      };
    case "search":
      return {
        startFen: "r3k2r/ppp2ppp/8/3N4/8/8/PPP2PPP/R3K2R w KQkq - 0 1",
        scenes: [
          scene({ card: "search", title: hook, options: [tr(l, "meine fehler finden"), tr(l, "partie analysieren gratis")], text: tr(l, "Die Antwort steckt in *deinen Partien*."), duration: 3.4, mood: "think" }),
          scene({ moves: "1. Nxc7+", title: tr(l, "Gabel übersehen"), duration: 1.8, badge: "brilliant", effects: ["spotlight"], arrows: [{ from: "c7", to: "e8", tone: "bad" }, { from: "c7", to: "a8", tone: "bad" }], transition: "whip" }),
          end(l, tr(l, "Finde deine Fehler")),
        ],
      };
    case "split":
      return {
        scenes: [
          scene({ card: "split", title: hook, label: tr(l, "Bisher|Hier"), options: [tr(l, "Review-Limit | Kein Limit"), tr(l, "Bezahlt | Gratis"), tr(l, "Installieren | Im Browser")], duration: 3.2, mood: "think" }),
          scene({ fen: LEGAL, moves: "4. Qxf7#", title: tr(l, "Dann siehst du jeden Fehler"), duration: 2.4, badge: "blunder", effects: ["mate", "shake"], transition: "flash" }),
          end(l, tr(l, "Neugierig auf deine Partien?")),
        ],
      };
    case "ticker":
      return {
        scenes: [
          scene({ card: "ticker", title: hook, options: [tr(l, "Gratis"), tr(l, "Ohne Limit"), tr(l, "Ohne Anmeldung"), tr(l, "Im Browser")], duration: 2.6, effects: ["flash"] }),
          scene({ fen: LEGAL, moves: "4. Qxf7#", title: tr(l, "Dann siehst du jeden Fehler"), duration: 2.4, badge: "blunder", effects: ["mate", "shake"], transition: "flash" }),
          end(l, tr(l, "Neugierig auf deine Partien?")),
        ],
      };
    case "friends":
      return {
        scenes: [
          // "You vs your friends" opens as a duel card; any other hook is a big claim.
          scene({ card: /\b(vs|versus|gegen)\b/i.test(hook) ? "versus" : "stat", title: hook, text: tr(l, "Nicht nach Wertung. Nach *echten Partien*."), duration: 2.4, mood: "think", effects: ["flash"] }),
          scene({ moves: "1. d4 d5 2. c4 e6 3. Nc3 Nf6", title: tr(l, "Alle Partien deiner Freunde"), text: tr(l, "Genauigkeit, Fehler, Stil. *Fair verglichen.*"), duration: 2.4, squeeze: true, transition: "slide" }),
          scene({ moves: "4. Bg5 Be7 5. e3 O-O", title: tr(l, "Eine eigene Liga"), text: tr(l, "Mit Tabelle, Duellen und Rekorden."), duration: 2.4, squeeze: true, transition: "whip", badge: "best" }),
          end(l, tr(l, "Wer gewinnt eure Liga?")),
        ],
      };
  }
}

/** The post text under a promo: the hook as a sentence, the address, a question and a few hashtags. */
export function promoPost(id: PromoId, l: Lang, hook = promoHook(id, l)): string {
  const line = hook.replace(/[*~]/g, "").trim();
  return [line, tr(l, "Kostenlose Analysen ohne Limit: {site}", { site: BRAND_DOMAIN }), tr(l, "Welchen Fehler machst du am häufigsten?"), "#chess #chesstok #chesstips #chessimprovement"].join("\n\n");
}

/**
 * A promotion video from a template, in the video language. The site call has its own beat before the end card; the end
 * card shows the address once more.
 */
export function promoProject(id: PromoId, l: Lang, hookLine = "", look: PromoLook = {}): StudioProject {
  const hook = hookLine.trim() || promoHook(id, l);
  const { scenes, startFen } = scenesOf(id, l, hook);
  // The address gets its own beat before the end card: the board holds, and the browser bar types the address high in the
  // picture, where the title would be (the last subtitle may still be running out below).
  const siteBeat = scene({ duration: 2.9, camera: "corner", transition: "zoom" });
  const all = [...scenes.slice(0, -1), siteBeat, scenes[scenes.length - 1]];
  const label = PROMOS.find((p) => p.id === id)?.label() ?? id;
  const feel = look.feel ?? "smooth";
  const joined = all.map((s, i) => (i === 0 ? s : withTransition(s, look.transitions?.[i] ?? feelTransition(s.transition, feel))));
  const project = base(`${t("Werbung")}: ${label}`, joined, l, startFen ?? START_FEN, look);
  const tl = compile(project);
  const at = tl.scenes[joined.length - 2];
  const engage: Engage[] = at ? [newEngage("site", at.start + 0.1, { dur: Math.max(2, at.dur - 0.25), text: tr(l, "Kostenlos, ohne Anmeldung"), options: ["high"] })] : [];
  return { ...project, engage, post: promoPost(id, l, hook) };
}

/** Every move of a template must be legal where it stands (checked by the tests through this). */
export function promoMovesLegal(id: PromoId): boolean {
  const p = promoProject(id, "en");
  let fen = p.startFen;
  for (const s of p.scenes) {
    if (s.fen) fen = s.fen;
    if (!s.moves) continue;
    const r = parseMoves(fen, s.moves);
    if (r.error) return false;
    fen = r.fen;
  }
  return true;
}
