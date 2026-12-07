// The sound library dialog: drop in many songs at once (each is listened to once
// and kept in this browser), hear the part that matters, rename, tag, mark
// favourites, delete, and use a song for the current video, chosen by hand or by
// the studio (best fit or a random good one). Shared by the studio's Sound tab,
// the clip maker and the video plan.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { SongStrip } from "./BeatPanel";
import {
  LIBRARY_EVENT,
  SOUND_SORTS,
  SOUND_VIBES,
  addSoundFiles,
  allTags,
  autoPick,
  filterSounds,
  loadLibrary,
  parseTags,
  previewStart,
  rankSounds,
  moveSounds,
  removeSound,
  renameSoundFolder,
  soundAdapter,
  sortSounds,
  updateSound,
  vibeOf,
  type LibrarySound,
  type SoundNeed,
  type SoundSort,
  type SoundVibe,
  relistenOld,
} from "./soundLibrary";
import { loadSound } from "./audioStore";
import { DiskBar, FolderBar, FolderSelect, useEmptyFolders } from "./LibFolders";
import { allFolders } from "./libFolders";
import { t } from "../../i18n";

const SORT_LABEL: Record<SoundSort, () => string> = {
  new: () => t("Neueste"),
  name: () => t("Name"),
  tempo: () => t("Tempo"),
  energy: () => t("Energie"),
  used: () => t("Oft benutzt"),
};
export const VIBE_LABEL: Record<SoundVibe, () => string> = {
  calm: () => t("ruhig"),
  groove: () => t("mittel"),
  hype: () => t("energisch"),
};

const PREVIEW_SECONDS = 15;

export const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;

/** The library as a live list: loaded once, reloaded whenever any panel changes it. */
export function useSoundLibrary(): { list: LibrarySound[] | null; reload: () => void } {
  const [list, setList] = useState<LibrarySound[] | null>(null);
  const reload = () =>
    void loadLibrary()
      .then(setList)
      .catch(() => setList([]));
  useEffect(() => {
    reload();
    // Songs an older analysis heard are listened to again in the background (better tempo, drops and hard beats).
    void relistenOld().catch(() => undefined);
    window.addEventListener(LIBRARY_EVENT, reload);
    return () => window.removeEventListener(LIBRARY_EVENT, reload);
  }, []);
  return { list, reload };
}

/** Plays the interesting part of a stored song (from a bar before the drop) for a few seconds; one at a time. */
function usePreview() {
  const [playing, setPlaying] = useState<string | null>(null);
  const ref = useRef<{ el: HTMLAudioElement; url: string; timer: number } | null>(null);
  const stop = () => {
    const r = ref.current;
    if (r) {
      r.el.pause();
      URL.revokeObjectURL(r.url);
      window.clearTimeout(r.timer);
    }
    ref.current = null;
    setPlaying(null);
  };
  const play = async (s: LibrarySound) => {
    if (playing === s.id) return stop();
    stop();
    const blob = await loadSound(s.id);
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const el = new Audio(url);
    el.currentTime = previewStart(s.map);
    el.onended = stop;
    ref.current = { el, url, timer: window.setTimeout(stop, PREVIEW_SECONDS * 1000) };
    setPlaying(s.id);
    try {
      await el.play();
    } catch {
      stop();
    }
  };
  useEffect(() => stop, []);
  return { playing, play, stop };
}

