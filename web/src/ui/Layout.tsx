// The app's information architecture in one place: five areas (Start,
// Partien, Statistik, Training, Spieler) plus Einstellungen, each with its
// sub-pages. The sidebar, the phone tab bar, the tabs under every page title
// and the command palette all read AREAS, so a page is always found in the
// same spot.
import type { ComponentChildren, JSX } from "preact";
import { createContext } from "preact";
import { useContext, useEffect, useRef } from "preact/hooks";

import {
  IconGames,
  IconHome,
  IconInsights,
  IconDuel,
  IconPlayers,
  IconSearch,
  IconSettings,
  IconTraining,
} from "./icons";
import { setChatOpen } from "./chat/store";
import { navigate, type Route } from "./router";
import { ENGINE_NAME } from "../engine/info";
import { t } from "../i18n";

export type AreaId = "home" | "play" | "games" | "stats" | "training" | "players" | "settings";

export interface SubPage {
  label: string;
  /** One line on what the page holds, shown under the tabs and in search. */
  about: string;
  route: Route;
  /** Whether the current route belongs to this sub-page. */
  match: (r: Route) => boolean;
}

export interface Area {
  id: AreaId;
  label: string;
  hint: string;
  icon: () => JSX.Element;
  sub: SubPage[];
}

const is = <V extends Route["view"]>(view: V, extra?: (r: Extract<Route, { view: V }>) => boolean) => (r: Route) =>
  r.view === view && (!extra || extra(r as Extract<Route, { view: V }>));

export const AREAS: Area[] = [
  {
    id: "home",
    label: t("Start"),
    hint: t("Dein Tag auf einen Blick"),
    icon: IconHome,
    sub: [{ label: t("Start"), about: "", route: { view: "home" }, match: is("home") }],
  },
  {
    id: "play",
    label: t("Spielen"),
    hint: t("Charaktere, Engine, Coach"),
    icon: IconDuel,
    sub: [
      { label: t("Spielen"), about: t("Gegen Bots mit ganz eigenem Charakter spielen, gegen die Engine mit Regler oder gegen den Coach, der dabei mit dir lernt."), route: { view: "play" }, match: is("play") },
      { label: t("Echtes Brett"), about: t("Ein Bluetooth- oder USB-Schachbrett verbinden: gegen den Computer mit Lichtern auf dem Brett oder zu zweit mit Uhr, Bewertungsleiste und Zugbewertung."), route: { view: "eboard" }, match: is("eboard") },
      { label: "Arcade", about: t("Kurze Spiele gegen die Uhr: Sturm aus deinen eigenen Fehlern, hängende Figuren, Schachgebote, Springerjagd und mehr. Mit Medaillen und Rekorden."), route: { view: "arcade" }, match: is("arcade") },
    ],
  },
  {
    id: "games",
    label: t("Partien"),
    hint: t("Importieren, analysieren, nachspielen"),
    icon: IconGames,
    sub: [
      // A game opens from the list; its analysis counts as part of this page.
      {
        label: t("Alle Partien"),
        about: t("Deine Partien importieren, analysieren lassen und durchsehen."),
        route: { view: "games" },
        match: (r) => r.view === "games" || r.view === "analysis",
      },
      { label: t("Analysebrett"), about: t("Stellungen frei ausprobieren, mit {ENGINE_NAME}.", { ENGINE_NAME }), route: { view: "board" }, match: is("board") },
    ],
  },
  {
    id: "stats",
    label: t("Statistik"),
    hint: t("Entwicklung, Auswertung, Eröffnungen"),
    icon: IconInsights,
    sub: [
      {
        label: t("Entwicklung"),
        about: t("Was sich seit deinem letzten Besuch, diese Woche und diesen Monat getan hat, und deine Ziele."),
        route: { view: "development" },
        match: is("development"),
      },
      {
        label: t("Auswertung"),
        about: t("Alles zu deinen Partien auf einer Seite: Profil, Ergebnisse, Gegner, Gewohnheiten, Züge und Fehler."),
        route: { view: "profile" },
        match: (r) => r.view === "profile" || r.view === "insights" || r.view === "moves",
      },
      {
        label: t("Eröffnungen"),
        about: t("Dein Repertoire: Erfolg je Eröffnung, Eröffnungsbaum und Lücken."),
        route: { view: "openings" },
        match: is("openings"),
      },
    ],
  },
  {
    id: "training",
    label: "Training",
    hint: t("Tagesplan, Puzzles, Übungen, Endspiele, Fortschritt"),
    icon: IconTraining,
    sub: [
      { label: t("Heute"), about: "", route: { view: "training" }, match: is("training", (r) => !r.tab || r.tab === "heute") },
      { label: "Puzzles", about: "", route: { view: "training", tab: "puzzles" }, match: is("training", (r) => r.tab === "puzzles") },
      { label: t("Übungen"), about: "", route: { view: "training", tab: "uebungen" }, match: is("training", (r) => r.tab === "uebungen") },
      { label: t("Endspiele"), about: t("Die Endspiel-Schule: Lehrstellungen in Kapiteln, gegen die Engine ausgespielt, vom Bauern bis zum Endspielkönig."), route: { view: "training", tab: "endspiele" }, match: is("training", (r) => r.tab === "endspiele") },
      { label: t("Fortschritt"), about: "", route: { view: "training", tab: "fortschritt" }, match: is("training", (r) => r.tab === "fortschritt") },
    ],
  },
  {
    id: "players",
    label: t("Liga"),
    hint: t("Liga, Freunde, Gegner, Trophäen"),
    icon: IconPlayers,
    sub: [
      // The old evaluation page has no entry of its own any more: it counts as part of the league.
      { label: t("Liga"), about: "", route: { view: "players" }, match: is("players", (r) => r.tab !== "alle" && !r.playerId) },
      { label: t("Freunde & Gegner"), about: "", route: { view: "players", tab: "alle" }, match: is("players", (r) => r.tab === "alle" || Boolean(r.playerId)) },
      { label: t("Trophäen"), about: "", route: { view: "trophies" }, match: is("trophies") },
    ],
  },
  {
    id: "settings",
    label: t("Einstellungen"),
    hint: t("Namen, Analyse, Daten, Konto"),
    icon: IconSettings,
    sub: [
      { label: t("Allgemein"), about: "", route: { view: "settings" }, match: is("settings", (r) => !r.tab) },
      { label: t("Analyse"), about: "", route: { view: "settings", tab: "analyse" }, match: is("settings", (r) => r.tab === "analyse") },
      { label: t("Daten & Export"), about: "", route: { view: "settings", tab: "daten" }, match: is("settings", (r) => r.tab === "daten") },
      { label: t("Konto"), about: "", route: { view: "account" }, match: is("account") },
      { label: t("Rechtliches"), about: "", route: { view: "legal" }, match: is("legal") },
    ],
  },
];

