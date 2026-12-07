// Promotion videos for the site itself: short, fast clips (12 to 20 seconds, 9:16) that give a chess player one reason to try
// EndGameKing and end on the address. Each template is one proven short-video shape:
//   - "locked":    the pain first (a game review that stops after one game), then the answer: every move, every game, free.
//   - "whylost":   POV of a lost game: the move that lost it, the mate, then "this is what you get for every game".
//   - "repeat":    you do not lose to openings, you lose to the same mistake again; the site finds it.
//   - "reasons":   three reasons in three cuts, each on its own board moment.
//   - "challenge": a puzzle with a countdown (comments), the answer, then "your own games hide more of these".
//   - "friends":   the friends league: who is the best in your group, settled with real games.
// Only true claims (what the app really does: free unlimited analysis in the browser, chess.com and Lichess import, error
// patterns, training from own mistakes, a league with friends, no account needed to start). No other site's name in the picture, no imitation of anyone's
// screens, no invented numbers. No emojis, no pinned headline, English by default (Tim's rules). Pure: tested headless.
import { BRAND_DOMAIN } from "../../brand";
import { t, tr } from "../../i18n";
import { newEngage } from "./engage";
import { DEFAULT_VIDEO, newId, parseMoves, scene, START_FEN, styleFromTheme, type Engage, type Scene, type StudioProject } from "./model";
import { compile } from "./timeline";

type Lang = "de" | "en";

export type PromoId = "locked" | "whylost" | "repeat" | "reasons" | "challenge" | "friends";
export const PROMO_IDS: PromoId[] = ["locked", "whylost", "repeat", "reasons", "challenge", "friends"];

export interface PromoTemplate {
  id: PromoId;
  label: () => string;
  /** What the video says, in one line, for the picker. */
  idea: () => string;
}

export const PROMOS: PromoTemplate[] = [
  { id: "locked", label: () => t("Analyse gesperrt?"), idea: () => t("Der Schmerz zuerst: die Analyse ist nach einer Partie zu. Dann die Lösung: jede Partie, jeder Zug, kostenlos.") },
  { id: "whylost", label: () => t("POV: warum du verloren hast"), idea: () => t("Eine echte Falle in drei Schnitten, der eine Zug, der alles verliert, dann: das bekommst du für jede deiner Partien.") },
  { id: "repeat", label: () => t("Immer derselbe Fehler"), idea: () => t("Du verlierst nicht wegen Eröffnungen, sondern wegen desselben Fehlers. Die Seite findet dein Muster.") },
  { id: "reasons", label: () => t("3 Gründe"), idea: () => t("Drei harte Schnitte: ohne Limit, läuft im Browser, Training aus deinen eigenen Fehlern.") },
  { id: "challenge", label: () => t("Findest du den Fehler?"), idea: () => t("Rätsel mit Countdown für die Kommentare, Auflösung, dann: in deinen Partien stecken mehr davon.") },
  { id: "friends", label: () => t("Wer ist der Beste?"), idea: () => t("Die Freundes-Liga: wer in deiner Gruppe wirklich am besten spielt, aus echten Partien.") },
];

/** The hook line of each template (the creator may write their own). */
export function promoHook(id: PromoId, l: Lang): string {
  switch (id) {
    case "locked":
      return tr(l, "Analyse nach einer Partie *gesperrt*?");
    case "whylost":
      return tr(l, "POV: du weißt endlich, *warum*");
    case "repeat":
      return tr(l, "Du verlierst nicht wegen der *Eröffnung*");
    case "reasons":
      return tr(l, "3 Gründe, *hier* zu analysieren");
    case "challenge":
      return tr(l, "Finde den Zug in *3 Sekunden*");
    case "friends":
      return tr(l, "Wer ist der *Beste* in deiner Gruppe?");
  }
}

const LEGAL = "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4";

