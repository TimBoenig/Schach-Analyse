// Works out this week's league from the stored games and tells the app frame
// who passed the user since they last looked (see ligaNews.ts).
import { aheadOf, ligaPlayers, ligaTable, passedBy, playerUsernames, rankedFriends, weekEndOf, weekStartOf } from "../domain/players";
import { getSetting, listGames } from "../storage/db";
import { readMark, setLigaNews, writeMark } from "./ligaNews";
import { loadPlayers } from "./players";

export async function checkLigaNews(now = Date.now() / 1000): Promise<void> {
  const [players, games, me] = await Promise.all([loadPlayers(), listGames(), getSetting<string[]>("usernames", [])]);
  const friends = rankedFriends(players);
  if (!me.length || !friends.length) return;
  const members = [{ id: "ich", name: "", is_me: true, usernames: me }, ...friends.map((p) => ({ id: p.id, name: p.name, is_me: false, usernames: playerUsernames(p) }))];
  const rows = ligaTable(ligaPlayers(members, games), weekStartOf(now), weekEndOf(now));
  const mark = { week: weekStartOf(now), ahead: aheadOf(rows) };
  const last = readMark();
  // The first check of a week (or ever) only notes where everyone stands.
  if (last?.week !== mark.week) return writeMark(mark);
  setLigaNews(passedBy(rows, last.ahead).map((r) => r.name), mark);
}
