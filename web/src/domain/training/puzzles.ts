// Lichess puzzles (CC0, public/puzzles/lichess.json, built by
// scripts/lichess-puzzles.py): an own puzzle rating that serves puzzles a bit
// below the player's level, so most are solved in one or two tries.

import { Board, moveFromUci } from "../tactics/board";
import { t } from "../../i18n";
import type { PuzzleExercise } from "./exercises";
import { lineToSan } from "./exercises";
import { addDays } from "./progress";

/** One row of lichess.json: id, FEN before the opponent's first move, UCI moves, rating, theme groups. */
export type PuzzleRow = [string, string, string, number, string];

export interface LichessPuzzle {
  id: string;
  fen: string;
  moves: string[];
  rating: number;
  themes: string[];
}

export const parsePuzzles = (rows: PuzzleRow[]): LichessPuzzle[] =>
  rows.map(([id, fen, moves, rating, themes]) => ({ id, fen, moves: moves.split(" "), rating, themes: themes ? themes.split(" ") : [] }));

/** Theme groups the generator writes, in the order the page lists them. */
export const PUZZLE_THEMES: Record<string, string> = {
  mate1: t("Matt in 1"),
  mate2: t("Matt in 2"),
  mate: t("Mattmuster"),
  fork: t("Gabel"),
  pin: t("Fesselung & Spieß"),
  discovered: t("Abzugsangriff"),
  material: t("Material gewinnen"),
  sacrifice: t("Opfer & Ablenkung"),
  attack: t("Königsangriff"),
  pawn: t("Bauern umwandeln"),
  endgame: t("Endspiel"),
  quiet: t("Ruhige Züge"),
  opening: t("Eröffnung"),
};

export interface PuzzleState {
  rating: number;
  /** Rated puzzles played; the first ones move the rating faster. */
  games: number;
  best: number;
  /** Longest run in the "Serie" mode. */
  streakBest: number;
  /** Recently played ids, newest last, so a puzzle does not come back soon. */
  seen: string[];
  /** Day → [played, solved, rating at the end of the day]. */
  days: Record<string, [number, number, number]>;
  /** Theme group → [played, solved]. */
  themes: Record<string, [number, number]>;
}

export const START_RATING = 1200;
export const NEW_PUZZLE_STATE: PuzzleState = { rating: START_RATING, games: 0, best: START_RATING, streakBest: 0, seen: [], days: {}, themes: {} };
// Puzzles are picked this far below the rating: about 75 % are then solved at the first try
// (Lichess serves at the rating itself, which is 50 % and felt too hard).
export const TARGET_BELOW = 200;
const SEEN_KEEP = 1500;

/** Chance to solve a puzzle of rating `p` at rating `r` (Elo curve). */
export const expectedScore = (r: number, p: number): number => 1 / (1 + 10 ** ((p - r) / 400));

/** Rating change for one rated puzzle: big steps for the first ones, so a strong player is not stuck at the start value. */
export function ratingDelta(s: PuzzleState, p: number, solved: boolean): number {
  const k = s.games < 10 ? 100 : s.games < 30 ? 40 : 20;
  return Math.round(k * ((solved ? 1 : 0) - expectedScore(s.rating, p)));
}

/** The state after one puzzle; `rated` false (Serie mode) leaves the rating alone. */
export function recordPuzzle(s: PuzzleState, pz: LichessPuzzle, solved: boolean, today: string, rated = true): PuzzleState {
  const rating = rated ? Math.min(3000, Math.max(400, s.rating + ratingDelta(s, pz.rating, solved))) : s.rating;
  const [done, ok] = s.days[today] ?? [0, 0, 0];
  const themes = { ...s.themes };
  for (const th of pz.themes) {
    const [n, w] = themes[th] ?? [0, 0];
    themes[th] = [n + 1, w + (solved ? 1 : 0)];
  }
  return {
    ...s,
    rating,
    games: s.games + (rated ? 1 : 0),
    best: Math.max(s.best, rating),
    seen: [...s.seen.filter((id) => id !== pz.id), pz.id].slice(-SEEN_KEEP),
    days: { ...s.days, [today]: [done + 1, ok + (solved ? 1 : 0), rating] },
    themes,
  };
}

/** Rating the "Serie" asks for at its n-th puzzle: easy start, then steadily harder. */
export const seriesTarget = (n: number): number => 600 + n * 75;

/**
 * A puzzle near `target` that was not played lately, optionally of one theme.
 * Takes from the closest few so a rare theme still finds something.
 */
export function pickPuzzle(all: LichessPuzzle[], seen: string[], target: number, theme: string | null = null, rnd: () => number = Math.random): LichessPuzzle | null {
  const recent = new Set(seen);
  let pool = all.filter((p) => !recent.has(p.id) && (!theme || p.themes.includes(theme)));
  if (!pool.length) pool = all.filter((p) => !theme || p.themes.includes(theme));
  if (!pool.length) return null;
  const near = pool.filter((p) => Math.abs(p.rating - target) <= 75);
  const from = near.length >= 8 ? near : [...pool].sort((a, b) => Math.abs(a.rating - target) - Math.abs(b.rating - target)).slice(0, 8);
  return from[Math.floor(rnd() * from.length)];
}

/** The puzzle as an exercise for the puzzle board: the opponent's first move is the intro. */
export function puzzleExercise(pz: LichessPuzzle): PuzzleExercise {
  const board = new Board(pz.fen);
  board.push(moveFromUci(pz.moves[0]));
  const fen = board.fen();
  const line = pz.moves.slice(1);
  const san = lineToSan(fen, line, 8);
  return {
    id: `li:${pz.id}`,
    kind: "puzzle",
    category: "chance",
    title: t("Puzzle · {rating}", { rating: pz.rating }),
    fen,
    solution: line[0],
    solution_san: san[0] ?? line[0],
    accept: [line[0]],
    line_san: san,
    moves: line,
    prompt: t("Finde den besten Zug."),
    game_id: "",
    ply_index: 0,
    move_label: "",
    played_san: "",
    classification: "",
    phase: "",
    wp_before: 0,
    wp_loss: 0,
    opponent: "",
    date: "",
    intro: { fen: pz.fen, uci: pz.moves[0] },
  };
}

/** Played/solved per theme group with at least `min` puzzles, weakest first. */
export function themeRates(s: PuzzleState, min = 5): { theme: string; done: number; rate: number }[] {
  return Object.entries(s.themes)
    .filter(([th, [n]]) => n >= min && th in PUZZLE_THEMES)
    .map(([theme, [n, w]]) => ({ theme, done: n, rate: w / n }))
    .sort((a, b) => a.rate - b.rate);
}

/** Totals over all days. */
export function puzzleTotals(s: PuzzleState): { done: number; solved: number; days: number } {
  const v = Object.values(s.days);
  return { done: v.reduce((n, d) => n + d[0], 0), solved: v.reduce((n, d) => n + d[1], 0), days: v.length };
}

/** Days in a row up to today (or yesterday) with at least one puzzle. */
export function puzzleStreak(s: PuzzleState, today: string): number {
  let day = s.days[today] ? today : addDays(today, -1);
  let n = 0;
  while (s.days[day]) {
    n += 1;
    day = addDays(day, -1);
  }
  return n;
}
