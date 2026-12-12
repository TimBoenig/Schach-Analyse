// Spielen > Arcade: three short games against the clock (see domain/arcade).
// Sturm and "Wer steht besser?" are dealt from the player's own games, so they
// need analysed games; Brettblick always works.
import { Chess, type Square } from "chess.js";
import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";

import {
  type ArcadeGame,
  type Best,
  BEST_KEY,
  evalDeck,
  LIVES,
  MIN_DECK,
  nextSquare,
  ROUND_SECONDS,
  type Side,
  stormDeck,
  stormSolved,
  withScore,
} from "../../domain/arcade";
import type { Exercise } from "../../domain/training";
import { t } from "../../i18n";
import { getSetting, setSetting } from "../../storage/db";
import { type Arrow, Board, type Promotion } from "../Board";
import { PageHeader } from "../Layout";
import { navigate } from "../router";
import { loadFullProfile } from "../training/useTraining";

const GAMES: { id: ArcadeGame; name: string; text: string; own: boolean }[] = [
  { id: "storm", name: t("Sturm"), text: t("Deine eigenen Fehler im Schnelldurchlauf: Finde in 3 Minuten so oft wie möglich den besten Zug."), own: true },
  { id: "eval", name: t("Wer steht besser?"), text: t("Stellungen aus deinen Partien: Schätze in 60 Sekunden, wer besser steht."), own: true },
  { id: "squares", name: t("Brettblick"), text: t("Tippe in 30 Sekunden so viele genannte Felder wie möglich. Ohne Koordinaten am Rand."), own: false },
];

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** Clock, score and lives of one round; `over` once the time or the lives run out (or the game ends it). */
function useRound(game: ArcadeGame, onOver: (score: number) => void) {
  const total = ROUND_SECONDS[game];
  const [left, setLeft] = useState(total);
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(LIVES);
  const [ended, setEnded] = useState(false);
  const over = ended || left <= 0 || lives <= 0;
  useEffect(() => {
    if (over) return;
    // A deadline instead of counting ticks: a throttled tab does not stretch the round.
    const deadline = Date.now() + left * 1000;
    const id = window.setInterval(() => setLeft(Math.max(0, Math.ceil((deadline - Date.now()) / 1000))), 200);
    return () => window.clearInterval(id);
  }, [over]);
  useEffect(() => {
    if (over) onOver(score);
  }, [over]);
  return { total, left, score, lives, over, hit: () => setScore((s) => s + 1), miss: () => setLives((l) => l - 1), end: () => setEnded(true) };
}
type Round = ReturnType<typeof useRound>;

/** Runs `fn` after a pause unless the round was left meanwhile. */
function useLater() {
  const alive = useRef(true);
  useEffect(() => () => void (alive.current = false), []);
  return (ms: number, fn: () => void) => window.setTimeout(() => alive.current && fn(), ms);
}

function Hud({ round, lives, children }: { round: Round; lives: boolean; children?: ComponentChildren }) {
  return (
    <div class="card arc-hud">
      <div class="arc-hud-row">
        <div class="arc-num">
          <strong class={round.left <= 10 ? "low" : ""}>{clock(round.left)}</strong>
          <span>{t("Zeit")}</span>
        </div>
        <div class="arc-num">
          <strong class="own">{round.score}</strong>
          <span>{t("Punkte")}</span>
        </div>
        {lives && (
          <div class="arc-lives" aria-label={t("{n} Fehler frei", { n: round.lives })}>
            {Array.from({ length: LIVES }, (_, i) => (
              <span key={i} class={i < round.lives ? "on" : ""} />
            ))}
          </div>
        )}
      </div>
      <div class="arc-time" aria-hidden="true">
        <span style={{ width: `${(round.left / round.total) * 100}%` }} />
      </div>
      {children}
    </div>
  );
}

function Turn({ fen }: { fen: string }) {
  const white = fen.split(" ")[1] !== "b";
  return (
    <div class="puzzle-turn">
      <span class={`turn-dot ${white ? "w" : "b"}`} />
      <h3>{t("{n} am Zug", { n: white ? t("Weiß") : t("Schwarz") })}</h3>
    </div>
  );
}

