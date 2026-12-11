// The season: the calendar month's table, who won the weeks and the months so
// far, every pairing in a crosstable, the form curve and the group's records.
//
// The table and the winners count Liga-Punkte (domain/players/liga.ts). The
// crosstable, the form curve and the records read the last 90 days with the
// league's fairness rules, as they did on the former league page.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";

import { statsFormat } from "../../domain/analysisDepth";
import { trFilter } from "../../domain/i18n";
import { filterGames, parsePlayedAt, withoutBots } from "../../domain/metrics";
import { PAGE_PERIODS } from "../../domain/periods";
import {
  buildCrosstable,
  buildRanking,
  comparisonPeriod,
  type CrossCell,
  type Crosstable,
  groupMomentum,
  groupRecords,
  type GroupRecord,
  type HeadToHead,
  ligaTable,
  MOMENTUM_WEEKS,
  type MomentumRow,
  pairForecast,
  type Ranking,
  SEASON_MIN_GAMES,
  seasonOf,
  type TrackedPlayer,
  WEEK_MIN_GAMES,
  weekEndOf,
  weekNumber,
  weekStartOf,
} from "../../domain/players";
import type { StoredGame } from "../../domain/types";
import { locale, t } from "../../i18n";
import { useWidth } from "../charts";
import { IconBolt, IconCrown, IconFlame, IconRise, IconShield, IconSpark, IconStar, IconSwords, IconTrophy } from "../icons";
import { Foot, Hero, HeroStat } from "../kit";
import { navigate } from "../router";
import { useBulletPrefs } from "../useAnalysisPrefs";
import { Avatar, de, half, pct0, plural, profileFor, toneOf, Who } from "./common";
import { LigaRows, pts, seasonRows, standing, useLiga } from "./Liga";

type Tones = Record<string, string>;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** Win or loss tint over the cell, stronger the further the score is from 50 %. */
const heatOf = (pct: number | null) => {
  if (pct === null) return undefined;
  const d = (pct - 50) / 50;
  const mix = Math.round(Math.min(1, Math.abs(d)) * 50);
  const c = `color-mix(in srgb, var(${d >= 0 ? "--win" : "--loss"}) ${mix}%, transparent)`;
  return { backgroundImage: `linear-gradient(${c}, ${c})` };
};

