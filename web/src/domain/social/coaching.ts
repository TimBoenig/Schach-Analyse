// Deeper reading of the posts: platforms side by side, the development over
// time, what the best posts have in common, and feedback that points at Tim's
// own posts instead of general tips.
//
// The same evidence rules as insights.ts apply. Whatever is phrased as advice
// rests on settled posts (older than 3 days) in sufficient number; everything
// else is labelled as an observation or as an experiment with the number of
// posts still missing for a proof.
import { locale, t } from "../../i18n";
import { contrast, DAYPART_LABELS, HOOK_LABELS, KIND_LABELS, LENGTH_LABELS, MIN_POSTS, postReasons, TREND_POSTS, type Finding, type SocialInsights } from "./insights";
import { ageHours, berlinTime, daypartOf, familyOf, hookFeatures, hookText, lengthBucket, median, retentionAt, type PostStats } from "./metrics";
import { isoDay } from "./overview";
import { PLATFORM_NAMES, PLATFORMS, type Platform, type SocialData, type SocialPost } from "./types";

const DAY = 86_400_000;

const fmt = (v: number, digits = 0) => new Intl.NumberFormat(locale(), { maximumFractionDigits: digits }).format(v);
const quote = (p: SocialPost) => `„${hookText(p).slice(0, 60) || t("ohne Titel")}“`;
const nums = (xs: (number | null)[]): number[] => xs.filter((x): x is number => x !== null);
const sum = (xs: number[]) => xs.reduce((s, v) => s + v, 0);
const geoMean = (xs: number[]) => (xs.length ? Math.exp(sum(xs.map(Math.log)) / xs.length) : null);
const idx = (s: PostStats) => s.index as number;

// ── Platforms side by side ──────────────────────────────────────────────────

export interface PlatformRow {
  platform: Platform;
  followers: number | null;
  posts: number;
  settled: number;
  /** posts per week over the last 8 weeks */
  perWeek: number;
  medianViews: number | null;
  /** typical views as a share of the follower count, percent: how far a post travels beyond the own audience */
  reachPct: number | null;
  engagement: number | null;
  stayed: number | null;
  completion: number | null;
  /** new followers per 1000 views (YouTube/Instagram report them), last 90 days of posts */
  followersPerK: number | null;
  /** format with the most typical views (at least 3 settled posts) */
  bestKind: { label: string; medianViews: number } | null;
  /** share of all views over the settled posts of all platforms, percent */
  viewShare: number | null;
}

export function platformCompare(data: SocialData, ins: SocialInsights, now = Date.now()): PlatformRow[] {
  const rows: PlatformRow[] = [];
  const totalViews = sum(nums(ins.stats.filter((s) => s.mature).map((s) => s.post.views)));
  for (const platform of PLATFORMS) {
    const mine = ins.stats.filter((s) => s.post.platform === platform);
    if (!mine.length) continue;
    const settled = mine.filter((s) => s.mature && s.post.views !== null);
    const acc = data.accounts.find((a) => a.platform === platform);
    const medianViews = median(settled.map((s) => s.post.views as number));
    const recent = mine.filter((s) => now - s.post.publishedAt <= 90 * DAY && s.post.followersGained !== null && s.mature);
    const gained = sum(recent.map((s) => s.post.followersGained as number));
    const recentViews = sum(recent.map((s) => s.post.views ?? 0));
    const kinds = ins.kinds.filter((k) => k.platform === platform && k.n >= TREND_POSTS && k.medianViews !== null).sort((a, b) => (b.medianViews as number) - (a.medianViews as number));
    const mViews = sum(nums(settled.map((s) => s.post.views)));
    rows.push({
      platform,
      followers: acc?.followers ?? null,
      posts: mine.length,
      settled: settled.length,
      perWeek: mine.filter((s) => now - s.post.publishedAt <= 56 * DAY).length / 8,
      medianViews,
      reachPct: medianViews !== null && acc?.followers ? (medianViews / acc.followers) * 100 : null,
      engagement: median(nums(settled.map((s) => s.engagement))),
      stayed: median(nums(settled.map((s) => s.stayed))),
      completion: median(nums(settled.map((s) => s.completion))),
      followersPerK: recent.length >= TREND_POSTS && recentViews > 0 ? (gained / recentViews) * 1000 : null,
      bestKind: kinds[0] ? { label: kinds[0].label, medianViews: kinds[0].medianViews as number } : null,
      viewShare: totalViews > 0 ? (mViews / totalViews) * 100 : null,
    });
  }
  return rows;
}

// ── Development over time ───────────────────────────────────────────────────

