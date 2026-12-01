// "Häufigste Fehler": the player's serious errors grouped by pattern (see
// errorMotifs.ts), how often each pattern happens per 100 moves, whether it
// got rarer (later half of the games against the earlier half) and how often
// the opponents of the same games make it. Every verdict passes the evidence
// rules: a minimum number of moves and a significance test.

import { ERROR_MOTIFS, type ErrorMotif } from "./errorMotifs";
import { MIN_ERRORS, ratesDiffer } from "./evidence";
import { type GameFeatures, type MoveEvent, moveLabel, sanForUci } from "./features";

export interface MotifExample {
  game_id: string;
  ply_index: number;
  /** "23. Nf3" / "23... Nf6" */
  move_label: string;
  fen_before: string;
  /** The move played (UCI) and the engine's move instead. */
  uci: string;
  best_uci: string | null;
  best_san: string;
  classification: string;
  opponent: string;
  date: string;
  wp_drop: number;
}

export interface MotifRow {
  key: ErrorMotif;
  count: number;
  /** Share of all serious errors. */
  share: number;
  per_100: number;
  /** Games with at least one error of this kind. */
  games: number;
  early: { count: number; moves: number };
  late: { count: number; moves: number };
  /** -1 = clearly rarer in the later games, 1 = clearly more often, 0 = no tested change. */
  trend: -1 | 0 | 1;
  /** Same pattern in the opponents' moves of the same games (null without analysed opponents). */
  opp_per_100: number | null;
  /** -1 = clearly rarer than the opponents, 1 = clearly more often, 0 = no tested difference. */
  vs_opp: -1 | 0 | 1;
  /** Newest first. */
  examples: MotifExample[];
}

export interface ErrorPatterns {
  /** Serious errors (Mistake, Miss, Blunder) in the analysed games. */
  errors: number;
  /** The player's own moves outside the opening book. */
  moves: number;
  games: number;
  /** Patterns that occur, most frequent first. */
  rows: MotifRow[];
  /** The most frequent concrete pattern, only with enough errors and a clear lead over the next one. */
  top: ErrorMotif | null;
}

const EXAMPLES = 6;

const judged = (f: GameFeatures) => f.moves.filter((m) => !m.is_book && m.classification).length;

function tally(feats: readonly GameFeatures[]): { moves: number; by: Map<ErrorMotif, { f: GameFeatures; m: MoveEvent }[]> } {
  let moves = 0;
  const by = new Map<ErrorMotif, { f: GameFeatures; m: MoveEvent }[]>();
  for (const f of feats) {
    moves += judged(f);
    for (const m of f.moves) {
      if (!m.motif) continue;
      const list = by.get(m.motif) ?? [];
      list.push({ f, m });
      by.set(m.motif, list);
    }
  }
  return { moves, by };
}

function example(f: GameFeatures, m: MoveEvent): MotifExample {
  return {
    game_id: f.game_id,
    ply_index: m.ply_index,
    move_label: moveLabel(m.move_number, f.rec.user_color === "white", m.san),
    fen_before: m.fen_before,
    uci: m.uci,
    best_uci: m.best_move_uci,
    best_san: m.best_move_uci ? sanForUci(m.fen_before, m.best_move_uci) : "",
    classification: m.classification,
    opponent: f.rec.opp_name || "?",
    date: f.date,
    wp_drop: Math.round(m.wp_drop * 1000) / 1000,
  };
}

const playedAt = (f: GameFeatures) => f.played_at ?? 0;

/**
 * Error patterns of the analysed games in `feats`; `opponents` are the
 * opponents' features of the same games (for the fair comparison).
 */
export function buildErrorPatterns(feats: readonly GameFeatures[], opponents: readonly GameFeatures[] = []): ErrorPatterns {
  const analysed = feats.filter((f) => f.analyzed).sort((a, b) => playedAt(a) - playedAt(b));
  const all = tally(analysed);
  const half = Math.floor(analysed.length / 2);
  const early = tally(analysed.slice(0, half));
  const late = tally(analysed.slice(half));
  const opp = opponents.length ? tally(opponents.filter((f) => f.analyzed)) : null;
  const errors = [...all.by.values()].reduce((s, l) => s + l.length, 0);

  const rows: MotifRow[] = ERROR_MOTIFS.filter((k) => all.by.has(k)).map((key) => {
    const list = all.by.get(key)!;
    const e = { count: early.by.get(key)?.length ?? 0, moves: early.moves };
    const l = { count: late.by.get(key)?.length ?? 0, moves: late.moves };
    const trendSign = Math.sign(l.count / Math.max(1, l.moves) - e.count / Math.max(1, e.moves)) as -1 | 0 | 1;
    const oppCount = opp?.by.get(key)?.length ?? 0;
    const oppSign = opp ? (Math.sign(list.length / Math.max(1, all.moves) - oppCount / Math.max(1, opp.moves)) as -1 | 0 | 1) : 0;
    return {
      key,
      count: list.length,
      share: errors ? list.length / errors : 0,
      per_100: all.moves ? (list.length / all.moves) * 100 : 0,
      games: new Set(list.map((x) => x.f.game_id)).size,
      early: e,
      late: l,
      trend: ratesDiffer(l.count, l.moves, e.count, e.moves) ? trendSign : 0,
      opp_per_100: opp && opp.moves ? (oppCount / opp.moves) * 100 : null,
      vs_opp: opp && ratesDiffer(list.length, all.moves, oppCount, opp.moves) ? oppSign : 0,
      examples: [...list]
        .sort((a, b) => playedAt(b.f) - playedAt(a.f) || b.m.ply_index - a.m.ply_index)
        .slice(0, EXAMPLES)
        .map((x) => example(x.f, x.m)),
    };
  });
  rows.sort((a, b) => b.count - a.count || ERROR_MOTIFS.indexOf(a.key) - ERROR_MOTIFS.indexOf(b.key));

  // "Am häufigsten" needs enough errors and a real lead, never a tie decided by
  // order. "Stellungsfehler" is what is left over, not a pattern to name.
  const [first, second] = rows.filter((r) => r.key !== "positional");
  const top = errors >= MIN_ERRORS && first && (!second || first.count > second.count) ? first.key : null;
  return { errors, moves: all.moves, games: analysed.length, rows, top };
}
