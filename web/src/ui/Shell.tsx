// The app's frame around every page: a slim rail of icons with their names on
// tablets and desktops, a floating tab bar on phones. Both read AREAS, so a
// page sits in the same place everywhere.
import { Fragment } from "preact";
import { useEffect, useState } from "preact/hooks";

import type { QueueState } from "../app/analysisService";
import { BRAND } from "../brand";
import { batchProgress, type BatchProgress } from "../domain/firstPass";
import { useSyncStatus } from "./useSyncStatus";
import { IconAccount, IconSearch } from "./icons";
import { MOD } from "./keys";
import { AREAS, type Area, MAIN_AREAS, subPageOf } from "./Layout";
import { navigate, type Route } from "./router";
import { setChatOpen } from "./chat/store";
import { subscribeLater } from "./lazyView";
import { useLigaNews } from "./players/LigaNotice";
import { t } from "../i18n";

const SETTINGS_AREA = AREAS.find((a) => a.id === "settings")!;

interface Job {
  progress: BatchProgress;
  /** What the engine is doing right now, in two or three words. */
  label: string;
  pct: number;
}

/** The background analysis, or null while the engine is idle. */
function useJob(): Job | null {
  const [q, setQ] = useState<QueueState | null>(null);
  useEffect(() => subscribeLater(import("../app/analysisService").then((m) => m.subscribeQueue), setQ), []);
  if (!q) return null;
  const progress = batchProgress({ finished: q.finished, current: q.current, queued: q.queued.length, done: q.done, total: q.total, deeper: q.deeper });
  if (progress.idle) return null;
  const label = q.pass === "deep" ? t("Gründliche Runde") : q.pass === "quick" ? t("Schneller Überblick") : t("Analyse");
  return { progress, label, pct: Math.round(progress.fraction * 100) };
}

function JobBar({ pct }: { pct: number }) {
  return (
    <span class="side-job-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={t("Fortschritt der Analyse")}>
      <span style={{ width: `${Math.max(3, pct)}%` }} />
    </span>
  );
}

/** Rail entry: who is signed in and whether the last sync worked. */
function AccountItem({ active, onClick }: { active: boolean; onClick: () => void }) {
  const s = useSyncStatus();
  if (s.phase === "off") return null;
  const signedIn = Boolean(s.email) && s.phase !== "signed-out";
  const state = s.phase === "running" ? t("Gleicht ab …") : s.phase === "error" ? t("Abgleich gestört") : t("Online gesichert");
  return (
    <button class={`side-item side-account${active ? " active" : ""}`} onClick={onClick} aria-current={active ? "page" : undefined} title={signedIn ? `${s.email ?? t("Konto")} · ${state}` : t("Anmelden")}>
      <span class={`account-avatar small${signedIn ? "" : " signed-out"}`}>
        {signedIn ? (s.email ?? "?").slice(0, 1).toUpperCase() : <IconAccount />}
        {signedIn && <span class={`sync-dot ${s.phase}`} />}
      </span>
      <span class="side-label">{signedIn ? t("Konto") : t("Anmelden")}</span>
    </button>
  );
}

export interface ShellNavProps {
  route: Route;
  area: Area;
  /** Whether the engine is analysing games right now. */
  analysing: boolean;
  onNavigate: (r: Route) => void;
  onSearch: () => void;
}

/** A coral dot on the league's icon while someone has passed the user there. */
function LigaDot({ names }: { names: string[] }) {
  return names.length ? <span class="side-status liga-dot" title={t("{name} hat dich in der Liga überholt", { name: names[0] })} /> : null;
}

/** Wide screens: the pages of the open area listed under its entry (shell.css hides them on the slim rail, which has tabs instead). */
function SubPages({ area, route, onNavigate }: Pick<ShellNavProps, "area" | "route" | "onNavigate">) {
  if (area.sub.length < 2) return null;
  const current = subPageOf(route);
  return (
    <div class="side-sub">
      {area.sub.map((s) => (
        <button key={s.label} class={s === current ? "active" : ""} aria-current={s === current ? "page" : undefined} onClick={() => onNavigate(s.route)}>
          {s.label}
        </button>
      ))}
    </div>
  );
}

