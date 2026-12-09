// The coach's way to the engine: the same cached live search the free board and
// the side lines use, on the training worker, so a background analysis never
// delays Lucena. `warm` starts a search for the position the player is about to
// face, so by the time they move the rating of that move is almost ready.
import type { EnginePort } from "../domain/coach";
import { positionLines } from "./liveEval";

export const coachPort: EnginePort = {
  lines: (fen, multiPv) => positionLines(fen, multiPv),
};

/** Starts the search for `fen` without waiting for it. */
export function warm(fen: string, multiPv = 3): void {
  void positionLines(fen, multiPv);
}
