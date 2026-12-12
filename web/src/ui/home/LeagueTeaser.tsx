// The league on the start page: this week's place among your friends, one
// tap away from the league page.
import { useEffect, useState } from "preact/hooks";

import { loadPlayers } from "../../app/players";
import { type TrackedPlayer, weekNumber } from "../../domain/players";
import type { StoredGame } from "../../domain/types";
import { IconPlayers, IconTrophy } from "../icons";
import { LigaRows, standing, useLiga, weekRows } from "../players/Liga";
import { navigate } from "../router";
import { t } from "../../i18n";

// The card is for a glance: the top of the table, the rest is on the league page.
const TEASER_ROWS = 5;

export function LeagueTeaser({ games, me }: { games: StoredGame[]; me: string[] }) {
  const [players, setPlayers] = useState<TrackedPlayer[] | null>(null);
  useEffect(() => {
    void loadPlayers().then(setPlayers);
  }, [games]);
  const { friends, now, week, honors, mePic } = useLiga(players ?? [], games, me);

  if (!players) return null;
  if (!friends.length) {
    return (
      <section class="card tile span-12 league-teaser empty-teaser">
        <span class="league-teaser-icon" aria-hidden="true">
          <IconTrophy />
        </span>
        <div class="league-teaser-text">
          <h3>{t("Starte deine eigene Liga")}</h3>
          <p class="small muted">{t("Füge Freunde mit ihrem Namen von Lichess oder Chess.com hinzu. Jeder Sieg bringt Liga-Punkte, Niederlagen kosten nichts. Am Sonntag steht fest, wer die Woche gewinnt.")}</p>
        </div>
        <button class="btn" onClick={() => navigate({ view: "players", tab: "alle" })}>
          <IconPlayers />  {t("Freunde hinzufügen")}
        </button>
      </section>
    );
  }
  const stand = standing(week);
  const rows = weekRows(week);
  const mine = rows.findIndex((r) => r.is_me);
  return (
    <section class="card tile span-12 league-teaser">
      <div class="tile-head">
        <h3>{`${t("Liga, Woche {n}", { n: weekNumber(now) })}: ${stand.title}`}</h3>
        <span class="tile-sub">{stand.sub}</span>
        <span class="spacer" />
        <button class="btn small" onClick={() => navigate({ view: "players" })}>
          <IconTrophy />  {t("Zur Liga")}
        </button>
      </div>
      {/* The user's own row always shows, also from further down the table. */}
      <LigaRows rows={mine < TEASER_ROWS ? rows.slice(0, TEASER_ROWS) : [...rows.slice(0, TEASER_ROWS - 1), rows[mine]]} players={players} mePic={mePic} honors={honors} />
    </section>
  );
}
