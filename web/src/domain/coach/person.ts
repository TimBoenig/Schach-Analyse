// Who a question to Lucena is about ("Wie spiele ich gegen Max?"): a tracked
// friend or opponent, or anyone the player has met in their games, and what
// their games together say. Names only, no engine; bots are not people here.
import { withoutBots } from "../metrics/bots";
import { filterGames } from "../metrics/filters";
import { outcomeFor, type RawGame } from "../metrics/models";
import { frequentOpponents, headToHead, type HeadToHead } from "../players/h2h";
import { playerUsernames, type TrackedPlayer } from "../players/models";
import { normalize } from "./chat";
import { SLOT_WORDS, TOPICS } from "./lines/chat";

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

/** The person a question names: the longest name written out in full wins, the earlier person on a tie. */
export function findPerson(question: string, list: Person[]): Person | null {
  const text = ` ${normalize(question)} `;
  let best: { p: Person; len: number } | null = null;
  for (const p of list) {
    // Someone only met in games needs a longer name: three letters are too easily a word.
    const min = p.playerId ? 3 : 4;
    for (const n of [p.name, ...p.usernames].map(normalize)) {
      if (n.length < min || LISTENED.has(n) || !text.includes(` ${n} `)) continue;
      if (!best || n.length > best.len) best = { p, len: n.length };
    }
  }
  return best?.p ?? null;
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

export function personFacts(games: RawGame[], mine: string[], person: Person): PersonFacts {
  const real = withoutBots(games);
  const h2h = headToHead(real, mine, person.usernames);
  const colors = (["white", "black"] as const).map((c) => {
    const list = h2h.recent.filter((g) => g.color === c);
    return { label: c, games: list.length, score_pct: list.length ? (list.reduce((sum, g) => sum + g.score, 0) / list.length) * 100 : null };
  });
  const openings = tallies(h2h.recent.map((g) => ({ label: family(g.opening), score: g.score })));
  const own = filterGames(real, person.usernames);
  const side = (c: "white" | "black") => tallies(own.filter(([, color]) => color === c).map(([g, color]) => ({ label: family(g.opening), score: scoreOf(g, color) })));
  return { h2h, colors, openings, theirs: { white: side("white"), black: side("black"), games: own.length } };
}

/** Expected points in percent for a rating gap (Elo formula). */
export const expectedPct = (mine: number, theirs: number): number => 100 / (1 + 10 ** ((theirs - mine) / 400));
