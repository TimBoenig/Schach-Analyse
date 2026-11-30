// Lucena's remark next to a statistic: her small portrait, one or two
// sentences about what the numbers right below mean, and at most one next
// step. It sits in the page flow (no popup, no extra card), so it never
// interrupts; the fullscreen guides stay in ui/stage.
import type { ComponentChildren } from "preact";

import { COACH_NAME, CoachAvatar, type Mood } from "./Coach";
import { openStage } from "./stage/store";
import type { GuideId } from "./stage/guides";
import { t } from "../i18n";

export function LucenaNote({
  mood = "happy",
  children,
  action,
  guide,
  class: extra = "",
}: {
  mood?: Mood;
  children: ComponentChildren;
  /** One next step, usually a small button. */
  action?: ComponentChildren;
  /** Page guide Lucena can walk through when asked. */
  guide?: GuideId;
  class?: string;
}) {
  return (
    <aside class={`lucena-note ${extra}`} aria-label={t("Hinweis von {name}", { name: COACH_NAME })}>
      <CoachAvatar mood={mood} size={30} />
      <div class="lucena-note-body">
        <p class="lucena-note-text">
          <span class="lucena-note-name">{COACH_NAME}</span>
          {children}
        </p>
        {(action || guide) && (
          <div class="lucena-note-actions">
            {action}
            {guide && (
              <button class="link-btn" onClick={() => openStage({ kind: "page", subject: guide })}>
                {t("Erklär mir die Seite")}
              </button>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
