// Opening explorer over the player's own games: a board, the moves played in
// the position with how they turned out, and the games that went through it.
// Like an online opening explorer, but every number is from the player's games.
import { Chess } from "chess.js";
import { useMemo } from "preact/hooks";

import { type BookData, openingOf } from "../../domain/book";
import { fenAfter, movesText, type OpeningNode, openingParts, type TreeGame } from "../../domain/profile";
import { MIN_LINE_GAMES } from "../../domain/profile/evidence";
import { type Arrow, Board } from "../Board";
import { StackBar } from "../charts";
import { IconFirst, IconNext, IconPrev } from "../icons";
import { formatDate } from "../labels";
import { navigate } from "../router";
import { useBook } from "../useBook";
import { t } from "../../i18n";

const pctText = (v: number | null) => (v === null ? "–" : `${Math.round(v)} %`);

function scoreClass(v: number | null): string {
  if (v === null) return "";
  return v >= 55 ? "good" : v < 45 ? "bad" : "";
}

/** Walks the tree along `path`; stops where the path leaves it. */
export function walk(root: OpeningNode, path: string[]): OpeningNode[] {
  const out = [root];
  for (const san of path) {
    const next = out[out.length - 1].children.find((c) => c.san === san);
    if (!next) break;
    out.push(next);
  }
  return out;
}

function moveSquares(fen: string, san: string): { from: string; to: string } | null {
  try {
    const m = new Chess(fen).move(san);
    return { from: m.from, to: m.to };
  } catch {
    return null;
  }
}

/** Name of the deepest book position along the path, e.g. "Italienische Partie · Giuoco Piano". */
function openingAt(data: BookData | null, path: string[]): { eco: string; main: string; variation: string } | null {
  const board = new Chess();
  const fens = [board.fen()];
  for (const san of path) {
    try {
      board.move(san);
    } catch {
      break;
    }
    fens.push(board.fen());
  }
  const found = openingOf(data, fens);
  return found ? { eco: found.eco, ...openingParts(found.name) } : null;
}

function GameRow({ g }: { g: TreeGame }) {
  return (
    <button class="op-game" onClick={() => navigate({ view: "analysis", gameId: g.id })}>
      <span class={`op-result ${g.score === 1 ? "win" : g.score === 0 ? "loss" : g.score === 0.5 ? "draw" : ""}`}>
        {g.score === 1 ? t("S") : g.score === 0 ? t("N") : g.score === 0.5 ? t("R") : "–"}
      </span>
      <span class="op-opp">
        {g.opponent || t("Gegner")}
        {g.opp_rating > 0 && <span class="faint"> {g.opp_rating}</span>}
      </span>
      <span class="faint small">{formatDate(g.date)}</span>
      <span />
    </button>
  );
}

