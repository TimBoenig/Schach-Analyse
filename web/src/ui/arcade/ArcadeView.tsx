// Spielen > Arcade: short games against the clock (see domain/arcade). Three of
// them are dealt from the player's own games, so they need analysed games; Sturm
// needs the Lichess puzzle file, the other three always work.
import { useEffect, useMemo, useState } from "preact/hooks";

import {
  ARCADE_GAMES,
  type ArcadeGame,
  type Best,
  BEST_KEY,
  BOARD_KEY,
  type BoardRow,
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
  standings,
  withRound,
  withScore,
} from "../../domain/arcade";
import { type Exercise, type LichessPuzzle, localDay } from "../../domain/training";
import { t } from "../../i18n";
import { getSetting, setSetting } from "../../storage/db";
import { accountInfo, leaveArcadeBoard, loadArcadeBoard, submitArcadeScores, syncAvailable } from "../../storage/sync";
import { CountUp } from "../kit";
import { PageHeader } from "../Layout";
import { navigate } from "../router";
import { playSound } from "../play/sounds";
import { loadPuzzles } from "../training/Puzzles";
import { loadFullProfile } from "../training/useTraining";
import { GameArt } from "./art";
import { GAME_VIEWS } from "./games";
import { clock, type RoundResult, useRound } from "./round";

