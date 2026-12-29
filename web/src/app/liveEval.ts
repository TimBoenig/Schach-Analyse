// Live engine evaluation for positions the player sets up or tries on the board.
// Runs on the training engine's worker, so a batch analysis in the background
// (for example right after an import) never delays the answer.
import { pvToSan } from "../domain/analyzer";
import { explainMove } from "../domain/explain";
import { judgeMove, terminalScore, whiteScore } from "../domain/live";
import type { MoveData, PvLine } from "../domain/types";
import { createEngineWorker, UciEngine } from "../engine/uci";
import { getTrainingEngine } from "./trainingEngine";

// One step deeper than the "Normal" analysis: a single position may take a moment longer.
export const LIVE_LIMITS = { depth: 13, movetimeMs: 1000, multiPv: 2 };

const lines = new Map<string, Promise<PvLine[]>>();
const verdicts = new Map<string, Promise<TriedMove | null>>();
// Bounded so a long session of free play does not grow memory without end.
const MAX_CACHE = 400;

function remember<T>(map: Map<string, T>, key: string, value: T): T {
  if (map.size >= MAX_CACHE) map.delete(map.keys().next().value as string);
  map.set(key, value);
  return value;
}

/** Engine lines (side-to-move scores, SAN filled in) for a position, cached per FEN. */
export function positionLines(fen: string, multiPv = LIVE_LIMITS.multiPv, limits = LIVE_LIMITS): Promise<PvLine[]> {
  const key = `${fen}|${multiPv}|${limits.depth}|${limits.movetimeMs}`;
  const hit = lines.get(key);
  if (hit) return hit;
  const p = getTrainingEngine()
    .analyse(fen, { ...limits, multiPv })
    .then((res) => res.map((l) => ({ ...l, pv_san: pvToSan(fen, l.pv) })))
    .catch(() => {
      lines.delete(key);
      return [] as PvLine[];
    });
  return remember(lines, key, p);
}

/** A judged move plus the engine's best answer to it, for showing a refutation on the board. */
export type TriedMove = MoveData & { reply_pv: string[] };

/** Classifies a move tried in `fenBefore` (cached), e.g. "Exzellent" or "Fehler". */
export function judgeTried(fenBefore: string, uci: string, fenAfter: string, multiPv = LIVE_LIMITS.multiPv, limits = LIVE_LIMITS): Promise<TriedMove | null> {
  const key = `${fenBefore}|${uci}|${multiPv}|${limits.depth}|${limits.movetimeMs}`;
  const hit = verdicts.get(key);
  if (hit) return hit;
  const p = (async () => {
    const parent = await positionLines(fenBefore, multiPv, limits);
    if (!parent.length) return null;
    const child = terminalScore(fenAfter) ? [] : await positionLines(fenAfter);
    const after = terminalScore(fenAfter) ?? whiteScore(fenAfter, child[0]);
    const move = after ? judgeMove(fenBefore, uci, parent, after) : null;
    if (!move) return null;
    // Concrete reasons (fork, stopped threat, hanging piece, mate) instead of a bare percentage.
    const reasons = explainMove({
      fenBefore,
      uci,
      bestPv: parent[0]?.pv ?? [],
      replyPv: child[0]?.pv ?? [],
      mateBefore: move.eval_before_mate,
      mateAfter: move.eval_after_mate,
      classification: move.classification,
      winBefore: fenBefore.split(" ")[1] !== "b" ? move.win_chance_before : 1 - move.win_chance_before,
      winAfter: fenBefore.split(" ")[1] !== "b" ? move.win_chance_after : 1 - move.win_chance_after,
    });
    if (reasons.length) move.explanation = reasons.join(" ");
    return { ...move, reply_pv: child[0]?.pv ?? [] };
  })();
  // An engine hiccup is no verdict: ask again the next time the move is shown.
  void p.then((v) => v || verdicts.delete(key));
  return remember(verdicts, key, p);
}

let boardEngine: UciEngine | null = null;

/**
 * Deep analysis for the free board: searches `fen` until `depth` (null = until stopped)
 * and reports the growing lines. Own worker, so the quick move verdicts never wait on it.
 * Returns the stop function.
 */
export function watchPosition(fen: string, multiPv: number, depth: number | null, onLines: (lines: PvLine[], done: boolean) => void): () => void {
  if (boardEngine?.broken) boardEngine.quit();
  if (!boardEngine || boardEngine.broken) {
    boardEngine = new UciEngine(createEngineWorker());
    // A bigger table than the quick engine: long searches revisit positions a lot.
    void boardEngine.setOption("Hash", 64).catch(() => undefined);
  }
  const ctrl = new AbortController();
  const withSan = (ls: PvLine[]) => ls.map((l) => ({ ...l, pv_san: pvToSan(fen, l.pv) }));
  // The engine reports many lines a second; four updates a second keep the panel readable and cheap.
  let shown = 0;
  const progress = (ls: PvLine[]) => {
    if (ctrl.signal.aborted || Date.now() - shown < 250) return;
    shown = Date.now();
    onLines(withSan(ls), false);
  };
  boardEngine
    .analyse(fen, {
      multiPv,
      ...(depth ? { depth } : { infinite: true }),
      signal: ctrl.signal,
      onLines: progress,
    })
    .then(
      (ls) => !ctrl.signal.aborted && onLines(withSan(ls), true),
      () => !ctrl.signal.aborted && onLines([], true),
    );
  return () => ctrl.abort();
}
