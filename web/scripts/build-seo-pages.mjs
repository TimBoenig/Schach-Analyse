// Builds the static landing pages that search engines can index
// (public/<slug>.html, served at /<slug> by Vercel's cleanUrls) and the
// sitemap. The app itself is a single-page app with #/ routes, which Google
// treats as one page; these pages give each search intent its own address,
// title and text. Run: npx vite-node scripts/build-seo-pages.mjs
// (vite-node, so the opening pages can read the app's TypeScript opening book).
// Rule as everywhere: nothing invented (no ratings, no user numbers, no quotes).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Chess } from "chess.js";
import { OPENING_LIBRARY } from "../src/domain/training/library.ts";
import { TRAP_LIBRARY } from "../src/ui/studio/trapLibrary.ts";
import { EN } from "../src/i18n/en.ts";
import { OPENINGS, TRAPS } from "./seo-openings.mjs";

const PUBLIC = fileURLToPath(new URL("../public/", import.meta.url));
// Keep in step with src/brand.ts (this script runs in plain Node, without the TS build).
const BRAND = "EndGameKing";
const SITE_URL = "https://endgameking.com";
const OG_IMAGE = `${SITE_URL}/icons/og-image.png`;

// Price wording of the review-limit pages in one place: it must change before
// EndGameKing Plus starts (legal-audit 2026-12-13), then edit only these lines.
const OFFER = {
  en: { free: "free", limit: "no daily limit", short: "Free, no daily limit", title: "Free Chess Game Review – No Daily Limit" },
  de: { free: "kostenlos", limit: "ohne Tageslimit", short: "Kostenlos, ohne Tageslimit", title: "Schach Partieanalyse kostenlos – ohne Tageslimit" },
};

// Fixed words of the page frame per language.
const UI = {
  de: {
    toApp: "Zur App", crumbs: "Brotkrumen", faq: "Häufige Fragen", start: "Partien jetzt analysieren", again: "Kostenlos starten",
    more: "Mehr zu EndGameKing", moreLabel: "Weitere Themen", legal: "Impressum", privacy: "Datenschutz", locale: "de_DE",
    where: "Wo spielst du?", user: "Benutzername", go: "Partien analysieren", ph: "Dein Benutzername",
    note: "Ohne Konto und ohne Passwort. Nur dein öffentlicher Benutzername.",
  },
  en: {
    toApp: "Open the app", crumbs: "Breadcrumbs", faq: "Questions", start: "Review my games now", again: "Start for free",
    more: "More from EndGameKing", moreLabel: "More topics", legal: "Legal notice", privacy: "Privacy", locale: "en_US",
    where: "Where do you play?", user: "Username", go: "Review my games", ph: "Your username",
    note: "No account, no password. Only your public username.",
  },
};

