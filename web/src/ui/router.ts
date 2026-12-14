import { useEffect, useRef, useState } from "preact/hooks";

import { parseGameLink, type GameLink } from "../domain/gameLink";

/** Path segment of the friends ranking; never handed out as a player id. */
export const RANKING_SLUG = "rangliste";
export const SEASON_SLUG = "saison";
/** Path segment of a league invite: #/spieler/einladung/<players>, see domain/players/invite.ts. */
export const INVITE_SLUG = "einladung";
/** Path segment of the full list of friends and opponents (the players area opens on the news). */
export const ALL_PLAYERS_SLUG = "alle";
/** Path segment of the real-board page under Spielen; never handed out as a bot id. */
export const EBOARD_SLUG = "brett";
/** Path segment of the arcade page under Spielen; never handed out as a bot id. */
export const ARCADE_SLUG = "arcade";

export type TrainingTab = "heute" | "puzzles" | "uebungen" | "endspiele" | "fortschritt";
export type SettingsTab = "analyse" | "daten";
export type PlayersTab = "saison" | "alle";
/** Pages of the admin area: usage numbers and the social media dashboard (the video studio is its own full-window view). */
export type AdminSection = "usage" | "social" | "compare" | "posts" | "findings" | "feedback" | "export" | "connections" | "reddit";
const SOCIAL_SLUGS: Record<string, AdminSection> = { vergleich: "compare", beitraege: "posts", erkenntnisse: "findings", feedback: "feedback", export: "export", verbindungen: "connections", reddit: "reddit" };
const SLUG_OF: Partial<Record<AdminSection, string>> = { compare: "vergleich", posts: "beitraege", findings: "erkenntnisse", feedback: "feedback", export: "export", connections: "verbindungen", reddit: "reddit" };

export type Route =
  | { view: "home" }
  | { view: "landing" }
  | { view: "games"; import?: boolean }
  | { view: "insights" }
  | { view: "openings" }
  | { view: "moves" }
  | { view: "analysis"; gameId?: string; ply?: number }
  | { view: "board"; fen?: string }
  | { view: "gamelink"; link: GameLink | null }
  | { view: "play"; bot?: string }
  | { view: "eboard" }
  | { view: "arcade" }
  | { view: "profile" }
  | { view: "development" }
  | { view: "players"; playerId?: string; tab?: PlayersTab; invite?: string }
  | { view: "trophies"; playerId?: string }
  | { view: "training"; tab?: TrainingTab; category?: string }
  | { view: "settings"; tab?: SettingsTab }
  | { view: "account" }
  | { view: "studio" }
  | { view: "stream"; scene?: string; query?: string }
  | { view: "admin"; section?: AdminSection }
  | { view: "legal"; tab?: LegalTab };

export type LegalTab = "impressum" | "datenschutz" | "lizenzen" | "kuendigen" | "widerrufen";

