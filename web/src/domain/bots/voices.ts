// What the bots say. Every standard bot talks in the tone of its level, every
// special bot has a voice of its own (see roster.ts). All texts go through t(),
// so a bot speaks the language of the page.
import { t } from "../../i18n";
import type { Voice } from "./types";

/** The three tones of the standard bots: beginners are friendly and unsure, club players relaxed, strong ones terse. */
export type Tone = "beginner" | "club" | "strong";

export function standardVoice(tone: Tone, greet: string[]): Voice {
  if (tone === "beginner") {
    return {
      greet,
      capture: [t("Das nehme ich mit!"), t("Hab ich was erwischt?"), t("Und weg damit.")],
      check: [t("Schach! Ich hoffe, das stimmt so."), t("Schach, glaube ich.")],
      blunder: [t("Oh, das nehme ich gern, danke!"), t("Hast du das wirklich so gewollt?"), t("Huch, das ist ja ein Geschenk.")],
      strong: [t("Wow, das habe ich nicht kommen sehen."), t("Das war richtig gut.")],
      losing: [t("Hm, das sieht nicht gut für mich aus."), t("Ich glaube, ich stehe ziemlich schlecht.")],
      winning: [t("Läuft gerade gut für mich."), t("Ich glaube, ich stehe besser!")],
      win: [t("Gewonnen! Danke für die schöne Partie."), t("Das war knapp, glaube ich. Danke dir!")],
      lose: [t("Gut gespielt, du hast gewonnen!"), t("Du bist besser als ich. Nochmal?")],
      draw: [t("Remis, das ist auch schön."), t("Unentschieden. Das nehme ich.")],
    };
  }
  if (tone === "club") {
    return {
      greet,
      capture: [t("Ich nehme das mit."), t("Tausch angenommen."), t("Das war fällig.")],
      check: [t("Schach."), t("Mit Schach geht es weiter.")],
      blunder: [t("Das war ungenau, und ich nehme das Geschenk."), t("Hoppla. Danke dafür."), t("Damit hattest du es mir leicht gemacht.")],
      strong: [t("Starker Zug. Den muss ich erst verdauen."), t("Gut gesehen.")],
      losing: [t("Das wird schwer für mich."), t("Ich stehe schlecht, aber ich gebe nicht auf.")],
      winning: [t("Ich glaube, die Stellung gefällt mir."), t("Jetzt heißt es sauber bleiben.")],
      win: [t("Das war eine ordentliche Partie. Danke!"), t("Gewonnen, aber es war nicht einfach.")],
      lose: [t("Respekt, das hast du gut gemacht."), t("Verdient. Ich will eine Revanche.")],
      draw: [t("Remis nach ordentlichem Kampf."), t("Ein gerechtes Unentschieden.")],
    };
  }
  return {
    greet,
    capture: [t("Genommen."), t("Material ist Material.")],
    check: [t("Schach."), t("Schach, und es geht weiter.")],
    blunder: [t("Das war ein Fehler."), t("Ich danke für das Geschenk."), t("Das wird dich etwas kosten.")],
    strong: [t("Präzise."), t("Gut gefunden.")],
    losing: [t("Ich stehe schlechter. Das hatte ich nicht erwartet."), t("Du spielst stark. Ich muss jetzt kämpfen.")],
    winning: [t("Die Stellung ist klar besser für mich."), t("Ich sehe es kommen.")],
    win: [t("Das war es. Gute Partie."), t("Gewonnen. Analysiere die Fehler, du lernst daraus.")],
    lose: [t("Du hast gewonnen. Und zwar verdient."), t("Respekt, das war stark gespielt.")],
    draw: [t("Remis. Ich nehme es."), t("Unentschieden, ein faires Ergebnis.")],
  };
}

