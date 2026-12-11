// Social media dashboard: loads the stored numbers from the server, keeps the
// connections fresh and hands the analysed data to the four tabs.
import { useCallback, useEffect, useMemo, useState } from "preact/hooks";

import { socialData, socialStatus, socialSync, takeCallbackResult, type SocialStatus } from "../../../app/socialApi";
import { demoData } from "../../../domain/social/demo";
import { analyse } from "../../../domain/social/insights";
import { PLATFORM_NAMES, PLATFORMS, type Platform, type SocialData } from "../../../domain/social/types";
import { t } from "../../../i18n";
import type { AdminSection } from "../../router";
import { Compare } from "./Compare";
import { Connections } from "./Connections";
import { Export } from "./Export";
import { Feedback } from "./Feedback";
import { Insights } from "./Insights";
import { Overview } from "./Overview";
import { Posts } from "./Posts";
import { Reddit } from "./Reddit";
import { fmtAgo } from "./parts";

type Tab = Exclude<AdminSection, "usage">;

const TITLES: Record<Tab, string> = {
  social: t("Social Media"),
  compare: t("Vergleich und Verlauf"),
  posts: t("Beiträge"),
  findings: t("Erkenntnisse"),
  feedback: t("Feedback"),
  export: t("KI-Export"),
  connections: t("Verbindungen"),
  reddit: t("Reddit"),
};

const SUBS: Record<Tab, string> = {
  social: t("Alle Kanäle auf einen Blick: Wachstum, Reichweite und was gerade funktioniert."),
  compare: t("Plattformen nebeneinander und wie sich deine Beiträge über die Monate entwickeln."),
  posts: t("Jeder Beitrag mit allen Zahlen, die die Plattform liefert, und warum er gut oder schwach lief."),
  findings: t("Muster aus allen Beiträgen: Länge, Format, Uhrzeit, Einstieg und Hashtags. Nur mit genug Beiträgen und echtem Abstand."),
  feedback: t("Rückmeldung zu deinen eigenen Beiträgen: was lief, was bremste, was du als Nächstes tun solltest."),
  export: t("Alle Social-Daten als Markdown für eine KI oder als JSON."),
  connections: t("YouTube, Instagram und TikTok über die offiziellen Schnittstellen verbinden."),
  reddit: t("Neue Reddit-Beiträge zu deinen Themen finden und Antwort-Entwürfe für eine KI vorbereiten. Nichts wird automatisch gepostet."),
};

const EMPTY: SocialData = { accounts: [], posts: [], days: [], postDays: [] };

const REASONS: Record<string, string> = {
  state: t("Der Anmelde-Link war abgelaufen oder ungültig. Bitte noch einmal auf Verbinden tippen."),
  denied: t("Die Anmeldung wurde abgebrochen."),
  exchange: t("Die Plattform hat die Anmeldung nicht bestätigt. Stimmen App-Schlüssel und Weiterleitungsadresse?"),
  migration: t("Die Datenbank-Tabellen fehlen noch (Migration 20261202_social_media.sql)."),
};

