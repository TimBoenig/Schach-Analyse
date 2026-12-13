# Social-Posts (X, Threads, Instagram, Bluesky, Facebook-Seite)

Jeden Morgen entstehen Entwürfe als GitHub-Issues (Label `social`) mit Bildern und Texten pro Plattform.
**Automatisch mit Einspruchsfrist:** Ein Entwurf, der 4 Stunden lang nicht geschlossen wurde, geht im nächsten
Zeitslot (zwei pro Tag, die Uhrzeiten wechseln je Wochentag, siehe `SLOT_HOURS` in `cli.ts`; feste Zeiten, nie zufällig) raus, der älteste zuerst. Das Label `freigegeben` vom Repo-Owner hat
Vorrang. Ein geschlossenes Issue gilt als verworfen. Texte kann man vorher direkt im Issue bearbeiten. Abschalten:
`SOCIAL_AUTO` in `.github/workflows/social.yml` auf `"0"` setzen, dann zählt nur noch das Label.

- Formate: **Puzzle** (Lichess-Tagespuzzle, CC0, sonst das Finale einer berühmten Partie), **Fallen-Autopsie**
  (`src/ui/studio/trapLibrary.ts`), **Stilkarte** einer historischen Legende (`src/domain/profile/lookalike.ts`, nur
  verstorbene Spieler), **Reel** (jeden zweiten Tag eines der 3D-Promo-Videos, siehe unten).
- Bilder: das echte Brett, Badges, Bewertungsbalken und Meter der App (`social/render.tsx`), 1080 x 1350 JPEG,
  Bewertungen von Caissa (`social/engine.ts`).
- Kein Duplikat: Jeder Inhalt hat einen Schlüssel, und alle bisherigen Issues sind die Historie. Textvorlagen der
  letzten Entwürfe werden übersprungen (`social/texts.ts`).
- Uhr: GitHub startet geplante Läufe oft Stunden zu spät oder gar nicht. Deshalb stößt Vercel Cron
  (`web/api/social-tick.ts`, ein Eintrag pro Stunde in `vercel.json`) den Workflow stündlich an; der GitHub-Zeitplan
  bleibt als Reserve. Braucht auf Vercel `SOCIAL_DISPATCH_TOKEN` (fein granularer Token nur für dieses Repo, Recht
  „Actions: Read and write“) neben `CRON_SECRET`.
- Fehler: Das Issue „Social-Pipeline: Fehler“ wird dir zugewiesen, also mailt GitHub dich. Ging der Post auf
  mindestens einer Plattform raus, gilt der Slot als erledigt (Labels `gepostet` + `social-fehler`), damit eine kaputte
  Plattform nicht alle späteren Posts blockiert. Ging nirgends etwas raus, bleibt der Entwurf freigegeben und der
  nächste Slot versucht es erneut. Label entfernen stoppt das.
- Stau-Schutz: Warten 6 Entwürfe auf Prüfung, entstehen keine neuen.
- Reichweite und Spam-Schutz: Nur jeder dritte Entwurf wirbt (Link bzw. „Link in Bio“), die anderen sind reiner
  Inhalt. Keine Köder-Sätze wie „Kommentiere JA“ oder „Markiere einen Freund“ (Meta stuft so etwas herab), 3 wechselnde
  Hashtags statt eines festen Blocks, Instagram höchstens 1 Bild-Post und 1 Reel am Tag.
- Plattformen abschalten: Repo-Variable `SOCIAL_PLATFORMS_OFF` (z. B. `facebook,x`). Standard ist `facebook`, bis Meta
  `pages_manage_posts` freigibt; danach die Variable auf `none` setzen.

## Lokal ansehen (Dry Run)

```bash
cd web
npm run social -- draft --dry        # Bilder + Texte nach social/out/<Datum>/index.html
```

`publish --dry` liest die echte Warteschlange und zeigt nur, was gepostet würde.

## Secrets (GitHub → Settings → Secrets and variables → Actions)

Nur Plattformen mit gesetzten Keys werden bespielt. Was fehlt, wird ohne Fehler übersprungen.

