// The video studio's project format: a list of scenes (moves, texts, arrows,
// camera) plus one look and one set of video options. Pure data and rules, no
// browser APIs, so templates and validation are tested headless.
import { MOTION_STYLES, type MotionStyle } from "./motion/ids";
import { MUSIC_LABEL, type MusicId } from "./music";
import { sanitizeFx, type ClipFx } from "./fx/clipFx";
import { isWipe, type WipeKind } from "./fx/clipTransitions";
import { STYLE_IDS, type StyleId } from "./musicGen";
import { SFX_KINDS, type SfxCue } from "./sfx";
import { normalizeTracks, type LaneState, type Marker, type Track, type TrackClip, type TrackTransition } from "./tracks";
import type { BeatMap } from "./beatDetect";
import { MOVE_FLIGHTS, type BeatEvery, type MoveFlight } from "./beatGrid";
import { SAFE_TARGETS, type SafeTarget } from "./safeZones";
import { BADGE_LOOK_DEFAULT, normalizeBadgeLook, type BadgeLook } from "./badgeLook";
import { Chess, type Move } from "chess.js";

import { BRAND_DOMAIN } from "../../brand";
import { t, lang } from "../../i18n";
import type { GameInfo } from "./pgnGame";

export const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

export type Tone = "accent" | "good" | "bad" | "idea" | "white";
export type Mood = "happy" | "think" | "wow" | "sad";
export type CameraPreset = "white" | "black" | "top" | "corner" | "side" | "low" | "close";
/** A full-screen card over the board: opening title, question with countdown, or the closing call to action. */
/** "versus": a duel hook, two sides in two colours split by a lightning line ("800 Elo vs 2000 Elo"). */
/**
 * Off-board cards (offboard.ts) take the whole picture and leave the chessboard for a moment: "stat" = one huge claim, "strike" = a
 * pain struck out and the answer slammed in, "chat" = a message thread (the options are the bubbles), "list" = a checklist ticking
 * off (the options), "graph" = an evaluation curve that collapses at a blunder (the label names the moment), "search" = a search bar
 * typing the title with suggestions (the options) and the answer (the subtitle), "split" = two columns of "left | right" rows (the options;
 * the label "Left|Right" names the columns), "ticker" = words flashing one after the other (the options), "bars" = statistic bars ("Label | 62%" rows), "ring" = one figure counting up in a ring (label "74%"), "table" = league table ("Name | value" rows, ">" = you), "pitch" = ONE scene that closes a video: a search bar types the title (the address), the label picks the panel under it (ring, bars, stat, table, chips, graph) that the options fill, the subtitle is the call to action.
 */
export type Card = "none" | "intro" | "versus" | "question" | "poll" | "outro" | "stat" | "strike" | "chat" | "list" | "graph" | "search" | "split" | "ticker" | "bars" | "ring" | "table" | "pitch";
export const CARD_IDS = ["none", "intro", "versus", "question", "poll", "outro", "stat", "strike", "chat", "list", "graph", "search", "split", "ticker", "bars", "ring", "table", "pitch"] as const;
/** Cards the stage paints itself over every look (the versus card and the off-board cards). */
export const isStageCard = (c: Card): boolean => c === "versus" || isOffBoard(c);
/** Off-board cards: no chessboard in the picture. */
export const isOffBoard = (c: Card): boolean => c === "stat" || c === "strike" || c === "chat" || c === "list" || c === "graph" || c === "search" || c === "split" || c === "ticker" || c === "bars" || c === "ring" || c === "table" || c === "pitch";
/** Where the board stands: code-built 3D surroundings. */
export type Environment = "void" | "podium" | "table" | "neon" | "hall" | "library";
export type Platform = "tiktok" | "reels" | "shorts" | "youtube";
/** Show effects that start when the scene's moves have landed. */
export type Effect = "mate" | "threat" | "spotlight" | "shake" | "zoom" | "flash" | "confetti" | "slowmo" | "hitstop" | "invert" | "glitch" | "dutch" | "punch" | "whip" | "riser" | "beam" | "portrait" | "flare";
/** Move rating shown as the analysis page's round badge on the square the last move landed on. */
export type Badge = "" | "brilliant" | "great" | "best" | "excellent" | "good" | "book" | "inaccuracy" | "mistake" | "miss" | "blunder";
/** The side the whole video is watched from; camera presets are relative to it. */
export type Side = "white" | "black";

export interface StudioArrow {
  from: string;
  to: string;
  tone: Tone;
}
export interface StudioMark {
  square: string;
  tone: Tone;
}

export interface Scene {
  id: string;
  /** Moves of this scene in SAN, German (Sf3, Lb5, D) or English letters; move numbers are ignored. */
  moves: string;
  /** Optional position the scene jumps to before its moves (for "what if" lines). */
  fen: string;
  title: string;
  /** Subtitle; words in *stars* are drawn in the accent colour, "|" splits it into parts shown one after another. */
  text: string;
  /** Seconds; stretched automatically when the moves need longer. */
  duration: number;
  camera: CameraPreset;
  /** 1 = whole board in view, smaller = closer. */
  zoom: number;
  /** Slow turn of the camera during the scene, degrees per second. */
  orbit: number;
  /** Camera leans towards the square the scene is about. */
  focus: boolean;
  arrows: StudioArrow[];
  marks: StudioMark[];
  card: Card;
  /** Small line above the headline, e.g. "Variante 2". */
  label: string;
  /** Answers of a poll card ("A) Lb5"), shown as buttons to comment on. */
  options: string[];
  /** Seconds of a visible countdown (question and poll cards). */
  countdown: number;
  /** The length was set below what the scene naturally needs: moves and effects are played faster to fit it. */
  squeeze: boolean;
  /** Part of the closing clip (endClip.ts): swapped or removed as a whole, the video before it stays. */
  endClip?: boolean;
  /** The phone outro (phoneOutro.ts) is painted over this board scene. */
  phone?: boolean;
  /** Speed of the phone animation, 1 = the full 6.6 s; higher = a shorter, snappier rise and leave (up to 3, about 2.2 s). Missing = 1. */
  phoneRate?: number;
  /**
   * Elements of an off-board card moved by hand in the preview (offboard.ts CARD_PARTS): element id -> offset in fractions of the
   * picture width / height. Missing = the element's own place.
   */
  shift?: Record<string, [number, number]>;
  mood: Mood;
  effects: Effect[];
  badge: Badge;
  /** What the speaker says over this scene (voice-over); not shown in the video. */
  speech: string;
  /** Speed of this scene's piece moves, 1 = normal. */
  tempo: number;
  /** Voice-over timing: seconds the board waits before the scene's first move (the speaker starts first). Missing = the studio's own short lead. */
  pause?: number;
  /** Voice-over timing: seconds of rest between two moves of this scene. Missing = the studio's own gap. */
  gap?: number;
  /**
   * Voice-over timing, exact: the second (since the scene start) at which each move takes off, e.g. tapped while the line was
   * recorded. Wins over `pause` and `gap`; a move never takes off before the one before it has landed.
   */
  moveTimes?: number[];
  /**
   * The scene's own piece of the voice file (a generated ElevenLabs voice or the creator's takes, kept whole as the project's
   * "voicesrc" clip): seconds `from` to `to` of that file play `at` seconds after the scene starts. Because each scene carries
   * its own piece, the voice moves with the scene when scenes are reordered, removed, lengthened or given pauses, and a scene
   * is never shorter than its piece. `words`: each spoken word with its second since the scene start, for the AI editor.
   */
  voiceCut?: VoiceCut;
  /**
   * Camera angles that cut through the scene on the beat (empty = the scene's own `camera` all the way).
   * With a hit-stop they start after it: build-up, freeze, then fast cuts.
   */
  cameras: CameraPreset[];
  /** Key takeaway of the scene ("Merke: …"): shown as a boxed note, collected for the recap at the end. Empty = none. */
  takeaway: string;
  /** An emoji that pops up at the scene's impact as a reaction (💀, 😱, 🤯); empty = none. */
  react: string;
  /** One loud word stamped over the picture for about 0.4 s at the impact ("BLUNDER", "??"); empty = none. */
  stamp: string;
  /** How hard each effect hits, 0..1 (missing = 1). Lets the climax stand out from the normal blows. */
  power: Partial<Record<Effect, number>>;
  /** Made by "start from the starting position": the game played quickly from move 1 up to the first scene. Removed when the setting is switched off. */
  leadIn?: boolean;
  /** Clocks of White and Black after this scene's moves (from a PGN's [%clk]); shown on the name plates. */
  clocks?: [string, string];
  /** How the scene comes in after the one before it (transitions.ts). Missing = a hard cut. */
  transition?: Transition;
  /** The edit camera for this scene alone (reel view); missing = the video's own "Kameraführung". */
  reelCamera?: ReelCameraMode;
  /** Shape of a "wipe" transition (fx/clipTransitions.ts); missing = wipe from the left. */
  transitionWipe?: WipeKind;
  /** Seconds the transition takes, set by hand (missing = the kind's own short length). */
  transitionDur?: number;
  /** Soft edge of a "wipe" transition, 0..0.5 (missing = 0.08). */
  transitionSoft?: number;
  /** The scene's picture as a clip: size, position, rotation, opacity, keyframes and effects (fx/clipFx.ts); key time = seconds since the scene starts. */
  fx?: ClipFx;
}

/**
 * Seams between scenes. "cut" is the default and Tim's rule for edits; the others are short (0.1-0.4 s) and each wants a cause on
 * screen: "dip" darkens the last frames before a hard cut, "flash" goes through white (a blow), "whip" smears sideways (a jump in time),
 * "zoom" pushes through the picture (into a detail), "iris" opens a circle from the move's square, "glitch" tears the picture in RGB
 * slices (a blunder), "slide" pushes the new scene in (a new chapter), "blur" swaps through a soft focus, "flood" washes the accent
 * colour over the picture.
 */
export type Transition = "cut" | "dip" | "flash" | "whip" | "zoom" | "iris" | "glitch" | "slide" | "blur" | "flood" | "fade" | "wipe";
// i18n: ids, not text
export const TRANSITIONS: Transition[] = ["cut", "dip", "flash", "whip", "zoom", "iris", "glitch", "slide", "blur", "flood", "fade", "wipe"];
export const TRANSITION_LABEL: Record<Transition, string> = {
  cut: t("Harter Schnitt"),
  dip: t("Abdunkeln und Schnitt"),
  flash: t("Weißblitz"),
  whip: t("Wischer"),
  zoom: t("Durchzoomen"),
  iris: t("Kreisblende"),
  glitch: t("Glitch"),
  slide: t("Hereinschieben"),
  blur: t("Unschärfe"),
  flood: t("Farbflut"),
  fade: t("Überblenden"),
  wipe: t("Wischblende (Form)"),
};

/** Colour looks over the finished picture (looks.ts). */
export type Look = "none" | "warm" | "cool" | "teal" | "mono" | "film" | "vivid" | "noir";
// i18n: ids, not text
export const LOOKS: Look[] = ["none", "warm", "cool", "teal", "mono", "film", "vivid", "noir"];
export const LOOK_LABEL: Record<Look, string> = {
  none: t("Wie gezeichnet"),
  warm: t("Warm"),
  cool: t("Kühl"),
  teal: t("Teal & Orange"),
  mono: t("Schwarz-Weiß"),
  film: t("Film"),
  vivid: t("Kräftig"),
  noir: t("Noir"),
};

