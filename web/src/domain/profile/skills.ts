// Skill scoring 0-100 for the player profile (port of src/backend/analysis/profile/skills.py).
//
// Each skill maps a raw metric onto 0..100 between a "weak" and a "strong" anchor.
// The anchors are simple, club-player oriented reference points so the scores stay
// explainable in the UI ("why is my endgame 48?") instead of being an opaque model.

import { pct } from "../metrics/accumulators";
import type { GameFeatures } from "./features";
import type { SkillScore } from "./models";
import { effectiveMoves } from "./evidence";
import { fmtDe, pyRound, stdev } from "./num";
import { t } from "../../i18n";

type Dict = Record<string, any>;

// Minimum evidence before a skill is used for strengths/weaknesses.
export const MIN_GAMES = 5;
export const MIN_PHASE_MOVES = 40;
export const MIN_SITUATIONS = 3;
// Games this short (own moves after the book) say little about steadiness: a
// resignation after a few moves reads as 95 % or 40 % accuracy at random.
export const MIN_CONSISTENCY_MOVES = 10;

// Shrinkage toward the prior (what is typical for the player's rating, or 50
// without one). A 0..100 score from a few situations swings wildly (one thrown
// win reads as 0 % conversion), so the measurement is blended with the prior by
// the evidence behind it: weight n / (n + k). This is the empirical-Bayes
// estimate of the true skill, with k = (noise of one unit of evidence)² /
// (spread of true skill between players of one rating)², roughly:
// - phases, safety, time: per effective move (moves of one game are
//   correlated, see `effectiveMoves`); one game of a phase is worth ~5 of them
//   and the game-to-game swing of a phase is large, so ~4 games count half,
// - tactics: per chance to punish an error,
// - conversion/defence: per won/lost position; the result of one such
//   position is all or nothing, so these need many situations,
// - consistency: per game (a spread from few games is itself noisy).
export const PRIOR_WEIGHT: Record<string, number> = {
  opening: 20,
  middlegame: 20,
  endgame: 20,
  tactics: 6,
  safety: 30,
  conversion: 10,
  defense: 15,
  time: 40,
  consistency: 10,
};
// Skills whose `sample` counts moves; their evidence is the effective number of moves.
const MOVE_SKILLS = new Set(["opening", "middlegame", "endgame", "safety", "time"]);
// 95 % uncertainty (score points) of a skill without any evidence: twice the
// spread of true skill between players of one rating. Shrinks with sqrt(k / (n + k)).
export const PRIOR_MARGIN = 30;
// Above this uncertainty a skill is shown faint and never called a strength or weakness.
export const RELIABLE_MARGIN = 18;

/** Linear map of value onto 0..100 where `weak`->0 and `strong`->100 (either direction). */
export function scale(value: number, weak: number, strong: number): number {
  if (strong === weak) return 50;
  const tk = (value - weak) / (strong - weak);
  return pyRound(Math.max(0, Math.min(1, tk)) * 100, 1);
}

export function gradeFor(score: number): string {
  if (score >= 80) return t("Sehr stark");
  if (score >= 65) return t("Stark");
  if (score >= 50) return t("Solide");
  if (score >= 35) return t("Ausbaufähig");
  return t("Schwach");
}

export const SKILL_NAMES: Record<string, string> = {
  opening: t("Eröffnung"),
  middlegame: t("Mittelspiel"),
  endgame: t("Endspiel"),
  tactics: t("Taktisches Sehen"),
  safety: t("Figurensicherheit"),
  conversion: t("Vorteilsverwertung"),
  defense: t("Verteidigung"),
  time: t("Zeitmanagement"),
  consistency: t("Konstanz"),
};

function skill(
  key: string,
  score: number,
  detail: string,
  sample: number,
  games: number,
  reliable: boolean,
  grade?: string,
): SkillScore {
  return {
    key,
    name: SKILL_NAMES[key],
    score,
    grade: grade ?? gradeFor(score),
    detail,
    sample,
    games,
    reliable: reliable && games >= MIN_GAMES,
  };
}

// The scoring formulas are shared with the rating benchmarks, so "typical for
// your rating" is measured with exactly the same yardstick as the player.
export const phaseScore = (acc: number, seriousPer100: number) =>
  pyRound(0.75 * scale(acc, 55, 95) + 0.25 * scale(seriousPer100, 8, 0), 1);
export const tacticsScore = (punishRate: number, takeRate: number, missesPerGame: number) =>
  pyRound(0.5 * scale(punishRate, 0.35, 0.9) + 0.3 * scale(takeRate, 0.5, 0.95) + 0.2 * scale(missesPerGame, 1.5, 0.1), 1);
export const safetyScore = (blunderPer100: number, hungPerGame: number) =>
  pyRound(0.6 * scale(blunderPer100, 5.0, 0.3) + 0.4 * scale(hungPerGame, 1.5, 0.1), 1);
