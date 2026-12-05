// The "KI & Check" tab: edit by typing (rules first, the AI editor for the
// rest), the Video-Check with one-click fixes, and the AI review of a contact
// sheet. With a key on the server the AI runs right here; without one every
// AI step becomes "copy this prompt, paste the answer back".
import { useEffect, useMemo, useState } from "preact/hooks";

import { t } from "../../i18n";
import { adminAi, adminAiStatus } from "../../app/adminApi";
import { applyEditAnswer, buildEditPrompt, buildReviewPrompt, parseReview, type ReviewNote } from "./aiEdit";
import { commandIdeas, runCommand } from "./commands";
import type { StudioProject } from "./model";
import type { Timeline } from "./timeline";
import { applyAllFixes, applyFix, checkVideo, type CheckIssue, type CheckLevel } from "./videoCheck";

export interface ContactSheet {
  /** JPEG, base64 without the data: prefix. */
  data: string;
  times: { t: number; scene: number }[];
}

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

const LEVEL_LABEL: Record<CheckLevel, () => string> = { fix: () => t("Muss"), warn: () => t("Sollte"), tip: () => t("Tipp") };

type Outcome = { kind: "rule" | "ai"; lines: string[]; problems: string[] } | { kind: "error"; text: string };
type Manual = { mode: "edit" | "review"; prompt: string; answer: string; wish: string };

