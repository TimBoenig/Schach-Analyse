# TikTok LIVE „Chat vs Bot“ vom PC: Schritt für Schritt

Der Chat tippt Züge, die meisten Stimmen werden gespielt, der Bot antwortet.
Drei Teile laufen zusammen: das **Brett** (Webseite in OBS), der **Chat-Leser**
(kleines Programm in PowerShell auf deinem PC) und der **Raum-Code**, der beide verbindet.

> **Risiko, bitte lesen:** TikTok bietet keinen offiziellen Weg, den LIVE-Chat zu lesen.
> Der Chat-Leser nutzt das inoffizielle Paket `tiktok-live-connector` (AGPL-3.0). Das
> widerspricht den TikTok-Nutzungsbedingungen (Abschnitt 4.5 der EWR-Bedingungen: keine
> Software, die TikTok nicht freigegeben hat). Er liest nur und schreibt nie in den Chat,
> aber das Risiko (Warnung, LIVE-Sperre, Konto) trägst du. Das Paket kann jederzeit
> aufhören zu funktionieren, wenn TikTok etwas ändert.

## Was getestet ist und was nicht (Stand 12.12.2026)

| Teil | Status |
|---|---|
| Supabase-Realtime: Eingabe-Seite → Brett auf endgameking.com | **getestet**, Stimme `e4` kam im Brett an |
| Chat-Leser-Dateien auf endgameking.com/stream-bridge/ abrufbar | **getestet** |
| Chat-Leser passt zur Paketversion 2.6 (Namen der Ereignisse) | **getestet** (ohne Netz) |
| Chat-Leser verbindet sich mit einem echten TikTok-LIVE | **ungetestet** |
| Chat-Leser schickt Stimmen ins Brett (Realtime von Node aus) | **ungetestet**, gleicher Weg wie die Eingabe-Seite |
| Ton (Stimme, Musik) im OBS-Stream, Stream-Schlüssel von TikTok | **ungetestet** |

Darum: zuerst der Test ohne Zuschauer (Schritt 6), dann das echte LIVE.

## 1. Einmalig: Node.js installieren

nodejs.org öffnen, die **LTS-Version 22 oder neuer** für Windows laden und installieren.
Danach PowerShell neu öffnen und prüfen: `node -v` zeigt `v22…` oder höher.

## 2. Raum-Code und Startzeile holen

1. `https://endgameking.com/#/stream` öffnen, Karte **„TikTok LIVE: Chat gegen Bot“**.
2. Deinen TikTok-Namen eintragen (ohne @ geht auch). Sekunden zum Abstimmen: 20 lassen.
3. Der **Raum-Code** (z. B. `egk-ab12cd`) steht dort schon. Er bleibt gespeichert.
   Neuer Code nur, wenn du einen alten nicht mehr willst; dann musst du OBS und
   die Startzeile auch neu kopieren.

Die Karte zeigt drei Zeilen zum Kopieren: **Brett**, **Installieren**, **Starten**.
Die Startzeile enthält die Server-Adresse und einen öffentlichen Schlüssel. Beides steckt
ohnehin in der Webseite, trotzdem: nicht in den Chat oder in Screenshots posten.

## 3. Einmalig: Chat-Leser installieren

PowerShell öffnen (Start → „PowerShell“). Es startet in `C:\WINDOWS\System32`, dort darf
man nichts anlegen, deshalb zuerst in deinen Benutzerordner wechseln:

```
cd $env:USERPROFILE
mkdir egk-bridge; cd egk-bridge
iwr https://endgameking.com/stream-bridge/package.json -OutFile package.json
iwr https://endgameking.com/stream-bridge/tiktok-bridge.mjs -OutFile tiktok-bridge.mjs
npm.cmd install
```

Die Zeile **„Installieren“** von der Karte funktioniert nur mit diesen Änderungen; sonst
zuerst `cd $env:USERPROFILE` einfügen und `npm` durch `npm.cmd` ersetzen. `npm.cmd`
umgeht die PowerShell-Sperre für Skripte, ohne Systemeinstellungen zu ändern. Node 22 oder
neuer genügt (v26 passt). Dauert etwa eine Minute.

## 4. OBS einrichten

Deine Szene „Chat vs Bot“ gibt es schon (Leinwand und Ausgabe 1080 x 1920, 30 fps).

1. Einstellungen → Video: **Basis- und Ausgabeauflösung 1080 x 1920**, **30 FPS**.
2. In der Szene die Browser-Quelle öffnen (Doppelklick) und setzen:
   - URL: die Zeile **„Brett“** von der Karte, also
     `https://endgameking.com/#/stream/chatplay?room=RAUMCODE` mit deinem Code statt `RAUMCODE`.
   - Breite **1080**, Höhe **1920**.
   - Haken bei **„Audio über OBS steuern“**, damit Stimme und Musik im Stream landen.
