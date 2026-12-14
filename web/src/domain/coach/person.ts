// Who a question to Lucena is about ("Wie spiele ich gegen Max?"): a tracked
// friend or opponent, or anyone the player has met in their games, and what
// their games together say. Names only, no engine; bots are not people here.
import { withoutBots } from "../metrics/bots";
import { extractGameTimestamp, filterGames } from "../metrics/filters";
import { outcomeFor, type RawGame } from "../metrics/models";
import { frequentOpponents, headToHead, type HeadToHead } from "../players/h2h";
import { playerUsernames, type TrackedPlayer } from "../players/models";
import { near, normalize } from "./chat";
import { NOT_NAMES, PERSON_BACK, PERSON_CUES, SLOT_WORDS, TOPICS } from "./lines/chat";

export interface Person {
  name: string;
  usernames: string[];
  /** Route id of a tracked player, null for someone only met in games. */
  playerId: string | null;
  friend: boolean;
}

// A name that is also a word Lucena listens for ("blitz", "lucena", "gegen") never stands for a person.
const LISTENED = new Set([...TOPICS.flatMap((tp) => tp.words), ...Object.values(SLOT_WORDS).flat()].flatMap((w) => normalize(w.replace(/\*$/, "")).split(" ")));

/** Tracked players first (friends before opponents), then everyone met in the player's games, most games first. */
export function people(players: TrackedPlayer[], games: RawGame[], mine: string[]): Person[] {
  const tracked = [...players]
    .sort((a, b) => Number(b.friend) - Number(a.friend))
    .map((p) => ({ name: p.name, usernames: playerUsernames(p), playerId: p.id, friend: p.friend }));
  const known = tracked.flatMap((p) => p.usernames);
  const met = frequentOpponents(withoutBots(games), mine, known, 1).map((o) => ({ name: o.username, usernames: [o.username], playerId: null, friend: false }));
  return [...tracked, ...met];
}

const NOT_NAME = new Set([...LISTENED, ...[...NOT_NAMES, ...PERSON_BACK].flatMap((w) => normalize(w).split(" "))]);
const CUES = new Set(PERSON_CUES);
/** Most people offered back when a short name fits several. */
export const MAX_GUESSES = 4;

/**
 * The people a question names. A name written out in full wins outright (the
 * longest, then the earlier person). Otherwise a word may be the start of a
 * name ("Max" for "MaxPower") or the name with one typo ("Maxpowr"): one fit is
 * the person, several are for Lucena to ask back about (at most MAX_GUESSES).
 * Only the word after "gegen"/"against" is read that loosely, unless `loose`
 * (a question without a topic): with hundreds of opponents some name starts
 * with almost any word.
 */
export function findPeople(question: string, list: Person[], loose = false): Person[] {
  const norm = normalize(question);
  const text = ` ${norm} `;
  let best: { p: Person; len: number } | null = null;
  for (const p of list) {
    // Someone only met in games needs a longer name: three letters are too easily a word.
    const min = p.playerId ? 3 : 4;
    for (const n of [p.name, ...p.usernames].map(normalize)) {
      if (n.length < min || LISTENED.has(n) || !text.includes(` ${n} `)) continue;
      if (!best || n.length > best.len) best = { p, len: n.length };
    }
  }
  if (best) return [best.p];
  const tokens = norm.split(" ");
  const words = tokens.filter((w, i) => (loose || CUES.has(tokens[i - 1])) && w.length >= 3 && !NOT_NAME.has(w) && !/^\d+$/.test(w));
  if (!words.length) return [];
  const fits = (p: Person) =>
    [p.name, ...p.usernames].some((raw) => {
      const n = normalize(raw);
      // "max power" may be meant as "maxpower", or by its first part.
      const forms = [n.replace(/ /g, ""), ...n.split(" ")];
      return words.some((w) => forms.some((f) => f.startsWith(w) || (w.length >= 5 && f.length >= 5 && near(w, f))));
    });
  return list.filter(fits).slice(0, MAX_GUESSES);
}

/** The one person a question surely names, or null. */
export function findPerson(question: string, list: Person[], loose = false): Person | null {
  const found = findPeople(question, list, loose);
  return found.length === 1 ? found[0] : null;
}

export interface Tally {
  label: string;
  games: number;
  /** Points of the player in percent, null without finished games. */
  score_pct: number | null;
}

export interface PersonFacts {
  /** All finished games of the player against the person, newest first. */
  h2h: HeadToHead;
  /** The player's results by their own colour, white first. */
  colors: Tally[];
  /** The player's results by opening family in these games, most games first. */
  openings: Tally[];
  /** What the person plays in every game of theirs on this device, by their colour, most games first. */
  theirs: { white: Tally[]; black: Tally[]; games: number };
}

