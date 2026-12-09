// Lucena around the moves: greeting, how the game stands, her own moves,
// hints, take-backs and the end of the game. First person, as the opponent.
import type { Pool } from "../pair";

export const GREETING: Record<string, Pool> = {
  white: [
    ["Du hast Weiß, du beginnst. Zeig mir, was du kannst - ich sage dir nach jedem Zug, wie er war.", "You have White, you start. Show me what you can do - I will tell you after every move how it was."],
    ["Schön, dass du da bist. Du ziehst zuerst. Ich schaue zu und kommentiere ehrlich.", "Good to see you. You move first. I will watch and comment honestly."],
    ["Weiß gehört dir. Fang mit etwas an, das du kennst, und lass uns zusammen schauen, wohin es führt.", "White is yours. Start with something you know and let us see together where it leads."],
    ["Los geht es! Ich spiele fair, ich erkläre alles, und du darfst jederzeit um einen Tipp bitten.", "Here we go! I play fair, I explain everything, and you can ask for a hint at any time."],
    ["Bereit? Dann eröffne. Ich bin gespannt, was du dir vorgenommen hast.", "Ready? Then open. I am curious what you have planned."],
    ["Du hast den ersten Zug. Mach dir keinen Stress, wir haben alle Zeit der Welt zum Lernen.", "You have the first move. No stress, we have all the time in the world to learn."],
  ],
  black: [
    ["Ich habe Weiß und beginne. Du antwortest, und ich sage dir nach jedem Zug, wie er war.", "I have White and start. You reply, and I tell you after every move how it was."],
    ["Du hast Schwarz, das ist die Seite der Konterspieler. Ich fange an, und du zeigst mir Antworten.", "You have Black, the side of counter-punchers. I start and you show me answers."],
    ["Ich eröffne. Beobachte genau, was ich vorhabe, und finde die passende Antwort.", "I open. Watch closely what I plan and find the fitting answer."],
    ["Dann will ich mal. Mit Schwarz hast du den Vorteil, zu sehen, was ich tue.", "Here goes. With Black you have the advantage of seeing what I do."],
    ["Schwarz zu spielen heißt reagieren. Das ist eine gute Übung. Los geht's.", "Playing Black means reacting. That is good practice. Here we go."],
    ["Ich ziehe zuerst, du folgst. Du darfst jederzeit um einen Tipp bitten.", "I move first, you follow. You may ask for a hint at any time."],
  ],
};

