// Small notice when a new version is downloaded but could not go in on its own
// (the user is in the middle of something). One tap loads it; otherwise it goes
// in the next time the app is in the background or another page opens.
import { useEffect, useState } from "preact/hooks";

import { applyUpdate, subscribeUpdate, type UpdateState } from "../app/appUpdate";
import { t } from "../i18n";

export function UpdateNotice() {
  const [s, setS] = useState<UpdateState>({ ready: false, exporting: false });
  const [later, setLater] = useState(false);
  useEffect(() => subscribeUpdate(setS), []);
  if (!s.ready || s.exporting || later) return null;
  return (
    <div class="update-notice" role="status">
      <span class="update-notice-text">{t("Neue Version verfügbar")}</span>
      <button class="btn primary update-notice-go" onClick={applyUpdate}>
        {t("Aktualisieren")}
      </button>
      <button class="update-notice-later" aria-label={t("Später")} title={t("Später")} onClick={() => setLater(true)}>
        ×
      </button>
    </div>
  );
}