function CrosstableCard({
  cross,
  tones,
  forecast,
  onPick,
}: {
  cross: Crosstable;
  tones: Tones;
  forecast: (a: string, b: string) => number | null;
  onPick: (a: string, b: string) => void;
}) {
  const [mode, setMode] = useState<"results" | "forecast">("results");
  const ms = cross.members;
  return (
    <section class="card tile span-7 lg-cross">
      <div class="tile-head">
        <h3>{t("Kreuztabelle")}</h3>
        <div class="segmented small-seg" role="tablist">
          <button class={mode === "results" ? "active" : ""} onClick={() => setMode("results")}>
            
            {t("Ergebnisse")}
          </button>
          <button class={mode === "forecast" ? "active" : ""} onClick={() => setMode("forecast")}>
            
            {t("Prognose")}
          </button>
        </div>
      </div>
      <div class="table-scroll">
        <table class="lg-cross-table">
          <thead>
            <tr>
              <th />
              {ms.map((m) => (
                <th key={m.id} title={m.name}>
                  <Avatar name={m.name} tone={tones[m.id]} size="sm" />
                </th>
              ))}
              <th class="num">{mode === "results" ? t("Gesamt") : ""}</th>
            </tr>
          </thead>
          <tbody>
            {ms.map((row, i) => (
              <tr key={row.id} class={row.is_me ? "me" : ""}>
                <th scope="row">
                  <Who name={row.name} tone={tones[row.id]} />
                </th>
                {ms.map((col, j) => {
                  if (i === j) return <td key={col.id} class="diag" />;
                  if (mode === "forecast") {
                    const p = forecast(row.id, col.id);
                    return (
                      <td key={col.id}>
                        <button class="lg-cell" style={heatOf(p === null ? null : p * 100)} onClick={() => onPick(row.id, col.id)} title={t("{name} gegen {name2}: erwartet {pct0} der Punkte", { name: row.name, name2: col.name, pct0: pct0(p === null ? null : p * 100) })}>
                          {p === null ? "·" : Math.round(p * 100)}
                        </button>
                      </td>
                    );
                  }
                  const c = cross.cells[i][j] as CrossCell;
                  if (!c.games) {
                    return (
                      <td key={col.id}>
                        <button class="lg-cell empty" onClick={() => onPick(row.id, col.id)} title={t("{name} und {name2} haben noch nicht gegeneinander gespielt", { name: row.name, name2: col.name })}>
                          ·
                        </button>
                      </td>
                    );
                  }
                  return (
                    <td key={col.id}>
                      <button
                        class="lg-cell"
                        style={heatOf(c.score_pct)}
                        onClick={() => onPick(row.id, col.id)}
                        title={t("{name} gegen {name2}: {wins} Siege, {draws} Remis, {losses} Niederlagen", { name: row.name, name2: col.name, wins: c.wins, draws: c.draws, losses: c.losses })}
                      >
                        <strong class="tnum">{half(c.points)}</strong>
                        <small class="tnum">/{c.games}</small>
                      </button>
                    </td>
                  );
                })}
                <td class="num total tnum">
                  {mode === "results" && cross.totals[i].games ? (
                    <>
                      <strong>{half(cross.totals[i].points)}</strong>
                      <span class="faint">/{cross.totals[i].games}</span>
                    </>
                  ) : (
                    ""
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Foot>
        {mode === "results"
          ? t("Punkte der Zeile gegen die Spalte aus {plural}. Tippe auf ein Feld: dann battlen die beiden unten.", { plural: plural(cross.total_games, t("direkten Partie"), t("direkten Partien")) })
          : t("Erwartete Punkte der Zeile gegen die Spalte in Prozent, aus eurem Spiel ohne Wertung und den direkten Partien.")}
      </Foot>
    </section>
  );
}

const SHORT_DATE = (tk: number) => new Date(tk * 1000).toLocaleDateString(locale(), { day: "2-digit", month: "2-digit" });

/** Spans the form curve offers, in weeks. */
const FORM_SPANS: [string, number][] = [
  ["8 W", 8],
  ["12 W", 12],
  ["6 M", 26],
  ["1 J", 52],
];

function FormRace({ rows, tones, span, onSpan, dataWeeks }: { rows: MomentumRow[]; tones: Tones; span: number; onSpan: (weeks: number) => void; dataWeeks: number }) {
  const [focus, setFocus] = useState<string | null>(null);
  // Spans the history can fill, plus the first one that covers all of it.
  const cover = FORM_SPANS.find(([, w]) => w >= dataWeeks)?.[1] ?? FORM_SPANS[FORM_SPANS.length - 1][1];
  const spans = FORM_SPANS.filter(([, w]) => w <= cover || w === span);
  const [ref, w] = useWidth<HTMLDivElement>(560);
  const vals = rows.flatMap((r) => r.weeks.map((wk) => wk.smooth)).filter((v): v is number => v !== null);
  const weeks = rows[0]?.weeks ?? [];
  const h = clamp(Math.round(w * 0.55), 220, 340);
  const pad = { l: 34, r: 12, t: 12, b: 26 };
  const lo = vals.length ? Math.floor(Math.min(...vals) - 1) : 70;
  const hi = vals.length ? Math.ceil(Math.max(...vals) + 1) : 90;
  const n = Math.max(1, weeks.length - 1);
  const sx = (i: number) => pad.l + (i / n) * (w - pad.l - pad.r);
  const sy = (v: number) => pad.t + (1 - (v - lo) / Math.max(1, hi - lo)) * (h - pad.t - pad.b);
  const path = (r: MomentumRow) => {
    let d = "";
    let pen = false;
    r.weeks.forEach((wk, i) => {
      if (wk.smooth === null) {
        pen = false;
        return;
      }
      d += `${pen ? "L" : "M"}${sx(i).toFixed(1)},${sy(wk.smooth).toFixed(1)}`;
      pen = true;
    });
    return d;
  };
  // About five date labels, the newest always, none crowding it.
  const labelStep = Math.max(1, Math.ceil(weeks.length / 5));
  const step = Math.max(1, Math.round((hi - lo) / 4));
  const yt: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) yt.push(v);
  return (
    <section class="card tile span-7 lg-race">
      <div class="tile-head">
        <h3>{t("Formkurve")}</h3>
        <span class="tile-sub">{t("Genauigkeit pro Woche, fair nach Bedenkzeit")}</span>
      </div>
      <div class="segmented small-seg chart-range" role="group" aria-label={t("Zeitraum der Formkurve")}>
        {spans.map(([l, w]) => (
          <button key={l} class={span === w ? "active" : ""} onClick={() => onSpan(w)}>
            {l}
          </button>
        ))}
      </div>
      {vals.length ? (
        <>
          <div ref={ref} class="lg-race-plot">
            <svg width={w} height={h} role="img" aria-label={t("Genauigkeit pro Woche je Spieler")}>
              {yt.map((v) => (
                <g key={v}>
                  <line class="grid" x1={pad.l} x2={w - pad.r} y1={sy(v)} y2={sy(v)} />
                  <text class="axis" x={pad.l - 6} y={sy(v) + 4} text-anchor="end">
                    {v}
                  </text>
                </g>
              ))}
              {weeks.map((wk, i) =>
                (i % labelStep === 0 && weeks.length - 1 - i >= labelStep / 2) || i === weeks.length - 1 ? (
                  <text key={wk.start} class="axis" x={sx(i)} y={h - 8} text-anchor="middle">
                    {SHORT_DATE(wk.start)}
                  </text>
                ) : null,
              )}
              {rows.map((r) => (
                <g key={r.id} class={`ln ${tones[r.id]}${focus && focus !== r.id ? " dim" : ""}${r.is_me ? " me" : ""}`}>
                  <path d={path(r)} />
                  {r.weeks.map((wk, i) =>
                    wk.smooth !== null && wk.accuracy !== null ? (
                      <circle key={i} cx={sx(i)} cy={sy(wk.smooth)} r={2.6}>
                        <title>{t("{name}, Woche ab {SHORT_DATE}: {de} % (Schnitt über drei Wochen), {plural} in der Woche", { name: r.name, SHORT_DATE: SHORT_DATE(wk.start), de: de(wk.smooth, 1), plural: plural(wk.games, t("Partie"), t("Partien")) })}</title>
                      </circle>
                    ) : null,
                  )}
                </g>
              ))}
            </svg>
          </div>
          <div class="lg-race-legend">
            {rows.map((r) => (
              <button key={r.id} class={`chip${focus === r.id ? " on" : ""}`} onClick={() => setFocus(focus === r.id ? null : r.id)}>
                <span class={`lg-key ${tones[r.id]}`} /> {r.name}
              </button>
            ))}
          </div>
        </>
      ) : (
        <p class="muted small">{t("In diesem Zeitraum gibt es noch zu wenige analysierte Partien für eine Formkurve.")}</p>
      )}
      <Foot>{t("Gleitender Schnitt über drei Wochen. Tippe auf einen Namen, um ihn hervorzuheben.")}</Foot>
    </section>
  );
}

const RECORD_ICON: Record<string, () => preact.JSX.Element> = {
  peak: IconBolt,
  best_game: IconStar,
  streak: IconFlame,
  comeback: IconRise,
  mate: IconSwords,
  upset: IconCrown,
  clean: IconShield,
  duel: IconSpark,
};

/** Columns that fill every row about evenly: 7 records as 4 + 3, not 5 + 2. */
const fameColumns = (n: number) => (n <= 5 ? Math.max(1, n) : Math.ceil(n / Math.ceil(n / 5)));

function HallOfFame({ records, tones }: { records: GroupRecord[]; tones: Tones }) {
  const set = records.filter((r) => r.holder);
  const open = records.filter((r) => !r.holder);
  return (
    <section class="card tile span-12 lg-fame">
      <div class="tile-head">
        <h3>
          <IconTrophy />  {t("Ruhmeshalle")}
        </h3>
        <span class="tile-sub">{t("nur was wirklich selten ist · bei Gleichstand zählt, wer zuerst da war")}</span>
      </div>
      {set.length ? (
        <div class="lg-fame-grid" style={{ "--cols": fameColumns(set.length) } as Record<string, number>}>
          {set.map((r) => {
            const Icon = RECORD_ICON[r.key] ?? IconTrophy;
            const holder = r.holder as NonNullable<GroupRecord["holder"]>;
            const body = (
              <>
                <span class="lg-fame-top">
                  <span class={`lg-fame-icon k-${r.key}`}>
                    <Icon />
                  </span>
                  <span class="lg-fame-title">{r.title}</span>
                </span>
                <strong class="lg-fame-value">{r.text}</strong>
                <span class="lg-fame-who">
                  <Avatar name={holder.name} tone={tones[holder.id]} size="sm" />
                  <strong>{holder.name}</strong>
                </span>
                <span class="faint small">{r.detail}</span>
                <span class="faint small">
                  {r.runner_up ? `${r.tied ? t("Eingestellt") : t("Dahinter")}: ${r.runner_up.name}, ${r.runner_up.text}` : t("Bisher der Einzige über der Hürde")}
                </span>
              </>
            );
            return r.game_id ? (
              <button key={r.key} class={`lg-fame-card${holder.is_me ? " me" : ""}`} onClick={() => navigate({ view: "analysis", gameId: r.game_id as string })} title={t("Partie öffnen")}>
                {body}
              </button>
            ) : (
              <div key={r.key} class={`lg-fame-card${holder.is_me ? " me" : ""}`}>
                {body}
              </div>
            );
          })}
        </div>
      ) : (
        <p class="muted small">{t("Noch hat niemand eine der Hürden geschafft. Rekorde gibt es hier nur für Seltenes, nicht für Alltägliches.")}</p>
      )}
      {open.length > 0 && (
        <p class="faint small" style={{ margin: "10px 0 0" }}>
          
          {t("Noch offen: {n}.", { n: open.map((r) => `${r.title} (${r.bar})`).join(" · ") })}</p>
      )}
    </section>
  );
}

// ---------- explanation ----------

// Months before this one whose champions are listed.
const PAST_SEASONS = 3;

export function SaisonPage({ players, games, me }: { players: TrackedPlayer[]; games: StoredGame[]; me: string[] }) {
  const { friends, league, now, mePic } = useLiga(players, games, me);
  const [ranking, setRanking] = useState<Ranking | null>(null);
  const { excludeBullet, ready } = useBulletPrefs();
  // Games against computers never count among friends (their ratings are no human yardstick).
  const human = useMemo(() => withoutBots(games), [games]);
  const fmt = statsFormat("All Formats", excludeBullet);
  const group = league;
  const date = useMemo(() => comparisonPeriod(games, group.map((g) => g.usernames), fmt, PAGE_PERIODS.league), [games, group, fmt]);
  const tones = useMemo(() => Object.fromEntries(league.map((p) => [p.id, toneOf(players, p.id)])) as Tones, [players, league]);
  // Profiles per player, so a change of the group only re-ranks. Cleared when the games change.
  const cache = useRef<{ games: StoredGame[]; map: Map<string, ReturnType<typeof profileFor>> }>({ games, map: new Map() });

  // The ranking gives the crosstable its forecast and the form curve its time-control fairness.
  useEffect(() => {
    if (!friends.length || !ready) return;
    let alive = true;
    if (cache.current.games !== games) cache.current = { games, map: new Map() };
    const map = cache.current.map;
    const profileOf = (names: string[]) => {
      const key = `${names.join(",")}|${fmt}|${date}`;
      let p = map.get(key);
      if (!p) {
        p = profileFor(human, names, fmt, date);
        p.catch(() => map.delete(key));
        map.set(key, p);
      }
      return p;
    };
    Promise.all(group.map((g) => profileOf(g.usernames)))
      .then((profiles) => alive && setRanking(buildRanking(group.map((g, i) => ({ ...g, profile: profiles[i] })), games, { format: fmt, date })))
      // Without a ranking the page keeps its tables; forecast and fairness stay out.
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [group, games, fmt, date, ready]);

  const cross = useMemo(() => buildCrosstable(group, human, fmt, date), [group, human, fmt, date]);
  const forecast = useMemo(() => {
    const index = new Map(cross.members.map((m, i) => [m.id, i]));
    const h2hOf = (a: string, b: string): HeadToHead | null => {
      const i = index.get(a);
      const j = index.get(b);
      const c = i === undefined || j === undefined ? null : cross.cells[i][j];
      return c && c.games ? { games: c.games, wins: c.wins, draws: c.draws, losses: c.losses, score_pct: c.score_pct, recent: [] } : null;
    };
    return (a: string, b: string) => (ranking && ranking.rows.some((r) => r.id === a) && ranking.rows.some((r) => r.id === b) ? (pairForecast(ranking, a, b, h2hOf(a, b))?.p ?? null) : null);
  }, [ranking, cross]);
  const [formSpan, setFormSpan] = useState(MOMENTUM_WEEKS);
  // Weeks back to the group's oldest game, so the curve offers no empty spans.
  const dataWeeks = useMemo(() => {
    let oldest = Infinity;
    for (const g of group) for (const [game] of filterGames(human, g.usernames)) oldest = Math.min(oldest, parsePlayedAt(game) ?? Infinity);
    return Number.isFinite(oldest) ? Math.ceil((Date.now() / 1000 - oldest) / (7 * 86400)) : 0;
  }, [group, human]);
  const curve = useMemo(() => groupMomentum(group, human, { format: fmt, date, effects: ranking?.speed_effects, weeks: formSpan }), [ranking, formSpan, group, human, fmt, date]);
  const records = useMemo(() => groupRecords(group, games, fmt, date), [group, games, fmt, date]);

  const season = seasonOf(now);
  const table = useMemo(() => ligaTable(league, season.from, season.to, SEASON_MIN_GAMES), [league, season.from]);
  // Who won what so far: the finished weeks of this month, then the champions of the months before.
  const winners = useMemo(() => {
    const out: { label: string; name: string; id: string; points: number }[] = [];
    const first = (from: number, to: number, min: number) => ligaTable(league, from, to, min).find((r) => r.rank === 1);
    for (let from = weekStartOf(weekStartOf(now) - 86400); weekEndOf(from) > season.from; from = weekStartOf(from - 86400)) {
      const w = first(from, weekEndOf(from), WEEK_MIN_GAMES);
      if (w) out.push({ label: t("Woche {n}", { n: weekNumber(from) }), name: w.name, id: w.id, points: w.points });
    }
    let s = seasonOf(season.from - 86400);
    for (let k = 0; k < PAST_SEASONS; k++, s = seasonOf(s.from - 86400)) {
      const w = first(s.from, s.to, SEASON_MIN_GAMES);
      if (w) out.push({ label: t("Meister {month}", { month: new Date(s.from * 1000).toLocaleDateString(locale(), { month: "long" }) }), name: w.name, id: w.id, points: w.points });
    }
    return out;
  }, [league, now, season.from]);

  if (!friends.length) {
    return (
      <div class="empty">
        <p>{t("Die Saison beginnt, sobald du Freunde hinzugefügt hast.")}</p>
        <button class="btn primary" onClick={() => navigate({ view: "players", tab: "alle" })}>
          {t("Freunde hinzufügen")}
        </button>
      </div>
    );
  }
  const stand = standing(table, SEASON_MIN_GAMES);
  const mine = table.find((r) => r.is_me);
  const month = new Date(season.from * 1000).toLocaleDateString(locale(), { month: "long", year: "numeric" });
  return (
    <div class="dash liga saison">
      <Hero
        kicker={`${t("Saison {month}", { month })} · ${t("noch {n} Tage", { n: Math.ceil((season.to - now) / 86400) })}`}
        title={stand.title}
        sub={stand.sub}
        aside={<HeroStat big={mine && !mine.no_level && mine.games ? pts(mine.points) : "–"} label={t("Liga-Punkte")} sub={plural(mine?.games ?? 0, t("Partie"), t("Partien"))} />}
      />
      <section class="card tile span-7">
        <div class="tile-head">
          <h3>{t("Saisontabelle")}</h3>
          <span class="spacer" />
          <button class="btn small" onClick={() => navigate({ view: "players" })}>
            {t("Zur Woche")}
          </button>
        </div>
        <LigaRows rows={seasonRows(table)} players={players} mePic={mePic} />
      </section>
      <section class="card tile span-5">
        <div class="tile-head">
          <h3>{t("Sieger bisher")}</h3>
        </div>
        {winners.length ? (
          <ul class="liga-ticker">
            {winners.map((w) => (
              <li key={w.label} class="liga-event liga-winner">
                <Avatar name={w.name} tone={tones[w.id]} size="sm" pic={w.id === "ich" ? mePic : null} />
                <span class="liga-name">
                  <strong>{w.name}</strong>
                  <span class="faint small">{w.label}</span>
                </span>
                <strong class="tnum">{pts(w.points)}</strong>
              </li>
            ))}
          </ul>
        ) : (
          <p class="muted small">{t("Noch keine Woche mit einem Sieger. Der erste steht am Montag hier.")}</p>
        )}
      </section>
      <CrosstableCard cross={cross} tones={tones} forecast={forecast} onPick={(a, b) => (a === "ich" || b === "ich") && a !== b && navigate({ view: "players", playerId: a === "ich" ? b : a })} />
      <FormRace rows={curve} tones={tones} span={formSpan} onSpan={setFormSpan} dataWeeks={dataWeeks} />
      <HallOfFame records={records} tones={tones} />
      <p class="faint small span-12">{t("Kreuztabelle, Formkurve und Rekorde: {period}", { period: trFilter(date) })}</p>
    </div>
  );
}