const POINTS = { win: 1, draw: 0.5, loss: 0 } as const;
const scoreOf = (g: RawGame, color: "white" | "black"): number | null => {
  const o = outcomeFor(g.result, color);
  return o ? POINTS[o] : null;
};

const family = (opening: unknown) => String(opening ?? "").split(":")[0].trim();

function tallies(rows: { label: string; score: number | null }[]): Tally[] {
  const by = new Map<string, { games: number; points: number; finished: number }>();
  for (const r of rows) {
    if (!r.label || r.label === "?") continue;
    const e = by.get(r.label) ?? { games: 0, points: 0, finished: 0 };
    e.games++;
    if (r.score !== null) {
      e.finished++;
      e.points += r.score;
    }
    by.set(r.label, e);
  }
  return [...by]
    .map(([label, e]) => ({ label, games: e.games, score_pct: e.finished ? (e.points / e.finished) * 100 : null }))
    .sort((a, b) => b.games - a.games || a.label.localeCompare(b.label));
}

/** `color` narrows the openings to the games the player had that colour in. */
export function personFacts(games: RawGame[], mine: string[], person: Person, color: "white" | "black" | null = null): PersonFacts {
  const real = withoutBots(games);
  const h2h = headToHead(real, mine, person.usernames);
  const colors = (["white", "black"] as const).map((c) => {
    const list = h2h.recent.filter((g) => g.color === c);
    return { label: c, games: list.length, score_pct: list.length ? (list.reduce((sum, g) => sum + g.score, 0) / list.length) * 100 : null };
  });
  const openings = tallies(h2h.recent.filter((g) => !color || g.color === color).map((g) => ({ label: family(g.opening), score: g.score })));
  const own = filterGames(real, person.usernames);
  const side = (c: "white" | "black") => tallies(own.filter(([, color]) => color === c).map(([g, color]) => ({ label: family(g.opening), score: scoreOf(g, color) })));
  return { h2h, colors, openings, theirs: { white: side("white"), black: side("black"), games: own.length } };
}

/** Expected points in percent for a rating gap (Elo formula). */
export const expectedPct = (mine: number, theirs: number): number => 100 / (1 + 10 ** ((theirs - mine) / 400));

export interface Result {
  id: string;
  date: string;
  opponent: string;
  /** The opponent's rating in that game, null when the game has none. */
  rating: number | null;
  color: "white" | "black";
  score: number;
  opening: string;
}

/** The player's finished games in `date` (a date filter), bots left out, newest first. */
export function results(games: RawGame[], mine: string[], date = "All Time"): Result[] {
  const out: (Result & { at: number })[] = [];
  for (const [g, color] of filterGames(withoutBots(games), mine, "All Colors", "All Formats", "All Sources", date)) {
    const score = scoreOf(g, color);
    if (score === null) continue;
    const elo = Number(color === "white" ? g.black_elo : g.white_elo);
    out.push({
      id: String(g.id ?? ""),
      date: String(g.date ?? ""),
      opponent: String((color === "white" ? g.black : g.white) ?? "?"),
      rating: Number.isFinite(elo) && elo > 0 ? elo : null,
      color,
      score,
      opening: family(g.opening),
      at: extractGameTimestamp(g) ?? 0,
    });
  }
  return out.sort((a, b) => b.at - a.at).map(({ at: _, ...r }) => r);
}

export interface Runs {
  /** Most wins in a row, with the date the run ended on. */
  wins: { n: number; until: string };
  /** Most losses in a row. */
  losses: { n: number; until: string };
  /** The run going on now: wins or losses since the newest game (0 after a draw). */
  now: { win: boolean; n: number };
}

/** Winning and losing runs over results that are newest first (a draw ends both). */
export function runs(list: Result[]): Runs {
  const first = list[0]?.score;
  let now = 0;
  while (first !== 0.5 && now < list.length && list[now].score === first) now++;
  const out: Runs = { wins: { n: 0, until: "" }, losses: { n: 0, until: "" }, now: { win: first === 1, n: now } };
  let kind = 0.5;
  let n = 0;
  let until = "";
  for (const r of list) {
    if (r.score !== kind) {
      kind = r.score;
      n = 0;
      until = r.date;
    }
    n++;
    if (kind === 1 && n > out.wins.n) out.wins = { n, until };
    if (kind === 0 && n > out.losses.n) out.losses = { n, until };
  }
  return out;
}
