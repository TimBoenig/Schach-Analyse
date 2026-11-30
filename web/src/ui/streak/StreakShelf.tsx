// Streak badges on the trophy page. They are kept apart from the trophy
// collection: trophies come from games and are compared with friends, while
// the streak counts what the player does in this app, which friends' data
// cannot show.
import type { Tier } from "../../domain/trophies";
import { MILESTONES, type StreakState } from "../../domain/streak";
import { t } from "../../i18n";
import { Medal } from "../trophies/Medal";

function tierOf(days: number): Tier {
  if (days >= 365) return "legendary";
  if (days >= 150) return "epic";
  if (days >= 50) return "rare";
  if (days >= 14) return "uncommon";
  return "common";
}

export function StreakShelf({ s }: { s: StreakState | null }) {
  if (!s) return null;
  return (
    <section class="card span-12 sk-shelf">
      <header class="card-head">
        <div>
          <h3>{t("Serien-Abzeichen")}</h3>
          <p class="card-sub">
            {t("Für Tage in Folge, an denen du hier etwas für dein Schach tust. Laufende Serie: {current} · Rekord: {best}", { current: s.current, best: s.best })}
          </p>
        </div>
      </header>
      <div class="sk-shelf-row">
        {MILESTONES.map((m) => {
          const got = s.reached >= m;
          return (
            <div key={m} class={`sk-badge${got ? "" : " locked"}`} title={got ? t("Erreicht") : t("Noch {n} Tage", { n: Math.max(0, m - s.current) })}>
              <Medal icon="flame" tier={tierOf(m)} locked={!got} />
              <strong class="tnum">{t("{n} Tage", { n: m })}</strong>
              <span class="small">{got ? t("Erreicht") : t("Noch {n} Tage", { n: Math.max(0, m - s.current) })}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
