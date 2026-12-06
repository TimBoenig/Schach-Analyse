// Ready lessons for one-minute opening videos: the main line with one spoken sentence per beat, a variation (usually the trap
// that makes the video worth watching), the moment the hook previews, a takeaway and a question that gets comments.
// Every line is checked move by move in tests/ui/quickLesson.test.ts (legal, and a "#" is a real mate), so a video never
// shows a wrong move. Texts are in the video's language through tr(); the English ones are in i18n/en.ts.
//
// Sentences are written to be spoken: short, one idea each, pieces and squares by name ("the knight attacks f7"), no
// notation that a beginner cannot read aloud, no invented numbers or statistics.
import { tr } from "../../i18n";
import type { LessonPlan, PlanBeat } from "./quickLesson";

type Lang = "de" | "en";

/** One beat: the moves (English SAN from the position before) and what is said while they are played. */
const b = (moves: string, say: string, extra: Omit<PlanBeat, "moves" | "say"> = {}): PlanBeat => ({ moves, say, ...extra });

export interface LibraryLesson {
  id: string;
  /** Short name for the picker, in the studio's language. */
  name: (l: Lang) => string;
  /** One line under the name: what the viewer learns. */
  pitch: (l: Lang) => string;
  side: "white" | "black";
  /** A trap that ends in mate or wins the queen makes the strongest hook. */
  kind: "trap" | "system";
  plan: (l: Lang) => LessonPlan;
}

const friedLiver = (l: Lang): LessonPlan => ({
  id: "fried-liver",
  name: tr(l, "Zweispringerspiel: der Fegatello-Angriff"),
  side: "white",
  hookTitle: tr(l, "Das Springeropfer auf *f7*"),
  hookSay: tr(l, "Dieser Springer opfert sich, und der schwarze König muss mitten aufs Brett."),
  intro: tr(l, "So greifst du im Zweispringerspiel f7 an. Von Anfang an."),
  main: [
    b("e4 e5", tr(l, "Beide Seiten besetzen das Zentrum mit dem Königsbauern.")),
    b("Nf3 Nc6", tr(l, "Der Springer greift e5 an, Schwarz deckt mit dem Springer.")),
    b("Bc4", tr(l, "Der Läufer zielt sofort auf f7, den schwächsten Punkt. Nur der König deckt ihn."), { arrows: ["c4-f7 bad"] }),
    b("Nf6", tr(l, "Schwarz entwickelt den zweiten Springer und greift e4 an.")),
    b("Ng5", tr(l, "Jetzt greifen Springer und Läufer zusammen f7 an."), { arrows: ["g5-f7 bad", "c4-f7 bad"] }),
    b("d5", tr(l, "Schwarz muss die Linie des Läufers schließen. d5 ist der beste Zug.")),
    b("exd5", tr(l, "Weiß schlägt. Und jetzt kommt die wichtigste Entscheidung.")),
    b("Na5", tr(l, "Richtig ist Springer a5. Schwarz greift den Läufer an und gibt lieber einen Bauern."), { badge: "best", arrows: ["a5-c4 idea"] }),
  ],
  variations: [
    {
      from: 7,
      title: tr(l, "Und wenn Schwarz zurückschlägt?"),
      kind: "trap",
      beats: [
        b("Nxd5", tr(l, "Der Springer schlägt zurück. Sieht natürlich aus, ist aber ein Fehler."), { badge: "mistake" }),
        b("Nxf7", tr(l, "Der Springer opfert sich auf f7 und greift Dame und Turm an."), { badge: "brilliant", arrows: ["f7-d8 bad", "f7-h8 bad"] }),
        b("Kxf7", tr(l, "Schwarz nimmt, aber der König steht jetzt offen.")),
        b("Qf3+", tr(l, "Dame f3 mit Schach, und sie greift auch den Springer d5 an."), { arrows: ["f3-d5 bad"] }),
        b("Ke6", tr(l, "Der König geht nach e6, mitten aufs Brett.")),
        b("Nc3", tr(l, "Und Weiß greift den gefesselten Springer noch einmal an. Der Angriff ist kaum zu halten."), { arrows: ["c3-d5 bad", "c4-e6 bad"] }),
      ],
    },
  ],
  climax: { variation: 0, beat: 1 },
  takeaway: tr(l, "Nach Springer g5 nie mit dem Springer auf d5 zurückschlagen."),
  question: tr(l, "Hättest du Springer a5 gefunden?"),
  quiz: { after: 7, question: tr(l, "Was spielt Schwarz jetzt?"), options: ["Nxd5", "Na5"], answer: 1 },
});

