// Lucena's plan advice: short observations about the structure of the position,
// each with the plan that goes with it. {side} words are filled in by plan.ts.
import type { Pair, Pool } from "../pair";

export const PLAN: Record<string, Pool> = {
  develop: [
    ["Du hast noch {n} Figur(en) auf der Grundreihe ({squares}). Bring sie ins Spiel, bevor du etwas Neues beginnst.", "You still have {n} piece(s) on the back rank ({squares}). Get them into the game before you start anything new."],
  ],
  castle: [
    ["Dein König steht noch in der Mitte. Rochiere bald, bevor sich die Linien öffnen.", "Your king is still in the centre. Castle soon, before the lines open."],
  ],
  kingSafe: [
    ["Dein König ist rochiert. Lass die Bauern davor möglichst stehen, jeder Vorstoß öffnet Linien.", "Your king has castled. Leave the pawns in front of it where you can, every push opens lines."],
  ],
  centre: [
    ["Dir fehlt ein Bauer in der Mitte. Besetze d4/e4 (oder d5/e5) oder greife die gegnerische Mitte an.", "You have no pawn in the centre. Take d4/e4 (or d5/e5) or attack the opponent's centre."],
  ],
  openFile: [
    ["Die {file}-Linie ist offen. Stell einen Turm darauf, besser noch zwei.", "The {file}-file is open. Put a rook on it, better still two."],
  ],
  semiOpen: [
    ["Auf der {file}-Linie hast du keinen eigenen Bauern mehr, der gegnerische ist ein Ziel. Ein Turm gehört dorthin.", "On the {file}-file you have no pawn of your own and the enemy one is a target. A rook belongs there."],
  ],
  rookActive: [
    ["Dein Turm steht schon auf der {file}-Linie, wo er etwas bewirkt. Verdopple dort mit dem zweiten Turm.", "Your rook already stands on the {file}-file where it does something. Double up there with the second rook."],
  ],
  bishopPair: [
    ["Du hast das Läuferpaar, der Gegner nicht. Öffne die Stellung, dann werden deine Läufer stark.", "You have the bishop pair and the opponent does not. Open the position and your bishops become strong."],
  ],
  bishopPairOpp: [
    ["Der Gegner hat das Läuferpaar. Halte die Stellung geschlossen und suche Vorposten für deine Springer.", "The opponent has the bishop pair. Keep the position closed and look for outposts for your knights."],
  ],
  passedMine: [
    ["Du hast einen Freibauern auf {sq}. Stütze ihn mit dem König oder einem Turm von hinten und schiebe ihn vor.", "You have a passed pawn on {sq}. Support it with the king or a rook from behind and push it."],
  ],
  passedTheirs: [
    ["Der Gegner hat einen Freibauern auf {sq}. Blockiere ihn mit einer Figur davor, am besten mit dem Springer.", "The opponent has a passed pawn on {sq}. Block it with a piece in front, ideally the knight."],
  ],
  isolatedTheirs: [
    ["Der gegnerische Bauer auf {sq} ist isoliert. Ein Dauerziel: Greife ihn an und besetze das Feld davor.", "The opponent's pawn on {sq} is isolated. A lasting target: attack it and occupy the square in front."],
  ],
  isolatedMine: [
    ["Dein Bauer auf {sq} ist isoliert. Halte Figuren für seine Deckung bereit oder tausche Figuren ab und suche Aktivität.", "Your pawn on {sq} is isolated. Keep pieces ready to defend it or trade pieces and seek activity."],
  ],
  doubledTheirs: [
    ["Der Gegner hat Doppelbauern auf der {file}-Linie. Das ist eine Schwäche, die im Endspiel zählt.", "The opponent has doubled pawns on the {file}-file. That is a weakness that counts in the endgame."],
  ],
  doubledMine: [
    ["Du hast Doppelbauern auf der {file}-Linie. Gleiche das mit aktivem Figurenspiel und offenen Linien aus.", "You have doubled pawns on the {file}-file. Make up for it with active piece play and open lines."],
  ],
  ahead: [
    ["Du hast materiell mehr. Tausche Figuren ab, besonders Damen, und vermeide Risiko.", "You are ahead in material. Trade pieces, especially queens, and avoid risk."],
  ],
  behind: [
    ["Du liegst materiell zurück. Vermeide Abtausche, halte die Spannung und suche Angriff und Gegenspiel.", "You are behind in material. Avoid trades, keep the tension and look for attack and counterplay."],
  ],
  kingActive: [
    ["Es sind kaum Figuren übrig, und der König ist jetzt eine Kampffigur. Führe ihn zur Mitte.", "Few pieces are left and the king is now a fighting piece. Bring him to the centre."],
  ],
  queenEarly: [
    ["Deine Dame steht früh draußen. Entwickle erst Springer und Läufer, damit du keine Tempi verlierst.", "Your queen is out early. Develop knights and bishops first so you do not lose tempi."],
  ],
  nothing: [
    ["Die Stellung hat keine auffälligen Schwächen. Verbessere deine schlechteste Figur: Welche steht am wenigsten aktiv?", "The position has no striking weaknesses. Improve your worst piece: which one is least active?"],
    ["Ruhige Stellung. Verbessere Zug für Zug deine Figuren und warte, bis der Gegner eine Schwäche schafft.", "A quiet position. Improve your pieces move by move and wait until the opponent creates a weakness."],
    ["Kein klarer Angriffspunkt: Besetze offene Linien, finde Vorposten und bring alle Figuren in Stellung.", "No clear target: occupy open files, find outposts and bring all pieces into place."],
  ],
};

