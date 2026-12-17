// The running game: board, clocks, the opponent's speech bubble, move list,
// resign / draw / take back, and the result card. Who plays the other side is
// an OpponentDef (a bot or the coach); this screen only asks it for moves.
import { Chess, type Square } from "chess.js";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";

import { newPlayGame } from "../../app/playEngine";
import { saveBotGame } from "../../app/playSave";
import { boardOutcome, capturedBy, type Outcome, timeoutOutcome } from "../../domain/play/game";
import type { PlayColor, PlayedMove } from "../../domain/play/types";
import { t } from "../../i18n";
import { Board, type Arrow, type Promotion } from "../Board";
import { EngineWait } from "../EngineWait";
import { EvalBar } from "../EvalBar";
import { useVerdicts } from "../useLive";
import { REACTION_MS } from "../../domain/eboard/sync";
import { boardStatus, FocusView, loadFun, moveNoOf, RatingPop, showsRating, useEval } from "./eboard/extras";
import { useBoardSync } from "./eboard/useBoardSync";
import { IconFlip, IconPrev } from "../icons";
import { OpeningLine } from "../OpeningLine";
import { navigate } from "../router";
import { useBook } from "../useBook";
import type { OpponentDef } from "./opponent";
import { Avatar, Captured, eloText, formatClock, Me } from "./parts";
import { clearSaved, type SavedGame, writeSaved } from "./saved";
import { getEngineElo } from "./engineElo";
import { playSound } from "./sounds";
import { type TimeControl } from "./timeControls";

export interface GameConfig {
  myColor: PlayColor;
  tc: TimeControl | null;
  resume?: SavedGame;
}

interface Runtime {
  chess: Chess;
  moves: PlayedMove[];
  ms: { white: number; black: number };
  /** performance.now() when the side to move started its turn; null while no clock runs. */
  since: number | null;
  clocks: (number | null)[];
  outcome: Outcome | null;
  pending: boolean;
  lastWin: number | null;
  drawBlockedUntil: number;
}

function initialRuntime(cfg: GameConfig): Runtime {
  const chess = new Chess();
  const moves: PlayedMove[] = [];
  const base = cfg.tc ? cfg.tc.base * 1000 : 0;
  for (const uci of cfg.resume?.ucis ?? []) {
    const fenBefore = chess.fen();
    const m = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    moves.push({ uci, san: m.san, fenBefore, fenAfter: chess.fen(), by: (m.color === "w") === (cfg.myColor === "white") ? "me" : "opp" });
  }
  return {
    chess,
    moves,
    ms: cfg.resume?.ms ?? { white: base, black: base },
    since: cfg.tc ? performance.now() : null,
    clocks: cfg.resume?.clocks ?? [],
    outcome: null,
    pending: false,
    lastWin: null,
    drawBlockedUntil: 0,
  };
}

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const id = window.setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        window.clearTimeout(id);
        reject(new DOMException("aborted", "AbortError"));
      },
      { once: true },
    );
  });

const other = (c: PlayColor): PlayColor => (c === "white" ? "black" : "white");

/** How the game ended, as the result card says it ("durch Schachmatt"). */
function reasonLabel(o: Outcome, myColor: PlayColor): string {
  return {
    checkmate: t("durch Schachmatt"),
    stalemate: t("durch Patt"),
    insufficient: t("durch ungenügendes Material"),
    repetition: t("durch dreifache Stellungswiederholung"),
    fifty: t("durch die 50-Züge-Regel"),
    resign: o.winner === myColor ? t("der Gegner gibt auf") : t("durch Aufgabe"),
    timeout: o.winner === null ? t("Zeit abgelaufen, aber kein Mattmaterial") : o.winner === myColor ? t("der Gegner hat keine Zeit mehr") : t("deine Zeit ist abgelaufen"),
    agreement: t("durch Einigung"),
  }[o.reason];
}

