import { Chess, type Square } from "chess.js";
import { useEffect, useMemo, useState } from "preact/hooks";

import { lineScoreWhite } from "../domain/analyzer";
import { getWinProbability } from "../domain/math";
import { PageHeader } from "./Layout";
import { Board, type Arrow, type Promotion } from "./Board";
import { EngineLines } from "./analysis/EngineLines";
import { EvalGraph } from "./analysis/EvalGraph";
import { EvalBar } from "./EvalBar";
import { IconArrow, IconFirst, IconFlip, IconLast, IconNext, IconPause, IconPlay, IconPrev, IconReset } from "./icons";
import { MoreMenu } from "./MoreMenu";
import { isTyping } from "./keys";
import { formatEval } from "./labels";
import { LineMoves, VerdictCard } from "./LiveLine";
import { navigate, toHash } from "./router";
import { GuideButton, usePageGuide } from "./stage/PageGuide";
import { PositionEditor } from "./board/PositionEditor";
import { BOARD_TEMPLATES, lineFromPgn, lineToPgn } from "../domain/positionEditor";
import { OpeningLine } from "./OpeningLine";
import { useBook } from "./useBook";
import { useNarrow } from "./useNarrow";
import { useDeepLines, useVerdicts } from "./useLive";
import { ENGINE_NAME } from "../engine/info";
import { EngineWait } from "./EngineWait";
import { dec, t } from "../i18n";
import { lineReport } from "../domain/lineReport";
import { nextStop, stopsOf } from "../domain/moveJump";
import type { Classification, MoveData, Side } from "../domain/types";
import { badgeFor, CLASS_COLOR, classLabel } from "./labels";

const START = new Chess().fen();
// Per-viewer convenience: the last line on the free board survives a reload.
const STORE_KEY = "schach.brett";
const ENGINE_KEY = "schach.brett.engine";
const DEPTHS = [0, 20, 25, 30, 35]; // 0 = no limit, search until paused

interface EngineSettings {
  on: boolean;
  lines: number;
  depth: number;
}

function loadEngine(): EngineSettings {
  const fallback = { on: true, lines: 3, depth: 0 };
  try {
    const saved = JSON.parse(localStorage.getItem(ENGINE_KEY) ?? "null") as Partial<EngineSettings> | null;
    return { ...fallback, ...saved };
  } catch {
    return fallback;
  }
}

// Button and both selects share one row instead of the full-width form look.
const SELECT = { flex: "1 1 120px", width: "auto", minWidth: 0 };
const copy = (text: string) => void navigator.clipboard?.writeText(text).catch(() => undefined);

interface Line {
  start: string;
  ucis: string[];
  /** PGN headers of a pasted game (players, result, event); never saved to the own games. */
  tags?: Record<string, string>;
}

function loadLine(fen?: string): Line {
  if (fen) return { start: fen, ucis: [] };
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) ?? "null") as Line | null;
    if (saved && typeof saved.start === "string" && Array.isArray(saved.ucis)) return saved;
  } catch {
    // Private mode or broken data: start fresh.
  }
  return { start: START, ucis: [] };
}

/** Replays a line; drops moves that are no longer legal (e.g. after editing the start). */
function replay(line: Line): { fens: string[]; sans: string[]; ucis: string[] } {
  const b = new Chess(line.start);
  const fens = [b.fen()];
  const sans: string[] = [];
  const ucis: string[] = [];
  for (const u of line.ucis) {
    try {
      sans.push(b.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san);
    } catch {
      break;
    }
    ucis.push(u);
    fens.push(b.fen());
  }
  return { fens, sans, ucis };
}

function validFen(fen: string): boolean {
  try {
    new Chess(fen.trim());
    return true;
  } catch {
    return false;
  }
}

