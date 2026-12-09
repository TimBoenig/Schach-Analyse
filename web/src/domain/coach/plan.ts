// Lucena's advice on request: a plan from the structure of the position, the
// threats against the person's pieces, and how the game stands. It looks at the
// board with chess.js only, no engine, so it answers at once and in tests.
import { Chess, type Color, type PieceSymbol, type Square } from "chess.js";

import type { Lang } from "../../i18n";
import { endgameKind, endgameLine } from "./endgame";
import { AND, ATTACKED_BY, BY, HANGING, PIECE_NAME, PLAN, THREATS } from "./lines/plans";
import { fillPair, type Pair, type Pool } from "./pair";
import type { Picker } from "./pick";

const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const FILES = "abcdefgh";

interface Piece {
  type: PieceSymbol;
  color: Color;
  square: Square;
  file: number;
  /** 1..8 from the owner's side (rank 1 = own back rank). */
  rank: number;
}

function piecesOf(chess: Chess): Piece[] {
  const out: Piece[] = [];
  chess.board().forEach((row, r) =>
    row.forEach((sq, f) => {
      if (sq) out.push({ type: sq.type, color: sq.color, square: sq.square, file: f, rank: sq.color === "w" ? 8 - r : r + 1 });
    }),
  );
  return out;
}

const HOME_MINORS: Record<Color, Square[]> = { w: ["b1", "g1", "c1", "f1"], b: ["b8", "g8", "c8", "f8"] };
const QUEEN_HOME: Record<Color, Square> = { w: "d1", b: "d8" };
const KING_HOME: Record<Color, Square> = { w: "e1", b: "e8" };

interface Observation {
  key: string;
  score: number;
  params?: Record<string, string | number>;
}

/** Whether the pawn has no enemy pawn in front of it on its own and the adjacent files. */
function isPassed(p: Piece, enemyPawns: Piece[]): boolean {
  return !enemyPawns.some((e) => Math.abs(e.file - p.file) <= 1 && e.rank < 9 - p.rank);
}

function observe(chess: Chess, me: Color): Observation[] {
  const all = piecesOf(chess);
  const mine = all.filter((p) => p.color === me);
  const theirs = all.filter((p) => p.color !== me);
  const myPawns = mine.filter((p) => p.type === "p");
  const theirPawns = theirs.filter((p) => p.type === "p");
  const fullmove = Number(chess.fen().split(" ")[5]) || 1;
  const queens = all.some((p) => p.type === "q");
  const nonPawn = all.filter((p) => p.type !== "p" && p.type !== "k").length;
  const endgame = !queens && nonPawn <= 4;
  const opening = fullmove <= 12 && !endgame;
  const out: Observation[] = [];

  const king = mine.find((p) => p.type === "k");
  const rights = chess.getCastlingRights(me);
  if (king && king.square === KING_HOME[me] && (rights.k || rights.q) && queens && fullmove <= 25) out.push({ key: "castle", score: opening ? 100 : 70 });
  else if (king && queens && fullmove <= 30 && ((me === "w" && (king.square === "g1" || king.square === "c1")) || (me === "b" && (king.square === "g8" || king.square === "c8")))) out.push({ key: "kingSafe", score: 20 });

  const undeveloped = mine.filter((p) => (p.type === "n" || p.type === "b") && HOME_MINORS[me].includes(p.square));
  if (opening && undeveloped.length) out.push({ key: "develop", score: 90, params: { n: undeveloped.length, squares: undeveloped.map((p) => p.square).join(", ") } });
  const queen = mine.find((p) => p.type === "q");
  if (queen && fullmove <= 8 && queen.square !== QUEEN_HOME[me] && undeveloped.length >= 2) out.push({ key: "queenEarly", score: 95 });
  if (fullmove <= 12 && !myPawns.some((p) => (p.file === 3 || p.file === 4) && p.rank >= 4)) out.push({ key: "centre", score: 60 });

  // Files and rooks.
  const rooks = mine.filter((p) => p.type === "r");
  const pawnsOn = (pawns: Piece[], f: number) => pawns.filter((p) => p.file === f).length;
  const openFiles = [0, 1, 2, 3, 4, 5, 6, 7].filter((f) => pawnsOn(myPawns, f) === 0 && pawnsOn(theirPawns, f) === 0);
  const semiFiles = [0, 1, 2, 3, 4, 5, 6, 7].filter((f) => pawnsOn(myPawns, f) === 0 && pawnsOn(theirPawns, f) > 0);
  const onFile = (set: number[]) => rooks.some((r) => set.includes(r.file));
  if (rooks.length) {
    if (openFiles.length && !onFile(openFiles)) out.push({ key: "openFile", score: 55, params: { file: FILES[openFiles[0]] } });
    else if (semiFiles.length && !onFile([...openFiles, ...semiFiles])) out.push({ key: "semiOpen", score: 45, params: { file: FILES[semiFiles[0]] } });
    else if (rooks.length === 2 && onFile([...openFiles, ...semiFiles]) && rooks[0].file !== rooks[1].file) {
      const active = rooks.find((r) => [...openFiles, ...semiFiles].includes(r.file));
      if (active) out.push({ key: "rookActive", score: 30, params: { file: FILES[active.file] } });
    }
  }

  // Pawn structure.
  const bishops = (list: Piece[]) => list.filter((p) => p.type === "b").length;
  if (bishops(mine) >= 2 && bishops(theirs) < 2) out.push({ key: "bishopPair", score: 35 });
  if (bishops(theirs) >= 2 && bishops(mine) < 2) out.push({ key: "bishopPairOpp", score: 35 });

  const passedMine = myPawns.filter((p) => isPassed(p, theirPawns)).sort((a, b) => b.rank - a.rank)[0];
  if (passedMine) out.push({ key: "passedMine", score: 50 + passedMine.rank * 6 + (endgame ? 20 : 0), params: { sq: passedMine.square } });
  const passedTheirs = theirPawns.filter((p) => isPassed(p, myPawns)).sort((a, b) => b.rank - a.rank)[0];
  if (passedTheirs) out.push({ key: "passedTheirs", score: 52 + passedTheirs.rank * 6 + (endgame ? 20 : 0), params: { sq: passedTheirs.square } });

  const isolated = (p: Piece, own: Piece[]) => !own.some((o) => Math.abs(o.file - p.file) === 1);
  const isoTheirs = theirPawns.find((p) => isolated(p, theirPawns));
  if (isoTheirs) out.push({ key: "isolatedTheirs", score: 40, params: { sq: isoTheirs.square } });
  const isoMine = myPawns.find((p) => isolated(p, myPawns));
  if (isoMine) out.push({ key: "isolatedMine", score: 38, params: { sq: isoMine.square } });
  const doubled = (pawns: Piece[]) => [0, 1, 2, 3, 4, 5, 6, 7].find((f) => pawnsOn(pawns, f) >= 2);
  const dTheirs = doubled(theirPawns);
  if (dTheirs !== undefined) out.push({ key: "doubledTheirs", score: 32, params: { file: FILES[dTheirs] } });
  const dMine = doubled(myPawns);
  if (dMine !== undefined) out.push({ key: "doubledMine", score: 31, params: { file: FILES[dMine] } });

  // Material and the king in the ending.
  const total = (list: Piece[]) => list.reduce((s, p) => s + VALUE[p.type], 0);
  const diff = total(mine) - total(theirs);
  if (diff >= 2) out.push({ key: "ahead", score: 65 });
  else if (diff <= -2) out.push({ key: "behind", score: 65 });
  if (endgame) out.push({ key: "kingActive", score: 75 });
  return out;
}