export type ThemeId = "nova" | "marmor" | "holz" | "walnuss" | "turnier" | "neon" | "mono";
export type Material = "porcelain" | "chrome" | "matte" | "wood";

/** How the subtitles sit on the video: in a dark box, as bold outlined text, or big and heavy without a box. */
/** "words": the spoken-caption look of voice-over clips: two or three words at a time, every word in its own box, *starred* words gold. */
export type CaptionStyle = "box" | "outline" | "punch" | "words" | "pop";
/** Caption styles the viral kit paints over every look (the looks themselves then draw no subtitle). */
export const viralCaption = (s: CaptionStyle): boolean => s === "words" || s === "pop";
/**
 * How the board is drawn: the 3D show board (TikTok, Shorts) or a flat board
 * seen from above, like in a book, which beginners and phone screens read best.
 */
export type BoardView = "3d" | "2d" | "billboard" | "reel";
/** Order of the choices in the editor. */
export const VIEWS: BoardView[] = ["2d", "billboard", "3d", "reel"];
export const VIEW_LABEL: Record<BoardView, string> = { "2d": t("2D – klar wie im Buch"), billboard: t("3D-Brett, 2D-Figuren"), "3d": t("3D – Show-Look"), reel: t("Reel – Schwarz-Weiß mit Glühen") };
/**
 * Ways to cut the reel look, each with its own picture and its own camera grammar (see reelRig.ts).
 * "classic": grey board, tilted, mostly the whole board in view, slow orbit. "close": the look of the reference edit: white and black
 * squares, straight tight crop that follows the move, a hand that drags the piece, wireframe flashes and glass at the big hits.
 * "cinema": wide screen bars, warm graded board, slow long glides, film grain and anamorphic flares. "neon": a night board with glowing
 * grid lines and pieces, hard cuts on the beat and a push-in inside every shot. "comic": paper and halftone, ink outlines, speed lines,
 * star bursts with the move's sign, hard panel cuts.
 */
export type ReelLook = "classic" | "close" | "cinema" | "neon" | "comic" | "aura";
export const REEL_LOOKS: ReelLook[] = ["classic", "close", "cinema", "neon", "comic", "aura"];
export const REEL_LOOK_LABEL: Record<ReelLook, string> = {
  classic: t("Klassisch – schräg mit Überblick"),
  close: t("Nah dran – hell, ruhige Kamera, Glas"),
  cinema: t("Kino – Breitbild, langsame Fahrten"),
  neon: t("Neon – Nachtbrett, harte Schnitte"),
  comic: t("Comic – Raster, Speedlines, Panels"),
  aura: t("Aura – Nebel, Glut, Seitenfarben"),
};
/** The views with a 3D board (camera, surroundings, reflection). The reel look draws its own tilted flat board. */
export const isBoard3d = (v: BoardView) => v === "3d" || v === "billboard";
export const CAPTION_LABEL: Record<CaptionStyle, string> = { box: t("Im Kasten"), outline: t("Mit Kontur"), punch: t("Groß und fett"), words: t("Wortkästen"), pop: t("Pop-Wörter") };
export const MATERIAL_LABEL: Record<Material, string> = { porcelain: t("Lack"), matte: t("Matt"), chrome: t("Chrom"), wood: t("Holz") };

export interface StudioStyle {
  theme: ThemeId;
  light: string;
  dark: string;
  frame: string;
  whitePiece: string;
  blackPiece: string;
  material: Material;
  bgTop: string;
  bgBottom: string;
  accent: string;
  reflection: boolean;
  coords: boolean;
  titleFont: "sans" | "serif";
  environment: Environment;
  /** Thin light edge on the pieces so black stays readable on dark squares. */
  pieceRim: boolean;
  captionStyle: CaptionStyle;
  /** Size of all texts, 1 = normal. */
  textScale: number;
  view: BoardView;
  /** Only used by the reel view. */
  reelLook: ReelLook;
}

/** 4:5 is the portrait picture of the Instagram feed: it takes more of the feed than a square. */
export type Format = "9:16" | "4:5" | "1:1" | "16:9";

export interface StudioVideo {
  format: Format;
  /** Whose side the board is seen from in every scene. */
  perspective: Side;
  /** Moves spelled out under the notation ("Springer nach f3") for viewers who don't read notation. */
  plainMoves: boolean;
  /** Squares named in the subtitle light up softly. */
  squareHints: boolean;
  /** Arrows (the path of every move, scene arrows), square marks, glowing squares and the last-move highlight; off = a clean board. Poll answers stay. */
  markings: boolean;
  /** Size of the 2D board relative to its layout, 0.7..1.3 (1 = as laid out); the text panel makes room for a bigger board. */
  boardSize?: number;
  /** Notation inside titles and subtitles is written out for beginners ("Sf3" → "Springer f3"). */
  spellMoves: boolean;
  fps: 30 | 60;
  /** Speed of the piece moves, 1 = normal. */
  tempo: number;
  /** Speed of the whole video: scenes and moves together (2 = twice as fast). */
  speed: number;
  platform: Platform;
  /** Which app's buttons and captions the text and board keep clear of in a phone video ("all" = clear in every one). */
  safeZone: SafeTarget;
  /** Look and place of the move rating badge (badgeLook.ts); the default is the analysis page's badge. */
  badgeLook: BadgeLook;
  brand: boolean;
  watermark: boolean;
  /** No EndGameKing branding anywhere: no logo, name, address, intro tape or end-card button. Some platforms hold a brand mark against a video. */
  brandless: boolean;
  progress: boolean;
  movePill: boolean;
  lastMove: boolean;
  lucena: boolean;
  /** Move sounds (wooden tock per move) and effect sounds (mate hit, swoosh, glitter). */
  sound: boolean;
  /** Overall volume of the whole mix. */
  volume: number;
  introFly: boolean;
  music: MusicId;
  musicVolume: number;
  /** Name of the own music file kept in the browser's audio store. */
  musicName: string;
  /** Song from the sound library (soundLibrary.ts) for music "file"; empty = the project's own uploaded file. */
  soundId: string;
  /** Generator: "auto" picks the style that fits the video. */
  musicStyle: StyleId | "auto";
  musicSeed: number;
  musicIntensity: number;
  /** Beat map of the own song (music "file"), from beatDetect.ts; null = not listened to yet. */
  beatMap: BeatMap | null;
  /** Second of the own song at which the video starts (beat sync puts the key move on the drop this way). */
  musicStart: number;
  /** The edit follows the own song: cuts, landing moves, camera angles and subtitles fall on its beats (see beatGrid.ts). */
  beatSync: boolean;
  /** Cut on every beat, every second beat or only on the first beat of a bar. */
  beatEvery: BeatEvery;
  /** Picture kick on every beat (short zoom and light), 0 = off. */
  beatPulse: number;
  /** Effect strengths follow the song's loudness: soft in quiet parts, full on the drop. */
  beatEnergy: boolean;
  /** Moves play in the song's rhythm: the piece takes off so it lands exactly on the beat, and its flight follows the tempo. */
  beatMoves: boolean;
  /** How long a piece flies, in beats of the song (0 = picked from the tempo). */
  moveFlight: MoveFlight;
  /** On which beats a piece may land: every beat, every second beat or only on the one of a bar. */
  moveEvery: BeatEvery;
  /** One move on every single beat (fast, clean edit): pieces land back to back, one per beat, and scenes are as long as their moves need. */
  movePerBeat: boolean;
  /** Whether an own voice recording for this video is kept in the audio store. */
  voice: boolean;
  voiceVolume: number;
  /** Long, calm lesson for YouTube: board on the left, explanation and move list on the right. Only in 16:9. */
  lesson: boolean;
  /** The video starts in the starting position: the game is played quickly up to the first scene (see leadIn.ts). */
  fromStart: boolean;
  /** The hook line pinned to the top for the whole video ("Die frechste Eröffnung 💀"); empty = none. Replaces the scene titles. */
  headline: string;
  /** 0 = the headline stays the whole video; above 0 = it shows only for this many seconds at the very start. */
  headlineSecs: number;
  /** Where the word-box captions of the edit sit: "auto" = above the board in portrait, low in the picture otherwise. */
  captionPos: CaptionPos;
  /** Colour of the *starred* words in word-box captions. */
  keyColor: KeyColor;
  /** Colour grade over the finished picture, 1 = as drawn. */
  saturation: number;
  contrast: number;
  /** How the edit's camera is led (reel view only), see reelRig.ts. */
  reelCamera: ReelCameraMode;
  /** Size of the brand name and web address in the picture, 1 = small and quiet. */
  brandScale: number;
  /** Long lessons: "studio" = big board with a slim info panel beside it, "page" = the classic textbook page on the right half. */
  lessonLayout: LessonLayout;
  /** Long lessons (studio layout): which side the info panel stands on. */
  lessonSide: "right" | "left";
  /** Long lessons (studio layout): panel colour, dark like a broadcast or light like paper. */
  panelTone: "dark" | "light";
  /** Long lessons (studio layout): the stage behind board and panel, plain or with a soft light in the theme's colour. */
  lessonBackdrop: "plain" | "soft";
  /** Long lessons (studio layout): the scene title in the panel (off keeps the panel to move, explanation and score sheet). */
  lessonTitles: boolean;
  /** Long lessons: a dark page instead of the paper one. */
  lessonDark: boolean;
  /** Long lessons: the move list at the bottom of the page. */
  lessonMoves: boolean;
  /** Long lessons: chapter rail at the top and the big chapter title at each chapter start. */
  lessonChapters: boolean;
  /** Long lessons: the sentence being read is full ink, the rest waits in grey. */
  lessonReadAlong: boolean;
  /** Name plates of both players at the board (names, ratings, titles, clocks), from the game's tags. */
  nameplates: boolean;
  /** The clocks on the name plates (when the game has them). */
  clocks: boolean;
  /** Where the subtitles come from: each scene's text, or the free subtitle track (own timing, SRT). */
  subtitles: SubtitleSource;
  /** Look, place and size of the free subtitle track. */
  subLook: SubLook;
  subPos: "bottom" | "top";
  subSize: number;
  /** Colour look over the finished picture (looks.ts). */
  look: Look;
  /** Film grain over the picture, 0 = off. */
  grain: number;
  /** Darker edges of the picture, 0 = off. */
  vignette: number;
}

/** Whether the pinned headline is on screen at second `time` (always, or only the first `headlineSecs` seconds). */
export function headlineShown(project: Pick<StudioProject, "video">, time: number): boolean {
  const v = project.video;
  return v.headline.trim() !== "" && (v.headlineSecs <= 0 || time < v.headlineSecs);
}
/** Fade of a start-only headline over its last third of a second (1 while it stays the whole video). */
export function headlineFade(project: Pick<StudioProject, "video">, time: number): number {
  const secs = project.video.headlineSecs;
  return secs <= 0 ? 1 : Math.max(0, Math.min(1, (secs - time) / 0.3));
}