export interface DevWindow {
  /** first day of the 30-day window */
  from: string;
  to: string;
  posts: number;
  /** posts that are settled and enter the comparison */
  settled: number;
  /** geometric mean of the performance index (×1 = typical for the whole history); null without settled posts */
  index: number | null;
  engagement: number | null;
}

export interface DevVerdict {
  /** which posts: every platform, or one */
  scope: Platform | "all";
  /** last 90 days ÷ the 90 days before, geometric means of the index */
  factor: number;
  sure: boolean;
  n: [number, number];
}

export interface Development {
  windows: DevWindow[];
  verdicts: DevVerdict[];
}

/** Six 30-day windows, newest last, plus the last 90 days against the 90 before. */
export function development(ins: SocialInsights, now = Date.now()): Development {
  const settled = ins.stats.filter((s) => s.index !== null);
  const windows: DevWindow[] = [];
  for (let i = 5; i >= 0; i--) {
    const to = now - i * 30 * DAY;
    const from = to - 30 * DAY;
    const inside = settled.filter((s) => s.post.publishedAt > from && s.post.publishedAt <= to);
    windows.push({
      from: isoDay(from + DAY),
      to: isoDay(to),
      posts: ins.stats.filter((s) => s.post.publishedAt > from && s.post.publishedAt <= to).length,
      settled: inside.length,
      index: geoMean(inside.map(idx)),
      engagement: median(nums(inside.map((s) => s.engagement))),
    });
  }
  const verdicts: DevVerdict[] = [];
  for (const scope of ["all", ...PLATFORMS] as const) {
    const pool = settled.filter((s) => scope === "all" || s.post.platform === scope);
    const recent = pool.filter((s) => now - s.post.publishedAt <= 90 * DAY).map((s) => Math.log(idx(s)));
    const before = pool.filter((s) => now - s.post.publishedAt > 90 * DAY && now - s.post.publishedAt <= 180 * DAY).map((s) => Math.log(idx(s)));
    const c = contrast(recent, before);
    if (c) verdicts.push({ scope, factor: c.factor, sure: c.sure, n: c.n });
  }
  return { windows, verdicts };
}

// ── What the best posts have in common ──────────────────────────────────────

export interface SharedTrait {
  label: string;
  /** share of the best posts that have it, percent */
  topPct: number;
  /** share of all other settled posts that have it, percent */
  restPct: number;
}

export interface BestDna {
  topN: number;
  restN: number;
  traits: SharedTrait[];
}

function traitsOf(p: SocialPost): string[] {
  const out = [KIND_LABELS[p.kind]];
  if (p.durationS) out.push(t("Länge {label}", { label: LENGTH_LABELS[lengthBucket(p.durationS)] }));
  out.push(t("Veröffentlicht {part}", { part: DAYPART_LABELS[daypartOf(berlinTime(p.publishedAt).hour)] }));
  for (const f of hookFeatures(p)) out.push(HOOK_LABELS[f]);
  return out;
}

/**
 * Traits that many of the best 25 % of posts share and the others rarely have.
 * This is a description of the best posts, not a proof: the proven patterns
 * live in the findings. It needs 12 settled posts so the top group has 3.
 */
export function bestDna(ins: SocialInsights): BestDna | null {
  const settled = ins.stats.filter((s) => s.index !== null).sort((a, b) => idx(b) - idx(a));
  if (settled.length < 12) return null;
  const k = Math.max(3, Math.round(settled.length / 4));
  const top = settled.slice(0, k);
  const rest = settled.slice(k);
  const count = (list: PostStats[]) => {
    const m = new Map<string, number>();
    for (const s of list) for (const tr of new Set(traitsOf(s.post))) m.set(tr, (m.get(tr) ?? 0) + 1);
    return m;
  };
  const a = count(top);
  const b = count(rest);
  const traits = [...a]
    .map(([label, n]) => ({ label, topPct: (n / top.length) * 100, restPct: ((b.get(label) ?? 0) / rest.length) * 100 }))
    .filter((x) => x.topPct >= 60 && x.topPct - x.restPct >= 25)
    .sort((x, y) => y.topPct - y.restPct - (x.topPct - x.restPct));
  return { topN: top.length, restN: rest.length, traits: traits.slice(0, 6) };
}

// ── Feedback on his own posts ───────────────────────────────────────────────

export interface FeedbackItem {
  id: string;
  /** good = keep doing, bad = fix, todo = do next, info = observation */
  tone: "good" | "bad" | "todo" | "info";
  title: string;
  text: string;
  /** what the statement rests on, in words (posts counted) */
  basis: string;
  posts?: { platform: Platform; id: string }[];
}

