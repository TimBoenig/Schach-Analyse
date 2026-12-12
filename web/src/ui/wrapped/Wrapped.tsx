// The player report in full screen: Lucena first goes through the games (the
// profile of the chosen period is built), then tells them as slides, one
// after the other like a story. Tap or swipe to move on, hold to pause; on
// a wide screen the story stands in the middle with arrows beside it.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";

import { buildProfileInWorker } from "../../app/profileClient";
import { statsFormat } from "../../domain/analysisDepth";
import { buildWrapped, reportGames, WRAPPED_MIN_GAMES, type WrappedPeriod, type WrappedPeriodKey, wrappedCounts, wrappedPeriod, type WrappedReport, type OutroSlide, widerPeriod } from "../../domain/profile/wrapped";
import { t } from "../../i18n";
import { listStatGames } from "../../app/statGames";
import { getSetting } from "../../storage/db";
import { COACH_NAME, CoachAvatar } from "../Coach";
import { IconClose, IconNext, IconPrev, IconPause, IconPlay, IconReset, IconShare } from "../icons";
import { navigate } from "../router";
import { Typed } from "../stage/Stage";
import { useBulletPrefs } from "../useAnalysisPrefs";
import { shareCard, type ShareOutcome } from "./shareCard";
import { legendSrc, MeContext, useMyPicture } from "./pictures";
import { SLIDE_SECONDS, SLIDE_TONE, SlideView, SummaryCard } from "./slides";
import "./wrapped.css";

const reducedMotion = () => typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

// The intro screen while the profile is built stays at least this long, so the
// steps can be read even when the profile came from the cache.
const LOADING_MIN_MS = 2600;
// A press longer than this pauses instead of moving on.
const HOLD_MS = 220;
const SWIPE_PX = 50;

type State = { phase: "loading"; games: number } | { phase: "empty"; games: number; period: WrappedPeriod; wider: WrappedPeriod | null; widerGames: number } | { phase: "error"; message: string } | { phase: "ready"; report: WrappedReport; name: string };

function useReport(periodKey: WrappedPeriodKey): State {
  const [state, setState] = useState<State>({ phase: "loading", games: 0 });
  const { excludeBullet, excludeBots, ready } = useBulletPrefs();
  useEffect(() => {
    if (!ready) return;
    let alive = true;
    setState({ phase: "loading", games: 0 });
    const started = performance.now();
    void (async () => {
      try {
        const [names, all] = await Promise.all([getSetting<string[]>("usernames", []), listStatGames()]);
        const period = wrappedPeriod(periodKey);
        const format = statsFormat("All Formats", excludeBullet);
        const games = reportGames(all, names, format, period.date);
        if (!alive) return;
        setState({ phase: "loading", games: games.length });
        if (games.length < WRAPPED_MIN_GAMES) {
          // Too few games in this span: offer the shortest one that holds enough, instead of a dead end.
          const counts = wrappedCounts(reportGames(all, names, format).map((g) => g.ts));
          const wider = widerPeriod(period.key, counts);
          await wait(started);
          if (alive) setState({ phase: "empty", games: games.length, period, wider, widerGames: wider ? counts[wider.key] : 0 });
          return;
        }
        const profile = await buildProfileInWorker({ games: all, usernames: names, format, date: period.date, color: "All Colors" });
        const report = buildWrapped(profile, games, period);
        await wait(started);
        if (alive) setState({ phase: "ready", report, name: names[0] ?? "" });
      } catch (e) {
        if (alive) setState({ phase: "error", message: e instanceof Error ? e.message : String(e) });
      }
    })();
    return () => {
      alive = false;
    };
  }, [periodKey, ready, excludeBullet, excludeBots]);
  return state;
}

function wait(started: number): Promise<void> {
  const left = reducedMotion() ? 0 : LOADING_MIN_MS - (performance.now() - started);
  return new Promise((r) => window.setTimeout(r, Math.max(0, left)));
}

const LOADING_STEPS = [t("Partien sammeln"), t("Züge bewerten"), t("Muster suchen"), t("Stil vermessen"), t("Bericht schreiben")];

function Loading({ games }: { games: number }) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setStep((s) => Math.min(LOADING_STEPS.length - 1, s + 1)), 520);
    return () => window.clearInterval(id);
  }, []);
  return (
    <div class="wr-loading" aria-live="polite">
      <div class="wr-orb-big">
        <span class="wr-halo" aria-hidden="true" />
        <CoachAvatar mood="think" size={150} />
      </div>
      <p class="wr-loading-say">{games > 0 ? t("{n} Partien. Ich lese mich ein …", { n: games }) : t("Ich lese mich ein …")}</p>
      <ol class="wr-loading-steps">
        {LOADING_STEPS.map((s, i) => (
          <li key={s} data-state={i < step ? "done" : i === step ? "on" : "todo"}>
            {s}
          </li>
        ))}
      </ol>
    </div>
  );
}

