// Reads PGN files for the studio's game videos: every game of a file with its
// tags, the main line, side lines (variations), comments, move symbols (!, ??,
// $3) and the drawing commands of Lichess and ChessBase ([%cal] arrows,
// [%csl] squares, [%clk] clocks). Pure, so it is tested without a browser.
//
// The site's own PGN reader (domain/pgn.ts) mirrors python-chess for the game
// ids and keeps only the main line; a video of a master game needs the side
// lines and the annotator's words too, so the studio has this small reader.
import { Chess } from "chess.js";

import { START_FEN, type StudioArrow, type StudioMark, type Tone } from "./model";

export interface PgnMove {
  /** SAN as chess.js writes it (English letters). */
  san: string;
  fenBefore: string;
  fenAfter: string;
  color: "w" | "b";
  /** Full move number this move belongs to. */
  moveNo: number;
  /** The annotator's words after the move (drawing commands removed). */
  comment: string;
  /** Numeric annotation glyphs: 1 = !, 2 = ?, 3 = !!, 4 = ??, 5 = !?, 6 = ?! (more exist, see NAG_TEXT). */
  nags: number[];
  arrows: StudioArrow[];
  marks: StudioMark[];
  /** Remaining clock after the move ("1:23:45" as in the file, leading zero hours removed), when the file has it. */
  clock: string | null;
  /** Side lines that replace this move. */
  variations: PgnMove[][];
}

export interface PgnGame {
  tags: Record<string, string>;
  startFen: string;
  moves: PgnMove[];
  /** Comment before the first move (often the annotator's introduction). */
  intro: string;
  result: string;
  /** The first token that is not a legal move in its line; the moves before it are kept. */
  error?: string;
}

/** The symbol a NAG stands for, for the ones a viewer understands. */
export const NAG_TEXT: Record<number, string> = { 1: "!", 2: "?", 3: "!!", 4: "??", 5: "!?", 6: "?!", 7: "□", 10: "=", 13: "∞", 14: "⩲", 15: "⩱", 16: "±", 17: "∓", 18: "+−", 19: "−+", 22: "⨀", 32: "⟳", 36: "→", 40: "↑", 132: "⇆", 138: "⨁", 146: "N" };
const SYMBOL_NAG: Record<string, number> = { "!": 1, "?": 2, "!!": 3, "??": 4, "!?": 5, "?!": 6 };
/** Drawing colours of Lichess/ChessBase (G, R, Y, B) in the studio's tones. */
const TONE_OF: Record<string, Tone> = { G: "good", R: "bad", Y: "idea", B: "accent", O: "idea", C: "accent" };

type Tok =
  | { k: "header"; key: string; value: string }
  | { k: "comment"; text: string }
  | { k: "open" }
  | { k: "close" }
  | { k: "nag"; n: number }
  | { k: "result"; v: string }
  | { k: "word"; v: string };

const TOKEN = /\[\s*([A-Za-z0-9_]+)\s+"((?:[^"\\]|\\.)*)"\s*\]|\{([^}]*)\}|;([^\n]*)|(\()|(\))|\$(\d+)|(\d+\s*\.+)|(1-0|0-1|1\/2-1\/2|½-½|\*)(?![\w-])|([^\s{}();[\]$]+)/g;

function tokenize(text: string): Tok[] {
  const out: Tok[] = [];
  // A "%" at the start of a line escapes the whole line (PGN standard).
  const clean = text.replace(/^﻿/, "").replace(/^%.*$/gm, "");
  for (const m of clean.matchAll(TOKEN)) {
    if (m[1] !== undefined) out.push({ k: "header", key: m[1], value: m[2].replace(/\\(.)/g, "$1") });
    else if (m[3] !== undefined) out.push({ k: "comment", text: m[3] });
    else if (m[4] !== undefined) out.push({ k: "comment", text: m[4] });
    else if (m[5]) out.push({ k: "open" });
    else if (m[6]) out.push({ k: "close" });
    else if (m[7]) out.push({ k: "nag", n: Number(m[7]) });
    else if (m[8]) continue;
    else if (m[9]) out.push({ k: "result", v: m[9] === "½-½" ? "1/2-1/2" : m[9] });
    else if (m[10]) out.push({ k: "word", v: m[10] });
  }
  return out;
}

const SQ = /^[a-h][1-8]$/;

