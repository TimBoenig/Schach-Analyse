// Where the player report starts: a card on Statistik · Entwicklung with the
// period to look back on, and a small button in the profile's header. Both
// open the report on Lucena's stage; its code loads only then.
import { useState } from "preact/hooks";

import { type WrappedPeriodKey, wrappedPeriods } from "../../domain/profile/wrapped";
import { t } from "../../i18n";
import { CoachAvatar } from "../Coach";
import { IconSpark } from "../icons";
import { openStage } from "../stage/store";

export function openWrapped(period: WrappedPeriodKey = "year"): void {
  openStage({ kind: "wrapped", subject: period });
}

export function WrappedCard() {
  const periods = wrappedPeriods();
  const [period, setPeriod] = useState<WrappedPeriodKey>("year");
  return (
    <section class="card span-12 wr-launch">
      <div class="wr-launch-orb" aria-hidden="true">
        <CoachAvatar mood="wow" size={76} />
      </div>
      <div class="wr-launch-text">
        <span class="wr-launch-kicker">{t("Neu")}</span>
        <h2>{t("Dein Spielerbericht")}</h2>
        <p>{t("Lucena fasst deine Partien in drei Minuten zusammen: dein Spielertyp, Stärken, Fehlermuster, Rekorde und welcher bekannte Spieler so spielt wie du.")}</p>
        <div class="wr-launch-periods" role="radiogroup" aria-label={t("Zeitraum")}>
          {periods.map((p) => (
            <button key={p.key} role="radio" aria-checked={period === p.key} class={`chip${period === p.key ? " on" : ""}`} onClick={() => setPeriod(p.key)}>
              {p.key === "year" ? t("Jahr {year}", { year: p.title }) : p.title}
            </button>
          ))}
        </div>
      </div>
      <button class="btn primary wr-launch-go" onClick={() => openWrapped(period)}>
        <IconSpark /> {t("Bericht erstellen")}
      </button>
    </section>
  );
}

/** Compact start for page headers. */
export function WrappedButton() {
  return (
    <button class="btn small wr-launch-btn" onClick={() => openWrapped("year")} title={t("Dein Spielerbericht")}>
      <IconSpark /> <span>{t("Spielerbericht")}</span>
    </button>
  );
}
