// The league: this week's table among friends, the season and what happened.
// The landing page of the players area and the card on the start page.
import type { ComponentChildren } from "preact";
import { useContext, useEffect, useMemo, useState } from "preact/hooks";

import { readMark, seenLiga } from "../../app/ligaNews";
import { type Account, pictureAccount } from "../../app/avatars";
import { statsFormat } from "../../domain/analysisDepth";
import { trFilter } from "../../domain/i18n";
import { PAGE_PERIODS } from "../../domain/periods";
import {
  aheadOf,
  comparisonPeriod,
  directRecord,
  DUEL_FACTOR,
  LEVEL_DAYS,
  LIGA_K,
  type LigaGame,
  ligaMedals,
  type LigaPlayer,
  ligaPlayers,
  type LigaRow,
  ligaTable,
  ligaTicker,
  type Medals,
  neighbours,
  passedBy,
  perfectWeeks,
  playerStrength,
  playerUsernames,
  playStreak,
  rankedFriends,
  seasonOf,
  sinceVisit,
  type TickerEvent,
  type TrackedPlayer,
  WEEK_BEST,
  weekCurve,
  type WeekDuels,
  weekDuels,
  weekEndOf,
  type WeekGoal,
  weekGoals,
  weekNumber,
  weekRival,
  weekStartOf,
  WIN_MIN,
  winGain,
} from "../../domain/players";
import type { StoredGame } from "../../domain/types";
import { locale, t } from "../../i18n";
import { IconCheck, IconCrown, IconFlame, IconPlus, IconStar, IconSwords } from "../icons";
import { Hero, HeroStat } from "../kit";
import { ShellContext } from "../Layout";
import { navigate } from "../router";
import { useBulletPrefs } from "../useAnalysisPrefs";
import { Avatar, plural, RefreshAll, toneOf } from "./common";
import { InviteButton } from "./Invite";
import { WeekWrap } from "./LigaWrap";

// The ticker is for a glance: the newest events only.
const TICKER_MAX = 5;
/** How often an open league page reads the clock again. */
const CLOCK_MS = 5 * 60 * 1000;
/** Below this many friends the page asks for more: a race of two is soon decided. */
const FEW_FRIENDS = 3;

/** Liga-Punkte are whole numbers, e.g. "42". */
export const pts = (x: number) => String(Math.round(x));

/** The user's chess.com account, read from their own games (the one they play most there). */
export function myAccount(games: StoredGame[], me: string[]): Account | null {
  const mine = new Set(me.map((u) => u.toLowerCase()));
  const counts = new Map<string, number>();
  for (const g of games) {
    if (g.source !== "chesscom") continue;
    for (const n of [g.white, g.black]) if (mine.has(n.toLowerCase())) counts.set(n, (counts.get(n) ?? 0) + 1);
  }
  const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  return best ? { source: "chesscom", username: best[0] } : null;
}

/** The league of the user and their shown friends, with this week's table and everyone's honours. */
export function useLiga(players: TrackedPlayer[], games: StoredGame[], me: string[]) {
  const friends = useMemo(() => rankedFriends(players), [players]);
  const league = useMemo(
    () => ligaPlayers([{ id: "ich", name: t("Du"), is_me: true, usernames: me }, ...friends.map((p) => ({ id: p.id, name: p.name, is_me: false, usernames: playerUsernames(p) }))], games),
    [friends, games, me],
  );
  // The clock is read when the games change and every few minutes, so a page kept open moves into the new week.
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setTick((x) => x + 1), CLOCK_MS);
    return () => window.clearInterval(id);
  }, []);
  const now = useMemo(() => Date.now() / 1000, [league, tick]);
  const week = useMemo(() => ligaTable(league, weekStartOf(now), weekEndOf(now)), [league, now]);
  const honors = useMemo((): Honors => ({ ...ligaMedals(league, now), flames: new Map(league.map((p) => [p.id, playStreak(p, now)])) }), [league, now]);
  const mePic = useMemo(() => myAccount(games, me), [games, me]);
  return { friends, league, now, week, honors, mePic };
}

/** What a player has won so far: medals of the finished weeks, last week's crown, weeks played in a row. */
export interface Honors {
  medals: Map<string, Medals>;
  crown: string[];
  flames: Map<string, number>;
}