/** Comment text without its [%…] commands, plus what the commands said. */
export function readComment(raw: string): { text: string; arrows: StudioArrow[]; marks: StudioMark[]; clock: string | null } {
  const arrows: StudioArrow[] = [];
  const marks: StudioMark[] = [];
  let clock: string | null = null;
  const text = raw
    .replace(/\[%(\w+)\s+([^\]]*)\]/g, (_all, cmd: string, args: string) => {
      const list = args.split(",").map((a) => a.trim());
      if (cmd === "cal") {
        for (const a of list) {
          const from = a.slice(1, 3);
          const to = a.slice(3, 5);
          if (SQ.test(from) && SQ.test(to) && from !== to) arrows.push({ from, to, tone: TONE_OF[a[0]?.toUpperCase()] ?? "accent" });
        }
      } else if (cmd === "csl") {
        for (const a of list) {
          const square = a.slice(1, 3);
          if (SQ.test(square)) marks.push({ square, tone: TONE_OF[a[0]?.toUpperCase()] ?? "accent" });
        }
      } else if (cmd === "clk") {
        const m = args.trim().match(/^(\d+):(\d{1,2}):(\d{1,2})/);
        if (m) clock = Number(m[1]) > 0 ? `${Number(m[1])}:${m[2].padStart(2, "0")}:${m[3].padStart(2, "0")}` : `${Number(m[2])}:${m[3].padStart(2, "0")}`;
      }
      return " ";
    })
    .replace(/\s+/g, " ")
    .trim();
  return { text, arrows, marks, clock };
}

const TO_ENGLISH: Record<string, string> = { S: "N", L: "B", T: "R", D: "Q" };

/** A move token as chess.js reads it: German piece letters, 0-0 castling and "…" removed. */
function sanOf(word: string): { san: string; nag: number | null } {
  let w = word.replace(/^\d+\.+/, "").replace(/^…/, "").replace(/^\.+/, "");
  let nag: number | null = null;
  const sym = w.match(/([!?]{1,2})$/);
  if (sym) {
    nag = SYMBOL_NAG[sym[1]] ?? null;
    w = w.slice(0, -sym[1].length);
  }
  w = w
    .replace(/^0-0-0/, "O-O-O")
    .replace(/^0-0/, "O-O")
    .replace(/^[SLTD](?=[a-h1-8x])/, (p) => TO_ENGLISH[p])
    .replace(/=([SLTD])/, (_m, p: string) => `=${TO_ENGLISH[p]}`);
  return { san: w, nag };
}

/** Annotation words that are not moves ("+-", "=", "N", "∞" written as text). */
const NOT_MOVE = /^([+\-=∞±∓⩲⩱□N]+|\+\/-|-\/\+|=\/∞|…)$/;

function emptyGame(): PgnGame {
  return { tags: {}, startFen: START_FEN, moves: [], intro: "", result: "*" };
}

/** Every game in a PGN text (a file can hold hundreds). Text without tags is read as one game. */
export function parsePgnGames(text: string, limit = 500): PgnGame[] {
  const toks = tokenize(text);
  const games: PgnGame[] = [];
  let i = 0;
  while (i < toks.length && games.length < limit) {
    const g = emptyGame();
    while (i < toks.length && toks[i].k === "header") {
      const tk = toks[i] as Extract<Tok, { k: "header" }>;
      g.tags[tk.key] = tk.value.trim();
      i++;
    }
    const fenTag = g.tags.FEN?.trim();
    if (fenTag) {
      try {
        g.startFen = new Chess(fenTag).fen();
      } catch {
        g.error = "FEN";
      }
    }
    i = readMovetext(toks, i, g);
    if (g.moves.length || Object.keys(g.tags).length || g.intro) games.push(g);
  }
  return games;
}

interface Line {
  moves: PgnMove[];
  fen: string;
  /** An illegal move ended this line: the rest of it is skipped up to its closing bracket. */
  dead: boolean;
  /** Comment written before the line's next move. */
  pending: string;
}

