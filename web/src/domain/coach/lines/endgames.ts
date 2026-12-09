// Endgame knowledge: when the material on the board matches a known ending,
// Lucena names it and gives the rule of thumb that goes with it.
import type { Pair, Pool } from "../pair";

export type EndgameKind =
  | "kpk"
  | "kqk"
  | "krk"
  | "rook"
  | "queen"
  | "queenRook"
  | "oppBishops"
  | "sameBishops"
  | "knightBishop"
  | "knights"
  | "minorPawns"
  | "pawns";

export interface EndgameLore {
  name: Pair;
  rules: Pool;
}

export const ENDGAMES: Record<EndgameKind, EndgameLore> = {
  kpk: {
    name: ["Bauernendspiel König und Bauer gegen König", "King and pawn against king"],
    rules: [
      ["Entscheidend ist die Opposition und das Feld vor dem Bauern: Steht der König davor, gewinnt der Bauer fast immer. Ein Randbauer gewinnt oft nicht.", "What counts is the opposition and the square in front of the pawn: if the king stands in front, the pawn nearly always wins. A rook pawn often does not."],
      ["Bring den König vor den Bauern, nicht dahinter. Wer die Opposition hält, gewinnt das Rennen um die Schlüsselfelder.", "Bring the king in front of the pawn, not behind it. Whoever holds the opposition wins the race for the key squares."],
    ],
  },
  kqk: {
    name: ["Matt mit Dame und König", "Queen and king mate"],
    rules: [
      ["Dame und König gegen König ist immer gewonnen: Treibe den König mit der Dame ein Feld entfernt Richtung Rand, dann kommt der eigene König nach, und Vorsicht vor Patt.", "Queen and king against king is always won: drive the king to the edge with the queen a knight's move away, bring your king up, and beware of stalemate."],
    ],
  },
  krk: {
    name: ["Matt mit Turm und König", "Rook and king mate"],
    rules: [
      ["Mit Turm und König zwingst du den König Reihe für Reihe zum Rand: Der Turm schneidet ab, der König hält Opposition, dann folgt das Matt auf der Randlinie.", "With rook and king you force the king to the edge rank by rank: the rook cuts off, the king holds the opposition, then comes the mate on the edge."],
    ],
  },
  rook: {
    name: ["Turmendspiel", "Rook ending"],
    rules: [
      ["Türme gehören hinter Freibauern, die eigenen wie die gegnerischen. Aktive Türme sind wichtiger als ein Bauer mehr.", "Rooks belong behind passed pawns, your own and the opponent's. An active rook is worth more than an extra pawn."],
      ["Turmendspiele sind drawish: Der Verteidiger hält oft mit aktivem Turm und der Methode der Verteidigung auf der letzten Reihe. Schneide den gegnerischen König ab.", "Rook endings are drawish: the defender often holds with an active rook and the defence from the back rank. Cut off the enemy king."],
      ["Die Lucena-Stellung gewinnt Turmendspiele mit einem Mehrbauern: Baue die Brücke, schirme mit dem Turm ab und führe den König heraus.", "The Lucena position wins rook endings with an extra pawn: build the bridge, shield with the rook and walk the king out."],
    ],
  },
  queen: {
    name: ["Damenendspiel", "Queen ending"],
    rules: [
      ["In Damenendspielen ist Dauerschach die große Gefahr und das große Rettungsmittel. Ein weit vorgerückter Freibauer ist oft entscheidend.", "In queen endings perpetual check is both the big danger and the big rescue. A far advanced passed pawn is often decisive."],
      ["Halte den König sicher und die Dame aktiv, am besten zentral. Ein Freibauer plus Dame schafft oft Matt- und Schachdrohungen.", "Keep the king safe and the queen active, ideally central. A passed pawn plus queen often makes mating and checking threats."],
    ],
  },
  queenRook: {
    name: ["Dame gegen Turm", "Queen against rook"],
    rules: [
      ["Dame gegen Turm gewinnt in der Regel die Dame, aber nur mit Technik: Gabeln, Fesseln und der Angriff auf Turm und König zugleich.", "Queen against rook is generally won for the queen, but only with technique: forks, pins and attacking rook and king together."],
    ],
  },
  oppBishops: {
    name: ["Läuferendspiel mit Läufern auf verschiedenen Farben", "Opposite-coloured bishop ending"],
    rules: [
      ["Ungleichfarbige Läufer sind sehr remisverdächtig: Selbst mit zwei Bauern mehr kann der Verteidiger oft halten, wenn seine Bauern auf der Farbe seines Läufers stehen. Für den Angriff sind sie stark.", "Opposite-coloured bishops are very drawish: even two pawns down the defender can often hold if his pawns sit on the colour of his bishop. In attack they are strong."],
    ],
  },
  sameBishops: {
    name: ["Läuferendspiel mit gleichfarbigen Läufern", "Same-coloured bishop ending"],
    rules: [
      ["Bei gleichfarbigen Läufern zählt, wer die eigenen Bauern auf die andere Farbe stellt, damit der Läufer sie schützt, und gegnerische Bauern auf der Läuferfarbe angreift.", "With same-coloured bishops it matters who puts his pawns on the other colour so the bishop protects them, and attacks enemy pawns on the bishop's colour."],
    ],
  },
  knightBishop: {
    name: ["Springer gegen Läufer", "Knight against bishop"],
    rules: [
      ["Im offenen Spiel mit Bauern auf beiden Seiten ist der Läufer stärker, in geschlossenen Stellungen der Springer. Der Springer liebt Vorposten, die kein Bauer vertreiben kann.", "In open positions with pawns on both wings the bishop is stronger, in closed ones the knight. The knight loves outposts no pawn can chase away."],
    ],
  },
  knights: {
    name: ["Springerendspiel", "Knight ending"],
    rules: [
      ["Springerendspiele ähneln Bauernendspielen: Der aktivere König entscheidet. Springer sind kurzatmig, also gehören sie nah an die Bauern.", "Knight endings resemble pawn endings: the more active king decides. Knights are short-legged, so keep them near the pawns."],
    ],
  },
  minorPawns: {
    name: ["Leichtfigurenendspiel", "Minor piece ending"],
    rules: [
      ["Mit wenigen Figuren zählt der König: Führe ihn zur Mitte, greife gegnerische Bauern an und schaffe einen Freibauern am Rand des Brettes.", "With few pieces the king counts: bring him to the centre, attack enemy pawns and create a passed pawn on the wing."],
      ["Tausche nicht blind ab: Prüfe, ob das entstehende Bauernendspiel gewonnen oder verloren ist, bevor du die letzte Figur herschenkst.", "Do not trade blindly: check whether the resulting pawn ending is won or lost before giving away the last piece."],
    ],
  },
  pawns: {
    name: ["Reines Bauernendspiel", "Pure pawn ending"],
    rules: [
      ["Im Bauernendspiel gewinnt der aktivere König. Die Opposition, das Quadrat des Freibauern und Tempozüge entscheiden, deshalb zähle jeden Zug.", "In a pawn ending the more active king wins. Opposition, the square of the passed pawn and tempo moves decide, so count every move."],
      ["Nutze den Abstand: Ein Freibauer, den der gegnerische König nicht mehr einholt, gewinnt. Der König gehört nach vorn, nicht hinter seine Bauern.", "Use the distance: a passed pawn the enemy king can no longer catch wins. The king belongs in front, not behind his pawns."],
    ],
  },
};
