// Daily training plan: splits the player's chosen training time across the
// exercise categories that fix their biggest weaknesses, repeats exercises
// that are due again, keeps one strength sharp and adds a few tasks for the
// next real games. The plan is deterministic for a given day and input.

import type { Pattern, SkillScore } from "../profile/models";
import { CATEGORIES, CATEGORY_ORDER, type Category, type Exercise } from "./exercises";
import { newErrors } from "./errorDeck";
import { isDue, isMastered, type ProgressMap } from "./progress";
import type { DayTheme } from "./week";
import { t, lang, type Lang } from "../../i18n";

export interface TrainingPrefs {
  /** Training time per day in minutes. */
  minutes: number;
  /** "auto" = follow the profile, otherwise this category gets priority. */
  focus: Category | "auto";
}

export const DEFAULT_PREFS: TrainingPrefs = { minutes: 20, focus: "auto" };
export const MINUTE_CHOICES = [10, 20, 30, 45, 60];

/** Rough time per exercise, used to fill the daily budget. */
export const EXERCISE_MINUTES: Record<Exercise["kind"], number> = { puzzle: 1.5, repertoire: 3, playout: 6 };

export interface PlanBlock {
  key: string;
  category: Category | "review";
  title: string;
  reason: string;
  minutes: number;
  exercise_ids: string[];
}

export interface DailyPlan {
  date: string;
  minutes: number;
  focus: TrainingPrefs["focus"];
  headline: string;
  blocks: PlanBlock[];
  /** Things to do in the next real games (no exercises). */
  tips: string[];
  /** The week plan's theme for this day (null without a week plan). */
  theme?: DayTheme | null;
  /** Language the texts were written in; another language rebuilds the plan. Missing on older plans (German). */
  lang?: Lang;
}

export interface PlanInput {
  skills: SkillScore[];
  patterns: Pattern[];
  pool: Exercise[];
  progress: ProgressMap;
  prefs: TrainingPrefs;
  today: string;
  /** Today's theme from the week plan; leads the day when the focus is automatic. */
  theme?: DayTheme | null;
}

// Patterns that make a category more urgent than the skill score alone says.
const PATTERN_CATEGORY: Record<string, Category> = {
  hasty_errors: "blunder",
  errors_when_winning: "conversion",
  post_book_errors: "repertoire",
  missed_punish: "chance",
  time_trouble_errors: "blunder",
  hung_piece_type: "blunder",
  errors_under_pressure: "defense",
};

const PATTERN_TIPS: Record<string, string> = {
  tilt: t("Nach einer Niederlage heute erst 10 Minuten Pause, bevor du die nächste Partie startest."),
  fatigue: t("Spiele heute höchstens drei gewertete Partien am Stück."),
  hasty_errors: t("Bevor du in deiner nächsten Partie ziehst: Schachs, Schläge, Drohungen prüfen – jedes Mal."),
  errors_when_winning: t("Wenn du heute besser stehst: erst das Gegenspiel stoppen, dann gewinnen."),
  post_book_errors: t("Überlege nach dem letzten Theoriezug deiner nächsten Partie bewusst einen Plan."),
  missed_punish: t("Frage dich nach jedem gegnerischen Zug: Was hat sich geändert, hängt etwas?"),
  time_trouble_errors: t("Behalte in deiner nächsten Partie nach Zug 20 mindestens die Hälfte deiner Bedenkzeit."),
  weaker_opponents: t("Nimm auch schwächere Gegner ernst: gleicher Blunder-Check wie gegen Stärkere."),
  king_safety: t("Rochiere in deiner nächsten Partie früh und ziehe die Bauern vor deinem König nur mit Grund."),
};

const SKILL_TIPS: Record<string, string> = {
  time: t("Spiele heute eine Partie mit mindestens 10+5 und nimm dir in kritischen Momenten bewusst Zeit."),
  consistency: t("Spiele nur ausgeruht und ohne Ablenkung – lieber eine Partie weniger."),
};

// Share of the time reserved for due repetitions and for the strength block.
const REVIEW_SHARE = 0.3;
const STRENGTH_SHARE = 0.15;
// Skills the profile could not rate yet count as moderately weak.
const UNKNOWN_NEED = 0.35;
// On the weekly repetition day most of the time goes to due exercises.
const REVIEW_DAY_SHARE = 0.6;
// Extra need for the day's theme, enough to put it first.
const THEME_BOOST = 0.6;
// Fresh exercises from recent games come first: errors you make now matter more than
// ones from a year ago. Half-life of that preference, in days.
const RECENCY_HALF_LIFE = 45;

