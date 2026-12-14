// What the game report shows beyond the review itself: the grade taken apart,
// the player's winning chance move by move, where this game stands among the
// player's own games of the same time control, and the best and the most
// expensive moment. Pure functions, so every figure on the report is tested.
import { getUserColor } from "../metrics/filters";
import { parseSummary, type RawGame } from "../metrics/models";
import type { MoveData } from "../types";
import { MIN_GROUP_GAMES } from "./evidence";
import { t } from "../../i18n";
import { type ErrorMotif, classifyErrorMotif } from "./errorMotifs";
import { ERROR_CLASSES, SERIOUS_ERROR_CLASSES, userWp } from "./features";
import type { GameReview, KeyMoment } from "./models";

export interface Grade {
  /** 1.0 (best) … 6.0, null when the game has no accuracy. */
  value: number | null;
  /** "2,5" */
  text: string;
  /** "gut" */
  word: string;
}

/** "2,5 (gut)" from schoolGrade, taken apart for a big number and its word. */
export function parseGrade(grade: string): Grade {
  const m = /^(\d),(\d)\s*\(([^)]+)\)/.exec(grade.trim());
  if (!m) return { value: null, text: "–", word: "" };
  return { value: Number(`${m[1]}.${m[2]}`), text: `${m[1]},${m[2]}`, word: m[3] };
}

export interface WinPoint {
  /** 0 = the start position, n = after the n-th half move. */
  ply: number;
  /** The player's winning chance, 0..1. */
  wp: number;
}

/** The player's winning chance after every analysed move; unanalysed moves leave a gap the line bridges. */
export function winCurve(moves: MoveData[], isWhite: boolean): WinPoint[] {
  const out: WinPoint[] = [];
  if (moves[0]?.classification) out.push({ ply: 0, wp: userWp(moves[0].win_chance_before, isWhite) });
  moves.forEach((m, i) => {
    if (m.classification) out.push({ ply: i + 1, wp: userWp(m.win_chance_after, isWhite) });
  });
  return out;
}

export interface Standing {
  /** Other analysed games of the same time control. */
  games: number;
  /** Share of them played less accurately than this one, in percent. */
  better_than: number;
  /** The player's average accuracy over them. */
  average: number;
}

/**
 * Where this game's accuracy stands among the player's other games of the
 * same time control. A rank among nine games would mostly be chance, so it
 * takes as many games as a group comparison anywhere else in the app.
 */
export function ownStanding(accuracy: number, others: number[], min = MIN_GROUP_GAMES): Standing | null {
  if (!(accuracy > 0) || others.length < min) return null;
  const below = others.filter((a) => a < accuracy).length;
  const ties = others.filter((a) => a === accuracy).length;
  return {
    games: others.length,
    // A tie counts half, so a game exactly at the middle of the field stands at 50 %.
    better_than: ((2 * below + ties) * 50) / others.length,
    average: others.reduce((s, a) => s + a, 0) / others.length,
  };
}

/** The player's accuracy in every other analysed game of this time control. */
export function sameSpeedAccuracies(rows: RawGame[], usernames: string[], speed: string | null, exceptId: string): number[] {
  const out: number[] = [];
  for (const r of rows) {
    if (r.id === exceptId || r.deleted || (r.speed_category ?? null) !== speed) continue;
    const side = getUserColor(r, usernames);
    const summary = parseSummary(r.summary_json);
    if (!side || summary?.analysis_status !== "completed") continue;
    const acc = Number((summary[side] as { accuracy?: number } | undefined)?.accuracy ?? 0);
    if (acc > 0) out.push(acc);
  }
  return out;
}

const SHINE_RANK: Record<string, number> = { Brilliant: 2, Great: 1 };

/**
 * The player's best moment (a brilliant move before a great one, then the
 * largest gain) and the most expensive one (the error that cost the most
 * winning chance). Either is null when the game has none.
 */
export function reportMoments(review: GameReview): { best: KeyMoment | null; worst: KeyMoment | null } {
  const own = review.key_moments.filter((k) => k.by_user);
  const gain = (k: KeyMoment) => k.wp_after - k.wp_before;
  const rank = (k: KeyMoment) => SHINE_RANK[k.classification] ?? 0;
  const better = (k: KeyMoment, b: KeyMoment) => rank(k) > rank(b) || (rank(k) === rank(b) && gain(k) > gain(b));
  const best = own.filter((k) => rank(k) > 0 || gain(k) > 0).reduce<KeyMoment | null>((b, k) => (!b || better(k, b) ? k : b), null);
  const worst = own.filter((k) => ERROR_CLASSES.has(k.classification) && gain(k) < 0).reduce<KeyMoment | null>((w, k) => (!w || gain(k) < gain(w) ? k : w), null);
  return { best, worst };
}

