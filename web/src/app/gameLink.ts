// "#/partie/<site>/<user>/<id>": the browser extension's link to one finished
// game. The game is fetched from the platform's public API (never taken from
// the link itself), stored like any import and queued for analysis.
import { getGameById } from "../api/chesscom";
import { isPendingAnalysis } from "../api/import";
import { LichessAPI } from "../api/lichess";
import { platformGameKey } from "../domain/gameKey";
import { parsePgnTextDetailed } from "../domain/pgn";
import { t } from "../i18n";
import { getSetting, listGames, setSetting } from "../storage/db";
import { storeImported } from "../storage/rows";
import { enqueue } from "./analysisService";
import type { GameLink } from "../domain/gameLink";

/** Fetches, stores and queues the linked game; returns its id in the library. */
export async function openGameLink(link: GameLink): Promise<string> {
  const pgn =
    link.site === "lichess" ? (await new LichessAPI().getGameById(link.id))?.pgn : (await getGameById(link.id, link.user))?.pgn;
  const game = pgn ? parsePgnTextDetailed(pgn).games[0] : undefined;
  if (!game) throw new Error(t("Die Partie wurde nicht gefunden. Versuch es in ein paar Minuten noch einmal."));
  game.metadata.source = link.site;

  // The player's own account, so the game counts under "Meine Partien".
  const names = await getSetting<string[]>("usernames", []);
  if (!names.some((n) => n.toLowerCase() === link.user.toLowerCase())) await setSetting("usernames", [...names, link.user]);

  const key = platformGameKey({ source: link.site, pgn: game.pgn_content });
  const known = (await listGames()).find((g) => !g.deleted && (g.id === game.game_id || (key && platformGameKey(g) === key)));
  if (!known) await storeImported([game]);
  const id = known?.id ?? game.game_id;
  if (!known || isPendingAnalysis(known.summary_json)) await enqueue([id], { front: true });
  return id;
}
