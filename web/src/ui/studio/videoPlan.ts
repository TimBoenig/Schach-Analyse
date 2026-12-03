// The weekly video plan: a few posting days per week, each with an idea picked
// from the pool (own games, friends' games, traps, famous games) in a rotation
// that keeps the feed varied, and the state of each slot (idea → built →
// exported → posted). Kept in this browser like the studio projects.
import type { Format, ReelLook } from "./model";
import { IDEA_HOOKS, IDEA_LOOKS, type IdeaFormat, type IdeaHook, type VideoIdea } from "./videoIdeas";

export const PLAN_KEY = "schach.studio.plan";
export const PER_WEEK = [3, 5, 7] as const;
export type PerWeek = (typeof PER_WEEK)[number];

export interface PlanSlot {
  /** Days after the first day of the plan (0 = its first day). */
  day: number;
  ideaId: string;
  format: IdeaFormat;
  /** Edit look and opening of the clip; they rotate over the week so two videos in a row never look the same. */
  look?: ReelLook;
  hook?: IdeaHook;
  /** Start this clip in the starting position; unset follows the plan's setting. */
  fromStart?: boolean;
  projectId?: string;
  exported?: boolean;
  posted?: boolean;
}

export interface PlanState {
  perWeek: PerWeek;
  /** New clips start in the starting position (the game is played fast up to the hook), unless a slot says otherwise. */
  fromStart: boolean;
  /** Picture format of the clips. */
  aspect: Format;
  /** Clips get songs from the sound library (each its own, the best fit first); off or with an empty library the studio's beat plays. */
  sounds: boolean;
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

/** Look and opening for the i-th slot of a plan: the looks cycle, the hook alternates (result first, then a caption line). */
export function slotStyle(week: string, i: number): { look: ReelLook; hook: IdeaHook } {
  const shift = Number(week.slice(-2)) || 0;
  return { look: IDEA_LOOKS[(i + shift) % IDEA_LOOKS.length], hook: IDEA_HOOKS[(i + shift) % IDEA_HOOKS.length] };
}

/** The next look for a slot that is not built yet (the button "Stil wechseln"); every second press also flips the opening. */
export function restyle(state: PlanState, day: number): PlanState {
  return {
    ...state,
    slots: state.slots.map((s) => {
      if (s.day !== day || s.projectId) return s;
      const at = Math.max(0, IDEA_LOOKS.indexOf(s.look ?? IDEA_LOOKS[0]));
      const look = IDEA_LOOKS[(at + 1) % IDEA_LOOKS.length];
      const hook = at % 2 === 1 ? IDEA_HOOKS[(IDEA_HOOKS.indexOf(s.hook ?? IDEA_HOOKS[0]) + 1) % IDEA_HOOKS.length] : s.hook;
      return { ...s, look, hook };
    }),
  };
}

/** Whether a slot's clip starts in the starting position: its own choice, else the plan's. */
export const slotFromStart = (state: PlanState, s: PlanSlot): boolean => s.fromStart ?? state.fromStart;

export const PLAN_ASPECTS: Format[] = ["9:16", "4:5", "1:1"];

/** Counts for the summary line: planned, built, exported, posted. */
export function planProgress(state: PlanState): { total: number; built: number; exported: number; posted: number } {
  const n = (f: (s: PlanSlot) => boolean) => state.slots.filter(f).length;
  return { total: state.slots.length, built: n((s) => !!s.projectId), exported: n((s) => !!s.exported), posted: n((s) => !!s.posted) };
}

/**
 * A fresh plan from today on: slots that are built stay (their video exists), the others are dropped and planned again,
 * with their ideas offered once more (the ones swapped out stay skipped).
 */
export function replan(state: PlanState, ideas: VideoIdea[], now: Date): PlanState {
  const keep = state.slots.filter((s) => s.projectId);
  const used = new Set(state.used);
  for (const s of keep) used.add(s.ideaId);
  const fresh = planWeek({ ...state, week: dayKey(now), slots: [], used: [...used], skipped: state.skipped }, ideas, now);
  return fresh;
}

export function emptyPlan(now: Date, perWeek: PerWeek = 3): PlanState {
  return { perWeek, fromStart: false, aspect: "9:16", sounds: true, week: dayKey(now), slots: [], used: [], skipped: [] };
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
    slots.push({ day, ideaId: idea.id, format: want.format, ...slotStyle(week, i) });
  });
  // A video already built stays in the plan when the number per week goes down.
  for (const s of kept) if (s.projectId && !slots.includes(s)) slots.push(s);
  slots.sort((a, b) => a.day - b.day);
  return { perWeek: state.perWeek, fromStart: state.fromStart, aspect: state.aspect, sounds: state.sounds, week, slots, used: [...used], skipped: [...skipped] };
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
  return { ...state, skipped: [...skipped], slots: state.slots.map((s) => (s.day === day ? { ...s, ideaId: idea.id } : s)) };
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
        fromStart: raw.fromStart === true,
        aspect: PLAN_ASPECTS.includes(raw.aspect as Format) ? (raw.aspect as Format) : "9:16",
        sounds: raw.sounds !== false,
        week: typeof raw.week === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.week) ? raw.week : dayKey(now),
        slots: raw.slots
          .filter((s) => s && typeof s.ideaId === "string" && typeof s.day === "number")
          .map((s) => ({ ...s, fromStart: typeof s.fromStart === "boolean" ? s.fromStart : undefined, look: IDEA_LOOKS.includes(s.look as ReelLook) ? s.look : undefined, hook: IDEA_HOOKS.includes(s.hook as IdeaHook) ? s.hook : undefined })),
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