const legal = (l: Lang): LessonPlan => ({
  id: "legal-trap",
  name: tr(l, "Die Légal-Falle"),
  side: "white",
  hookTitle: tr(l, "Er nimmt die *Dame*. Und verliert."),
  hookSay: tr(l, "Weiß gibt die Dame her, und drei Züge später ist Schwarz matt."),
  intro: tr(l, "Die Légal-Falle. So funktioniert sie, Zug für Zug."),
  main: [
    b("e4 e5", tr(l, "Wir starten mit e4, Schwarz antwortet mit e5.")),
    b("Nf3 d6", tr(l, "Schwarz deckt e5 mit dem Bauern. Das ist die Philidor-Verteidigung.")),
    b("Bc4", tr(l, "Der Läufer stellt sich auf c4 und schaut wieder auf f7."), { arrows: ["c4-f7 idea"] }),
    b("Bg4", tr(l, "Schwarz fesselt den Springer an die Dame."), { arrows: ["g4-d1 bad"] }),
    b("Nc3", tr(l, "Weiß entwickelt einfach weiter.")),
    b("g6", tr(l, "Ein langsamer Zug. Jetzt ist die Falle bereit."), { badge: "mistake" }),
    b("Nxe5", tr(l, "Der Springer verlässt die Fesselung und lässt die Dame stehen."), { badge: "brilliant", arrows: ["e5-f7 bad"] }),
    b("Bxd1", tr(l, "Schwarz nimmt die Dame. Das sieht nach einem riesigen Gewinn aus."), { badge: "blunder" }),
    b("Bxf7+", tr(l, "Läufer schlägt auf f7 mit Schach.")),
    b("Ke7", tr(l, "Der König hat nur noch e7.")),
    b("Nd5#", tr(l, "Springer d5. Matt, mit drei kleinen Figuren gegen den König."), { badge: "brilliant" }),
  ],
  variations: [
    {
      from: 7,
      title: tr(l, "So hätte sich Schwarz gerettet"),
      kind: "other",
      beats: [
        b("dxe5", tr(l, "Besser für Schwarz: einfach den Springer schlagen."), { badge: "best" }),
        b("Qxg4", tr(l, "Dann holt Weiß den Läufer zurück und hat einen Bauern mehr.")),
      ],
    },
  ],
  climax: { main: 10 },
  takeaway: tr(l, "Eine Fesselung an die Dame ist keine echte Fesselung."),
  question: tr(l, "Hättest du die Dame genommen?"),
  quiz: { after: 6, question: tr(l, "Was spielt Weiß jetzt?"), options: ["h3", "Nxe5"], answer: 1 },
});

