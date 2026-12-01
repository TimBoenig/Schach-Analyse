// The activity streak: days in a row on which the player did something for
// their chess here (an exercise, a played game, a game report looked at).
// Everything is derived from data that already syncs (training log, games,
// a short list of report days), so the streak is the same on every device
// and needs no table of its own.
//
// The rules are forgiving on purpose. A streak that dies on the first busy
// day stops motivating; one that never dies means nothing. So every 7 active
// days earn a "Schutztag" (at most MAX_FREEZES held), and a missed day uses
// one up instead of ending the streak. Today never breaks a streak: it is
// still open until midnight.
import { addDays, localDay } from "./training/progress";

/** Active days needed to earn one protected day. */
export const FREEZE_EVERY = 7;
/** Protected days held at once; more would make the streak meaningless. */
export const MAX_FREEZES = 2;
/** Streak lengths that are celebrated (and shown as badges). */
export const MILESTONES = [3, 7, 14, 30, 50, 100, 150, 200, 365, 500, 1000];
/** Active days per week the player aims for, unless they picked another goal. */
export const DEFAULT_WEEK_GOAL = 4;
export const WEEK_GOAL_CHOICES = [2, 3, 4, 5, 6, 7];

export type ActivityKind = "training" | "game" | "review";

/** What the player did on one day. */
export type ActivityDays = Map<string, Set<ActivityKind>>;

export type DayState = "active" | "frozen" | "missed" | "open" | "idle";

export interface StreakDay {
  day: string;
  state: DayState;
  kinds: ActivityKind[];
}

export interface StreakState {
  /** Days in the running streak (protected days do not add to it). */
  current: number;
  /** Longest streak ever. */
  best: number;
  /** Something counted today already. */
  today: boolean;
  /** The streak is alive but today is still open: it ends tonight without activity (or uses a protected day). */
  atRisk: boolean;
  /** Protected days held now. */
  freezes: number;
  /** Active days until the next protected day is earned (null while at the maximum). */
  nextFreezeIn: number | null;
  /** Protected days used inside the running streak. */
  frozenDays: string[];
  /** Highest milestone reached in any streak (0 = none yet). */
  reached: number;
  /** Next milestone of the running streak. */
  next: number | null;
  /** The last 14 days, oldest first, today last. */
  recent: StreakDay[];
  week: WeekProgress;
  /** Days with any activity, ever. */
  activeDays: number;
}

export interface WeekProgress {
  /** Monday of this week. */
  start: string;
  active: number;
  goal: number;
  met: boolean;
  /** Weeks in a row with the goal met (this week counts once it is met). */
  streak: number;
  /** Monday..Sunday of this week. */
  days: StreakDay[];
}

export interface ActivityInput {
  /** Training log: day → exercises done. */
  training?: Record<string, { done?: number }>;
  /** Local days on which an own game was played. */
  games?: Iterable<string>;
  /** Local days on which a game report was opened. */
  reviews?: Iterable<string>;
}

/** Collects every source into one map of active days. */
export function activityDays(input: ActivityInput): ActivityDays {
  const out: ActivityDays = new Map();
  const add = (day: string, kind: ActivityKind) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return;
    const set = out.get(day);
    if (set) set.add(kind);
    else out.set(day, new Set([kind]));
  };
  for (const [day, log] of Object.entries(input.training ?? {})) if ((log?.done ?? 0) > 0) add(day, "training");
  for (const day of input.games ?? []) add(day, "game");
  for (const day of input.reviews ?? []) add(day, "review");
  return out;
}

/** Monday of the week that holds `day`. */
export function weekStart(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return localDay(date);
}

function dayOf(days: ActivityDays, day: string, state: DayState): StreakDay {
  return { day, state, kinds: [...(days.get(day) ?? [])] };
}

/**
 * The streak as of `today` (local "YYYY-MM-DD"). Days in the future (a game
 * from a device in another time zone) are ignored.
 */
export function computeStreak(days: ActivityDays, today: string = localDay(), weekGoal = DEFAULT_WEEK_GOAL): StreakState {
  const sorted = [...days.keys()].filter((d) => d <= today).sort();
  const states = new Map<string, DayState>();
  let run = 0;
  let best = 0;
  let freezes = 0;
  let sinceEarn = 0;
  let frozen: string[] = [];
  let reached = 0;
  if (sorted.length) {
    for (let day = sorted[0]; day <= today; day = addDays(day, 1)) {
      if (days.has(day)) {
        run += 1;
        sinceEarn += 1;
        if (sinceEarn >= FREEZE_EVERY) {
          sinceEarn = 0;
          if (freezes < MAX_FREEZES) freezes += 1;
        }
        best = Math.max(best, run);
        reached = Math.max(reached, ...MILESTONES.filter((m) => m <= run));
        states.set(day, "active");
      } else if (day === today) {
        states.set(day, "open");
      } else if (run > 0 && freezes > 0) {
        freezes -= 1;
        frozen.push(day);
        states.set(day, "frozen");
      } else {
        // The streak ends; protected days belonged to it and go with it.
        if (run > 0) states.set(day, "missed");
        run = 0;
        sinceEarn = 0;
        freezes = 0;
        frozen = [];
      }
    }
  }
  const doneToday = days.has(today);
  const recent: StreakDay[] = [];
  for (let i = 13; i >= 0; i--) {
    const day = addDays(today, -i);
    recent.push(dayOf(days, day, states.get(day) ?? (day === today ? "open" : "idle")));
  }
  return {
    current: run,
    best,
    today: doneToday,
    atRisk: run > 0 && !doneToday,
    freezes,
    nextFreezeIn: freezes >= MAX_FREEZES ? null : FREEZE_EVERY - sinceEarn,
    frozenDays: frozen,
    reached,
    next: MILESTONES.find((m) => m > run) ?? null,
    recent,
    week: weekProgress(days, today, weekGoal, states),
    activeDays: sorted.length,
  };
}

function weekProgress(days: ActivityDays, today: string, goal: number, states: Map<string, DayState>): WeekProgress {
  const start = weekStart(today);
  const week: StreakDay[] = [];
  for (let i = 0; i < 7; i++) {
    const day = addDays(start, i);
    const state: DayState = days.has(day) ? "active" : day === today ? "open" : day > today ? "idle" : (states.get(day) ?? "idle");
    week.push(dayOf(days, day, state));
  }
  const activeIn = (from: string) => {
    let n = 0;
    for (let i = 0; i < 7; i++) if (days.has(addDays(from, i))) n += 1;
    return n;
  };
  const active = activeIn(start);
  const met = active >= goal;
  // Weeks in a row: this week once met, then every full week before it.
  let streak = met ? 1 : 0;
  const first = [...days.keys()].sort()[0];
  for (let w = addDays(start, -7); first && w >= weekStart(first); w = addDays(w, -7)) {
    if (activeIn(w) >= goal) streak += 1;
    else break;
  }
  return { start, active, goal, met, streak, days: week };
}

/** Milestone a streak of `n` days has just reached, if `n` is one. */
export function milestoneAt(n: number): number | null {
  return MILESTONES.includes(n) ? n : null;
}

/** Report days are kept for about this long; enough for every streak badge up to a year. */
export const REVIEW_KEEP_DAYS = 400;

/** Adds today to the stored report days and drops the oldest ones. */
export function addReviewDay(stored: string[], today: string = localDay()): string[] {
  if (stored.includes(today)) return stored;
  const cut = addDays(today, -REVIEW_KEEP_DAYS);
  return [...stored.filter((d) => d >= cut), today].sort();
}