function base(name: string, scenes: Scene[], l: Lang, startFen = START_FEN): StudioProject {
  return {
    id: newId("p"),
    name,
    startFen,
    scenes,
    style: styleFromTheme("nova", { view: "3d", captionStyle: "punch", titleFont: "sans" }),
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
      musicStyle: "auto",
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
    case "locked":
      return {
        scenes: [
          // The pain: a blunder on the board, the review that would explain it is not there.
          scene({ fen: LEGAL, moves: "4. Qxf7#", title: hook, text: tr(l, "Und du weißt immer noch nicht, was schiefging."), duration: 2.4, badge: "blunder", effects: ["glitch"], mood: "sad" }),
          scene({ title: tr(l, "Jede Partie. Jeder Zug."), text: tr(l, "Analysiert in deinem Browser, *ohne Limit*."), duration: 2.2, transition: "whip", arrows: [{ from: "h5", to: "f7", tone: "bad" }], marks: [{ square: "f7", tone: "bad" }] }),
          scene({ fen: "r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3", moves: "3... g6", title: tr(l, "Der rettende Zug"), text: tr(l, "Mit Pfeil und Erklärung, *für jeden Fehler*."), duration: 2.4, badge: "best", arrows: [{ from: "g6", to: "h5", tone: "good" }], transition: "flash" }),
          scene({ title: tr(l, "Holt deine Partien mit einem Klick"), text: tr(l, "Von chess.com und Lichess, kostenlos."), duration: 2.2, transition: "slide" }),
          end(l, tr(l, "Analysier deine Partien kostenlos")),
        ],
      };
    case "whylost": {
      // Legal's mate: the queen is taken, and it does not matter.
      return {
        scenes: [
          scene({ moves: "1. e4 e5 2. Nf3 d6 3. Bc4 Bg4 4. Nc3 g6", title: hook, duration: 2.2, squeeze: true }),
          scene({ moves: "5. Nxe5", title: tr(l, "Du denkst: gratis Dame"), duration: 1.8, badge: "brilliant", arrows: [{ from: "g4", to: "d1", tone: "idea" }] }),
          scene({ moves: "5... Bxd1", title: tr(l, "Der Fehler"), duration: 1.6, badge: "blunder", effects: ["hitstop"], stamp: tr(l, "FEHLER") }),
          scene({ moves: "6. Bxf7+ Ke7 7. Nd5#", title: tr(l, "Matt in zwei"), duration: 2.6, effects: ["mate", "shake"], transition: "flash" }),
          scene({ title: tr(l, "Das bekommst du für jede Partie"), text: tr(l, "Der Zug, der verloren hat, und der bessere. *Kostenlos.*"), duration: 2.6, transition: "zoom" }),
          end(l, tr(l, "Finde deinen Fehler")),
        ],
      };
    }
    case "repeat": {
      const fork = "r3k2r/ppp2ppp/8/3N4/8/8/PPP2PPP/R3K2R w KQkq - 0 1";
      return {
        startFen: fork,
        scenes: [
          scene({ title: hook, text: tr(l, "Sondern wegen *desselben Fehlers*, immer wieder."), duration: 2.4, marks: [{ square: "e8", tone: "bad" }, { square: "a8", tone: "bad" }] }),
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
          scene({ card: "intro", title: hook, duration: 2, mood: "wow" }),
          scene({ moves: "1. e4 e5 2. Nf3 Nc6", label: "1", title: tr(l, "Ohne Limit"), text: tr(l, "Jede Partie, jeder Zug, *kostenlos*."), duration: 2.2, squeeze: true, transition: "whip" }),
          scene({ moves: "3. Bc4 Nf6 4. Ng5", label: "2", title: tr(l, "Läuft im Browser"), text: tr(l, "Die Engine rechnet *auf deinem Gerät*."), duration: 2.2, squeeze: true, transition: "slide", arrows: [{ from: "g5", to: "f7", tone: "bad" }] }),
          scene({ moves: "4... d5 5. exd5 Nxd5", label: "3", title: tr(l, "Training aus deinen Fehlern"), text: tr(l, "Übungen aus *deinen* Partien, nicht aus irgendwelchen."), duration: 2.4, squeeze: true, transition: "zoom", badge: "mistake" }),
          end(l, tr(l, "Probier es mit deinen Partien")),
        ],
      };
    case "challenge": {
      const fen = "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1";
      return {
        startFen: fen,
        scenes: [
          scene({ card: "question", title: hook, text: tr(l, "Weiß zieht. Schreib deinen Zug in die Kommentare."), duration: 4.4, countdown: 3, mood: "think" }),
          scene({ moves: "1. Rd8#", title: tr(l, "Grundreihenmatt"), text: tr(l, "Der König ist von den *eigenen Bauern* eingesperrt."), duration: 2.4, badge: "brilliant", effects: ["mate"], arrows: [{ from: "d1", to: "d8", tone: "good" }], transition: "flash" }),
          scene({ title: tr(l, "In deinen Partien stecken mehr davon"), text: tr(l, "Die Seite findet sie und macht *Rätsel* daraus."), duration: 2.6, transition: "whip" }),
          end(l, tr(l, "Finde die Rätsel in deinen Partien")),
        ],
      };
    }
    case "friends":
      return {
        scenes: [
          scene({ title: hook, text: tr(l, "Nicht nach Wertung. Nach *echten Partien*."), duration: 2.4, mood: "think" }),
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
export function promoProject(id: PromoId, l: Lang, hookLine = ""): StudioProject {
  const hook = hookLine.trim() || promoHook(id, l);
  const { scenes, startFen } = scenesOf(id, l, hook);
  // The address gets its own beat before the end card: the board holds, and the browser bar types the address high in the
  // picture, where the title would be (the last subtitle may still be running out below).
  const siteBeat = scene({ duration: 2.9, camera: "corner", transition: "zoom" });
  const all = [...scenes.slice(0, -1), siteBeat, scenes[scenes.length - 1]];
  const label = PROMOS.find((p) => p.id === id)?.label() ?? id;
  const project = base(`${t("Werbung")}: ${label}`, all, l, startFen ?? START_FEN);
  const tl = compile(project);
  const at = tl.scenes[all.length - 2];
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