/** Where the user stands in a table: the headline and the gaps to the neighbours. */
export function standing(rows: LigaRow[]): { title: string; sub: string } {
  const placed = rows.filter((r) => r.rank !== null);
  const { mine, above, below, level } = neighbours(rows);
  if (!mine || mine.rank === null) {
    return { title: t("Deine erste Partie bringt dich ins Rennen"), sub: placed[0] ? t("{name} führt mit {points} Punkten.", { name: placed[0].name, points: pts(placed[0].points) }) : t("Bisher hat noch niemand gespielt.") };
  }
  return {
    title: t("Platz {rank} von {n}", { rank: mine.rank, n: placed.length }),
    sub: [
      above ? t("{gap} Punkte hinter {name}", { gap: pts(above.points - mine.points), name: above.name }) : "",
      level.length ? t("gleichauf mit {name}", { name: level.map((r) => r.name).join(", ") }) : "",
      !above && !level.length ? (below ? t("Du führst") : t("Bisher hast nur du gespielt")) : "",
      below ? t("{gap} vor {name}", { gap: pts(mine.points - below.points), name: below.name }) : "",
    ]
      .filter(Boolean)
      .join(" · "),
  };
}

interface TableRow {
  id: string;
  name: string;
  is_me: boolean;
  rank: number | null;
  value: string;
  note: string;
  /** Share of the leader's value (0 to 1): the length of the row's lane. */
  bar?: number;
}

const tableRows = (rows: LigaRow[]): TableRow[] => {
  const top = Math.max(1, ...rows.map((r) => r.points));
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    is_me: r.is_me,
    rank: r.rank,
    value: r.rank !== null ? pts(r.points) : "–",
    note: r.rank !== null ? `${plural(r.games, t("Partie"), t("Partien"))} · ${t("{w} S · {d} R · {l} N", { w: r.wins, d: r.draws, l: r.losses })}` : t("noch keine Partie"),
    bar: r.points / top,
  }));
};

/** A player's honours beside the name: weeks played in a row and the medals. */
function Badges({ id, honors }: { id: string; honors: Honors }) {
  const m = honors.medals.get(id);
  const flame = honors.flames.get(id) ?? 0;
  if (flame < 2 && !(m && m.gold + m.silver + m.bronze)) return null;
  return (
    <span class="liga-badges">
      {flame >= 2 && (
        <span class="liga-flame tnum" title={t("{n} Wochen in Folge gespielt", { n: flame })}>
          <IconFlame />
          {flame}
        </span>
      )}
      {m &&
        (["gold", "silver", "bronze"] as const).map(
          (k) =>
            m[k] > 0 && (
              <span key={k} class={`liga-medal ${k} tnum`} title={k === "gold" ? t("Wochensiege: {n}", { n: m[k] }) : k === "silver" ? t("Zweite Plätze: {n}", { n: m[k] }) : t("Dritte Plätze: {n}", { n: m[k] })}>
                {m[k]}
              </span>
            ),
        )}
    </span>
  );
}

/** An avatar that wears the crown of last week's winner. */
function Crowned({ crown, children }: { crown: boolean; children: ComponentChildren }) {
  return (
    <span class="liga-crowned">
      {crown && (
        <span class="liga-crown" title={t("Sieger der letzten Woche")}>
          <IconCrown />
        </span>
      )}
      {children}
    </span>
  );
}

/** A table as a race: place, player, a lane as long as the points, the value. Friends open their page. */
export function LigaRows({ rows, players, mePic, honors }: { rows: TableRow[]; players: TrackedPlayer[]; mePic: Account | null; honors?: Honors }) {
  return (
    <ol class="liga-rows">
      {rows.map((r) => {
        const Tag = r.is_me ? "div" : "button";
        const player = players.find((p) => p.id === r.id);
        const tone = toneOf(players, r.id);
        return (
          <li key={r.id}>
            <Tag class={`liga-row${r.is_me ? " me" : ""}${r.rank === null ? " off" : ""}`} onClick={r.is_me ? undefined : () => navigate({ view: "players", playerId: r.id })}>
              {r.bar !== undefined && <span class={`liga-lane ${tone}`} style={{ width: `${Math.round(r.bar * 100)}%` }} aria-hidden="true" />}
              <span class="liga-rank tnum">{r.rank ?? "–"}</span>
              <Crowned crown={Boolean(honors?.crown.includes(r.id))}>
                <Avatar name={r.name} tone={tone} size="sm" pic={r.is_me ? mePic : player ? pictureAccount(player.accounts) : null} />
              </Crowned>
              <span class="liga-name">
                <strong>{r.name}</strong>
                <span class="faint small">{r.note}</span>
              </span>
              {honors && <Badges id={r.id} honors={honors} />}
              <strong class="liga-value tnum">{r.value}</strong>
            </Tag>
          </li>
        );
      })}
    </ol>
  );
}

