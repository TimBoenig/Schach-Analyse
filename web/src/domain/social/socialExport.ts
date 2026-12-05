// Export of all social media data for an AI chat (or any other tool).
//
// Markdown: one file with the task and the wanted report first, then a legend,
// the channels, the analysis the dashboard made (platforms, development,
// proven patterns, trends, feedback) and last the evidence per post. Every
// post carries a short number (V001 = newest) that all sections use so the
// model can cite posts exactly. JSON: the same content as machine-readable
// records for spreadsheets and scripts. Tokens never reach the browser, so the
// export contains none.
import { BRAND } from "../../brand";
import { t } from "../../i18n";
import { bestDna, development, personalFeedback, platformCompare, type FeedbackItem } from "./coaching";
import { DAYPART_LABELS, KIND_LABELS, MIN_POSTS, postReasons, postTraits, TREND_POSTS, WEEKDAY_SHORT, type Finding, type SocialInsights } from "./insights";
import { DAYPARTS, hashtags, hookText, type PostStats } from "./metrics";
import { isoDay, METRIC_SUPPORT } from "./overview";
import { PLATFORM_NAMES, PLATFORMS, type SocialData } from "./types";

export type SocialExportDetail = "full" | "compact";

/** Posts per section; "full" stays far below the window of current chat models. */
export const SOCIAL_EXPORT_LIMITS: Record<SocialExportDetail, { label: string; table: number; detailed: number; days: number }> = {
  full: { label: t("Ausführlich"), table: 400, detailed: 20, days: 120 },
  compact: { label: t("Kompakt"), table: 80, detailed: 6, days: 45 },
};

export const SOCIAL_EXPORT_PROMPT =
  t("Im Anhang sind die Social-Media-Zahlen meiner Schach-Kanäle aus {BRAND}. Lies die ganze Datei und erstelle die Auswertung, ", { BRAND }) +
  t("die in Abschnitt 1 („Auftrag an die KI“) beschrieben ist. Halte dich an die Legende in Abschnitt 2.");

const TASK = t(
  "## 1. Auftrag an die KI\n\nDu bist ein erfahrener Social-Media-Stratege für Schach-Content. Die Daten stammen aus den offiziellen Schnittstellen von YouTube, Instagram und TikTok und wurden von der App bereits ausgewertet.\n\n**Regeln**\n- Antworte auf Deutsch und sprich den Ersteller mit „du“ an.\n- Stütze dich nur auf diese Daten. Erfinde keine Beiträge, Zahlen oder Plattformfunktionen.\n- Belege jede Aussage mit einer Zahl und, wo möglich, einem Beitrag im Format „V007“.\n- Beachte die Belastbarkeit: Abschnitt 6 (belegt) ist verlässlich. Abschnitt 7 (Hinweise) und Gruppen mit weniger als {min} Beiträgen sind nur Hinweise. Sag das dazu und schlage in dem Fall einen Test vor statt einer Regel.\n- Fehlende Werte (–) liefert die Plattform nicht. Schließe nicht auf sie. Abschnitt 3 listet, was jede Schnittstelle hergibt.\n- Beiträge unter 72 Stunden sind noch nicht ausgewertet.\n\n**Gewünschte Auswertung (mit genau diesen Überschriften)**\n1. **Content in Kürze**: Stand und Entwicklung je Plattform in 5–7 Sätzen.\n2. **Was funktioniert und warum**: die drei stärksten Beiträge oder Muster mit Zahlen und der Erklärung, warum sie liefen.\n3. **Was nicht funktioniert**: die schwächsten Muster mit Ursache.\n4. **Plattformvergleich**: wo welches Format und welcher Inhalt am besten läuft, wo sich der Aufwand lohnt.\n5. **Hook- und Retention-Analyse**: erste Sekunden, Länge, Titel, Verlauf der Zuschauerbindung.\n6. **Posting-Plan für 4 Wochen**: Woche für Woche Anzahl, Plattform, Format, Themen und Zeitfenster, nur aus belegten Mustern, ergänzt um klar markierte Experimente.\n7. **Zehn konkrete Videoideen**, jeweils mit Hook-Zeile, Länge und der Zahl, die sie begründet.\n8. **Messbare Ziele für die nächsten 30 Tage** mit Zahl.\n\nBiete am Ende an, einzelne Beiträge (per Nummer) oder eine Plattform vertieft zu besprechen.",
  { min: MIN_POSTS },
);

