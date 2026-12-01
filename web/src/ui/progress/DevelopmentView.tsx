// Statistik · Entwicklung: the page to look at every few days. On top what
// changed since the last visit and how this week or month went against the
// one before; then the clearest improvement and the biggest weakness, the
// player's own goals, and the rating and accuracy curves of the whole history.
import { useEffect, useMemo, useState } from "preact/hooks";

import { type PlayerProfile, comparePeriods } from "../../domain/profile";
import type { RatingSeries } from "../../domain/profile/history";
import {
  compareRecap,
  type GoalProgress,
  type Goals,
  goalProgress,
  type PeriodRow,
  type RecapChange,
  type RecapPeriod,
  recapPeriods,
  rollVisit,
  sinceVisit,
  type SinceVisit,
  type Unit,
  type VisitSnapshot,
  type VisitStore,
} from "../../domain/profile/pulse";
import { MIN_ANALYZED, MIN_GROUP_GAMES } from "../../domain/profile/evidence";
import { localDay } from "../../domain/training";
import { dec, locale, t } from "../../i18n";
import { getSetting, setSetting } from "../../storage/db";
import { NeedNames } from "../Coach";
import { skillCategory } from "../home/Focus";
import { IconPlay } from "../icons";
import { Foot, InsightText } from "../kit";
import { PageHeader } from "../Layout";
import { TrendSection } from "../profile/TrendSection";
import { navigate } from "../router";
import { GuideButton, usePageGuide } from "../stage/PageGuide";
import { Section, SectionJump, STAT_SECTIONS, sectionOf } from "../StatsLayout";
import { useStreak } from "../streak/useStreak";
import { FilterBar, useAllTimeProfile, useProfile } from "../useProfile";
import { Level, Stat } from "../viz/Bars";
import { Delta } from "../viz/Range";
import { WrappedCard } from "../wrapped/WrappedCard";

const VISITS_KEY = "schach.stats.visits";
const GOALS_KEY = "stats.goals";
const de = (v: number, digits = 1) => v.toFixed(digits).replace(".", dec());

// ---------- shared helpers ----------

interface Trends {
  weekly: PeriodRow[];
  monthly: PeriodRow[];
  ratings: Record<string, RatingSeries>;
}

function trendsOf(p: PlayerProfile | null): Trends | null {
  if (!p) return null;
  const tk = (p.trends ?? {}) as Partial<Trends>;
  return { weekly: tk.weekly ?? [], monthly: tk.monthly ?? [], ratings: tk.ratings ?? {} };
}

/** The rating line with the most games: the one the player cares about. */
function mainPool(tr: Trends | null): string | null {
  if (!tr) return null;
  const pools = Object.keys(tr.ratings).sort((a, b) => tr.ratings[b].length - tr.ratings[a].length);
  return pools[0] ?? null;
}

function lastRating(tr: Trends | null, pool: string | null): { pool: string; value: number } | null {
  if (!tr || !pool) return null;
  const s = tr.ratings[pool];
  return s?.length ? { pool, value: s[s.length - 1][1] } : null;
}

function periodLabel(p: RecapPeriod, short = false): string {
  if (p.unit === "week") {
    const [y, m, d] = p.key.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(locale(), { day: "numeric", month: "short" });
  }
  const [y, m] = p.key.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(locale(), short ? { month: "short" } : { month: "long", year: "numeric" });
}

function agoText(at: number): string {
  const hours = (Date.now() - at) / 3600000;
  if (hours < 24) return t("vor {n} Stunden", { n: Math.max(1, Math.round(hours)) });
  const days = Math.round(hours / 24);
  return days === 1 ? t("gestern") : t("vor {n} Tagen", { n: days });
}

function readVisits(): VisitStore {
  try {
    const raw = JSON.parse(localStorage.getItem(VISITS_KEY) ?? "null") as VisitStore | null;
    return raw && typeof raw === "object" ? { last: raw.last ?? null, current: raw.current ?? null } : { last: null, current: null };
  } catch {
    return { last: null, current: null };
  }
}

