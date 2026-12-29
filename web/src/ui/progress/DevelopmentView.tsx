// Statistik · Entwicklung: the page to look at every few days. A short line on
// what changed since the last visit, the player report, the last 7, 30 or 90
// days against the same span before, which skills clearly moved, the player's
// own goals, and the rating and accuracy curves of the whole history.
//
// Every card brings its own span and says it; the page has no period picker,
// because one picker that only one card obeyed made the others look broken.
import { useEffect, useMemo, useState } from "preact/hooks";

import { comparePeriods, type PlayerProfile } from "../../domain/profile";
import { MIN_ANALYZED, MIN_GROUP_GAMES } from "../../domain/profile/evidence";
import type { RatingSeries } from "../../domain/profile/history";
import {
  compareWindows,
  GOAL_DAYS,
  type GoalProgress,
  type Goals,
  goalProgress,
  lastRating,
  mainPool,
  type PulseDay,
  type RecapChange,
  recapVerdict,
  rollVisit,
  sinceHasNews,
  sinceVisit,
  type SinceVisit,
  type VisitSnapshot,
  type VisitStore,
  WINDOW_CHOICES,
  type WindowDays,
  type WindowStats,
  windowSeries,
  windowStats,
} from "../../domain/profile/pulse";
import { statsFormat } from "../../domain/analysisDepth";
import { extractGameTimestamp, filterGames } from "../../domain/metrics/filters";
import { addDays } from "../../domain/training/progress";
import { localDay } from "../../domain/training";
import { dec, locale, t } from "../../i18n";
import { getSetting, setSetting } from "../../storage/db";
import { NeedNames } from "../Coach";
import { skillCategory } from "../../domain/profile";
import { IconPlay } from "../icons";
import { Foot, InsightText } from "../kit";
import { PageHeader } from "../Layout";
import { TrendSection } from "../profile/TrendSection";
import { navigate } from "../router";
import { GuideButton, usePageGuide } from "../stage/PageGuide";
import { Section, SectionJump, STAT_SECTIONS, sectionOf } from "../StatsLayout";
import { useStreak } from "../streak/useStreak";
import { DEFAULT_FILTERS, FilterBar, useAllTimeProfile, useProfile } from "../useProfile";
import { Level, Stat } from "../viz/Bars";
import { Delta } from "../viz/Range";
import { EvolutionTiles } from "./Evolution";
import { WrappedCard } from "../wrapped/WrappedCard";

const VISITS_KEY = "schach.stats.visits";
const WINDOW_KEY = "schach.stats.window";
const GOALS_KEY = "stats.goals";
const de = (v: number, digits = 1) => v.toFixed(digits).replace(".", dec());
/** Below this many analysed games an average is not shown at all. */
const SHOW_ANALYZED = 3;
/** A rating change below this is one or two games and gets no colour. */
const RATING_NOISE = 15;

// ---------- shared helpers ----------

interface Trends {
  daily: PulseDay[];
  ratings: Record<string, RatingSeries>;
}

function trendsOf(p: PlayerProfile | null): Trends | null {
  if (!p) return null;
  const tk = (p.trends ?? {}) as Partial<Trends>;
  return { daily: tk.daily ?? [], ratings: tk.ratings ?? {} };
}

const shortDay = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(locale(), { day: "numeric", month: "short" });
};
const rangeText = (w: WindowStats) => `${shortDay(w.from)} – ${shortDay(w.to)}`;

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

function readWindow(): WindowDays | null {
  try {
    const v = Number(localStorage.getItem(WINDOW_KEY));
    return (WINDOW_CHOICES as readonly number[]).includes(v) ? (v as WindowDays) : null;
  } catch {
    return null;
  }
}

// ---------- since the last visit ----------

