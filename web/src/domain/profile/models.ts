// Result structures for the player profile and per-game review
// (port of src/backend/analysis/profile/models.py). All user-visible text is German.

import type { Exercise } from "../training/exercises";
import type { ErrorPatterns } from "./errorPatterns";
import type { DeepInsights } from "./insights";
import type { GameFact } from "./lab";
import type { MoveTally } from "./moves";
import type { OpeningInsights } from "./openings";
import type { StrengthMap } from "./strength";

/** Pointer to a concrete position in a stored game (used for "Beispiel ansehen"). */import type { GameErrorPoint } from "../training/transfer";

export interface GameRef {
  game_id: string;
  ply_index: number; // 0-based index into the move list; -1 = start of game
  label: string;
  detail: string;
}

export interface SkillScore {
  key: string;
  name: string;
  score: number; // 0..100
  grade: string;
  detail: string;
  sample: number;
  /** Games the evidence comes from (moves of one game are not independent). */
  games?: number;
  reliable: boolean;
  /** Score a typical player of the user's rating reaches (null without rating). */
  typical?: number | null;
  /** Where `typical` comes from: the opponents of the same games, or the rough rating table. */
  typical_from?: "opponents" | "table" | null;
  /** Score straight from the measurement, before blending with the prior. */
  raw_score?: number;
  /** Rough ± uncertainty of `score` in points (null without data). */
  margin?: number | null;
}

export interface Insight {
  key: string;
  title: string;
  text: string;
  category: string; // e.g. "Fähigkeit", "Eröffnung", "Farbe", "Bedenkzeit"
  strength: number; // how pronounced the finding is (for sorting)
}

export interface Pattern {
  key: string;
  title: string;
  text: string;
  severity: "hoch" | "mittel" | "niedrig" | "positiv";
  value: number;
  examples: GameRef[];
}

export interface StyleAxis {
  key: string;
  name: string;
  value: number; // 0..100
  low_label: string;
  high_label: string;
  /** Rough 95 % ± uncertainty of `value` in points. */
  margin?: number;
}

/** One style habit of the player beside the opponents of the same games. */
export interface StyleEvidence {
  key: string;
  /** The style axis this signal speaks for. */
  axis: string;
  label: string;
  mine: number;
  opp: number;
  /** 1 = clearly more than the opponents, -1 = clearly less, 0 = no difference beyond chance. */
  side: -1 | 0 | 1;
  games: number;
}

export interface StyleProfile {
  label: string;
  description: string;
  axes: StyleAxis[];
  facts: string[];
  // The fields below came with the finer style reading; profiles cached
  // before it lack them, so readers must allow them to be missing.
  /** Stable id of the type ("attacker", "universal", ...). */
  type_key?: string;
  /** The strongest further side, e.g. "mit langem Atem". */
  subtitle?: string | null;
  /** "clear" = every side of the type well beyond its uncertainty, "tendency" = just over it, "balanced" = no type. */
  certainty?: "clear" | "tendency" | "balanced";
  /** Sentences with the numbers behind the type. */
  reasons?: string[];
  evidence?: StyleEvidence[];
  games?: number;
}

export interface TrainingItem {
  priority: number;
  title: string;
  reason: string;
  steps: string[];
  focus_skill: string;
  examples: GameRef[];
}

/** One game in compact form (player's perspective), for the start page and the export. */
export interface GameDigest {
  game_id: string;
  date: string;
  color: "white" | "black";
  opponent: string;
  user_rating: number | null;
  opp_rating: number | null;
  score: number | null;
  speed: string;
  opening: string;
  accuracy: number | null;
  blunders: number | null;
  mistakes: number | null;
  plies: number;
  termination: string;
  /** The player's two most costly moves (winning chance in percent, player's view). */
  worst: { move: string; classification: string; best: string; wp_before: number; wp_after: number; phase: string }[];
}

export interface OpeningLine {
  name: string;
  eco: string;
  color: string;
  games: number;
  score_pct: number; // (wins + 0.5 * draws) / games
  avg_accuracy: number;
  first_error_move: number | null;
}

