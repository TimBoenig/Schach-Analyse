// "TikTok clip" on the analysis page: the best moments of the game become a
// finished short clip in a few taps, without the studio. The clip is the same
// edit the video plan builds (word captions, move cuts, a coloured look, loop
// ending); the maker only picks the moment and a few options, shows a live
// preview and exports the MP4, which phones can hand straight to TikTok.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";

import { FILE_PREFIX } from "../../brand";
import { t } from "../../i18n";
import type { StoredGame } from "../../domain/types";
import { exportProjectFile } from "./batchExport";
import { FORMAT_SIZE, REEL_LOOK_LABEL, type Format, type ReelCameraMode, type ReelLook, type Side, type StudioProject } from "./model";
import { download, recordVideo } from "./record";
import { SAFE_TARGETS, type SafeTarget } from "./safeZones";
import { StudioStage } from "./stage";
import { compile } from "./timeline";
import { StudioAudio } from "./audio";
import { deleteClip, loadClip } from "./audioStore";
import type { BeatMap } from "./beatDetect";
import { fitToSong } from "./beatFit";
import { SongStrip } from "./BeatPanel";
import { SoundLibrary, useSoundLibrary } from "./SoundLibraryDialog";
import { addSoundFiles, autoPick, markUsed, needOf, soundBuffer, withSound } from "./soundLibrary";
import { END_CLIP_IDS, END_CLIP_LABEL, withEndClip, type EndClipChoice, type EndClipId } from "./endClip";
import { clipIdeas, ideaProject, IDEA_HOOKS, lookFor, POST_PLATFORMS, postFor, type IdeaFormat, type IdeaHook, type PostPlatform, type VideoIdea } from "./videoIdeas";

/** The looks offered here: the coloured ones of the plan first, then the bright close look. */
const LOOKS: ReelLook[] = ["neon", "aura", "comic", "cinema", "close"];
const ASPECTS: Format[] = ["9:16", "4:5", "1:1"];
const CAMERAS: ReelCameraMode[] = ["look", "cuts", "glide", "wide"];
const PLATFORM_NAME: Record<PostPlatform, string> = { tiktok: "TikTok", reels: "Reels", shorts: "Shorts" };
const SAFE_NAME = (s: SafeTarget) => (s === "all" ? t("Alle drei") : PLATFORM_NAME[s]);
/** Preview size: small enough to paint smoothly on a phone, the export renders at full size. */
const PREVIEW_W = 360;

export interface ClipOptions {
  format: IdeaFormat;
  look: ReelLook;
  hook: IdeaHook;
  aspect: Format;
  /** 1 = as built, 1.25 = faster. */
  speed: number;
  camera: ReelCameraMode;
  /** Which app's buttons the clip keeps clear of (phone format only); "all" fits every one. */
  safe?: SafeTarget;
  /** Leave out the logo, name, address and end card (some platforms hold a brand mark against a video). */
  brandless?: boolean;
  /** The 5 s closing clip with a statistic example that leads to the site ("auto" picks one per clip, "off" keeps the plain end card). */
  endClip?: EndClipChoice;
}

const BRANDLESS_KEY = "schach.clip.brandless";
/** The clip maker's single own sound from before the sound library; moved into the library once. */
const OLD_SOUND_ID = "clipmaker";
/** Which sound the clips use: "beat" (the studio's), "auto" (the library song that fits each clip best) or a library song id. */
const SOUND_KEY = "schach.clip.sound";

interface ClipSong {
  id: string;
  buf: AudioBuffer;
  map: BeatMap;
  name: string;
}

function readSoundMode(): string {
  try {
    return localStorage.getItem(SOUND_KEY) || "auto";
  } catch {
    return "auto";
  }
}
/** Off unless the creator switched it on once; the last choice stays. */
function readBrandless(): boolean {
  try {
    return localStorage.getItem(BRANDLESS_KEY) !== "0";
  } catch {
    return true;
  }
}

/**
 * Clips made on the site advertise it without asking anything of the user (Tim, 2026-11-30): a big brand name and address in the
 * picture and an EndGameKing end card with the address. The music is the generated beat, no choice to make.
 */
const SITE_BRAND_SCALE = 2.3;
const SITE_OUTRO = "Analyse your games for free";

