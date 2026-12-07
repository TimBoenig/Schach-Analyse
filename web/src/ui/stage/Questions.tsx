// Lucena's three questions: what to call the player, what they want to reach
// and how much time they give training. Used by the first start and, on its
// own, when the player wants to change an answer later. The answers are only
// held here; the caller saves them.
import { useEffect, useRef } from "preact/hooks";

import { type CoachProfile, goalOf, GOALS, MAX_GOALS, minutesText, NAME_MAX, START_MINUTES, toggleGoal } from "../../domain/coachProfile";
import type { Mood } from "../Coach";
import { IconChevron } from "../icons";
import { Stage, type StageProps } from "./Stage";
import { t } from "../../i18n";

export type AskKind = "call" | "goal" | "time";

interface AskProps {
  kind: AskKind;
  profile: CoachProfile;
  onChange: (p: CoachProfile) => void;
  /** Frame props of the surrounding show (progress, back, close). */
  frame: Omit<StageProps, "say" | "sub" | "children" | "actions" | "mood" | "layout">;
  /** Moves on; the label tells what the button does ("Weiter", "Fertig"). */
  onNext: () => void;
  nextLabel: string;
  /** The account name found on the site, offered as the call name when none is set. */
  suggestion?: string;
}

/** Lucena's reaction to the goals picked so far, in her own words. */
export function goalReply(goals: CoachProfile["goals"]): string {
  if (!goals.length) return t("Was willst du erreichen?");
  const first = goalOf(goals[0]).label;
  if (goals.length === 1) return t("„{goal}“. Das nehme ich ernst.", { goal: first });
  if (goals.length < MAX_GOALS) return t("„{goal}“ und noch mehr. Gut, dann setze ich Schwerpunkte.", { goal: first });
  return t("Drei Ziele sind genug. Ich fange mit „{goal}“ an.", { goal: first });
}

export function AskStage({ kind, profile, onChange, frame, onNext, nextLabel, suggestion }: AskProps) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (kind !== "call") return;
    const id = window.setTimeout(() => input.current?.focus({ preventScroll: true }), 420);
    return () => window.clearTimeout(id);
  }, [kind]);
  const next = (
    <button class="btn primary" onClick={onNext}>
      {nextLabel}
      <IconChevron />
    </button>
  );

  if (kind === "call") {
    const name = profile.name;
    const mood: Mood = name ? "happy" : "think";
    return (
      <Stage
        {...frame}
        mood={mood}
        say={name ? t("Schön dich kennenzulernen, {name}.", { name }) : t("Wie soll ich dich nennen?")}
        sub={<p>{t("Damit ich dich auf der Startseite und im Training beim Namen anspreche. Du kannst das jederzeit ändern.")}</p>}
        actions={
          <>
            {!name && (
              <button class="btn ghost" onClick={onNext}>
                {t("Lieber nicht")}
              </button>
            )}
            {next}
          </>
        }
      >
        <form
          class="stage-field"
          onSubmit={(e) => {
            e.preventDefault();
            onNext();
          }}
        >
          <input
            ref={input}
            value={name}
            maxLength={NAME_MAX}
            onInput={(e) => onChange({ ...profile, name: (e.target as HTMLInputElement).value })}
            placeholder={t("Dein Vorname oder Spitzname")}
            autocomplete="given-name"
            enterkeyhint="next"
            aria-label={t("Wie soll ich dich nennen?")}
          />
        </form>
        {suggestion && !name && (
          <div class="stage-chips">
            <button class="stage-chip" onClick={() => onChange({ ...profile, name: suggestion })}>
              {t("„{name}“ übernehmen", { name: suggestion })}
            </button>
          </div>
        )}
      </Stage>
    );
  }

  if (kind === "goal") {
    const full = profile.goals.length >= MAX_GOALS;
    return (
      <Stage
        {...frame}
        mood={profile.goals.length ? "wow" : "think"}
        say={goalReply(profile.goals)}
        sub={<p>{t("Such dir bis zu {n} Ziele aus. Danach richte ich Training, Rundgang und Startseite darauf aus.", { n: MAX_GOALS })}</p>}
        actions={next}
      >
        <div class="stage-choices cols" role="group" aria-label={t("Deine Ziele")}>
          {GOALS.map((g) => {
            const on = profile.goals.includes(g.key);
            return (
              <button key={g.key} class="stage-choice" aria-pressed={on} disabled={full && !on} onClick={() => onChange({ ...profile, goals: toggleGoal(profile.goals, g.key) })}>
                <span class="stage-choice-text">
                  {g.label}
                  <small>{g.sub}</small>
                </span>
                {on && <span class="stage-choice-rank tnum">{profile.goals.indexOf(g.key) + 1}</span>}
              </button>
            );
          })}
        </div>
        <p class="stage-note">{t("Die Nummer zeigt die Reihenfolge: das erste Ziel bekommt den Vorrang im Training.")}</p>
      </Stage>
    );
  }

  const minutes = profile.minutes;
  return (
    <Stage
      {...frame}
      mood={minutes ? "happy" : "think"}
      say={minutes ? t("{m} Minuten reichen, wenn sie jeden Tag stattfinden.", { m: minutes }) : t("Wie viel Zeit hast du pro Tag?")}
      sub={<p>{t("Ich plane deine tägliche Trainingseinheit genau so lang. Mehr zu tun als geplant ist immer möglich.")}</p>}
      actions={next}
    >
      <div class="stage-choices" role="group" aria-label={t("Trainingszeit")}>
        {START_MINUTES.map((m) => (
          <button key={m} class="stage-choice" aria-pressed={minutes === m} onClick={() => onChange({ ...profile, minutes: m })}>
            <span class="stage-choice-icon tnum">{m}</span>
            <span class="stage-choice-text">{minutesText(m)}</span>
          </button>
        ))}
      </div>
    </Stage>
  );
}
