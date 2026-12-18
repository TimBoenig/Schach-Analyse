// "Chat vs Bot" for live streams: the chat votes on its next move in a short
// window, the bot answers, and a win moves the chat one bot up the ladder.
// Pure rules here (reading a move out of a chat line, counting votes, the
// ladder); the overlay in ui/stream/chatplay.tsx runs the clock and the engine.
import { Chess } from "chess.js";
import { gameAccuracy } from "./math";

/** Bots the chat climbs, weakest first (ids from domain/bots/roster.ts). */
export const LADDER = ["emil", "mia", "lena", "max", "clara", "ivana", "caissa"] as const;

/** Chat lines longer than this are not read at all. */
export const MAX_LINE = 200;

const PIECE: Record<string, string> = { N: "N", n: "N", S: "N", s: "N", B: "B", L: "B", l: "B", R: "R", r: "R", T: "R", t: "R", Q: "Q", q: "Q", D: "Q", K: "K", k: "K" };

/** One word of a chat line as SAN chess.js understands (German letters, castling with zeros, no annotations). */
function normalise(word: string): string {
  let w = word.replace(/[+#!?.,;:)(]+$/g, "").replace(/^[(]+/, "");
  if (/^[0oO]-?[0oO](-?[0oO])?$/.test(w)) return w.replace(/-/g, "").length === 3 ? "O-O-O" : "O-O";
  // Capital squares and captures ("QxD5", "KE8", "E4"): B and D up front stay pieces (bishop, Dame).
  w = w[0].replace(/[ACEFGH]/, (c) => c.toLowerCase()) + w.slice(1).replace(/[A-H](?=[1-8])/g, (c) => c.toLowerCase()).replace(/X/g, "x");
  w = w.replace(/^([NBRQKSLTD])-(?=[a-h])/, "$1");
  const coord = /^[NBRQKSLTD]?([a-h][1-8])[-x]?([a-h][1-8])=?([qrbnQRBNDTLS])?$/.exec(w);
  if (coord) return coord[1] + coord[2] + (coord[3] ? PIECE[coord[3].toUpperCase()].toLowerCase() : "");
  // Lower-case b and d stay pawn files ("bxc5", "d4"); every other piece letter may come in either case or in German.
  if (PIECE[w[0]] && !(w[0] === "b" || w[0] === "d") && w.length >= 3) w = PIECE[w[0]] + w.slice(1);
  w = w.replace(/=?([qrbnDTLS])$/i, (_, p: string) => "=" + (PIECE[p] ?? PIECE[p.toUpperCase()]));
  return w;
}

/**
 * The legal move a chat line asks for, as UCI ("g1f3"), or null. Looks at the first three words
 * only, so "e4 lets go" counts and a long sentence that happens to contain "a3" does not.
 */
export function readChatMove(line: string, fen: string): string | null {
  if (!line || line.length > MAX_LINE) return null;
  const words = line.trim().split(/\s+/).slice(0, 3);
  // Plain words first: in "knight f3" the notation reader would take f3 as a pawn move.
  return readPlain(line, fen) ?? readNotation(words, fen);
}

// Two different moves in one line ("e4 or d4") are no vote at all.
function readNotation(words: string[], fen: string): string | null {
  const found = new Set<string>();
  for (const word of words) {
    if (word.length < 2 || word.length > 8) continue;
    const san = normalise(word);
    try {
      const m = new Chess(fen).move(san, { strict: false });
      if (m) found.add(m.from + m.to + (m.promotion ?? ""));
    } catch {
      // not a move in this position
    }
  }
  return found.size === 1 ? [...found][0] : null;
}

// Plain words for viewers who do not know notation: "knight f3", "springer nach f3", "g1 to f3", "castle long".
const PIECE_WORD: Record<string, string> = {
  knight: "n", horse: "n", springer: "n", pferd: "n", bishop: "b", "läufer": "b", laeufer: "b", rook: "r", turm: "r",
  queen: "q", dame: "q", king: "k", "könig": "k", koenig: "k", pawn: "p", bauer: "p",
};
const FILLER = new Set(["to", "from", "on", "at", "takes", "take", "captures", "x", "move", "play", "go", "pls", "plz", "please", "bitte", "now", "jetzt", "lol", "nach", "von", "auf", "zieht", "schlägt", "schlaegt", "nimmt", "the", "my", "der", "die", "das", "mit", "short", "kurz", "kingside"]);
const CASTLE = new Set(["castle", "castles", "castling", "rochade", "rochiere"]);
const LONG = new Set(["long", "lang", "lange", "queenside"]);

/**
 * A move written in plain words. Every word must be a square, a piece name or letter, a pawn's file,
 * or a filler word, and the words must point at exactly one legal move, so chatter never turns into a vote.
 * "queen takes h2", "Q x h2", "e takes d5", "knight takes pawn", "Rook D5" all count.
 */
function readPlain(line: string, fen: string): string | null {
  // Emojis and punctuation go; letters (also ä, ö), digits and hyphens stay.
  const raw = line.replace(/[^\p{L}\p{N}\s-]/gu, " ").trim().split(/\s+/).filter(Boolean);
  if (!raw.length || raw.length > 6) return null;
  const pieces: string[] = [];
  let file = "";
  let castle = false;
  let long = false;
  const squares: string[] = [];
  for (const r of raw) {
    const w = r.toLowerCase();
    if (/^[a-h][1-8]$/.test(w)) squares.push(w);
    // One letter: a pawn's file ("e takes d5"), except capital B and D, which are bishop and Dame like N, R, Q, K.
    else if (r.length === 1 && /^[a-hACEFGH]$/.test(r)) file = w;
    else if (r.length === 1 && PIECE[r.toUpperCase()] && w !== "x") pieces.push(PIECE[r.toUpperCase()].toLowerCase());
    else if (PIECE_WORD[w]) pieces.push(PIECE_WORD[w]);
    else if (CASTLE.has(w)) castle = true;
    else if (LONG.has(w)) long = true;
    else if (!FILLER.has(w)) return null;
  }
  // First piece moves, a second one is the piece it takes ("knight takes pawn").
  const [mover, taken] = pieces;
  if (pieces.length > 2) return null;
  const legal = new Chess(fen).moves({ verbose: true });
  let hits = legal;
  if (castle) hits = legal.filter((m) => m.san.startsWith(long ? "O-O-O" : "O-O") && (long || !m.san.startsWith("O-O-O")));
  else if (squares.length === 2) hits = legal.filter((m) => m.from === squares[0] && m.to === squares[1]);
  else if (squares.length === 1 || (squares.length === 0 && mover && taken)) {
    // A lone file letter only steers pawn moves, so "A knight f3" still reads as the knight.
    const piece = mover ?? (file ? "p" : "");
    const from = mover ? "" : file;
    hits = legal.filter((m) => (!squares[0] || m.to === squares[0]) && (!piece || m.piece === piece) && (!from || m.from[0] === from) && (!taken || m.captured === taken));
  } else return null;
  // Promotions: without a word for the piece the queen is meant.
  const unique = new Set(hits.map((m) => m.from + m.to));
  if (unique.size !== 1) return null;
  const m = hits.find((h) => !h.promotion || h.promotion === "q") ?? hits[0];
  return m.from + m.to + (m.promotion ?? "");
}

/** The vote that gives the game up; it competes with moves like any other vote. */
export const RESIGN = "resign";
const RESIGN_LINE = /^(resign|resigns|aufgeben|aufgabe|ich gebe auf|give up)[!.]*$/i;

/** A chat line's vote: a legal move as UCI, RESIGN, or null. */
export function readChatVote(line: string, fen: string): string | null {
  return RESIGN_LINE.test(line?.trim() ?? "") ? RESIGN : readChatMove(line, fen);
}

/**
 * True when the chat (to move, `chat` = its colour) has only its king left and the bot keeps a queen
 * or rook whatever the king does: a forced loss that would only drag on.
 * shortcut: K+B+B and K+B+N are also lost but take long technique bots may lack; extend if those games drag.
 */
export function chatIsLost(fen: string, chat: "w" | "b"): boolean {
  const pos = new Chess(fen);
  if (pos.turn() !== chat) return false;
  const pieces = pos.board().flat().filter((sq) => sq !== null);
  if (pieces.some((p) => p.color === chat && p.type !== "k")) return false;
  const heavy = (c: Chess) => c.board().flat().some((p) => p !== null && p.color !== chat && (p.type === "q" || p.type === "r"));
  const moves = pos.moves({ verbose: true });
  if (!moves.length) return false; // mate or stalemate: the board result decides
  return moves.every((m) => {
    const next = new Chess(fen);
    next.move(m);
    return heavy(next);
  });
}

const WORD: Record<string, string> = { n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };

/**
 * Up to three real moves of this position as viewers could type them ("Nf3", "knight c3", "d4"),
 * picked at random but the same for the same position, so the line does not flicker while the chat votes.
 */
export function exampleMoves(fen: string): string[] {
  const legal = new Chess(fen).moves({ verbose: true });
  let h = 0;
  for (const ch of fen) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const picked = new Set<number>();
  const out: string[] = [];
  for (let i = 0; i < legal.length * 3 && out.length < Math.min(3, legal.length); i++) {
    h = (h * 1103515245 + 12345) >>> 0;
    const k = h % legal.length;
    if (picked.has(k)) continue;
    picked.add(k);
    const m = legal[k];
    // The middle example in plain words, when those words name exactly this move.
    const plain = WORD[m.piece] ? `${WORD[m.piece]} ${m.to}` : "";
    out.push(out.length === 1 && plain && readChatMove(plain, fen) === m.from + m.to + (m.promotion ?? "") ? plain : m.san.replace(/[+#]$/, ""));
  }
  return out;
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

/** Troll filter: votes for a move the engine calls a blunder or mistake count as strikes. */
export const MUTE_STRIKES = 3;

/** A blunder vote adds a strike, a sound vote takes one back, so honest viewers who slip once or twice stay in. */
export function noteVote(strikes: Map<string, number>, user: string, blunder: boolean): void {
  const n = Math.max(0, (strikes.get(user) ?? 0) + (blunder ? 1 : -1));
  if (n) strikes.set(user, n);
  else strikes.delete(user);
}

/** Muted once a viewer has three strikes more than sound votes in this game; a new game starts everyone fresh. */
export function isMuted(strikes: Map<string, number>, user: string): boolean {
  return (strikes.get(user) ?? 0) >= MUTE_STRIKES;
}

export interface Tally {
  uci: string;
  count: number;
  first: number;
  /** Who named it first. */
  by: string;
}

/** Moves by votes, most first; a tie goes to the move that was named earlier. `weight` counts a gifter's vote more. */
export function tally(votes: Map<string, Vote>, weight: (user: string) => number = () => 1): Tally[] {
  const out = new Map<string, Tally>();
  for (const [user, v] of votes) {
    const t = out.get(v.uci);
    if (!t) out.set(v.uci, { uci: v.uci, count: weight(user), first: v.at, by: user });
    else {
      t.count += weight(user);
      if (v.at < t.first) {
        t.first = v.at;
        t.by = user;
      }
    }
  }
  return [...out.values()].sort((a, b) => b.count - a.count || a.first - b.first);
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

/** One chat move for the end-of-game numbers. */
export interface ChatMoveStat {
  san: string;
  cls: string | null;
  votes: number;
  /** Move accuracy (0-100) and the chat's win chance before it, once the engine judged the move. */
  acc?: number;
  wp?: number;
}
export interface GameStat {
  label: string;
  value: string;
}

const RANK = ["Brilliant", "Great", "Best", "Excellent", "Good", "Book"];

/** Six tiles for the result card: accuracy, votes, players, top-move rate, blunders and the move of the game. */
export function gameStats(moves: ChatMoveStat[], voters: number): GameStat[] {
  const votes = moves.reduce((n, m) => n + m.votes, 0);
  const judged = moves.filter((m) => m.cls);
  const top = judged.filter((m) => RANK.slice(0, 4).includes(m.cls!)).length;
  const best = [...judged].sort((a, b) => rankOf(a.cls) - rankOf(b.cls))[0];
  const loud = [...moves].sort((a, b) => b.votes - a.votes)[0];
  const star = best && rankOf(best.cls) < 3 ? { label: `${best.cls} move`, value: best.san } : loud ? { label: `Most votes (${loud.votes})`, value: loud.san } : { label: "Moves", value: "0" };
  const rated = moves.filter((m) => m.acc !== undefined && m.wp !== undefined);
  const acc = rated.length ? gameAccuracy(rated.map((m) => m.acc!), rated.map((m) => m.wp!)) : null;
  return [
    { label: "Chat accuracy", value: acc === null ? "-" : `${acc.toFixed(1)}%` },
    { label: "Votes cast", value: String(votes) },
    { label: "Players", value: String(voters) },
    { label: "Top moves", value: judged.length ? `${Math.round((top / judged.length) * 100)}%` : "-" },
    { label: "Blunders", value: String(judged.filter((m) => m.cls === "Blunder").length) },
    star,
  ];
}
function rankOf(cls: string | null): number {
  const i = RANK.indexOf(cls ?? "");
  return i < 0 ? 99 : i;
}

/** A finished gift from the TikTok LIVE (a combo counts once, at its end): `diamonds` = all of it. */
export interface Gift {
  id: string;
  /** The sender's TikTok handle: the same id their chat votes carry. */
  user: string;
  name: string;
  gift: string;
  count: number;
  diamonds: number;
}

/** How big the board's answer is: 1 Rose-size (1-9 diamonds), 2 from 10, 3 from 100, 4 from 1,000, 5 from 5,000. */
export const giftTier = (diamonds: number): 1 | 2 | 3 | 4 | 5 =>
  diamonds >= 5000 ? 5 : diamonds >= 1000 ? 4 : diamonds >= 100 ? 3 : diamonds >= 10 ? 2 : 1;

export const GIFT_QUEUE = 6;

/** A follower's vote counts this many times. */
export const VOTE_WEIGHT = 3;

/** A caller's vote outweighs any chat: the move they name is played. */
export const CALL_WEIGHT = 1000;

/**
 * What a gift is worth in the game, in chat moves: `votes` = moves the sender's vote counts `weight` times,
 * `sight` = moves the board shows the engine's best moves to everyone, `calls` = moves the sender decides alone.
 */
export function giftBoost(diamonds: number): { votes: number; weight: number; sight: number; calls: number } {
  // Tim (2026-12-14): even a Rose shows the best moves; (2026-12-18): bigger gifts must feel clearly bigger.
  return [
    { votes: 5, weight: 3, sight: 1, calls: 0 },
    { votes: 10, weight: 3, sight: 2, calls: 0 },
    { votes: 10, weight: 5, sight: 4, calls: 0 },
    { votes: 10, weight: 5, sight: 8, calls: 1 },
    { votes: 10, weight: 10, sight: 8, calls: 3 },
  ][giftTier(diamonds) - 1];
}

/** A new follower's vote counts 3x for this many chat moves (Tim: 3 was too much) (once per viewer and stream). */
export const FOLLOW_MOVES = 1;

/** The reward line under a gift's card, so viewers learn what gifts do without being asked for them. */
export function boostText(diamonds: number): string {
  const b = giftBoost(diamonds);
  const lead = b.calls ? `Calls the next ${b.calls === 1 ? "move" : `${b.calls} moves`}` : `Vote counts ${b.weight}x for ${b.votes} moves`;
  return `${lead} · best moves shown for ${b.sight}`;
}

/** Adds moves to a running boost; capped so one big gift cannot own a whole stream. */
export const addMoves = (left: number, add: number, cap: number): number => Math.min(cap, left + add);

/** True the first time a gift id comes in: TikTok and the relay can deliver one twice, it may only count once. */
export function firstGift(seen: Set<string>, id: string): boolean {
  if (seen.has(id)) return false;
  seen.add(id);
  return true;
}

/** Adds a gift to the effects still to play; a full queue drops a new Rose-size gift, else its oldest small one (or its oldest). */
export function queueGift(queue: Gift[], g: Gift): Gift[] {
  if (queue.length < GIFT_QUEUE) return [...queue, g];
  if (giftTier(g.diamonds) === 1) return queue;
  const drop = Math.max(0, queue.findIndex((q) => giftTier(q.diamonds) === 1));
  return [...queue.slice(0, drop), ...queue.slice(drop + 1), g];
}