export interface PlayerProfile {
  usernames: string[];
  total_games: number;
  analyzed_games: number;
  /** True when no game of the player has been analyzed yet. */
  is_empty: boolean;
  overview: Record<string, any>;
  skills: SkillScore[];
  strengths: Insight[];
  weaknesses: Insight[];
  style: StyleProfile | null;
  patterns: Pattern[];
  openings_best: OpeningLine[];
  openings_worst: OpeningLine[];
  trends: Record<string, any>;
  breakdowns: Record<string, any>;
  training_plan: TrainingItem[];
  /** Exercises from the player's own games plus endgame basics (empty until a game is analyzed). */
  exercises: Exercise[];
  /** Newest games, compact (start page, export). */
  recent_games: GameDigest[];
  /** Every analysed game's error counts, oldest first (training transfer check). */
  error_series: GameErrorPoint[];
  /** Every finished game as a few facts, for the interactive cards (condition finder, blunder cost). */
  facts: GameFact[];
  /** Rating context: current rating, performance and rating-based expectations. */
  rating: RatingContext | null;
  /** Parts of the game as Elo, measured against the opponents (null without enough rated, analysed games). */
  strength: StrengthMap | null;
  /** Error map, timing, tilt and session effects (null until a game is analyzed). */
  deep: DeepInsights | null;
  /** Repertoire and opening quality (null only for an empty profile). */
  openings: OpeningInsights | null;
  /** Every kind of move (Brilliant … Blunder) over all analyzed games (null until one is analyzed). */
  moves: MoveTally | null;
  /** Serious errors grouped by kind (hung piece, allowed fork, ...); null until a game is analyzed. */
  error_patterns: ErrorPatterns | null;
  /** Full aggregated statistics (phases, terminations, clock, tactics) behind the overview. */
  statistics: Record<string, any>;
}

export interface RatingContext {
  /** Most recent rating in the time control the player plays most. */
  rating: number;
  speed: string;
  /** Platform of that rating ("chesscom", "lichess", "file"). */
  source: string;
  /** That rating as the site's Elo number (see fide.ts, same scale as the league). */
  elo: number;
  /** Games with both ratings known (basis for the expectation). */
  rated_games: number;
  /** Rated games left out because the rating was still settling (new account). */
  provisional_games: number;
  /** Rated games on the shown rating's platform and speed (basis for avg_opponent and performance). */
  line_games: number;
  /** Average opponent on the shown rating's platform and speed. */
  avg_opponent: number | null;
  /** Performance rating (Elo curve) on the shown rating's platform and speed. */
  performance: number | null;
  /** Points scored vs. points the Elo formula expected. */
  score: number;
  expected_score: number | null;
  /** Where the "typical" values come from: the opponents of the same games, or the rough table. */
  reference: "opponents" | "estimate";
  /** Analysed games behind the opponents' reference (0 for the table). */
  reference_games: number;
  /** Reference accuracy (opponents' average, else table estimate) vs. the player's. */
  typical_accuracy: number;
  typical_phase_accuracy: Record<string, number>;
}

export interface KeyMoment {
  ply_index: number;
  move_label: string; // e.g. "23... Lxf7"
  by_user: boolean;
  classification: string;
  title: string;
  text: string;
  wp_before: number; // user perspective, 0..1
  wp_after: number;
  best_move_san: string;
}

export interface PhaseReview {
  phase: string;
  name: string;
  accuracy: number | null;
  moves: number;
  errors: number;
  grade: string;
  comment: string;
}

export interface GameReview {
  game_id: string;
  user_color: string;
  headline: string;
  result_text: string;
  accuracy: number;
  opponent_accuracy: number;
  grade: string;
  phases: PhaseReview[];
  key_moments: KeyMoment[];
  positives: string[];
  negatives: string[];
  lessons: string[];
  move_counts: Record<string, number>;
  turning_point: KeyMoment | null;
}