/** One line, shown only when something happened since the last visit. */
function SinceLine({ since, streak }: { since: SinceVisit; streak: ReturnType<typeof useStreak> }) {
  const parts: string[] = [];
  if (since.newGames) parts.push(since.newGames === 1 ? t("1 neue Partie") : t("{n} neue Partien", { n: since.newGames }));
  if (since.newAnalyzed) parts.push(t("{n} analysiert", { n: since.newAnalyzed }));
  const r = since.rating && since.rating.to !== since.rating.from ? since.rating : null;
  return (
    <section class="card span-12 pg-since">
      <span class="pg-since-when">{t("Seit deinem letzten Besuch {ago}", { ago: agoText(since.at) })}</span>
      <span class="pg-since-what">
        {parts.join(" · ")}
        {r && (
          <span class="pg-since-rating">
            {parts.length ? " · " : ""}
            {r.pool} {r.from} → <strong class="tnum">{r.to}</strong> <Delta value={r.to - r.from} />
          </span>
        )}
      </span>
      {streak && streak.current > 1 && <span class="pg-since-streak">{t("Serie: {n} Tage", { n: streak.current })}</span>}
    </section>
  );
}

// ---------- the balance of the last days ----------

const CHANGE_LABEL: Record<RecapChange["key"], string> = {
  games: t("Partien"),
  score: t("Punkte-Quote"),
  accuracy: t("Genauigkeit"),
  blunders: t("Patzer pro Partie"),
  rating: t("Wertung"),
};

/** Columns in the chart per window length: about two months, half a year, a year. */
const COLUMNS: Record<WindowDays, number> = { 7: 8, 30: 6, 90: 4 };

function verdictLine(changes: RecapChange[], cur: WindowStats, prev: WindowStats | undefined, days: number): { tone: "good" | "bad" | ""; text: string } {
  const v = recapVerdict(changes, cur, prev);
  switch (v.kind) {
    case "both":
      return v.dir === "better"
        ? { tone: "good", text: t("Klar besser als in den {d} Tagen davor: mehr Punkte und genauer gespielt.", { d: days }) }
        : { tone: "bad", text: t("Schwächer als in den {d} Tagen davor: weniger Punkte und ungenauer. Ein Blick auf die Patzer lohnt sich.", { d: days }) };
    case "accuracy":
      return v.dir === "better" ? { tone: "good", text: t("Du spielst klar genauer als in den {d} Tagen davor.", { d: days }) } : { tone: "bad", text: t("Du spielst klar ungenauer als in den {d} Tagen davor.", { d: days }) };
    case "score":
      return v.dir === "better" ? { tone: "good", text: t("Du holst klar mehr Punkte als in den {d} Tagen davor.", { d: days }) } : { tone: "bad", text: t("Du holst klar weniger Punkte als in den {d} Tagen davor.", { d: days }) };
    case "empty":
      return { tone: "", text: t("In den letzten {d} Tagen keine Partie. Wähle oben einen längeren Zeitraum.", { d: days }) };
    case "thin":
      return { tone: "", text: t("Für ein Urteil braucht es in beiden Zeiträumen mindestens {n} Partien. Bis dahin siehst du hier nur die Zahlen.", { n: v.need }) };
    default:
      return { tone: "", text: t("Kein klarer Unterschied: die Abweichungen liegen im Rahmen des Zufalls.") };
  }
}

