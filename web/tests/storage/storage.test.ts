// Local persistence and the last-writer-wins merge behind cross-device sync.
import "fake-indexeddb/auto";

import { beforeEach, describe, expect, it } from "vitest";

import { analyzeGameTactics } from "../../src/domain/tactics";
import { parsePgnText } from "../../src/domain/pgn";
import { deleteGame, getGame, getSetting, listAllGameRecords, listGames, putGames, resetDbConnection, setSetting } from "../../src/storage/db";
import { fromStoredGame, toStoredGame } from "../../src/storage/rows";

const PGN = `[Event "Test"]\n[White "Me"]\n[Black "Opp"]\n[Result "1-0"]\n[TimeControl "180+2"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0\n`;

beforeEach(async () => {
  await resetDbConnection();
  await new Promise<void>((resolve) => {
    const r = indexedDB.deleteDatabase("schach-analyse");
    r.onsuccess = r.onerror = r.onblocked = () => resolve();
  });
});

describe("rows", () => {
  it("round-trips a game and derives speed, termination and status", () => {
    const game = parsePgnText(PGN)[0];
    const row = toStoredGame(game);
    expect(row.id).toBe(game.game_id);
    expect(row.speed_category).toBe("Blitz");
    expect(row.termination_mode).toBeTruthy();
    expect(row.summary_json.analysis_status).toBe("not_started");
    // Unanalysed games skip the tactics replay (bulk-import performance).
    expect(row.summary_json.white?.tactics).toBeUndefined();
    const back = fromStoredGame(row);
    expect(back.moves.map((m) => m.san)).toEqual(game.moves.map((m) => m.san));
    expect(back.metadata.headers.White).toBe("Me");
  });

  it("stores tactics once moves are analysed", () => {
    const game = parsePgnText(PGN)[0];
    game.moves.forEach((m) => {
      m.eval_before_cp = 0;
      m.classification = "Best";
    });
    const row = toStoredGame(game);
    expect(row.summary_json.white?.tactics).toEqual(analyzeGameTactics(row.moves_json, "white", "1-0", "Blitz"));
  });
});

describe("IndexedDB storage", () => {
  it("lists live games newest first and keeps tombstones for sync", async () => {
    const a = { ...toStoredGame(parsePgnText(PGN)[0], 100), id: "a" };
    const b = { ...toStoredGame(parsePgnText(PGN)[0], 200), id: "b" };
    await putGames([a, b]);
    expect((await listGames()).map((g) => g.id)).toEqual(["b", "a"]);
    await deleteGame("a");
    expect(await getGame("a")).toBeUndefined();
    expect((await listGames()).map((g) => g.id)).toEqual(["b"]);
    const tomb = (await listAllGameRecords()).find((g) => g.id === "a")!;
    expect(tomb.deleted).toBe(true);
    expect(tomb.moves_json).toEqual([]);
  });

  it("keeps the in-memory game list in step with saves and deletes", async () => {
    const a = { ...toStoredGame(parsePgnText(PGN)[0], 100), id: "a" };
    await putGames([a]);
    const first = await listGames();
    // Unchanged data is served from memory: same objects, no new read.
    expect(await listGames()).toBe(first);
    await putGames([{ ...first[0], opening: "Scholar's Mate" }]);
    const second = await listGames();
    expect(second[0]).not.toBe(first[0]);
    expect(second[0].opening).toBe("Scholar's Mate");
    expect((await getGame("a"))?.opening).toBe("Scholar's Mate");
    // A fresh connection reads the same state back from IndexedDB.
    await resetDbConnection();
    expect((await listGames())[0].opening).toBe("Scholar's Mate");
    await deleteGame("a");
    expect(await listGames()).toEqual([]);
  });

  it("sorts by date played, not by import order", async () => {
    const played = (id: string, ts: number, date?: string, time?: string) => {
      const head = date ? `[Date "${date}"]\n${time ? `[UTCDate "${date}"]\n[UTCTime "${time}"]\n` : ""}` : "";
      return { ...toStoredGame(parsePgnText(head + PGN)[0], ts), id, source: "chesscom" };
    };
    // Archives arrive oldest first, so the import timestamps run the wrong way.
    await putGames([
      played("old", 300, "2026.03.01"),
      played("evening", 200, "2026.05.02", "20:15:00"),
      played("morning", 100, "2026.05.02", "08:10:00"),
      played("undated", Date.UTC(2026, 5, 1) / 1000),
    ]);
    // An undated game sits at its import (here after all the others), then newest played first.
    expect((await listGames()).map((g) => g.id)).toEqual(["undated", "evening", "morning", "old"]);
  });

  it("puts a dated game at the top once it has just been analysed", async () => {
    const played = (id: string, ts: number, date: string, analysedAt?: number) => {
      const row = toStoredGame(parsePgnText(`[Date "${date}"]\n` + PGN)[0], ts);
      return { ...row, id, summary_json: { ...row.summary_json, analysed_at: analysedAt } };
    };
    await putGames([played("recent", 100, "2026.11.20"), played("pasted", 200, "2019.01.05", 1_800_000_000)]);
    expect((await listGames()).map((g) => g.id)).toEqual(["pasted", "recent"]);
  });

  it("sorts a correspondence game by when it ended, not when it started", async () => {
    const game = (id: string, start: string, end?: string) => {
      const head = `[UTCDate "${start}"]\n[UTCTime "10:00:00"]\n${end ? `[EndDate "${end}"]\n[EndTime "09:00:00"]\n` : ""}`;
      return { ...toStoredGame(parsePgnText(head + PGN)[0], 1), id, source: "chesscom" };
    };
    await putGames([
      game("blitz-today", "2026.11.20"),
      game("daily-started-early", "2026.10.01", "2026.11.22"),
      game("blitz-old", "2026.11.01"),
    ]);
    expect((await listGames()).map((g) => g.id)).toEqual(["daily-started-early", "blitz-today", "blitz-old"]);
  });

  it("persists settings with a fallback", async () => {
    expect(await getSetting("usernames", ["x"])).toEqual(["x"]);
    await setSetting("usernames", ["Me"]);
    expect(await getSetting("usernames", [])).toEqual(["Me"]);
  });
});