/** "off" removes every subtitle line (cards and lesson pages keep their own text). */
export type SubtitleSource = "scenes" | "track" | "off";
/** "box": dark box behind the line; "outline": white letters with a dark edge; "bar": a band across the whole picture. */
export type SubLook = "box" | "outline" | "bar";
export type LessonLayout = "studio" | "page";
export const LESSON_LAYOUTS: LessonLayout[] = ["studio", "page"];
export const SUB_LOOKS: SubLook[] = ["box", "outline", "bar"];

/** A line of the free subtitle track, in seconds of the finished video. */
export interface Caption {
  id: string;
  start: number;
  end: number;
  text: string;
}

export type OverlayAnim = "fade" | "slide" | "zoom" | "pop" | "drift";
export const OVERLAY_ANIMS: OverlayAnim[] = ["fade", "slide", "zoom", "pop", "drift"];
export type OverlayFrame = "none" | "round" | "photo" | "circle";
export const OVERLAY_FRAMES: OverlayFrame[] = ["none", "round", "photo", "circle"];

/**
 * Text layers: "lower" = lower third (name bar with an accent edge), "title" = big title over the picture,
 * "note" = a paper note, "quote" = a quote with its source, "tag" = a small label, "logo" = the site's logo and address.
 */
export type TextStyle = "lower" | "title" | "note" | "quote" | "tag" | "logo" | "comment" | "follow" | "counter" | "engage" | "ring" | "bars" | "versus" | "eval" | "rating" | "streak" | "check" | "alert" | "countdown" | "badge" | "headline" | "ticker" | "burst" | "typed" | "glitch" | "marker" | "slab" | MotionStyle;
// i18n: style ids, not text
export const TEXT_STYLES: TextStyle[] = ["lower", "title", "note", "quote", "tag", "logo", "comment", "follow", "counter", "engage", "ring", "bars", "versus", "eval", "rating", "streak", "check", "alert", "countdown", "badge", "headline", "ticker", "burst", "typed", "glitch", "marker", "slab", ...MOTION_STYLES];

/** A picture or a text layer over the video (player photo, tournament hall, name bar, note), shown from one scene to another. */
export interface Overlay {
  id: string;
  /** "image" (default) or "text"; a text layer has no asset. */
  kind?: "image" | "text";
  /** Text layers: main line, second line and look. */
  text?: string;
  sub?: string;
  textStyle?: TextStyle;
  /** Key of the image in the browser's studio store (overlayStore.ts). */
  asset: string;
  name: string;
  /** Scene it comes in with and the scene it stays to (inclusive). */
  from: string;
  to: string;
  /** Seconds after the start of `from` it comes in. */
  delay: number;
  /** Centre in the picture, 0..1 of width and height. */
  x: number;
  y: number;
  /** Width as a share of the picture's width. */
  size: number;
  anim: OverlayAnim;
  /** Seconds it fades in and out. */
  fade: number;
  frame: OverlayFrame;
  shadow: boolean;
  opacity: number;
  /** Small line under the picture ("Magnus Carlsen, 2013"); empty = none. */
  caption: string;
  /** Size, position, rotation, opacity keyframes and effects on top of the layer's own look (fx/clipFx.ts); key time = seconds since it came in. */
  fx?: ClipFx;
}

/** How the edit's camera is led; the behaviour of each mode is in reelRig.ts (grammarFor). */
export type ReelCameraMode = "look" | "cuts" | "glide" | "close" | "wide";
export const REEL_CAMERA_MODES: ReelCameraMode[] = ["look", "cuts", "glide", "close", "wide"];
export type CaptionPos = "auto" | "top" | "middle" | "bottom";
export const CAPTION_POS: CaptionPos[] = ["auto", "top", "middle", "bottom"];
export type KeyColor = "gold" | "cyan" | "pink" | "lime";
export const KEY_COLORS: KeyColor[] = ["gold", "cyan", "pink", "lime"];
export const KEY_COLOR_HEX: Record<KeyColor, string> = { gold: "#f5b82e", cyan: "#3fd2ea", pink: "#ff4fa3", lime: "#a6f23a" };

export interface StudioProject {
  id: string;
  name: string;
  startFen: string;
  scenes: Scene[];
  style: StudioStyle;
  video: StudioVideo;
  updatedAt: number;
  /** The whole game the video is cut from (SAN from `startFen`), when it is known (AI script with "pgn"); lets the video start from move 1. */
  game?: string;
  /** Text for the post under the video (caption, hashtags, first comment), from the AI script; not shown in the video. */
  post?: string;
  /** Players, event and year of the game the video shows (from the PGN tags). */
  players?: GameInfo;
  /** The free subtitle track (used when `video.subtitles` is "track"). */
  captions?: Caption[];
  /** Pictures shown over the video. */
  overlays?: Overlay[];
  /** Calls to like, comment, save or follow, animated over the video (engage.ts). */
  engage?: Engage[];
  /** Sound effects the creator put on the timeline (sfx.ts), on top of the sounds the studio makes by itself. */
  sfx?: SfxCue[];
  /** Language of the words drawn by the studio itself (call labels); unset = the site's language. */
  lang?: "de" | "en";
  /** Free tracks of the timeline (tracks.ts), top = in front; the scenes stay the base picture under them. */
  tracks?: Track[];
  /** Media clips on the free tracks. */
  clips?: TrackClip[];
  /** Transitions lying on the free tracks. */
  transitions?: TrackTransition[];
  /** Markers on the timeline ruler. */
  markers?: Marker[];
  /** Lock, mute and hide of the built-in lanes (scenes, subtitles, layers, sound effects, voice, music). */
  lanes?: LaneState;
}

/**
 * The kinds of engagement calls. Each one is a small animated moment, not a banner: a heart that gets double-tapped,
 * a comment field that types the question, a bookmark that drops in, an A/B quiz, a follow button that is pressed,
 * and an arrow that points at the app's own button column.
 */
export interface VoiceCut {
  from: number;
  to: number;
  at: number;
  words?: [string, number][];
}

/** Seconds a scene's voice piece starts after the scene by default (a breath, so a cut never clips the first sound). */
export const VOICE_AT = 0.15;

export type EngageKind = "like" | "comment" | "save" | "quiz" | "follow" | "point" | "site";
export const ENGAGE_KINDS: EngageKind[] = ["like", "comment", "save", "quiz", "follow", "point", "site"];

export interface Engage {
  id: string;
  kind: EngageKind;
  /** Second of the video it pops up at. */
  at: number;
  /** How long it stays, seconds. */
  dur: number;
  /** Main line ("Double-tap if you knew this"); empty = the kind's own default line. */
  text: string;
  /** Quiz answers ("A) Nf3", "B) Bc4") or the button the arrow points at ("like" | "comment" | "save"). */
  options: string[];
}

export const THEMES: Record<ThemeId, { label: string } & Omit<StudioStyle, "theme" | "reflection" | "coords" | "titleFont" | "environment" | "pieceRim" | "captionStyle" | "textScale" | "view" | "reelLook">> = {
  nova: { label: "Nova", light: "#d3d8e6", dark: "#4b5675", frame: "#121620", whitePiece: "#f3f1ec", blackPiece: "#1b1d24", material: "porcelain", bgTop: "#1a2140", bgBottom: "#05060a", accent: "#8d9aff" },
  marmor: { label: t("Marmor"), light: "#ece9e3", dark: "#8b909b", frame: "#26292f", whitePiece: "#f7f5f0", blackPiece: "#16171b", material: "porcelain", bgTop: "#2c313b", bgBottom: "#08090b", accent: "#3fd2ea" },
  holz: { label: t("Holz"), light: "#e9d0a5", dark: "#a5714a", frame: "#43291a", whitePiece: "#ecd3a4", blackPiece: "#3a2216", material: "wood", bgTop: "#2b1e15", bgBottom: "#0a0705", accent: "#ff9d5c" },
  walnuss: { label: t("Walnuss"), light: "#e6cfa3", dark: "#6e4a2f", frame: "#2a1a10", whitePiece: "#f0d9ae", blackPiece: "#24140c", material: "wood", bgTop: "#3a2a1f", bgBottom: "#0b0806", accent: "#ffcf70" },
  turnier: { label: t("Turnier"), light: "#eeeed2", dark: "#769656", frame: "#27301f", whitePiece: "#f6f4ee", blackPiece: "#1c1d1f", material: "porcelain", bgTop: "#1c2618", bgBottom: "#060805", accent: "#34d3a1" },
  neon: { label: "Neon", light: "#2b3050", dark: "#141729", frame: "#0a0c18", whitePiece: "#eaf6ff", blackPiece: "#40307a", material: "chrome", bgTop: "#22104a", bgBottom: "#04030b", accent: "#3fd2ea" },
  // Grey squares on pure black: the base of the reel look (colour only comes from the glow).
  mono: { label: t("Mono (Reel)"), light: "#bdbdbd", dark: "#5f5f5f", frame: "#000000", whitePiece: "#f3f3f3", blackPiece: "#1a1a1a", material: "matte", bgTop: "#000000", bgBottom: "#000000", accent: "#5b6cff" },
};

export const TONES: Record<Exclude<Tone, "accent">, string> = {
  good: "#34d3a1",
  bad: "#ff6b6b",
  idea: "#ffb84d",
  white: "#ffffff",
};
export const TONE_LABEL: Record<Tone, string> = { accent: t("Akzent"), good: t("Gut"), bad: t("Gefahr"), idea: t("Idee"), white: t("Weiß") };

export function toneColor(tone: Tone, style: StudioStyle): string {
  return tone === "accent" ? style.accent : TONES[tone];
}

