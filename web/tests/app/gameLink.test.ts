// The extension's game link: fetched once, stored once, queued only while unanalysed.
import "fake-indexeddb/auto";

import { beforeEach, describe, expect, it, vi } from "vitest";

const PGN = `[Event "Rated Blitz game"]\n[Site "https://lichess.org/AbCd1234"]\n[White "Tim"]\n[Black "Bob"]\n[Result "1-0"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0\n`;
const enqueue = vi.fn();
vi.mock("../../src/app/analysisService", () => ({ enqueue: (...a: unknown[]) => enqueue(...a) }));
vi.mock("../../src/api/lichess", () => ({ LichessAPI: class { getGameById = async (id: string) => (id === "AbCd1234" ? { pgn: PGN } : null); } }));

import { openGameLink } from "../../src/app/gameLink";
import { getSetting, listGames, resetDbConnection } from "../../src/storage/db";

beforeEach(async () => {
  enqueue.mockClear();
  await resetDbConnection();
  await new Promise<void>((resolve) => {
    const r = indexedDB.deleteDatabase("schach-analyse");
    r.onsuccess = r.onerror = r.onblocked = () => resolve();
  });
});

describe("openGameLink", () => {
  it("stores the game once, adds the account and queues it", async () => {
    const link = { site: "lichess", user: "Tim", id: "AbCd1234" } as const;
    const id = await openGameLink(link);
    expect(await openGameLink(link)).toBe(id);
    expect((await listGames()).map((g) => g.id)).toEqual([id]);
    expect(await getSetting("usernames", [])).toEqual(["Tim"]);
    expect(enqueue).toHaveBeenCalledWith([id], { front: true });
  });

  it("says so when the platform has no such game", async () => {
    await expect(openGameLink({ site: "lichess", user: "Tim", id: "Zzzz9999" })).rejects.toThrow(/nicht gefunden/);
  });
});