export function parseHash(hash: string): Route {
  // Links from account e-mails come back as "#access_token=…" or "#error=…".
  if (/^#?(access_token|error|token_hash)=/.test(hash)) return { view: "account" };
  const [path, ...queryParts] = hash.split("?");
  const parts = path.replace(/^#\/?/, "").split("/").filter(Boolean);
  switch (parts[0]) {
    case "stream":
      // Overlays for Streamlabs / OBS: #/stream/<scene>?settings; without a scene, the setup page.
      return { view: "stream", scene: parts[1], query: queryParts.length ? `?${queryParts.join("?")}` : undefined };
    case "analyse":
      return { view: "analysis", gameId: parts[1], ply: parts[2] !== undefined ? Number(parts[2]) : undefined };
    case "partie":
      return { view: "gamelink", link: parseGameLink(parts.slice(1)) };
    case "brett":
      return parts[1] ? { view: "board", fen: decodeURIComponent(parts[1]) } : { view: "board" };
    case "spielen":
      if (parts[1] === EBOARD_SLUG) return { view: "eboard" };
      if (parts[1] === ARCADE_SLUG) return { view: "arcade" };
      return parts[1] ? { view: "play", bot: decodeURIComponent(parts[1]) } : { view: "play" };
    case "profil":
      return { view: "profile" };
    case "entwicklung":
      return { view: "development" };
    case "einblicke":
      return { view: "insights" };
    case "spieler":
      // The former ranking page became the league.
      if (parts[1] === RANKING_SLUG) return { view: "players" };
      if (parts[1] === SEASON_SLUG) return { view: "players", tab: "saison" };
      // No decoding: a valid invite needs none, and a stray "%" from an edited link must not throw.
      if (parts[1] === INVITE_SLUG) return { view: "players", invite: parts[2] ?? "" };
      if (parts[1] === ALL_PLAYERS_SLUG) return { view: "players", tab: "alle" };
      return parts[1] ? { view: "players", playerId: decodeURIComponent(parts[1]) } : { view: "players" };
    case "trophaeen":
      return parts[1] ? { view: "trophies", playerId: decodeURIComponent(parts[1]) } : { view: "trophies" };
    case "eroeffnungen":
      return { view: "openings" };
    case "zuege":
      return { view: "moves" };
    case "partien":
      return { view: "games" };
    case "import":
      return { view: "games", import: true };
    case "training": {
      const tab = (["heute", "puzzles", "uebungen", "endspiele", "fortschritt"] as const).find((tk) => tk === parts[1]);
      return { view: "training", tab, category: tab === "uebungen" ? parts[2] : undefined };
    }
    case "einstellungen": {
      const tab = (["analyse", "daten"] as const).find((tk) => tk === parts[1]);
      return tab ? { view: "settings", tab } : { view: "settings" };
    }
    case "konto":
      return { view: "account" };
    case "studio":
      return { view: "studio" };
    case "admin": {
      if (parts[1] === "studio") return { view: "studio" };
      if (parts[1] !== "social") return { view: "admin" };
      return { view: "admin", section: SOCIAL_SLUGS[parts[2] ?? ""] ?? "social" };
    }
    case "hello":
    case "hallo":
      return { view: "landing" };
    case "rechtliches": {
      const tab = (["impressum", "datenschutz", "lizenzen", "kuendigen", "widerrufen"] as const).find((tk) => tk === parts[1]);
      return { view: "legal", tab };
    }
    default:
      return { view: "home" };
  }
}

export function toHash(r: Route): string {
  switch (r.view) {
    case "analysis":
      return r.gameId ? `#/analyse/${r.gameId}${r.ply !== undefined ? `/${r.ply}` : ""}` : "#/analyse";
    case "board":
      return r.fen ? `#/brett/${encodeURIComponent(r.fen)}` : "#/brett";
    case "gamelink":
      return r.link ? `#/partie/${r.link.site}/${r.link.user}/${r.link.id}` : "#/partie";
    case "play":
      return r.bot ? `#/spielen/${encodeURIComponent(r.bot)}` : "#/spielen";
    case "eboard":
      return `#/spielen/${EBOARD_SLUG}`;
    case "arcade":
      return `#/spielen/${ARCADE_SLUG}`;
    case "profile":
      return "#/profil";
    case "development":
      return "#/entwicklung";
    case "insights":
      return "#/einblicke";
    case "players":
      if (r.tab === "saison") return `#/spieler/${SEASON_SLUG}`;
      if (r.invite !== undefined) return `#/spieler/${INVITE_SLUG}/${r.invite}`;
      if (r.tab === "alle") return `#/spieler/${ALL_PLAYERS_SLUG}`;
      return r.playerId ? `#/spieler/${encodeURIComponent(r.playerId)}` : "#/spieler";
    case "trophies":
      return r.playerId ? `#/trophaeen/${encodeURIComponent(r.playerId)}` : "#/trophaeen";
    case "openings":
      return "#/eroeffnungen";
    case "moves":
      return "#/zuege";
    case "training":
      if (!r.tab || r.tab === "heute") return "#/training";
      return `#/training/${r.tab}${r.category ? `/${r.category}` : ""}`;
    case "settings":
      return r.tab ? `#/einstellungen/${r.tab}` : "#/einstellungen";
    case "account":
      return "#/konto";
    case "studio":
      return "#/admin/studio";
    case "stream":
      return `#/stream${r.scene ? `/${r.scene}` : ""}${r.query ?? ""}`;
    case "admin":
      if (!r.section || r.section === "usage") return "#/admin";
      return r.section === "social" ? "#/admin/social" : `#/admin/social/${SLUG_OF[r.section]}`;
    case "landing":
      return "#/hello";
    case "legal":
      return r.tab && r.tab !== "impressum" ? `#/rechtliches/${r.tab}` : "#/rechtliches";
    case "games":
      return r.import ? "#/import" : "#/partien";
    default:
      return "#/";
  }
}

export function navigate(r: Route, replace = false): void {
  const h = toHash(r);
  if (replace) history.replaceState(null, "", h);
  else location.hash = h;
  if (replace) window.dispatchEvent(new HashChangeEvent("hashchange"));
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseHash(location.hash));
  const current = useRef(route);
  useEffect(() => {
    const on = () => {
      const next = parseHash(location.hash);
      const prev = current.current;
      current.current = next;
      // Cross-fade between pages where the browser supports it; stepping
      // through moves inside one game stays instant.
      const doc = document as Document & {
        startViewTransition?: (cb: () => Promise<void>) => { ready: Promise<void>; finished: Promise<void> };
      };
      const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      if (doc.startViewTransition && !reduced && prev.view !== next.view) {
        const tk = doc.startViewTransition(() => {
          setRoute(next);
          // Preact renders on the next microtask; let it commit before the snapshot.
          return new Promise((r) => setTimeout(r, 0));
        });
        // Quick clicks skip the running transition; that rejection is expected, not an error.
        tk?.ready?.catch(() => undefined);
        tk?.finished?.catch(() => undefined);
      } else {
        setRoute(next);
      }
    };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return route;
}