const scholar = (l: Lang): LessonPlan => ({
  id: "scholars-mate-defence",
  name: tr(l, "Schäfermatt sicher abwehren"),
  side: "black",
  hookTitle: tr(l, "Matt in *vier* Zügen?"),
  hookSay: tr(l, "Auf dieses Matt fallen ständig Anfänger rein. So passiert es dir nie wieder."),
  intro: tr(l, "Das Schäfermatt, und wie du es ganz ruhig abwehrst."),
  main: [
    b("e4 e5", tr(l, "Weiß und Schwarz ziehen ihre Königsbauern.")),
    b("Bc4", tr(l, "Der Läufer zielt auf f7."), { arrows: ["c4-f7 idea"] }),
    b("Nc6", tr(l, "Schwarz entwickelt den Springer und deckt e5.")),
    b("Qh5", tr(l, "Die Dame greift f7 an, zusammen mit dem Läufer. Matt droht."), { arrows: ["h5-f7 bad", "c4-f7 bad"] }),
    b("g6", tr(l, "Ganz ruhig: g6 vertreibt die Dame."), { badge: "best", arrows: ["g6-h5 good"] }),
    b("Qf3", tr(l, "Die Dame zielt noch einmal auf f7."), { arrows: ["f3-f7 bad"] }),
    b("Nf6", tr(l, "Springer f6 deckt f7 und entwickelt dabei eine Figur."), { badge: "best", marks: ["f7 good"] }),
  ],
  variations: [
    {
      from: 4,
      title: tr(l, "Der Fehler, den alle machen"),
      kind: "trap",
      beats: [
        b("Nf6", tr(l, "Springer f6 greift die Dame an. Aber f7 ist nicht gedeckt."), { badge: "blunder" }),
        b("Qxf7#", tr(l, "Die Dame schlägt auf f7, der Läufer deckt sie. Matt."), { badge: "brilliant" }),
      ],
    },
  ],
  climax: { variation: 0, beat: 1 },
  takeaway: tr(l, "Gegen die frühe Dame erst f7 decken, dann angreifen."),
  question: tr(l, "Bist du schon mal aufs Schäfermatt reingefallen?"),
  quiz: { after: 4, question: tr(l, "Was spielt Schwarz jetzt?"), options: ["Nf6", "g6"], answer: 1 },
});

const elephant = (l: Lang): LessonPlan => ({
  id: "elephant-trap",
  name: tr(l, "Damengambit: die Elefantenfalle"),
  side: "black",
  hookTitle: tr(l, "Schwarz gibt die *Dame*. Mit Absicht."),
  hookSay: tr(l, "Weiß denkt, er gewinnt einen Bauern. Stattdessen verliert er eine ganze Figur."),
  intro: tr(l, "Die Elefantenfalle im Damengambit. Von Anfang an."),
  main: [
    b("d4 d5", tr(l, "Beide Seiten starten mit dem Damenbauern.")),
    b("c4", tr(l, "Das Damengambit. Weiß bietet einen Bauern an.")),
    b("e6", tr(l, "Schwarz lehnt ab und hält d5 fest.")),
    b("Nc3 Nf6", tr(l, "Beide entwickeln ihre Springer.")),
    b("Bg5", tr(l, "Der Läufer fesselt den Springer an die Dame."), { arrows: ["g5-d8 bad"] }),
    b("Nbd7", tr(l, "Schwarz stellt die Falle. Der Springer geht nach d7.")),
    b("cxd5 exd5", tr(l, "Tausch im Zentrum.")),
    b("e3", tr(l, "Richtig ist e3. Weiß spielt ruhig weiter."), { badge: "best" }),
  ],
  variations: [
    {
      from: 7,
      title: tr(l, "Und wenn Weiß den Bauern nimmt?"),
      kind: "trap",
      beats: [
        b("Nxd5", tr(l, "Weiß schlägt d5, weil der Springer gefesselt aussieht."), { badge: "mistake" }),
        b("Nxd5", tr(l, "Doch Schwarz schlägt zurück und lässt die Dame stehen."), { badge: "brilliant" }),
        b("Bxd8", tr(l, "Weiß nimmt die Dame.")),
        b("Bb4+", tr(l, "Läufer b4 mit Schach."), { arrows: ["b4-e1 bad"] }),
        b("Qd2", tr(l, "Weiß muss die Dame dazwischenstellen.")),
        b("Bxd2+ Kxd2 Kxd8", tr(l, "Schwarz holt die Dame zurück. Am Ende hat Schwarz eine Figur gegen einen Bauern gewonnen.")),
      ],
    },
  ],
  climax: { variation: 0, beat: 1 },
  takeaway: tr(l, "Eine Fesselung ist nur echt, wenn dahinter der König steht."),
  question: tr(l, "Kanntest du die Elefantenfalle?"),
  quiz: { after: 7, question: tr(l, "Darf Weiß den Bauern d5 nehmen?"), options: ["Nxd5", "e3"], answer: 1 },
});

