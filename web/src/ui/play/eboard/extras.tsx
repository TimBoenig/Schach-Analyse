// The fun extras of a game at the board, shared by the two-player screen and the
// game against the computer: settings, evaluation bar, the rating that pops up
// after a move (with a light show on the real board), and the board status line.
import { useEffect, useState } from "preact/hooks";
import { Chess } from "chess.js";

import { flashLeds, flashSquares } from "../../../app/eboard";
import { lineScoreWhite } from "../../../domain/analyzer";
import { isBigMoment } from "../../../domain/eboard/duel";
import { waveLeds } from "../../../domain/eboard/sync";
import { getWinProbability } from "../../../domain/math";
import type { MoveData } from "../../../domain/types";
import { t } from "../../../i18n";
import { BrilliantFx } from "../../BrilliantFx";
import { badgeFor, classLabel, formatEval } from "../../labels";
import { usePositionLines } from "../../useLive";
import type { BoardSync } from "./useBoardSync";

export interface FunPrefs {
  evalBar: boolean;
  /** Rating after each move: off, only big moments (brilliant, blunder …), or every move. */
  ratings: "off" | "big" | "all";
  /** After a move, the better move as an arrow. */
  bestMove: boolean;
  /** Lifting a piece shows its good squares: off, 3 times per player, or always. */
  assist: "off" | "3" | "all";
  /** The opponent's threat as a red arrow. */
  threats: boolean;
  /** Points per move rating, the better player wins on points too. */
  points: boolean;
  /** Light show on the real board for brilliant moves and blunders. */
  lightShow: boolean;
}

const KEY = "schach.eboard.fun";
export const DEFAULT_FUN: FunPrefs = { evalBar: true, ratings: "all", bestMove: false, assist: "off", threats: false, points: true, lightShow: true };

export function loadFun(): FunPrefs {
  try {
    return { ...DEFAULT_FUN, ...(JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<FunPrefs> | null) };
  } catch {
    return DEFAULT_FUN;
  }
}

export function saveFun(p: FunPrefs): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // Not kept.
  }
}

/** Evaluation of `fen` for the bar: White's winning chance and the label ("+1.4", "#3"). */
export function useEval(fen: string, on: boolean): { wc: number | null; label: string } {
  const { lines } = usePositionLines(on ? fen : null, 2);
  const board = new Chess(fen);
  if (board.isCheckmate()) return { wc: board.turn() === "w" ? 0 : 1, label: "#" };
  if (board.isGameOver()) return { wc: 0.5, label: "½" };
  const score = lines[0] ? lineScoreWhite(fen, lines[0]) : null;
  return score ? { wc: getWinProbability(score.cp, score.mate), label: formatEval(score.cp, score.mate) } : { wc: null, label: "…" };
}

/** Whether a rating is shown at all under the chosen setting. */
export const showsRating = (prefs: FunPrefs, v: MoveData | null | undefined): v is MoveData =>
  Boolean(v?.classification) && (prefs.ratings === "all" || (prefs.ratings === "big" && isBigMoment(v!.classification)));

/**
 * The rating of the newest move, popping up over the board for a moment, with a
 * light show on the real board. Every move is celebrated once.
 */
export function RatingPop({ verdict, prefs, flipped, board }: { verdict: MoveData | null | undefined; prefs: FunPrefs; flipped: boolean; board: boolean }) {
  const [shown, setShown] = useState<MoveData | null>(null);
  const key = verdict ? `${verdict.fen_before}|${verdict.uci}` : null;
  useEffect(() => {
    if (!showsRating(prefs, verdict)) return;
    setShown(verdict);
    const c = verdict.classification;
    if (board && prefs.lightShow) {
      if (c === "Brilliant" || c === "Great") flashLeds(waveLeds(), 2200);
      else if (c === "Blunder" || c === "Miss") flashSquares([verdict.uci.slice(2, 4)], 1600);
    }
    const id = window.setTimeout(() => setShown(null), c === "Brilliant" ? 2600 : 1700);
    return () => window.clearTimeout(id);
  }, [key]);
  if (!shown) return null;
  if (shown.classification === "Brilliant") return <BrilliantFx square={shown.uci.slice(2, 4)} flipped={flipped} />;
  const badge = badgeFor(shown.classification);
  return (
    <div class={`eb-pop cls-${shown.classification.toLowerCase()}`} aria-live="polite">
      {badge && <img src={badge} alt="" />}
      <span>{classLabel(shown.classification)}</span>
    </div>
  );
}

/** One line on what the real board needs from the person, or nothing while all is well. */
export function boardStatus(sync: BoardSync, atStart: boolean): string | null {
  if (!sync.on || !sync.read || sync.read.kind === "same" || sync.read.kind === "move") return null;
  if (sync.behind && atStart) return t("Stelle die Grundstellung auf: die blinkenden Felder stimmen noch nicht.");
  if (sync.behind) return t("Führe den Zug auf dem Brett aus, die Lichter zeigen ihn.");
  if (sync.wrong) return t("Das Brett stimmt nicht mit der Partie überein. Stelle die blinkenden Felder richtig.");
  return null;
}
