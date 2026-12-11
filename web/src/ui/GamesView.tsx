import { useContext, useEffect, useMemo, useRef, useState } from "preact/hooks";

import { autoAnalyze, cancelAll, enqueue, subscribeQueue, type QueueState } from "../app/analysisService";
import { PageHeader, ShellContext } from "./Layout";
import { LiveDepth } from "./LiveDepth";
import { importPgnText, type ImportResult } from "../api/import";
import { importAccount } from "../app/accountImport";
import { parsePgnTextDetailed } from "../domain/pgn";
import { EXCLUDE_BOTS_KEY, extractGameTimestamp, getUserColor, hasBotOpponent, inDateFilter, isBulletGame } from "../domain/metrics";
import { trFilter } from "../domain/i18n";
import { PAGE_PERIODS, settleByCount } from "../domain/periods";
import type { GameAnalysis, StoredGame } from "../domain/types";
import { loadPlayers } from "../app/players";
import { playerUsernames } from "../domain/players";
import { failedMonthsNote, ownChesscomNames, quickImportMessage, type QuickImportOutcome } from "../domain/quickImport";
import { gameExists, getSetting, listGames, onDataChanged, setSetting } from "../storage/db";
import { storeImported } from "../storage/rows";
import { IconPlay, IconPlus, IconStop, IconSync } from "./icons";
import { GameRows, GamesSummary, status, summarize } from "./games/GameList";
import { SPEED_DE } from "./labels";
import { isTyping } from "./keys";
import { navigate } from "./router";
import { CoachAvatar } from "./Coach";
import { GuideButton, usePageGuide } from "./stage/PageGuide";
import { useBulletPrefs } from "./useAnalysisPrefs";
import { useNarrow } from "./useNarrow";
import { PeriodSelect } from "./useProfile";
import { ENGINE_NAME } from "../engine/info";
import { t, tj } from "../i18n";

type Source = "chesscom" | "lichess" | "pgn";
type Filter = "all" | "analyzed" | "open";

