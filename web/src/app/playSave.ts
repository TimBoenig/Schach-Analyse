// Puts a finished game against a bot into the library, where it is analysed like
// any other game. The PGN carries the BOT title, so every statistic that compares
// people (league, rating, friends) leaves it out on its own (domain/metrics/bots.ts).
import { importPgnText } from "../api/import";
import { toPgn, type Outcome } from "../domain/play/game";
import type { PlayColor, PlayedMove } from "../domain/play/types";
import { gameExists, getSetting } from "../storage/db";
import { storeImported } from "../storage/rows";
import { autoAnalyze } from "./analysisService";
import { t } from "../i18n";

export interface FinishedGame {
  moves: PlayedMove[];
  myColor: PlayColor;
  botName: string;
  tc: { base: number; inc: number } | null;
  clocks: (number | null)[];
  outcome: Outcome;
}

/** Saves the game and returns its id in the library (null when it was stored before). */
export async function saveBotGame(g: FinishedGame): Promise<string | null> {
  const names = await getSetting<string[]>("usernames", []).catch(() => [] as string[]);
  const me = names[0]?.trim() || t("Du");
  const bot = `${g.botName} Bot`;
  return store(
    toPgn(g.moves, {
      white: g.myColor === "white" ? me : bot,
      black: g.myColor === "white" ? bot : me,
      event: "EndGameKing Computer Game",
      botColor: g.myColor === "white" ? "black" : "white",
      timeControl: g.tc,
      clocks: g.clocks,
      outcome: g.outcome,
    }),
  );
}

/** Saves a game two people played at the board (names as they typed them, no BOT title). */
export function saveBoardGame(g: Omit<FinishedGame, "myColor" | "botName"> & { white: string; black: string }): Promise<string | null> {
  return store(toPgn(g.moves, { white: g.white, black: g.black, event: "EndGameKing Board Game", timeControl: g.tc, clocks: g.clocks, outcome: g.outcome }));
}

async function store(pgn: string): Promise<string | null> {
  const batch = await importPgnText(pgn, gameExists, "file");
  if (!batch.games.length) return null;
  await storeImported(batch.games);
  const id = batch.games[0].game_id;
  void autoAnalyze([id]).catch(() => undefined);
  return id;
}