const LEGEND = t(
  "## 2. Legende\n\n- **V001 …**: Beitragsnummer, V001 ist der neueste Beitrag. Alle Abschnitte verwenden sie.\n- **Index (×)**: Aufrufe geteilt durch die typischen Aufrufe (Median) der ausgewerteten Beiträge derselben Plattform und Form. ×1 = typisch, ×2 = doppelt so viele. Nur Beiträge ab 72 Stunden bekommen einen Index.\n- **Form**: Kurzvideo (Shorts, Reels, TikTok), langes Video (YouTube), Bild/Karussell. Jede Form hat ihre eigene Messlatte.\n- **Interaktion**: Likes, Kommentare, Teilungen und Speicherungen je Aufruf, in Prozent.\n- **Dran geblieben**: Anteil, der nach den ersten Sekunden nicht weggewischt hat (Quelle je Plattform verschieden).\n- **Angesehen**: durchschnittlich angesehener Anteil des Videos in Prozent (Schleifen können über 100 liegen).\n- **Belegt**: mindestens {min} ausgewertete Beiträge je Seite und ein Abstand, den der Zufall selten erzeugt (95 %, bei vielen Gruppen strenger). **Hinweis**: ab {trend} Beiträgen und mindestens ×1,3 Abstand, noch nicht belegt.\n- Uhrzeiten sind deutsche Zeit.",
  { min: MIN_POSTS, trend: TREND_POSTS },
);

