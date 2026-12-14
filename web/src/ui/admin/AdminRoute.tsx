// Entry of the admin area (#/admin): a page of its own with usage numbers, the
// social media dashboard and the video studio. Its code is a separate chunk,
// fetched only after the admin password was accepted on the server.
import type { FunctionComponent } from "preact";
import { useEffect, useState } from "preact/hooks";

import { adminVerify, hasAdminToken } from "../../app/adminApi";
import { navigate, type AdminSection } from "../router";
import { AdminLogin } from "./AdminLogin";
import "./admin.css";
import { loadStudioDict, t } from "../../i18n";

type Shell = FunctionComponent<{ section: AdminSection }>;
let chunk: Promise<Shell> | null = null;
// English texts of this area come first: its modules build label tables with t() when they load.
const load = () => (chunk ??= loadStudioDict().then(() => Promise.all([import("./AdminShell"), import("./shell.css"), import("./social/social.css")]).then(([m]) => m.AdminShell)));

export function AdminRoute({ section: asked }: { section?: AdminSection }) {
  const section: AdminSection = asked ?? "usage";
  const [state, setState] = useState<"checking" | "locked" | "open">(hasAdminToken() ? "checking" : "locked");
  const [Shell, setShell] = useState<Shell | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (state !== "checking") return;
    void adminVerify().then((v) => setState(v === "invalid" ? "locked" : "open"));
  }, [state]);
  useEffect(() => {
    if (state !== "open") return;
    load()
      .then((v) => setShell(() => v))
      .catch(() => setFailed(true));
  }, [state]);
  if (state === "locked")
    return (
      <div class="studio-gate">
        <div class="card settings-card">
          <h3 style={{ marginTop: 0 }}>{t("Admin-Bereich")}</h3>
          <AdminLogin hint={t("Nutzung, Social Media und Videostudio. Geschützt mit dem Admin-Passwort.")} onDone={() => setState("open")} />
          <button class="btn ghost" style={{ marginTop: "10px" }} onClick={() => navigate({ view: "settings" })}>
            {t("Zurück")}
          </button>
        </div>
      </div>
    );
  if (failed) return <p style={{ padding: "40px" }}>{t("Der Admin-Bereich konnte nicht geladen werden. Bist du offline?")}</p>;
  return Shell ? <Shell section={section} /> : <div class="studio-loading">{t("Admin-Bereich wird geladen …")}</div>;
}