const PAGES = [
  {
    slug: "schachanalyse",
    start: true,
    title: "Schachanalyse online kostenlos – ohne Limit und Anmeldung",
    description:
      "Schachanalyse online und kostenlos: Benutzernamen von chess.com oder Lichess eingeben, alle Partien prüfen lassen und Fehlermuster sehen. Ohne Anmeldung.",
    label: "Schachanalyse",
    h1: "Schachanalyse kostenlos und ohne Limit",
    lead: "Eine gute Schachanalyse zeigt nicht nur, welchen Zug du in einer Partie verpasst hast, sondern was sich über viele Partien wiederholt. Genau das macht EndGameKing.",
    sections: [
      {
        h: "Was eine Partieanalyse leisten sollte",
        p: [
          "Die Schach-Engine bewertet jede Stellung und nennt den besten Zug. Für den Alltag reicht das nicht: Wer 200 Partien spielt, will wissen, in welcher Phase er Punkte verschenkt, welche Eröffnungen nicht laufen und welche Art von Fehler am teuersten ist.",
          "EndGameKing prüft jede deiner Partien Zug für Zug und fasst die Ergebnisse zu einem Profil zusammen. Es zeigt Stärken und Schwächen in Eröffnung, Mittelspiel und Endspiel, deine teuersten Fehler und die Muster, die sich wiederholen.",
        ],
      },
      {
        h: "So läuft die Analyse bei EndGameKing",
        ol: [
          "Benutzernamen bei chess.com oder Lichess eingeben, ohne Passwort und ohne Anmeldung.",
          "Die Partien werden geladen und mit der Engine Caissa geprüft, erst schnell, dann gründlich.",
          "Du siehst dein Profil, deine Eröffnungen und deinen teuersten Fehler.",
          "Aus deinen eigenen Fehlstellungen entstehen Aufgaben für ein tägliches Training.",
        ],
      },
      {
        h: "Läuft auf deinem Gerät",
        p: [
          "Die Engine ist als WebAssembly in die Seite eingebaut und rechnet in deinem Browser. Deine Partien werden dafür nicht an einen Analyse-Server geschickt. Nach dem ersten Laden funktioniert die App auch offline und lässt sich auf dem Handy oder iPad als App installieren.",
        ],
      },
    ],
    faq: [
      ["Ist die Schachanalyse wirklich kostenlos?", "Ja. Analyse, Statistik, Training und Liga kosten nichts: kein Abo, keine Werbung, keine Kreditkarte, unbegrenzt viele Partien."],
      ["Brauche ich ein Konto?", "Nein. Ein Konto ist nur nötig, wenn du Partien zwischen mehreren Geräten abgleichen willst."],
      ["Welche Engine wird benutzt?", "Caissa, eine quelloffene Schach-Engine (MIT-Lizenz), die als WebAssembly im Browser läuft."],
    ],
  },
  {
    slug: "schachpartien-analysieren",
    title: "Schachpartien analysieren: 4 Schritte zu deinen Fehlern",
    description:
      "Schachpartien richtig analysieren: Partien sammeln, Züge bewerten, Muster finden, gezielt üben. Mit kostenloser Engine-Analyse ohne Anmeldung.",
    label: "Partien analysieren",
    h1: "Schachpartien analysieren: so findest du deine echten Fehler",
    lead: "Die meisten Spieler schauen sich nach einer Niederlage den größten Patzer an und machen weiter. Wer seine Partien systematisch analysiert, findet die Fehler, die er immer wieder macht.",
    sections: [
      {
        h: "Schritt 1: Partien sammeln",
        p: [
          "Je mehr Partien, desto verlässlicher das Bild. Ein einzelner Patzer sagt wenig, aber zehn ähnliche Fehler in zwanzig Partien sind ein Muster. EndGameKing lädt deine Partien direkt von chess.com oder Lichess, du gibst nur deinen Benutzernamen ein.",
        ],
      },
      {
        h: "Schritt 2: Jeden Zug bewerten lassen",
        p: [
          "Die Engine vergleicht deinen Zug mit dem besten Zug der Stellung. Der Unterschied ist der Verlust, und er wird als Genauigkeit, Ungenauigkeit, Fehler oder Patzer eingeordnet. Entscheidende Stellungen prüft EndGameKing noch einmal tiefer.",
        ],
      },
      {
        h: "Schritt 3: Muster erkennen",
        p: [
          "Wichtig ist nicht der einzelne Zug, sondern die Frage, wo du Punkte verlierst: in der Eröffnung, im Endspiel, unter Zeitdruck oder mit einer bestimmten Farbe. EndGameKing sortiert deine Fehler nach Phase, Eröffnung und Art und zeigt, was dich am meisten kostet.",
        ],
      },
      {
        h: "Schritt 4: Gezielt üben",
        p: [
          "Aus deinen Fehlstellungen entstehen Aufgaben: die Stellung, in der du danebengegriffen hast, und die Frage nach dem besseren Zug. Ein kurzer Tagesplan wiederholt Aufgaben nach festen Abständen, damit sie hängenbleiben.",
        ],
      },
    ],
    faq: [
      ["Wie viele Partien brauche ich für eine sinnvolle Analyse?", "Für erste Hinweise reichen etwa zwanzig Partien. EndGameKing zeigt Aussagen erst, wenn genug Partien dahinterstehen, und markiert unsichere Werte."],
      ["Kann ich auch eine einzelne Partie als PGN analysieren?", "Ja, PGN-Dateien lassen sich importieren und Zug für Zug mit der Engine durchgehen."],
      ["Wie lange dauert die Analyse?", "Das hängt von Gerät und Partienzahl ab. Die schnelle Runde liefert nach wenigen Minuten erste Ergebnisse, die gründliche läuft danach weiter."],
    ],
  },
  {
    slug: "chess-com-analyse",
    start: true,
    title: "chess.com Analyse kostenlos – alle Partien ohne Limit",
    description:
      "chess.com Analyse ohne Tageslimit: Benutzernamen eingeben, alle Partien laden und Fehlermuster, Eröffnungen und Genauigkeit auswerten. Kostenlos.",
    label: "chess.com Analyse",
    h1: "chess.com Analyse: alle Partien ohne Limit",
    lead: "Du spielst auf chess.com und willst mehr wissen als die Genauigkeit einer einzelnen Partie? EndGameKing lädt deine Partien und wertet sie gemeinsam aus.",
    sections: [
      {
        h: "So holst du deine chess.com Partien",
        ol: [
          "EndGameKing öffnen und „Partien importieren“ wählen.",
          "Deinen chess.com Benutzernamen eingeben. Ein Passwort ist nicht nötig, es werden nur öffentliche Partien gelesen.",
          "Zeitraum wählen und starten. Mit „Neueste holen“ lädst du später nur neue Partien nach.",
        ],
      },
      {
        h: "Was du über deine Partien erfährst",
        p: [
          "Blitz, Schnellschach und Tagesschach lassen sich getrennt betrachten. Du siehst deine Wertungsentwicklung, deine Ergebnisse mit Weiß und Schwarz, deine häufigsten Eröffnungen und die Stellen, an denen du Punkte verlierst.",
          "Dazu kommt ein Profil mit Stärken und Schwächen, ein Eröffnungsbaum aus deinen eigenen Partien und ein Trainingsplan, der bei deinen schwächsten Bereichen ansetzt.",
        ],
      },
      {
        h: "Wo EndGameKing sich von der Analyse auf chess.com unterscheidet",
        p: [
          "Die Partieanalyse auf chess.com betrachtet eine Partie nach der anderen. EndGameKing legt alle Partien übereinander und sucht, was sich wiederholt. Die Engine rechnet dabei auf deinem Gerät, es gibt kein Tageslimit.",
          "EndGameKing ist ein unabhängiges Projekt und steht in keiner Verbindung zu chess.com.",
        ],
      },
    ],
    faq: [
      ["Brauche ich meinen chess.com Login?", "Nein. EndGameKing liest nur öffentlich abrufbare Partien über deinen Benutzernamen."],
      ["Gibt es ein Limit für die Zahl der Analysen?", "Nein. Die Analyse läuft auf deinem Gerät und hat kein Tageslimit."],
      ["Kann ich Freunde von chess.com vergleichen?", "Ja. Du kannst Freunde und Gegner anlegen und eine Rangliste und einen Direktvergleich ansehen."],
    ],
  },
  {
    slug: "lichess-analyse",
    title: "Lichess Analyse: alle Partien auf einmal auswerten",
    description:
      "Lichess Partien kostenlos analysieren: Benutzernamen eingeben, alle Partien auf einmal prüfen und sehen, wo du immer wieder Punkte verlierst.",
    label: "Lichess Analyse",
    h1: "Lichess Partien analysieren und Muster finden",
    lead: "Lichess zeigt dir jede Partie einzeln. EndGameKing wertet alle deine Lichess-Partien zusammen aus und zeigt, wo du regelmäßig Punkte verlierst.",
    sections: [
      {
        h: "Lichess Partien importieren",
        p: [
          "Gib deinen Lichess-Benutzernamen ein, mehr braucht es nicht. EndGameKing lädt deine öffentlichen Partien und prüft sie mit der Engine. Wer auf Lichess und chess.com spielt, kann beide Konten zusammen auswerten.",
        ],
      },
      {
        h: "Was dabei herauskommt",
        ul: [
          "Profil mit Stärken und Schwächen je Spielphase",
          "Eröffnungen mit eigenem Eröffnungsbaum und den Stellen, an denen du aus dem Repertoire fällst",
          "Zugbilanz: welche Art von Zügen dir gelingt und welche nicht",
          "Die teuersten Fehler und der Trainingsplan dazu",
        ],
      },
      {
        h: "Offline und ohne Werbung",
        p: [
          "Die Engine rechnet in deinem Browser, die App funktioniert nach dem ersten Laden auch ohne Internet. Es gibt keine Werbung und keine Tracker.",
          "EndGameKing ist ein unabhängiges Projekt und steht in keiner Verbindung zu Lichess.",
        ],
      },
    ],
    faq: [
      ["Kann ich Lichess und chess.com gemeinsam auswerten?", "Ja. Beide Quellen landen im selben Profil, die Wertungen werden je Plattform getrennt geführt."],
      ["Muss ich mich bei Lichess anmelden?", "Nein, es werden nur öffentliche Partien über den Benutzernamen geladen."],
    ],
  },
  {
    slug: "schach-training",
    title: "Schachtraining kostenlos: Aufgaben aus deinen Partien",
    description:
      "Schachtraining online und kostenlos: Aufgaben aus deinen eigenen Fehlern, Tagesplan, Puzzles und Endspiel-Übungen. Ohne Werbung, ohne Anmeldung.",
    label: "Schach Training",
    h1: "Schach verbessern mit Aufgaben aus deinen eigenen Partien",
    lead: "Zufällige Taktikaufgaben trainieren, was ein Aufgabenbuch für wichtig hält. Wer besser werden will, übt besser das, was in den eigenen Partien schiefgeht.",
    sections: [
      {
        h: "Aufgaben aus deinen Fehlstellungen",
        p: [
          "EndGameKing macht aus deinen analysierten Partien Übungen: Blunder-Check, Chancen nutzen, Eröffnungsfehler, Endspiel-Aufgaben, Vorteil verwerten und zähe Verteidigung. Jede Aufgabe ist eine Stellung, die du selbst auf dem Brett hattest.",
        ],
      },
      {
        h: "Ein kurzer Tagesplan",
        p: [
          "Du wählst, wie viel Zeit du hast. Der Tagesplan verteilt sie auf deine schwächsten Bereiche, wiederholt fällige Aufgaben und hält eine Stärke warm. Wiederholt wird nach festen Abständen von 1, 3, 7, 14 und 30 Tagen, damit gelöste Aufgaben nicht wieder vergessen werden.",
        ],
      },
      {
        h: "Endspiele und Eröffnungen",
        p: [
          "In der Endspiel-Schule spielst du 25 Lehrstellungen gegen die Engine zu Ende, von den Grundmatts bis zu Lucena und Philidor. Für deine Eröffnungen übst du die eigene Hauptvariante, in der typische Fehler durch den Engine-Zug ersetzt sind.",
        ],
      },
    ],
    faq: [
      ["Wie viel Zeit brauche ich am Tag?", "Das bestimmst du selbst. Der Tagesplan richtet sich nach der Zeit, die du einstellst."],
      ["Kostet das Training etwas?", "Nein. Training, Analyse und Statistik sind kostenlos und ohne Werbung."],
    ],
  },
  {
    slug: "schach-eroeffnungen-analyse",
    title: "Schach-Eröffnungen analysieren: was läuft, was nicht",
    description:
      "Deine Schach-Eröffnungen kostenlos auswerten: Ergebnis je Eröffnung mit Weiß und Schwarz, eigener Eröffnungsbaum und die Züge, die dich Punkte kosten.",
    label: "Eröffnungen",
    h1: "Eröffnungen analysieren: welche laufen, welche nicht",
    lead: "Du spielst seit Jahren dieselben Eröffnungen, aber läuft das Repertoire wirklich? Die eigenen Partien geben die Antwort.",
    sections: [
      {
        h: "Dein Eröffnungsbaum",
        p: [
          "EndGameKing baut aus deinen Partien einen Eröffnungsbaum: welche Züge du in welcher Stellung spielst und wie die Partien ausgehen. Du siehst auf einen Blick, wo dein Repertoire Lücken hat.",
        ],
      },
      {
        h: "Eröffnungen mit Ergebnis",
        p: [
          "Je Eröffnung zeigt die Auswertung deine Partien und Ergebnisse, getrennt nach Weiß und Schwarz. So erkennst du, welche Eröffnung dir Punkte bringt und welche dich Punkte kostet.",
        ],
      },
      {
        h: "Vom Fehler zur Aufgabe",
        p: [
          "Stellen, in denen du früh aus der Theorie fällst oder einen Fehler machst, werden zu Trainingsaufgaben. So übst du genau die Varianten, die in deinen Partien vorkommen.",
        ],
      },
    ],
    faq: [
      ["Brauche ich dafür eine Analyse jeder Partie?", "Die Ergebnisse je Eröffnung stehen schon nach dem Import fest, die Bewertung der Züge kommt mit der Analyse dazu."],
      ["Gibt es ein Eröffnungsbuch?", "Ja, ein Eröffnungsbuch ist in die App eingebaut und funktioniert auch offline."],
    ],
  },
  {
    // Search Console 2026-12-18: "schach endspiel übungen" had impressions but no page for it.
    slug: "schach-endspiel-uebungen",
    title: "Schach Endspiel Übungen: 25 Lektionen gegen die Engine",
    description:
      "Schach-Endspiele üben: 25 Lektionen von Grundmatts über Opposition bis Lucena und Philidor, gegen die Engine zu Ende gespielt. Kostenlos im Browser.",
    label: "Endspiel-Übungen",
    h1: "Schach-Endspiele üben: vom Grundmatt bis Lucena",
    lead: "Viele Partien werden im Endspiel verschenkt: ein Patt statt Matt, die falsche Opposition, der Turm auf dem falschen Feld. Die Endspiel-Schule von EndGameKing übt genau diese Stellungen, und zwar am Brett gegen die Engine statt mit Lesen.",
    sections: [
      {
        h: "Fünf Kapitel, 25 Lektionen",
        ul: [
          "Grundmatts: Matt mit der Dame, mit dem Turm, mit zwei Türmen und mit zwei Läufern",
          "Bauernendspiele: Quadratregel, Opposition, Fernopposition, Randbauer, Bauerndurchbruch, entfernter Freibauer und Rétis Wunder",
          "Turmendspiele: Lucena-Stellung, Philidor-Verteidigung, König abschneiden, Vancura-Verteidigung und mehr",
          "Dame und Leichtfiguren: Dame gegen Bauer auf der 7. Reihe, der falsche Läufer, ungleichfarbige Läufer",
          "Meisterprüfung: Saavedra-Studie, Dame gegen Turm und Matt mit Läufer und Springer",
        ],
      },
      {
        h: "So läuft eine Übung",
        p: [
          "Jede Lektion ist eine Stellung mit einer klaren Aufgabe: gewinnen, in einer Zugzahl mattsetzen oder Remis halten. Du spielst sie gegen die Engine zu Ende, die sich bestmöglich wehrt. Erst wenn das Ergebnis stimmt, gilt die Lektion als gelöst.",
          "Mit jeder gelösten Lektion steigst du im Rang, vom Bauern bis zum Endspielkönig. Alle Stellungen sind mit der Engine geprüft, damit die Aufgabe auch wirklich zu schaffen ist.",
        ],
      },
      {
        h: "Endspiele aus deinen eigenen Partien",
        p: [
          "Wenn du deine Partien von chess.com oder Lichess analysieren lässt, zeigt EndGameKing auch, wie viele Punkte du im Endspiel verlierst. Endspielstellungen, in denen du danebengegriffen hast, landen als Aufgaben in deinem Tagesplan.",
        ],
      },
    ],
    faq: [
      ["Sind die Endspiel-Übungen kostenlos?", "Ja. Die Endspiel-Schule ist wie Analyse und Training kostenlos und ohne Werbung."],
      ["Brauche ich ein Konto?", "Nein. Dein Fortschritt wird auf deinem Gerät gespeichert. Ein Konto ist nur nötig, wenn du ihn zwischen Geräten abgleichen willst."],
      ["Für welche Spielstärke sind die Übungen?", "Die ersten Kapitel sind für Einsteiger, die Turmendspiele und die Meisterprüfung fordern auch Vereinsspieler."],
    ],
  },
  {
    slug: "ueber-endgameking",
    title: "Über EndGameKing – Schachanalyse aus Hamburg",
    description:
      "EndGameKing ist ein unabhängiges Schachanalyse-Projekt aus Hamburg: kostenlos, ohne Werbung, die Engine rechnet auf deinem Gerät.",
    label: "Über EndGameKing",
    h1: "Über EndGameKing",
    lead: "EndGameKing ist eine kostenlose Schachanalyse-App für Spieler von chess.com und Lichess. Sie entsteht in Hamburg und wird von einer einzelnen Person gebaut.",
    sections: [
      {
        h: "Die Idee",
        p: [
          "Wer wissen will, welchen Zug er in einer Partie verpasst hat, findet überall Antworten. EndGameKing beantwortet die größere Frage: Woran muss ich insgesamt arbeiten? Dafür werden alle Partien zusammen ausgewertet.",
        ],
      },
      {
        h: "Was dahintersteckt",
        ul: [
          "Engine: Caissa, quelloffen (MIT-Lizenz), als WebAssembly im Browser",
          "Daten: Partien liegen auf deinem Gerät, ein Konto ist freiwillig",
          "Kosten: derzeit keine, keine Werbung, keine Tracker",
          "Plattformen: im Browser, als App auf Handy, iPad und PC installierbar",
        ],
      },
      {
        h: "Kontakt",
        p: [
          "Fragen, Ideen und Fehlermeldungen gehen an support@endgameking.com. Betreiber und Anschrift stehen im Impressum.",
        ],
      },
    ],
    faq: [
      ["Wer steckt hinter EndGameKing?", "Tim Bönig aus Hamburg. Das Projekt ist unabhängig und gehört zu keinem Konzern."],
      ["Wie unterscheidet sich EndGameKing von chess.com und Lichess?", "Beide zeigen eine Partie nach der anderen. EndGameKing wertet alle Partien zusammen aus und baut daraus Profil und Training."],
    ],
  },
  {
    slug: "free-chess-game-review",
    lang: "en",
    alt: "partieanalyse-ohne-limit",
    start: true,
    title: OFFER.en.title,
    description: `Used up your chess.com game review for today? Enter your chess.com or Lichess username and review all your games, ${OFFER.en.free}, with ${OFFER.en.limit}.`,
    label: "Free game review",
    h1: "Out of game reviews? Review all your games here",
    lead: `Enter your chess.com or Lichess username below. EndGameKing loads your public games and checks every move with a chess engine that runs in your browser. ${OFFER.en.short}.`,
    sections: [
      {
        h: "Why there is no daily limit",
        p: [
          "A game review costs engine time. Sites that run the engine on their own servers pay for every review, so free accounts get a limited number. EndGameKing runs the engine, Caissa, as WebAssembly on your own device. Your device does the work, so there is nothing to ration.",
          "The flip side: how fast a review runs depends on your device. A recent laptop is quicker than an old phone, and you can choose how deep the engine should look.",
        ],
      },
      {
        h: "How it works",
        ol: [
          "Pick chess.com or Lichess and type your username. No password, no sign-up.",
          "Your public games are loaded and checked move by move, a quick pass first, then a deeper one.",
          "Every move gets a rating from best move to blunder, and critical moments are checked again more deeply.",
          "Across all your games you see where you lose points: by phase, opening and type of mistake.",
        ],
      },
      {
        h: "More than one game at a time",
        p: [
          "A single review shows the move you missed today. Looking at many games together shows the mistakes you keep making. EndGameKing builds a profile with strengths and weaknesses, your opening tree and a short daily training plan made from positions in your own games.",
        ],
      },
      {
        h: "Other free options",
        p: [
          "Lichess has a free analysis board: you can paste a PGN from any site and let its engine check the game. That works well for one game. EndGameKing is made for reviewing all your games and finding patterns.",
          "EndGameKing is an independent project. It is not affiliated with, endorsed by or connected to Chess.com or Lichess. Names are used only to describe which games can be loaded.",
        ],
      },
    ],
    faq: [
      ["Do I need my chess.com password?", "No. Only your username. EndGameKing reads games that are publicly available for that username."],
      ["Is there a limit on how many games I can review?", `Not at the moment: the engine runs on your device, so there is ${OFFER.en.limit}.`],
      ["How long does a review take?", "That depends on your device and the depth you pick. The quick pass shows first results after a few minutes for a typical batch of games, the deeper pass keeps running afterwards."],
      ["Do I need an account?", "No. An account is optional and only syncs your analyses between devices."],
      ["Is the site in English?", "Yes. The app follows your browser's language and can be switched between English and German in the settings."],
    ],
  },
  {
    slug: "partieanalyse-ohne-limit",
    lang: "de",
    alt: "free-chess-game-review",
    start: true,
    title: OFFER.de.title,
    description: `Partieanalyse auf chess.com für heute aufgebraucht? chess.com- oder Lichess-Benutzernamen eingeben und alle Partien prüfen, ${OFFER.de.free} und ${OFFER.de.limit}.`,
    label: "Partieanalyse ohne Limit",
    h1: "Keine Analysen mehr übrig? Hier alle Partien prüfen",
    lead: `Gib unten deinen Benutzernamen bei chess.com oder Lichess ein. EndGameKing lädt deine öffentlichen Partien und prüft jeden Zug mit einer Schach-Engine, die in deinem Browser rechnet. ${OFFER.de.short}.`,
    sections: [
      {
        h: "Warum es kein Tageslimit gibt",
        p: [
          "Eine Partieanalyse kostet Rechenzeit. Wer die Engine auf eigenen Servern laufen lässt, bezahlt jede Analyse, deshalb bekommen kostenlose Konten nur eine begrenzte Zahl. EndGameKing lässt die Engine Caissa als WebAssembly auf deinem Gerät rechnen. Dein Gerät macht die Arbeit, also gibt es nichts zu rationieren.",
          "Die Kehrseite: Wie schnell die Analyse läuft, hängt von deinem Gerät ab. Ein neuer Laptop ist schneller als ein altes Handy, und du kannst einstellen, wie tief die Engine rechnet.",
        ],
      },
      {
        h: "So funktioniert es",
        ol: [
          "chess.com oder Lichess wählen und Benutzernamen eingeben. Kein Passwort, keine Anmeldung.",
          "Deine öffentlichen Partien werden geladen und Zug für Zug geprüft, erst schnell, dann gründlich.",
          "Jeder Zug wird eingeordnet, vom besten Zug bis zum Patzer, entscheidende Stellungen werden tiefer nachgeprüft.",
          "Über alle Partien siehst du, wo du Punkte verlierst: nach Phase, Eröffnung und Art des Fehlers.",
        ],
      },
      {
        h: "Mehr als eine Partie auf einmal",
        p: [
          "Eine einzelne Analyse zeigt den Zug, den du heute verpasst hast. Viele Partien zusammen zeigen die Fehler, die du immer wieder machst. EndGameKing baut daraus ein Profil mit Stärken und Schwächen, deinen Eröffnungsbaum und einen kurzen Tagesplan aus Stellungen deiner eigenen Partien.",
        ],
      },
      {
        h: "Andere kostenlose Wege",
        p: [
          "Lichess hat ein kostenloses Analysebrett: Dort kannst du eine PGN von jeder Seite einfügen und von der Engine prüfen lassen. Für eine einzelne Partie klappt das gut. EndGameKing ist dafür gemacht, alle deine Partien zu prüfen und Muster zu finden.",
          "EndGameKing ist ein unabhängiges Projekt und steht in keiner Verbindung zu Chess.com oder Lichess. Die Namen stehen hier nur, um zu beschreiben, welche Partien sich laden lassen.",
        ],
      },
    ],
    faq: [
      ["Brauche ich mein chess.com Passwort?", "Nein. Nur deinen Benutzernamen. EndGameKing liest die Partien, die zu diesem Namen öffentlich abrufbar sind."],
      ["Gibt es ein Limit für die Zahl der Analysen?", `Derzeit nicht: Die Engine rechnet auf deinem Gerät, deshalb gilt ${OFFER.de.limit}.`],
      ["Wie lange dauert die Analyse?", "Das hängt von deinem Gerät und der gewählten Tiefe ab. Die schnelle Runde zeigt bei üblich vielen Partien nach wenigen Minuten erste Ergebnisse, die gründliche läuft danach weiter."],
      ["Brauche ich ein Konto?", "Nein. Ein Konto ist freiwillig und gleicht nur deine Analysen zwischen Geräten ab."],
    ],
  },
];

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// ---- English opening and trap pages (/opening/<slug>), lines from the app's opening book ----

