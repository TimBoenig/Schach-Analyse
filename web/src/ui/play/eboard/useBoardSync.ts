// Hooks between a game screen and the real board: the connection state, moves
// read from the board, and the lights that guide the person (computer move to
// carry out, squares to correct, help for a lifted piece).
import { useEffect, useMemo, useRef, useState } from "preact/hooks";

import { eboardState, showLights, subscribeEboard, type EboardState } from "../../../app/eboard";
import { boardLights, moveSquares, REACTION_MS, readBoard, type BoardRead } from "../../../domain/eboard/sync";

export function useEboard(): EboardState {
  const [s, setS] = useState(eboardState);
  useEffect(() => subscribeEboard(() => setS(eboardState())), []);
  return s;
}

/** A difference left this long while nobody waits for the board is shown as a mistake. */
const OVERDUE_MS = 1500;

export interface BoardSyncOptions {
  fen: string;
  /** The person at the board is to move: moves are read from it. */
  canMove: boolean;
  /** `at`: performance.now() when the board first showed the move (the clock stops there, not after the wait). */
  onMove: (uci: string, at: number) => void;
  /**
   * How long the board must stand still before a move counts: a piece slid across the board
   * passes legal squares, and one held just above a square is already seen by the sensors.
   */
  settleMs?: number;
  /** The position a take-back returns to; the board standing there undoes the last move with `onUndo`. */
  undoFen?: string | null;
  onUndo?: () => void;
  /** The last move of the game, which the board may still have to follow. */
  last: { fenBefore: string; uci: string } | null;
  /** Good targets for a piece lifted from `from` (move help), or nothing. */
  assistFor?: (from: string) => string[] | undefined;
  /** False switches the board off for this screen (e.g. the game is over and reviewed). */
  enabled?: boolean;
}

export interface BoardSync {
  on: boolean;
  read: BoardRead | null;
  /** The board does not show the game yet: a move to carry out or squares to correct. */
  behind: boolean;
  /** The board has been different from the game for a while without a reason: squares to correct. */
  wrong: boolean;
}

export function useBoardSync({ fen, canMove, onMove, last, assistFor, enabled = true, settleMs = REACTION_MS.normal, undoFen, onUndo }: BoardSyncOptions): BoardSync {
  const eb = useEboard();
  const on = enabled && eb.status === "on" && eb.real !== null;
  // The last game position the board showed. A position from elsewhere (computer, screen, take-back) leaves the board behind.
  const [synced, setSynced] = useState<string | null>(null);
  // Putting the last move back counts as a take-back only once the board had shown that move
  // (after a move made on screen the board still stands in the old position: no take-back).
  const back = onUndo && synced === fen ? undoFen : null;
  const read = useMemo(() => (on && eb.real ? readBoard(fen, eb.real, canMove, back) : null), [on, fen, eb.real, canMove, back]);
  const [overdue, setOverdue] = useState(false);
  const moveRef = useRef(onMove);
  moveRef.current = onMove;
  const undoRef = useRef(onUndo);
  undoRef.current = onUndo;
  useWakeLock(on);

  useEffect(() => {
    if (read?.kind === "same" && synced !== fen) setSynced(fen);
  }, [read?.kind, fen]);
  const behind = on && synced !== fen && read?.kind !== "same";

  // A move is taken once it has settled: any change on the board (eb.real) starts the wait again.
  useEffect(() => {
    if (read?.kind !== "move") return;
    const at = performance.now();
    const id = window.setTimeout(() => moveRef.current(read.uci, at), settleMs);
    return () => window.clearTimeout(id);
  }, [read?.kind === "move" ? read.uci : null, fen, eb.real]);

  // The last move put back on the board, and left there: take it back in the game too.
  useEffect(() => {
    if (read?.kind !== "back") return;
    const id = window.setTimeout(() => undoRef.current?.(), settleMs);
    return () => window.clearTimeout(id);
  }, [read?.kind, fen, eb.real]);

  // A difference nobody is waiting for becomes a mistake to show after a moment (a lifted piece may wait).
  const diffKey = read?.kind === "diff" ? read.squares.join() : null;
  useEffect(() => {
    setOverdue(false);
    if (!diffKey || behind) return;
    const id = window.setTimeout(() => setOverdue(true), OVERDUE_MS);
    return () => window.clearTimeout(id);
  }, [diffKey, behind]);

  const guide = behind && last ? moveSquares(last.fenBefore, last.uci) : null;
  const assist = read?.kind === "lifted" ? assistFor?.(read.from) : undefined;
  const lights = read ? boardLights({ read, fen, guide, urgent: behind || overdue, assist }) : {};
  const key = JSON.stringify(lights);
  useEffect(() => {
    if (on) showLights(lights);
  }, [key, on]);
  // Leaving the screen leaves the board dark.
  useEffect(() => () => showLights({}), []);

  return { on, read, behind, wrong: on && overdue && !behind };
}

type WakeSentinel = { release: () => Promise<void> };

/** Keeps the screen on while `on` (a game at the real board); taken again when the page comes back. */
export function useWakeLock(on: boolean): void {
  useEffect(() => {
    const wl = (navigator as Navigator & { wakeLock?: { request: (k: "screen") => Promise<WakeSentinel> } }).wakeLock;
    if (!on || !wl) return;
    let lock: WakeSentinel | null = null;
    let done = false;
    const take = () => {
      if (done || document.visibilityState !== "visible") return;
      wl.request("screen").then(
        (l) => (done ? void l.release().catch(() => undefined) : (lock = l)),
        () => undefined, // Refused (battery saver): the screen may go dark, the game goes on.
      );
    };
    take();
    document.addEventListener("visibilitychange", take);
    return () => {
      done = true;
      document.removeEventListener("visibilitychange", take);
      void lock?.release().catch(() => undefined);
    };
  }, [on]);
}