function BalanceCard({ trends }: { trends: Trends | null }) {
  const today = localDay();
  const pool = trends ? mainPool(trends.ratings) : null;
  const ratings = (pool && trends?.ratings[pool]) || [];
  // Without a pick: 30 days, or 90 when 30 hold too few games for a verdict.
  const auto = useMemo((): WindowDays => {
    if (!trends) return 30;
    const in30 = windowStats(trends.daily, addDays(today, -29), today).games;
    return in30 >= MIN_GROUP_GAMES ? 30 : 90;
  }, [trends, today]);
  const [picked, setPicked] = useState<WindowDays | null>(readWindow);
  const days = picked ?? auto;
  const pick = (d: WindowDays) => {
    setPicked(d);
    try {
      localStorage.setItem(WINDOW_KEY, String(d));
    } catch {
      // The pick then lasts for this visit only.
    }
  };
  const series = useMemo(() => (trends ? windowSeries(trends.daily, days, today, COLUMNS[days], ratings) : []), [trends, days, today, ratings]);
  if (!trends) return <div class="card span-12 skeleton" style={{ height: "320px" }} />;
  const cur = series[series.length - 1];
  const prev = series[series.length - 2];
  const changes = compareWindows(cur, prev);
  const verdict = verdictLine(changes, cur, prev, days);
  const maxGames = Math.max(1, ...series.map((p) => p.games));

  const valueOf = (c: RecapChange): string => {
    if (c.value === null) return "–";
    if (c.key === "score") return `${Math.round(c.value)} %`;
    if (c.key === "accuracy") return cur.analyzed >= SHOW_ANALYZED ? de(c.value) : "–";
    if (c.key === "blunders") return cur.analyzed >= SHOW_ANALYZED ? de(c.value, 2) : "–";
    return String(Math.round(c.value));
  };
  const subOf = (c: RecapChange): string | undefined => {
    if (c.key === "games") return prev ? t("vorher {n}", { n: prev.games }) : undefined;
    if (c.key === "score") return cur.games ? t("{w} S · {d} R · {l} N", { w: cur.wins, d: cur.draws, l: cur.losses }) : undefined;
    if (c.key === "accuracy" || c.key === "blunders") {
      if (!cur.analyzed) return t("keine analysierte Partie");
      if (cur.analyzed < SHOW_ANALYZED) return t("erst {n} analysiert", { n: cur.analyzed });
      return c.key === "accuracy" ? t("aus {n} analysierten Partien", { n: cur.analyzed }) : undefined;
    }
    return undefined;
  };

  return (
    <section class="card span-12 pg-recap">
      <div class="pg-recap-head">
        <div>
          <h3>{t("Letzte {d} Tage", { d: days })}</h3>
          <p class="card-sub">{prev ? t("{range}, verglichen mit den {d} Tagen davor ({before})", { range: rangeText(cur), d: days, before: rangeText(prev) }) : rangeText(cur)}</p>
        </div>
        <div class="segmented small-seg" role="group" aria-label={t("Zeitraum")}>
          {WINDOW_CHOICES.map((d) => (
            <button key={d} class={days === d ? "active" : ""} aria-pressed={days === d} onClick={() => pick(d)}>
              {t("{d} Tage", { d })}
            </button>
          ))}
        </div>
      </div>
      <p class={`pg-verdict ${verdict.tone}`}>{verdict.text}</p>
      <div class="pg-recap-grid">
        {changes
          .filter((c) => c.key !== "rating" || pool)
          .map((c) => {
            const tone = c.verdict === "better" ? "good" : c.verdict === "worse" ? "bad" : undefined;
            const showDelta = c.key !== "games" && c.delta !== null && valueOf(c) !== "–";
            return (
              <Stat key={c.key} label={c.key === "rating" && pool ? t("Wertung {pool}", { pool }) : CHANGE_LABEL[c.key]} value={valueOf(c)} sub={subOf(c)} tone={tone}>
                {showDelta && (
                  <Delta
                    value={c.key === "blunders" ? Math.round((c.delta as number) * 100) / 100 : c.key === "accuracy" ? Math.round((c.delta as number) * 10) / 10 : Math.round(c.delta as number)}
                    unit={c.key === "score" ? t(" Punkte") : ""}
                    lowerIsBetter={c.key === "blunders"}
                    digits={c.key === "blunders" ? 2 : undefined}
                    // Green or red only where the change passed the test; a rating wobbles by a game or two.
                    neutral={c.key === "rating" ? Math.abs(c.delta as number) < RATING_NOISE : c.verdict === null}
                  />
                )}
              </Stat>
            );
          })}
      </div>
      <div class="pg-cols" role="img" aria-label={t("Partien je Abschnitt von {d} Tagen", { d: days })}>
        {series.map((p, i) => (
          <div key={p.from} class={`pg-col${p.current ? " current" : ""}${i === series.length - 2 ? " before" : ""}`} title={`${rangeText(p)}: ${p.games === 1 ? t("1 Partie") : t("{n} Partien", { n: p.games })}${p.analyzed >= SHOW_ANALYZED && p.accuracy !== null ? ` · ${t("Genauigkeit")} ${de(p.accuracy)}` : ""}`}>
            <span class="pg-col-n tnum">{p.games}</span>
            <span class="pg-col-bar" style={{ height: `${p.games ? Math.max(4, (p.games / maxGames) * 76) : 2}px` }} />
            <span class="pg-col-label">{days === 7 ? shortDay(p.from) : shortDay(p.to)}</span>
          </div>
        ))}
      </div>
      <Foot>
        {t("Die Zeiträume enden heute und sind gleich lang, so ist ein laufender Zeitraum nie im Nachteil. Säulen: Partien je Abschnitt, die letzten beiden sind die verglichenen. „Klar besser“ oder „klar schlechter“ steht nur da, wenn beide Zeiträume mindestens {g} Partien (für die Genauigkeit {a} analysierte) haben und der Unterschied größer ist als der Zufall erklären kann. Genauigkeit und Patzer erscheinen ab {s} analysierten Partien. Die Wertung ist die Bedenkzeit, die du zuletzt am meisten spielst.", {
          g: MIN_GROUP_GAMES,
          a: MIN_ANALYZED,
          s: SHOW_ANALYZED,
        })}
      </Foot>
    </section>
  );
}