function readMovetext(toks: Tok[], start: number, g: PgnGame): number {
  let i = start;
  let line: Line = { moves: g.moves, fen: g.startFen, dead: false, pending: "" };
  const stack: Line[] = [];
  let started = false;
  for (; i < toks.length; i++) {
    const tk = toks[i];
    // A tag after moves begins the next game.
    if (tk.k === "header") {
      if (started || g.moves.length) break;
      continue;
    }
    if (tk.k === "result") {
      if (!stack.length) {
        g.result = tk.v;
        i++;
        break;
      }
      continue;
    }
    started = true;
    if (tk.k === "open") {
      const last = line.moves[line.moves.length - 1];
      stack.push(line);
      const side: PgnMove[] = [];
      // A side line belongs to the move it replaces; without one (a bracket before any move) it is read and dropped.
      if (last && !line.dead) last.variations.push(side);
      line = { moves: side, fen: last ? last.fenBefore : line.fen, dead: line.dead || !last, pending: "" };
      continue;
    }
    if (tk.k === "close") {
      if (stack.length) line = stack.pop()!;
      continue;
    }
    if (line.dead) continue;
    if (tk.k === "comment") {
      const c = readComment(tk.text);
      const last = line.moves[line.moves.length - 1];
      if (!last) {
        if (line.moves === g.moves) g.intro = [g.intro, c.text].filter(Boolean).join(" ");
        else line.pending = [line.pending, c.text].filter(Boolean).join(" ");
        continue;
      }
      last.comment = [last.comment, c.text].filter(Boolean).join(" ");
      last.arrows.push(...c.arrows);
      last.marks.push(...c.marks);
      if (c.clock) last.clock = c.clock;
      continue;
    }
    if (tk.k === "nag") {
      const last = line.moves[line.moves.length - 1];
      if (last && !last.nags.includes(tk.n)) last.nags.push(tk.n);
      continue;
    }
    const { san, nag } = sanOf(tk.v);
    if (!san || NOT_MOVE.test(san)) {
      const last = line.moves[line.moves.length - 1];
      if (last && nag && !last.nags.includes(nag)) last.nags.push(nag);
      continue;
    }
    let chess: Chess;
    try {
      chess = new Chess(line.fen);
    } catch {
      line.dead = true;
      continue;
    }
    let move;
    try {
      move = chess.move(san, { strict: false });
    } catch {
      move = null;
    }
    if (!move) {
      if (line.moves === g.moves && !g.error) g.error = tk.v;
      line.dead = true;
      continue;
    }
    const node: PgnMove = {
      san: move.san,
      fenBefore: line.fen,
      fenAfter: chess.fen(),
      color: move.color,
      moveNo: Number(line.fen.split(" ")[5]) || 1,
      comment: line.pending,
      nags: nag ? [nag] : [],
      arrows: [],
      marks: [],
      clock: null,
      variations: [],
    };
    line.pending = "";
    line.moves.push(node);
    line.fen = node.fenAfter;
  }
  return i;
}

// ---------- tags as a viewer reads them ----------

const unknown = (v: string | undefined) => !v || /^\?+$/.test(v.trim()) || /^\?{4}\.\?\?\.\?\?$/.test(v.trim()) || v.trim() === "-";
const tag = (g: PgnGame, k: string) => (unknown(g.tags[k]) ? "" : g.tags[k].trim());

/** "Carlsen, Magnus" → "Magnus Carlsen"; names in other forms stay as they are. */
export function playerName(raw: string): string {
  const m = raw.trim().match(/^([^,]+),\s*([^,]+)$/);
  return m ? `${m[2].trim()} ${m[1].trim()}` : raw.trim();
}

export interface GameInfo {
  white: string;
  black: string;
  whiteElo: string;
  blackElo: string;
  whiteTitle: string;
  blackTitle: string;
  event: string;
  site: string;
  /** Year only ("2013"); the full date is in `date`. */
  year: string;
  date: string;
  round: string;
  result: string;
  eco: string;
  opening: string;
  annotator: string;
}

export function gameInfo(g: PgnGame): GameInfo {
  const date = tag(g, "Date") || tag(g, "UTCDate") || tag(g, "EventDate");
  const year = date.match(/^(\d{4})/)?.[1] ?? "";
  const site = tag(g, "Site");
  return {
    white: playerName(tag(g, "White")),
    black: playerName(tag(g, "Black")),
    whiteElo: tag(g, "WhiteElo").replace(/^0$/, ""),
    blackElo: tag(g, "BlackElo").replace(/^0$/, ""),
    whiteTitle: tag(g, "WhiteTitle"),
    blackTitle: tag(g, "BlackTitle"),
    event: tag(g, "Event"),
    // A link (Lichess, chess.com) is not a place a viewer wants to read.
    site: /^https?:/.test(site) ? "" : site,
    year,
    date: date.replace(/\.\?\?/g, ""),
    round: tag(g, "Round"),
    result: g.result !== "*" ? g.result : tag(g, "Result"),
    eco: tag(g, "ECO"),
    opening: tag(g, "Opening") || tag(g, "Variation"),
    annotator: tag(g, "Annotator"),
  };
}

/** Counts of what a game holds, for the picker. */
export function gameStats(g: PgnGame): { plies: number; comments: number; variations: number; drawings: number; clocks: boolean } {
  let comments = 0;
  let variations = 0;
  let drawings = 0;
  const walk = (line: PgnMove[]) => {
    for (const m of line) {
      if (m.comment) comments++;
      if (m.arrows.length || m.marks.length) drawings++;
      variations += m.variations.length;
      m.variations.forEach(walk);
    }
  };
  walk(g.moves);
  return { plies: g.moves.length, comments, variations, drawings, clocks: g.moves.some((m) => m.clock) };
}
