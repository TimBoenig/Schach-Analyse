// The folder bar and the "on my computer" bar shared by the sound-effect library and the music library: browse and make
// folders, move things between them, and connect a folder on the computer where everything is kept permanently
// (libFolders.ts, diskSync.ts).
import { useEffect, useState } from "preact/hooks";

import { t } from "../../i18n";
import { allowDiskFolder, chooseDiskFolder, DISK_EVENT, diskState, forgetDiskFolder, mirrorFolder, syncWithDisk, KIND_DIR, type DiskState, type SyncAdapter } from "./diskSync";
import { allFolders, cleanPath, freeName, loadEmpties, nameOf, parentOf, renamedFolder, saveEmpties, subfolders, trail, type Foldered, type LibKind } from "./libFolders";

/** Folders made empty (not yet holding anything), per library, kept in this browser. */
export function useEmptyFolders(kind: LibKind): [string[], (next: string[]) => void] {
  const [list, setList] = useState<string[]>(() => loadEmpties(kind));
  return [
    list,
    (next) => {
      saveEmpties(kind, next);
      setList(loadEmpties(kind));
    },
  ];
}

export function FolderBar<T extends Foldered>(p: {
  kind: LibKind;
  items: T[];
  empties: string[];
  setEmpties: (next: string[]) => void;
  /** null = everything. */
  current: string | null;
  onOpen: (path: string | null) => void;
  /** Rename/move a folder with everything in it; an empty target dissolves it into its parent. */
  onRename: (from: string, to: string) => Promise<void>;
}) {
  const { current } = p;
  const [mode, setMode] = useState<"" | "new" | "rename">("");
  const [text, setText] = useState("");
  const folders = allFolders(p.items, p.empties);
  const subs = subfolders(p.items, p.empties, current);
  const inside = current === null ? p.items.length : p.items.filter((i) => i.folder === current || i.folder.startsWith(`${current}/`)).length;

  const create = () => {
    const path = freeName(folders, current ?? "", text);
    p.setEmpties([...p.empties, path]);
    void mirrorFolder(p.kind, path);
    p.onOpen(path);
    setMode("");
    setText("");
  };
  const rename = async () => {
    if (current === null) return;
    const to = freeName(
      folders.filter((f) => f !== current),
      parentOf(current),
      text,
    );
    await p.onRename(current, to);
    p.setEmpties(p.empties.map((e) => renamedFolder(e, current, to)));
    p.onOpen(to);
    setMode("");
  };
  const dissolve = async () => {
    if (current === null) return;
    const up = parentOf(current);
    await p.onRename(current, up);
    p.setEmpties(p.empties.map((e) => cleanPath(renamedFolder(e, current, up))).filter((e) => e && e !== current));
    p.onOpen(up || null);
  };

  return (
    <div class="libfolders">
      <div class="studio-speed wrap" aria-label={t("Ordner")}>
        <button class={current === null ? "on" : ""} onClick={() => p.onOpen(null)}>
          {t("Alle")} {p.items.length}
        </button>
        {trail(current ?? "").map((c) => (
          <button key={c.path} class={c.path === current ? "on" : ""} onClick={() => p.onOpen(c.path)}>
            {c.name}
          </button>
        ))}
        {subs.map((f) => (
          <button key={f.path} onClick={() => p.onOpen(f.path)} title={f.path}>
            {f.name} · {f.n}
          </button>
        ))}
        <button onClick={() => (setMode(mode === "new" ? "" : "new"), setText(""))}>{t("Neuer Ordner")}</button>
        {current !== null && <button onClick={() => (setMode(mode === "rename" ? "" : "rename"), setText(nameOf(current)))}>{t("Umbenennen")}</button>}
        {current !== null && (
          <button
            onClick={() => {
              if (window.confirm(t("Ordner „{name}“ auflösen? Die {n} Einträge darin wandern eine Ebene nach oben, nichts wird gelöscht.", { name: nameOf(current), n: inside }))) void dissolve();
            }}
          >
            {t("Ordner auflösen")}
          </button>
        )}
      </div>
      {mode && (
        <form
          class="sndlib-edit"
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim()) void (mode === "new" ? create() : rename());
          }}
        >
          <input value={text} onInput={(e) => setText(e.currentTarget.value)} placeholder={mode === "new" ? t("Name des neuen Ordners") : t("Neuer Name")} aria-label={t("Ordnername")} autoFocus />
          <button class="btn primary small" type="submit">
            {mode === "new" ? t("Anlegen") : t("Umbenennen")}
          </button>
        </form>
      )}
    </div>
  );
}