export function SoundLibrary(p: {
  onClose: () => void;
  /** Use a song for the open video; without it the dialog only manages the library. */
  onUse?: (s: LibrarySound) => void;
  /** Song the video uses now. */
  current?: string | null;
  /** What the open video needs, for "fits best" and the fit marks. */
  need?: SoundNeed | null;
}) {
  const { list } = useSoundLibrary();
  const preview = usePreview();
  const [q, setQ] = useState("");
  const [tag, setTag] = useState<string | null>(null);
  const [fav, setFav] = useState(false);
  const [vibe, setVibe] = useState<SoundVibe | null>(null);
  const [sort, setSort] = useState<SoundSort>("new");
  const [byFit, setByFit] = useState(!!p.need);
  const [edit, setEdit] = useState<string | null>(null);
  const [sure, setSure] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number; name: string } | null>(null);
  const [note, setNote] = useState("");
  const [over, setOver] = useState(false);
  const [folder, setFolder] = useState<string | null>(null);
  const [empties, setEmpties] = useEmptyFolders("music");
  const cancel = useRef(false);

  const folders = useMemo(() => allFolders(list ?? [], empties), [list, empties]);
  const tags = useMemo(() => allTags(list ?? []), [list]);
  const best = useMemo(() => (p.need && list?.length ? new Set(rankSounds(list, p.need).slice(0, 3).map((s) => s.id)) : new Set<string>()), [list, p.need]);
  const shown = useMemo(() => {
    const f = filterSounds(list ?? [], { q, tag, fav, vibe, folder });
    return byFit && p.need ? rankSounds(f, p.need) : sortSounds(f, sort);
  }, [list, q, tag, fav, vibe, folder, sort, byFit, p.need]);

  const add = async (files: File[]) => {
    const audio = files.filter((f) => f.type.startsWith("audio/") || /\.(mp3|m4a|aac|wav|ogg|opus|flac|webm)$/i.test(f.name));
    if (!audio.length) {
      setNote(t("Keine Audiodateien dabei. Nimm MP3, M4A, WAV oder OGG."));
      return;
    }
    cancel.current = false;
    setNote("");
    setProgress({ done: 0, total: audio.length, name: "" });
    try {
      const r = await addSoundFiles(audio, undefined, (done, total, name) => setProgress({ done, total, name }), () => cancel.current, { into: folder ?? "" });
      setNote(
        [
          r.added.length ? t("{n} Sounds hinzugefügt und angehört.", { n: r.added.length }) : "",
          r.skipped.length ? t("{n} schon in der Bibliothek.", { n: r.skipped.length }) : "",
          r.failed.length ? t("Nicht lesbar: {names}.", { names: r.failed.join(", ") }) : "",
        ]
          .filter(Boolean)
          .join(" "),
      );
    } catch {
      setNote(t("Die Sounds ließen sich nicht speichern. Ist der Speicher des Browsers voll?"));
    } finally {
      setProgress(null);
    }
  };

  const use = (s: LibrarySound) => {
    preview.stop();
    p.onUse?.(s);
  };
  const auto = (shuffle: boolean) => {
    if (!list?.length || !p.need) return;
    const s = autoPick(list, p.need, { shuffle, current: p.current });
    if (s) use(s);
  };

  return (
    <div class="studio-modal sndlib-modal" role="dialog" aria-modal="true" onClick={(e) => e.target === e.currentTarget && !progress && p.onClose()}>
      <div
        class={`studio-modal-card wide sndlib ${over ? "over" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          if (!progress && e.dataTransfer?.files.length) void add([...e.dataTransfer.files]);
        }}
      >
        <div class="sndlib-head">
          <h3>{t("Soundbibliothek")}</h3>
          <button class="btn ghost small" onClick={p.onClose} disabled={!!progress}>
            {t("Schließen")}
          </button>
        </div>
        <p class="muted small">{t("Lade alle deine Sounds auf einmal hoch. Jeder wird einmal angehört (Tempo, Beats, Drops) und bleibt in diesem Browser gespeichert. Danach schneidet das Studio jedes Video auf den gewählten Sound.")}</p>

        <div class="sndlib-add">
          <label class={`btn primary ${progress ? "disabled" : ""}`}>
            {t("Sounds hinzufügen …")}
            <input
              type="file"
              accept="audio/*,.mp3,.m4a,.wav,.ogg"
              multiple
              hidden
              disabled={!!progress}
              onChange={(e) => {
                const files = [...(e.currentTarget.files ?? [])];
                e.currentTarget.value = "";
                if (files.length) void add(files);
              }}
            />
          </label>
          <label class={`btn ${progress ? "disabled" : ""}`}>
            {t("Ordner hinzufügen …")}
            {/* webkitdirectory is not in the typings; every desktop browser reads it. */}
            <input
              type="file"
              multiple
              hidden
              disabled={!!progress}
              {...({ webkitdirectory: "", directory: "" } as Record<string, string>)}
              onChange={(e) => {
                const files = [...(e.currentTarget.files ?? [])];
                e.currentTarget.value = "";
                if (files.length) void add(files);
              }}
            />
          </label>
          <span class="faint small">{t("oder Dateien hierher ziehen")}</span>
          {p.onUse && p.need && !!list?.length && (
            <span class="sndlib-auto">
              <button class="btn ghost small" onClick={() => auto(false)} disabled={!!progress}>
                {t("Passendsten nehmen")}
              </button>
              <button class="btn ghost small" onClick={() => auto(true)} disabled={!!progress}>
                {t("Zufällig (gut passend)")}
              </button>
            </span>
          )}
        </div>
        {progress && (
          <div class="sndlib-progress">
            <div class="studio-bar">
              <span style={{ width: `${(progress.done / Math.max(1, progress.total)) * 100}%` }} />
            </div>
            <small class="muted">
              {t("Sound {n} von {total} wird angehört: {name}", { n: Math.min(progress.total, progress.done + 1), total: progress.total, name: progress.name })}
            </small>
            <button class="btn ghost small" onClick={() => (cancel.current = true)}>
              {t("Abbrechen")}
            </button>
          </div>
        )}
        <DiskBar adapter={soundAdapter} />
        {note && <p class="studio-hint">{note}</p>}

        {!!list?.length && <FolderBar kind="music" items={list} empties={empties} setEmpties={setEmpties} current={folder} onOpen={setFolder} onRename={renameSoundFolder} />}

        {!!list?.length && (
          <div class="sndlib-filters">
            <input class="sndlib-search" type="search" placeholder={t("Suchen …")} value={q} onInput={(e) => setQ(e.currentTarget.value)} />
            <div class="studio-speed wrap">
              <button class={fav ? "on" : ""} onClick={() => setFav(!fav)}>
                {t("★ Favoriten")}
              </button>
              {SOUND_VIBES.map((v) => (
                <button key={v} class={vibe === v ? "on" : ""} onClick={() => setVibe(vibe === v ? null : v)}>
                  {VIBE_LABEL[v]()}
                </button>
              ))}
              {tags.map((tg) => (
                <button key={tg} class={tag === tg ? "on" : ""} onClick={() => setTag(tag === tg ? null : tg)}>
                  #{tg}
                </button>
              ))}
            </div>
            <div class="studio-speed wrap">
              {p.need && (
                <button class={byFit ? "on" : ""} onClick={() => setByFit(true)}>
                  {t("Passt zum Video")}
                </button>
              )}
              {SOUND_SORTS.map((s) => (
                <button
                  key={s}
                  class={!byFit && sort === s ? "on" : ""}
                  onClick={() => {
                    setByFit(false);
                    setSort(s);
                  }}
                >
                  {SORT_LABEL[s]()}
                </button>
              ))}
            </div>
          </div>
        )}

        {list === null ? (
          <p class="muted small">{t("Bibliothek wird geladen …")}</p>
        ) : !list.length ? (
          <div class="sndlib-empty">{t("Noch keine Sounds. Wähl oben gleich alle aus, zum Beispiel 30 MP3s auf einmal.")}</div>
        ) : !shown.length ? (
          <p class="muted small">{t("Kein Sound passt zu diesem Filter.")}</p>
        ) : (
          <ul class="sndlib-list">
            {shown.map((s) => (
              <SoundRow
                key={s.id}
                s={s}
                folders={folders}
                onMove={(f) => void moveSounds([s.id], f)}
                current={p.current === s.id}
                best={best.has(s.id)}
                playing={preview.playing === s.id}
                editing={edit === s.id}
                sure={sure === s.id}
                onPlay={() => void preview.play(s)}
                onUse={p.onUse ? () => use(s) : undefined}
                onEdit={() => setEdit(edit === s.id ? null : s.id)}
                onSave={(patch) => {
                  void updateSound({ ...s, ...patch });
                  setEdit(null);
                }}
                onFav={() => void updateSound({ ...s, fav: !s.fav })}
                onDelete={() => {
                  if (sure !== s.id) return setSure(s.id);
                  if (preview.playing === s.id) preview.stop();
                  setSure(null);
                  void removeSound(s.id);
                }}
              />
            ))}
          </ul>
        )}
        {!!list?.length && (
          <p class="faint small">
            {t("{n} Sounds in der Bibliothek.", { n: list.length })} {t("Für eigene Musik brauchst du die Rechte. Auf TikTok kannst du den Sound auch dort in der App drüberlegen.")}
          </p>
        )}
      </div>
    </div>
  );
}

function SoundRow(p: {
  s: LibrarySound;
  folders: string[];
  onMove: (folder: string) => void;
  current: boolean;
  best: boolean;
  playing: boolean;
  editing: boolean;
  sure: boolean;
  onPlay: () => void;
  onUse?: () => void;
  onEdit: () => void;
  onSave: (patch: Partial<LibrarySound>) => void;
  onFav: () => void;
  onDelete: () => void;
}) {
  const { s } = p;
  const [name, setName] = useState(s.name);
  const [tags, setTags] = useState(s.tags.join(", "));
  useEffect(() => {
    setName(s.name);
    setTags(s.tags.join(", "));
  }, [s.name, s.tags.join(), p.editing]);
  const m = s.map;
  return (
    <li class={`sndlib-row ${p.current ? "current" : ""}`}>
      <div class="sndlib-main">
        <button class="sndlib-play" onClick={p.onPlay} aria-label={t("Vorhören")} title={t("Vorhören (ab dem Drop)")}>
          {p.playing ? "■" : "▶"}
        </button>
        <div class="sndlib-info">
          <b>
            <span class="sndlib-name">{s.name}</span>
            {p.best && <span class="sndlib-fit">{t("passt gut")}</span>}
            {p.current && <span class="sndlib-fit on">{t("im Video")}</span>}
          </b>
          <small class="muted">
            {t("{bpm} BPM · {len} · Drops: {drops} · {vibe}", { bpm: Math.round(m.bpm), len: clock(m.duration), drops: m.drops.length, vibe: VIBE_LABEL[vibeOf(m)]() })}
            {s.uses ? ` · ${t("{n}× benutzt", { n: s.uses })}` : ""}
            {s.tags.length ? ` · ${s.tags.map((x) => `#${x}`).join(" ")}` : ""}
          </small>
        </div>
        <button class={`sndlib-star ${s.fav ? "on" : ""}`} onClick={p.onFav} aria-label={t("Favorit")} title={t("Favorit")}>
          {s.fav ? "★" : "☆"}
        </button>
        {p.onUse && (
          <button class="btn primary small" onClick={p.onUse} disabled={p.current}>
            {t("Nehmen")}
          </button>
        )}
      </div>
      <div class="sndlib-strip">
        <SongStrip map={m} start={previewStart(m)} total={PREVIEW_SECONDS} />
      </div>
      <div class="sndlib-tools">
        <FolderSelect folders={p.folders} value={s.folder} onMove={p.onMove} />
        <button class="btn ghost small" onClick={p.onEdit}>
          {p.editing ? t("Abbrechen") : t("Umbenennen / Tags")}
        </button>
        <button class={`btn ghost small ${p.sure ? "danger" : ""}`} onClick={p.onDelete}>
          {p.sure ? t("Wirklich löschen?") : t("Löschen")}
        </button>
      </div>
      {p.editing && (
        <form
          class="sndlib-edit"
          onSubmit={(e) => {
            e.preventDefault();
            p.onSave({ name: name.trim().slice(0, 120) || s.name, tags: parseTags(tags) });
          }}
        >
          <input value={name} onInput={(e) => setName(e.currentTarget.value)} aria-label={t("Name")} />
          <input value={tags} onInput={(e) => setTags(e.currentTarget.value)} placeholder={t("Tags, mit Komma getrennt (z. B. phonk, drop, ruhig)")} aria-label={t("Tags")} />
          <button class="btn primary small" type="submit">
            {t("Speichern")}
          </button>
        </form>
      )}
    </li>
  );
}
