// Statistik > Auswertung: everything about the player's games on one page you
// scroll, instead of separate tabs: the profile, the results, the splits by
// opponent and habit, and every move. One filter bar on top governs all of it.
// The old routes #/einblicke and #/zuege open this page scrolled to their part.
import { useContext, useEffect } from "preact/hooks";

import { NeedNames } from "./Coach";
import { InsightsBody } from "./InsightsView";
import { PageHeader, ShellContext } from "./Layout";
import { MovesBody } from "./MovesView";
import { ProfileBody } from "./ProfileView";
import { navigate } from "./router";
import { GuideButton, usePageGuide } from "./stage/PageGuide";
import { MOVES_ANCHOR, RESULTS_ANCHOR, scrollToSection, SectionJump, STAT_SECTIONS, STATS_JUMPS } from "./StatsLayout";
import { FilterBar, filtersActive, useProfile } from "./useProfile";
import { WrappedButton } from "./wrapped/WrappedCard";
import { t } from "../i18n";

/** Quick jumps to the parts of the page; the page itself is one long scroll. */
function JumpBar({ withMoves, withResults }: { withMoves: boolean; withResults: boolean }) {
  const jumps = STATS_JUMPS.filter((j) => (j.part === "moves" ? withMoves : j.part === "results" ? withResults : true));
  return (
    <nav class="st-jump" aria-label={t("Springe zu")}>
      {jumps.map((j) => (
        <button key={j.id} class="chip" onClick={() => scrollToSection(j.id)}>
          {j.label}
        </button>
      ))}
    </nav>
  );
}

export function StatsPage() {
  const { route } = useContext(ShellContext);
  const { profile, games, usernames, loading, error, filters, setFilters, excludeBullet } = useProfile({ page: "profile" });
  const ready = Boolean(profile && profile.total_games > 0 && !profile.is_empty);
  usePageGuide("profile", ready);

  // An old deep link (#/einblicke, #/zuege) lands on its part of the page.
  const target = route.view === "insights" ? RESULTS_ANCHOR : route.view === "moves" ? MOVES_ANCHOR : null;
  useEffect(() => {
    if (!target || !ready) return;
    const id = window.setTimeout(() => scrollToSection(target), 150);
    return () => window.clearTimeout(id);
  }, [target, ready]);

  const header = <PageHeader toolbar={<FilterBar filters={filters} onChange={setFilters} />} actions={<>{ready && <WrappedButton />}<GuideButton id="profile" /></>} />;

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
          <p>{t("Keine Partien für {n} gefunden{n2}.", { n: usernames?.join(", "), n2: filtersActive(filters) ? t(" (mit diesen Filtern)") : "" })}</p>
          <button class="btn primary" onClick={() => navigate({ view: "games" })}>
            {t("Partien importieren")}
          </button>
        </div>
      </div>
    );
  }

  const withResults = Boolean(profile.deep);
  const withMoves = Boolean(profile.moves);
  return (
    <div class="profile" style={{ opacity: loading ? 0.6 : 1 }}>
      {header}
      <SectionJump sections={[...STAT_SECTIONS.profile, ...STAT_SECTIONS.insights, ...STAT_SECTIONS.moves]} />
      {!profile.is_empty && <JumpBar withMoves={withMoves} withResults={withResults} />}
      <div class="dash pf mv">
        <ProfileBody profile={profile} />
        {withResults && <InsightsBody profile={profile} />}
        {withMoves && <MovesBody profile={profile} games={games} usernames={usernames ?? []} filters={filters} excludeBullet={excludeBullet} />}
      </div>
    </div>
  );
}
