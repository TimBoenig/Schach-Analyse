// The first view of the players area: what happened among friends since the
// last visit. Made for a quick look every few days; the full list, the league
// and the trophies are one tap further.
import { useEffect, useMemo } from "preact/hooks";

import { type Account, pictureAccount } from "../../app/avatars";
import { trSpeed } from "../../domain/i18n";
import {
  buildPlayersFeed,
  FEED_DAYS,
  FEED_MIN_RATED,
  feedSince,
  type FeedGame,
  type FriendNow,
  nextVisit,
  playerUsernames,
  rankedFriends,
  STREAK_MIN,
  type TrackedPlayer,
  type VisitPair,
} from "../../domain/players";
import type { StoredGame } from "../../domain/types";
import { locale, t } from "../../i18n";
import { LeagueTeaser } from "../home/LeagueTeaser";
import { IconPlayers, IconPlus, IconTrophy } from "../icons";
import { Foot, Hero, HeroStat, WdlBar } from "../kit";
import { balanceText, shortOpening } from "../labels";
import { navigate } from "../router";
import { Avatar, plural, toneOf } from "./common";

const VISIT_KEY = "schach.players.visit";
// The list stays short: the page is for a glance, the full history is one tap away.
const LIST_GAMES = 10;

function readVisit(): VisitPair | null {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(VISIT_KEY) ?? "null");
    if (raw && typeof raw === "object" && typeof (raw as VisitPair).current === "number") return raw as VisitPair;
  } catch {
    // Blocked storage: every visit then shows the last week.
  }
  return null;
}

/** The visit before this one (remembered on this device only; a convenience, not data). */
function useVisit(): VisitPair {
  const pair = useMemo(() => nextVisit(readVisit(), Math.floor(Date.now() / 1000)), []);
  useEffect(() => {
    try {
      localStorage.setItem(VISIT_KEY, JSON.stringify(pair));
    } catch {
      // Private mode: nothing to remember.
    }
  }, [pair]);
  return pair;
}

/** "heute", "gestern", "vor 3 Tagen": calendar days in local time. */
export function agoText(sec: number, now = Date.now() / 1000): string {
  const day = (s: number) => Math.floor((s * 1000 - new Date(s * 1000).getTimezoneOffset() * 60_000) / 86_400_000);
  const d = day(now) - day(sec);
  if (d <= 0) return t("heute");
  if (d === 1) return t("gestern");
  return t("vor {d} Tagen", { d });
}

function sinceLabel(pair: VisitPair, since: number): string {
  if (pair.previous === null || pair.previous < since) return t("Die letzten {n} Tage", { n: FEED_DAYS });
  return t("Seit deinem letzten Besuch am {date}", {
    date: new Date(since * 1000).toLocaleDateString(locale(), { weekday: "short", day: "2-digit", month: "2-digit" }),
  });
}

/** The user's chess.com account, read from their own games (the one they play most there). */
function myAccount(games: StoredGame[], me: string[]): Account | null {
  const mine = new Set(me.map((u) => u.toLowerCase()));
  const counts = new Map<string, number>();
  for (const g of games) {
    if (g.source !== "chesscom") continue;
    for (const n of [g.white, g.black]) if (mine.has(n.toLowerCase())) counts.set(n, (counts.get(n) ?? 0) + 1);
  }
  const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  return best ? { source: "chesscom", username: best[0] } : null;
}

const RESULT: Record<string, { cls: string; ch: string }> = {
  "1": { cls: "win", ch: "S" },
  "0.5": { cls: "draw", ch: "R" },
  "0": { cls: "loss", ch: "N" },
};

function FriendTile({ row, player, tone }: { row: FriendNow; player: TrackedPlayer | undefined; tone: string }) {
  const f = row.form;
  return (
    <button class="pn-friend" onClick={() => navigate({ view: "players", playerId: row.id })}>
      <span class="pn-friend-head">
        <Avatar name={row.name} tone={tone} size="md" pic={player ? pictureAccount(player.accounts) : null} />
        <span class="pn-friend-name">
          <strong>{row.name}</strong>
          <span class="faint small">{row.last_played !== null ? t("zuletzt {ago}", { ago: agoText(row.last_played) }) : ""}</span>
        </span>
        {row.fresh > 0 && <span class="pill accent tnum">{t("{n} neu", { n: row.fresh })}</span>}
      </span>
      <span class="pn-friend-line">
        <strong class="tnum">{plural(row.games, t("Partie"), t("Partien"))}</strong>
        <span class="faint small">{balanceText(row.wins, row.draws, row.losses)}</span>
      </span>
      <WdlBar wins={row.wins} draws={row.draws} losses={row.losses} />
      <span class="pn-friend-chips">
        {f && (
          <span class={`pn-chip tnum ${f.delta > 0 ? "up" : f.delta < 0 ? "down" : ""}`} title={t("Wertung {speed}: jetzt {rating}", { speed: trSpeed(f.speed), rating: f.rating })}>
            {`${f.delta > 0 ? "+" : f.delta < 0 ? "−" : "±"}${Math.abs(f.delta)} ${trSpeed(f.speed)}`}
          </span>
        )}
        {row.streak && (
          <span class={`pn-chip ${row.streak.kind === "win" ? "up" : "down"}`}>
            {row.streak.kind === "win" ? t("{n} Siege in Folge", { n: row.streak.n }) : t("{n} Niederlagen in Folge", { n: row.streak.n })}
          </span>
        )}
      </span>
    </button>
  );
}

