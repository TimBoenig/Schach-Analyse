// Classic endgame positions every club player should be able to play out
// against the engine. The goals are checked against the engine in
// tests/training/basics.test.ts:
// every "mate"/"promote" position is a forced win, every "hold" position a draw.
// The lessons are grouped into the chapters of the endgame school (#/training/endspiele).

import type { PlayoutExercise } from "./exercises";
import { t } from "../../i18n";

const basic = (
  key: string,
  title: string,
  fen: string,
  goal: PlayoutExercise["goal"],
  maxMoves: number,
  text: string,
): PlayoutExercise => ({
  id: `b:${key}`,
  kind: "playout",
  category: "basics",
  title,
  fen,
  goal,
  max_moves: maxMoves,
  text,
});

export interface EndgameChapter {
  key: string;
  title: string;
  about: string;
  lessons: PlayoutExercise[];
}

export const ENDGAME_CHAPTERS: EndgameChapter[] = [
  {
    key: "mates",
    title: t("Grundmatts"),
    about: t("Der König allein gegen deine Figuren. Wer diese Matts sicher setzt, verschenkt keine gewonnene Partie mehr."),
    lessons: [
      basic(
        "kqk",
        t("Matt mit der Dame"),
        "8/8/8/4k3/8/8/8/4K2Q w - - 0 1",
        "mate",
        12,
        t("Setze in höchstens 12 Zügen matt. Enge den König mit der Dame ein (Springerabstand) und hole deinen König dazu. Vorsicht vor Patt!"),
      ),
      basic(
        "krrk",
        t("Treppenmatt mit zwei Türmen"),
        "8/8/8/4k3/8/8/8/R3K2R w - - 0 1",
        "mate",
        15,
        t("Die Türme drängen den König abwechselnd Reihe für Reihe an den Rand. Matt in höchstens 15 Zügen."),
      ),
      basic(
        "krk",
        t("Matt mit dem Turm"),
        "8/8/8/4k3/8/8/8/R3K3 w - - 0 1",
        "mate",
        25,
        t("Der Turm schneidet den König ab, dein König nimmt die Opposition ein. Matt in höchstens 25 Zügen."),
      ),
      basic(
        "2b",
        t("Matt mit zwei Läufern"),
        "8/8/8/4k3/8/8/8/2B1KB2 w - - 0 1",
        "mate",
        30,
        t("Die Läufer stehen nebeneinander und bilden eine Wand, die der König nicht überschreiten kann. Dränge ihn mit König und Läufern in eine Ecke. Matt in höchstens 30 Zügen."),
      ),
    ],
  },
  {
    key: "pawns",
    title: t("Bauernendspiele"),
    about: t("Opposition, Quadrat und Durchbruch: die Regeln, die entscheiden, ob ein Bauer zur Dame wird."),
    lessons: [
      basic(
        "square",
        t("Die Quadratregel"),
        "8/8/8/8/P7/8/8/3k3K w - - 0 1",
        "promote",
        6,
        t("Denk dir ein Quadrat vom Bauern bis zur Grundreihe. Kommt der gegnerische König nicht hinein, läuft der Bauer allein durch. Prüfe es und verwandle."),
      ),
      basic(
        "kpk-6th",
        t("Bauernendspiel: König vor dem Bauern"),
        "4k3/8/4K3/4P3/8/8/8/8 w - - 0 1",
        "promote",
        8,
        t("Steht dein König vor dem Bauern auf der 6. Reihe, gewinnst du immer. Bringe den Bauern sicher zur Dame."),
      ),
      basic(
        "kpk-tempo",
        t("Opposition mit Reservetempo"),
        "8/8/4k3/8/8/4K3/4P3/8 w - - 0 1",
        "promote",
        15,
        t("Gehe mit dem König voran und nutze den Bauernzug als Reservetempo, um die Opposition zu gewinnen. Mach eine Dame daraus."),
      ),
      basic(
        "fernopp",
        t("Fernopposition"),
        "4k3/8/8/8/4PK2/8/8/8 b - - 0 1",
        "hold",
        10,
        t("Du verteidigst mit Schwarz. Nur ein Königszug hält Remis: Stell dich so, dass du immer genau gegenüber treten kannst, sobald der weiße König vorrückt. Halte 10 Züge."),
      ),
      basic(
        "edge",
        t("Randbauer: ab in die Ecke"),
        "6k1/8/8/7P/6K1/8/8/8 b - - 0 1",
        "hold",
        8,
        t("Du verteidigst mit Schwarz. Gegen einen Randbauern reicht es, mit dem König in die Ecke zu kommen: dort bist du patt oder der Bauer kommt nicht durch. Halte 8 Züge."),
      ),
      basic(
        "breakthrough",
        t("Der Bauerndurchbruch"),
        "8/ppp5/8/PPP5/8/7k/8/7K w - - 0 1",
        "promote",
        7,
        t("Drei gegen drei, und trotzdem kommt einer durch: Opfere zwei Bauern in der richtigen Reihenfolge, damit der dritte freie Bahn hat. Fang in der Mitte an."),
      ),
      basic(
        "outside",
        t("Der entfernte Freibauer"),
        "8/5pk1/6p1/8/P7/6P1/5PK1/8 w - - 0 1",
        "promote",
        22,
        t("Dein a-Bauer ist weit weg vom gegnerischen König. Lauf los: Entweder er kommt durch, oder der König muss ihn holen und gibt dafür seine Bauern am anderen Flügel auf."),
      ),
      basic(
        "reti",
        t("Rétis Wunder"),
        "7K/8/k1P5/7p/8/8/8/8 w - - 0 1",
        "hold",
        7,
        t("Sieht verloren aus: Der schwarze Bauer ist weg, dein eigener wird gefangen. Lauf mit dem König schräg, so verfolgst du zwei Ziele mit einem Zug. Halte das Remis."),
      ),
    ],
  },
  {
    key: "rooks",
    title: t("Turmendspiele"),
    about: t("Das häufigste Endspiel überhaupt. Lucena gewinnt, Philidor hält, und der Rest baut darauf auf."),
    lessons: [
      basic(
        "lucena",
        t("Lucena-Stellung (Brückenbau)"),
        "1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1",
        "promote",
        15,
        t("Die wichtigste Gewinnstellung im Turmendspiel: Bringe den Turm auf die 4. Reihe, baue eine Brücke gegen die Schachs und verwandle den Bauern."),
      ),
      basic(
        "philidor",
        t("Philidor-Verteidigung"),
        "4k3/8/r7/4PK2/8/8/8/4R3 b - - 0 1",
        "hold",
        15,
        t("Du verteidigst mit Schwarz. Halte den Turm auf der 6. Reihe (von dir aus die dritte), bis der Bauer vorrückt – dann gib Schachs von hinten. Halte 15 Züge das Remis."),
      ),
      basic(
        "cutoff",
        t("König abschneiden"),
        "8/8/8/8/5k2/8/3P4/3KR3 w - - 0 1",
        "promote",
        18,
        t("Dein Turm sperrt die e-Linie, der schwarze König kommt nicht vor den Bauern. Rücke mit dem Bauern vor und verwandle ihn."),
      ),
      basic(
        "gpawn",
        t("Passive Verteidigung gegen den Springerbauern"),
        "1r4k1/R7/6PK/8/8/8/8/8 b - - 0 1",
        "hold",
        10,
        t("Du verteidigst mit Schwarz. Gegen einen Bauern auf der g- oder b-Linie darf der Turm passiv auf der Grundreihe bleiben: Weiß fehlt der Platz, um dich von der anderen Seite zu umgehen. Halte 10 Züge."),
      ),
      basic(
        "vancura",
        t("Vancura-Verteidigung"),
        "R7/6k1/P4r2/1K6/8/8/8/8 b - - 0 1",
        "hold",
        12,
        t("Du verteidigst mit Schwarz. Der weiße Turm steht unglücklich vor seinem Randbauern. Greife den Bauern von der Seite an und gib dem König Schachs von der Seite, sobald er ihn deckt. Halte 12 Züge."),
      ),
      basic(
        "connected",
        t("Zwei verbundene Freibauern schlagen den Turm"),
        "8/8/PP6/8/8/7r/8/k5K1 w - - 0 1",
        "promote",
        6,
        t("Stehen zwei verbundene Freibauern auf der 6. Reihe, kann ein Turm allein sie nicht mehr aufhalten. Zieh den richtigen Bauern vor und hol dir die Dame."),
      ),
    ],
  },
  {
    key: "pieces",
    title: t("Dame und Leichtfiguren"),
    about: t("Wann die Dame gegen einen Bauern gewinnt, und welche Festungen selbst mit Material weniger halten."),
    lessons: [
      basic(
        "qvp",
        t("Dame gegen Bauer auf der 7. Reihe"),
        "8/8/6K1/8/1Q6/8/3pk3/8 w - - 0 1",
        "mate",
        25,
        t("Zwinge den König mit Schachs vor seinen eigenen Bauern. Jedes Mal, wenn er dort steht, kommt dein König einen Schritt näher. Gewinne den Bauern und setze in höchstens 25 Zügen matt."),
      ),
      basic(
        "qvc",
        t("Dame gegen Läuferbauer: die Patt-Rettung"),
        "7K/8/8/8/8/1Q6/2p5/1k6 b - - 0 1",
        "hold",
        10,
        t("Du verteidigst mit Schwarz. Gegen einen Läufer- oder Randbauern auf der 7. Reihe gewinnt die Dame oft nicht: Geh in die Ecke. Schlägt die Dame den Bauern, bist du patt. Halte 10 Züge."),
      ),
      basic(
        "wrongb",
        t("Der falsche Läufer"),
        "7k/8/8/7P/6K1/3B4/8/8 b - - 0 1",
        "hold",
        10,
        t("Du verteidigst mit Schwarz. Der Läufer beherrscht das Umwandlungsfeld des Randbauern nicht. Bleib einfach in der Ecke, dann kann dich niemand vertreiben. Halte 10 Züge."),
      ),
      basic(
        "oppb",
        t("Ungleichfarbige Läufer: die Blockade"),
        "8/4k3/3b4/3P1P2/4K3/8/4B3/8 b - - 0 1",
        "hold",
        12,
        t("Du verteidigst mit Schwarz und hast zwei Bauern weniger. Trotzdem Remis: Dein Läufer und dein König halten die dunklen Felder vor den Bauern, an denen der weiße Läufer nie mithelfen kann. Halte 12 Züge."),
      ),
    ],
  },
  {
    key: "master",
    title: t("Meisterprüfung"),
    about: t("Drei Stellungen, an denen auch starke Spieler scheitern. Wer sie löst, darf sich Endspielkönig nennen."),
    lessons: [
      basic(
        "saavedra",
        t("Die Saavedra-Studie"),
        "8/8/1KP5/3r4/8/8/8/k7 w - - 0 1",
        "promote",
        10,
        t("Eine der berühmtesten Stellungen der Schachgeschichte. Lauf mit dem König den Schachs davon, ohne den Bauern zu verlieren, und überlege am Ende genau, in welche Figur du umwandelst: Eine Dame kann zum Patt führen."),
      ),
      basic(
        "qvr",
        t("Dame gegen Turm"),
        "1k6/1r6/2K5/Q7/8/8/8/8 w - - 0 1",
        "mate",
        20,
        t("König und Turm stehen eng zusammen am Rand. Mit einem Schach gewinnst du nichts: Gib den Zug mit einem Damenmanöver ab, dann muss sich der Turm vom König entfernen und geht durch eine Gabel verloren. Matt in höchstens 20 Zügen."),
      ),
      basic(
        "bn",
        t("Matt mit Läufer und Springer"),
        "8/8/8/4k3/8/8/8/4KBN1 w - - 0 1",
        "mate",
        45,
        t("Das schwerste Grundmatt. Matt geht nur in einer Ecke von der Farbe deines Läufers. Dränge den König an den Rand und treibe ihn dann mit dem Springer im W-Manöver in die richtige Ecke. Höchstens 45 Züge."),
      ),
    ],
  },
];

