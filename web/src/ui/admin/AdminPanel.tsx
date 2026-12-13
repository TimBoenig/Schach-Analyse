// Admin dashboard (Settings): aggregated usage numbers from the server. Only
// counts arrive here, never names, e-mail addresses or game contents.
import { useCallback, useEffect, useState } from "preact/hooks";

import { adminActivity, adminFunnel, adminReliability, adminStats, clearAdmin, hasAdminToken, type AdminActivity, type AdminFunnel, type AdminReliability, type AdminStats, type StatsResult } from "../../app/adminApi";
import { BarList } from "../charts";
import { locale, t } from "../../i18n";
import { AdminLogin } from "./AdminLogin";
import { AREAS } from "../Layout";

/** Supabase free plan: 500 MB database. */
const FREE_DB_BYTES = 500 * 1024 * 1024;

const num = (v: number, digits = 0) => new Intl.NumberFormat(locale(), { maximumFractionDigits: digits }).format(v);
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);
/** Day labels like "23.11.", shown only every few days so they never collide. */
const dayLabel = (day: string) => `${day.slice(8, 10)}.${day.slice(5, 7)}.`;

function Tile({ label, value, sub, tone }: { label: string; value: string | number; sub?: string; tone?: string }) {
  return (
    <div class={`admin-tile${tone ? ` ${tone}` : ""}`}>
      <span class="admin-tile-label">{label}</span>
      <span class="admin-tile-value tnum">{value}</span>
      {sub && <span class="admin-tile-sub faint">{sub}</span>}
    </div>
  );
}

function Card({ title, sub, children, wide }: { title: string; sub?: string; children: preact.ComponentChildren; wide?: boolean }) {
  return (
    <section class={`admin-block${wide ? " admin-wide" : ""}`}>
      <h4>{title}</h4>
      {sub && <p class="small faint admin-sub">{sub}</p>}
      {children}
    </section>
  );
}

/** Vertical bars with a label under each bar. Used for weeks and hours of the day. */
function Bars({ items, label, ariaLabel, tick }: { items: { key: string; n: number }[]; label: (key: string) => string; ariaLabel: string; tick?: (key: string, i: number) => boolean }) {
  const peak = Math.max(1, ...items.map((i) => i.n));
  return (
    <div class="admin-bars-wrap" role="img" aria-label={ariaLabel}>
      <div class="admin-bars">
        {items.map((it) => (
          <span key={it.key} class="admin-bar-col" title={`${label(it.key)}: ${num(it.n)}`}>
            <i style={{ height: `${it.n > 0 ? Math.max(4, (it.n / peak) * 100) : 0}%` }} />
          </span>
        ))}
      </div>
      <div class="admin-bars-labels small faint">
        {items.map((it, i) => (
          <span key={it.key}>{tick && !tick(it.key, i) ? "" : label(it.key)}</span>
        ))}
      </div>
    </div>
  );
}

/**
 * Stepped funnel: each step is a bar as wide as its share of the first step.
 * The note compares with the step before, or with the first step when the
 * steps are not nested (an account can be made without an analysis).
 */