export function GameScreen({ def, config, onExit, onRematch }: { def: OpponentDef; config: GameConfig; onExit: () => void; onRematch: (myColor: PlayColor) => void }) {
  const { myColor, tc } = config;
  const rt = useRef<Runtime>(null as unknown as Runtime);
  rt.current ??= initialRuntime(config);
  const r = rt.current;
  const [, setTick] = useState(0);
  const bump = () => setTick((n) => n + 1);
  const [flipped, setFlipped] = useState(myColor === "black");
  const [say, setSay] = useState<{ text: string; id: number } | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [confirmResign, setConfirmResign] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [savedId, setSavedId] = useState<string | null>(null);
  const ctl = useRef<AbortController | null>(null);
  const sayId = useRef(0);
  const book = useBook();
  const listRef = useRef<HTMLDivElement>(null);

  const turn: PlayColor = r.chess.turn() === "w" ? "white" : "black";
  const myTurn = turn === myColor;
  const live = !r.outcome;
  const fen = r.chess.fen();

  const speak = (text: string | undefined) => {
    if (!text) return;
    sayId.current += 1;
    setSay({ text, id: sayId.current });
  };
  // A line stays for a while, long ones a little longer.
  useEffect(() => {
    if (!say) return;
    const id = window.setTimeout(() => setSay((s) => (s?.id === say.id ? null : s)), 5000 + say.text.length * 55);
    return () => window.clearTimeout(id);
  }, [say?.id]);

  const remaining = (color: PlayColor): number => {
    const base = r.ms[color];
    return r.since !== null && live && color === turn ? base - (performance.now() - r.since) : base;
  };

  const finish = (outcome: Outcome) => {
    if (r.outcome) return;
    r.outcome = outcome;
    ctl.current?.abort();
    r.pending = false;
    if (r.since !== null) r.ms[turn] = Math.max(0, remaining(turn));
    r.since = null;
    clearSaved();
    setHint(null);
    setConfirmResign(false);
    const mine = outcome.winner === null ? 0 : outcome.winner === myColor ? 1 : -1;
    playSound(mine === 1 ? "win" : mine === -1 ? "lose" : "draw");
    speak(def.finish?.({ winner: outcome.winner, reason: outcome.reason, reasonText: reasonLabel(outcome, myColor), myColor })?.say);
    bump();
    if (r.moves.length >= 2) {
      void saveBotGame({ moves: r.moves, myColor, botName: def.name, tc, clocks: r.clocks, outcome }).then(setSavedId, () => undefined);
    }
  };

  const persist = () => {
    if (!r.outcome && r.moves.length) writeSaved({ botId: def.id, engineElo: def.kind === "engine" ? getEngineElo() : undefined, myColor, tcKey: tc?.key ?? null, ucis: r.moves.map((m) => m.uci), ms: { ...r.ms }, clocks: r.clocks });
  };

  /** Plays a move on the board for `by`; false when it is illegal. */
  /** `at`: when the move was made (a real board confirms a move only after a short wait; the clock stops at the move). */
  const applyMove = (uci: string, by: "me" | "opp", at?: number): boolean => {
    if (r.outcome) return false;
    const fenBefore = r.chess.fen();
    let san: string;
    let captured = false;
    try {
      const m = r.chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      san = m.san;
      captured = m.isCapture();
    } catch {
      return false;
    }
    const mover = by === "me" ? myColor : other(myColor);
    if (r.since !== null && tc) {
      const now = Math.max(at ?? performance.now(), r.since);
      r.ms[mover] = Math.max(0, r.ms[mover] - (now - r.since)) + tc.inc * 1000;
      r.since = now;
    }
    r.moves.push({ uci, san, fenBefore, fenAfter: r.chess.fen(), by });
    r.clocks.push(tc ? Math.round(r.ms[mover]) / 1000 : null);
    setHint(null);
    const end = boardOutcome(r.chess);
    playSound(end?.reason === "checkmate" ? "check" : san.includes("+") ? "check" : captured ? "capture" : "move");
    persist();
    if (end) finish(end);
    else bump();
    return true;
  };

  // The game starts: a greeting, and a clean engine.
  useEffect(() => {
    void newPlayGame();
    const hello = def.start?.({ myColor })?.say;
    if (!config.resume) speak(hello);
    return () => {
      ctl.current?.abort();
    };
  }, []);

  // The opponent's turn.
  useEffect(() => {
    if (r.outcome) return;
    if (r.chess.turn() !== (myColor === "white" ? "b" : "w")) return;
    const c = new AbortController();
    ctl.current = c;
    r.pending = true;
    setError(null);
    bump();
    const startedAt = performance.now();
    void (async () => {
      try {
        const res = await def.pickMove({
          fen: r.chess.fen(),
          history: [...r.moves],
          myColor,
          clockMs: tc ? { me: Math.max(0, remaining(myColor)), opp: Math.max(0, remaining(other(myColor))) } : null,
          incrementMs: tc ? tc.inc * 1000 : 0,
          signal: c.signal,
        });
        const wait = Math.max(0, (res.thinkMs ?? 700) - (performance.now() - startedAt));
        await sleep(wait, c.signal);
        if (c.signal.aborted) return;
        r.pending = false;
        if (res.winChance !== undefined) r.lastWin = res.winChance;
        if (!applyMove(res.uci, "opp")) {
          setError(t("Der Gegner hat einen unzulässigen Zug gewählt."));
          bump();
          return;
        }
        speak(res.say);
      } catch (e) {
        if (c.signal.aborted || (e instanceof DOMException && e.name === "AbortError")) return;
        r.pending = false;
        setError(e instanceof Error ? e.message : t("Der Gegner konnte nicht ziehen."));
        bump();
      }
    })();
    return () => c.abort();
  }, [r.moves.length, r.outcome === null, retry]);

  // Clocks tick; a flag falls.
  useEffect(() => {
    if (!tc || r.outcome) return;
    const id = window.setInterval(() => {
      if (r.outcome) return;
      if (remaining(turn) <= 0) finish(timeoutOutcome(r.chess, turn));
      else bump();
    }, 100);
    return () => window.clearInterval(id);
  }, [tc, r.moves.length, r.outcome === null]);

  // The move list follows the game.
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [r.moves.length]);

  const tryMove = (from: string, to: string, chosen?: Promotion): boolean => {
    if (r.outcome || !myTurn || r.pending) return false;
    const piece = r.chess.get(from as Square);
    const promo = piece?.type === "p" && (to[1] === "8" || to[1] === "1") ? (chosen ?? "q") : undefined;
    return applyMove(from + to + (promo ?? ""), "me");
  };

  // A real board: the person's moves come from it, the opponent's moves light up on it.
  const lastPlayed = r.moves[r.moves.length - 1];
  const fun = useMemo(loadFun, []);
  const [focus, setFocus] = useState(fun.focus);
  const sync = useBoardSync({
    fen,
    canMove: live && myTurn && !r.pending,
    onMove: (uci, at) => {
      if (!r.outcome && myTurn && !r.pending) applyMove(uci, "me", at);
    },
    settleMs: REACTION_MS[fun.reaction],
    // Taking back on the board returns to the person's own turn, as the take-back button does.
    undoFen: (myTurn ? r.moves[r.moves.length - 2] : lastPlayed)?.fenBefore,
    onUndo: () => takeBack(),
    last: lastPlayed ? { fenBefore: lastPlayed.fenBefore, uci: lastPlayed.uci } : null,
  });
  // The board extras (evaluation bar, move ratings) only with a real board, so play on screen stays as it was.
  const extras = sync.on;
  const ev = useEval(fen, extras && fun.evalBar);
  const verdicts = useVerdicts(extras && fun.ratings !== "off" ? r.moves.map((m) => ({ fenBefore: m.fenBefore, uci: m.uci, fenAfter: m.fenAfter })) : []);
  const lastVerdict = extras && fun.ratings !== "off" ? verdicts[r.moves.length - 1] : null;

  const takeBack = () => {
    if (r.outcome || !r.moves.length) return;
    ctl.current?.abort();
    r.pending = false;
    // Back to the person's own turn: the opponent's reply goes too, if it has been played.
    const undo = myTurn ? 2 : 1;
    for (let i = 0; i < undo && r.moves.length; i++) {
      r.chess.undo();
      r.moves.pop();
      r.clocks.pop();
    }
    if (r.since !== null) r.since = performance.now();
    setHint(null);
    setError(null);
    persist();
    if (!r.moves.length) clearSaved();
    bump();
    setRetry((n) => n + 1);
  };

  const offerDraw = () => {
    if (r.outcome || r.moves.length < 2 || r.pending) return;
    const answer = def.answerDraw?.({ ply: r.moves.length, myColor, lastWinChance: r.lastWin }) ?? { accept: false };
    r.pending = true;
    bump();
    window.setTimeout(() => {
      r.pending = false;
      if (r.outcome) return;
      if (answer.accept) {
        speak(answer.say);
        finish({ winner: null, reason: "agreement" });
      } else {
        r.drawBlockedUntil = r.moves.length + 10;
        speak(answer.say ?? t("Nein, ich spiele weiter."));
        bump();
        setRetry((n) => n + 1);
      }
    }, 1100);
  };

  const last = r.moves[r.moves.length - 1];
  const board = useMemo(() => new Chess(fen), [fen]);
  const arrows: Arrow[] = hint ? [{ from: hint.slice(0, 2), to: hint.slice(2, 4), kind: "hint" }] : [];
  const taken = useMemo(() => capturedBy(fen), [fen]);
  const oppColor = other(myColor);
  const lead = (color: PlayColor) => (color === "white" ? Math.max(0, taken.balance) : Math.max(0, -taken.balance));
  const bottom: PlayColor = flipped ? "black" : "white";
  const top = other(bottom);
  const isOpp = (c: PlayColor) => c === oppColor;

  const statusText = r.outcome
    ? null
    : (boardStatus(sync, r.moves.length === 0) ??
      (r.pending
      ? null
      : myTurn
        ? board.inCheck()
          ? t("Du bist am Zug (Schach)")
          : t("Du bist am Zug")
        : t("{name} ist am Zug", { name: def.name })));

  const bar = (color: PlayColor) => {
    const opp = isOpp(color);
    const ms = remaining(color);
    const active = live && turn === color;
    return (
      <div class={`pl-bar${active ? " active" : ""}${opp ? " opp" : ""}`}>
        <div class="pl-who">
          {opp ? <Avatar def={def} size={40} live={r.pending} /> : <Me color={myColor} />}
          <div class="pl-names">
            <strong>{opp ? def.name : t("Du")}</strong>
            <span class="pl-sub">
              {opp ? (
                r.pending ? (
                  <span class="pl-think">
                    <EngineWait>{t("denkt nach")}</EngineWait>
                    <i />
                    <i />
                    <i />
                  </span>
                ) : (
                  <>
                    {def.title ?? ""} {def.title ? "·" : ""} {eloText(def)}
                  </>
                )
              ) : (
                <>{color === "white" ? t("Weiß") : t("Schwarz")}</>
              )}
            </span>
          </div>
          <Captured pieces={color === "white" ? taken.white : taken.black} color={color} lead={lead(color)} />
        </div>
        {tc && <span class={`pl-clock${active ? " on" : ""}${ms < 10_000 ? " low" : ""}`}>{formatClock(ms)}</span>}
      </div>
    );
  };

  const pairs: { no: number; white?: PlayedMove; black?: PlayedMove; wi: number }[] = [];
  r.moves.forEach((m, i) => {
    const whiteMove = m.fenBefore.split(" ")[1] !== "b";
    if (whiteMove || !pairs.length) pairs.push({ no: Number(m.fenBefore.split(" ")[5]) || pairs.length + 1, white: whiteMove ? m : undefined, black: whiteMove ? undefined : m, wi: i });
    else pairs[pairs.length - 1].black = m;
  });

  const o = r.outcome;
  const headline = !o
    ? ""
    : o.winner === null
      ? t("Remis")
      : o.winner === myColor
        ? t("Du hast gewonnen")
        : t("Du hast verloren");
  const reasonText = o ? reasonLabel(o, myColor) : "";

  const PanelComp = def.Panel;
  const canDraw = live && r.moves.length >= 2 && !r.pending && r.moves.length >= r.drawBlockedUntil;

  if (focus && sync.on) {
    const fc = (c: PlayColor) => ({ name: isOpp(c) ? def.name : t("Du"), ms: tc ? remaining(c) : null, active: live && turn === c });
    return (
      <FocusView
        san={last?.san ?? null}
        moveNo={last ? moveNoOf(last.fenBefore) : ""}
        verdict={lastVerdict}
        prefs={fun}
        ev={ev}
        flipped={flipped}
        clocks={[fc(top), fc(bottom)]}
        status={error ?? statusText}
        result={o ? headline : null}
        onClose={() => setFocus(false)}
      />
    );
  }

  return (
    <div class="pl-game">
      <div class="pl-board-col">
        {bar(top)}
        <div class="eb-board-row">
        {extras && fun.evalBar && <EvalBar wc={ev.wc} flipped={flipped} label={ev.label} hold={ev.wc === null} />}
        <div class="pl-board-wrap">
          <Board
            fen={fen}
            flipped={flipped}
            lastMove={last ? { from: last.uci.slice(0, 2), to: last.uci.slice(2, 4) } : null}
            arrows={arrows}
            badge={showsRating(fun, lastVerdict) ? lastVerdict.classification : undefined}
            onMove={live && myTurn && !r.pending ? tryMove : undefined}
            legalTargets={(from) => board.moves({ square: from as Square, verbose: true }).map((m) => m.to)}
            annotate
          />
          {extras && live && <RatingPop verdict={lastVerdict} prefs={fun} flipped={flipped} board />}
          {say && live && (
            <div class={`pl-say${isOpp(top) ? " top" : " bottom"}`} key={say.id} role="status">
              <Avatar def={def} size={26} />
              <span>{say.text}</span>
            </div>
          )}
          {o && (
            <div class={`pl-result ${o.winner === null ? "draw" : o.winner === myColor ? "win" : "loss"}`} role="dialog" aria-label={headline}>
              <span class="pl-kicker">{def.name}</span>
              <h2>{headline}</h2>
              <p class="muted">{reasonText}</p>
              {say && (
                <blockquote>
                  <Avatar def={def} size={26} />
                  <span>{say.text}</span>
                </blockquote>
              )}
              <div class="pl-result-actions">
                {r.moves.length >= 2 && (
                  <button class="btn primary" disabled={!savedId} onClick={() => savedId && navigate({ view: "analysis", gameId: savedId })}>
                    {savedId ? t("Partie analysieren") : t("Wird gespeichert …")}
                  </button>
                )}
                <button class="btn" onClick={() => onRematch(other(myColor))}>
                  {t("Revanche")}
                </button>
                <button class="btn ghost" onClick={onExit}>
                  {t("Anderer Gegner")}
                </button>
              </div>
            </div>
          )}
        </div>
        </div>
        {bar(bottom)}
        <div class="pl-status" aria-live="polite">
          {error ? (
            <span class="pl-error">
              {error}{" "}
              <button class="btn small" onClick={() => setRetry((n) => n + 1)}>
                {t("Nochmal versuchen")}
              </button>
            </span>
          ) : (
            statusText
          )}
        </div>
      </div>

      <div class="pl-side">
        <div class="card pl-opp-card">
          <Avatar def={def} size={56} live={r.pending} />
          <div>
            <h3>{def.name}</h3>
            <span class="pl-sub">
              {def.title ?? ""} {def.title ? "·" : ""} {eloText(def)}
            </span>
            <p class="muted small">{def.tagline}</p>
          </div>
        </div>

        {PanelComp && <PanelComp fen={fen} history={r.moves} myColor={myColor} gameOver={Boolean(o)} onHint={setHint} onTakeback={takeBack} />}

        <div class="card pl-moves-card">
          <OpeningLine fens={[...r.moves.map((m) => m.fenBefore), fen]} book={book} />
          <div class="pl-moves" ref={listRef}>
            {pairs.length === 0 && <p class="muted small">{t("Noch keine Züge. Ziehe eine Figur, um zu beginnen.")}</p>}
            {pairs.map((p) => (
              <div class="pl-pair" key={p.wi}>
                <span class="pl-no">{p.no}.</span>
                <span class={`pl-mv${p.white && p.white === last ? " now" : ""}`}>{p.white?.san ?? "…"}</span>
                <span class={`pl-mv${p.black && p.black === last ? " now" : ""}`}>{p.black?.san ?? ""}</span>
              </div>
            ))}
          </div>
          <div class="pl-actions">
            <button class="btn small" onClick={takeBack} disabled={!live || !r.moves.length} title={t("Letzten Zug zurücknehmen")}>
              <IconPrev /> {t("Zurück")}
            </button>
            <button class="btn small" onClick={offerDraw} disabled={!canDraw}>
              {t("Remis anbieten")}
            </button>
            <button class="btn small icon" onClick={() => setFlipped((f) => !f)} aria-label={t("Brett drehen")} title={t("Brett drehen")}>
              <IconFlip />
            </button>
            {sync.on && (
              <button class="btn small" onClick={() => setFocus(true)}>
                {t("Brett-Modus")}
              </button>
            )}
            {live &&
              (confirmResign ? (
                <span class="pl-confirm">
                  <button class="btn small danger" onClick={() => finish({ winner: oppColor, reason: "resign" })}>
                    {t("Ja, aufgeben")}
                  </button>
                  <button class="btn small ghost" onClick={() => setConfirmResign(false)}>
                    {t("Weiterspielen")}
                  </button>
                </span>
              ) : (
                <button class="btn small ghost" onClick={() => setConfirmResign(true)} disabled={!r.moves.length}>
                  {t("Aufgeben")}
                </button>
              ))}
            {!live && (
              <button class="btn small ghost" onClick={onExit}>
                {t("Neue Partie")}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
