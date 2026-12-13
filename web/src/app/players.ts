// Tracked players (opponents and friends): the synced `players` setting and
// loading their games. Their games go into the normal game store; unlike the
// regular import, their usernames are never added to the user's own names.
import { importChesscomGames, importLichessGames, type ImportResult } from "../api/import";
import { getUserColor } from "../domain/metrics";
import { parsePlayers, playerId, playerUsernames, rankedFriends, type PlayerAccount, type TrackedPlayer } from "../domain/players";
import type { GameAnalysis } from "../domain/types";
import { deleteGame, gameExists, getSetting, listGames, setSetting } from "../storage/db";
import { storeImported } from "../storage/rows";
import { t } from "../i18n";

export const PLAYERS_KEY = "players";

export async function loadPlayers(): Promise<TrackedPlayer[]> {
  return parsePlayers(await getSetting<unknown>(PLAYERS_KEY, []));
}

async function save(list: TrackedPlayer[]): Promise<void> {
  await setSetting(PLAYERS_KEY, list);
}

export async function addPlayer(input: { name?: string; accounts: PlayerAccount[]; friend: boolean }): Promise<TrackedPlayer> {
  const list = await loadPlayers();
  const accounts = input.accounts.map((a) => ({ ...a, username: a.username.trim() })).filter((a) => a.username);
  if (!accounts.length) throw new Error(t("Bitte einen Benutzernamen eingeben."));
  const lower = new Set(accounts.map((a) => a.username.toLowerCase()));
  const existing = list.find((p) => playerUsernames(p).some((u) => lower.has(u.toLowerCase())));
  if (existing) {
    // Same person again: merge accounts, keep the stronger relationship and
    // show them again, since adding someone means wanting to see them.
    const merged = {
      ...existing,
      friend: existing.friend || input.friend,
      hidden: false,
      accounts: mergeAccounts(existing.accounts, accounts),
    };
    await save(list.map((p) => (p.id === existing.id ? merged : p)));
    return merged;
  }
  const player: TrackedPlayer = {
    id: playerId(accounts[0].username, list.map((p) => p.id)),
    name: input.name?.trim() || accounts[0].username,
    accounts,
    friend: input.friend,
    hidden: false,
    added_at: Date.now(),
    imported_at: null,
  };
  await save([...list, player]);
  return player;
}

function mergeAccounts(a: PlayerAccount[], b: PlayerAccount[]): PlayerAccount[] {
  const out = [...a];
  for (const acc of b) {
    if (!out.some((x) => x.source === acc.source && x.username.toLowerCase() === acc.username.toLowerCase())) out.push(acc);
  }
  return out;
}

export async function updatePlayer(id: string, patch: Partial<Omit<TrackedPlayer, "id">>): Promise<void> {
  const list = await loadPlayers();
  await save(list.map((p) => (p.id === id ? { ...p, ...patch } : p)));
}

/**
 * Stops tracking a player. With `deleteGames`, also removes their games that
 * involve neither the user nor another tracked player.
 */
export async function removePlayer(id: string, { deleteGames = false } = {}): Promise<void> {
  const list = await loadPlayers();
  const player = list.find((p) => p.id === id);
  const rest = list.filter((p) => p.id !== id);
  await save(rest);
  if (!player || !deleteGames) return;
  const keep = [...(await getSetting<string[]>("usernames", [])), ...rest.flatMap(playerUsernames)];
  const theirs = playerUsernames(player);
  for (const g of await listGames()) {
    if (getUserColor(g, theirs) && !getUserColor(g, keep)) await deleteGame(g.id);
  }
}

export interface PlayerImportOptions {
  /** Lichess: number of newest games; null = the whole history. */
  count?: number | null;
  /** Chess.com: number of newest monthly archives; null = the whole history. */
  months?: number | null;
  signal?: AbortSignal;
  onProgress?: (label: string) => void;
}

/**
 * Loads the newest games of every online account of the player. One account
 * failing (a renamed Chess.com name, say) does not stop the others; it only
 * throws when no account could be loaded.
 */