export function Explorer({
  root,
  color,
  path,
  onPath,
}: {
  root: OpeningNode;
  color: "white" | "black";
  path: string[];
  onPath: (path: string[]) => void;
}) {
  const data = useBook();
  const nodes = walk(root, path);
  const here = nodes[nodes.length - 1];
  const at = nodes.slice(1).map((n) => n.san);
  const fen = useMemo(() => fenAfter(at), [at.join(" ")]);
  const name = useMemo(() => openingAt(data, at), [data, at.join(" ")]);
  const userToMove = (at.length % 2 === 0) === (color === "white");
  const kids = here.children;
  const total = kids.reduce((n, c) => n + c.games, 0);

  const arrows: Arrow[] = [];
  kids.slice(0, 3).forEach((c, i) => {
    const sq = moveSquares(fen, c.san);
    if (sq) arrows.push({ ...sq, kind: c.leak ? "wrong" : i === 0 ? "hint" : "engine2" });
  });
  const leak = kids.find((c) => c.leak && c.better);
  if (leak?.better) {
    const sq = moveSquares(fen, leak.better);
    if (sq) arrows.push({ ...sq, kind: "best" });
  }

  const go = (san: string) => onPath([...at, san]);
  const onMove = (from: string, to: string) => {
    const hit = kids.find((c) => c.uci.slice(0, 4) === from + to);
    if (hit) go(hit.san);
    return Boolean(hit);
  };
  const legalTargets = (from: string) => {
    try {
      return new Chess(fen).moves({ square: from as never, verbose: true }).map((m) => m.to);
    } catch {
      return [];
    }
  };

  return (
    <div class="explorer">
      <div class="explorer-board">
        <Board
          fen={fen}
          flipped={color === "black"}
          lastMove={here.uci ? { from: here.uci.slice(0, 2), to: here.uci.slice(2, 4) } : null}
          arrows={arrows}
          onMove={onMove}
          legalTargets={legalTargets}
        />
        <div class="explorer-nav">
          <button class="btn small ghost" onClick={() => onPath([])} disabled={!at.length} aria-label={t("Zum Anfang")}>
            <IconFirst />
          </button>
          <button class="btn small ghost" onClick={() => onPath(at.slice(0, -1))} disabled={!at.length} aria-label={t("Einen Zug zurück")}>
            <IconPrev />
          </button>
          <button class="btn small ghost" onClick={() => kids[0] && go(kids[0].san)} disabled={!kids.length} aria-label={t("Häufigster Zug")}>
            <IconNext />
          </button>
          <span class="spacer" />
          <button class="btn small" onClick={() => navigate({ view: "board", fen })}>
            
            {t("Am Brett untersuchen")}
          </button>
        </div>
      </div>

      <div class="explorer-side">
        <div class="explorer-crumbs" aria-label={t("Zugfolge")}>
          <button class={`crumb${at.length ? "" : " on"}`} onClick={() => onPath([])}>
            
            {t("Start")}
          </button>
          {at.map((san, i) => (
            <button key={i} class={`crumb${i === at.length - 1 ? " on" : ""}`} onClick={() => onPath(at.slice(0, i + 1))}>
              {movesText([san], i)}
            </button>
          ))}
        </div>

        <div class="explorer-head">
          <div>
            <div class="explorer-name">
              {name ? name.main : at.length ? t("Eigene Wege") : t("Ausgangsstellung")}
              {name?.eco && <span class="op-eco">{name.eco}</span>}
            </div>
            <div class="small faint">
              {name?.variation || (at.length ? t("Abseits der bekannten Theorie") : t("Alle deine Partien mit dieser Farbe"))}
            </div>
          </div>
          <div class="explorer-score">
            <strong class={`tnum ${scoreClass(here.score_pct)}`}>{pctText(here.score_pct)}</strong>
            <span class="small faint">{here.games === 1 ? t("1 Partie") : t("{games} Partien", { games: here.games })}</span>
          </div>
        </div>
        <StackBar
          height={8}
          legend={false}
          segments={[
            { label: t("Siege"), value: here.wins, color: "var(--win)" },
            { label: t("Remis"), value: here.draws, color: "var(--draw)" },
            { label: t("Niederlagen"), value: here.losses, color: "var(--loss)" },
          ]}
        />

        <div class="explorer-label">{userToMove ? t("Was du hier spielst") : t("Was deine Gegner hier spielen")}</div>
        {kids.length ? (
          <div class="explorer-moves" role="table">
            {kids.map((c) => (
              <button key={c.san} class={`explorer-move${c.games < 2 ? " thin" : ""}${c.leak ? " leak" : ""}`} role="row" onClick={() => go(c.san)}>
                <span class="em-san">
                  {movesText([c.san], at.length)}
                  {c.book && <span class="em-book" title={t("Eröffnungstheorie")}>{t("Theorie")}</span>}
                </span>
                <span class="tnum em-games">
                  {c.games}
                  <span class="faint"> · {Math.round((c.games / (total || 1)) * 100)} %</span>
                </span>
                <span class="em-bar">
                  <StackBar
                    height={6}
                    legend={false}
                    segments={[
                      { label: t("Siege"), value: c.wins, color: "var(--win)" },
                      { label: t("Remis"), value: c.draws, color: "var(--draw)" },
                      { label: t("Niederlagen"), value: c.losses, color: "var(--loss)" },
                    ]}
                  />
                </span>
                <span class={`tnum em-score ${scoreClass(c.games >= MIN_LINE_GAMES ? c.score_pct : null)}`}>{pctText(c.score_pct)}</span>
                {c.user && c.judged > 0 && !c.book && (
                  <span class={`em-note small${c.leak ? " bad" : " faint"}`}>
                    {t("{n}{n2}{n3}", { n: c.leak ? "⚠ " : "", n2: c.errors ? t("Fehler in {errors} von {judged}", { errors: c.errors, judged: c.judged }) : t("fehlerfrei in {judged}", { judged: c.judged }), n3: c.better && c.errors * 2 >= c.judged ? t(" · besser {better}", { better: c.better }) : "" })}
                  </span>
                )}
              </button>
            ))}
          </div>
        ) : (
          <p class="small muted" style={{ margin: "6px 0 0" }}>
            {here.games > 1
              ? t("Ab hier gehen deine Partien eigene Wege.")
              : t("Diese Stellung kam nur in einer Partie vor, weiter verzweige ich nicht.")}
          </p>
        )}

        {here.recent.length > 0 && (
          <div class="explorer-games">
            <div class="explorer-label">{t("Partien mit dieser Stellung")}</div>
            <div class="op-games">
              {here.recent.map((g) => (
                <GameRow key={g.id} g={g} />
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
