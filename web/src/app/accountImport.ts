// Imports a player's games from chess.com or Lichess and remembers the name as
// one of "my" names, so the profile picks the games up. Shared by the import
// dialog and the landing page's guided start.
import { importChesscomGames, importLichessGames, type ImportResult } from "../api/import";
import { SKIP_BULLET_KEY } from "../domain/analysisDepth";
import { isBulletGame } from "../domain/metrics";
import { playerUsernames } from "../domain/players";
import { ownChesscomNames, type QuickImportOutcome } from "../domain/quickImport";
import type { GameAnalysis } from "../domain/types";
import { gameExists, getSetting, listGames, setSetting } from "../storage/db";
import { AUTO_ANALYZE_KEY, enqueue } from "./analysisService";
import { AUTO_IMPORT_KEYS, loadPlayers } from "./players";
import { storeImported } from "../storage/rows";
import { track } from "./siteStats";

export type Site = "chesscom" | "lichess";

export interface AccountImportOptions {
  /** chess.com: newest months to fetch (null = all). */
  months?: number | null;
  /** Lichess: newest games to fetch. */
  count?: number;
  signal?: AbortSignal;
  onProgress?: (label: string) => void;
  /** Every stored batch, e.g. to count games while they arrive. */
  onStored?: (games: GameAnalysis[]) => void;
}

export async function importAccount(
  site: Site,
  username: string,
  { months = 3, count = 100, signal, onProgress, onStored }: AccountImportOptions = {},
): Promise<{ result: ImportResult; games: GameAnalysis[] }> {
  const name = username.trim();
  track("import");
  const last = await getSetting<Record<string, string>>("import.lastUser", {});
  await setSetting("import.lastUser", { ...last, [site]: name });
  const games: GameAnalysis[] = [];
  const opts = {
    signal,
    onProgress: (_c: number, _t: number, label: string) => onProgress?.(label),
    onBatch: async (batch: GameAnalysis[]) => {
      games.push(...batch);
      await storeImported(batch);
      onStored?.(batch);
    },
  };
  const result =
    site === "chesscom"
      ? (await importChesscomGames(name, gameExists, months, opts)).result
      : (await importLichessGames(name, gameExists, count, opts)).result;
  // "imported" = the import brought games; tells a failed import from a missing analysis in the dashboard.
  if (result.imported + result.already_known > 0) track("imported");
  const names = await getSetting<string[]>("usernames", []);
  if (name && !names.some((n) => n.toLowerCase() === name.toLowerCase())) await setSetting("usernames", [...names, name]);
  return { result, games };
}

// Two archives: early in a month the current one alone may hold only a game or two.
const QUICK_MONTHS = 2;

/**
 * One click: fetch the newest chess.com games of every own chess.com account
 * (last two monthly archives, already known ones skipped) and queue them for
 * analysis right away (unless queue is false), newest first. Returns null when no chess.com name is
 * known yet, so the caller can open the full import dialog instead.
 */
export async function quickImportChesscom(onProgress: (label: string) => void, skipBullet: boolean, queue = true): Promise<QuickImportOutcome | null> {
  const [last, usernames, players, games] = await Promise.all([
    getSetting<Record<string, string>>("import.lastUser", {}),
    getSetting<string[]>("usernames", []),
    loadPlayers(),
    listGames(),
  ]);
  const names = ownChesscomNames(games, usernames, last.chesscom, players.flatMap(playerUsernames));
  if (!names.length) return null;
  const result: ImportResult = { found: 0, imported: 0, already_known: 0, skipped: [] };
  const fresh: GameAnalysis[] = [];
  const failed: string[] = [];
  let firstError: unknown = null;
  // Least used first: every import remembers its name, so the main account stays the dialog's default.
  for (const name of [...names].reverse()) {
    try {
      const label = names.length > 1 ? (l: string) => onProgress(`${name}: ${l}`) : onProgress;
      const part = await importAccount("chesscom", name, { months: QUICK_MONTHS, onProgress: label });
      result.found += part.result.found;
      result.imported += part.result.imported;
      result.already_known += part.result.already_known;
      result.skipped.push(...part.result.skipped);
      if (part.result.failed_months) result.failed_months = (result.failed_months ?? 0) + part.result.failed_months;
      fresh.push(...part.games);
    } catch (e) {
      firstError ??= e;
      failed.push(e instanceof Error ? e.message : String(e));
    }
  }
  if (failed.length === names.length) throw firstError;
  const ids = fresh.filter((g) => !(skipBullet && isBulletGame(g.metadata))).map((g) => g.game_id);
  if (queue && ids.length) await enqueue(ids, { front: true });
  return { names, result, queued: ids.length, failed };
}

/** App start: the newest games of the own chess.com accounts, when the setting is on (default). */
export async function autoImportOwn(): Promise<void> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return;
  if (!(await getSetting<boolean>(AUTO_IMPORT_KEYS.own, true))) return;
  const [skipBullet, queue] = await Promise.all([getSetting<boolean>(SKIP_BULLET_KEY, false), getSetting<boolean>(AUTO_ANALYZE_KEY, true)]);
  await quickImportChesscom(() => undefined, skipBullet, queue);
}
