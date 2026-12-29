import type { JSX } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";

import { isStandalone } from "../app/install";
import { getSetting, listGames, onDataChanged } from "../storage/db";
import { SocialNote } from "./social/SocialNote";
import { ErrorBoundary } from "./ErrorBoundary";
import { areaOf, ShellContext } from "./Layout";
import { LandingView } from "./LandingView";
import { isTyping } from "./keys";
import { LigaNotice } from "./players/LigaNotice";
import { Dock, Sidebar } from "./Shell";
import { StageHost } from "./stage/Host";
import { StudioRoute } from "./studio/StudioRoute";
import { AdminRoute } from "./admin/AdminRoute";
import { startSeenSync } from "./stage/seenSync";
import { ChatHost } from "./chat/Host";
import { currentShow, markSeen, onSeenChange, openStage, startLink, takeAuto, wasSeen } from "./stage/store";
import { dropHidden, type Kept, type Slot, slotOf } from "./keptPages";
import { lazyView, preloadViews, subscribeLater } from "./lazyView";
import { useRoute, navigate, type Route } from "./router";
import { appStylesReady, loadAppStyles } from "./styleSheets";
import { t } from "../i18n";
import type { StoredGame } from "../domain/types";
import { track } from "../app/siteStats";
import { PLUS_ENABLED } from "../app/plus";


// Every page loads on demand (see lazyView), so the front door for new visitors stays small.
const HomeView = lazyView(() => import("./HomeView").then((m) => m.HomeView));
const CommandPalette = lazyView(() => import("./CommandPalette").then((m) => m.CommandPalette), null);
const ShortcutHelp = lazyView(() => import("./CommandPalette").then((m) => m.ShortcutHelp), null);
const StreamSetup = lazyView(() => import("./stream/StreamSetup").then((m) => m.StreamSetup));
const AccountView = lazyView(() => import("./AccountView").then((m) => m.AccountView));
const AnalysisView = lazyView(() => import("./AnalysisView").then((m) => m.AnalysisView));
const GameLinkView = lazyView(() => import("./GameLinkView").then((m) => m.GameLinkView));
const FreeBoardView = lazyView(() => import("./FreeBoardView").then((m) => m.FreeBoardView));
const PlayView = lazyView(() => import("./play/PlayView").then((m) => m.PlayView));
const BoardPage = lazyView(() => import("./play/eboard/BoardPage").then((m) => m.BoardPage));
const ArcadeView = lazyView(() => import("./arcade/ArcadeView").then((m) => m.ArcadeView));
const GamesView = lazyView(() => import("./GamesView").then((m) => m.GamesView));
const LegalView = lazyView(() => import("./LegalView").then((m) => m.LegalView));
const OpeningsView = lazyView(() => import("./OpeningsView").then((m) => m.OpeningsView));
const PlayersView = lazyView(() => import("./PlayersView").then((m) => m.PlayersView));
const StatsPage = lazyView(() => import("./StatsPage").then((m) => m.StatsPage));
const DevelopmentView = lazyView(() => import("./progress/DevelopmentView").then((m) => m.DevelopmentView));
const SettingsView = lazyView(() => import("./SettingsView").then((m) => m.SettingsView));
const TrainingView = lazyView(() => import("./TrainingView").then((m) => m.TrainingView));
const TrophiesView = lazyView(() => import("./trophies/TrophiesView").then((m) => m.TrophiesView));

// Local changes reach the cloud this long after the last edit (batch imports
// and analysis write many records in a row).
const PUSH_DELAY_MS = 20_000;

function useBackgroundSync(): void {
  useEffect(() => {
    // The sync module (and its packing code) loads after the first screen.
    let stop = () => {};
    let mounted = true;
    void import("../storage/sync").then((m) => mounted && (stop = startSync(m)), () => undefined);
    return () => {
      mounted = false;
      stop();
    };
  }, []);
}