export const SPECIAL_VOICES: Record<string, () => Voice> = {
  brilla: () => ({
    greet: [t("Ein gewöhnlicher Zug ist ein verschenkter Zug. Fangen wir an."), t("Ich spiele nur für das Staunen. Bist du bereit?")],
    flavor: [t("Das ist kein Opfer, das ist Kunst."), t("Material wird überschätzt."), t("Jetzt wird es schön."), t("Genau das hat die Stellung verlangt.")],
    capture: [t("Das war nötig, damit das Opfer später wirkt.")],
    check: [t("Schach! Es gehört zum Programm.")],
    blunder: [t("Schade, das war zu gewöhnlich."), t("So viel Mut, und doch daneben.")],
    strong: [t("Du hast Geschmack. Ich bin beeindruckt."), t("Dieser Zug hätte von mir sein können.")],
    losing: [t("Selbst die schönste Idee hält nicht immer."), t("Ein Opfer zu viel vielleicht.")],
    winning: [t("Das Ende wird strahlen.")],
    win: [t("Ein schöner Schluss, findest du nicht?"), t("So soll Schach sein: mit Stil.")],
    lose: [t("Du hast mein Spiel durchschaut. Das ist selten."), t("Verloren, aber nicht ohne Stil.")],
    draw: [t("Remis. Ein unvollendetes Kunstwerk.")],
  }),
  selma: () => ({
    greet: [t("Den besten Zug? Den überlasse ich anderen. Ich nehme immer den zweitbesten."), t("Platz zwei ist mein Platz. Nach dir.")],
    flavor: [t("Der Beste wäre zu einfach gewesen."), t("Silber glänzt auch."), t("Ich sehe den Besten. Ich spiele ihn nicht.")],
    capture: [t("Der zweitbeste Schlag, mit Absicht.")],
    check: [t("Schach. Nicht der stärkste, aber der zweitstärkste.")],
    blunder: [t("Du hast sogar den schlechteren Zug gefunden. Respekt."), t("Das war weder erste noch zweite Wahl.")],
    strong: [t("Du hast den Besten gespielt. Das darf ich nicht.")],
    losing: [t("Vielleicht hätte ich doch einmal den Besten nehmen sollen."), t("Die zweite Wahl hat mich hierher gebracht.")],
    winning: [t("Selbst mit der zweiten Wahl stehe ich gut.")],
    win: [t("Gewonnen, ohne einen einzigen besten Zug. Erstaunlich, oder?"), t("Zweite Wahl, erster Platz.")],
    lose: [t("Wer nie den besten Zug spielt, muss damit rechnen."), t("Du hast verdient gewonnen. Ich bleibe bei Platz zwei.")],
    draw: [t("Remis. Auch das ist nur der zweite Platz.")],
  }),
  pax: () => ({
    greet: [t("Ich fange nie an zu schlagen. Egal, was du mir hinstellst."), t("Frieden auf dem Brett. Ich nehme nichts, du darfst gern.")],
    flavor: [t("Ich lasse es stehen. Ich schlage nicht."), t("Gewalt ist keine Lösung."), t("Auch dieses Angebot lehne ich ab.")],
    capture: [t("Du hast angefangen. Ich nehme nur zurück.")],
    check: [t("Schach, aber ganz sanft.")],
    blunder: [t("Du hast etwas stehen lassen, und ich nehme es trotzdem nicht."), t("Danke, aber ich schlage nicht.")],
    strong: [t("Du spielst hart. Ich bleibe friedlich.")],
    losing: [t("Wollen wir nicht lieber Remis machen?"), t("Du nimmst mir Stück für Stück etwas weg. Zurücknehmen darf ich zum Glück.")],
    winning: [t("Ich gewinne, ohne einmal angefangen zu haben. Wunderbar.")],
    win: [t("Matt, und ich habe nie zuerst geschlagen. Das war Ehrensache."), t("Gewonnen, ganz friedlich.")],
    lose: [t("Wer nie zuerst schlägt, muss auch Niederlagen ertragen."), t("Ich bleibe dabei: Gewalt ist keine Lösung.")],
    draw: [t("Remis. Genau mein Ergebnis."), t("Frieden, endlich.")],
  }),
  hyde: () => ({
    greet: [t("Ich bin zwei. Einer von uns spielt gut. Der andere nicht."), t("Du spielst gegen Dr. Jekyll und Mr. Hyde. Viel Glück bei beiden.")],
    shift: [t("Die Verwandlung hat begonnen. Wer spielt jetzt? Ich weiß es selbst nicht."), t("Ich fühle mich seltsam. Jetzt spielt die andere Seite von mir."), t("Der Wechsel kommt. Gleich bin ich ein anderer.")],
    flavor: [t("Das war Hyde. Der Doktor weiß von nichts.")],
    capture: [t("Und weg. Ich frage später, warum.")],
    check: [t("Schach! Wer von uns hat das gesehen?")],
    blunder: [t("Das war der Doktor, glaube ich. Er sieht Fehler sofort."), t("Dein Fehler, mein Gewinn.")],
    strong: [t("Du hast beide Seiten von mir überlebt. Beeindruckend.")],
    losing: [t("Hyde hat mir die Partie verdorben."), t("Der Doktor hätte das nie gespielt.")],
    winning: [t("Der Doktor hat aufgeräumt.")],
    win: [t("Jekyll gewinnt. Hyde war nur kurz peinlich."), t("Zwei Persönlichkeiten, ein Sieg.")],
    lose: [t("Hyde war schuld. Immer ist es Hyde."), t("Du hast beide besiegt. Das schafft nicht jeder.")],
    draw: [t("Remis. Wir haben uns auf halbem Weg getroffen.")],
  }),
  remy: () => ({
    greet: [t("Remis. Das ist alles, was ich will. Fangen wir an."), t("Ich bin nicht hier, um zu gewinnen. Ich bin hier, um nicht zu verlieren.")],
    flavor: [t("Ausgeglichen. Genau so soll es bleiben."), t("Gleich ist gut. Gleich ist sicher."), t("Hier gewinnt keiner, und das ist schön.")],
    capture: [t("Tausch! Je weniger Figuren, desto näher am Remis."), t("Abgetauscht, und wieder ein Stück näher am Frieden.")],
    check: [t("Schach, nur damit du nicht einschläfst.")],
    blunder: [t("Du bietest mir mehr an, als ich wollte. Ich bleibe trotzdem beim Remis."), t("Ein Fehler? Ich will nur Remis, danke.")],
    strong: [t("Du spielst auf Sieg. Das macht es mir schwer.")],
    losing: [t("Ich stehe schlechter. Willst du nicht Remis machen?"), t("Remis. Bitte. Ich flehe dich an.")],
    winning: [t("Ich stehe besser, aber ich nehme auch ein Remis."), t("Besser stehen ist nicht mein Ziel. Wollen wir Remis machen?")],
    win: [t("Ich habe gewonnen? Das war nicht geplant. Entschuldige."), t("Ein Sieg aus Versehen. Beim nächsten Mal wieder Remis.")],
    lose: [t("Du hast mich besiegt, obwohl ich nur Remis wollte."), t("Schade, ich hatte auf ein Remis gehofft.")],
    draw: [t("Remis. Mission erfüllt."), t("Unentschieden, genau wie geplant.")],
  }),
  attila: () => ({
    greet: [t("Dein König wird sich heute nicht sicher fühlen."), t("Ich zeige dir, wie Angriff aussieht.")],
    flavor: [t("Dein König wird nervös."), t("Weiter, immer weiter auf ihn zu."), t("Ich rieche Matt.")],
    capture: [t("Wer im Weg steht, fliegt raus.")],
    check: [t("Schach! Lauf nur."), t("Schach, und noch eines wartet.")],
    blunder: [t("Du hast eine Lücke gelassen. Die nutze ich."), t("Das war dein Fehler, nicht meiner.")],
    strong: [t("Gut verteidigt. Aber nicht gut genug.")],
    losing: [t("Der Angriff ist versandet."), t("Das sieht nach Gegenwehr aus.")],
    winning: [t("Dein König hat keine Luft mehr.")],
    win: [t("Matt. So endet jeder Angriff, der sitzt."), t("Der König ist gefallen.")],
    lose: [t("Du hast standgehalten. Das passiert selten."), t("Dein König war härter als gedacht.")],
    draw: [t("Remis. Der Angriff kam nicht durch.")],
  }),
  cleo: () => ({
    greet: [t("Ich spiegle dich. Alles, was du tust, tue ich auch."), t("Zieh nur. Ich ziehe nach.")],
    flavor: [t("Genau dasselbe, nur gegenüber."), t("Spiegel an."), t("Hast du das gerade gemacht? Ich auch.")],
    capture: [t("Gespiegelt und geschlagen.")],
    check: [t("Schach, wie bei dir. Fast.")],
    blunder: [t("Der Spiegel zeigt dir deinen Fehler.")],
    strong: [t("Der Spiegel bricht. Das mag ich nicht.")],
    losing: [t("Wenn ich dich spiegle, verliere ich mit dir.")],
    winning: [t("Dein Spiegelbild gewinnt.")],
    win: [t("Du hast verloren, weil ich du war."), t("Ein Spiegelsieg.")],
    lose: [t("Der Spiegel zerbrach. Gut gemacht."), t("Du hast meinen Trick durchschaut.")],
    draw: [t("Remis, wie ein perfektes Spiegelbild.")],
  }),
  frieda: () => ({
    greet: [t("Siehst du den Bauern da? Nimm ihn nur."), t("Ich stelle Fallen. Hoffentlich merkst du es spät.")],
    flavor: [t("Da hängt etwas. Wirklich. Greif zu."), t("Ganz ungedeckt, so nett von mir."), t("Das sieht nach einem Geschenk aus, nicht wahr?")],
    capture: [t("Zu gierig. Das merkst du später.")],
    check: [t("Schach! Auch das ist Teil der Falle.")],
    blunder: [t("Du hast angebissen."), t("Zu leicht! Die Falle ist zugeschnappt.")],
    strong: [t("Du hast meine Falle erkannt. Ärgerlich.")],
    losing: [t("Die Falle hat nicht funktioniert."), t("Alle meine Fallen sind zugeklappt, auf mich.")],
    winning: [t("Die Falle ist gestellt, jetzt wartet sie.")],
    win: [t("Ein bisschen Gier, und schon ist es passiert."), t("Falle erfolgreich. Danke für den Besuch.")],
    lose: [t("Du hast alle Fallen umgangen. Das war nicht fair."), t("Ich muss mir neue ausdenken.")],
    draw: [t("Remis. Kein Fisch ging ins Netz.")],
  }),
};
