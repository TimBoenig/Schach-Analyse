// The games statistics are built from: every stored game, minus the games
// against computer opponents when the person left them out (Einstellungen >
// Analyse). The game list reads the same setting.
import { EXCLUDE_BOTS_KEY, withoutBots } from "../domain/metrics";
import type { StoredGame } from "../domain/types";
import { getSetting, listGames } from "../storage/db";

export async function listStatGames(): Promise<StoredGame[]> {
  const [games, excludeBots] = await Promise.all([listGames(), getSetting<boolean>(EXCLUDE_BOTS_KEY, false)]);
  return excludeBots ? withoutBots(games) : games;
}