/** The season's and this week's table, ready for LigaRows. */
export const seasonRows = tableRows;
export const weekRows = tableRows;

/** "Wochenduelle 3:1": the finished weeks in which both played. */
export const duelRecord = (d: WeekDuels) => (d.wins + d.draws + d.losses ? t("Wochenduelle {wins}:{losses}", { wins: d.wins, losses: d.losses }) : t("Euer erstes Wochenduell"));

/** "3 Wochen in Folge gewonnen", empty below two. */
const duelStreak = (d: WeekDuels) => (d.streak >= 2 ? t("{n} Wochen in Folge gewonnen", { n: d.streak }) : d.streak <= -2 ? t("{n} Wochen in Folge verloren", { n: -d.streak }) : "");

/** You against one friend this week: both players' Liga-Punkte side by side. */
export function WeekDuelRow({ name, tone, pic, mePic, duel }: { name: string; tone: string; pic: Account | null; mePic: Account | null; duel: WeekDuels }) {
  const side = (r: LigaRow) => (r.games ? pts(r.points) : "–");
  const lead = duel.mine.points - duel.theirs.points;
  const total = duel.mine.points + duel.theirs.points;
  return (
    <span class="liga-duel-wrap">
      <span class="liga-duel">
        <span class="liga-duel-side">
          <Avatar name={t("Du")} tone="tone-me" size="sm" pic={mePic} />
          <span class="liga-name">
            <strong>{t("Du")}</strong>
            <span class="faint small">{plural(duel.mine.games, t("Partie"), t("Partien"))}</span>
          </span>
        </span>
        <strong class="liga-duel-score tnum">
          <span class={lead > 0 ? "lead" : ""}>{side(duel.mine)}</span>
          <span class="faint">:</span>
          <span class={lead < 0 ? "lead" : ""}>{side(duel.theirs)}</span>
        </strong>
        <span class="liga-duel-side right">
          <span class="liga-name">
            <strong>{name}</strong>
            <span class="faint small">{plural(duel.theirs.games, t("Partie"), t("Partien"))}</span>
          </span>
          <Avatar name={name} tone={tone} size="sm" pic={pic} />
        </span>
      </span>
      {/* The tug of war: each side's share of the points of both. */}
      <span class="liga-tug" aria-hidden="true">
        <span class="tone-me" style={{ width: `${total ? (duel.mine.points / total) * 100 : 50}%` }} />
        <span class={tone} />
      </span>
    </span>
  );
}

/** The week duel as a card on a friend's page. */
export function WeekDuelCard(props: { name: string; tone: string; pic: Account | null; mePic: Account | null; duel: WeekDuels }) {
  return (
    <section class="card tile span-12">
      <div class="tile-head">
        <h3>{t("Wochenduell")}</h3>
        <span class="tile-sub">{[duelRecord(props.duel), duelStreak(props.duel)].filter(Boolean).join(" · ")}</span>
      </div>
      <WeekDuelRow {...props} />
    </section>
  );
}

function tickerText(e: TickerEvent, name: (id: string) => string): string {
  const who = name(e.who);
  const other = e.other ? name(e.other) : "";
  const me = e.who === "ich";
  const vsMe = e.other === "ich";
  switch (e.kind) {
    case "overtake":
      return me ? t("Du ziehst an {name} vorbei", { name: other }) : vsMe ? t("{name} zieht an dir vorbei", { name: who }) : t("{name} zieht an {other} vorbei", { name: who, other });
    case "duel":
      if (e.game.score === 0.5) return me || vsMe ? t("Remis zwischen dir und {name}", { name: me ? other : who }) : t("Remis zwischen {name} und {other}", { name: who, other });
      return me ? t("Du schlägst {name}", { name: other }) : vsMe ? t("{name} schlägt dich", { name: who }) : t("{name} schlägt {other}", { name: who, other });
    case "placed":
      return me ? t("Du bist im Rennen") : t("{name} ist im Rennen", { name: who });
    case "upset":
      return me ? t("Du schlägst einen Favoriten ({rating})", { rating: e.game.opp_rating }) : t("{name} schlägt einen Favoriten ({rating})", { name: who, rating: e.game.opp_rating });
    case "streak":
      return me ? t("Du hast {n} Siege in Folge", { n: e.n }) : t("{name} hat {n} Siege in Folge", { name: who, n: e.n });
  }
}

