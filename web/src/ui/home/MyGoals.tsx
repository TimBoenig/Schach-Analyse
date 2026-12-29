// "Deine Ziele" on the start page: what the player told Lucena, with where
// each goal stands now. Without answers it asks once instead of staying empty.
import { type CoachProfile, isAnswered, type KpiLike } from "../../domain/coachProfile";
import { IconStar } from "../icons";
import { GoalPlan } from "../stage/GoalPlan";
import { openStage } from "../stage/store";
import { t } from "../../i18n";

export function MyGoals({ profile, kpis, class: cls = "span-12" }: { profile: CoachProfile; kpis: KpiLike[]; class?: string }) {
  if (!isAnswered(profile) || !profile.goals.length) {
    return (
      <section class={`card tile ${cls} league-teaser empty-teaser`}>
        <span class="league-teaser-icon" aria-hidden="true">
          <IconStar />
        </span>
        <div class="league-teaser-text">
          <h3>{t("Deine Ziele")}</h3>
          <p class="small muted">{t("Mit ein paar Antworten richte ich das Training auf deine Ziele aus und sage dir auf der Startseite, wie weit du schon bist.")}</p>
        </div>
        <button class="btn" onClick={() => openStage({ kind: "goals" })}>
          {t("Ziele festlegen")}
        </button>
      </section>
    );
  }
  return (
    <section class={`card ${cls} hm-goals`}>
      <header class="card-head">
        <div>
          <h3>{t("Deine Ziele")}</h3>
          <p class="card-sub">{t("Danach richte ich Training und Rundgang aus")}</p>
        </div>
        <button class="btn small" onClick={() => openStage({ kind: "goals" })}>
          {t("Ziele ändern")}
        </button>
      </header>
      <GoalPlan profile={profile} kpis={kpis} />
    </section>
  );
}