/** Errors of the player that can become exercises (mistakes, blunders, missed wins). */
export function ownErrors(review: GameReview): number {
  return (review.move_counts.Mistake ?? 0) + (review.move_counts.Blunder ?? 0) + (review.move_counts.Miss ?? 0);
}

/** Where the player stood, in one word for a sentence. */
const standWord = (wp: number): string => (wp >= 0.65 ? t("vorn") : wp <= 0.35 ? t("hinten") : t("etwa gleichauf"));

/**
 * The game in up to three short sentences for the top of the report: how it
 * went (around the turning point), the move that cost the most with what
 * would have been better, and the strongest own moment.
 */
export function gameSummary(review: GameReview, moves: MoveData[], isWhite: boolean): string[] {
  const out: string[] = [];
  const tp = review.turning_point;
  if (tp && standWord(tp.wp_before) !== standWord(tp.wp_after)) {
    const parts = { move: tp.move_label, before: standWord(tp.wp_before), after: standWord(tp.wp_after) };
    out.push(tp.by_user ? t("Bis zu deinem Zug {move} lagst du {before}, danach {after}.", parts) : t("Bis zum Zug {move} deines Gegners lagst du {before}, danach {after}.", parts));
  } else {
    const curve = winCurve(moves, isWhite);
    if (curve.length > 1) out.push(t("Eine große Wende gab es nicht, du lagst meist {where}.", { where: standWord(curve.reduce((s, p) => s + p.wp, 0) / curve.length) }));
  }
  const { best, worst } = reportMoments(review);
  if (worst && worst.wp_before - worst.wp_after >= 0.1 && (worst.best_move_san || worst.ply_index !== tp?.ply_index)) {
    out.push(
      worst.best_move_san
        ? t("Am meisten kostete {move}: Hier hättest du {best} spielen können.", { move: worst.move_label, best: worst.best_move_san })
        : t("Am meisten kostete {move}.", { move: worst.move_label }),
    );
  }
  if (best && (SHINE_RANK[best.classification] || best.wp_after - best.wp_before >= 0.2)) {
    out.push(t("Dein stärkster Moment war {move}.", { move: best.move_label }));
  }
  return out;
}

export type TrainingPath =
  /** The game's own errors as exercises. */
  | { kind: "game"; count: number }
  /** The pattern behind most of the game's serious errors, drilled across all games. */
  | { kind: "motif"; motif: ErrorMotif; count: number }
  | { kind: "endgame"; errors: number }
  | { kind: "opening"; errors: number };

/**
 * Where to practise after this game, most specific first: its own errors,
 * the tactic pattern that cost most often, then the phase that went wrong.
 * Plain positional errors name no pattern, as in "Häufigste Fehler".
 */
export function trainingPaths(review: GameReview, moves: MoveData[], isWhite: boolean): TrainingPath[] {
  const out: TrainingPath[] = [];
  const count = ownErrors(review);
  if (count) out.push({ kind: "game", count });
  const side = isWhite ? "w" : "b";
  const tally = new Map<ErrorMotif, number>();
  moves.forEach((m, i) => {
    if (!SERIOUS_ERROR_CLASSES.has(m.classification) || m.fen_before.split(" ")[1] !== side) return;
    const motif = classifyErrorMotif(m, moves[i + 1], "middlegame");
    if (motif !== "positional" && motif !== "endgame") tally.set(motif, (tally.get(motif) ?? 0) + 1);
  });
  const top = [...tally].sort((a, b) => b[1] - a[1])[0];
  if (top) out.push({ kind: "motif", motif: top[0], count: top[1] });
  const errorsIn = (phase: string) => review.phases.find((p) => p.phase === phase)?.errors ?? 0;
  if (errorsIn("endgame")) out.push({ kind: "endgame", errors: errorsIn("endgame") });
  if (errorsIn("opening")) out.push({ kind: "opening", errors: errorsIn("opening") });
  return out;
}