function startSync({ currentUser, hasAuthCallback, onAuthEvent, refreshSyncStatus, syncAvailable, syncNow }: typeof import("../storage/sync")): () => void {
  if (!syncAvailable()) return () => {};
  const run = () => void syncNow().catch(() => undefined);
  let alive = true;
  let unsubscribe: (() => void) | null = null;
  // Opened from an account e-mail: start the client at once so it can read
  // the link, then show the account page (the client clears the URL).
  const fromMail = hasAuthCallback();
  const first = window.setTimeout(
    () => {
      void onAuthEvent((event) => {
        if (event === "SIGNED_IN") run();
        if (event === "PASSWORD_RECOVERY") navigate({ view: "account" }, true);
      }).then((off) => (alive ? (unsubscribe = off) : off()));
      if (fromMail) void currentUser().finally(() => navigate({ view: "account" }, true));
      void refreshSyncStatus();
      run();
    },
    // Let the first screen render before the sync client loads.
    fromMail ? 0 : 1200,
  );
  let pushTimer = 0;
  const offData = onDataChanged(() => {
    window.clearTimeout(pushTimer);
    pushTimer = window.setTimeout(run, PUSH_DELAY_MS);
  });
  const onVisible = () => document.visibilityState === "visible" && run();
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("online", run);
  const timer = window.setInterval(run, 2 * 60 * 1000);
  return () => {
    alive = false;
    unsubscribe?.();
    offData();
    document.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener("online", run);
    window.clearInterval(timer);
    window.clearTimeout(first);
    window.clearTimeout(pushTimer);
  };
}

function page(r: Route) {
  return (
    <>
      {r.view === "home" && <HomeView />}
      {r.view === "games" && <GamesView openImport={Boolean(r.import)} />}
      {r.view === "analysis" && <AnalysisView gameId={r.gameId} ply={r.ply} />}
      {r.view === "play" && <PlayView bot={r.bot} />}
      {r.view === "eboard" && <BoardPage />}
      {r.view === "arcade" && <ArcadeView />}
      {r.view === "gamelink" && <GameLinkView link={r.link} />}
      {r.view === "board" && <FreeBoardView key={r.fen ?? ""} fen={r.fen} />}
      {(r.view === "profile" || r.view === "insights" || r.view === "moves") && <StatsPage />}
      {r.view === "development" && <DevelopmentView />}
      {r.view === "players" && <PlayersView key={r.playerId ?? r.tab ?? ""} playerId={r.playerId} tab={r.tab} invite={r.invite} />}
      {r.view === "trophies" && <TrophiesView key={r.playerId ?? ""} playerId={r.playerId} />}
      {r.view === "openings" && <OpeningsView />}
      {r.view === "training" && (
        // A new tab or deep link starts fresh (and leaves a running session).
        <TrainingView key={`${r.tab ?? ""}/${r.category ?? ""}`} tab={r.tab} category={r.category} />
      )}
      {r.view === "settings" && <SettingsView tab={r.tab} />}
      {r.view === "account" && <AccountView />}
      {r.view === "legal" && <LegalView tab={r.tab ?? "impressum"} />}
    </>
  );
}

function go(view: Route["view"]): void {
  navigate({ view } as Route);
}

/** A device that has never seen the app opens on the front door (the landing page) at "/"; the installed app goes straight to Lucena's guided start. */
export const opensOnFrontDoor = (r: Route): boolean => r.view === "home" && !isStandalone() && !wasSeen("onboarding") && !wasSeen("landing");