/** Compares with the previous visit on this device and records the present one. */
function useSinceVisit(snap: VisitSnapshot | null): SinceVisit | null {
  const [since, setSince] = useState<SinceVisit | null>(null);
  useEffect(() => {
    if (!snap) return;
    const store = rollVisit(readVisits(), snap);
    try {
      localStorage.setItem(VISITS_KEY, JSON.stringify(store));
    } catch {
      // Without storage every visit is the first one.
    }
    setSince(sinceVisit(store, snap));
  }, [snap?.games, snap?.analyzed, snap?.rating?.value]);
  return since;
}

// ---------- since the last visit ----------

function SinceCard({ since, streak }: { since: SinceVisit | null; streak: ReturnType<typeof useStreak> }) {
  return (
    <section class="card span-12 pg-since">
      <header class="card-head">
        <div>
          <h3>{t("Seit deinem letzten Besuch")}</h3>
          <p class="card-sub">{since ? t("Dein letzter Besuch war {ago}.", { ago: agoText(since.at) }) : t("Beim nächsten Besuch steht hier, was sich seitdem getan hat.")}</p>
        </div>
      </header>
      <div class="pg-since-row">
        <Stat label={t("Neue Partien")} value={since ? `+${since.newGames}` : "–"} sub={since ? t("importiert") : undefined} />
        <Stat label={t("Neu analysiert")} value={since ? `+${since.newAnalyzed}` : "–"} />
        <Stat
          label={since?.rating ? t("Wertung {pool}", { pool: since.rating.pool }) : t("Wertung")}
          value={since?.rating ? since.rating.to : "–"}
          tone={since?.rating ? (since.rating.to > since.rating.from ? "good" : since.rating.to < since.rating.from ? "bad" : undefined) : undefined}
        >
          {since?.rating && <Delta value={since.rating.to - since.rating.from} />}
        </Stat>
        <Stat label={t("Serie")} value={streak ? t("{n} Tage", { n: streak.current }) : "–"} sub={streak ? (streak.today ? t("heute erledigt") : streak.current ? t("heute noch offen") : t("starte heute")) : undefined} />
      </div>
    </section>
  );
}

// ---------- week / month ----------

const CHANGE_LABEL: Record<RecapChange["key"], string> = {
  games: t("Partien"),
  score: t("Punkte-Quote"),
  accuracy: t("Genauigkeit"),
  blunders: t("Patzer pro Partie"),
  rating: t("Wertung"),
};

function changeValue(c: RecapChange): string {
  if (c.value === null) return "–";
  if (c.key === "score") return `${Math.round(c.value)} %`;
  if (c.key === "accuracy") return de(c.value);
  if (c.key === "blunders") return de(c.value, 2);
  return String(Math.round(c.value));
}

function changeDelta(c: RecapChange): number | null {
  if (c.delta === null) return null;
  if (c.key === "blunders") return Math.round(c.delta * 100) / 100;
  if (c.key === "accuracy") return Math.round(c.delta * 10) / 10;
  return Math.round(c.delta);
}

function verdictText(changes: RecapChange[], unit: Unit, cur: RecapPeriod, prev: RecapPeriod | undefined): { tone: "good" | "bad" | ""; text: string } {
  const score = changes.find((c) => c.key === "score")?.verdict ?? null;
  const acc = changes.find((c) => c.key === "accuracy")?.verdict ?? null;
  const week = unit === "week";
  if (score === "better" && acc === "better") return { tone: "good", text: week ? t("Klar besser als in der Woche davor: mehr Punkte und genauer gespielt.") : t("Klar besser als im Monat davor: mehr Punkte und genauer gespielt.") };
  if (score === "worse" && acc === "worse") return { tone: "bad", text: week ? t("Schwächer als in der Woche davor: weniger Punkte und ungenauer. Ein Blick auf die Patzer lohnt sich.") : t("Schwächer als im Monat davor: weniger Punkte und ungenauer. Ein Blick auf die Patzer lohnt sich.") };
  if (acc === "better") return { tone: "good", text: week ? t("Du spielst klar genauer als in der Woche davor.") : t("Du spielst klar genauer als im Monat davor.") };
  if (acc === "worse") return { tone: "bad", text: week ? t("Du spielst klar ungenauer als in der Woche davor.") : t("Du spielst klar ungenauer als im Monat davor.") };
  if (score === "better") return { tone: "good", text: week ? t("Du holst klar mehr Punkte als in der Woche davor.") : t("Du holst klar mehr Punkte als im Monat davor.") };
  if (score === "worse") return { tone: "bad", text: week ? t("Du holst klar weniger Punkte als in der Woche davor.") : t("Du holst klar weniger Punkte als im Monat davor.") };
  if (!cur.games) return { tone: "", text: week ? t("Diese Woche noch keine Partie. Spiel ein paar Partien, dann vergleiche ich sie mit der Woche davor.") : t("Diesen Monat noch keine Partie. Spiel ein paar Partien, dann vergleiche ich sie mit dem Monat davor.") };
  const small = cur.wins + cur.draws + cur.losses < MIN_GROUP_GAMES || !prev || prev.wins + prev.draws + prev.losses < MIN_GROUP_GAMES;
  if (small) return { tone: "", text: t("Noch zu wenige Partien für ein Urteil: ab {n} Partien je Zeitraum sage ich dir, ob es wirklich besser oder schlechter läuft.", { n: MIN_GROUP_GAMES }) };
  return { tone: "", text: t("Kein klarer Unterschied: die Abweichungen liegen im Rahmen des Zufalls.") };
}

