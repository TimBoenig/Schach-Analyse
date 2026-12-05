// Feedback tab: remarks that point at the owner's own posts (latest, best,
// weakest, rhythm, where viewers leave) and a recipe for the next post that
// only contains proven patterns.
import { useMemo, useState } from "preact/hooks";

import { personalFeedback, type FeedbackItem } from "../../../domain/social/coaching";
import type { SocialInsights } from "../../../domain/social/insights";
import type { PostStats } from "../../../domain/social/metrics";
import type { SocialData } from "../../../domain/social/types";
import { t } from "../../../i18n";
import { PostDetail } from "./Posts";
import { Panel, PlatformBadge } from "./parts";

const GROUPS: { tone: FeedbackItem["tone"][]; title: string; sub: string }[] = [
  { tone: ["todo"], title: t("Das als Nächstes tun"), sub: t("Rezept aus belegten Mustern und Experimente für offene Fragen") },
  { tone: ["good"], title: t("Das lief gut"), sub: t("Was du beibehalten oder nachbauen kannst") },
  { tone: ["bad"], title: t("Hier ist Luft nach oben"), sub: t("Konkrete Schwachstellen in deinen Beiträgen") },
  { tone: ["info"], title: t("Beobachtungen"), sub: t("Einordnung ohne Handlungsauftrag") },
];

export function Feedback({ data, insights }: { data: SocialData; insights: SocialInsights }) {
  const [pick, setPick] = useState<PostStats | null>(null);
  const items = useMemo(() => personalFeedback(data, insights), [data, insights]);
  const open = (p: { platform: string; id: string }) => setPick(insights.stats.find((s) => s.post.platform === p.platform && s.post.id === p.id) ?? null);

  return (
    <div class="soc-grid">
      {GROUPS.map((g) => {
        const list = items.filter((i) => g.tone.includes(i.tone));
        if (!list.length) return null;
        return (
          <Panel key={g.title} wide title={g.title} sub={g.sub}>
            <div class="soc-findings cols">
              {list.map((i) => (
                <article key={i.id} class={`soc-finding ${i.tone === "todo" ? "info" : i.tone} sure`}>
                  <h4>{i.title}</h4>
                  <p class="small">{i.text}</p>
                  <p class="small faint">{i.basis}</p>
                  {i.posts && i.posts.length > 0 && (
                    <p class="small">
                      {i.posts.slice(0, 3).map((p) => {
                        const s = insights.stats.find((x) => x.post.platform === p.platform && x.post.id === p.id);
                        return (
                          <button key={`${p.platform}${p.id}`} class="soc-cross-item small" onClick={() => open(p)}>
                            <PlatformBadge platform={s?.post.platform ?? "youtube"} label={false} /> {t("Beitrag ansehen")}
                          </button>
                        );
                      })}
                    </p>
                  )}
                </article>
              ))}
            </div>
          </Panel>
        );
      })}
      {!items.length && (
        <Panel wide title={t("Noch kein Feedback")}>
          <p class="small muted">{t("Sobald Beiträge geladen sind, erscheint hier Feedback zu deinen eigenen Beiträgen.")}</p>
        </Panel>
      )}
      {pick && <PostDetail s={pick} all={insights.stats} data={data} onClose={() => setPick(null)} />}
    </div>
  );
}