const num = (v: number | null | undefined, digits = 0) => (v === null || v === undefined ? "–" : v.toFixed(digits));
const pct = (v: number | null | undefined, digits = 0) => (v === null || v === undefined ? "–" : `${v.toFixed(digits)} %`);
const times = (v: number | null | undefined) => (v === null || v === undefined ? "–" : `×${v.toFixed(2)}`);
const cell = (s: string) => s.replace(/\|/g, "/").replace(/\s+/g, " ").trim();
const dayOf = (ms: number) => isoDay(ms);
const mmss = (s: number | null) => (s === null ? "–" : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`);

/** Short post numbers, newest first. */
export function postNumbers(stats: PostStats[]): Map<PostStats, string> {
  const sorted = [...stats].sort((a, b) => b.post.publishedAt - a.post.publishedAt);
  return new Map(sorted.map((s, i) => [s, `V${String(i + 1).padStart(3, "0")}`]));
}

function findingLine(f: Finding): string {
  return `- **${f.title}**: ${f.detail}${f.advice ? ` → ${f.advice}` : ""}${f.n ? ` (n = ${f.n[0]} / ${f.n[1]})` : ""}`;
}

function feedbackLine(f: FeedbackItem, nums: Map<string, string>): string {
  const refs = (f.posts ?? []).map((p) => nums.get(`${p.platform}:${p.id}`)).filter(Boolean);
  return `- **${f.title}**: ${f.text}${refs.length ? ` [${refs.join(", ")}]` : ""} _(${f.basis})_`;
}

export function buildSocialExport(data: SocialData, ins: SocialInsights, detail: SocialExportDetail, now = Date.now()): string {
  const limits = SOCIAL_EXPORT_LIMITS[detail];
  const numbers = postNumbers(ins.stats);
  const byKey = new Map([...numbers].map(([s, n]) => [`${s.post.platform}:${s.post.id}`, n]));
  const sorted = [...numbers].sort((a, b) => a[1].localeCompare(b[1])).map(([s]) => s);
  const rows = platformCompare(data, ins, now);
  const dev = development(ins, now);
  const dna = bestDna(ins);
  const feedback = personalFeedback(data, ins, now);
  const sure = ins.findings.filter((f) => f.strength === "sure");
  const trends = ins.findings.filter((f) => f.strength === "trend");
  const out: string[] = [];

  out.push(`# ${t("{BRAND}: Social-Media-Export", { BRAND })}`, "");
  out.push(
    t("Stand: {day}. {posts} Beiträge, davon {settled} ausgewertet (älter als 72 Stunden). Kanäle: {list}.", {
      day: dayOf(now),
      posts: ins.stats.length,
      settled: ins.settled,
      list: data.accounts.filter((a) => a.connected).map((a) => PLATFORM_NAMES[a.platform]).join(", ") || t("keine verbunden"),
    }),
    "",
  );
  if (data.demo) out.push(`> ${t("Achtung: Das sind erfundene Beispieldaten, keine echten Zahlen.")}`, "");
  out.push(`> „${SOCIAL_EXPORT_PROMPT}“`, "", TASK, "", LEGEND, "");

  // 3. Channels and what the APIs give.
  out.push(`## ${t("3. Kanäle und Datenlage")}`, "");
  out.push(`| ${t("Plattform")} | ${t("Konto")} | ${t("Follower")} | ${t("Beiträge")} | ${t("Gesamtaufrufe")} | ${t("Abruf")} |`, "|---|---|---:|---:|---:|---|");
  for (const a of data.accounts.filter((x) => x.connected))
    out.push(`| ${PLATFORM_NAMES[a.platform]} | ${cell(a.handle ?? a.name ?? "–")} | ${num(a.followers)} | ${num(a.postsCount)} | ${num(a.totalViews)} | ${a.syncedAt ? dayOf(a.syncedAt) : "–"}${a.syncError ? ` (${t("Problem")}: ${cell(a.syncError)})` : ""} |`);
  out.push("", t("Was die Schnittstellen liefern (ja / teils / nein):"), "");
  out.push(`| ${t("Zahl")} | YouTube | Instagram | TikTok |`, "|---|---|---|---|");
  const word = { yes: t("ja"), partly: t("teils"), no: t("nein") };
  for (const m of METRIC_SUPPORT) out.push(`| ${m.label} | ${PLATFORMS.map((p) => word[m.support[p]] + (m.note?.[p] ? ` (${m.note[p]})` : "")).join(" | ")} |`);
  out.push("");

  // 4. Platforms side by side.
  out.push(`## ${t("4. Plattformen im Vergleich")}`, "");
  out.push(
    `| ${t("Plattform")} | ${t("Follower")} | ${t("Beiträge")} | ${t("ausgewertet")} | ${t("je Woche")} | ${t("typ. Aufrufe")} | ${t("Reichweite je Follower")} | ${t("Interaktion")} | ${t("dran geblieben")} | ${t("angesehen")} | ${t("Follower je 1000 Aufrufe")} | ${t("stärkstes Format")} | ${t("Anteil Aufrufe")} |`,
    "|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|",
  );
  for (const r of rows)
    out.push(
      `| ${PLATFORM_NAMES[r.platform]} | ${num(r.followers)} | ${r.posts} | ${r.settled} | ${r.perWeek.toFixed(1)} | ${num(r.medianViews)} | ${pct(r.reachPct)} | ${pct(r.engagement, 1)} | ${pct(r.stayed)} | ${pct(r.completion)} | ${num(r.followersPerK, 1)} | ${r.bestKind ? `${r.bestKind.label} (${num(r.bestKind.medianViews)})` : "–"} | ${pct(r.viewShare)} |`,
    );
  out.push("", t("Gruppen mit weniger als {min} ausgewerteten Beiträgen sind nur Hinweise.", { min: MIN_POSTS }), "");
  if (ins.kinds.length) {
    out.push(`| ${t("Plattform")} | ${t("Format")} | ${t("Beiträge")} | ${t("typ. Aufrufe")} | ${t("Interaktion")} |`, "|---|---|---:|---:|---:|");
    for (const k of ins.kinds) out.push(`| ${PLATFORM_NAMES[k.platform]} | ${KIND_LABELS[k.kind]} | ${k.n} | ${num(k.medianViews)} | ${pct(k.engagement, 1)} |`);
    out.push("");
  }

  // 5. Development.
  out.push(`## ${t("5. Entwicklung")}`, "", t("30-Tage-Fenster, das neueste zuletzt. Index: ×1 = typisch für die ganze Historie, steigt er, werden die Beiträge besser."), "");
  out.push(`| ${t("Zeitraum")} | ${t("Beiträge")} | ${t("ausgewertet")} | ${t("Index")} | ${t("Interaktion")} |`, "|---|---:|---:|---:|---:|");
  for (const w of dev.windows) out.push(`| ${w.from} – ${w.to} | ${w.posts} | ${w.settled} | ${times(w.index)} | ${pct(w.engagement, 1)} |`);
  out.push("");
  for (const v of dev.verdicts)
    out.push(
      `- ${v.scope === "all" ? t("Alle Plattformen") : PLATFORM_NAMES[v.scope]}: ${t("letzte 90 Tage gegen die 90 davor")} ${v.factor >= 1 ? "×" : "÷"}${(v.factor >= 1 ? v.factor : 1 / v.factor).toFixed(2)} (${v.sure ? t("belegt") : t("Hinweis")}, n = ${v.n[0]} / ${v.n[1]})`,
    );
  if (dev.verdicts.length) out.push("");

  // 6/7. Findings.
  out.push(`## ${t("6. Belegte Muster")}`, "");
  out.push(...(sure.length ? sure.map(findingLine) : [t("Noch kein Muster ist belegt.")]), "");
  out.push(`## ${t("7. Hinweise (noch nicht belegt)")}`, "");
  out.push(...(trends.length ? trends.map(findingLine) : [t("Keine.")]), "");
  if (dna) {
    out.push(t("Gemeinsamkeiten der besten {n} Beiträge (Beschreibung, kein Beleg), Anteil bei den besten / bei den übrigen:", { n: dna.topN }), "");
    out.push(...(dna.traits.length ? dna.traits.map((x) => `- ${x.label}: ${x.topPct.toFixed(0)} % / ${x.restPct.toFixed(0)} %`) : [t("Keine auffällige Gemeinsamkeit.")]), "");
  }

  // 8. Timing.
  out.push(`## ${t("8. Veröffentlichungszeit")}`, "", t("Index nach Wochentag und Tageszeit (deutsche Zeit), Zellen mit Beitragszahl. Nur Zellen ab 3 Beiträgen sind aufgeführt."), "");
  out.push(`| | ${DAYPARTS.map((d) => DAYPART_LABELS[d]).join(" | ")} |`, `|---|${DAYPARTS.map(() => "---").join("|")}|`);
  for (let wd = 0; wd < 7; wd++)
    out.push(`| ${WEEKDAY_SHORT[wd]} | ${DAYPARTS.map((d) => { const c = ins.heat.find((h) => h.weekday === wd && h.daypart === d); return c && c.n >= 3 ? `${times(c.index)} (${c.n})` : "–"; }).join(" | ")} |`);
  out.push("");

  // 9. Feedback.
  out.push(`## ${t("9. Rückmeldung der App zu deinen Beiträgen")}`, "");
  out.push(...(feedback.length ? feedback.map((f) => feedbackLine(f, byKey)) : [t("Keine.")]), "");

  // 10. Post table.
  out.push(`## ${t("10. Alle Beiträge")}`, "");
  if (sorted.length > limits.table) out.push(t("Die neuesten {n} von {total} Beiträgen.", { n: limits.table, total: sorted.length }), "");
  out.push(
    `| ${t("Nr")} | ${t("Datum")} | ${t("Plattform")} | ${t("Form")} | ${t("Länge")} | ${t("Titel / erste Zeile")} | ${t("Aufrufe")} | ${t("Index")} | ${t("Likes")} | ${t("Komm.")} | ${t("Geteilt")} | ${t("Gespeichert")} | ${t("Interaktion")} | ${t("dran geblieben")} | ${t("angesehen")} | ${t("neue Follower")} |`,
    "|---|---|---|---|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
  );
  for (const s of sorted.slice(0, limits.table)) {
    const p = s.post;
    out.push(
      `| ${numbers.get(s)} | ${dayOf(p.publishedAt)} | ${PLATFORM_NAMES[p.platform]} | ${KIND_LABELS[p.kind]} | ${mmss(p.durationS)} | ${cell(hookText(p).slice(0, 80))} | ${num(p.views)} | ${times(s.index)} | ${num(p.likes)} | ${num(p.comments)} | ${num(p.shares)} | ${num(p.saves)} | ${pct(s.engagement, 1)} | ${pct(s.stayed)} | ${pct(s.completion)} | ${num(p.followersGained)} |`,
    );
  }
  out.push("");

  // 11. Evidence for the extremes.
  const ranked = sorted.filter((s) => s.index !== null).sort((a, b) => (b.index as number) - (a.index as number));
  const picks = [...ranked.slice(0, limits.detailed / 2), ...ranked.slice(-limits.detailed / 2)].filter((s, i, a) => a.indexOf(s) === i);
  out.push(`## ${t("11. Die stärksten und schwächsten Beiträge im Detail")}`, "");
  for (const s of picks) {
    const p = s.post;
    const reasons = postReasons(s, ins.stats).map((r) => `${r.tone === "good" ? "+" : "−"} ${r.text}`);
    out.push(`### ${numbers.get(s)} · ${PLATFORM_NAMES[p.platform]} · ${dayOf(p.publishedAt)} · ${times(s.index)}`, "", `${t("Titel")}: ${cell(p.title || hookText(p))}`);
    if (p.caption.trim()) out.push(`${t("Text")}: ${cell(p.caption.slice(0, 300))}`);
    out.push(`${t("Merkmale")}: ${postTraits(p).join("; ")}`);
    const tags = hashtags(p);
    if (tags.length) out.push(`${t("Hashtags")}: ${tags.join(" ")}`);
    if (reasons.length) out.push(`${t("Warum so gelaufen")}:`, ...reasons.map((r) => `- ${r}`));
    if (p.retention) out.push(`${t("Zuschauerbindung bei 0, 25, 50, 75, 100 % der Laufzeit")}: ${[0, 5, 10, 15, 20].map((i) => `${Math.round((p.retention?.[i] ?? 0) * 100)} %`).join(", ")}`);
    out.push("");
  }
  return out.join("\n");
}

