// Training, "Puzzles": Lichess puzzles (CC0) with an own puzzle rating. Three
// ways in: rated (picked a bit below the rating, so most are solved), one
// theme, or the "Serie" that gets harder until the first miss.
import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";

import {
  NEW_PUZZLE_STATE,
  type LichessPuzzle,
  parsePuzzles,
  pickPuzzle,
  PUZZLE_THEMES,
  type PuzzleRow,
  type PuzzleState,
  puzzleExercise,
  puzzleStreak,
  puzzleTotals,
  ratingDelta,
  recordPuzzle,
  seriesTarget,
  TARGET_BELOW,
  themeRates,
  localDay,
} from "../../domain/training";
import { getSetting, setSetting } from "../../storage/db";
import { IconClose, IconPlay } from "../icons";
import { CountUp, Foot, Hero, HeroStat } from "../kit";
import { Level, Stat } from "../viz/Bars";
import { TrendChart, type TrendPoint } from "../viz/TrendChart";
import { navigate } from "../router";
import { PuzzleRunner } from "./Runners";
import { useFocusMode } from "./Session";
import { dayDate, dayShort, pct } from "./shared";
import { t } from "../../i18n";

const KEY = "training.puzzles";

let loaded: Promise<LichessPuzzle[]> | null = null;
/** The puzzle set, fetched once per page load (a static file the service worker keeps offline). */
export function loadPuzzles(): Promise<LichessPuzzle[]> {
  loaded ??= fetch("/puzzles/lichess.json")
    .then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json() as Promise<PuzzleRow[]>;
    })
    .then(parsePuzzles)
    .catch((e) => {
      loaded = null;
      throw e;
    });
  return loaded;
}

/** The stored puzzle state; it syncs across devices like every setting. */
export function usePuzzleState(): [PuzzleState | null, (s: PuzzleState) => void] {
  const [state, setState] = useState<PuzzleState | null>(null);
  useEffect(() => {
    void getSetting<PuzzleState>(KEY, NEW_PUZZLE_STATE).then((s) => setState({ ...NEW_PUZZLE_STATE, ...s }));
  }, []);
  return [
    state,
    (s) => {
      setState(s);
      void setSetting(KEY, s);
    },
  ];
}

type Mode = { kind: "rated" } | { kind: "theme"; theme: string } | { kind: "series" };

