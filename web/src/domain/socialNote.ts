// When the "follow EndGameKing" note may show. It should feel like an
// occasional hello, never like nagging: not before someone has come back on
// a few different days, then at most every PAUSE_DAYS, at most MAX_SHOWS
// times in all, and never again after "don't show again" or a click on a link.

export const MIN_VISIT_DAYS = 3;
export const PAUSE_DAYS = 21;
export const MAX_SHOWS = 3;

export interface SocialNoteState {
  /** Distinct local days with a visit (only the last few are kept). */
  days: string[];
  shows: number;
  /** Epoch ms of the last time the note showed. */
  lastShown: number;
  /** "Nicht mehr zeigen" or a click on a profile: never again. */
  done: boolean;
}

export const EMPTY_SOCIAL_STATE: SocialNoteState = { days: [], shows: 0, lastShown: 0, done: false };

/** Reads a stored state defensively: storage is user-editable and may hold anything. */
export function parseSocialState(raw: unknown): SocialNoteState {
  if (!raw || typeof raw !== "object") return { ...EMPTY_SOCIAL_STATE };
  const r = raw as Partial<SocialNoteState>;
  return {
    days: Array.isArray(r.days) ? r.days.filter((d): d is string => typeof d === "string").slice(-MIN_VISIT_DAYS * 2) : [],
    shows: Number.isFinite(r.shows) ? Number(r.shows) : 0,
    lastShown: Number.isFinite(r.lastShown) ? Number(r.lastShown) : 0,
    done: r.done === true,
  };
}

/** Counts today as a visit day. */
export function recordVisit(s: SocialNoteState, today: string): SocialNoteState {
  if (s.days.includes(today)) return s;
  return { ...s, days: [...s.days, today].slice(-MIN_VISIT_DAYS * 2) };
}

/** Whether the note may show now (the caller still checks that nothing else is on screen). */
export function mayShowSocial(s: SocialNoteState, now: number, links: number): boolean {
  if (!links || s.done || s.shows >= MAX_SHOWS) return false;
  if (s.days.length < MIN_VISIT_DAYS) return false;
  return now - s.lastShown >= PAUSE_DAYS * 86400000;
}

export function markShown(s: SocialNoteState, now: number): SocialNoteState {
  return { ...s, shows: s.shows + 1, lastShown: now };
}

export function markDone(s: SocialNoteState): SocialNoteState {
  return { ...s, done: true };
}