function RecapCard({ trends }: { trends: Trends | null }) {
  const [unit, setUnit] = useState<Unit>("week");
  const [picked, setPicked] = useState<string | null>(null);
  const today = localDay();
  const pool = mainPool(trends);
  const periods = useMemo(
    () => (trends ? recapPeriods(unit === "week" ? trends.weekly : trends.monthly, unit, today, unit === "week" ? 8 : 12, pool ? trends.ratings[pool] : []) : []),
    [trends, unit, today, pool],
  );
  useEffect(() => setPicked(null), [unit]);
  if (!trends) return <div class="card span-12 skeleton" style={{ height: "320px" }} />;
  const idx = picked ? periods.findIndex((p) => p.key === picked) : periods.length - 1;
  const cur = periods[idx];
  const prev = periods[idx - 1];
  const changes = compareRecap(cur, prev);
  const verdict = verdictText(changes, unit, cur, prev);
  const maxGames = Math.max(1, ...periods.map((p) => p.games));
  const title = unit === "week" ? t("Wochenbilanz") : t("Monatsbilanz");
  const curName = cur.current ? (unit === "week" ? t("Diese Woche") : t("Dieser Monat")) : unit === "week" ? t("Woche ab {d}", { d: periodLabel(cur) }) : periodLabel(cur);
  const prevName = prev ? (unit === "week" ? t("Woche ab {d}", { d: periodLabel(prev) }) : periodLabel(prev)) : "";
  return (
    <section class="card span-12 pg-recap">
      <div class="pg-recap-head">
        <div>
          <h3>{title}</h3>
          <p class="card-sub">
            {curName}
            {cur.current ? t(" (läuft noch)") : ""}
            {prev ? t(" im Vergleich zu {prev}", { prev: prevName }) : ""}
          </p>
        </div>
        <div class="segmented small-seg" role="group" aria-label={t("Woche oder Monat")}>
          {(
            [
              ["week", t("Woche")],
              ["month", t("Monat")],
            ] as [Unit, string][]
          ).map(([k, l]) => (
            <button key={k} class={unit === k ? "active" : ""} aria-pressed={unit === k} onClick={() => setUnit(k)}>
              {l}
            </button>
          ))}
        </div>
      </div>
      <div class="pg-recap-grid">
        {changes.map((c) => {
          const delta = changeDelta(c);
          const tone = c.verdict === "better" ? "good" : c.verdict === "worse" ? "bad" : undefined;
          const sub =
            c.key === "games"
              ? t("{w} S · {d} R · {l} N", { w: cur.wins, d: cur.draws, l: cur.losses })
              : c.key === "accuracy"
                ? cur.analyzed === 1
                  ? t("aus 1 analysierten Partie")
                  : t("aus {n} analysierten Partien", { n: cur.analyzed })
                : c.key === "rating" && pool
                  ? pool
                  : undefined;
          return (
            <Stat key={c.key} label={CHANGE_LABEL[c.key]} value={changeValue(c)} sub={sub} tone={tone}>
              {delta !== null && <Delta value={c.key === "blunders" ? -delta : delta} unit={c.key === "score" ? " %" : ""} />}
            </Stat>
          );
        })}
      </div>
      <div class="pg-cols" role="group" aria-label={unit === "week" ? t("Partien je Woche") : t("Partien je Monat")}>
        {periods.map((p, i) => (
          <button
            key={p.key}
            class={`pg-col${p.current ? " current" : ""}${i === idx ? " picked" : ""}`}
            onClick={() => setPicked(p.current ? null : p.key)}
            aria-pressed={i === idx}
            title={`${periodLabel(p)}: ${p.games === 1 ? t("1 Partie") : t("{n} Partien", { n: p.games })}${p.accuracy !== null ? ` · ${t("Genauigkeit")} ${de(p.accuracy)}` : ""}`}
          >
            <span class="pg-col-acc tnum">{p.accuracy !== null ? de(p.accuracy, 0) : ""}</span>
            <span class="pg-col-bar" style={{ height: `${Math.max(3, (p.games / maxGames) * 80)}px` }} />
            <span class="pg-col-label">{periodLabel(p, true)}</span>
          </button>
        ))}
      </div>
      <div class={`pg-verdict ${verdict.tone}`}>
        <p>{verdict.text}</p>
      </div>
      <Foot>
        {t("Säulen: Partien je {unit}, darüber die Genauigkeit. Antippen zeigt diesen Zeitraum im Vergleich zum davor. „Klar besser“ oder „klar schlechter“ steht nur da, wenn beide Zeiträume mindestens {g} Partien (für die Genauigkeit {a} analysierte) haben und der Unterschied größer ist als der Zufall erklären kann. Patzer zeigen nur die Zahlen. Die Wertung ist die deiner Hauptwertung ({pool}).", {
          unit: unit === "week" ? t("Woche") : t("Monat"),
          g: MIN_GROUP_GAMES,
          a: MIN_ANALYZED,
          pool: pool ?? "–",
        })}
      </Foot>
    </section>
  );
}

