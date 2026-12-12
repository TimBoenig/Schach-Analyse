// Training > Heute: the arcade's game of the day as a quick warm-up.
import { gameOfDay } from "../../domain/arcade";
import { localDay } from "../../domain/training";
import { t } from "../../i18n";
import { IconPlay } from "../icons";
import { navigate } from "../router";
import { GameArt } from "./art";

export function ArcadeTeaser() {
  return (
    <section class="card span-6 arc-teaser">
      <GameArt game={gameOfDay(localDay())} />
      <div>
        <h3>{t("Kurz aufwärmen?")}</h3>
        <p class="muted small">{t("Sieben Minispiele gegen die Uhr, eine Runde dauert keine Minute.")}</p>
      </div>
      <button class="btn primary" onClick={() => navigate({ view: "arcade" })}>
        <IconPlay /> {t("Zur Arcade")}
      </button>
    </section>
  );
}