/** Deterministic pseudo-random number generator (mulberry32) seeded by a string. */
function rng(seed: string): () => number {
  let h = 1779033703;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
  let a = (h ^ (h >>> 13)) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let tk = a;
    tk = Math.imul(tk ^ (tk >>> 15), tk | 1);
    tk ^= tk + Math.imul(tk ^ (tk >>> 7), tk | 61);
    return ((tk ^ (tk >>> 14)) >>> 0) / 4294967296;
  };
}

export interface CategoryNeed {
  category: Category;
  /** 0 (strong) .. ~2 (urgent). */
  need: number;
  reason: string;
}

/** How urgently each category should be trained, with a German reason. */
export function categoryNeeds(skills: SkillScore[], patterns: Pattern[], focus: TrainingPrefs["focus"]): CategoryNeed[] {
  const byKey = new Map(skills.map((s) => [s.key, s]));
  return CATEGORY_ORDER.map((category) => {
    const reasons: string[] = [];
    let need = 0;
    const rated = CATEGORIES[category].skills.map((k) => byKey.get(k)).filter((s): s is SkillScore => Boolean(s && s.sample > 0));
    if (rated.length) {
      for (const s of rated) {
        let n = ((100 - s.score) / 100) * (s.reliable ? 1 : 0.6);
        // Below what is typical at the player's rating weighs extra.
        if (s.typical !== null && s.typical !== undefined && s.score < s.typical) n += (s.typical - s.score) / 100;
        need += n / rated.length;
        reasons.push(`${s.name} ${Math.round(s.score)}/100${s.typical !== null && s.typical !== undefined ? t(" (typisch {0})", { 0: Math.round(s.typical) }) : ""}`);
      }
    } else {
      need = UNKNOWN_NEED;
    }
    for (const p of patterns) {
      if (PATTERN_CATEGORY[p.key] !== category) continue;
      if (p.severity === "hoch") need += 0.3;
      else if (p.severity === "mittel") need += 0.15;
      else continue;
      reasons.push(t("Muster „{title}“", { title: p.title }));
    }
    if (focus === category) {
      need += 1;
      reasons.unshift(t("Dein gewählter Schwerpunkt"));
    }
    return { category, need: Math.round(need * 1000) / 1000, reason: reasons.join(" · ") };
  }).sort((a, b) => b.need - a.need);
}

function count(minutes: number, kind: Exercise["kind"]): number {
  return Math.max(1, Math.floor(minutes / EXERCISE_MINUTES[kind] + 0.25));
}

function minutesOf(pool: Map<string, Exercise>, ids: string[]): number {
  return Math.round(ids.reduce((s, id) => s + EXERCISE_MINUTES[pool.get(id)?.kind ?? "puzzle"], 0));
}

function daysBetween(a: string, b: string): number {
  const tk = (s: string) => {
    const [y, m, d] = s.replace(/\./g, "-").split("-").map(Number);
    return new Date(y, (m || 1) - 1, d || 1).getTime();
  };
  const diff = Math.round((tk(b) - tk(a)) / 86400000);
  return Number.isFinite(diff) ? Math.max(0, diff) : 365;
}

/**
 * How useful a fresh exercise is for this player now: positions from recent games and
 * the costliest errors first, with a little day-seeded jitter so the order varies.
 */
export function relevance(e: Exercise, today: string, jitter: number): number {
  if (e.kind !== "puzzle") return 0.5 + jitter * 0.2;
  const recency = e.date ? Math.pow(0.5, daysBetween(e.date, today) / RECENCY_HALF_LIFE) : 0.2;
  return 0.55 * recency + 0.3 * Math.min(1, e.wp_loss / 0.4) + 0.15 * jitter;
}

