// Games list order: imported PGNs and undated games count from their import day.
import { describe, expect, it } from "vitest";

import { finishedDate, playedOtherDay } from "../../src/domain/metrics";
import { sortGames } from "../../src/storage/db";
import type { StoredGame } from "../../src/domain/types";

const T = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d, 12) / 1000;
const g = (id: string, over: Partial<StoredGame>) => ({ id, source: "chesscom", summary_json: {}, ...over }) as StoredGame;

describe("listed at import", () => {
  const chesscom = g("cc", { date: "2026.12.10", pgn: '[UTCDate "2026.12.10"]', timestamp: T(2026, 12, 10) });
  const undated = g("nodate", { source: "file", date: "????.??.??", pgn: '[Date "????.??.??"]', timestamp: T(2026, 12, 11) });
  const oldPgn = g("old", { source: "file", date: "2019.03.04", pgn: '[Date "2019.03.04"]', timestamp: T(2026, 12, 12) });

  it("puts fresh imports on top and lets them slide down behind newer games", () => {
    expect(sortGames([chesscom, undated, oldPgn]).map((x) => x.id)).toEqual(["old", "nodate", "cc"]);
    const later = g("later", { date: "2026.12.20", pgn: '[UTCDate "2026.12.20"]', timestamp: T(2026, 12, 20) });
    expect(sortGames([undated, later, oldPgn]).map((x) => x.id)).toEqual(["later", "old", "nodate"]);
  });

  it("keeps a late-analysed friend game at its played day", () => {
    const friendOld = g("friend", { date: "2026.11.02", pgn: '[UTCDate "2026.11.02"]', timestamp: T(2026, 12, 9), summary_json: { analysed_at: T(2026, 12, 14) } as StoredGame["summary_json"] });
    expect(sortGames([friendOld, chesscom]).map((x) => x.id)).toEqual(["cc", "friend"]);
  });

  it("dates them by the import day and keeps the real day as a hint", () => {
    expect(finishedDate(undated)).toBe("2026.12.11");
    expect(playedOtherDay(undated)).toBeNull();
    expect(finishedDate(oldPgn)).toBe("2026.12.12");
    expect(playedOtherDay(oldPgn)).toBe("2019.03.04");
    expect(playedOtherDay(chesscom)).toBeNull();
  });
});
