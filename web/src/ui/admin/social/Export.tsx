// Export tab: all social data as Markdown for an AI chat or as JSON for tools.
import { useState } from "preact/hooks";

import { FILE_PREFIX } from "../../../brand";
import { buildSocialExport, buildSocialExportJson, SOCIAL_EXPORT_LIMITS, SOCIAL_EXPORT_PROMPT, type SocialExportDetail } from "../../../domain/social/socialExport";
import type { SocialInsights } from "../../../domain/social/insights";
import type { SocialData } from "../../../domain/social/types";
import { t } from "../../../i18n";
import { Panel } from "./parts";

function download(content: string, name: string, type: string): void {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

const HINT: Record<SocialExportDetail, string> = {
  full: t("für ChatGPT, Claude, Gemini (bezahlt oder aktuell)"),
  compact: t("für kostenlose Versionen und lokale Modelle"),
};

export function Export({ data, insights }: { data: SocialData; insights: SocialInsights }) {
  const [detail, setDetail] = useState<SocialExportDetail>("full");
  const [copied, setCopied] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const day = new Date().toISOString().slice(0, 10);

  const run = (kind: "md" | "json") => {
    const text = kind === "md" ? buildSocialExport(data, insights, detail) : buildSocialExportJson(data, insights, detail);
    download(text, `${FILE_PREFIX}-social-${day}.${kind}`, kind === "md" ? "text/markdown;charset=utf-8" : "application/json");
    setMsg(t("Datei mit {n} Beiträgen erstellt, davon {k} ausgewertet.", { n: data.posts.length, k: insights.settled }));
  };
  const copy = async () => {
    await navigator.clipboard.writeText(SOCIAL_EXPORT_PROMPT);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2500);
  };

  return (
    <div class="soc-grid">
      <Panel wide title={t("Alle Social-Daten für eine KI")} sub={t("Eine Datei mit allen Beiträgen, Kennzahlen und der Auswertung dieses Dashboards. Die KI bekommt den Auftrag, die Legende, die belegten Muster und die Beweise je Beitrag.")}>
        <div class="row">
          {(Object.keys(SOCIAL_EXPORT_LIMITS) as SocialExportDetail[]).map((d) => (
            <button key={d} class={`btn ${detail === d ? "primary" : ""}`} aria-pressed={detail === d} onClick={() => setDetail(d)}>
              {SOCIAL_EXPORT_LIMITS[d].label} <span class="small faint">{HINT[d]}</span>
            </button>
          ))}
        </div>
        <div class="row">
          <button class="btn primary" disabled={!data.posts.length} onClick={() => run("md")}>
            {t("Markdown für KI laden (.md)")}
          </button>
          <button class="btn" disabled={!data.posts.length} onClick={() => run("json")}>
            {t("Rohdaten laden (.json)")}
          </button>
        </div>
        {msg && (
          <p class="small" role="status">
            {msg}
          </p>
        )}
        <h4>{t("Nachricht an die KI")}</h4>
        <p class="small muted">{t("Lade die Markdown-Datei in den Chat hoch und schicke diese Nachricht dazu:")}</p>
        <blockquote class="small">{SOCIAL_EXPORT_PROMPT}</blockquote>
        <button class="btn" onClick={() => void copy()}>
          {copied ? t("Kopiert") : t("Nachricht kopieren")}
        </button>
        <p class="small faint">{t("Enthalten: Kanäle, Plattformvergleich, Entwicklung, belegte Muster und Hinweise, Veröffentlichungszeiten, Rückmeldungen zu deinen Beiträgen, alle Beiträge mit Zahlen, die stärksten und schwächsten im Detail. Zugangsdaten sind nie enthalten.")}</p>
      </Panel>
    </div>
  );
}
