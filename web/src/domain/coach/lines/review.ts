// The summary after a game: how it went, the key moments and the homework.
import type { Pool } from "../pair";

/** Verdict on the whole game by accuracy band. */
export const BAND: Record<string, Pool> = {
  superb: [
    ["Eine herausragende Partie: kaum ein Fehler, viele starke Entscheidungen.", "An outstanding game: hardly a mistake, many strong decisions."],
    ["So spielt man, wenn man konzentriert und klar denkt. Das war Spitzenklasse.", "This is how you play when you think clearly and with focus. That was top class."],
    ["Fast perfekt. Du hast mir kaum eine Chance gelassen.", "Almost perfect. You left me hardly a chance."],
  ],
  strong: [
    ["Eine starke Partie mit wenigen Schwächen. Daran lässt sich aufbauen.", "A strong game with few weaknesses. You can build on that."],
    ["Du hast die meisten Stellungen richtig eingeschätzt. Gut gemacht.", "You assessed most positions correctly. Well done."],
    ["Solide und konzentriert. Ein, zwei Momente hätten präziser sein können.", "Solid and focused. One or two moments could have been more precise."],
  ],
  fair: [
    ["Eine ordentliche Partie mit guten und weniger guten Momenten. Genau dort liegt dein Potenzial.", "A decent game with good and less good moments. That is exactly where your potential lies."],
    ["Es gab gute Ideen, aber ein paar Ungenauigkeiten haben Punkte gekostet.", "There were good ideas, but a few inaccuracies cost points."],
    ["Ein gemischtes Bild: starke Züge neben unnötigen Fehlern.", "A mixed picture: strong moves next to unnecessary errors."],
  ],
  rough: [
    ["Diese Partie war holprig, aber genau solche Partien bringen am meisten Lernstoff.", "This game was bumpy, but games like this give the most to learn from."],
    ["Mehrere Fehler haben die Stellung kippen lassen. Die gute Nachricht: Sie sind gut zu beheben.", "Several mistakes tipped the position. The good news: they are easy to fix."],
    ["Heute lief es nicht rund. Schauen wir uns die entscheidenden Momente an.", "Things did not run smoothly today. Let us look at the decisive moments."],
  ],
};

export const BEST_MOMENT: Pool = [
  ["Dein bester Moment: {san} in Zug {n}.", "Your best moment: {san} on move {n}."],
  ["Das Highlight der Partie war {san} in Zug {n}.", "The highlight of the game was {san} on move {n}."],
  ["Besonders stark war {san} in Zug {n}.", "Especially strong was {san} on move {n}."],
];

export const WORST_MOMENT: Pool = [
  ["Der Wendepunkt war {san} in Zug {n}.", "The turning point was {san} on move {n}."],
  ["Der teuerste Zug war {san} in Zug {n}.", "The most expensive move was {san} on move {n}."],
  ["Hier hat sich die Partie gedreht: {san} in Zug {n}.", "This is where the game turned: {san} on move {n}."],
];

/** Lead-in for the theme that cost the most points. */
export const WEAK_THEME: Pool = [
  ["Dein größtes Thema in dieser Partie: {theme}.", "Your biggest theme in this game: {theme}."],
  ["Die meisten Punkte hast du bei {theme} liegen gelassen.", "You left most points on the table with {theme}."],
  ["Wenn du an einer Sache arbeitest, dann an dieser: {theme}.", "If you work on one thing, work on this: {theme}."],
];

export const CLEAN: Pool = [
  ["Keine wiederkehrenden Fehlermuster: Das ist ein gutes Zeichen.", "No recurring error pattern: that is a good sign."],
  ["Deine Fehler streuen breit, kein einzelnes Muster sticht heraus.", "Your mistakes are spread out, no single pattern stands out."],
];

export const HOMEWORK_LEAD: Pool = [
  ["Hausaufgabe bis zur nächsten Partie:", "Homework until the next game:"],
  ["Nimm dir für die nächste Partie vor:", "For the next game, resolve to:"],
  ["Mein Rat für das nächste Mal:", "My advice for next time:"],
];

/** Names of the tip themes as the player reads them. */
export const THEME_NAME: Record<string, readonly [string, string]> = {
  hanging: ["ungedeckte Figuren", "hanging pieces"],
  fork: ["Gabeln", "forks"],
  pin: ["Fesselungen", "pins"],
  skewer: ["Spieße", "skewers"],
  discovered: ["Abzugsangriffe", "discovered attacks"],
  backrank: ["die Grundreihe", "the back rank"],
  mate: ["Mattdrohungen", "mating threats"],
  development: ["Entwicklung", "development"],
  center: ["das Zentrum", "the centre"],
  kingsafety: ["Königssicherheit", "king safety"],
  trade: ["Tauschentscheidungen", "trading decisions"],
  material: ["Materialverlust", "material loss"],
  endgame: ["das Endspiel", "the endgame"],
  passedpawn: ["Freibauern", "passed pawns"],
  positional: ["Stellungsspiel", "positional play"],
  tactics: ["Taktik", "tactics"],
  converting: ["Gewinnstellungen verwerten", "converting winning positions"],
  defending: ["Verteidigung", "defence"],
  mind: ["Ruhe nach Fehlern", "staying calm after mistakes"],
  time: ["Zeiteinteilung", "time management"],
  queen: ["den Einsatz der Dame", "using the queen"],
  pawns: ["Bauernstruktur", "pawn structure"],
};