/** Moves one item to a folder (choose from the list of all folders). */
export function FolderSelect(p: { folders: string[]; value: string; onMove: (folder: string) => void }) {
  return (
    <select class="libfolder-select" value={p.value} onChange={(e) => p.onMove(e.currentTarget.value)} aria-label={t("In Ordner verschieben")} title={t("In Ordner verschieben")}>
      <option value="">{t("Ohne Ordner")}</option>
      {p.folders.map((f) => (
        <option key={f} value={f}>
          {f}
        </option>
      ))}
    </select>
  );
}

/** Connects the folder on this computer where the library is kept permanently, and brings library and folder together. */
export function DiskBar<T extends Foldered & { name: string; tags: string[]; fav: boolean }>(p: { adapter: SyncAdapter<T> }) {
  const [st, setSt] = useState<DiskState>({ state: "none" });
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  useEffect(() => {
    const load = () => void diskState().then(setSt);
    load();
    window.addEventListener(DISK_EVENT, load);
    return () => window.removeEventListener(DISK_EVENT, load);
  }, []);

  if (st.state === "unsupported") {
    return <p class="studio-hint">{t("Dauerhaft auf dem Computer speichern geht in Chrome, Edge und Opera am PC. Hier bleibt die Bibliothek im Browser.")}</p>;
  }
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
    } catch {
      // the picker was closed without a choice
    } finally {
      setBusy(false);
    }
  };
  const sync = () =>
    run(async () => {
      setNote("");
      const r = await syncWithDisk(p.adapter);
      setNote(t("Abgeglichen: {a} neu vom Computer, {b} auf den Computer geschrieben{c}.", { a: r.imported, b: r.written, c: r.failed ? t(", {n} nicht lesbar", { n: r.failed }) : "" }));
    });

  return (
    <div class="libdisk">
      {st.state === "none" && (
        <>
          <p class="studio-hint">{t("Damit nichts verloren geht, wenn der Browser aufgeräumt wird: Wähle einen Ordner auf deinem Computer. Alles wird dort in denselben Ordnern abgelegt ({dir}) und bleibt für immer deins.", { dir: KIND_DIR[p.adapter.kind] })}</p>
          <button class="btn primary" disabled={busy} onClick={() => void run(async () => void (await chooseDiskFolder()))}>
            {t("Ordner auf dem Computer wählen")}
          </button>
        </>
      )}
      {st.state === "ask" && (
        <>
          <p class="studio-hint">{t("Gespeichert wird im Ordner „{name}“. Der Browser fragt nach jedem Neustart erneut um Erlaubnis.", { name: st.name })}</p>
          <button class="btn primary" disabled={busy} onClick={() => void run(allowDiskFolder)}>
            {t("Zugriff erlauben")}
          </button>
          <button class="btn ghost" disabled={busy} onClick={() => void run(forgetDiskFolder)}>
            {t("Anderen Ordner wählen")}
          </button>
        </>
      )}
      {st.state === "ready" && (
        <>
          <p class="studio-hint">{t("Dauerhaft gespeichert im Ordner „{name}“ ({dir}). Neue Dateien landen dort automatisch; Dateien, die du selbst hineinlegst, holt „Abgleichen“.", { name: st.name, dir: KIND_DIR[p.adapter.kind] })}</p>
          <button class="btn" disabled={busy} onClick={() => void sync()}>
            {busy ? t("Gleicht ab …") : t("Abgleichen")}
          </button>
          <button class="btn ghost" disabled={busy} onClick={() => void run(forgetDiskFolder)}>
            {t("Trennen")}
          </button>
        </>
      )}
      {note && <p class="studio-hint">{note}</p>}
    </div>
  );
}
