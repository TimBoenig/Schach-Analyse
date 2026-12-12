// Spielen > Arcade: short games against the clock (see domain/arcade). Four of
// them are dealt from the player's own games, so they need analysed games; the
// other three always work.
import { useEffect, useMemo, useState } from "preact/hooks";

import {
  ARCADE_GAMES,
  type ArcadeGame,
  type Best,
  BEST_KEY,
  checksDeck,
  evalDeck,
  gameOfDay,
  hangingDeck,
  type History,
  HISTORY_KEY,
  medalOf,
  MEDALS,
  MIN_DECK,
  ROUND_SECONDS,
  stormDeck,
  withRound,
  withScore,
} from "../../domain/arcade";
import { type Exercise, localDay } from "../../domain/training";
import { t } from "../../i18n";
import { getSetting, setSetting } from "../../storage/db";
import { CountUp } from "../kit";
import { PageHeader } from "../Layout";
import { navigate } from "../router";
import { playSound } from "../play/sounds";
import { loadFullProfile } from "../training/useTraining";
import { GameArt } from "./art";
import { GAME_VIEWS } from "./games";
import { clock, type RoundResult, useRound } from "./round";

const INFO: Record<ArcadeGame, { name: string; text: string }> = {
  storm: { name: t("Sturm"), text: t("Deine eigenen Fehler im Schnelldurchlauf: Finde so oft wie möglich den besten Zug.") },
  eval: { name: t("Wer steht besser?"), text: t("Stellungen aus deinen Partien: Schätze, wer besser steht.") },
  hanging: { name: t("Was hängt?"), text: t("Stellungen aus deinen Partien: Tippe die Figur, die sich gewinnen lässt.") },
  checks: { name: t("Schach-Zähler"), text: t("Der erste Schritt jedes Blunder-Checks: Zähle alle Schachgebote.") },
  squares: { name: t("Brettblick"), text: t("Tippe so viele genannte Felder wie möglich. Ohne Koordinaten am Rand.") },
  knight: { name: t("Springerjagd"), text: t("Jage den Springer Sprung für Sprung von Zielfeld zu Zielfeld.") },
  colors: { name: t("Farbenblitz"), text: t("Hell oder dunkel? Sag die Farbe eines Feldes, ohne das Brett zu sehen.") },
};

const MEDAL_CLS = ["", "bronze", "silver", "gold"] as const;
const MEDAL_NAME = ["", t("Bronze"), t("Silber"), t("Gold")];

function Medals({ game, score }: { game: ArcadeGame; score: number }) {
  const got = medalOf(game, score);
  return (
    <span class="arc-medals" aria-label={got ? MEDAL_NAME[got] : t("Noch keine Medaille")}>
      {MEDALS[game].map((need, i) => (
        <span key={i} class={`arc-medal ${MEDAL_CLS[i + 1]}${i < got ? " on" : ""}`} title={t("{name} ab {need} Punkten", { name: MEDAL_NAME[i + 1], need })} />
      ))}
    </span>
  );
}

/** The last rounds of one game as bars; the best one carries the accent. */
function Spark({ scores }: { scores: number[] }) {
  const max = Math.max(1, ...scores);
  return (
    <div class="arc-spark" aria-hidden="true">
      {scores.map((s, i) => (
        <span key={i} class={s === max ? "top" : ""} style={{ height: `${Math.max(8, (s / max) * 100)}%` }} />
      ))}
    </div>
  );
}

function Result({ game, result, best, onAgain, onExit }: { game: ArcadeGame; result: RoundResult; best: number; onAgain: () => void; onExit: () => void }) {
  const record = result.score > best;
  const medal = medalOf(game, result.score);
  const next: number | undefined = MEDALS[game].slice(medal)[0];
  const hits = result.tries ? Math.round((result.score / result.tries) * 100) : 0;
  useEffect(() => playSound(record ? "win" : "draw"), []);
  const more = next === undefined ? null : next - result.score;
  return (
    <div class={`card arc-over${record ? " record" : ""}`} role="status">
      <div class="arc-over-main">
        {record && <span class="arc-ribbon">{t("Neuer Rekord!")}</span>}
        <div class="arc-num big">
          <strong class="own">
            <CountUp value={result.score} />
          </strong>
          <span>{t("Punkte")}</span>
        </div>
        <div class="arc-over-medal">
          <Medals game={game} score={result.score} />
          <span>
            {more === null
              ? t("Gold geholt. Mehr geht nicht.")
              : medal === 0
                ? t("Noch {n} bis Bronze", { n: more })
                : medal === 1
                  ? t("Bronze geholt. Noch {n} bis Silber", { n: more })
                  : t("Silber geholt. Noch {n} bis Gold", { n: more })}
          </span>
        </div>
      </div>
      <div class="arc-over-stats">
        <div class="arc-num">
          <strong>{hits} %</strong>
          <span>{t("Treffer")}</span>
        </div>
        <div class="arc-num">
          <strong>{result.streak}</strong>
          <span>{t("Längste Serie")}</span>
        </div>
        <div class="arc-num">
          <strong>{Math.max(best, result.score)}</strong>
          <span>{t("Rekord")}</span>
        </div>
      </div>
      <div class="arc-over-actions">
        <button class="btn primary big" onClick={onAgain}>
          {t("Nochmal")}
        </button>
        <button class="btn" onClick={onExit}>
          {t("Anderes Spiel")}
        </button>
      </div>
    </div>
  );
}