const en = (de) => {
  if (!EN[de] && /[äöüßÄÖÜ]|Falle|Gegen|Variante/.test(de)) throw new Error(`No English text for "${de}"`);
  return EN[de] ?? de; // names like "Winawer" are the same in both languages
};
const moveNo = (ply, san, always) => (ply % 2 === 0 ? `${ply / 2 + 1}.${san}` : always ? `${(ply + 1) / 2}...${san}` : san);
/** "1.e4 e5 2.Nf3", with the move at `mark` (0-based ply) in bold and a "?". */
const numbered = (sans, mark = -1) =>
  sans.map((s, i) => (i === mark ? `<strong>${esc(moveNo(i, s, true))}?</strong>` : esc(moveNo(i, s, i === mark + 1 && mark >= 0)))).join(" ");
const play = (sans) => {
  const chess = new Chess();
  for (const s of sans) chess.move(s); // throws on an illegal move: the build stops
  return chess;
};

// shortcut: Unicode pieces depend on the visitor's fonts (U+FE0E keeps the pawn from turning into an emoji); swap for SVG pieces if a device draws boxes.
const GLYPH = { k: "\u265A", q: "\u265B", r: "\u265C", b: "\u265D", n: "\u265E", p: "\u265F\uFE0E" };
function boardSvg(sans, flip, label) {
  const rows = play(sans).board();
  let out = `<figure class="board"><svg viewBox="0 0 360 360" role="img" aria-label="${esc(label)}">`;
  for (let r = 0; r < 8; r++)
    for (let f = 0; f < 8; f++) {
      const [x, y] = flip ? [(7 - f) * 45, (7 - r) * 45] : [f * 45, r * 45];
      out += `<rect x="${x}" y="${y}" width="45" height="45" fill="${(r + f) % 2 ? "#6b7394" : "#d9dde8"}"/>`;
      const sq = rows[r][f];
      if (sq) out += `<text x="${x + 22.5}" y="${y + 25}" class="${sq.color}">${GLYPH[sq.type]}</text>`;
    }
  return `${out}</svg><figcaption>${esc(label)}</figcaption></figure>\n`;
}
const after = (sans) => `Position after ${moveNo(sans.length - 1, sans[sans.length - 1], true)}`;
const HUB = { slug: "chess-openings", label: "Chess openings" };
const pageBase = { lang: "en", group: "openings", start: true };

