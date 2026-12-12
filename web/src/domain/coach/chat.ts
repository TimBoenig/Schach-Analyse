// Reads a free question to Lucena: which topic it is about (words from
// lines/chat.ts, German and English, typos forgiven), which colour or phase it
// names, and which of the player's openings. No AI and no network: the
// question never leaves the browser.
import { OPENING_FILLER, SLOT_WORDS, type TopicId, TOPICS } from "./lines/chat";

/** Lower case, umlauts spelled out, accents and punctuation gone: "Schwächen?" -> "schwaechen". */
export function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .normalize("NFD")
    .replace(/[̀-ͯ'’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** At most one letter changed, added or left out; never the first ("Wetter" is not "better"). */
function near(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1 || a[0] !== b[0]) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const rest = (x: string, y: string) => x.slice(i + 1) === y.slice(i);
  return a.length === b.length ? a.slice(i + 1) === b.slice(i + 1) : a.length > b.length ? rest(a, b) : rest(b, a);
}

// Short words are too close to each other for typo forgiveness ("form", "farm").
const FUZZY_MIN = 6;

interface Word {
  text: string;
  /** May continue or sit inside a longer word. */
  open: boolean;
  phrase: boolean;
}

function word(raw: string): Word {
  const open = raw.endsWith("*");
  const text = normalize(open ? raw.slice(0, -1) : raw);
  return { text, open, phrase: text.includes(" ") };
}

function hits(w: Word, text: string, tokens: string[]): boolean {
  if (w.phrase) return ` ${text} `.includes(` ${w.text}${w.open ? "" : " "}`);
  return tokens.some((tk) => (w.open ? tk.includes(w.text) : tk === w.text));
}

/** The word with a typo in it ("raiting"). */
function almost(w: Word, tokens: string[]): boolean {
  if (w.phrase || w.text.length < FUZZY_MIN) return false;
  return tokens.some((tk) => (w.open ? [-1, 0, 1].some((d) => near(tk.slice(0, w.text.length + d), w.text)) : near(tk, w.text)));
}

const TOPIC_WORDS = TOPICS.map((tp) => ({ id: tp.id, words: tp.words.map(word) }));
const SLOTS = Object.fromEntries(Object.entries(SLOT_WORDS).map(([k, list]) => [k, list.map(word)])) as Record<keyof typeof SLOT_WORDS, Word[]>;

/** A question needs this much to count as understood: one clear word. */
export const MIN_SCORE = 2;

export interface Understood {
  /** The topic, or null when nothing was recognised. */
  topic: TopicId | null;
  /** Further topics the question touches, best first. */
  others: TopicId[];
  color: "white" | "black" | null;
  phase: "opening" | "middlegame" | "endgame" | null;
}

/**
 * The topic of a free question. `last` is the topic of the answer before: a
 * follow-up that only names a colour ("und mit Schwarz?") stays with it.
 */
export function understand(question: string, last: TopicId | null = null): Understood {
  const text = normalize(question);
  const tokens = text.split(" ").filter(Boolean);
  const has = (list: Word[]) => list.some((w) => hits(w, text, tokens));
  const white = has(SLOTS.white);
  const black = has(SLOTS.black);
  const color = white === black ? null : white ? "white" : "black";
  const phase = has(SLOTS.endgame) ? "endgame" : has(SLOTS.middlegame) ? "middlegame" : has(SLOTS.opening) ? "opening" : null;
  const ranked = TOPIC_WORDS.map((tp, order) => ({
    id: tp.id,
    order,
    // A phrase says more than a single word; a typo only counts where nothing is spelled right.
    score: tp.words.reduce((sum, w) => sum + (hits(w, text, tokens) ? (w.phrase ? 3 : 2) : 0), 0) || (tp.words.some((w) => almost(w, tokens)) ? MIN_SCORE : 0),
  }))
    .filter((r) => r.score >= MIN_SCORE)
    .sort((a, b) => b.score - a.score || a.order - b.order);
  let topic = ranked[0]?.id ?? null;
  // Only a colour was named: the question continues the last answer where that has colours.
  if (!topic && (white || black)) topic = last === "openings" ? "openings" : "colors";
  // "Wie spiele ich mit Schwarz?" asks about the colour, not for the whole picture.
  if (topic === "overview" && color) topic = "colors";
  // A weakness in a named phase ("Endspielschwäche") is a question about that phase.
  if (topic === "weaknesses" && (phase === "middlegame" || phase === "endgame")) topic = "phases";
  return { topic, others: ranked.slice(1, 3).map((r) => r.id), color, phase };
}

const FILLER = new Set(OPENING_FILLER.map(normalize));

/**
 * The opening a question names, among `openings` (most played first on a tie).
 * `names` gives every name an opening goes by, e.g. the book name and the
 * German one; one telling word is enough ("Sizilianisch", "Caro-Kann").
 */
export function findOpening<T extends { games: number }>(question: string, openings: T[], names: (o: T) => string[]): T | null {
  const text = normalize(question);
  const tokens = text.split(" ").filter(Boolean);
  let best: { o: T; score: number } | null = null;
  for (const o of openings) {
    let score = 0;
    for (const name of names(o).map(normalize)) {
      if (!name) continue;
      // The whole name beats a single word, and the longer name the shorter one inside it.
      if (` ${text} `.includes(` ${name} `)) score = Math.max(score, 10 + name.length);
      // "sizilianisch" for "sizilianische verteidigung": the first seven letters of a telling word.
      const telling = name.split(" ").filter((w) => w.length >= 4 && !FILLER.has(w));
      if (telling.some((w) => tokens.some((tk) => tk.length >= 4 && tk.startsWith(w.slice(0, 7))))) score = Math.max(score, 2);
    }
    if (score && (!best || score > best.score || (score === best.score && o.games > best.o.games))) best = { o, score };
  }
  return best?.o ?? null;
}
