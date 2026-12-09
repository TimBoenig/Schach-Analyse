// The summary after the game: accuracy, the best and the most expensive move,
// the theme that cost the most, and one piece of homework for the next game.
import type { Lang } from "../../i18n";
import type { Classification } from "../types";
import { themeName } from "./note";
import { BAND, BEST_MOMENT, CLEAN, HOMEWORK_LEAD, WEAK_THEME, WORST_MOMENT } from "./lines/review";
import { GAME_END } from "./lines/moments";
import { TIPS, type TipTheme } from "./lines/tips";
import { REVIEW_OPENING } from "./lines/theory";
import { listMoves } from "./openings";
import { Picker } from "./pick";
import type { CoachSession, MomentRecord } from "./session";

export type Outcome = "win" | "loss" | "draw" | "resign" | "stalemate";

export interface GameReview {
  outcome: Outcome;
  /** Lucena's closing words on the result. */
  closing: string;
  /** Accuracy of the player, 0..100, null when no move was rated. */
  accuracy: number | null;
  band: "superb" | "strong" | "fair" | "rough" | null;
  verdict: string | null;
  counts: Partial<Record<Classification, number>>;
  best: { text: string; moment: MomentRecord } | null;
  worst: { text: string; moment: MomentRecord } | null;
  weak: { theme: TipTheme; name: string; text: string; count: number } | null;
  homework: string | null;
  /** How the opening went: the name, how long the player stayed in theory, where they left it. */
  opening: { name: string; text: string } | null;
}

export function bandOf(accuracy: number): "superb" | "strong" | "fair" | "rough" {
  return accuracy >= 92 ? "superb" : accuracy >= 80 ? "strong" : accuracy >= 62 ? "fair" : "rough";
}

const POSITIVE_RANK: Partial<Record<Classification, number>> = { Brilliant: 3, Great: 2, Best: 1 };

/** Builds the summary. A game of fewer than three rated moves gets only the closing words. */
export function reviewGame(session: CoachSession, outcome: Outcome, picker: Picker, lang: Lang): GameReview {
  const closing = picker.line(`end:${outcome}`, GAME_END[outcome], lang) ?? "";
  const accuracy = session.accuracy();
  const enough = session.moments.length >= 3;
  const band = accuracy !== null && enough ? bandOf(accuracy) : null;
  const verdict = band ? picker.line(`band:${band}`, BAND[band], lang) : null;

  // The best moment: the highest rating, then the biggest gain; the worst: the biggest loss, if it was an error.
  const rated = session.moments;
  const bestMoment = [...rated].sort((a, b) => (POSITIVE_RANK[b.classification] ?? 0) - (POSITIVE_RANK[a.classification] ?? 0) || b.gain - a.gain)[0];
  const worstMoment = [...rated].sort((a, b) => b.loss - a.loss)[0];
  const best = enough && bestMoment && (POSITIVE_RANK[bestMoment.classification] ?? 0) >= 2
    ? { moment: bestMoment, text: picker.line("review:best", BEST_MOMENT, lang, { san: bestMoment.san, n: bestMoment.moveNumber }) ?? "" }
    : null;
  const worst = enough && worstMoment && worstMoment.loss >= 0.1
    ? { moment: worstMoment, text: picker.line("review:worst", WORST_MOMENT, lang, { san: worstMoment.san, n: worstMoment.moveNumber }) ?? "" }
    : null;

  const top = session.weakThemes()[0];
  let weak: GameReview["weak"] = null;
  let homework: string | null = null;
  if (enough && top && top.theme !== "positional") {
    const name = themeName(top.theme, lang);
    weak = { theme: top.theme, name, count: top.count, text: picker.line("review:weak", WEAK_THEME, lang, { theme: name }) ?? "" };
    const tip = picker.line(`tip:${top.theme}`, TIPS[top.theme], lang);
    const lead = picker.line("review:lead", HOMEWORK_LEAD, lang);
    homework = tip && lead ? `${lead} ${tip}` : tip;
  } else if (enough && accuracy !== null && accuracy < 92) {
    weak = null;
    const clean = picker.line("review:clean", CLEAN, lang);
    homework = clean;
  }

  let opening: GameReview["opening"] = null;
  const name = session.openingName;
  if (name && session.bookMoves >= 2) {
    const left = session.leftAt;
    const params = { name, n: session.bookMoves, m: left?.moveNumber ?? 0, san: left?.san ?? "", book: left ? listMoves(left.expected, lang) : "" };
    const kind = !left || !left.expected.length ? "stayed" : left.moveNumber <= 4 ? "early" : "left";
    const text = picker.line(`review:opening:${kind}`, REVIEW_OPENING[kind], lang, params);
    if (text) opening = { name, text };
  }

  return { outcome, closing, accuracy, band, verdict, counts: { ...session.counts }, best, worst, weak, homework, opening };
}
