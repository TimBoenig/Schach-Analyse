import { Chess } from "chess.js";
import { describe, expect, it } from "vitest";

import { buildPlayerProfile, extractFeatures, MoveEvent, type SkillScore } from "../../src/domain/profile";
import { equivalentMoves } from "../../src/domain/profile/features";
import {
  BASIC_ENDGAMES,
  buildDailyPlan,
  categoryNeeds,
  type Exercise,
  judgePlayout,
  migrateSolved,
  type PlayoutState,
  type ProgressMap,
  puzzleCategory,
  puzzleOfTheDay,
  recordAttempt,
  refutationLine,
  LIBRARY_DRILLS,
  variedLine,
  bookAlternative,
  libraryContinuation,
  stagePlies,
  OPENING_LIBRARY,
  addDays,
  compareRates,
  playOnStats,
  trainingTrends,
  weeklyRates,
  repertoireDrill,
  streak,
  summarizeTraining,
  logAttempt,
  type TrainingLog,
} from "../../src/domain/training";
import { buildMoves, gameRow, profileGames, PUNISHED } from "../profile/fixtures";

const TODAY = "2026-10-21";

function event(over: Partial<MoveEvent>): MoveEvent {
  const m = new MoveEvent(20, 11, "Nf3", "g1f3", "8/8/8/8/8/8/8/K6k w - - 0 1", "Blunder", "middlegame", 0.5, 0.1, "e2e4", 5, 100, false, false, false, 3);
  return Object.assign(m, over);
}

function skill(key: string, score: number, typical: number | null = null): SkillScore {
  return { key, name: key, score, grade: "", detail: "", sample: 20, reliable: true, typical };
}

describe("exercise pool", () => {
  it.each([
    [{ after_opponent_error: true, wp_before: 0.9 }, "chance"],
    [{ classification: "Miss" }, "chance"],
    [{ phase: "endgame", wp_before: 0.9 }, "endgame"],
    [{ phase: "opening" }, "opening"],
    [{ wp_before: 0.8 }, "conversion"],
    [{ wp_before: 0.2 }, "defense"],
    [{}, "blunder"],
  ] as const)("files an error by the situation it happened in (%o)", (over, category) => {
    expect(puzzleCategory(event(over as Partial<MoveEvent>))).toBe(category);
  });

  it("accepts second engine lines that are practically as good as the best", () => {
    expect(
      equivalentMoves([
        { pv: ["e2e4"], cp: 60, mate: null, depth: 16 },
        { pv: ["d2d4"], cp: 35, mate: null, depth: 16 },
      ]),
    ).toEqual(["d2d4"]);
    expect(equivalentMoves([{ pv: ["e2e4"], cp: 300, mate: null, depth: 16 }, { pv: ["d2d4"], cp: 100, mate: null, depth: 16 }])).toEqual([]);
    expect(equivalentMoves([{ pv: ["h5f7"], cp: null, mate: 2, depth: 16 }, { pv: ["h5e8"], cp: null, mate: 4, depth: 16 }])).toEqual(["h5e8"]);
  });

  it("replays the player's main line and corrects the move they usually get wrong", () => {
    // 9 games throw the advantage away with 9. d5, 3 games play the best move there.
    const feats = profileGames(9, 3).map((g) => extractFeatures(g, "white"));
    const drill = repertoireDrill("white", "Italian Game", feats);
    expect(drill).not.toBeNull();
    expect(drill!.moves.slice(0, 4)).toEqual(["e4", "e5", "Nf3", "Nc6"]);
    expect(drill!.correction).toMatchObject({ ply: 16, played_san: "d5", games: 9 });
    expect(drill!.moves).toHaveLength(17);
    expect(drill!.moves[16]).toBe(drill!.correction!.best_san);
    expect(drill!.moves[16]).not.toBe("d5");
  });

  it("needs at least two games per line and three moves of the player", () => {
    const one = [extractFeatures(gameRow("x", buildMoves(PUNISHED)), "white")];
    expect(repertoireDrill("white", "Italian Game", one)).toBeNull();
  });

  it("builds drills and basics even before any game is analyzed", () => {
    const rows = profileGames(0, 3).map((r) => ({ ...r, summary_json: null }));
    const profile = buildPlayerProfile(rows, ["tim"]);
    expect(profile.is_empty).toBe(true);
    const kinds = new Set(profile.exercises.map((e) => e.category));
    expect(kinds).toEqual(new Set(["repertoire", "basics"]));
    expect(profile.exercises.filter((e) => e.category === "basics")).toHaveLength(BASIC_ENDGAMES.length);
  });

  it("keeps exercise ids stable between profile builds", () => {
    const ids = () => buildPlayerProfile(profileGames(4, 2), ["tim"]).exercises.map((e) => e.id);
    expect(ids()).toEqual(ids());
    // Identical fixture games reach the same position: it becomes one puzzle, not four twins.
    expect(ids().filter((id) => /^p:t\d:16$/.test(id))).toHaveLength(1);
  });
});

