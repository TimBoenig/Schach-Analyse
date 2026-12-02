// Conclusions from the posts: what works, what does not, and which patterns
// (length, format, posting time, first line, hashtags, retention) stand out.
//
// The same evidence rules as the chess advice apply (domain/profile/evidence):
// a finding needs enough posts on both sides AND a gap that chance alone would
// rarely produce. Posts are compared on the log of their performance index, so
// one viral outlier cannot carry a whole group. Gaps that are large but not yet
// proven are kept apart as "trends" and are never phrased as advice.
import { meansDiffer, Z95, Z_MULTI } from "../profile/evidence";
import { locale, t } from "../../i18n";
import {
  berlinTime,
  DAYPARTS,
  daypartOf,
  familyOf,
  hashtags,
  HOOK_FEATURES,
  hookFeatures,
  LENGTH_BUCKETS,
  lengthBucket,
  median,
  postStats,
  type Daypart,
  type HookFeature,
  type LengthBucket,
  type PostStats,
} from "./metrics";
import { PLATFORM_NAMES, PLATFORMS, type Platform, type PostKind, type SocialData, type SocialPost } from "./types";

/** Settled posts per side before a gap counts as proven. */
export const MIN_POSTS = 6;
/** Posts per side before a gap is even mentioned as a trend. */
export const TREND_POSTS = 3;
/** A trend must be at least this big (×1.3 or ÷1.3). */
const TREND_FACTOR = 1.3;
/** Posts before a correlation (e.g. retention ↔ views) is tested. */
export const MIN_CORR_POSTS = 8;

export type Area = "format" | "length" | "time" | "hook" | "hashtag" | "retention" | "engagement" | "platform";

export interface Finding {
  id: string;
  area: Area;
  tone: "good" | "bad" | "info";
  /** sure = passed the evidence check; trend = big gap, not yet proven */
  strength: "sure" | "trend";
  title: string;
  detail: string;
  /** what to do about it (only on sure findings) */
  advice?: string;
  /** group ÷ rest (performance index, geometric means) */
  factor?: number;
  /** posts in the group and in the rest */
  n?: [number, number];
}

export interface GroupStat {
  key: string;
  label: string;
  n: number;
  /** geometric mean of the performance index; null without settled posts */
  index: number | null;
  /** the gap to the rest is proven */
  sure: boolean;
}

export interface PostReason {
  tone: "good" | "bad";
  text: string;
}

export interface CrossPost {
  title: string;
  posts: PostStats[];
}

export interface SocialInsights {
  stats: PostStats[];
  findings: Finding[];
  lengths: GroupStat[];
  weekdays: GroupStat[];
  dayparts: GroupStat[];
  /** weekday × daypart: geometric mean index and post count */
  heat: { weekday: number; daypart: Daypart; n: number; index: number | null }[];
  hooks: { feature: HookFeature; label: string; with: GroupStat; without: GroupStat }[];
  tags: GroupStat[];
  kinds: { platform: Platform; kind: PostKind; label: string; n: number; medianViews: number | null; engagement: number | null }[];
  top: PostStats[];
  flop: PostStats[];
  cross: CrossPost[];
  /** settled posts with an index (the base of every comparison) */
  settled: number;
}

export const KIND_LABELS: Record<PostKind, string> = {
  short: t("Shorts"),
  video: t("Lange Videos"),
  reel: t("Reels"),
  image: t("Bilder"),
  carousel: t("Karussells"),
  clip: t("TikTok-Videos"),
};

export const LENGTH_LABELS: Record<LengthBucket, string> = {
  s15: t("bis 15 s"),
  s30: t("16–30 s"),
  s60: t("31–60 s"),
  s180: t("1–3 Min."),
  m10: t("3–10 Min."),
  long: t("über 10 Min."),
};

export const WEEKDAY_SHORT = [t("Mo"), t("Di"), t("Mi"), t("Do"), t("Fr"), t("Sa"), t("So")];
const WEEKDAY_ADV = [t("montags"), t("dienstags"), t("mittwochs"), t("donnerstags"), t("freitags"), t("samstags"), t("sonntags")];

export const DAYPART_LABELS: Record<Daypart, string> = {
  morning: t("morgens (6–11 Uhr)"),
  noon: t("mittags (11–15 Uhr)"),
  afternoon: t("nachmittags (15–18 Uhr)"),
  evening: t("abends (18–22 Uhr)"),
  night: t("nachts (22–6 Uhr)"),
};

