// "Chat vs Bot" for live streams: the chat votes on its next move in a short
// window, the bot answers, and a win moves the chat one bot up the ladder.
// Pure rules here (reading a move out of a chat line, counting votes, the
// ladder); the overlay in ui/stream/chatplay.tsx runs the clock and the engine.
import { Chess } from "chess.js";

/** Bots the chat climbs, weakest first (ids from domain/bots/roster.ts). */
export const LADDER = ["emil", "mia", "lena", "max", "clara", "ivana", "caissa"] as const;

/** Chat lines longer than this are not read at all. */
export const MAX_LINE = 200;

const PIECE: Record<string, string> = { N: "N", n: "N", S: "N", s: "N", B: "B", L: "B", l: "B", R: "R", r: "R", T: "R", t: "R", Q: "Q", q: "Q", D: "Q", K: "K", k: "K" };

/** One word of a chat line as SAN chess.js understands (German letters, castling with zeros, no annotations). */
function normalise(word: string): string {
  let w = word.replace(/[+#!?.,;:)(]+$/g, "").replace(/^[(]+/, "");
  if (/^[0oO]-?[0oO](-?[0oO])?$/.test(w)) return w.replace(/-/g, "").length === 3 ? "O-O-O" : "O-O";
  const coord = /^([a-h][1-8])[-x]?([a-h][1-8])=?([qrbnQRBNDTLS])?$/.exec(w);
  if (coord) return coord[1] + coord[2] + (coord[3] ? PIECE[coord[3]].toLowerCase() : "");
  // Lower-case b and d stay pawn files ("bxc5", "d4"); every other piece letter may come in either case or in German.
  if (PIECE[w[0]] && !(w[0] === "b" || w[0] === "d") && w.length >= 3) w = PIECE[w[0]] + w.slice(1);
  w = w.replace(/=?([qrbnDTLS])$/i, (_, p: string) => "=" + (PIECE[p] ?? p.toUpperCase()));
  return w;
}

/**
 * The legal move a chat line asks for, as UCI ("g1f3"), or null. Looks at the first three words
 * only, so "e4 lets go" counts and a long sentence that happens to contain "a3" does not.
 */
export function readChatMove(line: string, fen: string): string | null {
  if (!line || line.length > MAX_LINE) return null;
  const words = line.trim().split(/\s+/).slice(0, 3);
  for (const word of words) {
    if (word.length < 2 || word.length > 8) continue;
    const san = normalise(word);
    try {
      const m = new Chess(fen).move(san, { strict: false });
      if (m) return m.from + m.to + (m.promotion ?? "");
    } catch {
      // not a move in this position
    }
  }
  return null;
}

export interface Vote {
  uci: string;
  /** When this person first named this move (ms); earlier wins a tie. */
  at: number;
}

/** One vote per person: a new move replaces the old one, the same move again changes nothing. */
export function castVote(votes: Map<string, Vote>, user: string, uci: string, at: number): void {
  const old = votes.get(user);
  if (old?.uci === uci) return;
  votes.set(user, { uci, at });
}

export interface Tally {
  uci: string;
  count: number;
  first: number;
  /** Who named it first. */
  by: string;
}

/** Moves by votes, most first; a tie goes to the move that was named earlier. */
export function tally(votes: Map<string, Vote>): Tally[] {
  const out = new Map<string, Tally>();
  for (const [user, v] of votes) {
    const t = out.get(v.uci);
    if (!t) out.set(v.uci, { uci: v.uci, count: 1, first: v.at, by: user });
    else {
      t.count++;
      if (v.at < t.first) {
        t.first = v.at;
        t.by = user;
      }
    }
  }
  return [...out.values()].sort((a, b) => b.count - a.count || a.first - b.first);
}

/** Every third chat move shows the engine's top 3, so the chat still has to think most of the time. */
export function hintTurn(chatMovesPlayed: number): boolean {
  return chatMovesPlayed % 3 === 2;
}

/** Move verdicts as viewers read them (the analysis stores the English ids). */
export const VERDICT_TEXT: Record<string, string> = {
  Brilliant: "BRILLIANT",
  Great: "GREAT MOVE",
  Best: "BEST MOVE",
  Excellent: "EXCELLENT",
  Good: "GOOD",
  Book: "BOOK MOVE",
  Inaccuracy: "INACCURACY",
  Mistake: "MISTAKE",
  Miss: "MISS",
  Blunder: "BLUNDER",
};

/** Points for the viewers who voted for the chat's move, by its verdict; inaccuracies and worse give none. */
export const VERDICT_POINTS: Record<string, number> = { Brilliant: 5, Great: 3, Best: 2, Excellent: 1, Good: 1, Book: 1 };

/** Gives every backer of a judged move its points; returns the points per backer. */
export function award(scores: Map<string, number>, backers: string[], cls: string): number {
  const pts = VERDICT_POINTS[cls] ?? 0;
  if (pts) for (const u of backers) scores.set(u, (scores.get(u) ?? 0) + pts);
  return pts;
}

export interface Leader {
  name: string;
  pts: number;
}

/** The top `n` viewers by points, shown by their screen name (rude names and links left out). */
export function ranking(scores: Map<string, number>, names: Map<string, string>, n: number): Leader[] {
  return [...scores.entries()]
    .filter(([, pts]) => pts > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([u, pts]) => ({ name: screenName(names.get(u) ?? u) ?? "", pts }))
    .filter((l) => l.name)
    .slice(0, n);
}

/**
 * The short pop-up line number `i` of the stream: mostly what keeps viewers watching, every third
 * one the site. No rewards for likes or follows (TikTok's LIVE rules), and the site not too often.
 */
export function tipText(i: number, ctx: { botName: string; level: number }): string {
  const site = ["Analyse your own games free at endgameking.com", "Find your biggest weaknesses at endgameking.com"];
  const stay = [
    `Can the chat beat ${ctx.botName}? Type your move!`,
    `Bot ${ctx.level + 1} of ${LADDER.length}. Every win brings a stronger bot.`,
    "Good moves score points: Brilliant 5, Great 3, Best 2",
    "Every chat move is rated like a real game review",
    "Type moves like e4, Nf3 or O-O in the chat",
  ];
  return i % 3 === 2 ? site[Math.floor(i / 3) % site.length] : stay[(i - Math.floor(i / 3)) % stay.length];
}

/** Ladder step after a game: a win climbs one bot (the top stays the top), anything else stays. */
export function nextLevel(level: number, chatWon: boolean): number {
  return chatWon ? Math.min(level + 1, LADDER.length - 1) : level;
}

// shortcut: tiny list against the worst names on screen; TikTok's own filters do the rest. Extend when a name slips through.
const BAD = /(nigg|fagg|hitler|nazi|porn|sex|fuck|cunt|hure|fotze|wichs|http|www\.|\.com)/i;

/** A viewer name fit for the screen: no control characters, at most 20 characters, nothing rude or a link. */
export function screenName(name: string): string | null {
  const clean = name.replace(/[\p{C}]/gu, "").trim().slice(0, 20);
  if (!clean || BAD.test(clean)) return null;
  return clean;
}