describe("spaced repetition", () => {
  it("moves a solved exercise up a box and a missed one back to tomorrow", () => {
    let p: ProgressMap = {};
    p = recordAttempt(p, "x", true, TODAY);
    expect(p.x).toEqual({ box: 1, due: "2026-10-22", attempts: 1, solved: 1, last: TODAY });
    p = recordAttempt(p, "x", true, "2026-10-22");
    expect(p.x.due).toBe("2026-10-25");
    p = recordAttempt(p, "x", false, "2026-10-25");
    expect(p.x).toMatchObject({ box: 0, due: "2026-10-26", attempts: 3, solved: 2 });
  });

  it("counts a streak until the first day without training", () => {
    let log: TrainingLog = {};
    for (const d of ["2026-10-17", "2026-10-19", "2026-10-20"]) log = logAttempt(log, d, "blunder", true);
    // Today is still open, so the streak counts from yesterday.
    expect(streak(log, TODAY)).toBe(2);
    log = logAttempt(log, TODAY, "chance", false);
    expect(streak(log, TODAY)).toBe(3);
    expect(log[TODAY].by_category).toEqual({ chance: [1, 0] });
  });

  it("carries over puzzles solved with the old training page", () => {
    const p = migrateSolved({ "g1:12": true, "g2:4": false }, {}, TODAY);
    expect(Object.keys(p)).toEqual(["p:g1:12"]);
    expect(p["p:g1:12"].box).toBe(1);
  });

  it("summarises the last seven days for the progress page", () => {
    let log: TrainingLog = {};
    log = logAttempt(log, "2026-10-14", "blunder", true); // 8 days ago: outside the week
    log = logAttempt(log, "2026-10-15", "blunder", true);
    log = logAttempt(log, TODAY, "blunder", false);
    const s = summarizeTraining([], {}, log, TODAY);
    expect(s.week).toEqual({ done: 2, correct: 1 });
  });
});

function pool(): Exercise[] {
  const puzzles = (cat: Exercise["category"], n: number): Exercise[] =>
    Array.from({ length: n }, (_, i) => ({
      id: `${cat}-${i}`,
      kind: "puzzle",
      category: cat,
      title: "",
      fen: "",
      solution: "e2e4",
      solution_san: "e4",
      accept: ["e2e4"],
      line_san: [],
      prompt: "",
      game_id: "g",
      ply_index: i,
      move_label: "",
      played_san: "",
      classification: "Blunder",
      phase: "middlegame",
      wp_before: 0.5,
      wp_loss: 0.3,
      opponent: "",
      date: "",
    }));
  return [...puzzles("blunder", 30), ...puzzles("chance", 30), ...puzzles("endgame", 30), ...puzzles("defense", 30)];
}

describe("position of the day", () => {
  it("stays the same all day, changes over days and skips mastered puzzles while others are open", () => {
    const all = pool();
    const today = puzzleOfTheDay(all, {}, TODAY);
    expect(today?.kind).toBe("puzzle");
    // Same day, any order of the pool (another device builds it differently).
    expect(puzzleOfTheDay([...all].reverse(), {}, TODAY)?.id).toBe(today?.id);
    const week = new Set(["2026-10-22", "2026-10-23", "2026-10-24", "2026-10-25", "2026-10-26"].map((d) => puzzleOfTheDay(all, {}, d)?.id));
    expect(week.size).toBeGreaterThan(1);

    const two = all.slice(0, 2);
    const mastered: ProgressMap = { [two[0].id]: { box: 5, due: "2027-01-01", attempts: 5, solved: 5, last: TODAY } };
    expect(puzzleOfTheDay(two, mastered, TODAY)?.id).toBe(two[1].id);
    // Everything mastered: still a puzzle rather than an empty card.
    mastered[two[1].id] = mastered[two[0].id];
    expect(puzzleOfTheDay(two, mastered, TODAY)).not.toBeNull();
    expect(puzzleOfTheDay([], {}, TODAY)).toBeNull();
  });
});

const SKILLS = [skill("safety", 25, 55), skill("tactics", 60, 55), skill("endgame", 45, 50), skill("defense", 85, 50)];