function Storm({ pool, round }: { pool: Exercise[]; round: Round }) {
  const deck = useMemo(() => stormDeck(pool), []);
  const [i, setI] = useState(0);
  // The verdict on the last try; the board is locked while it shows.
  const [mark, setMark] = useState<{ ok: boolean; from: string; to: string; fen: string } | null>(null);
  const later = useLater();
  const ex = deck[i];
  const board = useMemo(() => new Chess(ex.fen), [ex]);
  const open = !mark && !round.over;

  const tryMove = (from: string, to: string, chosen?: Promotion) => {
    if (!open) return false;
    const b = new Chess(ex.fen);
    const pawn = b.get(from as Square)?.type === "p" && (to[1] === "8" || to[1] === "1");
    let uci = "";
    try {
      const m = b.move({ from, to, promotion: pawn ? (chosen ?? "q") : undefined });
      uci = m.from + m.to + (m.promotion ?? "");
    } catch {
      return false;
    }
    // shortcut: only the stored answers (and any mate) count, no engine check of other moves; upgrade if good tries get marked wrong too often.
    const ok = stormSolved(ex, uci) || b.isCheckmate();
    if (ok) round.hit();
    else round.miss();
    setMark({ ok, from, to, fen: b.fen() });
    later(ok ? 350 : 1300, () => {
      if (i + 1 >= deck.length) return round.end();
      setI(i + 1);
      setMark(null);
    });
    return true;
  };

  const sol = { from: ex.solution.slice(0, 2), to: ex.solution.slice(2, 4) };
  const arrows: Arrow[] = mark && !mark.ok ? [{ ...mark, kind: "wrong" }, { ...sol, kind: "best" }] : [];
  return (
    <div class="puzzle">
      <div>
        <Board
          fen={mark?.ok ? mark.fen : ex.fen}
          flipped={ex.fen.split(" ")[1] === "b"}
          arrows={arrows}
          lastMove={mark?.ok ? mark : null}
          badge={mark?.ok ? "Best" : undefined}
          onMove={tryMove}
          legalTargets={(from) => (open ? board.moves({ square: from as Square, verbose: true }).map((m) => m.to) : [])}
        />
      </div>
      <div class="side-panel">
        <Hud round={round} lives>
          <Turn fen={ex.fen} />
          <p class={`arc-say${mark ? (mark.ok ? " ok" : " bad") : ""}`}>
            {mark ? (mark.ok ? t("Richtig!") : t("Besser war {san}.", { san: ex.solution_san })) : t("Finde den besten Zug.")}
          </p>
        </Hud>
      </div>
    </div>
  );
}

const SIDES: { id: Side; label: string }[] = [
  { id: "white", label: t("Weiß steht besser") },
  { id: "equal", label: t("Ausgeglichen") },
  { id: "black", label: t("Schwarz steht besser") },
];

function EvalGuess({ pool, round }: { pool: Exercise[]; round: Round }) {
  const deck = useMemo(() => evalDeck(pool), []);
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<Side | null>(null);
  const later = useLater();
  const card = deck[i];

  const answer = (side: Side) => {
    if (picked || round.over) return;
    const ok = side === card.answer;
    if (ok) round.hit();
    else round.miss();
    setPicked(side);
    later(ok ? 350 : 1000, () => {
      if (i + 1 >= deck.length) return round.end();
      setI(i + 1);
      setPicked(null);
    });
  };

  return (
    <div class="puzzle">
      <div>
        <Board fen={card.fen} />
      </div>
      <div class="side-panel">
        <Hud round={round} lives>
          <Turn fen={card.fen} />
          <div class="arc-answers">
            {SIDES.map((s) => (
              <button
                key={s.id}
                class={`arc-answer${picked && s.id === card.answer ? " ok" : ""}${picked === s.id && s.id !== card.answer ? " bad" : ""}`}
                onClick={() => answer(s.id)}
              >
                {s.label}
              </button>
            ))}
          </div>
        </Hud>
      </div>
    </div>
  );
}

const EMPTY = "8/8/8/8/8/8/8/8 w - - 0 1";