const ref = (s: PostStats) => ({ platform: s.post.platform, id: s.post.id });
const indexWord = (i: number) => (i >= 1 ? t("{f}× so viele Aufrufe wie üblich", { f: fmt(i, 1) }) : t("nur {p} % der üblichen Aufrufe", { p: fmt(i * 100) }));

function reasonLine(s: PostStats, all: PostStats[], tone: "good" | "bad", max = 2): string {
  const r = postReasons(s, all).filter((x) => x.tone === tone).slice(0, max);
  return r.map((x) => x.text).join("; ");
}

/** Steepest loss of audience on the median YouTube curve, as the share of the video where it happens. */
function steepestDrop(curves: number[][]): { from: number; to: number; lost: number } | null {
  if (curves.length < 5) return null;
  const med = Array.from({ length: 21 }, (_, i) => median(curves.map((c) => c[i] ?? 0)) ?? 0);
  let best: { from: number; to: number; lost: number } | null = null;
  // The first 5 % step is the swipe-away at the very start, reported on its own.
  for (let i = 1; i < 20; i++) {
    const lost = med[i] - med[i + 1];
    if (!best || lost > best.lost) best = { from: i * 5, to: (i + 1) * 5, lost };
  }
  return best && best.lost > 0.02 ? best : null;
}