export const HOOK_LABELS: Record<HookFeature, string> = {
  question: t("Frage im Titel"),
  number: t("Zahl im Titel"),
  you: t("Direkte Ansprache (du, you)"),
  short: t("Kurzer Titel (bis 40 Zeichen)"),
  caps: t("Wort in GROSSBUCHSTABEN"),
  emoji: t("Emoji im Titel"),
  warning: t("Warnung im Titel (nie, Falle, Fehler …)"),
  manyTags: t("5 oder mehr Hashtags"),
};

const mean = (xs: number[]) => xs.reduce((s, v) => s + v, 0) / xs.length;
const logIndex = (xs: PostStats[]) => xs.filter((s) => s.index !== null).map((s) => Math.log(s.index as number));
const geo = (ls: number[]) => (ls.length ? Math.exp(mean(ls)) : null);

export function formatFactor(f: number): string {
  const v = f >= 1 ? f : 1 / f;
  return new Intl.NumberFormat(locale(), { maximumFractionDigits: v >= 10 ? 0 : 1, minimumFractionDigits: v >= 10 ? 0 : 1 }).format(v);
}

const fmt = (v: number, digits = 0) => new Intl.NumberFormat(locale(), { maximumFractionDigits: digits }).format(v);

interface Contrast {
  factor: number;
  sure: boolean;
  n: [number, number];
}

/** Gap between a group and the rest, or null when it is neither proven nor big enough to mention. */
export function contrast(group: number[], rest: number[], z = Z95): Contrast | null {
  if (group.length < TREND_POSTS || rest.length < TREND_POSTS) return null;
  const factor = Math.exp(mean(group) - mean(rest));
  const sure = meansDiffer(group, rest, z, MIN_POSTS);
  if (!sure && Math.abs(Math.log(factor)) < Math.log(TREND_FACTOR)) return null;
  return { factor, sure, n: [group.length, rest.length] };
}

/** Pearson correlation and whether it is beyond chance (t test, df = n - 2). */
export function correlation(xs: number[], ys: number[]): { r: number; sure: boolean } | null {
  const n = xs.length;
  if (n < MIN_CORR_POSTS || ys.length !== n) return null;
  const mx = mean(xs);
  const my = mean(ys);
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my);
    sxx += (xs[i] - mx) ** 2;
    syy += (ys[i] - my) ** 2;
  }
  if (sxx === 0 || syy === 0) return null;
  const r = sxy / Math.sqrt(sxx * syy);
  const tStat = Math.abs(r) * Math.sqrt((n - 2) / Math.max(1e-9, 1 - r * r));
  // Two-sided 95 % critical value of Student's t, close enough for df >= 6.
  const crit = 1.96 + 2.4 / (n - 2);
  return { r, sure: tStat >= crit };
}

function groupsOf<K extends string | number>(stats: PostStats[], key: (s: PostStats) => K | null): Map<K, PostStats[]> {
  const out = new Map<K, PostStats[]>();
  for (const s of stats) {
    const k = key(s);
    if (k === null) continue;
    out.set(k, [...(out.get(k) ?? []), s]);
  }
  return out;
}

function groupStat(key: string, label: string, members: PostStats[], all: PostStats[], z: number): GroupStat {
  const inside = logIndex(members);
  const rest = logIndex(all.filter((s) => !members.includes(s)));
  return { key, label, n: inside.length, index: geo(inside), sure: Boolean(contrast(inside, rest, z)?.sure) };
}

function finding(id: string, area: Area, c: Contrast, title: string, detail: string, advice?: string): Finding {
  return { id, area, tone: c.factor >= 1 ? "good" : "bad", strength: c.sure ? "sure" : "trend", title, detail, advice: c.sure ? advice : undefined, factor: c.factor, n: c.n };
}

const gapDetail = (c: Contrast) =>
  t("{f}× {dir} als der Rest ({a} gegen {b} Beiträge)", { f: formatFactor(c.factor), dir: c.factor >= 1 ? t("mehr Aufrufe") : t("weniger Aufrufe"), a: c.n[0], b: c.n[1] });

