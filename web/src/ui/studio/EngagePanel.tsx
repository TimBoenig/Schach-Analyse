// The like and comment calls of a video in the editor (Video tab): place them automatically, add one at the playhead,
// change the line, the quiz answers or where the arrow points, move or remove one. The calls themselves are drawn by
// engage.ts on top of the whole video.
import { lang, t } from "../../i18n";
import { autoEngage, ENGAGE_HINT, ENGAGE_LABEL, engageDefault, newEngage, type AppButton } from "./engage";
import { ENGAGE_KINDS, type Engage, type EngageKind, type StudioProject } from "./model";
import { Section } from "./studioUi";
import type { Timeline } from "./timeline";

const mmss = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;
const BUTTONS: AppButton[] = ["like", "comment", "save"];
const BUTTON_LABEL: Record<AppButton, () => string> = { like: () => t("Herz"), comment: () => t("Kommentar"), save: () => t("Speichern") };

export function EngagePanel({ project, timeline, time, onChange, onSeek }: { project: StudioProject; timeline: Timeline; time: number; onChange: (engage: Engage[]) => void; onSeek: (t: number) => void }) {
  const list = [...(project.engage ?? [])].sort((a, b) => a.at - b.at);
  const l = project.lang ?? lang();
  const set = (id: string, patch: Partial<Engage>) => onChange(list.map((e) => (e.id === id ? { ...e, ...patch } : e)));
  const add = (kind: EngageKind) => {
    const at = Math.min(Math.max(0, time), Math.max(0, timeline.total - 1));
    onChange([...list, newEngage(kind, at, kind === "quiz" ? { options: ["A", "B"] } : {})]);
  };
  const auto = () => onChange(autoEngage(timeline, { kinds: ["like", "comment", "follow"], question: project.post?.split("\n").find((x) => x.trim().endsWith("?")) }));

  return (
    <Section id="engage" title={t("Likes und Kommentare holen")} summary={list.length ? t("{n} Aufrufe", { n: list.length }) : t("aus")}>
      <p class="studio-hint">{t("Kurze Animationen, die zum Liken, Kommentieren, Speichern oder Folgen einladen. Ohne Emojis, im Stil des Videos.")}</p>
      <div class="studio-modal-actions">
        <button class="btn" onClick={auto}>
          {list.length ? t("Neu verteilen") : t("Automatisch setzen")}
        </button>
        {list.length > 0 && (
          <button class="btn ghost" onClick={() => onChange([])}>
            {t("Alle entfernen")}
          </button>
        )}
      </div>
      <div class="ql-add-engage">
        {ENGAGE_KINDS.map((k) => (
          <button key={k} class="btn ghost small" title={ENGAGE_HINT[k]()} onClick={() => add(k)}>
            {`+ ${ENGAGE_LABEL[k]()}`}
          </button>
        ))}
      </div>
      <ul class="ql-engage-list">
        {list.map((e) => (
          <li key={e.id}>
            <div class="ql-engage-head">
              <b>{ENGAGE_LABEL[e.kind]()}</b>
              <button class="ql-time" onClick={() => onSeek(e.at + 0.6)} title={t("Zu dieser Stelle springen")}>
                {mmss(e.at)}
              </button>
              <button class="btn ghost small" onClick={() => set(e.id, { at: Math.max(0, Math.round((e.at - 0.5) * 100) / 100) })} aria-label={t("Früher")}>
                {t("−0,5 s")}
              </button>
              <button class="btn ghost small" onClick={() => set(e.id, { at: Math.min(timeline.total - 0.5, Math.round((e.at + 0.5) * 100) / 100) })} aria-label={t("Später")}>
                {t("+0,5 s")}
              </button>
              <button class="btn ghost small" onClick={() => set(e.id, { at: Math.round(time * 100) / 100 })} title={t("Auf die Abspielposition legen")}>
                {t("Hierher")}
              </button>
              <button class="ql-x" onClick={() => onChange(list.filter((x) => x.id !== e.id))} aria-label={t("Entfernen")}>
                ✕
              </button>
            </div>
            {e.kind !== "follow" && (
              <input value={e.text} placeholder={engageDefault(e.kind, l)} maxLength={120} onInput={(ev) => set(e.id, { text: ev.currentTarget.value })} aria-label={t("Text")} />
            )}
            {e.kind === "quiz" && (
              <div class="ql-quiz-opts">
                {[0, 1, 2].map((i) => (
                  <input
                    key={i}
                    value={e.options[i] ?? ""}
                    placeholder={i < 2 ? `${String.fromCharCode(65 + i)}) …` : t("C (optional)")}
                    maxLength={40}
                    onInput={(ev) => {
                      const next = [...e.options];
                      next[i] = ev.currentTarget.value;
                      set(e.id, { options: next.map((x) => x ?? "").filter((x, k) => x.trim() || k < 2) });
                    }}
                  />
                ))}
              </div>
            )}
            {e.kind === "point" && (
              <div class="ql-quiz-opts">
                {BUTTONS.map((b) => (
                  <button key={b} class={`btn small ${e.options[0] === b ? "primary" : "ghost"}`} onClick={() => set(e.id, { options: [b] })}>
                    {BUTTON_LABEL[b]()}
                  </button>
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>
    </Section>
  );
}
