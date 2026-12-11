import { describe, expect, it } from "vitest";

import type { RawGame } from "../../src/domain/metrics";
import { LIGA_K, ligaGames, ligaPlayers, ligaTable, ligaTicker, perfectWeeks, seasonOf, WEEK_MIN_GAMES, weekDuels, weekEndOf, weekGoals, weekNumber, weekRival, weekStartOf, type LigaMember } from "../../src/domain/players";

const DAY = 86400;
// A Wednesday noon (UTC): the same local week in every time zone, hours either way.
const NOW = Date.parse("2026-07-01T12:00:00Z") / 1000;

let n = 0;
/** A Lichess blitz game (its ratings are the common scale already) that ended `daysAgo` before NOW. */
function game(player: string, daysAgo: number, score: 1 | 0.5 | 0, opp = 1500, opts: Partial<RawGame> = {}): RawGame {
  const d = new Date((NOW - daysAgo * DAY) * 1000);
  const date = d.toISOString().slice(0, 10).replace(/-/g, ".");
  return {
    id: `g${n++}`,
    white: player,
    black: `opp${n}`,
    white_elo: 1500,
    black_elo: opp,
    result: score === 1 ? "1-0" : score === 0 ? "0-1" : "1/2-1/2",
    date,
    event: "Rated blitz game",
    source: "lichess",
    speed_category: "Blitz",
    pgn: `[UTCDate "${date}"]\n[UTCTime "${d.toISOString().slice(11, 19)}"]\n\n1. e4 *`,
    ...opts,
  } as unknown as RawGame;
}

/** Ten earlier games at 50 % against 1500: a level of 1500 for this week. */
const history = (player: string) => Array.from({ length: 10 }, (_, i) => game(player, 10 + i, i % 2 ? 1 : 0));
const hoursAgo = (h: number) => h / 24;