export function AiPanel(p: {
  project: StudioProject;
  timeline: Timeline;
  onProject: (next: StudioProject) => void;
  onScene: (index: number) => void;
  renderSheet: () => Promise<ContactSheet | null>;
}) {
  const { project, timeline } = p;
  const [wish, setWish] = useState("");
  const [busy, setBusy] = useState<"" | "edit" | "review">("");
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [server, setServer] = useState<"unknown" | "on" | "off">("unknown");
  const [manual, setManual] = useState<Manual | null>(null);
  const [notes, setNotes] = useState<ReviewNote[] | null>(null);
  const [copied, setCopied] = useState(false);
  const issues = useMemo(() => checkVideo(project, timeline), [project, timeline]);
  const fixable = issues.filter((x) => x.fix).length;

  useEffect(() => {
    let live = true;
    void adminAiStatus().then((r) => live && setServer(r.ok && r.stats.configured ? "on" : "off"));
    return () => {
      live = false;
    };
  }, []);

  const failText = (reason: string, detail?: string) =>
    reason === "unconfigured" ? t("Auf dem Server ist kein KI-Schlüssel hinterlegt.") : reason === "unauthorized" ? t("Die Anmeldung ist abgelaufen. Öffne das Studio neu.") : t("Die KI hat nicht geantwortet ({detail}).", { detail: detail ?? "?" });

  const takeEdit = (answer: string) => {
    const r = applyEditAnswer(project, answer);
    if ("error" in r) {
      setOutcome({ kind: "error", text: t("In der Antwort steht kein gültiges Änderungs-JSON. Frag die KI noch einmal nach dem Format.") });
      return false;
    }
    if (!r.applied) {
      setOutcome({ kind: "error", text: t("Die KI hat nichts geändert.") });
      return false;
    }
    p.onProject(r.project);
    setOutcome({ kind: "ai", lines: r.summary.length ? r.summary : [t("{n} Änderungen übernommen.", { n: r.applied })], problems: r.problems });
    return true;
  };

  /** Rules first; what they do not cover goes to the AI editor. */
  const run = async (text: string, forceAi = false) => {
    const w = text.trim();
    if (!w || busy) return;
    setOutcome(null);
    setManual(null);
    const local = forceAi ? null : runCommand(w, project);
    if (local) {
      p.onProject(local.project);
      setOutcome({ kind: "rule", lines: local.changes, problems: [] });
      return;
    }
    const prompt = buildEditPrompt(project, w, issues);
    if (server !== "on") {
      setManual({ mode: "edit", prompt, answer: "", wish: w });
      return;
    }
    setBusy("edit");
    const r = await adminAi(prompt, [], "medium");
    setBusy("");
    if (r.ok) takeEdit(r.stats.text);
    else if (r.reason === "unconfigured") setManual({ mode: "edit", prompt, answer: "", wish: w });
    else setOutcome({ kind: "error", text: failText(r.reason, r.detail) });
  };

  const review = async () => {
    if (busy) return;
    setNotes(null);
    setOutcome(null);
    setBusy("review");
    const sheet = await p.renderSheet();
    if (!sheet) {
      setBusy("");
      setOutcome({ kind: "error", text: t("Der Kontaktabzug konnte nicht gezeichnet werden.") });
      return;
    }
    const prompt = buildReviewPrompt(project, sheet.times, issues);
    if (server !== "on") {
      setBusy("");
      // Without a server key: the sheet is saved, the prompt copied by hand, the answer pasted back.
      const a = document.createElement("a");
      a.href = `data:image/jpeg;base64,${sheet.data}`;
      a.download = "kontaktabzug.jpg";
      a.click();
      setManual({ mode: "review", prompt, answer: "", wish: "" });
      return;
    }
    const r = await adminAi(prompt, [{ data: sheet.data, media_type: "image/jpeg" }], "medium");
    setBusy("");
    if (!r.ok) return setOutcome({ kind: "error", text: failText(r.reason, r.detail) });
    const list = parseReview(r.stats.text);
    if (!list) setOutcome({ kind: "error", text: t("Die Antwort der KI ließ sich nicht lesen.") });
    else setNotes(list);
  };

  const takeManual = () => {
    if (!manual) return;
    if (manual.mode === "edit") {
      if (takeEdit(manual.answer)) setManual(null);
      return;
    }
    const list = parseReview(manual.answer);
    if (!list) return setOutcome({ kind: "error", text: t("Die Antwort der KI ließ sich nicht lesen.") });
    setNotes(list);
    setManual(null);
  };

  const fixOne = (x: CheckIssue) => p.onProject(applyFix(project, x, timeline));

  return (
    <div class="studio-form ai-panel">
      <section class="ai-ask">
        <label class="ai-label" for="ai-wish">
          {t("Was soll sich ändern?")}
        </label>
        <textarea
          id="ai-wish"
          rows={2}
          value={wish}
          placeholder={t("z. B. „schneller und wärmer“ oder „mach den Hook neugieriger“")}
          onInput={(e) => setWish(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void run(wish);
            }
          }}
        />
        <div class="ai-actions">
          <button class="btn primary" disabled={!wish.trim() || !!busy} onClick={() => void run(wish)}>
            {busy === "edit" ? t("KI arbeitet …") : t("Ändern")}
          </button>
          <button class="btn ghost" disabled={!wish.trim() || !!busy} onClick={() => void run(wish, true)} title={t("Ohne Schnellbefehle direkt an die KI")}>
            {t("Nur mit KI")}
          </button>
        </div>
        <div class="studio-speed wrap studio-presets ai-chips">
          {commandIdeas().map((c) => (
            <button key={c} disabled={!!busy} onClick={() => (setWish(c), void run(c))}>
              {c}
            </button>
          ))}
        </div>
        <p class="studio-hint">
          {server === "on"
            ? t("Kurze Wünsche erledigt das Studio sofort. Alles andere macht die KI auf dem Server und ändert nur, was du sagst. Rückgängig mit Strg+Z.")
            : t("Kurze Wünsche erledigt das Studio sofort. Für alles andere bekommst du einen Prompt für ChatGPT, Claude oder Gemini. Mit ANTHROPIC_API_KEY in Vercel läuft die KI direkt hier.")}
        </p>
      </section>

      {outcome && (
        <section class={`ai-outcome ${outcome.kind}`} role="status">
          {outcome.kind === "error" ? (
            <p>{outcome.text}</p>
          ) : (
            <>
              <b>{outcome.kind === "rule" ? t("Sofort geändert") : t("Von der KI geändert")}</b>
              <ul>
                {outcome.lines.map((l, i) => (
                  <li key={i}>{l}</li>
                ))}
              </ul>
              {outcome.problems.length > 0 && <p class="studio-hint bad">{t("Nicht übernommen oder zu prüfen: {list}", { list: outcome.problems.join(", ") })}</p>}
            </>
          )}
        </section>
      )}

      {manual && (
        <section class="ai-manual">
          <b>{manual.mode === "edit" ? t("Mit deiner KI ändern") : t("Review mit deiner KI")}</b>
          <p class="studio-hint">
            {manual.mode === "edit"
              ? t("1. Prompt kopieren und in ChatGPT, Claude oder Gemini einfügen. 2. Die Antwort hier einfügen.")
              : t("1. Der Kontaktabzug wurde heruntergeladen: häng ihn in deinem KI-Chat an. 2. Prompt kopieren und einfügen. 3. Die Antwort hier einfügen.")}
          </p>
          <div class="ai-actions">
            <button
              class="btn ghost"
              onClick={() =>
                void copy(manual.prompt).then((ok) => {
                  if (!ok) return;
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 1500);
                })
              }
            >
              {copied ? t("Kopiert") : t("Prompt kopieren")}
            </button>
          </div>
          <textarea rows={5} value={manual.answer} placeholder={t("Antwort der KI hier einfügen")} onInput={(e) => setManual({ ...manual, answer: e.currentTarget.value })} />
          <div class="ai-actions">
            <button class="btn primary" disabled={!manual.answer.trim()} onClick={takeManual}>
              {t("Antwort übernehmen")}
            </button>
            <button class="btn ghost" onClick={() => setManual(null)}>
              {t("Abbrechen")}
            </button>
          </div>
        </section>
      )}

      <section class="ai-check">
        <div class="ai-check-head">
          <b>{t("Video-Check")}</b>
          <span class="studio-hint">{issues.length ? t("{n} Hinweise", { n: issues.length }) : t("Alles in Ordnung")}</span>
          {fixable > 1 && (
            <button class="btn ghost" onClick={() => p.onProject(applyAllFixes(project))}>
              {t("Alles Automatische korrigieren")}
            </button>
          )}
        </div>
        {issues.length === 0 && <p class="studio-hint">{t("Lesezeit, Länge, Ton, Übergänge und deine Regeln sind eingehalten.")}</p>}
        <ul class="ai-issues">
          {issues.map((x) => (
            <li key={x.id} class={`ai-issue ${x.level}`}>
              <span class={`ai-level ${x.level}`}>{LEVEL_LABEL[x.level]()}</span>
              <button class="ai-issue-text" onClick={() => x.scene !== undefined && p.onScene(x.scene)} disabled={x.scene === undefined}>
                {x.text}
              </button>
              <span class="ai-issue-actions">
                {x.fix && (
                  <button class="btn ghost" onClick={() => fixOne(x)}>
                    {t("Korrigieren")}
                  </button>
                )}
                {x.ai && (
                  <button class="btn ghost" disabled={!!busy} onClick={() => (setWish(x.ai!), void run(x.ai!, true))}>
                    {t("Mit KI")}
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section class="ai-review">
        <div class="ai-check-head">
          <b>{t("KI-Review")}</b>
          <button class="btn ghost" disabled={!!busy} onClick={() => void review()}>
            {busy === "review" ? t("KI schaut zu …") : t("Video ansehen lassen")}
          </button>
        </div>
        <p class="studio-hint">{t("Das Studio zeichnet einen Kontaktabzug (zwei Bilder pro Szene). Die KI sieht ihn wie ein strenger Regisseur und schreibt die wichtigsten Punkte auf, jeden mit einem Knopf zum Umsetzen.")}</p>
        {notes && notes.length === 0 && <p class="studio-hint">{t("Die KI hat nichts Wichtiges gefunden.")}</p>}
        {notes && notes.length > 0 && (
          <ul class="ai-issues">
            {notes.map((n, i) => (
              <li key={i} class={`ai-issue ${n.level === "P0" ? "fix" : n.level === "P1" ? "warn" : "tip"}`}>
                <span class={`ai-level ${n.level === "P0" ? "fix" : n.level === "P1" ? "warn" : "tip"}`}>{n.level}</span>
                <button class="ai-issue-text" onClick={() => n.scene !== null && n.scene >= 0 && p.onScene(n.scene)}>
                  {n.problem}
                  {n.change && <span class="studio-hint"> → {n.change}</span>}
                </button>
                <span class="ai-issue-actions">
                  <button class="btn ghost" disabled={!!busy} onClick={() => (setWish(n.wish), void run(n.wish, true))}>
                    {t("Umsetzen")}
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
