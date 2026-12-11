// Post texts as small template pools, written by hand in EndGameKing's own
// voice ("we" = the site). No AI text and no invented numbers: every value
// comes from the content (puzzle rating, move count, engine line). A template
// used in the last drafts is skipped, so the feed does not repeat itself.
import type { Format } from "./content";

type Pool = Record<string, string[]>;

const POOLS: Record<Format, Pool> = {
  puzzle: {
    x: [
      "{source}. {side} to move and {goal}.\n\nWhat do you play?",
      "{side} to move. The goal: {goal}.\n\n{source}. Answer in the replies.",
      "{side} to move and {goal}. One move starts it. Which one?\n\n{source}.",
    ],
    reply: [
      "Answer: {line}\n\nWe find the moves you missed in your own games, for free: {url}",
      "Solution: {line}\n\nHow many of these did you miss in your last games? Our engine checks: {url}",
      "{line}\n\nGot it? Now see which patterns you miss in your own games: {url}",
    ],
    threads: [
      "{side} to move and {goal}. {source}.\n\nWhat is your first move? No engines.",
      "Be honest: how long did this one take you? {side} to move, {goal}. {source}.",
      "{source}. {side} to move and {goal}.\n\nPost your answer before you open the replies.",
    ],
    instagram: [
      "{side} to move and {goal}. {source}.\n\nComment your first move. The answer is on slide 2, so decide before you swipe.\n\nWant to see which patterns you miss in your own games? Free analysis at endgameking.com, link in bio.\n\n#chess #chesspuzzle #chesstactics",
      "{source}. {side} to move, {goal}.\n\nWrite your move in the comments, then swipe for the solution.\n\nEndGameKing checks every one of your games and shows the moves you missed. Free, link in bio.\n\n#chess #chesspuzzle #chessimprovement",
      "Can you solve it? {side} to move and {goal}. {source}.\n\nSolution on slide 2. Comment how many seconds you needed.\n\nYour own missed wins, sorted by pattern: endgameking.com, link in bio.\n\n#chess #chesstactics #chesspuzzles",
    ],
    bluesky: [
      "{source}. {side} to move and {goal}. Answer in the reply.\n\nYour own missed moves, found for free: {url}",
      "{side} to move, {goal}. {source}.\n\nAnswer below. We check your own games for moves like this: {url}",
    ],
    answer: ["Answer: {line}", "Solution: {line}"],
  },
  trap: {
    x: [
      "The {name}. Over in {moves} moves.\n\nThe losing move looks completely normal.",
      "{loser} plays the most natural move here, and the game ends {moves} moves in. The {name}:",
      "Know the {name}? {error} looks fine. It is not.",
    ],
    reply: [
      "Which traps do you fall for? We check every one of your games, free: {url}",
      "Opening traps decide a lot of club games. See which ones cost you points: {url}",
      "Our engine shows the openings where you lose the most: {url}",
    ],
    threads: [
      "Would you have seen it? The {name}, over in {moves} moves. The losing move: {error}",
      "The {name} in a few pictures. Have you ever lost like this? Be honest.",
      "{error} looks fine. It is not. The {name}:",
    ],
    instagram: [
      "The {name}: over in {moves} moves. Swipe to see the move that loses.\n\nHave you ever fallen for it? Comment yes or no.\n\nWe show you which opening traps cost you games. Free at endgameking.com, link in bio.\n\n#chess #chesstrap #chessopenings #{tag}",
      "{error} looks like a normal move. Swipe to see why it loses.\n\nTag a friend who plays this opening.\n\nYour own opening leaks, found by an engine: endgameking.com, link in bio.\n\n#chess #chessopenings #chesstraps #{tag}",
      "Save this one: the {name}, {moves} moves from start to finish.\n\nWhich side would you rather play? Comment {side} or {loser}.\n\nFree analysis of all your games at endgameking.com, link in bio.\n\n#chess #chesstrap #{tag}",
    ],
    bluesky: [
      "The {name}: over in {moves} moves. The losing move is {error}.\n\nSee which traps you fall for: {url}",
      "{error} looks normal and loses on the spot. The {name}.\n\nWe check your own games for traps like this: {url}",
    ],
  },
  legend: {
    x: [
      "{name}. {style}\n\nDo you play like {last}?",
      "{known}. Highest on our style scale: {top}.\n\nWhich legend plays like you?",
      "Do you play like {last}? Our reading of the style: {top} first, everything else second.",
    ],
    reply: [
      "Your own style card, measured from your games: {url}",
      "We compare your games with 15 famous players and tell you who is closest: {url}",
      "Find out which legend you play like, from your real games: {url}",
    ],
    threads: [
      "Are you a {last}? {style}\n\nWhich legend would you be?",
      "{name}: {known}. Our style card says {top} above all.\n\nWho do you play like? Wrong answers only.",
      "Some players attack, some squeeze. {last} was known for {top}. What about you?",
    ],
    instagram: [
      "{name}, {known}.\n\n{style}\n\nComment the legend you think you play like. Your real answer, measured from your own games: endgameking.com, link in bio.\n\nStyle values are our reading of a famous style, not a measurement.\n\n#chess #chesslegends #chesshistory",
      "Do you play like {last}? Swipe for how we would sum up the style.\n\nWhich legend are you? Comment below.\n\nEndGameKing measures your style from your games and finds the closest legend. Free, link in bio.\n\nStyle values are our reading, not a measurement.\n\n#chess #chesslegends #chessplayer",
    ],
    bluesky: [
      "{name}: {style}\n\nDo you play like {last}? Find out from your own games: {url}",
      "{known}. Our style card for {last}: {top} above all.\n\nWhich legend plays like you? {url}",
    ],
  },
};

/** Phrases that read as machine-made or spammy; tests keep every template clean of them. */
export const BANNED = [/—/, /\p{Extended_Pictographic}/u, /\bunlock\b/i, /game[- ]changer/i, /\bdive into\b/i, /\belevate\b/i, /\bfollow for more\b/i, /\blike and share\b/i];

export interface TextPick {
  id: string;
  text: string;
}

const fill = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** One template of the slot, skipping those in `recent` while others are left. */
export function pickText(format: Format, slot: string, vars: Record<string, string | number>, recent: string[]): TextPick {
  const pool = POOLS[format][slot];
  if (!pool?.length) throw new Error(`no texts for ${format}/${slot}`);
  const ids = pool.map((_, i) => `${format}.${slot}.${i}`);
  const fresh = ids.filter((id) => !recent.includes(id));
  const choice = fresh.length ? fresh : ids;
  const id = choice[hash(JSON.stringify(vars) + slot) % choice.length];
  const text = fill(pool[ids.indexOf(id)], vars);
  const left = /\{\w+\}/.exec(text);
  if (left) throw new Error(`text ${id} misses ${left[0]}`);
  return { id, text };
}

/** Every template, for the tests. */
export function allTemplates(): { id: string; text: string }[] {
  return Object.entries(POOLS).flatMap(([f, pool]) => Object.entries(pool).flatMap(([slot, list]) => list.map((text, i) => ({ id: `${f}.${slot}.${i}`, text }))));
}