// text: what the game is, on the cards. how: the rules in short, also shown above the board while playing.
const INFO: Record<ArcadeGame, { name: string; text: string; how: string }> = {
  storm: { name: t("Sturm"), text: t("Taktik im Eiltempo: Finde in jeder Stellung den besten Zug."), how: t("Zieh den besten Zug auf dem Brett, ein Zug reicht. Die ersten Aufgaben sind ganz leicht, jede weitere etwas schwerer. 3 Fehler beenden die Runde.") },
  eval: { name: t("Wer steht besser?"), text: t("Stellungen aus deinen Partien: Schätze, wer besser steht."), how: t("Schau kurz aufs Material und die Drohungen, dann tippe Weiß, Ausgeglichen oder Schwarz. 3 Fehler beenden die Runde.") },
  hanging: { name: t("Was hängt?"), text: t("Stellungen aus deinen Partien: Tippe die Figur, die sich gewinnen lässt."), how: t("Eine Figur der Seite, die nicht am Zug ist, ist ungedeckt oder zu schwach gedeckt. Tippe sie an. 3 Fehler beenden die Runde.") },
  checks: { name: t("Schach-Zähler"), text: t("Der erste Schritt jedes Blunder-Checks: Zähle alle Schachgebote."), how: t("Zähle alle Züge der Seite am Zug, die Schach geben, auch Schlagzüge und Matt. Dann tippe die Zahl. 3 Fehler beenden die Runde.") },
  squares: { name: t("Brettblick"), text: t("Tippe so viele genannte Felder wie möglich. Ohne Koordinaten am Rand."), how: t("Rechts steht ein Feld wie e4. Tippe es auf dem Brett an, die Ränder haben keine Buchstaben. Ein falscher Tipp kostet nur Zeit.") },
  knight: { name: t("Springerjagd"), text: t("Jage den Springer Sprung für Sprung von Zielfeld zu Zielfeld."), how: t("Tippe ein Feld, auf das der Springer springen kann. So hüpft er Sprung für Sprung zum markierten Feld. Jedes erreichte Ziel gibt einen Punkt, ein falscher Tipp kostet nur Zeit.") },
  colors: { name: t("Farbenblitz"), text: t("Hell oder dunkel? Sag die Farbe eines Feldes, ohne das Brett zu sehen."), how: t("Du siehst nur den Namen eines Feldes, zum Beispiel f5. Tippe Hell oder Dunkel. Tipp: a1 ist dunkel. 3 Fehler beenden die Runde.") },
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

function Result({ game, result, best, place, onAgain, onExit }: { game: ArcadeGame; result: RoundResult; best: number; place: Place | null; onAgain: () => void; onExit: () => void }) {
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
        {place && (
          <div class="arc-num">
            <strong class="own">
              {place.rank}
              <small>/{place.of}</small>
            </strong>
            <span>{t("Platz online")}</span>
          </div>
        )}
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

function Play({ game, pool, puzzles, best, place, onResult, onAgain, onExit }: { game: ArcadeGame; pool: Exercise[]; puzzles: LichessPuzzle[]; best: number; place: Place | null; onResult: (r: RoundResult) => void; onAgain: () => void; onExit: () => void }) {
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
      {!result && <p class="arc-how">{INFO[game].how}</p>}
      {result && <Result game={game} result={result} best={best} place={place} onAgain={onAgain} onExit={onExit} />}
      <div class={`arc-stage${round.count ? " wait" : ""}${round.over ? " done" : ""}`}>
        <Game pool={pool} puzzles={puzzles} round={round} />
        {round.count > 0 && (
          <div key={round.count} class="arc-count" aria-live="assertive">
            {round.count}
          </div>
        )}
      </div>
    </div>
  );
}

type Place = { rank: number; of: number };
const SHOWN = 10;
const MEDAL_PLACE = ["", "gold", "silver", "bronze"];

/** Online leaderboard of all accounts that joined: overall (gold = 100 points per game) and per game. */
function Board({ rows, signedIn, joined, name, busy, error, onJoin, onLeave }: { rows: BoardRow[] | null; signedIn: boolean; joined: boolean; name: string; busy: boolean; error: string | null; onJoin: () => void; onLeave: () => void }) {
  const [tab, setTab] = useState<ArcadeGame | "all">("all");
  if (!signedIn) {
    return (
      <div class="card arc-board">
        <div class="arc-board-head">
          <div>
            <span class="arc-kicker">{t("Rangliste")}</span>
            <h3>{t("Tritt gegen alle an")}</h3>
            <p>{t("Mit einem kostenlosen Konto landen deine Rekorde in der Rangliste aller Spieler.")}</p>
          </div>
          <button class="btn primary" onClick={() => navigate({ view: "account" })}>
            {t("Konto anlegen")}
          </button>
        </div>
      </div>
    );
  }
  if (!rows) return null;
  const table = standings(rows, tab);
  const me = table.find((s) => s.me);
  const shown = table.slice(0, SHOWN);
  const label = (s: { name: string | null; player: string; me: boolean }) => (s.me && !s.name ? name || t("Du") : (s.name ?? t("Spieler {id}", { id: s.player.slice(0, 4).toUpperCase() })));
  const Row = ({ s }: { s: (typeof table)[number] }) => (
    <li class={`arc-board-row${s.me ? " me" : ""}`}>
      <span class={`arc-board-rank ${MEDAL_PLACE[s.rank] ?? ""}`}>{s.rank}</span>
      <span class="arc-board-name">
        {label(s)}
        {s.me && <em>{t("Du")}</em>}
      </span>
      <strong>{s.points}</strong>
    </li>
  );
  return (
    <div class="card arc-board">
      <div class="arc-board-head">
        <div>
          <span class="arc-kicker">{t("Rangliste")}</span>
          <h3>{me ? t("Platz {rank} von {n}", { rank: me.rank, n: table.length }) : t("{n} Spieler", { n: table.length })}</h3>
          <p>{tab === "all" ? t("Gesamt: pro Spiel zählt dein Rekord, Gold-Niveau gibt 100 Punkte.") : t("Bester Wert pro Spieler.")}</p>
        </div>
        {joined ? (
          <button class="btn small ghost" disabled={busy} onClick={onLeave}>
            {t("Aus der Rangliste austreten")}
          </button>
        ) : (
          <button class="btn primary" disabled={busy} onClick={onJoin}>
            {t("Mitmachen")}
          </button>
        )}
      </div>
      {!joined && <p class="arc-board-note">{name ? t("Du erscheinst als „{name}“ mit deinen Rekorden. Austreten geht jederzeit.", { name }) : t("Ohne Anzeigenamen erscheinst du als „Spieler“ mit Kennung. Den Namen legst du unter Konto fest. Austreten geht jederzeit.")}</p>}
      {error && <p class="arc-board-note err">{error}</p>}
      <div class="arc-board-tabs" role="tablist">
        {(["all", ...ARCADE_GAMES] as const).map((g) => (
          <button key={g} role="tab" aria-selected={tab === g} class={`chip${tab === g ? " on" : ""}`} onClick={() => setTab(g)}>
            {g === "all" ? t("Gesamt") : INFO[g].name}
          </button>
        ))}
      </div>
      {table.length === 0 ? (
        <p class="arc-board-note">{t("Noch niemand hier. Hol dir Platz 1.")}</p>
      ) : (
        <ol class="arc-board-list">
          {shown.map((s) => (
            <Row key={s.player} s={s} />
          ))}
          {me && me.rank > SHOWN && !shown.includes(me) && <Row s={me} />}
        </ol>
      )}
    </div>
  );
}

export function ArcadeView() {
  // null while the games load.
  const [pool, setPool] = useState<Exercise[] | null>(null);
  const [puzzles, setPuzzles] = useState<LichessPuzzle[] | null>(null);
  const [best, setBest] = useState<Best>({});
  const [history, setHistory] = useState<History>({});
  // The running round; `n` remounts it for "Nochmal", `best` is the record it has to beat.
  const [run, setRun] = useState<{ game: ArcadeGame; n: number; best: number } | null>(null);
  const today = localDay();
  // Leaderboard: rows null = signed out or no leaderboard on the server.
  const [rows, setRows] = useState<BoardRow[] | null>(null);
  // undefined while loading, null = signed out.
  const [me, setMe] = useState<{ name: string } | null | undefined>(undefined);
  const [joined, setJoined] = useState(false);
  const [busy, setBusy] = useState(false);
  const [boardError, setBoardError] = useState<string | null>(null);
  const refreshBoard = () =>
    loadArcadeBoard()
      .then(setRows)
      .catch(() => undefined);

  useEffect(() => {
    if (syncAvailable()) {
      void accountInfo()
        .then((a) => setMe(a && { name: a.displayName }))
        .catch(() => undefined);
      void getSetting<boolean>(BOARD_KEY, false).then(setJoined);
      void refreshBoard();
    }
    void getSetting<Best>(BEST_KEY, {}).then(setBest);
    void getSetting<History>(HISTORY_KEY, {}).then(setHistory);
    loadFullProfile()
      .then((p) => setPool(p?.exercises ?? []))
      .catch(() => setPool([]));
    loadPuzzles()
      .then(setPuzzles)
      .catch(() => setPuzzles([]));
  }, []);

  const ready = useMemo((): Record<ArcadeGame, boolean> => {
    const p = pool ?? [];
    const enough = (deck: unknown[]) => deck.length >= MIN_DECK;
    return { storm: enough(puzzles ?? []), eval: enough(evalDeck(p)), hanging: enough(hangingDeck(p)), checks: enough(checksDeck(p)), squares: true, knight: true, colors: true };
  }, [pool, puzzles]);
  const start = (game: ArcadeGame) => setRun({ game, n: (run?.n ?? 0) + 1, best: best[game] ?? 0 });
  const onResult = (game: ArcadeGame, r: RoundResult) => {
    if (joined && me && r.score > 0) {
      submitArcadeScores({ [game]: r.score })
        .then(refreshBoard)
        .catch(() => undefined);
    }
    const h = withRound(history, game, r.score, today);
    setHistory(h);
    void setSetting(HISTORY_KEY, h);
    const next = withScore(best, game, r.score);
    if (next === best) return;
    setBest(next);
    void setSetting(BEST_KEY, next);
  };

  const join = async (on: boolean) => {
    setBusy(true);
    setBoardError(null);
    try {
      if (on) await submitArcadeScores(best);
      else await leaveArcadeBoard();
      setJoined(on);
      await setSetting(BOARD_KEY, on);
      await refreshBoard();
    } catch (e) {
      setBoardError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  if (run) {
    const mine = joined && rows ? standings(rows, run.game) : [];
    const pos = mine.find((s) => s.me);
    return (
      <div>
        <PageHeader />
        <Play key={run.n} game={run.game} pool={pool ?? []} puzzles={puzzles ?? []} best={run.best} place={pos ? { rank: pos.rank, of: mine.length } : null} onResult={(r) => onResult(run.game, r)} onAgain={() => start(run.game)} onExit={() => setRun(null)} />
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
            <p class="arc-how">{INFO[daily].how}</p>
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
      {syncAvailable() && me !== undefined && <Board rows={rows} signedIn={me !== null} joined={joined} name={me?.name ?? ""} busy={busy} error={boardError} onJoin={() => void join(true)} onLeave={() => void join(false)} />}
      <div class="arc-lobby">
        {order.map((g) => (
          <div key={g} class={`card arc-card arc-${g}${ready[g] ? "" : " locked"}`}>
            <div class="arc-card-top">
              <GameArt game={g} />
              <span class="arc-secs">{clock(ROUND_SECONDS[g])}</span>
            </div>
            <h3>{INFO[g].name}</h3>
            <p>{INFO[g].text}</p>
            <p class="arc-how">{INFO[g].how}</p>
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
            ) : (g === "storm" ? puzzles : pool) === null ? (
              <div class="skeleton" style={{ height: "40px" }} />
            ) : g === "storm" ? (
              <span class="muted small">{t("Die Aufgaben laden gerade nicht. Bist du offline?")}</span>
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
