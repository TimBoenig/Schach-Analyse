// The group's crosstable: every pair's direct games in one grid, like the
// table of a round-robin tournament.
//
// Scores between two players are facts; whether one is truly the stronger in
// a pairing is judged by pairEstimate.

import type { Outcome, RawGame } from "../metrics/models";
import { normalCdf } from "./compare";
import { headToHead, type HeadToHead } from "./h2h";

export interface CrossMember {
  id: string;
  name: string;
  is_me: boolean;
  usernames: string[];
}

export interface CrossCell {
  games: number;
  wins: number;
  draws: number;
  losses: number;
  /** Points of the row player. */
  points: number;
  score_pct: number | null;
  /** Chance that the row player is truly the stronger one in this pairing (null without games). */
  p_row: number | null;
  /** Current run from the row player's view, e.g. three wins in a row (null below two). */
  streak: { kind: Outcome; count: number } | null;
  /** Newest first, from the row player's view (at most five). */
  last: Outcome[];
}

export interface Crosstable {
  members: { id: string; name: string; is_me: boolean }[];
  /** cells[row][col]; null on the diagonal. */
  cells: (CrossCell | null)[][];
  /** Each member's points in all direct games inside the group. */
  totals: { points: number; games: number; score_pct: number | null }[];
  total_games: number;
}

/**
 * A pairing is judged from the pair's own games: A's chance of being truly better is the
 * chance their true score against B is above 50 %.
 */
function pairEstimate(h: Pick<HeadToHead, "games" | "wins" | "draws"> | null | undefined): { a: number; p: number } | null {
  if (!h || !h.games) return null;
  const pts = h.wins + h.draws / 2;
  // +1/+2 keeps a 2:0 from looking certain.
  const p = (pts + 1) / (h.games + 2);
  const se = Math.sqrt((p * (1 - p)) / h.games);
  return { a: (pts / h.games) * 100, p: normalCdf((p - 0.5) / se) };
}

const outcome = (score: number): Outcome => (score === 1 ? "win" : score === 0 ? "loss" : "draw");

function cellOf(h: HeadToHead): CrossCell {
  const last = h.recent.slice(0, 5).map((g) => outcome(g.score));
  let streak: CrossCell["streak"] = null;
  if (h.recent.length) {
    const kind = outcome(h.recent[0].score);
    let count = 0;
    while (count < h.recent.length && outcome(h.recent[count].score) === kind) count++;
    if (count >= 2) streak = { kind, count };
  }
  return {
    games: h.games,
    wins: h.wins,
    draws: h.draws,
    losses: h.losses,
    points: h.wins + h.draws / 2,
    score_pct: h.score_pct,
    p_row: pairEstimate(h)?.p ?? null,
    streak,
    last,
  };
}

const flipOutcome = (o: Outcome): Outcome => (o === "win" ? "loss" : o === "loss" ? "win" : "draw");

function mirror(c: CrossCell): CrossCell {
  return {
    games: c.games,
    wins: c.losses,
    draws: c.draws,
    losses: c.wins,
    points: c.games - c.points,
    score_pct: c.score_pct === null ? null : 100 - c.score_pct,
    p_row: c.p_row === null ? null : 1 - c.p_row,
    streak: c.streak ? { kind: flipOutcome(c.streak.kind), count: c.streak.count } : null,
    last: c.last.map(flipOutcome),
  };
}

/** Every pair's direct games inside the filters (each pair is counted once and mirrored). */
export function buildCrosstable(members: CrossMember[], games: RawGame[], format = "All Formats", date = "All Time"): Crosstable {
  const n = members.length;
  const cells: (CrossCell | null)[][] = members.map(() => new Array<CrossCell | null>(n).fill(null));
  let total = 0;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const c = cellOf(headToHead(games, members[i].usernames, members[j].usernames, format, date));
      cells[i][j] = c;
      cells[j][i] = mirror(c);
      total += c.games;
    }
  }
  const totals = cells.map((row) => {
    const games = row.reduce((s, c) => s + (c?.games ?? 0), 0);
    const points = row.reduce((s, c) => s + (c?.points ?? 0), 0);
    return { points, games, score_pct: games ? (points / games) * 100 : null };
  });
  return { members: members.map(({ id, name, is_me }) => ({ id, name, is_me })), cells, totals, total_games: total };
}
