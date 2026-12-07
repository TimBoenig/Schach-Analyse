// What Lucena asks at the start and what the site does with the answers: the
// name she uses, up to three goals and the daily training time. Pure rules, no
// DOM and no storage, so every consequence (training focus, order of the
// tour, one line per goal on the start page) is testable.
import { t } from "../i18n";
import type { TrainingPrefs } from "./training/plan";
import type { Category } from "./training/exercises";

export type GoalKey = "blunders" | "tactics" | "openings" | "endgames" | "rating" | "friends" | "understand";

/** The page a goal leads to; the UI turns it into a route. */
export type GoalPage = "training" | "openings" | "development" | "players" | "games";

/** The stop of Lucena's tour that explains the part of the site a goal lives in. */
export type TourId = "games" | "stats" | "training" | "players";

export interface Goal {
  key: GoalKey;
  label: string;
  sub: string;
  /** The training category this goal puts first; "auto" leaves the choice to the profile. */
  focus: Category | "auto";
  stop: TourId;
  page: GoalPage;
  /** What the site does for this goal, in one sentence (Lucena says it in the tour and on the start page). */
  why: string;
  /** Label of the button that leads to the page. */
  action: string;
}

export const GOALS: Goal[] = [
  {
    key: "blunders",
    label: t("Weniger Patzer"),
    sub: t("Keine Figuren mehr einstellen"),
    focus: "blunder",
    stop: "training",
    page: "training",
    why: t("Ich baue Aufgaben aus deinen eigenen Patzern und frage sie nach einer Pause wieder ab."),
    action: t("Patzer üben"),
  },
  {
    key: "tactics",
    label: t("Taktik schärfen"),
    sub: t("Gegnerfehler konsequent bestrafen"),
    focus: "chance",
    stop: "training",
    page: "training",
    why: t("Du bekommst Stellungen, in denen dein Gegner gepatzt hat und du es nicht bestraft hast."),
    action: t("Taktik üben"),
  },
  {
    key: "openings",
    label: t("Bessere Eröffnungen"),
    sub: t("Sicher aus der Eröffnung kommen"),
    focus: "opening",
    stop: "stats",
    page: "openings",
    why: t("Die Eröffnungsseite zeigt, welche deiner Eröffnungen Punkte kosten, und das Training übt genau diese Stellen."),
    action: t("Eröffnungen ansehen"),
  },
  {
    key: "endgames",
    label: t("Endspiele gewinnen"),
    sub: t("Gewonnene Stellungen auch verwerten"),
    focus: "endgame",
    stop: "training",
    page: "training",
    why: t("Aus deinen Partien kommen Endspielaufgaben, dazu die wichtigsten Grundendspiele zum Nachspielen."),
    action: t("Endspiele üben"),
  },
  {
    key: "rating",
    label: t("Wertung steigern"),
    sub: t("Jede Woche ein Stück weiter"),
    focus: "auto",
    stop: "stats",
    page: "development",
    why: t("Die Entwicklung zeigt, was sich in den letzten Wochen verändert hat, und das Training setzt bei deiner größten Schwäche an."),
    action: t("Entwicklung ansehen"),
  },
  {
    key: "friends",
    label: t("Mich mit Freunden messen"),
    sub: t("Eine eigene kleine Liga"),
    focus: "auto",
    stop: "players",
    page: "players",
    why: t("Füge Freunde hinzu, dann vergleiche ich euch nach Zugqualität und Ergebnissen, auch bei verschiedenen Bedenkzeiten."),
    action: t("Freunde hinzufügen"),
  },
  {
    key: "understand",
    label: t("Meine Partien verstehen"),
    sub: t("Wissen, warum ich verliere"),
    focus: "auto",
    stop: "games",
    page: "games",
    why: t("Jede Partie bekommt einen Bericht mit Wendepunkt und dem besseren Zug, damit du siehst, wo es gekippt ist."),
    action: t("Partien öffnen"),
  },
];

export const MAX_GOALS = 3;
export const NAME_MAX = 24;
/** Daily training times offered at the start (a subset of the training page's own choices). */
export const START_MINUTES = [10, 20, 30];

export interface CoachProfile {
  /** What Lucena calls the player; empty until asked. */
  name: string;
  goals: GoalKey[];
  /** Daily training time in minutes; null = not asked yet. */
  minutes: number | null;
}

export const EMPTY_COACH_PROFILE: CoachProfile = { name: "", goals: [], minutes: null };

export const goalOf = (key: GoalKey): Goal => GOALS.find((g) => g.key === key)!;

const isGoalKey = (v: unknown): v is GoalKey => GOALS.some((g) => g.key === v);