describe("Liga-Punkte", () => {
  it("pays like Elo against the player's own level", () => {
    const games = [...history("tim"), game("tim", hoursAgo(5), 1), game("tim", hoursAgo(4), 0), game("tim", hoursAgo(3), 0.5), game("tim", hoursAgo(2), 1, 1700), game("tim", hoursAgo(1), 0, 1700)];
    const week = ligaGames(games, ["tim"]).slice(-5);
    const pts = week.map((g) => g.points!);
    expect(pts[0]).toBeCloseTo(LIGA_K / 2, 1);
    expect(pts[1]).toBeCloseTo(-LIGA_K / 2, 1);
    expect(pts[2]).toBeCloseTo(0, 1);
    // 200 points stronger: expected 24 %, so a win brings about 15 and a loss costs about 5.
    expect(pts[3]).toBeCloseTo(15.2, 0);
    expect(pts[4]).toBeCloseTo(-4.8, 0);
    expect(week[3].opp_rating).toBe(1700);
  });

  it("gives no points before ten earlier games set a level", () => {
    const games = [...history("tim").slice(0, 9), game("tim", hoursAgo(2), 1)];
    expect(ligaGames(games, ["tim"]).at(-1)).toMatchObject({ points: null, expected: null });
    const row = ligaTable(ligaPlayers([{ id: "ich", name: "Du", is_me: true, usernames: ["tim"] }], games), weekStartOf(NOW), weekEndOf(NOW), 1)[0];
    expect(row).toMatchObject({ games: 1, wins: 1, points: 0, no_level: true, rank: null });
  });

  it("leaves out Bullet, bots, casual and unrated games", () => {
    const games = [
      ...history("tim"),
      game("tim", hoursAgo(5), 1, 1500, { speed_category: "Bullet" }),
      game("tim", hoursAgo(4), 1, 1500, { black: "lichess AI level 8" }),
      game("tim", hoursAgo(3), 1, 1500, { event: "Casual blitz game" }),
      game("tim", hoursAgo(2), 1, 1500, { black_elo: null }),
      game("tim", hoursAgo(1), 1),
    ];
    expect(ligaGames(games, ["tim"]).filter((g) => g.at >= weekStartOf(NOW))).toHaveLength(1);
  });

  it("keeps a finished week as it was when later games arrive", () => {
    const games = [...history("tim"), game("tim", hoursAgo(3), 1), game("tim", hoursAgo(2), 1)];
    const before = ligaGames(games, ["tim"]).slice(-2).map((g) => g.points);
    // Three weeks of wins later, the old week still pays the same.
    const later = [...games, ...Array.from({ length: 12 }, (_, i) => game("tim", -(8 + i), 1))];
    const after = ligaGames(later, ["tim"]).filter((g) => g.at >= weekStartOf(NOW) && g.at < weekEndOf(NOW)).map((g) => g.points);
    expect(after).toEqual(before);
  });

  it("places players with enough games by points and lists the others below", () => {
    const members: LigaMember[] = [
      { id: "ich", name: "Du", is_me: true, usernames: ["tim"] },
      { id: "lena", name: "Lena", is_me: false, usernames: ["lena99"] },
      { id: "max", name: "Max", is_me: false, usernames: ["maxi"] },
      { id: "ida", name: "Ida", is_me: false, usernames: ["ida"] },
    ];
    const week = (player: string, scores: (1 | 0.5 | 0)[]) => scores.map((s, i) => game(player, hoursAgo(1 + i), s));
    const games = [
      ...members.flatMap((m) => history(m.usernames[0])),
      ...week("tim", [1, 1, 1, 0, 0]),
      ...week("lena99", [1, 1, 1, 1, 0]),
      ...week("maxi", [1, 1, 1, 0, 0]),
      // Two wins are the best rate but below the threshold: no place.
      ...week("ida", [1, 1]),
    ];
    const table = ligaTable(ligaPlayers(members, games), weekStartOf(NOW), weekEndOf(NOW), WEEK_MIN_GAMES);
    expect(table.map((r) => [r.id, r.rank])).toEqual([
      ["lena", 1],
      ["ich", 2],
      ["max", 2],
      ["ida", null],
    ]);
    expect(table[0].points).toBeCloseTo(30, 0);
    // Every row comes from that player's own games: without Lena the others stay the same.
    const without = ligaTable(ligaPlayers(members.filter((m) => m.id !== "lena"), games), weekStartOf(NOW), weekEndOf(NOW), WEEK_MIN_GAMES);
    expect(without.find((r) => r.id === "ich")!.points).toBe(table.find((r) => r.id === "ich")!.points);
  });

  it("tells the week as events: reaching the table, passing a player, a game among members, an upset, a streak", () => {
    const members: LigaMember[] = [
      { id: "ich", name: "Du", is_me: true, usernames: ["tim"] },
      { id: "lena", name: "Lena", is_me: false, usernames: ["lena99"] },
    ];
    const games = [
      ...history("tim"),
      ...history("lena99"),
      // Lena: a win and a loss put her in the table (two games needed here) at 0 points.
      game("lena99", hoursAgo(9), 1),
      game("lena99", hoursAgo(8), 0),
      // Tim: a loss, then in the table with a win (0 points, level with Lena), then past her.
      game("tim", hoursAgo(7), 0),
      game("tim", hoursAgo(6), 1),
      game("tim", hoursAgo(5), 1),
      // Tim beats Lena (one game, in both lists), then a much stronger stranger: three wins running.
      game("tim", hoursAgo(4), 1, 1500, { black: "lena99" }),
      game("tim", hoursAgo(3), 1, 1800),
    ];
    const events = ligaTicker(ligaPlayers(members, games), weekStartOf(NOW), weekEndOf(NOW), 2);
    expect(events.map((e) => [e.kind, e.who, e.other, e.n])).toEqual([
      ["upset", "ich", null, 0],
      ["streak", "ich", null, 4],
      ["duel", "ich", "lena", 0],
      ["overtake", "ich", "lena", 0],
      ["placed", "ich", null, 0],
      ["placed", "lena", null, 0],
    ]);
  });

  it("cuts weeks on Monday and seasons on the first of the month, in local time", () => {
    const start = new Date(weekStartOf(NOW) * 1000);
    expect([start.getDay(), start.getHours(), start.getMinutes()]).toEqual([1, 0, 0]);
    expect(weekStartOf(weekEndOf(NOW))).toBe(weekEndOf(NOW));
    expect(weekStartOf(weekEndOf(NOW) - 1)).toBe(weekStartOf(NOW));
    const s = seasonOf(NOW);
    expect([new Date(s.from * 1000).getDate(), new Date(s.to * 1000).getDate()]).toEqual([1, 1]);
    expect(s.from <= NOW && NOW < s.to).toBe(true);
  });

  it("numbers weeks the ISO way, across the turn of the year", () => {
    const at = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12).getTime() / 1000;
    expect(weekNumber(at(2026, 12, 11))).toBe(50);
    expect(weekNumber(at(2027, 1, 1))).toBe(53);
    expect(weekNumber(at(2024, 12, 30))).toBe(1);
    expect(weekNumber(at(2026, 3, 29))).toBe(13);
  });

  it("pairs rivals by the table before the week and keeps the record of the week duels", () => {
    const member = (id: string, user: string, is_me = false): LigaMember => ({ id, name: id, is_me, usernames: [user] });
    // Last week (4 days ago was its Saturday): Tim five wins, Max four, Lena two.
    const lastWeek = (player: string, wins: number) => Array.from({ length: 5 }, (_, i) => game(player, 4 + i * 0.01, i < wins ? 1 : 0));
    const games = [...["tim", "lena99", "maxi"].flatMap(history), ...lastWeek("tim", 5), ...lastWeek("maxi", 4), ...lastWeek("lena99", 2), game("tim", hoursAgo(2), 1)];
    const league = (me: string) => ligaPlayers([member("tim", "tim", me === "tim"), member("lena", "lena99", me === "lena"), member("max", "maxi", me === "max")], games);
    // The leader gets the player behind, everyone else the player ahead.
    expect(weekRival(league("tim"), NOW)?.id).toBe("max");
    expect(weekRival(league("lena"), NOW)?.id).toBe("max");
    expect(weekRival(league("max"), NOW)?.id).toBe("tim");

    const [tim, lena] = league("tim");
    const duel = weekDuels(tim, lena, NOW);
    // Last week counts; the weeks of the history have no level yet and are left out.
    expect(duel).toMatchObject({ wins: 1, draws: 0, losses: 0 });
    expect(duel.mine).toMatchObject({ id: "tim", games: 1 });
    expect(duel.theirs).toMatchObject({ id: "lena", games: 0 });
    expect(weekDuels(lena, tim, NOW)).toMatchObject({ wins: 0, losses: 1 });
  });

  it("sets three goals a week and counts perfect weeks", () => {
    const member = (id: string, user: string, is_me = false): LigaMember => ({ id, name: id, is_me, usernames: [user] });
    // The week before last sets the pairing (both in the table of the 30 days before), last week is judged.
    const week = (player: string, daysAgo: number, scores: (1 | 0)[]) => scores.map((s, i) => game(player, daysAgo + i * 0.01, s));
    const games = [...["tim", "lena99"].flatMap(history), ...week("tim", 4, [1, 1, 1, 1, 0]), ...week("lena99", 4, [1, 0, 0, 0, 0]), game("tim", hoursAgo(2), 1), game("tim", hoursAgo(1), 1, 1700)];
    const league = ligaPlayers([member("tim", "tim", true), member("lena", "lena99")], games);
    // NOW lies in ISO week 27: 27 % 3 = 0, the feat is a win against a stronger player.
    const now = weekGoals(league, NOW);
    expect(now.map((g) => [g.kind, g.done])).toEqual([
      ["rival", false],
      ["games", false],
      ["upset", true],
    ]);
    expect(now[0]).toMatchObject({ other: "lena" });
    expect(now[0].have).toBeGreaterThan(0);
    expect(now[1]).toMatchObject({ have: 2, need: WEEK_MIN_GAMES });
    // Last week (ISO week 26, 26 % 3 = 2: collect points): ahead of Lena, five games, +30 points.
    const last = weekGoals(league, NOW - 5 * DAY);
    expect(last.map((g) => [g.kind, g.done])).toEqual([
      ["rival", true],
      ["games", true],
      ["points", true],
    ]);
    expect(perfectWeeks(league, NOW)).toBe(1);
  });
});