function Squares({ round }: { round: Round }) {
  const [target, setTarget] = useState(() => nextSquare(null));
  const [flipped, setFlipped] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);

  const tap = (sq: string) => {
    if (round.over) return;
    if (sq !== target) return setWrong(sq);
    round.hit();
    setWrong(null);
    setTarget(nextSquare(target));
  };

  return (
    <div class="puzzle">
      <div class="arc-nocoords">
        <Board fen={EMPTY} flipped={flipped} highlight={round.over ? [target] : []} circles={wrong ? [{ at: wrong, kind: "wrong" }] : []} edit={{ tap, move: () => undefined }} />
      </div>
      <div class="side-panel">
        <Hud round={round} lives={false}>
          <div class="arc-target" aria-live="polite">
            {target}
          </div>
          <button class="btn small ghost" onClick={() => setFlipped(!flipped)}>
            {flipped ? t("Aus Sicht von Weiß") : t("Aus Sicht von Schwarz")}
          </button>
        </Hud>
      </div>
    </div>
  );
}

function Play({ game, pool, best, onScore, onAgain, onExit }: { game: ArcadeGame; pool: Exercise[]; best: number; onScore: (score: number) => void; onAgain: () => void; onExit: () => void }) {
  const round = useRound(game, onScore);
  const info = GAMES.find((g) => g.id === game)!;
  return (
    <div class="arc-play">
      <div class="arc-bar">
        <button class="btn small ghost" onClick={onExit}>
          {t("Zur Übersicht")}
        </button>
        <h2>{info.name}</h2>
      </div>
      {round.over && (
        <div class="card arc-over">
          <div class="arc-num big">
            <strong class="own">{round.score}</strong>
            <span>{t("Punkte")}</span>
          </div>
          <p>{round.score > best ? t("Neuer Rekord!") : t("Dein Rekord: {best}", { best })}</p>
          <button class="btn primary" onClick={onAgain}>
            {t("Nochmal")}
          </button>
        </div>
      )}
      {game === "storm" && <Storm pool={pool} round={round} />}
      {game === "eval" && <EvalGuess pool={pool} round={round} />}
      {game === "squares" && <Squares round={round} />}
    </div>
  );
}

export function ArcadeView() {
  // null while the games load.
  const [pool, setPool] = useState<Exercise[] | null>(null);
  const [best, setBest] = useState<Best>({});
  // The running round; `n` remounts it for "Nochmal", `best` is the record it has to beat.
  const [run, setRun] = useState<{ game: ArcadeGame; n: number; best: number } | null>(null);

  useEffect(() => {
    void getSetting<Best>(BEST_KEY, {}).then(setBest);
    loadFullProfile()
      .then((p) => setPool(p?.exercises ?? []))
      .catch(() => setPool([]));
  }, []);

  const ready = useMemo(
    () => ({ storm: stormDeck(pool ?? []).length >= MIN_DECK, eval: evalDeck(pool ?? []).length >= MIN_DECK, squares: true }),
    [pool],
  );
  const start = (game: ArcadeGame) => setRun({ game, n: (run?.n ?? 0) + 1, best: best[game] ?? 0 });
  const onScore = (game: ArcadeGame, score: number) => {
    const next = withScore(best, game, score);
    if (next === best) return;
    setBest(next);
    void setSetting(BEST_KEY, next);
  };

  if (run) {
    return (
      <div>
        <PageHeader />
        <Play key={run.n} game={run.game} pool={pool ?? []} best={run.best} onScore={(s) => onScore(run.game, s)} onAgain={() => start(run.game)} onExit={() => setRun(null)} />
      </div>
    );
  }

  return (
    <div>
      <PageHeader />
      <div class="arc-lobby">
        {GAMES.map((g) => (
          <div key={g.id} class={`card arc-card arc-${g.id}`}>
            <span class="arc-secs">{clock(ROUND_SECONDS[g.id])}</span>
            <h3>{g.name}</h3>
            <p>{g.text}</p>
            <div class="arc-num">
              <strong class="own">{best[g.id] ?? "–"}</strong>
              <span>{t("Rekord")}</span>
            </div>
            {ready[g.id] ? (
              <button class="btn primary" onClick={() => start(g.id)}>
                {t("Los")}
              </button>
            ) : pool === null ? (
              <div class="skeleton" style={{ height: "40px" }} />
            ) : (
              <button class="btn" onClick={() => navigate({ view: "games" })}>
                {t("Braucht analysierte Partien")}
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