/** How the game stands, said every now and then. Key = evaluation from the player's view. */
export const STATUS: Record<string, Pool> = {
  winning: [
    ["Du stehst klar auf Gewinn. Jetzt zählt Genauigkeit, keine Show.", "You are clearly winning. Now accuracy counts, not show."],
    ["Die Stellung gehört dir. Bring sie sicher nach Hause.", "The position is yours. Bring it home safely."],
    ["Ich stehe unter Druck, das gebe ich zu. Aber noch bin ich nicht weg.", "I am under pressure, I admit it. But I am not gone yet."],
    ["Große Vorteile verschwinden schneller, als man denkt. Bleib wachsam.", "Big advantages disappear faster than you think. Stay alert."],
  ],
  better: [
    ["Du stehst etwas besser. Halte den Druck, aber überreize nicht.", "You are slightly better. Keep the pressure, but do not overreach."],
    ["Die Stellung gefällt mir für dich ein Stück mehr als für mich. Mach weiter so.", "I like the position a bit more for you than for me. Keep going."],
    ["Ein kleiner Vorteil für dich. Vereinfachen könnte jetzt der Weg sein.", "A small edge for you. Simplifying could be the way now."],
    ["Du hast die besseren Chancen. Such nach einem Plan, nicht nur nach Zügen.", "You have the better chances. Look for a plan, not just moves."],
  ],
  equal: [
    ["Ausgeglichen. Jetzt entscheidet, wer den besseren Plan hat.", "Equal. Now it comes down to who has the better plan."],
    ["Gleichstand auf dem Brett. Jeder Fehler wird hier sofort bestraft.", "Level on the board. Every mistake gets punished at once here."],
    ["Die Stellung ist im Gleichgewicht. Gut gespielt von uns beiden.", "The position is balanced. Well played by both of us."],
    ["Es ist offen. Die nächsten Züge entscheiden, wohin sich die Waage neigt.", "It is open. The next moves decide which way the scales tip."],
  ],
  worse: [
    ["Ich habe leichte Vorteile, aber du kannst jederzeit zurückschlagen. Suche Gegenspiel.", "I have a slight edge, but you can strike back at any time. Look for counterplay."],
    ["Du stehst etwas schlechter. Halte die Stellung zusammen und warte auf meine Fehler.", "You are slightly worse. Hold the position together and wait for my mistakes."],
    ["Ein bisschen Druck auf deiner Seite. Tausche, was dir hilft, und bleib kompakt.", "A bit of pressure on your side. Trade what helps you and stay compact."],
    ["Es wird zäh für dich. Aber zähe Stellungen kann man halten.", "It is getting tough for you. But tough positions can be held."],
  ],
  losing: [
    ["Ich stehe deutlich besser. Such nach Tricks, nach Dauerschach, nach allem, was Probleme macht.", "I am clearly better. Look for tricks, for perpetual check, for anything that causes problems."],
    ["Das wird schwer für dich. Aber ich schenke nichts, also gib auch du nichts her.", "This is getting hard for you. But I give nothing away, so do not give up either."],
    ["Jetzt lohnt es sich, sorgfältig zu verteidigen. Jeder Fehler von mir wäre ein Geschenk.", "Now it pays to defend carefully. Any mistake of mine would be a gift."],
    ["Die Stellung ist schlecht, aber nicht hoffnungslos. Mach es mir so schwer wie möglich.", "The position is bad but not hopeless. Make it as hard for me as possible."],
  ],
};