function GameRow({ g, names, tones, pics }: { g: FeedGame; names: Record<string, string>; tones: Record<string, string>; pics: Record<string, Account | null> }) {
  const r = RESULT[String(g.score)];
  const vsName = g.vs === "ich" ? t("dich") : g.vs ? names[g.vs] : g.opponent;
  const line = g.score === 1 ? t("{who} gewinnt gegen {opp}", { who: names[g.who], opp: vsName }) : g.score === 0 ? t("{who} verliert gegen {opp}", { who: names[g.who], opp: vsName }) : t("{who} remis gegen {opp}", { who: names[g.who], opp: vsName });
  return (
    <li>
      <button class={`recent-item pn-game${g.vs === "ich" ? " vs-me" : ""}`} onClick={() => navigate({ view: "analysis", gameId: g.id })}>
        <Avatar name={names[g.who]} tone={tones[g.who]} size="sm" pic={pics[g.who]} />
        <span class="recent-main">
          <span class="recent-who">
            <span class={`pn-res ${r.cls}`} aria-hidden="true">
              {r.ch}
            </span>
            {line}
            {g.opp_rating ? <span class="faint tnum"> {g.opp_rating}</span> : null}
          </span>
          <span class="recent-sub">
            {agoText(g.played_at)} · {trSpeed(g.speed)}
            {shortOpening(g.opening) ? ` · ${shortOpening(g.opening)}` : ""}
          </span>
        </span>
        {g.fresh ? <span class="pill accent">{t("NEU")}</span> : <span />}
      </button>
    </li>
  );
}

const MORE: { label: string; sub: string; go: () => void; icon: typeof IconTrophy }[] = [
  { label: t("Rangliste"), sub: t("Tabelle, Turnier-Simulation und dein nächstes Ziel"), go: () => navigate({ view: "players", tab: "rangliste" }), icon: IconTrophy },
  { label: t("Gegner & Freunde"), sub: t("Alle Spieler, Direktvergleich und Spionage vor der Partie"), go: () => navigate({ view: "players", tab: "alle" }), icon: IconPlayers },
  { label: t("Trophäen"), sub: t("Wer welche Rekorde hält"), go: () => navigate({ view: "trophies" }), icon: IconTrophy },
];