function ImportDialog({ onClose, onImported }: { onClose: () => void; onImported: (ids: string[]) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [source, setSource] = useState<Source>("chesscom");
  const [user, setUser] = useState("");
  const [months, setMonths] = useState("3");
  const [count, setCount] = useState("100");
  const [pgn, setPgn] = useState("");
  const [color, setColor] = useState<"" | "white" | "black">("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState("");
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    ref.current?.showModal();
    void getSetting<Record<string, string>>("import.lastUser", {}).then((u) => setUser(u.chesscom ?? ""));
  }, []);

  const changeSource = async (s: Source) => {
    setSource(s);
    setResult(null);
    setError("");
    if (s !== "pgn") setUser((await getSetting<Record<string, string>>("import.lastUser", {}))[s] ?? "");
  };

  const run = async () => {
    setBusy(true);
    setError("");
    setResult(null);
    abort.current = new AbortController();
    const ids: string[] = [];
    const onBatch = async (games: GameAnalysis[]) => {
      ids.push(...games.map((g) => g.game_id));
      await storeImported(games);
    };
    try {
      let res: ImportResult;
      if (source === "pgn") {
        // A pasted game only shows up under "Meine Partien" once one of its player names is one of mine,
        // so the chosen colour tells us which name that is.
        const names = await getSetting<string[]>("usernames", []);
        const parsed = parsePgnTextDetailed(pgn).games;
        const known = (n: string) => names.some((x) => x.toLowerCase() === n.toLowerCase());
        const mine = new Set<string>();
        if (color) for (const g of parsed) mine.add((color === "white" ? g.metadata.white : g.metadata.black).trim());
        const anyKnown = parsed.some((g) => known(g.metadata.white) || known(g.metadata.black));
        if (!color && !anyKnown && parsed.length) {
          setError(t("Bitte wähle, mit welcher Farbe du gespielt hast, damit die Partie in „Meine Partien“ erscheint."));
          return;
        }
        const fresh = [...mine].filter((n) => n && n !== "?" && !known(n));
        if (fresh.length) await setSetting("usernames", [...names, ...fresh]);
        const batch = await importPgnText(pgn, gameExists, "file");
        await onBatch(batch.games);
        res = batch.result;
      } else {
        const done = await importAccount(source, user, {
          months: months === "all" ? null : Number(months),
          count: Number(count),
          signal: abort.current.signal,
          onProgress: setProgress,
        });
        ids.push(...done.games.map((g) => g.game_id));
        res = done.result;
      }
      setResult(res);
      onImported(ids);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      setProgress("");
    }
  };

  const readFile = async (f: File) => setPgn(await f.text());

  return (
    <dialog ref={ref} onClose={onClose}>
      <h3 style={{ marginTop: 0 }}>{t("Partien importieren")}</h3>
      <div class="segmented" style={{ marginBottom: "14px" }}>
        {(
          [
            ["chesscom", "Chess.com"],
            ["lichess", "Lichess"],
            ["pgn", "PGN"],
          ] as const
        ).map(([k, l]) => (
          <button key={k} class={source === k ? "active" : ""} onClick={() => changeSource(k)} disabled={busy}>
            {l}
          </button>
        ))}
      </div>
      {source !== "pgn" ? (
        <>
          <label class="field">
            <span>{t("Benutzername auf {n}", { n: source === "chesscom" ? "Chess.com" : "Lichess" })}</span>
            <input type="text" autocapitalize="off" autocorrect="off" value={user} onInput={(e) => setUser(e.currentTarget.value)} />
          </label>
          {source === "chesscom" ? (
            <label class="field">
              <span>{t("Zeitraum")}</span>
              <select value={months} onChange={(e) => setMonths(e.currentTarget.value)}>
                <option value="1">{t("Letzter Monat")}</option>
                <option value="3">{t("Letzte 3 Monate")}</option>
                <option value="6">{t("Letzte 6 Monate")}</option>
                <option value="12">{t("Letztes Jahr")}</option>
                <option value="all">{t("Alle Partien")}</option>
              </select>
            </label>
          ) : (
            <label class="field">
              <span>{t("Anzahl der letzten Partien")}</span>
              <select value={count} onChange={(e) => setCount(e.currentTarget.value)}>
                {["20", "50", "100", "300", "1000"].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
          )}
        </>
      ) : (
        <>
          <label class="field">
            <span>{t("PGN einfügen (eine oder mehrere Partien)")}</span>
            <textarea value={pgn} onInput={(e) => setPgn(e.currentTarget.value)} placeholder='[Event "..."]' />
          </label>
          <div class="field">
            <span>{t("Mit welcher Farbe hast du gespielt?")}</span>
            <div class="segmented">
              {(
                [
                  ["white", t("Weiß")],
                  ["black", t("Schwarz")],
                ] as const
              ).map(([k, l]) => (
                <button key={k} type="button" class={color === k ? "active" : ""} onClick={() => setColor(color === k ? "" : k)} disabled={busy}>
                  {l}
                </button>
              ))}
            </div>
          </div>
          <label class="btn" style={{ marginBottom: "12px" }}>
            
            {t("PGN-Datei wählen")}
            <input
              type="file"
              accept=".pgn,text/plain,application/x-chess-pgn"
              style={{ display: "none" }}
              onChange={(e) => {
                const f = e.currentTarget.files?.[0];
                if (f) void readFile(f);
              }}
            />
          </label>
        </>
      )}
      {progress && <p class="small muted">{progress}</p>}
      {error && <p class="error small">{error}</p>}
      {result && (
        <div class="notice" style={{ marginBottom: "12px" }}>
          {t("{n} importiert{n2}.{n3}{failedMonthsNote}", { n: result.imported === 1 ? t("1 neue Partie") : t("{imported} neue Partien", { imported: result.imported }), n2: result.already_known ? t(", {already_known} schon vorhanden", { already_known: result.already_known }) : "", n3: result.skipped.length > 0 &&
            t(" {0} in der App noch nicht unterstützt.", { 0: result.skipped.length === 1 ? t("1 Partie (Chess960 oder Variante) wird") : t("{length} Partien (Chess960 oder Varianten) werden", { length: result.skipped.length }) }), failedMonthsNote: failedMonthsNote(result.failed_months) })}
        </div>
      )}
      <div class="row" style={{ justifyContent: "flex-end" }}>
        {busy ? (
          <button class="btn" onClick={() => abort.current?.abort()}>
            
            {t("Abbrechen")}
          </button>
        ) : (
          <button class="btn" onClick={() => ref.current?.close()}>
            {result ? t("Fertig") : t("Schließen")}
          </button>
        )}
        <button class="btn primary" disabled={busy || (source === "pgn" ? !pgn.trim() : !user.trim())} onClick={run}>
          {busy ? t("Importiere …") : t("Importieren")}
        </button>
      </div>
    </dialog>
  );
}

const HIDE_BULLET_KEY = "games.hideBullet";
// Two archives: early in a month the current one alone may hold only a game or two.
const QUICK_MONTHS = 2;

/**
 * One click: fetch the newest chess.com games of every own chess.com account
 * (last two monthly archives, already known ones skipped) and queue them for
 * analysis right away, newest first. Returns null when no chess.com name is
 * known yet, so the caller can open the full import dialog instead.
 */
async function quickImportChesscom(onProgress: (label: string) => void, skipBullet: boolean): Promise<QuickImportOutcome | null> {
  const [last, usernames, players, games] = await Promise.all([
    getSetting<Record<string, string>>("import.lastUser", {}),
    getSetting<string[]>("usernames", []),
    loadPlayers(),
    listGames(),
  ]);
  const names = ownChesscomNames(games, usernames, last.chesscom, players.flatMap(playerUsernames));
  if (!names.length) return null;
  const result: ImportResult = { found: 0, imported: 0, already_known: 0, skipped: [] };
  const fresh: GameAnalysis[] = [];
  const failed: string[] = [];
  let firstError: unknown = null;
  // Least used first: every import remembers its name, so the main account stays the dialog's default.
  for (const name of [...names].reverse()) {
    try {
      const label = names.length > 1 ? (l: string) => onProgress(`${name}: ${l}`) : onProgress;
      const part = await importAccount("chesscom", name, { months: QUICK_MONTHS, onProgress: label });
      result.found += part.result.found;
      result.imported += part.result.imported;
      result.already_known += part.result.already_known;
      result.skipped.push(...part.result.skipped);
      if (part.result.failed_months) result.failed_months = (result.failed_months ?? 0) + part.result.failed_months;
      fresh.push(...part.games);
    } catch (e) {
      firstError ??= e;
      failed.push(e instanceof Error ? e.message : String(e));
    }
  }
  if (failed.length === names.length) throw firstError;
  const ids = fresh.filter((g) => !(skipBullet && isBulletGame(g.metadata))).map((g) => g.game_id);
  if (ids.length) await enqueue(ids, { front: true });
  return { names, result, queued: ids.length, failed };
}

export function GamesView({ openImport = false }: { openImport?: boolean }) {
  const [games, setGames] = useState<StoredGame[] | null>(null);
  const [usernames, setUsernames] = useState<string[]>([]);
  const [queue, setQueue] = useState<QueueState | null>(null);
  const [showImport, setShowImport] = useState(openImport);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => setShowImport((v) => v || openImport), [openImport]);
  const { active } = useContext(ShellContext);
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || isTyping(e)) return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active]);
  const [filter, setFilter] = useState<Filter>("all");
  const [speed, setSpeed] = useState("all");
  const [search, setSearch] = useState("");
  // null = the page default (last 30 days, widened when they hold too few games).
  const [pickedPeriod, setPeriod] = useState<string | null>(null);
  const [limit, setLimit] = useState(60);
  // Games of tracked opponents and friends live in the same store; by default the list shows only the user's own.
  const [scope, setScope] = useState<"mine" | "all">("mine");
  const [justImported, setJustImported] = useState<string[]>([]);
  const [hideBullet, setHideBulletState] = useState(false);
  const narrow = useNarrow();
  const [quick, setQuick] = useState<{ busy: boolean; text: string; error?: boolean } | null>(null);
  useEffect(() => void getSetting<boolean>(HIDE_BULLET_KEY, false).then(setHideBulletState), []);
  const setHideBullet = (v: boolean) => {
    setHideBulletState(v);
    void setSetting(HIDE_BULLET_KEY, v);
  };

  useEffect(() => subscribeQueue(setQueue), []);
  usePageGuide("games", Boolean(games?.length && usernames.length));
  useEffect(() => {
    const load = async () => {
      setGames(await listGames());
      setUsernames(await getSetting<string[]>("usernames", []));
    };
    void load();
    return onDataChanged(() => void load());
  }, []);

  const speeds = useMemo(() => [...new Set((games ?? []).map((g) => g.speed_category).filter((v): v is string => Boolean(v)))], [games]);

  const { skipBullet, excludeBots } = useBulletPrefs();
  const scoped = useMemo(
    () => (scope === "mine" && usernames.length ? (games ?? []).filter((g) => getUserColor(g, usernames)) : (games ?? [])),
    [games, usernames, scope],
  );
  const othersCount = usernames.length ? (games ?? []).length - (games ?? []).filter((g) => getUserColor(g, usernames)).length : 0;

  const period = useMemo(() => pickedPeriod ?? settleByCount(PAGE_PERIODS.games, scoped.map((g) => extractGameTimestamp(g))), [pickedPeriod, scoped]);
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scoped.filter((g) => {
      if (filter === "analyzed" && status(g) !== "completed") return false;
      if (filter === "open" && status(g) === "completed") return false;
      if (speed !== "all" && g.speed_category !== speed) return false;
      if (hideBullet && isBulletGame(g)) return false;
      if (excludeBots && hasBotOpponent(g)) return false;
      if (period !== "All Time" && !inDateFilter(g, period)) return false;
      if (q && !`${g.white} ${g.black} ${g.opening ?? ""} ${g.event}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [scoped, filter, speed, search, period, hideBullet, excludeBots]);
  // Games the period hides, so a list that starts on the last 30 days never looks like lost games.
  const hiddenOlder = useMemo(() => (period === "All Time" ? 0 : scoped.filter((g) => !inDateFilter(g, period)).length), [scoped, period]);
  const bulletCount = useMemo(() => scoped.filter((g) => isBulletGame(g)).length, [scoped]);
  const botCount = useMemo(() => scoped.filter(hasBotOpponent).length, [scoped]);

  const summary = useMemo(() => summarize(filtered, usernames), [filtered, usernames]);

  const open = scoped.filter((g) => status(g) !== "completed" && !((skipBullet || hideBullet) && isBulletGame(g)) && !(excludeBots && hasBotOpponent(g))).map((g) => g.id);

  const runQuick = async () => {
    setQuick({ busy: true, text: t("Suche neue Partien auf chess.com …") });
    try {
      const res = await quickImportChesscom((label) => setQuick({ busy: true, text: label }), skipBullet);
      if (!res) {
        setQuick(null);
        setShowImport(true);
        return;
      }
      setQuick({ busy: false, text: quickImportMessage(res) });
    } catch (e) {
      setQuick({ busy: false, error: true, text: e instanceof Error ? e.message : String(e) });
    }
  };
  const busy = Boolean(queue?.current) || (queue?.queued.length ?? 0) > 0;
  const remaining = (queue?.queued.length ?? 0) + (queue?.current ? 1 : 0);

  return (
    <div>
      <PageHeader
        actions={
          <>
        {busy ? (
          <button class="btn" onClick={cancelAll}>
            <IconStop />  {t("Stoppen ({remaining})", { remaining })}</button>
        ) : (
          open.length > 0 && (
            <button class="btn" onClick={() => void enqueue(open)} title={t("Die neuesten Partien zuerst")}>
              <IconPlay />  {t("Alle analysieren ({length})", { length: open.length })}</button>
          )
        )}
        <button
          class="btn primary"
          onClick={() => void runQuick()}
          disabled={quick?.busy}
          title={t("Holt die neuesten Partien von chess.com und analysiert sie sofort")}
        >
          <IconSync /> {quick?.busy ? t("Hole Partien …") : t("Neueste holen")}
        </button>
        <button class="btn" onClick={() => setShowImport(true)}>
          <IconPlus />  {t("Importieren")}
        </button>
        {games && games.length > 0 && <GuideButton id="games" />}
          </>
        }
      />

      {quick && (
        <div class={`notice${quick.error ? " error" : ""}`} role="status">
          <span>{quick.text}</span>
          {!quick.busy && (
            <button class="btn small ghost" onClick={() => setQuick(null)} aria-label={t("Hinweis schließen")}>
              OK
            </button>
          )}
        </div>
      )}

      {justImported.length > 0 && !busy && (
        <div class="notice gl-fresh" role="status">
          <span class="orb-mini" aria-hidden="true" />
          <span>
            {tj("{x} Soll ich sie gleich analysieren? Danach siehst du zu jedem Zug, wie gut er war.", { x: <strong>
              {t("{length} {n} da.", { length: justImported.length, n: justImported.length === 1 ? t("neue Partie ist") : t("neue Partien sind") })}</strong> })}
          </span>
          <button
            class="btn primary small"
            onClick={() => {
              void enqueue(justImported);
              setJustImported([]);
            }}
          >
            <IconPlay />  {t("Jetzt analysieren")}
          </button>
        </div>
      )}

      {busy && queue && (
        <div class="card">
          <div class="row" style={{ justifyContent: "space-between", marginBottom: "8px" }}>
            <span>
              <strong>{t("Analyse läuft")}</strong>
              <span class="muted">
                {" "}
                {t("· {n}noch {remaining} {n2}", { n: queue.current ? t("{done}/{total} Züge · ", { done: queue.done, total: queue.total }) : "", remaining, n2: remaining === 1 ? t("Partie") : t("Partien") })}
              </span>
            </span>
            {queue.current && (
              <button class="btn small" onClick={() => navigate({ view: "analysis", gameId: queue.current! })}>
                
                {t("Ansehen")}
              </button>
            )}
          </div>
          <div class="progress">
            <div style={{ width: `${Math.round((queue.done / Math.max(1, queue.total)) * 100)}%` }} />
          </div>
          <LiveDepth queue={queue} />
          {queue.error && <p class="error small">{queue.error}</p>}
        </div>
      )}

      {games && games.length > 0 && usernames.length > 0 && summary.games > 0 && <GamesSummary s={summary} games={filtered} usernames={usernames} period={trFilter(period)} />}

      {games && games.length > 0 && (
        <div class="gl-filters">
          <div class="segmented">
            {(
              [
                ["all", t("Alle")],
                ["analyzed", t("Analysiert")],
                ["open", t("Offen")],
              ] as const
            ).map(([k, l]) => (
              <button key={k} class={filter === k ? "active" : ""} onClick={() => setFilter(k)}>
                {l}
              </button>
            ))}
          </div>
          {othersCount > 0 && (
            <select value={scope} onChange={(e) => setScope(e.currentTarget.value as "mine" | "all")} aria-label={t("Spieler")}>
              <option value="mine">{t("Meine Partien")}</option>
              <option value="all">{t("Auch andere Spieler ({othersCount})", { othersCount })}</option>
            </select>
          )}
          {speeds.length > 1 && (
            <select value={speed} onChange={(e) => setSpeed(e.currentTarget.value)} aria-label={t("Bedenkzeit")}>
              <option value="all">{t("Alle Bedenkzeiten")}</option>
              {speeds.map((sp) => (
                <option key={sp} value={sp}>
                  {SPEED_DE[sp] ?? sp}
                </option>
              ))}
            </select>
          )}
          {bulletCount > 0 && (
            <label class="check-chip" title={t("Bullet-Partien in der Liste und in der Zusammenfassung ausblenden")}>
              <input type="checkbox" checked={hideBullet} onChange={(e) => setHideBullet(e.currentTarget.checked)} />
              
              {t("Bullet ausblenden ({bulletCount})", { bulletCount })}</label>
          )}
          {botCount > 0 && (
            <label class="check-chip" title={t("Partien gegen Bots aus der Liste und aus allen Statistiken herausnehmen")}>
              <input type="checkbox" checked={excludeBots} onChange={(e) => void setSetting(EXCLUDE_BOTS_KEY, e.currentTarget.checked)} />
              {t("Bot-Partien ausblenden ({botCount})", { botCount })}</label>
          )}
          <PeriodSelect value={period} onChange={setPeriod} />
          <input
            ref={searchRef}
            type="search"
            placeholder={narrow ? t("Spieler oder Eröffnung suchen") : t("Spieler oder Eröffnung suchen  ( / )")}
            value={search}
            onInput={(e) => setSearch(e.currentTarget.value)}
            class="gl-search"
          />
        </div>
      )}

      {games === null ? (
        <div class="gl-list">
          {[0, 1, 2, 3].map((k) => (
            <div key={k} class="skeleton" style={{ height: "58px" }} />
          ))}
        </div>
      ) : games.length === 0 ? (
        <div class="empty">
          <CoachAvatar size={96} />
          <h3>{t("Zeig mir deine Partien!")}</h3>
          <p>{t("Importiere sie von chess.com oder Lichess oder füge eine PGN ein. Ich analysiere sie dann direkt auf diesem Gerät mit {ENGINE_NAME}.", { ENGINE_NAME })}</p>
          <button class="btn primary big" onClick={() => setShowImport(true)}>
            <IconPlus />  {t("Partien importieren")}
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div class="empty">
          <p>{t("Keine Partie passt zu diesen Filtern.")}</p>
          {hiddenOlder > 0 && (
            <button class="btn" onClick={() => setPeriod("All Time")}>
              {t("{hiddenOlder} ältere {n} zeigen", { hiddenOlder, n: hiddenOlder === 1 ? t("Partie") : t("Partien") })}</button>
          )}
        </div>
      ) : (
        <div class="gl-list">
          <GameRows games={filtered.slice(0, limit)} all={filtered} usernames={usernames} queue={queue} />
          {filtered.length > limit && (
            <button class="btn" onClick={() => setLimit((l) => l + 60)}>
              
              {t("Weitere {n} anzeigen", { n: Math.min(60, filtered.length - limit) })}</button>
          )}
          {filtered.length <= limit && hiddenOlder > 0 && (
            <p class="faint small" style={{ textAlign: "center" }}>
              {t("{trFilter}. {hiddenOlder} ältere {n} ausgeblendet.", { trFilter: trFilter(period), hiddenOlder, n: hiddenOlder === 1 ? t("Partie ist") : t("Partien sind") })}{" "}
              <button class="link-btn" onClick={() => setPeriod("All Time")}>
                
                {t("Alle zeigen")}
              </button>
            </p>
          )}
        </div>
      )}

      {showImport && (
        <ImportDialog
          onClose={() => {
            setShowImport(false);
            if (openImport) navigate({ view: "games" }, true);
          }}
          onImported={(ids) => {
            if (!ids.length) return;
            void autoAnalyze(ids).then((queued) => !queued && setJustImported((prev) => [...new Set([...ids, ...prev])]));
          }}
        />
      )}
    </div>
  );
}
