// The weekly video plan: a few posting days per week, each with an idea picked
// from the pool (own games, friends' games, traps, famous games) in a rotation
// that keeps the feed varied, and the state of each slot (idea → built →
// exported → posted). Kept in this browser like the studio projects.
import type { IdeaFormat, VideoIdea } from "./videoIdeas";

export const PLAN_KEY = "schach.studio.plan";
export const PER_WEEK = [3, 5, 7] as const;
export type PerWeek = (typeof PER_WEEK)[number];

export interface PlanSlot {
  /** Days after the first day of the plan (0 = its first day). */
  day: number;
  ideaId: string;
  format: IdeaFormat;
  projectId?: string;
  exported?: boolean;
  posted?: boolean;
}

export interface PlanState {
  perWeek: PerWeek;
  /** First day of the planned seven days, YYYY-MM-DD (local time). A plan runs for seven days from the day it was made, so it never starts with days that are over. */
  week: string;
  slots: PlanSlot[];
  /** Ideas already turned into a video in an earlier week (never offered again). */
  used: string[];
  /** Ideas swapped out with "other idea" (offered again only when nothing else is left). */
  skipped: string[];
}

/** A date as YYYY-MM-DD in local time. */
export function dayKey(now: Date): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

/** The local date of a YYYY-MM-DD key plus some days. */
export function dayOf(key: string, plus = 0): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y || 1970, (m || 1) - 1, (d || 1) + plus);
}

/** Whole days from the plan's first day to `now` (0 on the first day). */
export function planDay(state: Pick<PlanState, "week">, now: Date): number {
  return Math.round((dayOf(dayKey(now)).getTime() - dayOf(state.week).getTime()) / 86_400_000);
}

/** Posting days for a number of videos in seven days, spread evenly from the first day. */
export function planDays(perWeek: number): number[] {
  return Array.from({ length: perWeek }, (_, i) => Math.round((i * 7) / perWeek));
}

/**
 * What each slot of the week is about, in order. Own games are the most personal content and come first;
 * traps are the safest reach; a puzzle every week gets comments; famous games and friends add variety.
 */
const ROTATION: { source: VideoIdea["source"] | "any"; kind?: VideoIdea["kind"]; format: IdeaFormat }[] = [
  { source: "mine", format: "edit" },
  { source: "library", kind: "trap", format: "edit" },
  { source: "any", format: "puzzle" },
  { source: "library", kind: "trap", format: "edit" },
  { source: "friend", format: "edit" },
  { source: "library", kind: "classic", format: "edit" },
  { source: "mine", format: "edit" },
];

export function emptyPlan(now: Date, perWeek: PerWeek = 3): PlanState {
  return { perWeek, week: dayKey(now), slots: [], used: [], skipped: [] };
}

/** The best idea for a slot that is not taken, used or skipped (skipped ones only as a last resort). */
function pick(ideas: VideoIdea[], want: (typeof ROTATION)[number], taken: Set<string>, skipped: Set<string>): VideoIdea | null {
  const free = ideas.filter((i) => !taken.has(i.id));
  const fits = (i: VideoIdea) => (want.source === "any" || i.source === want.source) && (!want.kind || i.kind === want.kind);
  return free.find((i) => fits(i) && !skipped.has(i.id)) ?? free.find((i) => !skipped.has(i.id)) ?? free.find(fits) ?? free[0] ?? null;
}

/**
 * The plan for the seven days around `now`: keeps the slots of a running plan, fills the rest from `ideas`
 * (best first). After seven days a new plan starts today, and the built ideas of the old one move to `used`.
 */
export function planWeek(state: PlanState, ideas: VideoIdea[], now: Date): PlanState {
  const day = planDay(state, now);
  const sameWeek = state.slots.length > 0 && day >= 0 && day < 7;
  const week = sameWeek ? state.week : dayKey(now);
  const used = new Set(state.used);
  if (!sameWeek) for (const s of state.slots) if (s.projectId) used.add(s.ideaId);
  const kept = sameWeek ? state.slots.filter((s) => s.projectId || ideas.some((i) => i.id === s.ideaId)) : [];
  const skipped = new Set(sameWeek ? state.skipped : []);
  const taken = new Set([...used, ...kept.map((s) => s.ideaId)]);
  const slots: PlanSlot[] = [];
  planDays(state.perWeek).forEach((day, i) => {
    const have = kept.find((s) => s.day === day);
    if (have) return slots.push(have);
    const want = ROTATION[i % ROTATION.length];
    const idea = pick(ideas, want, taken, skipped);
    if (!idea) return;
    taken.add(idea.id);
    slots.push({ day, ideaId: idea.id, format: want.format });
  });
  // A video already built stays in the plan when the number per week goes down.
  for (const s of kept) if (s.projectId && !slots.includes(s)) slots.push(s);
  slots.sort((a, b) => a.day - b.day);
  return { perWeek: state.perWeek, week, slots, used: [...used], skipped: [...skipped] };
}

/** Swaps the idea of one slot for the next best one of the same kind. */
export function swapIdea(state: PlanState, ideas: VideoIdea[], day: number): PlanState {
  const slot = state.slots.find((s) => s.day === day);
  if (!slot) return state;
  const skipped = new Set([...state.skipped, slot.ideaId]);
  const taken = new Set([...state.used, ...state.slots.map((s) => s.ideaId)]);
  const current = ideas.find((i) => i.id === slot.ideaId);
  const want = { source: current?.source ?? ("any" as const), kind: current?.kind, format: slot.format };
  const idea = pick(ideas, want, taken, skipped);
  if (!idea) return state;
  return { ...state, skipped: [...skipped], slots: state.slots.map((s) => (s.day === day ? { day, ideaId: idea.id, format: s.format } : s)) };
}

export function updateSlot(state: PlanState, day: number, patch: Partial<PlanSlot>): PlanState {
  return { ...state, slots: state.slots.map((s) => (s.day === day ? { ...s, ...patch } : s)) };
}

export function loadPlan(now: Date): PlanState {
  try {
    const raw = JSON.parse(localStorage.getItem(PLAN_KEY) ?? "null") as Partial<PlanState> | null;
    if (raw && typeof raw === "object" && Array.isArray(raw.slots)) {
      return {
        perWeek: PER_WEEK.includes(raw.perWeek as PerWeek) ? (raw.perWeek as PerWeek) : 3,
        week: typeof raw.week === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.week) ? raw.week : dayKey(now),
        slots: raw.slots.filter((s) => s && typeof s.ideaId === "string" && typeof s.day === "number"),
        used: Array.isArray(raw.used) ? raw.used.filter((x) => typeof x === "string") : [],
        skipped: Array.isArray(raw.skipped) ? raw.skipped.filter((x) => typeof x === "string") : [],
      };
    }
  } catch {
    // unreadable or blocked storage: start a new plan
  }
  return emptyPlan(now);
}

export function savePlan(state: PlanState): void {
  try {
    localStorage.setItem(PLAN_KEY, JSON.stringify(state));
  } catch {
    // storage full or blocked: the plan works for this visit
  }
}