/** The same content as records for spreadsheets, scripts or tools that read JSON better than Markdown. */
export function buildSocialExportJson(data: SocialData, ins: SocialInsights, detail: SocialExportDetail, now = Date.now()): string {
  const limits = SOCIAL_EXPORT_LIMITS[detail];
  const numbers = postNumbers(ins.stats);
  const posts = [...numbers].sort((a, b) => a[1].localeCompare(b[1])).slice(0, limits.table);
  const cutoff = isoDay(now - limits.days * 86_400_000);
  const dev = development(ins, now);
  const obj = {
    app: BRAND,
    exportedAt: new Date(now).toISOString(),
    demo: Boolean(data.demo),
    note: t("Index = Aufrufe geteilt durch den Median der ausgewerteten Beiträge derselben Plattform und Form. Beiträge unter 72 Stunden haben keinen Index. null = die Plattform liefert den Wert nicht."),
    evidence: { minPostsForProof: MIN_POSTS, minPostsForHint: TREND_POSTS },
    accounts: data.accounts
      .filter((a) => a.connected)
      .map((a) => ({ platform: a.platform, handle: a.handle, followers: a.followers, following: a.following, posts: a.postsCount, totalViews: a.totalViews, syncedAt: a.syncedAt ? new Date(a.syncedAt).toISOString() : null, trafficSources: a.sources ?? null, onlineHours: a.onlineHours ?? null })),
    platforms: platformCompare(data, ins, now),
    development: dev,
    findings: ins.findings.map(({ id, area, tone, strength, title, detail: d, advice, factor, n }) => ({ id, area, tone, strength, title, detail: d, advice: advice ?? null, factor: factor ?? null, n: n ?? null })),
    bestPostTraits: bestDna(ins),
    feedback: personalFeedback(data, ins, now).map((f) => ({ ...f, posts: (f.posts ?? []).map((p) => numbers.get(ins.stats.find((s) => s.post.platform === p.platform && s.post.id === p.id) as PostStats)) })),
    posts: posts.map(([s, nr]) => {
      const p = s.post;
      return {
        nr,
        platform: p.platform,
        id: p.id,
        url: p.permalink,
        publishedAt: new Date(p.publishedAt).toISOString(),
        kind: p.kind,
        durationS: p.durationS,
        title: p.title,
        caption: p.caption,
        hashtags: hashtags(p),
        views: p.views,
        likes: p.likes,
        comments: p.comments,
        shares: p.shares,
        saves: p.saves,
        reach: p.reach,
        avgWatchS: p.avgWatchS,
        avgViewPct: p.avgViewPct,
        stayedPct: s.stayed,
        skipRate: p.skipRate,
        followersGained: p.followersGained,
        engagementPct: s.engagement,
        index: s.index,
        settled: s.mature,
        retention: p.retention,
        reasons: postReasons(s, ins.stats),
      };
    }),
    days: data.days.filter((d) => d.day >= cutoff).sort((a, b) => a.day.localeCompare(b.day)),
  };
  return JSON.stringify(obj, null, 1);
}
