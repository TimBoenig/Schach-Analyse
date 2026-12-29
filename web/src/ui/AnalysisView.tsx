import { Chess, type Square } from "chess.js";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";

import { enqueue, cancelCurrent, subscribeQueue, type QueueState } from "../app/analysisService";
import { LiveDepth } from "./LiveDepth";
import { DEPTH_PRESETS, PRESET_ORDER } from "../domain/analysisDepth";
import { lineScoreWhite } from "../domain/analyzer";
import { explainStored } from "../domain/explainStored";
import { getWinProbability } from "../domain/math";
import { getUserColor } from "../domain/metrics";
import { glanzzuege } from "../domain/moveJump";
import { buildGameReview, classifyErrorMotif, ownStanding, sameSpeedAccuracies, type Standing } from "../domain/profile";
import { MOTIF_LABELS } from "./moves/motifs";
import { bookKey } from "../domain/book";
import { SERIOUS_ERROR_CLASSES } from "../domain/profile/features";
import type { MoveData, PvLine, StoredGame } from "../domain/types";
import { recordReview } from "./streak/useStreak";
import { deleteGame, getGame, getSetting, listGames, onDataChanged } from "../storage/db";
import { fromStoredGame } from "../storage/rows";
import { BrilliantFx } from "./BrilliantFx";
import { EvalBar } from "./EvalBar";
import { Board, type Arrow, type Promotion } from "./Board";
import { IconArrow, IconBack, IconBolt, IconSpark, IconChevron, IconFreeBoard, IconFirst, IconFlip, IconInfo, IconLast, IconNext, IconPlay, IconPrev, IconSearch, IconStop, IconTrash } from "./icons";
import { useHoldRepeat } from "./hold";
import { MoreMenu, type MenuItem } from "./MoreMenu";
import { ClipLauncher, clipsAvailable } from "./studio/clipEntry";
import { useNarrow } from "./useNarrow";
import { PhoneReport, type SheetPart } from "./report/PhoneReport";
import {
  accClass,
  badgeFor,
  CLASS_COLOR,
  classLabel,
  formatDate,
  formatEval,
  moveVerdict,
  outcomeFor,
  resultText,
  shortOpening,
  SPEED_DE,
} from "./labels";
import { isTyping } from "./keys";
import { LineMoves, MoveFacts, VerdictCard } from "./LiveLine";
import { usePositionLines, useVerdicts } from "./useLive";
import { navigate } from "./router";
import { OpeningLine } from "./OpeningLine";
import { GradeBadge, ReportPanel } from "./report/ReportPanel";
import { ClassTable, BookNote, DepthNote } from "./analysis/GameNotes";
import { EngineLines } from "./analysis/EngineLines";
import { EvalGraph, winChanceAt } from "./analysis/EvalGraph";
import { ERROR_CLASSES, MoveList, MoveStrip } from "./analysis/MoveList";
import { usePageGuide } from "./stage/PageGuide";
import { REPORT_INTRO } from "./stage/ReportStory";
import { currentShow, markSeen, openStage, takeAuto, wasSeen } from "./stage/store";
import { useBook } from "./useBook";
import { activeIn, extendLine, mergeLine, resumeLine, startLine, threatFen, type Explore } from "./sideLines";
import { ENGINE_NAME } from "../engine/info";
import { EngineWait } from "./EngineWait";
import { dec, t, tj, tStored } from "../i18n";

const ENGINE_PREF_KEY = "schach.analysis.engine";

function readEnginePref(): { live: boolean; threat: boolean } {
  try {
    const v = JSON.parse(localStorage.getItem(ENGINE_PREF_KEY) ?? "{}");
    return { live: Boolean(v.live), threat: Boolean(v.threat) };
  } catch {
    return { live: false, threat: false };
  }
}

function writeEnginePref(v: { live: boolean; threat: boolean }): void {
  try {
    localStorage.setItem(ENGINE_PREF_KEY, JSON.stringify(v));
  } catch {
    // Private mode: the toggle still works for this visit.
  }
}

type Side = "white" | "black";

function fenAfter(move: MoveData): string {
  try {
    const b = new Chess(move.fen_before);
    b.move({ from: move.uci.slice(0, 2), to: move.uci.slice(2, 4), promotion: move.uci[4] });
    return b.fen();
  } catch {
    return move.fen_before;
  }
}

function sq(uci: string | null | undefined) {
  return uci && uci.length >= 4 ? { from: uci.slice(0, 2), to: uci.slice(2, 4) } : null;
}

/** Clock of `side` after `idx` moves: the time left after that side's last move. */
function clockAt(moves: MoveData[], idx: number, side: Side): number | null {
  for (let k = idx - 1; k >= 0; k--) {
    const m = moves[k];
    if ((m.fen_before.split(" ")[1] === "w") === (side === "white")) return m.time_left;
  }
  return null;
}

