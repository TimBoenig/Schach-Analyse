// What Lucena remembers about one game: how the player has played so far, which
// kinds of mistakes came up, which tips she already gave. All of it feeds back
// into what she says next, and into the summary at the end.
import { calculateMoveAccuracy, gameAccuracy } from "../math";
import type { Classification } from "../types";
import type { Standing } from "./lines/context";
import type { TipTheme } from "./lines/tips";
import { isError } from "./theme";
import type { Verdict } from "./types";

export interface MomentRecord {
  ply: number;
  moveNumber: number;
  san: string;
  classification: Classification;
  loss: number;
  gain: number;
  theme: TipTheme;
  bestSan: string | null;
}

export class CoachSession {
  readonly moments: MomentRecord[] = [];
  private accuracies: number[] = [];
  private winPercents: number[] = [];
  readonly counts: Partial<Record<Classification, number>> = {};
  readonly themeErrors: Partial<Record<TipTheme, number>> = {};
  /** Consecutive moves rated Good or better; errors reset it. */
  goodStreak = 0;
  /** Consecutive errors. */
  errorStreak = 0;
  /** The rating of the player's previous move. */
  previous: Classification | "" = "";
  hints = 0;
  takebacks = 0;
  /** Moves the player made since a tip was last given. */
  sinceTip = 0;
  /** True while every move so far was an opening-book move. */
  inBook = true;
  /** The opening named last, so each one is named once. */
  openingName: string | null = null;
  /** Moves of the player that stayed in the book. */
  bookMoves = 0;
  /** Where the player left the book, and what theory played instead. */
  leftAt: { moveNumber: number; san: string; expected: string[]; loss: number } | null = null;
  /** Endings Lucena already explained, so each is explained once. */
  readonly endgamesSaid = new Set<string>();
  /** How the game stood when the standing was last said, and the moves since. */
  lastStanding: Standing | null = null;
  sinceStanding = 0;
  private nextId = 1;

  newId(): number {
    return this.nextId++;
  }

  /** A tip was given. */
  tipGiven(): void {
    this.sinceTip = 0;
  }

  /** Records a verdict and updates streaks and theme counts; returns how often this theme went wrong before. */
  record(v: Verdict): { themeBefore: number } {
    const bad = isError(v.classification);
    const themeBefore = this.themeErrors[v.theme] ?? 0;
    this.counts[v.classification] = (this.counts[v.classification] ?? 0) + 1;
    if (bad) {
      this.errorStreak += 1;
      this.goodStreak = 0;
      this.themeErrors[v.theme] = themeBefore + 1;
    } else {
      this.errorStreak = 0;
      this.goodStreak += 1;
    }
    this.sinceTip += 1;
    this.sinceStanding += 1;
    this.accuracies.push(calculateMoveAccuracy(v.winBefore, v.winAfter));
    this.winPercents.push(v.mover === "white" ? v.winAfter : 1 - v.winAfter);
    this.moments.push({
      ply: v.ply,
      moveNumber: v.moveNumber,
      san: v.san,
      classification: v.classification,
      loss: v.loss,
      gain: Math.max(0, v.winAfter - v.winBefore),
      theme: v.theme,
      bestSan: v.bestSan,
    });
    this.previous = v.classification;
    return { themeBefore };
  }

  /** Accuracy of the player so far (0..100), null before the first move. */
  accuracy(): number | null {
    return this.accuracies.length ? gameAccuracy(this.accuracies, this.winPercents) : null;
  }

  /** Average win chance lost per move over the last `n` moves, for adapting the opponent. */
  recentLoss(n = 6): number {
    const last = this.moments.slice(-n);
    return last.length ? last.reduce((s, m) => s + m.loss, 0) / last.length : 0;
  }

  /** Themes the player got wrong, most frequent first. */
  weakThemes(): { theme: TipTheme; count: number }[] {
    return (Object.entries(this.themeErrors) as [TipTheme, number][])
      .map(([theme, count]) => ({ theme, count }))
      .sort((a, b) => b.count - a.count);
  }
}
