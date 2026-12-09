// Lucena on theory: what the book plays instead of the move, whether leaving
// it hurt, and the opening paragraph of the game summary.
import type { Pool } from "../pair";

/** The player left the book with a move that cost nothing. {book} lists what theory plays, {san} the move. */
export const LEFT_FINE: Pool = [
  ["Hier endet die Theorie: Sie spielt {book}, du {san}. Das ist spielbar, ab jetzt entscheidet dein Verständnis.", "Theory ends here: it plays {book}, you played {san}. That is playable, from now on your understanding decides."],
  ["{san} verlässt die bekannten Wege (die Theorie kennt {book}), aber die Stellung bleibt gesund. Eine Neuerung muss kein Fehler sein.", "{san} leaves the known paths (theory knows {book}) but the position stays healthy. A novelty does not have to be a mistake."],
  ["Du weichst von der Theorie ab, die hier {book} spielt. Es kostet nichts, aber du bist ab jetzt auf dich gestellt.", "You deviate from theory, which plays {book} here. It costs nothing but from now on you are on your own."],
];

/** Left the book with a small slip. */
export const LEFT_SLIP: Pool = [
  ["Mit {san} verlässt du die Theorie (sie spielt {book}), und das ist etwas ungenauer. Die Buchzüge hatten ihren Grund.", "With {san} you leave theory (it plays {book}) and that is slightly less accurate. The book moves had a reason."],
  ["Theorie: {book}. Du hast {san} gewählt, und das gibt etwas Vorteil ab. Merke dir die Buchzüge für das nächste Mal.", "Theory: {book}. You chose {san} and that gives away a little. Remember the book moves for next time."],
];

/** Left the book with a real mistake. */
export const LEFT_COSTLY: Pool = [
  ["Hier ging es schief: Die Theorie spielt {book}, und {san} kostet dich viel. Genau dafür lohnt es sich, Eröffnungen zu lernen.", "This is where it went wrong: theory plays {book} and {san} costs you a lot. That is exactly why learning openings pays."],
  ["Mit {san} bist du aus dem Buch gefallen, und zwar teuer. Die Theorie kennt {book} aus gutem Grund.", "With {san} you fell out of the book, and at a cost. Theory knows {book} for a good reason."],
  ["Das ist der Moment, in dem die Partie kippt: statt {book} spielst du {san}. Prüfe nach der Partie, warum die Buchzüge besser sind.", "This is the moment the game tips: instead of {book} you play {san}. After the game check why the book moves are better."],
];

/** In book, other book moves also existed. {moves} lists them. */
export const BOOK_ALTS: Pool = [
  ["Theorie kennt hier auch: {moves}.", "Theory also knows here: {moves}."],
  ["Gleichwertig wären etwa {moves}.", "Equally fine would be, for example, {moves}."],
  ["Alternativen aus der Eröffnungstheorie: {moves}.", "Alternatives from opening theory: {moves}."],
];

/** The summary's remark on the opening. */
export const REVIEW_OPENING: Record<string, Pool> = {
  stayed: [
    ["Eröffnung: {name}. Du bist {n} Züge lang in der Theorie geblieben, sauber.", "Opening: {name}. You stayed in theory for {n} moves, clean."],
    ["Die Partie begann als {name}, und du hast die ersten {n} Züge nach dem Buch gespielt.", "The game began as the {name} and you played the first {n} moves by the book."],
  ],
  left: [
    ["Eröffnung: {name}. Du hast die Theorie nach {n} Zügen mit {san} verlassen, die Theorie hätte {book} gespielt.", "Opening: {name}. You left theory after {n} moves with {san}; theory would have played {book}."],
    ["Die Partie war ein {name}. In Zug {m} bist du mit {san} abgewichen, wo das Buch {book} kennt.", "The game was a {name}. On move {m} you deviated with {san} where the book knows {book}."],
  ],
  early: [
    ["Eröffnung: {name}. Schon früh hast du die Theorie verlassen, mit {san} in Zug {m}. Ein paar feste Eröffnungszüge würden dir Sicherheit geben.", "Opening: {name}. You left theory early, with {san} on move {m}. A few fixed opening moves would give you security."],
  ],
};
