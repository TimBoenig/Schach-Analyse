// The media library panel ("Projektdateien"): import films, sound files and
// pictures (button or drop them on the panel), see them as thumbnails or as a
// detail list, filter by video, audio and picture, search by name and tag,
// sort, put them into folders, preview them, trim a part out of a file, look at
// their properties, and put them on the timeline at the playhead (or drag them
// onto it). Everything stays in this browser for every project.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";

import { t } from "../../../i18n";
import { FolderBar, FolderSelect, useEmptyFolders } from "../LibFolders";
import { allFolders } from "../libFolders";
import { newId, type StudioProject } from "../model";
import {
  addMediaFiles,
  addToTimeline,
  kindCounts,
  lengthOf,
  loadMediaLibrary,
  makePart,
  MEDIA_EVENT,
  MEDIA_KIND_LABEL,
  MEDIA_KINDS,
  MEDIA_SORT_LABEL,
  MEDIA_SORTS,
  moveMedia,
  parseMediaTags,
  removeMedia,
  renameMediaFolder,
  savePart,
  sortMedia,
  filterMedia,
  timecode,
  touchMedia,
  updateMedia,
  usedFiles,
  fileIdOf,
  type MediaItem,
  type MediaKind,
  type MediaSort,
} from "./mediaLibrary";
import { probeFile } from "./probe";
import { useContextMenu, type MenuItem } from "../ContextMenu";
import { TrimDialog } from "./TrimDialog";

/** Drag data type: the timeline accepts a library item dropped on a track. */
export const MEDIA_DRAG = "application/x-endgameking-media";

/** The library as a live list: loaded once, reloaded whenever any panel changes it. */
export function useMediaLibrary(): { list: MediaItem[] | null; reload: () => void } {
  const [list, setList] = useState<MediaItem[] | null>(null);
  const reload = () =>
    void loadMediaLibrary()
      .then(setList)
      .catch(() => setList([]));
  useEffect(() => {
    reload();
    window.addEventListener(MEDIA_EVENT, reload);
    return () => window.removeEventListener(MEDIA_EVENT, reload);
  }, []);
  return { list, reload };
}

const mb = (bytes: number) => (bytes >= 1e9 ? `${(bytes / 1e9).toFixed(2)} GB` : `${(bytes / 1e6).toFixed(1)} MB`);
const VIEW_KEY = "schach.media.view";
const ACCEPT = "video/*,audio/*,image/png,image/jpeg,image/gif,image/webp,image/avif,.mkv,.mov,.m4a,.flac,.opus";

/** Opens the system file picker for media files (used by the panel and by the menu action "Dateien importieren"). */
export function pickMediaFiles(onFiles: (files: File[]) => void): void {
  const input = document.createElement("input");
  input.type = "file";
  input.multiple = true;
  input.accept = ACCEPT;
  input.onchange = () => onFiles([...(input.files ?? [])]);
  input.click();
}

/** Imports files with progress; returns a short line for the panel. */
export async function importMedia(files: File[], folder: string, onProgress?: (done: number, total: number) => void): Promise<string> {
  const r = await addMediaFiles(
    files.map((file) => ({ file, folder: folder || ((file as File & { webkitRelativePath?: string }).webkitRelativePath ?? "").split("/").slice(0, -1).join("/") })),
    probeFile,
    () => newId("m"),
    onProgress,
  );
  const skipped = r.skipped.length ? t(" · {n} übersprungen: {list}", { n: r.skipped.length, list: r.skipped.slice(0, 3).map((s) => `${s.name} (${s.why})`).join(", ") }) : "";
  return t("{n} Dateien importiert", { n: r.added.length }) + skipped;
}