const openingPages = OPENINGS.map((o) => {
  const book = OPENING_LIBRARY.find((b) => b.key === o.key);
  const board = o.board.split(" ");
  if (book.lines[0].moves.split(" ").slice(0, board.length).join(" ") !== o.board) throw new Error(`${o.slug}: board is not the start of the book line`);
  const lines = book.lines.map((l) => `<h3>${esc(en(l.name))}</h3>\n<p class="line">${numbered(l.moves.split(" "))}</p>\n${l.plan ? `<p>${esc(en(l.plan))}</p>\n` : ""}`);
  return {
    ...pageBase,
    slug: `opening/${o.slug}`,
    parent: HUB,
    label: o.name,
    title: `${o.name}: Main Lines, Plans and Typical Mistakes`,
    description: `${o.name} explained: ${book.lines.length} engine-checked lines with plans, the typical mistakes on both sides, and a free review of your own games.`,
    h1: `${o.name}: main lines and typical mistakes`,
    lead: o.lead,
    sections: [
      { h: "The idea", html: boardSvg(board, book.color === "black", after(board)), p: [en(book.idea)] },
      { h: "Main lines", html: lines.join("") },
      { h: "Typical mistakes", ul: o.mistakes },
    ],
    faq: [
      ["Are these lines checked?", "Yes. Every line on this page comes from the opening book of EndGameKing, and every move in it was checked with a chess engine. The same lines are in the app's opening trainer."],
      [`How do I find out how I do with the ${o.name}?`, `Enter your chess.com or Lichess username above. EndGameKing loads your public games and shows your results and mistakes per opening, the ${o.name} included.`],
    ],
  };
});