export const CAMERA_LABEL: Record<CameraPreset, string> = {
  white: t("Normal"),
  black: t("Von gegenüber"),
  top: t("Von oben"),
  corner: t("Schräg"),
  side: t("Seitlich"),
  low: t("Tief & dramatisch"),
  close: t("Nah dran"),
};
export const CARD_LABEL: Record<Card, string> = { none: t("Keine"), intro: t("Titelkarte"), versus: t("Versus-Duell"), question: t("Frage + Countdown"), poll: t("Umfrage"), outro: t("Abspann"), stat: t("Große Aussage"), strike: t("Durchgestrichen"), chat: t("Chat"), list: t("Checkliste"), graph: t("Bewertungskurve"), search: t("Suchleiste"), split: t("Zwei Spalten"), ticker: t("Wortfolge"), bars: t("Balken-Statistik"), ring: t("Ring mit Zahl"), table: t("Ranglisten-Tabelle"), pitch: t("Suchleiste mit Statistik") };
export const ENV_LABEL: Record<Environment, string> = { void: t("Schwebend"), podium: t("Bühne"), table: t("Holztisch"), neon: t("Neon-Arena"), hall: t("Turniersaal"), library: t("Bibliothek") };
export const PLATFORM_LABEL: Record<Platform, string> = { tiktok: "TikTok", reels: "Instagram Reels", shorts: "YouTube Shorts", youtube: t("YouTube (quer)") };
export const EFFECT_LABEL: Record<Effect, { label: string; hint: string }> = {
  mate: { label: t("Schachmatt"), hint: t("König kippt um, Druckwelle und großer Schriftzug") },
  threat: { label: t("Drohung"), hint: t("Bedrohte Felder pulsieren rot") },
  spotlight: { label: "Spotlight", hint: t("Alles außer dem wichtigen Feld wird dunkel") },
  shake: { label: t("Wackeln"), hint: t("Kamera bebt beim Aufsetzen der Figur") },
  zoom: { label: t("Zoom"), hint: t("Kamera zoomt schnell auf das Feld") },
  flash: { label: "Blitz", hint: t("Kurzer heller Blitz beim Zug") },
  confetti: { label: t("Konfetti"), hint: t("Konfetti für starke Züge und Siege") },
  slowmo: { label: t("Zeitlupe"), hint: t("Der letzte Zug der Szene läuft langsam") },
  hitstop: { label: "Hitstop", hint: t("Kompletter Stillstand für 0,25 s im Moment des Aufpralls") },
  invert: { label: t("Invertieren"), hint: t("Farben kehren sich für 0,15 s um (Patzer, Brillant)") },
  glitch: { label: "Glitch", hint: t("Kurze RGB-Verschiebung an den Rändern (Chromatic Aberration)") },
  dutch: { label: t("Schräglage"), hint: t("Kamera kippt schräg, für Drohungen") },
  punch: { label: "Punch-In", hint: t("Schneller Zoom von 1,0 auf 0,65 in einer halben Sekunde") },
  riser: { label: "Riser", hint: t("Langsames, immer schnelleres Heranzoomen bis zum Aufprall (Spannungsaufbau)") },
  whip: { label: "Whip-Pan", hint: t("Schneller Schwenk mit Bewegungsunschärfe zum nächsten Winkel") },
  beam: { label: t("Laser"), hint: t("Leuchtende Angriffslinie vom Zug zum Ziel (König im Schach, sonst der erste Pfeil)") },
  portrait: { label: t("Nahaufnahme"), hint: t("Schnitt auf die Figur ganz groß mit Aura, beim Matt über dem gefallenen König") },
  flare: { label: t("Lichtleck"), hint: t("Weiches Licht wischt durchs Bild, wie ein Filmübergang") },
};

/** Seconds the picture freezes on a hit-stop. */
export const HITSTOP = 0.25;
/** Most camera angles one scene can cut through. */
export const MAX_CAMERAS = 8;
/** Most scenes a project keeps: a whole master game with side lines, one half-move per scene. */
export const MAX_SCENES = 400;

/** How hard an effect of the scene hits: 0..1, 1 when the scene says nothing. */
export const powerOf = (s: Pick<Scene, "power">, kind: Effect): number => s.power[kind] ?? 1;
export const BADGE_LABEL: Record<Badge, string> = {
  "": t("Keine"),
  brilliant: t("Brillant"),
  great: t("Großartig"),
  best: t("Bester Zug"),
  excellent: t("Exzellent"),
  good: t("Gut"),
  book: t("Buchzug"),
  inaccuracy: t("Ungenauigkeit"),
  mistake: t("Fehler"),
  miss: t("Verpasst"),
  blunder: t("Patzer"),
};
/** The analysis page's badge files (public/badges), so videos show the same symbols as the site. */
export const BADGE_FILE: Record<Exclude<Badge, "">, string> = {
  brilliant: "brilliant.svg",
  great: "great_find.svg",
  best: "best_v2.svg",
  excellent: "excellent.svg",
  good: "good.svg",
  book: "book.svg",
  inaccuracy: "inaccuracy.svg",
  mistake: "mistake.svg",
  miss: "missed_win.svg",
  blunder: "blunder.svg",
};
/** Old projects stored annotation symbols. */
export const BADGE_FROM_SYMBOL: Record<string, Exclude<Badge, "">> = { "!!": "brilliant", "!": "great", "!?": "good", "?!": "inaccuracy", "?": "mistake", "??": "blunder" };
/** Colours of the three poll answers: arrows on the board and the answer buttons match. */
export const POLL_COLOURS = ["#4da3ff", "#ffb84d", "#c77dff"] as const;
export const MOOD_LABEL: Record<Mood, string> = { happy: t("Fröhlich"), think: t("Nachdenklich"), wow: t("Begeistert"), sad: t("Traurig") };
export const FORMAT_SIZE: Record<Format, [number, number]> = { "9:16": [1080, 1920], "4:5": [1080, 1350], "1:1": [1080, 1080], "16:9": [1920, 1080] };

export function styleFromTheme(theme: ThemeId, keep?: Partial<StudioStyle>): StudioStyle {
  const { label: _label, ...colours } = THEMES[theme];
  return { reflection: true, coords: true, titleFont: "sans", environment: "podium", pieceRim: true, captionStyle: "box", textScale: 1, view: "3d", reelLook: "classic", ...keep, ...colours, theme };
}

export const DEFAULT_VIDEO: StudioVideo = {
  format: "9:16",
  perspective: "white",
  plainMoves: true,
  squareHints: true,
  markings: true,
  boardSize: 1,
  spellMoves: true,
  fps: 30,
  tempo: 1,
  speed: 1,
  platform: "tiktok",
  safeZone: "all",
  badgeLook: BADGE_LOOK_DEFAULT,
  brand: false,
  watermark: false,
  brandless: true,
  progress: true,
  movePill: true,
  lastMove: true,
  lucena: true,
  sound: true,
  volume: 1,
  introFly: true,
  music: "generated",
  musicVolume: 0.5,
  musicName: "",
  soundId: "",
  musicStyle: "auto",
  musicSeed: 1,
  musicIntensity: 0.65,
  beatMap: null,
  musicStart: 0,
  beatSync: false,
  beatEvery: 1,
  beatPulse: 0.5,
  beatMoves: true,
  moveFlight: 0,
  moveEvery: 1,
  movePerBeat: true,
  beatEnergy: true,
  voice: false,
  voiceVolume: 1,
  lesson: false,
  fromStart: false,
  headline: "",
  headlineSecs: 0,
  captionPos: "auto",
  keyColor: "gold",
  reelCamera: "look",
  brandScale: 1,
  saturation: 1,
  contrast: 1,
  lessonLayout: "studio",
  lessonSide: "right",
  panelTone: "dark",
  lessonBackdrop: "soft",
  lessonTitles: true,
  lessonDark: false,
  lessonMoves: true,
  lessonChapters: true,
  lessonReadAlong: true,
  nameplates: false,
  clocks: true,
  subtitles: "off",
  subLook: "box",
  subPos: "bottom",
  subSize: 1,
  look: "none",
  grain: 0,
  vignette: 0,
};

/** A stored beat map as far as it can be trusted (projects come from files and other browsers). */
export function normalizeBeatMap(x: unknown): BeatMap | null {
  if (!x || typeof x !== "object") return null;
  const m = x as Record<string, unknown>;
  const fin = (v: unknown) => typeof v === "number" && Number.isFinite(v);
  if (!fin(m.bpm) || (m.bpm as number) < 30 || (m.bpm as number) > 300 || !fin(m.first) || !fin(m.duration) || !Array.isArray(m.energy)) return null;
  const energy = (m.energy as unknown[]).slice(0, 4000).map((e) => (fin(e) ? Math.max(0, Math.min(1, e as number)) : 0));
  // Per-beat lists that came with the analysis (accent, bass); one value per beat or none at all.
  const perBeat = (v: unknown): number[] | null => (Array.isArray(v) && v.length === energy.length ? v.map((e) => (fin(e) ? Math.max(0, Math.min(1, e as number)) : 0)) : null);
  const drops = (Array.isArray(m.drops) ? m.drops : []).filter((d): d is number => fin(d) && (d as number) >= 0 && (d as number) < energy.length).slice(0, 8).map(Math.round);
  return {
    bpm: m.bpm as number,
    first: Math.max(0, m.first as number),
    bar: fin(m.bar) ? Math.round(Math.max(0, Math.min(3, m.bar as number))) : 0,
    energy,
    drops,
    duration: Math.max(0, m.duration as number),
    confidence: fin(m.confidence) ? Math.max(0, Math.min(1, m.confidence as number)) : 0.5,
    ...(perBeat(m.accent) ? { accent: perBeat(m.accent)! } : {}),
    ...(perBeat(m.bass) ? { bass: perBeat(m.bass)! } : {}),
    ...(fin(m.nudge) && m.nudge !== 0 ? { nudge: Math.round(Math.max(-2000, Math.min(2000, m.nudge as number))) } : {}),
    ...(fin(m.v) ? { v: Math.round(m.v as number) } : {}),
  };
}