export const BASIC_ENDGAMES: PlayoutExercise[] = ENDGAME_CHAPTERS.flatMap((c) => c.lessons);

/** Titles on the way through the school, lowest first; the last one needs every lesson. */
export const ENDGAME_RANKS = [t("Bauer"), t("Springer"), t("Läufer"), t("Turm"), t("Dame"), t("Endspielkönig")];

export interface SchoolState {
  solved: number;
  total: number;
  /** Index into ENDGAME_RANKS. */
  rank: number;
  /** Lessons still missing for the next rank; 0 at the top. */
  toNext: number;
  /** First lesson never solved, in school order. */
  next: PlayoutExercise | null;
  chapters: { chapter: EndgameChapter; solved: number }[];
}

/** Where the player stands in the school; a lesson counts once it was solved at least once. */
export function schoolState(progress: Record<string, { solved: number } | undefined>): SchoolState {
  const done = (e: PlayoutExercise) => (progress[e.id]?.solved ?? 0) > 0;
  const chapters = ENDGAME_CHAPTERS.map((chapter) => ({ chapter, solved: chapter.lessons.filter(done).length }));
  const total = BASIC_ENDGAMES.length;
  const solved = chapters.reduce((n, c) => n + c.solved, 0);
  const top = ENDGAME_RANKS.length - 1;
  // Rank r needs r fifths of all lessons, the top rank all of them.
  const need = (r: number) => Math.ceil((r * total) / top);
  let rank = 0;
  while (rank < top && solved >= need(rank + 1)) rank += 1;
  return { solved, total, rank, toNext: rank < top ? need(rank + 1) - solved : 0, next: BASIC_ENDGAMES.find((e) => !done(e)) ?? null, chapters };
}