/** Tablets: a slim rail of icons with their names. Wide screens: a list with the pages of the open area. */
export function Sidebar({ route, area, analysing, onNavigate, onSearch }: ShellNavProps) {
  const job = useJob();
  const liga = useLigaNews();
  const item = (a: Area) => (
    <button
      class={`side-item${area.id === a.id ? " active" : ""}`}
      onClick={() => onNavigate(a.sub[0].route)}
      aria-current={area.id === a.id ? "page" : undefined}
      title={a.hint}
    >
      <span class="side-ico">
        <a.icon />
        {a.id === "games" && analysing && <span class="side-status" title={t("Analyse läuft")} />}
        {a.id === "players" && <LigaDot names={liga} />}
      </span>
      <span class="side-label">{a.label}</span>
    </button>
  );
  return (
    <aside class="side" aria-label={t("Hauptnavigation")}>
      <a class="side-brand" href="#/" title={BRAND} aria-label={BRAND}>
        <img src={`${import.meta.env.BASE_URL}icons/logo.svg`} alt="" />
        <span class="side-label">{BRAND}</span>
      </a>
      <nav class="side-nav" aria-label={t("Bereiche")}>
        {MAIN_AREAS.map((a) => (
          <Fragment key={a.id}>
            {item(a)}
            {area.id === a.id && <SubPages area={a} route={route} onNavigate={onNavigate} />}
          </Fragment>
        ))}
      </nav>
      <div class="side-spacer" />
      {job && (
        <button class="side-job" onClick={() => onNavigate({ view: "games" })} title={t("{label}: Partie {index} von {games}", { label: job.label, index: job.progress.index, games: job.progress.games })}>
          <span class="side-job-pct">{job.pct} %</span>
          <JobBar pct={job.pct} />
        </button>
      )}
      <button class="side-item side-tool" onClick={onSearch} title={`${t("Befehle und Suche")} (${MOD} K)`} aria-label={t("Befehle und Suche")}>
        <span class="side-ico">
          <IconSearch />
        </span>
        <span class="side-label">{t("Suchen")}</span>
        <kbd>{MOD} K</kbd>
      </button>
      <button class="side-item side-tool" onClick={() => setChatOpen(true)} title={t("Lucena fragen")} aria-label={t("Lucena fragen")}>
        <span class="side-ico">
          <span class="orb-mini" aria-hidden="true" />
        </span>
        <span class="side-label">{t("Lucena fragen")}</span>
      </button>
      <button class={`side-item side-tool${area.id === "settings" && route.view !== "account" ? " active" : ""}`} onClick={() => onNavigate(SETTINGS_AREA.sub[0].route)} title={SETTINGS_AREA.label} aria-label={SETTINGS_AREA.label}>
        <span class="side-ico">
          <SETTINGS_AREA.icon />
        </span>
        <span class="side-label">{SETTINGS_AREA.label}</span>
      </button>
      {area.id === "settings" && <SubPages area={area} route={route} onNavigate={onNavigate} />}
      <AccountItem active={route.view === "account"} onClick={() => onNavigate({ view: "account" })} />
    </aside>
  );
}

/** Phones: the areas as a floating tab bar, and the running analysis as a strip above it. */
export function Dock({ area, analysing, onNavigate }: Pick<ShellNavProps, "area" | "analysing" | "onNavigate">) {
  const job = useJob();
  const liga = useLigaNews();
  return (
    <>
      {job && (
        <button class="dock-job" onClick={() => navigate({ view: "games" })}>
          <span class="side-status" aria-hidden="true" />
          <span>
            {job.label} <small>{t("· Partie {index} von {games}", { index: job.progress.index, games: job.progress.games })}</small>
          </span>
          <JobBar pct={job.pct} />
        </button>
      )}
      <nav class="dock" aria-label={t("Hauptnavigation")}>
        {MAIN_AREAS.map((a) => (
          <button key={a.id} class={`dock-tab${area.id === a.id ? " active" : ""}`} onClick={() => onNavigate(a.sub[0].route)} aria-current={area.id === a.id ? "page" : undefined}>
            <span class="side-ico">
              <a.icon />
              {a.id === "games" && analysing && <span class="side-status" title={t("Analyse läuft")} />}
              {a.id === "players" && <LigaDot names={liga} />}
            </span>
            <span>{a.label}</span>
          </button>
        ))}
      </nav>
    </>
  );
}