const trapPages = TRAPS.map((t) => {
  const trap = TRAP_LIBRARY.find((x) => x.id === t.id);
  const chess = new Chess();
  chess.loadPgn(trap.pgn);
  const sans = chess.history();
  const err = trap.error - 1; // trap plies are 1-based
  const before = sans.slice(0, err);
  return {
    ...pageBase,
    slug: `opening/${t.slug}`,
    parent: HUB,
    label: t.name,
    title: `${t.name}: How the Trap Works and How to Avoid It`,
    description: `${t.name} explained move by move: the natural-looking mistake that walks into it, how to avoid it, and how to spot the pattern in your own games.`,
    h1: `${t.name}: how it works and how to avoid it`,
    lead: t.lead,
    sections: [
      {
        h: "The trap move by move",
        html: `${boardSvg(before.length ? before : sans.slice(0, 1), trap.side === "white" ? false : true, before.length ? `${after(before)}: the next move is the mistake` : "Starting position")}<p class="line">${numbered(sans, err)}</p>\n`,
        p: [`The mistake is ${moveNo(err, sans[err], true)}. It looks natural, and that is why it is played so often.${trap.mate ? " The line ends in checkmate." : ""}`],
      },
      { h: "How to avoid it", ul: t.avoid },
    ],
    faq: [
      [`Does the ${t.name} work against strong players?`, "Rarely. A trap needs a natural-looking mistake. Against correct defence the side setting it gets no advantage and is often worse."],
      ["How can I see which traps I fall for?", "Review your own games: EndGameKing checks every move and lists the positions where you lost the most, so you see when the same pattern keeps catching you."],
    ],
  };
});

