// What the player told Lucena (name, goals, daily time), kept in the synced
// settings so the answers follow the account, and the training settings they
// imply. The rules live in domain/coachProfile.ts.
import { useEffect, useState } from "preact/hooks";

import { type CoachProfile, EMPTY_COACH_PROFILE, sanitizeCoachProfile, trainingPrefsFor } from "../../domain/coachProfile";
import { DEFAULT_PREFS, type TrainingPrefs } from "../../domain/training/plan";
import { getSetting, setSetting } from "../../storage/db";

export const COACH_KEY = "coach.profile";
const PREFS_KEY = "training.prefs";

type Listener = (p: CoachProfile) => void;
const listeners = new Set<Listener>();
let cached: CoachProfile | null = null;

export async function loadCoachProfile(): Promise<CoachProfile> {
  try {
    cached = sanitizeCoachProfile(await getSetting<unknown>(COACH_KEY, null));
  } catch {
    // No database (private mode): Lucena simply asks again next time.
    cached = cached ?? { ...EMPTY_COACH_PROFILE };
  }
  return cached;
}

/** Saves the answers and passes what they mean for the training on (focus and daily time). */
export async function saveCoachProfile(p: CoachProfile): Promise<void> {
  const clean = sanitizeCoachProfile(p);
  cached = clean;
  listeners.forEach((l) => l(clean));
  try {
    await setSetting(COACH_KEY, clean);
    const current: TrainingPrefs = { ...DEFAULT_PREFS, ...(await getSetting<Partial<TrainingPrefs>>(PREFS_KEY, {})) };
    const next = trainingPrefsFor(clean, current);
    if (next.minutes !== current.minutes || next.focus !== current.focus) await setSetting(PREFS_KEY, next);
  } catch {
    // The answers still count for this visit.
  }
}

/** The saved answers, live: every change from the questions shows up at once. */
export function useCoachProfile(): CoachProfile {
  const [p, setP] = useState<CoachProfile>(cached ?? EMPTY_COACH_PROFILE);
  useEffect(() => {
    let alive = true;
    listeners.add(setP);
    void loadCoachProfile().then((v) => alive && setP(v));
    return () => {
      alive = false;
      listeners.delete(setP);
    };
  }, []);
  return p;
}