let counter = 0;
export function newId(prefix = "s"): string {
  counter += 1;
  return `${prefix}${Date.now().toString(36)}${counter.toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;
}

/** The `shift` field of a stored scene: only known shapes, offsets kept within the picture. */
function cleanShift(raw: unknown): { shift?: Record<string, [number, number]> } {
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, [number, number]> = {};
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^[a-z]{1,12}$/.test(id) || !Array.isArray(v)) continue;
    const [x, y] = [Number(v[0]), Number(v[1])];
    if (!Number.isFinite(x) || !Number.isFinite(y) || (x === 0 && y === 0)) continue;
    out[id] = [Math.max(-1, Math.min(1, x)), Math.max(-1, Math.min(1, y))];
  }
  return Object.keys(out).length ? { shift: out } : {};
}

export function scene(over: Partial<Scene> = {}): Scene {
  return {
    id: newId(),
    moves: "",
    fen: "",
    title: "",
    text: "",
    duration: 3.5,
    camera: "white",
    zoom: 1,
    orbit: 0,
    focus: false,
    arrows: [],
    marks: [],
    card: "none",
    label: "",
    options: [],
    countdown: 0,
    squeeze: false,
    mood: "happy",
    effects: [],
    badge: "",
    speech: "",
    tempo: 1,
    cameras: [],
    stamp: "",
    takeaway: "",
    react: "",
    power: {},
    ...over,
  };
}

// ---------- moves ----------

const TO_ENGLISH: Record<string, string> = { S: "N", L: "B", T: "R", D: "Q", K: "K" };
const TO_GERMAN: Record<string, string> = { N: "S", B: "L", R: "T", Q: "D", K: "K" };

/** Splits a move text ("1. e4 e5 2. Sf3") into SAN tokens chess.js understands. */
export function moveTokens(text: string): string[] {
  return text
    .replace(/\{[^}]*\}/g, " ")
    .replace(/\([^)]*\)/g, " ")
    .split(/\s+/)
    .map((tk) => tk.replace(/^\d+(\.+|…)/, "").replace(/^…/, "").replace(/[!?]+$/g, "").trim())
    .filter((tk) => tk && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(tk))
    .map((tk) =>
      tk
        .replace(/^0-0-0/, "O-O-O")
        .replace(/^0-0/, "O-O")
        .replace(/^[SLTDK](?=[a-h1-8x])/, (p) => TO_ENGLISH[p])
        .replace(/=([SLTD])/, (_m, p: string) => `=${TO_ENGLISH[p]}`),
    );
}

/** SAN in the studio's language: German piece letters (Sf3, Lb5, Dxf7#) or English ones (Nf3, Bb5, Qxf7#). */
export function displaySan(san: string): string {
  if (lang() === "en") return san;
  return san.replace(/^[NBRQK]/, (p) => TO_GERMAN[p]).replace(/=([NBRQ])/, (_m, p: string) => `=${TO_GERMAN[p]}`);
}

const PIECE_NAME: Record<string, string> = { S: t("Springer"), N: t("Springer"), L: t("Läufer"), B: t("Läufer"), T: t("Turm"), R: t("Turm"), D: t("Dame"), Q: t("Dame"), K: t("König") };
// i18n: regex
const NOT_WORD = "A-Za-zÄÖÜäöüß0-9";
const SAN_IN_TEXT = new RegExp(`(?<![${NOT_WORD}])(?:([KDTLSNBRQ])([a-h]?[1-8]?)(x?)([a-h][1-8])|([a-h])x([a-h][1-8])|([a-h][18])=([DTLSQRBN])|(O-O-O|0-0-0|O-O|0-0))([+#]?)(?![${NOT_WORD}-])`, "g");

/**
 * Writes the notation inside a sentence out for viewers who can't read it:
 * "Sf3" → "Springer f3", "Dxf7#" → "Dame schlägt auf f7, Matt", "O-O" → "kurze Rochade".
 * Plain squares and pawn moves ("e4") stay as they are, they are already readable.
 */
export function spellNotation(text: string): string {
  return text.replace(SAN_IN_TEXT, (_all, piece: string, _from: string, takes: string, to: string, pawnFile: string, pawnTo: string, promoSq: string, promo: string, castle: string, mark: string) => {
    let out: string;
    if (piece) out = takes ? t("{0} schlägt auf {to}", { 0: PIECE_NAME[piece], to }) : `${PIECE_NAME[piece]} ${to}`;
    else if (pawnFile) out = t("Bauer schlägt auf {pawnTo}", { pawnTo });
    else if (promoSq) out = t("{square} wird {piece}", { square: promoSq, piece: PIECE_NAME[promo] });
    else out = castle.length > 3 ? t("lange Rochade") : t("kurze Rochade");
    if (mark === "#") out += t(", Matt");
    else if (mark === "+") out += t(" mit Schach");
    return out;
  });
}

export interface ParsedMoves {
  moves: Move[];
  /** Position after the moves (or the start position when there were none). */
  fen: string;
  /** The first token that is not a legal move here. */
  error?: string;
}

/** Parsing a scene's moves replays them in chess.js; an edit to one scene must not replay the other hundred. Results are never changed by callers. */
const parsedCache = new Map<string, ParsedMoves>();
const PARSED_MAX = 1500;

export function parseMoves(fen: string, text: string): ParsedMoves {
  const key = `${fen}|${text}`;
  const hit = parsedCache.get(key);
  if (hit) return hit;
  const parsed = parseMovesUncached(fen, text);
  if (parsedCache.size >= PARSED_MAX) parsedCache.clear();
  parsedCache.set(key, parsed);
  return parsed;
}

function parseMovesUncached(fen: string, text: string): ParsedMoves {
  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch {
    return { moves: [], fen, error: t("Stellung (FEN) ist ungültig") };
  }
  const moves: Move[] = [];
  for (const token of moveTokens(text)) {
    try {
      moves.push(chess.move(token));
    } catch {
      return { moves, fen: chess.fen(), error: token };
    }
  }
  return { moves, fen: chess.fen() };
}

const fenCache = new Map<string, boolean>();

export function validFen(fen: string): boolean {
  const known = fenCache.get(fen);
  if (known !== undefined) return known;
  let ok = true;
  try {
    new Chess(fen);
  } catch {
    ok = false;
  }
  if (fenCache.size >= PARSED_MAX) fenCache.clear();
  fenCache.set(fen, ok);
  return ok;
}

/** A move list as the studio writes it: "3. Lb5 a6 4. La4" (German letters in German), numbered from the position it starts in. */
export function movesLabel(moves: Move[], fenBefore: string): string {
  let no = Number(fenBefore.split(" ")[5]) || 1;
  return moves
    .map((m, k) => {
      const s = m.color === "w" ? `${no}. ${displaySan(m.san)}` : k === 0 ? `${no}… ${displaySan(m.san)}` : displaySan(m.san);
      if (m.color === "b") no += 1;
      return s;
    })
    .join(" ");
}

/** Position at the start of each scene and after it, following moves and jumps. Errors per scene. */
export function scenePositions(project: StudioProject): { before: string; after: string; parsed: ParsedMoves }[] {
  let fen = validFen(project.startFen) ? project.startFen : START_FEN;
  return project.scenes.map((s) => {
    const before = s.fen.trim() && validFen(s.fen.trim()) ? s.fen.trim() : fen;
    const parsed = parseMoves(before, s.moves);
    fen = parsed.fen;
    return { before, after: parsed.fen, parsed };
  });
}

// ---------- persistence ----------

const SQUARE = /^[a-h][1-8]$/;
const pick = <T extends string>(v: unknown, options: readonly T[], fallback: T): T => (options.includes(v as T) ? (v as T) : fallback);
const num = (v: unknown, lo: number, hi: number, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback);
const str = (v: unknown, fallback = "", max = 400) => (typeof v === "string" ? v.slice(0, max) : fallback);
const colour = (v: unknown, fallback: string) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : fallback);
const TONE_IDS = ["accent", "good", "bad", "idea", "white"] as const;

/** Repairs a project read from storage or an imported file, so a broken field never breaks the studio. */
/** A scene's voice piece from stored or AI-written data, or null when it makes no sense. */
export function voiceCutOf(v: unknown): VoiceCut | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const from = typeof o.from === "number" && Number.isFinite(o.from) ? Math.max(0, o.from) : NaN;
  const to = typeof o.to === "number" && Number.isFinite(o.to) ? o.to : NaN;
  if (!(to > from + 0.02) || to - from > 120) return null;
  const at = num(o.at, 0, 30, VOICE_AT);
  const words = Array.isArray(o.words)
    ? o.words
        .filter((w): w is [string, number] => Array.isArray(w) && typeof w[0] === "string" && typeof w[1] === "number" && Number.isFinite(w[1]))
        .slice(0, 80)
        .map(([w, t]) => [w.slice(0, 30), Math.round(Math.max(0, t) * 1000) / 1000] as [string, number])
    : [];
  const r3 = (x: number) => Math.round(x * 1000) / 1000;
  return { from: r3(from), to: r3(to), at: r3(at), ...(words.length ? { words } : {}) };
}

export function normalizeProject(raw: unknown): StudioProject {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const st = (r.style && typeof r.style === "object" ? r.style : {}) as Record<string, unknown>;
  const vi = (r.video && typeof r.video === "object" ? r.video : {}) as Record<string, unknown>;
  const theme = pick(st.theme, Object.keys(THEMES) as ThemeId[], "nova");
  const base = styleFromTheme(theme);
  const style: StudioStyle = {
    theme,
    light: colour(st.light, base.light),
    dark: colour(st.dark, base.dark),
    frame: colour(st.frame, base.frame),
    whitePiece: colour(st.whitePiece, base.whitePiece),
    blackPiece: colour(st.blackPiece, base.blackPiece),
    material: pick(st.material, Object.keys(MATERIAL_LABEL) as Material[], base.material),
    bgTop: colour(st.bgTop, base.bgTop),
    bgBottom: colour(st.bgBottom, base.bgBottom),
    accent: colour(st.accent, base.accent),
    reflection: st.reflection !== false,
    coords: st.coords === true,
    titleFont: pick(st.titleFont, ["sans", "serif"] as const, "sans"),
    environment: pick(st.environment, Object.keys(ENV_LABEL) as Environment[], "void"),
    pieceRim: st.pieceRim !== false,
    captionStyle: pick(st.captionStyle, Object.keys(CAPTION_LABEL) as CaptionStyle[], "box"),
    textScale: num(st.textScale, 0.8, 1.3, 1),
    // Projects from before the 2D board: YouTube lessons get the clearer flat board, short videos keep 3D.
    reelLook: pick(st.reelLook, REEL_LOOKS, "classic"),
    view: st.view === "2d" || st.view === "3d" || st.view === "billboard" || st.view === "reel" ? st.view : vi.lesson === true && vi.format === "16:9" ? "2d" : "3d",
  };
  const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);
  const video: StudioVideo = {
    format: pick(vi.format, ["9:16", "4:5", "1:1", "16:9"] as const, "9:16"),
    perspective: vi.perspective === "black" ? "black" : "white",
    plainMoves: bool(vi.plainMoves, true),
    squareHints: bool(vi.squareHints, true),
    markings: bool(vi.markings, true),
    boardSize: num(vi.boardSize, 0.7, 1.3, 1),
    spellMoves: bool(vi.spellMoves, true),
    fps: vi.fps === 60 ? 60 : 30,
    tempo: num(vi.tempo, 0.4, 2.5, 1),
    speed: num(vi.speed, 0.5, 2.5, 1),
    platform: pick(vi.platform, Object.keys(PLATFORM_LABEL) as Platform[], "tiktok"),
    safeZone: pick(vi.safeZone, SAFE_TARGETS, "all"),
    badgeLook: normalizeBadgeLook(vi.badgeLook),
    brand: bool(vi.brand, false),
    watermark: bool(vi.watermark, false),
    brandless: bool(vi.brandless, true),
    progress: bool(vi.progress, true),
    movePill: bool(vi.movePill, true),
    lastMove: bool(vi.lastMove, true),
    lucena: bool(vi.lucena, true),
    sound: bool(vi.sound, true),
    volume: num(vi.volume, 0, 1.5, 1),
    introFly: bool(vi.introFly, true),
    music: pick(vi.music, Object.keys(MUSIC_LABEL) as MusicId[], "lofi"),
    musicVolume: num(vi.musicVolume, 0, 1, 0.5),
    musicStyle: pick(vi.musicStyle, ["auto", ...STYLE_IDS] as (StyleId | "auto")[], "auto"),
    musicSeed: Math.round(num(vi.musicSeed, 1, 999999, 1)),
    musicIntensity: num(vi.musicIntensity, 0, 1, 0.65),
    musicName: typeof vi.musicName === "string" ? vi.musicName.slice(0, 120) : "",
    soundId: typeof vi.soundId === "string" ? vi.soundId.slice(0, 64) : "",
    beatMap: normalizeBeatMap(vi.beatMap),
    musicStart: num(vi.musicStart, 0, 3600, 0),
    beatSync: bool(vi.beatSync, false),
    beatEvery: vi.beatEvery === 2 || vi.beatEvery === 4 ? vi.beatEvery : 1,
    beatPulse: num(vi.beatPulse, 0, 1, 0.5),
    beatEnergy: bool(vi.beatEnergy, true),
    beatMoves: bool(vi.beatMoves, true),
    moveFlight: (MOVE_FLIGHTS as readonly number[]).includes(vi.moveFlight as number) ? (vi.moveFlight as MoveFlight) : 0,
    moveEvery: vi.moveEvery === 2 || vi.moveEvery === 4 ? vi.moveEvery : 1,
    movePerBeat: bool(vi.movePerBeat, true),
    voice: bool(vi.voice, false),
    voiceVolume: num(vi.voiceVolume, 0, 1.5, 1),
    lesson: bool(vi.lesson, false),
    fromStart: bool(vi.fromStart, false),
    headline: str(vi.headline, "", 80),
    headlineSecs: num(vi.headlineSecs, 0, 10, 0),
    captionPos: pick(vi.captionPos, CAPTION_POS, "auto"),
    reelCamera: pick(vi.reelCamera, REEL_CAMERA_MODES, "look"),
    brandScale: num(vi.brandScale, 0.8, 2.5, 1),
    keyColor: pick(vi.keyColor, KEY_COLORS, "gold"),
    saturation: num(vi.saturation, 0.4, 1.8, 1),
    contrast: num(vi.contrast, 0.7, 1.4, 1),
    lessonLayout: pick(vi.lessonLayout, LESSON_LAYOUTS, "studio"),
    lessonSide: vi.lessonSide === "left" ? "left" : "right",
    panelTone: vi.panelTone === "light" ? "light" : "dark",
    lessonBackdrop: vi.lessonBackdrop === "plain" ? "plain" : "soft",
    lessonTitles: bool(vi.lessonTitles, true),
    lessonDark: bool(vi.lessonDark, false),
    lessonMoves: bool(vi.lessonMoves, true),
    lessonChapters: bool(vi.lessonChapters, true),
    lessonReadAlong: bool(vi.lessonReadAlong, true),
    nameplates: bool(vi.nameplates, false),
    clocks: bool(vi.clocks, true),
    subtitles: vi.subtitles === "track" ? "track" : vi.subtitles === "off" ? "off" : "scenes",
    subLook: pick(vi.subLook, SUB_LOOKS, "box"),
    subPos: vi.subPos === "top" ? "top" : "bottom",
    subSize: num(vi.subSize, 0.6, 1.8, 1),
    look: pick(vi.look, LOOKS, "none"),
    grain: num(vi.grain, 0, 1, 0),
    vignette: num(vi.vignette, 0, 1, 0),
  };
  const scenes = (Array.isArray(r.scenes) ? r.scenes : []).slice(0, MAX_SCENES).map((x): Scene => {
    const s = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    const arrows = (Array.isArray(s.arrows) ? s.arrows : [])
      .map((a) => a as Record<string, unknown>)
      .filter((a) => SQUARE.test(String(a?.from)) && SQUARE.test(String(a?.to)) && a.from !== a.to)
      .slice(0, 12)
      .map((a) => ({ from: String(a.from), to: String(a.to), tone: pick(a.tone, TONE_IDS, "accent") }));
    const marks = (Array.isArray(s.marks) ? s.marks : [])
      .map((m) => m as Record<string, unknown>)
      .filter((m) => SQUARE.test(String(m?.square)))
      .slice(0, 16)
      .map((m) => ({ square: String(m.square), tone: pick(m.tone, TONE_IDS, "accent") }));
    return scene({
      id: str(s.id, "", 60) || newId(),
      moves: str(s.moves, "", 1200),
      fen: str(s.fen, "", 120),
      title: str(s.title, "", 120),
      text: str(s.text, "", 900),
      duration: num(s.duration, 0.3, 30, 3.5),
      camera: pick(s.camera, Object.keys(CAMERA_LABEL) as CameraPreset[], "white"),
      zoom: num(s.zoom, 0.45, 1.6, 1),
      orbit: num(s.orbit, -30, 30, 0),
      focus: s.focus === true,
      arrows,
      marks,
      card: pick(s.card, CARD_IDS, "none"),
      label: str(s.label, "", 40),
      options: (Array.isArray(s.options) ? s.options : []).filter((o): o is string => typeof o === "string").slice(0, 5).map((o) => o.slice(0, 48)),
      countdown: num(s.countdown, 0, 10, 0),
      squeeze: s.squeeze === true,
      ...(s.endClip === true ? { endClip: true } : {}),
      ...(s.phone === true ? { phone: true } : {}),
      ...(s.phone === true && num(s.phoneRate, 1, 3, 1) > 1 ? { phoneRate: num(s.phoneRate, 1, 3, 1) } : {}),
      ...cleanShift(s.shift),
      mood: pick(s.mood, ["happy", "think", "wow", "sad"] as const, "happy"),
      effects: [...new Set((Array.isArray(s.effects) ? s.effects : []).filter((e): e is Effect => typeof e === "string" && e in EFFECT_LABEL))],
      badge: BADGE_FROM_SYMBOL[String(s.badge)] ?? pick(s.badge, Object.keys(BADGE_LABEL) as Badge[], ""),
      speech: str(s.speech, "", 1200),
      tempo: num(s.tempo, 0.3, 3, 1),
      cameras: (Array.isArray(s.cameras) ? s.cameras : []).filter((c): c is CameraPreset => typeof c === "string" && c in CAMERA_LABEL).slice(0, MAX_CAMERAS),
      stamp: str(s.stamp, "", 14).toUpperCase(),
      takeaway: str(s.takeaway, "", 140),
      react: [...str(s.react, "", 32).trim()].slice(0, 8).join(""),
      power: Object.fromEntries(
        Object.entries(s.power && typeof s.power === "object" ? (s.power as Record<string, unknown>) : {})
          .filter(([k, v]) => k in EFFECT_LABEL && typeof v === "number" && Number.isFinite(v))
          .map(([k, v]) => [k, Math.min(1, Math.max(0, v as number))]),
      ),
      ...(typeof s.pause === "number" && s.pause > 0 ? { pause: num(s.pause, 0, 20, 0) } : {}),
      ...(typeof s.gap === "number" && s.gap > 0 ? { gap: num(s.gap, 0, 10, 0) } : {}),
      ...(Array.isArray(s.moveTimes) && s.moveTimes.length && s.moveTimes.every((x) => typeof x === "number" && Number.isFinite(x)) ? { moveTimes: (s.moveTimes as number[]).slice(0, 16).map((x) => Math.round(Math.min(60, Math.max(0, x)) * 1000) / 1000) } : {}),
      ...(voiceCutOf(s.voiceCut) ? { voiceCut: voiceCutOf(s.voiceCut)! } : {}),
      ...(s.leadIn === true ? { leadIn: true } : {}),
      ...(typeof s.reelCamera === "string" && (REEL_CAMERA_MODES as string[]).includes(s.reelCamera) ? { reelCamera: s.reelCamera as ReelCameraMode } : {}),
      ...(typeof s.transition === "string" && s.transition !== "cut" && (TRANSITIONS as string[]).includes(s.transition) ? { transition: s.transition as Transition } : {}),
      ...(isWipe(s.transitionWipe) ? { transitionWipe: s.transitionWipe } : {}),
      ...(typeof s.transitionDur === "number" && s.transitionDur > 0 ? { transitionDur: num(s.transitionDur, 0.05, 4, 0.5) } : {}),
      ...(typeof s.transitionSoft === "number" ? { transitionSoft: num(s.transitionSoft, 0, 0.5, 0.08) } : {}),
      ...(sanitizeFx(s.fx) ? { fx: sanitizeFx(s.fx)! } : {}),
      ...(Array.isArray(s.clocks) && s.clocks.length === 2 ? { clocks: [str(s.clocks[0], "", 12), str(s.clocks[1], "", 12)] as [string, string] } : {}),
    });
  });
  const sceneIds = new Set(scenes.map((s) => s.id));
  return {
    id: str(r.id, "", 60) || newId("p"),
    name: str(r.name, t("Neues Video"), 80) || t("Neues Video"),
    startFen: validFen(str(r.startFen, START_FEN, 120)) ? str(r.startFen, START_FEN, 120) : START_FEN,
    scenes: scenes.length ? scenes : [scene({ title: t("Neue Szene") })],
    style,
    video,
    updatedAt: num(r.updatedAt, 0, 1e15, Date.now()),
    ...(typeof r.game === "string" && r.game.trim() ? { game: r.game.slice(0, 12000) } : {}),
    ...(typeof r.post === "string" && r.post.trim() ? { post: r.post.slice(0, 2200) } : {}),
    ...normalizeExtras(r, sceneIds),
    ...normalizeTracks(r),
    ...(r.lang === "de" || r.lang === "en" ? { lang: r.lang } : {}),
  };
}

