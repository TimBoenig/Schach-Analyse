import { describe, expect, it } from "vitest";

import type { RawGame } from "../../src/domain/metrics";
import { aheadOf, directRecord, neighbours, passedBy, GOAL_GAMES, LIGA_K, ligaGames, ligaMedals, ligaPlayers, ligaTable, ligaTicker, perfectWeeks, playStreak, seasonOf, sinceVisit, WEEK_BEST, weekCurve, weekDuels, weekEndOf, weekGoals, weekNumber, weekRival, weekStartOf, WIN_MIN, winGain, type LigaMember } from "../../src/domain/players";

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
  const span = (games: ReturnType<typeof game>[], who = "tim") => ligaGames(games, [who]).filter((g) => g.at >= weekStartOf(NOW) && g.at < weekEndOf(NOW));

  it("pays whole points for wins and draws by the player's own level, nothing for a loss", () => {
    const games = [...history("tim"), game("tim", hoursAgo(5), 1), game("tim", hoursAgo(4), 0), game("tim", hoursAgo(3), 0.5), game("tim", hoursAgo(2), 1, 1700), game("tim", hoursAgo(1), 0, 1700), game("tim", hoursAgo(0.5), 1, 600)];
    const week = span(games);
    // 200 points stronger: expected 24 %, so a win brings 15; a far weaker opponent still brings the minimum.
    expect(week.map((g) => g.points)).toEqual([LIGA_K / 2, 0, LIGA_K / 4, 15, 0, WIN_MIN]);
    expect(week[3].opp_rating).toBe(1700);
  });

  it("uses the rating in the game while no level is set", () => {
    const games = [game("tim", hoursAgo(2), 1), game("tim", hoursAgo(1), 1, 1700)];
    expect(span(games).map((g) => g.points)).toEqual([10, 15]);
    const row = ligaTable(ligaPlayers([{ id: "ich", name: "Du", is_me: true, usernames: ["tim"] }], games), weekStartOf(NOW), weekEndOf(NOW))[0];
    expect(row).toMatchObject({ games: 2, wins: 2, points: 25, rank: 1 });
  });

  it("counts only the best games of a week", () => {
    const games = [...Array.from({ length: WEEK_BEST + 2 }, (_, i) => game("tim", hoursAgo(20 - i), 1)), game("tim", hoursAgo(1), 1, 1700)];
    const week = span(games);
    expect(week.filter((g) => g.counts)).toHaveLength(WEEK_BEST);
    // The strong win pushes out a normal one; among equals the earlier games stay.
    expect(week.at(-1)).toMatchObject({ points: 15, counts: true });
    expect(week.at(-2)!.counts).toBe(false);
    const players = ligaPlayers([{ id: "ich", name: "Du", is_me: true, usernames: ["tim"] }], games);
    expect(ligaTable(players, weekStartOf(NOW), weekEndOf(NOW))[0].points).toBe(9 * 10 + 15);
    // Ten games stand: an equal win adds nothing more.
    expect(winGain(players[0], NOW)).toBe(0);
    expect(winGain(ligaPlayers([{ id: "ich", name: "Du", is_me: true, usernames: ["tim"] }], games.slice(0, 3))[0], NOW)).toBe(10);
  });

  it("doubles games against other league members", () => {
    const members: LigaMember[] = [
      { id: "ich", name: "Du", is_me: true, usernames: ["tim"] },
      { id: "lena", name: "Lena", is_me: false, usernames: ["Lena99"] },
    ];
    const games = [game("tim", hoursAgo(2), 1, 1500, { black: "lena99" }), game("tim", hoursAgo(1), 1)];
    const [tim, lena] = ligaPlayers(members, games);
    expect(tim.games.map((g) => [g.points, g.duel])).toEqual([
      [20, true],
      [10, false],
    ]);
    expect(lena.games.map((g) => g.points)).toEqual([0]);
    expect(directRecord(tim, lena)).toEqual({ wins: 1, draws: 0, losses: 0 });
    expect(directRecord(lena, tim)).toEqual({ wins: 0, draws: 0, losses: 1 });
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
    expect(span(games)).toHaveLength(1);
  });

  it("keeps a finished week as it was when later games arrive", () => {
    const games = [...history("tim"), game("tim", hoursAgo(3), 1), game("tim", hoursAgo(2), 1)];
    const before = span(games).map((g) => g.points);
    // Three weeks of wins later, the old week still pays the same.
    const later = [...games, ...Array.from({ length: 12 }, (_, i) => game("tim", -(8 + i), 1))];
    expect(span(later).map((g) => g.points)).toEqual(before);
  });

  it("places everyone who played by points, equal points share a place", () => {
    const members: LigaMember[] = [
      { id: "ich", name: "Du", is_me: true, usernames: ["tim"] },
      { id: "lena", name: "Lena", is_me: false, usernames: ["lena99"] },
      { id: "max", name: "Max", is_me: false, usernames: ["maxi"] },
      { id: "ida", name: "Ida", is_me: false, usernames: ["ida"] },
    ];
    const week = (player: string, scores: (1 | 0.5 | 0)[]) => scores.map((s, i) => game(player, hoursAgo(1 + i), s));
    const games = [...week("tim", [1, 1, 1, 0, 0]), ...week("lena99", [1, 1, 1, 1, 0]), ...week("maxi", [1, 1, 1, 0, 0])];
    const table = ligaTable(ligaPlayers(members, games), weekStartOf(NOW), weekEndOf(NOW));
    expect(table.map((r) => [r.id, r.rank, r.points])).toEqual([
      ["lena", 1, 40],
      ["ich", 2, 30],
      ["max", 2, 30],
      ["ida", null, 0],
    ]);
  });

  it("tells the week as events: joining the race, passing a player, a game among members, an upset, a streak", () => {
    const members: LigaMember[] = [
      { id: "ich", name: "Du", is_me: true, usernames: ["tim"] },
      { id: "lena", name: "Lena", is_me: false, usernames: ["lena99"] },
    ];
    const games = [
      ...history("tim"),
      ...history("lena99"),
      game("lena99", hoursAgo(9), 1),
      // Tim joins with a loss, draws level with Lena, then passes her.
      game("tim", hoursAgo(7), 0),
      game("tim", hoursAgo(6), 1),
      game("tim", hoursAgo(5), 1),
      // Tim beats Lena (one game, in both lists), then a much stronger stranger: four wins running.
      game("tim", hoursAgo(4), 1, 1500, { black: "lena99" }),
      game("tim", hoursAgo(3), 1, 1800),
    ];
    const events = ligaTicker(ligaPlayers(members, games), weekStartOf(NOW), weekEndOf(NOW));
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
    // Last week (4 days ago was its Saturday): Tim five wins, Max four, Lena two. The week before: Tim again ahead of Lena.
    const inWeek = (player: string, daysAgo: number, wins: number) => Array.from({ length: 5 }, (_, i) => game(player, daysAgo + i * 0.01, i < wins ? 1 : 0));
    const games = [...inWeek("tim", 4, 5), ...inWeek("maxi", 4, 4), ...inWeek("lena99", 4, 2), ...inWeek("tim", 11, 3), ...inWeek("lena99", 11, 1), game("tim", hoursAgo(2), 1)];
    const league = (me: string) => ligaPlayers([member("tim", "tim", me === "tim"), member("lena", "lena99", me === "lena"), member("max", "maxi", me === "max")], games);
    // The leader gets the player behind, everyone else the player ahead.
    expect(weekRival(league("tim"), NOW)?.id).toBe("max");
    expect(weekRival(league("lena"), NOW)?.id).toBe("max");
    expect(weekRival(league("max"), NOW)?.id).toBe("tim");

    const [tim, lena, max] = league("tim");
    const duel = weekDuels(tim, lena, NOW);
    expect(duel).toMatchObject({ wins: 2, draws: 0, losses: 0, streak: 2 });
    expect(duel.mine).toMatchObject({ id: "tim", games: 1 });
    expect(duel.theirs).toMatchObject({ id: "lena", games: 0 });
    expect(weekDuels(lena, tim, NOW)).toMatchObject({ wins: 0, losses: 2, streak: -2 });
    // Max did not play the week before: only one duel with him.
    expect(weekDuels(tim, max, NOW)).toMatchObject({ wins: 1, streak: 1 });

    // Medals for last week and the one before (two scorers there), the crown for last week's winner.
    const { medals, crown } = ligaMedals(league("tim"), NOW);
    expect(crown).toEqual(["tim"]);
    expect(medals.get("tim")).toEqual({ gold: 2, silver: 0, bronze: 0 });
    expect(medals.get("max")).toEqual({ gold: 0, silver: 1, bronze: 0 });
    expect(medals.get("lena")).toEqual({ gold: 0, silver: 1, bronze: 1 });
    // Tim played three weeks running, Lena not this week, Max only last week.
    expect([tim, lena, max].map((p) => playStreak(p, NOW))).toEqual([3, 2, 1]);
  });

  it("tells what happened since the last visit and draws the week day by day", () => {
    const member = (id: string, user: string, is_me = false): LigaMember => ({ id, name: id, is_me, usernames: [user] });
    const games = [game("tim", hoursAgo(30), 1), game("lena99", hoursAgo(3), 1), game("lena99", hoursAgo(2), 1), game("lena99", hoursAgo(1), 0)];
    const league = ligaPlayers([member("tim", "tim", true), member("lena", "lena99")], games);
    // Six hours ago Tim led alone; since then Lena played three games and went past.
    expect(sinceVisit(league, NOW - 6 * 3600, NOW)).toEqual([{ id: "lena", games: 3, points: 20, before: null, rank: 1 }]);
    expect(sinceVisit(league, NOW, NOW)).toEqual([]);
    // NOW is a Wednesday: Tim scored on Tuesday, Lena today.
    const curve = weekCurve(league, weekStartOf(NOW));
    expect(curve.find((c) => c.id === "tim")!.days).toEqual([0, 10, 10, 10, 10, 10, 10]);
    expect(curve.find((c) => c.id === "lena")!.days).toEqual([0, 0, 20, 20, 20, 20, 20]);
  });

  it("sets three goals a week and counts perfect weeks", () => {
    const member = (id: string, user: string, is_me = false): LigaMember => ({ id, name: id, is_me, usernames: [user] });
    // The week before last sets the pairing (both in the table of the 30 days before), last week is judged.
    const week = (player: string, daysAgo: number, scores: (1 | 0)[]) => scores.map((s, i) => game(player, daysAgo + i * 0.01, s));
    const games = [...["tim", "lena99"].flatMap(history), ...week("tim", 4, [1, 1, 1, 1, 1, 1, 0]), ...week("lena99", 4, [1, 0, 0, 0, 0]), game("tim", hoursAgo(2), 1), game("tim", hoursAgo(1), 1, 1700)];
    const league = ligaPlayers([member("tim", "tim", true), member("lena", "lena99")], games);
    // NOW lies in ISO week 27: 27 % 3 = 0, the feat is a win against a stronger player.
    const now = weekGoals(league, NOW);
    expect(now.map((g) => [g.kind, g.done])).toEqual([
      ["rival", true],
      ["games", false],
      ["upset", true],
    ]);
    expect(now[0]).toMatchObject({ other: "lena" });
    expect(now[0].have).toBeGreaterThan(0);
    expect(now[1]).toMatchObject({ have: 2, need: GOAL_GAMES });
    // Last week (ISO week 26, 26 % 3 = 2: collect points): ahead of Lena, seven games, 60 points.
    const last = weekGoals(league, NOW - 5 * DAY);
    expect(last.map((g) => [g.kind, g.done])).toEqual([
      ["rival", true],
      ["games", true],
      ["points", true],
    ]);
    expect(perfectWeeks(league, NOW)).toBe(1);
  });

  it("leaves out Daily games, unrated Chess.com games and second copies of a game", () => {
    const site = (id: string) => `[Site "https://lichess.org/${id}"]\n[UTCDate "2026.07.01"]\n[UTCTime "10:00:00"]\n\n1. e4 *`;
    const games = [
      game("tim", hoursAgo(5), 1, 1500, { speed_category: "Daily", time_control: "1/259200" }),
      game("tim", hoursAgo(4), 1, 1500, { source: "chesscom", speed_category: "Rapid", event: "Live Chess", pgn: `[Rated "false"]\n[UTCDate "2026.07.01"]\n[UTCTime "08:00:00"]\n\n1. e4 *` }),
      // One Lichess game stored twice (once by each player's import): it counts once.
      game("tim", hoursAgo(3), 1, 1500, { pgn: site("abcdefgh") }),
      game("tim", hoursAgo(3), 1, 1500, { pgn: `${site("abcdefgh")}\n` }),
    ];
    expect(ligaGames(games, ["tim"]).map((g) => g.points)).toEqual([10]);
  });

  it("finds the neighbours by points when places are shared, and who passed the user", () => {
    // Rows as ligaTable gives them: by points, equal points share a place.
    const row = (id: string, points: number, rank: number | null) => ({ id, name: id, is_me: id === "ich", games: rank ? 1 : 0, wins: 0, draws: 0, losses: 0, points, rank });
    // Anna is listed above the user on the same points: level, not ahead.
    const t1 = [row("ben", 40, 1), row("anna", 30, 2), row("ich", 30, 2), row("cem", 10, 4)];
    const n = neighbours(t1);
    expect(n.above?.id).toBe("ben");
    expect(n.below?.id).toBe("cem");
    expect(n.level.map((r) => r.id)).toEqual(["anna"]);
    expect(aheadOf(t1)).toEqual(["ben"]);
    // Later Anna has more: she passed the user; Ben was ahead before.
    const t2 = [row("ben", 40, 1), row("anna", 34, 2), row("ich", 30, 3), row("cem", 10, 4)];
    expect(passedBy(t2, aheadOf(t1)).map((r) => r.id)).toEqual(["anna"]);
    // Without a game the user is in no race and nobody passed them.
    expect(passedBy([row("anna", 34, 1), row("ich", 0, null)], [])).toEqual([]);
  });
});
