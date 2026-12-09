// Statistik, Züge & Fehler part: every move of the analysed games. One summary
// on top, all kinds of moves in one table, then the questions that follow
// from it: is it getting better, in which phase, where do the errors happen,
// and which moves were the best.
import { ErrorSection } from "./moves/Errors";
import { KindsTable } from "./moves/KindsTable";
import { PatternsSection } from "./moves/Patterns";
import { PhaseTable } from "./moves/PhaseTable";
import { QualityTrend } from "./moves/QualityTrend";
import { ShineSection } from "./moves/Shine";
import { FindingsCard, PunishCard } from "./moves/Side";
import { MovesSummary } from "./moves/Summary";
import { scrollToSection } from "./StatsLayout";
import { useAllTimeProfile } from "./useProfile";
import type { PlayerProfile } from "../domain/profile";
import type { ProfileFilters } from "./useProfile";
import type { StoredGame } from "../domain/types";

export function MovesBody({
  profile,
  games,
  usernames,
  filters,
  excludeBullet,
}: {
  profile: PlayerProfile;
  games: StoredGame[];
  usernames: string[];
  filters: ProfileFilters;
  excludeBullet: boolean;
}) {
  const full = useAllTimeProfile(games, usernames, filters, excludeBullet);
  const tk = profile.moves;
  if (!tk) return null;
  const toShine = () => scrollToSection("glanz");
  return (
    <>
      <MovesSummary t={tk} onShine={toShine} />
      <KindsTable t={tk} onShine={toShine} />
      <div class="span-4 mv-side">
        <FindingsCard t={tk} />
        {profile.deep && <PunishCard punish={profile.deep.punish} />}
      </div>
      <PatternsSection patterns={profile.error_patterns} />
      <QualityTrend full={full.profile} loading={full.loading} />
      <PhaseTable profile={profile} t={tk} />
      <ErrorSection deep={profile.deep} facts={profile.facts} />
      <ShineSection t={tk} />
    </>
  );
}