const INFO_KEYS = ["white", "black", "whiteElo", "blackElo", "whiteTitle", "blackTitle", "event", "site", "year", "date", "round", "result", "eco", "opening", "annotator"] as const;

/** Players, subtitle track and pictures of a stored project; anything broken is dropped, never thrown. */
function normalizeExtras(r: Record<string, unknown>, sceneIds: Set<string>): Pick<StudioProject, "players" | "captions" | "overlays" | "engage" | "sfx"> {
  const out: Pick<StudioProject, "players" | "captions" | "overlays" | "engage" | "sfx"> = {};
  if (Array.isArray(r.sfx)) {
    const list = r.sfx
      .map((e) => (e && typeof e === "object" ? (e as Record<string, unknown>) : {}))
      .filter((e) => typeof e.at === "number" && Number.isFinite(e.at) && (e.kind === "file" ? typeof e.file === "string" && e.file !== "" : (SFX_KINDS as string[]).includes(String(e.kind))))
      .slice(0, 200)
      .map((e) => ({ id: str(e.id, "", 60) || newId("x"), at: num(e.at, 0, 3600, 0), kind: e.kind as SfxCue["kind"], ...(e.kind === "file" ? { file: str(e.file, "", 80), name: str(e.name, "", 80) } : {}), volume: num(e.volume, 0, 1.5, 1), ...(e.auto === true ? { auto: true } : {}) }))
      .sort((a, b) => a.at - b.at);
    if (list.length) out.sfx = list;
  }
  if (Array.isArray(r.engage)) {
    const list = r.engage
      .map((e) => (e && typeof e === "object" ? (e as Record<string, unknown>) : {}))
      .filter((e) => typeof e.kind === "string" && (ENGAGE_KINDS as string[]).includes(e.kind) && typeof e.at === "number" && Number.isFinite(e.at))
      .slice(0, 12)
      .map((e) => ({
        id: str(e.id, "", 60) || newId("e"),
        kind: e.kind as EngageKind,
        at: num(e.at, 0, 3600, 0),
        dur: num(e.dur, 0.8, 12, 3),
        text: str(e.text, "", 120),
        options: (Array.isArray(e.options) ? e.options : []).filter((o): o is string => typeof o === "string").slice(0, 5).map((o) => o.slice(0, 48)),
      }));
    if (list.length) out.engage = list;
  }
  if (r.players && typeof r.players === "object") {
    const p = r.players as Record<string, unknown>;
    out.players = Object.fromEntries(INFO_KEYS.map((k) => [k, str(p[k], "", 120)])) as unknown as GameInfo;
  }
  if (Array.isArray(r.captions)) {
    out.captions = r.captions
      .map((c) => (c && typeof c === "object" ? (c as Record<string, unknown>) : {}))
      .filter((c) => typeof c.start === "number" && typeof c.end === "number" && typeof c.text === "string")
      .slice(0, 2000)
      .map((c) => {
        const start = num(c.start, 0, 36000, 0);
        return { id: str(c.id, "", 60) || newId("c"), start, end: Math.max(start + 0.1, num(c.end, 0, 36000, start + 2)), text: str(c.text, "", 400) };
      })
      .sort((a, b) => a.start - b.start);
  }
  if (Array.isArray(r.overlays)) {
    out.overlays = r.overlays
      .map((o) => (o && typeof o === "object" ? (o as Record<string, unknown>) : {}))
      .filter((o) => (o.kind === "text" || (typeof o.asset === "string" && o.asset)) && sceneIds.has(String(o.from)))
      .slice(0, 60)
      .map((o) => ({
        id: str(o.id, "", 60) || newId("o"),
        ...(o.kind === "text" ? { kind: "text" as const, text: str(o.text, "", 160), sub: str(o.sub, "", 160), textStyle: pick(o.textStyle, TEXT_STYLES, "lower") } : {}),
        asset: str(o.asset, "", 80),
        name: str(o.name, "", 120),
        from: String(o.from),
        to: sceneIds.has(String(o.to)) ? String(o.to) : String(o.from),
        delay: num(o.delay, 0, 30, 0),
        x: num(o.x, 0, 1, 0.5),
        y: num(o.y, 0, 1, 0.5),
        size: num(o.size, 0.05, 1, 0.35),
        anim: pick(o.anim, OVERLAY_ANIMS, "fade"),
        fade: num(o.fade, 0, 3, 0.4),
        frame: pick(o.frame, OVERLAY_FRAMES, "round"),
        shadow: o.shadow !== false,
        opacity: num(o.opacity, 0.1, 1, 1),
        caption: str(o.caption, "", 120),
        ...(sanitizeFx(o.fx) ? { fx: sanitizeFx(o.fx)! } : {}),
      }));
  }
  return out;
}