| Secret | Wofür | Woher |
|---|---|---|
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Bilder öffentlich hosten (Bucket `social`, legt sich selbst an) | wie in Vercel |
| `BLUESKY_HANDLE`, `BLUESKY_APP_PASSWORD` | Bluesky (gratis) | bsky.app → Settings → Privacy and security → App passwords |
| `FACEBOOK_PAGE_ID` (Repo-Variable, optional) | Facebook-Seite | Standard: Seite "Endgameking Chess". Postet mit `INSTAGRAM_PAGE_TOKEN`, der Token braucht `pages_manage_posts` |
| `THREADS_ACCESS_TOKEN` | Threads | Meta-App „EndGameKing Social“ → Use case „Access the Threads API“ (threads_basic, threads_content_publish), Threads-Konto als Tester, „User Token Generator“ |
| `INSTAGRAM_USER_ID`, `INSTAGRAM_PAGE_TOKEN` | Instagram (Profi-Konto, mit Facebook-Seite verknüpft) | Graph API Explorer: User-Token mit instagram_basic, instagram_content_publish, pages_show_list, pages_read_engagement, business_management; dann lokal `INSTAGRAM_APP_ID=… INSTAGRAM_APP_SECRET=… npm run social -- meta-setup --user-token <token>`. Der Seiten-Token läuft nicht ab |
| `X_API_KEY`, `X_API_SECRET`, `X_ACCESS_TOKEN`, `X_ACCESS_SECRET` | X (kostet Geld, siehe unten) | console.x.com → App mit „Read and write“ → Keys + Access Token für @endgamekingcom |
| `GH_ADMIN_TOKEN` | erneuert den Threads-Token montags automatisch (sonst nach 60 Tagen tot) | Fine-grained PAT, nur dieses Repo, Berechtigung „Secrets: Read and write“ |

Optional als Variable: `X_MONTHLY_BUDGET_USD` (Standard 8). X rechnet pro Post ab (2026: etwa 0,015 $, mit Link
0,20 $). Die Pipeline schätzt 0,25 $ pro Post samt Link-Reply und setzt X aus, wenn das Budget erreicht ist.

## Regeln, die der Code einhält

- Marken-Konto: Texte sprechen als „wir“/EndGameKing, keine erfundenen Personen, Zahlen oder Erlebnisse.
- Auf X das Konto als automatisiert kennzeichnen (Settings → Your account → Account information → Automation).
- Ein Post pro Slot, offizielle APIs, kein Umgehen von Limits, keine automatischen DMs oder Kommentare.
- Keine Partien von Nutzern: Datenschutz.

## Reels (Format `reel`)

Jeden zweiten Tag rendert der Entwurfslauf ein 3D-Promo-Video mit `scripts/video.py make REZEPT --seed N`
(1080 x 1920, etwa 15 s, ohne Ton, etwa eine Minute im Lauf). Die Rezepte stehen in `REELS` in `content.ts`, jeweils
mit einer Zeile, die sagt, was das Video zeigt; dran ist das Rezept, das am längsten nicht lief, jede Runde mit neuem
Seed (anderer Schnitt). Das Video liegt im Supabase-Bucket `social` (bis 50 MB je Datei), das Issue verlinkt es.
Gepostet wird als Instagram-Reel (auch im Feed), Threads-Video, Bluesky-Video und Facebook-Video; X wird bei Reels
übersprungen. Rendert ein Video nicht, entstehen die anderen Entwürfe trotzdem und der Fehler landet im
Fehler-Issue. Abschalten: Repo-Variable `SOCIAL_REELS` auf `0`.

## Nachrichten (Format `news`)

Der Entwurfslauf holt selbst frische Schach-Meldungen (`news.ts`): laufende Top-Turniere aus der offenen Lichess-Übertragungs-API sowie Schlagzeilen der letzten 36 Stunden aus den Feeds von Chess.com, FIDE und Lichess. Gepostet wird eine eigene kurze Zeile mit Überschrift und Quellenlink, nie der Artikeltext. Höchstens jeder dritte Entwurf ist eine Meldung. Themen wie Todesfälle, Betrugsvorwürfe oder Rechtsstreit werden übersprungen. Fällt ein Feed aus, wird er ausgelassen. Weitere Feeds: `FEEDS` in `news.ts`.

Jede Meldung wird eine Slideshow: Titelfolie mit Foto und großer Überschrift, dann die Live-Bretter oder bis zu drei weitere Meldungen (je eigene Folie mit Foto), am Ende eine Abschlussfolie. Fotos kommen aus Wikimedia Commons (`photos.ts`), nur freie Lizenzen (gemeinfrei, CC0, CC BY, CC BY-SA): zuerst ein Foto des Ereignisses (Turniername oder Namen aus der Überschrift müssen im Dateinamen stehen), sonst ein allgemeines Schachfoto, sonst die eigene Grafik. Urheber und Lizenz stehen klein auf der Folie, in der Instagram-Beschreibung und im Issue. Fotos von Nachrichtenseiten werden nie übernommen.

Bilder: Fotos aus Artikeln werden nie übernommen (Urheberrecht der Fotografen und Verlage). Stattdessen zeichnet die Pipeline eigene Folien: Überschriften-Karte, bei Live-Turnieren die drei Spitzenbretter als Stellung aus dem offenen Lichess-PGN (Züge und Namen sind Fakten), bei Schlagzeilen eine zweite Karte mit weiteren Überschriften des Tages samt Quelle.
