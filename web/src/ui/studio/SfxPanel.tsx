// The sound effects of a video in the editor (Video tab): put a built-in sound or one of your own files (an ElevenLabs sound
// effect, a clip from any website) on a second of the video, listen to it, change its level, move or remove it. The sounds the
// studio makes by itself (moves, effects, off-board cards) stay; these come on top (sfx.ts, audio.ts).
import { useRef, useState } from "preact/hooks";

import { t } from "../../i18n";
import type { StudioAudio } from "./audio";
import { loadSfxClip, saveSfxClip } from "./audioStore";
import { newId, type StudioProject } from "./model";
import { SFX_KINDS, SFX_LABEL, type SfxCue } from "./sfx";
import { Section } from "./studioUi";

const mmss = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, "0")}`;
const r2 = (x: number) => Math.round(x * 100) / 100;

export function SfxPanel({ project, time, audio, onChange, onSeek }: { project: StudioProject; time: number; audio: () => StudioAudio; onChange: (sfx: SfxCue[]) => void; onSeek: (t: number) => void }) {
  const list = [...(project.sfx ?? [])].sort((a, b) => a.at - b.at);
  const [kind, setKind] = useState<SfxCue["kind"]>("whoosh");
  const [note, setNote] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const set = (id: string, patch: Partial<SfxCue>) => onChange(list.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  const add = (cue: Omit<SfxCue, "id" | "at" | "volume">) => onChange([...list, { id: newId("x"), at: r2(Math.max(0, time)), volume: 1, ...cue }]);

  const listen = async (c: SfxCue) => {
    if (c.kind !== "file") return audio().preview(c.kind);
    const blob = c.file ? await loadSfxClip(c.file) : null;
    if (!blob) return setNote(t("Diese Datei liegt nicht mehr in diesem Browser. Lade sie noch einmal hoch."));
    const a = audio();
    const buf = await a.decode(await blob.arrayBuffer()).catch(() => null);
    if (!buf) return setNote(t("Diese Datei ließ sich nicht abspielen."));
    const ctx = a.ctx as AudioContext;
    void ctx.resume?.();
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = c.volume;
    src.connect(g).connect(ctx.destination);
    src.start();
  };

  const upload = async (files: FileList | null) => {
    setNote("");
    const added: SfxCue[] = [];
    for (const file of [...(files ?? [])].slice(0, 8)) {
      // A sound effect is short: a long file would swamp the video.
      if (file.size > 5_000_000) {
        setNote(t("{name} ist zu groß für einen Soundeffekt (höchstens 5 MB).", { name: file.name }));
        continue;
      }
      try {
        const buf = await audio().decode(await file.arrayBuffer());
        if (buf.duration > 20) {
          setNote(t("{name} ist länger als 20 Sekunden. Kürze die Datei zuerst.", { name: file.name }));
          continue;
        }
      } catch {
        setNote(t("{name} ließ sich nicht lesen. MP3, WAV, M4A und OGG gehen.", { name: file.name }));
        continue;
      }
      const id = newId("f");
      await saveSfxClip(id, file).catch(() => setNote(t("Die Datei ließ sich nicht speichern.")));
      added.push({ id: newId("x"), at: r2(Math.max(0, time) + added.length * 0.5), kind: "file", file: id, name: file.name.slice(0, 60), volume: 1 });
    }
    if (added.length) onChange([...list, ...added]);
    if (input.current) input.current.value = "";
  };

  return (
    <Section id="sfx" title={t("Soundeffekte")} summary={list.length ? t("{n} Effekte", { n: list.length }) : t("keine")}>
      <p class="studio-hint">{t("Eigene Geräusche auf eine Sekunde des Videos legen. Die Karten, Züge und Effekte machen ihre Töne schon selbst.")}</p>
      <div class="studio-modal-actions">
        <select value={kind} onChange={(e) => setKind(e.currentTarget.value as SfxCue["kind"])} aria-label={t("Soundeffekt")}>
          {SFX_KINDS.map((k) => (
            <option key={k} value={k}>
              {SFX_LABEL[k]()}
            </option>
          ))}
        </select>
        <button class="btn" onClick={() => add({ kind })}>
          {t("Hier einfügen")}
        </button>
        <button class="btn ghost" onClick={() => audio().preview(kind as Exclude<SfxCue["kind"], "file">)} title={t("Anhören")}>
          {t("Anhören")}
        </button>
      </div>
      <div class="studio-modal-actions">
        <button class="btn" onClick={() => input.current?.click()}>
          {t("Eigene Datei hochladen")}
        </button>
        <input ref={input} type="file" accept="audio/*" multiple hidden onChange={(e) => void upload(e.currentTarget.files)} />
        {list.length > 0 && (
          <button class="btn ghost" onClick={() => onChange([])}>
            {t("Alle entfernen")}
          </button>
        )}
      </div>
      {note && <p class="studio-warn">{note}</p>}
      <ul class="ql-engage-list">
        {list.map((c) => (
          <li key={c.id}>
            <div class="ql-engage-head">
              <b>{c.kind === "file" ? (c.name ?? SFX_LABEL.file()) : SFX_LABEL[c.kind]()}</b>
              <button class="ql-time" onClick={() => onSeek(c.at)} title={t("Zu dieser Stelle springen")}>
                {mmss(c.at)}
              </button>
              <button class="btn ghost small" onClick={() => set(c.id, { at: Math.max(0, r2(c.at - 0.1)) })} aria-label={t("Früher")}>
                {t("−0,1 s")}
              </button>
              <button class="btn ghost small" onClick={() => set(c.id, { at: r2(c.at + 0.1) })} aria-label={t("Später")}>
                {t("+0,1 s")}
              </button>
              <button class="btn ghost small" onClick={() => set(c.id, { at: r2(Math.max(0, time)) })} title={t("Auf die Abspielposition legen")}>
                {t("Hierher")}
              </button>
              <button class="btn ghost small" onClick={() => void listen(c)} aria-label={t("Anhören")}>
                ▶
              </button>
              <button class="btn ghost small" onClick={() => onChange(list.filter((x) => x.id !== c.id))} aria-label={t("Entfernen")}>
                ✕
              </button>
            </div>
            <label class="ql-engage-field">
              <span>{t("Lautstärke")}</span>
              <input type="range" min={0} max={1.5} step={0.05} value={c.volume} onInput={(e) => set(c.id, { volume: Number(e.currentTarget.value) })} />
            </label>
          </li>
        ))}
      </ul>
    </Section>
  );
}
