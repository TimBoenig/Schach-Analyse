// "Deine Baustellen": the three biggest weaknesses of the period, each with how it
// moved against the period before and one concrete training step.
import { type PeriodComparison, type PlanItem, type PlanTrain, type PlayerProfile, weaknessPlan } from "../../domain/profile";
import { CATEGORIES, FOCUS } from "../../domain/training";
import { IconPlay } from "../icons";
import { InsightText } from "../kit";
import { MOTIF_LABELS } from "../moves/motifs";
import { navigate, type Route } from "../router";
import { Delta } from "../viz/Range";
import { t } from "../../i18n";

/** The button of a plan step: what it says and where it leads. */
export function planStep(train: PlanTrain): { label: string; route: Route } {
  switch (train.kind) {
    case "category":
      return { label: t("{label} üben", { label: CATEGORIES[train.category].label }), route: { view: "training", tab: "uebungen", category: train.category } };
    case "motif":
      return { label: t("„{label}“ üben", { label: MOTIF_LABELS[train.motif].label }), route: { view: "training", tab: "uebungen", category: `muster-${train.motif}` } };
    case "focus":
      return { label: t("{label} üben", { label: FOCUS[train.skill].title }), route: { view: "training", tab: "uebungen", category: `fokus-${train.skill}` } };
    case "openings":
      return { label: t("Eröffnungen ansehen"), route: { view: "openings" } };
    default:
      return { label: t("Tagestraining starten"), route: { view: "training", tab: "heute" } };
  }
}

/** The numbered weaknesses with their step; `delta` adds the change against the period before. */
export function PlanList({ profile, items, delta, onGo = navigate }: { profile: PlayerProfile; items: PlanItem[]; delta?: (key: string) => number | null; onGo?: (route: Route) => void }) {
  const ep = profile.error_patterns;
  return (
    <ol class="hm-focus-list">
      {items.map((it, i) => {
        const step = planStep(it.train);
        const row = it.motif ? ep?.rows.find((r) => r.key === it.motif) : undefined;
        const d = delta?.(it.key);
        return (
          <li key={it.key}>
            <span class="hm-focus-n tnum">{i + 1}</span>
            <div class="hm-focus-body">
              <div class="hm-focus-head">
                <strong>{it.insight ? it.insight.title : t("Häufigster Fehler: {label}", { label: MOTIF_LABELS[it.motif!].label })}</strong>
                {d !== null && d !== undefined && <Delta value={Math.round(d)} />}
              </div>
              <div class="hm-focus-text">
                {it.insight ? <InsightText text={it.insight.text} /> : MOTIF_LABELS[it.motif!].text}
                {row && ep && <> {t("Das war {n} von {total} schweren Fehlern.", { n: row.count, total: ep.errors })}</>}
              </div>
              <button class="btn small ghost" onClick={() => onGo(step.route)}>
                <IconPlay /> {step.label}
              </button>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function FocusCard({ current, cmp, label }: { current: PlayerProfile; cmp: PeriodComparison; label: string }) {
  const plan = weaknessPlan(current);
  return (
    <section class="card span-5 hm-focus">
      <header class="card-head">
        <div>
          <h3>{t("Deine Baustellen")}</h3>
          <p class="card-sub">{t("Was dich gerade am meisten kostet · {label}", { label })}</p>
        </div>
      </header>
      {plan.length ? (
        <PlanList profile={current} items={plan} delta={(key) => cmp.skills.find((s) => s.key === key)?.delta ?? null} />
      ) : (
        <p class="muted small">
          {current.analyzed_games ? t("Keine klare Schwäche in diesem Zeitraum.") : t("Analysiere Partien aus diesem Zeitraum, dann erscheinen hier deine Baustellen.")}
        </p>
      )}
    </section>
  );
}
