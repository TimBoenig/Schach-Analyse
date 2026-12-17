// The fun extras of a game at the board, shared by the two-player screen and the
// game against the computer: settings, evaluation bar, the rating that pops up
// after a move (with a light show on the real board), and the board status line.
import { useEffect, useState } from "preact/hooks";
import { Chess } from "chess.js";

import { flashLeds, flashSquares } from "../../../app/eboard";
import { lineScoreWhite } from "../../../domain/analyzer";
import { isBigMoment } from "../../../domain/eboard/duel";
import { waveLeds, type Reaction } from "../../../domain/eboard/sync";
import { getWinProbability } from "../../../domain/math";
import type { MoveData } from "../../../domain/types";
import { t } from "../../../i18n";
import { BrilliantFx } from "../../BrilliantFx";
import { EvalBar } from "../../EvalBar";
import { IconClose } from "../../icons";
import { badgeFor, classLabel, formatEval } from "../../labels";
import { formatClock } from "../parts";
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
  /** How long the board must stand still before a move counts. */
  reaction: Reaction;
  /** Board mode: the phone shows no board, only a big clock, evaluation and the last move. */
  focus: boolean;
}


const KEY = "schach.eboard.fun";
export const DEFAULT_FUN: FunPrefs = { evalBar: true, ratings: "all", bestMove: false, assist: "off", threats: false, points: true, lightShow: true, reaction: "normal", focus: false };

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
  if (sync.read.kind === "back") return t("Zug wird zurückgenommen …");
  if (sync.behind && atStart) return t("Stelle die Grundstellung auf: die blinkenden Felder stimmen noch nicht.");
  if (sync.behind) return t("Führe den Zug auf dem Brett aus, die Lichter zeigen ihn.");
  if (sync.wrong) return t("Das Brett stimmt nicht mit der Partie überein. Stelle die blinkenden Felder richtig.");
  return null;
}

/** "12." before a White move, "12…" before a Black one. */
export const moveNoOf = (fenBefore: string): string => (Number(fenBefore.split(" ")[5]) || 1) + (fenBefore.split(" ")[1] === "b" ? "…" : ".");

export interface FocusClock {
  name: string;
  /** Time left, or null without a clock for this side. */
  ms: number | null;
  /** This side is to move. */
  active: boolean;
}

/**
 * Board mode: the phone lies beside the real board and shows no board of its own,
 * only what is read from across the table: a big evaluation bar, big clocks and the
 * last move filling the screen. Tapping the cross brings the normal screen back.
 */
export function FocusView({ san, moveNo, verdict, prefs, ev, flipped, clocks, status, result, onClose }: {
  san: string | null;
  /** "12." or "12…" before the move. */
  moveNo: string;
  verdict: MoveData | null | undefined;
  prefs: FunPrefs;
  ev: { wc: number | null; label: string };
  flipped: boolean;
  /** Top and bottom player. */
  clocks: [FocusClock, FocusClock];
  status: string | null;
  /** The game is over: the headline instead of the move. */
  result: string | null;
  onClose: () => void;
}) {
  const rated = showsRating(prefs, verdict) ? verdict : null;
  const badge = rated ? badgeFor(rated.classification) : null;
  const clock = (c: FocusClock, pos: "top" | "bottom") => (
    <div class={`eb-focus-clock ${pos}${c.active ? " active" : ""}${c.ms !== null && c.ms < 10_000 ? " low" : ""}`}>
      <span class="eb-focus-name">{c.name}</span>
      {c.ms !== null && <span class="eb-focus-time">{formatClock(c.ms)}</span>}
    </div>
  );
  return (
    <div class="eb-focus" role="dialog" aria-label={t("Brett-Modus")}>
      <div class="eb-focus-side">
        <button class="btn icon eb-focus-close" onClick={onClose} aria-label={t("Brett auf dem Bildschirm zeigen")} title={t("Brett auf dem Bildschirm zeigen")}>
          <IconClose />
        </button>
        {prefs.evalBar && <EvalBar wc={ev.wc} flipped={flipped} label={ev.label} hold={ev.wc === null} />}
      </div>
      <div class="eb-focus-main">
        {clock(clocks[0], "top")}
        <div class="eb-focus-move" aria-live="polite">
          {result ? (
            <strong class="eb-focus-result">{result}</strong>
          ) : san ? (
            // The key replays the zoom for every new move.
            <div class={`eb-focus-san${rated ? ` cls-${rated.classification.toLowerCase()}` : ""}`} key={moveNo + san}>
              <span class="eb-focus-no">{moveNo}</span>
              <strong>{san}</strong>
              {rated && (
                <span class="eb-focus-rate">
                  {badge && <img src={badge} alt="" />}
                  {classLabel(rated.classification)}
                </span>
              )}
            </div>
          ) : (
            <span class="eb-focus-wait">{t("Zieh auf dem Brett, um zu beginnen.")}</span>
          )}
          {status && <p class="eb-focus-status">{status}</p>}
        </div>
        {clock(clocks[1], "bottom")}
      </div>
    </div>
  );
}