function Funnel({ steps, base = "prev" }: { steps: { label: string; n: number }[]; base?: "prev" | "first" }) {
  const top = Math.max(1, steps[0]?.n ?? 1);
  return (
    <ol class="admin-funnel">
      {steps.map((s, i) => {
        const prev = i === 0 ? s.n : base === "first" ? steps[0].n : steps[i - 1].n;
        return (
          <li key={s.label}>
            <div class="admin-funnel-row">
              <span class="admin-funnel-label small">{s.label}</span>
              <div class="admin-funnel-track">
                <div class="admin-funnel-bar" style={{ width: `${Math.max(12, (s.n / top) * 100)}%` }}>
                  <strong class="tnum">{num(s.n)}</strong>
                </div>
              </div>
            </div>
            {i > 0 && (
              <span class="small faint admin-funnel-note">
                {base === "first" ? t("{p} % der ersten Stufe", { p: pct(s.n, prev) }) : t("{p} % der vorherigen Stufe", { p: pct(s.n, prev) })}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

function Meter({ label, value }: { label: string; value: number }) {
  return (
    <div class="admin-meter">
      <div class="admin-meter-head small">
        <span>{label}</span>
        <strong class="tnum">{value} %</strong>
      </div>
      <div class="admin-meter-track">
        <div class="admin-meter-fill" style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
      </div>
    </div>
  );
}

/** What the numbers suggest: only claims the numbers themselves support. */
export function adminHints(s: AdminStats): string[] {
  const hints: string[] = [];
  const unconfirmed = s.users.total - s.users.confirmed;
  if (unconfirmed > 0) hints.push(t("Nicht bestätigte Konten: {n}. Zustellung der Bestätigungsmail prüfen.", { n: unconfirmed }));
  const idle = s.funnel.signedUp - s.funnel.synced;
  if (idle > 0) hints.push(t("Konten ohne Partie: {n} von {total}. Die Hürde liegt nach der Anmeldung (Import-Schritt).", { n: idle, total: s.funnel.signedUp }));
  const unanalysed = s.funnel.synced - s.funnel.analysed;
  if (unanalysed > 0) hints.push(t("Konten mit Partien, aber ohne Analyse: {n}. Der Hinweis auf die Analyse ist zu unauffällig.", { n: unanalysed }));
  if (s.activity.oldUsers >= 3 && pct(s.activity.oldUsersActive7d, s.activity.oldUsers) < 40)
    hints.push(t("Nur {p} % der Konten, die älter als eine Woche sind, waren in den letzten 7 Tagen aktiv: Bindung ausbauen (Training, Erinnerung).", { p: pct(s.activity.oldUsersActive7d, s.activity.oldUsers) }));
  if (s.retention && s.retention.cohort >= 3 && pct(s.retention.back7d, s.retention.cohort) < 30)
    hints.push(t("Von {n} älteren Konten kamen nur {m} nach mindestens 7 Tagen zurück.", { n: s.retention.cohort, m: s.retention.back7d }));
  const used = pct(s.storage.tableBytes, FREE_DB_BYTES);
  if (used >= 60) hints.push(t("Die Sync-Tabelle belegt {p} % der 500 MB im kostenlosen Supabase-Tarif.", { p: used }));
  return hints;
}

function problemText(r: Exclude<StatsResult<unknown>, { ok: true }>, migration: string): string {
  return r.reason === "unconfigured"
    ? t("Die Datenbank-Anbindung ist auf dem Server noch nicht eingerichtet (SUPABASE_SERVICE_ROLE_KEY).")
    : r.reason === "migration"
      ? t("Die Datenbank-Funktion fehlt noch: Migration {file} einspielen.", { file: migration })
      : t("Die Zahlen konnten nicht geladen werden.") + (r.detail ? ` [${r.detail}]` : "");
}

const PERIODS = [7, 30, 90, 365] as const;
const periodLabel = (d: number) => (d === 365 ? t("1 Jahr") : t("{n} Tage", { n: d }));

/** Change against the previous period of the same length, e.g. "+25 % ggü. davor"; empty without a base. */
export function change(now: number, before: number | undefined): string {
  if (!before) return "";
  const d = Math.round(((now - before) / before) * 100);
  return t("{d} % ggü. davor", { d: d > 0 ? `+${d}` : String(d) });
}

const areaName = (id: string) => AREAS.find((a) => a.id === id)?.label ?? id;

/** What the visitor numbers suggest, only where enough visitors make a share meaningful. */
export function visitorHints(f: AdminFunnel): string[] {
  const hints: string[] = [];
  const l = f.landing;
  if (l.visitors < 20) return hints;
  if (pct(l.import, l.visitors) < 25) hints.push(t("Nur {p} % der neuen Besucher starten einen Import: Die Startseite überzeugt noch nicht zum ersten Schritt.", { p: pct(l.import, l.visitors) }));
  else if (l.import >= 10 && pct(l.analysed, l.import) < 50)
    hints.push(t("Von {n} gestarteten Importen endet nur {p} % mit einer fertigen Analyse am selben Tag: Wartezeit oder Fehler beim Import prüfen.", { n: l.import, p: pct(l.analysed, l.import) }));
  const best = f.sources.filter((s) => s.landing >= 10).sort((a, b) => b.converted / b.landing - a.converted / a.landing)[0];
  if (best && f.sources.filter((s) => s.landing >= 10).length > 1)
    hints.push(t("Beste Quelle: {src} mit {p} % Conversion.", { src: best.source, p: pct(best.converted, best.landing) }));
  const phone = f.devices.find((d) => d.device === "phone");
  const desk = f.devices.find((d) => d.device === "desktop");
  if (phone?.landing && desk?.landing && phone.landing >= 10 && desk.landing >= 10) {
    const p = pct(phone.converted ?? 0, phone.landing);
    const q = pct(desk.converted ?? 0, desk.landing);
    if (q - p >= 10) hints.push(t("Auf dem Handy werden {p} % der neuen Besucher zu Nutzern, am PC {q} %: Die Startseite auf dem Handy ist der Hebel.", { p, q }));
  }
  const bounced = f.devices.reduce((n, d) => n + (d.bounced ?? 0), 0);
  const tracked = f.devices.reduce((n, d) => n + (d.tracked ?? 0), 0);
  if (tracked >= 20 && pct(bounced, tracked) >= 50)
    hints.push(t("{p} % der neuen Besucher verlassen die Seite, ohne die App zu öffnen oder einen Import zu starten.", { p: pct(bounced, tracked) }));
  return hints;
}

/** Visitors without an account, the front door and how many of them become users. */
function Visitors() {
  const [days, setDays] = useState<number>(30);
  const [data, setData] = useState<AdminFunnel | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setProblem(null);
    void adminFunnel(days).then((r) => {
      if (!alive) return;
      if (r.ok) return setData(r.stats);
      setData(null);
      setProblem(problemText(r, "20261130_site_visits.sql"));
    });
    return () => {
      alive = false;
    };
  }, [days]);

  const f = data;
  const l = f?.landing;
  const hints = f ? visitorHints(f) : [];
  return (
    <section class="admin-block admin-visitors">
      <div class="admin-visitors-head">
        <div>
          <h4>{t("Besucher und Conversion")}</h4>
          <p class="small faint admin-sub">{t("Anonym gezählt, auch ohne Konto. Ein Besucher heißt: ein Gerät an einem Tag.")}</p>
        </div>
        <div class="segmented" role="radiogroup" aria-label={t("Zeitraum")}>
          {PERIODS.map((d) => (
            <button key={d} role="radio" aria-checked={days === d} class={days === d ? "active" : ""} onClick={() => setDays(d)}>
              {periodLabel(d)}
            </button>
          ))}
        </div>
      </div>
      {problem && <p class="small error">{problem}</p>}
      {f && l && (
        <>
          <div class="admin-tiles">
            <Tile label={t("Besucher")} value={num(f.all.visitors)} sub={change(f.all.visitors, f.prev?.visitors) || t("inkl. wiederkehrender Geräte")} />
            <Tile label={t("Neue Besucher")} value={num(l.visitors)} sub={change(l.visitors, f.prev?.landing) || t("haben die Startseite gesehen")} />
            <Tile label={t("Wiederkehrend")} value={num(f.all.visitors - f.all.landing)} sub={t("Besuche ohne Startseite: Gerät kennt die App schon")} />
            <Tile
              label={t("Conversion")}
              value={`${pct(l.converted, l.visitors)} %`}
              sub={[t("{n} analysieren oder legen ein Konto an", { n: num(l.converted) }), f.prev?.landing ? t("davor {p} %", { p: pct(f.prev.converted, f.prev.landing) }) : ""].filter(Boolean).join(" · ")}
              tone="admin-tile-accent"
            />
            <Tile label={t("Neue Konten")} value={num(f.accounts)} sub={t("{p} % der neuen Besucher am selben Tag", { p: pct(l.signup, l.visitors) })} />
          </div>
          <div class="admin-grid">
            <Card title={t("Von der Startseite zur Nutzung")} sub={t("Neue Besucher und was sie am selben Tag tun")}>
              <Funnel
                base="first"
                steps={[
                  { label: t("Startseite gesehen"), n: l.visitors },
                  { label: t("Import gestartet"), n: l.import },
                  ...(l.imported !== undefined ? [{ label: t("Import mit Partien"), n: l.imported }] : []),
                  { label: t("Mind. 1 Partie analysiert"), n: l.analysed },
                  { label: t("Konto erstellt"), n: l.signup },
                ]}
              />
            </Card>
            <Card title={t("Herkunft")} sub={t("Neue Besucher und Conversion je Quelle")}>
              {f.sources.length ? (
                <table class="admin-table small">
                  <thead>
                    <tr>
                      <th>{t("Quelle")}</th>
                      <th class="tnum">{t("Besucher")}</th>
                      <th class="tnum">{t("Neu")}</th>
                      <th class="tnum">{t("Conversion")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {f.sources.map((s) => (
                      <tr key={s.source}>
                        <td>{s.source === "direkt" ? t("direkt") : s.source}</td>
                        <td class="tnum">{num(s.visitors)}</td>
                        <td class="tnum">{num(s.landing)}</td>
                        <td class="tnum">{s.landing ? `${pct(s.converted, s.landing)} %` : "–"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p class="small faint">{t("Noch keine Besuche in diesem Zeitraum.")}</p>
              )}
            </Card>
            {f.depth ? (
              <Usage f={f} />
            ) : (
              <p class="small faint admin-wide">{t("Genutzte Bereiche, Besuchstiefe und Geräte-Conversion erscheinen, sobald die Migration {file} eingespielt ist.", { file: "20261211_site_areas.sql" })}</p>
            )}
            <Reliability days={days} />
            <Card wide title={t("Besucher pro Tag")} sub={t("Alle Besucher je Tag")}>
              <Bars
                items={f.byDay.map((d) => ({ key: d.day, n: d.visitors }))}
                label={dayLabel}
                ariaLabel={t("Besucher pro Tag")}
                tick={(_k, i) => i % Math.max(1, Math.ceil(f.byDay.length / 6)) === 0}
              />
              <p class="small faint admin-sub" style={{ marginTop: "8px" }}>
                {t("Alle Schritte: {visit} Besucher, {landing} Startseite, {imp} Import, {an} Analyse, {su} Konto (wiederkehrende Geräte eingeschlossen).", {
                  visit: num(f.all.visitors),
                  landing: num(f.all.landing),
                  imp: num(f.all.import),
                  an: num(f.all.analysed),
                  su: num(f.all.signup),
                })}
                {f.devices.length > 0 && ` ${t("Geräte:")} ${f.devices.map((d) => `${deviceName(d.device)} ${pct(d.visitors, f.all.visitors)} %`).join(" · ")}`}
              </p>
            </Card>
          </div>
          {hints.length > 0 && (
            <ul class="admin-hints small" style={{ marginTop: "12px" }}>
              {hints.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

/** How in-browser analyses end per device: finished, crash caught by a fresh engine, given up, tab closed mid-run. */
function Reliability({ days }: { days: number }) {
  const [r, setR] = useState<AdminReliability | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    setProblem(null);
    void adminReliability(days).then((res) => {
      if (!alive) return;
      if (res.ok) return setR(res.stats);
      setR(null);
      setProblem(problemText(res, "20261213_analysis_reliability.sql"));
    });
    return () => {
      alive = false;
    };
  }, [days]);
  const rows = r?.devices ?? [];
  return (
    <Card
      wide
      title={t("Zuverlässigkeit der Analyse")}
      sub={t("Besucher, die eine Analyse gestartet haben, und wie sie endete (ein Gerät an einem Tag).") + (r?.since ? ` ${t("Gezählt seit {d}.", { d: dayLabel(r.since) })}` : "")}
    >
      {problem && <p class="small error">{problem}</p>}
      {r && !rows.length && <p class="small faint">{t("Noch keine gestarteten Analysen in diesem Zeitraum.")}</p>}
      {rows.length > 0 && (
        <table class="admin-table small">
          <thead>
            <tr>
              <th>{t("Gerät")}</th>
              <th class="tnum">{t("Gestartet")}</th>
              <th class="tnum">{t("Ohne Fehler")}</th>
              <th class="tnum">{t("Fertig")}</th>
              <th class="tnum">{t("Absturz abgefangen")}</th>
              <th class="tnum">{t("Abgebrochen mit Fehler")}</th>
              <th class="tnum">{t("Tab zu, nichts fertig")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((d) => (
              <tr key={d.device}>
                <td>{deviceName(d.device)}</td>
                <td class="tnum">{num(d.started)}</td>
                <td class="tnum">
                  <strong>{pct(d.started - d.failed, d.started)} %</strong>
                </td>
                <td class="tnum">{pct(d.done, d.started)} %</td>
                <td class="tnum">{pct(d.crashed, d.started)} %</td>
                <td class="tnum">{pct(d.failed, d.started)} %</td>
                <td class="tnum">{pct(d.left, d.started)} %</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}

/** Which areas visitors open, how deep they go and how each device converts (from migration 20261211). */
function Usage({ f }: { f: AdminFunnel }) {
  const dp = f.depth!;
  const opened = dp.one + dp.two + dp.more;
  const late = f.areasSince && f.areasSince > f.from;
  const since = late ? t("Bereiche werden erst seit {d} gezählt; Tage davor stehen unter „nur erster Bildschirm“.", { d: dayLabel(f.areasSince!) }) : undefined;
  return (
    <>
      <Card title={t("Genutzte Bereiche")} sub={t("Anteil der Besucher, die die App geöffnet haben (ein Bereich zählt einmal pro Tag)")}>
        {f.areas?.length ? (
          <BarList
            max={Math.max(1, opened)}
            rows={f.areas.map((a) => ({ label: areaName(a.area), value: a.visitors, valueText: `${num(a.visitors)} · ${pct(a.visitors, opened)} %${a.landing ? ` · ${t("{n} neu", { n: num(a.landing) })}` : ""}` }))}
          />
        ) : (
          <p class="small faint">{f.areasSince === null ? t("Noch keine Bereiche gezählt.") : t("Keine Bereiche in diesem Zeitraum.")}</p>
        )}
      </Card>
      <Card title={t("Wie tief Besucher gehen")} sub={since ?? t("Geöffnete Bereiche pro Besucher und Tag")}>
        <BarList
          max={Math.max(1, f.all.visitors)}
          rows={[
            { label: t("nur erster Bildschirm"), n: dp.zero },
            { label: t("1 Bereich"), n: dp.one },
            { label: t("2 Bereiche"), n: dp.two },
            { label: t("3 und mehr"), n: dp.more },
          ].map((r) => ({ label: r.label, value: r.n, valueText: `${num(r.n)} · ${pct(r.n, f.all.visitors)} %` }))}
        />
      </Card>
      <Card wide title={t("Geräte")} sub={t("Absprung: neue Besucher, die weder die App öffnen noch einen Import starten")}>
        <table class="admin-table small">
          <thead>
            <tr>
              <th>{t("Gerät")}</th>
              <th class="tnum">{t("Besucher")}</th>
              <th class="tnum">{t("Neu")}</th>
              <th class="tnum">{t("Conversion")}</th>
              <th class="tnum">{t("Absprung")}</th>
            </tr>
          </thead>
          <tbody>
            {f.devices.map((d) => (
              <tr key={d.device}>
                <td>{deviceName(d.device)}</td>
                <td class="tnum">{num(d.visitors)}</td>
                <td class="tnum">{num(d.landing ?? 0)}</td>
                <td class="tnum">{d.landing ? `${pct(d.converted ?? 0, d.landing)} %` : "–"}</td>
                <td class="tnum">{d.tracked ? `${pct(d.bounced ?? 0, d.tracked)} %` : "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </>
  );
}

/** What the account activity suggests, only with enough accounts behind it. */
export function activityHints(a: AdminActivity): string[] {
  const hints: string[] = [];
  if (a.mau >= 5 && pct(a.activeDays.d1, a.mau) >= 50)
    hints.push(t("{p} % der aktiven Konten waren in 28 Tagen nur an einem Tag da: Ein Grund zum Wiederkommen fehlt (Tagesaufgabe, Erinnerung).", { p: pct(a.activeDays.d1, a.mau) }));
  const done = a.cohorts.filter((c) => c.size > 0 && c.back[0] !== null);
  const size = done.reduce((n, c) => n + c.size, 0);
  const back = done.reduce((n, c) => n + (c.back[0] ?? 0), 0);
  if (size >= 5) hints.push(t("In der Woche nach der Anmeldung kommen {p} % der neuen Konten wieder.", { p: pct(back, size) }));
  if (a.accounts >= 5 && pct(a.lastSeen.gone, a.accounts) >= 40)
    hints.push(t("{n} Konten waren seit über 30 Tagen nicht mehr da.", { n: a.lastSeen.gone }));
  return hints;
}

/** How regularly accounts come back: active days, last seen, return per sign-up week. */
function Regularity() {
  const [a, setA] = useState<AdminActivity | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void adminActivity().then((r) => {
      if (!alive) return;
      if (r.ok) return setA(r.stats);
      setProblem(problemText(r, "20261212_account_activity.sql"));
    });
    return () => {
      alive = false;
    };
  }, []);
  const perAccount = a && a.mau ? (a.avgDaily28 * 28) / a.mau : 0;
  const cohorts = a?.cohorts.filter((c) => c.size > 0) ?? [];
  const hints = a ? activityHints(a) : [];
  return (
    <section class="admin-block admin-visitors">
      <h4>{t("Wie regelmäßig Konten aktiv sind")}</h4>
      <p class="small faint admin-sub">
        {t("Ein aktiver Tag: die App lief an dem Tag mit Konto.")}
        {a?.since && ` ${t("Gezählt seit {d}; Tage davor nur aus Sync-Spuren.", { d: dayLabel(a.since) })}`}
      </p>
      {problem && <p class="small error">{problem}</p>}
      {a && (
        <>
          <div class="admin-tiles">
            <Tile label={t("Heute aktiv")} value={num(a.dau)} sub={t("von {n} Konten", { n: num(a.accounts) })} />
            <Tile label={t("7 Tage aktiv")} value={num(a.wau)} sub={`${pct(a.wau, a.accounts)} %`} />
            <Tile label={t("28 Tage aktiv")} value={num(a.mau)} sub={`${pct(a.mau, a.accounts)} %`} />
            <Tile label={t("Aktive Tage je Konto")} value={num(perAccount, 1)} sub={t("Schnitt in 28 Tagen, aktive Konten")} tone="admin-tile-accent" />
          </div>
          <div class="admin-grid">
            <Card title={t("Aktive Tage in 28 Tagen")} sub={t("Konten, die in dieser Zeit da waren")}>
              <BarList
                max={Math.max(1, a.mau)}
                rows={[
                  { label: t("1 Tag"), n: a.activeDays.d1 },
                  { label: t("2–3 Tage"), n: a.activeDays.d2_3 },
                  { label: t("4–7 Tage"), n: a.activeDays.d4_7 },
                  { label: t("8–14 Tage"), n: a.activeDays.d8_14 },
                  { label: t("15 und mehr"), n: a.activeDays.d15 },
                ].map((r) => ({ label: r.label, value: r.n, valueText: `${num(r.n)} · ${pct(r.n, a.mau)} %` }))}
              />
            </Card>
            <Card title={t("Zuletzt aktiv")} sub={t("Alle Konten")}>
              <BarList
                max={Math.max(1, a.accounts)}
                rows={[
                  { label: t("heute"), n: a.lastSeen.today },
                  { label: t("vor 1–7 Tagen"), n: a.lastSeen.week },
                  { label: t("vor 8–30 Tagen"), n: a.lastSeen.month },
                  { label: t("vor über 30 Tagen"), n: a.lastSeen.gone },
                  ...(a.lastSeen.never ? [{ label: t("nie"), n: a.lastSeen.never }] : []),
                ].map((r) => ({ label: r.label, value: r.n, valueText: `${num(r.n)} · ${pct(r.n, a.accounts)} %` }))}
              />
            </Card>
            <Card wide title={t("Rückkehr nach Anmeldewoche")} sub={t("Anteil der neuen Konten, die in Woche 1 bis 4 nach der Anmeldung wieder aktiv waren")}>
              {cohorts.length ? (
                <table class="admin-table small">
                  <thead>
                    <tr>
                      <th>{t("Anmeldewoche")}</th>
                      <th class="tnum">{t("Konten")}</th>
                      {[1, 2, 3, 4].map((k) => (
                        <th key={k} class="tnum">
                          {t("Woche {k}", { k })}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {cohorts.map((c) => (
                      <tr key={c.week}>
                        <td>{t("ab {d}", { d: dayLabel(c.week) })}</td>
                        <td class="tnum">{num(c.size)}</td>
                        {c.back.map((b, i) => (
                          <td key={i} class="tnum" style={b === null ? undefined : { background: `color-mix(in srgb, var(--accent) ${Math.round(6 + 50 * (b / c.size))}%, transparent)` }}>
                            {b === null ? "" : `${pct(b, c.size)} %`}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p class="small faint">{t("Keine neuen Konten in den letzten 8 Wochen.")}</p>
              )}
            </Card>
            <Card wide title={t("Aktive Konten pro Tag")} sub={t("Letzte 60 Tage")}>
              <Bars items={a.byDay.map((d) => ({ key: d.day, n: d.n }))} label={dayLabel} ariaLabel={t("Aktive Konten pro Tag")} tick={(_k, i) => i % 10 === 0} />
            </Card>
          </div>
          {hints.length > 0 && (
            <ul class="admin-hints small" style={{ marginTop: "12px" }}>
              {hints.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

function deviceName(d: string): string {
  return d === "phone" ? t("Handy") : d === "tablet" ? t("Tablet") : d === "desktop" ? t("PC") : t("unbekannt");
}

export function AdminPanel() {
  const [signedIn, setSignedIn] = useState(hasAdminToken);
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // "Aktualisieren" reloads the visitor numbers too.
  const [round, setRound] = useState(0);

  const load = useCallback(async () => {
    setBusy(true);
    setProblem(null);
    setRound((n) => n + 1);
    const r = await adminStats();
    setBusy(false);
    if (r.ok) return setStats(r.stats);
    if (r.reason === "unauthorized") return setSignedIn(false);
    setProblem(problemText(r, "20261123_admin_stats.sql"));
  }, []);

  useEffect(() => {
    if (signedIn) void load();
  }, [signedIn, load]);

  if (!signedIn) return <AdminLogin onDone={() => setSignedIn(true)} />;

  const s = stats;
  const hints = s ? adminHints(s) : [];
  const weeks = s?.users.signupsByWeek;
  const hours = s?.activity.byHour;
  return (
    <div class="admin-panel">
      <div class="row admin-bar">
        <button class="btn" disabled={busy} onClick={() => void load()}>
          {busy ? t("Lädt …") : t("Aktualisieren")}
        </button>
        <button
          class="btn ghost"
          onClick={() => {
            clearAdmin();
            setStats(null);
            setSignedIn(false);
          }}
        >
          {t("Abmelden")}
        </button>
        {s && <span class="small faint">{t("Stand: {time}", { time: new Date(s.generatedAt).toLocaleString(locale()) })}</span>}
      </div>
      {problem && <p class="small error">{problem}</p>}
      {round > 0 && <Visitors key={round} />}
      {round > 0 && <Regularity key={round} />}
      {s && (
        <>
          <div class="admin-tiles">
            <Tile label={t("Registriert")} value={num(s.users.total)} sub={t("+{a} in 7 Tagen · +{b} in 30 Tagen", { a: num(s.users.signups7d), b: num(s.users.signups30d) })} />
            <Tile label={t("Aktiv heute")} value={num(s.activity.active1d)} sub={t("{n} in 7 Tagen · {m} in 30 Tagen", { n: num(s.activity.active7d), m: num(s.activity.active30d) })} />
            <Tile label={t("Partien synchronisiert")} value={num(s.games.total)} sub={t("{p} % analysiert", { p: pct(s.games.analysed, s.games.total) })} />
            <Tile label={t("Partien pro Konto")} value={num(s.games.perUserMedian)} sub={t("Median · Durchschnitt {avg}", { avg: num(s.games.perUserAvg) })} />
            <Tile label={t("Speicher")} value={`${num(s.storage.tableBytes / 1048576, 1)} MB`} sub={t("{n} Datensätze · {p} % des Gratis-Tarifs", { n: num(s.storage.records), p: pct(s.storage.tableBytes, FREE_DB_BYTES) })} />
          </div>

          <div class="admin-grid">
            <Card wide title={t("Aktive Konten pro Tag")} sub={t("Letzte 60 Tage · Konten mit Sync-Aktivität")}>
              <Bars
                items={s.activity.activeByDay.map((d) => ({ key: d.day, n: d.n }))}
                label={dayLabel}
                ariaLabel={t("Aktive Konten pro Tag")}
                tick={(_k, i) => i % 10 === 0}
              />
            </Card>

            <Card title={t("Neue Registrierungen pro Woche")} sub={t("Letzte 12 Wochen")}>
              {weeks ? (
                <Bars
                  items={weeks.map((w) => ({ key: w.week, n: w.n }))}
                  label={(k) => `${k.slice(8, 10)}.${k.slice(5, 7)}.`}
                  ariaLabel={t("Neue Registrierungen pro Woche")}
                  tick={(_k, i) => i % 3 === 0}
                />
              ) : (
                <p class="small faint">{t("Ab der Datenbank-Migration v2 verfügbar.")}</p>
              )}
            </Card>

            <Card title={t("Wann gesynct wird")} sub={t("Letzte 30 Tage, Berliner Zeit")}>
              {hours ? (
                <Bars
                  items={hours.map((h) => ({ key: String(h.h), n: h.n }))}
                  label={(k) => k}
                  ariaLabel={t("Sync-Aktivität nach Uhrzeit")}
                  tick={(_k, i) => i % 3 === 0}
                />
              ) : (
                <p class="small faint">{t("Ab der Datenbank-Migration v2 verfügbar.")}</p>
              )}
            </Card>

            <Card title={t("Vom Konto zur Analyse")} sub={t("Wie viele Konten jede Stufe erreichen")}>
              <Funnel
                steps={[
                  { label: t("Registriert"), n: s.funnel.signedUp },
                  { label: t("Mit Partien"), n: s.funnel.synced },
                  { label: t("Mit Analyse"), n: s.funnel.analysed },
                  { label: t("Mit 20+ Analysen"), n: s.funnel.analysedMany },
                ]}
              />
            </Card>

            <Card title={t("Rückkehr")} sub={t("Konten, die vor mehr als 8 Tagen angelegt wurden")}>
              {s.retention && s.retention.cohort > 0 ? (
                <div class="admin-rings">
                  <Meter label={t("nach Tag 1 aktiv")} value={pct(s.retention.back1d, s.retention.cohort)} />
                  <Meter label={t("nach Tag 7 aktiv")} value={pct(s.retention.back7d, s.retention.cohort)} />
                </div>
              ) : (
                <p class="small faint">{t("Noch keine Konten, die alt genug sind.")}</p>
              )}
            </Card>

            <Card title={t("Konten nach Partienzahl")}>
              <BarList
                max={Math.max(1, s.funnel.signedUp)}
                rows={s.games.buckets.map((b) => ({ label: b.label, value: b.n, valueText: String(b.n) }))}
              />
            </Card>

            <Card wide title={t("Partien pro Tag")} sub={t("Letzte 60 Tage · neu oder geändert gesynct")}>
              <Bars
                items={s.games.syncedByDay.map((d) => ({ key: d.day, n: d.n }))}
                label={dayLabel}
                ariaLabel={t("Partien pro Tag")}
                tick={(_k, i) => i % 10 === 0}
              />
            </Card>
          </div>

          {hints.length > 0 && (
            <section class="admin-block">
              <h4>{t("Was die Zahlen nahelegen")}</h4>
              <ul class="admin-hints small">
                {hints.map((h) => (
                  <li key={h}>{h}</li>
                ))}
              </ul>
            </section>
          )}
          <p class="small faint" style={{ margin: "12px 0 0" }}>
            {t("Nur zusammengezählte Zahlen: keine Namen, Mailadressen oder Partieninhalte. „Aktiv“ heißt: Anmeldung oder Sync-Änderung in diesem Zeitraum. Gelöschte Partien: {n}.", { n: num(s.storage.deletedGames) })}
          </p>
        </>
      )}
    </div>
  );
}