function goalText(g: WeekGoal, name: (id: string) => string): { title: string; state: string } {
  const count = `${Math.min(g.have, g.need)}/${g.need}`;
  switch (g.kind) {
    case "rival":
      return g.have > 0 ? { title: t("Bleib vor {name}", { name: name(g.other ?? "") }), state: t("{gap} Punkte vorn", { gap: pts(g.have) }) } : { title: t("Überhole {name}", { name: name(g.other ?? "") }), state: t("noch {gap} Punkte", { gap: pts(-g.have) }) };
    case "games":
      return { title: t("Spiele {n} gewertete Partien", { n: g.need }), state: count };
    case "upset":
      return { title: t("Schlage einen stärkeren Gegner"), state: count };
    case "streak":
      return { title: t("Gewinne {n} Partien in Folge", { n: g.need }), state: count };
    case "points":
      return { title: t("Sammle {n} Liga-Punkte", { n: g.need }), state: count };
  }
}

/** Why a game brought its points, in a few words. */
function gameReason(g: LigaGame): string {
  const what = g.score === 0 ? t("Niederlage") : g.score === 0.5 ? t("Remis") : g.expected < 0.4 ? t("Sieg gegen Stärkeren") : g.expected > 0.6 ? t("Sieg gegen Schwächeren") : t("Sieg gegen Gleichstarken");
  return [what, g.duel ? t("Liga-Duell, zählt doppelt") : "", g.points > 0 && !g.counts ? t("nicht unter deinen {n} besten", { n: WEEK_BEST }) : ""].filter(Boolean).join(" · ");
}

/** The one thing to do next: the gap to the player ahead and what closes it. */
function nextStep(week: LigaRow[], me: LigaPlayer | undefined, now: number): string {
  const { mine, above, below, level } = neighbours(week);
  if (!mine || !me) return t("Jeder Sieg bringt Punkte, eine Niederlage kostet nichts.");
  if (!above && level.length) return t("Gleichauf an der Spitze mit {name}. Der nächste Sieg bringt dich allein nach vorn.", { name: level[0].name });
  if (!above) return below ? t("Du führst mit {gap} Punkten vor {name}. Jeder Sieg baut den Vorsprung aus.", { gap: pts(mine.points - below.points), name: below.name }) : t("Du bist als Erster im Rennen. Leg vor, bevor die anderen spielen.");
  const gap = above.points - mine.points;
  const gain = winGain(me, now);
  if (!gain) return t("Noch {gap} Punkte bis {name}. Deine {n} besten Partien stehen: Jetzt zählen nur noch Siege gegen Stärkere.", { gap: pts(gap), name: above.name, n: WEEK_BEST });
  const wins = Math.ceil((gap + 1) / gain);
  return wins === 1 ? t("Noch {gap} Punkte bis {name}. Ein Sieg gegen einen Gleichstarken reicht.", { gap: pts(gap), name: above.name }) : t("Noch {gap} Punkte bis {name}. {n} Siege gegen Gleichstarke bringen dich vorbei.", { gap: pts(gap), name: above.name, n: wins });
}

/** The line the invite link travels with: where the user stands makes the challenge. */
function invitePitch(week: LigaRow[]): string {
  const { mine, above } = neighbours(week);
  if (!mine || mine.rank === null) return t("Komm in meine Schach-Liga: jeder Sieg bringt Punkte, Niederlagen kosten nichts.");
  if (mine.rank === 1) return t("Ich führe unsere Schach-Liga mit {points} Punkten. Hol mich ein:", { points: pts(mine.points) });
  return t("Ich bin Platz {rank} in unserer Schach-Liga, {gap} Punkte hinter {name}. Komm dazu:", { rank: mine.rank, gap: pts((above?.points ?? mine.points) - mine.points), name: above?.name ?? "" });
}

const VISIT_KEY = "schach.liga.visit";
const RULES_KEY = "schach.liga.rules";

function stored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    // Blocked storage: the page then behaves like a first visit.
    return null;
  }
}
function store(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private mode: nothing to remember.
  }
}