const hubPage = {
  ...pageBase,
  slug: HUB.slug,
  label: HUB.label,
  noNav: true, // its sections already link every page
  title: "Chess Openings and Traps: Main Lines and Mistakes",
  description: "The most popular chess openings and traps explained: engine-checked main lines, plans, typical mistakes, and a free review of your own games.",
  h1: "Chess openings and traps",
  lead: "Main lines from EndGameKing's engine-checked opening book, the plans behind them and the mistakes that cost the most points at club level.",
  sections: [
    { h: "Openings", html: `<ul>${openingPages.map((p) => `<li><a href="/${p.slug}">${esc(p.label)}</a></li>`).join("")}</ul>\n` },
    { h: "Traps", html: `<ul>${trapPages.map((p) => `<li><a href="/${p.slug}">${esc(p.label)}</a></li>`).join("")}</ul>\n` },
  ],
  faq: [["Which opening should I learn first?", "The one you already play most. Enter your username above: EndGameKing shows which of your openings cost you the most points."]],
};
PAGES.push(hubPage, ...openingPages, ...trapPages);

function body(sec) {
  let out = `<h2>${esc(sec.h)}</h2>\n${sec.html ?? ""}`;
  for (const p of sec.p ?? []) out += `<p>${esc(p)}</p>\n`;
  if (sec.ol) out += `<ol>${sec.ol.map((x) => `<li>${esc(x)}</li>`).join("")}</ol>\n`;
  if (sec.ul) out += `<ul>${sec.ul.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>\n`;
  return out;
}