function Play({ game, pool, best, onResult, onAgain, onExit }: { game: ArcadeGame; pool: Exercise[]; best: number; onResult: (r: RoundResult) => void; onAgain: () => void; onExit: () => void }) {
  const [result, setResult] = useState<RoundResult | null>(null);
  const round = useRound(game, (r) => {
    setResult(r);
    onResult(r);
  });
  const Game = GAME_VIEWS[game];
  return (
    <div class="arc-play">
      <div class="arc-bar">
        <button class="btn small ghost" onClick={onExit}>
          {t("Zur Übersicht")}
        </button>
        <h2>{INFO[game].name}</h2>
        <Medals game={game} score={Math.max(best, round.score)} />
      </div>
      {result && <Result game={game} result={result} best={best} onAgain={onAgain} onExit={onExit} />}
      <div class={`arc-stage${round.count ? " wait" : ""}${round.over ? " done" : ""}`}>
        <Game pool={pool} round={round} />
        {round.count > 0 && (
          <div key={round.count} class="arc-count" aria-live="assertive">
            {round.count}
          </div>
        )}
      </div>
    </div>
  );
}

export function ArcadeView() {
  // null while the games load.
  const [pool, setPool] = useState<Exercise[] | null>(null);
  const [best, setBest] = useState<Best>({});
  const [history, setHistory] = useState<History>({});
  // The running round; `n` remounts it for "Nochmal", `best` is the record it has to beat.
  const [run, setRun] = useState<{ game: ArcadeGame; n: number; best: number } | null>(null);
  const today = localDay();

  useEffect(() => {
    void getSetting<Best>(BEST_KEY, {}).then(setBest);
    void getSetting<History>(HISTORY_KEY, {}).then(setHistory);
    loadFullProfile()
      .then((p) => setPool(p?.exercises ?? []))
      .catch(() => setPool([]));
  }, []);

  const ready = useMemo((): Record<ArcadeGame, boolean> => {
    const p = pool ?? [];
    const enough = (deck: unknown[]) => deck.length >= MIN_DECK;
    return { storm: enough(stormDeck(p)), eval: enough(evalDeck(p)), hanging: enough(hangingDeck(p)), checks: enough(checksDeck(p)), squares: true, knight: true, colors: true };
  }, [pool]);
  const start = (game: ArcadeGame) => setRun({ game, n: (run?.n ?? 0) + 1, best: best[game] ?? 0 });
  const onResult = (game: ArcadeGame, r: RoundResult) => {
    const h = withRound(history, game, r.score, today);
    setHistory(h);
    void setSetting(HISTORY_KEY, h);
    const next = withScore(best, game, r.score);
    if (next === best) return;
    setBest(next);
    void setSetting(BEST_KEY, next);
  };

  if (run) {
    return (
      <div>
        <PageHeader />
        <Play key={run.n} game={run.game} pool={pool ?? []} best={run.best} onResult={(r) => onResult(run.game, r)} onAgain={() => start(run.game)} onExit={() => setRun(null)} />
      </div>
    );
  }

  const medals = ARCADE_GAMES.reduce((n, g) => n + medalOf(g, best[g] ?? 0), 0);
  const rounds = ARCADE_GAMES.flatMap((g) => history[g] ?? []);
  const daily = gameOfDay(today);
  // Games that still need analysed games come last.
  const order = [...ARCADE_GAMES].sort((a, b) => Number(ready[b]) - Number(ready[a]));

  return (
    <div>
      <PageHeader />
      <div class="arc-hero">
        <div class="arc-hero-daily">
          <GameArt game={daily} />
          <div>
            <span class="arc-kicker">{t("Spiel des Tages")}</span>
            <h2>{INFO[daily].name}</h2>
            <p>{INFO[daily].text}</p>
            {ready[daily] && (
              <button class="btn primary big" onClick={() => start(daily)}>
                {t("Jetzt spielen")}
              </button>
            )}
          </div>
        </div>
        <div class="arc-hero-stats">
          <div class="arc-num">
            <strong class="own">
              {medals}
              <small>/{ARCADE_GAMES.length * 3}</small>
            </strong>
            <span>{t("Medaillen")}</span>
          </div>
          <div class="arc-num">
            <strong>{rounds.filter((r) => r.day === today).length}</strong>
            <span>{t("Runden heute")}</span>
          </div>
        </div>
      </div>
      <div class="arc-lobby">
        {order.map((g) => (
          <div key={g} class={`card arc-card arc-${g}${ready[g] ? "" : " locked"}`}>
            <div class="arc-card-top">
              <GameArt game={g} />
              <span class="arc-secs">{clock(ROUND_SECONDS[g])}</span>
            </div>
            <h3>{INFO[g].name}</h3>
            <p>{INFO[g].text}</p>
            <div class="arc-card-score">
              <div class="arc-num">
                <strong class="own">{best[g] ?? "–"}</strong>
                <span>{t("Rekord")}</span>
              </div>
              <Spark scores={(history[g] ?? []).map((r) => r.score)} />
              <Medals game={g} score={best[g] ?? 0} />
            </div>
            {ready[g] ? (
              <button class="btn primary" onClick={() => start(g)}>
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