/** Rating curve, solved counts and theme rates; also shown on the progress page. */
export function PuzzleProgress({ s }: { s: PuzzleState }) {
  const today = localDay();
  const tot = puzzleTotals(s);
  const days = Object.keys(s.days).sort();
  const points: TrendPoint[] = days.map((d) => ({ t: dayDate(d).getTime(), value: s.days[d][2], label: dayShort(d), detail: t("{solved} von {done} gelöst", { solved: s.days[d][1], done: s.days[d][0] }) }));
  const rates = themeRates(s);
  const run = puzzleStreak(s, today);
  return (
    <>
      <section class="card span-12 tx-sum tp-sum">
        <Stat label={t("Puzzles heute")} value={<CountUp value={s.days[today]?.[0] ?? 0} />} sub={t("{n} gelöst", { n: s.days[today]?.[1] ?? 0 })} />
        <Stat label={t("Puzzles gesamt")} value={<CountUp value={tot.done} />} sub={tot.done ? t("{0} auf Anhieb", { 0: pct((tot.solved / tot.done) * 100) }) : t("noch keins")} />
        <Stat label={t("Tage in Folge")} value={<CountUp value={run} />} sub={t("Höchste Wertung {best}", { best: s.best })} />
        <Stat label={t("Längste Serie")} value={<CountUp value={s.streakBest} />} sub={t("Puzzles ohne Fehler")} tone={s.streakBest ? "good" : undefined} />
      </section>
      {points.length >= 2 && (
        <section class="card span-12">
          <div class="card-title">{t("Deine Puzzle-Wertung")}</div>
          <TrendChart points={points} height={200} dots label={t("Puzzle-Wertung je Tag")} />
        </section>
      )}
      {rates.length > 0 && (
        <section class="card span-12">
          <div class="card-title">{t("Themen: auf Anhieb gelöst")}</div>
          <div class="pz-rates">
            {rates.map((r) => (
              <div key={r.theme} class="pz-rate">
                <span>{PUZZLE_THEMES[r.theme]}</span>
                <Level value={r.rate * 100} tone={r.rate >= 0.7 ? "good" : r.rate < 0.5 ? "bad" : "accent"} />
                <span class="tnum small">{pct(r.rate * 100)}</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

function Run({ mode, all, s, save, onExit }: { mode: Mode; all: LichessPuzzle[]; s: PuzzleState; save: (s: PuzzleState) => void; onExit: () => void }) {
  useFocusMode();
  const [n, setN] = useState(0);
  const [over, setOver] = useState(false);
  const [delta, setDelta] = useState<number | null>(null);
  const pickNext = (st: PuzzleState, count: number) =>
    pickPuzzle(all, st.seen, mode.kind === "series" ? seriesTarget(count) : st.rating - TARGET_BELOW, mode.kind === "theme" ? mode.theme : null);
  const [pz, setPz] = useState(() => pickNext(s, 0));
  if (!pz) return null;
  const ex = puzzleExercise(pz);
  const series = mode.kind === "series";
  const title = series ? t("Serie") : mode.kind === "theme" ? PUZZLE_THEMES[mode.theme] : t("Gewertet");

  return (
    <div class="ts">
      <header class="ts-bar">
        <button class="btn ghost small ts-exit" onClick={onExit}>
          <IconClose /> <span>{t("Beenden")}</span>
        </button>
        <div class="ts-title">
          <strong>{title}</strong>
          <span class="tnum">
            {series ? t("{n} gelöst · Rekord {best}", { n, best: s.streakBest }) : t("Wertung {rating}", { rating: s.rating })}
            {delta !== null && !series && <b class={`pz-delta ${delta >= 0 ? "up" : "down"}`}>{delta >= 0 ? `+${delta}` : delta}</b>}
          </span>
        </div>
        <span class="ts-count tnum">{n + 1}</span>
      </header>
      <div class="ts-run">
        <PuzzleRunner
          key={pz.id}
          ex={ex}
          nextLabel={series && over ? t("Serie beenden") : t("Nächstes Puzzle")}
          onResult={(ok) => {
            const next = recordPuzzle(s, pz, ok, localDay(), !series);
            if (series) {
              if (ok) setN((v) => v + 1);
              else setOver(true);
              next.streakBest = Math.max(next.streakBest, n + (ok ? 1 : 0));
            } else setDelta(ratingDelta(s, pz.rating, ok));
            save(next);
          }}
          onNext={() => {
            if (series && over) return onExit();
            if (!series) setN((v) => v + 1);
            setPz(pickNext(s, series ? n : 0));
            window.scrollTo(0, 0);
          }}
        />
      </div>
    </div>
  );
}

export function PuzzlesPage({ header }: { header: ComponentChildren }) {
  const [s, save] = usePuzzleState();
  const [all, setAll] = useState<LichessPuzzle[] | null>(null);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<Mode | null>(null);
  useEffect(() => {
    loadPuzzles().then(setAll, (e: Error) => setError(e.message));
  }, []);

  if (mode && s && all) return <Run mode={mode} all={all} s={s} save={save} onExit={() => setMode(null)} />;
  if (error || !s || !all)
    return (
      <div>
        {header}
        {error ? <p class="error">{t("Die Puzzles konnten nicht geladen werden: {error}", { error })}</p> : <div class="dash"><div class="skeleton span-12" style={{ height: "260px" }} /></div>}
      </div>
    );

  const tot = puzzleTotals(s);
  return (
    <div>
    {header}
    <div class="dash">
      <Hero
        kicker={t("Puzzles von Lichess")}
        title={tot.done ? t("Weiter geht's. Ein Puzzle dauert keine Minute.") : t("Löse dein erstes Puzzle. Ein Puzzle dauert keine Minute.")}
        sub={t("Die Puzzles liegen knapp unter deiner Wertung: Die meisten löst du beim ersten oder zweiten Versuch.")}
        aside={<HeroStat big={<CountUp value={s.rating} />} label={t("Puzzle-Wertung")} sub={s.games < 10 ? t("vorläufig") : undefined} />}
      >
        <div class="td-actions">
          <button class="btn primary big" onClick={() => setMode({ kind: "rated" })}>
            <IconPlay /> {t("Puzzle starten")}
          </button>
          <button class="btn big" onClick={() => setMode({ kind: "series" })}>
            {t("Serie spielen")}
          </button>
        </div>
      </Hero>
      <section class="card span-12">
        <div class="card-title">{t("Nach Thema üben")}</div>
        <div class="pz-themes">
          {Object.entries(PUZZLE_THEMES).map(([key, label]) => {
            const [done, ok] = s.themes[key] ?? [0, 0];
            return (
              <button key={key} class="pz-theme" onClick={() => setMode({ kind: "theme", theme: key })}>
                <strong>{label}</strong>
                <span class="small faint tnum">{done ? t("{0} gelöst", { 0: pct((ok / done) * 100) }) : t("neu")}</span>
              </button>
            );
          })}
        </div>
      </section>
      <PuzzleProgress s={s} />
      <div class="span-12">
        <Foot label={t("Woher kommen die Puzzles?")}>
          {t("Aus der freien Puzzle-Datenbank von Lichess (CC0): {n} oft gespielte und gut bewertete Puzzles von 400 bis 2700. Die Wertung steigt bei gelösten und fällt bei verpassten Puzzles, wie eine Elo-Zahl. Die Serie ist ungewertet: Sie beginnt leicht und wird mit jedem Puzzle schwerer, bis zum ersten Fehler.", { n: all.length })}
        </Foot>
      </div>
    </div>
    </div>
  );
}

/** "Heute": the puzzle rating and a way in, for a quick round besides the plan. */
export function PuzzleTeaser() {
  const [s] = usePuzzleState();
  if (!s) return null;
  const today = s.days[localDay()]?.[0] ?? 0;
  return (
    <section class="card span-6 pz-teaser">
      <div>
        <div class="card-title">{t("Puzzles von Lichess")}</div>
        <p class="small faint">{today ? t("Heute schon {n} Puzzles. Noch eins?", { n: today }) : t("Kurz und leicht zum Einstieg: ein Puzzle dauert keine Minute.")}</p>
      </div>
      <span class="pz-teaser-rating tnum">{s.rating}</span>
      <button class="btn primary" onClick={() => navigate({ view: "training", tab: "puzzles" })}>
        <IconPlay /> {t("Puzzles lösen")}
      </button>
    </section>
  );
}

/** "Fortschritt": the puzzle part, once at least one puzzle was played. */
export function PuzzleProgressCards() {
  const [s] = usePuzzleState();
  return s && puzzleTotals(s).done > 0 ? <PuzzleProgress s={s} /> : null;
}