/** Free analysis board: move pieces freely, every move is judged live by the engine. */
export function FreeBoardView({ fen: initialFen }: { fen?: string }) {
  const [line, setLine] = useState<Line>(() => loadLine(initialFen && validFen(initialFen) ? initialFen : undefined));
  const { fens, sans, ucis } = useMemo(() => replay(line), [line]);
  const [cursor, setCursor] = useState(ucis.length);
  usePageGuide("board", true);
  const [flipped, setFlipped] = useState(() => line.start.split(" ")[1] === "b");
  const [showArrows, setShowArrows] = useState(true);
  const [fenInput, setFenInput] = useState("");
  const [fenError, setFenError] = useState(false);
  const [editing, setEditing] = useState(false);
  const [eng, setEng] = useState(loadEngine);

  useEffect(() => {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(line));
    } catch {
      // Not persisted; the board still works.
    }
  }, [line]);
  useEffect(() => {
    try {
      localStorage.setItem(ENGINE_KEY, JSON.stringify(eng));
    } catch {
      // Not persisted; the board still works.
    }
  }, [eng]);

  const n = Math.min(cursor, ucis.length);
  const fen = fens[n];
  const live = useDeepLines(fen, eng.lines, eng.depth || null, eng.on);
  // Engine paused: just move pieces, no verdicts either.
  const verdicts = useVerdicts(eng.on ? ucis.map((uci, k) => ({ fenBefore: fens[k], uci, fenAfter: fens[k + 1] })) : []);
  const board = useMemo(() => new Chess(fen), [fen]);
  const book = useBook();
  const narrow = useNarrow();

  const play = (uci: string) => {
    // Re-playing the move that already follows keeps the rest of the line.
    if (ucis[n] && ucis[n].slice(0, 4) === uci.slice(0, 4) && (ucis[n][4] ?? "") === (uci[4] ?? "")) {
      setCursor(n + 1);
      return;
    }
    setLine({ ...line, ucis: [...ucis.slice(0, n), uci] });
    setCursor(n + 1);
  };
  const tryMove = (from: string, to: string, chosen?: Promotion) => {
    const promo = board.get(from as Square)?.type === "p" && (to[1] === "8" || to[1] === "1") ? (chosen ?? "q") : undefined;
    try {
      new Chess(fen).move({ from, to, promotion: promo });
    } catch {
      return false;
    }
    play(from + to + (promo ?? ""));
    return true;
  };
  const playLine = (pv: string[]) => pv[0] && play(pv[0]);
  const go = (k: number) => setCursor(Math.max(0, Math.min(ucis.length, k)));
  const reset = (start = START, moves: string[] = [], tags?: Record<string, string>) => {
    setLine({ start, ucis: moves, tags });
    setCursor(moves.length);
    setFlipped(start.split(" ")[1] === "b");
  };
  const toggleEngine = () => setEng((e) => ({ ...e, on: !e.on }));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (editing || isTyping(e) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "ArrowLeft") go(n - 1);
      else if (e.key === "ArrowRight") go(n + 1);
      else if (e.key === "Home") go(0);
      else if (e.key === "End") go(ucis.length);
      else if (e.key === "f") setFlipped((f) => !f);
      else if (e.key === "a") setShowArrows((v) => !v);
      else if (e.key === "e") toggleEngine();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const best = live.lines[0];
  const score = best ? lineScoreWhite(fen, best) : null;
  const terminal = board.isCheckmate() ? (board.turn() === "w" ? 0 : 1) : board.isGameOver() ? 0.5 : null;
  const wc = terminal ?? (score ? getWinProbability(score.cp, score.mate) : null);
  const evalLabel = board.isCheckmate() ? "#" : board.isGameOver() ? "½" : score ? formatEval(score.cp, score.mate) : "…";
  // Best move strong, second best faint, like on the game analysis.
  const arrows: Arrow[] = showArrows
    ? live.lines.slice(0, 2).flatMap((l, k): Arrow[] => (l.pv[0] ? [{ from: l.pv[0].slice(0, 2), to: l.pv[0].slice(2, 4), kind: k ? "engine2" : "hint" }] : []))
    : [];
  const last = n > 0 ? { from: ucis[n - 1].slice(0, 2), to: ucis[n - 1].slice(2, 4) } : null;
  const verdict = n > 0 ? verdicts[n - 1] : null;
  const status = board.isCheckmate()
    ? t("Schachmatt – {0} gewinnt.", { 0: board.turn() === "w" ? t("Schwarz") : t("Weiß") })
    : board.isStalemate()
      ? t("Patt – Remis.")
      : board.isGameOver()
        ? t("Remis.")
        : t("{0} am Zug{1}", { 0: board.turn() === "w" ? t("Weiß") : t("Schwarz"), 1: board.inCheck() ? t(" (Schach)") : "" });

  if (editing) {
    return (
      <PositionEditor
        fen={fen}
        flipped={flipped}
        onCancel={() => setEditing(false)}
        onApply={(f) => {
          reset(f);
          setEditing(false);
        }}
      />
    );
  }

  return (
    <div class="fb-page">
      <PageHeader
        actions={
          <>
            {narrow ? (
              <MoreMenu
                items={[
                  { label: t("Stellung aufbauen"), onSelect: () => setEditing(true) },
                  { label: t("Startstellung"), icon: <IconReset />, onSelect: () => reset() },
                ]}
              />
            ) : (
              <>
                <button class="btn small" onClick={() => setEditing(true)}>
                  {t("Stellung aufbauen")}
                </button>
                <button class="btn small" onClick={() => reset()}>
                  <IconReset /> {t("Startstellung")}
                </button>
              </>
            )}
            <GuideButton id="board" />
          </>
        }
      />
      <div class="analysis">
        <div class="board-area">
          <div class="player-line" style={{ gridRow: 1 }}>
            <span class="who">
              <span class={`side-dot ${board.turn() === "w" ? "white" : "black"}`} />
              <span>{status}</span>
            </span>
          </div>
          <EvalBar wc={wc} flipped={flipped} label={evalLabel} hold={wc === null} />
          <div style={{ gridRow: 2, gridColumn: 2 }}>
            <Board
              fen={fen}
              flipped={flipped}
              lastMove={last}
              arrows={arrows}
              badge={verdict?.classification || undefined}
              onMove={tryMove}
              legalTargets={(from) => board.moves({ square: from as Square, verbose: true }).map((m) => m.to)}
              annotate
            />
          </div>
          <div class="controls" style={{ gridRow: 4 }}>
            <button class="btn" onClick={() => go(0)} aria-label={t("Zum Anfang")}>
              <IconFirst />
            </button>
            <button class="btn" onClick={() => go(n - 1)} aria-label={t("Zug zurück")} disabled={n === 0}>
              <IconPrev />
            </button>
            <button class="btn" onClick={() => go(n + 1)} aria-label={t("Zug vor")} disabled={n >= ucis.length}>
              <IconNext />
            </button>
            <button class="btn" onClick={() => go(ucis.length)} aria-label={t("Zum Ende")}>
              <IconLast />
            </button>
            <button class="btn" onClick={() => setFlipped((f) => !f)} aria-label={t("Brett drehen")} title={t("Brett drehen (F)")}>
              <IconFlip />
            </button>
            <button
              class={`btn${showArrows ? " on" : ""}`}
              onClick={() => setShowArrows((v) => !v)}
              aria-pressed={showArrows}
              aria-label={t("Pfeil für den besten Zug ein- oder ausblenden")}
              title={t("Bester-Zug-Pfeil (A)")}
            >
              <IconArrow />
            </button>
          </div>
        </div>

        <div class="side-panel">
          <OpeningLine fens={fens.slice(0, n + 1)} book={book} />
          {(line.tags || sans.length >= 10) && <GameReport tags={line.tags} verdicts={verdicts} on={eng.on} cursor={n} onJump={go} />}
          <div class="card">
            <div class="tile-head">
              <h3>{ENGINE_NAME}</h3>
              <span class="tile-sub">
                {!eng.on
                  ? t("pausiert")
                  : best?.depth
                    ? live.running
                      ? t("Tiefe {0} · rechnet weiter", { 0: best.depth })
                      : t("Tiefe {0} · fertig", { 0: best.depth })
                    : t("startet …")}
              </span>
            </div>
            <div class="row" style={{ gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
              <button class={`btn small${eng.on ? " on" : ""}`} onClick={toggleEngine} aria-pressed={eng.on} title={t("Engine starten oder pausieren (E)")}>
                {eng.on ? <IconPause /> : <IconPlay />} {eng.on ? t("Pause") : t("Start")}
              </button>
              <select value={eng.lines} onChange={(e) => setEng({ ...eng, lines: Number(e.currentTarget.value) })} aria-label={t("Anzahl Varianten")} style={SELECT}>
                {[1, 2, 3, 4, 5].map((k) => (
                  <option key={k} value={k}>
                    {t("{0} Varianten", { 0: k })}
                  </option>
                ))}
              </select>
              <select value={eng.depth} onChange={(e) => setEng({ ...eng, depth: Number(e.currentTarget.value) })} aria-label={t("Suchtiefe")} style={SELECT}>
                {DEPTHS.map((d) => (
                  <option key={d} value={d}>
                    {d ? t("bis Tiefe {0}", { 0: d }) : t("Endlos")}
                  </option>
                ))}
              </select>
            </div>
            {!eng.on ? (
              <p class="muted small">{t("Engine pausiert: Züge werden nicht bewertet.")}</p>
            ) : n > 0 ? (
              <VerdictCard san={sans[n - 1]} verdict={verdict} />
            ) : (
              <p class="muted small">{t("Ziehe eine Figur (antippen oder ziehen). Jeder Zug wird sofort von {ENGINE_NAME} bewertet, mit konkreter Begründung.", { ENGINE_NAME })}</p>
            )}
            {eng.on && live.busy ? (
              <p class="muted small" style={{ marginBottom: 0 }}>
                <span class="dot-wait" /> <EngineWait>{t("{ENGINE_NAME} rechnet …", { ENGINE_NAME })}</EngineWait>
              </p>
            ) : (
              <EngineLines fen={fen} lines={live.lines} label={t("Beste Fortsetzungen")} onPlay={playLine} max={eng.lines} />
            )}
          </div>

          {sans.length > 0 && (
          <div class="card">
            <div class="tile-head">
              <h3>{t("Deine Variante")}</h3>
              <span class="tile-sub">{t("{length} Halbzüge", { length: sans.length })}</span>
            </div>
              <LineMoves startFen={line.start} sans={sans} verdicts={verdicts} cursor={n} onPick={go} />
          </div>
          )}

          <details class="card fb-load">
            <summary>
              {t("Laden und teilen")} <IconNext />
            </summary>
            <form
              class="fen-form"
              onSubmit={(e) => {
                e.preventDefault();
                const f = fenInput.trim();
                const pgn = validFen(f) ? null : lineFromPgn(f);
                if (!validFen(f) && !pgn) {
                  setFenError(true);
                  return;
                }
                setFenError(false);
                setFenInput("");
                if (pgn) reset(pgn.start, pgn.ucis, pgn.tags);
                else reset(new Chess(f).fen());
              }}
            >
              <input
                type="text"
                value={fenInput}
                placeholder={t("FEN oder PGN einfügen, z. B. aus Chess.com oder Lichess")}
                onInput={(e) => setFenInput((e.target as HTMLInputElement).value)}
                aria-label={t("FEN oder PGN")}
              />
              <button class="btn" type="submit">
                
                {t("Laden")}
              </button>
            </form>
            {fenError && <p class="error small">{t("Das ist weder eine gültige FEN noch eine PGN mit Zügen.")}</p>}
            <select
              style={{ marginTop: "10px" }}
              value=""
              onChange={(e) => {
                const id = e.currentTarget.value as keyof typeof BOARD_TEMPLATES;
                if (BOARD_TEMPLATES[id]) reset(BOARD_TEMPLATES[id]);
              }}
              aria-label={t("Übungsstellung laden")}
            >
              <option value="">{t("Übungsstellung laden …")}</option>
              <option value="lucena">{t("Lucena-Stellung (Turmendspiel, gewinnen)")}</option>
              <option value="philidor">{t("Philidor-Stellung (Turmendspiel, halten)")}</option>
              <option value="opposition">{t("Opposition (Bauernendspiel)")}</option>
              <option value="queenMate">{t("Matt mit der Dame")}</option>
              <option value="rookMate">{t("Matt mit dem Turm")}</option>
              <option value="bishopKnightMate">{t("Matt mit Läufer und Springer")}</option>
            </select>
            <div class="row" style={{ marginTop: "10px" }}>
              <button class="btn small" onClick={() => copy(fen)}>
                {t("FEN kopieren")}
              </button>
              <button class="btn small" onClick={() => copy(lineToPgn(line.start, sans))} disabled={!sans.length}>
                {t("PGN kopieren")}
              </button>
              <button class="btn small" onClick={() => copy(location.href.split("#")[0] + toHash({ view: "board", fen }))}>
                {t("Link kopieren")}
              </button>
              <button class="btn small" onClick={() => navigate({ view: "games" })}>
                
                {t("Eigene Partie öffnen")}
              </button>
            </div>
          </details>
        </div>
      </div>
    </div>
  );
}

const JUMP_CLASSES: Classification[] = ["Brilliant", "Great", "Inaccuracy", "Mistake", "Miss", "Blunder"];

/** Whole-game review of the line on the board (a pasted PGN): players, accuracy, verdict counts, win-chance graph. */
function GameReport({ tags, verdicts, on, cursor, onJump }: { tags?: Record<string, string>; verdicts: (MoveData | null | undefined)[]; on: boolean; cursor: number; onJump: (k: number) => void }) {
  const moves = verdicts.filter((v): v is MoveData => !!v);
  const pending = verdicts.filter((v) => v === undefined).length;
  const complete = on && moves.length === verdicts.length;
  const report = complete ? lineReport(moves) : null;
  const names: Record<Side, string> = { white: tags?.White ?? t("Weiß"), black: tags?.Black ?? t("Schwarz") };
  const meta = [tags?.Result, tags?.Event, tags?.Date].filter(Boolean).join(" · ");
  return (
    <div class="card">
      <div class="tile-head">
        <h3>{t("Partie-Auswertung")}</h3>
        {meta && <span class="tile-sub">{meta}</span>}
      </div>
      {tags && <p class="muted small" style={{ marginTop: 0 }}>{t("Nur zum Analysieren: diese Partie landet nicht in deinen Partien.")}</p>}
      {!on ? (
        <p class="muted small" style={{ margin: 0 }}>{t("Starte die Engine, um die Partie auszuwerten.")}</p>
      ) : !report ? (
        <p class="muted small" style={{ margin: 0 }}>
          {pending ? (
            <>
              <span class="dot-wait" /> {t("{0} von {1} Zügen bewertet …", { 0: verdicts.length - pending, 1: verdicts.length })}
            </>
          ) : (
            t("Einige Züge konnten nicht bewertet werden.")
          )}
        </p>
      ) : (
        <>
          <EvalGraph moves={moves} idx={cursor} userColor={null} readonly />
          {(["white", "black"] as const).map((side) => (
            <div key={side} class="row" style={{ gap: "8px", flexWrap: "wrap", alignItems: "center", marginTop: "8px" }}>
              <span class={`side-dot ${side}`} />
              <strong>{names[side]}</strong>
              <span class="muted small">
                {t("Genauigkeit")} {report[side].accuracy.toFixed(1).replace(".", dec())} %
              </span>
              {JUMP_CLASSES.filter((c) => report[side].counts[c]).map((c) => (
                <button
                  key={c}
                  class="btn small"
                  style={{ color: CLASS_COLOR[c] }}
                  title={classLabel(c)}
                  aria-label={`${classLabel(c)}: ${report[side].counts[c]}`}
                  onClick={() => onJump(nextStop(stopsOf(moves, [c], side), cursor) ?? cursor)}
                >
                  {badgeFor(c) && <img src={badgeFor(c)!} alt="" width={16} height={16} />} {report[side].counts[c]}
                </button>
              ))}
            </div>
          ))}
          <p class="faint small" style={{ marginBottom: 0 }}>{t("Tippe auf ein Symbol, um zu diesen Zügen zu springen.")}</p>
        </>
      )}
    </div>
  );
}