/** Up to three pieces of advice for the colour, most important first, plus the ending's rule when there is one. */
export function planAdvice(fen: string, color: "white" | "black", lang: Lang, picker: Picker): string[] {
  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch {
    return [];
  }
  const me: Color = color === "white" ? "w" : "b";
  const ranked = observe(chess, me).sort((a, b) => b.score - a.score).slice(0, 3);
  const lines = ranked.map((o) => picker.line(`plan:${o.key}`, PLAN[o.key], lang, o.params)).filter((l): l is string => !!l);
  const kind = endgameKind(fen);
  const rule = kind ? endgameLine(kind, picker, lang) : null;
  if (rule) lines.push(rule);
  if (!lines.length) {
    const quiet = picker.line("plan:nothing", PLAN.nothing, lang);
    if (quiet) lines.push(quiet);
  }
  return lines;
}

export interface ThreatReport {
  lines: string[];
  squares: Square[];
}

const word = (p: Pair, lang: Lang) => (lang === "en" ? p[1] : p[0]);
const joinList = (items: string[], lang: Lang): string => (items.length < 2 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} ${word(AND, lang)} ${items[items.length - 1]}`);

/** What the opponent could take if the person passed: loose pieces and pieces worth more than the attacker. */
export function threatReport(fen: string, color: "white" | "black", lang: Lang, picker: Picker): ThreatReport {
  const me: Color = color === "white" ? "w" : "b";
  const say = (key: string, pool: Pool, params?: Record<string, string | number>) => picker.line(`threat:${key}`, pool, lang, params) ?? "";
  try {
    const live = new Chess(fen);
    if (live.turn() === me && live.inCheck()) return { lines: [say("check", THREATS.check)], squares: [] };
    const parts = fen.split(" ");
    parts[1] = me === "w" ? "b" : "w";
    parts[3] = "-";
    const flipped = new Chess(parts.join(" "));
    const found = new Map<Square, string>();
    for (const m of flipped.moves({ verbose: true })) {
      if (!m.captured || m.captured === "k") continue;
      const defended = flipped.isAttacked(m.to, me);
      if (defended && VALUE[m.captured] <= VALUE[m.piece]) continue;
      const name = PIECE_NAME[m.captured] ?? PIECE_NAME.p;
      const piece = word(name, lang);
      const phrase = defended
        ? fillPair(word(ATTACKED_BY, lang), { by: word(m.piece === "p" ? BY.p : BY.other, lang), piece, sq: m.to })
        : picker.line("threat:hang", HANGING, lang, { piece, sq: m.to });
      if (phrase && !found.has(m.to)) found.set(m.to, phrase);
    }
    if (!found.size) return { lines: [say("none", THREATS.none)], squares: [] };
    const list = [...found.values()].slice(0, 3);
    return { lines: [say("some", THREATS.some, { list: joinList(list, lang) })], squares: [...found.keys()].slice(0, 3) };
  } catch {
    return { lines: [say("none", THREATS.none)], squares: [] };
  }
}

/** Material count in pawns, the person's view; used for the standing answer. */
export function materialBalance(fen: string, color: "white" | "black"): number {
  try {
    const chess = new Chess(fen);
    const me: Color = color === "white" ? "w" : "b";
    return piecesOf(chess).reduce((s, p) => s + (p.color === me ? 1 : -1) * VALUE[p.type], 0);
  } catch {
    return 0;
  }
}
