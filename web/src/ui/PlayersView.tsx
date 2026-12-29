import { useEffect, useMemo, useRef, useState } from "preact/hooks";

import { enqueue } from "../app/analysisService";
import { pictureAccount } from "../app/avatars";
import { isBulletGame, statsFormat } from "../domain/analysisDepth";
import { addPlayer, importPlayerGames, loadPlayers, removePlayer, updatePlayer } from "../app/players";
import { getUserColor } from "../domain/metrics";
import { PAGE_PERIODS } from "../domain/periods";
import {
  buildMatchup,
  comparisonPeriod,
  groupFairness,
  MIN_COMPARE_ANALYZED,
  buildScoutReport,
  duelInsights,
  frequentOpponents,
  headToHead,
  mainSource,
  MIN_LINE_GAMES,
  type AccountSource,
  ligaPlayers,
  type HeadToHead,
  type OpeningPick,
  openingPreview,
  orderPlayers,
  playerUsernames,
  rankedFriends,
  type ScoutReport,
  type ScoutTip,
  type SharedOpening,
  sharedOpenings,
  SOURCE_LABELS,
  type TrackedPlayer,
  weekDuels,
  type LigaRow,
  type WeekDuels,
} from "../domain/players";
import type { PlayerProfile } from "../domain/profile";
import type { StoredGame } from "../domain/types";
import { getSetting, listGames, onDataChanged } from "../storage/db";
import { PageHeader } from "./Layout";
import { Fold } from "./Fold";
import { MoreMenu } from "./MoreMenu";
import { useNarrow } from "./useNarrow";
import { AreaChart, ratingSeriesPoints, StackBar } from "./charts";
import { RecentGames } from "./home/Recent";
import { StyleAxes } from "./profile/Findings";
import { IconEye, IconPlay, IconPlayers, IconPlus, IconSync, IconTrash } from "./icons";
import { loadedAgo, playedAgo, SPEED_DE } from "./labels";
import { navigate, type PlayersTab, toHash } from "./router";
import { CoachAvatar } from "./Coach";
import { GuideButton, usePageGuide } from "./stage/PageGuide";
import { useBulletPrefs } from "./useAnalysisPrefs";
import { AnalyzeFriends, Avatar, FriendsFresh, gamesOf, pct0, plural, profileFor, RefreshAll, toneOf, useQueue } from "./players/common";
import { SaisonPage } from "./players/Saison";
import { InviteDialog } from "./players/Invite";
import { duelRecord, LigaPage, myAccount, pts, useLiga, WeekDuelCard } from "./players/Liga";
import { ResultRibbon } from "./kit";
import { DuelStory, FaceOff, NextGameCard, TaleOfTape, TippingCard } from "./players/Rivalry";
import { t, tj } from "../i18n";

// Analysing on a tablet takes a while per game; the newest games say the most.
const ANALYZE_BATCH = 20;

/** Changes only when a game is added, removed or re-analysed. */
const gamesSignature = (games: StoredGame[]) => games.map((g) => `${g.id}:${g.updated_at}`).join("|");

export function useData() {
  const [players, setPlayers] = useState<TrackedPlayer[] | null>(null);
  const [games, setGames] = useState<StoredGame[]>([]);
  const [me, setMe] = useState<string[]>([]);
  const signature = useRef("");
  useEffect(() => {
    let alive = true;
    const load = async () => {
      const [p, g, u] = await Promise.all([loadPlayers(), listGames(), getSetting<string[]>("usernames", [])]);
      if (!alive) return;
      setPlayers(p);
      // Settings changes (like hiding a friend) also fire a data change. Keeping
      // the same games array then spares every profile from being rebuilt.
      const sig = gamesSignature(g);
      if (sig !== signature.current) {
        signature.current = sig;
        setGames(g);
      }
      setMe((prev) => (prev.join("\n") === u.join("\n") ? prev : u));
    };
    void load();
    const off = onDataChanged(() => void load());
    return () => {
      alive = false;
      off();
    };
  }, []);
  return { players, games, me };
}

// ---------- add player ----------

type AddSource = AccountSource;

