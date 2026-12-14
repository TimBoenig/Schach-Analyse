// "#/partie/…": fetches the game the browser extension links to, then opens its analysis.
import { useEffect, useState } from "preact/hooks";

import { openGameLink } from "../app/gameLink";
import type { GameLink } from "../domain/gameLink";
import { t } from "../i18n";
import { navigate } from "./router";

export function GameLinkView({ link }: { link: GameLink | null }) {
  const [error, setError] = useState(link ? "" : t("Dieser Link ist ungültig."));
  useEffect(() => {
    if (!link) return;
    openGameLink(link).then(
      (gameId) => navigate({ view: "analysis", gameId }, true),
      (e) => setError(e instanceof Error ? e.message : String(e)),
    );
  }, [link?.site, link?.id]);
  return (
    <section class="card" role="status">
      <p>{error || t("Lade Partie …")}</p>
      {error && (
        <button class="btn" onClick={() => navigate({ view: "games" })}>
          {t("Zu meinen Partien")}
        </button>
      )}
    </section>
  );
}
