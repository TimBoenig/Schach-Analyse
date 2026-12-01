// Statistik · Überblick: who the player is. One summary on top, the skills
// in one table, what the games show beyond numbers, and the long view.
import { type PlayerProfile, sourceName } from "../domain/profile";
import { skillCategory } from "./home/Focus";
import { LucenaNote } from "./LucenaNote";
import { trSpeed } from "../domain/i18n";
import { NeedNames } from "./Coach";
import { Foot } from "./kit";
import { PageHeader } from "./Layout";
import { StrengthsCard, StyleCard } from "./profile/Findings";
import { ProfileHero } from "./profile/ProfileHero";
import { SkillsCard } from "./profile/SkillsCard";
import { navigate } from "./router";
import { GuideButton, usePageGuide } from "./stage/PageGuide";
import { WrappedButton } from "./wrapped/WrappedCard";
import { SectionJump, sectionOf, STAT_SECTIONS } from "./StatsLayout";
import { FilterBar, filtersActive, useProfile } from "./useProfile";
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

export function ProfileView() {
  const { profile, usernames, loading, error, filters, setFilters } = useProfile({ page: "profile" });
  const ready = Boolean(profile && profile.total_games > 0 && !profile.is_empty);
  usePageGuide("profile", ready);

  const header = <PageHeader toolbar={<FilterBar filters={filters} onChange={setFilters} />} actions={<>{profile && !profile.is_empty && <WrappedButton />}<GuideButton id="profile" /></>} />;

  if (usernames && !usernames.length) {
    return (
      <div>
        <PageHeader />
        <NeedNames what={t("baue ich dir hier dein Spielerprofil.")} />
      </div>
    );
  }
  if (loading && !profile) {
    return (
      <div>
        {header}
        <div class="dash">
          <div class="skeleton span-12" style={{ height: "210px" }} />
          <div class="skeleton span-12" style={{ height: "420px" }} />
        </div>
      </div>
    );
  }
  if (error) {
    return (
      <div>
        {header}
        <p class="error">{error}</p>
      </div>
    );
  }
  if (!profile || profile.total_games === 0) {
    return (
      <div>
        {header}
        <div class="empty">
          <p>
            
            {t("Keine Partien für {n} gefunden{n2}.", { n: usernames?.join(", "), n2: filtersActive(filters) ? t(" (mit diesen Filtern)") : "" })}</p>
          <button class="btn primary" onClick={() => navigate({ view: "games" })}>
            
            {t("Partien importieren")}
          </button>
        </div>
      </div>
    );
  }

  const rc = profile.rating;
  const sections = profile.is_empty ? [sectionOf("profile", "ueberblick")] : STAT_SECTIONS.profile;

  return (
    <div class="profile" style={{ opacity: loading ? 0.6 : 1 }}>
      {header}
      <SectionJump sections={sections} />
      <div class="dash pf">
        <ProfileHero profile={profile} />
        {profile.is_empty ? (
          <div class="card notice span-12">{t("Noch keine deiner Partien ist analysiert. Analysiere ein paar Partien, dann erscheinen hier Fähigkeiten, Stärken, Schwächen und dein Stil.")}</div>
        ) : (
          <>
            <SkillsCard profile={profile} />
            <ProfileRemark profile={profile} />
            <StrengthsCard profile={profile} />
            <StyleCard profile={profile} />
          </>
        )}
        <button class="card span-12 pf-to-dev" onClick={() => navigate({ view: "development" })}>
          <span>
            <strong>{t("Wertung und Genauigkeit im Verlauf")}</strong>
            <span class="small muted">{t("Die Kurven, deine Wochen- und Monatsbilanz und deine Ziele findest du jetzt unter Entwicklung.")}</span>
          </span>
          <span aria-hidden="true">›</span>
        </button>
      </div>
      {rc && !profile.is_empty && (
        <Foot label={t("Womit wird hier verglichen?")}>
          {t("{n}Performance und Ø Gegner zählen nur Partien auf {sourceName} im {trSpeed}, damit keine Wertungen verschiedener Plattformen vermischt werden. Die Erwartung nach Elo rechnet jede Partie mit deiner damaligen Wertung und der des Gegners.", { n: rc.reference === "opponents"
            ? t("„Ø deiner Gegner“ ist, was deine Gegner in denselben {reference_games} analysierten Partien erreicht haben, mit derselben Engine gemessen; das ist genauer als jede feste Tabelle. ", { reference_games: rc.reference_games })
            : t("„Richtwert“ ist eine grobe Schätzung; ab 10 analysierten Partien vergleicht die App stattdessen mit deinen Gegnern. "), sourceName: sourceName(rc.source), trSpeed: trSpeed(rc.speed) })}
        </Foot>
      )}
    </div>
  );
}