// ---------- direction ----------

function DirectionCards({ current, previous, label }: { current: PlayerProfile; previous: PlayerProfile | null; label: string }) {
  const cmp = comparePeriods(current, previous);
  const best = cmp.improved[0];
  const weak = current.weaknesses[0];
  const weakChange = weak ? cmp.skills.find((s) => s.key === weak.key) : undefined;
  const cat = weak ? skillCategory(weak.key, current.exercises) : undefined;
  return (
    <>
      <section class="card span-6 pg-pair">
        <header class="card-head">
          <div>
            <h3>{t("Stärkste Verbesserung")}</h3>
            <p class="card-sub">{t("{label} gegenüber dem Zeitraum davor", { label })}</p>
          </div>
        </header>
        {best ? (
          <>
            <span class="pg-tag good">{t("+{n} Punkte", { n: Math.round(best.delta as number) })}</span>
            <h4>{best.name}</h4>
            <p class="small muted">{t("Jetzt {now} von 100, vorher {before}. Der Sprung ist größer als die Messungenauigkeit beider Zeiträume.", { now: Math.round(best.score), before: Math.round(best.previous as number) })}</p>
          </>
        ) : (
          <p class="small muted">{previous ? t("Noch keine Fähigkeit hat sich klar verbessert. Kleine Schwankungen zähle ich nicht als Fortschritt.") : t("Für einen Vergleich fehlt der Zeitraum davor. Wähle oben einen kürzeren Zeitraum.")}</p>
        )}
      </section>
      <section class="card span-6 pg-pair">
        <header class="card-head">
          <div>
            <h3>{t("Größte Baustelle")}</h3>
            <p class="card-sub">{t("Was dich {label} am meisten kostet", { label })}</p>
          </div>
        </header>
        {weak ? (
          <>
            {weakChange?.delta !== null && weakChange?.delta !== undefined && Math.abs(weakChange.delta) >= 1 ? (
              <span class={`pg-tag ${weakChange.delta > 0 ? "good" : "bad"}`}>
                {weakChange.delta > 0 ? t("wird besser: +{n}", { n: Math.round(weakChange.delta) }) : t("wird schwächer: {n}", { n: Math.round(weakChange.delta) })}
              </span>
            ) : null}
            <h4>{weak.title}</h4>
            <div class="small muted">
              <InsightText text={weak.text} />
            </div>
            <button class="btn primary small" style={{ alignSelf: "flex-start" }} onClick={() => navigate(cat ? { view: "training", tab: "uebungen", category: cat } : { view: "training" })}>
              <IconPlay /> {t("Gezielt üben")}
            </button>
          </>
        ) : (
          <p class="small muted">{t("Keine klare Schwäche in diesem Zeitraum. Mit mehr analysierten Partien wird das Bild genauer.")}</p>
        )}
      </section>
    </>
  );
}

