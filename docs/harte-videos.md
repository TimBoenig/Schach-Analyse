# Harte Videos: wenig Text, kein Story-Zwang

Tims Maßstab (2026-12-13): das Duell-Video mit den beiden Riesen (Mann und Katze mit Laseraugen) war stark, nur die Hook war schwach, viele haben in den ersten Sekunden weggewischt. Videos mit viel Text wirken nach KI und werden weggewischt. Eine episch aussehende Partie reicht, eine Geschichte ist nicht nötig.

## Regeln

1. **Der Höhepunkt kommt zuerst.** Bild 0 ist schon ein Treffer: Strahlen, die sich in der Mitte treffen, Strobe-Chaos, ein Gesicht, das in die Kamera aufflammt, oder eine Figur, die das Brett wegschleudert. Kein Aufbau, kein ruhiges Gesicht, kein stehender König mit Text.
2. **Der Drop liegt auf Bild 0.** Song mit `--on-beats --song-at DROP` starten (bei Tims `duel/sound.mp3`: 9.76 s). Die ersten 0,6 s sind dann so laut wie der Rest (gemessen: -15 dB gegen -14 dB im Schnitt).
3. **Kein Text außer der Adresse.** Höchstens zwei Wörter, wenn sie die Hook tragen (z. B. "10 on 1"). Keine Erklärzeilen, keine Story-Sätze, keine Emojis.
4. **Schnitt auf dem halben oder ganzen Beat.** Gesichter je 0,5 s (halber Takt bei 115 BPM), Züge je ein Beat, nur Höhepunkte länger (Opfer 4 Beats, Strahlen 5).
5. **Länge 11 bis 16 s.** Ende: endgameking.com 2 bis 3 s.
6. **Das Meme wiederverwenden.** Die beiden Riesen mit glühenden Augen sind der Wiedererkennungswert; Tims Bilder dafür über `"pictures"` im Plan (Projektordner `videos/3d-promo/duel/`).

## So geht ein neues Video

    python scripts/video.py new hart --seed N --out ORDNER/name.mp4   # Plan würfeln, Storyboard lesen
    # Tims Bilder: "pictures" aus duel-pictures.json in den gespeicherten Plan kopieren, a.png/b.png daneben
    python scripts/video.py render ORDNER/name.json --music sound.mp3 --on-beats --song-at 9.76 --out ORDNER/name.mp4

Jeder Seed ist ein anderer Schnitt (Hook aus drei Varianten, 2 bis 4 Blicke, 3 bis 5 Züge, Strahlen oder Laser). Ohne Gesichter: Plan `hart-epic` (Weltbild mono, Bibliotheks-Shots) oder `hart-hunt` (eine durchgehende Szene).

## Experimente vom 2026-12-13

| Video | Hook in Bild 0 | Einschätzung |
|---|---|---|
| 1-climax-first | Strahlen treffen sich, Schockwelle | stärkste Hook: Meme und Action sofort |
| 2-stare-down | beide Gesichter flammen auf, Schnitt jeden halben Beat | Meme sofort, aber erst nach 2 s Bewegung auf dem Brett |
| 3-epic-game | Dame landet, das Brett fliegt weg | gut ohne Gesichter, weniger Wiedererkennung |
| 4-hunt | König steht, "10 on 1" | schwächste Hook: die erste Sekunde ist ruhig |

Die Einschätzung ist meine Vermutung aus Standbildern, nicht gemessen. Entscheidend sind die TikTok-Zahlen (Anteil nach 3 s).

## Berühmte Partien (Rezept `classic`, Shot `game`)

Eine echte Partie ohne Text: Matt zuerst (Drop auf Bild 0), dann die letzten Züge je ein Beat mit hartem Schnitt nah auf jeden Zug, die entscheidenden Opfer auf zwei Beats, das Matt mit kippendem König, die Adresse.

    python scripts/video.py make classic --seed N --set "pgn=e4 e5 ..." --set piece=bishop --music sound.mp3 --on-beats --song-at 9.7 --out ORDNER/name.mp4

`pgn` sind SAN-Züge ab Grundstellung und müssen mit Matt enden; `piece` ist die mattsetzende Figur fürs Ende. Bei Tims `duel/sound.mp3` `--song-at 9.7` angeben: mit 9.76 rundet das Raster auf den nächsten Beat (10.28 s), der Bass setzt aber bei 9.76 s ein.

## Schlag- und Duell-Szenen

Sechs Szenen für jedes Video, in jeder Welt (`look`), mit `who: "b"` für vertauschte Farben. `piece` schlägt, `hero` wird geschlagen:

| Szene | Was passiert |
|---|---|
| takedown | Sprung im hohen Bogen, die andere Figur fliegt flach weg |
| phantom | Durchzug als Lichtstreifen, kurze Stille, dann zerplatzt die andere |
| uppercut | Schlag von unten, die große Figur fliegt hoch und zerschellt beim Aufprall |
| zap | Lichtstrahl, die andere hebt ab und zerfällt nach oben wie Asche |
| bowl | Turm rammt eine Reihe Figuren um wie Kegel (`count`) |
| brawl | Duell: umkreisen, drei Zusammenstöße, beim letzten fliegt die andere weg (`beat` legt sie auf den Takt) |

Ein ganzes Kampf-Video: `python scripts/video.py make fight --seed N --set look=xmas --music sound.mp3 --on-beats --song-at 9.7`. In andere Pläne oder Rezepte einfach als Shot eintragen.