/** A name as typed: trimmed, single spaces, no longer than the greeting can carry. */
export function cleanName(raw: string): string {
  return raw.replace(/\s+/g, " ").trim().slice(0, NAME_MAX).trim();
}

/** Reads whatever the settings hold; anything unusable counts as not asked. */
export function sanitizeCoachProfile(raw: unknown): CoachProfile {
  if (!raw || typeof raw !== "object") return { ...EMPTY_COACH_PROFILE };
  const r = raw as Record<string, unknown>;
  const goals = Array.isArray(r.goals) ? [...new Set(r.goals.filter(isGoalKey))].slice(0, MAX_GOALS) : [];
  const minutes = typeof r.minutes === "number" && Number.isFinite(r.minutes) && r.minutes > 0 ? Math.round(r.minutes) : null;
  return { name: typeof r.name === "string" ? cleanName(r.name) : "", goals, minutes };
}

/** Taps a goal on or off. A fourth goal is refused: three is where "my goals" stop being a priority list. */
export function toggleGoal(goals: GoalKey[], key: GoalKey): GoalKey[] {
  if (goals.includes(key)) return goals.filter((g) => g !== key);
  return goals.length >= MAX_GOALS ? goals : [...goals, key];
}

/** Whether the player told Lucena anything at all. */
export function isAnswered(p: CoachProfile): boolean {
  return Boolean(p.name || p.goals.length || p.minutes);
}

/**
 * The training settings the answers imply. The first goal that names a
 * category sets the focus; without one the player's earlier choice stays,
 * and the time is only taken when it was answered.
 */
export function trainingPrefsFor(p: CoachProfile, current: TrainingPrefs): TrainingPrefs {
  const focus = p.goals.map((g) => goalOf(g).focus).find((f) => f !== "auto") ?? current.focus;
  return { minutes: p.minutes ?? current.minutes, focus };
}

/** Puts the tour stops that belong to the goals first, in the order of the goals; the rest keep their order. */
export function orderStops<T extends string>(ids: T[], goals: GoalKey[]): T[] {
  const wanted: string[] = [];
  for (const g of goals) {
    const stop = goalOf(g).stop;
    if (!wanted.includes(stop)) wanted.push(stop);
  }
  const rank = (id: string) => {
    const i = wanted.indexOf(id);
    return i < 0 ? wanted.length : i;
  };
  return ids.map((id, i) => ({ id, i })).sort((a, b) => rank(a.id) - rank(b.id) || a.i - b.i).map((x) => x.id);
}

/** The goals a tour stop is about. */
export const goalsForStop = (stop: string, goals: GoalKey[]): Goal[] => goals.map(goalOf).filter((g) => g.stop === stop);

/** "Anna, für „Weniger Patzer“: …": what the stop means for the player's own goal; null when no goal lives there. */
export function stopLine(stop: string, p: CoachProfile): { title: string; text: string } | null {
  const g = goalsForStop(stop, p.goals)[0];
  if (!g) return null;
  return {
    title: p.name ? t("Für dein Ziel, {name}", { name: p.name }) : t("Für dein Ziel"),
    text: t("„{goal}“: {why}", { goal: g.label, why: g.why }),
  };
}

/** The form of the training time as a sentence for the plan: "20 Minuten am Tag". */
export const minutesText = (m: number): string => t("{m} Minuten am Tag", { m });

export interface KpiLike {
  key: string;
  value: number | null;
  delta: number | null;
}

const one = (v: number, dec: string) => v.toFixed(1).replace(".", dec);

/**
 * Where the player stands on a goal, from the numbers the start page already
 * holds. Only goals with a number of their own say anything; with no value
 * (too few analysed games) nothing is said instead of a guess.
 */
export function goalStatus(goal: GoalKey, kpis: KpiLike[], dec = ","): string | null {
  const k = (key: string) => kpis.find((x) => x.key === key && x.value !== null);
  if (goal === "blunders") {
    const b = k("blunders");
    if (!b) return null;
    const d = b.delta ?? 0;
    const trend = Math.abs(d) < 0.2 ? "" : d < 0 ? t(", weniger als davor") : t(", mehr als davor");
    return t("{v} Patzer pro Partie{trend}", { v: one(b.value!, dec), trend });
  }
  if (goal === "tactics") {
    const p = k("punish");
    return p ? t("Du bestrafst {v} % der Gegnerfehler", { v: Math.round(p.value!) }) : null;
  }
  if (goal === "rating") {
    const r = k("rating");
    if (!r) return null;
    const d = Math.round(r.delta ?? 0);
    return d === 0 ? t("Wertung {v}", { v: Math.round(r.value!) }) : t("Wertung {v}, {d} gegenüber davor", { v: Math.round(r.value!), d: d > 0 ? `+${d}` : String(d) });
  }
  return null;
}