export async function importPlayerGames(
  player: TrackedPlayer,
  { count = 100, months = 3, signal, onProgress }: PlayerImportOptions = {},
): Promise<{ result: ImportResult; ids: string[]; failed: PlayerAccount[] }> {
  const result: ImportResult = { found: 0, imported: 0, already_known: 0, skipped: [] };
  const ids: string[] = [];
  const onBatch = async (games: GameAnalysis[]) => {
    ids.push(...games.map((g) => g.game_id));
    await storeImported(games);
  };
  const opts = { onBatch, signal, onProgress: (_c: number, _t: number, label: string) => onProgress?.(label) };
  const failed: PlayerAccount[] = [];
  let firstError: unknown = null;
  let tried = 0;
  for (const acc of player.accounts) {
    if (signal?.aborted) break;
    let part: ImportResult | null = null;
    try {
      if (acc.source === "lichess") part = (await importLichessGames(acc.username, gameExists, count, opts)).result;
      else if (acc.source === "chesscom") part = (await importChesscomGames(acc.username, gameExists, months, opts)).result;
    } catch (e) {
      failed.push(acc);
      firstError ??= e;
    }
    if (acc.source !== "other") tried++;
    if (!part) continue;
    result.found += part.found;
    result.imported += part.imported;
    result.already_known += part.already_known;
    result.skipped.push(...part.skipped);
  }
  if (tried > 0 && failed.length === tried) throw firstError;
  await updatePlayer(player.id, { imported_at: Date.now() });
  return { result, ids, failed };
}

/**
 * Loads new games for several players one after another (the APIs rate-limit
 * parallel requests). A failing account is reported and skipped so one typo'd
 * username does not stop the rest.
 */
export async function importAllPlayers(
  players: TrackedPlayer[],
  { signal, onProgress, ...opts }: PlayerImportOptions = {},
): Promise<{ imported: number; failed: string[] }> {
  let imported = 0;
  const failed: string[] = [];
  const online = players.filter((p) => p.accounts.some((a) => a.source !== "other"));
  for (const [i, p] of online.entries()) {
    if (signal?.aborted) break;
    const step = `${p.name} (${i + 1}/${online.length})`;
    onProgress?.(t("Lade {step} …", { step }));
    try {
      imported += (await importPlayerGames(p, { ...opts, signal, onProgress: (label) => onProgress?.(`${step}: ${label}`) })).result.imported;
    } catch {
      if (signal?.aborted) break;
      failed.push(p.name);
    }
  }
  return { imported, failed };
}

/** Friends' games are loaded again by themselves once the last load is this old. */
export const AUTO_REFRESH_MS = 3 * 3600 * 1000;
const MONTH_MS = 30 * 86_400_000;
// Last automatic try per player in this session: an account that cannot be reached is not asked again on every page.
const tried = new Map<string, number>();
let running: Promise<number> | null = null;

/** Setting keys: fetch new own / friends' games by themselves when the app opens (on by default). */
export const AUTO_IMPORT_KEYS = { own: "import.auto.own", friends: "import.auto.friends" } as const;

/** The shown friends with an online account whose games are due for a reload. */
export function staleFriends(players: TrackedPlayer[], now: number): TrackedPlayer[] {
  return rankedFriends(players).filter(
    (p) => p.accounts.some((a) => a.source !== "other") && now - Math.max(p.imported_at ?? 0, tried.get(p.id) ?? 0) >= AUTO_REFRESH_MS,
  );
}

/**
 * Loads new games of the friends that are due and returns how many came in.
 * Calls made while a run is under way share it; offline it waits for the next call.
 */
export function refreshFriends(now = Date.now()): Promise<number> {
  running ??= (async () => {
    if (typeof navigator !== "undefined" && navigator.onLine === false) return 0;
    if (!(await getSetting<boolean>(AUTO_IMPORT_KEYS.friends, true))) return 0;
    const due = staleFriends(await loadPlayers(), now);
    if (!due.length) return 0;
    for (const p of due) tried.set(p.id, now);
    // Chess.com comes in monthly archives: enough of them to cover the time since the oldest load.
    const oldest = Math.min(...due.map((p) => p.imported_at ?? 0));
    return (await importAllPlayers(due, { months: oldest ? 2 + Math.floor((now - oldest) / MONTH_MS) : undefined })).imported;
  })().finally(() => (running = null));
  return running;
}