/** Compares each group with all other settled posts; several groups at once need the stricter Z_MULTI. */
function groupFindings(
  settled: PostStats[],
  groups: Map<string, PostStats[]>,
  area: Area,
  label: (k: string) => string,
  advice: (k: string, good: boolean) => string,
): Finding[] {
  const z = groups.size > 2 ? Z_MULTI : Z95;
  const out: Finding[] = [];
  for (const [k, members] of groups) {
    const c = contrast(logIndex(members), logIndex(settled.filter((s) => !members.includes(s))), z);
    if (!c) continue;
    const good = c.factor >= 1;
    out.push(finding(`${area}:${k}`, area, c, good ? t("{label} läuft besser", { label: label(k) }) : t("{label} läuft schwächer", { label: label(k) }), gapDetail(c), advice(k, good)));
  }
  return out;
}

/** Same video posted on several platforms: matched by the start of the title and a publishing date within 3 days. */
export function crossPosts(stats: PostStats[]): CrossPost[] {
  const norm = (p: SocialPost) =>
    (p.title || p.caption)
      .toLowerCase()
      .replace(/#[\p{L}\p{N}_]+/gu, "")
      .replace(/[^\p{L}\p{N} ]/gu, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 28);
  const used = new Set<PostStats>();
  const out: CrossPost[] = [];
  for (const s of stats) {
    if (used.has(s) || s.post.views === null) continue;
    const key = norm(s.post);
    if (key.length < 12) continue;
    const twins = stats.filter(
      (o) => o !== s && !used.has(o) && o.post.platform !== s.post.platform && o.post.views !== null && norm(o.post) === key && Math.abs(o.post.publishedAt - s.post.publishedAt) <= 3 * 86_400_000,
    );
    const byPlatform = new Map<Platform, PostStats>([[s.post.platform, s]]);
    for (const o of twins) if (!byPlatform.has(o.post.platform)) byPlatform.set(o.post.platform, o);
    if (byPlatform.size < 2) continue;
    for (const o of byPlatform.values()) used.add(o);
    out.push({ title: s.post.title || s.post.caption.split("\n")[0], posts: [...byPlatform.values()].sort((a, b) => (b.post.views ?? 0) - (a.post.views ?? 0)) });
  }
  return out;
}

/** Why one post did well or badly: its own numbers against the typical post of its platform. */
export function postReasons(s: PostStats, all: PostStats[]): PostReason[] {
  const peers = all.filter((o) => o.mature && o.post.platform === s.post.platform && o !== s);
  const checks: { v: number | null; pick: (o: PostStats) => number | null; text: (v: string, m: string) => string; digits: number }[] = [
    { v: s.stayed, pick: (o) => o.stayed, text: (v, m) => t("{v} % blieben nach dem Einstieg dran (sonst {m} %)", { v, m }), digits: 0 },
    { v: s.completion, pick: (o) => o.completion, text: (v, m) => t("im Schnitt {v} % angesehen (sonst {m} %)", { v, m }), digits: 0 },
    { v: s.sharesPerK, pick: (o) => o.sharesPerK, text: (v, m) => t("{v} geteilt je 1000 Aufrufe (sonst {m})", { v, m }), digits: 1 },
    { v: s.savesPerK, pick: (o) => o.savesPerK, text: (v, m) => t("{v} gespeichert je 1000 Aufrufe (sonst {m})", { v, m }), digits: 1 },
    { v: s.commentsPerK, pick: (o) => o.commentsPerK, text: (v, m) => t("{v} Kommentare je 1000 Aufrufe (sonst {m})", { v, m }), digits: 1 },
    { v: s.engagement, pick: (o) => o.engagement, text: (v, m) => t("Interaktionsrate {v} % (sonst {m} %)", { v, m }), digits: 1 },
  ];
  const out: (PostReason & { weight: number })[] = [];
  for (const c of checks) {
    if (c.v === null) continue;
    const m = median(peers.map(c.pick).filter((x): x is number => x !== null));
    if (m === null || m <= 0) continue;
    const r = c.v / m;
    if (r >= 1.25 || r <= 0.8) out.push({ tone: r >= 1 ? "good" : "bad", text: c.text(fmt(c.v, c.digits), fmt(m, c.digits)), weight: Math.abs(Math.log(r)) });
  }
  return out.sort((a, b) => b.weight - a.weight).map(({ tone, text }) => ({ tone, text }));
}

/** Facts about a post that the patterns are built from (length, time, first line). */
export function postTraits(p: SocialPost): string[] {
  const { weekday, hour } = berlinTime(p.publishedAt);
  const out = [`${WEEKDAY_SHORT[weekday]}, ${DAYPART_LABELS[daypartOf(hour)]}`];
  if (p.durationS) out.push(LENGTH_LABELS[lengthBucket(p.durationS)]);
  for (const f of hookFeatures(p)) out.push(HOOK_LABELS[f]);
  return out;
}

export function analyse(data: SocialData, now = Date.now()): SocialInsights {
  const stats = postStats(data.posts, now);
  const settled = stats.filter((s) => s.index !== null);
  const findings: Finding[] = [];

  // Format: raw views within one platform (the index already evens out the form).
  const kinds: SocialInsights["kinds"] = [];
  for (const platform of PLATFORMS) {
    const mine = stats.filter((s) => s.mature && s.post.platform === platform && s.post.views !== null);
    const byKind = groupsOf(mine, (s) => s.post.kind);
    for (const [kind, members] of byKind) {
      const eng = members.map((s) => s.engagement).filter((x): x is number => x !== null);
      kinds.push({ platform, kind, label: KIND_LABELS[kind], n: members.length, medianViews: median(members.map((s) => s.post.views as number)), engagement: median(eng) });
    }
    if (byKind.size < 2) continue;
    const z = byKind.size > 2 ? Z_MULTI : Z95;
    for (const [kind, members] of byKind) {
      const lv = (xs: PostStats[]) => xs.map((s) => Math.log(Math.max(1, s.post.views as number)));
      const c = contrast(lv(members), lv(mine.filter((s) => !members.includes(s))), z);
      if (!c) continue;
      const good = c.factor >= 1;
      findings.push(
        finding(
          `format:${platform}:${kind}`,
          "format",
          c,
          good ? t("{kind} sind auf {platform} deine Reichweiten-Bringer", { kind: KIND_LABELS[kind], platform: PLATFORM_NAMES[platform] }) : t("{kind} bringen auf {platform} wenig Reichweite", { kind: KIND_LABELS[kind], platform: PLATFORM_NAMES[platform] }),
          gapDetail(c),
          good ? t("Setz auf {platform} stärker auf {kind}.", { platform: PLATFORM_NAMES[platform], kind: KIND_LABELS[kind] }) : t("Prüfe, ob sich {kind} auf {platform} lohnen, oder mach sie anders.", { platform: PLATFORM_NAMES[platform], kind: KIND_LABELS[kind] }),
        ),
      );
    }
  }

  // Length (only where the platform reports it).
  const byLength = groupsOf(settled, (s) => (s.post.durationS ? lengthBucket(s.post.durationS) : null));
  const lengths = LENGTH_BUCKETS.filter((b) => byLength.has(b)).map((b) => groupStat(b, LENGTH_LABELS[b], byLength.get(b) ?? [], settled, byLength.size > 2 ? Z_MULTI : Z95));
  findings.push(
    ...groupFindings(
      settled.filter((s) => s.post.durationS),
      byLength as Map<string, PostStats[]>,
      "length",
      (k) => t("Länge {label}", { label: LENGTH_LABELS[k as LengthBucket] }),
      (k, good) => (good ? t("Plane mehr Videos mit {label} Länge.", { label: LENGTH_LABELS[k as LengthBucket] }) : t("Videos mit {label} Länge eher kürzen oder anders aufbauen.", { label: LENGTH_LABELS[k as LengthBucket] })),
    ),
  );

  // Posting time (Berlin).
  const when = new Map(stats.map((s) => [s, berlinTime(s.post.publishedAt)]));
  const byWeekday = groupsOf(settled, (s) => String(when.get(s)?.weekday));
  const byDaypart = groupsOf(settled, (s) => daypartOf(when.get(s)?.hour ?? 0));
  const weekdays = [0, 1, 2, 3, 4, 5, 6].map((d) => groupStat(String(d), WEEKDAY_SHORT[d], byWeekday.get(String(d)) ?? [], settled, Z_MULTI));
  const dayparts = DAYPARTS.map((d) => groupStat(d, DAYPART_LABELS[d], byDaypart.get(d) ?? [], settled, Z_MULTI));
  findings.push(
    ...groupFindings(settled, byWeekday, "time", (k) => t("Veröffentlichen {day}", { day: WEEKDAY_ADV[Number(k)] }), (k, good) => (good ? t("Veröffentliche öfter {day}.", { day: WEEKDAY_ADV[Number(k)] }) : t("Wichtige Videos lieber nicht {day} veröffentlichen.", { day: WEEKDAY_ADV[Number(k)] }))),
    ...groupFindings(settled, byDaypart, "time", (k) => t("Veröffentlichen {part}", { part: DAYPART_LABELS[k as Daypart] }), (k, good) => (good ? t("Veröffentliche öfter {part}.", { part: DAYPART_LABELS[k as Daypart] }) : t("Wichtige Videos lieber nicht {part} veröffentlichen.", { part: DAYPART_LABELS[k as Daypart] }))),
  );
  const heat: SocialInsights["heat"] = [];
  for (let wd = 0; wd < 7; wd++)
    for (const dp of DAYPARTS) {
      const members = settled.filter((s) => when.get(s)?.weekday === wd && daypartOf(when.get(s)?.hour ?? 0) === dp);
      heat.push({ weekday: wd, daypart: dp, n: members.length, index: geo(logIndex(members)) });
    }

  // The first line.
  const hooks: SocialInsights["hooks"] = [];
  const features = new Map(stats.map((s) => [s, hookFeatures(s.post)]));
  for (const f of HOOK_FEATURES) {
    const yes = settled.filter((s) => features.get(s)?.has(f));
    const no = settled.filter((s) => !features.get(s)?.has(f));
    if (!yes.length || !no.length) continue;
    hooks.push({ feature: f, label: HOOK_LABELS[f], with: groupStat(`${f}:1`, HOOK_LABELS[f], yes, settled, Z95), without: groupStat(`${f}:0`, HOOK_LABELS[f], no, settled, Z95) });
    // Eight features are tested at once, so the stricter bar applies.
    const c = contrast(logIndex(yes), logIndex(no), Z_MULTI);
    if (!c) continue;
    const good = c.factor >= 1;
    findings.push(finding(`hook:${f}`, "hook", c, good ? t("{label} zieht", { label: HOOK_LABELS[f] }) : t("{label} bremst", { label: HOOK_LABELS[f] }), gapDetail(c), good ? t("Nutze im Einstieg öfter: {label}.", { label: HOOK_LABELS[f] }) : t("Weniger davon im Einstieg: {label}.", { label: HOOK_LABELS[f] })));
  }

  // Hashtags used often enough to compare.
  const tagGroups = new Map<string, PostStats[]>();
  for (const s of settled) for (const tag of hashtags(s.post)) tagGroups.set(tag, [...(tagGroups.get(tag) ?? []), s]);
  const frequent = [...tagGroups].filter(([, m]) => m.length >= TREND_POSTS && m.length < settled.length);
  const tags = frequent.map(([tag, m]) => groupStat(tag, tag, m, settled, Z_MULTI)).sort((a, b) => (b.index ?? 0) - (a.index ?? 0));
  findings.push(
    // i18n: area id
    ...groupFindings(settled, new Map(frequent), "hashtag", (k) => t("Hashtag {tag}", { tag: k }), (k, good) => (good ? t("{tag} weiter nutzen.", { tag: k }) : t("{tag} bringt dir nichts: weglassen.", { tag: k }))),
  );

  // Retention and engagement against reach.
  const corr = (pick: (s: PostStats) => number | null) => {
    const pairs = settled.map((s) => [pick(s), Math.log(s.index as number)] as const).filter((p): p is readonly [number, number] => p[0] !== null);
    return { c: correlation(pairs.map((p) => p[0]), pairs.map((p) => p[1])), n: pairs.length };
  };
  const stayedCorr = corr((s) => s.stayed);
  if (stayedCorr.c && stayedCorr.c.r >= 0.3)
    findings.push({
      id: "retention:hook",
      area: "retention",
      tone: "info",
      strength: stayedCorr.c.sure ? "sure" : "trend",
      title: t("Der Einstieg entscheidet über die Reichweite"),
      detail: t("Je mehr Zuschauer nach den ersten Sekunden dranbleiben, desto mehr Aufrufe (Zusammenhang r = {r} über {n} Beiträge).", { r: fmt(stayedCorr.c.r, 2), n: stayedCorr.n }),
      advice: stayedCorr.c.sure ? t("Arbeite zuerst an den ersten 3 Sekunden: Pointe oder Frage sofort zeigen, kein langsames Intro.") : undefined,
    });
  const completionCorr = corr((s) => s.completion);
  if (completionCorr.c && completionCorr.c.r >= 0.3)
    findings.push({
      id: "retention:completion",
      area: "retention",
      tone: "info",
      strength: completionCorr.c.sure ? "sure" : "trend",
      title: t("Zu Ende geschaute Videos werden weiter ausgespielt"),
      detail: t("Videos, die zu einem größeren Teil angesehen werden, bekommen mehr Aufrufe (r = {r}, {n} Beiträge).", { r: fmt(completionCorr.c.r, 2), n: completionCorr.n }),
      advice: completionCorr.c.sure ? t("Kürzer schneiden und die Auflösung ans Ende legen, damit man bis zum Schluss schaut.") : undefined,
    });
  const sharesCorr = corr((s) => s.sharesPerK);
  if (sharesCorr.c && sharesCorr.c.r >= 0.3)
    findings.push({
      id: "engagement:shares",
      area: "engagement",
      tone: "info",
      strength: sharesCorr.c.sure ? "sure" : "trend",
      title: t("Geteilte Videos wachsen"),
      detail: t("Beiträge, die oft geteilt werden, erreichen deutlich mehr Menschen (r = {r}, {n} Beiträge).", { r: fmt(sharesCorr.c.r, 2), n: sharesCorr.n }),
      advice: sharesCorr.c.sure ? t("Gib einen Grund zum Weiterschicken: eine Falle für Freunde, ein Rätsel, ein Fehler, den jeder kennt.") : undefined,
    });
  // Shorter videos are watched to a larger part (length ↔ completion, short form only).
  const short = stats.filter((s) => s.mature && familyOf(s.post.kind) === "shortform" && s.completion !== null && s.post.durationS);
  const lenCorr = correlation(
    short.map((s) => s.post.durationS as number),
    short.map((s) => s.completion as number),
  );
  if (lenCorr && lenCorr.r <= -0.3)
    findings.push({
      id: "retention:length",
      area: "retention",
      tone: "info",
      strength: lenCorr.sure ? "sure" : "trend",
      title: t("Kürzere Clips werden eher zu Ende geschaut"),
      detail: t("Bei deinen Kurzvideos sinkt der angesehene Anteil mit der Länge (r = {r}, {n} Clips).", { r: fmt(lenCorr.r, 2), n: short.length }),
      advice: lenCorr.sure ? t("Kurzvideos straff halten: jede Sekunde ohne neue Information kostet Zuschauer.") : undefined,
    });

  // Same video on several platforms.
  const cross = crossPosts(stats.filter((s) => s.mature));
  const wins = new Map<Platform, number>();
  for (const c of cross) wins.set(c.posts[0].post.platform, (wins.get(c.posts[0].post.platform) ?? 0) + 1);
  const best = [...wins].sort((a, b) => b[1] - a[1])[0];
  if (best && cross.length >= TREND_POSTS) {
    const share = best[1] / cross.length;
    findings.push({
      id: "platform:cross",
      area: "platform",
      tone: "info",
      strength: cross.length >= MIN_POSTS && share >= 0.75 ? "sure" : "trend",
      title: t("Dasselbe Video läuft auf {platform} am besten", { platform: PLATFORM_NAMES[best[0]] }),
      detail: t("Bei {k} von {n} Videos, die du auf mehreren Plattformen gepostet hast, hatte {platform} die meisten Aufrufe.", { k: best[1], n: cross.length, platform: PLATFORM_NAMES[best[0]] }),
      advice: cross.length >= MIN_POSTS && share >= 0.75 ? t("Neue Videos zuerst auf {platform} veröffentlichen.", { platform: PLATFORM_NAMES[best[0]] }) : undefined,
    });
  }

  // Proven findings first, the biggest gaps on top.
  findings.sort((a, b) => (a.strength === b.strength ? Math.abs(Math.log(b.factor ?? 2)) - Math.abs(Math.log(a.factor ?? 2)) : a.strength === "sure" ? -1 : 1));

  const ranked = [...settled].sort((a, b) => (b.index as number) - (a.index as number));
  return {
    stats,
    findings,
    lengths,
    weekdays,
    dayparts,
    heat,
    hooks,
    tags: tags.slice(0, 12),
    kinds,
    top: ranked.slice(0, 5),
    flop: ranked.length >= 10 ? ranked.slice(-5).reverse() : [],
    cross,
    settled: settled.length,
  };
}