/** What Lucena says about her own move, by the idea behind it. {san} is her move. */
export const OWN_MOVE: Record<string, Pool> = {
  develop: [
    ["Ich entwickle mit {san}. Jede Figur soll mitspielen.", "I develop with {san}. Every piece should join the game."],
    ["{san} bringt eine Figur ins Spiel. Standard, aber wirksam.", "{san} brings a piece into play. Standard but effective."],
    ["Entwicklung zuerst: {san}.", "Development first: {san}."],
    ["Mit {san} mache ich Platz für die Rochade.", "With {san} I make room for castling."],
  ],
  castle: [
    ["Ich rochiere. Mein König ist in Sicherheit, und der Turm kommt ins Spiel.", "I castle. My king is safe and the rook enters the game."],
    ["Rochade! Erst Sicherheit, dann Angriff.", "Castling! Safety first, then attack."],
  ],
  centerPawn: [
    ["{san} besetzt das Zentrum. Ich will Raum für meine Figuren.", "{san} takes the centre. I want room for my pieces."],
    ["Ein Bauer in die Mitte: {san}. Das ist der klassische Weg.", "A pawn to the centre: {san}. That is the classic way."],
    ["Mit {san} kämpfe ich um die Mitte.", "With {san} I fight for the centre."],
  ],
  attack: [
    ["Mit {san} greife ich an. Schau, was ich bedrohe.", "With {san} I attack. Look at what I threaten."],
    ["{san} stellt eine Frage. Hast du eine gute Antwort?", "{san} asks a question. Do you have a good answer?"],
    ["Jetzt wird es konkret: {san} droht etwas.", "Now it gets concrete: {san} threatens something."],
    ["{san} setzt dich unter Druck. Prüfe genau, was du verteidigen musst.", "{san} puts you under pressure. Check carefully what you have to defend."],
  ],
  capture: [
    ["Ich nehme mit {san} Material. Schau, ob du zurückschlagen kannst.", "I take material with {san}. See whether you can recapture."],
    ["{san} - ein Tausch. Prüfe, wer am Ende besser steht.", "{san} - a trade. Check who is better off in the end."],
    ["Geschlagen. {san} gehört jetzt mir, wenn du nicht aufpasst.", "Captured. {san} is mine now if you are not careful."],
  ],
  check: [
    ["Schach! {san} zwingt dich zu einer Antwort.", "Check! {san} forces you to answer."],
    ["{san} gibt Schach. Mal sehen, wie du es abwehrst.", "{san} gives check. Let us see how you parry it."],
  ],
  retreat: [
    ["Ein Rückzug mit {san}. Manchmal ist das der klügste Zug.", "A retreat with {san}. Sometimes that is the wisest move."],
    ["{san} - ich ziehe die Figur zurück, bevor sie ein Problem wird.", "{san} - I pull the piece back before it becomes a problem."],
  ],
  rookFile: [
    ["Mein Turm geht mit {san} auf die Linie. Türme lieben offene Linien.", "My rook goes to the file with {san}. Rooks love open files."],
    ["{san}: Der Turm bekommt Druck auf die Linie.", "{san}: the rook gets pressure on the file."],
  ],
  centralPiece: [
    ["{san} stellt eine Figur ins Zentrum. Von dort wirkt sie auf viele Felder.", "{san} puts a piece in the centre. From there it covers many squares."],
    ["Zentralisierung mit {san}. Dort ist die Figur am stärksten.", "Centralisation with {san}. The piece is strongest there."],
  ],
  king: [
    ["{san} - im Endspiel wird der König zur Kampffigur.", "{san} - in the endgame the king becomes a fighting piece."],
    ["Mein König geht mit {san} in die Mitte. Jetzt ist er stark.", "My king heads to the centre with {san}. Now he is strong."],
  ],
  promote: [
    ["Ich wandle um. Ab jetzt wird es für dich eng.", "I promote. It gets tight for you from here."],
    ["{san} - der Bauer erreicht die letzte Reihe.", "{san} - the pawn reaches the last rank."],
  ],
  quiet: [
    ["{san} - ein ruhiger Verbesserungszug.", "{san} - a quiet improving move."],
    ["Ich warte mit {san} ab und verbessere meine Stellung.", "I wait with {san} and improve my position."],
    ["Mit {san} bereite ich etwas vor.", "With {san} I prepare something."],
    ["{san}. Nicht spektakulär, aber nützlich.", "{san}. Not spectacular, but useful."],
    ["Ich verstärke mit {san} meine Stellung Stück für Stück.", "I strengthen my position piece by piece with {san}."],
  ],
  mercy: [
    ["Ich spiele hier nicht die schärfste Fortsetzung. Du sollst deine Chance bekommen.", "I am not playing the sharpest continuation here. You should get your chance."],
    ["Ein bisschen Spielraum für dich: Ich nehme nicht den härtesten Zug.", "A bit of room for you: I do not take the hardest move."],
  ],
  best: [
    ["Hier gibt es nur einen guten Zug, und ich spiele ihn: {san}.", "There is only one good move here and I play it: {san}."],
    ["{san} ist hier mein stärkster Zug.", "{san} is my strongest move here."],
  ],
  trap: [
    ["Schau genau hin - {san} stellt dir eine kleine Falle.", "Look closely - {san} sets you a little trap."],
    ["{san} sieht harmlos aus. Prüfe, ob du darauf vorbereitet bist.", "{san} looks harmless. Check whether you are prepared."],
  ],
};

/** Reaction of Lucena when the player's reply hurts her, after her own move. */
export const OWN_HURT: Record<string, Pool> = {
  bigLoss: [
    ["Das tat weh, gut gemacht. Mein Gegenzug war zu leichtsinnig.", "That hurt, well done. My last move was too careless."],
    ["Da habe ich nicht aufgepasst. Du hast es sofort bestraft.", "I was not paying attention. You punished it at once."],
    ["Oh. Das habe ich unterschätzt. Respekt!", "Oh. I underestimated that. Respect!"],
  ],
};