export function MediaLibraryPanel(p: { project: StudioProject; time: number; onChange: (fn: (p: StudioProject) => StudioProject) => void; onSeek?: (t: number) => void }) {
  const { list } = useMediaLibrary();
  const [kinds, setKinds] = useState<MediaKind[]>([]);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<MediaSort>("added");
  const [fav, setFav] = useState(false);
  const [folder, setFolder] = useState<string | null>(null);
  const [empties, setEmpties] = useEmptyFolders("media");
  const [view, setView] = useState<"grid" | "list">(() => (localStorage.getItem(VIEW_KEY) === "list" ? "list" : "grid"));
  const [sel, setSel] = useState<string | null>(null);
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null);
  const [note, setNote] = useState("");
  const [trim, setTrim] = useState<{ item: MediaItem; preview: boolean } | null>(null);
  const [props, setProps] = useState(false);
  const [over, setOver] = useState(false);
  const folderInput = useRef<HTMLInputElement>(null);

  const all = list ?? [];
  const shown = useMemo(() => sortMedia(filterMedia(all, { kinds, q, folder, fav }), sort), [all, kinds, q, folder, fav, sort]);
  const counts = useMemo(() => kindCounts(all), [all]);
  const used = usedFiles(p.project);
  const item = all.find((m) => m.id === sel) ?? null;

  const doImport = async (files: File[]) => {
    if (!files.length) return;
    setBusy({ done: 0, total: files.length });
    setNote("");
    try {
      setNote(await importMedia(files, folder ?? "", (done, total) => setBusy({ done, total })));
    } finally {
      setBusy(null);
    }
  };
  const place = (m: MediaItem, at = p.time) => {
    p.onChange((proj) => addToTimeline(proj, m, at, newId).project);
    void touchMedia([m.id]);
    setNote(t("„{name}“ liegt jetzt bei {time} auf der Zeitleiste.", { name: m.name, time: timecode(at) }));
  };
  const remove = (m: MediaItem) => {
    const parts = all.filter((x) => x.source === m.id).length;
    const inUse = used.has(fileIdOf(m)) && !m.source;
    const msg = inUse ? t("„{name}“ wird in diesem Video benutzt. Trotzdem löschen? Die Clips verschwinden dann aus der Zeitleiste.", { name: m.name }) : parts ? t("„{name}“ und seine {n} Teilclips löschen?", { name: m.name, n: parts }) : t("„{name}“ aus der Bibliothek löschen?", { name: m.name });
    if (!window.confirm(msg)) return;
    if (inUse) p.onChange((proj) => ({ ...proj, clips: (proj.clips ?? []).filter((c) => c.media !== m.id) }));
    void removeMedia(m.id);
    setSel(null);
  };
  const ctx = useContextMenu();
  const tileMenu = (m: MediaItem): MenuItem[] => (
    setSel(m.id),
    [
      { label: t("In die Zeitleiste"), desc: timecode(p.time), onClick: () => place(m) },
      { label: t("Vorschau"), onClick: () => setTrim({ item: m, preview: true }) },
      ...(m.kind !== "image" ? [{ label: t("Zuschneiden"), onClick: () => setTrim({ item: m, preview: false }) }] : []),
      { label: t("Eigenschaften"), onClick: () => setProps(true) },
      { label: m.fav ? t("Kein Favorit") : t("Favorit"), onClick: () => void updateMedia({ ...m, fav: !m.fav }) },
      { sep: true },
      { label: t("Löschen"), danger: true, onClick: () => remove(m) },
    ]
  );
  const toggleKind = (k: MediaKind) => setKinds((ks) => (ks.includes(k) ? ks.filter((x) => x !== k) : [...ks, k]));

  return (
    <div
      class={`mx-lib${over ? " over" : ""}`}
      onDragOver={(e) => {
        if (e.dataTransfer?.types.includes("Files")) {
          e.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false);
        if (!e.dataTransfer?.files.length) return;
        e.preventDefault();
        void doImport([...e.dataTransfer.files]);
      }}
    >
      <div class="mx-lib-head">
        <button class="btn primary small" onClick={() => pickMediaFiles((f) => void doImport(f))} disabled={!!busy}>
          {t("Dateien importieren")}
        </button>
        <button class="btn ghost small" onClick={() => folderInput.current?.click()} disabled={!!busy} title={t("Einen ganzen Ordner mit Unterordnern importieren")}>
          {t("Ordner importieren")}
        </button>
        <input ref={folderInput} type="file" hidden multiple {...({ webkitdirectory: "" } as Record<string, string>)} onChange={(e) => void doImport([...(e.currentTarget.files ?? [])])} />
        <div class="studio-speed mx-viewswitch">
          <button class={view === "grid" ? "on" : ""} onClick={() => (setView("grid"), localStorage.setItem(VIEW_KEY, "grid"))} title={t("Vorschaubilder")}>
            {t("Kacheln")}
          </button>
          <button class={view === "list" ? "on" : ""} onClick={() => (setView("list"), localStorage.setItem(VIEW_KEY, "list"))} title={t("Details")}>
            {t("Liste")}
          </button>
        </div>
      </div>
      {busy && (
        <div class="sndlib-progress">
          <span class="small muted">{t("Importiere {done} von {total} …", { done: busy.done + 1 > busy.total ? busy.total : busy.done + 1, total: busy.total })}</span>
          <div class="studio-bar">
            <span style={{ width: `${Math.round((busy.done / Math.max(1, busy.total)) * 100)}%` }} />
          </div>
        </div>
      )}
      {note && <p class="small muted mx-note">{note}</p>}

      <div class="mx-filters">
        <div class="studio-speed">
          {MEDIA_KINDS.map((k) => (
            <button key={k} class={kinds.includes(k) ? "on" : ""} onClick={() => toggleKind(k)} aria-pressed={kinds.includes(k)}>
              {MEDIA_KIND_LABEL[k]()} {counts[k]}
            </button>
          ))}
          <button class={fav ? "on" : ""} onClick={() => setFav(!fav)} aria-pressed={fav} title={t("Nur Favoriten")}>
            ★
          </button>
        </div>
        <input class="sndlib-search" type="search" value={q} onInput={(e) => setQ(e.currentTarget.value)} placeholder={t("Name oder Tag suchen")} aria-label={t("Suchen")} />
        <select value={sort} onChange={(e) => setSort(e.currentTarget.value as MediaSort)} aria-label={t("Sortieren")}>
          {MEDIA_SORTS.map((s) => (
            <option key={s} value={s}>
              {MEDIA_SORT_LABEL[s]()}
            </option>
          ))}
        </select>
      </div>

      <FolderBar kind="media" items={all} empties={empties} setEmpties={setEmpties} current={folder} onOpen={setFolder} onRename={renameMediaFolder} />

      {list === null ? (
        <p class="small muted">{t("Lädt …")}</p>
      ) : !all.length ? (
        <div class="sndlib-empty mx-empty">
          <p>{t("Noch keine eigenen Dateien.")}</p>
          <p class="small muted">{t("Zieh Videos, Musik, Sprachaufnahmen oder Bilder hierher oder tippe auf „Dateien importieren“. Sie bleiben in diesem Browser für alle Videos.")}</p>
        </div>
      ) : !shown.length ? (
        <p class="small muted">{t("Nichts passt zu diesem Filter.")}</p>
      ) : (
        <div class={view === "grid" ? "mx-grid" : "mx-list"} role="listbox" aria-label={t("Medienbibliothek")}>
          {shown.map((m) => (
            <div
              key={m.id}
              role="option"
              aria-selected={m.id === sel}
              class={`mx-item ${m.kind}${m.id === sel ? " on" : ""}${m.source ? " part" : ""}${used.has(fileIdOf(m)) ? " used" : ""}`}
              draggable
              onDragStart={(e) => {
                // A dragged subclip lands as its whole file (the timeline trims against the file); the button keeps the part's range.
                e.dataTransfer?.setData(MEDIA_DRAG, fileIdOf(m));
                e.dataTransfer?.setData("text/plain", m.name);
              }}
              onClick={() => setSel(m.id)}
              {...ctx.bind(() => tileMenu(m))}
              onDblClick={() => setTrim({ item: m, preview: true })}
              title={m.file}
            >
              <div class="mx-thumb">
                {m.thumb ? <img src={m.thumb} alt="" loading="lazy" /> : <span class="mx-noimg">{MEDIA_KIND_LABEL[m.kind]()}</span>}
                {m.kind !== "image" && <span class="mx-dur">{timecode(lengthOf(m)).replace(/\.\d+$/, "")}</span>}
                {m.fav && <span class="mx-fav">★</span>}
              </div>
              <div class="mx-meta">
                <span class="mx-name">{m.name}</span>
                {view === "list" && (
                  <span class="small muted">
                    {MEDIA_KIND_LABEL[m.kind]()}
                    {m.width ? ` · ${m.width}×${m.height}` : ""}
                    {m.kind !== "image" ? ` · ${timecode(lengthOf(m))}` : ""}
                    {m.source ? ` · ${t("Teilclip")}` : ` · ${mb(m.size)}`}
                    {m.tags.length ? ` · #${m.tags.join(" #")}` : ""}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {item && (
        <div class="mx-actions">
          <strong class="mx-sel-name">{item.name}</strong>
          <div class="mx-actions-row">
            <button class="btn primary small" onClick={() => place(item)}>
              {t("In die Zeitleiste")}
            </button>
            <button class="btn ghost small" onClick={() => setTrim({ item, preview: true })}>
              {t("Vorschau")}
            </button>
            {item.kind !== "image" && (
              <button class="btn ghost small" onClick={() => setTrim({ item, preview: false })}>
                {t("Zuschneiden")}
              </button>
            )}
            <button class="btn ghost small" onClick={() => setProps(!props)} aria-expanded={props}>
              {t("Eigenschaften")}
            </button>
            <button class="btn ghost small" onClick={() => void updateMedia({ ...item, fav: !item.fav })}>
              {item.fav ? t("Kein Favorit") : t("Favorit")}
            </button>
            <button class="btn ghost small mx-del" onClick={() => remove(item)}>
              {t("Löschen")}
            </button>
          </div>
          {props && <MediaProps item={item} folders={allFolders(all, empties)} />}
        </div>
      )}

      {trim && (
        <TrimDialog
          item={trim.item}
          preview={trim.preview}
          onClose={() => setTrim(null)}
          onSave={(a, b, name) => {
            const part = makePart(trim.item, a, b, name, newId("m"));
            void savePart(part).then(() => {
              setSel(part.id);
              setNote(t("Teilclip „{name}“ gespeichert.", { name: part.name }));
            });
            setTrim(null);
          }}
        />
      )}
      {ctx.menu}
    </div>
  );
}

/** The properties of one file: rename, tags, folder, and what it is (an editor's "file properties"). */
function MediaProps({ item, folders }: { item: MediaItem; folders: string[] }) {
  const [name, setName] = useState(item.name);
  const [tags, setTags] = useState(item.tags.join(", "));
  useEffect(() => {
    setName(item.name);
    setTags(item.tags.join(", "));
  }, [item.id]);
  const save = () => void updateMedia({ ...item, name: name.trim().slice(0, 120) || item.name, tags: parseMediaTags(tags) });
  return (
    <div class="mx-props">
      <label class="mx-field">
        <span>{t("Name")}</span>
        <input value={name} onInput={(e) => setName(e.currentTarget.value)} onBlur={save} />
      </label>
      <label class="mx-field">
        <span>{t("Tags")}</span>
        <input value={tags} onInput={(e) => setTags(e.currentTarget.value)} onBlur={save} placeholder={t("z. B. intro, turnier, stimme")} />
      </label>
      <label class="mx-field">
        <span>{t("Ordner")}</span>
        <FolderSelect folders={folders} value={item.folder} onMove={(f) => void moveMedia([item.id], f)} />
      </label>
      <dl class="mx-facts small">
        <dt>{t("Datei")}</dt>
        <dd>{item.file || "–"}</dd>
        <dt>{t("Art")}</dt>
        <dd>
          {MEDIA_KIND_LABEL[item.kind]()}
          {item.mime ? ` (${item.mime})` : ""}
        </dd>
        {item.width > 0 && (
          <>
            <dt>{t("Bildgröße")}</dt>
            <dd>
              {item.width} × {item.height}
            </dd>
          </>
        )}
        {item.kind !== "image" && (
          <>
            <dt>{t("Länge")}</dt>
            <dd>{timecode(lengthOf(item))}</dd>
          </>
        )}
        {item.source && (
          <>
            <dt>{t("Teilclip")}</dt>
            <dd>
              {timecode(item.start ?? 0)} – {timecode(item.end ?? 0)}
            </dd>
          </>
        )}
        {item.kind === "video" && (
          <>
            <dt>{t("Ton")}</dt>
            <dd>{item.hasAudio ? t("ja") : t("nein")}</dd>
          </>
        )}
        <dt>{t("Größe")}</dt>
        <dd>{mb(item.size)}</dd>
        <dt>{t("Benutzt")}</dt>
        <dd>{t("{n}×", { n: item.uses })}</dd>
      </dl>
    </div>
  );
}
