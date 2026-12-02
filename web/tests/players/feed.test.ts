import { describe, expect, it } from "vitest";

import { buildPlayersFeed, feedSince, nextVisit, VISIT_GAP_S, type FeedMember } from "../../src/domain/players";
import type { RawGame } from "../../src/domain/metrics";

const DAY = 86400;
const NOW = Date.parse("2026-06-30T12:00:00Z") / 1000;

let n = 0;
function game(white: string, black: string, daysAgo: number, result: string, opts: { welo?: number; belo?: number; event?: string } = {}): RawGame {
  const d = new Date((NOW - daysAgo * DAY) * 1000);
  const date = `${d.getUTCFullYear()}.${String(d.getUTCMonth() + 1).padStart(2, "0")}.${String(d.getUTCDate()).padStart(2, "0")}`;
  const time = d.toISOString().slice(11, 19);
  return {
    id: `g${n++}`,
    white,
    black,
    white_elo: opts.welo ?? 1500,
    black_elo: opts.belo ?? 1500,
    result,
    date,
    event: opts.event ?? "Rated blitz game",
    source: "lichess",
    speed_category: "blitz",
    opening: "Sizilianisch",
    pgn: `[UTCDate "${date}"]\n[UTCTime "${time}"]\n\n1. e4 ${result}`,
  } as unknown as RawGame;
}

const members: FeedMember[] = [
  { id: "ich", name: "Du", is_me: true, usernames: ["tim"] },
  { id: "lena", name: "Lena", is_me: false, usernames: ["lena99"] },
  { id: "max", name: "Max", is_me: false, usernames: ["maxi"] },
  { id: "ida", name: "Ida", is_me: false, usernames: ["ida"] },
];

describe("players feed", () => {
  it("counts the week per friend, marks what is new since the last visit and tallies duels from the user's side", () => {
    const games = [
      // Lena: three wins in a row (rating climbing), the newest against the user.
      game("lena99", "tim", 0.5, "1-0", { welo: 1530 }),
      game("lena99", "x", 2, "1-0", { welo: 1515 }),
      game("y", "lena99", 4, "0-1", { belo: 1500 }),
      game("lena99", "z", 20, "0-1", { welo: 1490 }),
      // Max against Lena (shown once in the list, counted for both).
      game("maxi", "lena99", 5, "1/2-1/2"),
      // A bot game stays out completely.
      game("maxi", "lichess AI level 8", 1, "1-0"),
      // Ida last played three weeks ago.
      game("ida", "q", 21, "1-0"),
    ];
    const since = NOW - 1 * DAY;
    const f = buildPlayersFeed(members, games, NOW, since);

    const lena = f.active.find((a) => a.id === "lena")!;
    expect([lena.games, lena.wins, lena.draws, lena.losses, lena.fresh]).toEqual([4, 3, 1, 0, 1]);
    // The draw against Max ends the run: the newest three wins count.
    expect(lena.streak).toEqual({ kind: "win", n: 3 });
    // Four rated Blitz games in the week: last rating 1530 minus the one before the week (1490).
    expect(lena.form?.delta).toBe(40);
    const max = f.active.find((a) => a.id === "max")!;
    expect([max.games, max.draws, max.form]).toEqual([1, 1, null]);
    // Lena is the most active friend; Ida is not active this week but quiet.
    expect(f.active.map((a) => a.id)).toEqual(["lena", "max"]);
    expect(f.quiet).toEqual(["ida"]);

    // Five games in the week, the shared one once, newest first, the bot game left out.
    expect(f.games).toHaveLength(4);
    expect(f.games[0]).toMatchObject({ who: "lena", vs: "ich", score: 1, fresh: true, rating: 1530 });
    expect(f.games.filter((g) => g.vs === "lena" || g.vs === "max")).toHaveLength(1);
    expect(f.fresh).toBe(1);
    // The user lost to Lena.
    expect(f.duels).toEqual([{ id: "lena", name: "Lena", wins: 0, draws: 0, losses: 1 }]);
  });

  it("keeps the same reference during one visit and moves it on after a break", () => {
    const first = nextVisit(null, NOW);
    expect(first).toEqual({ current: NOW, previous: null });
    // No earlier visit: the last week counts as new.
    expect(feedSince(first, NOW)).toBe(NOW - 7 * DAY);
    // A reload an hour later changes nothing.
    expect(nextVisit(first, NOW + 3600)).toBe(first);
    const later = nextVisit(first, NOW + VISIT_GAP_S);
    expect(later).toEqual({ current: NOW + VISIT_GAP_S, previous: NOW });
    expect(feedSince(later, NOW + VISIT_GAP_S)).toBe(NOW);
    // A visit a month ago still only reaches back one week; a clock jump backwards starts over.
    expect(feedSince({ current: NOW, previous: NOW - 30 * DAY }, NOW)).toBe(NOW - 7 * DAY);
    expect(nextVisit({ current: NOW + DAY, previous: null }, NOW)).toEqual({ current: NOW, previous: null });
  });
});
