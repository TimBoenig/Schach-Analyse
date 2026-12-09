// Sentences that fill in when the move explanation has nothing concrete to say,
// plus the opening remark when a game is still in book. {best} and {name} are filled in.
import type { Pool } from "../pair";

export const BETTER: Pool = [
  ["Besser war {best}.", "{best} was better."],
  ["Stärker wäre {best} gewesen.", "{best} would have been stronger."],
  ["Die Engine bevorzugt hier {best}.", "The engine prefers {best} here."],
  ["Probier beim nächsten Mal {best}: Der Zug hält die Stellung besser zusammen.", "Try {best} next time: it holds the position together better."],
];

/** A quiet good move without a concrete tactical reason, by phase. */
export const QUIET: Record<string, Pool> = {
  opening: [
    ["Ruhige Entwicklung, ohne Angriffsfläche zu bieten.", "Quiet development without offering a target."],
    ["Das passt zum Eröffnungsplan: Figuren ins Spiel, König in Sicherheit.", "That fits the opening plan: pieces into play, king to safety."],
    ["Kein Spektakel, aber genau, was die Eröffnung verlangt.", "No spectacle, but exactly what the opening asks for."],
  ],
  middlegame: [
    ["Ein positioneller Zug: Er verbessert deine Figuren, ohne etwas zu riskieren.", "A positional move: it improves your pieces without risking anything."],
    ["Es gibt keine direkte Taktik, also zählt der bessere Plan. Hier verbesserst du deine Stellung.", "There is no direct tactic, so the better plan counts. Here you improve your position."],
    ["Dieser Zug nimmt dem Gegner ein Stück Spielraum.", "That move takes a little room away from the opponent."],
    ["Ein stiller Zug, der Druck aufrechterhält.", "A quiet move that keeps up the pressure."],
  ],
  endgame: [
    ["Im Endspiel zählen Aktivität und Genauigkeit. Dieser Zug liefert beides.", "In the endgame activity and accuracy count. This move delivers both."],
    ["Ein sauberer Endspielzug: nichts überstürzt.", "A clean endgame move: nothing rushed."],
    ["Der König und die Bauern sind jetzt die Hauptdarsteller, und du behandelst sie richtig.", "King and pawns are the main characters now, and you treat them properly."],
  ],
};

/** Said when the game is still in the opening book. */
export const OPENING_NAME: Pool = [
  ["Eröffnung: {name}.", "Opening: {name}."],
  ["Das nennt man {name}.", "This is called the {name}."],
  ["Die Stellung kennt man als {name}.", "This position is known as the {name}."],
  ["Klingt bekannt? Das ist {name}.", "Sounds familiar? This is the {name}."],
  ["Wir sind mittendrin in: {name}.", "We are right in the middle of the {name}."],
];

export const LEFT_BOOK: Pool = [
  ["Ab hier bist du aus der Theorie draußen. Jetzt zählt dein eigenes Denken.", "From here you are out of theory. Now your own thinking counts."],
  ["Die Buchzüge sind zu Ende. Ab jetzt wird gerechnet.", "The book moves are over. From now on it is calculation."],
  ["Hier endet die Theorie, und es wird eigenständig.", "Theory ends here and it becomes independent."],
];