export const conversionScore = (convPct: number) => scale(convPct, 20, 90);
export const defenseScore = (comebackPct: number) => scale(comebackPct, 5, 50);
export const consistencyScore = (spread: number) => scale(spread, 18, 5);

function phaseSkill(key: string, stats: Dict, feats: GameFeatures[]): SkillScore {
  const acc: number = stats.phase_stats?.accuracies?.[key] ?? 0;
  let moves = 0;
  let serious = 0;
  let games = 0;
  for (const f of feats) {
    let here = 0;
    for (const m of f.moves) {
      if (m.phase !== key) continue;
      if (!m.is_book) here += 1;
      if (m.is_serious_error) serious += 1;
    }
    moves += here;
    if (here) games += 1;
  }
  const per100 = moves ? (serious / moves) * 100 : 0;
  const score = phaseScore(acc, per100);
  const detail = moves
    ? t("{fmtDe} % Genauigkeit, {fmtDe2} Fehler/Patzer pro 100 Züge", { fmtDe: fmtDe(acc, 1), fmtDe2: fmtDe(per100, 1) })
    : t("Noch keine analysierten Züge in dieser Phase");
  return skill(key, score, detail, moves, games, moves >= MIN_PHASE_MOVES);
}

/** Compute all skill scores from aggregated stats plus move-level features. */
export function computeSkills(stats: Dict, feats: GameFeatures[]): SkillScore[] {
  const analyzed = feats.filter((f) => f.analyzed);
  const n = analyzed.length;
  const skills = (["opening", "middlegame", "endgame"] as const).map((p) =>
    phaseSkill(p, stats, analyzed),
  );

  // Tactical vision: punishing opponent errors and taking hanging material.
  const chances = analyzed.reduce((s, f) => s + f.punish_chances, 0);
  const punished = analyzed.reduce((s, f) => s + f.punished, 0);
  const hanging: Dict = stats.hanging_stats ?? {};
  const oppCap: number = hanging.opponent_hanging_captured ?? 0;
  const oppMiss: number = hanging.opponent_hanging_missed ?? 0;
  const punishRate = chances ? punished / chances : 0;
  const takeRate = oppCap + oppMiss ? oppCap / (oppCap + oppMiss) : punishRate;
  const misses = analyzed.reduce(
    (s, f) => s + f.moves.filter((m) => m.classification === "Miss").length,
    0,
  );
  const tacticScore = tacticsScore(punishRate, takeRate, n ? misses / n : 0);
  skills.push(
    skill(
      "tactics",
      tacticScore,
      t("{fmtDe} % der gegnerischen Fehler bestraft, ", { fmtDe: fmtDe(pct(punished, chances), 0) }) +
        t("{punished} von {chances}, {misses} verpasste Chancen", { punished, chances, misses }),
      chances,
      analyzed.filter((f) => f.punish_chances > 0).length,
      chances >= MIN_SITUATIONS * 2,
    ),
  );

  // Piece safety: blunders per 100 moves and hung pieces per game.
  const userMoves = analyzed.reduce((s, f) => s + f.user_move_count, 0);
  const blunders = analyzed.reduce(
    (s, f) => s + f.moves.filter((m) => m.classification === "Blunder").length,
    0,
  );
  const blunderRate = userMoves ? (blunders / userMoves) * 100 : 0;
  const hungPerGame = n ? (hanging.total_hung ?? 0) / n : 0;
  const safety = safetyScore(blunderRate, hungPerGame);
  skills.push(
    skill(
      "safety",
      safety,
      t("{fmtDe} Patzer pro 100 Züge, ", { fmtDe: fmtDe(blunderRate, 1) }) +
        t("{fmtDe} eingestellte Figuren pro Partie", { fmtDe: fmtDe(hungPerGame, 2) }),
      userMoves,
      n,
      true,
    ),
  );

  const adv: Dict = stats.advantage_stats ?? {};
  const hadWin: number = adv.had_winning_advantage ?? 0;
  const conv: number = adv.conversion_rate ?? 0;
  skills.push(
    skill(
      "conversion",
      conversionScore(conv),
      t("{fmtDe} % der klar gewonnenen Stellungen (ab +3) auch gewonnen, ", { fmtDe: fmtDe(conv, 0) }) +
        t("{n} von {hadWin}", { n: adv.converted_advantage ?? 0, hadWin }),
      hadWin,
      hadWin,
      hadWin >= MIN_SITUATIONS,
    ),
  );

  const hadLose: number = adv.had_losing_position ?? 0;
  const comeback: number = adv.comeback_rate ?? 0;
  skills.push(
    skill(
      "defense",
      defenseScore(comeback),
      t("{fmtDe} % der klar verlorenen Stellungen (ab −3) noch gehalten oder gedreht, ", { fmtDe: fmtDe(comeback, 0) }) +
        t("{n} von {hadLose}", { n: adv.comeback_drawn_or_won ?? 0, hadLose }),
      hadLose,
      hadLose,
      hadLose >= MIN_SITUATIONS,
    ),
  );

  skills.push(timeSkill(stats, analyzed));

  const accs = analyzed
    .filter((f) => f.moves.filter((m) => !m.is_book).length >= MIN_CONSISTENCY_MOVES)
    .map((f) => f.rec.game_acc)
    .filter((a) => a > 0);
  const spread = accs.length >= 2 ? stdev(accs) : 0;
  skills.push(
    skill(
      "consistency",
      consistencyScore(spread),
      t("Genauigkeit schwankt um ±{fmtDe} Prozentpunkte von Partie zu Partie", { fmtDe: fmtDe(spread, 1) }),
      accs.length,
      accs.length,
      true,
    ),
  );
  return skills;
}

