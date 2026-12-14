import { describe, expect, it } from "vitest";

import { buildDailyPlan, deckGroups, errorDeck, errorSession, type Exercise, newErrors, type ProgressMap, recordAttempt, sessionParts } from "../../src/domain/training";

const TODAY = "2026-12-13";

function puzzle(id: string, date: string, over: Partial<Exercise> = {}): Exercise {
  return {
    id,
    kind: "puzzle",
    category: "blunder",
    title: "",
    fen: "",
    solution: "e2e4",
    solution_san: "e4",
    accept: ["e2e4"],
    line_san: [],
    prompt: "",
    game_id: `g-${id}`,
    ply_index: 1,
    move_label: "",
    played_san: "",
    classification: "Blunder",
    phase: "middlegame",
    wp_before: 0.5,
    wp_loss: 0.3,
    opponent: "",
    date,
    ...over,
  } as Exercise;
}

describe("Fehlerkartei", () => {
  it("brings a missed error back tomorrow and counts it as sitting after three good days", () => {
    const pool = [puzzle("a", "2026.12.01")];
    let p: ProgressMap = recordAttempt({}, "a", false, "2026-12-10");
    expect(errorDeck(pool, p, "2026-12-11")).toMatchObject({ due: 1, learning: 1, mastered: 0 });
    for (const day of ["2026-12-11", "2026-12-12", "2026-12-15"]) {
      expect(errorDeck(pool, p, day).due).toBe(1);
      p = recordAttempt(p, "a", true, day);
    }
    expect(errorDeck(pool, p, "2026-12-15")).toMatchObject({ due: 0, learning: 0, mastered: 1 });
  });

  it("counts new, due and the week ahead, and leaves Lichess puzzles out", () => {
    const pool = [puzzle("a", "2026.12.01"), puzzle("b", "2026.12.02"), puzzle("c", "2026.12.03"), puzzle("lichess", "", { intro: { fen: "", uci: "e7e5" } } as Partial<Exercise>)];
    let p = recordAttempt({}, "a", false, "2026-12-10"); // due 12-11, overdue today
    p = recordAttempt(p, "b", true, "2026-12-13"); // due tomorrow
    const d = errorDeck(pool, p, TODAY);
    expect(d).toMatchObject({ total: 3, fresh: 1, learning: 2, due: 1, mastered: 0 });
    expect(d.forecast.map((f) => f.n)).toEqual([1, 1, 0, 0, 0, 0, 0]);
  });

  it("asks due cards first, then never-asked ones from the newest game", () => {
    const pool = [puzzle("old", "2026.11.01"), puzzle("new", "2026.12.12"), puzzle("due", "2026.10.01")];
    const p = recordAttempt({}, "due", false, "2026-12-01");
    expect(errorSession(pool, p, TODAY, 10)).toEqual(["due", "new", "old"]);
    expect(errorSession(pool, p, TODAY, 2)).toEqual(["due", "new"]);
  });

  it("takes only unseen errors from the last two weeks into the day", () => {
    const pool = [puzzle("x", "2026.12.12"), puzzle("y", "2026-12-11"), puzzle("z", "2026.12.10"), puzzle("old", "2026.11.01")];
    expect(newErrors(pool, {}, TODAY).map((e) => e.id)).toEqual(["x", "y"]);
    expect(newErrors(pool, recordAttempt({}, "x", true, "2026-12-12"), TODAY).map((e) => e.id)).toEqual(["y", "z"]);
  });

  it("puts the newest errors into the daily warm-up even when another area leads", () => {
    const endgame = Array.from({ length: 20 }, (_, i) => puzzle(`e${i}`, "", { category: "endgame" } as Partial<Exercise>));
    const pool = [...endgame, puzzle("fresh", "2026.12.12", { category: "chance" } as Partial<Exercise>)];
    const plan = buildDailyPlan({ skills: [], patterns: [], pool, progress: {}, prefs: { minutes: 10, focus: "endgame" }, today: TODAY });
    expect(plan.blocks[0]).toMatchObject({ key: "errors", category: "review", exercise_ids: ["fresh"] });
    const parts = sessionParts(plan.blocks);
    expect(parts[0]).toMatchObject({ key: "warmup", ids: ["fresh"], sub: "Fehlerkartei: fällig und neu" });
    const ids = plan.blocks.flatMap((b) => b.exercise_ids);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("sorts every card into due, new, learning and sitting, each in practice order", () => {
    const pool = [puzzle("n1", "2026.11.01"), puzzle("n2", "2026.12.01"), puzzle("d1", ""), puzzle("d2", ""), puzzle("l", ""), puzzle("m", "")];
    let p = recordAttempt({}, "d1", false, "2026-12-10"); // due 12-11
    p = recordAttempt(p, "d2", false, "2026-12-05"); // due 12-06, older
    p = recordAttempt(p, "l", true, "2026-12-13"); // box 1, due tomorrow
    for (const day of ["2026-12-01", "2026-12-02", "2026-12-05"]) p = recordAttempt(p, "m", true, day);
    const g = deckGroups(pool, p, TODAY);
    expect(Object.fromEntries(Object.entries(g).map(([k, v]) => [k, v.map((e) => e.id)]))).toEqual({ due: ["d2", "d1"], fresh: ["n2", "n1"], learning: ["l"], mastered: ["m"] });
  });
});
