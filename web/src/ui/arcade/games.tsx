// The seven arcade games. Each one gets the running round and, where it is
// dealt from the player's own games, the exercise pool.
import { Chess, type Square } from "chess.js";
import { useMemo, useState } from "preact/hooks";

import {
  type ArcadeGame,
  checksDeck,
  evalDeck,
  hangingDeck,
  isLight,
  knightMoves,
  knightTarget,
  nextSquare,
  stormDeck,
  stormSolved,
} from "../../domain/arcade";
import { type Exercise, type LichessPuzzle, puzzleExercise } from "../../domain/training";
import { t } from "../../i18n";
import { type Arrow, Board, type Promotion } from "../Board";
import { Answers, Hud, type Option, type Round, Turn, useCards } from "./round";

interface GameProps {
  pool: Exercise[];
  /** The Lichess puzzle set, for Sturm. */
  puzzles: LichessPuzzle[];
  round: Round;
}

const blackToMove = (fen: string) => fen.split(" ")[1] === "b";
const noMove = () => undefined;

function Storm({ puzzles, round }: GameProps) {
  // Only the first move counts, so a puzzle takes seconds.
  const deck = useMemo(() => stormDeck(puzzles).map(puzzleExercise), []);
  const { card: ex, picked, answer } = useCards(deck, round);
  // The last try on the board; it only counts while its verdict shows.
  const [tried, setTried] = useState<{ ok: boolean; from: string; to: string; fen: string } | null>(null);
  const mark = picked ? tried : null;
  const board = useMemo(() => new Chess(ex.fen), [ex]);
  const open = round.open && !picked;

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
    setTried({ ok, from, to, fen: b.fen() });
    answer(uci, ok, ok ? 350 : 1300);
    return true;
  };

  const sol = { from: ex.solution.slice(0, 2), to: ex.solution.slice(2, 4) };
  const arrows: Arrow[] = mark && !mark.ok ? [{ ...mark, kind: "wrong" }, { ...sol, kind: "best" }] : [];
  return (
    <div class="puzzle">
      <div>
        <Board
          fen={mark?.ok ? mark.fen : ex.fen}
          flipped={blackToMove(ex.fen)}
          arrows={arrows}
          lastMove={mark?.ok ? mark : null}
          badge={mark?.ok ? "Best" : undefined}
          onMove={tryMove}
          legalTargets={(from) => (open ? board.moves({ square: from as Square, verbose: true }).map((m) => m.to) : [])}
        />
      </div>
      <div class="side-panel">
        <Hud round={round}>
          <Turn fen={ex.fen} />
          <p class={`arc-say${mark ? (mark.ok ? " ok" : " bad") : ""}`}>
            {mark ? (mark.ok ? t("Richtig!") : t("Besser war {san}.", { san: ex.solution_san })) : t("Finde den besten Zug.")}
          </p>
        </Hud>
      </div>
    </div>
  );
}

const SIDES: Option[] = [
  { id: "white", label: t("Weiß steht besser") },
  { id: "equal", label: t("Ausgeglichen") },
  { id: "black", label: t("Schwarz steht besser") },
];

function EvalGuess({ pool, round }: GameProps) {
  const deck = useMemo(() => evalDeck(pool), []);
  const { card, picked, answer } = useCards(deck, round);
  return (
    <div class="puzzle">
      <div>
        <Board fen={card.fen} />
      </div>
      <div class="side-panel">
        <Hud round={round}>
          <Turn fen={card.fen} />
          <Answers options={SIDES} right={card.answer} picked={picked} onPick={(id) => answer(id, id === card.answer)} />
        </Hud>
      </div>
    </div>
  );
}

function Hanging({ pool, round }: GameProps) {
  const deck = useMemo(() => hangingDeck(pool), []);
  const { card, picked, answer } = useCards(deck, round);
  const black = blackToMove(card.fen);
  const pieces = useMemo(() => new Chess(card.fen), [card]);
  const tap = (sq: string) => {
    // Only a tap on a piece of the other side is an answer.
    const p = pieces.get(sq as Square);
    if (p && (p.color === "b") !== black) answer(sq, card.squares.includes(sq));
  };
  const wrong = picked && !card.squares.includes(picked) ? [{ at: picked, kind: "wrong" as const }] : [];
  return (
    <div class="puzzle">
      <div>
        <Board fen={card.fen} flipped={black} circles={picked ? [...card.squares.map((at) => ({ at, kind: "best" as const })), ...wrong] : []} edit={{ tap, move: noMove }} />
      </div>
      <div class="side-panel">
        <Hud round={round}>
          <Turn fen={card.fen} />
          <p class={`arc-say${picked ? (wrong.length ? " bad" : " ok") : ""}`}>
            {picked ? (wrong.length ? t("Die hing nicht.") : t("Richtig!")) : black ? t("Tippe eine weiße Figur, die Schwarz gewinnen kann.") : t("Tippe eine schwarze Figur, die Weiß gewinnen kann.")}
          </p>
        </Hud>
      </div>
    </div>
  );
}

