// Post texts as small template pools, written by hand in EndGameKing's own
// voice ("we" = the site). No AI text and no invented numbers: every value
// comes from the content (puzzle rating, move count, engine line). A template
// used in the last drafts is skipped, so the feed does not repeat itself.
import type { Format } from "./content";

type Pool = Record<string, string[]>;

// Hooks never carry a link or a sales line: only every third draft is promotional
// (content.ts adds "reply"/"igpitch"/"bspitch" then). Meta demotes engagement bait
// ("comment yes", "tag a friend"), so the questions are real questions.
const POOLS: Record<Format, Pool> = {
  puzzle: {
    x: [
      "Hot take: puzzles like this teach more than any opening book. {side} to move and {goal}. {source}.",
      "Stop looking for quiet moves. {side} to move, {goal}. {source}.",
      "{source}. {side} to move and {goal}.\n\nWhat do you play?",
      "{side} to move. The goal: {goal}.\n\n{source}. Answer in the replies.",
      "{side} to move and {goal}. One move starts it. Which one?\n\n{source}.",
      "Take your time on this one.\n\n{side} to move, {goal}. {source}.",
      "Daily puzzle. {side} to move and {goal}.\n\n{source}. How long did it take you?",
    ],
    threads: [
      "Hot take: ten minutes of tactics a day beat any opening book. {side} to move and {goal}. {source}.",
      "Many players stop calculating one move too early. {side} to move, {goal}. {source}.\n\nWhere do you stop?",
      "{side} to move and {goal}. {source}.\n\nWhat is your first move? No engines.",
      "Be honest: how long did this one take you? {side} to move, {goal}. {source}.",
      "{source}. {side} to move and {goal}.\n\nPost your answer before you open the replies.",
      "Slow down and check every forcing move.\n\n{side} to move, {goal}. {source}.",
      "Would you find this in a blitz game? {side} to move and {goal}. {source}.",
    ],
    instagram: [
      "Hot take: puzzles teach more than opening books. {side} to move and {goal}. {source}.\n\nSolution on slide 2.",
      "Most missed wins are forcing moves nobody looked at. {side} to move, {goal}. {source}.\n\nSwipe for the solution.",
      "{side} to move and {goal}. {source}.\n\nWhat is your first move? The answer is on slide 2, so decide before you swipe.",
      "{source}. {side} to move, {goal}.\n\nThink first, then swipe for the solution.",
      "Can you solve it? {side} to move and {goal}. {source}.\n\nSolution on slide 2. How many seconds did you need?",
      "Take your time on this one. {side} to move, {goal}. {source}.\n\nSolution on slide 2.",
      "Daily puzzle: {side} to move and {goal}. {source}.\n\nWould you have seen it in a real game?",
    ],
    bluesky: [
      "Hot take: puzzles beat opening books. {side} to move and {goal}. {source}.",
      "Many players stop calculating one move too early. {side} to move, {goal}. {source}.",
      "{source}. {side} to move and {goal}. Answer in the reply.",
      "{side} to move, {goal}. {source}.\n\nWhat is your first move?",
      "Daily puzzle: {side} to move and {goal}. {source}. Solution below.",
      "Check every forcing move first. {side} to move, {goal}. {source}.",
    ],
    reply: [
      "Answer: {line}\n\nWe find the moves you missed in your own games, for free: {url}",
      "Solution: {line}\n\nHow many of these did you miss in your last games? Our engine checks: {url}",
      "{line}\n\nGot it? Now see which patterns you miss in your own games: {url}",
    ],
    answer: ["Answer: {line}", "Solution: {line}", "{line}"],
    igpitch: [
      "Want to see which patterns you miss in your own games? Free analysis at endgameking.com, link in bio.",
      "EndGameKing checks every one of your games and shows the moves you missed. Free, link in bio.",
      "Your own missed wins, sorted by pattern: endgameking.com, link in bio.",
    ],
    bspitch: ["Your own missed moves, found for free: {url}", "We check your own games for moves like this: {url}"],
  },
  trap: {
    x: [
      "Hot take: every club player should know the {name}. It is over in {moves} moves.",
      "Stop playing {error}. The {name} punishes it at once.",
      "The {name}. Over in {moves} moves.\n\nThe losing move looks completely normal.",
      "{loser} plays the most natural move here, and the game ends {moves} moves in. The {name}:",
      "Know the {name}? {error} looks fine. It is not.",
      "{moves} moves. That is all the {name} needs.",
      "Club players lose to this every day. The {name}, step by step:",
    ],
    threads: [
      "Hot take: learning the {name} saves more points than learning a new opening. Over in {moves} moves.",
      "Stop playing {error} without checking this. The {name}:",
      "Would you have seen it? The {name}, over in {moves} moves. The losing move: {error}",
      "The {name} in a few pictures. Have you ever lost like this?",
      "{error} looks fine. It is not. The {name}:",
      "{moves} moves and the game is over. Which move would you have stopped at?",
      "Every club player meets the {name} sooner or later. Do you know the move that loses?",
    ],
    instagram: [
      "Hot take: every club player should know the {name}. Over in {moves} moves. Swipe to see why {error} loses.",
      "Stop playing {error} on autopilot. The {name}, step by step.",
      "The {name}: over in {moves} moves. Swipe to see the move that loses.\n\nHave you ever fallen for it?",
      "{error} looks like a normal move. Swipe to see why it loses.\n\nWho in your club still falls for this?",
      "The {name}, {moves} moves from start to finish.\n\nWhich side would you rather play here, {side} or {loser}?",
      "Nothing about {error} looks wrong. Swipe through and see what happens to {loser}.",
      "{moves} moves, one quiet mistake. The {name} in pictures.\n\nHave you seen it in your own games?",
    ],
    bluesky: [
      "Hot take: every club player should know the {name}. Over in {moves} moves.",
      "Stop playing {error} on autopilot. The {name} punishes it.",
      "The {name}: over in {moves} moves. The losing move is {error}.",
      "{error} looks normal and loses on the spot. The {name}.",
      "{moves} moves. That is all the {name} needs. Have you ever fallen for it?",
    ],
    reply: [
      "Which traps do you fall for? We check every one of your games, free: {url}",
      "Opening traps decide a lot of club games. See which ones cost you points: {url}",
      "Our engine shows the openings where you lose the most: {url}",
    ],
    igpitch: [
      "We show you which opening traps cost you games. Free at endgameking.com, link in bio.",
      "Your own opening leaks, found by an engine: endgameking.com, link in bio.",
      "Free analysis of all your games at endgameking.com, link in bio.",
    ],
    bspitch: ["See which traps you fall for: {url}", "We check your own games for traps like this: {url}"],
  },
  news: {
    x: ["{title}\n\nvia {source}: {url}", "Chess news: {title}\n\n{source}: {url}", "Worth a look: {title}\n\n{url}"],
    threads: ["{title}\n\nFull story at {source}: {url}\n\nWhat do you make of it?", "In the chess world today: {title}\n\nvia {source}: {url}", "{title}\n\nSource: {source}. {url}"],
    bluesky: ["{title}\n\nvia {source}: {url}", "Chess news: {title} {url}", "{title}\n\n{source}: {url}"],
  },
  legend: {
    x: [
      "{name}. {style}\n\nDo you play like {last}?",
      "{known}. Highest on our style scale: {top}.\n\nWhich legend plays like you?",
      "Do you play like {last}? Our reading of the style: {top} first, everything else second.",
      "Some players attack, some squeeze. {last} was known for {top}. What about you?",
    ],
    threads: [
      "Are you a {last}? {style}\n\nWhich legend would you be?",
      "{name}: {known}. Our style card says {top} above all.\n\nWho do you play like?",
      "Some players attack, some squeeze. {last} was known for {top}. What about you?",
      "{last} in one line: {style}\n\nWhich legend is closest to how you play?",
    ],
    instagram: [
      "{name}, {known}.\n\n{style}\n\nWhich legend do you think you play like?\n\nStyle values are our reading of a famous style, not a measurement.",
      "Do you play like {last}? Swipe for how we would sum up the style.\n\nWhich legend are you?\n\nStyle values are our reading, not a measurement.",
      "{last} was known for {top}. Swipe for the full style card.\n\nWhat is your own strongest side?\n\nStyle values are our reading, not a measurement.",
    ],
    bluesky: [
      "{name}: {style}\n\nDo you play like {last}?",
      "{known}. Our style card for {last}: {top} above all. Which legend plays like you?",
      "Some players attack, some squeeze. {last} was known for {top}. What about you?",
    ],
    reply: [
      "Your own style card, measured from your games: {url}",
      "We compare your games with 15 famous players and tell you who is closest: {url}",
      "Find out which legend you play like, from your real games: {url}",
    ],
    igpitch: [
      "Your real answer, measured from your own games: endgameking.com, link in bio.",
      "EndGameKing measures your style from your games and finds the closest legend. Free, link in bio.",
    ],
    bspitch: ["Find out from your own games: {url}", "Your own style card, from your real games: {url}"],
  },
  // Reels: {line} says what the video shows (REELS in content.ts); the video itself ends on the address.
  reel: {
    x: ["{line}", "{line}\n\nHas a game of yours ever turned like this?", "A short chess story. {line}"],
    threads: ["{line}", "{line}\n\nHas a game of yours ever turned like this?", "A short chess story. {line}"],
    instagram: ["{line}", "{line}\n\nHas a game of yours ever turned like this?", "A short chess story. {line}"],
    bluesky: ["{line}", "A short chess story. {line}"],
    reply: ["We find the turning points of your own games, for free: {url}", "Every blunder in your games, found in seconds: {url}"],
    igpitch: ["Every blunder in your own games, found for free: endgameking.com, link in bio.", "EndGameKing checks all your games for free. Link in bio."],
    bspitch: ["Your own blunders, found for free: {url}", "We check all your games for free: {url}"],
  },
};

/** Hashtags rotate (a fixed block on every post reads as spam); 3 per post, #chess always first. */
export const HASHTAGS: Record<Format, string[]> = {
  puzzle: ["chesspuzzle", "chesstactics", "tactics", "chessmate", "chesspuzzles", "chessimprovement", "dailypuzzle", "chesstraining"],
  trap: ["chesstrap", "chessblunder", "chessopenings", "chesstraps", "chesstips", "openingtrap"],
  news: ["chessnews", "chesscommunity", "chesstournament", "fide"],
  legend: ["chesslegends", "chesshistory", "chessplayer", "chessgreats"],
  reel: ["chessreels", "chessanimation", "chessblunder", "chesstok", "chessgame"],
};

/** Phrases that read as machine-made or spammy; tests keep every template clean of them. */
export const BANNED = [/—/, /\p{Extended_Pictographic}/u, /\bunlock\b/i, /game[- ]changer/i, /\bdive into\b/i, /\belevate\b/i, /\bfollow for more\b/i, /\blike and share\b/i, /\btag a friend\b/i, /\bcomment (yes|no|below)\b/i, /\bsave this\b/i, /\bshare this\b/i, /wrong answers only/i];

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
