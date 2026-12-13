// "Dein Plan": the three biggest weaknesses of a profile, each with one concrete
// training step. Only findings that already passed the evidence rules
// (profile.weaknesses, error_patterns.top) are used; nothing new is judged here.
import { CATEGORIES, CATEGORY_ORDER, type Category, type Exercise } from "../training/exercises";
import { FOCUS_SKILLS, type FocusSkill, focusPool, MIN_FOCUS } from "../training/focus";
import { type ErrorMotif, MOTIF_TRAINING } from "./errorMotifs";
import type { Insight, PlayerProfile } from "./models";

/** Where the step leads: an exercise area, the drills of one error pattern, the openings page, a focus drill or today's training. */
export type PlanTrain =
  | { kind: "category"; category: Category }
  | { kind: "motif"; motif: ErrorMotif }
  | { kind: "openings" }
  | { kind: "focus"; skill: FocusSkill }
  | { kind: "today" };

export interface PlanItem {
  key: string;
  /** The weakness as the profile states it; null for an error pattern on its own. */
  insight: Insight | null;
  /** The error pattern behind it, when the step trains exactly that pattern. */
  motif: ErrorMotif | null;
  train: PlanTrain;
}

/** First exercise category training this skill that has exercises. */
export function skillCategory(skill: string, pool: Exercise[]): Category | undefined {
  if (!skill) return undefined;
  return CATEGORY_ORDER.find((c) => CATEGORIES[c].skills.includes(skill) && pool.some((e) => e.category === c));
}

function stepFor(w: Insight, pool: Exercise[]): PlanTrain {
  if (w.key === "opening_worst" || w.key.startsWith("color_")) return { kind: "openings" };
  const cat = skillCategory(w.key, pool);
  if (cat) return { kind: "category", category: cat };
  // Middlegame, time and consistency have drills on the player's own positions instead of an area.
  const skill = w.key as FocusSkill;
  if (FOCUS_SKILLS.includes(skill) && focusPool(skill, pool).length >= MIN_FOCUS) return { kind: "focus", skill };
  return { kind: "today" };
}

export function weaknessPlan(p: PlayerProfile, max = 3): PlanItem[] {
  const top = p.error_patterns?.top ?? null;
  // A pattern the opponents make clearly more often is no weakness of the player.
  const row = top ? p.error_patterns?.rows.find((r) => r.key === top) : undefined;
  let motif: ErrorMotif | null = top && row?.vs_opp !== -1 ? top : null;
  const items: PlanItem[] = [...p.weaknesses]
    .sort((a, b) => b.strength - a.strength)
    .map((w) => {
      // The pattern's own drills are the most concrete step for the skill it belongs to.
      if (motif && CATEGORIES[MOTIF_TRAINING[motif]].skills.includes(w.key)) {
        const m = motif;
        motif = null;
        return { key: w.key, insight: w, motif: m, train: { kind: "motif", motif: m } };
      }
      return { key: w.key, insight: w, motif: null, train: stepFor(w, p.exercises) };
    });
  // A pattern no weakness covers comes right after the biggest weakness.
  if (motif) items.splice(Math.min(1, items.length), 0, { key: `motif_${motif}`, insight: null, motif, train: { kind: "motif", motif } });
  return items.slice(0, max);
}
