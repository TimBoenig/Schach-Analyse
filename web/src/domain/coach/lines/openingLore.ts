// What Lucena knows about the openings: the idea, a plan for each side and the
// typical pitfall. Entries match on the name from the opening book (lower case,
// first hit wins, so the specific ones come before their family). Written by
// hand from general chess knowledge, not copied from a book.
import type { Pair } from "../pair";

export interface OpeningLoreEntry {
  /** Lower-case fragments of the book name. */
  match: readonly string[];
  idea: Pair;
  /** The plan for White and for Black. */
  white: Pair;
  black: Pair;
  /** The pitfall that catches players in this opening. */
  watch: Pair;
}

export const OPENING_LORE: readonly OpeningLoreEntry[] = [
  {
    match: ["najdorf"],
    idea: ["Die schärfste Sizilianisch-Variante: ...a6 hält den Springer von b5 fern und bereitet ...e5 oder ...b5 vor.", "The sharpest Sicilian: ...a6 keeps a knight off b5 and prepares ...e5 or ...b5."],
    white: ["Entwickle mit Le3 oder Lg5, rochiere lang und greife mit f3/g4 oder h4 am Königsflügel an.", "Develop with Be3 or Bg5, castle long and attack on the kingside with f3/g4 or h4."],
    black: ["Spiele am Damenflügel mit ...b5 und ...Lb7, oder halte mit ...e5 den Punkt d5 fest und konter in der Mitte.", "Play on the queenside with ...b5 and ...Bb7, or hold d5 with ...e5 and counter in the centre."],
    watch: ["Hier entscheidet das Tempo: Wer eine Figur zu langsam entwickelt, steht schnell unter Angriff.", "Tempo decides here: whoever develops one piece too slowly is quickly under attack."],
  },
  {
    match: ["dragon", "accelerated dragon"],
    idea: ["Schwarz fianchettiert den Läufer auf g7, und die lange Diagonale zielt auf Weiß' Damenflügel.", "Black fianchettoes the bishop on g7 and the long diagonal aims at White's queenside."],
    white: ["Rochiere lang, spiele f3 und Dd2, dann g4 und h4: ein Sturmangriff gegen den schwarzen König.", "Castle long, play f3 and Qd2, then g4 and h4: a pawn storm against the black king."],
    black: ["Tausche auf d4, besetze die c-Linie mit Türmen und opfere notfalls die Qualität auf c3.", "Trade on d4, put rooks on the c-file and sacrifice the exchange on c3 if needed."],
    watch: ["Beide Könige sind auf verschiedenen Seiten: Wer langsamer angreift, verliert das Rennen.", "The kings are on opposite sides: whoever attacks more slowly loses the race."],
  },
  {
    match: ["sicilian defense: smith-morra", "morra"],
    idea: ["Weiß opfert einen Bauern für Entwicklung und offene Linien.", "White sacrifices a pawn for development and open lines."],
    white: ["Entwickle schnell alle Figuren, setze Türme auf c1 und d1 und nutze den Rückstand der schwarzen Entwicklung.", "Develop all pieces quickly, put rooks on c1 and d1 and use Black's lag in development."],
    black: ["Nimm den Bauern, aber gib ihn bei Gelegenheit zurück und bringe den König mit ...e6 und ...Sf6 in Sicherheit.", "Take the pawn, but give it back when the chance comes and get the king safe with ...e6 and ...Nf6."],
    watch: ["Wer den Bauern gierig festhält und Figuren vergisst, verliert schnell auf der c- und d-Linie.", "Whoever greedily clings to the pawn and forgets the pieces loses quickly on the c- and d-files."],
  },
  {
    match: ["sicilian"],
    idea: ["Schwarz kämpft asymmetrisch um d4: Weiß hat mehr Raum in der Mitte, Schwarz mehr Spiel am Damenflügel.", "Black fights asymmetrically for d4: White has more space in the centre, Black more play on the queenside."],
    white: ["Entwickle mit d4 und Sf3, öffne die Mitte und greife den König an, bevor Schwarz am Damenflügel loslegt.", "Develop with d4 and Nf3, open the centre and attack the king before Black gets going on the queenside."],
    black: ["Tausche den c-Bauern gegen Weiß' d-Bauern, nutze die halboffene c-Linie und spiele auf dem Damenflügel.", "Trade the c-pawn for White's d-pawn, use the half-open c-file and play on the queenside."],
    watch: ["Die Stellungen sind scharf und konkret: Allgemeine Regeln helfen weniger als genaues Rechnen.", "The positions are sharp and concrete: general rules help less than precise calculation."],
  },
  {
    match: ["ruy lopez: berlin", "berlin"],
    idea: ["Die Berliner Mauer: Schwarz tauscht früh die Damen und steht im Endspiel sehr solide.", "The Berlin Wall: Black trades queens early and stands very solidly in the endgame."],
    white: ["Nutze den kleinen Raumvorteil am Königsflügel, bring den Springer nach e3 oder g3 und spiele auf Geduld.", "Use the small space edge on the kingside, bring the knight to e3 or g3 and play for patience."],
    black: ["Halte die Bauern zusammen, bring den König nach e8-d7 und nutze das Läuferpaar im offenen Endspiel.", "Keep the pawns together, bring the king via e8-d7 and use the bishop pair in the open ending."],
    watch: ["Das Endspiel ist nicht tot: Weiß kann mit Mehrheit am Königsflügel lange drücken.", "The endgame is not dead: White can press for a long time with the kingside majority."],
  },
  {
    match: ["ruy lopez", "spanish"],
    idea: ["Der Läufer auf b5 erhöht den Druck auf e5, und Weiß plant langsam c3 und d4.", "The bishop on b5 raises pressure on e5 and White slowly plans c3 and d4."],
    white: ["Rochiere, spiele c3 und d4 und bau im Zentrum auf. Der Läufer zieht sich nach c2 zurück.", "Castle, play c3 and d4 and build in the centre. The bishop retreats to c2."],
    black: ["Spiele ...a6 und ...Sf6, rochiere und stütze e5. Später ...d5 oder ...c5 als Befreiung.", "Play ...a6 and ...Nf6, castle and support e5. Later ...d5 or ...c5 as a freeing break."],
    watch: ["Nach Lxc6 und Sxe5 sieht e5 oft hängend aus: Prüfe, ob der Springer dort wirklich frei ist.", "After Bxc6 and Nxe5, e5 often looks loose: check whether the knight is really free there."],
  },
  {
    match: ["italian", "giuoco", "evans"],
    idea: ["Der Läufer auf c4 zielt auf f7, und beide Seiten entwickeln schnell.", "The bishop on c4 eyes f7 and both sides develop quickly."],
    white: ["Baue mit c3 und d3 ruhig auf, später d4 oder ein Königsflügelangriff. Prüfe jede Drohung auf f7.", "Build calmly with c3 and d3, later d4 or a kingside attack. Check every threat on f7."],
    black: ["Entwickle mit ...Sf6 und ...Lc5, rochiere früh und befreie dich mit ...d5, sobald es geht.", "Develop with ...Nf6 and ...Bc5, castle early and free yourself with ...d5 as soon as you can."],
    watch: ["Der Springerangriff Sg5 gegen f7 lockt: Wer ihn übersieht, verliert schnell Material.", "The knight strike Ng5 against f7 is tempting: whoever misses it loses material quickly."],
  },
  {
    match: ["scotch"],
    idea: ["Weiß öffnet sofort die Mitte mit d4 und gewinnt Raum, bevor Schwarz sich einrichtet.", "White opens the centre at once with d4 and gains space before Black settles."],
    white: ["Nach dem Abtausch auf d4 entwickle Lc4, rochiere und nutze den Raum. Spiele Sc3 und Sd5 für Druck.", "After the trade on d4 develop Bc4, castle and use the space. Play Nc3 and Nd5 for pressure."],
    black: ["Entwickle zügig mit ...Lc5 oder ...Sf6 und greife den Springer auf d4 an. Wenn möglich, besetze d5.", "Develop fast with ...Bc5 or ...Nf6 and hit the knight on d4. If possible, take d5."],
    watch: ["Die Damen kommen früh ins Spiel: Achte auf Abzugsangriffe auf der e-Linie.", "The queens come out early: watch for discovered attacks on the e-file."],
  },
  {
    match: ["petrov"],
    idea: ["Schwarz spiegelt Weiß' Zug und greift sofort den e4-Bauern an. Sehr solide.", "Black mirrors White and attacks the e4 pawn at once. Very solid."],
    white: ["Greife mit d4 an, tausche vorsichtig und nutze den kleinen Entwicklungsvorsprung. Vorsicht vor dem Bauerngewinn.", "Strike with d4, trade carefully and use the small lead in development. Beware of the pawn grab."],
    black: ["Nimm Weiß' Bauern erst, wenn es sicher ist. Tausche ab und baue eine feste Stellung. Remis ist dein Ziel.", "Take White's pawn only when it is safe. Trade down and build a firm position. A draw is your target."],
    watch: ["Wer auf e4 zu früh nimmt, landet in einer Fesselung auf der e-Linie.", "Whoever captures on e4 too early ends up in a pin on the e-file."],
  },
  {
    match: ["four knights", "three knights"],
    idea: ["Alle vier Springer sind früh entwickelt, die Stellung ist symmetrisch und solide.", "All four knights are developed early, the position is symmetrical and solid."],
    white: ["Entwickle Lb5 und rochiere. Dein kleiner Vorteil ist der Zug, nutze ihn mit d4 im richtigen Moment.", "Develop Bb5 and castle. Your small edge is the move; use it with d4 at the right moment."],
    black: ["Halte die Symmetrie, wenn sie dir nützt, und tausche Figuren ab. Ein Remis ist leicht erreichbar.", "Keep the symmetry while it helps you and trade pieces. A draw is easy to reach."],
    watch: ["Die Stellung wirkt ruhig, aber Fesselungen auf c3 und c6 entscheiden oft die Partie.", "The position looks quiet but pins on c3 and c6 often decide the game."],
  },
  {
    match: ["vienna"],
    idea: ["Weiß entwickelt den Springer auf c3 und behält f4 als Waffe, ohne sich festzulegen.", "White develops the knight to c3 and keeps f4 as a weapon without committing."],
    white: ["Spiele f4 im richtigen Moment, entwickle Lc4 und rochiere, um dann am Königsflügel zu stürmen.", "Play f4 at the right moment, develop Bc4 and castle, then storm on the kingside."],
    black: ["Antworte mit ...Sf6 und ...d5 im Zentrum. Wenn Weiß f4 spielt, reagiere in der Mitte.", "Reply with ...Nf6 and ...d5 in the centre. When White plays f4, react in the middle."],
    watch: ["f4 schwächt den weißen König: Schwarz kann mit ...Dh4+ gleich bestrafen, wenn die Stellung es erlaubt.", "f4 weakens the white king: Black can punish at once with ...Qh4+ if the position allows."],
  },
  {
    match: ["king's gambit", "danish", "latvian", "elephant"],
    idea: ["Ein Gambit aus der Romantik: Weiß opfert einen Bauern für Zentrum und offene f-Linie.", "A gambit from the romantic era: White sacrifices a pawn for the centre and the open f-file."],
    white: ["Entwickle schnell, nimm das Zentrum mit d4 und nutze die offene f-Linie. Zeit ist mehr wert als ein Bauer.", "Develop fast, take the centre with d4 and use the open f-file. Time is worth more than a pawn."],
    black: ["Nimm den Bauern, halte ihn mit ...g5 oder gib ihn für Tempo zurück, und bring den König in Sicherheit.", "Take the pawn, hold it with ...g5 or give it back for tempo, and get the king safe."],
    watch: ["Der schwarze König ist nach ...g5 lange unsicher. Alle Linien zum König öffnen sich schnell.", "After ...g5 the black king is unsafe for a long time. All lines to it open quickly."],
  },
  {
    match: ["bishop's opening", "center game", "ponziani", "king's knight", "king's pawn game", "king's pawn opening"],
    idea: ["Ein offenes Spiel mit 1.e4 e5, in dem beide Seiten flexible Entwicklungswege haben.", "An open game after 1.e4 e5 in which both sides have flexible ways to develop."],
    white: ["Besetze das Zentrum, entwickle Figuren zu aktiven Feldern und rochiere früh. Kein Hast, kein Tempo verschenken.", "Take the centre, develop pieces to active squares and castle early. No rush, no wasted tempo."],
    black: ["Verteidige e5 mit einer Figur und zieh ...Sf6 sowie ...d5 oder ...d6, je nachdem, wohin Weiß geht.", "Defend e5 with a piece and play ...Nf6 and ...d5 or ...d6 depending on where White goes."],
    watch: ["Früh gezogene Damen werden mit Tempo gejagt: Hol sie nicht zu früh heraus.", "Queens that come out early get chased with tempo: do not bring them out too soon."],
  },
  {
    match: ["philidor"],
    idea: ["Schwarz hält e5 mit ...d6 fest. Solide, aber etwas passiv.", "Black holds e5 with ...d6. Solid but a bit passive."],
    white: ["Nutze den Raumvorteil: d4, Lc4 und Dh5 sind typische Mittel. Greife früh an.", "Use the space edge: d4, Bc4 and Qh5 are typical tools. Attack early."],
    black: ["Entwickle ...Sf6 und ...Le7, rochiere und befreie mit ...exd4 oder ...c6. Bleib geduldig.", "Develop ...Nf6 and ...Be7, castle and free yourself with ...exd4 or ...c6. Stay patient."],
    watch: ["Der Läufer c8 wird leicht eingesperrt: Plane, wie er ins Spiel kommt.", "The c8 bishop is easily shut in: plan how it gets into the game."],
  },
  {
    match: ["french"],
    idea: ["Schwarz baut mit ...e6 und ...d5 eine feste Kette auf und kontert später an der Basis mit ...c5.", "Black builds a solid chain with ...e6 and ...d5 and counters at its base later with ...c5."],
    white: ["Raum am Königsflügel gewinnen: f4 und Sf3, oder e5 und c3/Sf3, um die Kette zu halten und anzugreifen.", "Gain space on the kingside: f4 and Nf3, or e5 and c3/Nf3 to hold the chain and attack."],
    black: ["Greife die Basis der weißen Kette mit ...c5 an und befreie den Läufer c8, der hinter e6 eingesperrt ist.", "Attack the base of White's chain with ...c5 and free the c8 bishop, which is shut in behind e6."],
    watch: ["Der schwarze Läufer auf c8 ist das Problem der Eröffnung: Wer ihn nie befreit, spielt mit einer Figur weniger.", "The black bishop on c8 is the problem of the opening: whoever never frees it plays a piece down."],
  },
  {
    match: ["caro-kann", "caro kann"],
    idea: ["Sehr solide: Schwarz bereitet ...d5 mit ...c6 vor, ohne den Läufer c8 einzusperren.", "Very solid: Black prepares ...d5 with ...c6 without shutting in the c8 bishop."],
    white: ["Gewinne Raum mit e5 oder greife mit Sc3 und Sf3 solide an. Vermeide frühe Überdehnung.", "Gain space with e5 or attack solidly with Nc3 and Nf3. Avoid early overextension."],
    black: ["Zieh den Läufer vor ...e6 heraus, tausche Weiß' aktive Figuren und spiele auf gesunde Bauernstruktur.", "Get the bishop out before ...e6, trade White's active pieces and play for a healthy pawn structure."],
    watch: ["Das Endspiel liegt Schwarz, aber ein passives Spiel im Mittelspiel kostet Material.", "The endgame suits Black, but passive play in the middlegame costs material."],
  },
  {
    match: ["scandinavian"],
    idea: ["Schwarz greift sofort mit ...d5 an, bringt die Dame früh heraus und tauscht Weiß' Zentrumsbauern.", "Black strikes at once with ...d5, brings the queen out early and trades White's centre pawn."],
    white: ["Entwickle mit Tempo auf die Dame: Sc3, d4, Sf3. Nutze den Entwicklungsvorsprung.", "Develop with tempo on the queen: Nc3, d4, Nf3. Use the lead in development."],
    black: ["Stelle die Dame auf a5 oder d6 auf, entwickle ...Sf6 und ...Lf5 und rochiere schnell.", "Put the queen on a5 or d6, develop ...Nf6 and ...Bf5 and castle quickly."],
    watch: ["Die Dame ist ein beliebtes Ziel: Jedes Tempo gegen sie ist wertvoll.", "The queen is a popular target: every tempo against her is valuable."],
  },
  {
    match: ["alekhine"],
    idea: ["Schwarz lockt Weiß' Bauern nach vorn, um sie später anzugreifen.", "Black lures White's pawns forward in order to attack them later."],
    white: ["Baue Raum mit e5, d4, c4 auf, aber halte die Bauern gedeckt. Der Vorrat ist groß, die Basis muss halten.", "Build space with e5, d4, c4 but keep the pawns covered. The space is big, the base must hold."],
    black: ["Greife die vorgeschobene Bauernkette von der Seite an: ...d6, ...c5 und ...Sc6.", "Attack the advanced pawn chain from the side: ...d6, ...c5 and ...Nc6."],
    watch: ["Weiß Bauernvorstoß kann eine Schwäche werden. Wer ihn zu weit treibt, verliert Material.", "White's pawn advance can become a weakness. Whoever pushes it too far loses material."],
  },
  {
    match: ["pirc", "modern defense", "robatsch"],
    idea: ["Schwarz lässt Weiß das Zentrum aufbauen und greift es später an, mit dem Läufer auf g7.", "Black lets White build the centre and attacks it later with the bishop on g7."],
    white: ["Bau ein großes Zentrum, entwickle e3 oder Le3, und stürme mit f4 oder h4 am Königsflügel.", "Build a big centre, develop e3 or Be3, and storm with f4 or h4 on the kingside."],
    black: ["Fianchettiere, rochiere und greife das Zentrum mit ...c5 oder ...e5 an, sobald es reif ist.", "Fianchetto, castle and attack the centre with ...c5 or ...e5 as soon as it is ripe."],
    watch: ["Schwarz steht eng. Ohne den Gegenstoß im Zentrum ist die Stellung bald überrannt.", "Black is cramped. Without the counter in the centre the position soon gets overrun."],
  },
  {
    match: ["queen's gambit declined", "tarrasch", "semi-slav", "slav"],
    idea: ["Schwarz hält d5 fest und baut eine solide Mitte, ohne den Bauern zu nehmen.", "Black holds d5 and builds a solid centre without taking the pawn."],
    white: ["Entwickle Sc3 und Sf3, spiele Lg5 oder Lf4 und lege Druck auf d5 mit cxd5 im richtigen Moment.", "Develop Nc3 and Nf3, play Bg5 or Bf4 and put pressure on d5 with cxd5 at the right moment."],
    black: ["Befreie den Läufer c8 vor ...e6 (Slawisch) oder spiele ...Sf6 und ...Le7, rochiere und befreie mit ...c5 oder ...e5.", "Free the c8 bishop before ...e6 (Slav) or play ...Nf6 and ...Be7, castle and free with ...c5 or ...e5."],
    watch: ["Der Läufer c8 bleibt in der Orthodoxen Variante lange passiv: Befreie ihn mit ...b6 oder ...c5.", "In the Orthodox set-up the c8 bishop stays passive for long: free it with ...b6 or ...c5."],
  },
  {
    match: ["queen's gambit accepted", "queen's gambit"],
    idea: ["Weiß bietet einen Bauern an, um das Zentrum zu gewinnen. Nimmt Schwarz ihn, kann Weiß ihn zurückholen.", "White offers a pawn to win the centre. If Black takes it, White can win it back."],
    white: ["Hol den Bauern mit e3 und Lxc4 zurück, entwickle schnell und besetze die Mitte mit e4.", "Win the pawn back with e3 and Bxc4, develop quickly and take the centre with e4."],
    black: ["Gib den Bauern zurück, wenn es nötig ist, und entwickle Figuren. Nutze ...c5 als Befreiung.", "Give the pawn back if needed and develop. Use ...c5 as the freeing break."],
    watch: ["Der Bauer c4 darf nicht um jeden Preis gehalten werden: Entwicklung geht vor Material.", "The c4 pawn must not be held at any price: development comes before material."],
  },
  {
    match: ["grünfeld", "grunfeld"],
    idea: ["Schwarz lässt Weiß ein großes Zentrum bauen und greift es von den Flanken an.", "Black lets White build a big centre and attacks it from the flanks."],
    white: ["Halte das Zentrum mit Sc3, e4, Sf3 und gewinne Raum. Tausche auf d5 und ziehe Figuren heran.", "Hold the centre with Nc3, e4, Nf3 and gain space. Trade on d5 and bring up pieces."],
    black: ["Greife d4 mit ...c5 und dem Läufer auf g7 an. Setze die Dame auf a5 und den Turm auf d8.", "Hit d4 with ...c5 and the bishop on g7. Put the queen on a5 and the rook on d8."],
    watch: ["Ein bewegliches Zentrum ist Stärke und Zielscheibe zugleich: Es muss ständig gedeckt sein.", "A mobile centre is strength and target at once: it must be covered all the time."],
  },
  {
    match: ["king's indian"],
    idea: ["Schwarz lässt Weiß das Zentrum aufbauen und greift es später mit ...e5 oder ...c5 an. Der Läufer g7 wartet.", "Black lets White build the centre and attacks it later with ...e5 or ...c5. The g7 bishop waits."],
    white: ["Gewinne Raum am Damenflügel mit c5 und b4, oder spiele f3 und g4 gegen den König.", "Gain space on the queenside with c5 and b4, or play f3 and g4 against the king."],
    black: ["Stürme am Königsflügel mit ...f5 und ...g5, während Weiß am Damenflügel spielt: ein Rennen.", "Storm on the kingside with ...f5 and ...g5 while White plays on the queenside: a race."],
    watch: ["Wer im Rennen langsamer ist, verliert. Zähle genau, bevor du eine Linie öffnest.", "Whoever is slower in the race loses. Count exactly before you open a line."],
  },
  {
    match: ["nimzo", "bogo-indian", "queen's indian"],
    idea: ["Schwarz kontrolliert e4 mit dem Läufer und stellt Weiß vor die Wahl: Doppelbauern oder Zentrum.", "Black controls e4 with the bishop and asks White to choose: doubled pawns or the centre."],
    white: ["Spiele a3 oder Dc2, um das Läuferpaar zu holen, und gewinne Raum mit e4.", "Play a3 or Qc2 to get the bishop pair and gain space with e4."],
    black: ["Tausche auf c3, wenn es Doppelbauern bringt, und besetze die Mitte mit ...d5 oder ...c5. Der Springer geht nach e4.", "Trade on c3 if it brings doubled pawns and take the centre with ...d5 or ...c5. The knight goes to e4."],
    watch: ["Das Läuferpaar ist wertvoll: Wer es leichtfertig tauscht, gibt seinen Vorteil her.", "The bishop pair is valuable: whoever trades it lightly gives up the edge."],
  },
  {
    match: ["catalan"],
    idea: ["Weiß fianchettiert den Läufer auf g2, der schwer auf die lange Diagonale wirkt.", "White fianchettoes the bishop on g2 where it works hard on the long diagonal."],
    white: ["Halte den Druck auf c6/b7 und a8, gewinne Bauern auf c4 zurück und baue langsam Vorteil auf.", "Keep up the pressure on c6/b7 and a8, win back the c4 pawn and build the advantage slowly."],
    black: ["Halte die Diagonale mit ...c6 oder ...Sbd7 dicht und befreie mit ...c5 oder ...b5.", "Close the diagonal with ...c6 or ...Nbd7 and free with ...c5 or ...b5."],
    watch: ["Der Läufer g2 wird oft unterschätzt: Wer die lange Diagonale öffnet, hat bald Probleme.", "The g2 bishop is often underestimated: whoever opens the long diagonal soon has problems."],
  },
  {
    match: ["london", "colle", "torre", "trompowsky", "jobava"],
    idea: ["Ein flexibles System: Läufer vor den Bauern, d4 und e3, fast immer dieselbe Aufstellung.", "A flexible system: bishop out before the pawns, d4 and e3, almost always the same set-up."],
    white: ["Entwickle Lf4, e3, Sf3, c3, Ld3 und rochiere. Dann spiele Se5 oder e4 und greife an.", "Develop Bf4, e3, Nf3, c3, Bd3 and castle. Then play Ne5 or e4 and attack."],
    black: ["Greife das Zentrum früh mit ...c5 und ...Db6 an. Ziel ist, die Stellung nicht passiv werden zu lassen.", "Attack the centre early with ...c5 and ...Qb6. The aim is not to let the position become passive."],
    watch: ["Der Bauer b2 hängt oft nach ...Db6: Deck ihn rechtzeitig mit Dc1 oder Dd2.", "The b2 pawn often hangs after ...Qb6: cover it in time with Qc1 or Qd2."],
  },
  {
    match: ["dutch"],
    idea: ["Schwarz kontrolliert e4 mit ...f5 und spielt auf Gegenangriff statt Symmetrie.", "Black controls e4 with ...f5 and plays for counter-attack instead of symmetry."],
    white: ["Ziele auf die geschwächte Diagonale a2-g8, spiele Lg5 und Dd3, und nutze e4 für den Durchbruch.", "Aim at the weakened diagonal a2-g8, play Bg5 and Qd3, and use e4 as the break."],
    black: ["Setze den Springer auf e4, fianchettiere oder spiele ...d5 und stürme am Königsflügel.", "Put a knight on e4, fianchetto or play ...d5 and storm on the kingside."],
    watch: ["Der Zug ...f5 schwächt den eigenen König. Wer ungenau spielt, verliert auf der Diagonale zu g8.", "The move ...f5 weakens your own king. Whoever plays inexactly loses on the diagonal to g8."],
  },
  {
    match: ["benoni", "benko"],
    idea: ["Schwarz gibt die Mitte auf und baut Druck am Damenflügel auf, mit einer offenen b- und a-Linie.", "Black gives up the centre and builds pressure on the queenside with open b- and a-files."],
    white: ["Halte das Zentrum mit e4 und d5 zusammen und blocke den Damenflügel. Spiele Lf4 und Sd2 kompakt.", "Hold the centre together with e4 and d5 and block the queenside. Play Bf4 and Nd2 compactly."],
    black: ["Nutze die halboffene c-, b- und e-Linie. Spiele ...b5 oder ...e6 und greife den Bauern d5 an.", "Use the half-open c-, b- and e-files. Play ...b5 or ...e6 and attack the d5 pawn."],
    watch: ["Der Bauernvorstoß e5 kann für Weiß entscheiden: Prüfe ihn jeden Zug.", "The pawn break e5 can decide for White: check it every move."],
  },
  {
    match: ["english", "réti", "reti", "zukertort", "king's indian attack", "bird", "nimzo-larsen", "polish", "hungarian", "catalan opening", "formation"],
    idea: ["Weiß kontrolliert das Zentrum von der Flanke aus, ohne sofort Bauern in die Mitte zu stellen.", "White controls the centre from the flank without putting pawns there at once."],
    white: ["Fianchettiere, bringe Springer nach f3 und c3, und greife die Mitte erst später mit d4 oder e4 an.", "Fianchetto, bring knights to f3 and c3 and strike the centre later with d4 or e4."],
    black: ["Besetze das Zentrum, wenn Weiß es dir überlässt, mit ...e5 oder ...d5, aber bleib in der Entwicklung nicht zurück.", "Take the centre when White leaves it to you with ...e5 or ...d5, but do not fall behind in development."],
    watch: ["Die Stellungen wechseln leicht ineinander: Prüfe immer, in welche Eröffnung du gerade geraten bist.", "The positions change into each other easily: always check which opening you have just reached."],
  },
  {
    match: ["amazon", "grob", "sodium", "global", "van't kruijs", "saragossa", "barnes", "clemenz", "mieses", "anderssen", "creepy", "bongcloud", "hippopotamus", "lemming", "owen", "st. george", "borg", "orangutan", "wade", "rat defense", "mexican"],
    idea: ["Eine ungewöhnliche Eröffnung abseits der Hauptwege. Es gibt wenig Theorie, also zählen gesunde Grundsätze.", "An unusual opening off the main roads. There is little theory, so sound principles count."],
    white: ["Spiel nach den Grundsätzen: Mitte besetzen, Figuren entwickeln, früh rochieren.", "Play by the principles: take the centre, develop pieces, castle early."],
    black: ["Bestrafe Unregelmäßigkeiten ruhig: besetze die Mitte, entwickle alles und rochiere, bevor du angreifst.", "Punish irregularities calmly: take the centre, develop everything and castle before you attack."],
    watch: ["Verblüffende Züge gewinnen nur, wenn der Gegner mitmacht. Bleib bei deinen Grundsätzen.", "Surprising moves only win if the opponent plays along. Stay with your principles."],
  },
];

/** Said about the family when no entry matches the book name, by ECO letter. */
export const ECO_FAMILY: Record<string, Pair> = {
  A: ["Eine Flanken- oder Nebeneröffnung: Weiß kontrolliert das Zentrum erst indirekt.", "A flank or irregular opening: White controls the centre indirectly at first."],
  B: ["Ein Halboffenes Spiel nach 1.e4: Schwarz antwortet asymmetrisch und kämpft um das Zentrum.", "A semi-open game after 1.e4: Black replies asymmetrically and fights for the centre."],
  C: ["Ein offenes Spiel oder die Französische Verteidigung: Beide Seiten besetzen die Mitte mit Bauern.", "An open game or the French: both sides take the centre with pawns."],
  D: ["Ein geschlossenes Spiel nach 1.d4 d5: Der Kampf geht um das Zentrum und die Felder c4 und e4.", "A closed game after 1.d4 d5: the fight is over the centre and the squares c4 and e4."],
  E: ["Eine indische Verteidigung: Schwarz lässt Weiß die Mitte und greift sie mit Figuren an.", "An Indian defence: Black lets White have the middle and attacks it with pieces."],
};
