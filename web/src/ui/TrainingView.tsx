// The training area: the session of the day, the exercise library and the
// progress page. A running session replaces all three (focus mode).
import { useState } from "preact/hooks";

import { MOTIF_TRAINING, type ErrorMotif } from "../domain/profile/errorMotifs";
import { CATEGORIES, type Category, FOCUS, type FocusSkill, focusDrill, gameExercises, motifExercises, pickSession, SESSION_SIZE } from "../domain/training";
import { MOTIF_LABELS } from "./moves/motifs";
import { NeedNames } from "./Coach";
import { PageHeader } from "./Layout";
import { navigate, type TrainingTab } from "./router";
import type { GuideId } from "./stage/guides";
import { GuideButton, usePageGuide } from "./stage/PageGuide";
import { EndgameSchool } from "./training/EndgameSchool";
import { LibraryPage } from "./training/Library";
import { ProgressPage } from "./training/Progress";
import { PuzzlesPage } from "./training/Puzzles";
import { Session } from "./training/Session";
import type { SessionSpec } from "./training/shared";
import { QuickTiles, TodayPage } from "./training/Today";
import { useTraining } from "./training/useTraining";
import { t } from "../i18n";

// The endgame school explains itself; it has no guide of its own.
const GUIDE: Partial<Record<TrainingTab, GuideId>> = { heute: "training", uebungen: "exercises", fortschritt: "progress" };
// Route part of a link that practises one game: #/training/uebungen/partie-<game id>.
const GAME_PREFIX = "partie-";
// "Üben" next to an error pattern in the statistics: #/training/uebungen/muster-<pattern>.
export const MOTIF_PREFIX = "muster-";
// A step of "Dein Plan" for middlegame, time or consistency: #/training/uebungen/fokus-<skill>.
const FOCUS_PREFIX = "fokus-";

export function TrainingView({ tab = "heute", category }: { tab?: TrainingTab; category?: string }) {
  // Puzzles need no own games, so they work before the first import (and skip the profile build).
  return tab === "puzzles" ? <PuzzlesPage header={<PageHeader />} /> : <OwnTraining tab={tab} category={category} />;
}

function OwnTraining({ tab, category }: { tab: Exclude<TrainingTab, "puzzles">; category?: string }) {
  const tk = useTraining();
  const [session, setSession] = useState<SessionSpec | null>(null);
  const [autoStarted, setAutoStarted] = useState(false);
  const ready = !tk.loading && !tk.error && Boolean(tk.usernames?.length) && !session;
  const guide = GUIDE[tab];
  usePageGuide(guide ?? "training", ready && Boolean(guide));

  // "Fehler üben" in a game report: the exercises made from that game, in move order.
  const fromGame = category?.startsWith(GAME_PREFIX) ? category.slice(GAME_PREFIX.length) : null;
  const [noGameExercises, setNoGameExercises] = useState(false);
  if (!autoStarted && !tk.loading && fromGame) {
    setAutoStarted(true);
    const ids = gameExercises(tk.pool, fromGame);
    if (ids.length) setSession({ title: t("Fehler aus dieser Partie"), ids });
    else setNoGameExercises(true);
  }

  // A pattern from "Häufigste Fehler": the puzzles made from exactly those
  // errors; without any, the training area that practises the pattern.
  const motif = category?.startsWith(MOTIF_PREFIX) ? (category.slice(MOTIF_PREFIX.length) as ErrorMotif) : null;
  if (!autoStarted && !tk.loading && motif && motif in MOTIF_TRAINING && tk.pool.length) {
    setAutoStarted(true);
    const own = motifExercises(tk.pool, motif).slice(0, SESSION_SIZE);
    const area = MOTIF_TRAINING[motif];
    const ids = own.length ? own : pickSession(tk.pool.filter((e) => e.category === area), tk.progress, tk.today);
    if (ids.length) setSession({ title: own.length ? MOTIF_LABELS[motif].label : CATEGORIES[area].label, ids });
  }

  const focus = category?.startsWith(FOCUS_PREFIX) ? (category.slice(FOCUS_PREFIX.length) as FocusSkill) : null;
  if (!autoStarted && !tk.loading && focus && focus in FOCUS) {
    setAutoStarted(true);
    const d = focusDrill(focus, tk.pool, tk.progress, tk.today);
    if (d) setSession(d);
  }

  // A link from the statistics ("Blunder-Check üben") starts that area at once.
  // Openings are the exception: they are the player's own choice, so the link
  // only opens the picker.
  if (!autoStarted && !tk.loading && category && category in CATEGORIES && tk.pool.length) {
    setAutoStarted(true);
    if (category !== "repertoire") {
      const ids = pickSession(
        tk.pool.filter((e) => e.category === category),
        tk.progress,
        tk.today,
      );
      if (ids.length) setSession({ title: CATEGORIES[category as Category].label, ids });
    }
  }

  if (session) {
    return <Session spec={session} t={tk} onExit={() => setSession(null)} />;
  }

  const header = <PageHeader actions={ready && guide ? <GuideButton id={guide} /> : undefined} />;

  if (tk.loading) {
    return (
      <div>
        {header}
        <div class="dash">
          <div class="skeleton span-12" style={{ height: "300px" }} />
          <div class="skeleton span-8" style={{ height: "190px" }} />
          <div class="skeleton span-4" style={{ height: "190px" }} />
        </div>
      </div>
    );
  }
  const noName = Boolean(tk.usernames && !tk.usernames.length);
  if (noName && (tab === "heute" || tab === "fortschritt")) {
    return (
      <div>
        {header}
        <NeedNames what={t("baue ich dir aus deinen Partien Übungen und einen Trainingsplan.")} />
        <QuickTiles t={tk} start={setSession} />
      </div>
    );
  }
  if (tk.error) {
    return (
      <div>
        {header}
        <p class="error">{tk.error}</p>
      </div>
    );
  }

  return (
    <div>
      {header}
      {tk.profile?.is_empty && tab === "uebungen" && (
        <div class="card notice tn-notice">
          <span>{t("Noch keine Partie analysiert: Endspiel-Grundlagen und Eröffnungen kannst du schon üben. Aufgaben aus deinen Fehlern kommen dazu, sobald Partien analysiert sind.")}</span>
          <button class="btn small" onClick={() => navigate({ view: "games" })}>
            
            {t("Zu den Partien")}
          </button>
        </div>
      )}
      {noGameExercises && (
        <div class="card notice tn-notice">
          <span>{t("Aus dieser Partie steht gerade keine Übung in deiner Bibliothek. Hier sind die übrigen Bereiche.")}</span>
          <button class="btn small" onClick={() => setNoGameExercises(false)}>
            
            {t("Ausblenden")}
          </button>
        </div>
      )}
      {tab === "heute" && <TodayPage t={tk} start={setSession} />}
      {tab === "uebungen" && <LibraryPage t={tk} start={setSession} initial={category} />}
      {tab === "endspiele" && <EndgameSchool t={tk} start={setSession} />}
      {tab === "fortschritt" && <ProgressPage t={tk} start={setSession} />}
    </div>
  );
}
