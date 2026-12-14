// What Lucena can be asked in her chat: every topic with the question that
// stands for it (shown as a chip) and the words that lead to it, German and
// English. Words ending in "*" may continue ("schwäch*" finds "Schwächen" and
// "Endspielschwäche"), the others must be the whole word; several words are a
// phrase and count more. domain/coach/chat.ts does the matching.
import type { Pair } from "../pair";

export type TopicId =
  | "overview"
  | "weaknesses"
  | "strengths"
  | "errors"
  | "blunders"
  | "openings"
  | "phases"
  | "time"
  | "rating"
  | "form"
  | "style"
  | "training"
  | "goals"
  | "liga"
  | "lastGame"
  | "highlights"
  | "colors"
  | "tactics"
  | "conversion"
  | "when"
  | "speed"
  | "opponents"
  | "rivals"
  | "losses"
  | "runs"
  | "friends"
  | "finish"
  | "streak"
  | "data"
  | "privacy"
  | "help"
  | "import"
  | "tour"
  | "hello"
  | "thanks"
  | "who";

export interface Topic {
  id: TopicId;
  /** The question as the person would ask it. */
  ask: Pair;
  words: readonly string[];
}

// Order matters on a tie: the earlier topic wins.
export const TOPICS: readonly Topic[] = [
  {
    id: "weaknesses",
    ask: ["Was sind meine größten Schwächen?", "What are my biggest weaknesses?"],
    words: ["schwäch*", "schwach*", "baustelle*", "schlecht*", "verbesser*", "besser werden", "besser machen", "wie werde ich besser", "woran arbeiten", "arbeiten", "problem*", "defizit*", "weak*", "improve*", "get better", "work on", "bad at", "worst", "struggle*", "wo verliere ich", "punkte kosten", "kostet mich"],
  },
  {
    id: "strengths",
    ask: ["Was kann ich besonders gut?", "What am I good at?"],
    words: ["stärke*", "stark", "starken", "besonders gut", "gut kann", "kann ich gut", "talent*", "strength*", "strong*", "good at", "best at"],
  },
  {
    id: "errors",
    ask: ["Welche Fehler mache ich am häufigsten?", "Which mistakes do I make most often?"],
    words: ["fehler*", "fehlermuster", "häufigste*", "muster*", "mistake*", "error*", "pattern*", "gabel*", "fork*", "fesselung*", "pin", "pins", "matt übersehen", "motiv*"],
  },
  {
    id: "blunders",
    ask: ["Wie oft patze ich?", "How often do I blunder?"],
    words: ["patze*", "patzt", "blunder*", "einstell*", "eingestellt*", "figur verlier*", "figuren verlier*", "hängen lassen", "figuren ein", "figur ein", "hang*", "hung", "lose pieces", "drop pieces", "grobe fehler"],
  },
  {
    id: "openings",
    ask: ["Wie laufen meine Eröffnungen?", "How are my openings doing?"],
    words: ["eröffnung*", "repertoire*", "opening*", "theorie", "theory", "erster zug", "first move", "was soll ich spielen", "what should i play", "e4", "d4"],
  },
  {
    id: "phases",
    ask: ["In welcher Partiephase bin ich am schwächsten?", "In which phase of the game am I weakest?"],
    words: ["phase*", "partiephase*", "which phase", "welcher phase", "mittelspiel*", "endspiel*", "middlegame*", "endgame*", "ending*"],
  },
  {
    id: "time",
    ask: ["Wie gehe ich mit meiner Bedenkzeit um?", "How do I handle my clock?"],
    words: ["bedenkzeit", "zeitnot", "zeitmanagement", "zeiteinteilung", "uhr", "zeit", "zu schnell", "zu langsam", "auf zeit", "time", "clock", "time trouble", "time management", "too fast", "too slow", "flag*"],
  },
  {
    id: "rating",
    ask: ["Wo steht meine Wertung?", "Where does my rating stand?"],
    words: ["wertung*", "elo", "rating*", "wertungszahl", "performance", "spielstärke", "wie stark bin ich", "how strong am i", "punkte gewinn*"],
  },
  {
    id: "form",
    ask: ["Werde ich gerade besser?", "Am I getting better right now?"],
    words: ["form", "trend*", "entwicklung", "entwickel*", "fortschritt*", "verbessert", "besser", "better", "besser geworden", "schlechter geworden", "zuletzt", "letzte zeit", "letzten wochen", "aktuell", "gerade", "progress*", "improving", "getting better", "getting worse", "lately", "recently", "development"],
  },
  {
    id: "style",
    ask: ["Was für ein Spielertyp bin ich?", "What kind of player am I?"],
    words: ["stil", "spielstil", "spielertyp", "typ", "spiele ich aggressiv", "aggressiv", "positionell", "style", "player type", "kind of player", "aggressive", "positional", "profi-zwilling", "wem ähnel*"],
  },
  {
    id: "training",
    ask: ["Was soll ich heute trainieren?", "What should I train today?"],
    words: ["training*", "trainier*", "üben", "übung*", "aufgabe*", "puzzle*", "lernen", "was soll ich tun", "nächster schritt", "trainingsplan", "plan", "train*", "practice", "practise", "exercise*", "study", "what should i do", "next step", "homework", "hausaufgabe*"],
  },
  {
    id: "goals",
    ask: ["Wie stehe ich bei meinen Zielen?", "How am I doing on my goals?"],
    words: ["ziel", "ziele", "zielen", "vorgenommen", "goal", "goals", "target*"],
  },
  {
    id: "friends",
    ask: ["Wie stehe ich gegen meine Freunde?", "How do I do against my friends?"],
    words: ["gegen meine freunde", "gegen freunde", "gegen meinen freund", "bilanz gegen", "direkter vergleich", "direkte duelle", "against my friends", "against friends", "head to head", "head-to-head"],
  },
  {
    id: "liga",
    ask: ["Wo stehe ich in der Liga?", "Where do I stand in the league?"],
    words: ["liga", "rangliste", "tabelle", "platz", "freund*", "rivale*", "league", "ranking", "table", "friend*", "rival*", "leaderboard", "wochenwertung"],
  },
  {
    id: "lastGame",
    ask: ["Wie war meine letzte Partie?", "How was my last game?"],
    words: ["letzte partie", "letzten partie", "letztes spiel", "letzte spiel", "letzten spiel", "eben gespielt", "gerade gespielt", "last game", "latest game", "most recent game", "just played", "previous game"],
  },
  {
    id: "highlights",
    ask: ["Was waren meine besten Momente?", "What were my best moments?"],
    words: ["bester sieg", "beste partie", "besten momente", "rekord*", "brillant*", "großartig*", "highlight*", "stolz", "best win", "best game", "best moment*", "record*", "brilliant*", "proud"],
  },
  {
    id: "colors",
    ask: ["Spiele ich mit Weiß oder mit Schwarz besser?", "Do I play better as White or as Black?"],
    words: ["farbe*", "weiß oder schwarz", "schwarz oder weiß", "weiß oder mit schwarz", "schwarz oder mit weiß", "colour*", "color*", "white or black", "black or white", "white or as black", "black or as white"],
  },
  {
    id: "tactics",
    ask: ["Wie gut nutze ich die Fehler meiner Gegner?", "How well do I punish my opponents' mistakes?"],
    words: ["taktik*", "bestraf*", "chance*", "verpass*", "ausnutz*", "gegnerfehler", "fehler meiner gegner", "nutz*", "opponents mistakes", "tactic*", "punish*", "missed", "miss", "opportunit*"],
  },
  {
    id: "conversion",
    ask: ["Bringe ich Gewinnstellungen nach Hause?", "Do I convert winning positions?"],
    words: ["gewinnstellung*", "verwert*", "vorteil*", "nach hause", "vergeig*", "verschenk*", "aufhol*", "comeback*", "verlorene stellung*", "convert*", "winning position*", "advantage*", "throw*", "lost position*"],
  },
  {
    id: "when",
    ask: ["Wann spiele ich am besten?", "When do I play best?"],
    words: ["wann", "tageszeit*", "uhrzeit", "wochentag*", "tilt*", "nach niederlage*", "nach einer niederlage", "sitzung*", "when do i", "time of day", "weekday*", "evening", "morning", "night", "after a loss", "after losing", "session*"],
  },
  {
    id: "speed",
    ask: ["Welche Bedenkzeit liegt mir am besten?", "Which time control suits me best?"],
    words: ["blitz", "rapid", "bullet", "schnellschach", "zeitkontrolle*", "format*", "time control*", "classical", "daily", "welche bedenkzeit"],
  },
  {
    id: "losses",
    ask: ["Gegen wen habe ich zuletzt verloren?", "Who did I lose to lately?"],
    words: ["zuletzt verloren", "letzte niederlage*", "letzten niederlage*", "gegen wen habe ich verloren", "gegen wen verloren", "wer hat mich geschlagen", "lost to", "lose to", "who did i lose to", "last loss*", "latest loss*", "recent loss*", "who beat me"],
  },
  {
    id: "runs",
    ask: ["Was war meine längste Siegesserie?", "What was my longest winning streak?"],
    words: ["siegesserie*", "siegessträhne*", "gewinnserie*", "niederlagenserie*", "pechsträhne*", "am stück gewonnen", "in folge gewonnen", "hintereinander gewonnen", "am stück verloren", "in folge verloren", "hintereinander verloren", "winning streak*", "win streak*", "losing streak*", "in a row"],
  },
  {
    id: "rivals",
    ask: ["Wer sind meine häufigsten Gegner?", "Who are my most frequent opponents?"],
    words: ["häufigsten gegner", "häufigste gegner", "gegen wen", "angstgegner*", "lieblingsgegner*", "wer schlägt mich", "wen schlage ich", "most frequent opponent*", "who do i play", "against whom", "nemesis", "who beats me", "favourite opponent*", "favorite opponent*"],
  },
  {
    id: "finish",
    ask: ["Wie enden meine Partien?", "How do my games end?"],
    words: ["wie enden", "enden meine", "matt", "schachmatt", "mattsetzen", "aufgegeben", "aufgeben", "gebe ich auf", "zeitüberschreitung", "wie gewinne ich", "wie verliere ich", "how do my games end", "games end", "checkmate*", "mate", "resign*", "how do i win", "how do i lose"],
  },
  {
    id: "opponents",
    ask: ["Wie spiele ich gegen Stärkere?", "How do I do against stronger players?"],
    words: ["gegner*", "stärkere*", "schwächere*", "gegen bessere", "gegen stärkere", "against stronger", "opponent*", "stronger", "weaker", "higher rated", "lower rated", "underdog", "favorit*"],
  },
  {
    id: "streak",
    ask: ["Wie steht meine Serie?", "How is my streak?"],
    words: ["streak*", "serie", "aktivität", "tage am stück", "dranbleiben", "wochenziel", "wie oft spiele", "wie viel spiele", "activity", "days in a row", "weekly goal", "aktivitätsserie"],
  },
  {
    id: "data",
    ask: ["Welche Daten hast du von mir?", "Which data do you have about me?"],
    words: ["daten", "wie viele partien", "wieviele partien", "anzahl", "analysiert", "zeitraum", "data", "how many games", "analysed", "analyzed", "period", "bilanz"],
  },
  {
    id: "privacy",
    ask: ["Wohin gehen meine Daten, wenn ich dich frage?", "Where does my data go when I ask you?"],
    words: ["datenschutz", "privat*", "wohin gehen", "server", "gespeichert", "speicher*", "ki", "chatgpt", "privacy", "private", "stored", "ai", "where does my data", "sicher"],
  },
  {
    id: "overview",
    ask: ["Wie spiele ich insgesamt?", "How do I play overall?"],
    words: ["insgesamt", "überblick", "zusammenfass*", "wie spiele ich", "wie gut bin ich", "wie gut spiele ich", "einschätz*", "fazit", "overall", "overview", "summar*", "how do i play", "how good am i", "assess*"],
  },
  {
    id: "import",
    ask: ["Wie hole ich neue Partien?", "How do I get new games in?"],
    words: ["import*", "partien holen", "neue partien", "hochladen", "pgn", "chess.com", "lichess", "upload", "new games", "add games", "fetch games"],
  },
  {
    id: "tour",
    ask: ["Zeig mir die Seite", "Show me around"],
    words: ["rundgang", "tour", "zeig mir", "führung", "wo finde ich", "show me around", "guide", "where do i find", "where is"],
  },
  {
    id: "help",
    ask: ["Was kann ich dich fragen?", "What can I ask you?"],
    words: ["hilfe", "was kannst du", "was kann ich fragen", "was kann ich dich fragen", "fragen stellen", "help", "what can you do", "what can i ask", "beispiele", "examples"],
  },
  {
    id: "who",
    ask: ["Wer bist du?", "Who are you?"],
    words: ["wer bist du", "wie heißt du", "bist du eine ki", "bist du ein mensch", "who are you", "your name", "are you an ai", "are you human", "lucena"],
  },
  {
    id: "thanks",
    ask: ["Danke!", "Thanks!"],
    words: ["danke*", "dankeschön", "super", "top", "thank*", "thx", "great", "nice", "cool", "perfekt", "perfect"],
  },
  {
    id: "hello",
    ask: ["Hallo!", "Hello!"],
    words: ["hallo", "hi", "hey", "moin", "servus", "guten tag", "guten morgen", "guten abend", "hello", "good morning", "good evening", "na"],
  },
];