export function App() {
  const route = useRoute();
  const [analysing, setAnalysing] = useState(false);
  const [overlay, setOverlay] = useState<"palette" | "keys" | null>(null);
  // A device that has never seen the app opens on the front door (the landing
  // page) at "/", so a new visitor sees the product before any setup. Decided
  // from localStorage at once, so the app never flashes first.
  const [frontDoor, setFrontDoor] = useState(() => opensOnFrontDoor(route));
  useEffect(() => onSeenChange((seen) => seen.includes("landing") && setFrontDoor(false)), []);
  useBackgroundSync();
  const [kept, setKept] = useState<Kept>({});
  const shown = useRef<Slot | null>(null);
  const slotEls = useRef(new Map<Slot, { r: Route; on: boolean; el: JSX.Element }>());
  useEffect(() => {
    const s = (shown.current = slotOf(route.view));
    if (s) setKept((k) => (k[s] === route ? k : { ...k, [s]: route }));
  }, [route]);
  // Saved games drop the hidden pages: they never rebuild in the background
  // during an analysis and are built fresh on the next visit. Settings (a
  // page noting its visit, a filter) keep them: hidden pages follow those
  // themselves. `listGames` hands out a new array only after a game write.
  useEffect(() => {
    let games: StoredGame[] | null = null;
    void listGames().then((g) => (games = g));
    return onDataChanged(
      () =>
        void listGames().then((g) => {
          if (g === games) return;
          games = g;
          setKept((k) => dropHidden(k, shown.current));
          for (const s of slotEls.current.keys()) if (s !== shown.current) slotEls.current.delete(s);
        }),
    );
  }, []);
  // Anonymous visitor count (no id, no cookie; see app/siteStats.ts).
  useEffect(() => track("visit"), []);
  // Which areas get used (once per area and page load); not the front door or the hidden admin pages.
  const onLanding = route.view === "landing" || (frontDoor && route.view === "home");
  const [, setStyled] = useState(false);
  const shellArea = ["studio", "stream", "admin"].includes(route.view) || onLanding ? null : areaOf(route).id;
  useEffect(() => shellArea ? track(`area-${shellArea}`) : undefined, [shellArea]);
  // Fetch the other pages quietly once the first screen is up.
  useEffect(() => preloadViews(), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOverlay((o) => (o === "palette" ? null : "palette"));
        return;
      }
      if (isTyping(e) || e.metaKey || e.ctrlKey || e.altKey || document.querySelector(".overlay, .stage, dialog[open]")) return;
      if (e.key === "?") {
        e.preventDefault();
        setOverlay("keys");
        return;
      }
      // The page list lives with the palette, which loads on demand (preloaded when idle).
      if (e.key.length === 1) void import("./CommandPalette").then(({ PAGES }) => {
        const page = PAGES.find((p) => p.key === e.key);
        if (page) go(page.view);
      });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => subscribeLater(import("../app/analysisService").then((m) => m.subscribeQueue), (q) => setAnalysing(Boolean(q.current) || q.queued.length > 0)), []);
  // Continue analyses that were still running when the app was last closed.
  // Stored games are put right first (rating pool, double records, opening
  // names) so repair and analysis never write the same game at once.
  useEffect(() => {
    const tk = window.setTimeout(
      () =>
        // Imported here, not at the top: the front door for new visitors never needs this code.
        void Promise.all([import("../app/repairGames"), import("../app/openingNames"), import("../app/accountImport"), import("../app/players"), import("../app/analysisService")])
          .then(([{ repairGames }, { repairOpeningNames }, { autoImportOwn }, { refreshFriends }, { resumeQueue, backgroundAnalyze }]) =>
            repairGames()
              .catch(() => null)
              .then(() => repairOpeningNames())
              .catch(() => 0)
              .then(() => resumeQueue())
              // New own and friends' games first, so the background analysis below sees them.
              .then(() => autoImportOwn().catch(() => undefined))
              .then(() => refreshFriends().catch(() => 0))
              // Loaded on demand: the league's maths stay out of the first download.
              .then(() => import("../app/ligaCheck").then((m) => m.checkLigaNews()).catch(() => undefined))
              .then(() => backgroundAnalyze()),
          )
          .catch(() => undefined),
      2500,
    );
    return () => window.clearTimeout(tk);
  }, []);

  // A new page starts at the top, like a native app; moving within a game keeps the scroll.
  useEffect(() => window.scrollTo(0, 0), [route.view]);

  // What Lucena already explained follows the account to every device.
  useEffect(() => startSeenSync(), []);

  // A start link from a static search page opens the walk already fetching that name.
  useEffect(() => {
    const prefill = startLink(location.search);
    if (!prefill) return;
    history.replaceState(null, "", `${location.pathname}${location.hash}`);
    markSeen("landing");
    openStage({ kind: "onboarding", prefill });
  }, []);

  // Lucena's guided start (who she is, the first import, a walk through the
  // areas). Behind the front door it waits for its button; a device that
  // skipped the front door gets it once by itself; anyone who already has
  // games (from a backup or another tab) skips both.
  useEffect(() => {
    if (wasSeen("onboarding") || route.view === "studio" || route.view === "admin" || route.view === "stream" || route.view === "legal") return;
    let alive = true;
    void Promise.all([getSetting<string[]>("usernames", []), listGames()])
      .then(([names, games]) => {
        if (!alive) return;
        const fresh = !names.length && !games.length;
        if (!fresh) {
          if (frontDoor) markSeen("landing");
          return;
        }
        if (!frontDoor && route.view !== "landing" && !currentShow() && takeAuto()) openStage({ kind: "onboarding" });
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  // Leaving the front door: the shell waits for the full CSS (normally preloaded by then).
  if (!onLanding && !appStylesReady()) {
    void loadAppStyles().then(() => setStyled(true));
    return null;
  }

  // The hidden video studio fills the whole window, like the landing page.
  if (route.view === "studio")
    return (
      <ErrorBoundary area={t("Das Videostudio")}>
        <StudioRoute />
      </ErrorBoundary>
    );

  // Setup page for the stream overlays (the overlays themselves are bare pages, see main.tsx).
  if (route.view === "stream")
    return (
      <ErrorBoundary area={t("Die Stream-Overlays")}>
        <StreamSetup />
      </ErrorBoundary>
    );

  // The admin area is a page of its own, with its own navigation.
  if (route.view === "admin")
    return (
      <ErrorBoundary area={t("Der Admin-Bereich")}>
        <AdminRoute section={route.section} />
      </ErrorBoundary>
    );

  // The social-media landing page stands alone, without sidebar or tab bar.
  if (onLanding)
    return (
      <ErrorBoundary area={t("Die Startseite")}>
        <LandingView />
        <StageHost />
      </ErrorBoundary>
    );

  const area = areaOf(route);
  const slot = slotOf(route.view);
  const pages = slot ? { ...kept, [slot]: route } : kept;
  const openPalette = () => setOverlay("palette");
  // The same element as last time lets Preact skip a kept page entirely, so a
  // page change does not render every hidden page again.
  const keptPage = (key: Slot, r: Route) => {
    const on = key === slot;
    const c = slotEls.current.get(key);
    if (c && c.r === r && c.on === on) return c.el;
    const el = (
      <ShellContext.Provider value={{ route: r, openPalette, active: on }}>
        <ErrorBoundary>{page(r)}</ErrorBoundary>
      </ShellContext.Provider>
    );
    slotEls.current.set(key, { r, on, el });
    return el;
  };
  const open = (r: Route) => {
    setOverlay(null);
    navigate(r);
  };

  return (
    <ShellContext.Provider value={{ route, openPalette, active: true }}>
      <div class="app">
        <Sidebar route={route} area={area} analysing={analysing} onNavigate={open} onSearch={() => setOverlay("palette")} />
        <Dock area={area} analysing={analysing} onNavigate={open} />
        <LigaNotice onLiga={area.id === "players"} />
        <main class="main" data-view={route.view}>
          {Object.entries(pages).map(([key, r]) => (
            // A kept page that is not shown stays mounted but out of sight.
            <div key={key} class="page-slot" style={key === slot ? undefined : { display: "none" }}>
              {keptPage(key as Slot, r)}
            </div>
          ))}
          {!slot && <ErrorBoundary key={route.view}>{page(route)}</ErrorBoundary>}
          {/* Where the sidebar shows no text, the legal links sit under every page. */}
          <footer class="page-legal faint small">
            <a href="#/rechtliches">{t("Impressum")}</a> · <a href="#/rechtliches/datenschutz">{t("Datenschutz")}</a>
            {PLUS_ENABLED && (
              <>
                {" "}· <a href="#/rechtliches/kuendigen">{t("Verträge hier kündigen")}</a> · <a href="#/rechtliches/widerrufen">{t("Vertrag widerrufen")}</a>
              </>
            )}
          </footer>
        </main>
        <ErrorBoundary area={t("Das Menü")}>
          {overlay === "palette" && <CommandPalette onClose={() => setOverlay(null)} onShortcuts={() => setOverlay("keys")} />}
          {overlay === "keys" && <ShortcutHelp onClose={() => setOverlay(null)} />}
        </ErrorBoundary>
        <ChatHost />
        <StageHost />
        <ErrorBoundary area={t("Der Hinweis")}>
          <SocialNote view={route.view} />
        </ErrorBoundary>
      </div>
    </ShellContext.Provider>
  );
}
