// The app itself, imported by main.tsx once the page language is set.
import { render } from "preact";

import { initAppUpdate } from "./app/appUpdate";
import { initChunkRecovery } from "./app/chunkReload";
import { initInstallPrompt } from "./app/install";
import { App } from "./ui/App";
import { ErrorBoundary } from "./ui/ErrorBoundary";
import { UpdateNotice } from "./ui/UpdateNotice";
import { t } from "./i18n";
import { initMotion } from "./ui/motion";
import { initInfoTips } from "./ui/infoTips";
import { initAppearance } from "./ui/theme";
import { applyPhoneScale } from "./ui/phoneScale";
import "./ui/styles.css";
import "./ui/design.css";
import "./ui/arena.css";
import "./ui/mobile.css";
import "./ui/signal.css";
import "./ui/landing.css";
import "./ui/nova/index.css";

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
// The update notice lives outside the app, so it also shows when a page crashed.
const updateHost = document.createElement("div");
document.body.append(updateHost);
render(<UpdateNotice />, updateHost);