3. Rechtsklick auf die Quelle → **Interagieren** → einmal ins Brett klicken.
   Erst dann darf die Seite Ton abspielen (sonst steht unten „Click the board once…“).
4. Lautstärke: Musik leiser mit `&music=20` am Ende der URL, aus mit `&music=0`.
   Stimme aus: `&voice=0`, Geräusche aus: `&sfx=0`.
5. **Endszene:** neue Szene „Ende“ mit einer Browser-Quelle
   `https://endgameking.com/#/stream/chatplay-end`, 1080 x 1920. Sie sagt „LIVE ENDS NOW“,
   bittet ums Folgen und wechselt alle 7 s zwischen den Zahlen dieses Streams (Spieler,
   Chat-Züge, Partien, Bilanz, Likes, Dauer), den besten Spielern heute und der Woche und
   einer Karte für endgameking.com. Die Zahlen kommen aus dem Speicher des Browsers, in dem
   das Brett läuft: in OBS teilen sich alle Browser-Quellen diesen Speicher, im Handy nur,
   wenn beide Seiten im selben Browser offen sind. Vorschau mit Beispielzahlen:
   `#/stream/chatplay-end?demo=1`.

## 5. Stream zu TikTok

Den Server und **Stream-Schlüssel** gibt dir TikTok (LIVE Producer bzw. LIVE Studio,
je nachdem, was dein Konto anbietet). In OBS: Einstellungen → Stream → Dienst
„Benutzerdefiniert“, Server und Schlüssel einfügen. Den Schlüssel nie teilen; er ändert
sich bei TikTok oft pro LIVE, also vor jedem LIVE neu einfügen.
Alternative ohne OBS: in **TikTok LIVE Studio** die Brett-Adresse als Link-Quelle
im Hochformat einfügen.

## 6. Test ohne Zuschauer (vor dem ersten echten LIVE)

1. **Nur Brett:** in OBS die URL kurz auf `https://endgameking.com/#/stream/chatplay?demo=1`
   stellen. Ein Test-Chat stimmt ab, der Bot zieht. Sieht alles gut aus und ist der Ton
   zu hören (OBS-Pegel), URL zurück auf deinen Raum-Code.
2. **Raum:** auf der Karte **„Eingabe“** öffnen (am Handy oder in einem zweiten Fenster),
   einen Zug wie `e4` senden. Im OBS-Bild muss die Stimme erscheinen.
3. **Chat-Leser:** in PowerShell `cd egk-bridge`, dann die Zeile **„Starten“** einfügen.
   Es muss `Board room …: connected` erscheinen. Tipp im selben Fenster `e4` + Enter:
   der Zug zählt als Stimme vom „Host“ und erscheint im Brett. Damit ist der Weg
   PC → Brett geprüft.
4. **TikTok:** ein LIVE nur für dich (privat bzw. ohne Ankündigung, kurz) starten. Im
   PowerShell-Fenster muss `TikTok @deinname: reading chat` stehen. Von einem zweiten
   Konto oder dem Handy einen Zug in den Chat schreiben und schauen, ob er im Brett zählt.
   Die Verzögerung zwischen Chat und Bild messen; ist sie länger als ein paar Sekunden,
   auf der Karte mehr Sekunden zum Abstimmen einstellen.

## 7. Jedes echte LIVE

1. OBS starten, Szene „Chat vs Bot“, einmal über **Interagieren** ins Brett klicken.
2. PowerShell: `cd egk-bridge`, Startzeile einfügen, Fenster offen lassen.
   Vor dem LIVE steht dort „not connected … Next try in 15 s“. Das ist normal, er
   verbindet sich, sobald das LIVE läuft.
3. Stream-Schlüssel prüfen, in OBS **Streamen starten**.
4. Ende: in OBS auf die Szene **„Ende“** wechseln, sie 30 bis 60 s laufen lassen, dann
   Stream beenden und das PowerShell-Fenster mit Strg+C schließen.

**Leiter von vorn:** Brett anklicken und **Strg+Umschalt+R**. Partie und Stufe bleiben
sonst gespeichert, auch nach einem Neuladen.

## Geschenke

Schickt ein Zuschauer ein Geschenk, zeigt das Brett eine Karte „Name sent 5x Rose“ und je
nach Gesamtwert (Diamanten × Anzahl) mehr:

