// The game report on a phone: one small section at a time instead of a page
// of cards. The chips switch the section; the moments are cards you swipe,
// and the board follows the card you stop on. On the winning-chance line only
// the moment dots take a tap: scrubbing it with a finger fought with scrolling.
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";

import { dec, t } from "../../i18n";
import { type GameReview, type Standing, trainingPaths, winCurve } from "../../domain/profile";
import type { MoveData } from "../../domain/types";
import { COACH_NAME, CoachAvatar } from "../Coach";
import { IconChevron, IconClose } from "../icons";
import { badgeFor, CLASS_COLOR, classLabel } from "../labels";
import { openStage } from "../stage/store";
import { Level } from "../viz/Bars";
import { BetterButton, GradeBadge, hasBetter, PhaseRows, StandingLine, Summary, TrainingLinks } from "./ReportPanel";
import { WinChart } from "./WinChart";

const de = (v: number, digits = 1) => v.toFixed(digits).replace(".", dec());
const pct = (wp: number) => `${Math.round(wp * 100)} %`;

export type SheetPart = "move" | "sum" | "moments" | "list";
type Part = SheetPart;
const PARTS: [Part, string][] = [
  ["move", t("Zug")],
  ["sum", t("Bericht")],
  ["moments", t("Momente")],
  ["list", t("Züge")],
];