const caro = (l: Lang): LessonPlan => ({
  id: "caro-kann-smothered",
  name: tr(l, "Caro-Kann: das Matt in sechs Zügen"),
  side: "black",
  hookTitle: tr(l, "Matt nach *sechs* Zügen"),
  hookSay: tr(l, "Ein ganz normaler Zug in der Caro-Kann, und Schwarz ist sofort matt."),
  intro: tr(l, "Die Caro-Kann. Der richtige Aufbau, und die eine Falle, die du kennen musst."),
  main: [
    b("e4 c6", tr(l, "Die Caro-Kann. Der Bauer c6 bereitet d5 vor.")),
    b("d4 d5", tr(l, "Schwarz greift das Zentrum an.")),
    b("Nc3 dxe4", tr(l, "Weiß deckt mit dem Springer, Schwarz tauscht.")),
    b("Nxe4", tr(l, "Der Springer steht jetzt stark im Zentrum.")),
    b("Bf5", tr(l, "Der Läufer kommt vor die Bauernkette und greift den Springer an."), { badge: "best", arrows: ["f5-e4 good"] }),
    b("Ng3 Bg6", tr(l, "Der Läufer zieht sich zurück und bleibt auf der guten Diagonale.")),
  ],
  variations: [
    {
      from: 4,
      title: tr(l, "Die Falle nach Springer d7"),
      kind: "trap",
      beats: [
        b("Nd7", tr(l, "Auch Springer d7 ist spielbar.")),
        b("Qe2", tr(l, "Weiß stellt die Dame auf die e-Linie. Eine Falle."), { arrows: ["e2-e8 idea"] }),
        b("Ngf6", tr(l, "Der natürliche Zug Springer f6."), { badge: "blunder" }),
        b("Nd6#", tr(l, "Springer d6. Matt! Der Bauer e7 ist gefesselt und darf nicht schlagen."), { badge: "brilliant", marks: ["e7 bad"] }),
      ],
    },
  ],
  climax: { variation: 0, beat: 3 },
  takeaway: tr(l, "In der Caro-Kann zuerst den Läufer nach f5, dann die Springer."),
  question: tr(l, "Spielst du Caro-Kann oder lieber e5?"),
});

const englund = (l: Lang): LessonPlan => ({
  id: "englund-gambit",
  name: tr(l, "Englund-Gambit: die Falle mit Dame c1"),
  side: "black",
  hookTitle: tr(l, "Matt auf *c1*"),
  hookSay: tr(l, "Weiß greift die Dame an und merkt nicht, dass er gleich matt ist."),
  intro: tr(l, "Das Englund-Gambit gegen d4. Ein Bauernopfer mit einer fiesen Falle."),
  main: [
    b("d4 e5", tr(l, "Das Englund-Gambit. Schwarz opfert sofort einen Bauern.")),
    b("dxe5 Nc6", tr(l, "Weiß nimmt, und Schwarz greift den Bauern gleich wieder an.")),
    b("Nf3 Qe7", tr(l, "Weiß deckt mit dem Springer. Die Dame greift e5 noch einmal an.")),
    b("Bf4", tr(l, "Weiß deckt noch einmal, aber der Läufer verlässt c1."), { badge: "mistake" }),
    b("Qb4+", tr(l, "Dame b4 mit Schach, und dazu ein Angriff auf b2."), { arrows: ["b4-b2 bad"] }),
    b("Bd2 Qxb2", tr(l, "Der Läufer stellt sich dazwischen. Die Dame schlägt b2 und greift den Turm an.")),
    b("Bc3", tr(l, "Weiß greift die Dame an.")),
    b("Bb4", tr(l, "Läufer b4 fesselt den Läufer an die weiße Dame."), { badge: "brilliant", arrows: ["b4-c3 bad"] }),
    b("Qd2 Bxc3", tr(l, "Weiß deckt mit der Dame, Schwarz schlägt trotzdem.")),
    b("Qxc3 Qc1#", tr(l, "Die Dame nimmt zurück, und Dame c1 ist Matt."), { badge: "brilliant" }),
  ],
  variations: [
    {
      from: 3,
      title: tr(l, "So spielt Weiß richtig"),
      kind: "other",
      beats: [
        b("Nc3", tr(l, "Richtig ist Springer c3."), { badge: "best" }),
        b("Nxe5 e4", tr(l, "Schwarz holt den Bauern zurück, aber Weiß hat das Zentrum und steht besser.")),
      ],
    },
  ],
  climax: { main: 9 },
  takeaway: tr(l, "Wer den Läufer von c1 wegzieht, lässt b2 und c1 ohne Schutz."),
  question: tr(l, "Würdest du so ein Gambit spielen?"),
});