export function SocialView({ tab, onTab }: { tab: Tab; onTab: (t: Tab) => void }) {
  const [data, setData] = useState<SocialData | null>(null);
  const [status, setStatus] = useState<SocialStatus | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [missingTables, setMissingTables] = useState(false);
  const [demo, setDemo] = useState(false);
  const [syncing, setSyncing] = useState<Platform[]>([]);
  const [notice, setNotice] = useState<{ tone: "good" | "bad"; text: string } | null>(null);

  const load = useCallback(async () => {
    const [s, d] = await Promise.all([socialStatus(), socialData()]);
    if (s.ok) setStatus(s.stats);
    if (d.ok) {
      setData(d.stats);
      setProblem(null);
      setMissingTables(false);
      return d.stats;
    }
    setData(EMPTY);
    setMissingTables(d.reason === "migration");
    setProblem(
      d.reason === "migration"
        ? t("Die Datenbank-Tabellen fehlen noch: Migration 20261202_social_media.sql einspielen.")
        : d.reason === "unconfigured"
          ? t("Der Admin-Zugang ist auf dem Server noch nicht eingerichtet.")
          : t("Die Daten konnten nicht geladen werden.") + (d.detail ? ` [${d.detail}]` : ""),
    );
    return null;
  }, []);

  const sync = useCallback(
    async (platforms: Platform[]) => {
      if (!platforms.length) return;
      setSyncing(platforms);
      const results = await Promise.all(platforms.map((p) => socialSync(p).then((r) => [p, r] as const)));
      setSyncing([]);
      const failed = results.filter(([, r]) => !r.ok);
      if (failed.length)
        setNotice({
          tone: "bad",
          text: failed.map(([p, r]) => `${PLATFORM_NAMES[p]}: ${!r.ok && r.detail ? r.detail : t("Abruf fehlgeschlagen")}`).join(" · "),
        });
      else setNotice({ tone: "good", text: t("Aktualisiert: {list}", { list: platforms.map((p) => PLATFORM_NAMES[p]).join(", ") }) });
      await load();
    },
    [load],
  );

  useEffect(() => {
    // Back from a platform's login page: say how it went and fetch the new account at once.
    const back = takeCallbackResult();
    void load().then(() => {
      if (!back) return;
      if (back.ok && back.platform) {
        setNotice({ tone: "good", text: t("{platform} ist verbunden. Die Daten werden geladen …", { platform: PLATFORM_NAMES[back.platform] }) });
        void sync([back.platform]);
      } else setNotice({ tone: "bad", text: REASONS[back.reason ?? ""] ?? t("Die Verbindung hat nicht geklappt.") });
    });
  }, [load, sync]);

  const real = data ?? EMPTY;
  const connected = real.accounts.filter((a) => a.connected).map((a) => a.platform);
  const hasPosts = real.posts.length > 0;
  const view = useMemo(() => (demo ? demoData() : real), [demo, real]);
  const insights = useMemo(() => analyse(view), [view]);
  const lastSync = Math.max(...real.accounts.map((a) => a.syncedAt ?? 0), 0) || null;

  return (
    <>
      <header class="adm-head">
        <div>
          <span class="adm-eyebrow">{t("Social Media")}</span>
          <h1>{TITLES[tab]}</h1>
          <p class="muted small">{SUBS[tab]}</p>
        </div>
        <div class="adm-head-actions">
          {connected.length > 0 && !demo && (
            <>
              <span class="small faint">{t("Stand: {when}", { when: fmtAgo(lastSync) })}</span>
              <button class="btn" disabled={syncing.length > 0} onClick={() => void sync(connected)}>
                {syncing.length ? t("Lädt …") : t("Jetzt aktualisieren")}
              </button>
            </>
          )}
          {(demo || !hasPosts) && (
            <button class={`btn ${demo ? "primary" : "ghost"}`} onClick={() => setDemo(!demo)}>
              {demo ? t("Beispieldaten ausblenden") : t("Vorschau mit Beispieldaten")}
            </button>
          )}
        </div>
      </header>

      <div class="soc-tabs" role="tablist">
        {(Object.keys(TITLES) as Tab[]).map((k) => (
          <button key={k} role="tab" aria-selected={k === tab} class={k === tab ? "active" : ""} onClick={() => onTab(k)}>
            {k === "social" ? t("Überblick") : TITLES[k]}
          </button>
        ))}
      </div>

      {demo && <p class="soc-banner info">{t("Vorschau mit erfundenen Beispieldaten. So sieht das Dashboard aus, sobald deine Kanäle verbunden sind.")}</p>}
      {notice && (
        <p class={`soc-banner ${notice.tone}`} role="status">
          {notice.text}
          <button class="soc-banner-x" onClick={() => setNotice(null)} aria-label={t("Schließen")}>
            ×
          </button>
        </p>
      )}
      {problem && tab !== "connections" && <p class="soc-banner bad">{problem}</p>}

      {tab === "reddit" ? (
        <Reddit />
      ) : data === null ? (
        <p class="muted">{t("Lädt …")}</p>
      ) : tab === "connections" ? (
        <Connections data={real} status={status} missingTables={missingTables} syncing={syncing} onSync={(p) => void sync([p])} onChanged={() => void load()} />
      ) : !demo && !hasPosts ? (
        <section class="card soc-empty">
          <h3>{connected.length ? t("Noch keine Beiträge geladen") : t("Noch kein Kanal verbunden")}</h3>
          <p class="muted">
            {connected.length
              ? t("Tippe auf „Jetzt aktualisieren“, um die Beiträge abzurufen.")
              : t("Verbinde YouTube, Instagram oder TikTok. Bis dahin zeigt die Vorschau mit Beispieldaten, was das Dashboard kann.")}
          </p>
          <div class="row">
            {!connected.length && (
              <button class="btn primary" onClick={() => onTab("connections")}>
                {t("Kanäle verbinden")}
              </button>
            )}
            <button class="btn" onClick={() => setDemo(true)}>
              {t("Vorschau mit Beispieldaten")}
            </button>
          </div>
        </section>
      ) : tab === "social" ? (
        <Overview data={view} insights={insights} onTab={onTab} />
      ) : tab === "compare" ? (
        <Compare data={view} insights={insights} />
      ) : tab === "posts" ? (
        <Posts data={view} insights={insights} />
      ) : tab === "feedback" ? (
        <Feedback data={view} insights={insights} />
      ) : tab === "export" ? (
        <Export data={view} insights={insights} />
      ) : (
        <Insights data={view} insights={insights} />
      )}
      <p class="small faint soc-foot">{t("Plattformen: {list}. Zahlen kommen ausschließlich aus den offiziellen Schnittstellen und werden täglich und auf Knopfdruck abgerufen.", { list: PLATFORMS.map((p) => PLATFORM_NAMES[p]).join(", ") })}</p>
    </>
  );
}
