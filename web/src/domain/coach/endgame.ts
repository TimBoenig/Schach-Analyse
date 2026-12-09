// Recognises the well-known endings from the material on the board.
import { Chess, type Color, type PieceSymbol, type Square } from "chess.js";

import type { Lang } from "../../i18n";
import { ENDGAMES, type EndgameKind } from "./lines/endgames";
import { fillPair } from "./pair";
import type { Picker } from "./pick";

type Count = Record<PieceSymbol, number>;

function material(chess: Chess): { w: Count; b: Count; bishopColors: Record<Color, Set<number>> } {
  const empty = (): Count => ({ p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 });
  const w = empty();
  const b = empty();
  const bishopColors: Record<Color, Set<number>> = { w: new Set(), b: new Set() };
  for (const row of chess.board()) {
    for (const sq of row) {
      if (!sq) continue;
      (sq.color === "w" ? w : b)[sq.type] += 1;
      if (sq.type === "b") {
        const file = sq.square.charCodeAt(0) - 97;
        const rank = Number(sq.square[1]) - 1;
        bishopColors[sq.color].add((file + rank) % 2);
      }
    }
  }
  return { w, b, bishopColors };
}

/** Which known ending the position is, or null when it is none of them. */
export function endgameKind(fen: string): EndgameKind | null {
  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch {
    return null;
  }
  const { w, b, bishopColors } = material(chess);
  const pieces = (c: Count) => c.n + c.b + c.r + c.q;
  const total = (c: Count) => pieces(c) + c.p;
  const pawns = w.p + b.p;
  const wp = pieces(w);
  const bp = pieces(b);

  if (wp + bp === 0) return pawns === 1 ? "kpk" : pawns > 1 ? "pawns" : null;
  if (pawns === 0 && (total(w) === 0 || total(b) === 0)) {
    const lone = total(w) === 0 ? b : w;
    if (lone.q === 1 && pieces(lone) === 1) return "kqk";
    if (lone.r === 1 && pieces(lone) === 1) return "krk";
    return null;
  }
  // Only queens and pawns, only rooks and pawns: the classic endings.
  const only = (kind: PieceSymbol) => (["n", "b", "r", "q"] as PieceSymbol[]).every((k) => k === kind || (w[k] === 0 && b[k] === 0));
  if (only("r") && w.r >= 1 && b.r >= 1 && w.r + b.r <= 4) return "rook";
  if (only("q") && w.q >= 1 && b.q >= 1) return "queen";
  if (w.q + b.q === 1 && w.r + b.r === 1 && w.n + b.n + w.b + b.b === 0 && (w.q === 1 ? b.r === 1 : w.r === 1)) return "queenRook";
  if (w.b === 1 && b.b === 1 && wp === 1 && bp === 1) {
    const sameColour = [...bishopColors.w][0] === [...bishopColors.b][0];
    return sameColour ? "sameBishops" : "oppBishops";
  }
  if (w.n + b.n === 1 && w.b + b.b === 1 && wp === 1 && bp === 1) return "knightBishop";
  if (w.n === 1 && b.n === 1 && wp === 1 && bp === 1) return "knights";
  if (wp + bp <= 2 && w.r + b.r + w.q + b.q === 0) return "minorPawns";
  return null;
}

/** A square's colour index, exported for tests of the bishop ending. */
export const squareColour = (sq: Square): number => (sq.charCodeAt(0) - 97 + Number(sq[1]) - 1) % 2;

/** Lucena's words about the ending: its name and one rule of thumb. */
export function endgameLine(kind: EndgameKind, picker: Picker, lang: Lang): string | null {
  const lore = ENDGAMES[kind];
  const rule = picker.pair(`endgame:${kind}`, lore.rules);
  if (!rule) return null;
  const name = lang === "en" ? lore.name[1] : lore.name[0];
  const text = lang === "en" ? rule[1] : rule[0];
  return fillPair(`${name}: ${text}`);
}
