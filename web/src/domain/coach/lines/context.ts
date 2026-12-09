// Remarks that depend on how the game stands rather than on the move alone:
// the lead thrown away, a lead that survived a slip, tough defence, a swing.
import type { Pool } from "../pair";

export const SITUATION: Record<string, Pool> = {
  /** An error that gave away a lead: it was clearly won, now it is not. */
  throwaway: [
    ["Du hattest die Partie in der Hand. Das hier gibt sie dem Gegner zurück.", "You had the game in your hand. This gives it back to the opponent."],
    ["Eben standest du noch klar besser, jetzt ist alles offen. Gerade in Gewinnstellungen lohnt sich der zweite Blick.", "A moment ago you were clearly better, now everything is open. In winning positions the second look is worth it."],
    ["Der Vorteil war da, und jetzt ist er weg. Das passiert den Besten, wenn sie zu schnell spielen.", "The advantage was there and now it is gone. That happens to the best when they play too fast."],
    ["Eine Gewinnstellung wird nicht gewonnen, sondern verwertet. Der nächste Zug zählt doppelt.", "A winning position is not won, it is converted. The next move counts double."],
  ],
  /** An error, but the lead survived it. */
  survived: [
    ["Zum Glück steht es immer noch gut für dich. Trotzdem: Das war kostenlos.", "Luckily you are still doing well. Still: that was a free gift."],
    ["Du stehst weiter besser, aber nutze die Reserve nicht für weitere Experimente.", "You are still better, but do not spend the reserve on further experiments."],
    ["Dein Vorsprung ist groß genug, um das zu verkraften. Beim nächsten Mal bitte genauer.", "Your lead is big enough to absorb that. More precisely next time, please."],
  ],
  /** A good move in a bad position: stubborn defence. */
  grit: [
    ["Du stehst schlechter, aber das ist genau die zähe Verteidigung, die zählt.", "You are worse, but this is exactly the stubborn defence that counts."],
    ["In schwieriger Lage den besten Zug zu finden, ist die halbe Kunst. Weiter so.", "Finding the best move in a difficult spot is half the art. Keep going."],
    ["Der Gegner muss immer noch beweisen, dass er gewinnt. Gut verteidigt.", "The opponent still has to prove he can win. Well defended."],
    ["Schlechtere Stellungen werden durch genaue Züge gerettet, nicht durch Hoffnung. Das war genau.", "Worse positions are saved by precise moves, not by hope. That was precise."],
  ],
  /** A strong move that turned the game around. */
  swing: [
    ["Dieser Zug dreht die Partie. Vorher stand es schlechter, jetzt hast du die Initiative.", "This move turns the game around. You were worse before, now you have the initiative."],
    ["Aus Verteidigung wird Angriff. Genau so dreht man eine Partie.", "Defence becomes attack. That is exactly how to turn a game."],
    ["Die Waage kippt zu deinen Gunsten. Bleib jetzt konzentriert.", "The scales tip in your favour. Stay focused now."],
  ],
  /** A strong move while winning: converting. */
  convert: [
    ["Genau so verwertet man einen Vorteil: ohne Risiko, Zug für Zug.", "This is how you convert an advantage: without risk, move by move."],
    ["Mehr Vorteil, mehr Ruhe. Das ist die richtige Haltung.", "More advantage, more calm. That is the right attitude."],
    ["Du lässt dem Gegner keinen Funken Gegenspiel. Stark.", "You leave the opponent not a spark of counterplay. Strong."],
    ["Der Gewinnplan steht. Jetzt nur nichts anbrennen lassen.", "The winning plan is in place. Now just do not let anything slip."],
  ],
  /** An error in an equal position that tipped it. */
  tipped: [
    ["Die Stellung war ausgeglichen, und mit diesem Zug neigt sich die Waage zum Gegner.", "The position was balanced and with this move the scales tip towards the opponent."],
    ["Bei Gleichstand entscheidet jeder Fehler. Hier war es einer.", "At level material every mistake decides. This was one."],
    ["Ausgeglichene Stellungen verlangen Genauigkeit. Dieser Zug war nicht genau genug.", "Balanced positions demand accuracy. This move was not accurate enough."],
  ],
};

/** Names of the five stages of the game, for tracking changes. */
export type Standing = "winning" | "better" | "equal" | "worse" | "losing";

/** The stage of a win chance (0..1) from the person's view. */
export function standingOf(win: number): Standing {
  return win >= 0.85 ? "winning" : win >= 0.62 ? "better" : win > 0.38 ? "equal" : win > 0.15 ? "worse" : "losing";
}
