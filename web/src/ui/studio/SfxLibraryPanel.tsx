// The sound-effect library in the editor (Video tab): upload a whole folder of effects once, find one by category or name,
// listen to it, put it on the current second, or let the studio place fitting ones across the video (and the AI too, if allowed).
// Storage, categories and placement: sfxLibrary.ts.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";

import { t } from "../../i18n";
import type { StudioAudio } from "./audio";
import { loadSfxClip } from "./audioStore";
import { newId, type StudioProject } from "./model";
import type { SfxCue } from "./sfx";
import {
  addSfxFiles,
  aiMayUse,
  autoPlan,
  clearSfxLibrary,
  filterSfx,
  moveSfx,
  renameSfxFolder,
  sfxAdapter,
  loadSfxLibrary,
  placeCues,
  removeSfx,
  setAiMayUse,
  SFX_EVENT,
  tagCounts,
  updateSfx,
  withAutoCues,
  type LibrarySfx,
} from "./sfxLibrary";
import { Section } from "./studioUi";
import { DiskBar, FolderBar, FolderSelect, useEmptyFolders } from "./LibFolders";
import { allFolders } from "./libFolders";
import type { Timeline } from "./timeline";

const CATEGORY_LABEL: Record<string, () => string> = {
  whoosh: () => t("Wusch"),
  impact: () => t("Einschlag"),
  stamp: () => t("Stempel"),
  click: () => t("Klick"),
  pop: () => t("Plopp"),
  ding: () => t("Ding"),
  success: () => t("Erfolg"),
  error: () => t("Fehler"),
  riser: () => t("Anstieg"),
  sparkle: () => t("Glitzern"),
  glitch: () => t("Glitch"),
  shatter: () => t("Zerbrechen"),
};
const label = (tag: string) => CATEGORY_LABEL[tag]?.() ?? tag;

const r2 = (x: number) => Math.round(x * 100) / 100;
const SHOWN = 60;

export function useSfxLibrary(): LibrarySfx[] | null {
  const [list, setList] = useState<LibrarySfx[] | null>(null);
  useEffect(() => {
    const load = () =>
      void loadSfxLibrary()
        .then(setList)
        .catch(() => setList([]));
    load();
    window.addEventListener(SFX_EVENT, load);
    return () => window.removeEventListener(SFX_EVENT, load);
  }, []);
  return list;
}

