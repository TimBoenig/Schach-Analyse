// The hidden video studio: prepare a chess explainer as scenes (moves, texts,
// arrows, camera) on a 3D board and export it as a vertical video for TikTok,
// Reels or Shorts, with the EndGameKing branding in the picture.
import { isScreenMotion, MOTION, MOTION_STYLES, type MotionStyle } from "./motion/ids";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { ComponentChildren } from "preact";

import { BRAND, FILE_PREFIX } from "../../brand";
import { navigate } from "../router";
import { SAFE_TARGETS, type SafeTarget } from "./safeZones";
import { PopItems, PopMenu, useContextMenu, type MenuItem } from "./ContextMenu";
import { Icon, type IconName } from "./studioIcons";
import { MENUS, mergeActions, type StudioAction } from "./shell/actions";
import { GalleryPanel } from "./gallery/GalleryPanel";
import { applyPreset, presetById, PRESET_DRAG_TYPE, promoWanted, withoutPromo, type Preset } from "./gallery/presets";
import { MenuBar, keysLabel } from "./shell/MenuBar";
import { DockArea, DockRail, HistoryPanel, StatusBar } from "./shell/Docks";
import { ShortcutsDialog } from "./shell/ShortcutsDialog";
import { PaneBar, paneLayout } from "./shell/PaneBar";
import { useKeymap, useShortcuts } from "./shell/useShortcuts";
import { BURST_MS, describeChange, jump as jumpHistory, newHistory, record as recordHistory, step as stepHistory, type History } from "./shell/history";
import { advancedLayout, areaOf, docksIn, DOCKS, frontOf, loadLayout, loadViews, moveDock, resizeArea, saveLayout, saveViews, showDock, simpleLayout, toggleDock, type DockArea as Area, type DockLayout, type SavedView } from "./shell/docks";
import { studioActions, type StudioDialog } from "./shell/studioActions";
import { StudioAudio, mixHasSound, type AudioMix } from "./audio";
import { canExportFast, exportFast, renderMix } from "./fastExport";
import { MediaFrames, type ClipSound } from "./media/mediaFrames";
import { MediaLibraryPanel, importMedia, pickMediaFiles, useMediaLibrary } from "./media/MediaLibraryPanel";
import { mediaActions } from "./media/mediaActions";
import { ExportDialog } from "./media/ExportDialog";
import { encodeWav, type ExportPlan } from "./media/exportProfiles";
import { addMediaFiles, addToTimeline, lengthOf, loadMediaLibrary, mediaFile, sameMedia, timecode, type MediaItem } from "./media/mediaLibrary";
import { audioActions, detachAudio, extractAudioFile, isSoundOff, normalizeGain, setSoundOff, withFx as withClipFx } from "./media/audioEdit";
import { probeFile } from "./media/probe";
import { deleteClip, loadClip, saveClip, type ClipKind } from "./audioStore";
import { MUSIC_LABEL, type MusicId } from "./music";
import { STYLE_HINT, STYLE_IDS, STYLE_LABEL, generateMusic, planKey, planMusic, type GenSpec, type StyleId } from "./musicGen";
import {
  BADGE_FILE,
  BADGE_LABEL,
  CAMERA_LABEL,
  CARD_LABEL,
  EFFECT_LABEL,
  ENV_LABEL,
  FORMAT_SIZE,
  MAX_CAMERAS,
  PLATFORM_LABEL,
  powerOf,
  fromMoves,
  MOOD_LABEL,
  newId,
  normalizeProject,
  scene as makeScene,
  scenePositions,
  START_FEN,
  styleFromTheme,
  TEMPLATES,
  THEMES,
  TONE_LABEL,
  toneColor,
  validFen,
  type Badge,
  type CameraPreset,
  type Card,
  type Effect,
  type Environment,
  type Format,
  type Platform,
  type Material,
  type Mood,
  type Overlay,
  type Scene,
  isOffBoard,
  type Side,
  type StudioProject,
  type StudioStyle,
  type StudioVideo,
  type ThemeId,
  type Tone,
  CAPTION_LABEL,
  VIEW_LABEL,
  VIEWS,
  isBoard3d,
  type BoardView,
  type ReelLook,
  REEL_LOOKS,
  REEL_LOOK_LABEL,
  MATERIAL_LABEL,
  type CaptionStyle,
  CAPTION_POS,
  KEY_COLORS,
  KEY_COLOR_HEX,
  type CaptionPos,
  type KeyColor,
  REEL_CAMERA_MODES,
  type ReelCameraMode,
  type TextStyle,
  TRANSITIONS,
  TRANSITION_LABEL,
  LOOKS,
  LOOK_LABEL,
} from "./model";
import { transitionOf } from "./transitions";
import { AiPanel, type ContactSheet } from "./AiPanel";
import { sheetTimes } from "./aiEdit";
import { Field, Section, Seg, Slider, Toggle } from "./studioUi";
import { Assistant, MoveRecorder } from "./Assistant";
import { AiImport } from "./AiImport";
import { PgnImport } from "./PgnImport";
import { TEXT_STYLE_LABEL, GamePanel, LayersPanel, VoiceSession } from "./GameTools";
import { speechSignal } from "./autoCaptions";
import { clipLength, type TrackClip } from "./tracks";
import { boxHandle, clipAt, clipBox, layerFx, moveFx, scaleFx, type ClipSpot } from "./clipLayer";
import { fxOf } from "./fx/clipRender";
import { decodeImage, imageAspect, loadOverlayImages, newOverlay, newTextOverlay, overlayAt, overlayHandle, rememberImage, sceneTextLayers, spotPlace } from "./overlays";
import { BADGE_ANIMS, BADGE_RINGS, BADGE_SIZE_MAX, BADGE_SIZE_MIN, badgeBox, BADGE_LOOK_DEFAULT, handleOf, isBadgeLookDefault, type BadgeAnim, type BadgeRing } from "./badgeLook";
import { saveAsset, sweepAssets } from "./audioStore";
import { SoundLibrary } from "./SoundLibraryDialog";
import { listGames, getSetting } from "../../storage/db";
import { loadPlayers } from "../../app/players";
import { playerUsernames } from "../../domain/players/models";
import { ClipMaker } from "./ClipMaker";
import { gameIdeas, libraryIdeas, type VideoIdea } from "./videoIdeas";
import { LIBRARY_EVENT, addSoundFiles, autoPick, loadLibrary, markUsed, needOf, relistenOld, sameFile, soundBuffer, updateSound, withSound, type LibrarySound } from "./soundLibrary";
import { QuickLesson } from "./QuickLesson";
import { EngagePanel } from "./EngagePanel";
import { EditTimeline } from "./EditTimeline";
import { applyLanes, laneMutes } from "./trackOps";
import { timelineActions, type TimelineApi } from "./timelineActions";
import { BeatPanel } from "./BeatPanel";
import { analyzeBeats, monoOf, nudgeGrid, retime, shiftBar, type BeatMap } from "./beatDetect";
import { assembleVoice } from "./voiceTrack";
import { PromoMaker } from "./PromoMaker";
import { SfxLibraryPanel } from "./SfxLibraryPanel";
import { SfxPanel } from "./SfxPanel";
import { loadSfxFiles } from "./sfx";
import { fitToSong, keySceneOf, type SongFit } from "./beatFit";
import { sceneAt } from "./trackMath";
import { applyFromStart, fromStartState } from "./leadIn";
import { EditHelp } from "./EditHelp";
import { OutroGallery } from "./OutroGallery";
import { clearEffects, hasEffects } from "./clearEffects";
import { PHONE_RATES, phoneSeconds } from "./phoneOutro";
import { EDIT_TARGET_SECONDS } from "./editTools";
import { speechSheet } from "./aiScript";
import { download, recordVideo, verifyPlayable, videoType } from "./record";
import { autoScene, distributeScript, fitLength, movesLabel, variationScene, type Cursor, type GameTree } from "./wizard";
import { Chess } from "chess.js";
import { StudioStage } from "./stage";
import { cardPartAt, cardPartBoxes, shiftPart } from "./offboard";
import { ClipTab, clipTarget } from "./fx/ClipTab";
import { EffectsDock } from "./fx/EffectStack";
import { SceneTransitionPanel } from "./fx/TransitionsDock";
import { effectActions } from "./fx/effectActions";
import { newEffect } from "./fx/clipEffects";
import { currentId, loadProjects, mergeProjects, PROJECTS_KEY, saveProjects, setCurrentId, storedProjects } from "./store";
import { compile, REEL_BEAT, type Timeline } from "./timeline";
import { t, dec, lang } from "../../i18n";

type Tab = "szene" | "layers" | "clip" | "stil" | "sound" | "video";
type ToolTab = "game" | "edit" | "ki";
type Tool = "none" | "arrow" | "mark";

/**
 * The inspector shows the properties of what is selected, in five groups; a group with several tabs shows them as a switch
 * under the bar. Workflow tools (game and voice, edit help, AI) are not properties: they live in the "Werkzeuge" dock.
 */
const TAB_GROUPS: { id: string; icon: IconName; label: () => string; tabs: Tab[] }[] = [
  { id: "szene", icon: "scene", label: () => t("Szene"), tabs: ["szene"] },
  { id: "layers", icon: "layers", label: () => t("Ebenen"), tabs: ["layers"] },
  { id: "clip", icon: "spark", label: () => t("Clip"), tabs: ["clip"] },
  { id: "look", icon: "look", label: () => t("Look"), tabs: ["stil", "video"] },
  { id: "sound", icon: "sound", label: () => t("Ton"), tabs: ["sound"] },
];
const TOOL_TABS: [ToolTab, () => string][] = [
  ["game", () => t("Partie & Stimme")],
  ["edit", () => t("Edit")],
  ["ki", () => t("KI & Check")],
];
const TAB_LABEL: Record<Tab, () => string> = {
  szene: () => t("Szene"),
  layers: () => t("Ebenen"),
  clip: () => t("Clip"),
  stil: () => t("Brett & Stil"),
  video: () => t("Video & Format"),
  sound: () => t("Ton"),
};

interface ExportState {
  phase: "recording" | "done" | "error";
  progress: number;
  url?: string;
  blob?: Blob;
  ext?: string;
  error?: string;
  /** What the finished file carries: AAC/Opus sound track, "recorded" (real-time capture), nothing (silent mix) or lost (sound was wanted but could not be encoded). */
  sound?: "aac" | "opus" | "recorded" | "none" | "lost";
  /** Size, frame rate and file name of the finished file (from the export window's plan). */
  w?: number;
  h?: number;
  fps?: number;
  file?: string;
  kind?: ExportPlan["kind"];
}

/** Centre height (share of the picture) of a text layer added over a card scene: below the card's own title and words. */
const CARD_FREE_Y = 0.74;
const NO_MEDIA: MediaItem[] = [];

/** Long side of the editor preview in pixels (the export always renders at full size). */
const PREVIEW_MAX = 1280;
/** Panels StudioView renders (see dockBody); a dock of the catalog without a body here is not offered. */
const DOCK_IDS = new Set(["scenes", "gallery", "media", "sounds", "tools", "history", "properties", "timeline", "effects", "transitions"]);
const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** Moment of a scene that shows its finished state (moves done, arrows drawn). */
/** What each cut of the reel look does, shown under the picker. */
const REEL_LOOK_HINT: Record<ReelLook, () => string> = {
  classic: () => t("Grau auf Schwarz, schräg, mit Überblick über das ganze Brett."),
  close: () => t("Wie im Vorbild-Edit: weißes Brett, die Kamera klebt eng am Zug und bleibt gerade, die Felder leuchten in der Farbe der Bewertung, eine Hand zieht die Figur, bei Treffern gibt es Drahtgitter-Blitze und Glasbruch."),
  cinema: () => t("Breitbild mit Balken, warm gegradetes Holzbrett, Filmkorn und Lens-Flares. Die Kamera fährt langsam und lang, ohne Wackeln."),
  neon: () => t("Nachtbrett mit leuchtendem Gitter, glühende Figuren mit Leuchtspur. Harte Schnitte auf den Beat, in jeder Einstellung ein Zoom nach vorn."),
  comic: () => t("Papier mit Rasterpunkten, Figuren mit Tusche-Rand, Speedlines und ein Stern mit dem Zeichen des Zugs (!!, ??, #). Harte Panel-Schnitte."),
  aura: () => t("Wie die Story-Clips: schräges Rauchbrett, Weiß leuchtet violett, Schwarz rot, Glut steigt auf, bei Treffern eine Lichtsäule. Passt zu Nahaufnahme und Laser."),
};

const REEL_CAMERA_LABEL: Record<ReelCameraMode, () => string> = {
  look: () => t("Wie der Look"),
  cuts: () => t("Harte Schnitte"),
  glide: () => t("Weiche Fahrt"),
  close: () => t("Nah dran folgen"),
  wide: () => t("Ganzes Brett"),
};
const REEL_CAMERA_HINT: Record<ReelCameraMode, () => string> = {
  look: () => t("Jeder Look führt die Kamera auf seine Art (Neon und Comic schneiden, Kino gleitet)."),
  cuts: () => t("Bei jedem Zug ein harter Schnitt nah ran und wieder raus, Szenenwechsel als Schnitt. Am schnellsten."),
  glide: () => t("Ohne Schnitte: die Kamera gleitet ruhig von Zug zu Zug."),
  close: () => t("Bleibt eng am Geschehen und schiebt sich langsam heran, ohne Schnitte."),
  wide: () => t("Das ganze Brett bleibt im Bild, die Kamera steht fast still. Am klarsten für Anfänger."),
};
const CAPTION_POS_LABEL: Record<CaptionPos, () => string> = { auto: () => t("Automatisch"), top: () => t("Oben"), middle: () => t("Mitte"), bottom: () => t("Unten") };
const KEY_COLOR_LABEL: Record<KeyColor, () => string> = { gold: () => t("Gold"), cyan: () => t("Cyan"), pink: () => t("Pink"), lime: () => t("Limette") };
/** Colour looks over the finished picture: name, saturation, contrast. */
const GRADES: [() => string, number, number][] = [
  [() => t("Natürlich"), 1, 1],
  [() => t("Kräftig"), 1.3, 1.08],
  [() => t("Knallig"), 1.6, 1.15],
  [() => t("Matt"), 0.75, 0.95],
];

/** Film looks over the finished picture (looks.ts): grade, grain and dark edges. */
function LookFields({ video, onVideo }: { video: StudioVideo; onVideo: (p: Partial<StudioVideo>) => void }) {
  return (
    <>
      <Field label={t("Filmlook")} hint={t("Farbstimmung wie bei einem gegradeten Film. Texte und Bilder-Ebenen bleiben unverändert.")}>
        <div class="studio-speed wrap studio-presets">
          {LOOKS.map((k) => (
            <button key={k} class={video.look === k ? "on" : ""} onClick={() => onVideo({ look: k })}>
              {LOOK_LABEL[k]}
            </button>
          ))}
        </div>
      </Field>
      <Slider label={t("Filmkorn")} value={video.grain} min={0} max={1} step={0.05} unit="" onChange={(grain) => onVideo({ grain })} />
      <Slider label={t("Dunkle Ränder")} value={video.vignette} min={0} max={1} step={0.05} unit="" onChange={(vignette) => onVideo({ vignette })} />
    </>
  );
}

function showcase(timeline: Timeline, index: number): number {
  const c = timeline.scenes[index];
  if (!c) return 0;
  return c.start + Math.min(c.dur - 0.05, c.annotate + 0.9);
}

const SAFE_TARGET_LABEL: Record<SafeTarget, () => string> = { all: () => t("Alle drei"), tiktok: () => "TikTok", reels: () => "Reels", shorts: () => "Shorts" };