/** The questions offered before anything is asked, in this order. */
export const STARTERS: readonly TopicId[] = ["overview", "weaknesses", "training", "openings", "form", "errors"];

/** Words that pick a colour or a phase inside a topic ("und mit Schwarz?"). */
export const SLOT_WORDS = {
  white: ["weiß", "weiss", "weißen", "white"],
  black: ["schwarz", "schwarzen", "black"],
  opening: ["eröffnung*", "opening*"],
  middlegame: ["mittelspiel*", "middlegame*"],
  endgame: ["endspiel*", "endgame*", "ending*"],
} as const;

/** Words in opening names that say nothing about which opening it is. */
export const OPENING_FILLER = ["verteidigung", "defense", "defence", "partie", "eröffnung", "opening", "attack", "angriff", "variation", "variante", "abgelehntes", "angenommenes", "declined", "accepted", "system", "gambit", "indische", "indian", "nachzuge", "knights", "queens", "kings", "pawn", "game", "spiel", "four", "two", "three"];

/** Words that start a period ("in den letzten 30 Tagen", "diese Woche"): `last` counts back, `this` means the current one. */
export const PERIOD_WORDS = {
  last: ["letzte", "letzten", "letzter", "letztes", "vergangene", "vergangenen", "vergangener", "vergangenes", "last", "past"],
  this: ["diese", "diesen", "dieser", "dieses", "this"],
  /** Days in one unit; 0 for a year ("dieses Jahr" is the calendar year, "letztes Jahr" 365 days). */
  units: { tag: 1, tage: 1, tagen: 1, day: 1, days: 1, woche: 7, wochen: 7, week: 7, weeks: 7, monat: 30, monate: 30, monaten: 30, month: 30, months: 30, jahr: 0, jahre: 0, jahren: 0, year: 0, years: 0 } as Record<string, number>,
  /** Without a number only these count: "letzte Woche" is 7 days, "letzten Wochen" says too little. */
  singular: ["tag", "day", "woche", "week", "monat", "month", "jahr", "year"],
  numbers: { ein: 1, eine: 1, einen: 1, einem: 1, zwei: 2, drei: 3, vier: 4, fünf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, zwölf: 12, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12 } as Record<string, number>,
  today: ["heute", "today"],
  all: ["gesamter zeitraum", "gesamten zeitraum", "ganzer zeitraum", "ganzen zeitraum", "alle zeit", "seit beginn", "seit anfang", "all time", "since the start"],
} as const;