| Diamanten | Beispiel | Auf dem Brett |
|---|---|---|
| 1-9 | Rose | nur die Karte |
| 10-99 | Doughnut (30) | Brett wackelt |
| 100-999 | Corgi (299) | Blitz + starkes Wackeln |
| 1.000-4.999 | Fireworks (1.088) | Blitze, langes Wackeln, Figurenregen |
| ab 5.000 | Lion, Universe | Bühne wird dunkel, riesiger König mit dem Namen „RULES THE BOARD“, doppelter Figurenregen, 9 s |

Dazu bringt jedes Geschenk einen Vorteil im Spiel (gezählt in Chat-Zügen, läuft auch über
die nächste Partie weiter):

| Diamanten | Vorteil |
|---|---|
| 1-9 | Stimme zählt 3x, 5 Züge lang; 1 Zug lang die 3 besten Engine-Züge als Pfeile für alle |
| 10-99 | Stimme zählt 3x, 10 Züge; beste Züge 2 Züge lang |
| 100-999 | Stimme zählt 5x, 10 Züge; beste Züge 4 Züge lang |
| 1.000-4.999 | **bestimmt den nächsten Zug allein** (seine Stimme gewinnt), dazu 5x-Stimme und 8 Züge beste Züge |
| ab 5.000 | bestimmt die nächsten **3 Züge** allein, Stimme zählt 10x, 8 Züge beste Züge |

„Bestimmen“ wird nur verbraucht, wenn der Schenker wirklich mitstimmt; die Stimmleiste zeigt
dann „CALLED“, die Zeile über dem Brett „called by Name“. Unter der Geschenk-Karte steht der
Vorteil, unter der Tabelle stehen fest FOLLOW / ROSE / 1,000+ COINS, so lernen die Zuschauer,
was Geschenke bringen, ohne dass jemand darum bittet. Die Tabelle wechselt jetzt auch auf
„TOP SUPPORTERS“ (Münzen pro Zuschauer in diesem Stream, nur im Speicher). Obergrenzen:
30 Züge Stimm-Bonus, 15 Züge beste Züge, 6 Züge bestimmen.

- Eine Rosen-Serie zählt einmal, wenn sie endet (nicht jeder Tipp einzeln).
- Jedes Geschenk wirkt nur einmal, auch wenn TikTok es doppelt schickt; Geschenke älter als
  60 s (nach einem Neuverbinden wiederholt) werden ignoriert.
- Schon abgegebene Stimmen bleiben, wie sie sind; die Effekte spielen nacheinander, höchstens 6 warten.
- Im PowerShell-Fenster steht für jedes Geschenk eine Zeile „Gift Name: 5x Rose (5 diamonds)“.
- Ansehen ohne LIVE: Brett-Adresse mit `&demo=1`, dort kommt alle ~11 s ein Beispielgeschenk.
- Nach dem Update der Datei `tiktok-bridge.mjs` einmal `node tiktok-bridge.mjs --selftest`.

## Wenn etwas hakt

| Meldung / Problem | Lösung |
|---|---|
| `node` wird nicht gefunden | Node.js installieren, PowerShell neu öffnen |
| Brett zeigt „No room code“ | URL in OBS ohne `?room=…`; Zeile „Brett“ neu kopieren |
| Brett zeigt „Waiting for the TikTok chat“ | Chat-Leser läuft, ist aber nicht mit TikTok verbunden, oder das Fenster wurde geschlossen |
| Brett zeigt „Chat reconnecting“ | Verbindung zum Raum kurz weg; kommt von selbst wieder, sonst Quelle in OBS neu laden |
| `Board room …: CHANNEL_ERROR` oder `TIMED_OUT` | Internet prüfen, Fenster schließen und Startzeile neu starten |
| `TikTok: not connected (UserOfflineError …)` | LIVE läuft noch nicht oder falscher Name; er versucht es von selbst weiter |
| `Sign Error`, `Rate Limited` | Der fremde Signatur-Dienst des Pakets ist überlastet; warten, er versucht es erneut |
| Im PowerShell-Fenster erscheint keine Zeile `Chat name: …`, obwohl im LIVE geschrieben wird | Chat-Leser ist nicht mit dem LIVE verbunden (`reading chat` fehlt) oder eine alte Datei; `tiktok-bridge.mjs` neu laden |
| Chat kommt an, aber kein Zug zählt | Zug muss eindeutig sein: `e4`, `Nf3`, `knight f3`, `Springer nach f3`, `O-O` |
| Kein Ton im Stream | Haken „Audio über OBS steuern“ und einmal ins Brett klicken (Interagieren) |