export function buildDailyPlan({ skills, patterns, pool: fullPool, progress, prefs, today, theme = null }: PlanInput): DailyPlan {
  // Opening drills are never assigned: the player picks which opening to practise.
  const pool = fullPool.filter((e) => e.kind !== "repertoire");
  const byId = new Map(pool.map((e) => [e.id, e]));
  const used = new Set<string>();
  const blocks: PlanBlock[] = [];
  let budget = prefs.minutes;

  // 1) Repetition first: exercises that are due again, oldest first.
  const due = pool
    .filter((e) => isDue(progress[e.id], today))
    .sort((a, b) => progress[a.id].due.localeCompare(progress[b.id].due) || progress[a.id].box - progress[b.id].box);
  if (due.length) {
    const ids: string[] = [];
    let spent = 0;
    for (const e of due) {
      const share = theme === "review" ? REVIEW_DAY_SHARE : REVIEW_SHARE;
      if (spent + EXERCISE_MINUTES[e.kind] > Math.max(prefs.minutes * share, EXERCISE_MINUTES[e.kind])) break;
      ids.push(e.id);
      used.add(e.id);
      spent += EXERCISE_MINUTES[e.kind];
    }
    blocks.push({
      key: "review",
      category: "review",
      title: t("Wiederholung"),
      reason: t("{length} {1} wieder fällig. Wiederholen festigt, was du schon gelöst hast.", { length: due.length, 1: due.length === 1 ? t("Übung ist") : t("Übungen sind") }),
      minutes: minutesOf(byId, ids),
      exercise_ids: ids,
    });
    budget -= minutesOf(byId, ids);
  }

  // 2) The newest errors from recent games join the warm-up, whatever area leads today.
  const fresh0 = newErrors(pool, progress, today).filter((e) => !used.has(e.id));
  if (fresh0.length) {
    const ids = fresh0.map((e) => e.id);
    ids.forEach((id) => used.add(id));
    blocks.push({
      key: "errors",
      category: "review",
      title: t("Neue Fehler"),
      reason: t("{0} aus deinen letzten Partien {1} in deine Fehlerkartei. Sie kommen wieder, bis du sie an drei Tagen gelöst hast.", { 0: ids.length === 1 ? t("Eine Stellung") : t("{n} Stellungen", { n: ids.length }), 1: ids.length === 1 ? t("kommt") : t("kommen") }),
      minutes: minutesOf(byId, ids),
      exercise_ids: ids,
    });
    budget -= minutesOf(byId, ids);
  }

  const fresh = (category: Category) => {
    const items = pool.filter((e) => e.category === category && !used.has(e.id) && !isMastered(progress[e.id]) && !isDue(progress[e.id], today));
    const r = rng(`${today}:${category}`);
    const score = new Map(items.map((e) => [e.id, relevance(e, today, r())]));
    // Unseen first (new material), then by relevance to the player's current games.
    return items.sort((a, b) => (progress[a.id]?.attempts ?? 0) - (progress[b.id]?.attempts ?? 0) || score.get(b.id)! - score.get(a.id)!);
  };

  const needs = categoryNeeds(skills, patterns, prefs.focus)
    .map((n) =>
      prefs.focus === "auto" && theme === n.category
        ? { ...n, need: n.need + THEME_BOOST, reason: t("Thema des Tages laut Wochenplan{0}", { 0: n.reason ? ` · ${n.reason}` : "" }) }
        : n,
    )
    .sort((a, b) => b.need - a.need)
    .filter((n) => fresh(n.category).length > 0);
  const strength = prefs.minutes >= 20 && needs.length > 2 ? needs[needs.length - 1] : null;
  const strengthMinutes = strength ? Math.max(3, Math.round(prefs.minutes * STRENGTH_SHARE)) : 0;
  const focusCount = theme === "review" || prefs.minutes <= 10 ? 1 : prefs.minutes <= 30 ? 2 : 3;
  const focus = needs.filter((n) => n !== strength).slice(0, focusCount);
  const totalNeed = focus.reduce((s, n) => s + Math.max(n.need, 0.05), 0);
  const focusBudget = Math.max(budget - strengthMinutes, focus.length ? 3 : 0);

  const addBlock = (n: CategoryNeed, minutes: number, title: string, reason: string) => {
    const ids: string[] = [];
    let spent = 0;
    for (const e of fresh(n.category)) {
      if (ids.length && spent + EXERCISE_MINUTES[e.kind] > minutes + 0.5) continue;
      ids.push(e.id);
      used.add(e.id);
      spent += EXERCISE_MINUTES[e.kind];
      if (ids.length >= count(minutes, e.kind) && spent >= minutes - 0.5) break;
    }
    if (ids.length) blocks.push({ key: n.category, category: n.category, title, reason, minutes: minutesOf(byId, ids), exercise_ids: ids });
  };

  for (const n of focus) {
    const minutes = (focusBudget * Math.max(n.need, 0.05)) / totalNeed;
    addBlock(n, minutes, CATEGORIES[n.category].label, n.reason || CATEGORIES[n.category].text);
  }
  if (strength) {
    addBlock(
      strength,
      strengthMinutes,
      t("Stärke halten: {label}", { label: CATEGORIES[strength.category].label }),
      t("Hier bist du schon gut{0}. Ein paar Aufgaben halten das Niveau.", { 0: strength.reason ? ` (${strength.reason})` : "" }),
    );
  }

  const tips: string[] = [];
  if (theme === "review") tips.push(t("Wochenrückblick: Schau dir deine Partien dieser Woche an und suche bei jeder Niederlage den Moment, ab dem es kippte."));
  for (const p of patterns) {
    if ((p.severity === "hoch" || p.severity === "mittel") && PATTERN_TIPS[p.key] && !tips.includes(PATTERN_TIPS[p.key])) tips.push(PATTERN_TIPS[p.key]);
  }
  for (const s of skills) {
    if (s.reliable && s.score < 50 && SKILL_TIPS[s.key]) tips.push(SKILL_TIPS[s.key]);
  }

  const main = blocks.filter((b) => b.category !== "review").slice(0, 2).map((b) => b.title.replace(/^Stärke halten: /, ""));
  const headline = main.length ? t("Heute im Fokus: {main}", { main: main.join(t(" und ")) }) : t("Heute: Wiederholung");
  return {
    date: today,
    minutes: prefs.minutes,
    focus: prefs.focus,
    headline,
    blocks,
    tips: tips.slice(0, 3),
    theme,
    lang: lang(),
  };
}