// ---------- direction ----------

function DirectionCards({ current, previous, label }: { current: PlayerProfile; previous: PlayerProfile | null; label: string }) {
  const cmp = comparePeriods(current, previous);
  const moved = [...cmp.improved, ...cmp.declined];
  const weak = current.weaknesses[0];
  // Only a change that passed the noise test is named next to the weakness.
  const weakChange = weak ? moved.find((s) => s.key === weak.key) : undefined;
  const cat = weak ? skillCategory(weak.key, current.exercises) : undefined;
  const noBefore = !previous || !previous.total_games;
  const changeEmpty = noBefore
    ? t("Im gleich langen Zeitraum davor hast du keine Partien, deshalb gibt es noch keinen Vergleich.")
    : t("Keine Fähigkeit hat sich klar verändert. Kleine Schwankungen zähle ich nicht als Fortschritt oder Rückschritt.");
  const weakEmpty = t("Keine klare Schwäche: dafür zeigen deine analysierten Partien noch kein eindeutiges Muster.");

  // Two nearly empty cards say less than one sentence.
  if (!moved.length && !weak) {
    return (
      <section class="card span-12 pg-pair pg-quiet">
        <p class="small muted">
          {changeEmpty} {weakEmpty}
        </p>
      </section>
    );
  }
  return (
    <>
      <section class={`card ${weak ? "span-6" : "span-12"} pg-pair`}>
        <header class="card-head">
          <div>
            <h3>{t("Veränderte Fähigkeiten")}</h3>
            <p class="card-sub">{t("{label} gegenüber dem gleich langen Zeitraum davor", { label })}</p>
          </div>
        </header>
        {moved.length ? (
          <ul class="pg-moves">
            {moved.map((s) => (
              <li key={s.key}>
                <span class="pg-move-name">{s.name}</span>
                <span class="small muted tnum">
                  {Math.round(s.previous as number)} → {Math.round(s.score)}
                </span>
                <span class={`pg-tag ${(s.delta as number) > 0 ? "good" : "bad"}`}>{(s.delta as number) > 0 ? `+${Math.round(s.delta as number)}` : `−${Math.abs(Math.round(s.delta as number))}`}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p class="small muted">{changeEmpty}</p>
        )}
        {!weak && <p class="small muted">{weakEmpty}</p>}
      </section>
      {weak && (
      <section class="card span-6 pg-pair">
        <header class="card-head">
          <div>
            <h3>{t("Größte Baustelle")}</h3>
            <p class="card-sub">{t("Was dich am meisten Punkte kostet ({label})", { label })}</p>
          </div>
        </header>
            {weakChange && (
              <span class={`pg-tag ${(weakChange.delta as number) > 0 ? "good" : "bad"}`}>
                {(weakChange.delta as number) > 0 ? t("wird besser: +{n}", { n: Math.round(weakChange.delta as number) }) : t("wird schwächer: {n}", { n: Math.round(weakChange.delta as number) })}
              </span>
            )}
            <h4>{weak.title}</h4>
            <div class="small muted">
              <InsightText text={weak.text} />
            </div>
            <button class="btn primary small" style={{ alignSelf: "flex-start" }} onClick={() => navigate(cat ? { view: "training", tab: "uebungen", category: cat } : { view: "training" })}>
              <IconPlay /> {t("Gezielt üben")}
            </button>
      </section>
      )}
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
  if (!goals || !trends) return <div class="card span-12 skeleton" style={{ height: "160px" }} />;
  const today = localDay();
  const pool = mainPool(trends.ratings);
  const rating = lastRating(trends.ratings, pool);
  const recent = windowStats(trends.daily, addDays(today, -(GOAL_DAYS - 1)), today);
  const progress = goalProgress(goals, recent, trends.ratings);
  const recentAcc = recent.analyzed >= SHOW_ANALYZED ? recent.accuracy : null;
  const recentBl = recent.analyzed >= SHOW_ANALYZED ? recent.blunders : null;
  const save = (next: Goals) => {
    setGoals(next);
    void setSetting(GOALS_KEY, next);
  };
  const start = (key: keyof Goals) => {
    setEdit(key);
    const cur = progress.find((p) => p.key === key);
    const suggest = key === "rating" ? (rating ? Math.ceil((rating.value + 50) / 50) * 50 : 1200) : key === "accuracy" ? Math.ceil((recentAcc ?? 75) + 2) : Math.max(0.2, Math.round((recentBl ?? 1) * 0.75 * 10) / 10);
    setDraft(String(cur?.target ?? suggest));
  };
  const commit = (key: keyof Goals) => {
    const n = Number(draft.replace(",", "."));
    if (!Number.isFinite(n) || n <= 0) return setEdit(null);
    if (key === "rating" && rating) save({ ...goals, rating: { pool: rating.pool, target: Math.round(n), start: goals.rating?.pool === rating.pool ? goals.rating.start : rating.value } });
    // Where the player stands now: the bar measures the way from here to the target.
    if (key === "accuracy") save({ ...goals, accuracy: { target: Math.min(100, n), start: goals.accuracy?.start ?? recentAcc ?? undefined } });
    if (key === "blunders") save({ ...goals, blunders: { target: n, start: goals.blunders?.start ?? recentBl ?? undefined } });
    setEdit(null);
  };
  const remove = (key: keyof Goals) => {
    const next = { ...goals };
    delete next[key];
    save(next);
  };
  const KINDS: { key: keyof Goals; title: string; hint: string }[] = [
    { key: "rating", title: t("Wertungsziel"), hint: goals.rating ? goals.rating.pool : rating ? rating.pool : t("braucht gewertete Partien") },
    { key: "accuracy", title: t("Genauigkeitsziel"), hint: t("Ø der letzten {d} Tage", { d: GOAL_DAYS }) },
    { key: "blunders", title: t("Patzerziel"), hint: t("höchstens, Ø der letzten {d} Tage", { d: GOAL_DAYS }) },
  ];
  const fmtValue = (key: keyof Goals, v: number | null) => (v === null ? "–" : key === "rating" ? String(Math.round(v)) : key === "accuracy" ? de(v) : de(v, 2));
  const status = (p: GoalProgress) => {
    if (p.met) return t("Geschafft!");
    if (!p.enough) return t("Zählt ab {n} analysierten Partien in den letzten {d} Tagen.", { n: MIN_ANALYZED, d: GOAL_DAYS });
    if (p.key === "rating" && p.value !== null) return t("Noch {n} Punkte", { n: Math.max(0, Math.round(p.target - p.value)) });
    return t("{n} % des Wegs geschafft", { n: Math.round(p.progress * 100) });
  };
  const set = KINDS.filter((k) => progress.some((p) => p.key === k.key) || edit === k.key);
  const open = KINDS.filter((k) => !set.includes(k));
  return (
    <section class="card span-12 pg-goals-card">
      {set.length > 0 && (
        <div class="pg-goals">
          {set.map((k) => {
            const p = progress.find((x) => x.key === k.key);
            return (
              <div key={k.key} class={`pg-goal${p?.met ? " met" : ""}`}>
                <div class="pg-goal-head">
                  <strong>{k.title}</strong>
                  <span class="small muted">{k.hint}</span>
                </div>
                {edit === k.key ? (
                  <GoalEditor
                    label={k.title}
                    step={k.key === "rating" ? 10 : k.key === "accuracy" ? 0.5 : 0.1}
                    draft={draft}
                    setDraft={setDraft}
                    onSave={() => commit(k.key)}
                    onCancel={() => setEdit(null)}
                  />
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
                ) : null}
              </div>
            );
          })}
        </div>
      )}
      {open.length > 0 && (
        <div class="pg-goal-add">
          <span class="small muted">{set.length ? t("Weiteres Ziel:") : t("Setz dir ein Ziel, ich halte den Stand hier fest. Gilt auf all deinen Geräten.")}</span>
          <div class="pg-goal-edit">
            {open.map((k) => (
              <button key={k.key} class="btn small" disabled={k.key === "rating" && !rating} onClick={() => start(k.key)}>
                + {k.title}
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

function GoalEditor({ label, step, draft, setDraft, onSave, onCancel }: { label: string; step: number; draft: string; setDraft: (v: string) => void; onSave: () => void; onCancel: () => void }) {
  return (
    <form
      class="pg-goal-edit"
      onSubmit={(e) => {
        e.preventDefault();
        onSave();
      }}
    >
      <input type="number" inputMode="decimal" step={step} min="0" value={draft} onInput={(e) => setDraft((e.target as HTMLInputElement).value)} aria-label={label} autoFocus />
      <button class="btn small primary" type="submit">
        {t("Speichern")}
      </button>
      <button class="btn small ghost" type="button" onClick={onCancel}>
        {t("Abbrechen")}
      </button>
    </form>
  );
}

// ---------- page ----------

export function DevelopmentView() {
  const { profile, comparison, games, usernames, loading, error, filters, setFilters, excludeBullet } = useProfile({ page: "development", compare: true, pickable: false });
  const full = useAllTimeProfile(games, usernames, filters, excludeBullet);
  const streak = useStreak();
  // With no games the all-time profile is never built; the cards then show their empty state.
  const noGames = !loading && games.length === 0;
  const trends = useMemo(() => (noGames ? { daily: [], ratings: {} } : trendsOf(full.profile)), [full.profile, noGames]);
  // The visit is recorded over all formats and colours only: with a filter the
  // counts shrink and grow, and "13 new games" would just be a changed filter.
  const unfiltered = filters.format === DEFAULT_FILTERS.format && filters.color === DEFAULT_FILTERS.color;
  const snap = useMemo((): VisitSnapshot | null => {
    if (!full.profile || !trends || !unfiltered) return null;
    return { at: Date.now(), games: full.profile.total_games, analyzed: full.profile.analyzed_games, rating: lastRating(trends.ratings, mainPool(trends.ratings)) };
  }, [full.profile, trends, unfiltered]);
  const since = useSinceVisit(snap);
  // When the player's own games were played, for the report's period chips.
  const times = useMemo(() => (usernames?.length ? filterGames(games, usernames, "All Colors", statsFormat("All Formats", excludeBullet)).map(([g]) => extractGameTimestamp(g)) : []), [games, usernames, excludeBullet]);
  usePageGuide("development", Boolean(profile && trends));

  const header = <PageHeader toolbar={<FilterBar filters={filters} onChange={setFilters} hideDate />} actions={<GuideButton id="development" />} />;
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
        {unfiltered && since && sinceHasNews(since) && <SinceLine since={since} streak={streak} />}
        {times.length > 0 && <WrappedCard times={times} />}
        <Section section={sectionOf("development", "puls")} defaultOpen>
          <BalanceCard trends={trends} />
        </Section>
        {comparison && !comparison.current.is_empty && (
          <Section section={sectionOf("development", "richtung")}>
            <DirectionCards current={comparison.current} previous={comparison.previous} label={comparison.label} />
          </Section>
        )}
        {full.profile?.deep && full.profile.deep.evolution.blocks.length >= 2 && (
          <Section section={sectionOf("development", "blocks")}>
            <EvolutionTiles d={full.profile.deep} />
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
