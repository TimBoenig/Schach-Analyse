// The endgame school: every theory position of the training pool as one path
// in chapters, with a rank that grows with the lessons solved. The lessons
// themselves run as normal play-out exercises (same progress, same repetition).
import { useState } from "preact/hooks";

import { ENDGAME_RANKS, exerciseState, type PlayoutExercise, schoolState } from "../../domain/training";
import { t } from "../../i18n";
import { IconPlay } from "../icons";
import { Hero, HeroStat } from "../kit";
import { MiniBoard } from "../openings/MiniBoard";
import { GOAL_TEXT } from "./Runners";
import { type StartSession, StateTag } from "./shared";
import type { TrainingState } from "./useTraining";

const RANK_PIECES = ["pawn", "knight", "bishop", "rook", "queen", "king"];

export function EndgameSchool({ t: tk, start }: { t: TrainingState; start: StartSession }) {
  const s = schoolState(tk.progress);
  const solved = (e: PlayoutExercise) => (tk.progress[e.id]?.solved ?? 0) > 0;
  // The chapter of the next lesson is open; all 25 boards at once made the page 5,000 px long on a phone.
  const [picked, setPicked] = useState<string | null>(null);
  const chapter = (s.chapters.find((c) => c.chapter.key === picked) ?? s.chapters.find((c) => s.next && c.chapter.lessons.includes(s.next)) ?? s.chapters[0]).chapter;
  const top = s.rank === ENDGAME_RANKS.length - 1;
  return (
    <div class="dash tn">
      <Hero
        kicker={t("Endspiel-Schule")}
        title={top ? t("Du bist Endspielkönig.") : t("Dein Rang: {rank}", { rank: ENDGAME_RANKS[s.rank] })}
        sub={
          top
            ? t("Alle Lehrstellungen gelöst. Sie kommen in wachsenden Abständen wieder, damit das Wissen bleibt.")
            : t("Noch {n} bis zum Rang {rank}. Jede Stellung spielst du gegen die Engine aus, bis das Ziel erreicht ist.", {
                n: s.toNext === 1 ? t("eine Lehrstellung") : t("{toNext} Lehrstellungen", { toNext: s.toNext }),
                rank: ENDGAME_RANKS[s.rank + 1],
              })
        }
        aside={<HeroStat big={`${s.solved}/${s.total}`} label={t("gelöst")} />}
      >
        <ol class="eg-ranks">
          {ENDGAME_RANKS.map((name, i) => (
            <li key={name} class={i <= s.rank ? "on" : ""} aria-current={i === s.rank ? "step" : undefined}>
              <img src={`/pieces/white-${RANK_PIECES[i]}.svg`} alt="" />
              <span>{name}</span>
            </li>
          ))}
        </ol>
        {s.next && (
          <button class="btn primary big" onClick={() => start({ title: t("Endspiel-Schule"), ids: [s.next!.id] })}>
            <IconPlay /> {t("Weiter mit: {title}", { title: s.next.title })}
          </button>
        )}
      </Hero>
      <section class="card span-12 eg-chapter">
        <div class="tx-chips" role="tablist" aria-label={t("Kapitel")}>
          {s.chapters.map(({ chapter: c, solved: n }) => (
            <button key={c.key} role="tab" aria-selected={c === chapter} class={`chip${c === chapter ? " on" : ""}`} onClick={() => setPicked(c.key)}>
              {c.title}{" "}
              <span class="tnum">
                {n}/{c.lessons.length}
              </span>
            </button>
          ))}
        </div>
        <p class="eg-about">{chapter.about}</p>
        <div class="eg-lessons">
          {chapter.lessons.map((e) => (
            <button key={e.id} class={`eg-lesson${solved(e) ? " done" : ""}`} onClick={() => start({ title: chapter.title, ids: [e.id] })}>
              <MiniBoard fen={e.fen} flipped={e.fen.split(" ")[1] === "b"} label={e.title} />
              <strong>{e.title}</strong>
              <small>{GOAL_TEXT[e.goal]}</small>
              <StateTag state={exerciseState(tk.progress[e.id], tk.today)} />
            </button>
          ))}
        </div>
        <button class="btn" onClick={() => start({ title: chapter.title, ids: chapter.lessons.map((e) => e.id) })}>
          <IconPlay /> {t("Ganzes Kapitel der Reihe nach")}
        </button>
      </section>
    </div>
  );
}