// Plain GET form: the app reads ?site=&name= at "/" and starts fetching (startLink in ui/stage/store.ts).
function startForm(u) {
  return `      <form class="start" action="/" method="get">
        <fieldset><legend>${u.where}</legend><label><input type="radio" name="site" value="chesscom" checked /> chess.com</label><label><input type="radio" name="site" value="lichess" /> Lichess</label></fieldset>
        <div class="row"><input name="name" aria-label="${u.user}" placeholder="${u.ph}" required minlength="2" maxlength="30" pattern="[A-Za-z0-9_\\-]+" autocomplete="username" autocapitalize="off" spellcheck="false" enterkeyhint="go" /><button class="cta" type="submit">${u.go}</button></div>
        <p class="note">${u.note}</p>
      </form>
`;
}

function render(page) {
  const lang = page.lang ?? "de";
  const u = UI[lang];
  const url = `${SITE_URL}/${page.slug}`;
  const ld = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "WebPage", "@id": `${url}#page`, url, name: page.title, description: page.description, inLanguage: lang, isPartOf: { "@id": `${SITE_URL}/#website` } },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: BRAND, item: `${SITE_URL}/` },
          ...(page.parent ? [{ "@type": "ListItem", position: 2, name: page.parent.label, item: `${SITE_URL}/${page.parent.slug}` }] : []),
          { "@type": "ListItem", position: page.parent ? 3 : 2, name: page.label, item: url },
        ],
      },
      {
        "@type": "FAQPage",
        mainEntity: page.faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
      },
    ],
  };
  const nav = page.noNav ? "" : PAGES.filter((p) => p.slug !== page.slug && (p.lang ?? "de") === lang && p.group === page.group)
    .map((p) => `<li><a href="/${p.slug}">${esc(p.label)}</a></li>`)
    .join("");
  return `<!doctype html>
<html lang="${lang}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${esc(page.title)}</title>
    <meta name="description" content="${esc(page.description)}" />
    <meta name="robots" content="index, follow, max-image-preview:large" />
    <meta name="theme-color" content="#0a0c11" />
    <link rel="canonical" href="${url}" />
${page.alt ? `    <link rel="alternate" hreflang="${lang}" href="${url}" />\n    <link rel="alternate" hreflang="${lang === "de" ? "en" : "de"}" href="${SITE_URL}/${page.alt}" />\n` : ""}    <link rel="icon" type="image/svg+xml" href="/icons/logo.svg" />
    <link rel="icon" type="image/png" sizes="64x64" href="/icons/favicon.png" />
    <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
    <meta property="og:site_name" content="${BRAND}" />
    <meta property="og:type" content="website" />
    <meta property="og:locale" content="${u.locale}" />
    <meta property="og:url" content="${url}" />
    <meta property="og:title" content="${esc(page.title)}" />
    <meta property="og:description" content="${esc(page.description)}" />
    <meta property="og:image" content="${OG_IMAGE}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${esc(page.title)}" />
    <meta name="twitter:description" content="${esc(page.description)}" />
    <meta name="twitter:image" content="${OG_IMAGE}" />
    <link rel="stylesheet" href="/seo.css" />
    <script type="application/ld+json">${JSON.stringify(ld)}</script>
  </head>
  <body>
    <header class="top"><a class="brand" href="/">&#9818; ${BRAND}</a><a class="cta small" href="/">${u.toApp}</a></header>
    <main>
      <nav class="crumbs" aria-label="${u.crumbs}"><a href="/">${BRAND}</a> &rsaquo; ${page.parent ? `<a href="/${page.parent.slug}">${esc(page.parent.label)}</a> &rsaquo; ` : ""}${esc(page.label)}</nav>
      <h1>${esc(page.h1)}</h1>
      <p class="lead">${esc(page.lead)}</p>
${page.start ? startForm(u) : `      <p><a class="cta" href="/">${u.start}</a></p>\n`}${page.sections.map(body).join("")}      <h2>${u.faq}</h2>
${page.faq.map(([q, a]) => `      <details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join("\n")}
${page.start ? startForm(u) : `      <p><a class="cta" href="/">${u.again}</a></p>\n`}${nav ? `      <nav class="more" aria-label="${u.moreLabel}"><h2>${u.more}</h2><ul>${nav}</ul></nav>` : ""}
    </main>
    <footer><a href="/#/rechtliches">${u.legal}</a> &middot; <a href="/#/rechtliches/datenschutz">${u.privacy}</a> &middot; ${BRAND}.com</footer>
  </body>