describe("daily plan", () => {
  it("spends most of the time on the weakest area and keeps a strength sharp", () => {
    const plan = buildDailyPlan({ skills: SKILLS, patterns: [], pool: pool(), progress: {}, prefs: { minutes: 30, focus: "auto" }, today: TODAY });
    expect(plan.blocks.map((b) => b.category)).toEqual(["blunder", "endgame", "defense"]);
    expect(plan.blocks[0].minutes).toBeGreaterThan(plan.blocks[1].minutes);
    expect(plan.blocks[2].title).toBe("Stärke halten: Zähe Verteidigung");
    const minutes = plan.blocks.reduce((s, b) => s + b.minutes, 0);
    expect(minutes).toBeGreaterThanOrEqual(27);
    expect(minutes).toBeLessThanOrEqual(33);
    expect(plan.headline).toBe("Heute im Fokus: Blunder-Check und Endspiel-Aufgaben");
  });

  it("puts due repetitions first and never repeats an exercise within the day", () => {
    let progress: ProgressMap = {};
    progress = recordAttempt(progress, "chance-3", false, "2026-10-20");
    const plan = buildDailyPlan({ skills: SKILLS, patterns: [], pool: pool(), progress, prefs: { minutes: 20, focus: "auto" }, today: TODAY });
    expect(plan.blocks[0]).toMatchObject({ category: "review", exercise_ids: ["chance-3"] });
    const ids = plan.blocks.flatMap((b) => b.exercise_ids);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("follows a chosen focus and urgent patterns", () => {
    const needs = categoryNeeds(SKILLS, [], "chance");
    expect(needs[0]).toMatchObject({ category: "chance", reason: expect.stringContaining("Schwerpunkt") });
    const pattern = { key: "errors_under_pressure", title: "Fehler unter Druck", text: "", severity: "hoch" as const, value: 0, examples: [] };
    const withPattern = categoryNeeds(SKILLS, [pattern], "auto").find((n) => n.category === "defense")!;
    const without = categoryNeeds(SKILLS, [], "auto").find((n) => n.category === "defense")!;
    expect(withPattern.need).toBeGreaterThan(without.need);
  });

  it("never assigns opening drills, even when they are due or the chosen focus", () => {
    const drill: Exercise = { id: "r:white:Italian Game", kind: "repertoire", category: "repertoire", title: "Italian Game", color: "white", opening: "Italian Game", moves: ["e4"], correction: null, games: 5, score_pct: 50 };
    const progress = recordAttempt({}, drill.id, false, "2026-10-20");
    const plan = buildDailyPlan({ skills: SKILLS, patterns: [], pool: [...pool(), drill], progress, prefs: { minutes: 30, focus: "repertoire" }, today: TODAY });
    expect(plan.blocks.flatMap((b) => b.exercise_ids)).not.toContain(drill.id);
  });

  it("is the same plan all day and a different selection tomorrow", () => {
    const input = { skills: SKILLS, patterns: [], pool: pool(), progress: {}, prefs: { minutes: 20, focus: "auto" as const } };
    const a = buildDailyPlan({ ...input, today: TODAY });
    expect(buildDailyPlan({ ...input, today: TODAY })).toEqual(a);
    expect(buildDailyPlan({ ...input, today: "2026-10-22" }).blocks[0].exercise_ids).not.toEqual(a.blocks[0].exercise_ids);
  });

  it("leaves mastered exercises out of the rotation", () => {
    let progress: ProgressMap = {};
    for (let i = 0; i < 30; i++) {
      for (const day of ["2026-09-01", "2026-09-02", "2026-09-05"]) progress = recordAttempt(progress, `blunder-${i}`, true, day);
    }
    // Box 3 is due again on 2026-09-12, so make them not due by solving once more recently.
    for (let i = 0; i < 30; i++) progress = recordAttempt(progress, `blunder-${i}`, true, "2026-10-20");
    const plan = buildDailyPlan({ skills: SKILLS, patterns: [], pool: pool(), progress, prefs: { minutes: 20, focus: "auto" }, today: TODAY });
    expect(plan.blocks.some((b) => b.category === "blunder")).toBe(false);
  });
});

describe("play-out judging", () => {
  const s = (over: Partial<PlayoutState>): PlayoutState => ({ userMoves: 3, maxMoves: 12, score: { cp: 400, mate: null }, over: null, promoted: false, ...over });
  it.each([
    ["mate", { over: "won" }, true],
    ["mate", { over: "draw" }, false],
    ["hold", { over: "draw" }, true],
    ["win", { score: { cp: 60, mate: null } }, false],
    ["win", { userMoves: 12, score: { cp: 320, mate: null } }, true],
    ["win", { userMoves: 12, score: { cp: 180, mate: null } }, false],
    ["mate", { userMoves: 12 }, false],
    ["promote", { promoted: true, score: { cp: 900, mate: null } }, true],
    ["hold", { score: { cp: -900, mate: null } }, false],
    ["hold", { userMoves: 12, score: { cp: -20, mate: null } }, true],
    ["hold", { score: { cp: null, mate: -3 } }, false],
  ] as const)("%s with %o succeeds: %s", (goal, over, success) => {
    const v = judgePlayout(goal, s(over as Partial<PlayoutState>));
    expect(v.done).toBe(true);
    expect(v.done && v.success).toBe(success);
  });

  it("keeps going while the goal is still open", () => {
    expect(judgePlayout("mate", s({}))).toEqual({ done: false });
    expect(judgePlayout("hold", s({ score: { cp: -100, mate: null } }))).toEqual({ done: false });
  });
});

describe("profile wiring", () => {
  it("lists the newest games with the player's costliest move for the coach", () => {
    const profile = buildPlayerProfile(profileGames(9, 3), ["tim"]);
    expect(profile.recent_games[0].game_id).toBe("c2");
    expect(profile.recent_games.find((g) => g.game_id === "t8")?.worst[0]).toMatchObject({ move: "9. d5", wp_before: 85, wp_after: 25 });
  });
});

describe("refutation line", () => {
  it("plays the tried move, then the punishing replies, and stops at illegal moves or mate", () => {
    // 1.f3 e5 2.g4?? Qh4# : the tried move and the mate are shown, nothing after.
    const fen = "rnbqkbnr/pppp1ppp/8/4p3/8/5P2/PPPPP1PP/RNBQKBNR w KQkq - 0 2";
    const line = refutationLine(fen, "g2g4", ["d8h4", "a2a3"]);
    expect(line.map((s) => [s.san, s.tried])).toEqual([["g4", true], ["Qh4#", false]]);
    expect(line[1]).toMatchObject({ from: "d8", to: "h4" });
    expect(refutationLine(fen, "g2g4", ["e1e8", "d8h4"]).map((s) => s.san)).toEqual(["g4"]);
    expect(refutationLine(fen, "a1a8", [])).toEqual([]);
  });
});

describe("training trends", () => {
  const day = (done: number, correct: number) => ({ done, correct, by_category: { blunder: [done, correct] as [number, number] } });
  it("calls a trend only with enough attempts and a significant change", () => {
    const log: TrainingLog = {};
    for (let i = 0; i < 14; i++) log[addDays(TODAY, -i)] = day(4, 4);
    for (let i = 14; i < 28; i++) log[addDays(TODAY, -i)] = day(4, 2);
    const t = trainingTrends(log, TODAY);
    expect(t.overall).toMatchObject({ direction: "up", delta: 50 });
    expect(t.byCategory.blunder?.direction).toBe("up");
    expect(compareRates([5, 5], [1, 5]).direction).toBe("unknown");
    expect(compareRates([30, 50], [28, 50]).direction).toBe("flat");
  });

  it("sums weekly windows ending today", () => {
    const w = weeklyRates({ [TODAY]: day(10, 7), [addDays(TODAY, -8)]: day(4, 1) }, TODAY, 2);
    expect(w.map((x) => [x.done, x.rate])).toEqual([[4, 25], [10, 70]]);
  });

  it("counts sound, brilliant and weak moves when playing on", () => {
    expect(playOnStats(["Best", "Brilliant", "Mistake", "", "Good"])).toEqual({ moves: 5, sound: 3, brilliant: 1, errors: 1 });
  });
});

describe("opening library", () => {
  it("has legal lines, unique ids and is never part of the daily plan", () => {
    const ids = new Set<string>();
    for (const d of LIBRARY_DRILLS) {
      const b = new Chess();
      for (const san of d.moves) expect(() => b.move(san), `${d.id} ${san}`).not.toThrow();
      expect(d.moves.length).toBeGreaterThanOrEqual(9);
      expect(ids.has(d.id)).toBe(false);
      ids.add(d.id);
    }
    expect(OPENING_LIBRARY.length).toBeGreaterThanOrEqual(41);
    const plan = buildDailyPlan({ skills: SKILLS, patterns: [], pool: [...pool(), ...LIBRARY_DRILLS], progress: {}, prefs: { minutes: 60, focus: "auto" }, today: TODAY });
    expect(plan.blocks.flatMap((b) => b.exercise_ids).some((id) => id.startsWith("lib:"))).toBe(false);
  });

  it("teaches deep theory: the core openings have several variations, 8+ moves deep, each with a strategy note", () => {
    const core = ["italian", "ruy", "scotch", "london", "qgd-white", "english", "sicilian", "french", "caro", "scandi", "e5-black", "kid", "nimzo", "qgd-black", "grunfeld", "vienna", "catalan", "kia", "colle", "trompowsky", "philidor", "alekhine", "modern", "slav-black", "qga-black", "benoni", "queens-indian", "bogo", "sveshnikov", "taimanov", "benko", "budapest", "bishops", "closed-sicilian", "grand-prix", "smith-morra", "ponziani"];
    for (const key of core) {
      const o = OPENING_LIBRARY.find((x) => x.key === key)!;
      expect(o.lines.length, key).toBeGreaterThanOrEqual(2);
      for (const l of o.lines) {
        expect(l.moves.split(" ").length, `${key} ${l.name}`).toBeGreaterThanOrEqual(16);
        expect(l.plan?.length ?? 0, `${key} ${l.name}`).toBeGreaterThan(60);
      }
    }
  });
});

describe("variation tree quiz", () => {
  it("draws the opponent's replies from the opening's tree and keeps every line legal", () => {
    for (const d of LIBRARY_DRILLS) {
      const idx = Number(d.id.split(":")[2]);
      const o = OPENING_LIBRARY.find((x) => x.key === d.library)!;
      const lines = o.lines.map((l) => l.moves.split(" "));
      for (const rng of [() => 0, () => 0.99]) {
        const path = variedLine(d.library!, idx, rng);
        const b = new Chess();
        path.forEach((san, i) => {
          expect(() => b.move(san), `${d.id} ${san}`).not.toThrow();
          expect(lines.some((l) => l.slice(0, i + 1).join(" ") === path.slice(0, i + 1).join(" ")), `${d.id} ply ${i}`).toBe(true);
        });
        expect(path.length).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it("branches where the tree branches and follows the drilled line when the opponent stays in it", () => {
    const italian = LIBRARY_DRILLS.find((d) => d.id === "lib:italian:0")!;
    expect(variedLine("italian", 0, () => 0)).toEqual(italian.moves);
    const other = variedLine("italian", 0, () => 0.99);
    expect(other.slice(0, 5)).toEqual(["e4", "e5", "Nf3", "Nc6", "Bc4"]);
    expect(["Nf6", "Be7"]).toContain(other[5]);
    expect(variedLine("nope", 0)).toEqual([]);
  });
});

describe("progressive opening depth and several good moves", () => {
  it("drills 6 own moves first, 4 more per solved round, always ending on an own move", () => {
    expect(stagePlies(28, true, 0)).toBe(11); // 6 white moves
    expect(stagePlies(28, false, 0)).toBe(12); // 6 black moves
    expect(stagePlies(28, true, 1)).toBe(19);
    expect(stagePlies(28, true, 9)).toBe(28);
    expect(stagePlies(9, true, 0)).toBe(9);
  });

  it("counts another book line's move as right and continues in that line", () => {
    const alt = bookAlternative("white", ["e4", "e5", "Nf3", "Nc6", "Bc4"], "Nf6", "italian");
    expect(alt?.moves.slice(0, 6)).toEqual(["e4", "e5", "Nf3", "Nc6", "Bc4", "Nf6"]);
    // The player's own move: Bb5 after 1.e4 e5 2.Nf3 Nc6 is the Spanish line of the library.
    expect(bookAlternative("white", ["e4", "e5", "Nf3", "Nc6"], "Bb5", "italian")?.moves[4]).toBe("Bb5");
    expect(bookAlternative("white", ["e4", "e5", "Nf3", "Nc6"], "Qh5")).toBeNull();
    expect(bookAlternative("black", ["e4"], "a5")).toBeNull();
    expect(bookAlternative("black", ["e4"], "c6")?.moves[1]).toBe("c6");
  });

  it("continues a short own line with the longest matching library line", () => {
    const c = libraryContinuation("white", ["e4", "e5", "Nf3", "Nc6", "Bc4"]);
    expect(c!.moves.length).toBeGreaterThan(16);
    expect(c!.moves.slice(0, 5)).toEqual(["e4", "e5", "Nf3", "Nc6", "Bc4"]);
    expect(libraryContinuation("white", ["a4", "e5"])).toBeNull();
  });
});