export function StudioView() {
  const [projects, setProjects] = useState<StudioProject[]>(loadProjects);
  // Once per visit: picture files that no project shows any more leave the browser's store.
  useEffect(() => {
    void sweepAssets(new Set(projects.flatMap((p) => (p.overlays ?? []).map((o) => o.asset).filter(Boolean))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [projectId, setProjectId] = useState<string>(() => {
    const id = currentId();
    return projects.find((p) => p.id === id)?.id ?? projects[0].id;
  });
  const project = projects.find((p) => p.id === projectId) ?? projects[0];
  const [selRaw, setSel] = useState(0);
  const [tab, setTab] = useState<Tab>("szene");
  const [toolTab, setToolTab] = useState<ToolTab>("game");
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [tool, setTool] = useState<Tool>("none");
  const [tone, setTone] = useState<Tone>("accent");
  const [pending, setPending] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  // Off by default: the guides are a check before export, not something to look at while editing.
  const [safe, setSafe] = useState(false);
  const [viralIdeas, setViralIdeas] = useState<VideoIdea[] | null>(null);
  const [dialog, setDialog] = useState<"viral" | "new" | "templates" | "script" | "board" | "ai" | "aiAnswer" | "pgn" | "sounds" | "quick" | "promo" | "outros" | null>(null);
  const [pgnText, setPgnText] = useState("");
  const [ovSel, setOvSel] = useState<string | null>(null);
  /** The selected photo or film clip (a free clip of the timeline), moved and resized in the preview like a layer. */
  const [clipSel, setClipSel] = useState<string | null>(null);
  const [imagesTick, setImagesTick] = useState(0);
  const [session, setSession] = useState<{ mode: "record" | "tap"; first: number } | null>(null);
  const [exp, setExp] = useState<ExportState | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [saved, setSaved] = useState<{ state: "saved" | "pending" | "error"; at: number }>({ state: "saved", at: Date.now() });
  const [glError, setGlError] = useState<string | null>(null);
  const ctx = useContextMenu();
  const { keymap, overrides, setOverrides } = useKeymap();
  const [keysOpen, setKeysOpen] = useState(false);
  const [pane, setPane] = useState<Area>("bottom");
  // Panels the editor can show (parts of the studio add theirs to DOCKS and to dockBody below).
  const dockDefs = DOCKS.filter((d) => DOCK_IDS.has(d.id));
  const [layout, setLayoutState] = useState<DockLayout>(() => loadLayout(dockDefs));
  const setLayout = (fn: (l: DockLayout) => DockLayout) =>
    setLayoutState((l) => {
      const next = fn(l);
      saveLayout(next, dockDefs);
      return next;
    });
  const [views, setViews] = useState<SavedView[]>(() => loadViews(dockDefs));
  const [fullscreen, setFullscreen] = useState(false);
  useEffect(() => {
    const on = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);
  const clipboard = useRef<{ kind: "scene"; scene: Scene } | { kind: "layer"; layer: Overlay } | null>(null);
  const [, setClipTick] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<StudioStage | null>(null);
  const tlApiRef = useRef<TimelineApi | null>(null);
  const soundsRef = useRef<StudioAudio | null>(null);
  const [ready, setReady] = useState(false);
  // Hidden or muted lanes of the timeline (subtitles, layers, calls, placed sounds) are left out of what plays.
  const timeline = useMemo(() => compile(applyLanes(project)), [project]);
  const positions = useMemo(() => scenePositions(project), [project]);
  // The index can be stale for a moment (another project with fewer scenes): always edit the scene that is shown.
  const sel = Math.min(selRaw, project.scenes.length - 1);
  const scene = project.scenes[sel];
  const playRef = useRef({ start: 0, from: 0 });
  const resumeRef = useRef<number | null>(null);
  const headRef = useRef<((tk: number) => void) | null>(null);
  /** Timecode of the player bar, moved in the DOM while playing (the editor redraws only on scene changes). */
  const tcRef = useRef<HTMLSpanElement>(null);
  const cancelRef = useRef(false);

  // ---- music and own voice (kept in IndexedDB, decoded once per project)
  // `sound`: the library song the music came from ("" = the project's own file), so a song switch reloads it.
  // `source`: the whole voice file the scenes cut their own pieces from (Scene.voiceCut), see ownVoice below.
  const [clips, setClips] = useState<{ id: string; sound: string; music: AudioBuffer | null; voice: AudioBuffer | null; source?: AudioBuffer | null }>({ id: "", sound: "", music: null, voice: null });
  const [voiceRec, setVoiceRec] = useState<{ recorder: MediaRecorder; stop: () => void } | null>(null);
  const [audioError, setAudioError] = useState("");
  const audio = () => (soundsRef.current ??= new StudioAudio());
  const soundId = project.video.music === "file" ? project.video.soundId : "";
  useEffect(() => {
    let live = true;
    const id = project.id;
    const sound = soundId;
    void (async () => {
      const decode = async (kind: ClipKind) => {
        const blob = await loadClip(id, kind);
        if (!blob) return null;
        try {
          return await audio().decode(await blob.arrayBuffer());
        } catch {
          return null;
        }
      };
      const music = sound ? await soundBuffer(sound, (d) => audio().decode(d)) : await decode("music");
      const voice = await decode("voice");
      const source = await decode("voicesrc");
      if (live) setClips({ id, sound, music, voice, source });
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id, soundId]);
  // The creator's own sound-effect files (project.sfx), decoded once per set of files.
  const sfxIds = (project.sfx ?? []).filter((c) => c.kind === "file").map((c) => c.file).join("|");
  const [sfxFiles, setSfxFiles] = useState<Map<string, AudioBuffer>>(new Map());
  useEffect(() => {
    let live = true;
    void loadSfxFiles(project, (d) => audio().decode(d)).then((m) => live && setSfxFiles(m));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id, sfxIds]);
  // Films, sound files and pictures of the free timeline tracks (media library): one set of players for the preview and the decoded
  // sound of every clip for the mix.
  const mediaLib = useMediaLibrary().list ?? NO_MEDIA;
  const framesRef = useRef<MediaFrames | null>(null);
  const frames = () => (framesRef.current ??= new MediaFrames());
  const [clipSnd, setClipSnd] = useState<ClipSound[]>([]);
  const [mediaTick, setMediaTick] = useState(0);
  useEffect(() => {
    let live = true;
    const f = frames();
    f.onReady = () => live && setMediaTick((n) => n + 1);
    void f.sync(project, mediaLib).then(() => live && setMediaTick((n) => n + 1));
    void f.mix(project, mediaLib, (d) => audio().decode(d)).then((c) => live && setClipSnd(c));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id, project.clips, project.tracks, mediaLib]);
  useEffect(() => () => framesRef.current?.destroy(), []);
  void mediaTick;
  /** The clips belong to the open project and its current song. */
  const clipsLive = clips.id === project.id && clips.sound === soundId;
  // The voice of the video: with a voice file and scene pieces, built from the scenes as they are now (so a removed, moved or
  // lengthened scene takes its words with it); otherwise the one stored voice track.
  const cutSource = clips.id === project.id ? (clips.source ?? null) : null;
  const hasCuts = project.scenes.some((s) => s.voiceCut);
  const cutVoice = useMemo(() => {
    if (!cutSource || !hasCuts) return null;
    const src = cutSource.getChannelData(0);
    const rate = cutSource.sampleRate;
    const samples = assembleVoice(src, rate, project.scenes.map((s) => s.voiceCut), timeline.scenes.map((c) => c.start), timeline.total + 0.2, rate);
    const buf = audio().ctx.createBuffer(1, samples.length, rate);
    buf.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
    return buf;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cutSource, hasCuts, timeline]);
  const ownVoice = cutVoice ?? (clips.id === project.id ? clips.voice : null);
  // ---- generated soundtrack: rendered for this very video, kept while nothing that matters changes
  const GEN_RATE = 44100;
  const plan = useMemo(() => planMusic(project, timeline, GEN_RATE), [project, timeline]);
  const key = planKey(plan);
  const [gen, setGen] = useState<{ key: string; buf: AudioBuffer } | null>(null);
  const [genBusy, setGenBusy] = useState(false);
  const [previewing, setPreviewing] = useState<StyleId | null>(null);
  const previewRef = useRef<AudioBufferSourceNode | null>(null);
  const renderGen = async (spec: GenSpec): Promise<AudioBuffer> => {
    const g = await generateMusic(spec);
    const buf = audio().ctx.createBuffer(2, g.left.length, spec.rate);
    buf.copyToChannel(g.left as Float32Array<ArrayBuffer>, 0);
    buf.copyToChannel(g.right as Float32Array<ArrayBuffer>, 1);
    return buf;
  };
  useEffect(() => {
    if (project.video.music !== "generated" || gen?.key === key) return;
    let live = true;
    // A short pause, so dragging a slider does not start a render for every step.
    const timer = setTimeout(() => {
      setGenBusy(true);
      renderGen(plan)
        .then((buf) => live && setGen({ key, buf }))
        .catch(() => undefined)
        .finally(() => live && setGenBusy(false));
    }, 1200);
    return () => {
      live = false;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, project.video.music]);
  const stopPreview = () => {
    try {
      previewRef.current?.stop();
    } catch {
      // already over
    }
    previewRef.current = null;
    setPreviewing(null);
  };
  /** Twelve seconds of a style with a drop at 8 s, to hear what it sounds like. */
  const preview = async (style: StyleId) => {
    if (previewing === style) return stopPreview();
    stopPreview();
    setPreviewing(style);
    try {
      const reel = project.style.view === "reel";
      const spec: GenSpec = { style, seed: project.video.musicSeed, intensity: project.video.musicIntensity, duration: 12, rate: GEN_RATE, bpm: reel ? 90 : undefined, cues: [{ t: 8, kind: "drop" }] };
      const buf = await renderGen(spec);
      const ctx = audio().ctx as AudioContext;
      await ctx.resume();
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const g = ctx.createGain();
      g.gain.value = 0.9 * project.video.musicVolume * 1.4;
      src.connect(g).connect(ctx.destination);
      src.onended = () => previewRef.current === src && stopPreview();
      previewRef.current = src;
      src.start();
    } catch {
      setPreviewing(null);
    }
  };
  const mix = (genBuf: AudioBuffer | null = gen?.key === key ? gen.buf : null, clipSounds: ClipSound[] = clipSnd): AudioMix => {
    const v = project.video;
    const own = { music: clipsLive ? clips.music : null, voice: ownVoice };
    const mute = laneMutes(project);
    return { music: v.music, musicVolume: mute.music ? 0 : v.musicVolume, musicFile: own.music, musicStart: v.musicStart, musicGen: genBuf, musicGenLoop: plan.loop, voice: v.voice && !mute.voice ? own.voice : null, voiceVolume: v.voiceVolume, effects: v.sound && !mute.scenes, master: v.volume, files: sfxFiles, clips: clipSounds };
  };
  // ---- beat sync: an own song is listened to once (tempo, beats, drops) and the edit is laid onto it
  const [beatBusy, setBeatBusy] = useState(false);
  const [beatNote, setBeatNote] = useState("");
  const listen = async (buf: AudioBuffer): Promise<BeatMap> => {
    // A frame to paint "listening …" first: a long song takes a moment of CPU.
    await new Promise((r) => setTimeout(r, 30));
    const channels = Array.from({ length: buf.numberOfChannels }, (_, i) => buf.getChannelData(i));
    return analyzeBeats(monoOf(channels), buf.sampleRate);
  };
  const fitNote = (r: SongFit): string =>
    [
      r.keyScene === null ? t("Das Edit hat keine Züge, die Schnitte folgen trotzdem dem Beat.") : r.onDrop ? t("Der Schlüsselzug landet jetzt auf dem Drop.") : t("Kein Drop in Reichweite: das Video beginnt im lautesten Teil des Songs."),
      r.songShort ? t("Der Song endet vor dem Video.") : "",
    ]
      .filter(Boolean)
      .join(" ");
  /** A tempo fix, a nudge or a new listen of a library song is kept with the song, so the next video starts from it. */
  const keepMap = (map: BeatMap, base: StudioProject) => {
    const id = base.video.music === "file" ? base.video.soundId : "";
    if (id) void loadLibrary().then((list) => {
      const s = list.find((x) => x.id === id);
      if (s && JSON.stringify(s.map) !== JSON.stringify(map)) void updateSound({ ...s, map });
    });
  };
  const fitSong = (map: BeatMap, base: StudioProject = project) => {
    const r = fitToSong(base, map);
    update(() => r.project);
    setBeatNote(fitNote(r));
    keepMap(map, base);
  };
  /** The grid moved by a few milliseconds: everything shifts with it, the edit is not laid out again. */
  const nudgeBeat = (ms: number) => {
    const m = project.video.beatMap;
    if (!m) return;
    const map = nudgeGrid(m, ms);
    setVideo({ beatMap: map });
    keepMap(map, project);
  };
  /** Puts a library song on the video and cuts the edit onto it at once (its beat map is stored with it, no listening). */
  const pickSound = (s: LibrarySound) => {
    const base = withSound(project, s);
    fitSong(s.map, base);
    void markUsed([s.id]);
    setAudioError("");
    setDialog(null);
  };
  const [library, setLibrary] = useState<LibrarySound[]>([]);
  useEffect(() => {
    const reload = () => void loadLibrary().then(setLibrary).catch(() => undefined);
    reload();
    void relistenOld().catch(() => undefined);
    window.addEventListener(LIBRARY_EVENT, reload);
    return () => window.removeEventListener(LIBRARY_EVENT, reload);
  }, []);
  const soundNeed = useMemo(() => needOf(project, timeline), [project, timeline]);
  const autoSound = (shuffle: boolean) => {
    const s = autoPick(library, soundNeed, { shuffle, current: soundId || null });
    if (s) pickSound(s);
  };
  const analyseSong = async (buf: AudioBuffer | null = clipsLive ? clips.music : null, base: StudioProject = project) => {
    if (!buf) {
      setBeatNote(t("Lade den Song noch einmal hoch, dann hört das Studio ihn sich an."));
      return;
    }
    setBeatBusy(true);
    try {
      fitSong(await listen(buf), base);
    } catch {
      setBeatNote(t("Der Song ließ sich nicht anhören."));
    } finally {
      setBeatBusy(false);
    }
  };
  const storeClip = async (kind: ClipKind, blob: Blob, name = "") => {
    try {
      const buf = await audio().decode(await blob.arrayBuffer());
      await saveClip(project.id, kind, blob);
      setClips((c) => ({ ...(c.id === project.id ? c : { id: project.id, sound: soundId, music: null, voice: null }), [kind]: buf, ...(kind === "music" ? { sound: "" } : {}) }));
      if (kind === "voice") {
        // A new voice track replaces the voice file the scenes were cut from.
        dropVoiceCuts();
        setVideo({ voice: true });
      } else {
        // A new song: listen to it and cut the edit onto it right away (the creator only uploads).
        const patch: Partial<StudioVideo> = { music: "file", musicName: name, soundId: "", beatMap: null, musicStart: 0 };
        setVideo(patch);
        void analyseSong(buf, { ...project, video: { ...project.video, ...patch } });
      }
      setAudioError("");
    } catch {
      setAudioError(kind === "voice" ? t("Die Aufnahme ließ sich nicht speichern.") : t("Diese Datei kann der Browser nicht abspielen. Nimm MP3, M4A, WAV oder OGG."));
    }
  };
  /** One song from the Sound tab goes into the library too (and is used at once), so it is there for the next video. */
  const uploadSong = async (f: File) => {
    setBeatBusy(true);
    setAudioError("");
    try {
      const r = await addSoundFiles([f], (d) => audio().decode(d));
      const s = r.added[0] ?? (await loadLibrary()).find((x) => sameFile(x, f));
      if (s) pickSound(s);
      else setAudioError(t("Diese Datei kann der Browser nicht abspielen. Nimm MP3, M4A, WAV oder OGG."));
    } catch {
      setAudioError(t("Diese Datei kann der Browser nicht abspielen. Nimm MP3, M4A, WAV oder OGG."));
    } finally {
      setBeatBusy(false);
    }
  };
  const dropVoiceCuts = () => {
    void deleteClip(project.id, "voicesrc");
    setClips((c) => ({ ...c, source: null }));
    if (project.scenes.some((s) => s.voiceCut)) update((p) => ({ ...p, scenes: p.scenes.map(({ voiceCut: _cut, ...rest }) => rest) }));
  };
  const removeVoice = () => {
    void deleteClip(project.id, "voice");
    dropVoiceCuts();
    setClips((c) => ({ ...c, voice: null }));
    setVideo({ voice: false });
  };
  const startVoice = async () => {
    try {
      const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      const recorder = new MediaRecorder(mic);
      const parts: Blob[] = [];
      recorder.ondataavailable = (e) => e.data.size && parts.push(e.data);
      recorder.onstop = () => {
        mic.getTracks().forEach((tk) => tk.stop());
        setVoiceRec(null);
        if (parts.length) void storeClip("voice", new Blob(parts, { type: recorder.mimeType || "audio/webm" }));
      };
      const stop = () => recorder.state !== "inactive" && recorder.stop();
      setVoiceRec({ recorder, stop });
      setTime(0);
      recorder.start();
      setPlaying(true);
    } catch {
      setAudioError(t("Kein Zugriff aufs Mikrofon. Erlaub es in der Adressleiste und versuch es nochmal."));
    }
  };

  // ---- saving: shortly after each change, and at once when the page is hidden or left (closing the tab right after typing keeps
  // the change). Other tabs' projects are merged, never overwritten; a storage error is shown, not thrown.
  const removedRef = useRef(new Set<string>());
  const latestRef = useRef(projects);
  latestRef.current = projects;
  const dirtyRef = useRef(true);
  const flush = () => {
    if (!dirtyRef.current) return;
    dirtyRef.current = false;
    const ok = saveProjects(latestRef.current, removedRef.current) !== null;
    setSaved({ state: ok ? "saved" : "error", at: Date.now() });
  };
  useEffect(() => {
    dirtyRef.current = true;
    setSaved((x) => (x.state === "pending" ? x : { state: "pending", at: x.at }));
    const id = window.setTimeout(flush, 400);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projects]);
  useEffect(() => {
    const onHide = () => flush();
    const onVisibility = () => document.visibilityState === "hidden" && flush();
    // Another tab saved: take over its newer projects, so this tab does not keep working on an old copy.
    const onStorage = (e: StorageEvent) => {
      if (e.key !== PROJECTS_KEY) return;
      const stored = storedProjects();
      if (!stored) return;
      setProjects((list) => {
        const merged = mergeProjects(list, stored, removedRef.current);
        return merged.length === list.length && merged.every((p, i) => p === list[i]) ? list : merged;
      });
    };
    window.addEventListener("pagehide", onHide);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("storage", onStorage);
    return () => {
      flush();
      window.removeEventListener("pagehide", onHide);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("storage", onStorage);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const firstProject = useRef(true);
  useEffect(() => {
    setCurrentId(project.id);
    // Another project: start at its first scene instead of the old position.
    if (firstProject.current) firstProject.current = false;
    else {
      setPlaying(false);
      setSel(0);
      setTime(0);
      setPending(null);
    }
  }, [project.id]);
  // A shorter video must not leave the playhead beyond its end.
  useEffect(() => {
    if (time > timeline.total) setTime(timeline.total);
  }, [timeline.total]);

  // Undo and redo: a named snapshot of the project before each burst of changes (typing in a field is one burst), see shell/history.ts.
  const history = useRef<History>(newHistory(project.id));
  if (history.current.id !== project.id) history.current = newHistory(project.id);
  const [, setHistoryTick] = useState(0);
  const update = (fn: (p: StudioProject) => StudioProject, label?: string) => {
    const h = history.current;
    const now = Date.now();
    // The name is worked out only when a new burst starts (the change is applied once more to see what it does).
    const fresh = !h.past.length || now - h.at > BURST_MS;
    recordHistory(h, project, project, now, fresh ? (label ?? describeChange(project, fn(project))) : "");
    setProjects((list) => list.map((p) => (p.id === project.id ? { ...fn(p), updatedAt: now } : p)));
  };
  const showVersion = (target: StudioProject | null) => {
    if (!target) return;
    setPlaying(false);
    setSel((i) => Math.min(i, target.scenes.length - 1));
    setProjects((list) => list.map((p) => (p.id === project.id ? { ...target, updatedAt: Date.now() } : p)));
  };
  const undo = () => showVersion(stepHistory(history.current, project, "past"));
  const redo = () => showVersion(stepHistory(history.current, project, "future"));
  const jumpTo = (index: number) => showVersion(jumpHistory(history.current, project, index));
  const clearHistory = () => {
    history.current = newHistory(project.id);
    setHistoryTick((n) => n + 1);
  };
  const updateScene = (patch: Partial<Scene>, index = sel) =>
    update((p) => ({ ...p, scenes: p.scenes.map((s, i) => (i === index ? { ...s, ...patch } : s)) }));
  const setStyle = (patch: Partial<StudioStyle>) => update((p) => ({ ...p, style: { ...p.style, ...patch } }));
  const setVideo = (patch: Partial<StudioVideo>) => update((p) => ({ ...p, video: { ...p.video, ...patch } }));

  // ---- stage setup
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const stage = new StudioStage(canvas);
      stageRef.current = stage;
      void stage.load().then(() => setReady(true));
      return () => stage.destroy();
    } catch (e) {
      setGlError(e instanceof Error ? e.message : t("WebGL fehlt"));
    }
  }, []);
  useEffect(() => () => soundsRef.current?.close(), []);

  // Preview at the size it is shown (sharp on retina, light on the GPU).
  const [W, H] = FORMAT_SIZE[project.video.format];
  const [box, setBox] = useState({ w: 400, h: 700 });
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const fit = Math.min(box.w / W, box.h / H);
  const view = { w: Math.max(50, Math.floor(W * fit)), h: Math.max(50, Math.floor(H * fit)) };
  // Sharp at the size it is shown, but never more than PREVIEW_MAX pixels on the long side: a 1080p canvas redrawn 30 times a second is what stalls a tablet.
  const previewScale = Math.min(1, (Math.min(window.devicePixelRatio || 1, 2) * view.w) / W, PREVIEW_MAX / Math.max(W, H));

  /** Where the selected photo or film is in the preview at second `tk` (null when it is not on screen then). */
  const selectedClipBox = (tk: number) => {
    const c = clipSel ? project.clips?.find((x) => x.id === clipSel) : undefined;
    if (!c || tk < c.position || tk >= c.position + clipLength(c)) return null;
    const [sw, sh] = frames().sizeOf(c.media);
    return clipBox(fxOf(c.props), c.start + Math.max(0, tk - c.position), sw, sh, W, H);
  };
  const paint = (tk: number, quality = 1) => {
    const stage = stageRef.current;
    if (!stage || exp?.phase === "recording") return;
    stage.setSize(Math.round(W * previewScale * quality), Math.round(H * previewScale * quality));
    if (project.clips?.length) {
      stage.media = frames();
      frames().live(project, tk, playing);
    }
    stage.paint(timeline, project, tk, { safeZones: safe, hover: tool !== "none" && hover ? { square: hover, from: pending ?? undefined } : null, overlay: tab === "layers" || tab === "clip" ? ovSel : null, badgeSelected: badgeSel, clipBox: selectedClipBox(tk), cardPart: tool === "none" && partSel ? partSel.id : null });
  };
  /** Contact sheet for the AI review: each scene just after its start and at its middle, labelled with second and scene. */
  const renderSheet = async (): Promise<ContactSheet | null> => {
    const stage = stageRef.current;
    if (!stage || !ready) return null;
    setPlaying(false);
    const times = sheetTimes(timeline);
    const portrait = H > W;
    const cols = portrait ? 6 : 4;
    const cellW = portrait ? 240 : 360;
    const cellH = Math.round((cellW * H) / W);
    const band = 26;
    const sheet = document.createElement("canvas");
    sheet.width = cols * cellW;
    sheet.height = Math.ceil(times.length / cols) * (cellH + band);
    const sc = sheet.getContext("2d");
    if (!sc) return null;
    sc.fillStyle = "#111";
    sc.fillRect(0, 0, sheet.width, sheet.height);
    stage.setSize(Math.round(W * 0.4), Math.round(H * 0.4));
    for (let i = 0; i < times.length; i++) {
      const { t: tk, scene } = times[i];
      stage.paint(timeline, project, tk, {});
      const x = (i % cols) * cellW;
      const y = Math.floor(i / cols) * (cellH + band);
      sc.drawImage(stage.out, x, y + band, cellW, cellH);
      sc.fillStyle = "#fff";
      sc.font = "600 15px sans-serif";
      sc.fillText(`${tk.toFixed(1)}s · S${scene + 1}`, x + 8, y + 18);
      // Let the page breathe between frames: a long video has two dozen of them.
      await new Promise((r) => window.setTimeout(r, 0));
    }
    paint(time);
    return { data: sheet.toDataURL("image/jpeg", 0.72).split(",")[1] ?? "", times };
  };

  // Pictures over the video are decoded once; the preview repaints when they are ready.
  useEffect(() => {
    if (!project.overlays?.length) return;
    let live = true;
    void loadOverlayImages(project).then(() => live && setImagesTick((n) => n + 1));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id, project.overlays]);
  void imagesTick;

  useEffect(() => {
    if (!playing && ready) paint(time);
  });

  // ---- playback
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    // After an edit that rebuilt the timeline the new loop carries on from where the old one stopped (the state is not updated per frame).
    const at = resumeRef.current ?? time;
    resumeRef.current = null;
    playRef.current = { start: performance.now(), from: at >= timeline.total - 0.05 ? 0 : at };
    // While the voice is being recorded the speakers stay quiet, so the microphone hears only the voice.
    if (!voiceRec) {
      audio().speakers(true);
      audio().schedule(timeline, playRef.current.from, mix());
    }
    // The playhead lives in refs and straight in the DOM while playing: a state update per frame would redraw the whole editor (scene list, panels) 60 times a second.
    const frameMs = 1000 / Math.max(24, Math.min(project.video.fps || 30, 30));
    let last = 0;
    let quality = 1;
    let cost = 0;
    let frames = 0;
    let shown = playRef.current.from;
    let scene = sel;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      // A 120 Hz screen would paint four videos' worth of frames; the video has 30.
      if (now - last < frameMs - 2) return;
      last = now;
      const tk = playRef.current.from + (performance.now() - playRef.current.start) / 1000;
      shown = tk;
      if (tk >= timeline.total) {
        cancelAnimationFrame(raf);
        setTime(timeline.total);
        setPlaying(false);
        voiceRec?.stop();
        paint(timeline.total);
        return;
      }
      const t0 = performance.now();
      paint(tk, quality);
      // A device that cannot keep up gets a smaller (still smooth) picture while playing; paused, it is sharp again.
      cost = cost * 0.8 + (performance.now() - t0) * 0.2;
      if (++frames % 12 === 0) {
        if (cost > frameMs * 0.8 && quality > 0.45) quality = Math.max(0.45, quality * 0.8);
        else if (cost < frameMs * 0.3 && quality < 1) quality = Math.min(1, quality * 1.15);
      }
      headRef.current?.(tk);
      if (tcRef.current) tcRef.current.textContent = timecode(tk);
      // The scene list follows the playhead; the editor redraws only when the scene changes.
      const i = timeline.scenes.findIndex((c) => tk >= c.start && tk < c.start + c.dur);
      if (i >= 0 && i !== scene) {
        scene = i;
        setSel(i);
        setTime(tk);
      }
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      resumeRef.current = Math.min(shown, timeline.total);
      setTime(resumeRef.current);
      soundsRef.current?.cancel();
      voiceRec?.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, timeline]);

  useEffect(() => {
    if (!playing) resumeRef.current = null;
  }, [playing]);

  const selectScene = (i: number) => {
    setPlaying(false);
    setSel(i);
    setPending(null);
    setTime(showcase(timeline, i));
  };

  /** Moves the playhead; the scene under it becomes the selected one, as in an editing program. */
  const seekTo = (tk: number) => {
    setPlaying(false);
    const next = Math.min(timeline.total, Math.max(0, tk));
    setTime(next);
    const i = sceneAt(timeline, next);
    if (i >= 0 && i !== sel) {
      setSel(i);
      setPending(null);
    }
  };

  // ---- drawing on the board
  const squareFromEvent = (e: MouseEvent): string | null => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return null;
    const r = canvas.getBoundingClientRect();
    return stage.squareAt((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
  };
  const onBoardClick = (e: MouseEvent) => {
    if (tool === "none") return;
    const sq = squareFromEvent(e);
    if (!sq) return;
    if (tool === "mark") {
      const has = scene.marks.some((m) => m.square === sq);
      updateScene({ marks: has ? scene.marks.filter((m) => m.square !== sq) : [...scene.marks, { square: sq, tone }] });
      return;
    }
    if (!pending) return setPending(sq);
    if (pending !== sq) {
      const exists = scene.arrows.some((a) => a.from === pending && a.to === sq);
      updateScene({ arrows: exists ? scene.arrows.filter((a) => !(a.from === pending && a.to === sq)) : [...scene.arrows, { from: pending, to: sq, tone }] });
    }
    setPending(null);
  };

  // ---- pictures over the video: dragged in the preview while the layers tab is open
  // A grab is a move (keeps the offset to the layer's centre) or a scale (the handle in the corner; the layer grows with the distance
  // of the mouse from its centre). The move badge is dragged the same way, with id "badge".
  const dragRef = useRef<{ id: string; mode: "move" | "size"; dx: number; dy: number; d0: number; size0: number; homeX: number; homeY: number } | null>(null);
  const [badgeSel, setBadgeSel] = useState(false);
  const pointIn = (e: PointerEvent): [number, number] | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const r = canvas.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
  };
  // Photos and films: the scale handle of the selected one, then any one under the mouse (a text or picture layer on top wins while the layers tab is open).
  const clipDrag = useRef<{ id: string; mode: "move" | "size"; x0: number; y0: number; d0: number; fx0: ReturnType<typeof fxOf>; kt: number } | null>(null);
  const onClipDown = (e: PointerEvent): boolean => {
    if (tool !== "none" || !project.clips?.length) return false;
    const pt = pointIn(e);
    if (!pt) return false;
    const [px, py] = [pt[0] * W, pt[1] * H];
    const u = Math.min(W, H) / 1080;
    const f = frames();
    const grab = (c: NonNullable<typeof project.clips>[number], mode: "move" | "size") => {
      const [sw, sh] = f.sizeOf(c.media);
      const kt = c.start + Math.max(0, time - c.position);
      const b = clipBox(fxOf(c.props), kt, sw, sh, W, H);
      e.preventDefault();
      (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
      clipDrag.current = { id: c.id, mode, x0: pt[0], y0: pt[1], d0: Math.max(1, Math.hypot(px - b.cx, py - b.cy)), fx0: fxOf(c.props), kt };
      setClipSel(c.id);
      setOvSel(null);
      if (tab !== "layers" && tab !== "clip") setTab("clip");
      return true;
    };
    const cur = clipSel ? project.clips.find((x) => x.id === clipSel) : undefined;
    if (cur && time >= cur.position && time < cur.position + clipLength(cur)) {
      const [sw, sh] = f.sizeOf(cur.media);
      const h = boxHandle(clipBox(fxOf(cur.props), cur.start + Math.max(0, time - cur.position), sw, sh, W, H));
      if (Math.hypot(px - h.x, py - h.y) < Math.max(22 * u, 28 / Math.max(0.05, view.w / W))) return grab(cur, "size");
    }
    if (tab === "layers" && overlayAt(project, timeline, time, pt[0], pt[1], W, H)) return false;
    const hit = clipAt(project, f.kinds, (m) => f.sizeOf(m), time, pt[0], pt[1], W, H);
    if (hit) return grab(hit, "move");
    if (clipSel) setClipSel(null);
    return false;
  };
  const onClipMove = (e: PointerEvent): boolean => {
    const d = clipDrag.current;
    if (!d) return false;
    const pt = pointIn(e);
    if (!pt) return true;
    const next =
      d.mode === "move"
        ? moveFx(d.fx0, d.kt, pt[0] - d.x0, pt[1] - d.y0)
        : scaleFx(d.fx0, d.kt, Math.hypot(pt[0] * W - (clipBoxNow(d)?.cx ?? 0), pt[1] * H - (clipBoxNow(d)?.cy ?? 0)) / d.d0);
    update((p) => ({ ...p, clips: (p.clips ?? []).map((c) => (c.id === d.id ? { ...c, props: next as Record<string, unknown> } : c)) }));
    return true;
  };
  /** The box the grab started on (kept from the properties at the start, so scaling is measured from a fixed centre). */
  const clipBoxNow = (d: NonNullable<typeof clipDrag.current>) => {
    const c = project.clips?.find((x) => x.id === d.id);
    if (!c) return null;
    const [sw, sh] = frames().sizeOf(c.media);
    return clipBox(d.fx0, d.kt, sw, sh, W, H);
  };
  // Elements of an off-board card (search bar, panel, call...): picked in the preview and moved by hand while the video is paused (Scene.shift).
  const [partSel, setPartSel] = useState<{ scene: string; id: string } | null>(null);
  const partDrag = useRef<{ scene: string; id: string; x0: number; y0: number; from: Scene } | null>(null);
  const onPartDown = (e: PointerEvent): boolean => {
    if (tool !== "none" || playing) return false;
    const pt = pointIn(e);
    const cur = timeline.scenes[sceneAt(timeline, time)]?.scene;
    if (!pt || !cur) return false;
    const hit = cardPartAt(cardPartBoxes(), cur.id, pt[0], pt[1]);
    if (!hit) {
      if (partSel) setPartSel(null);
      return false;
    }
    e.preventDefault();
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    partDrag.current = { scene: cur.id, id: hit.id, x0: pt[0], y0: pt[1], from: cur };
    setPartSel({ scene: cur.id, id: hit.id });
    return true;
  };
  const onPartMove = (e: PointerEvent): boolean => {
    const d = partDrag.current;
    if (!d) return false;
    const pt = pointIn(e);
    if (!pt) return true;
    const next = shiftPart(d.from, d.id, pt[0] - d.x0, pt[1] - d.y0);
    update((p) => ({ ...p, scenes: p.scenes.map((c) => (c.id === d.scene ? next : c)) }), t("Element verschoben"));
    return true;
  };
  // Size without the corner handle: the mouse wheel or two fingers on the selected photo or film scale it around its centre.
  const scaleSelectedClip = (factor: number) => {
    const c = clipSel ? project.clips?.find((x) => x.id === clipSel) : undefined;
    if (!c || time < c.position || time >= c.position + clipLength(c)) return false;
    const kt = c.start + Math.max(0, time - c.position);
    update((p) => ({ ...p, clips: (p.clips ?? []).map((x) => (x.id === c.id ? { ...x, props: scaleFx(fxOf(x.props), kt, factor) as Record<string, unknown> } : x)) }), t("Größe geändert"));
    return true;
  };
  const touches = useRef(new Map<number, [number, number]>());
  const pinchGap = useRef(0);
  const onCanvasWheel = (e: WheelEvent) => {
    if (tool !== "none" || !clipSel) return;
    if (scaleSelectedClip(Math.exp(-e.deltaY * 0.0015))) e.preventDefault();
  };
  const onPinchDown = (e: PointerEvent) => {
    if (e.pointerType !== "touch") return;
    touches.current.set(e.pointerId, [e.clientX, e.clientY]);
    if (touches.current.size === 2) {
      const [a, b] = [...touches.current.values()];
      pinchGap.current = Math.hypot(a[0] - b[0], a[1] - b[1]);
      // The first finger had started a move: the pinch only scales.
      clipDrag.current = null;
      dragRef.current = null;
    }
  };
  const onPinchMove = (e: PointerEvent): boolean => {
    if (e.pointerType !== "touch" || !touches.current.has(e.pointerId)) return false;
    touches.current.set(e.pointerId, [e.clientX, e.clientY]);
    if (touches.current.size !== 2) return false;
    const [a, b] = [...touches.current.values()];
    const gap = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (pinchGap.current > 10 && gap > 10) scaleSelectedClip(gap / pinchGap.current);
    pinchGap.current = gap;
    return true;
  };
  const onPinchUp = (e: PointerEvent) => {
    touches.current.delete(e.pointerId);
    pinchGap.current = 0;
  };
  const onOverlayDown = (e: PointerEvent) => {
    onPinchDown(e);
    if (touches.current.size > 1) return;
    if (tool !== "none") return;
    const pt = pointIn(e);
    if (!pt) return;
    const [px, py] = [pt[0] * W, pt[1] * H];
    const u = Math.min(W, H) / 1080;
    const grab = (d: NonNullable<typeof dragRef.current>) => {
      e.preventDefault();
      (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
      dragRef.current = d;
    };
    const layersOpen = tab === "layers" || tab === "clip";
    // Scale handles of the selected layer and of the selected badge come first.
    const sel = layersOpen && ovSel ? (project.overlays ?? []).find((o) => o.id === ovSel) : undefined;
    if (sel) {
      const h = overlayHandle(sel, W, H);
      if (Math.hypot(px - h.x, py - h.y) < Math.max(22 * u, 28 / Math.max(0.05, view.w / W))) return grab({ id: sel.id, mode: "size", dx: 0, dy: 0, d0: Math.max(1, Math.hypot(px - sel.x * W, py - sel.y * H)), size0: sel.size, homeX: 0, homeY: 0 });
    }
    // The badge is measured in the preview canvas' own pixels (where it was painted).
    const cv = canvasRef.current!;
    const [cw, ch] = [cv.width, cv.height];
    const [qx, qy, cu] = [pt[0] * cw, pt[1] * ch, Math.min(cw, ch) / 1080];
    const bb = badgeBox();
    if (badgeSel && bb) {
      const h = handleOf(bb.cx, bb.cy, bb.r + 8 * cu);
      if (Math.hypot(qx - h.x, qy - h.y) < Math.max(22 * cu, 14)) return grab({ id: "badge", mode: "size", dx: 0, dy: 0, d0: Math.max(1, Math.hypot(qx - bb.cx, qy - bb.cy)), size0: project.video.badgeLook.size, homeX: bb.homeX, homeY: bb.homeY });
    }
    const hit = layersOpen ? overlayAt(project, timeline, time, pt[0], pt[1], W, H) : null;
    if (layersOpen) setOvSel(hit?.id ?? null);
    if (hit) {
      setBadgeSel(false);
      return grab({ id: hit.id, mode: "move", dx: hit.x - pt[0], dy: hit.y - pt[1], d0: 1, size0: hit.size, homeX: 0, homeY: 0 });
    }
    // The move badge: grabbed anywhere on its symbol.
    if (bb && Math.hypot(qx - bb.cx, qy - bb.cy) <= Math.max(bb.r, 18 * cu, 10) * 1.15) {
      setBadgeSel(true);
      return grab({ id: "badge", mode: "move", dx: bb.cx / cw - pt[0], dy: bb.cy / ch - pt[1], d0: 1, size0: project.video.badgeLook.size, homeX: bb.homeX, homeY: bb.homeY });
    }
    // Then a photo or film under the mouse (or the handle of the selected one).
    if (onClipDown(e)) {
      setBadgeSel(false);
      setPartSel(null);
      return;
    }
    setBadgeSel(false);
    onPartDown(e);
  };
  const onOverlayMove = (e: PointerEvent) => {
    if (onPinchMove(e)) return;
    if (onClipMove(e) || onPartMove(e)) return;
    const d = dragRef.current;
    const pt = d && pointIn(e);
    if (!d || !pt) return;
    const round = (n: number) => Math.round(n * 1000) / 1000;
    if (d.id === "badge") {
      const bb = badgeBox();
      const cv = canvasRef.current;
      if (!cv) return;
      const [cw, ch] = [cv.width, cv.height];
      if (d.mode === "size") {
        if (!bb) return;
        const size = Math.min(BADGE_SIZE_MAX, Math.max(BADGE_SIZE_MIN, (d.size0 * Math.hypot(pt[0] * cw - bb.cx, pt[1] * ch - bb.cy)) / d.d0));
        update((p) => ({ ...p, video: { ...p.video, badgeLook: { ...p.video.badgeLook, size: round(size) } } }));
        return;
      }
      const dx = Math.min(1, Math.max(-1, ((pt[0] + d.dx) * cw - d.homeX) / cw));
      const dy = Math.min(1, Math.max(-1, ((pt[1] + d.dy) * ch - d.homeY) / ch));
      update((p) => ({ ...p, video: { ...p.video, badgeLook: { ...p.video.badgeLook, dx: round(dx), dy: round(dy) } } }));
      return;
    }
    if (d.mode === "size") {
      const o = (project.overlays ?? []).find((x) => x.id === d.id);
      if (!o) return;
      const size = Math.min(1.5, Math.max(0.04, (d.size0 * Math.hypot(pt[0] * W - o.x * W, pt[1] * H - o.y * H)) / d.d0));
      update((p) => ({ ...p, overlays: (p.overlays ?? []).map((x) => (x.id === d.id ? { ...x, size: round(size) } : x)) }));
      return;
    }
    const x = Math.min(1, Math.max(0, pt[0] + d.dx));
    const y = Math.min(1, Math.max(0, pt[1] + d.dy));
    update((p) => ({ ...p, overlays: (p.overlays ?? []).map((o) => (o.id === d.id ? { ...o, x: round(x), y: round(y) } : o)) }));
  };
  const addImage = async (file: File) => {
    try {
      // Photos from a phone are huge: kept at most 1920 pixels on the long side, which is more than any video frame needs.
      const raw = await decodeImage(file);
      const [iw, ih] = "naturalWidth" in raw ? [raw.naturalWidth, raw.naturalHeight] : [raw.width, raw.height];
      const k = Math.min(1, 1920 / Math.max(iw, ih));
      let blob: Blob = file;
      if (k < 1 || file.size > 1.5e6) {
        const c = document.createElement("canvas");
        c.width = Math.round(iw * k);
        c.height = Math.round(ih * k);
        c.getContext("2d")!.drawImage(raw, 0, 0, c.width, c.height);
        const png = file.type === "image/png" || file.type === "image/webp";
        blob = (await new Promise<Blob | null>((r) => c.toBlob(r, png ? "image/png" : "image/jpeg", 0.9))) ?? file;
      }
      const id = newId("img");
      await saveAsset(id, blob);
      const img = await decodeImage(blob);
      rememberImage(id, img);
      const o = newOverlay(id, file.name.replace(/\.[a-z0-9]+$/i, "").slice(0, 60), scene.id, spotPlace("tr", imageAspect(img), W, H, project.video.safeZone));
      update((p) => ({ ...p, overlays: [...(p.overlays ?? []), o] }));
      setOvSel(o.id);
      // Mid-scene, where the picture is fully in (at the scene's end it is already fading out).
      const c = timeline.scenes[sel];
      if (c) setTime(c.start + c.dur / 2);
    } catch {
      window.alert?.(t("Dieses Bild kann der Browser nicht lesen. Nimm JPG, PNG oder WebP."));
    }
  };
  /**
   * Photos and films dropped into the video as free layers: imported into the media library, laid on a free track from the playhead
   * and set as a rounded window with a soft fade, so they sit in the picture. They are then moved and resized in the preview
   * and shaped in the "Clip" tab; their timing is the clip's bar on the timeline.
   */
  /**
   * The song under the video as a clip on an audio track, so it can be cut like any sound: split, trimmed at both ends, moved,
   * faded. The bed is switched off (the clip plays the same stretch, from the song start the video had).
   */
  const musicToClip = async () => {
    const buf = clipsLive ? clips.music : null;
    if (project.video.music !== "file" || !buf) return;
    setPlaying(false);
    const channels = Array.from({ length: buf.numberOfChannels }, (_, i) => buf.getChannelData(i));
    const name = `${(project.video.musicName || t("Musik")).replace(/\.[^.]+$/, "")}.wav`;
    const file = new File([encodeWav(channels, buf.sampleRate)], name, { type: "audio/wav" });
    const r = await addMediaFiles([{ file }], probeFile, () => newId("m"));
    const m = r.added[0] ?? (await loadMediaLibrary()).find((x) => sameMedia(x, file));
    if (!m) return;
    const from = Math.max(0, Math.min(project.video.musicStart, Math.max(0, m.duration - 0.5)));
    update((p) => {
      const { project: q, clip } = addToTimeline(p, m, 0, newId);
      // The whole song from the point the video started on; the ends are then trimmed in the timeline.
      const end = m.duration;
      return { ...q, video: { ...q.video, music: "none" }, clips: (q.clips ?? []).map((c) => (c.id === clip.id ? { ...c, start: from, end } : c)) };
    }, t("Musik auf Audiospur gelegt"));
    setTime(0);
  };
  const addMediaLayer = async (files: File[]) => {
    const r = await addMediaFiles(
      files.map((file) => ({ file })),
      probeFile,
      () => newId("m"),
    );
    const m = r.added.find((x) => x.kind !== "audio");
    if (!m) return;
    setPlaying(false);
    const len = lengthOf(m);
    const at = Math.max(0, Math.min(time, timeline.total - Math.min(len, timeline.total)));
    const spot: ClipSpot = H > W * 1.2 ? "center" : "tr";
    let made = "";
    update((p) => {
      const { project: q, clip } = addToTimeline(p, m, at, newId);
      made = clip.id;
      return { ...q, clips: (q.clips ?? []).map((c) => (c.id === clip.id ? { ...c, props: layerFx(m, spot, W, H, c) as Record<string, unknown> } : c)) };
    });
    setClipSel(made);
    setOvSel(null);
    setTab("clip");
    setTime(at);
  };
  const addText = (style: TextStyle) => {
    const info = project.players;
    const first: Record<TextStyle, [string, string]> = {
      ...(Object.fromEntries(MOTION_STYLES.map((st) => [st, [MOTION[st].text, MOTION[st].sub]])) as Record<MotionStyle, [string, string]>),
      lower: info ? [info.white || t("Weiß"), [info.whiteTitle, info.whiteElo].filter(Boolean).join(" · ")] : [t("Dein Name"), t("Schachtrainer")],
      title: [project.name, ""],
      note: [t("Merke: Erst entwickeln, dann angreifen."), ""],
      quote: [t("Dein Zitat"), t("Quelle")],
      tag: [t("Wichtig"), ""],
      logo: ["", ""],
      comment: [t("Wie spielt man gegen diese Eröffnung?"), "@viewer"],
      follow: [BRAND, t("Jeden Tag eine Falle")],
      counter: ["+350 Elo", t("in 30 Tagen")],
      engage: [t("Doppeltippen, wenn es dir geholfen hat"), t("Kommentier deine Variante, speicher es für später")],
      ring: ["74%", t("Genauigkeit")],
      bars: [t("Fehler | 42%; Zeitnot | 31%; Eröffnung | 12%"), ""],
      versus: [t("Du | Gegner"), "1520 | 1480"],
      eval: ["+2.4", t("Weiß steht besser")],
      rating: ["1530", "+42"],
      streak: ["3/5", t("Siege in Folge")],
      check: [t("Bester Zug"), "Qxf7#"],
      alert: [t("Patzer"), t("Die Dame steht ungedeckt")],
      countdown: ["3", t("Los")],
      badge: [t("Top 1%"), t("Genauigkeit")],
      headline: [t("Die Falle, in die jeder tappt"), t("Neu")],
      ticker: [t("Gratis  Ohne Anmeldung  Im Browser"), ""],
      burst: [t("Matt!"), ""],
      typed: [t("Was spielt Schwarz?"), ""],
      glitch: [t("Das war ein Fehler"), ""],
      marker: [t("Das ist der Trick"), ""],
      slab: [t("Dein Name"), t("Schachtrainer")],
    };
    const [title, sub] = first[style];
    const made = newTextOverlay(style, scene.id, W, H, title, sub, project.video.safeZone);
    // A card already fills the top and middle with its own words: the new text goes to the free lower third, not over them.
    const o = scene.card !== "none" && made.y < CARD_FREE_Y ? { ...made, y: CARD_FREE_Y } : made;
    update((p) => ({ ...p, overlays: [...(p.overlays ?? []), o] }));
    setOvSel(o.id);
    const c = timeline.scenes[sel];
    if (c) setTime(c.start + Math.min(c.dur / 2, 1.2));
  };
  // The picture file stays in the store, so undo can bring the picture back; files no project uses any more are
  // cleared when the studio opens (sweepAssets).
  const removeOverlay = (o: { id: string }) => {
    update((p) => ({ ...p, overlays: (p.overlays ?? []).filter((x) => x.id !== o.id) }));
    setOvSel(null);
  };

  // ---- gallery: a ready-made piece at the playhead (or at the second it was dropped on), one undo step
  const insertPreset = (preset: Preset, at = time) => {
    const r = applyPreset(project, promoWanted() ? preset : withoutPromo(preset), { time: at, spans: timeline.scenes.map((c) => ({ start: c.start, dur: c.dur })), size: [W, H] });
    update(() => r.project, `Insert ${preset.name}`);
    setPlaying(false);
    setPending(null);
    setClipSel(null);
    setOvSel(r.overlay ?? null);
    if (r.scene !== undefined) setSel(r.scene);
    setTime(Math.max(0, r.seek));
  };
  const dropPreset = (e: DragEvent, at?: number) => {
    const id = e.dataTransfer?.getData(PRESET_DRAG_TYPE);
    const preset = id ? presetById(id) : undefined;
    if (!preset) return;
    e.preventDefault();
    insertPreset(preset, at ?? time);
  };

  // ---- scenes
  const addScene = () => {
    const base = scene;
    const fresh = makeScene({ camera: base.camera, title: base.card === "none" ? base.title : "", mood: base.mood });
    update((p) => ({ ...p, scenes: [...p.scenes.slice(0, sel + 1), fresh, ...p.scenes.slice(sel + 1)] }));
    setSel(sel + 1);
  };
  const addSceneAfter = (i: number) => {
    const base = project.scenes[i] ?? scene;
    const fresh = makeScene({ camera: base.camera, title: base.card === "none" ? base.title : "", mood: base.mood });
    update((p) => ({ ...p, scenes: [...p.scenes.slice(0, i + 1), fresh, ...p.scenes.slice(i + 1)] }));
    setSel(i + 1);
  };
  /** Camera settings of one scene (angle, zoom, turn, focus, edit camera) for all scenes. */
  const cameraToAll = (i: number) => {
    const from = project.scenes[i];
    if (!from) return;
    update((p) => ({
      ...p,
      scenes: p.scenes.map((s) => {
        const { reelCamera: _drop, ...rest } = s;
        return { ...rest, camera: from.camera, zoom: from.zoom, orbit: from.orbit, focus: from.focus, cameras: [...from.cameras], ...(from.reelCamera ? { reelCamera: from.reelCamera } : {}) };
      }),
    }));
  };
  const moveScene = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= project.scenes.length) return;
    update((p) => {
      const list = p.scenes.slice();
      [list[i], list[j]] = [list[j], list[i]];
      return { ...p, scenes: list };
    });
    setSel(j);
  };
  const duplicateScene = (i: number) => {
    update((p) => ({ ...p, scenes: [...p.scenes.slice(0, i + 1), { ...p.scenes[i], id: newId(), moves: "" }, ...p.scenes.slice(i + 1)] }));
    setSel(i + 1);
  };
  const removeScene = (i: number) => {
    if (project.scenes.length <= 1) return;
    update((p) => ({ ...p, scenes: p.scenes.filter((_, k) => k !== i) }));
    // Removing a scene above the selected one keeps the same scene selected.
    setSel(Math.max(0, Math.min(i < sel ? sel - 1 : sel, project.scenes.length - 2)));
  };

  // ---- the fast lane: best moments of own and friends' games, then the trap library, straight into the clip maker
  const openViral = async () => {
    setDialog("viral");
    if (viralIdeas) return;
    let own: VideoIdea[] = [];
    try {
      const [games, names, players] = await Promise.all([listGames(), getSetting<string[]>("usernames", []), loadPlayers()]);
      const friends = players.filter((p) => p.friend && !p.hidden).map((p) => ({ name: p.name, usernames: playerUsernames(p) }));
      own = gameIdeas(games, { mine: names, friends }).slice(0, 12);
    } catch {
      // No games on this device: the trap library alone still makes clips.
    }
    setViralIdeas([...own, ...libraryIdeas()]);
  };

  // ---- projects
  const openProject = (p: StudioProject) => {
    setProjects((list) => [p, ...list]);
    setProjectId(p.id);
    setSel(0);
    setTime(0);
    setDialog(null);
  };
  const removeProject = () => {
    if (!confirmDelete()) return;
    removedRef.current.add(project.id);
    const rest = projects.filter((p) => p.id !== project.id);
    const next = rest.length ? rest : [TEMPLATES[0].make()];
    setProjects(next);
    setProjectId(next[0].id);
    setSel(0);
  };
  const exportJson = () => download(new Blob([JSON.stringify(project, null, 2)], { type: "application/json" }), `${FILE_PREFIX}-studio-${slug(project.name)}.json`);
  const importJson = async (file: File) => {
    try {
      const p = normalizeProject(JSON.parse(await file.text()));
      openProject({ ...p, id: newId("p"), updatedAt: Date.now() });
    } catch {
      window.alert?.(t("Die Datei ist kein lesbares Studio-Projekt."));
    }
  };

  // ---- export
  /** Exports what the export window planned: size, frame rate, bitrates, range and kind (media/exportProfiles.ts). */
  const startExport = async (ep: ExportPlan) => {
    // Phones and tablets only start audio inside the tap itself, so this comes before every await.
    void audio().wake();
    setExportOpen(false);
    setPlaying(false);
    const out = document.createElement("canvas");
    let stage: StudioStage;
    try {
      stage = new StudioStage(out);
      await stage.load();
    } catch (e) {
      setExp({ phase: "error", progress: 0, error: e instanceof Error ? e.message : String(e) });
      return;
    }
    const EW = ep.w;
    const EH = ep.h;
    const len = Math.max(0, ep.to - ep.from);
    const done = { w: EW, h: EH, fps: ep.fps, file: ep.file, kind: ep.kind };
    stage.setSize(EW, EH);
    await loadOverlayImages(project);
    // The export has its own film players: they seek to every exact frame instead of running along.
    const media = new MediaFrames();
    const finish = () => {
      stage.destroy();
      media.destroy();
    };
    if (project.clips?.length) {
      await media.sync(project, mediaLib);
      stage.media = media;
    }
    cancelRef.current = false;
    setExp({ phase: "recording", progress: 0 });
    // A still picture: the frame at the in point, at full size.
    if (ep.kind === "frame") {
      await media.exact(project, ep.from);
      stage.paint(timeline, project, ep.from);
      const blob = await new Promise<Blob | null>((r) => out.toBlob(r, "image/png"));
      finish();
      if (!blob) return setExp({ phase: "error", progress: 0, error: t("Das Bild ließ sich nicht speichern.") });
      return setExp({ phase: "done", progress: 1, blob, url: URL.createObjectURL(blob), ext: "png", sound: "none", ...done });
    }
    const sounds = audio();
    // The generated music is rendered for this exact video first (a few seconds), so the file always carries the current track.
    let genBuf = gen?.key === key ? gen.buf : null;
    if (project.video.music === "generated" && !genBuf && ep.kind !== "video") {
      try {
        genBuf = await renderGen(plan);
      } catch {
        genBuf = null;
      }
    }
    // The sound of photos, films and audio clips is decoded in the background after every edit; an export started right after an
    // edit waits for it instead of leaving those clips out of the file.
    const clipSounds = project.clips?.length ? await frames().mix(project, mediaLib, (d) => audio().decode(d)).catch(() => clipSnd) : clipSnd;
    const audioMix = mix(genBuf, clipSounds);
    const progress = (k: number) => setExp((x) => (x && x.phase === "recording" ? { ...x, progress: k } : x));
    // The sound alone, mixed offline and written as a WAV file.
    if (ep.kind === "audio") {
      try {
        const r = await renderMix({ mix: audioMix, duration: len, timeline, from: ep.from });
        finish();
        if (!r) throw new Error(t("Kein Ton zum Exportieren."));
        const blob = encodeWav([r.rendered.getChannelData(0), r.rendered.getChannelData(1)], r.rendered.sampleRate);
        return setExp({ phase: "done", progress: 1, blob, url: URL.createObjectURL(blob), ext: "wav", sound: r.peak > 0.001 ? "recorded" : "none", ...done });
      } catch (e) {
        finish();
        return setExp({ phase: "error", progress: 0, error: e instanceof Error ? e.message : String(e) });
      }
    }
    const fileMix = ep.kind === "av" ? audioMix : null;
    let soundResult: ExportState["sound"] = fileMix && mixHasSound(fileMix, timeline) ? "recorded" : "none";
    // Fast path: frames as fast as the device renders them, no waiting for the video's length.
    if (await canExportFast(EW, EH, ep.fps, !!fileMix)) {
      try {
        const blob = await exportFast({
          canvas: out,
          fps: ep.fps,
          duration: len,
          from: ep.from,
          videoBitrate: ep.videoBitrate,
          audioBitrate: ep.audioBitrate,
          prepare: project.clips?.length ? (tk) => media.exact(project, tk) : undefined,
          paint: (tk) => stage.paint(timeline, project, tk),
          timeline,
          mix: fileMix,
          onProgress: progress,
          onAudio: ({ codec }) => (soundResult = codec !== "none" ? codec : fileMix && mixHasSound(fileMix, timeline) ? "lost" : "none"),
          isCancelled: () => cancelRef.current,
        });
        if (!blob) {
          finish();
          return setExp(null);
        }
        // Check the file decodes before calling it done; if not, the real-time recording below takes over.
        if (!(await verifyPlayable(blob, EW, EH, len))) throw new Error("unplayable");
        finish();
        setExp({ phase: "done", progress: 1, blob, url: URL.createObjectURL(blob), ext: "mp4", sound: soundResult, ...done });
        return;
      } catch {
        // Some encoder setups fail late; the real-time recording below still works there.
        if (cancelRef.current) {
          finish();
          return setExp(null);
        }
        progress(0);
      }
    }
    sounds.speakers(false);
    try {
      await sounds.wake();
      if (!sounds.stream) throw new Error(t("Ton fehlt"));
      const { blob, type } = await recordVideo({
        canvas: out,
        fps: ep.fps,
        duration: len,
        paint: (tk) => {
          media.live(project, ep.from + tk, true);
          stage.paint(timeline, project, ep.from + tk);
        },
        audio: sounds.stream.stream,
        onStart: () => sounds.schedule(timeline, ep.from, fileMix ?? { ...audioMix, master: 0 }),
        onProgress: progress,
        isCancelled: () => cancelRef.current,
      });
      finish();
      sounds.speakers(true);
      if (cancelRef.current) return setExp(null);
      setExp({ phase: "done", progress: 1, blob, url: URL.createObjectURL(blob), ext: type.ext, sound: soundResult, ...done });
    } catch (e) {
      finish();
      sounds.speakers(true);
      setExp({ phase: "error", progress: 0, error: e instanceof Error ? e.message : String(e) });
    }
  };
  const closeExport = () => {
    if (exp?.url) URL.revokeObjectURL(exp.url);
    setExp(null);
  };

  const type = useMemo(() => videoType(), []);
  /** Right-click menu of one scene (list and timeline). */
  const sceneMenu = (i: number): MenuItem[] => {
    const c = timeline.scenes[i];
    const speed = Math.max(0.3, project.video.speed || 1);
    const n = project.scenes.length;
    return [
      { label: t("Szene {0} auswählen", { 0: i + 1 }), onClick: () => selectScene(i), disabled: i === sel },
      { sep: true },
      { label: t("Neue Szene danach"), onClick: () => addSceneAfter(i) },
      { label: t("Duplizieren"), onClick: () => duplicateScene(i) },
      { sep: true },
      { label: t("Nach oben"), onClick: () => moveScene(i, -1), disabled: i === 0 },
      { label: t("Nach unten"), onClick: () => moveScene(i, 1), disabled: i === n - 1 },
      { sep: true },
      { label: t("0,5 s länger"), onClick: () => c && setSceneLength(i, c.dur / speed + 0.5) },
      { label: t("0,5 s kürzer"), onClick: () => c && setSceneLength(i, Math.max(0.5, c.dur / speed - 0.5)), disabled: !c || c.dur / speed <= 0.6 },
      { sep: true },
      { label: t("Kamera für alle Szenen übernehmen"), onClick: () => cameraToAll(i), disabled: n < 2 },
      { sep: true },
      { label: t("Löschen"), danger: true, onClick: () => removeScene(i), disabled: n <= 1 },
    ];
  };
  /** Right-click menu of the picture: what can be done at the clicked square. */
  const stageMenu = (e: MouseEvent): MenuItem[] => {
    const sq = squareFromEvent(e);
    const items: MenuItem[] = [{ label: playing ? t("Pause") : t("Abspielen"), hint: t("Leertaste"), onClick: () => setPlaying(!playing) }, { sep: true }];
    if (sq) {
      const has = scene.marks.some((m) => m.square === sq);
      items.push({ label: has ? t("Markierung auf {sq} entfernen", { sq }) : t("{sq} markieren", { sq }), onClick: () => updateScene({ marks: has ? scene.marks.filter((m) => m.square !== sq) : [...scene.marks, { square: sq, tone }] }) });
      items.push({
        label: t("Pfeil ab {sq} beginnen", { sq }),
        onClick: () => {
          setTool("arrow");
          setPending(sq);
          setTime(showcase(timeline, sel));
        },
      });
    }
    items.push(
      { label: t("Pfeil zeichnen"), checked: tool === "arrow", onClick: () => (setTool(tool === "arrow" ? "none" : "arrow"), setPending(null)) },
      { label: t("Felder markieren"), checked: tool === "mark", onClick: () => (setTool(tool === "mark" ? "none" : "mark"), setPending(null)) },
      { sep: true },
      { label: t("Text einfügen: Notiz"), onClick: () => (addText("note"), setTab("layers")) },
      { label: t("Text einfügen: Namensschild"), onClick: () => (addText("lower"), setTab("layers")) },
      { label: t("Text einfügen: Hinweis"), onClick: () => (addText("tag"), setTab("layers")) },
      { sep: true },
      { label: t("Sichere Zone zeigen"), checked: safe, onClick: () => setSafe(!safe) },
      { label: t("Szene {0} duplizieren", { 0: sel + 1 }), onClick: () => duplicateScene(sel) },
    );
    return items;
  };
  /** Right-click menu of the timeline: scenes, layers and the empty lane. */
  const timelineMenu = (target: { kind: "scene"; i: number } | { kind: "layer"; id: string } | { kind: "lane"; at: number }): MenuItem[] => {
    if (target.kind === "scene") return sceneMenu(target.i);
    if (target.kind === "layer") {
      const o = (project.overlays ?? []).find((x) => x.id === target.id);
      if (!o) return [];
      return [
        { label: t("Ebene bearbeiten"), onClick: () => (setOvSel(o.id), setTab("layers")) },
        { label: t("Duplizieren"), onClick: () => update((p) => ({ ...p, overlays: [...(p.overlays ?? []), { ...o, id: newId("o") }] })) },
        { sep: true },
        { label: t("Löschen"), danger: true, onClick: () => removeOverlay(o) },
      ];
    }
    return [
      { label: playing ? t("Pause") : t("Hier abspielen"), onClick: () => (seekTo(target.at), setPlaying(true)) },
      { label: t("Playhead hierher"), onClick: () => seekTo(target.at) },
      { sep: true },
      { label: t("Text hier einfügen"), onClick: () => (seekTo(target.at), addText("note"), setTab("layers")) },
      { label: t("Neue Szene danach"), onClick: () => addSceneAfter(sceneAt(timeline, target.at) >= 0 ? sceneAt(timeline, target.at) : sel) },
    ];
  };
  // Cached while only the playhead moves: 100+ scenes are 100+ rows to diff, and a row cannot change without the project, the timeline or the selection changing.
  const sceneList = useMemo(
    () => (
        <ol>
          {project.scenes.map((s, i) => {
            const c = timeline.scenes[i];
            const err = positions[i]?.parsed.error;
            return (
              <li key={s.id} class={`studio-scene ${i === sel ? "on" : ""} ${err ? "bad" : ""}`} {...ctx.bind(() => sceneMenu(i))}>
                <button class="studio-scene-main" onClick={() => selectScene(i)}>
                  <span class="studio-scene-no">{i + 1}</span>
                  <span class="studio-scene-body">
                    {/* A move scene without a title (game videos) is named by its move. */}
                    <span class="studio-scene-title">{s.title || (s.card !== "none" ? CARD_LABEL[s.card] : s.moves.trim() || (s.leadIn ? t("Schneller Vorlauf") : t("Pause")))}</span>
                    <span class="studio-scene-meta">
                      {s.card !== "none" && <em>{CARD_LABEL[s.card]}</em>}
                      {s.label.trim() && s.card === "none" && <em>{s.label.trim()}</em>}
                      {s.moves.trim() && (s.title || s.card !== "none") ? <code>{s.moves.trim()}</code> : null}
                      <span>{c ? `${c.dur.toFixed(1)} s` : ""}</span>
                    </span>
                  </span>
                </button>
                {i === sel && (
                  <span class="studio-scene-tools">
                    <button onClick={() => moveScene(i, -1)} disabled={i === 0} title={t("Nach oben")}>
                      ↑
                    </button>
                    <button onClick={() => moveScene(i, 1)} disabled={i === project.scenes.length - 1} title={t("Nach unten")}>
                      ↓
                    </button>
                    <button onClick={() => duplicateScene(i)} title={t("Duplizieren")}>
                      ⧉
                    </button>
                    <button onClick={() => removeScene(i)} disabled={project.scenes.length <= 1} title={t("Löschen")}>
                      ✕
                    </button>
                  </span>
                )}
              </li>
            );
          })}
        </ol>
    ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [project, timeline, positions, sel],
  );
  /** A new real length for scene i (seconds as it plays, video tempo included); below its natural length the scene is squeezed. */
  const setSceneLength = (i: number, real: number) => {
    const c = timeline.scenes[i];
    if (!c) return;
    const speed = Math.max(0.3, project.video.speed || 1);
    updateScene({ duration: real * speed, squeeze: real < c.floorDur - 1e-6 }, i);
  };

  const hasSound = mixHasSound(mix(), timeline);
  const current = timeline.scenes[sel];
  const sceneError = positions[sel]?.parsed.error;

  // ---- editor shell: actions for menus and keys, docks, status (shell/)
  const pasteScene = () => {
    const c = clipboard.current;
    if (!c) return;
    if (c.kind === "layer") {
      const o = { ...c.layer, id: newId("o"), scene: scene.id };
      update((p) => ({ ...p, overlays: [...(p.overlays ?? []), o] }));
      setOvSel(o.id);
      return;
    }
    const fresh = { ...c.scene, id: newId() };
    update((p) => ({ ...p, scenes: [...p.scenes.slice(0, sel + 1), fresh, ...p.scenes.slice(sel + 1)] }));
    setSel(sel + 1);
  };
  const copySelection = () => {
    const o = ovSel ? (project.overlays ?? []).find((x) => x.id === ovSel) : null;
    clipboard.current = o ? { kind: "layer", layer: structuredClone(o) } : { kind: "scene", scene: structuredClone(scene) };
    setClipTick((n) => n + 1);
  };
  const saveFrame = () => {
    const stage = stageRef.current;
    if (!stage || !ready) return;
    setPlaying(false);
    stage.setSize(W, H);
    stage.paint(timeline, project, time, {});
    stage.out.toBlob((blob) => blob && download(blob, `${FILE_PREFIX}-${slug(project.name)}-${time.toFixed(2).replace(".", "_")}s.png`), "image/png");
    paint(time);
  };
  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen?.();
    else void rootRef.current?.requestFullscreen?.().catch(() => undefined);
  };
  const ownActions = studioActions({
    project,
    projects,
    timeline,
    time,
    sel,
    playing,
    tool,
    safe,
    hasLayer: !!ovSel,
    canUndo: history.current.past.length > 0,
    canRedo: history.current.future.length > 0,
    canPaste: !!clipboard.current,
    canExport: !!type && ready,
    fullscreen,
    layout,
    docks: dockDefs,
    views,
    undo,
    redo,
    clearHistory,
    setPlaying,
    seekTo,
    openDialog: (d: StudioDialog) => {
      if (d === "pgn") setPgnText("");
      setDialog(d);
    },
    openFile: () => fileRef.current?.click(),
    saveNow: () => {
      dirtyRef.current = true;
      flush();
    },
    saveAs: exportJson,
    duplicateProject: () => openProject({ ...structuredClone(project), id: newId("p"), name: t("{name} (Kopie)", { name: project.name }), updatedAt: Date.now() }),
    deleteProject: removeProject,
    openProject: setProjectId,
    setFormat: (format) => setVideo({ format }),
    saveFrame,
    speechSheet: () => download(new Blob([speechSheet(project)], { type: "text/plain" }), `${FILE_PREFIX}-sprechtext-${slug(project.name)}.txt`),
    exportVideo: () => setExportOpen(true),
    leave: () => navigate({ view: "admin" }),
    copy: copySelection,
    cut: () => {
      copySelection();
      if (ovSel) removeOverlay({ id: ovSel });
      else removeScene(sel);
    },
    paste: pasteScene,
    duplicate: () => {
      const o = ovSel ? (project.overlays ?? []).find((x) => x.id === ovSel) : null;
      if (o) update((p) => ({ ...p, overlays: [...(p.overlays ?? []), { ...o, id: newId("o") }] }));
      else duplicateScene(sel);
    },
    deleteItem: () => (ovSel ? removeOverlay({ id: ovSel }) : removeScene(sel)),
    addScene,
    openOutros: () => setDialog("outros"),
    moveScene: (d) => moveScene(sel, d),
    sceneLength: (d) => {
      const c = timeline.scenes[sel];
      const speed = Math.max(0.3, project.video.speed || 1);
      if (c) setSceneLength(sel, Math.max(0.5, c.dur / speed + d));
    },
    cameraToAll: () => cameraToAll(sel),
    autoText: () => {
      const pos = positions[sel];
      const r = pos ? autoScene(pos.before, scene.moves) : null;
      if (r) updateScene({ text: r.text, arrows: r.arrows, marks: r.marks });
    },
    editPosition: () => setDialog("board"),
    setTool: (tk) => {
      setTool(tk);
      setPending(null);
      if (tk !== "none") setTime(showcase(timeline, sel));
    },
    cancel: () => {
      setOvSel(null);
      setTool("none");
      setPending(null);
    },
    addText: (style) => {
      addText(style);
      setTab("layers");
      setLayout((l) => showDock(l, "properties", dockDefs));
    },
    editLayer: () => {
      setTab("layers");
      setLayout((l) => showDock(l, "properties", dockDefs));
    },
    setSafe,
    setLayout,
    simpleView: () => setLayout(() => ({ ...simpleLayout(dockDefs), size: layout.size })),
    advancedView: () => setLayout(() => ({ ...advancedLayout(dockDefs), size: layout.size })),
    toggleDock: (id) => setLayout((l) => toggleDock(l, id, dockDefs)),
    showDock: (id) => setLayout((l) => showDock(l, id, dockDefs)),
    saveView: () => {
      const name = window.prompt?.(t("Name der Ansicht"), t("Meine Ansicht {n}", { n: views.length + 1 }))?.trim();
      if (!name) return;
      const next = [...views.filter((v) => v.name !== name), { id: newId("v"), name: name.slice(0, 60), layout }];
      setViews(next);
      saveViews(next, dockDefs);
    },
    applyView: (id) => {
      const v = views.find((x) => x.id === id);
      if (v) setLayout(() => v.layout);
    },
    clearViews: () => {
      setViews([]);
      saveViews([], dockDefs);
    },
    toggleFullscreen,
    showShortcuts: () => setKeysOpen(true),
  });
  // Timeline, effects and media add their actions here; a later action with the same id takes over (mergeActions).
  // The timeline's own operations (razor, slicing, ripple, markers, clipboard of timeline items). The timeline fills apiRef while it
  // renders; the calls go through it at run time. Where the shell has a scene/layer version of the same id (copy, paste, delete ...),
  // the timeline's version runs only when something on the timeline is selected, otherwise the shell's one does.
  const tlApi: TimelineApi = new Proxy({} as TimelineApi, {
    get: (_t, k: string) => (k === "isRazor" || k === "isSnapping" || k === "isRipple" || k === "hasSelection" || k === "canPaste" ? () => (tlApiRef.current as never as Record<string, () => boolean>)?.[k]?.() ?? false : (...args: unknown[]) => (tlApiRef.current as never as Record<string, (...a: unknown[]) => void>)?.[k]?.(...args)),
  });
  const ownById = new Map(ownActions.map((a) => [a.id, a]));
  const timelineOwn: StudioAction[] = timelineActions(tlApi).map((a) => {
    const own = ownById.get(a.id);
    const base: StudioAction = { ...a, enabled: undefined };
    if (!own || !["copy", "cut", "paste", "duplicate", "deleteItem"].includes(a.id)) return base;
    const onTimeline = () => (a.id === "paste" ? tlApi.canPaste() : tlApi.hasSelection());
    // `enabled` is read when a key or menu is used (a getter), so a clip picked on the timeline can be deleted or cut even where
    // the shell's version says no (a single scene cannot be deleted, but a clip on the timeline can).
    return {
      ...own,
      get enabled() {
        return onTimeline() || own.enabled !== false;
      },
      run: () => (onTimeline() ? a.run() : own.run()),
    } as StudioAction;
  });
  // Sound of the free clips (media/audioEdit.ts): detach a film's sound onto an audio track, save it as a WAV, mute, level.
  const audioClip = (id: string | null = clipSel) => {
    const c = id ? project.clips?.find((x) => x.id === id) : undefined;
    return c ? { clip: c, item: mediaLib.find((m) => m.id === c.media && !m.source), project } : null;
  };
  const detachClipAudio = (id: string | null = clipSel) => {
    const cur = audioClip(id);
    if (!cur) return;
    const out = detachAudio(project, cur.clip.id, cur.item, newId);
    if (!out) return;
    update(() => out.project, t("Ton abtrennen"));
    setClipSel(out.clip.id);
  };
  const extractClipAudio = async (id: string | null = clipSel): Promise<string> => {
    const cur = audioClip(id);
    const blob = cur?.item ? await mediaFile(cur.item.id) : null;
    if (!cur?.item || !blob) return t("Die Datei ist nicht mehr in der Bibliothek.");
    try {
      const file = await extractAudioFile(cur.item, blob, (d) => audio().decode(d));
      const r = await addMediaFiles([{ file, folder: cur.item.folder }], probeFile, () => newId("m"));
      return r.added.length ? t("Als „{name}“ in der Medienbibliothek gespeichert.", { name: file.name }) : t("Diese Audiodatei ist schon in der Medienbibliothek.");
    } catch {
      return t("Der Film hat keinen lesbaren Ton.");
    }
  };
  const setClipById = (id: string, fn: (c: TrackClip) => TrackClip, label: string) => update((p) => ({ ...p, clips: (p.clips ?? []).map((x) => (x.id === id ? fn(x) : x)) }), label);
  const toggleClipSound = (id: string | null = clipSel) => {
    const cur = audioClip(id);
    if (cur) setClipById(cur.clip.id, (c) => setSoundOff(c, !isSoundOff(c)), t("Clip stumm"));
  };
  const normalizeClip = (id: string | null = clipSel) => {
    const cur = audioClip(id);
    const g = cur?.item?.peaks ? normalizeGain(cur.item.peaks, cur.clip.start, cur.clip.end) : null;
    if (cur && g !== null) setClipById(cur.clip.id, (c) => withClipFx(c, { volume: g === 1 ? undefined : g }), t("Lautstärke angleichen"));
  };
  /** Sound entries of a timeline clip's right-click menu. */
  const clipAudioMenu = (id: string): MenuItem[] =>
    audioActions({ clip: () => audioClip(id), detach: () => detachClipAudio(id), extract: () => void extractClipAudio(id), toggleSound: () => toggleClipSound(id), normalize: () => normalizeClip(id) })
      .filter((a) => a.enabled !== false)
      .map((a) => ({ label: a.label, onClick: a.run, ...(a.checked !== undefined ? { checked: a.checked } : {}) }));
  const clipArgs = {
    project,
    timeline,
    sel,
    overlay: ovSel,
    clip: clipSel,
    library: mediaLib,
    size: [W, H] as [number, number],
    time,
    onProject: update,
    onSeek: seekTo,
    onDetachAudio: (id: string) => detachClipAudio(id),
    onExtractAudio: (id: string) => extractClipAudio(id),
  };
  const actions: StudioAction[] = mergeActions(
    ownActions,
    timelineOwn,
    mediaActions({ importFiles: () => pickMediaFiles((f) => void importMedia(f, "")), openExport: () => setExportOpen(true), saveFrame, canExport: !!type && ready }),
    effectActions({ target: () => clipTarget(clipArgs) }) as StudioAction[],
    audioActions({ clip: () => audioClip(), detach: () => detachClipAudio(), extract: () => void extractClipAudio(), toggleSound: () => toggleClipSound(), normalize: () => normalizeClip() }) as StudioAction[],
    [{ id: "openGallery", label: t("Vorlagen einfügen"), icon: "gallery", run: () => setLayout((l) => showDock(l, "gallery", dockDefs)), desc: t("Fertige Szenen, Karten, Texte, Grafiken, Effekte und Outros, ein Klick am Abspielkopf") }],
  );
  const actionMap = new Map(actions.map((a) => [a.id, a]));
  useShortcuts(actions, keymap, !session && !keysOpen);
  const ToolBtn = ({ id }: { id: string }) => {
    const a = actionMap.get(id);
    if (!a) return null;
    const keys = keysLabel(keymap, id);
    const title = keys ? `${a.label} (${keys})` : a.label;
    return (
      <button class={`nle-tool ${a.checked ? "on" : ""}`} onClick={a.run} disabled={a.enabled === false} title={title} aria-label={title} aria-pressed={a.checked === undefined ? undefined : a.checked}>
        <Icon name={a.icon ?? "more"} size={17} />
      </button>
    );
  };
  /** What the timeline draws for a clip: thumbnail, name, length and waveform of its library file. */
  const mediaInfo = (id: string) => {
    const m = mediaLib.find((x) => x.id === id);
    return m ? { kind: m.kind, name: m.name, duration: m.kind === "image" ? 0 : m.duration, thumb: m.thumb || undefined, peaks: m.peaks ? m.peaks.data.map((v) => v / 255) : undefined } : undefined;
  };
  /** Files dropped from the computer onto the timeline: imported into the library, then laid one after another from the drop point. */
  const dropFiles = (files: File[], at: number) => {
    void addMediaFiles(
      files.map((file) => ({ file })),
      probeFile,
      () => newId("m"),
    ).then((r) => {
      let pos = at;
      for (const m of r.added) {
        update((p) => addToTimeline(p, m, pos, newId).project);
        pos += lengthOf(m);
      }
    });
  };
  const dockBody = (id: string): ComponentChildren => {
    if (id === "gallery") return <GalleryPanel project={project} time={time} onInsert={(p) => insertPreset(p)} onUndo={undo} />;
    if (id === "effects")
      return (
        <div class="studio-panel-body nle-fx">
          <EffectsDock
            onAdd={(kind) => {
              const tg = clipTarget(clipArgs);
              if (tg) tg.onChange({ ...(tg.fx ?? {}), effects: [...(tg.fx?.effects ?? []), newEffect(kind)] });
            }}
          />
        </div>
      );
    if (id === "transitions")
      return (
        <div class="studio-panel-body nle-fx">
          <SceneTransitionPanel
            scene={project.scenes[sel]}
            first={sel === 0}
            onChange={(patch) => update((p) => ({ ...p, scenes: p.scenes.map((x, i) => (i === sel ? { ...x, ...patch } : x)) }))}
          />
        </div>
      );
    if (id === "scenes")
      return (
        <div class="studio-scenes nle-scenes">
          <div class="studio-col-head">
            <span>{t("Szenen")}</span>
            <span class="studio-col-count">
              {project.scenes.length} · {fmtTime(timeline.total)}
            </span>
            <button class="studio-col-add" onClick={addScene} title={t("Neue Szene nach der gewählten")} aria-label={t("Neue Szene")}>
              <Icon name="plus" size={15} />
            </button>
            <button class="studio-col-add outro-btn" onClick={() => setDialog("outros")} title={t("Fertige Schlussclips, ein Klick hängt sie ans Ende")}>
              {t("Outro")}
            </button>
          </div>
          {sceneList}
        </div>
      );
    if (id === "timeline")
      return (
        <div class="studio-timeline nle-timeline">
          <EditTimeline
            media={mediaInfo}
            onDropFiles={dropFiles}
            onDropPreset={(id, at) => {
              const preset = presetById(id);
              if (preset) insertPreset(preset, at);
            }}
            project={project}
            timeline={timeline}
            time={time}
            sel={sel}
            playing={playing}
            beat={timeline.grid ? timeline.grid.period : project.style.view === "reel" ? REEL_BEAT : 0}
            overlay={ovSel}
            voice={ownVoice}
            music={clipsLive ? clips.music : null}
            musicStart={project.video.music === "file" ? project.video.musicStart : 0}
            headRef={headRef}
            onSeek={seekTo}
            onPlay={() => setPlaying(!playing)}
            onSelect={selectScene}
            onResize={setSceneLength}
            onOverlay={(id) => {
              setOvSel(id);
              if (id) setTab("layers");
            }}
            onProject={update}
            onClipSelect={(ids) => {
              if (ids.length === 1) {
                setClipSel(ids[0]);
                setOvSel(null);
                setTab("clip");
              } else if (!ids.length) setClipSel(null);
            }}
            bindMenu={ctx.bind}
            menuFor={timelineMenu}
            clipMenu={clipAudioMenu}
            apiRef={tlApiRef}
            onMusicToClip={project.video.music === "file" && clipsLive && clips.music ? () => void musicToClip() : undefined}
            localKeys={false}
            transport={false}
          >
            <div class="etl-tools nle-insert" role="group" aria-label={t("Einfügen")}>
              <ToolBtn id="importFiles" />
              <ToolBtn id="addTitle" />
              <ToolBtn id="arrowTool" />
            </div>
          </EditTimeline>
        </div>
      );
    if (id === "media")
      return (
        <div class="studio-panel-body nle-media">
          <MediaLibraryPanel project={project} time={time} onChange={update} onSeek={setTime} />
        </div>
      );
    if (id === "history") return <HistoryPanel history={history.current} onJump={jumpTo} onClear={clearHistory} />;
    if (id === "sounds")
      return (
        <div class="studio-panel-body nle-sounds">
          <SfxLibraryPanel project={project} timeline={timeline} time={time} audio={audio} onChange={(sfx) => update((p) => ({ ...p, sfx }))} />
          <SfxPanel project={project} time={time} audio={audio} onChange={(sfx) => update((p) => ({ ...p, sfx }))} onSeek={setTime} />
        </div>
      );
    if (id === "tools")
      return (
        <div class="studio-panel nle-tools">
          <div class="studio-subtabs" role="tablist">
            {TOOL_TABS.map(([tk, label]) => (
              <button key={tk} role="tab" aria-selected={toolTab === tk} class={toolTab === tk ? "on" : ""} onClick={() => setToolTab(tk)}>
                {label()}
              </button>
            ))}
          </div>
          <div class="studio-panel-body">
            {toolTab === "game" && (
              <GamePanel
                project={project}
                timeline={timeline}
                sel={sel}
                hasVoice={!!ownVoice}
                onProject={update}
                onVideo={setVideo}
                onPgn={() => (setPgnText(""), setDialog("pgn"))}
                onSession={(mode, first) => {
                  setPlaying(false);
                  setSession({ mode, first });
                }}
              />
            )}
            {toolTab === "ki" && (
              <AiPanel
                project={project}
                timeline={timeline}
                onProject={(next) => update(() => next)}
                onScene={(i) => {
                  setPlaying(false);
                  setSel(i);
                  setTab("szene");
                  setTime(showcase(timeline, i));
                }}
                renderSheet={renderSheet}
              />
            )}
            {toolTab === "edit" && (
              <EditHelp
                project={project}
                onProject={(next) => {
                  update(() => next);
                  setSel(0);
                }}
                onFirstTitle={(title) => updateScene({ title }, 0)}
              />
            )}
            {toolTab === "edit" && <PostText value={project.post ?? ""} onChange={(post) => update((p) => ({ ...p, post }))} />}
          </div>
        </div>
      );
    if (id === "properties")
      return (
        <div class="studio-panel nle-props">
          <div class="studio-tabs" role="tablist">
            {TAB_GROUPS.map((g) => (
              <button key={g.id} role="tab" aria-selected={g.tabs.includes(tab)} class={g.tabs.includes(tab) ? "on" : ""} onClick={() => !g.tabs.includes(tab) && setTab(g.tabs[0])}>
                <Icon name={g.icon} size={19} />
                <span>{g.id === "szene" ? t("Szene {0}", { 0: sel + 1 }) : g.label()}</span>
              </button>
            ))}
          </div>
          {(() => {
            const group = TAB_GROUPS.find((g) => g.tabs.includes(tab));
            return group && group.tabs.length > 1 ? (
              <div class="studio-subtabs" role="tablist">
                {group.tabs.map((tk) => (
                  <button key={tk} role="tab" aria-selected={tab === tk} class={tab === tk ? "on" : ""} onClick={() => setTab(tk)}>
                    {TAB_LABEL[tk]()}
                  </button>
                ))}
              </div>
            ) : null;
          })()}
          <div class="studio-panel-body">
            {tab === "szene" && scene && (
              <SceneEditor
                scene={scene}
                error={sceneError}
                lucena={project.video.lucena}
                perspective={project.video.perspective}
                effective={current?.dur ?? scene.duration}
                minimum={current?.floorDur ?? 1}
                speed={Math.max(0.3, project.video.speed || 1)}
                beat={timeline.grid ? timeline.grid.period : project.style.view === "reel" ? REEL_BEAT : 0}
                lengthAuto={Boolean(timeline.grid?.moves?.perBeat && current?.steps.length)}
                tool={tool}
                tone={tone}
                style={project.style}
                onTool={(tk) => {
                  setTool(tk);
                  setPending(null);
                  if (tk !== "none") setTime(showcase(timeline, sel));
                }}
                onTone={setTone}
                onChange={updateScene}
                layers={sceneTextLayers(project, scene.id)}
                onLayer={(id, patch) => update((p) => ({ ...p, overlays: (p.overlays ?? []).map((o) => (o.id === id ? { ...o, ...patch } : o)) }))}
                onBoard={() => setDialog("board")}
                first={sel === 0}
                onCameraAll={() => cameraToAll(sel)}
                onAuto={() => {
                  const pos = positions[sel];
                  const r = pos ? autoScene(pos.before, scene.moves) : null;
                  if (r) updateScene({ text: r.text, arrows: r.arrows, marks: r.marks });
                }}
              />
            )}
            {tab === "layers" && (
              <LayersPanel
                project={project}
                timeline={timeline}
                time={time}
                sel={sel}
                overlay={ovSel}
                size={[W, H]}
                onOverlay={setOvSel}
                onProject={update}
                onVideo={setVideo}
                onSeek={(tk) => {
                  setPlaying(false);
                  setTime(Math.min(timeline.total, Math.max(0, tk)));
                  const i = timeline.scenes.findIndex((c) => tk >= c.start && tk < c.start + c.dur);
                  if (i >= 0) setSel(i);
                }}
                onAddImage={(f) => void addImage(f)}
                onAddMedia={(files) => void addMediaLayer(files)}
                onAddText={addText}
                onRemoveOverlay={removeOverlay}
                voiceSignal={
                  ownVoice || clipSnd.length
                    ? () => speechSignal(ownVoice ? [{ buf: ownVoice, at: 0 }] : clipSnd.map((c) => ({ buf: c.buf, at: c.t, offset: c.offset, dur: c.dur, rate: c.rate })), timeline.total)
                    : null
                }
              />
            )}
            {tab === "layers" && <EngagePanel project={project} timeline={timeline} time={time} onChange={(engage) => update((p) => ({ ...p, engage }))} onSeek={setTime} />}
            {tab === "clip" && clipArgs && <ClipTab {...clipArgs} />}
            {tab === "stil" && <StyleEditor style={project.style} onChange={setStyle} />}
            {tab === "sound" && (
              <SoundPanel
                video={project.video}
                plan={{ style: plan.style, bpm: plan.bpm ?? 0, auto: plan.auto }}
                busy={genBusy}
                previewing={previewing}
                onPreview={(s) => void preview(s)}
                hasVoice={!!ownVoice}
                recording={!!voiceRec}
                error={audioError}
                onVideo={setVideo}
                onMusicFile={(f) => void uploadSong(f)}
                library={library.length}
                songBusy={beatBusy}
                onLibrary={() => setDialog("sounds")}
                onAutoSound={library.length ? (shuffle) => autoSound(shuffle) : undefined}
                beat={
                  project.video.music === "file" ? (
                    <BeatPanel
                      video={project.video}
                      total={timeline.total}
                      impact={(() => {
                        const k = keySceneOf(timeline);
                        return k === null ? null : timeline.scenes[k].start + timeline.scenes[k].fxAt;
                      })()}
                      analysing={beatBusy}
                      note={beatNote}
                      onVideo={setVideo}
                      onAnalyse={() => void analyseSong()}
                      onFit={() => project.video.beatMap && fitSong(project.video.beatMap)}
                      onRetime={(f) => project.video.beatMap && fitSong(retime(project.video.beatMap, f))}
                      onShiftBar={() => project.video.beatMap && fitSong(shiftBar(project.video.beatMap))}
                      onNudge={nudgeBeat}
                    />
                  ) : null
                }
                onVoiceFile={(f) => void storeClip("voice", f)}
                onRecord={() => (voiceRec ? voiceRec.stop() : void startVoice())}
                onRemoveVoice={removeVoice}
                onMusicToClip={project.video.music === "file" && clipsLive && clips.music ? () => void musicToClip() : undefined}
              />
            )}
            {tab === "sound" && <SfxLibraryPanel project={project} timeline={timeline} time={time} audio={audio} onChange={(sfx) => update((p) => ({ ...p, sfx }))} />}
            {tab === "sound" && <SfxPanel project={project} time={time} audio={audio} onChange={(sfx) => update((p) => ({ ...p, sfx }))} onSeek={setTime} />}
            {tab === "video" && (
              <VideoEditor
                project={project}
                type={type?.ext ?? null}
                onVideo={setVideo}
                onClearEffects={() => update(clearEffects, t("Alle Effekte entfernen"))}
                onStyle={setStyle}
                onStart={(fen) => update((p) => ({ ...p, startFen: fen }))}
                onFromStart={(on) => {
                  update((p) => applyFromStart(p, on));
                  setSel(0);
                  setTime(0);
                }}
              />
            )}
          </div>
          {saved.state === "error" && <p class="studio-warn">{t("Speicher voll: Änderungen sind nicht gesichert. Sichere das Projekt als Datei.")}</p>}
        </div>
      );
    return null;
  };
  const dockProps = (area: Area) => ({
    render: dockBody,
    onFront: (id: string) => setLayout((l) => ({ ...l, front: { ...l.front, [area]: id } })),
    onClose: (id: string) => setLayout((l) => toggleDock(l, id, dockDefs)),
    onMove: (id: string, to: Area) => setLayout((l) => moveDock(l, id, to, dockDefs)),
    onResize: (px: number) => setLayout((l) => resizeArea(l, area, px)),
    bindMenu: ctx.bind,
  });
  const areaOpen = (area: Area) => docksIn(layout, area, dockDefs).length > 0;
  /** Narrow screens show one dock area under the preview; the pane bar picks it (opens a closed area with its first panel). */
  const pickPane = (area: Area) => {
    setPane(area);
    setLayout((l) => paneLayout(l, area, dockDefs));
  };

  return (
    <div
      ref={rootRef}
      class={`studio nle pane-${pane} ${areaOpen("left") ? "" : "no-left"} ${layout.fold ? "fold" : ""} ${areaOpen("right") ? "" : "no-right"} ${areaOpen("bottom") ? "" : "no-bottom"} ${layout.statusbar ? "" : "no-status"}`}
      style={{ "--nle-left": `${layout.size.left}px`, "--nle-right": `${layout.size.right}px`, "--nle-bottom": `${layout.size.bottom}px` }}
      onDragOver={(e) => e.dataTransfer?.types.includes("Files") && e.preventDefault()}
      onDrop={(e) => {
        // A .pgn file dropped anywhere on the studio opens the game import with it.
        const f = e.dataTransfer?.files?.[0];
        if (!f || !/\.pgn$/i.test(f.name) || dialog === "pgn") return;
        e.preventDefault();
        void f.text().then((text) => {
          setPgnText(text.slice(0, 4_000_000));
          setDialog("pgn");
        });
      }}
    >
      <header class="studio-top nle-top">
        <button class="studio-back" onClick={() => navigate({ view: "admin" })} title={t("Zurück zum Admin-Bereich")} aria-label={t("Zurück zum Admin-Bereich")}>
          <Icon name="back" />
        </button>
        <div class="studio-brand">
          <img src="/icons/logo.svg" alt="" width={22} height={22} />
        </div>
        <MenuBar actions={actions} keymap={keymap} menus={MENUS} />
        <i class="nle-tool-sep" />
        <div class="studio-file">
          <input class="studio-name" value={project.name} onInput={(e) => update((p) => ({ ...p, name: e.currentTarget.value }))} aria-label={t("Name des Videos")} />
          <select class="studio-projects" value={project.id} onChange={(e) => setProjectId(e.currentTarget.value)} aria-label={t("Projekt wählen")} title={t("Anderes Projekt öffnen")}>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        <span
          class={`studio-saved ${saved.state}`}
          role="status"
          title={saved.state === "error" ? t("Der Browser-Speicher ist voll oder gesperrt. Sichere das Projekt unter ⋯ als Datei.") : t("Automatisch in diesem Browser gespeichert (auf diesem Gerät). Für ein anderes Gerät: ⋯ › Als Datei sichern.")}
        >
          {saved.state === "pending" ? t("Speichert …") : saved.state === "error" ? t("⚠ Nicht gespeichert") : t("✓ Gespeichert {time}", { time: new Date(saved.at).toLocaleTimeString(lang() === "en" ? "en-GB" : "de-DE", { hour: "2-digit", minute: "2-digit" }) })}
        </span>
        <span class="studio-top-gap" />
        <div class="nle-quick" role="toolbar" aria-label={t("Werkzeugleiste")}>
          <ToolBtn id="undo" />
          <ToolBtn id="redo" />
        </div>
        <PopMenu
          class="btn ghost studio-create-btn"
          label={
            <>
              <Icon name="plus" size={15} />
              {t("Erstellen")}
              <Icon name="chevron" size={13} />
            </>
          }
          title={t("Ein neues Video beginnen")}
          align="right"
        >
          {(close) => (
            <PopItems
              close={close}
              items={[
                { label: t("Virales Short"), desc: t("Der schnellste Weg: bester Moment aus deinen Partien oder eine Falle, fertig geschnitten für TikTok, Reels und Shorts"), onClick: () => void openViral() },
                { label: t("Schnellvideo"), desc: t("Ein Lernvideo in wenigen Minuten: Thema wählen, die Stimme von ElevenLabs hochladen, die Züge kommen genau auf das gesprochene Wort"), onClick: () => setDialog("quick") },
                { label: t("Mit KI"), desc: t("Prompt für ChatGPT, Claude oder Gemini holen und das fertige Skript übernehmen"), onClick: () => setDialog("ai") },
                { label: t("Neues Video"), desc: t("Leere Vorlage oder Assistent"), onClick: () => setDialog("new") },
                { label: t("PGN"), desc: t("Partie aus einer PGN-Datei Zug für Zug besprechen"), onClick: () => (setPgnText(""), setDialog("pgn")) },
                { label: t("Werbung"), desc: t("Werbeclips für endgameking.com: fertige Formen, Hook anpassen"), onClick: () => setDialog("promo") },
                { label: t("Skript einfügen"), desc: t("Text auf die Szenen verteilen"), onClick: () => setDialog("script") },
              ]}
            />
          )}
        </PopMenu>
        {!hasSound && (
        <span
          class="studio-soundbadge off"
          role="img"
          aria-label={t("Kein Ton")}
          title={t("Dieses Video hätte keinen Ton: Musik, Stimme und Töne sind aus oder ganz leise.")}
        >
          <Icon name="sound" size={16} />
        </span>
        )}
        <button class="btn primary studio-export" onClick={() => actionMap.get("exportVideo")?.run()} disabled={actionMap.get("exportVideo")?.enabled === false} title={t("Video exportieren")}>
          <Icon name="export" size={15} />
          {t("Exportieren")}
        </button>
      </header>

      <DockRail
        docks={dockDefs.filter((d) => areaOf(layout, d.id, dockDefs) === "left")}
        front={frontOf(layout, "left", dockDefs)}
        folded={!!layout.fold || !areaOpen("left")}
        onPick={(id) =>
          setLayout((l) => (!l.fold && l.open.includes(id) && frontOf(l, "left", dockDefs) === id ? { ...l, fold: true } : showDock(l, id, dockDefs)))
        }
        onMove={(id, to) => setLayout((l) => moveDock(l, id, to, dockDefs))}
        bindMenu={ctx.bind}
      />

      <DockArea area="left" docks={docksIn(layout, "left", dockDefs)} front={frontOf(layout, "left", dockDefs)} size={layout.size.left} railed onFold={() => setLayout((l) => ({ ...l, fold: true }))} {...dockProps("left")} />

      <main class="studio-stage">
        <div
          class="studio-canvas-wrap"
          ref={wrapRef}
          {...ctx.bind(stageMenu)}
          onDragOver={(e) => e.dataTransfer?.types.includes(PRESET_DRAG_TYPE) && (e.preventDefault(), (e.dataTransfer.dropEffect = "copy"))}
          onDrop={(e) => dropPreset(e)}
        >
          {glError ? (
            <p class="studio-gl-error">{t("3D geht auf diesem Gerät nicht: {glError}", { glError })}</p>
          ) : (
            <canvas
              ref={canvasRef}
              class={`studio-canvas ${tool !== "none" ? "drawing" : ""}`}
              style={{ width: `${view.w}px`, height: `${view.h}px` }}
              onClick={onBoardClick}
              onPointerDown={onOverlayDown}
              onPointerMove={onOverlayMove}
              onWheel={onCanvasWheel}
              onPointerUp={(e) => (onPinchUp(e), (dragRef.current = null), (clipDrag.current = null), (partDrag.current = null))}
              onPointerCancel={onPinchUp}
              onMouseMove={(e) => tool !== "none" && setHover(squareFromEvent(e))}
              onMouseLeave={() => setHover(null)}
            />
          )}
          {session && (
            <VoiceSession
              project={project}
              timeline={timeline}
              mode={session.mode}
              first={session.first}
              voice={ownVoice}
              voiceVolume={project.video.voiceVolume}
              audioCtx={() => audio().ctx}
              paint={(tk) => paint(tk)}
              onCancel={() => setSession(null)}
              onDone={(r) => {
                setSession(null);
                update(() => r.project);
                if (r.voice) void storeClip("voice", r.voice);
                setSel(0);
                setTime(0);
              }}
            />
          )}
          {voiceRec && (
            <div class="studio-prompter">
              <span class="rec">{t("● Aufnahme")}</span>
              <p>{timeline.scenes[sel]?.scene.speech || timeline.scenes[sel]?.scene.text || "…"}</p>
              {timeline.scenes[sel + 1]?.scene.speech && <p class="next">{timeline.scenes[sel + 1].scene.speech}</p>}
              <button onClick={voiceRec.stop}>{t("Stopp")}</button>
            </div>
          )}
          {tool !== "none" && (
            <div class="studio-tool-hint">
              {tool === "arrow" ? (pending ? t("Pfeil von {pending}: jetzt das Zielfeld anklicken", { pending }) : t("Startfeld des Pfeils anklicken")) : t("Felder anklicken zum Markieren")}
              <button onClick={() => (setTool("none"), setPending(null))}>{t("Fertig")}</button>
            </div>
          )}
        </div>
        <div class="studio-viewbar nle-player">
          <div class="nle-player-side">
            <span class="nle-timecode">
              <span ref={tcRef}>{timecode(time)}</span>
              <span class="faint"> / {timecode(timeline.total)}</span>
            </span>
            {project.style.view === "reel" && (
              <span class={`studio-len ${timeline.total <= EDIT_TARGET_SECONDS[1] + 0.5 ? "ok" : timeline.total <= EDIT_TARGET_SECONDS[1] + 10 ? "warn" : "long"}`} title={t("Ein Edit wirkt schnell am besten: 10 bis 18 Sekunden, in jeder Sekunde passiert etwas. Der Tab „Edit“ strafft leere Stellen automatisch.")}>
                <Icon name="clock" size={14} />
                {timeline.total <= EDIT_TARGET_SECONDS[1] + 0.5 ? t("Gute Länge") : t("Ideal: {lo} bis {hi} s", { lo: EDIT_TARGET_SECONDS[0], hi: EDIT_TARGET_SECONDS[1] })}
              </span>
            )}
          </div>
          <div class="nle-transport" role="group" aria-label={t("Wiedergabe")}>
            <ToolBtn id="jumpStart" />
            <ToolBtn id="prevFrame" />
            <ToolBtn id="playToggle" />
            <ToolBtn id="nextFrame" />
            <ToolBtn id="jumpEnd" />
          </div>
          <div class="nle-player-side end">
          <PopMenu
            class="studio-viewbtn"
            label={
              <>
                <Icon name="speed" size={15} />
                {String(project.video.speed).replace(".", dec())}×<Icon name="chevron" size={12} />
              </>
            }
            title={t("Tempo des ganzen Videos")}
          >
            {(close) => (
              <PopItems
                close={close}
                items={[0.75, 1, 1.25, 1.5, 2].map((sp) => ({ label: `${String(sp).replace(".", dec())}×${Math.abs(project.video.speed - sp) < 0.01 ? "  ✓" : ""}`, onClick: () => setVideo({ speed: sp }) }))}
              />
            )}
          </PopMenu>
          <PopMenu class="studio-viewbtn" label={<>{t("Länge")}<Icon name="chevron" size={12} /></>} title={t("Auf Länge kürzen")}>
            {(close) => (
              <PopItems close={close} items={[15, 30, 45, 60, 90].map((n) => ({ label: t("auf {n} s anpassen", { n }), onClick: () => update((p) => fitLength(p, n)) }))} />
            )}
          </PopMenu>
          <span class="studio-safe">
            <button class={`studio-viewbtn ${safe ? "on" : ""}`} onClick={() => setSafe(!safe)} aria-pressed={safe} aria-label={t("Sichere Zone")} title={t("Zeigt, wo die App ihre Knöpfe hinlegt (nicht im Video)")}>
              <Icon name="shield" size={15} />
            </button>
            {safe && project.video.format === "9:16" && (
              <select
                value={project.video.safeZone}
                aria-label={t("Sichere Zone für")}
                title={t("Texte, Logo und Brett bleiben frei von den Knöpfen dieser App")}
                onChange={(e) => {
                  const safeZone = e.currentTarget.value as SafeTarget;
                  update((p) => ({ ...p, video: { ...p.video, safeZone } }));
                }}
              >
                {SAFE_TARGETS.map((sf) => (
                  <option key={sf} value={sf}>
                    {SAFE_TARGET_LABEL[sf]()}
                  </option>
                ))}
              </select>
            )}
          </span>
          <ToolBtn id="fullscreen" />
          </div>
        </div>
      </main>

      <DockArea area="bottom" docks={docksIn(layout, "bottom", dockDefs)} front={frontOf(layout, "bottom", dockDefs)} size={layout.size.bottom} {...dockProps("bottom")} />
      <DockArea area="right" docks={docksIn(layout, "right", dockDefs)} front={frontOf(layout, "right", dockDefs)} size={layout.size.right} {...dockProps("right")} />
      <PaneBar pane={pane} onPick={pickPane} />
      {layout.statusbar && (
        <StatusBar
          items={[
            <b key="t">{timecode(time)} / {timecode(timeline.total)}</b>,
            t("Szene {n} von {all}", { n: sel + 1, all: project.scenes.length }),
            `${project.video.format} · ${W}×${H} · ${project.video.fps || 30} fps`,
            Math.abs(project.video.speed - 1) > 0.01 ? t("Tempo {x}×", { x: String(project.video.speed).replace(".", dec()) }) : null,
            tool !== "none" ? (tool === "arrow" ? t("Werkzeug: Pfeil") : t("Werkzeug: Markieren")) : null,
            history.current.past.length ? t("Letzter Schritt: {label}", { label: history.current.past[history.current.past.length - 1].label }) : null,
          ]}
          hint={
            <button class="studio-link" onClick={() => setKeysOpen(true)}>
              {t("Tastenkürzel ({key})", { key: keysLabel(keymap, "showShortcuts") })}
            </button>
          }
        />
      )}
      <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => e.currentTarget.files?.[0] && void importJson(e.currentTarget.files[0])} />
      {keysOpen && <ShortcutsDialog actions={actions} keymap={keymap} overrides={overrides} onOverrides={setOverrides} onClose={() => setKeysOpen(false)} />}

      {dialog === "viral" &&
        (viralIdeas ? (
          <ClipMaker full side={null} ideas={viralIdeas} onClose={() => setDialog(null)} onEdit={openProject} />
        ) : (
          <div class="clip-loading">{t("Momente werden gesucht …")}</div>
        ))}
      {dialog === "quick" && (
        <QuickLesson
          onClose={() => setDialog(null)}
          onOpen={(p, voice) =>
            void (async () => {
              // The voice file is stored under the new project's id first, so the editor finds it when the project opens; the
              // scenes carry their own pieces of it.
              if (voice) await saveClip(p.id, "voicesrc", voice).catch(() => setAudioError(t("Die Stimme ließ sich nicht speichern.")));
              openProject(p);
            })()
          }
        />
      )}
      {dialog === "outros" && <OutroGallery project={project} onChange={(p) => update(() => p)} onClose={() => setDialog(null)} />}
      {dialog === "promo" && (
        <PromoMaker
          onClose={() => setDialog(null)}
          onOpen={(p, voice) =>
            void (async () => {
              // As in the Schnellvideo: the voice file is stored under the new project first; the scenes carry their pieces of it.
              setDialog(null);
              if (voice) await saveClip(p.id, "voicesrc", voice).catch(() => setAudioError(t("Die Stimme ließ sich nicht speichern.")));
              openProject(p);
            })()
          }
        />
      )}
      {dialog === "new" && <Assistant onClose={() => setDialog(null)} onCreate={openProject} onTemplates={() => setDialog("templates")} onAi={() => setDialog("ai")} />}
      {(dialog === "ai" || dialog === "aiAnswer") && (
        <AiImport
          current={project}
          initial={dialog === "aiAnswer" ? { scenario: "lesson", step: "answer" } : undefined}
          onClose={() => setDialog(null)}
          onCreate={openProject}
          onReplace={(p) => {
            update((old) => ({ ...p, id: old.id, updatedAt: Date.now() }));
            setSel(0);
            setTime(0);
            setDialog(null);
          }}
        />
      )}
      {dialog === "pgn" && (
        <PgnImport
          initialText={pgnText}
          onClose={() => setDialog(null)}
          onCreate={(p) => {
            openProject(p);
            setToolTab("game");
            setLayout((l) => showDock(l, "tools", dockDefs));
          }}
        />
      )}
      {dialog === "sounds" && <SoundLibrary onClose={() => setDialog(null)} onUse={pickSound} current={soundId || null} need={soundNeed} />}
      {dialog === "templates" && <NewDialog onClose={() => setDialog(null)} onCreate={openProject} />}
      {dialog === "script" && (
        <ScriptDialog
          onClose={() => setDialog(null)}
          onApply={(text) => {
            update((p) => distributeScript(p, text));
            setDialog(null);
          }}
        />
      )}
      {dialog === "board" && scene && positions[sel] && (
        <SceneBoard
          fen={positions[sel].before}
          moves={positions[sel].parsed.moves.map((m) => m.san)}
          onClose={() => setDialog(null)}
          onApply={(tree) => {
            const played = new Chess(tree.startFen);
            const ms = tree.main.map((san) => played.move(san));
            const extra = tree.variations
              .filter((v) => v.moves.length)
              .map((v, i) => {
                const base = new Chess(tree.startFen);
                for (const san of tree.main.slice(0, v.from)) base.move(san);
                return variationScene(base.fen(), v.moves, i + 1);
              });
            update((p) => {
              const list = p.scenes.slice();
              list[sel] = { ...list[sel], moves: movesLabel(ms, tree.startFen) };
              // After the variations the next scene jumps back to the main line.
              const next = list[sel + 1];
              if (extra.length && next && !next.fen) list[sel + 1] = { ...next, fen: played.fen(), label: next.label || t("Zurück zur Hauptvariante") };
              list.splice(sel + 1, 0, ...extra);
              return { ...p, scenes: list };
            });
            setDialog(null);
          }}
        />
      )}
      {exportOpen && !exp && (
        <ExportDialog
          format={project.video.format}
          platform={project.video.platform}
          fps={project.video.fps}
          name={`${FILE_PREFIX}-${slug(project.name)}`}
          scenes={timeline.scenes}
          total={timeline.total}
          time={time}
          scene={sel}
          onExport={(ep) => void startExport(ep)}
          onClose={() => setExportOpen(false)}
        />
      )}
      {exp && (
        <div class="studio-modal" role="dialog" aria-modal="true">
          <div class="studio-modal-card">
            {exp.phase === "recording" && (
              <>
                <h3>{t("Video wird aufgenommen …")}</h3>
                <p class="muted">{t("Das Video wird so schnell erstellt, wie dein Gerät es schafft (in alten Browsern in Echtzeit, {fmtTime}). Lass diesen Tab bitte im Vordergrund.", { fmtTime: fmtTime(timeline.total) })}</p>
                <div class="studio-bar">
                  <span style={{ width: `${Math.round(exp.progress * 100)}%` }} />
                </div>
                <button class="btn ghost" onClick={() => (cancelRef.current = true)}>
                  
                  {t("Abbrechen")}
                </button>
              </>
            )}
            {exp.phase === "done" && exp.url && (
              <>
                <h3>{t("Fertig!")}</h3>
                {exp.ext === "png" ? (
                  <img src={exp.url} alt="" class={`studio-result f${project.video.format.replace(":", "x")}`} />
                ) : exp.ext === "wav" ? (
                  <audio src={exp.url} controls class="mx-result-audio" />
                ) : (
                  <video src={exp.url} controls autoplay loop playsInline class={`studio-result f${project.video.format.replace(":", "x")}`} />
                )}
                <p class="small muted">
                  {exp.ext === "wav"
                    ? t("WAV, {n2} MB", { n2: ((exp.blob?.size ?? 0) / 1e6).toFixed(1) })
                    : exp.ext === "png"
                      ? t("PNG, {W}×{H}", { W: exp.w ?? W, H: exp.h ?? H })
                      : t("{W}×{H}, {fps} fps, {n}, {n2} MB{n3}", { W: exp.w ?? W, H: exp.h ?? H, fps: exp.fps ?? project.video.fps, n: exp.ext?.toUpperCase(), n2: ((exp.blob?.size ?? 0) / 1e6).toFixed(1), n3: exp.ext === "webm" ? t(" · TikTok und Instagram nehmen MP4 am liebsten: in Chrome oder Safari exportieren.") : "" })}
                </p>
                {exp.ext === "mp4" && exp.sound === "aac" && (
                  <p class="small muted">{t("✓ H.264-Video im MP4, mit Ton AAC: läuft auf iPhone, Android, Windows, Mac, WhatsApp, TikTok, Instagram und YouTube.")}</p>
                )}
                {(exp.kind ?? "av") === "av" && (
                <p class={`small ${exp.sound === "lost" || exp.sound === "none" ? "studio-warn" : "muted"}`}>
                  {exp.sound === "aac" || exp.sound === "opus" || exp.sound === "recorded"
                    ? t("🔊 Mit Ton ({n}). Zum Prüfen oben im Video den Lautsprecher aufdrehen.", { n: exp.sound === "aac" ? "AAC" : exp.sound === "opus" ? "Opus" : "AAC/Opus" }) + (exp.sound === "opus" ? " " + t("TikTok und Instagram mögen Opus im MP4 nicht immer: am besten in Chrome auf Windows, Mac oder Android exportieren (dort gibt es AAC).") : "")
                    : exp.sound === "lost"
                      ? t("⚠ Der Ton ließ sich in diesem Browser nicht in die Datei schreiben. Probier Chrome oder Edge.")
                      : t("🔇 Dieses Video hat keinen Ton: Musik, Stimme und Töne sind aus. Schalte sie im Tab Video unter Ton ein und exportier neu.")}
                </p>
                )}
                <div class="studio-modal-actions">
                  <button class="btn primary" onClick={() => exp.blob && download(exp.blob, exp.file && exp.file.endsWith(`.${exp.ext}`) ? exp.file : `${FILE_PREFIX}-${slug(project.name)}.${exp.ext}`)}>
                    
                    {t("Herunterladen")}
                  </button>
                  <button class="btn ghost" onClick={closeExport}>
                    
                    {t("Schließen")}
                  </button>
                </div>
              </>
            )}
            {exp.phase === "error" && (
              <>
                <h3>{t("Export fehlgeschlagen")}</h3>
                <p class="muted">{exp.error}</p>
                <button class="btn ghost" onClick={closeExport}>
                  
                  {t("Schließen")}
                </button>
              </>
            )}
          </div>
        </div>
      )}
      {ctx.menu}
    </div>
  );
}

function confirmDelete(): boolean {
  try {
    return window.confirm(t("Dieses Video-Projekt wirklich löschen?"));
  } catch {
    return true;
  }
}

function slug(s: string): string {
  return (
    s
      .toLowerCase()
      .replace(/[äöüß]/g, (c) => ({ ä: "ae", ö: "oe", ü: "ue", ß: "ss" })[c] ?? c)
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 50) || "video"
  );
}

// ---------- small form parts ----------

/** Scene length: slider for coarse moves, plus − / number / + for exact values (tap-friendly on touch). */
/** The caption for the post under the video (from the AI script or typed in): shown for copying, never rendered into the video. */
function PostText({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <Section id="post" title={t("Beitragstext für TikTok, Reels, Shorts")} summary={value.trim() ? t("{n} Zeichen", { n: value.length }) : t("leer")}>
      <textarea
        class="studio-post"
        rows={5}
        value={value}
        maxLength={2200}
        onInput={(e) => {
          setCopied(false);
          onChange(e.currentTarget.value);
        }}
        placeholder={t("Beschreibung, Hashtags und erster Kommentar. Die KI schreibt ihn mit, wenn du über „Mit KI“ erstellst.")}
      />
      <div>
        <button
          class="btn ghost"
          disabled={!value.trim()}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(value);
              setCopied(true);
            } catch {
              setCopied(false);
            }
          }}
        >
          {copied ? t("✓ Kopiert") : t("Beitragstext kopieren")}
        </button>
      </div>
      <p class="studio-hint">{t("Die Frage in der Beschreibung bringt Kommentare, der erste eigene Kommentar startet die Diskussion. Das zeigt der App, dass über das Video geredet wird.")}</p>
    </Section>
  );
}

function DurationControl({ label, value, min, max, step, onChange }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void }) {
  const clamp = (v: number) => Math.min(max, Math.max(min, Math.round(v / 0.001) * 0.001));
  const set = (v: number) => Number.isFinite(v) && onChange(clamp(v));
  // Re-snap to the step grid so − / + after a free value land on clean numbers.
  const nudge = (dir: number) => set(Math.round((value + dir * step) / step) * step);
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <div class="studio-field">
      <span class="studio-label">{label}</span>
      <div class="studio-dur">
        <button type="button" aria-label={t("Kürzer")} disabled={value <= min + 1e-6} onClick={() => nudge(-1)}>
          −
        </button>
        <input type="range" min={min} max={max} step={step} value={value} aria-label={label} onInput={(e) => set(Number(e.currentTarget.value))} />
        <button type="button" aria-label={t("Länger")} disabled={value >= max - 1e-6} onClick={() => nudge(1)}>
          +
        </button>
        <input
          class="studio-dur-num"
          type="text"
          inputMode="decimal"
          aria-label={label}
          value={draft ?? value.toFixed(1).replace(".", ",")}
          onFocus={(e) => e.currentTarget.select()}
          onInput={(e) => {
            setDraft(e.currentTarget.value);
            const v = Number(e.currentTarget.value.replace(",", "."));
            if (e.currentTarget.value.trim() && v > 0) set(v);
          }}
          onBlur={() => setDraft(null)}
        />
        <span class="studio-dur-unit">s</span>
      </div>
    </div>
  );
}

