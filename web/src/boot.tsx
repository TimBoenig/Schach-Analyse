// The app itself, imported by main.tsx once the page language is set.
import { render } from "preact";

import { initAppUpdate } from "./app/appUpdate";
import { initChunkRecovery, recoverFromChunkError } from "./app/chunkReload";
import { initInstallPrompt } from "./app/install";
import { App, opensOnFrontDoor } from "./ui/App";
import { ErrorBoundary } from "./ui/ErrorBoundary";
import { UpdateNotice } from "./ui/UpdateNotice";
import { t } from "./i18n";
import { initMotion } from "./ui/motion";
import { initInfoTips } from "./ui/infoTips";
import { initAppearance } from "./ui/theme";
import { applyPhoneScale } from "./ui/phoneScale";
import { parseHash } from "./ui/router";
import { loadAppStyles, loadLandingStyles } from "./ui/styleSheets";

initAppearance();
applyPhoneScale();
initInfoTips();
// The AI coach was removed; drop its stored provider settings and API key.
try {
  localStorage.removeItem("schach.ai");
} catch {
  // Storage blocked (private mode): nothing was stored either.
}
initInstallPrompt();
initMotion();
initChunkRecovery();
initAppUpdate();
const route = parseHash(location.hash);
void (route.view === "landing" || opensOnFrontDoor(route) ? loadLandingStyles() : loadAppStyles()).then(
  () => {
    // index.html carries a crawlable text version of the landing page; the app replaces it.
    document.getElementById("app")!.replaceChildren();
    // Outer boundary: an error in the app shell itself shows a message with a
    // reload button instead of an empty page.
    render(
      <ErrorBoundary area={t("Die App")}>
        <App />
      </ErrorBoundary>,
      document.getElementById("app")!,
    );
  },
  (e: unknown) => {
    // A page cached from before a deploy asks for a stylesheet that is gone: reload once into the new version.
    if (!recoverFromChunkError(e)) throw e;
  },
);
// The update notice lives outside the app, so it also shows when a page crashed.
const updateHost = document.createElement("div");
document.body.append(updateHost);
render(<UpdateNotice />, updateHost);