/** Words that point back to the person named before ("und mit Weiß gegen ihn?"). */
export const PERSON_BACK = ["er", "ihn", "ihm", "seine", "seinen", "seiner", "gegen sie", "mit ihr", "ihre", "ihren", "ihrer", "he", "him", "his", "she", "her", "they", "them", "their", "die person", "that person"];

/** Words after which a name follows ("gegen Max"): there a short or misspelt name is looked for even in a question with a topic. */
export const PERSON_CUES = ["gegen", "against", "vs", "versus", "gg"];

/** Common words a name never starts with, so "Max" may stand for "MaxPower" but "mit" not for "Mitch". */
export const NOT_NAMES = ["wie", "was", "wer", "wen", "wem", "ich", "mich", "mir", "mein", "meine", "meinen", "meinem", "meiner", "mit", "und", "oder", "aber", "gegen", "der", "die", "das", "den", "dem", "des", "ein", "eine", "einen", "bei", "von", "vom", "zum", "zur", "hab", "habe", "hast", "hat", "bin", "bist", "ist", "sind", "war", "mal", "auch", "noch", "schon", "gut", "oft", "nur", "wann", "warum", "spiel", "spiele", "spielen", "spielt", "gespielt", "laeuft", "läuft", "stehe", "steht", "gewinne", "gewonnen", "verliere", "verloren", "partie", "partien", "zuletzt", "letzte", "letzten", "diese", "diesen", "woche", "wochen", "monat", "tage", "tagen", "heute", "the", "and", "how", "who", "with", "what", "did", "does", "have", "has", "had", "was", "against", "play", "played", "plays", "game", "games", "last", "this", "week", "month", "days", "today", "can", "you", "tell", "about", "kannst", "sag", "zeig"];