export function SfxLibraryPanel({ project, timeline, time, audio, onChange }: { project: StudioProject; timeline: Timeline; time: number; audio: () => StudioAudio; onChange: (sfx: SfxCue[]) => void }) {
  const list = useSfxLibrary();
  const [q, setQ] = useState("");
  const [tag, setTag] = useState<string | null>(null);
  const [fav, setFav] = useState(false);
  const [note, setNote] = useState("");
  const [progress, setProgress] = useState<{ done: number; total: number; name: string } | null>(null);
  const [ai, setAi] = useState(aiMayUse());
  const [more, setMore] = useState(SHOWN);
  const [cur, setCur] = useState<string | null>(null);
  const [empties, setEmpties] = useEmptyFolders("sfx");
  const cancel = useRef(false);
  const folder = useRef<HTMLInputElement>(null);
  const files = useRef<HTMLInputElement>(null);
  const cues = project.sfx ?? [];

  const shown = useMemo(() => filterSfx(list ?? [], { q, tag, fav, folder: cur }), [list, q, tag, fav, cur])
  const folders = useMemo(() => allFolders(list ?? [], empties), [list, empties]);
  const tags = useMemo(() => tagCounts(list ?? []), [list]);
  const untagged = (list ?? []).filter((s) => !s.tags.length).length;

  const upload = async (picked: FileList | null) => {
    const arr = [...(picked ?? [])];
    if (folder.current) folder.current.value = "";
    if (files.current) files.current.value = "";
    if (!arr.length) return;
    cancel.current = false;
    setNote("");
    setProgress({ done: 0, total: arr.length, name: "" });
    const res = await addSfxFiles(
      arr,
      (d) => audio().decode(d),
      (done, total, name) => setProgress({ done, total, name }),
      () => cancel.current,
      { into: cur ?? "" },
    );
    setProgress(null);
    const parts = [t("{n} Effekte hinzugefügt.", { n: res.added.length })];
    if (res.skipped.length) parts.push(t("{n} waren schon da.", { n: res.skipped.length }));
    if (res.tooLong.length) parts.push(t("{n} sind zu lang oder zu groß für einen Effekt (höchstens 20 Sekunden, 8 MB).", { n: res.tooLong.length }));
    if (res.failed.length) parts.push(t("{n} ließen sich nicht lesen.", { n: res.failed.length }));
    setNote(parts.join(" "));
  };

  const listen = async (s: LibrarySfx) => {
    const blob = await loadSfxClip(s.id);
    if (!blob) return setNote(t("Diese Datei liegt nicht mehr in diesem Browser."));
    const a = audio();
    const buf = await a.decode(await blob.arrayBuffer()).catch(() => null);
    if (!buf) return setNote(t("Diese Datei ließ sich nicht abspielen."));
    const ctx = a.ctx as AudioContext;
    void ctx.resume?.();
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    src.start();
  };

  const put = (s: LibrarySfx) => onChange([...cues, { id: newId("x"), at: r2(Math.max(0, time)), kind: "file" as const, file: s.id, name: s.name.slice(0, 60), volume: 1 }].sort((a, b) => a.at - b.at));

  const auto = () => {
    const placed = placeCues(timeline, list ?? [], autoPlan(timeline), { seed: Date.now() });
    onChange(withAutoCues(cues, placed));
    setNote(placed.length ? t("{n} Effekte gesetzt. Von Hand gesetzte bleiben, alles Automatische kannst du unten einzeln ändern.", { n: placed.length }) : t("In diesem Video gibt es keine passende Stelle."));
  };
  const dropAuto = () => onChange(cues.filter((c) => !c.auto));
  const autoCount = cues.filter((c) => c.auto).length;

  const toggleTag = (s: LibrarySfx, tg: string) => void updateSfx({ ...s, tags: s.tags.includes(tg) ? s.tags.filter((x) => x !== tg) : [...s.tags, tg] });
  const total = list?.length ?? 0;

  return (
    <Section id="sfxlib" title={t("Soundeffekt-Bibliothek")} summary={total ? t("{n} Effekte", { n: total }) : t("leer")}>
      <p class="studio-hint">{t("Lade einen ganzen Ordner mit Soundeffekten hoch. Sie bleiben in diesem Browser gespeichert und sind nach Name und Ordner in Arten sortiert (Wusch, Einschlag, Klick ...).")}</p>
      <div class="studio-modal-actions">
        <button class="btn primary" disabled={!!progress} onClick={() => folder.current?.click()}>
          {t("Ordner hochladen")}
        </button>
        <button class="btn" disabled={!!progress} onClick={() => files.current?.click()}>
          {t("Dateien wählen")}
        </button>
        {/* webkitdirectory is not in the typings; every desktop browser reads it, phones fall back to single files. */}
        <input ref={folder} type="file" multiple hidden {...({ webkitdirectory: "", directory: "" } as Record<string, string>)} onChange={(e) => void upload(e.currentTarget.files)} />
        <input ref={files} type="file" accept="audio/*" multiple hidden onChange={(e) => void upload(e.currentTarget.files)} />
        {total > 0 && (
          <button
            class="btn ghost"
            disabled={!!progress}
            onClick={() => {
              if (window.confirm(t("Alle {n} Effekte aus der Bibliothek im Browser löschen? Kopien auf deinem Computer bleiben.", { n: total }))) void clearSfxLibrary();
            }}
          >
            {t("Bibliothek leeren")}
          </button>
        )}
      </div>
      {progress && (
        <div class="sndlib-progress">
          <div class="studio-bar">
            <i style={{ width: `${(progress.done / Math.max(1, progress.total)) * 100}%` }} />
          </div>
          <small class="muted">{t("{done} von {total}: {name}", { done: progress.done, total: progress.total, name: progress.name })}</small>
          <button class="btn ghost small" onClick={() => (cancel.current = true)}>
            {t("Abbrechen")}
          </button>
        </div>
      )}
      <DiskBar adapter={sfxAdapter} />
      {note && <p class="studio-hint">{note}</p>}

      {total > 0 && (
        <>
          <FolderBar kind="sfx" items={list ?? []} empties={empties} setEmpties={setEmpties} current={cur} onOpen={(f) => (setCur(f), setMore(SHOWN))} onRename={renameSfxFolder} />
          <div class="studio-modal-actions">
            <button class="btn primary" onClick={auto}>
              {t("Effekte automatisch setzen")}
            </button>
            {autoCount > 0 && (
              <button class="btn ghost" onClick={dropAuto}>
                {t("Automatische entfernen ({n})", { n: autoCount })}
              </button>
            )}
          </div>
          <label>
            <input
              type="checkbox"
              checked={ai}
              onChange={(e) => {
                setAi(e.currentTarget.checked);
                setAiMayUse(e.currentTarget.checked);
              }}
            />
            <span>{t("Die KI darf die Bibliothek nutzen (der KI-Import setzt dann passende Effekte)")}</span>
          </label>

          <input class="sndlib-search" type="search" placeholder={t("Suchen …")} value={q} onInput={(e) => (setQ(e.currentTarget.value), setMore(SHOWN))} />
          <div class="studio-speed wrap">
            <button class={fav ? "on" : ""} onClick={() => setFav(!fav)}>
              {t("Favoriten")}
            </button>
            {tags.map((c) => (
              <button key={c.tag} class={tag === c.tag ? "on" : ""} onClick={() => (setTag(tag === c.tag ? null : c.tag), setMore(SHOWN))}>
                {label(c.tag)} {c.n}
              </button>
            ))}
          </div>
          {untagged > 0 && <p class="studio-hint">{t("{n} Effekte haben keine erkannte Art. Gib ihnen unten eine, damit die Automatik sie findet.", { n: untagged })}</p>}
          <ul class="ql-engage-list">
            {shown.slice(0, more).map((s) => (
              <li key={s.id}>
                <div class="ql-engage-head">
                  <b title={s.folder ? `${s.folder} / ${s.name}` : s.name}>{s.name}</b>
                  <span class="faint small">{s.dur.toFixed(1)} s</span>
                  <button class="btn ghost small" onClick={() => void listen(s)} aria-label={t("Anhören")}>
                    ▶
                  </button>
                  <FolderSelect folders={folders} value={s.folder} onMove={(f) => void moveSfx([s.id], f)} />
                  <button class="btn ghost small" onClick={() => put(s)} title={t("Auf die Abspielposition legen")}>
                    {t("Einfügen")}
                  </button>
                  <button class={`btn ghost small ${s.fav ? "on" : ""}`} onClick={() => void updateSfx({ ...s, fav: !s.fav })} aria-label={t("Favorit")} aria-pressed={s.fav}>
                    {s.fav ? "★" : "☆"}
                  </button>
                  <button class="btn ghost small" onClick={() => void removeSfx(s.id)} aria-label={t("Entfernen")}>
                    ✕
                  </button>
                </div>
                <div class="studio-speed wrap">
                  {Object.keys(CATEGORY_LABEL).map((tg) => (
                    <button key={tg} class={s.tags.includes(tg) ? "on" : ""} onClick={() => toggleTag(s, tg)} aria-pressed={s.tags.includes(tg)}>
                      {label(tg)}
                    </button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
          {shown.length === 0 && <p class="studio-hint">{t("Nichts gefunden.")}</p>}
          {shown.length > more && (
            <button class="btn ghost" onClick={() => setMore(more + SHOWN)}>
              {t("Mehr anzeigen ({n} weitere)", { n: shown.length - more })}
            </button>
          )}
        </>
      )}
    </Section>
  );
}