// ---------- templates ----------

function project(name: string, scenes: Scene[], startFen = START_FEN, theme: ThemeId = "nova"): StudioProject {
  return { id: newId("p"), name, startFen, scenes, style: styleFromTheme(theme), video: { ...DEFAULT_VIDEO }, updatedAt: Date.now() };
}

const outro = (over: Partial<Scene> = {}) =>
  scene({
    card: "outro",
    title: t("Wie gut spielst du sie wirklich?"),
    text: t("Analysiere deine Partien kostenlos auf *{BRAND_DOMAIN}*", { BRAND_DOMAIN }),
    duration: 4,
    camera: "corner",
    orbit: 6,
    mood: "wow",
    ...over,
  });

export function spanishTemplate(): StudioProject {
  return project(t("So funktioniert die Spanische Eröffnung"), [
    scene({ card: "intro", title: t("Die Spanische Eröffnung"), text: t("Ruy López in 60 Sekunden"), duration: 3.6, camera: "white", orbit: 4, mood: "happy" }),
    scene({ moves: "1. e4 e5", title: t("Kampf ums Zentrum"), text: t("Beide Bauern besetzen sofort das *Zentrum*."), duration: 4, camera: "white", marks: [{ square: "d4", tone: "accent" }, { square: "d5", tone: "accent" }, { square: "e4", tone: "accent" }, { square: "e5", tone: "accent" }], mood: "think" }),
    scene({ moves: t("2. Sf3"), title: t("Druck auf e5"), text: t("Der Springer greift sofort den *Bauern auf e5* an."), duration: 3.8, camera: "corner", focus: true, arrows: [{ from: "f3", to: "e5", tone: "bad" }] }),
    scene({ moves: t("2... Sc6"), title: t("Druck auf e5"), text: t("Schwarz *deckt* e5 mit dem Springer."), duration: 3.6, camera: "corner", arrows: [{ from: "c6", to: "e5", tone: "good" }] }),
    scene({ moves: t("3. Lb5"), title: t("Das ist der Spanier!"), text: t("Der Läufer greift den *Verteidiger* von e5 an."), duration: 4.4, camera: "close", focus: true, arrows: [{ from: "b5", to: "c6", tone: "bad" }, { from: "c6", to: "e5", tone: "idea" }], marks: [{ square: "c6", tone: "bad" }], mood: "wow", effects: ["zoom"] }),
    scene({ title: t("Die Idee dahinter"), text: t("Fällt der Springer auf c6, wackelt e5. Weiß macht *langfristig Druck*."), duration: 4.6, camera: "top", arrows: [{ from: "b5", to: "c6", tone: "bad" }, { from: "f3", to: "e5", tone: "bad" }], marks: [{ square: "e5", tone: "bad" }], mood: "think" }),
    scene({ moves: "3... a6", title: t("Morphy-Verteidigung"), text: t("Schwarz stellt den Läufer *sofort zur Rede*."), duration: 3.8, camera: "corner", focus: true, arrows: [{ from: "a6", to: "b5", tone: "bad" }] }),
    scene({ moves: t("4. La4 Sf6"), title: t("Weiter im Plan"), text: t("Der Läufer bleibt auf der Diagonale, Schwarz greift *e4* an."), duration: 4.4, camera: "corner", arrows: [{ from: "a4", to: "c6", tone: "accent" }, { from: "f6", to: "e4", tone: "bad" }] }),
    scene({ moves: "5. O-O", title: t("König in Sicherheit"), text: t("Nimmt Schwarz auf e4, holt sich Weiß den Bauern mit *d4 und Te1* zurück."), duration: 4.8, camera: "low", orbit: -5, mood: "happy" }),
    outro(),
  ]);
}

export function scholarTemplate(): StudioProject {
  const afterQh5 = parseMoves(START_FEN, t("e4 e5 Lc4 Sc6 Dh5")).fen;
  return project(t("Matt in 4 Zügen – und wie du es verhinderst"), [
    scene({ card: "intro", title: t("Matt in 4 Zügen"), text: t("Die Falle, auf die fast jeder reinfällt"), duration: 3.4, camera: "white", orbit: 5, mood: "wow" }),
    scene({ moves: t("1. e4 e5 2. Lc4"), title: t("Ganz harmlos?"), text: t("Der Läufer zielt schon auf *f7*, den schwächsten Punkt."), duration: 4.2, camera: "corner", arrows: [{ from: "c4", to: "f7", tone: "bad" }], marks: [{ square: "f7", tone: "bad" }], mood: "think" }),
    scene({ moves: t("2... Sc6 3. Dh5"), title: t("Die Dame kommt"), text: t("Zwei Angreifer auf *f7*, nur der König deckt."), duration: 4.2, camera: "close", focus: true, effects: ["threat"], arrows: [{ from: "h5", to: "f7", tone: "bad" }, { from: "c4", to: "f7", tone: "bad" }] }),
    scene({ moves: t("3... Sf6??"), title: t("Der Fehler"), text: t("Schwarz greift die Dame an und *übersieht* das Matt."), duration: 3.6, camera: "corner", arrows: [{ from: "f6", to: "h5", tone: "idea" }], mood: "sad", badge: "blunder" }),
    scene({ moves: t("4. Dxf7#"), title: t("Schachmatt!"), text: t("Gedeckt vom Läufer kann der König die Dame *nicht schlagen*."), duration: 4.2, camera: "low", orbit: 8, focus: true, mood: "wow", effects: ["mate", "shake"] }),
    scene({ fen: afterQh5, moves: "3... g6", title: t("So verteidigst du"), text: t("*g6* vertreibt die Dame, bevor sie zuschlagen kann."), duration: 4.4, camera: "corner", arrows: [{ from: "g6", to: "h5", tone: "good" }], mood: "happy" }),
    scene({ fen: afterQh5, moves: t("3... De7"), title: t("Oder ganz solide"), text: t("*De7* deckt f7 und e5 auf einmal."), duration: 4, camera: "side", arrows: [{ from: "e7", to: "f7", tone: "good" }, { from: "e7", to: "e5", tone: "good" }], mood: "think" }),
    outro({ title: t("Fällst du auf Fallen rein?") }),
  ]);
}

export function puzzleTemplate(): StudioProject {
  const fen = "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1";
  return project(
    t("Findest du den Zug?"),
    [
      scene({ card: "question", title: t("Weiß zieht und gewinnt"), text: t("Findest du den Zug?"), duration: 5, countdown: 3, camera: "white", orbit: 3, mood: "think" }),
      scene({ moves: t("Td8#"), title: t("Grundreihenmatt!"), text: t("Der König ist von den *eigenen Bauern* eingesperrt."), duration: 4.4, camera: "low", focus: true, arrows: [{ from: "d1", to: "d8", tone: "good" }], marks: [{ square: "f7", tone: "bad" }, { square: "g7", tone: "bad" }, { square: "h7", tone: "bad" }], mood: "wow", effects: ["mate"] }),
      outro({ title: t("Mehr Aufgaben aus deinen Partien") }),
    ],
    fen,
  );
}

/** The reel look on a trap and a fork: tilted grey board, glows, thick arrows, almost no words. */
export function reelTemplate(): StudioProject {
  const afterQh5 = parseMoves(START_FEN, "e4 e5 Bc4 Nc6 Qh5").fen;
  const fork = "r3k2r/8/8/3N4/8/8/8/4K3 w kq - 0 1";
  const base = project(
    t("Siehst du das Matt?"),
    [
      // No title card: a TikTok edit starts on the board, already moving, and lets the moves speak.
      // The opening is slower: two held shots, each with one quick push-in, like the reference's first seconds.
      scene({ fen: afterQh5, moves: "3... Nf6??", duration: 1.4, badge: "blunder" }),
      scene({ duration: 1.4, marks: [{ square: "f7", tone: "bad" }], arrows: [{ from: "h5", to: "f7", tone: "accent" }] }),
      // Then the beat cuts: one picture per beat from another distance and angle.
      scene({ duration: 0.6, marks: [{ square: "f7", tone: "bad" }], arrows: [{ from: "h5", to: "f7", tone: "accent" }] }),
      scene({ moves: "4. Qxf7#", duration: 0.6, badge: "brilliant", effects: ["mate", "slowmo"], arrows: [{ from: "h5", to: "f7", tone: "accent" }] }),
      scene({ fen: fork, moves: "Nc7+", duration: 0.6, badge: "best", effects: ["spotlight", "slowmo"], arrows: [{ from: "c7", to: "e8", tone: "bad" }, { from: "c7", to: "a8", tone: "bad" }] }),
      ...[0, 1, 2].map(() => scene({ duration: 0.6, marks: [{ square: "e8", tone: "bad" }, { square: "a8", tone: "bad" }], arrows: [{ from: "c7", to: "e8", tone: "bad" }, { from: "c7", to: "a8", tone: "bad" }] })),
      outro({ title: t("Mehr Taktik aus deinen Partien"), duration: 1.3 }),
    ],
    START_FEN,
    "mono",
  );
  return {
    ...base,
    style: styleFromTheme("mono", { view: "reel", titleFont: "serif", environment: "void" }),
    video: { ...DEFAULT_VIDEO, format: "1:1", platform: "reels", tempo: 2.4, lucena: false, movePill: false, subtitles: "scenes", music: "generated" },
  };
}

