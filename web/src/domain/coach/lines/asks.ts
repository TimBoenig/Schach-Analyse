// Lucena's answers to the questions the person can ask during the game.
import type { Pool } from "../pair";

export const NO_OPENING: Pool = [
  ["Hier kenne ich keine benannte Eröffnung. Du bist schon aus der Theorie, oder es ist eine seltene Stellung. Gelten die Grundsätze: Mitte, Entwicklung, Königssicherheit.", "I know no named opening here. You are already out of theory or it is a rare position. The principles apply: centre, development, king safety."],
  ["Das ist keine bekannte Eröffnungsstellung. Halte dich an die Grundsätze: Entwickle Figuren, besetze die Mitte und rochiere.", "This is not a known opening position. Stick to the principles: develop pieces, take the centre and castle."],
];

/** The opening has ended. {name} is the last known one. */
export const LEFT_OPENING: Pool = [
  ["Die Theorie ist zu Ende. Es war ein {name}.", "Theory is over. It was a {name}."],
  ["Wir sind aus dem Buch heraus, die Eröffnung war {name}.", "We are out of the book; the opening was the {name}."],
];

export const NEXT_MOVES: Pool = [
  ["Die Theorie spielt hier {moves}.", "Theory plays here {moves}."],
  ["Als Nächstes kennt das Buch {moves}.", "The book knows {moves} next."],
];

export const STANDING_PERCENT: Pool = [
  ["Meine Einschätzung: Deine Gewinnchance liegt bei etwa {pct} %.", "My estimate: your chance of winning is about {pct} %."],
  ["Nach meiner Rechnung hast du ungefähr {pct} % Gewinnchancen.", "By my count you have about {pct} % winning chances."],
];

export const MATERIAL: Record<string, Pool> = {
  ahead: [
    ["Materiell hast du {n} Bauerneinheiten mehr.", "In material you are {n} pawn units ahead."],
  ],
  behind: [
    ["Materiell liegst du {n} Bauerneinheiten zurück.", "In material you are {n} pawn units behind."],
  ],
  level: [
    ["Material ist ausgeglichen.", "Material is level."],
  ],
  /** Better or worse than the material says. */
  compensation: [
    ["Die Stellung steht besser, als das Material vermuten lässt: Aktivität und Lage zählen.", "The position is better than the material suggests: activity and placement count."],
  ],
  deficit: [
    ["Das Material täuscht: Positionell steht es schlechter, als die Figuren aussagen.", "The material is deceptive: positionally it is worse than the pieces say."],
  ],
};

/** Lucena plays a book move herself. */
export const OWN_BOOK: Pool = [
  ["{san} ist Theorie. Diese Züge sind über Jahrhunderte erprobt.", "{san} is theory. These moves have been tested for centuries."],
  ["Ein Buchzug: {san}. Ich folge der Eröffnungstheorie.", "A book move: {san}. I follow opening theory."],
  ["Mit {san} bleibe ich in der Theorie.", "With {san} I stay in theory."],
  ["{san}, wie es im Buch steht.", "{san}, as the book has it."],
];
