// The activity streak on the start page: days in a row, today's status, the
// last two weeks, protected days, the next milestone and the week goal.
import { useEffect, useState } from "preact/hooks";

import { type DayState, MAX_FREEZES, MILESTONES, type StreakDay, type StreakState, WEEK_GOAL_CHOICES } from "../../domain/streak";
import { locale, t } from "../../i18n";
import { IconCheck, IconFlame, IconShield } from "../icons";
import { CountUp } from "../kit";
import { navigate } from "../router";
import { setWeekGoal } from "./useStreak";

const CELEBRATED_KEY = "schach.streak.celebrated";

function readCelebrated(): number {
  try {
    return Number(localStorage.getItem(CELEBRATED_KEY) ?? 0) || 0;
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

function saveCelebrated(n: number): void {
  try {
    localStorage.setItem(CELEBRATED_KEY, String(n));
  } catch {
    // Without storage the milestone is simply not celebrated.
  }
}

/** A milestone reached since this device last celebrated one; shown once. */
function useFreshMilestone(s: StreakState | null): number | null {
  const [fresh, setFresh] = useState<number | null>(null);
  useEffect(() => {
    if (!s || !s.reached) return;
    const seen = readCelebrated();
    // A first look at an old streak is no news: celebrate only the running streak's milestone.
    if (s.reached > seen && s.current >= s.reached) setFresh(s.reached);
    if (s.reached > seen) saveCelebrated(s.reached);
  }, [s?.reached, s?.current]);
  return fresh;
}

const weekday = (day: string, style: "narrow" | "short" = "narrow") => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(locale(), { weekday: style });
};

const STATE_LABEL: Record<DayState, string> = {
  active: t("aktiv"),
  frozen: t("Schutztag"),
  missed: t("verpasst"),
  open: t("heute noch offen"),
  idle: t("nichts"),
};

function DayDot({ d, label }: { d: StreakDay; label?: boolean }) {
  return (
    <span class={`sk-day ${d.state}`} title={`${weekday(d.day, "short")} ${d.day}: ${STATE_LABEL[d.state]}`}>
      <span class="sk-dot" aria-hidden="true">
        {d.state === "active" ? <IconCheck /> : d.state === "frozen" ? <IconShield /> : null}
      </span>
      {label && <span class="sk-wd">{weekday(d.day)}</span>}
    </span>
  );
}

function statusText(s: StreakState): string {
  if (s.today) return t("Heute erledigt. Die Serie läuft weiter.");
  if (s.current > 0) return t("Heute noch offen: eine Übung, eine gespielte Partie oder ein Partiebericht hält die Serie am Leben.");
  return t("Eine Übung, eine gespielte Partie oder ein Partiebericht startet heute eine neue Serie.");
}

export function StreakCard({ s, compact = false, class: cls = "" }: { s: StreakState | null; compact?: boolean; class?: string }) {
  const fresh = useFreshMilestone(s);
  if (!s) return <div class={`card sk-card skeleton ${cls}`} style={{ height: compact ? "150px" : "176px" }} />;
  const toNext = s.next ? s.next - s.current : null;
  const prevMilestone = [0, ...MILESTONES].filter((m) => m <= s.current).pop() ?? 0;
  const nextShare = s.next ? (s.current - prevMilestone) / (s.next - prevMilestone) : 1;
  const days = s.current === 1 ? t("Tag in Folge") : t("Tage in Folge");
  return (
    <section class={`card sk-card${s.atRisk ? " at-risk" : ""}${s.today ? " done" : ""}${compact ? " compact" : ""} ${cls}`} aria-label={t("Serie")}>
      {fresh !== null && (
        <div class="sk-fresh" role="status">
          <IconFlame />
          <span>{t("Neuer Meilenstein: {n} Tage in Folge!", { n: fresh })}</span>
        </div>
      )}
      <div class="sk-main">
        <div class={`sk-flame${s.current ? " sk-on" : ""}`} aria-hidden="true">
          <IconFlame />
        </div>
        <div class="sk-figure">
          <span class="eyebrow">{t("Serie")}</span>
          <div class="sk-num">
            <strong class="tnum">
              <CountUp value={s.current} />
            </strong>
            <span>{days}</span>
          </div>
          <p class="sk-status small">{statusText(s)}</p>
        </div>
        {!compact && (
          <div class="sk-side">
            <div class="sk-freezes" title={t("Für je 7 aktive Tage gibt es einen Schutztag (höchstens {MAX_FREEZES}). Er springt automatisch ein, wenn du einen Tag aussetzt.", { MAX_FREEZES })}>
              {Array.from({ length: MAX_FREEZES }, (_, i) => (
                <span key={i} class={`sk-shield${i < s.freezes ? " on" : ""}`} aria-hidden="true">
                  <IconShield />
                </span>
              ))}
              <span class="small muted">
                {s.freezes === 1 ? t("1 Schutztag") : t("{n} Schutztage", { n: s.freezes })}
                {s.nextFreezeIn !== null && s.current > 0 ? t(" · nächster in {n} aktiven Tagen", { n: s.nextFreezeIn }) : ""}
              </span>
            </div>
            <span class="small muted">{t("Rekord: {best} Tage · {n} aktive Tage insgesamt", { best: s.best, n: s.activeDays.toLocaleString(locale()) })}</span>
          </div>
        )}
      </div>

      <div class="sk-strip" role="img" aria-label={t("Die letzten 14 Tage")}>
        {s.recent.map((d) => (
          <DayDot key={d.day} d={d} />
        ))}
      </div>

      <div class="sk-goals">
        {s.next !== null && toNext !== null && (
          <div class="sk-goal">
            <span class="small">
              {toNext === 1 ? t("Noch 1 Tag bis {next} Tage", { next: s.next }) : t("Noch {n} Tage bis {next} Tage", { n: toNext, next: s.next })}
            </span>
            <span class="sk-bar" aria-hidden="true">
              <span style={{ width: `${Math.round(nextShare * 100)}%` }} />
            </span>
          </div>
        )}
        <div class="sk-goal sk-week">
          <span class="small">
            {s.week.met ? t("Wochenziel geschafft: {a} von {g} Tagen", { a: s.week.active, g: s.week.goal }) : t("Wochenziel: {a} von {g} Tagen", { a: s.week.active, g: s.week.goal })}
            {s.week.streak > 1 ? t(" · {n} Wochen in Folge", { n: s.week.streak }) : ""}
          </span>
          <span class="sk-weekdays">
            {s.week.days.map((d) => (
              <DayDot key={d.day} d={d} label />
            ))}
          </span>
        </div>
      </div>

      {!compact && (
        <div class="sk-foot">
          <label class="small muted">
            {t("Wochenziel")}{" "}
            <select value={String(s.week.goal)} onChange={(e) => void setWeekGoal(Number((e.target as HTMLSelectElement).value))} aria-label={t("Wochenziel in aktiven Tagen")}>
              {WEEK_GOAL_CHOICES.map((n) => (
                <option key={n} value={n}>
                  {t("{n} Tage", { n })}
                </option>
              ))}
            </select>
          </label>
          <button class="link-chip" onClick={() => navigate({ view: "trophies" })}>
            {t("Serien-Abzeichen")}
          </button>
        </div>
      )}
    </section>
  );
}