export function Wrapped({ period: initial, onClose }: { period: WrappedPeriodKey; onClose: () => void }) {
  const [period, setPeriod] = useState<WrappedPeriodKey>(initial);
  const state = useReport(period);
  const root = useRef<HTMLDivElement>(null);

  // The page behind must not scroll; the browser's back button closes the report.
  useEffect(() => {
    document.documentElement.classList.add("stage-open", "wr-open");
    history.pushState({ wrapped: true }, "");
    const onPop = () => onClose();
    window.addEventListener("popstate", onPop);
    root.current?.focus({ preventScroll: true });
    return () => {
      document.documentElement.classList.remove("stage-open", "wr-open");
      window.removeEventListener("popstate", onPop);
      if ((history.state as { wrapped?: boolean } | null)?.wrapped) history.back();
    };
  }, []);

  return (
    <div class="wr" role="dialog" aria-modal="true" aria-label={t("Spielerbericht")} tabIndex={-1} ref={root}>
      {state.phase === "ready" ? (
        <MeContext.Provider value={state.report.account}>
          <Player report={state.report} name={state.name} onClose={onClose} />
        </MeContext.Provider>
      ) : (
        <div class="wr-frame-wrap">
          <div class="wr-frame" data-tone="iris">
            <Backdrop />
            <button class="wr-x" onClick={onClose} aria-label={t("Schließen")}>
              <IconClose />
            </button>
            {state.phase === "loading" && <Loading games={state.games} />}
            {state.phase === "empty" && (
              <div class="wr-loading">
                <div class="wr-orb-big">
                  <CoachAvatar mood="sad" size={130} />
                </div>
                <p class="wr-loading-say">
                  {state.games === 0
                    ? t("Im Zeitraum „{period}“ hast du keine Partie gespielt.", { period: state.period.title })
                    : t("Im Zeitraum „{period}“ finde ich nur {n} deiner Partien. Für einen ehrlichen Bericht brauche ich mindestens {min}.", { period: state.period.title, n: state.games, min: WRAPPED_MIN_GAMES })}
                </p>
                <div class="wr-actions">
                  {state.wider ? (
                    <button class="btn primary" onClick={() => setPeriod((state.wider as WrappedPeriod).key)}>
                      {t("„{period}“ ansehen ({n} Partien)", { period: state.wider.title, n: state.widerGames })}
                    </button>
                  ) : (
                    <button
                      class="btn primary"
                      onClick={() => {
                        onClose();
                        // After the closing step back in the history, or that step would undo the page change.
                        window.setTimeout(() => navigate({ view: "games", import: true }), 120);
                      }}
                    >
                      {t("Partien laden")}
                    </button>
                  )}
                  <button class="btn ghost" onClick={onClose}>
                    {t("Schließen")}
                  </button>
                </div>
              </div>
            )}
            {state.phase === "error" && (
              <div class="wr-loading">
                <p class="wr-loading-say">{t("Der Bericht konnte nicht erstellt werden.")}</p>
                <p class="faint small">{state.message}</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Backdrop() {
  return (
    <div class="wr-bg" aria-hidden="true">
      <span class="wr-blob a" />
      <span class="wr-blob b" />
      <span class="wr-blob c" />
      <span class="wr-grain" />
    </div>
  );
}

/** A spray of sparks behind a "wow" slide; replayed on every visit by its key. */
function Burst() {
  return (
    <div class="wr-burst" aria-hidden="true">
      {Array.from({ length: 14 }, (_, i) => (
        <span key={i} style={{ "--ang": `${(i * 360) / 14}deg`, "--r": `${34 + ((i * 7) % 5) * 6}vmin`, "--dl": `${(i % 4) * 60}ms` }} />
      ))}
    </div>
  );
}

function Player({ report, name, onClose }: { report: WrappedReport; name: string; onClose: () => void }) {
  const slides = report.slides;
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [share, setShare] = useState<ShareOutcome | "busy" | null>(null);
  const [progress, setProgress] = useState(0);
  const slide = slides[index];
  const seconds = SLIDE_SECONDS[slide.kind];
  const outro = slides.find((s): s is OutroSlide => s.kind === "outro")!;
  const myPic = useMyPicture();

  const go = (to: number) => {
    const next = Math.max(0, Math.min(slides.length - 1, to));
    setIndex(next);
    setProgress(0);
  };
  const ref = useRef({ index, go, paused });
  ref.current = { index, go, paused };

  // The clock of the current slide: it runs while nothing holds it.
  useEffect(() => {
    if (!seconds || paused || reducedMotion()) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = now - last;
      last = now;
      let done = false;
      setProgress((p) => {
        const v = p + dt / (seconds * 1000);
        if (v >= 1) done = true;
        return Math.min(1, v);
      });
      if (done) ref.current.go(ref.current.index + 1);
      else raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [index, paused, seconds]);

  // A hidden tab stops the story, so nobody comes back to its end.
  useEffect(() => {
    const on = () => document.hidden && setPaused(true);
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      e.stopPropagation();
      const r = ref.current;
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        r.go(r.index + 1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        r.go(r.index - 1);
      } else if (e.key === " " && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        setPaused((p) => !p);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  // Touch and mouse on the story: a short tap moves (left third back, the rest on),
  // holding pauses, a horizontal swipe moves too, a swipe down closes.
  const press = useRef<{ x: number; y: number; at: number; held: boolean; timer: number } | null>(null);
  const onDown = (e: PointerEvent) => {
    if ((e.target as HTMLElement).closest("button, a")) return;
    const timer = window.setTimeout(() => {
      if (press.current) {
        press.current.held = true;
        setPaused(true);
      }
    }, HOLD_MS);
    press.current = { x: e.clientX, y: e.clientY, at: performance.now(), held: false, timer };
  };
  const onUp = (e: PointerEvent) => {
    const p = press.current;
    press.current = null;
    if (!p) return;
    window.clearTimeout(p.timer);
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    if (p.held) {
      setPaused(false);
      return;
    }
    if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(dy)) {
      go(index + (dx < 0 ? 1 : -1));
      return;
    }
    if (dy > SWIPE_PX * 2 && Math.abs(dy) > Math.abs(dx)) {
      onClose();
      return;
    }
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
    go(index + (e.clientX - box.left < box.width / 3 ? -1 : 1));
  };
  const onCancel = () => {
    if (press.current) window.clearTimeout(press.current.timer);
    if (press.current?.held) setPaused(false);
    press.current = null;
  };

  const doShare = async () => {
    setShare("busy");
    setShare(await shareCard(outro, name, { me: myPic, twin: outro.twinId ? legendSrc(outro.twinId) : null }));
  };

  const summary = useMemo(() => <SummaryCard s={outro} name={name} />, [outro, name]);
  const isOutro = slide.kind === "outro";

  return (
    <div class="wr-frame-wrap">
      <button class="wr-side prev" onClick={() => go(index - 1)} disabled={index === 0} aria-label={t("Zurück")}>
        <IconPrev />
      </button>
      <div class="wr-frame" data-tone={SLIDE_TONE[slide.kind]} data-kind={slide.kind}>
        <Backdrop />
        {slide.mood === "wow" && <Burst key={`burst-${slide.id}`} />}
        <header class="wr-top">
          <ol class="wr-progress" aria-label={t("Folie {n} von {total}", { n: index + 1, total: slides.length })}>
            {slides.map((s, i) => (
              <li key={s.id}>
                <span style={{ transform: `scaleX(${i < index ? 1 : i === index ? (seconds ? progress : 1) : 0})` }} />
              </li>
            ))}
          </ol>
          <div class="wr-top-row">
            <div class="wr-speaker">
              <CoachAvatar mood={slide.mood} size={40} />
              <span class="wr-speaker-name">{COACH_NAME}</span>
            </div>
            <span class="wr-spacer" />
            {seconds > 0 && (
              <button class="wr-icon" onClick={() => setPaused((p) => !p)} aria-label={paused ? t("Weiter") : t("Pause")}>
                {paused ? <IconPlay /> : <IconPause />}
              </button>
            )}
            <button class="wr-icon" onClick={onClose} aria-label={t("Schließen")}>
              <IconClose />
            </button>
          </div>
        </header>
        <div class="wr-say" key={`say-${slide.id}`} aria-live="polite">
          <Typed text={slide.say} />
        </div>
        <main class="wr-body-wrap" onPointerDown={onDown} onPointerUp={onUp} onPointerCancel={onCancel} onPointerLeave={onCancel}>
          <div class="wr-slide" key={slide.id}>
            <SlideView s={slide} summary={summary} />
          </div>
        </main>
        {isOutro && (
          <footer class="wr-actions">
            <button class="btn primary" onClick={() => void doShare()} disabled={share === "busy"}>
              <IconShare /> {share === "busy" ? t("Bild wird erstellt …") : t("Als Bild teilen")}
            </button>
            <button class="btn" onClick={() => go(0)}>
              <IconReset /> {t("Nochmal ansehen")}
            </button>
            <button class="btn ghost" onClick={onClose}>
              {t("Fertig")}
            </button>
            {share && share !== "busy" && (
              <span class="wr-share-note small">
                {share === "shared" ? t("Geteilt.") : share === "downloaded" ? t("Bild gespeichert.") : share === "cancelled" ? "" : t("Das Bild konnte nicht erstellt werden.")}
              </span>
            )}
          </footer>
        )}
        {paused && seconds > 0 && <div class="wr-paused">{t("Pausiert")}</div>}
      </div>
      <button class="wr-side next" onClick={() => go(index + 1)} disabled={index === slides.length - 1} aria-label={t("Weiter")}>
        <IconNext />
      </button>
    </div>
  );
}