export const HINT: Record<string, Pool> = {
  given: [
    ["Schau auf den Pfeil. Das ist die Idee, die ich hier sehe.", "Look at the arrow. That is the idea I see here."],
    ["Ein Hinweis: Dieser Zug hat die besten Chancen. Überleg, warum.", "A hint: this move has the best chances. Think about why."],
    ["Hier ist mein Vorschlag. Versuch, den Grund dahinter zu verstehen.", "Here is my suggestion. Try to understand the reason behind it."],
    ["Der Pfeil zeigt den stärksten Zug. Es lohnt sich zu fragen, was er bewirkt.", "The arrow shows the strongest move. It is worth asking what it achieves."],
    ["Gern geholfen. Aber versuch beim nächsten Mal, ihn selbst zu finden.", "Glad to help. But try to find it yourself next time."],
  ],
  thinking: [
    ["Moment, ich schaue mir die Stellung genau an.", "One moment, I am looking at the position carefully."],
    ["Ich rechne kurz nach.", "Let me calculate briefly."],
  ],
  nudge: [
    ["Du denkst schon eine Weile nach. Wenn du magst, gebe ich dir einen Hinweis.", "You have been thinking a while. If you like, I can give you a hint."],
    ["Unsicher? Ein Tipp kostet nichts. Du musst nur fragen.", "Unsure? A hint costs nothing. You just have to ask."],
  ],
  limit: [
    ["Du hast schon einige Hinweise genutzt. Versuch es jetzt allein, ich traue es dir zu.", "You have used quite a few hints already. Try on your own now, I believe in you."],
  ],
};

export const TAKEBACK: Record<string, Pool> = {
  offer: [
    ["Möchtest du den Zug zurücknehmen und es noch einmal versuchen?", "Would you like to take that move back and try again?"],
    ["Du darfst diesen Zug zurücknehmen. Überleg, was du übersehen hast.", "You may take that move back. Think about what you overlooked."],
    ["Zurücknehmen ist erlaubt. Hier lernst du mehr, wenn du es noch einmal versuchst.", "Taking back is allowed. You learn more here by trying again."],
  ],
  done: [
    ["Gut, noch einmal. Was siehst du jetzt?", "Good, once more. What do you see now?"],
    ["Zurückgenommen. Nimm dir dieses Mal einen Moment mehr Zeit.", "Taken back. Take a moment longer this time."],
    ["Neuer Versuch. Prüf erst die Drohungen.", "New attempt. Check the threats first."],
  ],
  better: [
    ["Das ist schon deutlich besser als vorher.", "That is already much better than before."],
    ["Genau, das war die Verbesserung. Gut korrigiert!", "Exactly, that was the improvement. Well corrected!"],
    ["Jetzt stimmt es. Merk dir den Unterschied zwischen den beiden Zügen.", "Now it is right. Remember the difference between the two moves."],
  ],
};

export const THINKING: Pool = [
  ["Ich überlege...", "Thinking..."],
  ["Mal sehen...", "Let me see..."],
  ["Hmm.", "Hmm."],
  ["Ich schaue mir das genau an.", "I am taking a close look."],
  ["Interessant.", "Interesting."],
];

