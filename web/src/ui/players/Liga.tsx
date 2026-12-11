// The league: this week's table among friends, the season and what happened.
// The landing page of the players area and the card on the start page.
import { useMemo, useState } from "preact/hooks";

import { type Account, pictureAccount } from "../../app/avatars";
import { statsFormat } from "../../domain/analysisDepth";
import { trFilter } from "../../domain/i18n";
import { PAGE_PERIODS } from "../../domain/periods";
import {
  comparisonPeriod,
  LEVEL_DAYS,
  LIGA_K,
  ligaPlayers,
  type LigaRow,
  ligaTable,
  ligaTicker,
  MIN_RATED_GAMES,
  perfectWeeks,
  playerStrength,
  playerUsernames,
  rankedFriends,
  SEASON_MIN_GAMES,
  seasonOf,
  type TickerEvent,
  type TrackedPlayer,
  WEEK_MIN_GAMES,
  type WeekDuels,
  weekDuels,
  weekEndOf,
  type WeekGoal,
  weekGoals,
  weekNumber,
  weekRival,
  weekStartOf,
} from "../../domain/players";
import type { StoredGame } from "../../domain/types";
import { locale, t } from "../../i18n";
import { IconCheck, IconPlayers, IconPlus } from "../icons";
import { Foot, Hero, HeroStat, WdlBar } from "../kit";
import { navigate } from "../router";
import { useBulletPrefs } from "../useAnalysisPrefs";
import { Avatar, plural, toneOf } from "./common";
import { WeekWrap } from "./LigaWrap";

// The ticker is for a glance: the newest events only.
const TICKER_MAX = 8;

const num1 = (x: number) => x.toLocaleString(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 });
/** Liga-Punkte with their sign, e.g. "+12,4". */
export const pts = (x: number) => `${x >= 0.05 ? "+" : x <= -0.05 ? "−" : "±"}${num1(Math.abs(x))}`;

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

/** The league of the user and their shown friends, with this week's table. */
export function useLiga(players: TrackedPlayer[], games: StoredGame[], me: string[]) {
  const friends = useMemo(() => rankedFriends(players), [players]);
  const league = useMemo(
    () => ligaPlayers([{ id: "ich", name: t("Du"), is_me: true, usernames: me }, ...friends.map((p) => ({ id: p.id, name: p.name, is_me: false, usernames: playerUsernames(p) }))], games),
    [friends, games, me],
  );
  // The clock is read when the games change: a page left open over Sunday midnight moves on with the next game.
  const now = useMemo(() => Date.now() / 1000, [league]);
  const week = useMemo(() => ligaTable(league, weekStartOf(now), weekEndOf(now), WEEK_MIN_GAMES), [league, now]);
  const mePic = useMemo(() => myAccount(games, me), [games, me]);
  return { friends, league, now, week, mePic };
}

