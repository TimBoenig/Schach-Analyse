// Two people at one board (a real board or this screen): chess clock with
// separate times, evaluation bar, a rating after every move, points duel, move
// help for a lifted piece, threats, and a summary at the end.
import { Chess, type Square } from "chess.js";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";

import { flashSquares } from "../../../app/eboard";
import { saveBoardGame } from "../../../app/playSave";
import { tally } from "../../../domain/eboard/duel";
import { getWinProbability } from "../../../domain/math";
import { boardOutcome, capturedBy, timeoutOutcome, type Outcome } from "../../../domain/play/game";
import type { PlayColor, PlayedMove } from "../../../domain/play/types";
import { t } from "../../../i18n";
import { EvalBar } from "../../EvalBar";
import { Board, type Arrow, type Promotion } from "../../Board";
import { IconFlip, IconPause, IconPlay, IconPrev } from "../../icons";
import { badgeFor, classLabel } from "../../labels";
import { VerdictCard } from "../../LiveLine";
import { OpeningLine } from "../../OpeningLine";
import { navigate } from "../../router";
import { threatFen } from "../../sideLines";
import { useBook } from "../../useBook";
import { usePositionLines, useVerdicts } from "../../useLive";
import { Captured, formatClock, Me } from "../parts";
import { playSound } from "../sounds";
import { timeControlByKey, type TimeControl } from "../timeControls";
import { REACTION_MS } from "../../../domain/eboard/sync";
import { boardStatus, FocusView, moveNoOf, RatingPop, showsRating, useEval, type FunPrefs } from "./extras";
import { useBoardSync } from "./useBoardSync";

export interface SavedDuel {
  white: string;
  black: string;
  tcWhite: string | null;
  tcBlack: string | null;
  ucis: string[];
  ms: { white: number; black: number };
  clocks: (number | null)[];
}

const DUEL_KEY = "schach.eboard.duel";

export function readDuel(): SavedDuel | null {
  try {
    const v = JSON.parse(localStorage.getItem(DUEL_KEY) ?? "null") as SavedDuel | null;
    return v && Array.isArray(v.ucis) && v.ucis.length && typeof v.white === "string" ? v : null;
  } catch {
    return null;
  }
}
export function clearDuel(): void {
  try {
    localStorage.removeItem(DUEL_KEY);
  } catch {
    // Nothing to remove.
  }
}
function writeDuel(d: SavedDuel): void {
  try {
    localStorage.setItem(DUEL_KEY, JSON.stringify(d));
  } catch {
    // Not kept; the game still runs.
  }
}

export interface DuelConfig {
  white: string;
  black: string;
  tcWhite: string | null;
  tcBlack: string | null;
  resume?: SavedDuel;
}

interface Runtime {
  chess: Chess;
  moves: PlayedMove[];
  ms: { white: number; black: number };
  /** performance.now() when the side to move started; null while no clock runs (before the first move, paused, over). */
  since: number | null;
  clocks: (number | null)[];
  outcome: Outcome | null;
  paused: boolean;
}

const other = (c: PlayColor): PlayColor => (c === "white" ? "black" : "white");
const ASSIST_LIMIT = 3;

function initial(cfg: DuelConfig, tc: Record<PlayColor, TimeControl | null>): Runtime {
  const chess = new Chess();
  const moves: PlayedMove[] = [];
  for (const uci of cfg.resume?.ucis ?? []) {
    const fenBefore = chess.fen();
    const m = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    moves.push({ uci, san: m.san, fenBefore, fenAfter: chess.fen(), by: m.color === "w" ? "me" : "opp" });
  }
  return {
    chess,
    moves,
    ms: cfg.resume?.ms ?? { white: (tc.white?.base ?? 0) * 1000, black: (tc.black?.base ?? 0) * 1000 },
    // A resumed game waits paused until someone continues.
    since: null,
    clocks: cfg.resume?.clocks ?? [],
    outcome: null,
    paused: Boolean(cfg.resume && (tc.white || tc.black)),
  };
}

function reasonText(o: Outcome): string {
  return {
    checkmate: t("durch Schachmatt"),
    stalemate: t("durch Patt"),
    insufficient: t("durch ungenügendes Material"),
    repetition: t("durch dreifache Stellungswiederholung"),
    fifty: t("durch die 50-Züge-Regel"),
    resign: t("durch Aufgabe"),
    timeout: o.winner === null ? t("Zeit abgelaufen, aber kein Mattmaterial") : t("Zeit abgelaufen"),
    agreement: t("durch Einigung"),
  }[o.reason];
}