/** Swipeable cards of the moments that decided the game; the board follows the card in view. */
function Moments({ review, idx, onPeek, onJump, onBetter }: { review: GameReview; idx: number; onPeek: (stop: number) => void; onJump: (stop: number) => void; onBetter: (plyIndex: number) => void }) {
  const moments = [...review.key_moments].sort((a, b) => a.ply_index - b.ply_index);
  const strip = useRef<HTMLDivElement>(null);
  // Scrolls we start ourselves (the board moved by other means) must not move the board back.
  const own = useRef(false);
  const settle = useRef<number | null>(null);
  const activeAt = moments.findIndex((k) => k.ply_index + 1 === idx);
  const [shown, setShown] = useState(Math.max(0, activeAt));
  const scrollTo = (i: number, behavior: ScrollBehavior) => {
    const box = strip.current;
    const el = box?.children[Math.max(0, Math.min(moments.length - 1, i))] as HTMLElement | undefined;
    if (box && el) box.scrollTo({ left: el.offsetLeft - (box.clientWidth - el.offsetWidth) / 2, behavior });
  };
  useEffect(() => {
    if (activeAt < 0) return;
    setShown(activeAt);
    own.current = true;
    scrollTo(activeAt, "smooth");
    const t = window.setTimeout(() => (own.current = false), 600);
    return () => window.clearTimeout(t);
  }, [activeAt]);
  // The card nearest the middle is the one the player means.
  const onScroll = () => {
    const box = strip.current;
    if (!box) return;
    if (settle.current !== null) window.clearTimeout(settle.current);
    settle.current = window.setTimeout(() => {
      const mid = box.scrollLeft + box.clientWidth / 2;
      let best = 0;
      let bestDist = Infinity;
      Array.from(box.children).forEach((c, i) => {
        const el = c as HTMLElement;
        const d = Math.abs(el.offsetLeft + el.offsetWidth / 2 - mid);
        if (d < bestDist) {
          bestDist = d;
          best = i;
        }
      });
      setShown(best);
      if (!own.current && moments[best] && moments[best].ply_index + 1 !== idx) onPeek(moments[best].ply_index + 1);
    }, 120);
  };
  if (!moments.length) return <p class="pr-note">{t("In dieser Partie gab es keine großen Wendungen.")}</p>;
  return (
    <div class="pr-moments">
      <div class="pr-moments-head">
        <span class="pr-count tnum">
          {t("{0} von {1}", { 0: shown + 1, 1: moments.length })}
        </span>
        <span class="pr-moments-hint">{t("Wische durch die Karten, das Brett folgt.")}</span>
        <button class="btn icon small ghost" aria-label={t("Voriger Moment")} disabled={shown <= 0} onClick={() => scrollTo(shown - 1, "smooth")}>
          <span class="flip-x">
            <IconChevron />
          </span>
        </button>
        <button class="btn icon small ghost" aria-label={t("Nächster Moment")} disabled={shown >= moments.length - 1} onClick={() => scrollTo(shown + 1, "smooth")}>
          <IconChevron />
        </button>
      </div>
      <div class="pr-strip" ref={strip} onScroll={onScroll}>
        {moments.map((k) => {
          const badge = badgeFor(k.classification as never);
          const up = k.wp_after >= k.wp_before;
          return (
            <div key={k.ply_index} class={`pr-card${k.by_user ? " own" : ""}${k.ply_index + 1 === idx ? " on" : ""}`} style={{ "--tone": CLASS_COLOR[k.classification] ?? "var(--text-3)" }}>
              <button class="pr-card-main" onClick={() => onJump(k.ply_index + 1)}>
                <span class="pr-card-top">
                  {badge && <img src={badge} alt={classLabel(k.classification as never)} width={22} height={22} />}
                  <strong>{k.move_label}</strong>
                  <span class={`pr-swing ${up ? "up" : "down"} tnum`}>
                    {pct(k.wp_before)} <IconChevron /> {pct(k.wp_after)}
                  </span>
                </span>
                <span class="pr-card-text">{k.text}</span>
              </button>
              {hasBetter(k) && <BetterButton san={k.best_move_san} onClick={() => onBetter(k.ply_index)} />}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function PhoneReport({
  gameId,
  review,
  moves,
  isWhite,
  names,
  speed,
  standing,
  idx,
  onJump,
  onPeek,
  onBetter,
  details,
  part,
  onPart,
  onClose,
  moveView,
  listView,
}: {
  gameId: string;
  review: GameReview | null;
  moves: MoveData[];
  isWhite: boolean;
  names: { me: string; opp: string };
  speed: string | null;
  standing: Standing | null;
  idx: number;
  /** Tapped moment: the board moves and comes into view. */
  onJump: (stop: number) => void;
  /** Swiped to a moment: the board moves, the page stays. */
  onPeek: (stop: number) => void;
  /** Plays the better move of the half move with this index out on the board. */
  onBetter: (plyIndex: number) => void;
  details?: ComponentChildren;
  part: SheetPart;
  onPart: (p: SheetPart) => void;
  onClose: () => void;
  /** The shown move explained, with its engine lines. */
  moveView: ComponentChildren;
  /** The list of all moves. */
  listView: ComponentChildren;
}) {
  const paths = review ? trainingPaths(review, moves, isWhite) : [];
  const counts = review?.move_counts ?? {};
  const tiles: [string, number, string][] = [
    [t("Glanzzüge"), (counts.Brilliant ?? 0) + (counts.Great ?? 0), "good"],
    [t("Ungenau"), counts.Inaccuracy ?? 0, "warn"],
    [t("Fehler"), (counts.Mistake ?? 0) + (counts.Miss ?? 0), "bad"],
    [t("Patzer"), counts.Blunder ?? 0, "bad"],
  ];
  return (
    <div class="pr">
      <div class="pr-chips-row">
        <div class="pr-chips" role="tablist">
          {PARTS.filter(([id]) => review || id === "move" || id === "list").map(([id, label]) => (
            <button key={id} role="tab" aria-selected={part === id} class={part === id ? "on" : ""} onClick={() => onPart(id)}>
              {label}
            </button>
          ))}
        </div>
        <button class="btn icon small ghost pr-close" aria-label={t("Schließen")} onClick={onClose}>
          <IconClose />
        </button>
      </div>
      <div class="pr-body">
        {part === "move" && <div class="pr-move">{moveView}</div>}
        {part === "list" && <div class="pr-list">{listView}</div>}
        {review && part === "sum" && (
          <div class="pr-sum">
            <div class="pr-sum-top">
              <GradeBadge grade={review.grade} size="small" />
              <div class="pr-sum-text">
                <strong>{review.headline}</strong>
                <span class="faint">{review.result_text}</span>
              </div>
            </div>
            <Summary review={review} moves={moves} isWhite={isWhite} />
            <StandingLine standing={standing} speed={speed} />
            <div class="pr-duel">
              <div class="me">
                <span>{names.me}</span>
                <Level value={review.accuracy || null} tone="accent" />
                <b class="tnum">{review.accuracy ? `${de(review.accuracy)} %` : "–"}</b>
              </div>
              <div>
                <span>{names.opp}</span>
                <Level value={review.opponent_accuracy || null} tone="quiet" />
                <b class="tnum">{review.opponent_accuracy ? `${de(review.opponent_accuracy)} %` : "–"}</b>
              </div>
            </div>
            <div class="pr-tiles">
              {tiles.map(([label, n, tone]) => (
                <div key={label} class={`pr-tile ${n ? tone : "zero"}`}>
                  <b class="tnum">{n}</b>
                  <span>{label}</span>
                </div>
              ))}
            </div>
            <div class="pr-actions">
              <button class="btn primary small" onClick={() => openStage({ kind: "report", subject: gameId })}>
                <CoachAvatar mood="happy" size={18} />
                {t("{0} erklärt", { 0: COACH_NAME })}
              </button>
            </div>
            <TrainingLinks gameId={gameId} paths={paths} />
          </div>
        )}
        {review && part === "sum" && (
          <div class="pr-more">
        {(
          <div class="pr-course">
            <WinChart points={winCurve(moves, isWhite)} plies={moves.length} moments={review.key_moments} turning={review.turning_point} cursor={idx} height={132} onPick={onJump} />
            <p class="pr-note">{t("Deine Gewinnchance nach jedem Zug.")}{review.turning_point ? ` ${t("Wendepunkt: {0}.", { 0: review.turning_point.move_label })}` : ""}</p>
            {review.turning_point && (
              <button class="btn small" onClick={() => onJump(review.turning_point!.ply_index + 1)}>
                {t("Zum Wendepunkt")} <IconChevron />
              </button>
            )}
          </div>
        )}
        {<PhaseRows review={review} />}
        {(
          <div class="pr-end">
            <ul class="fd-list">
              {review.positives.map((t) => (
                <li class="fd-item pos" key={t}>
                  <span class="fd-mark" aria-hidden="true" />
                  <div>{t}</div>
                </li>
              ))}
              {review.negatives.map((t) => (
                <li class="fd-item neg" key={t}>
                  <span class="fd-mark" aria-hidden="true" />
                  <div>{t}</div>
                </li>
              ))}
            </ul>
            {review.lessons.length > 0 && (
              <div class="rp-lessons">
                <span class="eyebrow">{t("Was du mitnehmen kannst")}</span>
                <ol>
                  {review.lessons.map((l) => (
                    <li key={l}>{l}</li>
                  ))}
                </ol>
              </div>
            )}
            <div class="rp-details">{details}</div>
          </div>
        )}
          </div>
        )}
        {review && part === "moments" && <Moments review={review} idx={idx} onPeek={onPeek} onJump={onJump} onBetter={onBetter} />}
      </div>
    </div>
  );
}