/** The four rules as cards: what a game brings and what counts. */
function Rules({ onClose }: { onClose: () => void }) {
  const cards: [string, string, string][] = [
    [`${WIN_MIN}–${LIGA_K}`, t("Punkte je Sieg"), t("10 gegen Gleichstarke, mehr gegen Stärkere. Ein Remis bringt die Hälfte.")],
    ["0", t("Niederlagen kosten nichts"), t("Deine Punkte gehen nur nach oben. Spielen lohnt sich immer.")],
    [String(WEEK_BEST), t("beste Partien zählen"), t("Pro Woche, Montag bis Sonntag. Mehr Partien verbessern nur noch dein Ergebnis.")],
    [`×${DUEL_FACTOR}`, t("gegen Liga-Freunde"), t("Das direkte Duell zählt doppelt.")],
  ];
  return (
    <section class="card tile span-12 liga-rules">
      <div class="tile-head">
        <h3>{t("So geht's")}</h3>
        <span class="spacer" />
        <button class="btn small" onClick={onClose}>
          {t("Verstanden")}
        </button>
      </div>
      <ol>
        {cards.map(([big, title, text]) => (
          <li key={title}>
            <strong class="liga-rule-big tnum">{big}</strong>
            <strong>{title}</strong>
            <span class="muted small">{text}</span>
          </li>
        ))}
      </ol>
      <p class="faint small">
        {t("Gewertet werden Partien mit Bedenkzeit gegen Menschen, ohne Bullet. Stärker oder schwächer misst sich an deiner eigenen Form der letzten {days} Tage, so bleibt es fair zwischen Freunden mit unterschiedlicher Spielstärke. Die Saison läuft über den Kalendermonat.", { days: LEVEL_DAYS })}
      </p>
    </section>
  );
}

