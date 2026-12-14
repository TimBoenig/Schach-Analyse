// The in-app note that a friend passed the user in this week's league, and the
// dot on the league's icon that stays until the user has looked.
import { useEffect, useState } from "preact/hooks";

import { seenLiga, subscribeLigaNews } from "../../app/ligaNews";
import { t } from "../../i18n";
import { navigate } from "../router";

export function useLigaNews(): string[] {
  const [names, setNames] = useState<string[]>([]);
  useEffect(() => subscribeLigaNews(setNames), []);
  return names;
}

/** "Maja hat dich in der Liga überholt" above the tab bar; hidden while the league is open. */
export function LigaNotice({ onLiga }: { onLiga: boolean }) {
  const names = useLigaNews();
  // Opening the league counts as having seen the news.
  useEffect(() => {
    if (onLiga && names.length) seenLiga();
  }, [onLiga, names.length]);
  if (!names.length || onLiga) return null;
  const text = names.length === 1 ? t("{name} hat dich in der Liga überholt", { name: names[0] }) : t("{name} und {n} weitere haben dich in der Liga überholt", { name: names[0], n: names.length - 1 });
  return (
    <div class="update-notice liga-notice" role="status">
      <span class="update-notice-text">{text}</span>
      <button class="btn primary update-notice-go" onClick={() => navigate({ view: "players" })}>
        {t("Zur Liga")}
      </button>
      <button class="update-notice-later" aria-label={t("Später")} title={t("Später")} onClick={() => seenLiga()}>
        ×
      </button>
    </div>
  );
}
