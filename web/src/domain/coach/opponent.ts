// How strong Lucena plays as the opponent. She does not play a weaker engine at
// random: from the engine's best lines she picks one whose win chance is close
// enough to the best one for her level, so her mistakes look like a human's
// (the second-best developing move, a slightly passive plan) and never like a
// piece thrown away. In "adaptive" mode the margin follows how the player has
// been doing, so the game stays close and instructive.
import { getWinProbability } from "../math";
import type { PvLine } from "../types";
import type { Rng } from "./pick";

export type CoachLevelId = "starter" | "apprentice" | "club" | "fighter" | "master" | "grandmaster" | "adaptive";

export interface CoachLevel {
  id: CoachLevelId;
  /** Rough playing strength for the label; real strength depends on the engine budget. */
  elo: number;
  /** Largest win-chance gap (0..1) to her best line that she accepts. */
  tolerance: number;
  /** Softness of the choice among accepted lines: higher = more random. */
  temperature: number;
  /** Shortest time before her move appears, so quick replies still feel like thinking. */
  thinkMs: number;
}

export const COACH_LEVELS: readonly CoachLevel[] = [
  { id: "starter", elo: 700, tolerance: 0.3, temperature: 0.14, thinkMs: 500 },
  { id: "apprentice", elo: 1000, tolerance: 0.18, temperature: 0.09, thinkMs: 600 },
  { id: "club", elo: 1350, tolerance: 0.1, temperature: 0.06, thinkMs: 700 },
  { id: "fighter", elo: 1700, tolerance: 0.05, temperature: 0.035, thinkMs: 850 },
  { id: "master", elo: 2100, tolerance: 0.015, temperature: 0.015, thinkMs: 1000 },
  { id: "grandmaster", elo: 2500, tolerance: 0, temperature: 0, thinkMs: 1100 },
  { id: "adaptive", elo: 1400, tolerance: 0.1, temperature: 0.06, thinkMs: 850 },
];

export const levelById = (id: string): CoachLevel => COACH_LEVELS.find((l) => l.id === id) ?? COACH_LEVELS[2];

/** Margin for the adaptive level from the player's recent average loss per move (0..1 win chance). */
export function adaptiveTolerance(recentLoss: number): number {
  // A player who gives away 3 points a move gets a coach who gives away about as much: a fair, close game.
  return Math.max(0.012, Math.min(0.2, recentLoss * 2.2 + 0.015));
}

export interface PickInput {
  /** Engine lines of the position Lucena moves in (her score view), best first. */
  lines: PvLine[];
  level: CoachLevel;
  rng: Rng;
  /** Recent average loss of the player, only used by the adaptive level. */
  recentLoss?: number;
}

export interface PickResult {
  uci: string;
  /** The chosen line is not the best one. */
  mercy: boolean;
  /** There was only one reasonable move. */
  onlyMove: boolean;
  /** Lucena's own win chance (0..1) after the chosen move. */
  winChance: number;
}

const wp = (l: PvLine) => getWinProbability(l.cp, l.mate);

/** Chooses Lucena's move from the engine lines, or null when there are none. */
export function pickCoachMove({ lines, level, rng, recentLoss = 0 }: PickInput): PickResult | null {
  const usable = lines.filter((l) => l.pv.length);
  if (!usable.length) return null;
  const best = usable[0];
  const bestWp = wp(best);
  const only = usable.length < 2 || bestWp - wp(usable[1]) > 0.25;
  // A mate she can deliver is always played; so is the only move that does not lose.
  if ((best.mate !== null && best.mate > 0 && best.mate <= 3) || only) return { uci: best.pv[0], mercy: false, onlyMove: usable.length > 1 && only, winChance: bestWp };

  const tolerance = level.id === "adaptive" ? adaptiveTolerance(recentLoss) : level.tolerance;
  if (tolerance <= 0) return { uci: best.pv[0], mercy: false, onlyMove: false, winChance: bestWp };
  const temperature = level.id === "adaptive" ? Math.max(0.02, tolerance * 0.6) : level.temperature;

  // Never walk into a forced mate or throw the game away when it was not lost.
  const accepted = usable.filter((l) => bestWp - wp(l) <= tolerance && !(l.mate !== null && l.mate < 0 && !(best.mate !== null && best.mate < 0)));
  if (accepted.length < 2) return { uci: best.pv[0], mercy: false, onlyMove: false, winChance: bestWp };
  const weights = accepted.map((l) => Math.exp(-(bestWp - wp(l)) / Math.max(temperature, 0.001)));
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rng() * total;
  let k = 0;
  for (; k < weights.length - 1; k++) {
    r -= weights[k];
    if (r <= 0) break;
  }
  return { uci: accepted[k].pv[0], mercy: k > 0 && bestWp - wp(accepted[k]) > 0.02, onlyMove: false, winChance: wp(accepted[k]) };
}
