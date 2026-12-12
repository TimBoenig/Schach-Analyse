// The endgame school: every theory position of the training pool as one path
// in chapters, with a rank that grows with the lessons solved. The lessons
// themselves run as normal play-out exercises (same progress, same repetition).
import { ENDGAME_RANKS, exerciseState, type PlayoutExercise, schoolState } from "../../domain/training";
import { t } from "../../i18n";
import { IconPlay } from "../icons";
import { Hero, HeroStat, Meter } from "../kit";
import { MiniBoard } from "../openings/MiniBoard";
import { GOAL_TEXT } from "./Runners";
import { type StartSession, StateTag } from "./shared";
import type { TrainingState } from "./useTraining";

const RANK_PIECES = ["pawn", "knight", "bishop", "rook", "queen", "king"];

export function EndgameSchool({ t: tk, start }: { t: TrainingState; start: StartSession }) {
  const s = schoolState(tk.progress);
  const solved = (e: PlayoutExercise) => (tk.progress[e.id]?.solved ?? 0) > 0;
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
      {s.chapters.map(({ chapter, solved: n }, i) => (
        <section class="card span-12 eg-chapter" key={chapter.key}>
          <header class="card-head">
            <div>
              <span class="eyebrow">{t("Kapitel {n}", { n: i + 1 })}</span>
              <h3>{chapter.title}</h3>
              <p class="card-sub">{chapter.about}</p>
            </div>
            <span class="card-tag tnum">{t("{n} von {total}", { n, total: chapter.lessons.length })}</span>
          </header>
          <Meter value={n} max={chapter.lessons.length} />
          {/* Only the chapter of the next lesson starts open: all 25 boards made the page 5,000 px long on a phone. */}
          <details class="eg-fold" open={s.next ? chapter.lessons.includes(s.next) : i === 0}>
            <summary>{t("{toNext} Lehrstellungen", { toNext: chapter.lessons.length })}</summary>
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
          </details>
          <button class="btn small ghost" onClick={() => start({ title: chapter.title, ids: chapter.lessons.map((e) => e.id) })}>
            <IconPlay /> {t("Ganzes Kapitel der Reihe nach")}
          </button>
        </section>
      ))}
    </div>
  );
}