export function personalFeedback(data: SocialData, ins: SocialInsights, now = Date.now()): FeedbackItem[] {
  const out: FeedbackItem[] = [];
  const stats = ins.stats;
  const settled = stats.filter((s) => s.index !== null);
  const byDate = [...stats].sort((a, b) => b.post.publishedAt - a.post.publishedAt);

  // 1. The newest post, judged fairly or announced as too young.
  const newest = byDate[0];
  if (newest) {
    const hours = ageHours(newest.post, now);
    if (!newest.mature) {
      out.push({
        id: "newest:young",
        tone: "info",
        title: t("Dein neuester Beitrag ist noch zu frisch"),
        text: t("{title} auf {platform} ist erst {h} Stunden alt. Die Plattformen verteilen ein Video über Tage; ein Urteil gibt es nach 72 Stunden, bis dahin sagt die Zahl noch nichts.", { title: quote(newest.post), platform: PLATFORM_NAMES[newest.post.platform], h: Math.max(1, Math.round(hours)) }),
        basis: t("Beiträge unter 72 Stunden zählen in keinem Vergleich"),
        posts: [ref(newest)],
      });
    }
  }
  const lastSettled = [...settled].sort((a, b) => b.post.publishedAt - a.post.publishedAt).slice(0, 3);
  if (lastSettled.length && settled.length >= TREND_POSTS + 1) {
    const s = lastSettled[0];
    const good = idx(s) >= 1;
    const reasons = reasonLine(s, stats, good ? "good" : "bad");
    out.push({
      id: "latest",
      tone: idx(s) >= 1.25 ? "good" : idx(s) <= 0.8 ? "bad" : "info",
      title: t("Dein letzter ausgewerteter Beitrag"),
      text:
        `${t("{title} auf {platform}: {word} (verglichen mit deinem typischen Beitrag dieser Plattform und Form).", { title: quote(s.post), platform: PLATFORM_NAMES[s.post.platform], word: indexWord(idx(s)) })}` +
        (reasons ? ` ${good ? t("Das hat getragen:") : t("Das hat gebremst:")} ${reasons}.` : "") +
        (lastSettled.length > 1 ? ` ${t("Die drei letzten zusammen: {list}.", { list: lastSettled.map((x) => `×${fmt(idx(x), 1)}`).join(", ") })}` : ""),
      basis: t("Vergleich mit {n} ausgewerteten Beiträgen", { n: settled.length }),
      posts: lastSettled.map(ref),
    });
  }

  // 2. Best post and what to copy from it.
  if (settled.length >= MIN_POSTS) {
    const best = [...settled].sort((a, b) => idx(b) - idx(a))[0];
    const why = reasonLine(best, stats, "good", 3);
    const traits = traitsOf(best.post).slice(0, 4).join(", ");
    out.push({
      id: "best",
      tone: "good",
      title: t("Dein stärkster Beitrag"),
      text:
        `${t("{title} auf {platform}: {word}.", { title: quote(best.post), platform: PLATFORM_NAMES[best.post.platform], word: indexWord(idx(best)) })}` +
        (why ? ` ${t("Das hat getragen:")} ${why}.` : "") +
        ` ${t("Merkmale: {traits}. Ein Einzelfall belegt kein Muster, aber dies ist die Vorlage für einen Nachbau mit einem neuen Thema.", { traits })}`,
      basis: t("bester von {n} ausgewerteten Beiträgen", { n: settled.length }),
      posts: [ref(best)],
    });
  }

  // 3. Weakest of the recent posts.
  const recentSettled = settled.filter((s) => now - s.post.publishedAt <= 60 * DAY);
  if (recentSettled.length >= TREND_POSTS + 2) {
    const weak = [...recentSettled].sort((a, b) => idx(a) - idx(b))[0];
    if (idx(weak) <= 0.6) {
      const why = reasonLine(weak, stats, "bad", 3);
      out.push({
        id: "weak",
        tone: "bad",
        title: t("Schwächster Beitrag der letzten 60 Tage"),
        text: `${t("{title} auf {platform}: {word}.", { title: quote(weak.post), platform: PLATFORM_NAMES[weak.post.platform], word: indexWord(idx(weak)) })}${why ? ` ${t("Das hat gebremst:")} ${why}.` : ""} ${t("Merkmale: {traits}.", { traits: traitsOf(weak.post).slice(0, 4).join(", ") })}`,
        basis: t("schwächster von {n} Beiträgen der letzten 60 Tage", { n: recentSettled.length }),
        posts: [ref(weak)],
      });
    }
  }

  // 4. Rhythm: gaps per platform against his own usual gap.
  for (const platform of PLATFORMS) {
    const list = byDate.filter((s) => s.post.platform === platform).map((s) => s.post.publishedAt);
    if (list.length < 6) continue;
    const gaps = list.slice(0, -1).map((v, i) => (v - list[i + 1]) / DAY);
    const usual = median(gaps.slice(0, 20)) as number;
    const since = (now - list[0]) / DAY;
    if (usual > 0 && since >= Math.max(3, usual * 2.5)) {
      out.push({
        id: `rhythm:${platform}`,
        tone: "bad",
        title: t("Auf {platform} ist es still geworden", { platform: PLATFORM_NAMES[platform] }),
        text: t("Dein letzter Beitrag dort ist {d} Tage her. Sonst postest du dort etwa alle {u} Tage. Lange Pausen kosten Reichweite, weil die Plattform deinen Kanal weniger ausspielt.", { d: Math.floor(since), u: fmt(usual, 1) }),
        basis: t("typischer Abstand aus deinen letzten {n} Beiträgen dort", { n: Math.min(gaps.length, 20) + 1 }),
      });
    }
  }

  // 5. Where viewers leave (YouTube retention curve).
  const curves = stats.filter((s) => s.mature && s.post.retention && familyOf(s.post.kind) === "shortform").map((s) => s.post.retention as number[]);
  const drop = steepestDrop(curves);
  if (drop) {
    const secs = median(stats.filter((s) => s.post.retention && s.post.durationS && familyOf(s.post.kind) === "shortform").map((s) => s.post.durationS as number));
    const at = secs ? ` ${t("Bei {s} Sekunden Länge sind das etwa die Sekunden {a} bis {b}.", { s: fmt(secs), a: fmt((drop.from / 100) * secs), b: fmt((drop.to / 100) * secs) })}` : "";
    out.push({
      id: "drop",
      tone: "bad",
      title: t("Hier gehen dir auf YouTube die meisten Zuschauer verloren"),
      text: t("Bei deinen Shorts verlierst du zwischen {from} % und {to} % der Laufzeit den größten Teil des Publikums ({lost} Prozentpunkte).", { from: drop.from, to: drop.to, lost: fmt(drop.lost * 100) }) + at + ` ${t("Schau dir an, was dort in deinen Videos passiert (Erklärpause, Wiederholung, schwacher Zug) und kürze oder tausche die Stelle.")}`,
      basis: t("mittlere Bindungskurve von {n} Shorts", { n: curves.length }),
    });
  }
  const at3 = nums(stats.filter((s) => s.mature && s.post.retention && s.post.durationS).map((s) => retentionAt(s.post, 3)));
  if (at3.length >= MIN_POSTS && (median(at3) as number) < 0.7) {
    out.push({
      id: "start",
      tone: "bad",
      title: t("Der Einstieg verliert auf YouTube Zuschauer"),
      text: t("Nach 3 Sekunden schauen im Mittel nur noch {p} % deiner Zuschauer. Die Pointe oder die Frage muss im ersten Bild stehen.", { p: fmt((median(at3) as number) * 100) }),
      basis: t("Kurve von {n} Videos", { n: at3.length }),
    });
  }

  // 6. Which post brought followers.
  const withFollowers = settled.filter((s) => s.post.followersGained !== null && (s.post.views ?? 0) >= 200);
  if (withFollowers.length >= MIN_POSTS) {
    const perK = (s: PostStats) => ((s.post.followersGained as number) / (s.post.views as number)) * 1000;
    const typical = median(withFollowers.map(perK)) as number;
    const top = [...withFollowers].sort((a, b) => perK(b) - perK(a))[0];
    if (perK(top) >= typical * 2 && perK(top) > 0)
      out.push({
        id: "followers",
        tone: "good",
        title: t("Dieser Beitrag hat überdurchschnittlich Follower gebracht"),
        text: t("{title} auf {platform} gewann {a} Follower je 1000 Aufrufe, üblich sind {b}. Aufrufe und Follower sind zweierlei: Dieses Thema bringt Menschen, die bleiben.", { title: quote(top.post), platform: PLATFORM_NAMES[top.post.platform], a: fmt(perK(top), 1), b: fmt(typical, 1) }),
        basis: t("Vergleich mit {n} Beiträgen, die Follower melden", { n: withFollowers.length }),
        posts: [ref(top)],
      });
  }

  // 7. The recipe for the next post, only from proven findings.
  const sure = (f: Finding) => f.strength === "sure" && f.tone === "good" && f.advice;
  const recipeAreas: Finding["area"][] = ["format", "length", "time", "hook", "hashtag"];
  const recipe = ins.findings.filter((f) => sure(f) && recipeAreas.includes(f.area));
  if (recipe.length)
    out.push({
      id: "recipe",
      tone: "todo",
      title: t("Rezept für deinen nächsten Beitrag"),
      text: recipe.slice(0, 5).map((f) => f.advice).join(" "),
      basis: t("{k} belegte Muster aus {n} ausgewerteten Beiträgen", { k: Math.min(recipe.length, 5), n: ins.settled }),
    });

  // 8. Experiments: unproven gaps with the number of posts still needed.
  const trends = ins.findings.filter((f) => f.strength === "trend" && f.n && recipeAreas.includes(f.area) && f.tone !== "info" && f.factor !== undefined);
  for (const f of trends.slice(0, 3)) {
    const need = Math.max(1, MIN_POSTS - Math.min(...(f.n as [number, number])));
    out.push({
      id: `try:${f.id}`,
      tone: "todo",
      title: t("Experiment: {title}", { title: f.title }),
      text: t("{detail}. Das ist noch nicht belegt. Teste es bewusst: etwa {k} weitere Beiträge mit diesem Merkmal (und genug ohne) entscheiden, ob es echt ist.", { detail: f.detail, k: need }),
      basis: t("nur ein Hinweis, Mindestzahl je Seite: {min} Beiträge", { min: MIN_POSTS }),
    });
  }

  // 9. Platform focus.
  const rows = platformCompare(data, ins, now).filter((r) => r.settled >= MIN_POSTS && r.followersPerK !== null);
  if (rows.length >= 2) {
    const sorted = [...rows].sort((a, b) => (b.followersPerK as number) - (a.followersPerK as number));
    if ((sorted[0].followersPerK as number) >= (sorted[1].followersPerK as number) * 1.5)
      out.push({
        id: "platform:followers",
        tone: "info",
        title: t("{platform} macht aus Aufrufen am ehesten Follower", { platform: PLATFORM_NAMES[sorted[0].platform] }),
        text: t("Dort kommen {a} neue Follower auf 1000 Aufrufe, auf {other} sind es {b}. TikTok liefert diese Zahl nicht und fehlt deshalb im Vergleich.", { a: fmt(sorted[0].followersPerK as number, 1), other: PLATFORM_NAMES[sorted[1].platform], b: fmt(sorted[1].followersPerK as number, 1) }),
        basis: t("{n} Beiträge der letzten 90 Tage mit Follower-Zahl", { n: sum(sorted.map((r) => r.settled)) }),
      });
  }

  // 10. Not enough data yet: say exactly what is missing.
  if (settled.length < MIN_POSTS * 2)
    out.push({
      id: "data",
      tone: "info",
      title: t("Noch zu wenig Daten für belegte Aussagen"),
      text: t("Ausgewertet sind {n} Beiträge. Für belegte Muster braucht jede Vergleichsgruppe mindestens {min} Beiträge, praktisch also etwa {total} Beiträge insgesamt. Bis dahin gibt dir dieser Bereich Beobachtungen zu einzelnen Beiträgen statt Regeln.", { n: settled.length, min: MIN_POSTS, total: MIN_POSTS * 2 }),
      basis: t("Beiträge unter 72 Stunden zählen noch nicht"),
    });
  return out;
}