/** The first three of the week on steps, the leader in the middle. */
function Podium({ rows, players, mePic, honors }: { rows: LigaRow[]; players: TrackedPlayer[]; mePic: Account | null; honors: Honors }) {
  const top = rows.filter((r) => r.rank !== null).slice(0, 3);
  return (
    <ol class="liga-stage">
      {top.map((r, i) => (
        <li key={r.id} class={`liga-step step-${i + 1}${r.is_me ? " me" : ""}`}>
          <Crowned crown={honors.crown.includes(r.id)}>
            <Avatar name={r.name} tone={toneOf(players, r.id)} size={i ? "md" : "lg"} pic={r.is_me ? mePic : pictureAccount(players.find((p) => p.id === r.id)?.accounts ?? [])} />
          </Crowned>
          <strong class="liga-step-name">{r.name}</strong>
          <span class="liga-step-block">
            <span class="liga-step-rank tnum">{r.rank}</span>
            <strong class="tnum">{pts(r.points)}</strong>
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Everyone's points from Monday to today as lines. */
function WeekChart({ league, players, now }: { league: LigaPlayer[]; players: TrackedPlayer[]; now: number }) {
  const from = weekStartOf(now);
  const curves = useMemo(() => weekCurve(league, from).filter((c) => c.days[6] > 0), [league, from]);
  const today = Math.min(6, Math.floor((now - from) / 86400));
  const top = Math.max(10, ...curves.map((c) => c.days[6]));
  const W = 640;
  const H = 220;
  const x = (i: number) => 24 + (i * (W - 48)) / 6;
  const y = (v: number) => H - 30 - (v / top) * (H - 46);
  const days = Array.from({ length: 7 }, (_, i) => new Date((from + i * 86400 + 43200) * 1000).toLocaleDateString(locale(), { weekday: "short" }));
  if (!curves.length) return <p class="muted small">{t("Die Linien starten mit der ersten Partie der Woche.")}</p>;
  return (
    <>
      <svg class="liga-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t("Punkte der Woche Tag für Tag")}>
        {days.map((d, i) => (
          <text key={i} x={x(i)} y={H - 6} class={i === today ? "today" : ""}>
            {d}
          </text>
        ))}
        {curves.map((c) => {
          const tone = toneOf(players, c.id);
          const shown = c.days.slice(0, today + 1);
          return (
            <g key={c.id} class={`${tone}${c.id === "ich" ? " me" : ""}`}>
              <polyline points={shown.map((v, i) => `${x(i)},${y(v)}`).join(" ")} pathLength={1} />
              <circle cx={x(today)} cy={y(shown[today])} r={c.id === "ich" ? 6 : 4.5} />
            </g>
          );
        })}
      </svg>
      <span class="liga-legend">
        {curves.map((c) => (
          <span key={c.id} class={toneOf(players, c.id)}>
            <i />
            {league.find((p) => p.id === c.id)?.name}
          </span>
        ))}
      </span>
    </>
  );
}

type View = "week" | "season" | "strength";

export function LigaPage({ players, games, me, onAdd }: { players: TrackedPlayer[]; games: StoredGame[]; me: string[]; onAdd: () => void }) {
  const { friends, league, now, week, honors, mePic } = useLiga(players, games, me);
  // Who passed the user since their last look, worked out each time the page comes on screen; then this look is the new mark.
  const { active } = useContext(ShellContext);
  const [passed, setPassed] = useState<LigaRow[]>([]);
  useEffect(() => {
    if (!active) return;
    const mark = readMark();
    const thisWeek = weekStartOf(now);
    setPassed(mark && mark.week === thisWeek ? passedBy(week, mark.ahead) : []);
    seenLiga({ week: thisWeek, ahead: aheadOf(week) });
    // Only a new visit (or a new week) asks again; points coming in while the page is open show in the table itself.
  }, [active, weekStartOf(now)]);
  const [view, setView] = useState<View>("week");
  const [rules, setRules] = useState(() => !stored(RULES_KEY));
  // The visit before this one: what came after it is news. This visit is noted once the page stands.
  const [since] = useState(() => Number(stored(VISIT_KEY)) || 0);
  useEffect(() => store(VISIT_KEY, String(Date.now() / 1000)), []);
  const { excludeBullet } = useBulletPrefs();
  const season = seasonOf(now);
  const rows = useMemo((): TableRow[] => {
    if (view === "week") return weekRows(week);
    if (view === "season") return seasonRows(ligaTable(league, season.from, season.to));
    // The same strength, format and period as the evaluation page, so both show the same numbers.
    const format = statsFormat("All Formats", excludeBullet);
    const date = comparisonPeriod(games, league.map((p) => p.usernames), format, PAGE_PERIODS.league);
    return league
      .map((p) => ({ p, s: playerStrength(games, p.usernames, { format, date }) }))
      .sort((a, b) => (b.s.estimate?.elo ?? 0) - (a.s.estimate?.elo ?? 0))
      .map(({ p, s }, i) => ({
        id: p.id,
        name: p.name,
        is_me: p.is_me,
        rank: s.estimate ? i + 1 : null,
        value: s.estimate ? String(s.estimate.elo) : "–",
        note: s.estimate ? `${plural(s.rated_games, t("Partie"), t("Partien"))} · ${trFilter(date)}` : t("zu wenige gewertete Partien"),
      }));
  }, [view, week, league, games, excludeBullet, season.from]);
  const self = league.find((p) => p.is_me);
  const rivalId = useMemo(() => (me.length ? (weekRival(league, now)?.id ?? null) : null), [league, now, me]);
  // A duel with every friend, the rival of the week first.
  const duels = useMemo(
    () => (self && me.length ? league.filter((p) => !p.is_me).map((p) => ({ p, duel: weekDuels(self, p, now), direct: directRecord(self, p) })).sort((a, b) => Number(b.p.id === rivalId) - Number(a.p.id === rivalId)) : []),
    [league, now, me, rivalId],
  );
  const goals = useMemo(() => (me.length ? { list: weekGoals(league, now), perfect: perfectWeeks(league, now) } : null), [league, now, me]);
  const ticker = useMemo(() => ligaTicker(league, weekStartOf(now), weekEndOf(now)).slice(0, TICKER_MAX), [league, now]);
  const news = useMemo(() => (since ? sinceVisit(league, since, now).filter((x) => x.id !== "ich") : []), [league, since, now]);
  const myGames = useMemo(() => (self ? self.games.filter((g) => g.at >= weekStartOf(now)).reverse() : []), [league, now]);

  const mine = week.find((r) => r.is_me);
  const stand = standing(week);
  // A podium needs two players with points; before that the own figure stands there.
  const podium = week.filter((r) => r.rank !== null).length >= 2;
  const hours = (weekEndOf(now) - now) / 3600;
  const left = hours > 24 ? t("noch {n} Tage", { n: Math.ceil(hours / 24) }) : hours >= 2 ? t("noch {n} Stunden", { n: Math.floor(hours) }) : t("endet gleich");
  const names = new Map(league.map((p) => [p.id, p.name]));
  const name = (id: string) => names.get(id) ?? "";
  const picOf = (id: string) => (id === "ich" ? mePic : pictureAccount(players.find((x) => x.id === id)?.accounts ?? []));
  const stars = goals?.list.filter((g) => g.done).length ?? 0;
  const VIEWS: { key: View; label: string }[] = [
    { key: "week", label: t("Diese Woche") },
    { key: "season", label: new Date(season.from * 1000).toLocaleDateString(locale(), { month: "long" }) },
    { key: "strength", label: t("Stärke") },
  ];

  return (
    <div class="dash liga">
      <WeekWrap league={league} players={players} now={now} mePic={mePic} />
      <Hero
        class="liga-hero"
        kicker={
          <>
            {`${t("Woche {n}", { n: weekNumber(now) })} · `}
            <span class={`liga-clock${hours < 24 ? " hot" : ""}`}>{left}</span>
          </>
        }
        title={stand.title}
        sub={nextStep(week, self, now)}
        aside={
          podium ? (
            <Podium rows={week} players={players} mePic={mePic} honors={honors} />
          ) : (
            <HeroStat big={mine?.games ? pts(mine.points) : "–"} label={t("Liga-Punkte")} sub={plural(mine?.games ?? 0, t("Partie"), t("Partien"))} />
          )
        }
      />

      {passed.length > 0 && mine && (
        <section class="card tile span-12 liga-passed" role="status">
          <Avatar name={passed[0].name} tone={toneOf(players, passed[0].id)} size="md" pic={picOf(passed[0].id)} />
          <span class="liga-name">
            <strong>{passed.length === 1 ? t("{name} hat dich überholt", { name: passed[0].name }) : t("{name} und {n} weitere haben dich überholt", { name: passed[0].name, n: passed.length - 1 })}</strong>
            <span class="muted small">{t("Dir fehlen {gap} Punkte. Hol sie dir zurück.", { gap: pts(passed[passed.length - 1].points - mine.points) })}</span>
          </span>
          <button class="btn small" onClick={() => setPassed([])}>
            {t("Ok")}
          </button>
        </section>
      )}

      <div class="span-7 liga-side">
      <section class="card tile">
        <div class="tile-head">
          <h3>{t("Rennen")}</h3>
          <span class="spacer" />
          <div class="segmented small-seg" role="group" aria-label={t("Rennen")}>
            {VIEWS.map((v) => (
              <button key={v.key} class={view === v.key ? "active" : ""} aria-pressed={view === v.key} onClick={() => setView(v.key)}>
                {v.label}
              </button>
            ))}
          </div>
        </div>
        <LigaRows rows={rows} players={players} mePic={mePic} honors={honors} />
        {view === "strength" && <p class="faint small">{t("Die Stärke ist die geschätzte Spielstärke aus Ergebnissen und Zugqualität, angezeigt wie eine Wertung im Schnellschach bei chess.com.")}</p>}
        <div class="row liga-more">
          <button class="btn small" onClick={() => navigate({ view: "players", tab: "saison" })}>
            {t("Zur Saison")}
          </button>
          {!rules && (
            <button class="btn small" onClick={() => setRules(true)}>
              {t("So geht's")}
            </button>
          )}
          <button class="btn small" onClick={onAdd}>
            <IconPlus /> {t("Freund hinzufügen")}
          </button>
          <InviteButton players={players} games={games} me={me} pitch={invitePitch(week)} />
          <RefreshAll players={friends} label={t("Jetzt aktualisieren")} />
        </div>
        {friends.length < FEW_FRIENDS && <p class="faint small liga-few">{t("Zu zweit ist das Rennen schnell entschieden. Lade noch ein paar Freunde ein, dann wird es eng.")}</p>}
      </section>
      <section class="card tile">
        <div class="tile-head">
          <h3>{t("Wochenverlauf")}</h3>
        </div>
        <WeekChart league={league} players={players} now={now} />
      </section>
      </div>

      <div class="span-5 liga-side">
        {goals && (
          <section class="card tile">
            <div class="tile-head">
              <h3>{t("Wochenziele")}</h3>
              <span class="tile-sub">{goals.perfect > 0 ? t("Perfekte Wochen in Folge: {n}", { n: goals.perfect }) : ""}</span>
              <span class="spacer" />
              <span class="liga-stars" role="img" aria-label={t("{done} von {n} Zielen erfüllt", { done: stars, n: goals.list.length })}>
                {goals.list.map((g, i) => (
                  <span key={g.kind} class={i < stars ? "on" : ""}>
                    <IconStar />
                  </span>
                ))}
              </span>
            </div>
            <ul class="liga-goals">
              {goals.list.map((g) => {
                const text = goalText(g, name);
                return (
                  <li key={g.kind} class={g.done ? "done" : ""}>
                    <span class="liga-goal-mark" aria-hidden="true">
                      {g.done && <IconCheck />}
                    </span>
                    <span>{text.title}</span>
                    <span class="faint small tnum">{g.done ? t("geschafft") : text.state}</span>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        <section class="card tile">
          <div class="tile-head">
            <h3>{t("Ticker")}</h3>
          </div>
          {ticker.length ? (
            <ul class="liga-ticker">
              {ticker.map((e) => (
                <li key={`${e.kind}:${e.who}:${e.game.id}`}>
                  <button class={`liga-event${e.who === "ich" || e.other === "ich" ? " me" : ""}`} onClick={() => navigate({ view: "analysis", gameId: e.game.id })}>
                    <Avatar name={name(e.who)} tone={toneOf(players, e.who)} size="sm" pic={picOf(e.who)} />
                    <span class="liga-name">
                      <span>{tickerText(e, name)}</span>
                      <span class="faint small">
                        {new Date(e.game.at * 1000).toLocaleString(locale(), { weekday: "short", hour: "2-digit", minute: "2-digit" })}
                        {/* A streak has no game of its own, and a drawn duel's points differ for the two. */}
                        {e.kind !== "streak" && !(e.kind === "duel" && e.game.score === 0.5) && e.game.points > 0 ? ` · ${t("+{points} Punkte", { points: pts(e.game.points) })}` : ""}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p class="muted small">{t("Diese Woche ist noch nichts passiert. Die erste Partie macht den Anfang.")}</p>
          )}
        </section>
      </div>

      {rules && (
        <Rules
          onClose={() => {
            store(RULES_KEY, "1");
            setRules(false);
          }}
        />
      )}

      {news.length > 0 && (
        <section class="card tile span-12 liga-news">
          <span class="lg-kicker">{t("Seit deinem letzten Besuch")}</span>
          <ul>
            {news.map((x) => (
              <li key={x.id}>
                <button onClick={() => navigate({ view: "players", playerId: x.id })}>
                  <Avatar name={name(x.id)} tone={toneOf(players, x.id)} size="sm" pic={picOf(x.id)} />
                  <span class="liga-name">
                    <strong>{name(x.id)}</strong>
                    <span class="faint small">
                      {plural(x.games, t("Partie"), t("Partien"))}
                      {x.rank !== null && x.before !== null && x.rank < x.before ? ` · ${t("jetzt Platz {rank}", { rank: x.rank })}` : ""}
                    </span>
                  </span>
                  <strong class="liga-plus tnum">+{pts(x.points)}</strong>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {duels.length > 0 && (
        <section class="card tile span-12">
          <div class="tile-head">
            <h3>{t("Deine Duelle")}</h3>
            <span class="tile-sub">{t("Wer holt diese Woche mehr Punkte?")}</span>
          </div>
          <ul class="liga-duels">
            {duels.map(({ p, duel, direct }) => (
              <li key={p.id}>
                <button class={`liga-duel-card${p.id === rivalId ? " rival" : ""}`} onClick={() => navigate({ view: "players", playerId: p.id })}>
                  <span class="lg-kicker">
                    {p.id === rivalId && (
                      <>
                        <IconSwords /> {`${t("Rivale der Woche")} · `}
                      </>
                    )}
                    {[duelRecord(duel), duelStreak(duel)].filter(Boolean).join(" · ")}
                  </span>
                  <WeekDuelRow name={p.name} tone={toneOf(players, p.id)} pic={picOf(p.id)} mePic={mePic} duel={duel} />
                  <span class="faint small">
                    {direct.wins + direct.draws + direct.losses
                      ? t("Direkte Partien {wins}:{losses}{draws}", { wins: direct.wins, losses: direct.losses, draws: direct.draws ? t(", {n} Remis", { n: direct.draws }) : "" })
                      : t("Noch keine direkte Partie. Sie würde doppelt zählen.")}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section class="card tile span-12">
        <div class="tile-head">
          <h3>{t("Meine Woche")}</h3>
          <span class="tile-sub">{t("Es zählen deine {n} besten Partien", { n: WEEK_BEST })}</span>
        </div>
        {myGames.length ? (
          <ul class="liga-ticker liga-mine">
            {myGames.map((g) => (
              <li key={g.id}>
                <button class={`liga-event liga-game${g.counts ? "" : " off"}`} onClick={() => navigate({ view: "analysis", gameId: g.id })}>
                  <span class="liga-name">
                    <span>{`${g.opponent} (${g.opp_rating})`}</span>
                    <span class="faint small">{gameReason(g)}</span>
                  </span>
                  <strong class="liga-plus tnum">{g.points ? `+${pts(g.points)}` : "0"}</strong>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p class="muted small">{t("Noch keine Partie in dieser Woche. Ein Sieg gegen einen Gleichstarken bringt 10 Punkte.")}</p>
        )}
      </section>
    </div>
  );
}