const blackburne = (l: Lang): LessonPlan => ({
  id: "blackburne-shilling",
  name: tr(l, "Blackburne-Shilling: die Falle mit Springer d4"),
  side: "black",
  hookTitle: tr(l, "Ersticktes Matt auf *f3*"),
  hookSay: tr(l, "Weiß schnappt sich einen Bauern, und sieben Züge später ist sein König erstickt."),
  intro: tr(l, "Die Blackburne-Shilling-Falle. Ein frecher Springerzug gegen Italienisch."),
  main: [
    b("e4 e5", tr(l, "Wir starten mit den Königsbauern.")),
    b("Nf3 Nc6", tr(l, "Weiß greift e5 an, Schwarz deckt.")),
    b("Bc4", tr(l, "Italienisch. Der Läufer zielt auf f7."), { arrows: ["c4-f7 idea"] }),
    b("Nd4", tr(l, "Springer d4. Eigentlich kein guter Zug, aber eine fiese Falle."), { badge: "inaccuracy" }),
    b("Nxe5", tr(l, "Weiß schnappt sich den Bauern e5."), { badge: "mistake" }),
    b("Qg5", tr(l, "Die Dame greift den Springer und den Bauern g2 an."), { arrows: ["g5-e5 bad", "g5-g2 bad"] }),
    b("Nxf7", tr(l, "Weiß greift Dame und Turm gleichzeitig an."), { arrows: ["f7-h8 bad"] }),
    b("Qxg2", tr(l, "Schwarz ignoriert das und schlägt g2.")),
    b("Rf1 Qxe4+", tr(l, "Der Turm muss fliehen, und die Dame schlägt e4 mit Schach.")),
    b("Be2", tr(l, "Weiß stellt den Läufer dazwischen.")),
    b("Nf3#", tr(l, "Springer f3. Matt! Der König ist von den eigenen Figuren eingesperrt."), { badge: "brilliant" }),
  ],
  variations: [
    {
      from: 4,
      title: tr(l, "So entschärfst du die Falle"),
      kind: "other",
      beats: [b("Nxd4 exd4", tr(l, "Einfach den Springer tauschen."), { badge: "best" }), b("O-O", tr(l, "Dann rochiert Weiß und steht sehr angenehm."))],
    },
  ],
  climax: { main: 10 },
  takeaway: tr(l, "Nicht jeder freie Bauer ist ein Geschenk."),
  question: tr(l, "Hättest du den Bauern e5 genommen?"),
  quiz: { after: 4, question: tr(l, "Darf Weiß den Bauern e5 nehmen?"), options: ["Nxe5", "Nxd4"], answer: 1 },
});

const stafford = (l: Lang): LessonPlan => ({
  id: "stafford-gambit",
  name: tr(l, "Stafford-Gambit: Matt mit Läufer g4"),
  side: "black",
  hookTitle: tr(l, "Er nimmt die Dame. *Matt.*"),
  hookSay: tr(l, "Schwarz lässt die Dame stehen, und zwei Züge später ist der weiße König matt."),
  intro: tr(l, "Das Stafford-Gambit. Ein Bauernopfer gegen e4."),
  main: [
    b("e4 e5", tr(l, "Weiß und Schwarz starten mit den Königsbauern.")),
    b("Nf3 Nf6", tr(l, "Schwarz greift e4 an statt e5 zu decken.")),
    b("Nxe5 Nc6", tr(l, "Das Stafford-Gambit. Schwarz opfert den Bauern e5.")),
    b("Nxc6 dxc6", tr(l, "Nach dem Tausch haben die schwarzen Figuren freie Bahn.")),
    b("d3 Bc5", tr(l, "Der Läufer zielt auf f2."), { arrows: ["c5-f2 bad"] }),
    b("Bg5", tr(l, "Weiß fesselt den Springer an die Dame. Das ist der Fehler."), { badge: "mistake" }),
    b("Nxe4", tr(l, "Schwarz schlägt e4 und lässt die Dame stehen."), { badge: "brilliant" }),
    b("Bxd8", tr(l, "Weiß nimmt die Dame.")),
    b("Bxf2+", tr(l, "Läufer schlägt f2 mit Schach.")),
    b("Ke2", tr(l, "Der König muss nach e2.")),
    b("Bg4#", tr(l, "Läufer g4. Matt!"), { badge: "brilliant" }),
  ],
  variations: [
    {
      from: 7,
      title: tr(l, "Und wenn Weiß den Springer nimmt?"),
      kind: "other",
      beats: [b("dxe4", tr(l, "Nimmt Weiß den Springer e4,")), b("Qxg5", tr(l, "holt Schwarz die Figur mit der Dame zurück."))],
    },
  ],
  climax: { main: 10 },
  takeaway: tr(l, "Eine Fesselung an die Dame hält nicht, wenn ein Matt droht."),
  question: tr(l, "Spielst du das Stafford-Gambit?"),
});

