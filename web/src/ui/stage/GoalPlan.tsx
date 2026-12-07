// The player's goals as a short plan: one row per goal with what the site
// does for it, how it stands (when numbers exist) and the button that opens
// the right page. Shown at the end of the first start and on the start page.
import { type CoachProfile, type GoalPage, goalOf, goalStatus, type KpiLike, minutesText } from "../../domain/coachProfile";
import { IconChevron } from "../icons";
import { navigate, type Route } from "../router";
import { dec, t } from "../../i18n";

export function goalRoute(page: GoalPage): Route {
  switch (page) {
    case "training":
      return { view: "training" };
    case "openings":
      return { view: "openings" };
    case "development":
      return { view: "development" };
    case "players":
      return { view: "players" };
    case "games":
      return { view: "games" };
  }
}

export function GoalPlan({ profile, kpis = [], onGo }: { profile: CoachProfile; kpis?: KpiLike[]; onGo?: (route: Route) => void }) {
  if (!profile.goals.length) return null;
  const go = onGo ?? navigate;
  return (
    <ol class="goal-plan">
      {profile.goals.map((key, i) => {
        const g = goalOf(key);
        const status = goalStatus(key, kpis, dec());
        return (
          <li key={key}>
            <span class="goal-plan-no tnum">{i + 1}</span>
            <div class="goal-plan-text">
              <strong>{g.label}</strong>
              <span>{status ?? g.why}</span>
            </div>
            <button class="btn small" onClick={() => go(goalRoute(g.page))}>
              {g.action}
              <IconChevron />
            </button>
          </li>
        );
      })}
      {profile.minutes && <li class="goal-plan-time">{t("Dein Training: {text}", { text: minutesText(profile.minutes) })}</li>}
    </ol>
  );
}
