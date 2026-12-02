// Where the player report starts: a card on Statistik · Entwicklung with the
// period to look back on (half a year unless picked otherwise), and a small
// button in the profile's header. Both open the report on Lucena's stage; its
// code loads only then.
import { useEffect, useMemo, useState } from "preact/hooks";

import { WRAPPED_DEFAULT, WRAPPED_MIN_GAMES, type WrappedPeriodKey, wrappedCounts, wrappedPeriods, widerPeriod } from "../../domain/profile/wrapped";
import { t } from "../../i18n";
import { CoachAvatar } from "../Coach";
import { IconSpark } from "../icons";
import { openStage } from "../stage/store";

export function openWrapped(period: WrappedPeriodKey = WRAPPED_DEFAULT): void {
  openStage({ kind: "wrapped", subject: period });
}

/** `times`: when the player's own games were played (epoch seconds), to show how much each period holds. */
export function WrappedCard({ times }: { times: (number | null)[] }) {
  const periods = wrappedPeriods();
  const counts = useMemo(() => wrappedCounts(times), [times]);
  // Half a year unless it holds too few games; then the shortest period that has enough.
  const start = counts[WRAPPED_DEFAULT] >= WRAPPED_MIN_GAMES ? WRAPPED_DEFAULT : (widerPeriod(WRAPPED_DEFAULT, counts)?.key ?? WRAPPED_DEFAULT);
  const [picked, setPicked] = useState<WrappedPeriodKey | null>(null);
  useEffect(() => setPicked(null), [start]);
  const period = picked ?? start;
  const n = counts[period];
  const thin = n < WRAPPED_MIN_GAMES;
  return (
    <section class="card span-12 wr-launch">
      <div class="wr-launch-orb" aria-hidden="true">
        <CoachAvatar mood="wow" size={64} />
      </div>
      <div class="wr-launch-text">
        <h2>{t("Dein Spielerbericht")}</h2>
        <p>{t("Lucena erzählt deine Partien in drei Minuten: Spielertyp, Stärken, Fehlermuster, Rekorde und welcher bekannte Spieler so spielt wie du.")}</p>
        <div class="wr-launch-periods" role="radiogroup" aria-label={t("Zeitraum des Berichts")}>
          {periods.map((p) => (
            <button key={p.key} role="radio" aria-checked={period === p.key} class={`chip${period === p.key ? " on" : ""}${counts[p.key] < WRAPPED_MIN_GAMES ? " thin" : ""}`} onClick={() => setPicked(p.key)}>
              {p.chip}
            </button>
          ))}
        </div>
        <p class={`wr-launch-count small${thin ? " warn" : ""}`}>
          {thin
            ? t("Nur {n} von mindestens {min} Partien in diesem Zeitraum. Wähle einen längeren.", { n, min: WRAPPED_MIN_GAMES })
            : t("{n} Partien in diesem Zeitraum", { n })}
        </p>
      </div>
      <button class="btn primary wr-launch-go" onClick={() => openWrapped(period)} disabled={thin}>
        <IconSpark /> {t("Bericht ansehen")}
      </button>
    </section>
  );
}

/** Compact start for page headers. */
export function WrappedButton() {
  return (
    <button class="btn small wr-launch-btn" onClick={() => openWrapped()} title={t("Dein Spielerbericht")}>
      <IconSpark /> <span>{t("Spielerbericht")}</span>
    </button>
  );
}
