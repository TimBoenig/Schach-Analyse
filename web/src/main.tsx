// Entry point. The page language must be known before any view module loads,
// because label tables are built with t() at import time; so this file only
// picks the language (and loads the English texts if needed) and then imports
// the app.
import { initLang, lang, pageLang, t } from "./i18n";
import { recoverFromChunkError } from "./app/chunkReload";
import { blockZoom } from "./app/noZoom";
import { parseHash } from "./ui/router";

// Bio links may drop the "#" part, so the landing page also answers at /hello (and the older /hallo).
// The app itself lives at "/" with hash routes; switch over without a reload.
if (/^\/(hello|hallo)\/?$/.test(location.pathname)) history.replaceState(null, "", `/${location.hash || "#/hello"}`);

blockZoom();

// Stream overlays (#/stream/<scene>) are bare browser-source pages: English, no app around them.
const streamRoute = parseHash(location.hash);
if (streamRoute.view === "stream" && streamRoute.scene) {
  void initLang("en").then(() => import("./ui/stream/boot"));
} else {

const viewOf = () => parseHash(location.hash).view;

// The video studio can have its own language; entering or leaving it reloads
// the page when the language differs, so no screen ever mixes the two.
window.addEventListener("hashchange", () => {
  if (pageLang(viewOf()) !== lang()) location.reload();
});

void initLang(pageLang(viewOf())).then(() => {
  document.title = t("EndGameKing – Schachanalyse und Training");
  document.querySelector('meta[name="description"]')?.setAttribute("content", t("Schachpartien von chess.com und Lichess kostenlos analysieren, Fehlermuster erkennen und gezielt trainieren. Läuft auf deinem Gerät."));
  return import("./boot");
}).catch((e: unknown) => {
  // A page cached from before a deploy asks for an app file that is gone: reload once into the new version.
  if (!recoverFromChunkError(e)) throw e;
});
}