function ToneChips({ value, style, onChange }: { value: Tone; style: StudioStyle; onChange: (tk: Tone) => void }) {
  return (
    <div class="studio-tones">
      {(Object.keys(TONE_LABEL) as Tone[]).map((tk) => (
        <button key={tk} class={tk === value ? "on" : ""} onClick={() => onChange(tk)} title={TONE_LABEL[tk]} style={{ "--tone": toneColor(tk, style) }}>
          <span />
          {TONE_LABEL[tk]}
        </button>
      ))}
    </div>
  );
}

// ---------- scene editor ----------

function SceneEditor({
  scene,
  error,
  lucena,
  perspective,
  effective,
  minimum,
  speed,
  beat,
  lengthAuto,
  tool,
  tone,
  style,
  onTool,
  onTone,
  onChange,
  layers,
  onLayer,
  onBoard,
  onAuto,
  first,
  onCameraAll,
}: {
  /** Text layers that come in with this scene (cards and words of gallery presets): edited here, where their words are looked for. */
  layers: Overlay[];
  onLayer: (id: string, patch: { text?: string; sub?: string }) => void;
  onCameraAll: () => void;
  onBoard: () => void;
  onAuto: () => void;
  /** The first scene: nothing comes before it, so it has no transition. */
  first: boolean;
  scene: Scene;
  error?: string;
  lucena: boolean;
  perspective: Side;
  effective: number;
  minimum: number;
  speed: number;
  beat: number;
  /** The scene is as long as its moves need (one move per beat); its length cannot be set. */
  lengthAuto: boolean;
  tool: Tool;
  tone: Tone;
  style: StudioStyle;
  onTool: (tk: Tool) => void;
  onTone: (tk: Tone) => void;
  onChange: (patch: Partial<Scene>) => void;
}) {
  const [fenOpen, setFenOpen] = useState(Boolean(scene.fen));
  useEffect(() => setFenOpen(Boolean(scene.fen)), [scene.id]);
  return (
    <div class="studio-form">
      {/* Always in view, above the folding groups: the words of a preset card are what people look for first. */}
      {layers.map((o) => (
        <Field key={o.id} label={t("Text im Bild: {art}", { art: TEXT_STYLE_LABEL[o.textStyle ?? "lower"]() })} hint={isScreenMotion(o.textStyle) ? t("Karten und Intros: mehrere Teile mit ; trennen, zum Beispiel „knight; Titel“. Die zweite Zeile ist der Satz darunter.") : undefined}>
          <input value={o.text ?? ""} maxLength={160} onInput={(e) => onLayer(o.id, { text: e.currentTarget.value })} />
          {o.textStyle !== "tag" && <input value={o.sub ?? ""} maxLength={160} placeholder={t("Zweite Zeile")} onInput={(e) => onLayer(o.id, { sub: e.currentTarget.value })} />}
        </Field>
      ))}
      <Section id="timing" title={t("Dauer und Tempo")} summary={`${effective.toFixed(1).replace(".", dec())} s · ${String(Math.round(scene.tempo * 100) / 100).replace(".", dec())}×`}>
        {/* The slider shows the length the scene really plays (real seconds, tempo included). Below the scene's natural length it plays moves and effects faster. */}
        {lengthAuto ? (
          <p class="studio-hint">{t("Die Länge folgt den Zügen: ein Beat pro Zug. Schalte „Jeder Beat ein Zug“ unter Ton aus, um sie selbst zu setzen.")}</p>
        ) : (
        <DurationControl
          label={t("Dauer")}
          value={effective}
          min={beat || 0.5}
          max={Math.max(15, Math.ceil(Math.max(effective, minimum)))}
          step={beat || 0.1}
          onChange={(real) => onChange({ duration: real * speed, squeeze: real < minimum - 1e-6 })}
        />
        )}
        {scene.squeeze && effective < minimum - 1e-6 && <p class="studio-hint">{t("Gestaucht: Züge und Effekte laufen schneller, damit die Szene {n} s dauert (natürlich {m} s).", { n: effective.toFixed(1), m: minimum.toFixed(1) })}</p>}
        <Slider label={t("Zugtempo dieser Szene")} value={scene.tempo} min={0.3} max={3} step={0.05} unit="×" onChange={(tempo) => onChange({ tempo })} />
        <p class="studio-hint">{t("Tipp: Die Länge lässt sich auch unten in der Zeitleiste am rechten Rand jeder Szene ziehen. Das Tempo des ganzen Videos steht unter „Video“.")}</p>
      </Section>
      {!first && (
        <Section id="seam" title={t("Übergang")} summary={TRANSITION_LABEL[transitionOf(scene)]}>
          <Field label={t("So kommt diese Szene herein")} hint={t("Zug auf Zug bleibt am besten ein harter Schnitt. Ein Übergang braucht einen Anlass: Glitch beim Patzer, Blitz beim Matt, Kreisblende in eine Variante.")}>
            <div class="studio-speed wrap studio-presets">
              {TRANSITIONS.map((k) => (
                <button key={k} class={transitionOf(scene) === k ? "on" : ""} onClick={() => onChange(k === "cut" ? { transition: undefined } : { transition: k })}>
                  {TRANSITION_LABEL[k]}
                </button>
              ))}
            </div>
          </Field>
        </Section>
      )}
      <Section id="moves" defaultOpen title={t("Züge und Stellung")} summary={scene.moves.trim() || (scene.card !== "none" ? CARD_LABEL[scene.card] : "")}>
        <Field label={t("Karte über dem Brett")}>
          <Seg<Card> value={scene.card} options={(Object.keys(CARD_LABEL) as Card[]).map((c) => [c, CARD_LABEL[c]])} onChange={(card) => onChange({ card, countdown: (card === "question" || card === "poll") && !scene.countdown ? 3 : scene.countdown })} />
        </Field>
        {(scene.card === "question" || scene.card === "poll") && <Slider label={t("Countdown")} value={scene.countdown} min={0} max={10} step={1} unit=" s" onChange={(countdown) => onChange({ countdown })} />}
        <Field
          label={t("Züge in dieser Szene")}
          hint={error ? <span class="bad">{t("„{error}“ ist hier kein gültiger Zug.", { error })}</span> : t("Deutsch oder Englisch, z. B. 1. e4 e5 2. Sf3. Leer lassen für eine Erklär-Szene ohne Zug.")}
        >
          <input class={error ? "invalid" : ""} value={scene.moves} onInput={(e) => onChange({ moves: e.currentTarget.value })} placeholder={t("z. B. 3. Lb5")} spellcheck={false} />
        </Field>
        <div class="studio-quick">
          <button onClick={onBoard}>{t("♞ Auf dem Brett vorspielen")}</button>
          <button onClick={onAuto} disabled={!scene.moves.trim()} title={t("Untertitel, Pfeile und Markierungen aus den Zügen")}>
          
            {t("✦ Automatisch erklären")}
          </button>
        </div>
        {fenOpen ? (
          <Field label={t("Vorher zu dieser Stellung springen (FEN)")} hint={scene.fen && !validFen(scene.fen) ? <span class="bad">{t("Diese FEN ist ungültig.")}</span> : t("Für „Was wäre wenn“: die Figuren blenden zur neuen Stellung über.")}>
            <input value={scene.fen} onInput={(e) => onChange({ fen: e.currentTarget.value })} placeholder={START_FEN} spellcheck={false} />
          </Field>
        ) : (
          <button class="studio-link" onClick={() => setFenOpen(true)}>
          
            {t("+ Zu einer anderen Stellung springen")}
          </button>
        )}
        {(scene.card === "chat" || scene.card === "list" || scene.card === "search" || scene.card === "split" || scene.card === "ticker" || scene.card === "bars" || scene.card === "ring" || scene.card === "table" || scene.card === "pitch") && (
          <Field
            label={scene.card === "chat" ? t("Nachrichten des Chats") : scene.card === "ticker" ? t("Wörter der Folge") : scene.card === "split" ? t("Zeilen der Spalten") : scene.card === "bars" || scene.card === "table" ? t("Zeilen der Statistik") : scene.card === "ring" ? t("Chip unter dem Ring") : scene.card === "search" ? t("Vorschläge der Suche") : scene.card === "pitch" ? t("Inhalt des Feldes unter der Suchleiste") : t("Zeilen der Checkliste")}
            hint={scene.card === "pitch" ? t("Die Art steht in der kleinen Zeile: ring, bars, stat, table, chips oder graph. Ring und Zahl: erste Zeile die Zahl, zweite die Beschriftung. Bars und Table: pro Zeile „Name | 62%“.") : scene.card === "bars" ? t("Pro Zeile „Name | 62%“. Mit „!“ am Anfang wird die Zeile rot.") : scene.card === "table" ? t("Pro Zeile „Name | 1530“. Mit „>“ am Anfang ist es deine Zeile, sie klettert nach oben.") : scene.card === "ring" ? t("Die Zahl (z. B. 74%) steht in der kleinen Zeile über der Überschrift, die erste Zeile hier ist ein kleiner grüner Chip.") : scene.card === "chat" ? t("Mit „> “ am Anfang schreibst du, ohne schreibt die andere Seite.") : scene.card === "split" ? t("Pro Zeile „links | rechts“. Die Spaltennamen stehen in der kleinen Zeile über der Überschrift als „Links|Rechts“.") : t("Jede Zeile wird nacheinander gezeigt.")}
          >
            {(scene.card === "bars" || scene.card === "table" ? [0, 1, 2, 3, 4, 5] : [0, 1, 2, 3]).map((i) => (
              <input
                key={i}
                value={scene.options[i] ?? ""}
                placeholder="…"
                onInput={(e) => {
                  const options = [0, 1, 2, 3, 4, 5].map((k) => (k === i ? e.currentTarget.value : scene.options[k] ?? "")).filter((o, k) => o.trim() || k < i);
                  onChange({ options });
                }}
              />
            ))}
          </Field>
        )}
        {isOffBoard(scene.card) && (
          <Field label={t("Elemente verschieben")} hint={t("Video anhalten, ein Element im Bild anklicken und ziehen. Die Position gilt für die ganze Szene.")}>
            <button class="studio-link" disabled={!scene.shift} onClick={() => onChange({ shift: undefined })}>
              {t("Positionen zurücksetzen")}
            </button>
          </Field>
        )}
        {scene.card === "poll" && (
          <Field label={t("Antworten der Umfrage")} hint={t("z. B. „A) Lb5“. Die Zuschauer stimmen in den Kommentaren ab.")}>
            {[0, 1, 2].map((i) => (
              <input
                key={i}
                value={scene.options[i] ?? ""}
                placeholder={`${String.fromCharCode(65 + i)}) …`}
                onInput={(e) => {
                  const options = [0, 1, 2].map((k) => (k === i ? e.currentTarget.value : scene.options[k] ?? "")).filter((o, k) => o.trim() || k < i);
                  onChange({ options });
                }}
              />
            ))}
          </Field>
        )}
      </Section>
      <Section id="texts" title={t("Texte und Sprechtext")} summary={scene.title.trim() || (scene.text.trim() ? scene.text.trim().slice(0, 24) : layers[0]?.text?.trim().slice(0, 24) || t("kein Text"))}>
        <Field label={t("Kleine Zeile über der Überschrift")} hint={t("z. B. „Variante 2“ oder „Teil 1“.")}>
          <input value={scene.label} onInput={(e) => onChange({ label: e.currentTarget.value })} maxLength={40} />
        </Field>
        <Field label={t("Überschrift")}>
          <input value={scene.title} onInput={(e) => onChange({ title: e.currentTarget.value })} maxLength={120} />
        </Field>
        <Field label={t("Untertitel")} hint={t("*Sternchen* um ein Wort färben es ein. Ein | teilt den Text in nacheinander gezeigte Teile.")}>
          <textarea rows={3} value={scene.text} onInput={(e) => onChange({ text: e.currentTarget.value })} maxLength={900} />
        </Field>
        <Field label={t("Merksatz")} hint={t("Die eine Regel zum Mitnehmen. Steht als Notiz im Bild und kommt am Ende in den Rückblick.")}>
          <input value={scene.takeaway} onInput={(e) => onChange({ takeaway: e.currentTarget.value })} maxLength={140} placeholder={t("Optional")} />
        </Field>
        <Field label={t("Sprechtext")} hint={t("Was du über diese Szene sagst. Erscheint nicht im Video; die Szene läuft lang genug dafür. Unter ⋯ als Liste mit Zeiten.")}>
          <textarea rows={2} value={scene.speech} onInput={(e) => onChange({ speech: e.currentTarget.value })} maxLength={1200} placeholder={t("Optional")} />
        </Field>

        {lucena && (
          <Field label={t("Lucenas Stimmung")}>
            <Seg<Mood> value={scene.mood} options={(Object.keys(MOOD_LABEL) as Mood[]).map((m) => [m, MOOD_LABEL[m]])} onChange={(mood) => onChange({ mood })} />
          </Field>
        )}
      </Section>
      <Section id="fx" title={t("Bewertung und Effekte")} summary={[scene.badge ? BADGE_LABEL[scene.badge] : "", ...scene.effects.map((e) => EFFECT_LABEL[e].label), scene.stamp].filter(Boolean).join(" · ") || t("keine")}>
        <div class="studio-fx">
          {(Object.keys(EFFECT_LABEL) as Effect[]).map((fx) => {
            const on = scene.effects.includes(fx);
            return (
              <button key={fx} class={on ? "on" : ""} title={EFFECT_LABEL[fx].hint} onClick={() => onChange({ effects: on ? scene.effects.filter((x) => x !== fx) : [...scene.effects, fx] })}>
                <span class={`studio-fx-icon fx-${fx}`} aria-hidden="true" />
                {EFFECT_LABEL[fx].label}
              </button>
            );
          })}
        </div>
        {scene.effects.length > 0 && <p class="studio-hint">{scene.effects.map((fx) => EFFECT_LABEL[fx].hint).join(" · ")}</p>}
        {scene.effects.length > 0 && (
          <details class="studio-fine">
            <summary>{t("Stärke der Effekte")}</summary>
            {scene.effects.map((fx) => (
              <Slider key={fx} label={EFFECT_LABEL[fx].label} value={powerOf(scene, fx)} min={0} max={1} step={0.05} unit="" onChange={(v) => onChange({ power: { ...scene.power, [fx]: v } })} />
            ))}
          </details>
        )}
        <Field label={t("Reaktion")} hint={t("Ein Emoji, das im Moment des Aufpralls neben dem Feld aufploppt, z. B. 💀 beim Patzer, 🤯 beim Opfer.")}>
          <div class="studio-speed wrap studio-presets">
            {["", "💀", "😱", "🤯", "😭", "🗿", "🔥", "👽", "😳"].map((e) => (
              <button key={e || "none"} class={scene.react === e ? "on" : ""} onClick={() => onChange({ react: e })} aria-label={e || t("Keine")}>
                {e || "–"}
              </button>
            ))}
          </div>
        </Field>
        <Field label={t("Stempel")} hint={t("Ein Wort, riesig über dem Brett, 0,4 s lang im Moment des Aufpralls, z. B. BLUNDER oder ??.")}>
          <input value={scene.stamp} maxLength={14} onInput={(e) => onChange({ stamp: e.currentTarget.value.toUpperCase() })} placeholder={t("Optional")} spellcheck={false} />
        </Field>
        <Field label={t("Bewertung des Zugs")} hint={scene.badge ? t("{0}: dasselbe Zeichen wie in der Analyse, über dem Feld des letzten Zugs.", { 0: BADGE_LABEL[scene.badge] }) : t("Dasselbe Zeichen wie in der Analyse, über dem Feld des letzten Zugs.")}>
          <div class="studio-badges">
            {(Object.keys(BADGE_LABEL) as Badge[]).map((b) => (
              <button key={b || "none"} class={scene.badge === b ? "on" : ""} onClick={() => onChange({ badge: b })} title={BADGE_LABEL[b]} aria-label={BADGE_LABEL[b]}>
                {b ? <img src={`${import.meta.env.BASE_URL}badges/${BADGE_FILE[b]}`} alt="" width={30} height={30} /> : "–"}
              </button>
            ))}
          </div>
        </Field>
      </Section>
      <Section id="camera" title={t("Kamera")} summary={CAMERA_LABEL[scene.camera] + (scene.cameras.length ? ` +${scene.cameras.length}` : "")}>
        <p class="studio-hint">{t("Immer aus Sicht von {n}, änderbar unter „Video“.", { n: perspective === "black" ? t("Schwarz") : t("Weiß") })}</p>
        <div class="studio-cams">
          {(Object.keys(CAMERA_LABEL) as CameraPreset[]).map((c) => (
            <button key={c} class={scene.camera === c ? "on" : ""} onClick={() => onChange({ camera: c })}>
              <CamIcon preset={c} />
              {CAMERA_LABEL[c]}
            </button>
          ))}
        </div>
        <Field label={t("Kameras im Takt")} hint={t("Die Szene schaltet der Reihe nach durch diese Winkel, mit schnellem Schwenk dazwischen (nach einem Hitstop erst danach). Leer = nur die Kamera oben.")}>
          <div class="studio-stamp-cams">
            {scene.cameras.map((c, i) => (
              <button key={`${c}${i}`} class="on" onClick={() => onChange({ cameras: scene.cameras.filter((_, k) => k !== i) })} title={t("Entfernen")}>
                {i + 1}. {CAMERA_LABEL[c]} ✕
              </button>
            ))}
            {scene.cameras.length < MAX_CAMERAS && (
              <select value="" onChange={(e) => e.currentTarget.value && onChange({ cameras: [...scene.cameras, e.currentTarget.value as CameraPreset] })} aria-label={t("Winkel hinzufügen")}>
                <option value="">{t("+ Winkel")}</option>
                {(Object.keys(CAMERA_LABEL) as CameraPreset[]).map((c) => (
                  <option key={c} value={c}>
                    {CAMERA_LABEL[c]}
                  </option>
                ))}
              </select>
            )}
          </div>
        </Field>
        {style.view === "reel" && (
          <Field label={t("Kameraführung dieser Szene")} hint={scene.reelCamera ? REEL_CAMERA_HINT[scene.reelCamera]() : t("Folgt der Einstellung des ganzen Videos (Tab Look › Video & Format).")}>
            <div class="studio-cam-modes compact">
              <button class={!scene.reelCamera ? "on" : ""} aria-pressed={!scene.reelCamera} onClick={() => onChange({ reelCamera: undefined })}>
                <b>{t("Wie das Video")}</b>
              </button>
              {REEL_CAMERA_MODES.filter((m) => m !== "look").map((m) => (
                <button key={m} class={scene.reelCamera === m ? "on" : ""} aria-pressed={scene.reelCamera === m} onClick={() => onChange({ reelCamera: m })}>
                  <b>{REEL_CAMERA_LABEL[m]()}</b>
                </button>
              ))}
            </div>
          </Field>
        )}
        <details class="studio-fine">
          <summary>{t("Feinschliff der Kamera")}</summary>
        <Slider label={t("Zoom")} value={scene.zoom} min={0.45} max={1.6} step={0.05} unit="×" onChange={(zoom) => onChange({ zoom })} />
        <Slider label={t("Kamerafahrt (Drehung)")} value={scene.orbit} min={-30} max={30} step={1} unit="°/s" onChange={(orbit) => onChange({ orbit })} />
        </details>
        <Toggle label={t("Auf den Zug zoomen")} checked={scene.focus} onChange={(focus) => onChange({ focus })} />
        <button class="btn ghost studio-cam-all" onClick={onCameraAll} title={t("Winkel, Zoom, Drehung und Kameraführung dieser Szene für jede Szene setzen")}>
          {t("Kamera für alle Szenen übernehmen")}
        </button>

      </Section>
      {scene.card === "none" && (
        <Section id="phone" title={t("Handy-Animation")} summary={scene.phone ? `${String(phoneSeconds(scene.phoneRate)).replace(".", dec())} s` : t("aus")}>
          <Toggle
            label={t("Ein Handy mit der Seite dreht sich über diese Szene ein")}
            checked={!!scene.phone}
            onChange={(on) => onChange(on ? { phone: true, phoneRate: undefined, duration: Math.max(scene.duration, phoneSeconds(1)) } : { phone: undefined, phoneRate: undefined })}
          />
          {scene.phone && (
            <Field label={t("Tempo")} hint={t("Schneller = das Handy kommt früher und geht früher, so passt es zwischen andere Szenen.")}>
              <Seg<number>
                value={scene.phoneRate ?? 1}
                options={PHONE_RATES.map((r) => [r, `${String(phoneSeconds(r)).replace(".", dec())} s`] as [number, string])}
                onChange={(r) => onChange({ phoneRate: r === 1 ? undefined : r, duration: phoneSeconds(r) })}
              />
            </Field>
          )}
        </Section>
      )}
      <Section id="draw" title={t("Pfeile und Felder")} summary={t("{a} Pfeile · {m} Felder", { a: scene.arrows.length, m: scene.marks.length })}>
        <div class="studio-draw">
          <button class={tool === "arrow" ? "on" : ""} onClick={() => onTool(tool === "arrow" ? "none" : "arrow")}>
          
            {t("↗ Pfeil zeichnen")}
          </button>
          <button class={tool === "mark" ? "on" : ""} onClick={() => onTool(tool === "mark" ? "none" : "mark")}>
          
            {t("▣ Feld markieren")}
          </button>
        </div>
        <ToneChips value={tone} style={style} onChange={onTone} />
        {(scene.arrows.length > 0 || scene.marks.length > 0) && (
          <ul class="studio-annos">
            {scene.arrows.map((a, i) => (
              <li key={`a${i}`}>
                <span class="dot" style={{ background: toneColor(a.tone, style) }} />
              
                {t("Pfeil {from} → {to}", { from: a.from, to: a.to })}
                <button onClick={() => onChange({ arrows: scene.arrows.filter((_, k) => k !== i) })} aria-label={t("Pfeil löschen")}>
                  ✕
                </button>
              </li>
            ))}
            {scene.marks.map((m, i) => (
              <li key={`m${i}`}>
                <span class="dot sq" style={{ background: toneColor(m.tone, style) }} />
              
                {t("Feld {square}", { square: m.square })}
                <button onClick={() => onChange({ marks: scene.marks.filter((_, k) => k !== i) })} aria-label={t("Markierung löschen")}>
                  ✕
                </button>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}

function CamIcon({ preset }: { preset: CameraPreset }) {
  // Tiny sketches of where the camera stands relative to the board.
  const paths: Record<CameraPreset, string> = {
    white: "M4 14h16l-3-7H7z",
    black: "M7 17h10l3-7H4z",
    top: "M6 6h12v12H6z",
    corner: "M12 5l8 6-8 6-8-6z",
    side: "M3 15h18l-2-5H5z",
    low: "M2 16h20l-6-3H8z",
    close: "M5 18h14l-2-11H7z",
  };
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <path d={paths[preset]} fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" />
    </svg>
  );
}

// ---------- style ----------

function StyleEditor({ style, onChange }: { style: StudioStyle; onChange: (p: Partial<StudioStyle>) => void }) {
  const colour = (label: string, key: keyof StudioStyle) => (
    <label class="studio-colour">
      <input type="color" value={style[key] as string} onInput={(e) => onChange({ [key]: e.currentTarget.value } as Partial<StudioStyle>)} />
      <span>{label}</span>
    </label>
  );
  return (
    <div class="studio-form">
      <Field label={t("Brett")} hint={style.view === "2d" ? t("Flach von oben mit den Figuren der Website: am leichtesten zu verfolgen, besonders auf dem Handy. Standard für YouTube-Lernvideos.") : style.view === "reel" ? t("Schwarz-Weiß auf Schwarz, immer schräg und in Bewegung: harte Schnitte, Blitze, Glühen in Rot, Grün und Cyan, dicke Pfeile und runde Bewertungs-Symbole. Fast ohne Text, wie die schnellen Schach-Clips.") : style.view === "billboard" ? t("3D-Brett mit Kamerafahrten, die Figuren sind flache Aufsteller, die sich immer zur Kamera drehen.") : t("Plastisches Show-Brett mit Kamerafahrten, für TikTok, Reels und Shorts.")}>
        <Seg<BoardView> value={style.view} options={VIEWS.map((b) => [b, VIEW_LABEL[b]] as [BoardView, string])} onChange={(view) => onChange(view === "reel" && style.theme !== "mono" ? styleFromTheme("mono", { reflection: style.reflection, coords: style.coords, titleFont: "serif", pieceRim: style.pieceRim, captionStyle: style.captionStyle, textScale: style.textScale, environment: style.environment, reelLook: style.reelLook, view }) : { view })} />
      </Field>
      {style.view === "reel" && (
        <Field label={t("Schnitt-Stil")} hint={REEL_LOOK_HINT[style.reelLook]()}>
          <Seg<ReelLook> value={style.reelLook} options={REEL_LOOKS.map((r) => [r, REEL_LOOK_LABEL[r]] as [ReelLook, string])} onChange={(reelLook) => onChange({ reelLook })} />
        </Field>
      )}
      <Field label={t("Look")}>
        <div class="studio-themes">
          {(Object.keys(THEMES) as ThemeId[]).map((id) => {
            const tk = THEMES[id];
            return (
              <button key={id} class={style.theme === id ? "on" : ""} onClick={() => onChange(styleFromTheme(id, { reflection: style.reflection, coords: style.coords, titleFont: style.titleFont, pieceRim: style.pieceRim, captionStyle: style.captionStyle, textScale: style.textScale, environment: style.environment, reelLook: style.reelLook, view: style.view }))}>
                <span class="studio-swatch" style={{ background: `linear-gradient(135deg, ${tk.bgTop}, ${tk.bgBottom})` }}>
                  <i style={{ background: tk.light }} />
                  <i style={{ background: tk.dark }} />
                  <i style={{ background: tk.accent }} />
                </span>
                {tk.label}
              </button>
            );
          })}
        </div>
      </Field>
      {isBoard3d(style.view) && <Field label={t("Wo das Brett steht")}>
        <div class="studio-envs">
          {(Object.keys(ENV_LABEL) as Environment[]).map((e) => (
            <button key={e} class={style.environment === e ? "on" : ""} onClick={() => onChange({ environment: e })}>
              <span class={`studio-env-icon env-${e}`} />
              {ENV_LABEL[e]}
            </button>
          ))}
        </div>
      </Field>}
      <h4 class="studio-sub">{t("Farben")}</h4>
      <div class="studio-colours">
        {colour(t("Helle Felder"), "light")}
        {colour(t("Dunkle Felder"), "dark")}
        {colour(t("Rahmen"), "frame")}
        {style.view === "3d" && colour(t("Weiße Figuren"), "whitePiece")}
        {style.view === "3d" && colour(t("Schwarze Figuren"), "blackPiece")}
        {colour(t("Akzent"), "accent")}
        {colour(t("Hintergrund oben"), "bgTop")}
        {colour(t("Hintergrund unten"), "bgBottom")}
      </div>
      {style.view === "3d" && <Field label={t("Figuren")}>
        <Seg<Material>
          value={style.material}
          options={(Object.keys(MATERIAL_LABEL) as Material[]).map((m) => [m, MATERIAL_LABEL[m]] as [Material, string])}
          onChange={(material) => onChange({ material })}
        />
      </Field>}
      <Field label={t("Schrift der Überschriften")}>
        <Seg<"sans" | "serif">
          value={style.titleFont}
          options={[
            ["sans", t("Modern")],
            ["serif", t("Elegant")],
          ]}
          onChange={(titleFont) => onChange({ titleFont })}
        />
      </Field>
      <Field label={t("Untertitel")}>
        <Seg<CaptionStyle> value={style.captionStyle} options={(Object.keys(CAPTION_LABEL) as CaptionStyle[]).map((c) => [c, CAPTION_LABEL[c]] as [CaptionStyle, string])} onChange={(captionStyle) => onChange({ captionStyle })} />
      </Field>
      <Slider label={t("Textgröße")} value={style.textScale} min={0.8} max={1.3} step={0.05} unit="×" onChange={(textScale) => onChange({ textScale })} />
      {style.view === "3d" && <Toggle label={t("Heller Rand an den Figuren (besser zu unterscheiden)")} checked={style.pieceRim} onChange={(pieceRim) => onChange({ pieceRim })} />}
      {style.view === "3d" && <Toggle label={t("Spiegelung im Brett")} checked={style.reflection} onChange={(reflection) => onChange({ reflection })} />}
      <Toggle label={t("Koordinaten am Rand")} checked={style.coords} onChange={(coords) => onChange({ coords })} />
    </div>
  );
}

// ---------- video ----------

const BADGE_RING_LABEL: Record<BadgeRing, () => string> = { none: () => t("Ohne"), white: () => t("Weiß"), dark: () => t("Dunkel"), accent: () => t("Akzent") };
const BADGE_ANIM_LABEL: Record<BadgeAnim, () => string> = { pop: () => t("Aufploppen"), fade: () => t("Einblenden"), none: () => t("Sofort") };

function VideoEditor({
  project,
  type,
  onVideo,
  onClearEffects,
  onStyle,
  onStart,
  onFromStart,
}: {
  project: StudioProject;
  type: string | null;
  onVideo: (p: Partial<StudioVideo>) => void;
  onClearEffects: () => void;
  onStyle: (p: Partial<StudioStyle>) => void;
  onStart: (fen: string) => void;
  onFromStart: (on: boolean) => void;
}) {
  const v = project.video;
  const lead = fromStartState(project);
  const leadScene = project.scenes.find((s) => s.leadIn);
  return (
    <div class="studio-form">
      <Section id="v-format" defaultOpen title={t("Plattform und Format")} summary={`${PLATFORM_LABEL[v.platform]} · ${v.format} · ${v.fps} fps`}>
      <Field label={t("Plattform")} hint={t("Bei YouTube: Querformat und Lernlayout.")}>
        <select
          class="studio-select"
          value={v.platform}
          onChange={(e) => {
            const platform = e.currentTarget.value as Platform;
            const wasYoutube = v.platform === "youtube";
            // A video made for one app keeps clear of that app's buttons, unless it was set to fit all three.
            const safeZone = platform !== "youtube" && v.safeZone !== "all" ? platform : v.safeZone;
            onVideo({ platform, safeZone, format: platform === "youtube" ? "16:9" : v.format === "16:9" ? "9:16" : v.format, ...(platform === "youtube" ? { lesson: true } : {}) });
            // Lessons start with the clear 2D board, short videos with the 3D show look; both can be changed in Stil.
            if (platform === "youtube" && !wasYoutube) onStyle({ view: "2d" });
            else if (platform !== "youtube" && wasYoutube) onStyle({ view: "3d" });
          }}
        >
          {(Object.keys(PLATFORM_LABEL) as Platform[]).map((p) => (
            <option key={p} value={p}>
              {PLATFORM_LABEL[p]}
            </option>
          ))}
        </select>
      </Field>
      {v.format === "9:16" && (
        <Field label={t("Sichere Zone für")} hint={t("Titel, Untertitel, Logo und Brett bleiben frei von Statusleiste, Beschreibung und Like-Spalte. „Alle drei“ passt für TikTok, Reels und Shorts zugleich.")}>
          <Seg<SafeTarget> value={v.safeZone} options={SAFE_TARGETS.map((sf) => [sf, SAFE_TARGET_LABEL[sf]()] as [SafeTarget, string])} onChange={(safeZone) => onVideo({ safeZone })} />
        </Field>
      )}
      <Field label={t("Format")}>
        <Seg<Format>
          value={v.format}
          options={[
            ["9:16", t("9:16 TikTok/Reels")],
            ["4:5", t("4:5 Insta-Feed")],
            ["1:1", "1:1"],
            ["16:9", t("16:9 YouTube")],
          ]}
          onChange={(format) => onVideo({ format })}
        />
      </Field>
      <Field label={t("Bilder pro Sekunde")}>
        <Seg<30 | 60>
          value={v.fps}
          options={[
            [30, "30"],
            [60, t("60 (flüssiger)")],
          ]}
          onChange={(fps) => onVideo({ fps })}
        />
      </Field>
      {v.format === "16:9" && <Toggle label={t("Lernvideo: Brett links, Erklärung und Züge rechts")} checked={v.lesson} onChange={(lesson) => onVideo({ lesson })} />}
      </Section>

      <Section id="v-hook" title={t("Kopfzeile")} summary={v.headline.trim() ? (v.headlineSecs > 0 ? t("{x} (nur am Anfang)", { x: v.headline.trim() }) : v.headline.trim()) : t("keine")}>
        <Field label={t("Kopfzeile oben")} hint={t("Steht das ganze Video über oben, wie bei den viralen Meme-Clips (z. B. „Die frechste Eröffnung 💀“). Ersetzt die Szenen-Titel, *Sternchen*-Wörter werden rot.")}>
          <input value={v.headline} maxLength={80} onInput={(e) => onVideo({ headline: e.currentTarget.value })} placeholder={t("Optional")} />
        </Field>
        {v.headline.trim() && (
          <Field label={t("Wie lange")} hint={t("Nur am Anfang blendet die Kopfzeile nach ein paar Sekunden aus. Standard ist keine Kopfzeile.")}>
            <Seg value={v.headlineSecs > 0 ? "start" : "all"} options={[["start", t("Nur am Anfang")], ["all", t("Ganzes Video")]]} onChange={(m) => onVideo({ headlineSecs: m === "start" ? 2.5 : 0 })} />
          </Field>
        )}
      </Section>

      {project.style.view === "reel" && (
        <Section id="v-camera" title={t("Kameraführung")} summary={REEL_CAMERA_LABEL[v.reelCamera]()}>
          <div class="studio-cam-modes">
            {REEL_CAMERA_MODES.map((m) => (
              <button key={m} class={v.reelCamera === m ? "on" : ""} aria-pressed={v.reelCamera === m} onClick={() => onVideo({ reelCamera: m })}>
                <b>{REEL_CAMERA_LABEL[m]()}</b>
                <small>{REEL_CAMERA_HINT[m]()}</small>
              </button>
            ))}
          </div>
          <p class="studio-hint">{t("Gilt für das ganze Edit. Kamerawechsel pro Szene („Kameras“ unter „Szene“) und Effekte wie Punch-In oder Zoom kommen obendrauf.")}</p>
        </Section>
      )}

      {!v.lesson && (
        <Section id="v-look" title={t("Untertitel und Farben")} summary={`${CAPTION_POS_LABEL[v.captionPos]()} · ${KEY_COLOR_LABEL[v.keyColor]()}`}>
          <Field label={t("Platz der Wort-Untertitel")} hint={t("Gilt für den Untertitel-Stil „Wortkästen“. Automatisch: über dem Brett im Hochformat, sonst unten.")}>
            <Seg<CaptionPos> value={v.captionPos} options={CAPTION_POS.map((c) => [c, CAPTION_POS_LABEL[c]()])} onChange={(captionPos) => onVideo({ captionPos })} />
          </Field>
          <Field label={t("Farbe der *Sternchen*-Wörter")}>
            <div class="studio-speed wrap studio-presets">
              {KEY_COLORS.map((k) => (
                <button key={k} class={v.keyColor === k ? "on" : ""} onClick={() => onVideo({ keyColor: k })}>
                  <span class="studio-dot" style={{ background: KEY_COLOR_HEX[k] }} /> {KEY_COLOR_LABEL[k]()}
                </button>
              ))}
            </div>
          </Field>
          <Field label={t("Farblook")} hint={t("Liegt über dem fertigen Bild. Kräftige Farben fallen im Feed mehr auf.")}>
            <div class="studio-speed wrap studio-presets">
              {GRADES.map(([label, sat, con]) => (
                <button key={label()} class={Math.abs(v.saturation - sat) < 0.01 && Math.abs(v.contrast - con) < 0.01 ? "on" : ""} onClick={() => onVideo({ saturation: sat, contrast: con })}>
                  {label()}
                </button>
              ))}
            </div>
          </Field>
          <Slider label={t("Farbstärke")} value={v.saturation} min={0.4} max={1.8} step={0.05} unit="×" onChange={(saturation) => onVideo({ saturation })} />
          <Slider label={t("Kontrast")} value={v.contrast} min={0.7} max={1.4} step={0.05} unit="×" onChange={(contrast) => onVideo({ contrast })} />
          <LookFields video={v} onVideo={onVideo} />
        </Section>
      )}

      {v.lesson && (
        <Section id="v-lesson" title={t("Lernvideo-Layout")} summary={v.lessonLayout === "page" ? t("Buchseite") : t("Studio")}>
          <Field label={t("Layout")}>
            <Seg<"studio" | "page">
              value={v.lessonLayout}
              options={[
                ["studio", t("Studio: großes Brett, schlanke Spalte")],
                ["page", t("Buchseite: halbe Seite Text")],
              ]}
              onChange={(lessonLayout) => onVideo({ lessonLayout })}
            />
          </Field>
          {v.lessonLayout === "studio" ? (
            <>
              <Field label={t("Spalte")}>
                <Seg<"right" | "left">
                  value={v.lessonSide}
                  options={[
                    ["right", t("rechts")],
                    ["left", t("links")],
                  ]}
                  onChange={(lessonSide) => onVideo({ lessonSide })}
                />
              </Field>
              <Field label={t("Farbe der Spalte")}>
                <Seg<"dark" | "light">
                  value={v.panelTone}
                  options={[
                    ["dark", t("Dunkel")],
                    ["light", t("Papier")],
                  ]}
                  onChange={(panelTone) => onVideo({ panelTone })}
                />
              </Field>
              <Field label={t("Hintergrund")}>
                <Seg<"soft" | "plain">
                  value={v.lessonBackdrop}
                  options={[
                    ["soft", t("weiches Licht")],
                    ["plain", t("schlicht")],
                  ]}
                  onChange={(lessonBackdrop) => onVideo({ lessonBackdrop })}
                />
              </Field>
              <Toggle label={t("Szenentitel in der Spalte")} checked={v.lessonTitles} onChange={(lessonTitles) => onVideo({ lessonTitles })} />
            </>
          ) : (
            <Field label={t("Seite")}>
              <Seg<"paper" | "dark">
                value={v.lessonDark ? "dark" : "paper"}
                options={[
                  ["paper", t("Papier")],
                  ["dark", t("Dunkel")],
                ]}
                onChange={(k) => onVideo({ lessonDark: k === "dark" })}
              />
            </Field>
          )}
          <Toggle label={t("Kapitelleiste und große Kapiteltitel")} checked={v.lessonChapters} onChange={(lessonChapters) => onVideo({ lessonChapters })} />
          <Toggle label={t("Zugliste (Partieformular)")} checked={v.lessonMoves} onChange={(lessonMoves) => onVideo({ lessonMoves })} />
          <Toggle label={t("Mitlesen: der aktuelle Satz ist dunkel, der Rest grau")} checked={v.lessonReadAlong} onChange={(lessonReadAlong) => onVideo({ lessonReadAlong })} />
          <Field label={t("Farblook")}>
            <div class="studio-speed wrap studio-presets">
              {GRADES.map(([label, sat, con]) => (
                <button key={label()} class={Math.abs(v.saturation - sat) < 0.01 && Math.abs(v.contrast - con) < 0.01 ? "on" : ""} onClick={() => onVideo({ saturation: sat, contrast: con })}>
                  {label()}
                </button>
              ))}
            </div>
          </Field>
          <LookFields video={v} onVideo={onVideo} />
          <p class="studio-hint">{t("Textgröße, Brettfarben und Schrift stellst du unter „Stil“ ein, den Merksatz pro Szene unter „Szene“.")}</p>
        </Section>
      )}

      <Section id="v-badge" title={t("Zug-Bewertung")} summary={!v.badgeLook.show ? t("aus") : isBadgeLookDefault(v.badgeLook) ? t("wie in der Analyse") : t("angepasst")}>
        <Toggle label={t("Bewertungszeichen im Video zeigen")} checked={v.badgeLook.show} onChange={(show) => onVideo({ badgeLook: { ...v.badgeLook, show } })} />
        {v.badgeLook.show && (
          <>
            <Slider label={t("Größe")} value={v.badgeLook.size} min={BADGE_SIZE_MIN} max={BADGE_SIZE_MAX} step={0.05} unit="×" onChange={(size) => onVideo({ badgeLook: { ...v.badgeLook, size } })} />
            <Field label={t("Ring")} hint={t("Ohne Ring sieht das Zeichen aus wie in der Partie-Analyse.")}>
              <Seg<BadgeRing> value={v.badgeLook.ring} options={BADGE_RINGS.map((r) => [r, BADGE_RING_LABEL[r]()] as [BadgeRing, string])} onChange={(ring) => onVideo({ badgeLook: { ...v.badgeLook, ring } })} />
            </Field>
            <Field label={t("Auftritt")}>
              <Seg<BadgeAnim> value={v.badgeLook.anim} options={BADGE_ANIMS.map((a) => [a, BADGE_ANIM_LABEL[a]()] as [BadgeAnim, string])} onChange={(anim) => onVideo({ badgeLook: { ...v.badgeLook, anim } })} />
            </Field>
            <Toggle label={t("Name der Bewertung darunter")} checked={v.badgeLook.label} onChange={(label) => onVideo({ badgeLook: { ...v.badgeLook, label } })} />
          </>
        )}
        <p class="studio-hint">{t("Im Bild anklicken, mit der Maus verschieben und an der Ecke größer oder kleiner ziehen. Welche Bewertung ein Zug bekommt, stellst du unter „Szene“ ein.")}</p>
        {!isBadgeLookDefault(v.badgeLook) && (
          <button class="btn" onClick={() => onVideo({ badgeLook: BADGE_LOOK_DEFAULT })}>
            {t("Wie in der Analyse")}
          </button>
        )}
      </Section>

      <Section id="v-tempo" title={t("Tempo")} summary={`${t("Video")} ${String(v.speed).replace(".", dec())}× · ${t("Figuren")} ${String(v.tempo).replace(".", dec())}×`}>
        <Slider label={t("Tempo des ganzen Videos")} value={v.speed} min={0.5} max={2.5} step={0.05} unit="×" onChange={(speed) => onVideo({ speed })} />
        <div class="studio-speed wrap studio-presets">
          {[0.75, 1, 1.25, 1.5, 2].map((sp) => (
            <button key={sp} class={Math.abs(v.speed - sp) < 0.01 ? "on" : ""} onClick={() => onVideo({ speed: sp })}>
              {String(sp).replace(".", dec())}×
            </button>
          ))}
        </div>
        <Slider label={t("Tempo nur der Figuren")} value={v.tempo} min={0.4} max={2.5} step={0.05} unit="×" onChange={(tempo) => onVideo({ tempo })} />
        <p class="studio-hint">{t("Das Video-Tempo macht alles schneller oder langsamer (Szenen, Züge, Effekte). Das Figuren-Tempo ändert nur, wie schnell die Figuren ziehen. Die Länge einzelner Szenen stellst du in der Zeitleiste oder unter „Szene“ ein.")}</p>
      </Section>

      <Section id="v-start" title={t("Start des Videos")} summary={v.fromStart ? t("aus der Grundstellung") : t("in der ersten Szene")}>
        <Toggle label={t("Aus der Grundstellung starten")} checked={v.fromStart} onChange={onFromStart} />
        <p class="studio-hint">
          {lead.kind === "already"
            ? t("Das Video beginnt schon in der Grundstellung.")
            : lead.kind === "possible"
              ? v.fromStart && leadScene
                ? t("Vor der ersten Szene läuft die Partie im Zeitraffer ab Zug 1 ({n} Halbzüge). Die Szene ist in der Liste markiert, ihre Länge stellst du dort ein.", { n: lead.plies })
                : t("Spielt die Partie im Zeitraffer ab Zug 1 bis zur ersten Szene ({n} Halbzüge), statt mitten in der Partie zu beginnen.", { n: lead.plies })
              : t("Für dieses Video ist der Weg aus der Grundstellung nicht bekannt. Das geht bei Videos aus „Mit KI“ mit ganzer Partie (pgn) oder wenn die Szenen selbst ab Zug 1 spielen.")}
        </p>
        <Toggle label={t("Kamerafahrt zum Start")} checked={v.introFly} onChange={(introFly) => onVideo({ introFly })} />
        <Field label={t("Startstellung (FEN)")} hint={!validFen(project.startFen) ? <span class="bad">{t("Ungültig, es gilt die Grundstellung.")}</span> : t("Für Rätsel oder Endspiele; leer = Grundstellung.")}>
          <input value={project.startFen === START_FEN ? "" : project.startFen} placeholder={t("Grundstellung")} onInput={(e) => onStart(e.currentTarget.value.trim() || START_FEN)} spellcheck={false} />
        </Field>
      </Section>

      <Section id="v-board" title={t("Sicht und Anzeigen")} summary={v.perspective === "black" ? t("Schwarz unten") : t("Weiß unten")}>
      <Field label={t("Sicht aufs Brett")} hint={t("Gilt für alle Szenen: die Kameras drehen sich mit, so bleibt die Seite im ganzen Video gleich.")}>
        <Seg<Side>
          value={v.perspective}
          options={[
            ["white", t("Weiß unten")],
            ["black", t("Schwarz unten")],
          ]}
          onChange={(perspective) => onVideo({ perspective })}
        />
      </Field>
      <Toggle label={t("Ohne Wasserzeichen (kein Logo, Name, Adresse oder Link-Knopf im ganzen Video)")} checked={v.brandless} onChange={(brandless) => onVideo(brandless ? { brandless, brand: false, watermark: false } : { brandless, brand: true, watermark: true })} />
      {!v.brandless && <Toggle label={t("Logo und Name {BRAND}", { BRAND })} checked={v.brand} onChange={(brand) => onVideo({ brand })} />}
      {!v.brandless && <Toggle label={t("Webadresse")} checked={v.watermark} onChange={(watermark) => onVideo({ watermark })} />}
      {!v.brandless && (v.brand || v.watermark) && <Slider label={t("Größe von Logo und Adresse")} value={v.brandScale} min={0.8} max={2.5} step={0.1} unit="×" onChange={(brandScale) => onVideo({ brandScale })} />}
      <Toggle label={t("Lucena spricht die Untertitel")} checked={v.lucena} onChange={(lucena) => onVideo({ lucena })} />
      <Toggle label={t("Zug-Anzeige (z. B. 3. Lb5)")} checked={v.movePill} onChange={(movePill) => onVideo({ movePill })} />
      {v.movePill && <Toggle label={t("Zug in Worten darunter („Weiß: Läufer von f1 nach b5“)")} checked={v.plainMoves} onChange={(plainMoves) => onVideo({ plainMoves })} />}
      <Toggle label={t("Notation in Titeln und Untertiteln ausschreiben („Sf3“ wird „Springer f3“)")} checked={v.spellMoves} onChange={(spellMoves) => onVideo({ spellMoves })} />
      <Toggle label={t("Felder aus dem Untertitel leuchten auf")} checked={v.squareHints} onChange={(squareHints) => onVideo({ squareHints })} />
      {project.style.view === "2d" && <Slider label={t("Brettgröße (2D)")} value={v.boardSize ?? 1} min={0.7} max={1.3} step={0.05} unit="×" onChange={(boardSize) => onVideo({ boardSize })} />}
      <Toggle label={t("Pfeile und Markierungen auf dem Brett (bei jedem Zug)")} checked={v.markings} onChange={(markings) => onVideo({ markings })} />
      <Toggle label={t("Letzten Zug hervorheben")} checked={v.lastMove} onChange={(lastMove) => onVideo({ lastMove })} />
      <Toggle label={t("Fortschrittsbalken")} checked={v.progress} onChange={(progress) => onVideo({ progress })} />
      </Section>
      <Section id="v-clear" title={t("Alles entfernen")} summary={hasEffects(project) ? t("Effekte vorhanden") : t("keine Effekte")}>
        <p class="studio-hint">{t("Entfernt in einem Schritt alle Effekte, Stempel, Reaktionen, Übergänge, Kamerawechsel, Pfeile, Markierungen, Untertitel, Aufrufe und Effekt-Töne aus dem ganzen Video. Die Züge, Karten, Bilder und deine Medien bleiben. Danach kannst du neue Effekte hinzufügen, und mit Rückgängig holst du alles zurück.")}</p>
        <button class="btn" onClick={onClearEffects} disabled={!hasEffects(project)}>
          {t("Alle Effekte entfernen")}
        </button>
      </Section>
      <p class="studio-hint">
        
        {t("Export als {n}. Der Export läuft meist schneller als das Video lang ist, ohne Ton für dich, aber mit Musik, deiner Stimme und den Effekt-Tönen im Video.", { n: type ? type.toUpperCase() : t("– (Browser kann nicht aufnehmen)") })}
      </p>
    </div>
  );
}

// ---------- music and voice ----------

function SoundPanel(p: {
  video: StudioVideo;
  plan: { style: StyleId; bpm: number; auto: boolean };
  busy: boolean;
  previewing: StyleId | null;
  onPreview: (style: StyleId) => void;
  hasVoice: boolean;
  recording: boolean;
  error: string;
  onVideo: (patch: Partial<StudioVideo>) => void;
  onMusicFile: (f: File) => void;
  /** Songs in the sound library; opens it; lets the studio pick one (best fit or a random good one). */
  library: number;
  songBusy: boolean;
  onLibrary: () => void;
  onAutoSound?: (shuffle: boolean) => void;
  onVoiceFile: (f: File) => void;
  onRecord: () => void;
  onRemoveVoice: () => void;
  /** Puts the song on an audio track as a clip, where it can be cut. */
  onMusicToClip?: () => void;
  /** The "on the beat" controls, shown under the music while an own song plays. */
  beat?: ComponentChildren;
}) {
  const v = p.video;
  return (
    <div class="studio-form studio-sound">
      <Slider label={t("Gesamtlautstärke")} value={v.volume} min={0} max={1.5} step={0.05} unit="" onChange={(volume) => p.onVideo({ volume })} />
      <h4 class="studio-sub">{t("Musik")}</h4>
      <div class="studio-speed wrap">
        {(Object.keys(MUSIC_LABEL) as MusicId[])
          .filter((m) => m !== "file" || v.musicName)
          .map((m) => (
            <button key={m} class={v.music === m ? "on" : ""} onClick={() => p.onVideo({ music: m })}>
              {m === "file" ? `♪ ${v.musicName}` : MUSIC_LABEL[m]}
            </button>
          ))}
        <label class={`btn ghost small ${p.songBusy ? "disabled" : ""}`}>
          {p.songBusy ? t("Song wird angehört …") : t("Eigene Musik …")}
          <input type="file" accept="audio/*" hidden disabled={p.songBusy} onChange={(e) => e.currentTarget.files?.[0] && p.onMusicFile(e.currentTarget.files[0])} />
        </label>
      </div>
      {p.onMusicToClip && (
        <div>
          <button class="btn primary small" onClick={p.onMusicToClip}>
            {t("Musik schneiden (auf Audiospur legen)")}
          </button>
          <p class="studio-hint">{t("Dann kannst du den Song in der Zeitleiste teilen, an den Enden kürzen, verschieben und ein- oder ausblenden.")}</p>
        </div>
      )}
      <div class="studio-sndlib-bar">
        <button class="btn primary small" onClick={p.onLibrary}>
          {p.library ? t("Soundbibliothek ({n})", { n: p.library }) : t("Soundbibliothek …")}
        </button>
        {p.onAutoSound && (
          <>
            <button class="btn ghost small" onClick={() => p.onAutoSound?.(false)} title={t("Das Studio wählt den Sound, der nach Länge, Energie und Tempo am besten zum Video passt")}>
              {t("Passenden Sound wählen")}
            </button>
            <button class="btn ghost small" onClick={() => p.onAutoSound?.(true)} title={t("Ein anderer gut passender Sound")}>
              {t("Anderer Sound")}
            </button>
          </>
        )}
      </div>
      {!p.library && <p class="studio-hint">{t("In der Soundbibliothek lädst du alle deine Sounds auf einmal hoch. Sie bleiben gespeichert und jedes Video wird auf den gewählten Sound geschnitten.")}</p>}
      {v.music === "generated" && (
        <div class="studio-gen">
          <div class="studio-speed wrap">
            <button class={v.musicStyle === "auto" ? "on" : ""} onClick={() => p.onVideo({ musicStyle: "auto" })}>
              {t("Automatisch")}
            </button>
          </div>
          {STYLE_IDS.map((s) => (
            <div key={s} class={`studio-genstyle ${v.musicStyle === s ? "on" : ""}`}>
              <button class="studio-genpick" onClick={() => p.onVideo({ musicStyle: s })}>
                <b>{STYLE_LABEL[s]}</b>
                <span>{STYLE_HINT[s]}</span>
              </button>
              <button class="btn ghost small" onClick={() => p.onPreview(s)} aria-label={t("Vorhören")}>
                {p.previewing === s ? "■" : "▶"}
              </button>
            </div>
          ))}
          <p class="studio-hint">
            {t("Spielt: {style}, {bpm} BPM{auto}. Die Musik passt Tempo, Drops und Länge an dein Video an.", { style: STYLE_LABEL[p.plan.style], bpm: p.plan.bpm, auto: p.plan.auto ? t(" (automatisch gewählt)") : "" })}
          </p>
          <Slider label={t("Intensität")} value={v.musicIntensity} min={0} max={1} step={0.05} unit="" onChange={(musicIntensity) => p.onVideo({ musicIntensity })} />
          <button class="btn ghost" onClick={() => p.onVideo({ musicSeed: 1 + Math.floor(Math.random() * 99999) })}>
            {t("🎲 Neue Variante")}
          </button>
          {p.busy && <p class="studio-hint">{t("Musik wird für dein Video erzeugt …")}</p>}
        </div>
      )}
      {p.beat}
      {v.music !== "none" && <Slider label={t("Lautstärke Musik")} value={v.musicVolume} min={0} max={1} step={0.05} unit="" onChange={(musicVolume) => p.onVideo({ musicVolume })} />}
      <p class="studio-hint">{t("Alle Musik macht das Studio selbst, die darfst du überall frei nutzen. Bei eigener Musik brauchst du die Rechte (auf TikTok am besten den Sound dort in der App drüberlegen).")}</p>

      <h4 class="studio-sub">{t("Deine Stimme")}</h4>
      <div class="studio-voice">
        <button class={`btn ${p.recording ? "danger" : "primary"}`} onClick={p.onRecord}>
          {p.recording ? t("■ Aufnahme stoppen") : p.hasVoice ? t("● Neu einsprechen") : t("● Einsprechen")}
        </button>
        <label class="btn ghost">
          
          {t("Datei …")}
          <input type="file" accept="audio/*" hidden onChange={(e) => e.currentTarget.files?.[0] && p.onVoiceFile(e.currentTarget.files[0])} />
        </label>
        {p.hasVoice && !p.recording && (
          <button class="btn ghost" onClick={p.onRemoveVoice}>
            
            {t("Löschen")}
          </button>
        )}
      </div>
      {p.hasVoice && (
        <>
          <Toggle label={t("Stimme im Video")} checked={v.voice} onChange={(voice) => p.onVideo({ voice })} />
          <Slider label={t("Lautstärke Stimme")} value={v.voiceVolume} min={0} max={1.5} step={0.05} unit="" onChange={(voiceVolume) => p.onVideo({ voiceVolume })} />
        </>
      )}
      <p class="studio-hint">{t("Das Video läuft von vorn, über dem Bild steht dein Sprechtext. Kopfhörer helfen. Die Musik wird leiser, solange deine Stimme läuft.")}</p>
      <Toggle label={t("Töne (Züge, Matt, Zoom, Konfetti)")} checked={v.sound} onChange={(sound) => p.onVideo({ sound })} />
      {p.error && <p class="studio-warn">{p.error}</p>}
    </div>
  );
}

// ---------- new project ----------

function NewDialog({ onClose, onCreate }: { onClose: () => void; onCreate: (p: StudioProject) => void }) {
  const [name, setName] = useState(t("Die Italienische Partie"));
  const [moves, setMoves] = useState(t("1. e4 e5 2. Sf3 Sc6 3. Lc4 Lc5"));
  const [pairs, setPairs] = useState(true);
  const built = useMemo(() => fromMoves(name, moves, START_FEN, pairs), [name, moves, pairs]);
  return (
    <div class="studio-modal" role="dialog" aria-modal="true" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div class="studio-modal-card wide">
        <h3>{t("Neues Video")}</h3>
        <div class="studio-templates">
          {TEMPLATES.map((tk) => (
            <button key={tk.id} onClick={() => onCreate(tk.make())}>
              <b>{tk.label}</b>
              <span>{tk.hint}</span>
            </button>
          ))}
        </div>
        <h4 class="studio-sub">{t("Oder aus einer Zugliste")}</h4>
        <div class="studio-form">
          <Field label={t("Titel")}>
            <input value={name} onInput={(e) => setName(e.currentTarget.value)} />
          </Field>
          <Field label={t("Züge (PGN)")} hint={built.error ? <span class="bad">{t("Ab „{error}“ geht es nicht weiter.", { error: built.error })}</span> : t("{0} Szenen mit Platzhaltertexten.", { 0: built.project.scenes.length - 2 })}>
            <textarea rows={3} value={moves} onInput={(e) => setMoves(e.currentTarget.value)} spellcheck={false} />
          </Field>
          <Toggle label={t("Weiß- und Schwarzzug in einer Szene")} checked={pairs} onChange={setPairs} />
        </div>
        <div class="studio-modal-actions">
          <button class="btn primary" onClick={() => onCreate(built.project)}>
            
            {t("Erstellen")}
          </button>
          <button class="btn ghost" onClick={onClose}>
            
            {t("Abbrechen")}
          </button>
        </div>
      </div>
    </div>
  );
}

function ScriptDialog({ onClose, onApply }: { onClose: () => void; onApply: (text: string) => void }) {
  const [text, setText] = useState("");
  const readFile = async (file: File) => setText((await file.text()).slice(0, 20000));
  return (
    <div class="studio-modal" role="dialog" aria-modal="true" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div class="studio-modal-card wide">
        <h3>{t("Skript auf die Szenen verteilen")}</h3>
        <p class="muted small">
          
          {t("Sätze, die einen Zug nennen (z. B. „Mit Lb5 …“), landen bei der Szene mit diesem Zug. Die anderen verteilen sich der Reihe nach dazwischen, ein Aufruf wie „Folge für mehr“ kommt in den Abspann. Jede Szene bekommt genug Zeit zum Mitlesen.")}
        </p>
        <textarea class="wz-script" rows={10} value={text} onInput={(e) => setText(e.currentTarget.value)} placeholder={t("Dein Skript …")} />
        <div class="studio-modal-actions">
          <button class="btn primary" disabled={!text.trim()} onClick={() => onApply(text)}>
            
            {t("Verteilen")}
          </button>
          <label class="btn ghost">
            
            {t("Textdatei …")}
            <input type="file" accept=".txt,.md,text/plain" hidden onChange={(e) => e.currentTarget.files?.[0] && void readFile(e.currentTarget.files[0])} />
          </label>
          <button class="btn ghost" onClick={onClose}>
            
            {t("Abbrechen")}
          </button>
        </div>
      </div>
    </div>
  );
}

function SceneBoard({ fen, moves, onClose, onApply }: { fen: string; moves: string[]; onClose: () => void; onApply: (tree: GameTree) => void }) {
  const [tree, setTree] = useState<GameTree>({ startFen: fen, main: moves, variations: [], keyPly: -1 });
  const [cursor, setCursor] = useState<Cursor>({ line: "main", ply: moves.length });
  return (
    <div class="studio-modal" role="dialog" aria-modal="true">
      <div class="studio-modal-card wizard">
        <header class="wz-head">
          <h3>{t("Züge dieser Szene vorspielen")}</h3>
          <button class="wz-close" onClick={onClose} aria-label={t("Schließen")}>
            ✕
          </button>
        </header>
        <div class="wz-body">
          <MoveRecorder
            tree={tree}
            cursor={cursor}
            allowFen={false}
            onChange={(tk, c) => {
              setTree(tk);
              setCursor(c);
            }}
          />
        </div>
        <footer class="wz-foot">
          <span class="wz-summary">{tree.variations.length ? t("{length} Variante(n) werden als eigene Szenen eingefügt", { length: tree.variations.length }) : t("Andere Züge nach dem Zurückgehen werden Varianten")}</span>
          <button class="btn primary" onClick={() => onApply(tree)}>
            
            {t("Übernehmen")}
          </button>
        </footer>
      </div>
    </div>
  );
}
