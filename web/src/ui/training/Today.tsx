// Training, "Heute": one answer to "what do I do now?". The session of the
// day with its next position stands on top, the quick ways in and the week
// under it, and only then the longer view: what the player is working on and what to watch for in
// the next games.
import { useState } from "preact/hooks";

import { gameOfDay } from "../../domain/arcade";
import { skillCategory } from "../../domain/profile";
import {
  CATEGORIES,
  CATEGORY_ORDER,
  type Category,
  errorDeck,
  errorSession,
  estimateMinutes,
  MINUTE_CHOICES,
  OPENING_LIBRARY,
  type PlanBlock,
  schoolState,
  SESSION_SIZE,
  sessionParts,
  streak,
  themeLabel,
  weekView,
} from "../../domain/training";
import { t } from "../../i18n";
import { ARCADE_INFO } from "../arcade/info";
import { IconBolt, IconChevron, IconCrown, IconOpenings, IconPlay, IconReset, IconSettings, IconSpark, IconSync } from "../icons";
import { Foot } from "../kit";
import { MiniBoard } from "../openings/MiniBoard";
import { Examples } from "../profile/Findings";
import { navigate } from "../router";
import { usePuzzleState } from "./Puzzles";
import { dayLong, plural, type StartSession, weekdayShort } from "./shared";
import type { TrainingState } from "./useTraining";

/** Why the next part of the session is there: the plan's own reason for its block. */
function partReason(key: string, blocks: PlanBlock[]): string {
  if (key === "warmup") return blocks.filter((b) => b.category === "review").map((b) => b.reason).join(" ");
  if (key === "main") return blocks.find((b) => b.category !== "review")?.reason ?? "";
  return t("Gemischte Aufgaben sind im Moment schwerer, bleiben aber besser hängen: In der Partie sagt dir auch niemand, welche Art Stellung kommt.");
}

