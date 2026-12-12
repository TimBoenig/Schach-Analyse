// Statistik > Auswertung: everything about the player's games on one page: the
// profile, the results, the splits by opponent and habit, and every move. One
// filter bar on top governs all of it. The page shows one chapter at a time
// (the bar under the header picks it), so it never becomes one endless scroll.
// The old routes #/einblicke and #/zuege open this page on their chapter.
import { useContext, useEffect } from "preact/hooks";

import { NeedNames } from "./Coach";
import { InsightsBody } from "./InsightsView";
import { PageHeader, ShellContext } from "./Layout";
import { MovesBody } from "./MovesView";
import { ProfileBody } from "./ProfileView";
import { navigate } from "./router";
import { GuideButton, usePageGuide } from "./stage/PageGuide";
import { ChapterBar, chapterOf, MOVES_ANCHOR, RESULTS_ANCHOR, SectionJump, STAT_SECTIONS, STATS_JUMPS, useChapter } from "./StatsLayout";
import { FilterBar, filtersActive, useProfile } from "./useProfile";
import { WrappedButton } from "./wrapped/WrappedCard";
import { t } from "../i18n";

export function StatsPage() {
  const { route } = useContext(ShellContext);
  const { profile, games, usernames, loading, error, filters, setFilters, excludeBullet } = useProfile({ page: "profile" });
  const ready = Boolean(profile && profile.total_games > 0 && !profile.is_empty);
  usePageGuide("profile", ready);

  // An old deep link (#/einblicke, #/zuege) lands on its chapter.
  const target = route.view === "insights" ? RESULTS_ANCHOR : route.view === "moves" ? MOVES_ANCHOR : null;
  // A jump to a section (search, a link on another page) opens the chapter that holds it.
  const [chapter, setChapter] = useChapter(target ?? STATS_JUMPS[0].id, chapterOf);
  useEffect(() => {
    if (target) setChapter(target);
  }, [target]);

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
  const jumps = STATS_JUMPS.filter((j) => (j.part === "moves" ? withMoves : j.part === "results" ? withResults : true));
  // A chapter that the current filters leave without data falls back to the one before it.
  const open = chapterOf(chapter, jumps);
  return (
    <div class="profile" style={{ opacity: loading ? 0.6 : 1 }}>
      {header}
      <SectionJump sections={[...STAT_SECTIONS.profile, ...STAT_SECTIONS.insights, ...STAT_SECTIONS.moves]} />
      {!profile.is_empty && <ChapterBar jumps={jumps} open={open} onPick={setChapter} />}
      <div class="dash pf mv st-chapters">
        <ProfileBody profile={profile} />
        {withResults && <InsightsBody profile={profile} games={games} usernames={usernames ?? []} />}
        {withMoves && <MovesBody profile={profile} games={games} usernames={usernames ?? []} filters={filters} excludeBullet={excludeBullet} />}
      </div>
    </div>
  );
}
