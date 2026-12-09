// The outro gallery: every ready-made closing clip (endClip.ts) as one card, 3 to 4.5 seconds, inserted at the end of the video with one
// click (an earlier closing clip is replaced, never stacked). The lead of each clip is told in a line, so the choice is quick.
import { useState } from "preact/hooks";
import { t } from "../../i18n";
import { currentEndClip, END_CLIP_IDS, END_CLIP_LABEL, endClipScenes, hasEndClip, removeEndClip, withEndClip, type EndClipId } from "./endClip";
import type { StudioProject } from "./model";

type Group = "phone" | "pitch" | "numbers" | "lists" | "chat" | "words" | "board";
const GROUPS: Group[] = ["phone", "pitch", "numbers", "lists", "chat", "words", "board"];
const GROUP_LABEL: Record<Group, () => string> = {
  phone: () => t("Handy mit der Seite"),
  pitch: () => t("Suchleiste, eine Szene"),
  numbers: () => t("Zahlen"),
  lists: () => t("Listen und Tabellen"),
  chat: () => t("Gespräch und Suche"),
  words: () => t("Schlagworte"),
  board: () => t("Mit Brett"),
};

/** Which group an outro belongs to, from what its lead scene shows. */
export function outroGroup(id: EndClipId): Group {
  const lead = endClipScenes(id, "en")[0];
  if (lead.phone) return "phone";
  if (lead.card === "pitch") return "pitch";
  switch (lead.card) {
    case "ring":
    case "stat":
    case "graph":
      return "numbers";
    case "bars":
    case "table":
    case "list":
      return "lists";
    case "search":
    case "chat":
      return "chat";
    case "strike":
    case "split":
    case "ticker":
      return "words";
    default:
      return "board";
  }
}

const seconds = (id: EndClipId) => Math.round(endClipScenes(id, "en").reduce((a, s) => a + s.duration, 0) * 10) / 10;

export function OutroGallery({ project, onChange, onClose }: { project: StudioProject; onChange: (p: StudioProject) => void; onClose: () => void }) {
  const [group, setGroup] = useState<Group | "all">("phone");
  const now = currentEndClip(project);
  const shown = END_CLIP_IDS.filter((id) => group === "all" || outroGroup(id) === group);
  return (
    <div class="studio-modal" role="dialog" aria-modal="true" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div class="studio-modal-card wide outros">
        <h3>{t("Outros zum Einfügen")}</h3>
        <p class="studio-hint">{t("Ein Klick hängt den Outro ans Ende des Videos: ein Beispiel aus der App, danach die Adresse. Ein vorheriger Outro wird ersetzt. Rückgängig geht mit Strg+Z. Die Outros „Suchleiste“ sind eine einzige Szene ohne Schnitt, die anderen zeigen erst eine Karte und dann die Adresse.")}</p>
        <div class="outro-groups" role="tablist">
          {(["all", ...GROUPS] as (Group | "all")[]).map((g) => (
            <button key={g} role="tab" aria-selected={group === g} class={`btn ${group === g ? "primary" : "ghost"}`} onClick={() => setGroup(g)}>
              {g === "all" ? t("Alle ({n})", { n: END_CLIP_IDS.length }) : GROUP_LABEL[g]()}
            </button>
          ))}
        </div>
        <div class="studio-templates outro-grid">
          {shown.map((id) => (
            <button key={id} class={now === id ? "on" : ""} onClick={() => onChange(withEndClip(project, id))}>
              <b>{END_CLIP_LABEL[id]()}</b>
              <span>{`${GROUP_LABEL[outroGroup(id)]()} · ${seconds(id).toFixed(1)} s${now === id ? ` · ${t("eingefügt")}` : ""}`}</span>
            </button>
          ))}
        </div>
        <div class="studio-modal-actions">
          <button class="btn ghost" disabled={!hasEndClip(project)} onClick={() => onChange(removeEndClip(project))}>
            {t("Outro entfernen")}
          </button>
          <button class="btn primary" onClick={onClose}>
            {t("Fertig")}
          </button>
        </div>
      </div>
    </div>
  );
}