function formatClock(s: number | null): string {
  if (s === null || !Number.isFinite(s)) return "";
  const tk = Math.max(0, Math.round(s));
  const h = Math.floor(tk / 3600);
  const m = Math.floor((tk % 3600) / 60);
  const sec = String(tk % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

// Moves at least as good as the engine's choice: no "better was" hint, no best-move arrow.
const TOP_CLASSES = new Set(["Best", "Great", "Brilliant"]);

export function AnalysisView({ gameId, ply }: { gameId?: string; ply?: number }) {
  const narrow = useNarrow();
  const [row, setRow] = useState<StoredGame | null | undefined>(undefined);
  const [queue, setQueue] = useState<QueueState | null>(null);
  const [idx, setIdx] = useState(ply ?? 0);
  const [flipped, setFlipped] = useState(false);
  const [usernames, setUsernames] = useState<string[]>([]);
  const [tab, setTab] = useState<"moves" | "report">("moves");
  const [sheetPart, setSheetPart] = useState<SheetPart>("move");
  const openSheet = (part: SheetPart) => {
    setSheetPart(part);
    setTab("report");
  };
  const [explore, setExplore] = useState<Explore | null>(null);
  const [showArrows, setShowArrows] = useState(true);
  const [clipOpen, setClipOpen] = useState(false);
  // Side lines the player tried in this game, kept in the move list like lichess variations.
  const [sideLines, setSideLines] = useState<Explore[]>([]);
  const [engine, setEngineState] = useState(readEnginePref);
  const setEngine = (next: { live: boolean; threat: boolean }) => {
    setEngineState(next);
    writeEnginePref(next);
  };

  useEffect(() => subscribeQueue(setQueue), []);
  useEffect(() => {
    void getSetting<string[]>("usernames", []).then(setUsernames);
  }, []);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      let r: StoredGame | undefined;
      if (gameId) r = await getGame(gameId);
      else r = (await listGames())[0];
      if (alive) setRow(r ?? null);
    };
    void load();
    const off = onDataChanged(() => void load());
    return () => {
      alive = false;
      off();
    };
  }, [gameId]);

  const stored = useMemo(() => (row ? fromStoredGame(row) : null), [row]);
  const isLive = queue?.current === row?.id && queue?.live;
  const game = isLive ? queue!.live! : stored;
  const queued = row ? queue?.queued.includes(row.id) : false;
  // A clip needs the finished analysis: the move ratings pick its moment.
  const canClip = !!row && !isLive && !!stored?.moves.some((m) => m.classification) && clipsAvailable();

  const userColor = row ? getUserColor(row, usernames) : null;
  useEffect(() => {
    setFlipped(userColor === "black");
  }, [row?.id, userColor]);
  useEffect(() => {
    if (ply !== undefined) setIdx(ply);
    setExplore(null);
  }, [ply, gameId]);
  useEffect(() => setSideLines([]), [gameId, row?.id]);
  // Looking at an own analysed game keeps the activity streak alive.
  const analysed = row?.summary_json?.analysis_status === "completed";
  useEffect(() => {
    if (row && analysed && usernames.length) void recordReview(row, usernames).catch(() => undefined);
  }, [row?.id, analysed, usernames.join("|")]);

  /** Leaves the side line; it stays in the move list to come back to. */
  const leaveLine = () => {
    if (explore) setSideLines((lines) => mergeLine(lines, explore));
    setExplore(null);
  };
  const pickSideLine = (line: Explore, k: number) => {
    if (explore) setSideLines((lines) => mergeLine(lines, explore));
    setIdx(line.base);
    setExplore(resumeLine(line, k));
  };
  const dropSideLine = (line: Explore) => {
    setSideLines((lines) => lines.filter((l) => l !== line));
    if (explore && activeIn([line], explore)) setExplore(null);
  };

  const n = game?.moves.length ?? 0;
  const clamp = (i: number) => Math.max(0, Math.min(n, i));
  const goTo = (i: number) => {
    leaveLine();
    setIdx(clamp(i));
  };
  const step = (d: 1 | -1) => {
    if (explore) {
      // Inside a side line: back steps undo tried moves, then return to the game;
      // forward steps play the rest of a picked engine line.
      if (d === -1) {
        if (explore.sans.length <= 1) leaveLine();
        else
          setExplore({
            ...explore,
            fens: explore.fens.slice(0, -1),
            sans: explore.sans.slice(0, -1),
            ucis: explore.ucis.slice(0, -1),
            lastUci: explore.ucis[explore.ucis.length - 2] ?? null,
            pending: [explore.ucis[explore.ucis.length - 1], ...explore.pending],
          });
      } else if (explore.pending.length) {
        setExplore(extendLine(explore, explore.pending[0], explore.pending.slice(1)));
      }
      return;
    }
    setIdx((i) => clamp(i + d));
  };

  // Ply indices of the player's own serious errors, for "jump to next mistake".
  const errorPlies = useMemo(() => {
    if (!game) return [];
    const side = userColor === "black" ? "b" : "w";
    return game.moves
      .map((m, i) => (SERIOUS_ERROR_CLASSES.has(m.classification) && m.fen_before.split(" ")[1] === side ? i : -1))
      .filter((i) => i >= 0);
  }, [game, userColor]);
  // Jumps from the report: the board sits above the report on phones, so bring it back into view.
  const boardRef = useRef<HTMLDivElement>(null);
  const jumpTo = (stop: number) => {
    goTo(stop);
    const el = boardRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (r.top < 0 || r.bottom > window.innerHeight) {
      el.scrollIntoView({ block: "start", behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    }
  };
  // "Hier hättest du …": the position before the move, with the engine's line played out as a side line.
  const showBetter = (plyIndex: number) => {
    const m = game?.moves[plyIndex];
    const pv = m?.pv?.length ? m.pv : m?.multi_pvs[0]?.pv?.length ? m.multi_pvs[0].pv : m?.best_move ? [m.best_move] : [];
    if (!m || !pv.length) return;
    const line = extendLine(startLine(plyIndex, m.fen_before), pv[0], pv.slice(1, 12));
    if (!line.ucis.length) return;
    jumpTo(plyIndex);
    setExplore(line);
  };
  const jumpError = (d: 1 | -1) => {
    const target = d === 1 ? errorPlies.find((p) => p + 1 > idx) : [...errorPlies].reverse().find((p) => p + 1 < idx);
    if (target !== undefined) goTo(target + 1);
  };
  const errorPos = errorPlies.indexOf(idx - 1);
  // Holding a step button runs through the moves and stops at the end of the game (or the line).
  const canStep = (d: 1 | -1) => (explore ? (d === -1 ? true : explore.pending.length > 0) : d === -1 ? clamp(idx) > 0 : clamp(idx) < n);
  const holdBack = useHoldRepeat(() => {
    if (!canStep(-1)) return false;
    step(-1);
  });
  const holdNext = useHoldRepeat(() => {
    if (!canStep(1)) return false;
    step(1);
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "ArrowLeft") step(-1);
      else if (e.key === "ArrowRight") step(1);
      else if (e.key === "Home") goTo(0);
      else if (e.key === "End") goTo(n);
      else if (e.key === "Escape") leaveLine();
      else if (e.key === "ArrowUp") goTo(0);
      else if (e.key === "ArrowDown") goTo(n);
      else if (e.key === "l") setEngine({ ...engine, live: !engine.live });
      else if (e.key === "x") setEngine({ ...engine, threat: !engine.threat });
      else if (e.key === " " && bestPv.current.length) playBest.current();
      else if (e.key === "f") setFlipped((f) => !f);
      else if (e.key === "n") jumpError(1);
      else if (e.key === "N" || e.key === "p") jumpError(-1);
      else if (e.key === "a") setShowArrows((v) => !v);
      else if (e.key === "b" && review) setTab((tk) => (tk === "report" ? "moves" : "report"));
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const review = useMemo(() => {
    if (!stored || stored.summary.analysis_status !== "completed") return null;
    try {
      return buildGameReview(stored, userColor ?? "white");
    } catch {
      return null;
    }
  }, [stored, userColor]);
  useEffect(() => {
    // On a phone the sheet also holds the move and the move list, so it works without a report.
    if (!review && !narrow) setTab("moves");
  }, [review, narrow]);

  const highlights = useMemo(() => (game ? glanzzuege(game.moves) : []), [game]);

  // The first report ever opened is told by Lucena in full screen; later ones
  // from the button. It counts as the page's explanation (store.ts SAME_STORY)
  // and as the one show of this visit.
  useEffect(() => {
    if (tab === "report" && review && row && !wasSeen(REPORT_INTRO) && !currentShow() && takeAuto()) {
      markSeen(REPORT_INTRO);
      openStage({ kind: "report", subject: row.id });
    }
  }, [tab, review, row?.id]);

  // Where this game stands among the player's other games of its time control, for the report.
  const [standing, setStanding] = useState<Standing | null>(null);
  useEffect(() => {
    setStanding(null);
    if (!review || !row) return;
    let alive = true;
    void listGames().then((rows) => {
      if (alive) setStanding(ownStanding(review.accuracy, sameSpeedAccuracies(rows, usernames, row.speed_category, row.id)));
    });
    return () => {
      alive = false;
    };
  }, [review, row?.id, usernames]);

  const exploreFen = explore ? explore.fens[explore.fens.length - 1] : null;
  const live = usePositionLines(exploreFen, engine.live ? 3 : 2);
  // The game position, known before the page renders so the engine hooks can run.
  const shownMove = game && clamp(idx) > 0 ? game.moves[clamp(idx) - 1] : null;
  const gameFenNow = game ? (shownMove ? fenAfter(shownMove) : (game.moves[0]?.fen_before ?? game.metadata.starting_fen ?? new Chess().fen())) : null;
  const liveGame = usePositionLines(engine.live && !explore ? gameFenNow : null, 3);
  const threat = usePositionLines(engine.threat ? threatFen(exploreFen ?? gameFenNow ?? "") : null, 1);
  // First move of the best known line, for the space key (lichess: play best move).
  const bestPv = useRef<string[]>([]);
  const playBest = useRef<() => void>(() => undefined);
  const verdicts = useVerdicts(
    explore ? explore.ucis.map((uci, k) => ({ fenBefore: explore.fens[k], uci, fenAfter: explore.fens[k + 1] })) : [],
  );
  const lastVerdict = verdicts.length ? verdicts[verdicts.length - 1] : null;
  const book = useBook();
  // Every position of the game in order, for the opening name.
  const gameFens = useMemo(
    () => (game ? [game.moves[0]?.fen_before ?? game.metadata.starting_fen ?? new Chess().fen(), ...game.moves.map((m, k) => game.moves[k + 1]?.fen_before ?? fenAfter(m))] : []),
    [game?.game_id, game?.moves.length],
  );

  usePageGuide("analysis", Boolean(row && game));

  if (row === undefined) return <div class="skeleton" style={{ height: "60vh" }} />;
  if (!row || !game) {
    return (
      <div class="empty">
        <h3>{t("Noch keine Partie ausgewählt")}</h3>
        <p>{t("Wähle eine Partie aus deiner Liste, um sie Zug für Zug durchzugehen.")}</p>
        <button class="btn primary" onClick={() => navigate({ view: "games" })}>
          
          {t("Partien öffnen")}
        </button>
      </div>
    );
  }

  const i = clamp(idx);
  const move = i > 0 ? game.moves[i - 1] : null;
  const gameFen = gameFenNow!;
  const fen = exploreFen ?? gameFen;

  const arrows: Arrow[] = [];
  // Live engine: arrows for its two best moves in the shown position, the second fainter.
  const liveLines = explore ? live.lines : liveGame.lines;
  const engineArrows = engine.live && showArrows && !(explore && explore.pending.length);
  if (engineArrows) {
    liveLines.slice(0, 2).forEach((l, k) => {
      const a = sq(l.pv[0]);
      if (a) arrows.push({ ...a, kind: k === 0 ? "hint" : "engine2" });
    });
  }
  if (engine.threat && threat.lines[0]?.pv[0]) {
    const a = sq(threat.lines[0].pv[0]);
    if (a) arrows.push({ ...a, kind: "threat" });
  }
  if (!engineArrows && showArrows && !explore && move && move.best_move && move.best_move !== move.uci && move.classification && move.classification !== "Book" && !TOP_CLASSES.has(move.classification)) {
    const b = sq(move.best_move);
    if (b) arrows.push({ ...b, kind: "best" });
  }
  if (!engineArrows && showArrows && explore && !explore.pending.length && live.lines[0]?.pv[0]) {
    const b = sq(live.lines[0].pv[0]);
    if (b) arrows.push({ ...b, kind: "hint" });
  }

  // Lines for the shown position: stored with the next game move, or live in a side line.
  const nextMove = game.moves[i];
  const storedLines = !explore && nextMove?.multi_pvs?.length ? nextMove.multi_pvs : [];
  const gameLines = engine.live && liveGame.lines.length ? liveGame.lines : storedLines;
  bestPv.current = (explore ? live.lines[0]?.pv : gameLines[0]?.pv) ?? [];
  const depthOf = (lines: PvLine[]) => Math.max(0, ...lines.map((l) => Number(l.depth) || 0));
  const threatLine = threat.lines[0];
  const engineHead = (lines: PvLine[], busy: boolean) =>
    narrow ? (
      // The switches live in the three-dot menu on a phone; only the depth stays.
      engine.live || lines.length ? (
        <div class="engine-switches slim">
          <span class="faint small engine-depth">
            {engine.live ? `${ENGINE_NAME} live · ` : ""}
            {engine.live && busy ? t("rechnet …") : lines.length && depthOf(lines) ? t("Tiefe {depthOf}", { depthOf: depthOf(lines) }) : ""}
          </span>
        </div>
      ) : null
    ) : (
    <div class="engine-switches">
      <label class="switch-pill" title={t("{ENGINE_NAME} rechnet live mit, drei beste Züge als Pfeile (L)", { ENGINE_NAME })}>
        <input type="checkbox" checked={engine.live} onChange={() => setEngine({ ...engine, live: !engine.live })} />
        <span>{t("{ENGINE_NAME} live", { ENGINE_NAME })}</span>
      </label>
      <label class="switch-pill" title={t("Zeigt, was der Gegner droht, wenn du jetzt nichts tust (X)")}>
        <input type="checkbox" checked={engine.threat} onChange={() => setEngine({ ...engine, threat: !engine.threat })} />
        <span>{t("Drohung")}</span>
      </label>
      <span class="faint small engine-depth">
        {engine.live && busy ? t("rechnet …") : lines.length && depthOf(lines) ? t("Tiefe {depthOf}", { depthOf: depthOf(lines) }) : ""}
      </span>
    </div>
    );
  const threatInfo =
    engine.threat && (exploreFen ?? gameFen) ? (
      <div class="threat-line small">
        {threatFen(exploreFen ?? gameFen) === null ? (
          <span class="faint">{t("Drohung: im Schach nicht verfügbar")}</span>
        ) : threatLine ? (
          <>
            <span class="threat-tag">{t("Drohung")}</span>
            <strong>{threatLine.pv_san?.split(" ").slice(0, 4).join(" ")}</strong>
            <span class="faint"> {formatEval(lineScoreWhite(threatFen(exploreFen ?? gameFen)!, threatLine).cp, lineScoreWhite(threatFen(exploreFen ?? gameFen)!, threatLine).mate)}</span>
          </>
        ) : (
          <span class="faint">{t("Drohung wird berechnet …")}</span>
        )}
      </div>
    ) : null;

  let wc = winChanceAt(game.moves, i);
  let evalLabel = move
    ? move.classification
      ? formatEval(move.eval_after_cp, move.eval_after_mate)
      : ""
    : game.moves[0]
      ? formatEval(game.moves[0].eval_before_cp, game.moves[0].eval_before_mate)
      : "";
  if (explore && exploreFen) {
    const best = live.lines[0];
    if (best) {
      const s = lineScoreWhite(exploreFen, best);
      wc = getWinProbability(s.cp, s.mate);
      evalLabel = formatEval(s.cp, s.mate);
    } else {
      evalLabel = "…";
    }
  }

  const status = game.summary.analysis_status ?? (game.moves.some((m) => m.classification) ? "paused" : "not_started");
  const analyzing = Boolean(isLive);
  const progress = analyzing && queue ? Math.round((queue.done / Math.max(1, queue.total)) * 100) : 0;
  const top: Side = flipped ? "white" : "black";
  const bottom: Side = flipped ? "black" : "white";
  const nameOf = (c: Side) => (c === "white" ? game.metadata.white : game.metadata.black);
  const eloOf = (c: Side) => (c === "white" ? game.metadata.white_elo : game.metadata.black_elo);
  const acc = (c: Side) => game.summary[c]?.accuracy;

  // Tap-to-move works everywhere: a move that differs from the game starts a side line.
  const board = (() => {
    try {
      return new Chess(fen);
    } catch {
      return null;
    }
  })();
  const legalTargets = (from: string) => (board ? board.moves({ square: from as Square, verbose: true }).map((m) => m.to) : []);
  const tryMove = (from: string, to: string, chosen?: Promotion) => {
    if (!board) return false;
    const promo = board.get(from as Square)?.type === "p" && (to[1] === "8" || to[1] === "1") ? (chosen ?? "q") : undefined;
    let san: string;
    try {
      san = board.move({ from, to, promotion: promo }).san;
    } catch {
      return false;
    }
    const uci = from + to + (promo ?? "");
    if (!explore && nextMove && nextMove.uci.slice(0, 4) === uci.slice(0, 4)) {
      setIdx(i + 1);
      return true;
    }
    const base = explore ?? startLine(i, gameFen);
    setExplore({ ...base, fens: [...base.fens, board.fen()], sans: [...base.sans, san], ucis: [...base.ucis, uci], lastUci: uci, pending: [] });
    return true;
  };
  // Plays the first move of an engine line; forward steps play the rest.
  const playLine = (pv: string[]) => {
    const base: Explore = explore ?? startLine(i, gameFen);
    const next = extendLine(base, pv[0], pv.slice(1, 12));
    if (next !== base) setExplore(next);
  };

  // Space plays the engine's move; when that is the game move, the game simply goes on.
  playBest.current = () => {
    const uci = bestPv.current[0];
    if (!uci) return;
    if (!explore && nextMove && nextMove.uci.slice(0, 4) === uci.slice(0, 4)) setIdx(i + 1);
    else playLine([uci]);
  };
  const lastMove = explore ? sq(explore.lastUci) : move ? sq(move.uci) : null;
  // The current side line shows in the move list while it is being played.
  const shownSideLines = explore ? mergeLine(sideLines, explore) : sideLines;
  // Concrete reasons: the opponent's refutation and the better move for an error,
  // the fork, saved piece or stopped threat for a good move.
  const byOpponent = Boolean(move && userColor && (move.fen_before.split(" ")[1] === "b") !== (userColor === "black"));
  const detail = move && !explore && move.classification && move.classification !== "Book" ? explainStored(move, nextMove, game.moves[i - 2], byOpponent) : null;
  const reasons = detail?.lines ?? [];
  // The pattern behind a serious error ("Gabel zugelassen"), the same one the
  // statistics count under "Häufigste Fehler"; plain positional errors get none.
  // Cheap (one error, a few board copies), so no memo after the early returns above.
  const motifKey = move && SERIOUS_ERROR_CLASSES.has(move.classification) ? classifyErrorMotif(move, game.moves[i], "middlegame") : null;
  const motif = motifKey === "positional" || motifKey === "endgame" ? null : motifKey;
  // The positions up to the shown one, side line included, for the opening name.
  const shownFens = explore ? [...gameFens.slice(0, explore.base + 1), ...explore.fens.slice(1)] : gameFens.slice(0, i + 1);
  // The idea behind the explanation on the board: the threat the move stopped,
  // the fork it sets up, the opponent's refutation.
  const circles: { at: string; kind: Arrow["kind"] }[] = [];
  if (detail && showArrows && !engineArrows) {
    for (const a of detail.arrows) {
      if (!arrows.some((x) => x.from === a.from && x.to === a.to)) arrows.push({ from: a.from, to: a.to, kind: a.by === "opp" ? "threat" : "hint" });
    }
    for (const at of detail.squares) circles.push({ at, kind: "user" });
  }

  const reportDetails = (
                <>
                  <ClassTable game={game} idx={explore ? -1 : i} onJump={jumpTo} />
                  {highlights.length > 0 && (
                    <>
                      <h4>{t("Glanzzüge dieser Partie")}</h4>
                      <div class="glanz-moves">
                        {highlights.map((h) => (
                          <button
                            key={h.stop}
                            class={`glanz-move${!explore && h.stop === i ? " on" : ""}`}
                            style={{ "--tone": CLASS_COLOR[h.classification] }}
                            onClick={() => jumpTo(h.stop)}
                            title={t("{classLabel}: zum Zug springen", { classLabel: classLabel(h.classification) })}
                          >
                            <img src={badgeFor(h.classification) ?? ""} alt={classLabel(h.classification)} />
                            <span class={`side-dot ${h.side}`} />
                            {h.label}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                  <DepthNote game={game} queued={Boolean(queued)} onDeeper={(p) => enqueue([row.id], { front: true, restart: true, settings: DEPTH_PRESETS[p].settings })} />
                </>
  );

  // Phone: the shown move with its reason under the board; a tap opens the sheet with everything.
  const phoneBanner = explore ? (
    <div class="an-banner">
      <span class="pill accent">{t("Eigene Variante")}</span>
      <span class="an-banner-text">{explore.sans.slice(-3).join(" ")}</span>
      <button class="btn small" onClick={leaveLine}>
        {t("Zurück")}
      </button>
    </div>
  ) : move && move.classification ? (
    <button class="an-banner" style={{ "--tone": CLASS_COLOR[move.classification] ?? "var(--text-3)" }} onClick={() => openSheet("move")}>
      {badgeFor(move.classification) && <img src={badgeFor(move.classification)!} alt="" width={26} height={26} />}
      <span class="an-banner-text">
        <strong>{moveVerdict(move)}</strong>
        <span class="an-banner-why">{reasons.join(" ") || move.opening_name || tStored(move.explanation)}</span>
      </span>
      <IconChevron />
    </button>
  ) : review ? (
    <button class="an-banner" onClick={() => openSheet("sum")}>
      <GradeBadge grade={review.grade} size="tiny" />
      <span class="an-banner-text">
        <strong>{review.headline}</strong>
        <span class="an-banner-why">{t("Bericht ansehen")}</span>
      </span>
      <IconChevron />
    </button>
  ) : null;

  const statusCard = (
    <>
          {status !== "completed" || analyzing ? (
            <div class="card">
              {analyzing ? (
                <>
                  <div class="row" style={{ justifyContent: "space-between", marginBottom: "8px" }}>
                    <strong>{t("Analyse läuft … {progress} %", { progress })}</strong>
                    <button class="btn small" onClick={cancelCurrent}>
                      <IconStop />  {t("Abbrechen")}
                    </button>
                  </div>
                  <div class="progress">
                    <div style={{ width: `${progress}%` }} />
                  </div>
                  {queue && <LiveDepth queue={queue} />}
                  <p class="muted small" style={{ marginBottom: 0 }}>
                    <EngineWait>{t("{ENGINE_NAME} rechnet direkt auf diesem Gerät. Du kannst währenddessen durch die Partie blättern.", { ENGINE_NAME })}</EngineWait>
                  </p>
                </>
              ) : (
                <>
                  <p style={{ marginTop: 0 }}>
                    {status === "paused" ? t("Die Analyse wurde unterbrochen.") : t("Diese Partie ist noch nicht analysiert.")}
                  </p>
                  <button class="btn primary" disabled={queued} onClick={() => enqueue([row.id], { front: true })}>
                    <IconPlay /> {queued ? t("In der Warteschlange") : status === "paused" ? t("Analyse fortsetzen") : t("Partie analysieren")}
                  </button>
                </>
              )}
            </div>
          ) : null}
    </>
  );

  const moveCard = (
          <div class={`card${narrow ? " an-card" : ""}`}>
            {explore ? (
              <>
                <div class="explore-bar">
                  <span class="pill accent">{t("Eigene Variante")}</span>
                  <span class="spacer" />
                  <button class="btn small" onClick={leaveLine}>
                    
                    {t("Zurück zur Partie")}
                  </button>
                </div>
                <LineMoves startFen={explore.fens[0]} sans={explore.sans} verdicts={verdicts} />
                {explore.sans.length > 0 && <VerdictCard san={explore.sans[explore.sans.length - 1]} verdict={lastVerdict} />}
                {live.busy && !live.lines.length ? (
                  <p class="muted small" style={{ marginBottom: 0 }}>
                    <EngineWait>{t("{ENGINE_NAME} rechnet …", { ENGINE_NAME })}</EngineWait>
                  </p>
                ) : (
                  <EngineLines
                    fen={exploreFen!}
                    lines={live.lines}
                    max={engine.live ? 3 : 2}
                    head={<>{engineHead(live.lines, live.busy)}{threatInfo}</>}
                    onPlay={explore.pending.length ? undefined : playLine}
                  />
                )}
              </>
            ) : move ? (
              <div class="move-explain">
                <div class="an-verdict" style={{ "--tone": CLASS_COLOR[move.classification] ?? "var(--text-3)" }}>
                  <div class="an-verdict-head">
                    {badgeFor(move.classification) && <img src={badgeFor(move.classification)!} alt="" width={26} height={26} />}
                    <strong>{moveVerdict(move)}</strong>
                  </div>
                  <div class="an-verdict-body">
                    {move.classification === "Book" ? (
                      <BookNote move={move} next={book?.[bookKey(gameFen)]} />
                    ) : (
                      // The classifier's own line still says why a top move is special ("Einziger guter Zug!").
                      (!reasons.length || move.classification === "Great" || move.classification === "Brilliant") && (
                        <div>{tStored(move.explanation) || (analyzing ? t("Ich schaue mir den Zug gerade an …") : t("Diesen Zug habe ich noch nicht bewertet."))}</div>
                      )
                    )}
                    {reasons.length > 0 && (
                      <ul class="reasons">
                        {reasons.map((r) => (
                          <li key={r}>{r}</li>
                        ))}
                      </ul>
                    )}
                    {motif && (
                      <div class="an-motif" title={MOTIF_LABELS[motif].text}>
                        {tj("Muster: {x}", { x: <strong>{MOTIF_LABELS[motif].label}</strong> })}
                      </div>
                    )}
                    {move.classification && move.classification !== "Book" && <MoveFacts move={move} />}
                    {move.best_move && move.best_move !== move.uci && move.multi_pvs[0]?.pv_san && move.classification !== "Book" && !TOP_CLASSES.has(move.classification) && !detail?.betterMove && (
                      <div class="small" style={{ marginTop: "4px" }}>
                        
                        {tj("Besser war: {x}", { x: <strong>{move.multi_pvs[0].pv_san.split(" ").slice(0, 6).join(" ").replace(/\s+\d+\.$/, "")}</strong> })}
                      </div>
                    )}
                    {move.best_move && move.best_move !== move.uci && ERROR_CLASSES.has(move.classification) && (
                      <button class="btn small an-better" onClick={() => showBetter(i - 1)}>
                        <IconPlay /> {t("Besseren Zug auf dem Brett zeigen")}
                      </button>
                    )}
                  </div>
                </div>
                <EngineLines fen={gameFen} lines={gameLines} max={engine.live ? 3 : 2} head={<>{engineHead(gameLines, liveGame.busy)}{threatInfo}</>} onPlay={playLine} />
              </div>
            ) : (
              <div>
                <div class="an-intro">
                  {/* With the report open below, its grade, headline and story button stand there; here only the hint. */}
                  {review && tab === "report" ? null : review && narrow ? (
                    <button class="an-intro-lite" onClick={() => setTab("report")}>
                      <GradeBadge grade={review.grade} size="tiny" />
                      <span class="an-intro-text">
                        <strong>{review.headline}</strong>
                        <span class="faint">{t("Bericht ansehen")}</span>
                      </span>
                      <IconChevron />
                    </button>
                  ) : review ? (
                    <>
                      <div class="an-intro-top">
                        <GradeBadge grade={review.grade} size="small" />
                        <div class="an-intro-text">
                          <span class="eyebrow">{t("Lucena · deine Partie")}</span>
                          <strong>{review.headline}</strong>
                        </div>
                      </div>
                      <div class="an-intro-actions">
                        <button class="btn primary small" onClick={() => openStage({ kind: "report", subject: row.id })}>
                          <IconPlay />  {t("Lucena erklärt die Partie")}
                        </button>
                        <button class="btn small" onClick={() => setTab("report")}>
                          
                          {t("Bericht lesen")}
                        </button>
                      </div>
                    </>
                  ) : (
                    <div class="an-intro-text">
                      <span class="eyebrow">{t("Lucena · deine Partie")}</span>
                      <strong>{status === "completed" ? t("Geh die Partie Zug für Zug durch.") : t("Sobald die Partie analysiert ist, sage ich dir zu jedem Zug, wie gut er war.")}</strong>
                    </div>
                  )}
                  <p class="an-intro-hint">{t("Pfeiltasten oder Wischen übers Brett blättern. Zieh selbst eine Figur, um eine eigene Variante auszuprobieren.")}</p>
                </div>
                <EngineLines fen={gameFen} lines={gameLines} max={engine.live ? 3 : 2} head={<>{engineHead(gameLines, liveGame.busy)}{threatInfo}</>} onPlay={playLine} />
              </div>
            )}
          </div>
  );

  const playerLine = (c: Side, r: number) => (
    <div class={`player-line ${r === 1 ? "pl-top" : "pl-bot"}`} style={{ gridRow: r }}>
      <span class="who">
        <span class={`side-dot ${c}`} />
        <span>
          {nameOf(c)}
          {eloOf(c) ? <span class="faint"> {eloOf(c)}</span> : null}
        </span>
      </span>
      <span class="player-meta">
        {acc(c) !== undefined && <span class={`pill ${accClass(acc(c))}`}>{acc(c)!.toFixed(1).replace(".", dec())} %</span>}
        {clockAt(game.moves, explore ? explore.base : i, c) !== null && (
          <span class={`clock${(explore ? explore.base : i) % 2 === (c === "white" ? 0 : 1) && !explore ? " running" : ""}`}>
            {formatClock(clockAt(game.moves, explore ? explore.base : i, c))}
          </span>
        )}
      </span>
    </div>
  );


  // The depth choice lives in the game's three-dot menu: every other preset re-runs this game from scratch.
  const analysedDepth = Number(game.summary.analysis_depth) || DEPTH_PRESETS.normal.settings.depth;
  const depthItems: MenuItem[] = PRESET_ORDER.map((p, k): MenuItem => ({
    label: t("Neu analysieren: {name} (Tiefe {depth})", { name: DEPTH_PRESETS[p].name, depth: DEPTH_PRESETS[p].settings.depth }),
    icon: <IconBolt />,
    divider: k === 0,
    disabled: Boolean(queued) || DEPTH_PRESETS[p].settings.depth === analysedDepth,
    onSelect: () => void enqueue([row.id], { front: true, restart: true, settings: DEPTH_PRESETS[p].settings }),
  }));

  const removeGame = () => {
    if (confirm(t("Partie {white} – {black} löschen?", { white: game.metadata.white, black: game.metadata.black }))) void deleteGame(row.id).then(() => navigate({ view: "games" }, true));
  };
  const gameItems: MenuItem[] = [
    { label: t("Seite erklären"), icon: <IconSpark />, onSelect: () => openStage({ kind: "page", subject: "analysis" }) },
    ...depthItems,
    { label: t("Partie löschen"), icon: <IconTrash />, danger: true, divider: true, onSelect: removeGame },
  ];
  // The player's own result, or both names for a game between others (the board names both players).
  const outcome = outcomeFor(game.metadata.result, userColor);
  const opponent = nameOf(userColor === "black" ? "white" : "black");
  const title =
    outcome === "win"
      ? t("Sieg gegen {opponent}", { opponent })
      : outcome === "loss"
        ? t("Niederlage gegen {opponent}", { opponent })
        : outcome === "draw"
          ? t("Remis gegen {opponent}", { opponent })
          : `${game.metadata.white} – ${game.metadata.black}`;
  const facts = [resultText(game.metadata.result), row.speed_category ? (SPEED_DE[row.speed_category] ?? row.speed_category) : null, formatDate(game.metadata.date), shortOpening(game.metadata.opening)].filter(Boolean).join(" · ");

  return (
    <div class={`an-page${narrow ? " phone" : ""}${narrow && tab === "report" ? " sheet" : ""}`}>
      {narrow ? (
        <header class="an-bar">
          <button class="btn icon ghost" onClick={() => navigate({ view: "games" })} aria-label={t("Zurück zur Liste")}>
            <IconBack />
          </button>
          <div class="an-bar-title">
            <strong>{title}</strong>
            <span class="an-bar-sub">{facts}</span>
          </div>
          <MoreMenu
            label={t("Mehr zur Partie")}
            items={[
              { label: t("Brett drehen"), icon: <IconFlip />, onSelect: () => setFlipped((f) => !f) },
              { label: t("Pfeile zeigen"), icon: <IconArrow />, checked: showArrows, onSelect: () => setShowArrows((v) => !v) },
              { label: t("{ENGINE_NAME} live", { ENGINE_NAME }), icon: <IconBolt />, checked: engine.live, onSelect: () => setEngine({ ...engine, live: !engine.live }) },
              { label: t("Drohung zeigen"), icon: <IconInfo />, checked: engine.threat, onSelect: () => setEngine({ ...engine, threat: !engine.threat }) },
              errorPlies.length > 0 && !explore && { label: t("Voriger Fehler"), icon: <IconPrev />, divider: true, disabled: !errorPlies.some((p) => p + 1 < idx), onSelect: () => jumpError(-1) },
              errorPlies.length > 0 && !explore && { label: t("Nächster Fehler"), icon: <IconNext />, disabled: !errorPlies.some((p) => p + 1 > idx), onSelect: () => jumpError(1) },
              { label: t("Zum Anfang"), icon: <IconFirst />, divider: true, onSelect: () => goTo(0) },
              { label: t("Zum Ende"), icon: <IconLast />, onSelect: () => goTo(n) },
              { label: t("Im Analysebrett"), icon: <IconFreeBoard />, divider: true, onSelect: () => navigate({ view: "board", fen }) },
              canClip && { label: t("TikTok-Clip erstellen"), icon: <IconPlay />, onSelect: () => setClipOpen(true) },
              ...gameItems,
            ]}
          />
        </header>
      ) : (
      <header class="an-head">
        <button class="btn icon ghost" onClick={() => navigate({ view: "games" })} aria-label={t("Zurück zur Liste")}>
          <IconBack />
        </button>
        <div class="an-head-title">
          <h1>{title}</h1>
          <p class="an-head-sub">{facts}</p>
        </div>
        <span class="spacer" />
        <div class="an-head-actions">
          {canClip && (
            <button class="btn small" onClick={() => setClipOpen(true)} title={t("Den besten Moment dieser Partie als kurzes Video für TikTok, Reels oder Shorts")}>
              <IconPlay /> <span class="wide-label">{t("TikTok-Clip")}</span>
            </button>
          )}
          <button class="btn small" onClick={() => navigate({ view: "board", fen })} title={t("Diese Stellung frei weiteranalysieren")}>
            <IconFreeBoard /> <span class="wide-label">{t("Im Analysebrett")}</span>
          </button>
          <MoreMenu
            label={t("Mehr zur Partie")}
            items={gameItems}
          />
        </div>
      </header>
      )}
      <div class="analysis">
        <div class="board-area" ref={boardRef}>
          {playerLine(top, 1)}
          <EvalBar wc={wc} flipped={flipped} label={evalLabel} hold={Boolean(explore && exploreFen && !live.lines[0])} />
          <div class="board-fx-wrap" style={{ gridRow: 2, gridColumn: 2 }}>
            <Board
              fen={fen}
              flipped={flipped}
              lastMove={lastMove}
              arrows={arrows}
              circles={circles}
              badge={explore ? (lastVerdict?.classification || undefined) : move?.classification}
              onMove={tryMove}
              legalTargets={legalTargets}
              annotate
              onSwipe={(dir) => step(dir === "left" ? 1 : -1)}
            />
            {/* Stepping onto a brilliant move replays its celebration, in a finished analysis as in exploration. */}
            {lastMove && (explore ? lastVerdict?.classification : move?.classification) === "Brilliant" && (
              <BrilliantFx key={`${i}:${explore?.lastUci ?? ""}`} square={lastMove.to} flipped={flipped} />
            )}
          </div>
          {playerLine(bottom, 3)}
          {narrow && tab !== "report" ? (
            <div class="pc-info">
              {phoneBanner}
              <EvalGraph moves={game.moves} idx={explore ? explore.base : i} userColor={userColor} readonly />
              <MoveStrip moves={game.moves} idx={explore ? explore.base : i} onPick={goTo} />
            </div>
          ) : null}
          {narrow ? (
            <div class="pc-controls" style={{ gridRow: 4 }}>
              <button class="btn pc-step" aria-label={t("Zug zurück")} disabled={!canStep(-1)} {...holdBack}>
                <IconPrev />
              </button>
              <button
                class={`btn pc-lupe${tab === "report" ? " on" : ""}`}
                aria-label={t("Bericht und Zug erklärt")}
                aria-pressed={tab === "report"}
                onClick={() => (tab === "report" ? setTab("moves") : openSheet(review ? "sum" : "move"))}
              >
                <IconSearch />
                <span>{t("Analyse")}</span>
              </button>
              <button class="btn pc-step" aria-label={t("Zug vor")} disabled={!canStep(1)} {...holdNext}>
                <IconNext />
              </button>
            </div>
          ) : (
          <div class="controls" style={{ gridRow: 4 }}>
            <button class="btn" onClick={() => goTo(0)} disabled={!explore && i === 0} aria-label={t("Zum Anfang")} title={t("Zum Anfang")}>
              <IconFirst />
            </button>
            <button class="btn" aria-label={t("Zug zurück")} disabled={!canStep(-1)} {...holdBack}>
              <IconPrev />
            </button>
            <button class="btn" aria-label={t("Zug vor")} disabled={!canStep(1)} {...holdNext}>
              <IconNext />
            </button>
            <button class="btn" onClick={() => goTo(n)} disabled={!explore && i === n} aria-label={t("Zum Ende")} title={t("Zum Ende")}>
              <IconLast />
            </button>
            <button class="btn" onClick={() => setFlipped((f) => !f)} aria-label={t("Brett drehen")} title={t("Brett drehen (F)")}>
              <IconFlip />
            </button>
            <button class={`btn${showArrows ? " on" : ""}`} onClick={() => setShowArrows((v) => !v)} aria-pressed={showArrows} aria-label={t("Pfeile zeigen")} title={t("Pfeile zeigen (A)")}>
              <IconArrow />
            </button>
            {errorPlies.length > 0 && !explore && (
              <div class="error-nav" role="group" aria-label={t("Eigene Fehler")}>
                <button class="btn" onClick={() => jumpError(-1)} disabled={!errorPlies.some((p) => p + 1 < idx)} aria-label={t("Voriger eigener Fehler")} title={t("Voriger eigener Fehler (P)")}>
                  <IconPrev />
                </button>
                <span class="error-count tnum">
                  {errorPos >= 0 ? t("Fehler {0}/{length}", { 0: errorPos + 1, length: errorPlies.length }) : t("{length} Fehler", { length: errorPlies.length })}
                </span>
                <button class="btn" onClick={() => jumpError(1)} disabled={!errorPlies.some((p) => p + 1 > idx)} aria-label={t("Nächster eigener Fehler")} title={t("Nächster eigener Fehler (N)")}>
                  <IconNext />
                </button>
              </div>
            )}
          </div>
          )}
          <div class="strip-row" style={{ gridRow: 5 }}>
            <MoveStrip moves={game.moves} idx={explore ? explore.base : i} onPick={goTo} />
          </div>
        </div>

        <div class="side-panel">
          {narrow ? (
            <>
              {statusCard}
              {tab === "report" ? (
                <PhoneReport
                  gameId={row.id}
                  review={review}
                  moves={game.moves}
                  isWhite={userColor !== "black"}
                  names={{ me: nameOf(userColor ?? "white"), opp: nameOf(userColor === "black" ? "white" : "black") }}
                  speed={row.speed_category}
                  standing={standing}
                  // In a side line the report points at the game move it replaces, so the better move keeps its moment.
                  idx={explore ? explore.base + 1 : i}
                  onJump={jumpTo}
                  onPeek={goTo}
                  onBetter={showBetter}
                  details={reportDetails}
                  part={sheetPart}
                  onPart={setSheetPart}
                  onClose={() => setTab("moves")}
                  moveView={
                    <>
                      <OpeningLine fens={shownFens} book={book} />
                      {moveCard}
                    </>
                  }
                  listView={
                    <>
                      <EvalGraph moves={game.moves} idx={explore ? explore.base : i} userColor={userColor} readonly />
                      <MoveList
                        moves={game.moves}
                        idx={explore ? -1 : i}
                        onPick={goTo}
                        variations={{ lines: shownSideLines, active: activeIn(shownSideLines, explore), onPick: pickSideLine, onDrop: dropSideLine }}
                      />
                    </>
                  }
                />
              ) : null}
            </>
          ) : (
            <>
              <OpeningLine fens={shownFens} book={book} />
              {statusCard}
              {moveCard}
          {review && (
            <div class="segmented full">
              <button class={tab === "moves" ? "active" : ""} onClick={() => setTab("moves")}>
                
                {t("Züge")}
              </button>
              <button class={tab === "report" ? "active" : ""} onClick={() => setTab("report")}>
                
                {t("Bericht · Note {n}", { n: review.grade.split(" ")[0] })}
              </button>
            </div>
          )}

          {tab === "moves" || !review ? (
            <>
              <EvalGraph moves={game.moves} idx={explore ? explore.base : i} userColor={userColor} />
              <MoveList
                moves={game.moves}
                idx={explore ? -1 : i}
                onPick={goTo}
                variations={{ lines: shownSideLines, active: activeIn(shownSideLines, explore), onPick: pickSideLine, onDrop: dropSideLine }}
              />
            </>
          ) : (
            <ReportPanel
              gameId={row.id}
              review={review}
              moves={game.moves}
              isWhite={userColor !== "black"}
              names={{ me: nameOf(userColor ?? "white"), opp: nameOf(userColor === "black" ? "white" : "black") }}
              speed={row.speed_category}
              standing={standing}
              idx={explore ? explore.base + 1 : i}
              onJump={jumpTo}
              onBetter={showBetter}
              details={reportDetails}
            />
          )}
            </>
          )}
        </div>
      </div>
      {clipOpen && row && <ClipLauncher game={row} side={userColor === "white" || userColor === "black" ? userColor : null} onClose={() => setClipOpen(false)} />}
    </div>
  );
}