export function DuelScreen({ config, prefs, onExit, onRematch }: { config: DuelConfig; prefs: FunPrefs; onExit: () => void; onRematch: () => void }) {
  const tc = useMemo(() => ({ white: timeControlByKey(config.tcWhite), black: timeControlByKey(config.tcBlack) }), []);
  const timed = Boolean(tc.white || tc.black);
  const names: Record<PlayColor, string> = { white: config.white, black: config.black };
  const rt = useRef<Runtime>(null as unknown as Runtime);
  rt.current ??= initial(config, tc);
  const r = rt.current;
  const [, setTick] = useState(0);
  const bump = () => setTick((n) => n + 1);
  const [flipped, setFlipped] = useState(false);
  const [focus, setFocus] = useState(prefs.focus);
  const [confirm, setConfirm] = useState<"resign" | "draw" | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [used, setUsed] = useState<Record<PlayColor, number>>({ white: 0, black: 0 });
  const counted = useRef<string | null>(null);
  const book = useBook();
  const listRef = useRef<HTMLDivElement>(null);

  const fen = r.chess.fen();
  const turn: PlayColor = r.chess.turn() === "w" ? "white" : "black";
  const live = !r.outcome;
  const running = r.since !== null && live && !r.paused;

  const remaining = (c: PlayColor) => r.ms[c] - (running && c === turn && tc[c] ? performance.now() - r.since! : 0);

  const persist = () => {
    if (!r.outcome && r.moves.length)
      writeDuel({ white: names.white, black: names.black, tcWhite: config.tcWhite, tcBlack: config.tcBlack, ucis: r.moves.map((m) => m.uci), ms: { ...r.ms }, clocks: r.clocks });
  };

  const finish = (o: Outcome) => {
    if (r.outcome) return;
    if (running) r.ms[turn] = Math.max(0, remaining(turn));
    r.outcome = o;
    r.since = null;
    setConfirm(null);
    clearDuel();
    playSound(o.winner === null ? "draw" : "win");
    if (prefs.lightShow) {
      // The winner's back rank flickers; a draw lights both kings.
      const kings = ["e1", "e8"];
      flashSquares(o.winner === "white" ? ["a1", "b1", "c1", "d1", "e1", "f1", "g1", "h1"] : o.winner === "black" ? ["a8", "b8", "c8", "d8", "e8", "f8", "g8", "h8"] : kings, 3000);
    }
    bump();
  };

  /** `at`: when the move was made (a board move is confirmed only after a short wait; the clock stops at the move). */
  const applyMove = (uci: string, at?: number): boolean => {
    if (r.outcome) return false;
    const fenBefore = r.chess.fen();
    const mover = turn;
    let m;
    try {
      m = r.chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    } catch {
      return false;
    }
    const now = Math.max(at ?? performance.now(), r.since ?? 0);
    if (r.since !== null && !r.paused && tc[mover]) r.ms[mover] = Math.max(0, r.ms[mover] - (now - r.since)) + tc[mover]!.inc * 1000;
    // The clocks start with White's first move; a move also ends a pause.
    r.paused = false;
    r.since = timed ? now : null;
    r.moves.push({ uci, san: m.san, fenBefore, fenAfter: r.chess.fen(), by: mover === "white" ? "me" : "opp" });
    r.clocks.push(tc[mover] ? Math.round(r.ms[mover]) / 1000 : null);
    setConfirm(null);
    const end = boardOutcome(r.chess);
    playSound(m.san.includes("+") || m.san.includes("#") ? "check" : m.isCapture() ? "capture" : "move");
    persist();
    if (end) finish(end);
    else bump();
    return true;
  };

  const tryMove = (from: string, to: string, chosen?: Promotion): boolean => {
    const piece = r.chess.get(from as Square);
    const promo = piece?.type === "p" && (to[1] === "8" || to[1] === "1") ? (chosen ?? "q") : "";
    return applyMove(from + to + promo);
  };

  const takeBack = () => {
    if (r.outcome || !r.moves.length) return;
    r.chess.undo();
    r.moves.pop();
    r.clocks.pop();
    if (r.since !== null) r.since = performance.now();
    persist();
    if (!r.moves.length) {
      clearDuel();
      r.since = null;
    }
    bump();
  };

  const togglePause = () => {
    if (!live || !timed || !r.moves.length) return;
    if (r.paused) {
      r.paused = false;
      r.since = performance.now();
    } else {
      if (r.since !== null) r.ms[turn] = Math.max(0, remaining(turn));
      r.paused = true;
      r.since = null;
    }
    persist();
    bump();
  };

  // Clocks tick; a flag falls.
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      if (r.outcome || !tc[turn]) return;
      if (remaining(turn) <= 0) finish(timeoutOutcome(r.chess, turn));
      else bump();
    }, 100);
    return () => window.clearInterval(id);
  }, [running, r.moves.length, turn]);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [r.moves.length]);

  // Engine: one search per position serves the bar, the move help and the rating of the next move.
  const verdicts = useVerdicts(r.moves.map((m) => ({ fenBefore: m.fenBefore, uci: m.uci, fenAfter: m.fenAfter })));
  const { lines } = usePositionLines(live ? fen : null, 2);
  const ev = useEval(fen, prefs.evalBar);
  const tf = prefs.threats && live ? threatFen(fen) : null;
  const threat = usePositionLines(tf, 1).lines[0];
  const n = r.moves.length;
  const last = r.moves[n - 1];
  const lastVerdict = n ? verdicts[n - 1] : null;

  const left = (c: PlayColor) => (prefs.assist === "all" ? Infinity : prefs.assist === "3" ? ASSIST_LIMIT - used[c] : 0);
  /** Squares among the engine's top lines for the lifted piece, within a small margin of the best move. */
  const goodTargets = (from: string): string[] => {
    const wp = (l: (typeof lines)[number]) => getWinProbability(l.cp, l.mate);
    const best = lines[0] ? wp(lines[0]) : null;
    if (best === null) return [];
    return lines.filter((l) => l.pv[0]?.startsWith(from) && best - wp(l) <= 0.05).map((l) => l.pv[0].slice(2, 4));
  };

  const sync = useBoardSync({
    fen,
    canMove: live,
    onMove: applyMove,
    settleMs: REACTION_MS[prefs.reaction],
    undoFen: last?.fenBefore,
    onUndo: takeBack,
    last: last ? { fenBefore: last.fenBefore, uci: last.uci } : null,
    assistFor: (from) => {
      const key = fen + from;
      if (prefs.assist === "off" || (left(turn) <= 0 && counted.current !== key)) return undefined;
      const targets = goodTargets(from);
      return targets.length ? targets : undefined;
    },
  });
  const lifted = sync.read?.kind === "lifted" ? sync.read.from : null;
  const assistShown = lifted && prefs.assist !== "off" && (left(turn) > 0 || counted.current === fen + lifted) ? goodTargets(lifted) : [];
  // A lift that showed help counts once against the player's limit.
  useEffect(() => {
    const key = lifted ? fen + lifted : null;
    if (!key || !assistShown.length || counted.current === key || prefs.assist !== "3") return;
    counted.current = key;
    setUsed((u) => ({ ...u, [turn]: u[turn] + 1 }));
  }, [lifted, fen, assistShown.length]);

  const board = useMemo(() => new Chess(fen), [fen]);
  const taken = useMemo(() => capturedBy(fen), [fen]);
  const arrows: Arrow[] = [];
  if (prefs.bestMove && lastVerdict?.best_move && lastVerdict.best_move.slice(0, 4) !== lastVerdict.uci.slice(0, 4) && !["Best", "Brilliant", "Great", "Book"].includes(lastVerdict.classification))
    arrows.push({ from: lastVerdict.best_move.slice(0, 2), to: lastVerdict.best_move.slice(2, 4), kind: "best" });
  if (threat?.pv[0] && lines[0]) {
    // Only a real threat: the other side would gain clearly if it could move again.
    const gain = getWinProbability(threat.cp, threat.mate) - (1 - getWinProbability(lines[0].cp, lines[0].mate));
    if (gain > 0.15) arrows.push({ from: threat.pv[0].slice(0, 2), to: threat.pv[0].slice(2, 4), kind: "threat" });
  }

  const scores = { white: tally(verdicts, "white"), black: tally(verdicts, "black") };
  const bottom: PlayColor = flipped ? "black" : "white";
  const top = other(bottom);
  const lead = (c: PlayColor) => (c === "white" ? Math.max(0, taken.balance) : Math.max(0, -taken.balance));

  const bar = (c: PlayColor) => {
    const active = live && turn === c;
    const ms = remaining(c);
    const s = scores[c];
    return (
      <div class={`pl-bar${active ? " active" : ""}`}>
        <div class="pl-who">
          <Me color={c} />
          <div class="pl-names">
            <strong>{names[c]}</strong>
            <span class="pl-sub">
              {s.accuracy !== null ? t("Genauigkeit {n} %", { n: Math.round(s.accuracy) }) : c === "white" ? t("Weiß") : t("Schwarz")}
              {prefs.assist === "3" && live ? ` · ${t("Hilfen übrig: {n}", { n: Math.max(0, ASSIST_LIMIT - used[c]) })}` : ""}
            </span>
          </div>
          <Captured pieces={c === "white" ? taken.white : taken.black} color={c} lead={lead(c)} />
        </div>
        <div class="eb-bar-right">
          {prefs.points && <span class={`eb-points${s.points < 0 ? " neg" : ""}`}>{t("{n} P.", { n: s.points })}</span>}
          {tc[c] && <span class={`pl-clock${active && running ? " on" : ""}${ms < 10_000 ? " low" : ""}`}>{formatClock(ms)}</span>}
        </div>
      </div>
    );
  };

  const pairs: { no: number; white?: PlayedMove; black?: PlayedMove; wi: number }[] = [];
  r.moves.forEach((m, i) => {
    const w = m.fenBefore.split(" ")[1] !== "b";
    if (w || !pairs.length) pairs.push({ no: Number(m.fenBefore.split(" ")[5]) || pairs.length + 1, white: w ? m : undefined, black: w ? undefined : m, wi: i });
    else pairs[pairs.length - 1].black = m;
  });
  const mark = (m: PlayedMove | undefined) => {
    if (!m) return null;
    const v = verdicts[r.moves.indexOf(m)];
    const b = showsRating(prefs, v) ? badgeFor(v.classification) : null;
    return b ? <img class="eb-mini" src={b} alt={classLabel(v!.classification)} /> : null;
  };

  const o = r.outcome;
  const status = boardStatus(sync, n === 0);
  const turnText = o
    ? null
    : r.paused
      ? t("Uhr angehalten. Ein Zug oder Weiter setzt sie fort.")
      : board.inCheck()
        ? t("{name} ist am Zug (Schach)", { name: names[turn] })
        : t("{name} ist am Zug", { name: names[turn] });

  const analyse = async () => {
    if (!o) return;
    if (savedId) return navigate({ view: "analysis", gameId: savedId });
    setSaving(true);
    const id = await saveBoardGame({ moves: r.moves, white: names.white, black: names.black, tc: tc.white, clocks: r.clocks, outcome: o }).catch(() => null);
    setSaving(false);
    if (id) {
      setSavedId(id);
      navigate({ view: "analysis", gameId: id });
    }
  };

  if (focus && sync.on) {
    const fc = (c: PlayColor) => ({ name: names[c], ms: tc[c] ? remaining(c) : null, active: live && turn === c });
    return (
      <FocusView
        san={last?.san ?? null}
        moveNo={last ? moveNoOf(last.fenBefore) : ""}
        verdict={lastVerdict}
        prefs={prefs}
        ev={ev}
        flipped={flipped}
        clocks={[fc(top), fc(bottom)]}
        status={status}
        result={o ? (o.winner === null ? t("Remis") : t("{name} gewinnt", { name: names[o.winner] })) : null}
        onClose={() => setFocus(false)}
      />
    );
  }

  return (
    <div class="pl-game eb-duel">
      <div class="pl-board-col">
        {bar(top)}
        <div class="eb-board-row">
          {prefs.evalBar && <EvalBar wc={ev.wc} flipped={flipped} label={ev.label} hold={ev.wc === null} />}
          <div class="pl-board-wrap">
            <Board
              fen={fen}
              flipped={flipped}
              lastMove={last ? { from: last.uci.slice(0, 2), to: last.uci.slice(2, 4) } : null}
              arrows={arrows}
              badge={showsRating(prefs, lastVerdict) ? lastVerdict.classification : undefined}
              onMove={live ? tryMove : undefined}
              legalTargets={(from) => board.moves({ square: from as Square, verbose: true }).map((m) => m.to)}
              highlight={lifted ? [lifted] : []}
              circles={assistShown.map((at) => ({ at, kind: "best" as const }))}
              annotate
            />
            {live && <RatingPop verdict={lastVerdict} prefs={prefs} flipped={flipped} board={sync.on} />}
            {o && (
              <div class={`pl-result ${o.winner === null ? "draw" : "win"}`} role="dialog" aria-label={t("Partie beendet")}>
                <h2>{o.winner === null ? t("Remis") : t("{name} gewinnt", { name: names[o.winner] })}</h2>
                <p class="muted">{reasonText(o)}</p>
                <table class="eb-summary">
                  <thead>
                    <tr>
                      <th />
                      <th>{names.white}</th>
                      <th>{names.black}</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>{t("Genauigkeit")}</td>
                      {(["white", "black"] as const).map((c) => (
                        <td key={c}>{scores[c].accuracy !== null ? `${Math.round(scores[c].accuracy!)} %` : "–"}</td>
                      ))}
                    </tr>
                    {prefs.points && (
                      <tr>
                        <td>{t("Punkte")}</td>
                        {(["white", "black"] as const).map((c) => (
                          <td key={c}>{scores[c].points}</td>
                        ))}
                      </tr>
                    )}
                    {(["Brilliant", "Great", "Best", "Mistake", "Blunder"] as const).map((k) => (
                      <tr key={k}>
                        <td>
                          <img class="eb-mini" src={badgeFor(k) ?? ""} alt="" /> {classLabel(k)}
                        </td>
                        {(["white", "black"] as const).map((c) => (
                          <td key={c}>{scores[c].counts[k] ?? 0}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div class="pl-result-actions">
                  {n >= 2 && (
                    <button class="btn primary" onClick={() => void analyse()} disabled={saving}>
                      {saving ? t("Wird gespeichert …") : t("Partie analysieren")}
                    </button>
                  )}
                  <button class="btn" onClick={onRematch}>
                    {t("Revanche")}
                  </button>
                  <button class="btn ghost" onClick={onExit}>
                    {t("Zurück")}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
        {bar(bottom)}
        <div class="pl-status" aria-live="polite">
          {status ? <span class="eb-hint">{status}</span> : turnText}
        </div>
      </div>

      <div class="pl-side">
        {prefs.ratings !== "off" && n > 0 && (
          <div class="card">
            <VerdictCard san={last.san} verdict={lastVerdict} />
          </div>
        )}
        <div class="card pl-moves-card">
          <OpeningLine fens={[...r.moves.map((m) => m.fenBefore), fen]} book={book} />
          <div class="pl-moves" ref={listRef}>
            {pairs.length === 0 && <p class="muted small">{sync.on ? t("Zieh auf dem Brett, um zu beginnen.") : t("Noch keine Züge. Ziehe eine Figur, um zu beginnen.")}</p>}
            {pairs.map((p) => (
              <div class="pl-pair" key={p.wi}>
                <span class="pl-no">{p.no}.</span>
                <span class={`pl-mv${p.white && p.white === last ? " now" : ""}`}>
                  {p.white?.san ?? "…"} {mark(p.white)}
                </span>
                <span class={`pl-mv${p.black && p.black === last ? " now" : ""}`}>
                  {p.black?.san ?? ""} {mark(p.black)}
                </span>
              </div>
            ))}
          </div>
          <div class="pl-actions">
            <button class="btn small" onClick={takeBack} disabled={!live || !n} title={t("Letzten Zug zurücknehmen")}>
              <IconPrev /> {t("Zurück")}
            </button>
            {timed && (
              <button class="btn small" onClick={togglePause} disabled={!live || !n} aria-pressed={r.paused}>
                {r.paused ? <IconPlay /> : <IconPause />} {r.paused ? t("Weiter") : t("Pause")}
              </button>
            )}
            <button class="btn small icon" onClick={() => setFlipped((f) => !f)} aria-label={t("Brett drehen")} title={t("Brett drehen")}>
              <IconFlip />
            </button>
            {sync.on && (
              <button class="btn small" onClick={() => setFocus(true)}>
                {t("Brett-Modus")}
              </button>
            )}
            {live && !confirm && (
              <>
                <button class="btn small" onClick={() => setConfirm("draw")} disabled={n < 2}>
                  {t("Remis")}
                </button>
                <button class="btn small ghost" onClick={() => setConfirm("resign")} disabled={!n}>
                  {t("Aufgeben")}
                </button>
              </>
            )}
            {live && confirm && (
              <span class="pl-confirm">
                <button class="btn small danger" onClick={() => finish(confirm === "draw" ? { winner: null, reason: "agreement" } : { winner: other(turn), reason: "resign" })}>
                  {confirm === "draw" ? t("Ja, Remis") : t("{name} gibt auf", { name: names[turn] })}
                </button>
                <button class="btn small ghost" onClick={() => setConfirm(null)}>
                  {t("Weiterspielen")}
                </button>
              </span>
            )}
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