</html>
`;
}

mkdirSync(`${PUBLIC}opening`, { recursive: true });
// lastmod moves only when a page's HTML really changed, so search engines can trust it and recrawl just those pages.
const oldMap = existsSync(`${PUBLIC}sitemap.xml`) ? readFileSync(`${PUBLIC}sitemap.xml`, "utf8") : "";
const oldMod = Object.fromEntries([...oldMap.matchAll(/<loc>([^<]+)<\/loc>\s*<lastmod>([^<]+)<\/lastmod>/g)].map((m) => [m[1], m[2]]));
const today = new Date().toISOString().slice(0, 10);
const lastmod = {};
for (const page of PAGES) {
  const file = `${PUBLIC}${page.slug}.html`, html = render(page), url = `${SITE_URL}/${page.slug}`;
  lastmod[url] = existsSync(file) && readFileSync(file, "utf8") === html && oldMod[url] ? oldMod[url] : today;
  writeFileSync(file, html);
}

const urls = [`${SITE_URL}/`, ...PAGES.map((p) => `${SITE_URL}/${p.slug}`)];
writeFileSync(
  `${PUBLIC}sitemap.xml`,
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u, i) => `  <url>\n    <loc>${u}</loc>\n${lastmod[u] ? `    <lastmod>${lastmod[u]}</lastmod>\n` : ""}    <changefreq>monthly</changefreq>\n    <priority>${i === 0 ? "1.0" : "0.8"}</priority>\n  </url>`).join("\n")}
</urlset>
`,
);
console.log(`Wrote ${PAGES.length} pages and the sitemap to ${PUBLIC}`);
