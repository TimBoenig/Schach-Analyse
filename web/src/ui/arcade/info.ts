// Names and rules of the arcade games, also for the tile on Training > Heute.
import type { ArcadeGame } from "../../domain/arcade";
import { t } from "../../i18n";

// text: what the game is, on the cards. how: the rules in short, also shown above the board while playing.
export const ARCADE_INFO: Record<ArcadeGame, { name: string; text: string; how: string }> = {
  storm: { name: t("Sturm"), text: t("Taktik im Eiltempo: Finde in jeder Stellung den besten Zug."), how: t("Zieh den besten Zug auf dem Brett, ein Zug reicht. Die ersten Aufgaben sind ganz leicht, jede weitere etwas schwerer. 3 Fehler beenden die Runde.") },
  eval: { name: t("Wer steht besser?"), text: t("Stellungen aus deinen Partien: Schätze, wer besser steht."), how: t("Schau kurz aufs Material und die Drohungen, dann tippe Weiß, Ausgeglichen oder Schwarz. 3 Fehler beenden die Runde.") },
  hanging: { name: t("Was hängt?"), text: t("Stellungen aus deinen Partien: Tippe die Figur, die sich gewinnen lässt."), how: t("Eine Figur der Seite, die nicht am Zug ist, ist ungedeckt oder zu schwach gedeckt. Tippe sie an. 3 Fehler beenden die Runde.") },
  checks: { name: t("Schach-Zähler"), text: t("Der erste Schritt jedes Blunder-Checks: Zähle alle Schachgebote."), how: t("Zähle alle Züge der Seite am Zug, die Schach geben, auch Schlagzüge und Matt. Dann tippe die Zahl. 3 Fehler beenden die Runde.") },
  squares: { name: t("Brettblick"), text: t("Tippe so viele genannte Felder wie möglich. Ohne Koordinaten am Rand."), how: t("Rechts steht ein Feld wie e4. Tippe es auf dem Brett an, die Ränder haben keine Buchstaben. Ein falscher Tipp kostet nur Zeit.") },
  knight: { name: t("Springerjagd"), text: t("Jage den Springer Sprung für Sprung von Zielfeld zu Zielfeld."), how: t("Tippe ein Feld, auf das der Springer springen kann. So hüpft er Sprung für Sprung zum markierten Feld. Jedes erreichte Ziel gibt einen Punkt, ein falscher Tipp kostet nur Zeit.") },
  colors: { name: t("Farbenblitz"), text: t("Hell oder dunkel? Sag die Farbe eines Feldes, ohne das Brett zu sehen."), how: t("Du siehst nur den Namen eines Feldes, zum Beispiel f5. Tippe Hell oder Dunkel. Tipp: a1 ist dunkel. 3 Fehler beenden die Runde.") },
};