export function PlayersNow({ players, games, me }: { players: TrackedPlayer[]; games: StoredGame[]; me: string[] }) {
  const visit = useVisit();
  const friends = useMemo(() => rankedFriends(players), [players]);
  const feed = useMemo(() => {
    const now = Math.floor(Date.now() / 1000);
    const members = [{ id: "ich", name: t("Du"), is_me: true, usernames: me }, ...friends.map((p) => ({ id: p.id, name: p.name, is_me: false, usernames: playerUsernames(p) }))];
    return buildPlayersFeed(members, games, now, feedSince(visit, now));
  }, [friends, games, me, visit]);
  const meAccount = useMemo(() => myAccount(games, me), [games, me]);

  if (!friends.length) {
    return (
      <div class="empty">
        <span class="pn-empty-icon" aria-hidden="true">
          <IconPlayers />
        </span>
        <h3>{t("Hier siehst du, was bei deinen Freunden los ist")}</h3>
        <p>{t("Füge Freunde mit ihrem Lichess- oder Chess.com-Namen hinzu. Dann steht hier bei jedem Besuch, wer gespielt hat, wer gerade eine Serie hat und wie eure Liga steht.")}</p>
        <button class="btn primary" onClick={() => navigate({ view: "players", tab: "alle" })}>
          <IconPlus /> {t("Freunde hinzufügen")}
        </button>
      </div>
    );
  }

  const byId = new Map(players.map((p) => [p.id, p]));
  const names: Record<string, string> = { ich: t("Du") };
  const tones: Record<string, string> = { ich: "tone-me" };
  const pics: Record<string, Account | null> = { ich: meAccount };
  for (const p of friends) {
    names[p.id] = p.name;
    tones[p.id] = toneOf(players, p.id);
    pics[p.id] = pictureAccount(p.accounts);
  }
  const duelTotal = feed.duels.reduce((a, d) => ({ w: a.w + d.wins, d: a.d + d.draws, l: a.l + d.losses }), { w: 0, d: 0, l: 0 });
  const duelGames = duelTotal.w + duelTotal.d + duelTotal.l;
  const hot = feed.active.find((a) => a.streak?.kind === "win");
  const quietNames = feed.quiet.map((id) => names[id]).filter(Boolean);

  return (
    <div class="dash pn">
      <Hero
        kicker={sinceLabel(visit, feed.since)}
        title={feed.fresh ? t("{n} neue Partien deiner Freunde", { n: feed.fresh }) : t("Keine neuen Partien deiner Freunde")}
        sub={
          feed.active.length
            ? t("{active} von {all} Freunden haben diese Woche gespielt{hot}.", {
                active: feed.active.length,
                all: friends.length,
                hot: hot?.streak ? t(", {name} hat {n} Siege in Folge", { name: hot.name, n: hot.streak.n }) : "",
              })
            : t("Diese Woche hat noch keiner deiner Freunde gespielt.")
        }
        aside={
          <div class="pn-hero-stats">
            <HeroStat big={feed.games.length} label={t("Partien")} sub={t("letzte {n} Tage", { n: FEED_DAYS })} />
            <HeroStat
              big={duelGames ? `${duelTotal.w + duelTotal.d / 2}/${duelGames}` : "–"}
              label={t("Deine Duelle")}
              sub={duelGames ? balanceText(duelTotal.w, duelTotal.d, duelTotal.l) : t("diese Woche keins")}
            />
          </div>
        }
      />

      <LeagueTeaser games={games} me={me} />

      <section class="card tile span-12">
        <div class="tile-head">
          <h3>{t("Wer gerade spielt")}</h3>
          <span class="tile-sub">{t("letzte {n} Tage, die Aktivsten zuerst", { n: FEED_DAYS })}</span>
        </div>
        {feed.active.length ? (
          <div class="pn-friends">
            {feed.active.map((row) => (
              <FriendTile key={row.id} row={row} player={byId.get(row.id)} tone={tones[row.id]} />
            ))}
          </div>
        ) : (
          <p class="muted small">{t("Keiner deiner Freunde hat in den letzten {n} Tagen gespielt.", { n: FEED_DAYS })}</p>
        )}
        {quietNames.length > 0 && <p class="faint small pn-quiet">{t("Länger nicht gespielt: {names}", { names: quietNames.join(", ") })}</p>}
        <Foot>
          {t(
            "Gezählt werden die Partien deiner Freunde der letzten {days} Tage ohne Partien gegen Computer. Die Wertungsänderung steht nur bei mindestens {min} gewerteten Partien in der Hauptbedenkzeit auf der Hauptplattform, eine Serie ab {streak} gleichen Ergebnissen. Was seit deinem letzten Besuch dazukam, merkt sich nur dieses Gerät.",
            { days: FEED_DAYS, min: FEED_MIN_RATED, streak: STREAK_MIN },
          )}
        </Foot>
      </section>

      <section class="card tile span-7">
        <div class="tile-head">
          <h3>{t("Neueste Partien")}</h3>
          <span class="tile-sub">{t("antippen zum Nachspielen")}</span>
        </div>
        {feed.games.length ? (
          <ul class="recent">
            {feed.games.slice(0, LIST_GAMES).map((g) => (
              <GameRow key={g.id} g={g} names={names} tones={tones} pics={pics} />
            ))}
          </ul>
        ) : (
          <p class="muted small">{t("Keine Partien in diesem Zeitraum.")}</p>
        )}
      </section>

      <section class="card tile span-5">
        <div class="tile-head">
          <h3>{t("Deine Duelle")}</h3>
          <span class="tile-sub">{t("letzte {n} Tage", { n: FEED_DAYS })}</span>
        </div>
        {feed.duels.length ? (
          <ul class="pn-duels">
            {feed.duels.map((d) => (
              <li key={d.id}>
                <button class="pn-duel" onClick={() => navigate({ view: "players", playerId: d.id })}>
                  <Avatar name={d.name} tone={tones[d.id]} size="sm" pic={pics[d.id]} />
                  <span class="pn-duel-name">
                    <strong>{t("Du gegen {name}", { name: d.name })}</strong>
                    <WdlBar wins={d.wins} draws={d.draws} losses={d.losses} />
                  </span>
                  <span class="tnum pn-duel-score">{`${d.wins + d.draws / 2}–${d.losses + d.draws / 2}`}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p class="muted small">{t("Diese Woche keine Partie gegen deine Freunde. Fordere jemanden heraus, das Duell steht dann hier.")}</p>
        )}
        <div class="pn-more">
          {MORE.map((m) => (
            <button key={m.label} class="pn-more-link" onClick={m.go}>
              <m.icon />
              <span>
                <strong>{m.label}</strong>
                <span class="faint small">{m.sub}</span>
              </span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
