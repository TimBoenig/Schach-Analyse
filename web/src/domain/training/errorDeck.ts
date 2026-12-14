// Fehlerkartei: every position from the player's own games where they went wrong
// is a card in a spaced-repetition deck. It uses the same Leitner progress as all
// exercises (progress.ts), so a card sits once it reached MASTERED_BOX, that is
// solved on three separate days in a row of growing gaps.
import type { Exercise, PuzzleExercise } from "./exercises";
import { addDays, isDue, isMastered, type ProgressMap } from "./progress";

/** A position from the player's own game (Lichess puzzles carry an intro move and are not theirs). */
export const isOwnError = (e: Exercise): e is PuzzleExercise => e.kind === "puzzle" && Boolean(e.game_id) && !e.intro;

export interface ErrorDeck {
  total: number;
  /** Never asked yet. */
  fresh: number;
  /** Asked, not yet sitting. */
  learning: number;
  /** Due today (sitting ones included once their long gap runs out). */
  due: number;
  mastered: number;
  /** Cards coming due on each of the next 7 days, today first (today counts everything overdue). */
  forecast: { date: string; n: number }[];
}

export function errorDeck(pool: Exercise[], progress: ProgressMap, today: string): ErrorDeck {
  const own = pool.filter(isOwnError);
  const seen = own.filter((e) => (progress[e.id]?.attempts ?? 0) > 0);
  const mastered = seen.filter((e) => isMastered(progress[e.id])).length;
  const forecast = Array.from({ length: 7 }, (_, i) => ({ date: addDays(today, i), n: 0 }));
  for (const e of seen) {
    const due = progress[e.id].due;
    const slot = due <= today ? 0 : forecast.findIndex((f) => f.date === due);
    if (slot >= 0) forecast[slot].n += 1;
  }
  return {
    total: own.length,
    fresh: own.length - seen.length,
    learning: seen.length - mastered,
    due: seen.filter((e) => isDue(progress[e.id], today)).length,
    mastered,
    forecast,
  };
}

/** Newest game first, the costlier error first within a game. */
const day = (e: PuzzleExercise) => (e.date || "").replace(/\./g, "-");
const newestFirst = (a: PuzzleExercise, b: PuzzleExercise) => day(b).localeCompare(day(a)) || b.wp_loss - a.wp_loss;

/**
 * A free round of the deck: due cards first (oldest due date first, they are about
 * to be forgotten), then cards never asked, newest game first.
 */
export function errorSession(pool: Exercise[], progress: ProgressMap, today: string, size: number): string[] {
  const own = pool.filter(isOwnError);
  const due = own.filter((e) => isDue(progress[e.id], today)).sort((a, b) => progress[a.id].due.localeCompare(progress[b.id].due));
  const fresh = own.filter((e) => !progress[e.id]?.attempts).sort(newestFirst);
  return [...due, ...fresh].slice(0, size).map((e) => e.id);
}

// New errors from games of the last two weeks enter the daily session on their own,
// whatever area the plan focuses on: what goes wrong now matters most.
export const NEW_ERROR_DAYS = 14;
export const NEW_ERRORS_PER_DAY = 2;

/** Own errors from recent games never asked yet, newest game first. */
export function newErrors(pool: Exercise[], progress: ProgressMap, today: string, n = NEW_ERRORS_PER_DAY): PuzzleExercise[] {
  const since = addDays(today, -NEW_ERROR_DAYS);
  return pool
    .filter(isOwnError)
    .filter((e) => !progress[e.id]?.attempts && day(e) >= since)
    .sort(newestFirst)
    .slice(0, n);
}

export type DeckGroup = "due" | "fresh" | "learning" | "mastered";
export const DECK_GROUPS: DeckGroup[] = ["due", "fresh", "learning", "mastered"];

/**
 * Every card of the deck by where it stands, each group in the order worth
 * practising: due ones oldest due date first, new ones newest game first,
 * learning ones by their next date, sitting ones last practised first.
 */
export function deckGroups(pool: Exercise[], progress: ProgressMap, today: string): Record<DeckGroup, PuzzleExercise[]> {
  const out: Record<DeckGroup, PuzzleExercise[]> = { due: [], fresh: [], learning: [], mastered: [] };
  for (const e of pool.filter(isOwnError)) {
    const p = progress[e.id];
    out[!p?.attempts ? "fresh" : isMastered(p) ? "mastered" : isDue(p, today) ? "due" : "learning"].push(e);
  }
  const by = (k: "due" | "last", dir = 1) => (a: PuzzleExercise, b: PuzzleExercise) => dir * progress[a.id][k].localeCompare(progress[b.id][k]);
  out.due.sort(by("due"));
  out.fresh.sort(newestFirst);
  out.learning.sort(by("due"));
  out.mastered.sort(by("last", -1));
  return out;
}
