// Connections tab: server setup checks, one card per platform (connect, sync,
// disconnect), the steps to create each developer app, and what each API
// delivers at all.
import { useState } from "preact/hooks";

import { socialConnect, socialCronTest, socialDisconnect, type SocialStatus } from "../../../app/socialApi";
import { METRIC_SUPPORT } from "../../../domain/social/overview";
import { PLATFORM_NAMES, PLATFORMS, type Platform, type SocialData, type Support } from "../../../domain/social/types";
import { t } from "../../../i18n";
import { fmtAgo, fmtCompact, PlatformBadge, PLATFORM_COLORS } from "./parts";

const SUPPORT_TEXT: Record<Support, string> = { yes: "✓", partly: "~", no: "–" };

export function SupportTable() {
  return (
    <div class="soc-table-wrap">
      <table class="soc-support small">
        <thead>
          <tr>
            <th>{t("Kennzahl")}</th>
            {PLATFORMS.map((p) => (
              <th key={p}>
                <PlatformBadge platform={p} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {METRIC_SUPPORT.map((m) => (
            <tr key={m.key}>
              <td>{m.label}</td>
              {PLATFORMS.map((p) => (
                <td key={p} class={`sup-${m.support[p]}`}>
                  <b>{SUPPORT_TEXT[m.support[p]]}</b>
                  {m.note?.[p] && <span class="faint">{m.note[p]}</span>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p class="small faint">{t("✓ geliefert · ~ mit Einschränkungen · – bietet die Schnittstelle nicht an")}</p>
    </div>
  );
}

const ENV_NAMES: Record<Platform, [string, string]> = {
  youtube: ["YOUTUBE_CLIENT_ID", "YOUTUBE_CLIENT_SECRET"],
  instagram: ["INSTAGRAM_APP_ID", "INSTAGRAM_APP_SECRET"],
  tiktok: ["TIKTOK_CLIENT_KEY", "TIKTOK_CLIENT_SECRET"],
};

function steps(p: Platform, redirect: string): string[] {
  const [id, secret] = ENV_NAMES[p];
  if (p === "youtube")
    return [
      t("Auf console.cloud.google.com ein neues Projekt anlegen (z. B. „EndGameKing Social“)."),
      t("Unter „APIs und Dienste“ → „Bibliothek“ die „YouTube Data API v3“ und die „YouTube Analytics API“ aktivieren."),
      t("„OAuth-Zustimmungsbildschirm“: Typ Extern, App-Name und deine E-Mail eintragen, die Bereiche youtube.readonly und yt-analytics.readonly hinzufügen. Danach „App veröffentlichen“, sonst läuft der Zugang nach 7 Tagen ab. Eine Google-Prüfung ist für dein eigenes Konto nicht nötig (beim Verbinden „Erweitert“ → „Weiter“)."),
      t("„Anmeldedaten“ → „OAuth-Client-ID“ → Webanwendung. Als autorisierte Weiterleitungs-URI genau diese Adresse eintragen: {redirect}", { redirect }),
      t("Client-ID und Clientschlüssel in Vercel als {id} und {secret} speichern.", { id, secret }),
    ];
  if (p === "instagram")
    return [
      t("Dein Instagram-Konto in der App auf ein professionelles Konto umstellen (Creator oder Business) und mit einer Facebook-Seite verknüpfen."),
      t("Auf developers.facebook.com eine App erstellen und den Anwendungsfall „Messaging und Content auf Instagram verwalten“ wählen. Neue Apps nutzen dafür „Unified Login“ (Facebook Login for Business)."),
      t("Unter „Facebook Login for Business“ → „Konfigurationen“ eine Konfiguration mit den Berechtigungen instagram_basic und instagram_manage_insights anlegen und dort diese Weiterleitungs-URL eintragen: {redirect}", { redirect }),
      t("Unter „App-Rollen“ dein Facebook-Konto als Administrator oder Tester eintragen. Im Entwicklungsmodus reicht das für dein eigenes Konto, ohne App-Prüfung."),
      t("App-ID und App-Geheimcode (App-Einstellungen → Allgemeines) in Vercel als {id} und {secret} speichern, die Konfigurations-ID als INSTAGRAM_CONFIG_ID.", { id, secret }),
    ];
  return [
    t("Auf developers.tiktok.com ein Entwicklerkonto anlegen und eine App erstellen."),
    t("Das Produkt „Login Kit“ (Web) hinzufügen und die Bereiche user.info.basic, user.info.profile, user.info.stats und video.list freischalten."),
    t("Als Redirect URI genau diese Adresse eintragen: {redirect}", { redirect }),
    t("Eine Sandbox anlegen und dein TikTok-Konto als Target User hinzufügen. So funktioniert es für dein eigenes Konto ohne App-Prüfung."),
    t("Client Key und Client Secret (der Sandbox) in Vercel als {id} und {secret} speichern.", { id, secret }),
  ];
}

function Check({ ok, label, hint }: { ok: boolean | null; label: string; hint: string }) {
  return (
    <li class={ok === null ? "unknown" : ok ? "ok" : "todo"}>
      <b>{ok === null ? "?" : ok ? "✓" : "!"}</b>
      <span>
        <strong>{label}</strong>
        <span class="small muted">{hint}</span>
      </span>
    </li>
  );
}

export function Connections({
  data,
  status,
  missingTables,
  syncing,
  onSync,
  onChanged,
}: {
  data: SocialData;
  status: SocialStatus | null;
  missingTables: boolean;
  syncing: Platform[];
  onSync: (p: Platform) => void;
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState<Platform | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<Platform | null>(null);
  const [cronBusy, setCronBusy] = useState(false);
  const [cronResult, setCronResult] = useState<string | null>(null);
  const anyConnected = data.accounts.some((a) => a.connected);
  const redirect = `${location.origin}/api/social-callback`;

  const connect = async (p: Platform) => {
    setBusy(p);
    setError(null);
    const r = await socialConnect(p);
    setBusy(null);
    if (r.ok) location.assign(r.stats.url);
    else setError(r.detail ?? t("Der Anmelde-Link konnte nicht erstellt werden."));
  };
  const testCron = async () => {
    setCronBusy(true);
    setCronResult(null);
    const r = await socialCronTest();
    setCronBusy(false);
    if (!r.ok) return setCronResult(r.detail ?? t("Der Test hat nicht geklappt."));
    const lines = Object.entries(r.stats.results).map(([k, v]) => `${k === "error" ? t("Fehlermeldung") : PLATFORM_NAMES[k as Platform] ?? k}: ${v.startsWith("ok ") ? t("{n} Beiträge abgerufen", { n: v.slice(3) }) : v}`);
    setCronResult(lines.length ? lines.join(" · ") : t("Das Geheimwort passt. Es ist aber noch kein Kanal verbunden, deshalb gab es nichts abzurufen."));
    onChanged();
  };
  const drop = async (p: Platform, wipe: boolean) => {
    const question = wipe
      ? t("{platform} trennen und alle gespeicherten Zahlen löschen?", { platform: PLATFORM_NAMES[p] })
      : t("{platform} trennen? Die bisher gespeicherten Zahlen bleiben erhalten.", { platform: PLATFORM_NAMES[p] });
    if (!window.confirm(question)) return;
    setBusy(p);
    const r = await socialDisconnect(p, wipe);
    setBusy(null);
    if (!r.ok) setError(r.detail ?? t("Das Trennen hat nicht geklappt."));
    onChanged();
  };

  return (
    <div class="soc-grid">
      <section class="card soc-panel wide" data-in="">
        <header class="soc-panel-head">
          <div>
            <h3>{t("Einrichtung auf dem Server")}</h3>
            <p class="small muted">{t("Schlüssel und Tokens liegen nur auf dem Server. Der Browser sieht nie einen Zugang.")}</p>
          </div>
        </header>
        <ul class="soc-checks">
          <Check ok={status ? status.database : null} label={t("Datenbank-Anbindung")} hint={t("SUPABASE_SERVICE_ROLE_KEY in Vercel (für das Nutzungs-Dashboard schon nötig)")} />
          <Check ok={status ? !missingTables : null} label={t("Tabellen")} hint={t("Migration 20261202_social_media.sql in Supabase einspielen")} />
          <Check ok={status ? status.tokenKey : null} label={t("Token-Schlüssel")} hint={t("SOCIAL_TOKEN_KEY in Vercel: ein Zufallswert mit mindestens 32 Zeichen. Später nicht mehr ändern, sonst müssen alle Kanäle neu verbunden werden.")} />
          <Check
            ok={status ? status.cron && anyConnected : null}
            label={t("Täglicher Abruf")}
            hint={
              !status
                ? t("Wird geprüft …")
                : !status.cron
                  ? t("CRON_SECRET fehlt in Vercel (Zufallswert, mindestens 16 Zeichen, für Production). Danach neu deployen.")
                  : anyConnected
                    ? t("Bereit. Der Server holt jeden Morgen um 4:15 Uhr UTC neue Zahlen.")
                    : t("CRON_SECRET ist gesetzt. Es ist aber noch kein Kanal verbunden, daher gibt es nichts abzurufen.")
            }
          />
        </ul>
        <div class="row soc-connect-actions">
          <button class="btn ghost" disabled={cronBusy} onClick={() => void testCron()}>
            {cronBusy ? t("Lädt …") : t("Täglichen Abruf jetzt testen")}
          </button>
        </div>
        {cronResult && <p class="small muted">{cronResult}</p>}
        <p class="small muted">
          {t("Weiterleitungsadresse für alle drei Entwickler-Apps:")} <code class="soc-code">{redirect}</code>
        </p>
      </section>

      {error && <p class="soc-banner bad wide">{error}</p>}

      {PLATFORMS.map((p) => {
        const acc = data.accounts.find((a) => a.platform === p);
        const configured = status ? status.platforms[p] : (acc?.configured ?? false);
        const connected = Boolean(acc?.connected);
        const hasData = data.posts.some((x) => x.platform === p);
        return (
          <section key={p} data-in="" class="card soc-panel soc-connect" style={{ "--pc": PLATFORM_COLORS[p] }}>
            <header class="soc-panel-head">
              <div class="soc-connect-who">
                {acc?.avatarUrl ? <img src={acc.avatarUrl} alt="" width={40} height={40} referrerpolicy="no-referrer" /> : <i class="soc-connect-dot" />}
                <div>
                  <h3>{PLATFORM_NAMES[p]}</h3>
                  <p class="small muted">
                    {connected
                      ? `${acc?.handle ?? acc?.name ?? ""} · ${t("{n} Follower", { n: fmtCompact(acc?.followers) })}`
                      : configured
                        ? t("Bereit zum Verbinden")
                        : t("App-Schlüssel fehlen noch")}
                  </p>
                </div>
              </div>
              <span class={`soc-state ${connected ? "on" : configured ? "ready" : "off"}`}>{connected ? t("verbunden") : configured ? t("bereit") : t("nicht eingerichtet")}</span>
            </header>

            {connected && (
              <p class="small muted">
                {t("Zuletzt abgerufen: {when}", { when: fmtAgo(acc?.syncedAt ?? null) })}
                {acc?.syncError && <span class="soc-sync-error">{acc.syncError}</span>}
              </p>
            )}

            <div class="row soc-connect-actions">
              {connected ? (
                <>
                  <button class="btn primary" disabled={syncing.includes(p)} onClick={() => onSync(p)}>
                    {syncing.includes(p) ? t("Lädt …") : t("Jetzt abrufen")}
                  </button>
                  <button class="btn ghost" disabled={busy === p} onClick={() => void connect(p)}>
                    {t("Neu verbinden")}
                  </button>
                  <button class="btn ghost" disabled={busy === p} onClick={() => void drop(p, false)}>
                    {t("Trennen")}
                  </button>
                </>
              ) : (
                <button class="btn primary" disabled={!configured || busy === p || missingTables || (status !== null && !status.tokenKey)} onClick={() => void connect(p)}>
                  {busy === p ? t("Öffne …") : t("Mit {platform} verbinden", { platform: PLATFORM_NAMES[p] })}
                </button>
              )}
              {(connected || hasData) && (
                <button class="btn ghost danger" disabled={busy === p} onClick={() => void drop(p, true)}>
                  {t("Daten löschen")}
                </button>
              )}
            </div>

            <ul class="soc-delivers small">
              {METRIC_SUPPORT.filter((m) => m.support[p] !== "no").map((m) => (
                <li key={m.key} class={m.support[p]}>
                  {m.label}
                  {m.support[p] === "partly" && m.note?.[p] ? <span class="faint"> ({m.note[p]})</span> : null}
                </li>
              ))}
            </ul>
            {p === "tiktok" && <p class="small faint">{t("Wiedergabezeit, Zuschauerbindung und Wegwischen gibt TikTok nur in TikTok Studio und in der Business API für Business-Konten heraus, nicht in der normalen Schnittstelle.")}</p>}

            <button class="soc-steps-toggle small" onClick={() => setOpen(open === p ? null : p)} aria-expanded={open === p}>
              {open === p ? t("Anleitung ausblenden") : t("So richtest du die {platform}-App ein", { platform: PLATFORM_NAMES[p] })}
            </button>
            {open === p && (
              <ol class="soc-steps small">
                {steps(p, redirect).map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ol>
            )}
          </section>
        );
      })}

      <section class="card soc-panel wide" data-in="">
        <header class="soc-panel-head">
          <div>
            <h3>{t("Was die Schnittstellen liefern")}</h3>
            <p class="small muted">{t("Nicht jede Plattform gibt alle Zahlen heraus. Fehlende Werte sind keine Fehler.")}</p>
          </div>
        </header>
        <SupportTable />
      </section>
    </div>
  );
}