function timeSkill(stats: Dict, analyzed: GameFeatures[]): SkillScore {
  const timeS: Dict = stats.time_stats ?? {};
  if (!timeS.has_clock_data) {
    return skill(
      "time",
      50,
      t("Die Partien enthalten keine Uhrzeiten (z. B. reine PGN ohne %clk)."),
      0,
      0,
      false,
      t("Keine Uhrdaten"),
    );
  }
  const tt: Dict = timeS.time_trouble ?? {};
  const losses: number = stats.losses ?? 0;
  const timeLosses: number = tt.total_time_losses ?? 0;
  const timeLossShare = losses ? timeLosses / losses : 0;
  let panic: number = tt.panic_multiplier ?? 1;
  // 0 means "no blunders at all" (no ratio to compute) - treat as neutral 1x.
  panic = panic === Infinity ? 4 : panic || 1;
  const troubleGames = analyzed.filter((f) => f.moves.some((m) => m.in_time_trouble)).length;
  const troubleShare = analyzed.length ? troubleGames / analyzed.length : 0;
  const score = pyRound(
    0.4 * scale(timeLossShare, 0.4, 0) +
      0.3 * scale(panic, 3, 1) +
      0.3 * scale(troubleShare, 0.6, 0.1),
    1,
  );
  return skill(
    "time",
    score,
    t("{timeLosses} Niederlagen durch Zeit, in {fmtDe} % der Partien ", { timeLosses, fmtDe: fmtDe(troubleShare * 100, 0) }) +
      t("in Zeitnot, Patzerrisiko in Zeitnot {fmtDe}×", { fmtDe: fmtDe(panic, 1) }),
    (tt.trouble_moves ?? 0) + (tt.normal_moves ?? 0),
    analyzed.filter((f) => f.moves.some((m) => m.time_left !== null)).length,
    true,
  );
}

// Closer than this to the reference counts as "about the same"; a wider
// margin of the score itself widens the band.
const SAME_BAND = 3;

/**
 * Better (1), worse (-1) or about the same (0) as the reference, null without
 * one. The skill table and the named strengths and weaknesses both ask here,
 * so a skill "like your opponents" is never called a weakness.
 */
export function vsTypical(s: SkillScore): -1 | 0 | 1 | null {
  if (s.typical === null || s.typical === undefined) return null;
  const diff = s.score - s.typical;
  if (Math.abs(diff) < Math.max(SAME_BAND, s.margin ?? 0)) return 0;
  return diff > 0 ? 1 : -1;
}

/** Evidence behind a skill in the units of its PRIOR_WEIGHT. */
export function evidenceOf(s: SkillScore): number {
  if (!MOVE_SKILLS.has(s.key)) return s.sample;
  // Older callers without a game count: assume one game per 30 moves.
  return effectiveMoves(s.sample, s.games ?? Math.max(1, Math.round(s.sample / 30)));
}

/**
 * Blend each measured skill with its prior (the rating-typical score, else 50)
 * by the evidence behind it, and attach the remaining uncertainty. Call after
 * `withTypical` so the prior is known; skills without data stay untouched.
 * A skill whose margin is still wide is marked unreliable, so it is never
 * named as a strength or weakness.
 */
export function settleSkills(skills: SkillScore[]): SkillScore[] {
  return skills.map((s) => {
    const k = PRIOR_WEIGHT[s.key];
    if (!k || s.sample <= 0) return { ...s, raw_score: s.score, margin: null };
    const prior = s.typical ?? 50;
    const n = evidenceOf(s);
    const w = n / (n + k);
    const score = pyRound(w * s.score + (1 - w) * prior, 1);
    const margin = Math.round(PRIOR_MARGIN * Math.sqrt(k / (n + k)));
    return {
      ...s,
      raw_score: s.score,
      score,
      grade: gradeFor(score),
      margin,
      reliable: s.reliable && margin <= RELIABLE_MARGIN,
    };
  });
}