const noahsArk = (l: Lang): LessonPlan => ({
  id: "noahs-ark",
  name: tr(l, "Spanisch: die Arche-Noah-Falle"),
  side: "black",
  hookTitle: tr(l, "Der Läufer ist *gefangen*"),
  hookSay: tr(l, "Der weiße Läufer auf b3 kann nicht mehr fliehen. Das ist die Arche-Noah-Falle."),
  intro: tr(l, "Die Spanische Partie, und eine der ältesten Fallen im Schach."),
  main: [
    b("e4 e5", tr(l, "Wir starten mit e4 und e5.")),
    b("Nf3 Nc6", tr(l, "Weiß greift e5 an, Schwarz deckt.")),
    b("Bb5", tr(l, "Die Spanische Partie. Der Läufer greift den Verteidiger von e5 an."), { arrows: ["b5-c6 idea"] }),
    b("a6", tr(l, "Schwarz stellt den Läufer sofort zur Rede.")),
    b("Ba4 d6", tr(l, "Der Läufer bleibt auf der Diagonale, d6 stützt e5.")),
    b("d4 b5", tr(l, "Weiß öffnet das Zentrum, Schwarz vertreibt den Läufer.")),
    b("Bb3 Nxd4", tr(l, "Der Läufer geht nach b3, Schwarz tauscht im Zentrum.")),
    b("Nxd4 exd4", tr(l, "Tausch auf d4.")),
    b("Qxd4", tr(l, "Weiß holt den Bauern mit der Dame zurück. Genau das ist der Fehler."), { badge: "mistake" }),
    b("c5", tr(l, "c5 jagt die Dame.")),
    b("Qd5 Be6", tr(l, "Die Dame flieht nach d5, der Läufer greift sie wieder an.")),
    b("Qc6+ Bd7", tr(l, "Schach, und noch einmal wird die Dame vertrieben.")),
    b("Qd5 c4", tr(l, "Und jetzt c4. Der Läufer auf b3 ist eingesperrt."), { badge: "brilliant", marks: ["b3 bad"] }),
  ],
  variations: [
    {
      from: 8,
      title: tr(l, "Was Weiß besser spielt"),
      kind: "other",
      beats: [b("Bd5", tr(l, "Besser ist Läufer d5. Der Läufer verlässt die Falle rechtzeitig."), { badge: "best" })],
    },
  ],
  climax: { main: 12 },
  takeaway: tr(l, "Achte auf Läufer, die hinter einer Bauernkette eingesperrt werden können."),
  question: tr(l, "Wer kannte die Arche-Noah-Falle?"),
});