/** The finished project for the chosen moment and options. */
export function clipProject(idea: VideoIdea, o: ClipOptions): StudioProject | null {
  const plain = Boolean(o.brandless);
  const closing = !plain && (o.endClip ?? "auto") !== "off";
  const built = ideaProject(idea, { format: o.format, aspect: o.aspect, look: o.look, hook: o.hook, outro: !plain && !closing, outroText: SITE_OUTRO });
  if (!built) return null;
  const p = closing ? withEndClip(built, o.endClip === undefined ? "auto" : (o.endClip as EndClipId | "auto" | "random"), "en") : built;
  return { ...p, video: { ...p.video, platform: postPlatform(o.safe), speed: o.speed, brand: !plain, watermark: !plain, brandless: plain, brandScale: SITE_BRAND_SCALE, reelCamera: o.camera, safeZone: o.safe ?? "all" } };
}

/** The app the clip is made for: the one whose buttons it keeps clear of, TikTok when it fits all. */
export function postPlatform(safe: SafeTarget | undefined): PostPlatform {
  return safe && safe !== "all" ? safe : "tiktok";
}

function momentLabel(i: VideoIdea, mine: Side | null): string {
  if (i.source === "library") return `${t("Falle")}: ${i.name}`;
  const p = { san: i.keySan };
  const what = i.kind === "mate" ? t("Matt mit {san}", p) : i.kind === "punish" ? t("Fehler bestraft mit {san}", p) : t("Starker Zug {san}", p);
  if (i.source === "friend") return `${what} (${i.player || t("Freund")})`;
  return mine && i.side !== mine ? `${what} (${t("Gegner")})` : what;
}

function cameraLabel(c: ReelCameraMode): string {
  return c === "look" ? t("Wie der Look") : c === "cuts" ? t("Harte Schnitte") : c === "glide" ? t("Weiche Fahrt") : c === "close" ? t("Nah dran folgen") : t("Ganzes Brett");
}

function hookLabel(h: IdeaHook): string {
  return h === "flash" ? t("Ergebnis zuerst") : t("Satz zum Einstieg");
}

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Shares the file through the phone's share sheet (TikTok, Instagram, YouTube appear there); false when the browser can't. */
async function shareFile(blob: Blob, name: string, text: string): Promise<boolean> {
  const file = new File([blob], name, { type: blob.type || "video/mp4" });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (!nav.share || !nav.canShare?.({ files: [file] })) return false;
  try {
    await nav.share({ files: [file], text });
    return true;
  } catch {
    // dismissed by the user: nothing to do
    return true;
  }
}