export const THREATS: Record<string, Pool> = {
  none: [
    ["Im Moment droht nichts Konkretes, soweit ich sehe. Prüfe trotzdem jeden Zug auf Schach und Schlagzüge des Gegners.", "As far as I can see nothing concrete is threatened. Still check every move for checks and captures by the opponent."],
    ["Keine Figur hängt, und keine Drohung ist in Sicht. Du hast Zeit für deinen eigenen Plan.", "No piece is hanging and no threat is in sight. You have time for your own plan."],
    ["Ruhig: Alle deine Figuren sind gedeckt oder nicht angreifbar. Mach, was du vorhast.", "Calm: all your pieces are protected or cannot be attacked. Do what you planned."],
  ],
  some: [
    ["Achtung: {list}. Das musst du beantworten, bevor du etwas anderes tust.", "Careful: {list}. You have to answer that before you do anything else."],
    ["Der Gegner droht: {list}. Decke die Figur, zieh sie weg oder lenke ab.", "The opponent threatens: {list}. Defend the piece, move it away or distract."],
  ],
  check: [
    ["Du stehst im Schach. Antworte zuerst darauf.", "You are in check. Answer that first."],
  ],
};

/** Names of pieces for sentences, [de, en]. */
export const PIECE_NAME: Record<string, readonly [string, string]> = {
  p: ["der Bauer", "the pawn"],
  n: ["der Springer", "the knight"],
  b: ["der Läufer", "the bishop"],
  r: ["der Turm", "the rook"],
  q: ["die Dame", "the queen"],
};

/** A piece hangs: {piece} on {sq}. */
export const HANGING: Pool = [
  ["{piece} auf {sq} ist ungedeckt und kann geschlagen werden", "{piece} on {sq} is unprotected and can be captured"],
  ["{piece} auf {sq} steht unter Beschuss und ist nicht ausreichend gedeckt", "{piece} on {sq} is under attack and not sufficiently protected"],
];

/** Joining words for lists. */
export const AND: Pair = ["und", "and"];
export const OR: Pair = ["oder", "or"];

/** A protected piece is attacked by a cheaper one: {by} is "a pawn" or "a lesser piece". */
export const ATTACKED_BY: Pair = ["{by} greift {piece} auf {sq} an", "{by} attacks {piece} on {sq}"];
export const BY: Record<"p" | "other", Pair> = { p: ["ein Bauer", "a pawn"], other: ["eine kleinere Figur", "a lesser piece"] };