const COUNTS: Option[] = [
  { id: "0", label: t("Keins") },
  { id: "1", label: t("Eins") },
  { id: "2", label: t("Zwei") },
  { id: "3", label: t("Drei oder mehr") },
];

function Checks({ pool, round }: GameProps) {
  const deck = useMemo(() => checksDeck(pool), []);
  const { card, picked, answer } = useCards(deck, round);
  const right = String(card.answer);
  return (
    <div class="puzzle">
      <div>
        <Board fen={card.fen} flipped={blackToMove(card.fen)} />
      </div>
      <div class="side-panel">
        <Hud round={round}>
          <Turn fen={card.fen} />
          <p class="arc-say">{t("Wie viele Schachgebote gibt es?")}</p>
          <Answers options={COUNTS} right={right} picked={picked} onPick={(id) => answer(id, id === right)} />
        </Hud>
      </div>
    </div>
  );
}

const EMPTY = "8/8/8/8/8/8/8/8 w - - 0 1";

function Squares({ round }: GameProps) {
  const [target, setTarget] = useState(() => nextSquare(null));
  const [flipped, setFlipped] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);

  const tap = (sq: string) => {
    if (!round.open) return;
    if (sq !== target) {
      round.miss();
      return setWrong(sq);
    }
    round.hit();
    setWrong(null);
    setTarget(nextSquare(target));
  };

  return (
    <div class="puzzle">
      <div class="arc-nocoords">
        <Board fen={EMPTY} flipped={flipped} highlight={round.over ? [target] : []} circles={wrong ? [{ at: wrong, kind: "wrong" }] : []} edit={{ tap, move: noMove }} />
      </div>
      <div class="side-panel">
        <Hud round={round}>
          <div key={target} class="arc-target" aria-live="polite">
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

/** An empty board with one white knight. */
function knightFen(sq: string): string {
  const file = sq.charCodeAt(0) - 97;
  const rows = Array.from({ length: 8 }, (_, i) => (8 - i === Number(sq[1]) ? `${file || ""}N${7 - file || ""}` : "8"));
  return `${rows.join("/")} w - - 0 1`;
}

function Knight({ round }: GameProps) {
  const [at, setAt] = useState(() => nextSquare(null));
  const [target, setTarget] = useState(() => knightTarget(at));
  const [wrong, setWrong] = useState<string | null>(null);

  const tap = (sq: string) => {
    if (!round.open || sq === at) return;
    if (!knightMoves(at).includes(sq)) {
      round.miss();
      return setWrong(sq);
    }
    setWrong(null);
    setAt(sq);
    if (sq !== target) return;
    round.hit();
    setTarget(knightTarget(sq));
  };

  return (
    <div class="puzzle">
      <div>
        <Board fen={knightFen(at)} highlight={[target]} circles={wrong ? [{ at: wrong, kind: "wrong" }] : []} edit={{ tap, move: (_, to) => to && tap(to) }} />
      </div>
      <div class="side-panel">
        <Hud round={round}>
          <div key={target} class="arc-target" aria-live="polite">
            {target}
          </div>
          <p class="arc-say">{t("Bring den Springer auf das markierte Feld. Tippe Sprung für Sprung.")}</p>
        </Hud>
      </div>
    </div>
  );
}

const SHADES: Option[] = [
  { id: "light", label: t("Hell"), cls: "light" },
  { id: "dark", label: t("Dunkel"), cls: "dark" },
];

function Colors({ round }: GameProps) {
  // More squares than anyone names in a round.
  const deck = useMemo(() => {
    const out: string[] = [];
    for (let i = 0; i < 200; i++) out.push(nextSquare(out[i - 1] ?? null));
    return out;
  }, []);
  const { card, picked, answer } = useCards(deck, round);
  const right = isLight(card) ? "light" : "dark";
  return (
    <div class="arc-solo">
      <Hud round={round}>
        <div key={card} class="arc-target big" aria-live="polite">
          {card}
        </div>
        <p class="arc-say">{t("Ist dieses Feld hell oder dunkel?")}</p>
        <Answers row options={SHADES} right={right} picked={picked} onPick={(id) => answer(id, id === right, id === right ? 150 : 700)} />
      </Hud>
    </div>
  );
}

export const GAME_VIEWS: Record<ArcadeGame, (p: GameProps) => preact.JSX.Element> = {
  storm: Storm,
  eval: EvalGuess,
  hanging: Hanging,
  checks: Checks,
  squares: Squares,
  knight: Knight,
  colors: Colors,
};
