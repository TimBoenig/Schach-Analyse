// Statistik, Überblick part: who the player is. One summary on top, the skills
// in one table and what the games show beyond numbers.
import { type PlayerProfile, sourceName } from "../domain/profile";
import { skillCategory } from "../domain/profile";
import { LucenaNote } from "./LucenaNote";
import { trSpeed } from "../domain/i18n";
import { Foot } from "./kit";
import { StrengthsCard, StyleCard } from "./profile/Findings";
import { ProfileHero } from "./profile/ProfileHero";
import { SkillsCard } from "./profile/SkillsCard";
import { navigate } from "./router";
import { t, tj } from "../i18n";

/**
 * Lucena reads the strengths and weaknesses below in one sentence and offers
 * the training that works on the biggest weakness. Nothing when neither list
 * has a finding: she never fills the gap with a guess.
 */
function ProfileRemark({ profile }: { profile: PlayerProfile }) {
  const best = profile.strengths[0];
  const worst = profile.weaknesses[0];
  if (!best && !worst) return null;
  const area = worst ? skillCategory(worst.key, profile.exercises) : undefined;
  return (
    <LucenaNote
      class="span-12"
      mood={worst ? "think" : "happy"}
      action={
        worst ? (
          <button class="btn ghost small" onClick={() => navigate(area ? { view: "training", tab: "uebungen", category: area } : { view: "training" })}>
            {t("An {name} arbeiten", { name: worst.title })}
          </button>
        ) : undefined
      }
    >
      {best && worst
        ? tj("Verlassen kannst du dich auf {x}. Am meisten Punkte lässt du bei {y} liegen.", { x: <b>{best.title}</b>, y: <b>{worst.title}</b> })
        : best
          ? tj("Deine klarste Stärke ist {x}. Eine belastbare Schwäche zeigen deine Partien gerade nicht.", { x: <b>{best.title}</b> })
          : tj("Am meisten Punkte lässt du bei {y} liegen. Eine klare Stärke zeigt sich noch nicht.", { y: <b>{worst!.title}</b> })}
    </LucenaNote>
  );
}

/** The findings that stand out, each a full sentence: what the page would say if it had only one card. */
function KeyFindings({ profile }: { profile: PlayerProfile }) {
  const d = profile.deep;
  // The feedback leads: it names the change and the next step; the facts fill up to six.
  const items = [...(d?.feedback ?? []).map((f) => ({ ...f, key: f.title + f.text })), ...(d?.facts ?? []).map((text) => ({ key: text, title: "", text, tone: "neutral" as const }))].slice(0, 6);
  if (!items.length) return null;
  return (
    <section class="card tile span-12">
      <div class="tile-head">
        <h3>{t("Das Wichtigste")}</h3>
        <span class="tile-sub">{t("aus {n}", { n: `${profile.analyzed_games} ${profile.analyzed_games === 1 ? t("analysierten Partie") : t("analysierten Partien")}` })}</span>
      </div>
      <ul class="key-list">
        {items.map((f) => (
          <li key={f.key} class={`tone-${f.tone}`}>
            {f.title && <strong>{f.title}</strong>}
            {f.text}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Überblick part of the Statistik page: the hero, skills, strengths and style, as grid children of its `.dash`. */
export function ProfileBody({ profile }: { profile: PlayerProfile }) {
  const rc = profile.rating;
  return (
    <>
      <ProfileHero profile={profile} />
      {profile.is_empty ? (
        <div class="card notice span-12">{t("Noch keine deiner Partien ist analysiert. Analysiere ein paar Partien, dann erscheinen hier Fähigkeiten, Stärken, Schwächen und dein Stil.")}</div>
      ) : (
        <>
          <KeyFindings profile={profile} />
          <SkillsCard profile={profile} />
          <ProfileRemark profile={profile} />
          <StrengthsCard profile={profile} />
          <StyleCard profile={profile} />
        </>
      )}
      {rc && !profile.is_empty && (
        <div class="span-12">
          <Foot label={t("Womit wird hier verglichen?")}>
            {t("{n}Performance und Ø Gegner zählen nur Partien auf {sourceName} im {trSpeed}, damit keine Wertungen verschiedener Plattformen vermischt werden. Die Erwartung nach Elo rechnet jede Partie mit deiner damaligen Wertung und der des Gegners.", { n: rc.reference === "opponents"
              ? t("„Ø deiner Gegner“ ist, was deine Gegner in denselben {reference_games} analysierten Partien erreicht haben, mit derselben Engine gemessen; das ist genauer als jede feste Tabelle. ", { reference_games: rc.reference_games })
              : t("„Richtwert“ ist eine grobe Schätzung; ab 10 analysierten Partien vergleicht die App stattdessen mit deinen Gegnern. "), sourceName: sourceName(rc.source), trSpeed: trSpeed(rc.speed) })}
          </Foot>
        </div>
      )}
    </>
  );
}
