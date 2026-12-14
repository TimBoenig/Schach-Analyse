// Drills for the three weaknesses that have no exercise area of their own:
// middlegame, time management and consistency. All three use puzzles from the
// player's own games, so every answer is the engine's move (plus the moves the
// analysis accepts as equal) and nothing new has to be checked.
import type { Exercise, PuzzleExercise } from "./exercises";
import { interleave } from "./plan";
import { pickSession, SESSION_SIZE } from "./overview";
import type { ProgressMap } from "./progress";
import { t } from "../../i18n";

export type FocusSkill = "middlegame" | "time" | "consistency";

// Seconds per puzzle in the clock drill: blitz thinking time for one decision.
export const CLOCK_SECONDS = 30;
// Puzzles in a row the consistency series asks for.
export const SERIES_SIZE = 10;
// Fewer positions than this make no drill worth offering.
export const MIN_FOCUS = 3;

export const FOCUS: Record<FocusSkill, { title: string; text: string; note: string }> = {
  middlegame: {
    title: t("Mittelspiel-Entscheidungen"),
    text: t("Stellungen aus deinen Mittelspielen, in denen du falsch abgebogen bist."),
    note: t("Vor dem Zug: Was droht der Gegner? Welche Figur steht schlecht? Welche Züge kommen in Frage?"),
  },
  time: {
    title: t("Zeitdruck-Aufgaben"),
    text: t("Deine eigenen Fehlerstellungen mit Uhr, die aus Zeitnot zuerst."),
    note: t("Du hast {CLOCK_SECONDS} Sekunden. Läuft die Uhr ab, zählt die Aufgabe als verpasst.", { CLOCK_SECONDS }),
  },
  consistency: {
    title: t("Konstanz-Serie"),
    text: t("{SERIES_SIZE} gemischte Stellungen aus deinen Partien. Ein Fehler beendet die Serie.", { SERIES_SIZE }),
    note: t("Jeder Zug zählt: lieber einmal mehr prüfen als schnell ziehen."),
  },
};

export const FOCUS_SKILLS = Object.keys(FOCUS) as FocusSkill[];

/** Puzzles from the player's own games (Lichess puzzles have no game and an intro move). */
const ownPuzzles = (pool: Exercise[]) => pool.filter((e): e is PuzzleExercise => e.kind === "puzzle" && Boolean(e.game_id) && !e.intro);

/** The positions a drill may use, in the order it prefers them. */
export function focusPool(skill: FocusSkill, pool: Exercise[]): PuzzleExercise[] {
  const own = ownPuzzles(pool);
  if (skill === "middlegame") return own.filter((e) => e.phase === "middlegame");
  // Positions where the clock already was the problem come first.
  if (skill === "time") return [...own.filter((e) => e.time_trouble), ...own.filter((e) => !e.time_trouble)];
  return own;
}

export interface FocusDrill {
  skill: FocusSkill;
  title: string;
  note: string;
  ids: string[];
  /** Seconds per puzzle, for the clock drill. */
  clock?: number;
  /** The first miss ends the session. */
  series?: boolean;
}

/** The next set of a drill, due and new positions first; null when there is too little to drill. */
export function focusDrill(skill: FocusSkill, pool: Exercise[], progress: ProgressMap, today: string): FocusDrill | null {
  const items = focusPool(skill, pool);
  let ids: string[];
  if (skill === "consistency") {
    // Mixed areas, as in a game, where nobody announces what kind of position comes next.
    const byCat = new Map<string, PuzzleExercise[]>();
    for (const e of items) byCat.set(e.category, [...(byCat.get(e.category) ?? []), e]);
    ids = interleave([...byCat.values()].map((g) => pickSession(g, progress, today, SERIES_SIZE))).slice(0, SERIES_SIZE);
  } else ids = pickSession(items, progress, today, SESSION_SIZE);
  if (ids.length < MIN_FOCUS) return null;
  const { title, note } = FOCUS[skill];
  return { skill, title, note, ids, ...(skill === "time" ? { clock: CLOCK_SECONDS } : {}), ...(skill === "consistency" ? { series: true } : {}) };
}