function AddPlayerDialog({
  initial,
  onClose,
}: {
  initial?: { username: string; source: AddSource };
  onClose: (added?: TrackedPlayer) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [source, setSource] = useState<AddSource>(initial?.source ?? "lichess");
  const [username, setUsername] = useState(initial?.username ?? "");
  const [name, setName] = useState("");
  const [friend, setFriend] = useState(true);
  const [count, setCount] = useState("100");
  const [months, setMonths] = useState("3");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const abort = useRef<AbortController | null>(null);
  const added = useRef<TrackedPlayer | undefined>(undefined);

  useEffect(() => ref.current?.showModal(), []);

  const run = async () => {
    setBusy(true);
    setError("");
    abort.current = new AbortController();
    try {
      const player = await addPlayer({ name, accounts: [{ source, username }], friend });
      added.current = player;
      if (source !== "other") {
        const { result } = await importPlayerGames(player, {
          // "all" loads the whole history (lichess without max, every chess.com archive).
          count: count === "all" ? null : Number(count),
          months: months === "all" ? null : Number(months),
          signal: abort.current.signal,
          onProgress: setProgress,
        });
        setProgress(t("{imported} neue Partien geladen{1}.", { imported: result.imported, 1: result.already_known ? t(", {already_known} waren schon da", { already_known: result.already_known }) : "" }));
      }
      ref.current?.close();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <dialog ref={ref} onClose={() => onClose(added.current)}>
      <h3 style={{ marginTop: 0 }}>{t("Spieler hinzufügen")}</h3>
      <div class="segmented" style={{ marginBottom: "14px" }}>
        {(
          [
            ["lichess", "Lichess"],
            ["chesscom", "Chess.com"],
            ["other", t("Nur meine Partien")],
          ] as const
        ).map(([k, l]) => (
          <button key={k} class={source === k ? "active" : ""} onClick={() => setSource(k)} disabled={busy}>
            {l}
          </button>
        ))}
      </div>
      <label class="field">
        <span>{source === "other" ? t("Name in deinen Partien") : t("Benutzername auf {0}", { 0: SOURCE_LABELS[source] })}</span>
        <input type="text" autocapitalize="off" autocorrect="off" value={username} onInput={(e) => setUsername(e.currentTarget.value)} />
      </label>
      <label class="field">
        <span>{t("Anzeigename (optional)")}</span>
        <input type="text" value={name} placeholder={username || t("z. B. Max")} onInput={(e) => setName(e.currentTarget.value)} />
      </label>
      {source === "lichess" && (
        <label class="field">
          <span>{t("Letzte Partien laden")}</span>
          <select value={count} onChange={(e) => setCount(e.currentTarget.value)}>
            {["50", "100", "200", "500"].map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
            <option value="all">{t("Alle (gesamte Zeit)")}</option>
          </select>
        </label>
      )}
      {source === "chesscom" && (
        <label class="field">
          <span>{t("Zeitraum laden")}</span>
          <select value={months} onChange={(e) => setMonths(e.currentTarget.value)}>
            <option value="1">{t("Letzter Monat")}</option>
            <option value="3">{t("Letzte 3 Monate")}</option>
            <option value="6">{t("Letzte 6 Monate")}</option>
            <option value="12">{t("Letztes Jahr")}</option>
            <option value="all">{t("Gesamte Zeit")}</option>
          </select>
        </label>
      )}
      {source === "other" && (
        <p class="small muted" style={{ marginTop: 0 }}>
          
          {t("Nutzt nur die Partien, die schon in der App sind (z. B. deine Partien gegen diese Person oder eine importierte PGN).")}
        </p>
      )}
      <label class="toggle-row">
        <input type="checkbox" checked={friend} onChange={(e) => setFriend(e.currentTarget.checked)} />
        <span>
          <strong>{t("In die Liga aufnehmen")}</strong>
          <small class="faint">{t("Ohne Haken nur als Gegner zum Ausspionieren.")}</small>
        </span>
      </label>
      {progress && <p class="small muted">{progress}</p>}
      {error && <p class="error small">{error}</p>}
      <div class="row" style={{ justifyContent: "flex-end", marginTop: "12px" }}>
        {busy ? (
          <button class="btn" onClick={() => abort.current?.abort()}>
            
            {t("Abbrechen")}
          </button>
        ) : (
          <button class="btn" onClick={() => ref.current?.close()}>
            
            {t("Schließen")}
          </button>
        )}
        <button class="btn primary" disabled={busy || !username.trim()} onClick={run}>
          {busy ? t("Lade Partien …") : source === "other" ? t("Hinzufügen") : t("Hinzufügen und Partien laden")}
        </button>
      </div>
    </dialog>
  );
}

// ---------- player list ----------

interface PlayerCardData {
  player: TrackedPlayer;
  games: number;
  analyzed: number;
  rating: string;
  h2h: HeadToHead;
  /** Friends: this week's league row and the week duel with the user. */
  row?: LigaRow;
  duel?: WeekDuels | null;
  order?: number;
}

function cardData(p: TrackedPlayer, all: StoredGame[], me: string[]): PlayerCardData {
  const names = playerUsernames(p);
  const theirs = gamesOf(all, names);
  // `all` is newest first, so the first rated game holds the current rating.
  let rating = "";
  for (const g of theirs) {
    const c = getUserColor(g, names);
    const elo = c === "white" ? g.white_elo : g.black_elo;
    if (elo) {
      rating = `${elo}${g.speed_category ? ` · ${SPEED_DE[g.speed_category] ?? g.speed_category}` : ""}`;
      break;
    }
  }
  return {
    player: p,
    games: theirs.length,
    analyzed: theirs.filter((g) => g.summary_json?.analysis_status === "completed").length,
    rating,
    h2h: headToHead(all, me, names),
  };
}

const SECTIONS: [string, boolean, string][] = [
  [t("Freunde"), true, t("Platz und Liga-Punkte dieser Woche")],
  [t("Gegner im Blick"), false, t("zum Ausspähen vor der Partie")],
];

/** Summary strip on top of the player list: who you track and how you fare against them. */
function PlayersHero({ cards, onAdd, players, games }: { cards: PlayerCardData[]; onAdd: () => void; players: TrackedPlayer[]; games: StoredGame[] }) {
  const tk = cards.reduce((a, c) => ({ w: a.w + c.h2h.wins, d: a.d + c.h2h.draws, l: a.l + c.h2h.losses }), { w: 0, d: 0, l: 0 });
  const n = tk.w + tk.d + tk.l;
  const friends = cards.filter((c) => c.player.friend).length;
  const narrow = useNarrow();
  if (narrow) {
    // Phones: one line of facts, adding a player as the one button, the rest in the menu.
    return (
      <section class="card players-hero compact">
        <div class="ph-line">
          <span class="ph-line-text">
            <span>
              <strong class="tnum">{cards.length}</strong> {t("Spieler")} · <strong class="tnum">{friends}</strong> {t("Freunde")}
            </span>
            <small>{n ? `${pct0(((tk.w + tk.d / 2) / n) * 100)} ${t("deine Punkte aus {plural}", { plural: plural(n, t("Direktpartie"), t("Direktpartien")) })}` : t("noch keine Direktpartie")}</small>
          </span>
          <button class="btn primary small" onClick={onAdd}>
            <IconPlus /> {t("Neu")}
          </button>
          <MoreMenu label={t("Mehr zu den Spielern")}>
            <RefreshAll players={players.filter((p) => !p.hidden)} />
            <AnalyzeFriends players={players} games={games} />
          </MoreMenu>
        </div>
      </section>
    );
  }
  return (
    <section class="card players-hero">
      <div class="players-hero-stats">
        <div>
          <span class="players-hero-num tnum">{cards.length}</span>
          <span class="faint small">{t("Spieler")}</span>
        </div>
        <div>
          <span class="players-hero-num tnum">{friends}</span>
          <span class="faint small">{t("Freunde")}</span>
        </div>
        <div>
          <span class="players-hero-num tnum">{n ? pct0(((tk.w + tk.d / 2) / n) * 100) : "–"}</span>
          <span class="faint small">{n ? t("deine Punkte aus {plural}", { plural: plural(n, t("Direktpartie"), t("Direktpartien")) }) : t("noch keine Direktpartie")}</span>
        </div>
      </div>
      <div class="players-hero-actions">
        <button class="btn primary" onClick={onAdd}>
          <IconPlus />  {t("Spieler hinzufügen")}
        </button>
        <RefreshAll players={players.filter((p) => !p.hidden)} />
        <AnalyzeFriends players={players} games={games} />
      </div>
    </section>
  );
}

/** One tracked player in the list. Friends show their league week, opponents when and how you last met. */
function PlayerCard({ c, players }: { c: PlayerCardData; players: TrackedPlayer[] }) {
  const { player, row, duel, h2h } = c;
  const open = () => navigate({ view: "players", playerId: player.id });
  const last = h2h.recent[0]?.played_at;
  const tone = toneOf(players, player.id);
  // The card opens the player page; its own buttons and the name link keep their click.
  const keep = (e: Event) => e.stopPropagation();
  return (
    <div class="card player-card" onClick={open}>
      <div class="player-card-head">
        <Avatar name={player.name} tone={tone} size="lg" pic={pictureAccount(player.accounts)} />
        <span class="player-card-name">
          <a href={toHash({ view: "players", playerId: player.id })} onClick={keep}>
            <strong>{player.name}</strong>
          </a>
          <span class="faint small">{player.accounts.map((a) => `${SOURCE_LABELS[a.source]}: ${a.username}`).join(" · ")}</span>
        </span>
        {row ? (
          <span class={`pill tnum${row.rank === 1 ? " accent" : ""}`}>{row.rank ? t("Platz {n}", { n: row.rank }) : t("noch keine Partie")}</span>
        ) : (
          last && <span class="faint small">{playedAgo(last * 1000)}</span>
        )}
      </div>
      <div class="player-card-stats">
        {row ? (
          <span>
            <strong class="tnum">{pts(row.points)}</strong>
            <span class="faint small"> {t("Liga-Punkte diese Woche")}</span>
          </span>
        ) : (
          <span>
            <strong class="tnum">{c.games}</strong>
            <span class="faint small"> {t("Partien")}</span>
          </span>
        )}
        {!row && (
          <span>
            <strong class="tnum">{c.analyzed}</strong>
            <span class="faint small"> {t("analysiert")}</span>
          </span>
        )}
        {c.rating && <strong class="tnum">{c.rating}</strong>}
      </div>
      {duel && (
        <div class="player-card-duel">
          <span class="faint small">{t("Wochenduell")}</span>
          <strong class="tnum">
            {t("Du")} {duel.mine.games ? pts(duel.mine.points) : "–"} : {duel.theirs.games ? pts(duel.theirs.points) : "–"} {player.name}
          </strong>
          <span class="faint small">{duelRecord(duel)}</span>
          <span class="liga-tug" aria-hidden="true">
            <span class="tone-me" style={{ width: `${duel.mine.points + duel.theirs.points ? (duel.mine.points / (duel.mine.points + duel.theirs.points)) * 100 : 50}%` }} />
            <span class={tone} />
          </span>
        </div>
      )}
      {/* Friends already show the week's tug of war; a second bar would read as the same thing. */}
      {duel ? <H2HLine h={h2h} name={player.name} /> : <H2HBar h={h2h} name={player.name} />}
      {!player.friend && h2h.games > 0 && (
        <span onClick={keep}>
          <ResultRibbon
            games={h2h.recent
              .slice(0, 5)
              .reverse()
              .map((g) => ({ id: g.id, score: g.score, title: `${g.date} · ${g.opening || g.speed}` }))}
            onPick={(id) => navigate({ view: "analysis", gameId: id })}
          />
        </span>
      )}
      {!player.friend && (
        <div class="player-card-foot">
          {player.accounts.some((a) => a.source !== "other") && <span class="faint small">{loadedAgo(player.imported_at)}</span>}
          <button
            class="btn small"
            onClick={(e) => {
              keep(e);
              void updatePlayer(player.id, { friend: true });
            }}
          >
            <IconPlus /> {t("In die Liga aufnehmen")}
          </button>
        </div>
      )}
    </div>
  );
}

/** Win/draw/loss split as one bar, readable at a glance. */
function H2HBar({ h, name }: { h: HeadToHead; name: string }) {
  if (!h.games) return <span class="faint small">{t("Noch keine Partie gegen {name}", { name })}</span>;
  const n = h.wins + h.draws + h.losses || 1;
  return (
    <div class="h2h-bar-wrap">
      <div class="h2h-bar" aria-hidden="true">
        <span class="w" style={{ flex: h.wins / n }} />
        <span class="d" style={{ flex: h.draws / n }} />
        <span class="l" style={{ flex: h.losses / n }} />
      </div>
      <H2HLine h={h} name={name} />
    </div>
  );
}

function H2HLine({ h, name }: { h: HeadToHead; name: string }) {
  if (!h.games) return <span class="faint small">{t("Noch keine Partie gegen {name}", { name })}</span>;
  return (
    <span class="small">
      
      {tj("Du gegen {name}: {wins} S · {draws} R · {losses} N", { name, wins: <strong class="tnum">{h.wins}</strong>, draws: <strong class="tnum">{h.draws}</strong>, losses: <strong class="tnum">{h.losses}</strong> })}</span>
  );
}

type Adding = { username: string; source: AddSource };

/** The opponents the user met most often and does not follow yet, with a button to add each. */
function Suggestions({ players, games, me, limit, onAdd }: { players: TrackedPlayer[]; games: StoredGame[]; me: string[]; limit: number; onAdd: (a: Adding) => void }) {
  const suggestions = useMemo(() => frequentOpponents(games, me, players.flatMap(playerUsernames)).slice(0, limit), [games, me, players, limit]);
  const sourceOf = (username: string): AddSource => {
    const g = games.find((x) => [x.white, x.black].some((n) => n.toLowerCase() === username.toLowerCase()));
    return g?.source === "lichess" || g?.source === "chesscom" ? g.source : "other";
  };
  if (!suggestions.length) return null;
  return (
    <section class="card tile">
      <div class="tile-head">
        <h3>{t("Deine häufigsten Gegner")}</h3>
        <span class="tile-sub">{t("aus deinen Partien")}</span>
      </div>
      <div class="suggest-list">
        {suggestions.map((s) => (
          <div class="suggest-row" key={s.username}>
            <span>
              <strong>{s.username}</strong>
              <span class="faint small">
                {" "}
                {t("· {n} · du holst {n2}", { n: plural(s.games, t("Partie"), t("Partien")), n2: pct0(s.score_pct) })}
              </span>
            </span>
            <button class="btn small" onClick={() => onAdd({ username: s.username, source: sourceOf(s.username) })}>
              <IconPlus />  {t("Hinzufügen")}
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}

/** The league before the first friend: what it is, and the opponents the user already knows as a start. */
function LigaStart({ players, games, me, onAdd }: { players: TrackedPlayer[]; games: StoredGame[]; me: string[]; onAdd: (a: Adding | null) => void }) {
  return (
    <>
      <div class="empty">
        <span class="liga-empty-icon" aria-hidden="true">
          <IconPlayers />
        </span>
        <h3>{t("Starte deine eigene Liga")}</h3>
        <p>{t("Füge Freunde mit ihrem Namen von Lichess oder Chess.com hinzu. Jeder Sieg bringt Liga-Punkte, Niederlagen kosten nichts. Am Sonntag steht fest, wer die Woche gewinnt.")}</p>
        <button class="btn primary" onClick={() => onAdd(null)}>
          <IconPlus /> {t("Freunde hinzufügen")}
        </button>
      </div>
      <Suggestions players={players} games={games} me={me} limit={3} onAdd={onAdd} />
    </>
  );
}

function PlayerList({ players, games, me }: { players: TrackedPlayer[]; games: StoredGame[]; me: string[] }) {
  const [adding, setAdding] = useState<Adding | null | undefined>(undefined);
  const { league, now, week } = useLiga(players, games, me);
  const cards = useMemo(
    () =>
      orderPlayers(
        players.map((p): PlayerCardData => {
          const c = cardData(p, games, me);
          const row = p.friend ? week.find((r) => r.id === p.id) : undefined;
          const them = league.find((l) => l.id === p.id);
          const duel = them && me.length ? weekDuels(league[0], them, now) : null;
          // Friends by this week's Liga-Punkte, opponents by the last game against them.
          return { ...c, row, duel, order: p.friend ? (row?.points ?? -1) : (c.h2h.recent[0]?.played_at ?? 0) };
        }),
      ),
    [players, games, me, league, now, week],
  );

  return (
    <>
      {players.length === 0 ? (
        <div class="empty">
          <CoachAvatar size={88} mood="think" />
          <h3>{t("Noch keine Spieler")}</h3>
          <p>
            
            {t("Füge Freunde oder Gegner mit ihrem Lichess- oder Chess.com-Namen hinzu. Die App lädt ihre Partien, zeigt dir, mit welchen Eröffnungen und Taktiken du sie schlägst, und lässt euch jede Woche in einer Liga gegeneinander antreten.")}
          </p>
          <button class="btn primary" onClick={() => setAdding(null)}>
            <IconPlus />  {t("Spieler hinzufügen")}
          </button>
        </div>
      ) : (
        <>
          <PlayersHero cards={cards.shown} onAdd={() => setAdding(null)} players={players} games={games} />
          {SECTIONS.map(([title, isFriend, sub]) => {
            const list = cards.shown.filter((c) => c.player.friend === isFriend);
            if (!list.length) return null;
            return (
              <section class="players-section" key={title}>
                <div class="section-head">
                  <h2>{title}</h2>
                  <span class="pill tnum">{list.length}</span>
                  <span class="faint small">{sub}</span>
                </div>
                <div class="player-grid">
                  {list.map((c) => (
            <PlayerCard key={c.player.id} c={c} players={players} />
                  ))}
                </div>
              </section>
            );
          })}
          {cards.shown.length === 0 && <p class="muted small">{t("Alle Spieler sind ausgeblendet.")}</p>}
        </>
      )}

      {cards.hidden.length > 0 && (
        <details class="card tile hidden-players">
          <summary>
            <strong>{t("Ausgeblendet")}</strong>
            <span class="faint small"> {t(" · {n}, nicht in Liga und Vergleich", { n: plural(cards.hidden.length, t("Spieler"), t("Spieler")) })}</span>
          </summary>
          <div class="suggest-list">
            {cards.hidden.map((c) => (
              <div class="suggest-row" key={c.player.id}>
                <a href={toHash({ view: "players", playerId: c.player.id })}>
                  <strong>{c.player.name}</strong>
                  <span class="faint small">
                    {" "}
                    {t("· {n}{n2}", { n: plural(c.games, t("Partie"), t("Partien")), n2: c.player.friend ? t(" · Freund") : "" })}
                  </span>
                </a>
                <button class="btn small" onClick={() => void updatePlayer(c.player.id, { hidden: false })}>
                  <IconEye />  {t("Einblenden")}
                </button>
              </div>
            ))}
          </div>
        </details>
      )}

      <Suggestions players={players} games={games} me={me} limit={6} onAdd={setAdding} />

      {adding !== undefined && (
        <AddPlayerDialog
          initial={adding ?? undefined}
          onClose={(p) => {
            setAdding(undefined);
            if (p) navigate({ view: "players", playerId: p.id });
          }}
        />
      )}
    </>
  );
}

// ---------- player detail ----------

const KIND_CLASS: Record<string, string> = {
  Eröffnung: "accent",
  Taktik: "loss",
  Strategie: "",
  Zeit: "draw",
  Psychologie: "win",
};

function TipList({ tips, numbered }: { tips: ScoutTip[]; numbered?: boolean }) {
  return (
    <div class="plan">
      {tips.map((tk, i) => (
        <div class={`plan-item${numbered ? "" : " no-num"}`} key={tk.key}>
          {numbered && <div class="plan-num">{i + 1}</div>}
          <span class={`pill ${KIND_CLASS[tk.kind] ?? ""}`}>{t(tk.kind)}</span>
          <div class="t" style={{ marginTop: "6px" }}>
            {tk.title}
          </div>
          <div class="small muted">{tk.text}</div>
        </div>
      ))}
    </div>
  );
}

function PickList({ picks, empty }: { picks: OpeningPick[]; empty: string }) {
  if (!picks.length) return <p class="muted small">{empty}</p>;
  return (
    <div class="picks">
      {picks.map((p, i) => (
        <div class={`pick${i === 0 ? " top" : ""}`} key={p.key}>
          <div class="pick-head">
            <strong>{p.title}</strong>
            {i === 0 && <span class="pill accent">{t("Empfehlung")}</span>}
            <span class="spacer" />
            <span class={`pill ${p.their_score_pct !== null && p.their_score_pct <= 40 ? "win" : p.their_score_pct !== null && p.their_score_pct >= 60 ? "loss" : "draw"}`}>
              {t("holt {n}", { n: pct0(p.their_score_pct) })}
            </span>
          </div>
          <div class="small muted">{p.text}</div>
        </div>
      ))}
    </div>
  );
}

function Repertoire({ report }: { report: ScoutReport }) {
  const total = report.their_first_moves.reduce((s, m) => s + m.games, 0);
  return (
    <>
      <h4>{t("Mit Weiß eröffnet {name} mit", { name: report.name })}</h4>
      {report.their_first_moves.length ? (
        <div class="move-chips">
          {report.their_first_moves.slice(0, 5).map((m) => (
            <span class="pill" key={m.san}>
              1. {m.san} · {pct0(total ? (m.games / total) * 100 : null)}
            </span>
          ))}
        </div>
      ) : (
        <p class="muted small">{t("Keine Weißpartien.")}</p>
      )}
      <h4>{t("Mit Schwarz antwortet {name}", { name: report.name })}</h4>
      {report.their_replies.length ? (
        <div class="reply-list">
          {report.their_replies.slice(0, 4).map((v) => (
            <div key={v.san} class="small">
              <strong>{t("auf 1. {san}", { san: v.san })}</strong>
              <span class="muted"> {t(" mit {n}", { n: v.replies.slice(0, 3).map((r) => `1… ${r.san} (${r.games})`).join(", ") })}</span>
            </div>
          ))}
        </div>
      ) : (
        <p class="muted small">{t("Keine Schwarzpartien.")}</p>
      )}
    </>
  );
}

/** Openings you both play with the same colour: who scores better in them. */
function SharedOpeningsCard({ name, rows }: { name: string; rows: SharedOpening[] }) {
  return (
    <section class="card tile span-6">
      <div class="tile-head">
        <h3>{t("Gemeinsame Eröffnungen")}</h3>
        <span class="tile-sub">{t("deine Punkte gegen die von {name}", { name })}</span>
      </div>
      {rows.length ? (
        <div class="shared-ops">
          {rows.map((o) => (
            <div class="shared-op" key={`${o.color}${o.name}`}>
              <div class="shared-op-head">
                <strong>{o.name}</strong>
                <span class="faint small">{t("mit {n}", { n: o.color === "white" ? t("Weiß") : t("Schwarz") })}</span>
                <span class="spacer" />
                <span class={`pill ${o.better === "me" ? "win" : o.better === "them" ? "loss" : ""}`}>
                  {o.better === "me" ? t("du klar besser") : o.better === "them" ? t("{name} klar besser", { name }) : t("ähnlich")}
                </span>
              </div>
              <div class="shared-op-vals small">
                <span>
                  
                  {tj("Du {x} {x2}", { x: <strong class="tnum">{pct0(o.mine.score_pct)}</strong>, x2: <span class="faint">({o.mine.games})</span> })}
                </span>
                <span>
                  {name} <strong class="tnum">{pct0(o.theirs.score_pct)}</strong> <span class="faint">({o.theirs.games})</span>
                </span>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p class="muted small">{t("Ihr habt noch keine Eröffnung, die ihr beide mit derselben Farbe mindestens {MIN_LINE_GAMES} Mal gespielt habt.", { MIN_LINE_GAMES })}</p>
      )}
    </section>
  );
}

function PlayerDetail({ id, players, games, me }: { id: string; players: TrackedPlayer[]; games: StoredGame[]; me: string[] }) {
  const player = players.find((p) => p.id === id);
  const [data, setData] = useState<{ them: PlayerProfile; mine: PlayerProfile | null } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [loading, setLoading] = useState(false);
  const queue = useQueue();
  const names = player ? playerUsernames(player) : [];
  // Settings such as hiding the player hand over a new object; only a change of
  // usernames needs new profiles.
  const namesKey = names.join("\n");
  const { excludeBullet, skipBullet, ready } = useBulletPrefs();
  // One fixed view for everyone: all time controls (Bullet as set in the settings) over the duel's
  // default period (90 days, widened until both have rated games).
  const fmt = statsFormat("All Formats", excludeBullet);
  const date = useMemo(() => comparisonPeriod(games, me.length ? [me, names] : [names], fmt, PAGE_PERIODS.duel), [games, me, namesKey, fmt]);

  useEffect(() => {
    if (!player || !ready) return;
    let alive = true;
    setLoading(true);
    Promise.all([profileFor(games, names, fmt, date), me.length ? profileFor(games, me, fmt, date) : Promise.resolve(null)])
      .then(([them, mine]) => {
        if (!alive) return;
        setData({ them, mine });
        setError("");
      })
      .catch((e) => alive && setError(e instanceof Error ? e.message : String(e)))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [namesKey, games, me, fmt, date, ready]);

  const h2h = useMemo(() => headToHead(games, me, names, fmt, date), [games, me, namesKey, fmt, date]);
  const report = useMemo(
    () => (data && player ? buildScoutReport(player.name, data.them, data.mine, h2h) : null),
    [data, player?.name, h2h],
  );
  // Lichess and Chess.com ratings only compare when both mostly play on the same site.
  const sameSite = useMemo(() => {
    const a = mainSource(games, me);
    return Boolean(a) && a !== "file" && a === mainSource(games, names);
  }, [games, me, namesKey]);
  // Take both players' mix of time controls out of accuracy and blunders,
  // fitted on the same group as the league, so the corrected values here are
  // exactly the ones in the league table.
  const groupKey = rankedFriends(players)
    .map((p) => playerUsernames(p).join(","))
    .join("|");
  const fairness = useMemo(() => {
    const others = rankedFriends(players)
      .filter((p) => p.id !== id)
      .map((p) => playerUsernames(p));
    const f = groupFairness(games, [me, names, ...others], fmt, date, MIN_COMPARE_ANALYZED);
    return f.applied ? ([f.adjust[0], f.adjust[1]] as const) : null;
  }, [games, me, namesKey, groupKey, id, fmt, date]);
  const matchup = useMemo(
    () => (data ? buildMatchup(data.mine, data.them, h2h, sameSite, fairness ? [fairness[0], fairness[1]] : null) : null),
    [data, h2h, sameSite, fairness],
  );
  const duel = useMemo(() => (player && me.length ? duelInsights(games, me, names, player.name, fmt, date) : null), [games, me, namesKey, player?.name, fmt, date]);
  const preview = useMemo(() => (data?.mine ? openingPreview(data.mine, data.them) : null), [data]);
  const tone = toneOf(players, id);
  // The week duel of the two (friends only): this week's points and the record of the past weeks.
  const week = useMemo(() => {
    if (!player?.friend || !me.length) return null;
    // The whole league, as on the league page: games against any member count double.
    const league = ligaPlayers([{ id: "ich", name: t("Du"), is_me: true, usernames: me }, ...rankedFriends([...players.filter((p) => p.id !== id), player]).map((p) => ({ id: p.id, name: p.name, is_me: false, usernames: playerUsernames(p) }))], games);
    const them = league.find((p) => p.id === id);
    return them ? weekDuels(league[0], them, Date.now() / 1000) : null;
  }, [games, me, namesKey, player?.friend, player?.name, id, players]);

  if (!player) {
    return (
      <div class="empty">
        <p>{t("Diesen Spieler gibt es nicht mehr.")}</p>
        <button class="btn primary" onClick={() => navigate({ view: "players", tab: "alle" })}>
          
          {t("Zu den Spielern")}
        </button>
      </div>
    );
  }

  const theirGames = gamesOf(games, names);
  const open = theirGames
    .filter((g) => g.summary_json?.analysis_status !== "completed" && !(skipBullet && isBulletGame(g)))
    .map((g) => g.id);
  const queued = new Set([...(queue?.queued ?? []), ...(queue?.current ? [queue.current] : [])]);
  const running = open.filter((g) => queued.has(g)).length;
  const online = player.accounts.some((a) => a.source !== "other");

  const refresh = async (all = false) => {
    setBusy(all ? t("Lade die gesamte Spielhistorie …") : t("Lade Partien …"));
    try {
      const { result, failed } = await importPlayerGames(player, {
        onProgress: setBusy,
        ...(all ? { count: null, months: null } : {}),
      });
      const missed = failed.map((a) => `${SOURCE_LABELS[a.source]}: ${a.username}`).join(", ");
      setBusy(t("{n} geladen.{n2}", { n: plural(result.imported, t("neue Partie"), t("neue Partien")), n2: missed ? t(" Nicht erreichbar: {missed}.", { missed }) : "" }));
      window.setTimeout(() => setBusy(""), missed ? 6000 : 2500);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy("");
    }
  };

  const them = data?.them;

  return (
    <div style={{ opacity: loading ? 0.6 : 1 }}>
      <div class="page-title">
        <button class="btn small ghost" onClick={() => navigate({ view: "players", tab: "alle" })} aria-label={t("Zurück")}>
          ←
        </button>
        {player.name}
        {player.friend && <span class="pill accent">{t("Freund")}</span>}
        {player.hidden && <span class="pill">{t("Ausgeblendet")}</span>}
        <span class="spacer" />
        {online && (
          <button class="btn" disabled={Boolean(busy)} onClick={() => void refresh()}>
            <IconSync />  {t("Partien laden")}
          </button>
        )}
        {online && (
          <button
            class="btn ghost"
            disabled={Boolean(busy)}
            onClick={() => void refresh(true)}
            title={t("Alle Partien seit Kontoeröffnung laden, nicht nur die neuesten. Bereits geladene werden übersprungen.")}
          >
            <IconSync />  {t("Gesamte Zeit laden")}
          </button>
        )}
        {open.length > 0 && (
          <button
            class="btn"
            disabled={running > 0}
            onClick={() => void enqueue(open.slice(0, ANALYZE_BATCH))}
            title={t("Die neuesten Partien zuerst")}
          >
            <IconPlay /> {running > 0 ? t("Analyse läuft ({running})", { running }) : t("{n} analysieren", { n: Math.min(open.length, ANALYZE_BATCH) })}
          </button>
        )}
      </div>
      {busy && <p class="small muted">{busy}</p>}
      {player.hidden && (
        <div class="notice row" style={{ marginBottom: "12px", gap: "10px", flexWrap: "wrap" }}>
          <span>{t("{name} ist ausgeblendet und zählt nicht in der Liga.", { name: player.name })}</span>
          <button class="btn small" onClick={() => void updatePlayer(player.id, { hidden: false })}>
            <IconEye />  {t("Wieder einblenden")}
          </button>
        </div>
      )}

      {error && <p class="error">{error}</p>}

      {!data || !report || !them ? (
        <div class="dash">
          <div class="skeleton span-12" style={{ height: "150px" }} />
          <div class="skeleton span-12" style={{ height: "260px" }} />
        </div>
      ) : them.total_games === 0 ? (
        <div class="empty">
          <p>
            
            {t("Noch keine Partien von {name}{n}. {n2}", { name: player.name, n: date !== "All Time" ? t(" in diesem Zeitraum") : "", n2: online ? t("Lade die Partien von Lichess oder Chess.com.") : t("Importiere eine PGN mit Partien dieser Person.") })}
          </p>
          {online && (
            <button class="btn primary" disabled={Boolean(busy)} onClick={() => void refresh()}>
              <IconSync />  {t("Partien laden")}
            </button>
          )}
        </div>
      ) : (
        <div class="dash">
          <FaceOff name={player.name} tone={tone} h2h={h2h} matchup={matchup} them={them} mine={data.mine} duel={duel} />

          {player.friend && week && <WeekDuelCard name={player.name} tone={tone} pic={pictureAccount(player.accounts)} mePic={myAccount(games, me)} duel={week} />}

          <section class="card tile span-12">
            <div class="tile-head">
              <h3>{t("So schlägst du {name}", { name: player.name })}</h3>
              <span class="tile-sub">{t("aus {n} von {name}", { n: plural(them.total_games, t("Partie"), t("Partien")), name: player.name })}</span>
            </div>
            {report.plan.length ? (
              <TipList tips={report.plan} numbered />
            ) : (
              <p class="muted small">{t("Noch keine klare Schwachstelle erkennbar. Mehr Partien laden oder analysieren hilft.")}</p>
            )}
            {them.analyzed_games < 3 && (
              <div class="notice" style={{ marginTop: "12px" }}>
                <div class="row" style={{ justifyContent: "space-between" }}>
                  <span>
                    
                    {t("Eröffnungstipps kommen schon aus den Ergebnissen. Für Taktik- und Strategietipps braucht die App analysierte Partien von {name}.", { name: player.name })}</span>
                  {open.length > 0 && running === 0 && (
                    <button class="btn primary small" onClick={() => void enqueue(open.slice(0, ANALYZE_BATCH))}>
                      <IconPlay /> {t("{n} analysieren", { n: Math.min(open.length, ANALYZE_BATCH) })}</button>
                  )}
                </div>
              </div>
            )}
          </section>

          {(report.as_white.length > 0 || report.as_black.length > 0) && (
            <>
          <section class="card tile span-6">
            <div class="tile-head">
              <h3>{t("Du hast Weiß")}</h3>
              <span class="tile-sub">{t("{name} mit Schwarz", { name: player.name })}</span>
            </div>
            <PickList picks={report.as_white} empty={t("Keine Eröffnung, in der {name} mit Schwarz klar schwach punktet (gezählt ab {MIN_LINE_GAMES} Partien pro Eröffnung).", { name: player.name, MIN_LINE_GAMES })} />
          </section>

          <section class="card tile span-6">
            <div class="tile-head">
              <h3>{t("Du hast Schwarz")}</h3>
              <span class="tile-sub">{t("{name} mit Weiß", { name: player.name })}</span>
            </div>
            <PickList picks={report.as_black} empty={t("Keine Antwort, gegen die {name} mit Weiß klar schwach punktet (gezählt ab {MIN_LINE_GAMES} Partien pro Antwort).", { name: player.name, MIN_LINE_GAMES })} />
          </section>
            </>
          )}

          {preview && <NextGameCard name={player.name} preview={preview} />}

          {report.cautions.length > 0 && (
            <section class="card tile span-12">
              <div class="tile-head">
                <h3>{t("Vorsicht")}</h3>
                <span class="tile-sub">{t("Stärken von {name}", { name: player.name })}</span>
              </div>
              <div class="insights">
                {report.cautions.map((c) => (
                  <div class="insight neg" key={c.key}>
                    <div class="t">{c.title}</div>
                    <div class="small">{c.text}</div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {player.friend && matchup && <TaleOfTape name={player.name} tone={tone} matchup={matchup} />}
          {player.friend && duel && duel.games.length > 0 && <DuelStory name={player.name} duel={duel} />}

          <div class="span-12">
            <Fold title={t("Mehr über {name}", { name: player.name })} sub={t("Repertoire, Stil, Wertung, neueste Partien")}>
              <div class="dash">
          <section class="card tile span-6">
            <div class="tile-head">
              <h3>{t("Repertoire von {name}", { name: player.name })}</h3>
            </div>
            <Repertoire report={report} />
          </section>

          <section class="card tile span-6">
            <div class="tile-head">
              <h3>{t("So verliert {name}", { name: player.name })}</h3>
              <span class="tile-sub">{plural(them.overview.losses, t("Niederlage"), t("Niederlagen"))}</span>
            </div>
            {report.losses.length ? (
              <StackBar
                segments={report.losses.map((l, i) => ({
                  label: `${l.label} (${Math.round(l.pct)} %)`,
                  value: l.count,
                  color: ["var(--loss)", "var(--mistake)", "var(--inacc)", "var(--draw)"][i] ?? "var(--draw)",
                }))}
              />
            ) : (
              <p class="muted small">{t("Keine Niederlagen in diesen Partien.")}</p>
            )}
          </section>

                <PlayerExtras name={player.name} them={them} />
                {data.mine && <SharedOpeningsCard name={player.name} rows={sharedOpenings(data.mine, them)} />}
                {duel && duel.games.length > 0 && <TippingCard name={player.name} tone={tone} duel={duel} />}
              </div>
            </Fold>
          </div>
        </div>
      )}

      <div class="player-settings">
        <Fold title={t("Spieler verwalten")} sub={t("Freund, Sichtbarkeit, Entfernen")}>
          <PlayerSettings player={player} />
        </Fold>
      </div>
    </div>
  );
}

/** More about a player: rating history, style and newest games. */
function PlayerExtras({ name, them }: { name: string; them: PlayerProfile }) {
  const [speed, setSpeed] = useState<string | null>(null);
  const ratingSeries = (them.trends.ratings ?? {}) as Record<string, [number, number][]>;
  const speeds = Object.keys(ratingSeries).sort((a, b) => ratingSeries[b].length - ratingSeries[a].length);
  const shown = speed && ratingSeries[speed] ? speed : speeds[0];
  const ratingPoints = ratingSeriesPoints(ratingSeries[shown] ?? []);
  return (
    <>
      {ratingPoints.length > 1 && (
        <section class="card tile span-6">
          <div class="tile-head">
            <h3>{t("Wertungsverlauf")}</h3>
            <span class="tile-sub">{shown}</span>
          </div>
          {speeds.length > 1 && (
            <div class="segmented small-seg">
              {speeds.map((sp) => (
                <button key={sp} class={sp === shown ? "active" : ""} onClick={() => setSpeed(sp)}>
                  {sp}
                </button>
              ))}
            </div>
          )}
          <AreaChart points={ratingPoints} format={(v) => v.toFixed(0)} />
        </section>
      )}

      {them.style && (
        <section class="card tile span-6">
          <div class="tile-head">
            <h3>{t("Spielstil: {label}", { label: them.style.label })}</h3>
          </div>
          <StyleAxes axes={them.style.axes} />
        </section>
      )}

      <section class="card tile span-6">
        <div class="tile-head">
          <h3>{t("Neueste Partien von {name}", { name })}</h3>
        </div>
        <RecentGames profile={them} />
      </section>
    </>
  );
}

function PlayerSettings({ player }: { player: TrackedPlayer }) {
  const [confirm, setConfirm] = useState(false);
  return (
    <section class="card tile">
      <label class="toggle-row">
        <input type="checkbox" checked={player.friend} onChange={(e) => void updatePlayer(player.id, { friend: e.currentTarget.checked })} />
        <span>
          <strong>{t("Freund")}</strong>
          <small class="faint">{t("Freunde spielen in deiner Liga mit und bekommen eine Duell-Seite.")}</small>
        </span>
      </label>
      <label class="toggle-row">
        <input type="checkbox" checked={player.hidden} onChange={(e) => void updatePlayer(player.id, { hidden: e.currentTarget.checked })} />
        <span>
          <strong>{t("In Liga und Vergleich ausblenden")}</strong>
          <small class="faint">
            {t("{name} bleibt gespeichert, zählt aber nicht in der Liga und steht in der Spielerliste unter „Ausgeblendet“. Diese Seite bleibt erreichbar.", { name: player.name })}
          </small>
        </span>
      </label>
      <div class="row" style={{ marginTop: "10px", flexWrap: "wrap", gap: "8px" }}>
        {confirm ? (
          <>
            <button
              class="btn"
              onClick={() => void removePlayer(player.id).then(() => navigate({ view: "players", tab: "alle" }))}
            >
              
              {t("Nur Spieler entfernen")}
            </button>
            <button
              class="btn danger"
              onClick={() => void removePlayer(player.id, { deleteGames: true }).then(() => navigate({ view: "players", tab: "alle" }))}
            >
              <IconTrash />  {t("Spieler und Partien löschen")}
            </button>
            <button class="btn ghost" onClick={() => setConfirm(false)}>
              
              {t("Abbrechen")}
            </button>
          </>
        ) : (
          <button class="btn" onClick={() => setConfirm(true)}>
            <IconTrash />  {t("Entfernen")}
          </button>
        )}
      </div>
      {confirm && (
        <p class="faint small">{t("Beim Löschen bleiben Partien erhalten, an denen du oder ein anderer Spieler beteiligt seid.")}</p>
      )}
    </section>
  );
}

// ---------- page ----------

export function PlayersView({ playerId, tab, invite }: { playerId?: string; tab?: PlayersTab; invite?: string }) {
  const { players, games, me } = useData();
  // Lives here, not in the start screen: that one is gone as soon as the first friend is saved, while their games still load.
  const [adding, setAdding] = useState<Adding | null | undefined>(undefined);
  usePageGuide("players", Boolean(players) && !playerId);
  if (!players) {
    return (
      <div>
        <PageHeader />
        <div class="dash">
          <div class="skeleton span-12" style={{ height: "180px" }} />
        </div>
      </div>
    );
  }
  if (playerId) return <PlayerDetail id={playerId} players={players} games={games} me={me} />;
  return (
    <div>
      <PageHeader actions={<GuideButton id="players" />} />
      {!me.length && (
        <div class="notice" style={{ marginBottom: "14px" }}>
          
          {t("Trag unter Einstellungen › Allgemein deine eigenen Spielernamen ein, damit Direktvergleich und Liga dich erkennen.")}
        </div>
      )}
      {tab === "saison" ? (
        <SaisonPage players={players} games={games} me={me} />
      ) : tab === "alle" ? (
        <PlayerList players={players} games={games} me={me} />
      ) : rankedFriends(players).length ? (
        <LigaPage players={players} games={games} me={me} onAdd={() => setAdding(null)} />
      ) : (
        <LigaStart players={players} games={games} me={me} onAdd={setAdding} />
      )}
      <FriendsFresh players={players} />
      {adding !== undefined && <AddPlayerDialog initial={adding ?? undefined} onClose={() => setAdding(undefined)} />}
      {invite !== undefined && <InviteDialog invite={invite} players={players} me={me} />}
    </div>
  );
}
