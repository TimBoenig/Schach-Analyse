// "Deine Ziele" on the start page: what the player told Lucena, with where
// each goal stands now. Without answers it asks once instead of staying empty.
import { type CoachProfile, isAnswered, type KpiLike } from "../../domain/coachProfile";
import { IconSpark } from "../icons";
import { GoalPlan } from "../stage/GoalPlan";
import { openStage } from "../stage/store";
import { t } from "../../i18n";

export function MyGoals({ profile, kpis, class: cls = "span-12" }: { profile: CoachProfile; kpis: KpiLike[]; class?: string }) {
  const answered = isAnswered(profile) && profile.goals.length > 0;
  return (
    <section class={`card ${cls} hm-goals`}>
      <header class="card-head">
        <div>
          <h3>{t("Deine Ziele")}</h3>
          <p class="card-sub">{answered ? t("Danach richte ich Training und Rundgang aus") : t("Sag mir, was du erreichen willst")}</p>
        </div>
        <button class="btn small" onClick={() => openStage({ kind: "goals" })}>
          <IconSpark />
          {answered ? t("Ziele ändern") : t("Ziele festlegen")}
        </button>
      </header>
      {answered ? <GoalPlan profile={profile} kpis={kpis} /> : <p class="muted small">{t("Mit ein paar Antworten richte ich das Training auf deine Ziele aus und sage dir auf der Startseite, wie weit du schon bist.")}</p>}
    </section>
  );
}