function SessionCard({ t: tk, start }: { t: TrainingState; start: StartSession }) {
  const plan = tk.plan!;
  const [tune, setTune] = useState(false);
  // Plans saved before openings became the player's choice may still list drills.
  const assigned = (id: string) => tk.byId.has(id) && tk.byId.get(id)!.kind !== "repertoire";
  const blocks = plan.blocks.map((b) => ({ ...b, exercise_ids: b.exercise_ids.filter(assigned) })).filter((b) => b.exercise_ids.length > 0);
  const isOpen = (id: string) => tk.byId.has(id) && tk.progress[id]?.last !== tk.today;
  // Warm-up, main theme, then the rest mixed: see sessionParts.
  const openParts = sessionParts(blocks, isOpen);
  const allParts = sessionParts(blocks, (id) => tk.byId.has(id));
  const open = openParts.flatMap((p) => p.ids);
  const total = allParts.reduce((s, p) => s + p.ids.length, 0);
  const done = total - open.length;
  const today = tk.log[tk.today];
  const next = open.map((id) => tk.byId.get(id)!).find((e) => e.kind !== "repertoire");
  const firstOpen = allParts.findIndex((p) => p.ids.some(isOpen));
  // "Heute im Fokus: A und B": the lead goes into the small line, the topic is the headline.
  const cut = plan.headline.indexOf(": ");
  const run = () => start({ title: t("Einheit von heute"), ids: open, parts: openParts });

  if (!total) {
    return (
      <section class="card span-12 td">
        <div class="td-text">
          <span class="eyebrow">{dayLong(tk.today)}</span>
          <h2 class="td-title">{t("Für deinen Tagesplan brauche ich analysierte Partien.")}</h2>
          <p class="td-sub">{t("Die Aufgaben entstehen aus Stellungen, in denen du danebengegriffen hast. Alles hier unten geht schon jetzt.")}</p>
          <div class="td-actions">
            <button class="btn primary big" onClick={() => navigate({ view: "games" })}>
              {t("Zu den Partien")}
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section class={`card span-12 td${next ? " with-board" : ""}`}>
      <div class="td-text">
        <span class="eyebrow">{open.length && cut > 0 ? `${dayLong(tk.today)} · ${plan.headline.slice(0, cut)}` : dayLong(tk.today)}</span>
        <h2 class="td-title">{open.length ? plan.headline.slice(cut > 0 ? cut + 2 : 0) : t("Für heute bist du fertig.")}</h2>
        <p class="td-sub">
          {open.length
            ? t("{n} · etwa {estimateMinutes} Minuten · alle aus deinen eigenen Partien", { n: done ? t("Noch {plural}", { plural: plural(open.length, t("Aufgabe"), t("Aufgaben")) }) : plural(open.length, t("Aufgabe"), t("Aufgaben")), estimateMinutes: estimateMinutes(open, tk.byId) })
            : t("{n}Morgen stelle ich dir eine neue Einheit zusammen. Wenn du weitermachen willst: In den Übungen wartet mehr.", { n: today ? t("{correct} von {done} auf Anhieb gelöst. ", { correct: today.correct, done: today.done }) : "" })}
        </p>
        <div class="td-ticks" role="img" aria-label={t("{done} von {total} erledigt", { done, total })}>
          {allParts.map((p) => (
            <span key={p.key} style={{ flex: p.ids.length }}>
              {p.ids.map((id) => (
                <i key={id} class={isOpen(id) ? "" : "on"} />
              ))}
            </span>
          ))}
        </div>
        <ol class="td-steps" aria-label={t("Ablauf der Einheit")}>
          {allParts.map((p, i) => {
            const left = p.ids.filter(isOpen).length;
            const state = !left ? "done" : i === firstOpen ? "cur" : "todo";
            const reason = state === "cur" ? partReason(p.key, blocks) : "";
            return (
              <li key={p.key} class={`td-step ${state}`}>
                <span class="td-step-mark" aria-hidden="true">
                  {left ? i + 1 : "✓"}
                </span>
                <strong>{p.key === "warmup" ? p.sub : p.key === "mix" ? p.sub || p.title : p.title}</strong>
                <span class="td-step-meta tnum">{left ? plural(left, t("Aufgabe"), t("Aufgaben")) : t("erledigt")}</span>
                {reason && <p class="td-step-why">{reason}</p>}
              </li>
            );
          })}
        </ol>
        <div class="td-actions">
          {open.length > 0 ? (
            <button class="btn primary big" onClick={run}>
              <IconPlay /> {done ? t("Einheit fortsetzen") : t("Einheit starten")}
            </button>
          ) : (
            <button class="btn primary big" onClick={() => navigate({ view: "training", tab: "uebungen" })}>
              {t("Weiter üben")}
            </button>
          )}
          <button class={`btn big td-tune-btn${tune ? " on" : ""}`} aria-expanded={tune} onClick={() => setTune(!tune)}>
            <IconSettings /> {t("Anpassen")}
          </button>
        </div>
        {tune && (
          <div class="td-tune">
            <div class="td-tune-field">
              <span class="eyebrow">{t("Zeit pro Tag")}</span>
              <div class="segmented" role="radiogroup" aria-label={t("Zeit pro Tag")}>
                {MINUTE_CHOICES.map((m) => (
                  <button key={m} role="radio" aria-checked={tk.prefs.minutes === m} class={tk.prefs.minutes === m ? "active" : ""} onClick={() => tk.setPrefs({ ...tk.prefs, minutes: m })}>
                    {t("{m} Min", { m })}
                  </button>
                ))}
              </div>
            </div>
            <label class="td-tune-field">
              <span class="eyebrow">{t("Schwerpunkt")}</span>
              <select value={tk.prefs.focus} onChange={(e) => tk.setPrefs({ ...tk.prefs, focus: e.currentTarget.value as Category | "auto" })}>
                <option value="auto">{t("Automatisch aus deinen Partien")}</option>
                {CATEGORY_ORDER.filter((c) => c !== "repertoire").map((c) => (
                  <option key={c} value={c}>
                    {CATEGORIES[c].label}
                  </option>
                ))}
              </select>
            </label>
            <button class="btn ghost" onClick={tk.rebuild} title={t("Stellt die Einheit mit anderen Aufgaben neu zusammen")}>
              <IconSync /> {t("Andere Aufgaben")}
            </button>
          </div>
        )}
      </div>
      {next && (
        <button class="td-board" onClick={run} aria-label={done ? t("Einheit fortsetzen") : t("Einheit starten")}>
          <MiniBoard fen={next.fen} flipped={next.fen.split(" ")[1] === "b"} />
          <span class="td-board-cap">
            <strong>{t("{n} am Zug", { n: next.fen.split(" ")[1] === "b" ? t("Schwarz") : t("Weiß") })}</strong>
            <span>{CATEGORIES[next.category].label}</span>
          </span>
        </button>
      )}
    </section>
  );
}

/** The ways to train besides the plan, one tap each. They work without own games too, except the error deck. */
export function QuickTiles({ t: tk, start }: { t: TrainingState; start: StartSession }) {
  const [puzzles] = usePuzzleState();
  const deck = errorDeck(tk.pool, tk.progress, tk.today);
  const school = schoolState(tk.progress);
  const game = gameOfDay(tk.today);
  return (
    <div class="span-12 tq">
      {deck.total > 0 && (
        <button class="card tq-tile" onClick={() => start({ title: t("Fehlerkartei"), ids: errorSession(tk.pool, tk.progress, tk.today, SESSION_SIZE) })}>
          <IconReset />
          <strong>{t("Fehlerkartei")}</strong>
          <span>{deck.due ? t("{due} fällig", { due: deck.due }) : t("{n} von {total} sitzen", { n: deck.mastered, total: deck.total })}</span>
        </button>
      )}
      <button class="card tq-tile" onClick={() => navigate({ view: "training", tab: "puzzles" })}>
        <IconSpark />
        <strong>{t("Puzzles")}</strong>
        <span>{t("Wertung {rating}", { rating: puzzles?.rating ?? "" })}</span>
      </button>
      <button class="card tq-tile" onClick={() => navigate({ view: "training", tab: "uebungen", category: "repertoire" })}>
        <IconOpenings />
        <strong>{t("Eröffnung lernen")}</strong>
        <span>{t("{n} zur Auswahl", { n: OPENING_LIBRARY.length })}</span>
      </button>
      {!deck.total && (
        <button class="card tq-tile" onClick={() => navigate({ view: "training", tab: "endspiele" })}>
          <IconCrown />
          <strong>{t("Endspiele")}</strong>
          <span>{t("{n} von {total}", { n: school.solved, total: school.total })}</span>
        </button>
      )}
      <button class="card tq-tile" onClick={() => navigate({ view: "arcade" })}>
        <IconBolt />
        <strong>{t("Arcade")}</strong>
        <span>{t("Heute: {game}", { game: ARCADE_INFO[game].name })}</span>
      </button>
    </div>
  );
}

/** The week at a glance: which days were trained, their themes, the weekly target and the streak. */
function WeekCard({ t: tk }: { t: TrainingState }) {
  if (!tk.week) return null;
  const w = weekView(tk.week, tk.log, tk.today);
  const days = streak(tk.log, tk.today);
  return (
    <section class="card span-12 tw">
      <header class="card-head">
        <h3>{t("Deine Woche")}</h3>
        <span class="card-tag tnum">
          {t("{trained} von {target} Tagen", { trained: w.trained, target: w.target })}
          {days > 1 && ` · ${t("{n} Tage in Folge", { n: days })}`}
        </span>
      </header>
      <ol class="tw-days">
        {w.days.map((d) => (
          <li key={d.date} class={`tw-day ${d.state}${d.isToday ? " today" : ""}`} aria-current={d.isToday ? "date" : undefined}>
            <span class="tw-mark" aria-hidden="true">
              {d.state === "done" ? "✓" : ""}
            </span>
            <span class="tw-dow">{weekdayShort(d.date)}</span>
            <span class="tw-theme">{themeLabel(d.theme)}</span>
            {d.done > 0 && <span class="tw-n tnum">{`${d.correct} / ${d.done}`}</span>}
          </li>
        ))}
      </ol>
      <Foot label={t("Wie entsteht die Woche?")}>
        {t("Deine größte Schwäche kommt dreimal pro Woche dran, die zweite zweimal, die dritte einmal, nie zweimal am Stück. Sonntag ist Wiederholung. Verteiltes, gemischtes Üben bleibt nachweislich besser hängen als alles an einem Tag. Unter einem trainierten Tag steht, wie viele Aufgaben du auf Anhieb gelöst hast.")}
      </Foot>
    </section>
  );
}

/** The longer-term priorities from the profile, each with its steps and examples from the player's own games. */
function FocusCard({ t: tk }: { t: TrainingState }) {
  const items = tk.profile?.training_plan ?? [];
  const [open, setOpen] = useState<string | null>(null);
  if (!items.length) return null;
  const pool = tk.profile?.exercises ?? [];
  return (
    <section class="card span-7 tf">
      <header class="card-head">
        <div>
          <h3>{t("Woran du arbeitest")}</h3>
          <p class="card-sub">{t("Deine Schwerpunkte für die nächsten Wochen, nach Dringlichkeit.")}</p>
        </div>
      </header>
      <div class="tf-list">
        {items.map((it) => {
          const cat = skillCategory(it.focus_skill, pool);
          const isOpen = open === it.title;
          return (
            <div key={it.title} class={`tf-item${isOpen ? " open" : ""}`}>
              <button class="tf-head" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : it.title)}>
                <span class="tf-num tnum">{it.priority}</span>
                <span class="tf-text">
                  <strong>{it.title}</strong>
                  <small>{it.reason}</small>
                </span>
                <IconChevron />
              </button>
              {isOpen && (
                <div class="tf-body">
                  <ul>
                    {it.steps.map((st) => (
                      <li key={st}>{st}</li>
                    ))}
                  </ul>
                  <Examples refs={it.examples} />
                  {cat && (
                    <button class="btn small" onClick={() => navigate({ view: "training", tab: "uebungen", category: cat })}>
                      <IconPlay /> {t("{label} üben", { label: CATEGORIES[cat].label })}
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function TipsCard({ tips, wide }: { tips: string[]; wide: boolean }) {
  return (
    <section class={`card ${wide ? "span-12" : "span-5"} tt`}>
      <header class="card-head">
        <div>
          <h3>{t("Für deine nächsten Partien")}</h3>
          <p class="card-sub">{t("Kein Üben, sondern Vorsätze: aus den Mustern, die in deinen Partien wiederkehren.")}</p>
        </div>
      </header>
      <ol class="tt-list">
        {tips.map((tip, i) => (
          <li key={tip}>
            <span class="tt-num tnum" aria-hidden="true">
              {i + 1}
            </span>
            {tip}
          </li>
        ))}
      </ol>
    </section>
  );
}

export function TodayPage({ t: tk, start }: { t: TrainingState; start: StartSession }) {
  if (!tk.plan) return null;
  const hasFocus = Boolean(tk.profile?.training_plan.length);
  return (
    <div class="dash tn">
      <SessionCard t={tk} start={start} />
      <QuickTiles t={tk} start={start} />
      <WeekCard t={tk} />
      <FocusCard t={tk} />
      {tk.plan.tips.length > 0 && <TipsCard tips={tk.plan.tips} wide={!hasFocus} />}
    </div>
  );
}