export function ClipMaker({
  game,
  side,
  ideas: given,
  full = false,
  onClose,
  onEdit,
}: {
  game?: StoredGame;
  side: Side | null;
  /** Moments from many games and the trap library (the studio's "Virales Short"); else the moments of `game`. */
  ideas?: VideoIdea[];
  /** All options (the admin studio). Without it the clip is a mini feature: one edit in one look, only the moment to pick. */
  full?: boolean;
  onClose: () => void;
  /** Opens the clip as it is in the studio editor, for the finishing touches. */
  onEdit?: (p: StudioProject) => void;
}) {
  const ideas = useMemo(() => given ?? (game ? clipIdeas(game, side ?? (game.result === "0-1" ? "black" : "white")) : []), [game, given]);
  const [pick, setPick] = useState(0);
  const idea = ideas[pick] as VideoIdea | undefined;
  const [o, setO] = useState<ClipOptions>(() => ({ format: "edit", look: full && idea && LOOKS.includes(lookFor(idea)) ? lookFor(idea) : "neon", hook: "flash", aspect: "9:16", speed: 1, camera: "look", safe: "all", brandless: full ? readBrandless() : true }));
  // Editor-only guide of the app's buttons over the preview; never in the exported clip.
  const [guide, setGuide] = useState(false);
  const set = (patch: Partial<ClipOptions>) => setO((v) => ({ ...v, ...patch }));
  // ---- own sound: upload an MP3 and the clip is cut on its beat, the key move on the drop
  const audioRef = useRef<StudioAudio | null>(null);
  const audio = () => (audioRef.current ??= new StudioAudio());
  // ---- sound from the library: picked by hand, or the one that fits the clip best ("auto")
  const { list: library } = useSoundLibrary();
  // The mini clip always runs on the studio's beat: the sound library is the admin's own.
  const [mode, setModeRaw] = useState(() => (full ? readSoundMode() : "beat"));
  const setMode = (m: string) => {
    setModeRaw(m);
    try {
      localStorage.setItem(SOUND_KEY, m);
    } catch {
      // remembered for this clip only
    }
  };
  const [song, setSong] = useState<ClipSong | null>(null);
  const [songBusy, setSongBusy] = useState(false);
  const [hear, setHear] = useState(false);
  const [libOpen, setLibOpen] = useState(false);
  const base = useMemo(() => (idea ? clipProject(idea, o) : null), [idea, o]);
  const need = useMemo(() => (base ? needOf(base, compile(base)) : null), [base]);
  const chosen = useMemo(() => {
    if (!library?.length || mode === "beat") return null;
    if (mode !== "auto") return library.find((s) => s.id === mode) ?? null;
    return need ? autoPick(library, need) : null;
  }, [library, mode, need]);
  // The old single clip-maker sound becomes the library's first song.
  useEffect(() => {
    void loadClip(OLD_SOUND_ID, "music").then(async (blob) => {
      if (!blob) return;
      const name = (blob as Blob & { name?: string }).name ?? "Sound.mp3";
      const r = await addSoundFiles([new File([blob], name, { type: blob.type })], (d) => audio().decode(d)).catch(() => null);
      if (r && (r.added.length || r.skipped.length)) await deleteClip(OLD_SOUND_ID, "music");
    });
    return () => {
      audioRef.current?.close();
      audioRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // The chosen song decoded (kept in memory by the library, so switching back is instant).
  useEffect(() => {
    if (!chosen) return setSong(null);
    if (song?.id === chosen.id) return setSong({ ...song, map: chosen.map, name: chosen.name });
    let live = true;
    setSongBusy(true);
    void soundBuffer(chosen.id, (d) => audio().decode(d))
      .then((buf) => live && setSong(buf ? { id: chosen.id, buf, map: chosen.map, name: chosen.name } : null))
      .finally(() => live && setSongBusy(false));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chosen]);
  const uploadSongs = async (files: File[]) => {
    setSongBusy(true);
    setNote("");
    try {
      const r = await addSoundFiles(files, (d) => audio().decode(d));
      if (r.added.length === 1) setMode(r.added[0].id);
      else if (r.added.length) setMode("auto");
      if (r.added.length) setHear(true);
      if (r.failed.length) setNote(t("Nicht lesbar: {names}.", { names: r.failed.join(", ") }));
    } catch {
      setNote(t("Diese Datei kann der Browser nicht abspielen. Nimm MP3, M4A, WAV oder OGG."));
    } finally {
      setSongBusy(false);
    }
  };
  const shuffleSong = () => {
    if (!library?.length || !need) return;
    const s = autoPick(library, need, { shuffle: true, current: song?.id ?? null });
    if (s) setMode(s.id);
    setHear(true);
  };
  const fit = useMemo(() => {
    if (!base || !song) return base ? { project: base, onDrop: false } : null;
    const lib = library?.find((x) => x.id === song.id);
    const withSong = lib ? withSound(base, lib) : base;
    const r = fitToSong({ ...withSong, video: { ...withSong.video, musicName: song.name, musicVolume: 0.9, beatPulse: 0.55 } }, song.map);
    return { project: r.project, onDrop: r.onDrop };
  }, [base, song, library]);
  const project = fit?.project ?? null;
  const timeline = useMemo(() => (project ? compile(project) : null), [project]);

  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<StudioStage | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState<{ k: number } | null>(null);
  const [result, setResult] = useState<{ blob: Blob; name: string } | null>(null);
  const [note, setNote] = useState("");
  const cancel = useRef(false);

  useEffect(() => {
    if (!canvas.current) return;
    const st = new StudioStage(canvas.current);
    stage.current = st;
    let alive = true;
    void st.load().then(() => alive && setReady(true));
    return () => {
      alive = false;
      st.destroy();
      stage.current = null;
    };
  }, []);

  // The preview loops like the clip will on TikTok.
  useEffect(() => {
    const st = stage.current;
    if (!ready || !st || !project || !timeline) return;
    const [w, h] = FORMAT_SIZE[project.video.format];
    st.setSize(PREVIEW_W, Math.round((PREVIEW_W * h) / w));
    let raf = 0;
    const start = performance.now();
    let loop = -1;
    const tick = () => {
      const tk = (performance.now() - start) / 1000;
      // With the sound on, the song starts again with every loop of the preview, on the same beat as in the file.
      const k = Math.floor(tk / timeline.total);
      if (k !== loop) {
        loop = k;
        if (hear && song && !busy) audio().schedule(timeline, 0, { music: "file", musicVolume: 0.9, musicFile: song.buf, musicStart: project.video.musicStart, musicGen: null, voice: null, voiceVolume: 1, effects: project.video.sound, master: 1 });
      }
      if (!busy) st.paint(timeline, project, tk % timeline.total, { safeZones: guide });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      audioRef.current?.cancel();
    };
  }, [ready, project, timeline, busy, guide, hear, song]);

  useEffect(() => setResult(null), [project]);

  const fileName = () => `${FILE_PREFIX}-${(idea?.keySan ?? "clip").replace(/[^A-Za-z0-9]+/g, "")}-${o.format}.mp4`;

  const exportClip = async () => {
    if (!project || !timeline) return;
    cancel.current = false;
    setNote("");
    setBusy({ k: 0 });
    try {
      let blob = await exportProjectFile(project, (k) => setBusy({ k }), () => cancel.current, song?.buf ?? null);
      if (blob && song) void markUsed([song.id]);
      let name = fileName();
      if (!blob && !cancel.current) {
        // No fast encoder in this browser: the clip plays once in real time and is recorded (without music).
        const [w, h] = FORMAT_SIZE[project.video.format];
        const c = document.createElement("canvas");
        const st = new StudioStage(c);
        try {
          await st.load();
          st.setSize(w, h);
          const r = await recordVideo({ canvas: c, fps: project.video.fps, duration: timeline.total, paint: (tk) => st.paint(timeline, project, tk), onProgress: (k) => setBusy({ k }), isCancelled: () => cancel.current });
          blob = r.blob;
          name = name.replace(/\.mp4$/, `.${r.type.ext}`);
        } finally {
          st.destroy();
        }
      }
      if (blob && !cancel.current) setResult({ blob, name });
    } catch (e) {
      setNote(e instanceof Error ? e.message : t("Der Export ist fehlgeschlagen."));
    } finally {
      setBusy(null);
    }
  };

  const post = (pl: PostPlatform) => (idea ? postFor(idea, pl, o.format) : "");

  return (
    <div class="studio-modal" onClick={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div class="studio-modal-card wide clip-card" role="dialog" aria-label={t("TikTok-Clip erstellen")}>
        <div class="clip-head">
          <h3>{t("TikTok-Clip erstellen")}</h3>
          <button class="btn ghost" onClick={onClose} disabled={!!busy}>
            {t("Schließen")}
          </button>
        </div>
        {!idea ? (
          <p class="muted">{t("Aus dieser Partie lässt sich kein Clip bauen (Chess960 oder eine aufgebaute Stellung).")}</p>
        ) : (
          <div class="clip-body">
            <div class="clip-preview" style={{ aspectRatio: o.aspect.replace(":", " / ") }}>
              <canvas ref={canvas} />
              {!ready && <span class="clip-wait">{t("Vorschau lädt …")}</span>}
              {timeline && <span class="clip-len">{timeline.total.toFixed(0)} s</span>}
            </div>
            <div class="clip-opts">
              {ideas.length > 1 && (
                <label class="clip-row">
                  <span>{t("Moment")}</span>
                  <select value={pick} onChange={(e) => setPick(Number((e.target as HTMLSelectElement).value))} disabled={!!busy}>
                    {ideas.map((i, k) => (
                      <option key={i.id} value={k}>
                        {momentLabel(i, side)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {full && (
              <>
              <div class="clip-row">
                <span>{t("Art")}</span>
                <div class="clip-chips">
                  {(["edit", "puzzle"] as const).map((f) => (
                    <button key={f} class={o.format === f ? "on" : ""} onClick={() => set({ format: f })} disabled={!!busy}>
                      {f === "edit" ? t("Edit") : t("Rätsel")}
                    </button>
                  ))}
                </div>
              </div>
              <div class="clip-row">
                <span>{t("Look")}</span>
                <div class="clip-chips">
                  {LOOKS.map((l) => (
                    <button key={l} class={o.look === l ? "on" : ""} onClick={() => set({ look: l })} disabled={!!busy}>
                      {REEL_LOOK_LABEL[l].split(" – ")[0]}
                    </button>
                  ))}
                </div>
              </div>
              {o.format === "edit" && (
                <div class="clip-row">
                  <span>{t("Einstieg")}</span>
                  <div class="clip-chips">
                    {IDEA_HOOKS.map((h) => (
                      <button key={h} class={o.hook === h ? "on" : ""} onClick={() => set({ hook: h })} disabled={!!busy}>
                        {hookLabel(h)}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div class="clip-row">
                <span>{t("Kamera")}</span>
                <div class="clip-chips">
                  {CAMERAS.map((c) => (
                    <button key={c} class={o.camera === c ? "on" : ""} onClick={() => set({ camera: c })} disabled={!!busy}>
                      {cameraLabel(c)}
                    </button>
                  ))}
                </div>
              </div>
              <div class="clip-row">
                <span>{t("Bild")}</span>
                <div class="clip-chips">
                  {ASPECTS.map((a) => (
                    <button key={a} class={o.aspect === a ? "on" : ""} onClick={() => set({ aspect: a })} disabled={!!busy}>
                      {a}
                    </button>
                  ))}
                </div>
              </div>
              {o.aspect === "9:16" && (
                <div class="clip-row">
                  <span>{t("Für App")}</span>
                  <div class="clip-chips">
                    {SAFE_TARGETS.map((sf) => (
                      <button key={sf} class={o.safe === sf ? "on" : ""} onClick={() => set({ safe: sf })} disabled={!!busy} title={t("Texte und Brett bleiben frei von den Knöpfen dieser App")}>
                        {SAFE_NAME(sf)}
                      </button>
                    ))}
                    <label class="clip-guide">
                      <input type="checkbox" checked={guide} onChange={() => setGuide(!guide)} /> {t("Knöpfe zeigen")}
                    </label>
                  </div>
                </div>
              )}
              <div class="clip-row">
                <span>{t("Wasserzeichen")}</span>
                <div class="clip-chips">
                  {[false, true].map((off) => (
                    <button
                      key={String(off)}
                      class={Boolean(o.brandless) === off ? "on" : ""}
                      onClick={() => {
                        set({ brandless: off });
                        try {
                          localStorage.setItem(BRANDLESS_KEY, off ? "1" : "0");
                        } catch {
                          // The choice then counts for this clip only.
                        }
                      }}
                      disabled={!!busy}
                      title={off ? t("Kein Logo, kein Name, keine Adresse und keine Abspann-Karte im Video") : t("Logo, Name und Adresse im Video, mit Abspann")}
                    >
                      {off ? t("Aus") : t("An")}
                    </button>
                  ))}
                </div>
              </div>
              {!o.brandless && (
                <div class="clip-row">
                  <span>{t("Schlussclip")}</span>
                  <div class="clip-chips">
                    {(["auto", "random", "off"] as const).map((id) => (
                      <button
                        key={id}
                        class={(o.endClip ?? "auto") === id ? "on" : ""}
                        onClick={() => set({ endClip: id })}
                        disabled={!!busy}
                        title={id === "random" ? t("Bei jedem Video ein anderer Schlussclip, zufällig gewählt") : t("3 bis 4 Sekunden am Ende: ein Beispiel aus der App, danach die Adresse")}
                      >
                        {id === "auto" ? t("Auto") : id === "random" ? t("Zufall") : t("Aus")}
                      </button>
                    ))}
                    <select
                      value={END_CLIP_IDS.includes(o.endClip as EndClipId) ? (o.endClip as string) : ""}
                      onChange={(e) => e.currentTarget.value && set({ endClip: e.currentTarget.value as EndClipId })}
                      disabled={!!busy}
                      aria-label={t("Schlussclip wählen")}
                    >
                      <option value="">{t("Auswahl")}</option>
                      {END_CLIP_IDS.map((id) => (
                        <option key={id} value={id}>
                          {END_CLIP_LABEL[id]()}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}
              <div class="clip-row">
                <span>{t("Sound")}</span>
                <div class="clip-chips">
                  <button class={mode === "beat" || !library?.length ? "on" : ""} onClick={() => setMode("beat")} disabled={!!busy}>
                    {t("Beat vom Studio")}
                  </button>
                  {!!library?.length && (
                    <>
                      <button class={mode === "auto" ? "on" : ""} onClick={() => setMode("auto")} disabled={!!busy} title={t("Der Sound aus deiner Bibliothek, der nach Länge, Energie und Tempo am besten zum Clip passt")}>
                        {t("Passend aus Bibliothek")}
                      </button>
                      <button onClick={shuffleSong} disabled={!!busy} title={t("Ein anderer gut passender Sound")}>
                        {t("Anderer Sound")}
                      </button>
                    </>
                  )}
                  <button onClick={() => setLibOpen(true)} disabled={!!busy}>
                    {library?.length ? t("Bibliothek ({n})", { n: library.length }) : t("Bibliothek …")}
                  </button>
                  {!library?.length && (
                    <label class={`btn ghost small ${songBusy ? "disabled" : ""}`}>
                      {songBusy ? t("Song wird angehört …") : t("Sounds hochladen …")}
                      <input
                        type="file"
                        accept="audio/*"
                        multiple
                        hidden
                        disabled={!!busy || songBusy}
                        onChange={(e) => {
                          const files = [...(e.currentTarget.files ?? [])];
                          e.currentTarget.value = "";
                          if (files.length) void uploadSongs(files);
                        }}
                      />
                    </label>
                  )}
                  {song && (
                    <button class={hear ? "on" : ""} onClick={() => setHear(!hear)} disabled={!!busy}>
                      {hear ? t("Ton an") : t("Ton aus")}
                    </button>
                  )}
                </div>
              </div>
              {song && project && timeline && (
                <div class="clip-song">
                  <SongStrip map={song.map} start={project.video.musicStart} total={timeline.total} />
                  <small class="muted">
                    {t("{name}: {bpm} BPM. Schnitte und Züge sitzen auf dem Beat{drop}.", { name: song.name, bpm: Math.round(song.map.bpm), drop: fit?.onDrop ? t(", der Schlüsselzug auf dem Drop") : "" })}
                    {mode === "auto" ? ` ${t("Vom Studio gewählt, weil er am besten zum Clip passt.")}` : ""}
                  </small>
                  <small class="faint">{t("Für eigene Musik brauchst du die Rechte. Auf TikTok kannst du den Sound auch dort in der App drüberlegen.")}</small>
                </div>
              )}
              <div class="clip-row">
                <span>{t("Tempo")}</span>
                <div class="clip-chips">
                  {[1, 1.25].map((sp) => (
                    <button key={sp} class={o.speed === sp ? "on" : ""} onClick={() => set({ speed: sp })} disabled={!!busy}>
                      {sp === 1 ? t("Normal") : t("Schneller")}
                    </button>
                  ))}
                </div>
              </div>
              </>
              )}

              {busy ? (
                <div class="clip-busy">
                  <div class="studio-bar">
                    <span style={{ width: `${Math.round(busy.k * 100)}%` }} />
                  </div>
                  <button class="btn ghost" onClick={() => (cancel.current = true)}>
                    {t("Abbrechen")}
                  </button>
                </div>
              ) : result ? (
                <div class="clip-done">
                  <button
                    class="btn primary"
                    onClick={() =>
                      void shareFile(result.blob, result.name, post(postPlatform(o.safe))).then((ok) => {
                        if (!ok) download(result.blob, result.name);
                      })
                    }
                  >
                    {t("Teilen oder speichern")}
                  </button>
                  <button class="btn ghost" onClick={() => download(result.blob, result.name)}>
                    {t("Herunterladen")}
                  </button>
                </div>
              ) : (
                <button class="btn primary" onClick={() => void exportClip()} disabled={!project}>
                  {t("Video erstellen")}
                </button>
              )}
              {onEdit && project && !busy && (
                <button class="btn ghost" onClick={() => onEdit({ ...project, post: post(postPlatform(o.safe)) })} title={t("Den Clip im Editor weiter bearbeiten: Texte, Szenen, Effekte")}>
                  {t("Im Editor weiter")}
                </button>
              )}
              <div class="clip-row clip-post">
                <span>{t("Text:")}</span>
                <div class="clip-chips">
                  {POST_PLATFORMS.map((pl) => (
                    <button key={pl} onClick={() => void copy(post(pl)).then((ok) => setNote(ok ? t("Beitragstext für {x} kopiert.", { x: PLATFORM_NAME[pl] }) : t("Kopieren ging nicht.")))}>
                      {PLATFORM_NAME[pl]}
                    </button>
                  ))}
                </div>
              </div>
              {note && <small class="muted">{note}</small>}
              <small class="faint">{t("Auf dem Handy öffnet „Teilen“ direkt TikTok, Instagram oder YouTube. Am PC wird das Video gespeichert.")}</small>
            </div>
          </div>
        )}
      </div>
      {libOpen && (
        <SoundLibrary
          onClose={() => setLibOpen(false)}
          current={song?.id ?? null}
          need={need}
          onUse={(s) => {
            setMode(s.id);
            setHear(true);
            setLibOpen(false);
          }}
        />
      )}
    </div>
  );
}
