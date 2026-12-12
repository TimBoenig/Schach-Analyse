// What every arcade game shares: the round (countdown, clock, score, lives,
// streak), the scoreboard next to the board and the answer buttons.
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";

import { type ArcadeGame, HAS_LIVES, LIVES, ROUND_SECONDS } from "../../domain/arcade";
import { t } from "../../i18n";
import { playSound } from "../play/sounds";

export const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export interface RoundResult {
  score: number;
  /** Longest run of right answers. */
  streak: number;
  /** Answers given, right or wrong. */
  tries: number;
}

/** One round: a 3-2-1 countdown, then the clock runs until time or lives are gone (or the game ends it). */
export function useRound(game: ArcadeGame, onOver: (r: RoundResult) => void) {
  const total = ROUND_SECONDS[game];
  const [count, setCount] = useState(3);
  const [left, setLeft] = useState(total);
  const [s, setS] = useState({ score: 0, lives: LIVES, streak: 0, best: 0, tries: 0 });
  const [ended, setEnded] = useState(false);
  const over = ended || left <= 0 || s.lives <= 0;
  const open = count === 0 && !over;
  useEffect(() => {
    if (count === 0) return;
    const id = window.setTimeout(() => setCount(count - 1), 650);
    return () => window.clearTimeout(id);
  }, [count]);
  useEffect(() => {
    if (!open) return;
    // A deadline instead of counting ticks: a throttled tab does not stretch the round.
    const deadline = Date.now() + left * 1000;
    const id = window.setInterval(() => setLeft(Math.max(0, Math.ceil((deadline - Date.now()) / 1000))), 200);
    return () => window.clearInterval(id);
  }, [open]);
  useEffect(() => {
    if (over) onOver({ score: s.score, streak: s.best, tries: s.tries });
  }, [over]);
  return {
    game,
    total,
    count,
    left,
    ...s,
    over,
    /** The clock runs: answers count. */
    open,
    hit: () => {
      playSound("move");
      setS((p) => ({ ...p, score: p.score + 1, streak: p.streak + 1, best: Math.max(p.best, p.streak + 1), tries: p.tries + 1 }));
    },
    /** A wrong answer; it costs a life only in the games that have lives. */
    miss: () => {
      playSound("capture");
      setS((p) => ({ ...p, lives: p.lives - (HAS_LIVES[game] ? 1 : 0), streak: 0, tries: p.tries + 1 }));
    },
    end: () => setEnded(true),
  };
}
export type Round = ReturnType<typeof useRound>;

/** Runs `fn` after a pause unless the round was left meanwhile. */
export function useLater() {
  const alive = useRef(true);
  useEffect(() => () => void (alive.current = false), []);
  return (ms: number, fn: () => void) => window.setTimeout(() => alive.current && fn(), ms);
}

/** Deals cards one after the other: an answer is scored, stays visible for a moment, then the next card comes. */
export function useCards<C>(cards: C[], round: Round) {
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const later = useLater();
  const answer = (id: string, ok: boolean, pause = ok ? 350 : 1000) => {
    if (picked !== null || !round.open) return;
    if (ok) round.hit();
    else round.miss();
    setPicked(id);
    later(pause, () => {
      if (i + 1 >= cards.length) return round.end();
      setI(i + 1);
      setPicked(null);
    });
  };
  return { card: cards[i], picked, answer };
}

export function Hud({ round, children }: { round: Round; children?: ComponentChildren }) {
  return (
    <div class="card arc-hud">
      <div class="arc-hud-row">
        <div class="arc-num">
          <strong class={round.left <= 10 ? "low" : ""}>{clock(round.left)}</strong>
          <span>{t("Zeit")}</span>
        </div>
        <div class="arc-num">
          {/* The key restarts the pop animation with every point. */}
          <strong key={round.score} class={`own${round.score ? " pop" : ""}`}>
            {round.score}
          </strong>
          <span>{t("Punkte")}</span>
        </div>
        {round.streak >= 3 && (
          <span key={round.streak} class="arc-streak">
            {t("Serie ×{n}", { n: round.streak })}
          </span>
        )}
        {HAS_LIVES[round.game] && (
          <div class="arc-lives" aria-label={t("{n} Fehler frei", { n: round.lives })}>
            {Array.from({ length: LIVES }, (_, i) => (
              <span key={i} class={i < round.lives ? "on" : ""} />
            ))}
          </div>
        )}
      </div>
      <div class="arc-time" aria-hidden="true">
        <span class={round.left <= 10 ? "low" : ""} style={{ width: `${(round.left / round.total) * 100}%` }} />
      </div>
      {children}
    </div>
  );
}

export function Turn({ fen }: { fen: string }) {
  const white = fen.split(" ")[1] !== "b";
  return (
    <div class="puzzle-turn">
      <span class={`turn-dot ${white ? "w" : "b"}`} />
      <h3>{t("{n} am Zug", { n: white ? t("Weiß") : t("Schwarz") })}</h3>
    </div>
  );
}

export interface Option {
  id: string;
  label: string;
  /** Extra class, e.g. the light and dark buttons of Farbenblitz. */
  cls?: string;
}

/** Answer buttons; after a pick the right one turns green and a wrong pick red. */
export function Answers({ options, right, picked, onPick, row = false }: { options: Option[]; right: string; picked: string | null; onPick: (id: string) => void; row?: boolean }) {
  return (
    <div class={`arc-answers${row ? " row" : ""}`}>
      {options.map((o) => (
        <button key={o.id} class={`arc-answer${o.cls ? ` ${o.cls}` : ""}${picked !== null && o.id === right ? " ok" : ""}${picked === o.id && o.id !== right ? " bad" : ""}`} onClick={() => onPick(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
