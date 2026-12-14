# Regeln für ein virales Schach-Video

Gilt für jedes Kurzvideo (TikTok, Reels, Shorts), egal ob aus `scripts/video.py` oder aus dem Studio.
Sechs Regeln, in der Reihenfolge, in der ein Zuschauer sie erlebt. `video.py` prüft, was sich am Plan
prüfen lässt, und schreibt unter das Storyboard eine Zeile `warning: rule N ...`.

Grundlage sind unsere eigenen Zahlen, keine fremden Richtwerte: Das Turm-Duell verlor in 5 Sekunden
rund 75 % der Zuschauer (kein Text, 2 Sekunden Aufbau). Die 9 viralen Clips, die Tim am 29.11.2026
geschickt hat, waren nie still und zeigten alle 1 bis 2 Sekunden etwas Neues.

## 1. Hook: die ersten 1 bis 2 Sekunden entscheiden (geprüft)

- Bild 0 zeigt schon Bewegung **und** einen Satz. Kein Logo, kein Titel, kein Einblenden, kein Aufbau.
- Der Satz öffnet eine Frage, die erst das Ende beantwortet. Höchstens 7 Wörter, zwei Zeilen.
- Muster, die bei uns tragen:
  - Vom Ende erzählen: „This king lost; to one pawn“, danach „20 moves earlier“.
  - Den Zuschauer treffen: „You hung your queen; again“.
  - Unmögliche Zahl: „80,000 people; saw this move“.
  - Widerspruch: „Nobody respects; the knight“.
- Die stärkste Aufnahme des Videos kommt zuerst, nicht zuletzt.
- Prüfung: erste Aufnahme hat Text und dauert höchstens 3 Sekunden.

## 2. Tempo: alle 1 bis 2 Sekunden etwas Neues (geprüft)

- Harte Schnitte statt Kamerafahrten. Bei jedem Zug: Schnitt nah an die Figur, Schnitt zurück.
- Eine Aufnahme dauert 1,5 bis 3 Sekunden, in der zweiten Hälfte eher kürzer. Nie über 5 Sekunden.
- Jede Aufnahme bringt die Geschichte einen Schritt weiter. Was nur schön aussieht, fliegt raus.
- Eine Geschichte pro Video: Problem, Wendung, Auflösung. Ein Stein ist der Held.

## 3. Länge: 12 bis 20 Sekunden (geprüft ab 35)

- Standard sind 15 bis 16 Sekunden. 22 Sekunden wirkten bei einem ruhigen Schnitt schon „ultra lang“.
- Bis 35 Sekunden nur, wenn Regel 2 bis zum Schluss hält (Lehrvideo, Partie mit mehreren Wendungen).
- Das Ende darf an den Anfang anschließen (gleiche Figur, gleicher Ort), dann läuft das Video als Schleife.

## 4. Ton: nie still, Schnitte auf dem Takt

- Jedes Video bekommt einen Ton: `--music SONG --on-beats`, sonst `--drone`.
- Der Hook liegt in einem ruhigen Teil des Lieds, der Drop auf der ersten großen Aufnahme (bei rund 5 Sekunden).
- Zuerst `python scripts/song.py SONG.mp3` laufen lassen. Wo ein Wort gesungen wird, sagt Tim nach Gehör,
  die Messung rät dabei nur.
- Der Ton muss zur Welt passen (dunkler Phonk zu Nacht und Feuer, nichts Fröhliches unter ein Drama).
- Nur Lieder, die Tim liefert oder die in der jeweiligen App als Sound frei sind. Kein Lied im Repo.

## 5. Text: wenig, groß, Englisch (Emojis geprüft)

- Sprache Englisch, außer Tim sagt etwas anderes.
- Pro Aufnahme eine Zeile mit 2 bis 5 Wörtern, dazu höchstens eine kleine zweite Zeile („line; small line“).
- Der Text ist mit Bild 0 der Aufnahme da und ist ohne Ton verständlich.
- Keine Emojis, keine feste Kopfzeile oben, keine Hashtags im Bild.
- Text bleibt in der sicheren Zone (nicht unter den Knöpfen rechts und nicht im unteren Rand).
- Keine echten Personen (Namen, Gesichter, Stimmen) und keine Figuren oder Marken anderer Schachseiten.
- Nichts versprechen, was die Seite nicht hält. „free“ nur für das, was wirklich kostenlos ist.

## 6. Adresse: endgameking.com am Ende, kurz (geprüft)

- Die letzte Aufnahme zeigt `endgameking.com`, mindestens 1 Sekunde lesbar, höchstens 3,5 Sekunden.
- Davor steht ein Satz, der den Hook auflöst und zur Seite führt: „Find your winning move; endgameking.com“.
- Sonst keine Werbung im Video: kein Logo am Anfang, kein Wasserzeichen, kein „Link in bio“.
- In Rezepten heißt das Wort `{site}`, als Endkarte dienen `ascend` (mit `offset: 1.4`), `portal`
  (mit `offset: 1.9`), `summit`, `trophy` oder `kingsign`.

## Vor dem Hochladen

1. Storyboard ohne `warning:`-Zeile.
2. Die ersten 2 Sekunden ohne Ton ansehen: Versteht man, worum es geht, und will man das Ende sehen?
3. Posttext: erste Zeile wiederholt den Hook in anderen Worten, 3 bis 5 Hashtags, Adresse am Schluss.
4. Nach 2 Tagen in der App nachsehen, wie viele nach 3 und 5 Sekunden noch da sind. Unter 50 % nach
   3 Sekunden heißt: Hook tauschen (anderer `--seed` oder anderer erster Satz), nicht das ganze Video.

## Was nicht geprüft wird

Ob der Hook neugierig macht, ob der Ton passt und ob der Text in der sicheren Zone steht, sieht nur ein Mensch.
Die älteren Rezepte `duel`, `horror`, `xmas` und `pawn` brechen einzelne Regeln und wurden nicht umgebaut.