/** The close variant on the Légal trap: title on the tilted board, book moves in sand, a bad grab in purple, the knight mate with glass and wireframe. */
export function closeTemplate(): StudioProject {
  const base = project(
    t("Ein Springeropfer für ein leichtes Matt"),
    [
      scene({ title: t("Ein Springeropfer für ein leichtes Matt"), duration: 2 }),
      scene({ moves: "1. e4 e5", duration: 1.3, badge: "book" }),
      scene({ moves: "2. Nf3 d6", duration: 1.3, badge: "book" }),
      scene({ moves: "3. Bc4 Bg4 4. Nc3 g6", duration: 1.3 }),
      scene({ moves: "5. Nxe5", duration: 2.6, badge: "great", effects: ["spotlight"] }),
      scene({ moves: "5... Bxd1??", duration: 2, badge: "blunder", effects: ["hitstop"] }),
      scene({ moves: "6. Bxf7+", duration: 2.6, badge: "best" }),
      scene({ moves: "6... Ke7", duration: 1.3 }),
      scene({ moves: "7. Nd5#", duration: 4, badge: "brilliant", effects: ["mate", "slowmo"] }),
      outro({ title: t("Mehr Taktik aus deinen Partien"), duration: 1.3 }),
    ],
    START_FEN,
    "mono",
  );
  return {
    ...base,
    style: styleFromTheme("mono", { view: "reel", reelLook: "close", titleFont: "sans", environment: "void", coords: false }),
    video: { ...DEFAULT_VIDEO, format: "9:16", platform: "reels", tempo: 2.4, lucena: false, movePill: false, subtitles: "scenes", music: "generated" },
  };
}

/** The meme opening: flat board, one pinned headline with a skull, reaction faces on the cheeky moves (like the viral opening memes). */
export function memeTemplate(): StudioProject {
  const base = project(
    t("Die frechste Eröffnung"),
    [
      scene({ moves: "1. e4 e5", duration: 1.3 }),
      scene({ moves: "2. Ke2", duration: 2, react: "🗿", effects: ["punch"], marks: [{ square: "e2", tone: "bad" }] }),
      scene({ moves: "2... Ke7", duration: 2, react: "💀", effects: ["punch", "shake"], power: { shake: 0.4 } }),
      scene({ moves: "3. Ke1 Ke8", duration: 2, react: "😭", stamp: "?!" }),
      scene({ moves: "4. Ke2", duration: 1.3, react: "🤯", effects: ["shake"], power: { shake: 0.6 } }),
      outro({ title: t("Würdest du das spielen?"), duration: 1.3 }),
    ],
    START_FEN,
  );
  return {
    ...base,
    style: styleFromTheme("nova", { view: "2d", coords: true }),
    video: { ...DEFAULT_VIDEO, format: "9:16", platform: "tiktok", tempo: 1.6, lucena: false, movePill: false, subtitles: "scenes", music: "generated", headline: t("Die *frechste* Eröffnung der Welt 💀") },
  };
}

/** The duel: a versus card as hook (two sides, lightning), then the trap in the neon cut with a laser on the check. */
export function versusTemplate(): StudioProject {
  const base = project(
    t("Springer gegen Dame"),
    [
      scene({ card: "versus", title: t("Springer vs Dame"), text: t("Wer gewinnt?"), label: t("DUELL"), duration: 2 }),
      scene({ moves: "1. e4 e5 2. Nf3 d6 3. Bc4 Bg4 4. Nc3 g6", duration: 2 }),
      scene({ moves: "5. Nxe5", duration: 2, badge: "great", effects: ["flare"] }),
      scene({ moves: "5... Bxd1??", duration: 2, badge: "blunder", react: "😱", effects: ["hitstop", "invert"] }),
      scene({ moves: "6. Bxf7+", duration: 2, effects: ["beam", "shake"], power: { shake: 0.4 } }),
      scene({ moves: "6... Ke7", duration: 1.3 }),
      scene({ moves: "7. Nd5#", duration: 4, stamp: "#", effects: ["mate", "portrait", "hitstop"] }),
      outro({ title: t("Mehr Fallen aus deinen Partien"), duration: 1.3 }),
    ],
    START_FEN,
    "mono",
  );
  return {
    ...base,
    style: styleFromTheme("mono", { view: "reel", reelLook: "neon", titleFont: "sans", environment: "void", coords: false }),
    video: { ...DEFAULT_VIDEO, format: "9:16", platform: "tiktok", tempo: 2.4, lucena: false, movePill: false, subtitles: "scenes", music: "generated" },
  };
}

/** The voice-over tutorial: word boxes in bites of two or three words, key words in gold and coral, talking to "you". */
export function tutorialTemplate(): StudioProject {
  const base = project(
    t("Diese Falle kostet dich die Dame"),
    [
      scene({ moves: "1. e4 e5 2. Bc4 Nc6 3. Qh5", duration: 3, text: t("Wenn dein Gegner *früh die Dame* bringt,"), speech: t("Wenn dein Gegner früh die Dame bringt, pass auf."), arrows: [{ from: "h5", to: "f7", tone: "bad" }], marks: [{ square: "f7", tone: "bad" }] }),
      scene({ moves: "3... Nf6??", duration: 2.6, badge: "blunder", react: "💀", text: t("ist *Sf6* der ~größte Fehler~ überhaupt."), speech: t("Ist Springer f6 der größte Fehler überhaupt.") }),
      scene({ moves: "4. Qxf7#", duration: 3, stamp: "#", effects: ["mate", "shake"], text: t("Denn jetzt ist es ~sofort Matt~."), speech: t("Denn jetzt ist es sofort Matt.") }),
      scene({ fen: parseMoves(START_FEN, "e4 e5 Bc4 Nc6 Qh5").fen, moves: "3... g6", duration: 3, badge: "best", text: t("Spiel stattdessen *g6* und die Dame muss weg."), speech: t("Spiel stattdessen g6 und die Dame muss weg."), arrows: [{ from: "g6", to: "h5", tone: "good" }] }),
      outro({ title: t("Folge für die nächste Falle"), duration: 1.3 }),
    ],
    START_FEN,
  );
  return {
    ...base,
    style: { ...styleFromTheme("nova"), captionStyle: "words" },
    video: { ...DEFAULT_VIDEO, format: "9:16", platform: "tiktok", tempo: 1.4, lucena: false, movePill: false, subtitles: "scenes" },
  };
}

/** The story: dark aura look, fog and embers, a light leak into the key moment, laser on the check and the portrait cut at mate. */
export function storyTemplate(): StudioProject {
  const opera = "4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 1 16";
  const base = project(
    t("Paris 1858: das Damenopfer"),
    [
      scene({ title: t("Paris, 1858"), text: t("Ein Abend in der Oper"), duration: 2.6, marks: [{ square: "b3", tone: "idea" }] }),
      scene({ title: t("Er opfert die Dame"), duration: 2, effects: ["flare"], marks: [{ square: "b8", tone: "bad" }] }),
      scene({ moves: "16. Qb8+", duration: 2.6, badge: "brilliant", effects: ["beam", "slowmo"] }),
      scene({ moves: "16... Nxb8", duration: 1.3, react: "😳" }),
      scene({ moves: "17. Rd8#", duration: 4, stamp: "#", effects: ["mate", "portrait", "hitstop"] }),
      outro({ title: t("Welche Partie soll ich als Nächstes erzählen?"), duration: 1.3 }),
    ],
    opera,
    "mono",
  );
  return {
    ...base,
    style: styleFromTheme("mono", { view: "reel", reelLook: "aura", titleFont: "serif", environment: "void", coords: false }),
    video: { ...DEFAULT_VIDEO, format: "4:5", platform: "reels", tempo: 2, lucena: false, movePill: false, subtitles: "scenes", music: "generated" },
  };
}

export function blankProject(): StudioProject {
  return project(t("Neues Video"), [scene({ card: "intro", title: t("Dein Titel"), text: t("Untertitel"), camera: "white" }), scene({ moves: "1. e4", title: t("Erster Zug"), text: t("Erkläre hier den Zug.") }), outro()]);
}

/** Builds an explainer from a move list: title card, one scene per move (or move pair), call to action. */
export function fromMoves(name: string, text: string, startFen = START_FEN, pairs = true): { project: StudioProject; error?: string } {
  const parsed = parseMoves(startFen, text);
  const scenes: Scene[] = [scene({ card: "intro", title: name || t("Neue Eröffnung"), text: t("Einfach erklärt"), duration: 3.4, orbit: 4 })];
  const cams: CameraPreset[] = ["white", "corner", "close", "side", "top"];
  const fullmove = Number(startFen.split(" ")[5]) || 1;
  const whiteFirst = (startFen.split(" ")[1] ?? "w") === "w";
  let i = 0;
  let n = 0;
  while (i < parsed.moves.length) {
    const take = pairs && parsed.moves[i].color === "w" && parsed.moves[i + 1] ? 2 : 1;
    const group = parsed.moves.slice(i, i + take);
    const label = group
      .map((m, k) => {
        const ply = i + k + (whiteFirst ? 0 : 1);
        const no = fullmove + Math.floor(ply / 2);
        return m.color === "w" ? `${no}. ${displaySan(m.san)}` : k === 0 ? `${no}... ${displaySan(m.san)}` : displaySan(m.san);
      })
      .join(" ");
    scenes.push(scene({ moves: label, title: label, text: t("Erkläre hier, worum es geht."), camera: cams[n % cams.length], focus: n % 2 === 1, duration: 3.6 + take * 0.6 }));
    i += take;
    n += 1;
  }
  scenes.push(outro());
  return { project: project(name || t("Neue Eröffnung"), scenes, startFen), error: parsed.error };
}

export const TEMPLATES: { id: string; label: string; hint: string; make: () => StudioProject }[] = [
  { id: "spanish", label: t("Eröffnung erklären"), hint: t("Beispiel: die Spanische Eröffnung, Zug für Zug"), make: spanishTemplate },
  { id: "scholar", label: t("Falle zeigen"), hint: t("Matt in 4 Zügen und die richtige Verteidigung"), make: scholarTemplate },
  { id: "puzzle", label: t("Rätsel mit Countdown"), hint: t("Stellung, Frage, 3-2-1, Lösung"), make: puzzleTemplate },
  { id: "reel", label: t("Reel-Stil"), hint: t("Schwarz-Weiß, schräge Kamera, Glühen: wie die schnellen Clips"), make: reelTemplate },
  { id: "reel-close", label: t("Reel nah dran"), hint: t("Wie der Vorbild-Edit: helles Brett, enge Kamera, Hand, Glasbruch"), make: closeTemplate },
  { id: "meme", label: t("Meme-Eröffnung"), hint: t("Flaches Brett, feste Kopfzeile mit Emoji, Reaktionen auf die frechen Züge"), make: memeTemplate },
  { id: "versus", label: t("Duell"), hint: t("Versus-Karte als Hook, dann die Falle im Neon-Schnitt mit Laser"), make: versusTemplate },
  { id: "tutorial", label: t("Sprech-Tutorial"), hint: t("Wortkästen zu deinem Sprechtext, Schlüsselwörter in Gold und Koralle"), make: tutorialTemplate },
  { id: "story", label: t("Story im Nebel"), hint: t("Aura-Look mit Lichtleck, Laser und Nahaufnahme beim Matt, 4:5 für den Feed"), make: storyTemplate },
  { id: "blank", label: t("Leeres Video"), hint: t("Titel, eine Szene, Abspann"), make: blankProject },
];