/** The end of the game, by outcome from the player's view. */
export const GAME_END: Record<string, Pool> = {
  win: [
    ["Gut gespielt, du hast gewonnen! Ich bin beeindruckt.", "Well played, you won! I am impressed."],
    ["Der Sieg gehört dir. Das habe ich verdient, aber du hast es verdient gemacht.", "The win is yours. I deserved to lose it, but you earned it."],
    ["Glückwunsch! Das war eine ordentliche Partie.", "Congratulations! That was a proper game."],
    ["Du hast mich geschlagen. Das merke ich mir für die Revanche.", "You beat me. I will remember that for the rematch."],
    ["Schön gewonnen. Schau dir die Zusammenfassung an, dann siehst du, wo du besonders stark warst.", "Nicely won. Look at the summary to see where you were especially strong."],
    ["Ein Sieg, der sich sehen lassen kann. Lass uns anschauen, was du richtig gemacht hast.", "A win to be proud of. Let us look at what you did right."],
  ],
  loss: [
    ["Diesmal habe ich gewonnen, aber du hast mich gefordert. Schauen wir uns an, was passiert ist.", "I won this time, but you challenged me. Let us look at what happened."],
    ["Verloren, ja - aber aus dieser Partie kannst du viel mitnehmen.", "Lost, yes - but you can take a lot from this game."],
    ["Das war knapp an manchen Stellen. Die Zusammenfassung zeigt dir, wo.", "It was close in places. The summary shows you where."],
    ["Niederlagen sind die besten Lehrer. Ich zeige dir die wichtigsten Momente.", "Defeats are the best teachers. I will show you the key moments."],
    ["Nicht aufgeben! Eine Revanche wird sich anders anfühlen.", "Do not give up! A rematch will feel different."],
    ["Du hast gute Ansätze gezeigt. Ein, zwei Fehler haben es entschieden, und die schauen wir uns an.", "You showed good ideas. One or two mistakes decided it, and we will look at them."],
  ],
  draw: [
    ["Remis. Ein faires Ergebnis, wenn man die Stellung ansieht.", "A draw. A fair result when you look at the position."],
    ["Unentschieden! Du hast mir alles abverlangt.", "A draw! You demanded everything of me."],
    ["Remis, und ich bin zufrieden. Das war ein ordentlicher Kampf.", "A draw, and I am content. That was a proper fight."],
    ["Halbe Punkte sind auch Punkte. Schau dir an, ob mehr drin war.", "Half points are points too. See whether there was more in it."],
  ],
  resign: [
    ["Aufgeben ist keine Schande. Aber schau dir später an, ob noch etwas zu retten war.", "Resigning is no shame. But check later whether anything could have been saved."],
    ["Okay, ich nehme es an. Lass uns gemeinsam anschauen, wann die Stellung gekippt ist.", "Okay, I accept it. Let us look together at when the position turned."],
  ],
  stalemate: [
    ["Patt! Das ist Remis, auch wenn es sich nach mehr angefühlt hat.", "Stalemate! That is a draw, even if it felt like more."],
    ["Patt - der Albtraum jedes Gewinners. Merk dir: Immer prüfen, ob der Gegner noch einen Zug hat.", "Stalemate - the nightmare of every winner. Remember: always check whether the opponent still has a move."],
  ],
};

export const REMATCH: Pool = [
  ["Revanche?", "Rematch?"],
  ["Noch eine Partie? Ich bin bereit.", "Another game? I am ready."],
  ["Spielen wir noch einmal. Diesmal wendest du an, was wir besprochen haben.", "Let us play again. This time you apply what we discussed."],
];