/** The main areas in the sidebar and the phone tab bar (Einstellungen sits apart). */
export const MAIN_AREAS = AREAS.filter((a) => a.id !== "settings");

export function areaOf(r: Route): Area {
  return AREAS.find((a) => a.sub.some((s) => s.match(r))) ?? AREAS[0];
}

export function subPageOf(r: Route): SubPage | undefined {
  return areaOf(r).sub.find((s) => s.match(r));
}

interface Shell {
  route: Route;
  openPalette: () => void;
  /** False while the page is kept mounted but hidden (see App). */
  active: boolean;
}

export const ShellContext = createContext<Shell>({ route: { view: "home" }, openPalette: () => undefined, active: true });

/** Tabs between the sub-pages of the current area. */
export function AreaTabs() {
  const { route } = useContext(ShellContext);
  const area = areaOf(route);
  const current = subPageOf(route);
  const row = useRef<HTMLElement>(null);
  // On a phone the row can be wider than the screen: keep the open tab in
  // view and mark the side that holds more, so CSS can fade it out.
  useEffect(() => {
    const el = row.current;
    if (!el) return;
    const mark = () => {
      const start = el.scrollLeft > 4;
      const end = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
      el.dataset.more = start && end ? "both" : start ? "start" : end ? "end" : "";
    };
    const active = el.querySelector<HTMLElement>("button.active");
    if (active) el.scrollLeft = active.offsetLeft - (el.clientWidth - active.offsetWidth) / 2;
    mark();
    el.addEventListener("scroll", mark, { passive: true });
    window.addEventListener("resize", mark);
    return () => {
      el.removeEventListener("scroll", mark);
      window.removeEventListener("resize", mark);
    };
  }, [current?.label, area.id]);
  if (area.sub.length < 2) return null;
  return (
    <div class="area-tabs">
      <nav class="area-tabs-row" ref={row} aria-label={t("{label}: Bereiche", { label: area.label })}>
        {area.sub.map((s) => {
          const on = s === current;
          return (
            <button
              key={s.label}
              class={on ? "active" : ""}
              aria-current={on ? "page" : undefined}
              onClick={() => navigate(s.route, s.route.view === route.view)}
            >
              {s.label}
            </button>
          );
        })}
      </nav>
    </div>
  );
}

/**
 * Head of a page: the area as a small line, the page as the title, filters
 * and actions on the right, then the tabs of the area (where the sidebar does
 * not already list them).
 */
export function PageHeader({
  title,
  actions,
  toolbar,
  tabs = true,
  class: cls,
}: {
  title?: ComponentChildren;
  actions?: ComponentChildren;
  /** Filters: beside the title on wide screens, under the tabs on narrow ones. */
  toolbar?: ComponentChildren;
  tabs?: boolean;
  class?: string;
}) {
  const { route, openPalette } = useContext(ShellContext);
  const area = areaOf(route);
  const page = subPageOf(route);
  // An area with one page is its own title; otherwise the page names itself
  // and the area stands above it.
  const named = area.sub.length > 1 && page ? page.label : area.label;
  const eyebrow = title === undefined && area.sub.length > 1 ? area.label : null;
  return (
    <header class={`ph${cls ? ` ${cls}` : ""}`}>
      <div class="ph-row">
        <div class="ph-titles">
          {eyebrow && <span class="ph-eyebrow">{eyebrow}</span>}
          <h1 class="ph-title">{title ?? named}</h1>
        </div>
        <span class="ph-spacer" />
        {toolbar && <div class="ph-tools wide">{toolbar}</div>}
        {actions}
        <span class="ph-mobile">
          <button class="btn icon ghost" onClick={() => setChatOpen(true)} aria-label={t("Lucena fragen")}>
            <span class="orb-mini" aria-hidden="true" />
          </button>
          <button class="btn icon ghost" onClick={openPalette} aria-label={t("Suchen")}>
            <IconSearch />
          </button>
          {area.id !== "settings" && (
            <button class="btn icon ghost" onClick={() => navigate({ view: "settings" })} aria-label={t("Einstellungen")}>
              <IconSettings />
            </button>
          )}
        </span>
      </div>
      {tabs && <AreaTabs />}
      {toolbar && <div class="ph-tools narrow">{toolbar}</div>}
    </header>
  );
}
