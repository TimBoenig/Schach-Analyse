// The "Edit" tab: everything that makes a short TikTok/Reels/Shorts edit work, in one place:
// shorten it (hook, middle, outro), curiosity hooks for the top edge, caption with a
// comment question, export tips. German and English side by side, because the same
// clip can be posted in both languages.
import { useMemo, useState } from "preact/hooks";

import { t, studioLang, LANG_NAMES, type Lang } from "../../i18n";
import { currentEndClip, END_CLIP_IDS, END_CLIP_LABEL, hasEndClip, nextEndClip, removeEndClip, withEndClip, type EndClipId } from "./endClip";
import { addResultFirst, canTighten, captionKit, EDIT_TARGET_SECONDS, endOnClimax, hasOutro, hasResultFirst, hookIdeas, hookStamps, keyMoveLabel, removeResultFirst, tightenEdit } from "./editTools";
import type { StudioProject } from "./model";
import { compile } from "./timeline";

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function EditHelp({ project, onProject, onFirstTitle }: { project: StudioProject; onProject: (p: StudioProject) => void; onFirstTitle: (title: string) => void }) {
  const [lang, setLang] = useState<Lang>(studioLang());
  const [done, setDone] = useState<string[]>([]);
  const [copied, setCopied] = useState("");
  const seconds = useMemo(() => Math.round(compile(project).total * 10) / 10, [project]);
  const key = useMemo(() => keyMoveLabel(project), [project]);
  const hook = project.scenes[0]?.title ?? "";
  const kit = captionKit(lang, key, hook);
  const [lo, hi] = EDIT_TARGET_SECONDS;
  const long = seconds > hi + 2;
  const copyText = async (id: string, text: string) => {
    if (await copy(text)) {
      setCopied(id);
      window.setTimeout(() => setCopied(""), 1500);
    }
  };
  const brandless = project.video.brandless;
  const setBrandless = (off: boolean) => onProject({ ...project, video: { ...project.video, brandless: off, brand: !off, watermark: !off } });
  const musicOff = project.video.music === "none";

  return (
    <div class="studio-form edit-help">
      <div class="segmented studio-seg" role="group" aria-label={t("Sprache der Vorschläge")}>
        {(["de", "en"] as Lang[]).map((l) => (
          <button key={l} class={l === lang ? "active" : ""} aria-pressed={l === lang} onClick={() => setLang(l)}>
            {LANG_NAMES[l]}
          </button>
        ))}
      </div>

      <section class="edit-help-mark">
        <div>
          <b>{t("Wasserzeichen")}</b>
          <span class="studio-hint">{brandless ? t("Kein Logo, Name oder Link im Video.") : t("Logo, Name und Link sind im Video.")}</span>
        </div>
        <div class="segmented studio-seg" role="group" aria-label={t("Wasserzeichen")}>
          {[true, false].map((off) => (
            <button key={String(off)} class={brandless === off ? "active" : ""} aria-pressed={brandless === off} onClick={() => setBrandless(off)}>
              {off ? t("Aus") : t("An")}
            </button>
          ))}
        </div>
      </section>

      <details class="edit-help-block" open>
        <summary>{t("Kürzer und dichter")}</summary>
        <p class="studio-hint">
          {t("Dein Edit ist {s} s lang, ideal sind {lo} bis {hi} s.", { s: seconds, lo, hi })} {long && <b class="bad">{t("Das ist lang für TikTok und Shorts.")}</b>}
        </p>
        <p class="studio-hint">{t("Die Funktion startet direkt in der kritischen Stellung (ohne Text, damit der Edit überall auf der Welt funktioniert), strafft die Schlagfolge zwischen Opfer und Matt auf etwa 4 Sekunden und macht den Abspann zu einem kurzen Overlay über dem zersplitterten Brett. Danach beginnt das Video von vorn.")}</p>
        <button
          class="btn primary"
          disabled={!canTighten(project)}
          onClick={() => {
            const r = tightenEdit(project, { lang });
            onProject(r.project);
            setDone(r.changes.length ? [...r.changes, t("Jetzt {s} Sekunden.", { s: Math.round(r.seconds * 10) / 10 })] : [t("Schon kurz und dicht, nichts zu ändern.")]);
          }}
        >
          {t("Edit straffen")}
        </button>
        {done.length > 0 && (
          <ul class="studio-hint">
            {done.map((d) => (
              <li key={d}>{d}</li>
            ))}
          </ul>
        )}
      </details>

      <details class="edit-help-block">
        <summary>{t("Einstieg und Ende")}</summary>
        <p class="studio-hint">{t("„Ergebnis zuerst“ zeigt in der ersten Sekunde den Höhepunkt mit Stempel („How did this happen?“), danach springt das Video zurück. Ohne Abspann endet das Video auf der Pointe und läuft nahtlos von vorn.")}</p>
        <div class="edit-help-row">
          <button
            class={`btn ${hasResultFirst(project) ? "primary" : "ghost"}`}
            aria-pressed={hasResultFirst(project)}
            onClick={() => {
              const next = hasResultFirst(project) ? removeResultFirst(project) : addResultFirst(project);
              if (next) onProject(next);
            }}
          >
            {t("Ergebnis zuerst")}
          </button>
          <button class="btn ghost" disabled={!hasOutro(project)} onClick={() => onProject(endOnClimax(project))}>
            {hasOutro(project) ? t("Abspann weg (Loop)") : t("Endet schon auf der Pointe")}
          </button>
          <button class="btn ghost" onClick={() => onProject(withEndClip(project, hasEndClip(project) ? nextEndClip(project) : "auto"))} title={t("3 bis 4 Sekunden am Ende: ein Beispiel aus der App, danach die Adresse")}>
            {hasEndClip(project) ? t("Anderer Schlussclip") : t("Schlussclip anhängen")}
          </button>
          <button class="btn ghost" onClick={() => onProject(withEndClip(project, "random"))} title={t("Bei jedem Video ein anderer Schlussclip, zufällig gewählt")}>
            {t("Zufälliger Schlussclip")}
          </button>
          <select
            value={currentEndClip(project) ?? ""}
            onChange={(e) => e.currentTarget.value && onProject(withEndClip(project, e.currentTarget.value as EndClipId))}
            aria-label={t("Schlussclip wählen")}
          >
            <option value="">{t("Schlussclip wählen")}</option>
            {END_CLIP_IDS.map((id) => (
              <option key={id} value={id}>
                {END_CLIP_LABEL[id]()}
              </option>
            ))}
          </select>
          <button class="btn ghost" disabled={!hasEndClip(project)} onClick={() => onProject(removeEndClip(project))}>
            {t("Schlussclip entfernen")}
          </button>
        </div>
      </details>

      <details class="edit-help-block">
        <summary>{t("Hook-Text oben im Rand")}</summary>
        <p class="studio-hint">{t("Ein Text in den ersten zwei Sekunden holt auch Zuschauer ab, die kaum Schach spielen. Ein Klick setzt ihn als Text der ersten Szene.")}</p>
        <ul class="edit-help-list">
          {[...hookStamps(lang).map((text) => ({ text, kind: "stamp" })), ...hookIdeas(lang)].map((h) => (
            <li key={h.text}>
              <span>{h.text}</span>
              <button class="btn ghost" onClick={() => onFirstTitle(h.text)} aria-pressed={hook === h.text}>
                {hook === h.text ? t("Gesetzt") : t("Als Hook")}
              </button>
            </li>
          ))}
        </ul>
      </details>

      <details class="edit-help-block">
        <summary>{t("Caption und Kommentar-Frage")}</summary>
        <p class="studio-hint">{t("Eine konkrete Frage in der Caption oder als angepinnter Kommentar provoziert Antworten und Korrekturen.")}</p>
        <label class="studio-field">
          <textarea readOnly rows={6} value={kit.caption} />
        </label>
        <div class="edit-help-row">
          <button class="btn ghost" onClick={() => void copyText("caption", kit.caption)}>
            {copied === "caption" ? t("Kopiert") : t("Caption kopieren")}
          </button>
          <button class="btn ghost" onClick={() => void copyText("question", kit.question)}>
            {copied === "question" ? t("Kopiert") : t("Nur die Frage kopieren")}
          </button>
        </div>
      </details>

      <details class="edit-help-block">
        <summary>{t("Export und Reichweite")}</summary>
        <label class="studio-toggle">
          <input type="checkbox" checked={musicOff} onChange={() => onProject({ ...project, video: { ...project.video, music: musicOff ? "generated" : "none" } })} />
          <span class="studio-switch" aria-hidden="true" />
          <span>{t("Nur Effekt-Töne exportieren (Musik aus, für Trend-Audio)")}</span>
        </label>
        <ul class="edit-help-tips">
          {kit.tips.map((tip) => (
            <li key={tip.title}>
              <b>{tip.title}</b>
              <span class="studio-hint">{tip.text}</span>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