const london = (l: Lang): LessonPlan => ({
  id: "london-system",
  name: tr(l, "London-System in einer Minute"),
  side: "white",
  hookTitle: tr(l, "Ein Aufbau gegen *alles*"),
  hookSay: tr(l, "Mit diesem Aufbau spielst du jede Partie die ersten Züge fast gleich. Ohne Theorie zu lernen."),
  intro: tr(l, "Das London-System. Der Aufbau, Zug für Zug."),
  main: [
    b("d4 d5", tr(l, "Wir starten mit dem Damenbauern.")),
    b("Bf4", tr(l, "Der Läufer kommt sofort raus, noch bevor e3 ihn einsperrt."), { arrows: ["f4-b8 idea"] }),
    b("Nf6 e3", tr(l, "e3 öffnet den Weg für den zweiten Läufer.")),
    b("c5 c3", tr(l, "Gegen c5 stützt c3 das Zentrum. Eine feste Pyramide."), { marks: ["c3 good", "d4 good", "e3 good"] }),
    b("Nc6 Nd2", tr(l, "Der Springer geht nach d2. So bleibt f3 frei für den anderen Springer.")),
    b("e6 Ngf3", tr(l, "Der zweite Springer kommt nach f3.")),
    b("Bd6 Bg3", tr(l, "Gegen den Läufertausch zieht Weiß nach g3 zurück. Die Bauern bleiben gesund."), { badge: "best" }),
  ],
  variations: [
    {
      from: 4,
      title: tr(l, "Achtung bei Dame b6"),
      kind: "other",
      beats: [
        b("Qb6", tr(l, "Dame b6 greift den Bauern b2 an."), { arrows: ["b6-b2 bad"] }),
        b("Qb3", tr(l, "Ganz ruhig: Dame b3 deckt b2 und bietet den Damentausch an."), { badge: "best", arrows: ["b3-b6 good"] }),
      ],
    },
  ],
  climax: null,
  takeaway: tr(l, "Erst die Läufer raus, dann die Bauernpyramide c3, d4, e3."),
  question: tr(l, "Spielst du London oder lieber e4?"),
});

const qga = (l: Lang): LessonPlan => ({
  id: "qga-b5-trap",
  name: tr(l, "Damengambit angenommen: die b5-Falle"),
  side: "white",
  hookTitle: tr(l, "Der Turm a8 *hängt*"),
  hookSay: tr(l, "Schwarz will den Gambitbauern behalten, und verliert dabei einen ganzen Turm oder eine Figur."),
  intro: tr(l, "Das angenommene Damengambit. Und warum Schwarz den Bauern nicht festhalten darf."),
  main: [
    b("d4 d5", tr(l, "Beide Seiten ziehen den Damenbauern.")),
    b("c4", tr(l, "Das Damengambit.")),
    b("dxc4", tr(l, "Schwarz nimmt den Bauern an.")),
    b("e3", tr(l, "e3 öffnet den Läufer, der c4 zurückholen will."), { badge: "best", arrows: ["f1-c4 idea"] }),
    b("b5", tr(l, "Schwarz will den Bauern mit b5 festhalten."), { badge: "mistake" }),
    b("a4", tr(l, "a4 greift die Bauernkette sofort an.")),
    b("c6 axb5 cxb5", tr(l, "Schwarz stützt mit c6, Weiß tauscht auf b5.")),
    b("Qf3", tr(l, "Dame f3. Die lange Diagonale ist offen, und der Turm a8 hängt."), { badge: "brilliant", arrows: ["f3-a8 bad"] }),
  ],
  variations: [],
  climax: { main: 7 },
  takeaway: tr(l, "Im Damengambit den Bauern c4 nicht um jeden Preis festhalten."),
  question: tr(l, "Nimmst du das Damengambit an?"),
  quiz: { after: 7, question: tr(l, "Wie gewinnt Weiß Material?"), options: ["Qf3", "Bxc4"], answer: 0 },
});