// ---------- goals ----------

function GoalsCard({ trends }: { trends: Trends | null }) {
  const [goals, setGoals] = useState<Goals | null>(null);
  const [edit, setEdit] = useState<keyof Goals | null>(null);
  const [draft, setDraft] = useState("");
  useEffect(() => {
    void getSetting<Goals>(GOALS_KEY, {}).then((g) => setGoals(g && typeof g === "object" ? g : {}));
  }, []);
  const pool = mainPool(trends);
  const rating = lastRating(trends, pool);
  const month = trends ? recapPeriods(trends.monthly, "month", localDay(), 1)[0] : undefined;
  if (!goals) return <div class="card span-12 skeleton" style={{ height: "200px" }} />;
  const progress = goalProgress(goals, month, rating);
  const save = (next: Goals) => {
    setGoals(next);
    void setSetting(GOALS_KEY, next);
  };
  const start = (key: keyof Goals) => {
    setEdit(key);
    const cur = progress.find((p) => p.key === key);
    const suggest = key === "rating" ? (rating ? Math.ceil((rating.value + 50) / 50) * 50 : 1200) : key === "accuracy" ? Math.ceil((month?.accuracy ?? 75) + 2) : Math.max(0.2, Math.round(((month?.blunders ?? 1) * 0.75) * 10) / 10);
    setDraft(String(cur?.target ?? suggest));
  };
  const commit = (key: keyof Goals) => {
    const n = Number(draft.replace(",", "."));
    if (!Number.isFinite(n) || n <= 0) return setEdit(null);
    if (key === "rating" && rating) save({ ...goals, rating: { pool: rating.pool, target: Math.round(n), start: goals.rating?.pool === rating.pool ? goals.rating.start : rating.value } });
    if (key === "accuracy") save({ ...goals, accuracy: { target: Math.min(100, n) } });
    if (key === "blunders") save({ ...goals, blunders: { target: n } });
    setEdit(null);
  };
  const remove = (key: keyof Goals) => {
    const next = { ...goals };
    delete next[key];
    save(next);
  };
  const KINDS: { key: keyof Goals; title: string; unit: string; hint: string }[] = [
    { key: "rating", title: t("Wertungsziel"), unit: "", hint: rating ? t("in {pool}", { pool: rating.pool }) : t("braucht gewertete Partien") },
    { key: "accuracy", title: t("Genauigkeitsziel"), unit: "", hint: t("Ø Genauigkeit in diesem Monat") },
    { key: "blunders", title: t("Patzerziel"), unit: "", hint: t("höchstens so viele Patzer pro Partie in diesem Monat") },
  ];
  const fmtValue = (key: keyof Goals, v: number | null) => (v === null ? "–" : key === "rating" ? String(Math.round(v)) : key === "accuracy" ? de(v) : de(v, 2));
  const status = (p: GoalProgress) => {
    if (p.met) return t("Geschafft!");
    if (!p.enough) return t("Noch zu wenige analysierte Partien diesen Monat (ab {n} zählt es).", { n: MIN_ANALYZED });
    if (p.key === "rating" && p.value !== null) return t("Noch {n} Punkte", { n: Math.max(0, Math.round(p.target - p.value)) });
    return t("{n} % geschafft", { n: Math.round(p.progress * 100) });
  };
  return (
    <section class="card span-12">
      <header class="card-head">
        <div>
          <h3>{t("Deine Ziele")}</h3>
          <p class="card-sub">{t("Setz dir ein Ziel, ich halte den Stand hier fest. Gilt auf all deinen Geräten.")}</p>
        </div>
      </header>
      <div class="pg-goals">
        {KINDS.map((k) => {
          const p = progress.find((x) => x.key === k.key);
          const editing = edit === k.key;
          return (
            <div key={k.key} class={`pg-goal${p?.met ? " met" : ""}`}>
              <div class="pg-goal-head">
                <strong>{k.title}</strong>
                <span class="small muted">{k.hint}</span>
              </div>
              {editing ? (
                <form
                  class="pg-goal-edit"
                  onSubmit={(e) => {
                    e.preventDefault();
                    commit(k.key);
                  }}
                >
                  <input type="number" inputMode="decimal" step={k.key === "rating" ? 10 : k.key === "accuracy" ? 0.5 : 0.1} min="0" value={draft} onInput={(e) => setDraft((e.target as HTMLInputElement).value)} aria-label={k.title} autoFocus />
                  <button class="btn small primary" type="submit">
                    {t("Speichern")}
                  </button>
                  <button class="btn small ghost" type="button" onClick={() => setEdit(null)}>
                    {t("Abbrechen")}
                  </button>
                </form>
              ) : p ? (
                <>
                  <div class="pg-goal-head">
                    <span class="pg-figure tnum">{fmtValue(k.key, p.value)}</span>
                    <span class="small muted">{t("Ziel: {target}", { target: fmtValue(k.key, p.target) })}</span>
                  </div>
                  <Level value={p.progress * 100} tone={p.met ? "good" : "accent"} />
                  <span class="small">{status(p)}</span>
                  <div class="pg-goal-edit">
                    <button class="btn small ghost" onClick={() => start(k.key)}>
                      {t("Ändern")}
                    </button>
                    <button class="btn small ghost" onClick={() => remove(k.key)}>
                      {t("Entfernen")}
                    </button>
                  </div>
                </>
              ) : (
                <button class="btn small" disabled={k.key === "rating" && !rating} onClick={() => start(k.key)}>
                  {t("Ziel setzen")}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

// ---------- page ----------

export function DevelopmentView() {
  const { profile, comparison, games, usernames, loading, error, filters, setFilters, excludeBullet } = useProfile({ page: "development", compare: true });
  const full = useAllTimeProfile(games, usernames, filters, excludeBullet);
  const streak = useStreak();
  // With no games the all-time profile is never built; the cards then show their empty state.
  const noGames = !loading && games.length === 0;
  const trends = useMemo(() => (noGames ? { weekly: [], monthly: [], ratings: {} } : trendsOf(full.profile)), [full.profile, noGames]);
  const snap = useMemo((): VisitSnapshot | null => {
    if (!full.profile) return null;
    return { at: Date.now(), games: full.profile.total_games, analyzed: full.profile.analyzed_games, rating: lastRating(trends, mainPool(trends)) };
  }, [full.profile, trends]);
  const since = useSinceVisit(snap);
  usePageGuide("development", Boolean(profile && trends));

  const header = <PageHeader toolbar={<FilterBar filters={filters} onChange={setFilters} />} actions={<GuideButton id="development" />} />;
  if (usernames && !usernames.length) {
    return (
      <div>
        <PageHeader />
        <NeedNames what={t("zeige ich dir hier, wie du dich entwickelst.")} />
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
  if (!profile && loading) {
    return (
      <div>
        {header}
        <div class="dash">
          <div class="skeleton span-12" style={{ height: "160px" }} />
          <div class="skeleton span-12" style={{ height: "320px" }} />
        </div>
      </div>
    );
  }
  return (
    <div class="development" style={{ opacity: loading ? 0.6 : 1 }}>
      {header}
      <SectionJump sections={STAT_SECTIONS.development} />
      <div class="dash pg">
        {profile && !profile.is_empty && <WrappedCard />}
        <Section section={sectionOf("development", "puls")} defaultOpen>
          <SinceCard since={since} streak={streak} />
          <RecapCard trends={trends} />
        </Section>
        {comparison && !comparison.current.is_empty && (
          <Section section={sectionOf("development", "richtung")}>
            <DirectionCards current={comparison.current} previous={comparison.previous} label={comparison.label} />
          </Section>
        )}
        <Section section={sectionOf("development", "ziele")}>
          <GoalsCard trends={trends} />
        </Section>
        <TrendSection games={games} usernames={usernames ?? []} filters={filters} excludeBullet={excludeBullet} rating={profile?.rating ?? null} />
      </div>
    </div>
  );
}
