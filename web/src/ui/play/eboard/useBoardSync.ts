// Hooks between a game screen and the real board: the connection state, moves
// read from the board, and the lights that guide the person (computer move to
// carry out, squares to correct, help for a lifted piece).
import { useEffect, useMemo, useRef, useState } from "preact/hooks";

import { eboardState, showLights, subscribeEboard, type EboardState } from "../../../app/eboard";
import { boardLights, moveSquares, readBoard, type BoardRead } from "../../../domain/eboard/sync";

export function useEboard(): EboardState {
  const [s, setS] = useState(eboardState);
  useEffect(() => subscribeEboard(() => setS(eboardState())), []);
  return s;
}

/** A move only counts once the board has shown it this long (a piece slid across the board passes other squares). */
const SETTLE_MS = 300;
/** A difference left this long while nobody waits for the board is shown as a mistake. */
const OVERDUE_MS = 1500;

export interface BoardSyncOptions {
  fen: string;
  /** The person at the board is to move: moves are read from it. */
  canMove: boolean;
  onMove: (uci: string) => void;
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

export function useBoardSync({ fen, canMove, onMove, last, assistFor, enabled = true }: BoardSyncOptions): BoardSync {
  const eb = useEboard();
  const on = enabled && eb.status === "on" && eb.real !== null;
  const read = useMemo(() => (on && eb.real ? readBoard(fen, eb.real, canMove) : null), [on, fen, eb.real, canMove]);
  // The last game position the board showed. A position from elsewhere (computer, screen, take-back) leaves the board behind.
  const [synced, setSynced] = useState<string | null>(null);
  const [overdue, setOverdue] = useState(false);
  const moveRef = useRef(onMove);
  moveRef.current = onMove;

  useEffect(() => {
    if (read?.kind === "same" && synced !== fen) setSynced(fen);
  }, [read?.kind, fen]);
  const behind = on && synced !== fen && read?.kind !== "same";

  // A move is taken once it has settled.
  useEffect(() => {
    if (read?.kind !== "move") return;
    const id = window.setTimeout(() => moveRef.current(read.uci), SETTLE_MS);
    return () => window.clearTimeout(id);
  }, [read?.kind === "move" ? read.uci : null, fen]);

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