/** Where the user stands in a table: the headline and the gaps to the neighbours. */
export function standing(rows: LigaRow[], minGames: number): { title: string; sub: string } {
  const mine = rows.find((r) => r.is_me);
  const placed = rows.filter((r) => r.rank !== null);
  if (!mine || mine.rank === null) {
    const lead = placed[0] ? t("{name} führt mit {points} Punkten.", { name: placed[0].name, points: pts(placed[0].points) }) : t("Bisher steht noch niemand in der Tabelle.");
    if (mine?.no_level) return { title: t("Noch ohne Wertung"), sub: t("Punkte gibt es, sobald du {n} gewertete Partien aus den {days} Tagen davor hast.", { n: MIN_RATED_GAMES, days: LEVEL_DAYS }) };
    const left = minGames - (mine?.games ?? 0);
    return { title: left === 1 ? t("Noch 1 Partie bis zur Tabelle") : t("Noch {n} Partien bis zur Tabelle", { n: left }), sub: lead };
  }
  const i = placed.indexOf(mine);
  const above = placed[i - 1];
  const below = placed[i + 1];
  return {
    title: t("Platz {rank} von {n}", { rank: mine.rank, n: placed.length }),
    sub: [
      above ? t("{gap} Punkte hinter {name}", { gap: num1(above.points - mine.points), name: above.name }) : below ? t("Du führst") : t("Bisher stehst nur du in der Tabelle"),
      below ? t("{gap} vor {name}", { gap: num1(mine.points - below.points), name: below.name }) : "",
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
  wdl?: [number, number, number];
}

const tableRow = (r: LigaRow, minGames: number): TableRow => ({
  id: r.id,
  name: r.name,
  is_me: r.is_me,
  rank: r.rank,
  value: r.rank !== null ? pts(r.points) : "–",
  note: r.no_level ? t("noch ohne Wertung") : r.rank !== null ? plural(r.games, t("Partie"), t("Partien")) : t("{n} von {min} Partien", { n: r.games, min: minGames }),
  wdl: r.games ? [r.wins, r.draws, r.losses] : undefined,
});

/** A table: place, player, value. Friends open their page. */
export function LigaRows({ rows, players, mePic }: { rows: TableRow[]; players: TrackedPlayer[]; mePic: Account | null }) {
  return (
    <ol class="liga-rows">
      {rows.map((r) => {
        const Tag = r.is_me ? "div" : "button";
        const player = players.find((p) => p.id === r.id);
        return (
          <li key={r.id}>
            <Tag class={`liga-row${r.is_me ? " me" : ""}${r.rank === null ? " off" : ""}`} onClick={r.is_me ? undefined : () => navigate({ view: "players", playerId: r.id })}>
              <span class="liga-rank tnum">{r.rank ?? "–"}</span>
              <Avatar name={r.name} tone={toneOf(players, r.id)} size="sm" pic={r.is_me ? mePic : player ? pictureAccount(player.accounts) : null} />
              <span class="liga-name">
                <strong>{r.name}</strong>
                <span class="faint small">{r.note}</span>
                {r.wdl && <WdlBar wins={r.wdl[0]} draws={r.wdl[1]} losses={r.wdl[2]} />}
              </span>
              <strong class="liga-value tnum">{r.value}</strong>
            </Tag>
          </li>
        );
      })}
    </ol>
  );
}

/** The season's table, ready for LigaRows. */
export const seasonRows = (rows: LigaRow[]): TableRow[] => rows.map((r) => tableRow(r, SEASON_MIN_GAMES));

/** This week's table, ready for LigaRows. */
export const weekRows = (week: LigaRow[]): TableRow[] => week.map((r) => tableRow(r, WEEK_MIN_GAMES));

/** "Wochenduelle 3:1": the finished weeks in which both were in the table. */
export const duelRecord = (d: WeekDuels) => (d.wins + d.draws + d.losses ? t("Wochenduelle {wins}:{losses}", { wins: d.wins, losses: d.losses }) : t("Euer erstes Wochenduell"));

/** You against one friend this week: both players' Liga-Punkte side by side. */
export function WeekDuelRow({ name, tone, pic, mePic, duel }: { name: string; tone: string; pic: Account | null; mePic: Account | null; duel: WeekDuels }) {
  const side = (r: LigaRow) => (r.games && !r.no_level ? pts(r.points) : "–");
  const lead = duel.mine.points - duel.theirs.points;
  return (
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
  );
}

/** The week duel as a card on a friend's page. */
export function WeekDuelCard(props: { name: string; tone: string; pic: Account | null; mePic: Account | null; duel: WeekDuels }) {
  return (
    <section class="card tile span-12">
      <div class="tile-head">
        <h3>{t("Wochenduell")}</h3>
        <span class="tile-sub">{duelRecord(props.duel)}</span>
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
      return me ? t("Du stehst jetzt in der Tabelle") : t("{name} steht jetzt in der Tabelle", { name: who });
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
      return g.have > 0
        ? { title: t("Bleib vor {name}", { name: name(g.other ?? "") }), state: g.done ? "" : t("erst ab {n} Partien", { n: WEEK_MIN_GAMES }) }
        : { title: t("Überhole {name}", { name: name(g.other ?? "") }), state: t("noch {gap} Punkte", { gap: num1(-g.have) }) };
    case "games":
      return { title: t("Spiele {n} gewertete Partien", { n: g.need }), state: count };
    case "upset":
      return { title: t("Schlage einen stärkeren Gegner"), state: count };
    case "streak":
      return { title: t("Gewinne {n} Partien in Folge", { n: g.need }), state: count };
    case "points":
      return { title: t("Sammle {n} Liga-Punkte", { n: g.need }), state: pts(g.have) };
  }
}

type View = "week" | "season" | "strength";

export function LigaPage({ players, games, me }: { players: TrackedPlayer[]; games: StoredGame[]; me: string[] }) {
  const { friends, league, now, week, mePic } = useLiga(players, games, me);
  const [view, setView] = useState<View>("week");
  const { excludeBullet } = useBulletPrefs();
  const season = seasonOf(now);
  const rows = useMemo((): TableRow[] => {
    if (view === "week") return weekRows(week);
    if (view === "season") return seasonRows(ligaTable(league, season.from, season.to, SEASON_MIN_GAMES));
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
  const rival = useMemo(() => {
    const p = me.length ? weekRival(league, now) : null;
    return p ? { p, duel: weekDuels(league[0], p, now) } : null;
  }, [league, now, me]);
  const goals = useMemo(() => (me.length ? { list: weekGoals(league, now), perfect: perfectWeeks(league, now) } : null), [league, now, me]);
  const ticker = useMemo(() => ligaTicker(league, weekStartOf(now), weekEndOf(now), WEEK_MIN_GAMES).slice(0, TICKER_MAX), [league, now]);

  if (!friends.length) {
    return (
      <div class="empty">
        <span class="liga-empty-icon" aria-hidden="true">
          <IconPlayers />
        </span>
        <h3>{t("Starte deine eigene Liga")}</h3>
        <p>{t("Füge Freunde mit ihrem Namen von Lichess oder Chess.com hinzu. Jede Woche spielt ihr um Liga-Punkte, am Sonntag steht fest, wer vorn liegt.")}</p>
        <button class="btn primary" onClick={() => navigate({ view: "players", tab: "alle" })}>
          <IconPlus /> {t("Freunde hinzufügen")}
        </button>
      </div>
    );
  }

  const mine = week.find((r) => r.is_me);
  const stand = standing(week, WEEK_MIN_GAMES);
  const hours = (weekEndOf(now) - now) / 3600;
  const left = hours > 24 ? t("noch {n} Tage", { n: Math.ceil(hours / 24) }) : hours >= 2 ? t("noch {n} Stunden", { n: Math.floor(hours) }) : t("endet gleich");
  const names = new Map(league.map((p) => [p.id, p.name]));
  const name = (id: string) => names.get(id) ?? "";
  const VIEWS: { key: View; label: string }[] = [
    { key: "week", label: t("Diese Woche") },
    { key: "season", label: new Date(season.from * 1000).toLocaleDateString(locale(), { month: "long" }) },
    { key: "strength", label: t("Stärke") },
  ];

  return (
    <div class="dash liga">
      <WeekWrap league={league} players={players} now={now} mePic={mePic} />
      <Hero
        kicker={`${t("Woche {n}", { n: weekNumber(now) })} · ${left}`}
        title={stand.title}
        sub={stand.sub}
        aside={<HeroStat big={mine && !mine.no_level && mine.games ? pts(mine.points) : "–"} label={t("Liga-Punkte")} sub={plural(mine?.games ?? 0, t("Partie"), t("Partien"))} />}
      >
        {rival && (
          <button class="liga-rival" onClick={() => navigate({ view: "players", playerId: rival.p.id })}>
            <span class="lg-kicker">{`${t("Rivale der Woche")} · ${duelRecord(rival.duel)}`}</span>
            <WeekDuelRow name={rival.p.name} tone={toneOf(players, rival.p.id)} pic={pictureAccount(players.find((x) => x.id === rival.p.id)?.accounts ?? [])} mePic={mePic} duel={rival.duel} />
          </button>
        )}
      </Hero>

      <section class="card tile span-7">
        <div class="tile-head">
          <h3>{t("Tabelle")}</h3>
          <span class="spacer" />
          <div class="segmented small-seg" role="group" aria-label={t("Tabelle")}>
            {VIEWS.map((v) => (
              <button key={v.key} class={view === v.key ? "active" : ""} aria-pressed={view === v.key} onClick={() => setView(v.key)}>
                {v.label}
              </button>
            ))}
          </div>
        </div>
        <LigaRows rows={rows} players={players} mePic={mePic} />
        <Foot label={t("So wird gewertet")}>
          {t(
            "Es zählt jede gewertete Partie mit Bedenkzeit gegen Menschen, außer Bullet. Pro Partie gibt es {k} × (Ergebnis − Erwartung) Punkte. Die Erwartung folgt aus deiner Spielstärke der {days} Tage vor der Woche und der Wertung des Gegners: Ein Sieg gegen Stärkere bringt mehr, eine Niederlage gegen Schwächere kostet mehr. Die Woche läuft von Montag bis Sonntag, die Saison über den Kalendermonat. In der Tabelle steht, wer {week} Partien in der Woche oder {season} in der Saison gespielt hat. Die Stärke ist die geschätzte Spielstärke aus Ergebnissen und Zugqualität, angezeigt wie eine Wertung im Schnellschach bei chess.com.",
            { k: LIGA_K, days: LEVEL_DAYS, week: WEEK_MIN_GAMES, season: SEASON_MIN_GAMES },
          )}
        </Foot>
        <button class="btn small liga-more" onClick={() => navigate({ view: "players", tab: "saison" })}>
          {t("Zur Saison")}
        </button>
      </section>

      <div class="span-5 liga-side">
        {goals && (
          <section class="card tile">
            <div class="tile-head">
              <h3>{t("Wochenziele")}</h3>
              <span class="tile-sub">{goals.perfect > 0 ? t("Perfekte Wochen in Folge: {n}", { n: goals.perfect }) : ""}</span>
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
                  <Avatar name={name(e.who)} tone={toneOf(players, e.who)} size="sm" pic={e.who === "ich" ? mePic : pictureAccount(players.find((p) => p.id === e.who)?.accounts ?? [])} />
                  <span class="liga-name">
                    <span>{tickerText(e, name)}</span>
                    <span class="faint small">
                      {new Date(e.game.at * 1000).toLocaleString(locale(), { weekday: "short", hour: "2-digit", minute: "2-digit" })}
                      {/* A streak has no game of its own, and a drawn duel's points differ for the two. */}
                      {e.kind !== "streak" && !(e.kind === "duel" && e.game.score === 0.5) && e.game.points !== null ? ` · ${t("{points} Punkte", { points: pts(e.game.points) })}` : ""}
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
    </div>
  );
}
