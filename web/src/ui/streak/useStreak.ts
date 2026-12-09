// Loads everything the activity streak is computed from and keeps it fresh
// when games, training results or settings change.
import { useEffect, useState } from "preact/hooks";

import { getUserColor } from "../../domain/metrics";
import { dailyActivity } from "../../domain/profile";
import { activityDays, addReviewDay, computeStreak, DEFAULT_WEEK_GOAL, type StreakState } from "../../domain/streak";
import { localDay } from "../../domain/training";
import type { StoredGame } from "../../domain/types";
import { listStatGames } from "../../app/statGames";
import { getSetting, onDataChanged, setSetting } from "../../storage/db";

// Synced settings, so the streak is the same on phone and PC.
export const REVIEWS_KEY = "streak.reviews";
export const WEEK_GOAL_KEY = "streak.weekGoal";

export async function loadStreak(today = localDay()): Promise<StreakState> {
  const [log, reviews, goal, names, games] = await Promise.all([
    getSetting<Record<string, { done?: number }>>("training.log", {}),
    getSetting<string[]>(REVIEWS_KEY, []),
    getSetting<number>(WEEK_GOAL_KEY, DEFAULT_WEEK_GOAL),
    getSetting<string[]>("usernames", []),
    listStatGames(),
  ]);
  const days = activityDays({ training: log, games: dailyActivity(games, names).map((d) => d.day), reviews });
  return computeStreak(days, today, goal);
}

export function useStreak(): StreakState | null {
  const [state, setState] = useState<StreakState | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => void loadStreak().then((s) => alive && setState(s)).catch(() => undefined);
    load();
    const off = onDataChanged(load);
    // A page left open over midnight starts the new day without a reload.
    const timer = window.setInterval(load, 10 * 60 * 1000);
    return () => {
      alive = false;
      off();
      window.clearInterval(timer);
    };
  }, []);
  return state;
}

/** Counts today for the streak once an own, analysed game report is opened. */
export async function recordReview(game: StoredGame, names: string[]): Promise<void> {
  if (!getUserColor(game, names) || game.summary_json?.analysis_status !== "completed") return;
  const today = localDay();
  const stored = await getSetting<string[]>(REVIEWS_KEY, []);
  const next = addReviewDay(stored, today);
  if (next !== stored) await setSetting(REVIEWS_KEY, next);
}

export function setWeekGoal(goal: number): Promise<void> {
  return setSetting(WEEK_GOAL_KEY, goal);
}