/** First step of a hint: what kind of move to look for, without naming it. Key = the idea of the best move. */
export const HINT_IDEA: Record<string, Pool> = {
  develop: [
    ["Denk an die Entwicklung: Eine Figur steht noch nicht dort, wo sie hingehört.", "Think development: a piece is not yet where it belongs."],
    ["Such einen Zug, der eine Figur ins Spiel bringt.", "Look for a move that brings a piece into the game."],
    ["Hier zählt der Aufbau, nicht der Angriff.", "Building up counts here, not attacking."],
  ],
  castle: [
    ["Dein König wäre an einem sichereren Ort besser aufgehoben.", "Your king would be better off somewhere safer."],
    ["Es gibt einen Zug, der König und Turm gleichzeitig verbessert.", "There is a move that improves king and rook at once."],
  ],
  centerPawn: [
    ["Schau auf die Mitte: Ein Bauer könnte dort Raum gewinnen.", "Look at the centre: a pawn could gain space there."],
    ["Hier hilft ein Bauernzug, der das Zentrum besetzt oder angreift.", "A pawn move that occupies or attacks the centre helps here."],
  ],
  capture: [
    ["Hier lohnt sich ein Schlag. Prüfe, welche Figur du nehmen kannst.", "A capture pays off here. Check which piece you can take."],
    ["Schau, was der Gegner ungedeckt gelassen hat.", "Look at what the opponent left undefended."],
    ["Es gibt Material zu gewinnen, wenn du genau hinsiehst.", "There is material to win if you look closely."],
  ],
  check: [
    ["Prüfe alle Schachs. Eines davon ist stark.", "Check all the checks. One of them is strong."],
    ["Der gegnerische König ist verwundbarer, als er aussieht.", "The enemy king is more vulnerable than he looks."],
  ],
  attack: [
    ["Such einen Zug, der etwas bedroht. Der Gegner muss dann reagieren.", "Look for a move that threatens something. The opponent then has to react."],
    ["Es gibt einen Zug, der zwei Dinge gleichzeitig will.", "There is a move that wants two things at once."],
    ["Frag dich: Welche gegnerische Figur kann ich unter Druck setzen?", "Ask yourself: which enemy piece can I put under pressure?"],
  ],
  retreat: [
    ["Eine deiner Figuren steht gefährdet. Ein Rückzug könnte die Lösung sein.", "One of your pieces is in danger. A retreat could be the solution."],
    ["Manchmal ist der beste Zug ein Schritt zurück.", "Sometimes the best move is a step back."],
  ],
  rookFile: [
    ["Ein Turm sucht eine Linie. Welche ist frei?", "A rook is looking for a file. Which one is open?"],
    ["Denk an die Türme: Sie lieben offene Linien.", "Think about the rooks: they love open files."],
  ],
  centralPiece: [
    ["Eine Figur würde im Zentrum viel stärker stehen.", "A piece would stand much stronger in the centre."],
    ["Such das beste Feld für deinen Springer oder Läufer.", "Look for the best square for your knight or bishop."],
  ],
  king: [
    ["Im Endspiel ist dein König eine Kampffigur. Wohin sollte er?", "In the endgame your king is a fighting piece. Where should he go?"],
    ["Zieh den König dorthin, wo er gebraucht wird.", "Bring the king to where he is needed."],
  ],
  promote: [
    ["Dein Bauer ist kurz vor dem Ziel.", "Your pawn is close to its goal."],
    ["Eine Umwandlung entscheidet die Partie.", "A promotion decides the game."],
  ],
  quiet: [
    ["Kein Schlag, kein Schach: Hier gewinnt der stille, genaue Zug.", "No capture, no check: here the quiet, precise move wins."],
    ["Verbessere deine schlechteste Figur.", "Improve your worst piece."],
    ["Die Stellung verlangt einen Plan, keine Taktik. Wo steht deine passivste Figur?", "The position asks for a plan, not a tactic. Where is your most passive piece?"],
  ],
  defend: [
    ["Zuerst die Frage: Was droht der Gegner? Dein nächster Zug sollte das lösen.", "First the question: what does the opponent threaten? Your next move should deal with that."],
    ["Prüfe, ob eine deiner Figuren angegriffen wird.", "Check whether one of your pieces is under attack."],
  ],
};

/** Lucena's answer when the person offers a draw. */
export const DRAW: Record<string, Pool> = {
  accept: [
    ["Einverstanden, Remis. Die Stellung gibt tatsächlich nicht mehr her.", "Agreed, a draw. The position really does not offer more."],
    ["Okay, ein faires Remis. Wir schauen es uns danach gemeinsam an.", "Okay, a fair draw. We will look at it together afterwards."],
    ["Remis, gern. Das war ein ordentlicher Kampf.", "A draw, gladly. That was a proper fight."],
  ],
  decline: [
    ["Noch nicht. Ich glaube, hier steckt für mich noch mehr drin.", "Not yet. I think there is more in this for me."],
    ["Danke, aber ich spiele weiter. Mach es mir schwer.", "Thanks, but I will play on. Make it hard for me."],
    ["Kein Remis. Ich würde gern sehen, wie du weiterspielst.", "No draw. I would like to see how you play on."],
    ["Zu früh für ein Remis. Zeig mir, was du hast.", "Too early for a draw. Show me what you have got."],
  ],
};
