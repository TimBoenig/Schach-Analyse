// The engine the bots play with. It has its own worker, apart from the analysis
// queue and from the live evaluation the coach uses, so neither a batch analysis
// nor a verdict ever makes a bot wait (and a bot never delays them).
import type { SearchPlan } from "../domain/bots/types";
import type { PvLine } from "../domain/types";
import { createEngineWorker, EngineFailure, UciEngine } from "../engine/uci";

let engine: UciEngine | null = null;

function playEngine(): UciEngine {
  if (engine?.broken) engine.quit();
  if (!engine || engine.broken) {
    engine = new UciEngine(createEngineWorker());
    void engine.setOption("Hash", 32);
  }
  return engine;
}

/** Warms the engine up (downloads the network once) while the person picks an opponent. */
export function warmUpPlayEngine(): void {
  void playEngine();
}

/** Forgets what the engine remembers of the last game. */
export function newPlayGame(): Promise<void> {
  return playEngine().newGame().catch(() => undefined);
}

/** One search for a bot; ends early when `signal` aborts (the person took a move back or left). */
export async function botSearch(fen: string, plan: SearchPlan, signal: AbortSignal): Promise<PvLine[]> {
  const e = playEngine();
  const stop = () => e.stop();
  signal.addEventListener("abort", stop, { once: true });
  try {
    const lines = await e.analyse(fen, { depth: plan.depth, movetimeMs: plan.movetimeMs, multiPv: plan.multiPv });
    if (signal.aborted) throw new DOMException("aborted", "AbortError");
    return lines;
  } finally {
    signal.removeEventListener("abort", stop);
  }
}

export { EngineFailure };