const scandi = (l: Lang): LessonPlan => ({
  id: "scandinavian",
  name: tr(l, "Skandinavisch in einer Minute"),
  side: "black",
  hookTitle: tr(l, "Gegen e4 sofort *angreifen*"),
  hookSay: tr(l, "Diese Eröffnung zwingt Weiß ab dem ersten Zug in deine Stellung."),
  intro: tr(l, "Die Skandinavische Verteidigung. Der Aufbau, Zug für Zug."),
  main: [
    b("e4 d5", tr(l, "Skandinavisch. Schwarz greift e4 sofort an.")),
    b("exd5 Qxd5", tr(l, "Die Dame schlägt zurück.")),
    b("Nc3", tr(l, "Weiß greift die Dame an und gewinnt dabei Zeit.")),
    b("Qa5", tr(l, "Die Dame geht nach a5. Dort steht sie sicher und zielt auf den Springer c3."), { arrows: ["a5-c3 idea"] }),
    b("d4 Nf6", tr(l, "Weiß nimmt das Zentrum, Schwarz entwickelt.")),
    b("Nf3 c6", tr(l, "c6 gibt der Dame einen Rückweg und deckt d5."), { marks: ["c6 good"] }),
    b("Bc4 Bf5", tr(l, "Der Läufer kommt vor die Bauern. Schwarz steht gesund und aktiv."), { badge: "best" }),
  ],
  variations: [
    {
      from: 3,
      title: tr(l, "Die ruhige Alternative"),
      kind: "other",
      beats: [b("Qd8", tr(l, "Auch Dame d8 ist möglich. Sicherer, aber passiver."))],
    },
  ],
  climax: null,
  takeaway: tr(l, "Nach Springer c3 die Dame nach a5, dann c6 und Läufer f5."),
  question: tr(l, "Spielst du gegen e4 lieber Skandinavisch oder e5?"),
});

export const LESSON_LIBRARY: LibraryLesson[] = [
  { id: "fried-liver", name: (l) => tr(l, "Zweispringerspiel: der Fegatello-Angriff"), pitch: (l) => tr(l, "Springeropfer auf f7, König muss aufs Brett"), side: "white", kind: "trap", plan: friedLiver },
  { id: "legal-trap", name: (l) => tr(l, "Die Légal-Falle"), pitch: (l) => tr(l, "Damenopfer und Matt mit drei Leichtfiguren"), side: "white", kind: "trap", plan: legal },
  { id: "scholars-mate-defence", name: (l) => tr(l, "Schäfermatt sicher abwehren"), pitch: (l) => tr(l, "Für Anfänger: f7 decken, Dame vertreiben"), side: "black", kind: "trap", plan: scholar },
  { id: "elephant-trap", name: (l) => tr(l, "Damengambit: die Elefantenfalle"), pitch: (l) => tr(l, "Schwarz gibt die Dame und gewinnt eine Figur"), side: "black", kind: "trap", plan: elephant },
  { id: "caro-kann-smothered", name: (l) => tr(l, "Caro-Kann: das Matt in sechs Zügen"), pitch: (l) => tr(l, "Richtiger Aufbau und ersticktes Matt auf d6"), side: "black", kind: "trap", plan: caro },
  { id: "englund-gambit", name: (l) => tr(l, "Englund-Gambit: die Falle mit Dame c1"), pitch: (l) => tr(l, "Bauernopfer gegen d4, Matt auf c1"), side: "black", kind: "trap", plan: englund },
  { id: "blackburne-shilling", name: (l) => tr(l, "Blackburne-Shilling: die Falle mit Springer d4"), pitch: (l) => tr(l, "Gegen Italienisch, endet mit ersticktem Matt"), side: "black", kind: "trap", plan: blackburne },
  { id: "stafford-gambit", name: (l) => tr(l, "Stafford-Gambit: Matt mit Läufer g4"), pitch: (l) => tr(l, "Damenopfer gegen die Fesselung auf g5"), side: "black", kind: "trap", plan: stafford },
  { id: "noahs-ark", name: (l) => tr(l, "Spanisch: die Arche-Noah-Falle"), pitch: (l) => tr(l, "Der Läufer b3 wird eingesperrt"), side: "black", kind: "trap", plan: noahsArk },
  { id: "qga-b5-trap", name: (l) => tr(l, "Damengambit angenommen: die b5-Falle"), pitch: (l) => tr(l, "Warum Schwarz den Bauern nicht festhalten darf"), side: "white", kind: "trap", plan: qga },
  { id: "london-system", name: (l) => tr(l, "London-System in einer Minute"), pitch: (l) => tr(l, "Ein Aufbau für jede Partie, plus Dame b6"), side: "white", kind: "system", plan: london },
  { id: "scandinavian", name: (l) => tr(l, "Skandinavisch in einer Minute"), pitch: (l) => tr(l, "Gegen e4 sofort angreifen, sicherer Aufbau"), side: "black", kind: "system", plan: scandi },
];