/**
 * Session order for the day: round-robin over the blocks instead of block after block.
 * Interleaved practice is harder in the moment but sticks better and transfers better
 * to games, where nobody announces which kind of position comes next.
 */
export function interleave(blocks: string[][]): string[] {
  const out: string[] = [];
  const longest = Math.max(0, ...blocks.map((b) => b.length));
  for (let i = 0; i < longest; i++) for (const b of blocks) if (i < b.length) out.push(b[i]);
  return out;
}

export interface SessionPart {
  key: string;
  title: string;
  /** One line on what this part is for. */
  sub: string;
  ids: string[];
}

/**
 * The day's session in a fixed order, like a lesson: warm up with due repetitions,
 * then the day's main theme as one block (so the player can settle into it), then
 * everything else mixed (interleaved: harder in the moment, but it sticks better and
 * transfers to games, where nobody announces what kind of position comes next).
 * `open` filters out exercises already done today.
 */
export function sessionParts(blocks: PlanBlock[], open: (id: string) => boolean = () => true): SessionPart[] {
  const parts: SessionPart[] = [];
  const review = blocks.filter((b) => b.category === "review");
  const rest = blocks.filter((b) => b.category !== "review");
  const reviewIds = review.flatMap((b) => b.exercise_ids).filter(open);
  if (reviewIds.length) parts.push({ key: "warmup", title: t("Aufwärmen"), sub: review.some((b) => b.key === "errors") ? t("Fehlerkartei: fällig und neu") : t("Fällige Wiederholungen"), ids: reviewIds });
  const [main, ...others] = rest;
  if (main) {
    const ids = main.exercise_ids.filter(open);
    if (ids.length) parts.push({ key: "main", title: main.title, sub: t("Hauptthema heute"), ids });
  }
  const mixed = interleave(others.map((b) => b.exercise_ids.filter(open)));
  if (mixed.length) parts.push({ key: "mix", title: t("Gemischt"), sub: others.map((b) => b.title.replace(/^Stärke halten: /, "")).join(" · "), ids: mixed });
  return parts;
}

/** True when the stored plan no longer matches today or the preferences. */
export function planOutdated(plan: DailyPlan | null, prefs: TrainingPrefs, today: string): boolean {
  return !plan || plan.date !== today || plan.minutes !== prefs.minutes || plan.focus !== prefs.focus || (plan.lang ?? "de") !== lang();
}
