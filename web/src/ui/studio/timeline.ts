// Turns a studio project into a timeline and answers "what is on screen at
// second t": where every piece stands (mid-flight included), the camera,
// arrows, marks, texts and cards. Pure, so preview and export show exactly the
// same frame for the same t, and it is tested without a browser.
import { Chess, type Move, type PieceSymbol, type Square } from "chess.js";

import {
  HITSTOP,
  isOffBoard,
  isStageCard,
  powerOf,
  displaySan,
  spellNotation,
  parseMoves,
  POLL_COLOURS,
  scenePositions,
  type Badge,
  type CameraPreset,
  type Card,
  type Effect,
  type Mood,
  type Scene,
  type StudioMark,
  type StudioProject,
  type Tone,
} from "./model";
import { t } from "../../i18n";
import type { EffectKind } from "./audio";
import { cardSounds, splitCues } from "./sfx";
import { handAt, type HandState } from "./hand";
import { CHAPTER_TITLE, chaptersOf } from "./lessonLook";
import { clipEnd } from "./tracks";
import type { LessonKind } from "./flat";
import { cueAlpha, cueAt, planCues, POP_CHARS, POP_CPS, POP_MIN_CUE, type Cue } from "./captionFlow";
import { autoFlight, energyFactor, gridOf, nextOn, nextStrong, snapToBeat, type BeatGrid } from "./beatGrid";

export interface PieceState {
  id: number;
  type: PieceSymbol;
  color: "w" | "b";
  square: string;
}

interface Mover {
  id: number;
  from: string;
  to: string;
}

export interface Step {
  t0: number;
  t1: number;
  label: string;
  movers: Mover[];
  captured?: number;
  promo?: { pawn: number; piece: PieceState };
  from: string;
  to: string;
  check?: string;
  capture: boolean;
  /** The move in plain words, for viewers who don't read notation: "Springer nach f3". */
  plain: string;
  color: "w" | "b";
  /** Moves on the song's beat: when the camera cuts in on the move and back out (scene seconds), both on the song's grid. */
  cutIn?: number;
  cutOut?: number;
}

export interface CompiledScene {
  scene: Scene;
  start: number;
  dur: number;
  /** Natural length of the scene's moves and effects in real seconds; a shorter "Dauer" squeezes the scene (when `squeeze` is set), otherwise it is ignored. */
  minDur: number;
  /** Shortest length this scene plays without squeezing: `minDur` plus time to read out its speech text. Below it the "Dauer" control sets `squeeze`. */
  floorDur: number;
  before: PieceState[];
  /** Pieces that fade out / in when the scene jumps to another position. */
  jumpOut: PieceState[];
  jumpIn: Set<number>;
  steps: Step[];
  /** When arrows and marks start to appear (after the moves). */
  annotate: number;
  focus: string | null;
  /** When the scene's effects start: the moment the last move lands (or right away without moves). */
  fxAt: number;
  /** Square the effects point at: where the last move landed, else the first arrow or mark. */
  fxSquare: string | null;
  /** The mated (or checked) king for the mate effect, and the piece that gives mate. */
  mate: { king: string; by: string } | null;
  /** The mate is the one of the scene before, continued under a short outro (no new impact, no new sound). */
  mateCarried?: boolean;
  /** Squares the threat effect pulses on. */
  threats: string[];
  /** Poll answers drawn as coloured arrows on the board. */
  poll: { from: string; to: string; colour: string; letter: string }[];
  /** Whose move it is once the scene's moves are played (puzzles say it on screen). */
  turn: "w" | "b";
  /** Hit-stop: scene time at which the picture freezes for HITSTOP seconds (the animation clock stands still), or null. */
  hit: number | null;
  /** Camera cuts of the scene: when they start (animation clock) and how long each angle stays. */
  cutFrom: number;
  cutIv: number;
  error?: string;
}

export interface Timeline {
  scenes: CompiledScene[];
  /** Length of the video: the scenes, or longer when free clips (media library) run past the last scene. */
  total: number;
  /** Where the last scene ends; after it the last scene holds while free clips play on. */
  scenesEnd: number;
  /** The board is seen from Black's side in every scene. */
  flip: boolean;
  /** Seconds of the sounds: pieces landing (move, capture, check) and the effect sounds. */
  sounds: { t: number; kind: EffectKind; vol?: number }[];
  /** The creator's own sound files on their seconds (project.sfx). */
  fileSfx?: { t: number; file: string; vol: number }[];
  /** The own song's beat grid when the edit follows it (beat sync), in seconds of the video. */
  grid?: BeatGrid;
}

export interface CameraState {
  yaw: number;
  pitch: number;
  zoom: number;
  tx: number;
  tz: number;
  /** Camera tilted about its viewing axis (Dutch angle), degrees. 3D views only. */
  roll?: number;
}

export const CAMERAS: Record<CameraPreset, CameraState> = {
  white: { yaw: 0, pitch: 54, zoom: 1, tx: 0, tz: 0 },
  black: { yaw: 180, pitch: 54, zoom: 1, tx: 0, tz: 0 },
  top: { yaw: 0, pitch: 88, zoom: 1.02, tx: 0, tz: 0 },
  corner: { yaw: 38, pitch: 44, zoom: 0.98, tx: 0, tz: 0 },
  side: { yaw: 50, pitch: 42, zoom: 1, tx: 0, tz: 0 },
  low: { yaw: -24, pitch: 22, zoom: 0.96, tx: 0, tz: 0.4 },
  close: { yaw: 12, pitch: 52, zoom: 0.95, tx: 0, tz: 0 },
};

export interface FramePiece {
  id: number;
  type: PieceSymbol;
  color: "w" | "b";
  x: number;
  y: number;
  z: number;
  scale: number;
  alpha: number;
  /** Toppling (radians) towards `tiltYaw`, for the mated king. */
  tilt?: number;
  tiltYaw?: number;
  /** A piece on its way: progress 0..1 and the square centre it started from (motion trail, spin of the reel look). */
  flight?: { k: number; fromX: number; fromZ: number };
  /** Height factor on top of `scale`: stretched in flight, squashed for a moment on landing (3D views). */
  stretch?: number;
}

export interface FrameArrow {
  from: string;
  to: string;
  tone: Tone;
  progress: number;
  alpha: number;
  /** Own colour instead of a tone (poll answers). */
  colour?: string;
  /** The faint path of a piece in flight, not an arrow the scene asked for. */
  path?: boolean;
}

export interface FrameMark {
  square: string;
  tone: Tone;
  alpha: number;
}

/** What the reel camera needs to know about one scene to frame it: enough to fly from the previous scene's framing into this one without a cut. */
export interface ReelShot {
  index: number;
  card: Card;
  zoom: number;
  effects: Effect[];
  /** The squares of the scene's last move. */
  move: { from: string; to: string } | null;
  /** Every move of the scene with its flight in scene seconds and all squares the move touches (both ends, the castling rook): the close camera keeps each one fully in the picture while it is played. */
  moves: { t0: number; t1: number; squares: string[]; cutIn?: number; cutOut?: number }[];
  /** The first arrow the scene draws (a poll's answers do not count), the first mark, and the square the effects point at. */
  arrow: { from: string; to: string } | null;
  mark: string | null;
  fxSquare: string | null;
  /** The showcase move (reel look): its flight in scene seconds and squares, so the camera can follow it in and back out. */
  hero: { t0: number; t1: number; from: string; to: string } | null;
  /** Camera cuts: the angle the scene starts on (when its cuts start at once) and the one it ends on, for the flight into the next scene. */
  entryPreset: CameraPreset | null;
  lastPreset: CameraPreset | null;
  /** The scene is entered by a quick whip instead of a slow flight. */
  fastEntry: boolean;
}

/** Ratings that make a move a showcase in the reel look. */
const HERO_BADGES = new Set(["brilliant", "great", "best"]);
/** A move is shown off when it is rated great or the scene asks for slow motion. */
export const isHero = (s: Scene) => s.moves.trim() !== "" && (HERO_BADGES.has(s.badge) || s.effects.includes("slowmo"));
/** How much slower the showcase move flies than a normal one, and how long the scene stays after its landing. */
export const HERO_SLOW = 2.6;
export const HERO_AFTER = 0.9;
/** Seconds before the showcase piece takes off. */
export const HERO_LEAD = 0.6;

export interface Frame {
  index: number;
  /** Seconds since the start of the video. */
  time: number;
  local: number;
  scene: Scene;
  pieces: FramePiece[];
  arrows: FrameArrow[];
  marks: FrameMark[];
  lastMove: { from: string; to: string; alpha: number } | null;
  /** The green/accent ring under a landing piece; off with the markings switch. */
  landingRing: boolean;
  /** "Brettgröße" of the 2D board, 1 = as laid out. */
  boardScale: number;
  /** Ring around the square a piece just landed on (0..1 animation). */
  landing: { square: string; k: number } | null;
  camera: CameraState;
  title: { text: string; age: number; alpha: number };
  /**
   * The subtitle line on screen. `age`: seconds since this line came up; `dur`: seconds its words are spoken over
   * (word-by-word captions pace themselves over it); `run`: seconds since the run of gapless lines began, so only the
   * first line of a run animates in and the following ones simply take over.
   */
  text: { text: string; age: number; alpha: number; dur: number; run: number };
  label: string;
  pill: { text: string; plain: string; side: "w" | "b"; age: number; alpha: number } | null;
  card: { kind: Card; age: number; alpha: number };
  countdown: number | null;
  mood: Mood;
  progress: number;
  /** Active effects with the seconds since they started. */
  fx: { kind: Effect; age: number }[];
  fxSquare: string | null;
  mate: { king: string; by: string } | null;
  threats: string[];
  badge: { kind: Exclude<Badge, "">; square: string; age: number } | null;
  /** Lesson layout (wide video, explanation panel on the right). */
  lesson: boolean;
  /** Which lesson layout (only read when lesson is true). */
  lessonKind: LessonKind;
  /** Name plates above and below the board: the flat board leaves room for them. */
  plates: boolean;
  /** Whose move it is at the end of this scene. */
  toMove: "w" | "b";
  /** Seconds the scene lasts and the squares of its last move: the reel look's camera flies from one to the other. */
  dur: number;
  focus: { from: string; to: string } | null;
  /** The reel camera's framing of this scene and of the one before it. */
  shot: ReelShot;
  prevShot: ReelShot | null;
  /** The next scene's framing: the close camera starts making room for its first move before the cut. */
  nextShot: ReelShot | null;
  /** Every scene's framing at once: the reel camera plans its whole path from it (reelRig.ts). */
  reel: ReelPlan;
  /** Moves played so far in this line, for the lesson's move list (last one is the current). */
  moveList: string[];
  /** The camera angle the scene is cutting on right now (null = the scene's own camera). prev null = no cut transition (the flight into the scene leads here). */
  cut: { preset: CameraPreset; prev: CameraPreset | "plain" | null; since: number; index: number } | null;
  /** Factor the picture is pushed in by (1 = not, 0.65 = punched in): punch-in and riser. */
  push: number;
  /** Dutch angle in degrees (positive = clockwise); the reel look rolls its picture, 3D views tilt the camera. */
  roll: number;
  /** Post effects on the finished picture: they run on the real clock, so they play during a hit-stop too. */
  impact: Impact;
  /** Letter bubbles at the end of the poll arrows. */
  pollMarks: { square: string; letter: string; colour: string; alpha: number }[];
  /** Squares the subtitle names, softly lit so viewers find them. */
  hints: { square: string; alpha: number }[];
  /** The pointer hand that drags the pieces (close reel look only). */
  hand: HandState | null;
  /** The scene's reaction emoji with the seconds since the impact (null before it or without one). */
  react: { emoji: string; age: number } | null;
  /** The laser of the "beam" effect: from the piece that moved to what it hits, with the seconds since the impact. */
  beam: { from: string; to: string; age: number } | null;
}

export interface Impact {
  /** Real seconds since the scene's impact (negative before it). */
  age: number;
  /** 0..1: how much the colours are inverted. */
  invert: number;
  /** 0..1: strength of the RGB split at the edges. */
  glitch: number;
  /** The stamped word with its age in seconds, and its colour. */
  stamp: { text: string; age: number; colour: string } | null;
  /** Motion blur of a whip: direction (unit) and strength 0..1. */
  blur: { dx: number; dy: number; amount: number } | null;
}

/** The close-up cut of the "portrait" effect: starts this long after the impact (the landing is seen first) and holds the piece this long. */
export const PORTRAIT_AT = 0.3;
export const PORTRAIT_T = 1.2;

/** Seconds a whip between two camera angles takes. */
export const WHIP_T = 0.2;
/** Seconds the stamped word stays on screen, and the invert flash lasts. */
export const STAMP_T = 0.4;
export const INVERT_T = 0.15;
const GLITCH_T = 0.4;

/** Scene seconds the picture actually plays: a hit-stop freezes the clock for HITSTOP of the scene's length. */
export const animDur = (c: Pick<CompiledScene, "dur" | "hit">): number => c.dur - (c.hit !== null ? HITSTOP : 0);

/** Animation clock from the real scene time: stands still during the hit-stop, runs on afterwards. */
export function warp(c: Pick<CompiledScene, "hit">, real: number): number {
  if (c.hit === null || real < c.hit) return real;
  return real < c.hit + HITSTOP ? c.hit : real - HITSTOP;
}

/** Board coordinates: file a..h along x (-3.5..3.5), rank 1..8 along z (3.5..-3.5). */
export function squareXZ(square: string): [number, number] {
  const f = square.charCodeAt(0) - 97;
  const r = Number(square[1]) - 1;
  return [f - 3.5, 3.5 - r];
}

export function xzSquare(x: number, z: number): string | null {
  const f = Math.floor(x + 4);
  const r = Math.floor(4 - z);
  if (f < 0 || f > 7 || r < 0 || r > 7) return null;
  return `${String.fromCharCode(97 + f)}${r + 1}`;
}

const ease = (k: number) => (k <= 0 ? 0 : k >= 1 ? 1 : k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const clamp01 = (k: number) => Math.max(0, Math.min(1, k));

function piecesOf(fen: string, next: () => number): PieceState[] {
  const out: PieceState[] = [];
  const chess = new Chess(fen);
  for (const row of chess.board()) for (const p of row) if (p) out.push({ id: next(), type: p.type, color: p.color, square: p.square });
  return out;
}

const PIECE_WORD: Record<PieceSymbol, string> = { p: t("Bauer"), n: t("Springer"), b: t("Läufer"), r: t("Turm"), q: t("Dame"), k: t("König") };

/**
 * The move for people who don't read notation: "Springer von g1 nach f3",
 * "Läufer schlägt Springer auf c6", "Kurze Rochade: König nach g1".
 * Naming the start square and the captured piece lets a beginner find both on the board.
 */
export function plainMove(m: Move): string {
  const mark = m.san.includes("#") ? t(", Matt") : m.san.includes("+") ? t(", Schach") : "";
  if (m.flags.includes("k")) return t("Kurze Rochade: König nach {to}{mark}", { to: m.to, mark });
  if (m.flags.includes("q")) return t("Lange Rochade: König nach {to}{mark}", { to: m.to, mark });
  const who = PIECE_WORD[m.piece];
  let s: string;
  if (m.flags.includes("e")) s = t("{who} schlägt Bauer en passant auf {to}", { who, to: m.to });
  else if (m.captured) s = t("{who} schlägt {1} auf {to}", { who, 1: PIECE_WORD[m.captured], to: m.to });
  else s = t("{who} von {from} nach {to}", { who, from: m.from, to: m.to });
  if (m.promotion) s += t(" und wird {0}", { 0: PIECE_WORD[m.promotion] });
  return s + mark;
}

/** "3. Lb5" or "3… a6": the move pill always says which move it is. */
function moveLabel(m: Move, fenBefore: string): string {
  const no = Number(fenBefore.split(" ")[5]) || 1;
  return `${no}${m.color === "w" ? "." : "…"} ${displaySan(m.san)}`;
}

const MOVE = 0.85;
/**
 * The reel look cuts on a 90 BPM beat: in the reference clip every hard cut lands on a multiple of
 * 20 frames (0.667 s), so every scene of the reel view lasts a whole number of beats.
 */
export const REEL_BEAT = 2 / 3;
const GAP = 0.3;
/** Seconds the first card's reveal is skipped by: longer than every card's text and button animations. */
/** Seconds the first card's reveal is skipped by: longer than every card's text and button animations. */
export const FIRST_CARD_AGE = 2.5;
const CARD_FADE = 0.45;

const WHOOSH_SEAMS = new Set(["whip", "slide", "zoom"]);

export function compile(project: StudioProject): Timeline {
  let nextId = 1;
  const next = () => nextId++;
  const positions = scenePositions(project);
  const speed = Math.max(0.3, project.video.speed || 1);
  const tempo = Math.max(0.3, project.video.tempo * speed);
  const scenes: CompiledScene[] = [];
  const sounds: Timeline["sounds"] = [];
  let board: PieceState[] = piecesOf(positions[0]?.before ?? project.startFen, next);
  let prevFen = positions[0]?.before ?? project.startFen;
  let tk = 0;
  // Beat sync: the own song's grid decides where cuts and landings fall (beatGrid.ts).
  const grid = gridOf(project.video);
  // At a slow tempo a move may also land on the half beat, so no move waits most of a second for its beat.
  const landSub: 1 | 2 = grid && grid.period > 0.6 ? 2 : 1;
  // Moves in the song's rhythm: each piece flies a set number of beats and lands exactly on a beat (see beatGrid.ts).
  const rhythm = grid?.moves ?? null;

  const chapterStarts = new Set(isLesson(project) && project.video.lessonChapters ? chaptersOf(project).map((c) => c.start) : []);
  project.scenes.forEach((s, index) => {
    const pos = positions[index];
    let jumpOut: PieceState[] = [];
    const jumpIn = new Set<number>();
    if (pos.before !== prevFen) {
      // Keep the pieces that stand on the same square in both positions; the rest cross-fade.
      const target = new Chess(pos.before);
      const kept: PieceState[] = [];
      const used = new Set<number>();
      for (const row of target.board()) {
        for (const p of row) {
          if (!p) continue;
          const same = board.find((b) => !used.has(b.id) && b.square === p.square && b.type === p.type && b.color === p.color);
          if (same) {
            used.add(same.id);
            kept.push(same);
          } else {
            const fresh = { id: next(), type: p.type, color: p.color, square: p.square };
            jumpIn.add(fresh.id);
            kept.push(fresh);
          }
        }
      }
      jumpOut = board.filter((b) => !used.has(b.id));
      board = kept;
    }
    const before = board.map((p) => ({ ...p }));
    const sceneTempo = Math.max(0.3, s.tempo || 1);
    const moveDur = MOVE / tempo / sceneTempo;
    const slowmo = s.effects.includes("slowmo");
    const reel = project.style.view === "reel";
    // The reel look's showcase: a great move (or one in slow motion) is played as a slow, spinning throw with a hard landing.
    const hero = reel && isHero(s);
    // Reel: the move starts right after the cut, no waiting for the camera.
    // A showcase move waits a moment, so the camera is already in on the piece when it takes off.
    const lead = reel ? (hero ? HERO_LEAD : jumpOut.length || jumpIn.size ? 0.25 : 0.08) : index === 0 && project.video.introFly ? 0.6 : jumpOut.length || jumpIn.size ? 0.7 : 0.35;
    const steps: Step[] = [];
    // A lesson chapter opens with its big title over the page: the board waits until the title has gone, so the first move is seen with its explanation.
    let at = chapterStarts.has(index) ? Math.max(lead, CHAPTER_TITLE) : lead;
    // In the song's rhythm a reel scene's first piece takes off right on the cut (which is on a beat) and lands on the next one.
    if (grid?.moves && reel && index > 0 && !jumpOut.length && !jumpIn.size && at === lead) at = 0;
    // A voice-over scene can ask the board to wait: the speaker starts the sentence, then the move comes.
    at += s.pause ?? 0;
    const chess = new Chess(pos.before);
    pos.parsed.moves.forEach((m, mi) => {
      const fenBefore = chess.fen();
      // A recorded voice-over says when each move comes: the piece takes off then (never before the one before it has landed).
      const timed = s.moveTimes?.[mi];
      if (timed !== undefined && !(grid && rhythm)) at = Math.max(mi === 0 ? 0 : (steps[steps.length - 1]?.t1 ?? 0) + 0.04, timed);
      chess.move(m.san);
      const movers: Mover[] = [];
      const piece = board.find((p) => p.square === m.from)!;
      movers.push({ id: piece.id, from: m.from, to: m.to });
      let captured: number | undefined;
      if (m.flags.includes("e")) {
        const sq = `${m.to[0]}${m.from[1]}`;
        captured = board.find((p) => p.square === sq)?.id;
      } else if (m.captured) {
        captured = board.find((p) => p.square === m.to)?.id;
      }
      if (m.flags.includes("k") || m.flags.includes("q")) {
        const rank = m.from[1];
        const [rf, rt] = m.flags.includes("k") ? [`h${rank}`, `f${rank}`] : [`a${rank}`, `d${rank}`];
        const rook = board.find((p) => p.square === rf);
        if (rook) movers.push({ id: rook.id, from: rf, to: rt });
      }
      let promo: Step["promo"];
      if (m.promotion) promo = { pawn: piece.id, piece: { id: next(), type: m.promotion, color: m.color, square: m.to } };
      let check: string | undefined;
      if (chess.inCheck()) {
        const kingColor = chess.turn();
        for (const row of chess.board()) for (const p of row) if (p && p.type === "k" && p.color === kingColor) check = p.square;
      }
      // Knights jump in a higher arc and need a moment longer.
      // Slow motion stretches only the scene's last move, the one that matters.
      // The reel look turns its heavy pieces slowly in the air (they flip and swell), and the key move slower still.
      const heavy = reel && "nbrq".includes(m.piece) ? 1.4 : 1;
      // How slow the slow motion is depends on its power (0 = none, 1 = full).
      const slow = 1 + ((reel ? 1.8 : 2.6) - 1) * powerOf(s, "slowmo");
      const dur = moveDur * (m.piece === "n" ? 1.12 : 1) * (hero && mi === pos.parsed.moves.length - 1 ? HERO_SLOW : slowmo && mi === pos.parsed.moves.length - 1 ? slow : heavy);
      // On the song's beat: the piece takes off a moment later so it lands (and knocks) exactly on the next beat.
      // The scene's last move (the one its effects hit on) always lands on a whole beat.
      const lastMove = mi === pos.parsed.moves.length - 1;
      let flight = dur;
      let cutIn: number | undefined;
      let cutOut: number | undefined;
      if (grid && rhythm) {
        // The flight is counted in beats, so the move speeds up with a faster song. A slow-motion or showcase move flies
        // twice as long and still lands on its beat (on the drop, when the edit is fitted to the song).
        // One move per beat: a piece never flies longer than a beat (so the next one can take off as it lands), nothing waits for a harder beat.
        const beats = rhythm.perBeat ? Math.min(1, rhythm.flight || autoFlight(grid.period, moveDur)) : (rhythm.flight || autoFlight(grid.period, moveDur)) * (lastMove && (hero || slowmo) ? 2 : 1);
        flight = Math.min(4, beats) * grid.period;
        const land = (rhythm.perBeat ? nextOn(grid, tk + at + flight - 0.02, 1) : nextStrong(grid, tk + at + flight - 0.02, rhythm.every, grid.period * 1.01)) - tk;
        at = land - flight;
        // The camera cuts in on the half beat at (or just before) take-off and back out on the first half beat after the landing has settled.
        const half = grid.period / 2;
        const onHalf = (x: number, up: boolean) => {
          const k = (tk + x - grid.offset) / half;
          return grid.offset - tk + (up ? Math.ceil(k - 1e-6) : Math.floor(k + 1e-6)) * half;
        };
        cutIn = Math.max(0, onHalf(at, false));
        cutOut = onHalf(land + 0.2, true);
      } else if (grid) at = nextOn(grid, tk + at + dur - 0.04, 1, lastMove ? 1 : landSub) - tk - dur;
      steps.push({ t0: at, t1: at + flight, label: moveLabel(m, fenBefore), movers, captured, promo, from: m.from, to: m.to, check, capture: Boolean(m.captured), plain: plainMove(m), color: m.color, cutIn, cutOut });
      // Board after the move.
      board = board.filter((p) => p.id !== captured);
      for (const mv of movers) {
        const p = board.find((b) => b.id === mv.id);
        if (p) p.square = mv.to;
      }
      if (promo) board = board.filter((p) => p.id !== promo.pawn).concat(promo.piece);
      // In the song's rhythm the next piece may take off the moment this one lands; its landing beat sets the pause.
      at += rhythm && grid ? flight : dur + (s.gap ?? GAP / tempo);
    });
    let annotate = steps.length ? steps[steps.length - 1].t1 + 0.15 : lead;
    const lastStep = steps[steps.length - 1];
    let fxAt = lastStep ? lastStep.t1 : lead;
    // Effects need their moment on screen; the speaker's text needs time to be said.
    // The reel look cuts on the beat: nothing stays on screen longer than it needs.
    const baseFx = s.effects.includes("mate") ? (reel ? 1.6 : 2.2) : hero && steps.length ? HERO_AFTER : s.effects.includes("confetti") ? 1.4 : s.effects.length ? (reel ? 0.25 : 0.8) : 0;
    // The viral kit's moments need their own time: the close-up holds the piece, the laser has to be drawn, the emoji has to land.
    const fxTime = Math.max(baseFx, s.effects.includes("portrait") ? PORTRAIT_AT + PORTRAIT_T : 0, s.effects.includes("beam") ? 0.9 : 0, s.react.trim() ? 0.9 : 0);
    const spoken = s.speech.trim() ? s.speech.trim().split(/\s+/).length / 2.6 + 0.6 : 0;
    // Hit-stop: the picture stands still for a moment at the impact, so the scene is that much longer.
    let hit = s.effects.includes("hitstop") ? fxAt : null;
    const freeze = hit !== null ? HITSTOP : 0;
    // Every camera angle of a cutting scene needs a moment on screen, after the hit-stop when there is one.
    const cutsNeed = s.cameras.length ? (hit ?? 0) + freeze + s.cameras.length * 0.25 : 0;
    const visualFull = Math.max(
      annotate + (s.arrows.length || s.marks.length ? (reel ? 0.4 : 1.4) : reel ? 0.12 : 0.9) + (s.card === "question" || s.card === "poll" ? s.countdown : 0) + freeze,
      fxAt + fxTime + freeze,
      cutsNeed,
    );
    const visual = grid?.moves?.perBeat && lastStep ? Math.max(lastStep.t1, fxAt + fxTime + freeze, cutsNeed) : visualFull;
    // One move per beat: the scene is as long as its moves need, the cut falls on the last landing (the next scene's first piece takes off right then).
    const fastScene = Boolean(grid?.moves?.perBeat && lastStep);
    const minimum = fastScene ? visual : Math.max(visual, spoken);
    // A scene whose length the user set below its natural minimum is squeezed: moves, pauses and effect
    // times shrink by one factor (the hit-stop freeze keeps its length), so the chosen length really holds.
    // Speech is not in the picture, so it never forces a longer scene here.
    const asked = s.duration / speed;
    let squeezed = false;
    // Moves in the song's rhythm keep their beats: squeezing them would pull every landing off the grid.
    if (s.squeeze && !(grid && rhythm && steps.length) && asked < visual - 1e-6 && visual - freeze > 0.05) {
      const k = Math.max(0.2, Math.max(0.05, asked - freeze) / (visual - freeze));
      for (const st of steps) {
        st.t0 *= k;
        st.t1 *= k;
      }
      annotate *= k;
      fxAt *= k;
      if (hit !== null) hit = fxAt;
      squeezed = true;
    }
    // A squeezed scene (asked below its floor incl. speech) ignores the speech, but never drops below the
    // natural visual length unless it was squeezed visually above.
    const wanted = fastScene ? visual : squeezed ? asked : Math.max(asked, s.squeeze ? visual : minimum);
    // Reel: round up to whole beats so every cut lands on the beat.
    const beats = (x: number) => Math.max(1, Math.ceil(x / REEL_BEAT - 1e-6)) * REEL_BEAT;
    // Own song: the scene ends on the next beat of the chosen density; the video's last scene ends on the first beat of a bar
    // when that is at most two beats further, so the edit stops on "the one".
    const lastScene = index === project.scenes.length - 1;
    const onSong = (x: number): number => {
      const g = grid!;
      const at = Math.max(0.25, x) - 0.04;
      // The length the creator set stays predictable: the scene ends on the next beat of the chosen density.
      const end = nextOn(g, tk + at, g.every) - tk;
      if (!lastScene) return end;
      const bar = nextOn(g, tk + at, 4) - tk;
      return bar - end <= 2 * g.period + 1e-6 ? bar : end;
    };
    const fit = (x: number) => (grid ? onSong(x) : reel ? beats(x) : x);
    // The scene's own piece of the voice is never cut off: the scene lasts at least until it has been said (plus a breath).
    const voiceNeed = s.voiceCut ? s.voiceCut.at + (s.voiceCut.to - s.voiceCut.from) + 0.12 : 0;
    const dur = fit(Math.max(wanted, voiceNeed));
    const minDur = fit(visual);
    const floorDur = fit(Math.max(minimum, voiceNeed));
    const focus = lastStep?.to ?? s.arrows[0]?.to ?? s.marks[0]?.square ?? null;
    let mate: CompiledScene["mate"] = null;
    if (s.effects.includes("mate")) {
      // The king of the side to move after the scene falls; without a real mate, still the king in check or to move.
      let king = "";
      for (const row of chess.board()) for (const p of row) if (p && p.type === "k" && p.color === chess.turn()) king = p.square;
      if (king) mate = { king, by: lastStep?.to ?? s.arrows[0]?.from ?? king };
    }
    let threats: string[] = [];
    if (s.effects.includes("threat")) {
      threats = [...s.arrows.filter((a) => a.tone === "bad").map((a) => a.to), ...s.marks.filter((m) => m.tone === "bad").map((m) => m.square)];
      if (!threats.length && lastStep) {
        // Without red arrows: every enemy piece the moved piece now attacks.
        const mover = chess.get(lastStep.to as Square);
        if (mover) {
          for (const row of chess.board()) for (const p of row) if (p && p.color !== mover.color && chess.attackers(p.square, mover.color).includes(lastStep.to as Square)) threats.push(p.square);
        }
      }
      threats = [...new Set(threats)].slice(0, 6);
    }
    // Every move lands with a wooden tock (heavier for captures, a bell on top for check).
    for (const st of steps) sounds.push({ t: tk + st.t1, kind: st.check ? "check" : st.capture ? "capture" : "move" });
    if (mate) sounds.push({ t: tk + fxAt + 0.85, kind: "boom" });
    // An off-board card (or the versus card) makes its own sounds on the picture's clock.
    for (const cs of cardSounds(s.card, s.options, s.title)) sounds.push({ t: tk + cs.t, kind: cs.kind });
    if (s.effects.includes("zoom") || s.effects.includes("flash")) sounds.push({ t: tk + Math.max(0, fxAt - 0.15), kind: "whoosh" });
    if (s.effects.includes("confetti")) sounds.push({ t: tk + fxAt, kind: "sparkle" });
    if (s.effects.includes("portrait")) sounds.push({ t: tk + fxAt + PORTRAIT_AT, kind: "whoosh" });
    if (s.effects.includes("beam") || s.effects.includes("flare")) sounds.push({ t: tk + fxAt, kind: "whoosh" });
    // Each poll answer that is a legal move here gets its own coloured arrow.
    const poll: CompiledScene["poll"] = [];
    if (s.card === "poll") {
      s.options.forEach((o, k) => {
        const m = o.match(/^\s*([A-Za-z])\s*[).:]\s*(.+)$/);
        const parsed = parseMoves(pos.after, m ? m[2] : o);
        const mv = parsed.moves[0];
        if (mv) poll.push({ from: mv.from, to: mv.to, colour: POLL_COLOURS[k % POLL_COLOURS.length], letter: m ? m[1].toUpperCase() : String.fromCharCode(65 + k) });
      });
    }
    const cutFrom = hit ?? 0;
    let cutIv = s.cameras.length ? Math.max(0.2, (dur - freeze - cutFrom) / s.cameras.length) : 1;
    // Own song: every angle holds whole beats (or half a beat when the scene is too short), so the cuts go with the song.
    if (grid && s.cameras.length) cutIv = cutIv >= grid.period ? Math.floor(cutIv / grid.period + 1e-6) * grid.period : cutIv >= grid.period / 2 ? grid.period / 2 : cutIv;
    if (s.effects.includes("punch") || s.effects.includes("whip")) sounds.push({ t: tk, kind: "whoosh" });
    // A moving seam (whip, push, zoom through) carries its own swoosh, a few frames before the cut so it peaks on it.
    else if (scenes.length && s.transition && WHOOSH_SEAMS.has(s.transition)) sounds.push({ t: Math.max(0, tk - 0.06), kind: "whoosh" });
    if (hit !== null || s.effects.includes("invert")) sounds.push({ t: tk + fxAt, kind: "boom" });
    // A short outro right after the mating scene (no new position, no moves) is laid over the shattered board:
    // the mate carries on from where the scene before ended, so the broken side stays gone under the outro.
    const last = scenes[scenes.length - 1];
    const carry = reel && s.card === "outro" && !steps.length && !jumpOut.length && !jumpIn.size && !mate && last?.mate && !s.effects.includes("mate");
    // Own song with "follow the loudness": every effect of the scene hits as hard as the song is loud at the impact.
    const k = grid?.follow && s.effects.length ? energyFactor(grid, tk + fxAt) : 1;
    const loud: Scene = k === 1 ? s : { ...s, power: Object.fromEntries(s.effects.map((e) => [e, Math.round(Math.min(1, powerOf(s, e) * k) * 100) / 100])) as Scene["power"] };
    const shown: Scene = carry ? { ...loud, effects: [...loud.effects, "mate"], power: { ...loud.power, mate: 0 } } : loud;
    scenes.push({
      turn: chess.turn(),
      scene: shown,
      start: tk,
      dur,
      minDur,
      floorDur,
      before,
      jumpOut,
      jumpIn,
      steps,
      annotate,
      focus,
      fxAt: carry ? -(animDur(last) - last.fxAt) : fxAt,
      fxSquare: focus,
      mate: carry ? last.mate : mate,
      mateCarried: carry || undefined,
      threats,
      poll,
      hit,
      cutFrom,
      cutIv,
      error: pos.parsed.error,
    });
    tk += dur;
    prevFen = pos.after;
  });
  // The creator's own cues join the sounds the studio made; sound files are played from their own list.
  const cues = splitCues(project.sfx);
  for (const c of cues.synth) if (c.t <= tk) sounds.push(c);
  sounds.sort((a, b) => a.t - b.t);
  const clipsEnd = (project.clips ?? []).reduce((m, c) => Math.max(m, clipEnd(c)), 0);
  return { scenes, total: Math.max(tk, clipsEnd), scenesEnd: tk, sounds, fileSfx: cues.files.filter((f) => f.t <= tk), flip: project.video.perspective === "black", grid: grid ?? undefined };
}

function shotOf(c: CompiledScene, index: number): ReelShot {
  const last = c.steps[c.steps.length - 1];
  const arrow = c.scene.arrows[0];
  return {
    index,
    card: c.scene.card,
    zoom: c.scene.zoom,
    effects: c.scene.effects,
    move: last ? { from: last.from, to: last.to } : null,
    moves: c.steps.map((st) => ({ t0: st.t0, t1: st.t1, squares: [...new Set([st.from, st.to, ...st.movers.flatMap((mv) => [mv.from, mv.to])])], cutIn: st.cutIn, cutOut: st.cutOut })),
    arrow: arrow ? { from: arrow.from, to: arrow.to } : null,
    mark: c.scene.marks[0]?.square ?? null,
    fxSquare: c.fxSquare,
    hero: last && isHero(c.scene) ? { t0: last.t0, t1: last.t1, from: last.from, to: last.to } : null,
    entryPreset: c.scene.cameras.length && c.cutFrom === 0 ? c.scene.cameras[0] : null,
    lastPreset: c.scene.cameras.length ? c.scene.cameras[c.scene.cameras.length - 1] : null,
    fastEntry: fastEntry(c.scene),
  };
}

/** What the reel camera plans its path from: the compiled scenes, their framings and where each starts on the camera clock (animation seconds, hit-stops left out). */
export interface ReelPlan {
  scenes: CompiledScene[];
  shots: ReelShot[];
  offsets: number[];
}
const plans = new WeakMap<Timeline, ReelPlan>();
export function reelPlan(timeline: Timeline): ReelPlan {
  let plan = plans.get(timeline);
  if (!plan) {
    let off = 0;
    const offsets = timeline.scenes.map((c) => {
      const at = off;
      off += animDur(c);
      return at;
    });
    plan = { scenes: timeline.scenes, shots: timeline.scenes.map((c, i) => shotOf(c, i)), offsets };
    plans.set(timeline, plan);
  }
  return plan;
}

/** A scene that cuts between angles or asks for a whip is entered by a quick whip, not a slow flight. */
export const fastEntry = (s: Scene): boolean => s.cameras.length > 0 || s.effects.includes("whip");

/** Which camera angle a scene is cutting on at this animation time, and where it came from. */
export function cutAt(c: CompiledScene, local: number): Frame["cut"] {
  const list = c.scene.cameras;
  if (!list.length || local < c.cutFrom) return null;
  const index = Math.min(list.length - 1, Math.floor((local - c.cutFrom) / c.cutIv + 1e-9));
  const since = c.cutFrom + index * c.cutIv;
  return { preset: list[index], prev: index > 0 ? list[index - 1] : c.cutFrom > 0 ? "plain" : null, since, index };
}

/**
 * How far the picture is pushed in: the punch-in (1 → 0.65 in half a second at the start of the scene) and the riser
 * (a slow, accelerating push towards the impact). 1 = not pushed, smaller = closer.
 */
export function pushAt(c: CompiledScene, local: number): number {
  const s = c.scene;
  let f = 1;
  if (s.effects.includes("punch")) f *= 1 - 0.35 * powerOf(s, "punch") * ease(local / 0.5);
  if (s.effects.includes("riser")) {
    const end = Math.max(0.4, c.steps.length || c.hit !== null ? c.fxAt : animDur(c));
    const p = clamp01(local / end);
    f *= 1 - 0.3 * powerOf(s, "riser") * p * p;
  }
  return f;
}

/** The Dutch angle in degrees: tilts in quickly at the start of the scene and holds; every other scene tilts the other way. */
export function rollAt(c: CompiledScene, index: number, local: number): number {
  if (!c.scene.effects.includes("dutch")) return 0;
  return (index % 2 ? -1 : 1) * 12 * powerOf(c.scene, "dutch") * ease(local / 0.3);
}

export function sceneAt(timeline: Timeline, tk: number): number {
  const list = timeline.scenes;
  for (let i = list.length - 1; i >= 0; i--) if (tk >= list[i].start) return i;
  return 0;
}

/** The camera of one angle (preset) of the scene at this animation time. */
function presetState(c: CompiledScene, camera: CameraPreset, local: number, flip: boolean): CameraState {
  const s = c.scene;
  const preset = CAMERAS[camera];
  // Presets are relative to the video's side: "Normal" from Black's side looks from rank 8.
  const base = flip ? { ...preset, yaw: preset.yaw + 180 } : preset;
  let tx = base.tx;
  let tz = base.tz;
  let zoom = base.zoom * s.zoom;
  if (s.focus && c.focus) {
    const [fx, fz] = squareXZ(c.focus);
    tx += fx * 0.4;
    tz += fz * 0.4;
    zoom *= 0.94;
  }
  return { yaw: holdSide(base.yaw + s.orbit * local, flip, camera === "black"), pitch: base.pitch, zoom, tx, tz };
}

/** The scene's camera: its own angle, or the angles of `cameras` cutting through on the beat with a quick whip between them. */
function sceneCamera(c: CompiledScene, local: number, flip: boolean): CameraState {
  const cut = cutAt(c, local);
  if (!cut) return presetState(c, c.scene.camera, local, flip);
  const to = presetState(c, cut.preset, local, flip);
  if (cut.prev === null) return to;
  const from = presetState(c, cut.prev === "plain" ? c.scene.camera : cut.prev, cut.since, flip);
  return lerpCamera(unwrapYaw(from, to.yaw), to, ease((local - cut.since) / WHIP_T));
}

/** Never spin the long way round between two angles. */
function unwrapYaw(from: CameraState, targetYaw: number): CameraState {
  let yaw = from.yaw;
  while (targetYaw - yaw > 180) yaw += 360;
  while (targetYaw - yaw < -180) yaw -= 360;
  return { ...from, yaw };
}

/** Largest turn away from the video's own side. Beyond this viewers lose track of who plays up the board. */
export const MAX_SIDE_TURN = 40;

/** Keeps the camera on the video's side unless the scene explicitly asks for the opposite view. */
export function holdSide(yaw: number, flip: boolean, opposite: boolean): number {
  const home = flip !== opposite ? 180 : 0;
  let d = yaw - home;
  while (d > 180) d -= 360;
  while (d < -180) d += 360;
  return home + Math.max(-MAX_SIDE_TURN, Math.min(MAX_SIDE_TURN, d));
}

function lerpCamera(a: CameraState, b: CameraState, k: number): CameraState {
  return {
    yaw: a.yaw + (b.yaw - a.yaw) * k,
    pitch: a.pitch + (b.pitch - a.pitch) * k,
    zoom: a.zoom + (b.zoom - a.zoom) * k,
    tx: a.tx + (b.tx - a.tx) * k,
    tz: a.tz + (b.tz - a.tz) * k,
    roll: (a.roll ?? 0) + ((b.roll ?? 0) - (a.roll ?? 0)) * k,
  };
}

/** Zoom and shake effects on top of the scene's camera. */
function effectCamera(c: CompiledScene, index: number, local: number, cam: CameraState): CameraState {
  const fx = c.scene.effects;
  const age = local - c.fxAt;
  let out = cam;
  if (fx.includes("zoom") && c.fxSquare && age > -0.15) {
    const k = ease(clamp01((age + 0.15) / 0.4));
    const [x, z] = squareXZ(c.fxSquare);
    const power = powerOf(c.scene, "zoom");
    out = { ...out, zoom: out.zoom * (1 - 0.3 * k * power), tx: out.tx + (x * 0.6 * power - out.tx) * k * power, tz: out.tz + (z * 0.6 * power - out.tz) * k * power };
  }
  if (c.mate && age > 0) {
    // The camera moves in on the falling king.
    const k = ease(clamp01(age / 0.9));
    const [x, z] = squareXZ(c.mate.king);
    out = { ...out, zoom: out.zoom * (1 - 0.28 * k), tx: out.tx + (x * 0.7 - out.tx) * k, tz: out.tz + (z * 0.7 - out.tz) * k };
  }
  const shakes = fx.includes("shake") || fx.includes("mate");
  const shakePower = powerOf(c.scene, fx.includes("shake") ? "shake" : "mate");
  if (shakes) {
    // A short decaying tremor on every landing of the scene, strongest on the last.
    let amp = 0;
    let phase = 0;
    for (const st of c.steps) {
      const a = local - st.t1;
      if (a < 0 || a > 0.7) continue;
      amp = Math.max(amp, (st === c.steps[c.steps.length - 1] ? 1 : 0.5) * (1 - a / 0.7) ** 2);
      phase = a;
    }
    if (!c.steps.length && age >= 0 && age < 0.7) {
      amp = (1 - age / 0.7) ** 2;
      phase = age;
    }
    amp *= shakePower;
    if (amp > 0) out = { ...out, yaw: out.yaw + Math.sin(phase * 70) * 1.6 * amp, pitch: out.pitch + Math.sin(phase * 53 + 1) * 1.1 * amp, tx: out.tx + Math.sin(phase * 61 + 2) * 0.08 * amp };
  }
  const push = pushAt(c, local);
  const roll = rollAt(c, index, local);
  if (push !== 1 || roll) out = { ...out, zoom: out.zoom * push, roll: (out.roll ?? 0) + roll };
  return out;
}

export function cameraAt(timeline: Timeline, index: number, local: number, introFly: boolean): CameraState {
  const c = timeline.scenes[index];
  const target = effectCamera(c, index, local, sceneCamera(c, local, timeline.flip));
  if (index === 0) {
    if (!introFly) return target;
    // Opening shot: the camera sweeps in from high above and to the side.
    const from: CameraState = { yaw: target.yaw - 30, pitch: 80, zoom: target.zoom * 1.9, tx: target.tx, tz: target.tz };
    return lerpCamera(from, target, ease(local / 1.4));
  }
  // A scene with cuts or a whip is entered by a quick whip, any other by a slow flight.
  const span = fastEntry(c.scene) ? WHIP_T : 1.15;
  if (local >= span) return target;
  const prev = timeline.scenes[index - 1];
  const from = cameraAt(timeline, index - 1, animDur(prev), introFly);
  return lerpCamera(unwrapYaw(from, target.yaw), target, ease(local / span));
}

/** The hand of the close reel look, with the moves just before and after this scene so it flies across the cut without a jump. */
function handAround(timeline: Timeline, index: number, local: number) {
  const c = timeline.scenes[index];
  const prev = timeline.scenes[index - 1];
  const next = timeline.scenes[index + 1];
  const shift = (st: Step | undefined, by: number) => (st ? { t0: st.t0 + by, t1: st.t1 + by, from: st.from, to: st.to } : null);
  // The next scene's first move only counts when it goes on from this position (no jump, no card).
  const goesOn = next && next.scene.card === "none" && !next.jumpIn.size && !next.jumpOut.length;
  return handAt(c.steps, local, { before: prev ? shift(prev.steps[prev.steps.length - 1], -animDur(prev)) : null, after: goesOn ? shift(next.steps[0], animDur(c)) : null });
}

const arrowKey = (a: { from: string; to: string; tone: Tone }) => `${a.from}${a.to}${a.tone}`;
const markKey = (m: StudioMark) => `${m.square}${m.tone}`;

export function frameAt(timeline: Timeline, project: StudioProject, tk: number): Frame | null {
  if (!timeline.scenes.length) return null;
  const time = Math.max(0, Math.min(tk, Math.max(0, timeline.scenesEnd - 1e-4)));
  const index = sceneAt(timeline, time);
  const c = timeline.scenes[index];
  const prev = timeline.scenes[index - 1];
  const nextScene = timeline.scenes[index + 1];
  // The animation clock stands still during a hit-stop; `real` keeps running for the post effects of the impact.
  const real = time - c.start;
  const local = warp(c, real);
  const clock = c.start + local;
  const s = c.scene;
  const stillDur = animDur(c);

  // ---- pieces
  const pieces: FramePiece[] = [];
  const place = (p: PieceState, sq: string, extra: Partial<FramePiece> = {}) => {
    const [x, z] = squareXZ(sq);
    pieces.push({ id: p.id, type: p.type, color: p.color, x, y: 0, z, scale: 1, alpha: 1, ...extra });
  };
  const fade = clamp01(local / (project.style.view === "reel" ? 0.15 : 0.55));
  for (const p of c.jumpOut) if (fade < 1) place(p, p.square, { alpha: 1 - fade, scale: 1 - 0.25 * fade });
  const squares = new Map<number, string>(c.before.map((p) => [p.id, p.square]));
  const gone = new Set<number>();
  for (const st of c.steps) if (local >= st.t1 && st.promo) gone.add(st.promo.pawn);
  // The 3D boards get physical moves: a piece leans into its flight and squashes on landing, a captured piece is knocked off.
  const lively = project.style.view === "3d" || project.style.view === "billboard";
  for (const p of c.before) {
    let extra: Partial<FramePiece> = {};
    if (c.jumpIn.has(p.id)) extra = { alpha: fade, scale: 0.75 + 0.25 * fade };
    let sq = squares.get(p.id)!;
    let flying: Partial<FramePiece> | null = null;
    for (const st of c.steps) {
      if (st.captured === p.id && local >= st.t0) {
        const hit = st.t0 + (st.t1 - st.t0) * 0.7;
        const by = st.movers[0];
        if (lively && by) {
          // Knocked away from the attacker: a short hop off its square, tumbling and fading.
          const k = clamp01((local - hit) / 0.55);
          const [ax, az] = squareXZ(by.from);
          const [tx, tz] = squareXZ(sq);
          const d = Math.hypot(tx - ax, tz - az) || 1;
          const ux = (tx - ax) / d;
          const uz = (tz - az) / d;
          extra = k > 0 ? { x: tx + ux * 1.5 * k, z: tz + uz * 1.5 * k, y: 1.5 * k - 1.1 * k * k, alpha: 1 - k * k, tilt: 2.4 * k, tiltYaw: Math.atan2(ux, uz) } : {};
          if (k >= 1) gone.add(p.id);
        } else {
          // The captured piece waits until the attacker arrives, then sinks away.
          const k = clamp01((local - hit) / 0.3);
          extra = { alpha: 1 - k, scale: 1 - 0.5 * k };
          if (k >= 1) gone.add(p.id);
        }
      }
      for (const mv of st.movers) {
        if (mv.id !== p.id || local < st.t0) continue;
        if (local >= st.t1) {
          sq = mv.to;
          // Landing: a quick squash and recovery.
          const s2 = (local - st.t1) / 0.24;
          if (lively && s2 < 1) extra = { ...extra, stretch: 1 - 0.13 * Math.sin(Math.PI * s2) * (1 - s2 * 0.5) };
          continue;
        }
        const k = ease((local - st.t0) / (st.t1 - st.t0));
        const [ax, az] = squareXZ(mv.from);
        const [bx, bz] = squareXZ(mv.to);
        const dist = Math.hypot(bx - ax, bz - az);
        const knight = p.type === "n";
        const lift = (knight ? 1.0 : 0.22 + Math.min(0.35, dist * 0.06)) * Math.sin(Math.PI * k);
        flying = { x: ax + (bx - ax) * k, z: az + (bz - az) * k, y: lift, flight: { k, fromX: ax, fromZ: az } };
        // Leaning into the move and stretched a little at the top of the arc.
        if (lively) flying = { ...flying, tilt: (knight ? 0.12 : 0.2) * Math.sin(Math.PI * k), tiltYaw: Math.atan2(bx - ax, bz - az), stretch: 1 + 0.07 * Math.sin(Math.PI * k) };
      }
      if (st.promo?.pawn === p.id && local >= st.t1) gone.add(p.id);
    }
    if (gone.has(p.id)) continue;
    if (flying) {
      const [x0, z0] = squareXZ(sq);
      pieces.push({ id: p.id, type: p.type, color: p.color, x: x0, y: 0, z: z0, scale: 1, alpha: 1, ...extra, ...flying });
    } else if (extra.x !== undefined) {
      pieces.push({ id: p.id, type: p.type, color: p.color, x: 0, y: 0, z: 0, scale: 1, alpha: 1, ...extra });
    } else place(p, sq, extra);
  }
  for (const st of c.steps) {
    if (st.promo && local >= st.t1) {
      const k = clamp01((local - st.t1) / 0.35);
      place(st.promo.piece, st.to, { scale: 0.4 + 0.6 * ease(k), alpha: k });
    }
  }

  // ---- the mated king topples, away from the piece that gives mate
  if (c.mate && local > c.fxAt + 0.35) {
    const k = clamp01((local - c.fxAt - 0.35) / 0.75);
    // Falls fast, bounces once on the board.
    const fall = k < 0.75 ? ease(k / 0.75) : 1 - Math.sin(((k - 0.75) / 0.25) * Math.PI) * 0.08;
    const king = pieces.find((p) => p.type === "k" && xzSquare(p.x, p.z) === c.mate!.king);
    if (king) {
      const [kx, kz] = squareXZ(c.mate.king);
      const [ax, az] = squareXZ(c.mate.by);
      const dx = kx - ax || 0.001;
      const dz = kz - az;
      king.tilt = 1.42 * fall;
      // Lifted a little so the tipped base does not sink into the board.
      king.y += 0.17 * Math.sin(king.tilt);
      king.tiltYaw = Math.atan2(dx, dz);
    }
  }

  // ---- last move and landing ring
  const done = c.steps.filter((st) => local >= st.t1);
  const moving = c.steps.find((st) => local >= st.t0 && local < st.t1);
  let lastMove: Frame["lastMove"] = null;
  const lastDone = done[done.length - 1];
  if (lastDone) lastMove = { from: lastDone.from, to: lastDone.to, alpha: clamp01((local - lastDone.t1) / 0.25) };
  else if (!moving && prev?.steps.length && !c.jumpIn.size && !c.jumpOut.length) {
    const p = prev.steps[prev.steps.length - 1];
    lastMove = { from: p.from, to: p.to, alpha: 1 };
  }
  const landing = lastDone && local - lastDone.t1 < 0.7 ? { square: lastDone.to, k: (local - lastDone.t1) / 0.7 } : null;

  const markings = project.video.markings;
  // ---- arrows and marks (kept on screen when the next scene shows the same one)
  const prevArrows = new Set((prev?.scene.arrows ?? []).map(arrowKey));
  const nextArrows = new Set((nextScene?.scene.arrows ?? []).map(arrowKey));
  const tail = stillDur - local;
  // An arrow never shows before its piece stands on the start square (or the move it shows has been played):
  // an arrow of the next move drawn while the piece is still elsewhere points at nothing.
  const standing = new Set(pieces.filter((p) => !p.flight && p.alpha > 0.9 && !p.tilt).map((p) => xzSquare(p.x, p.z)));
  const played = [...c.steps.filter((st) => local >= st.t1), ...(prev?.steps.length ? [prev.steps[prev.steps.length - 1]] : [])];
  const ready = (a: { from: string; to: string }) => standing.has(a.from) || played.some((st) => st.from === a.from && st.to === a.to);
  // The arrows of a scene belong together (threat and its second attacker): while one of them points from an empty square, none shows.
  const sceneReady = s.arrows.every(ready);
  const arrows: FrameArrow[] = s.arrows.map((a, i) => {
    const carried = prevArrows.has(arrowKey(a));
    const start = c.annotate + i * 0.14;
    const progress = carried ? 1 : ease(clamp01((local - start) / 0.45));
    const outA = nextArrows.has(arrowKey(a)) ? 1 : clamp01(tail / 0.3);
    return { ...a, progress, alpha: (carried ? 1 : clamp01((local - start) / 0.2)) * outA * (sceneReady ? 1 : 0) };
  });
  // The piece in flight draws a faint path, so it is clear which piece goes where.
  if (moving) {
    const k = clamp01((local - moving.t0) / (moving.t1 - moving.t0));
    arrows.push({ from: moving.from, to: moving.to, tone: "accent", progress: ease(Math.min(1, k * 1.6)), alpha: 0.55, path: true });
  } else if (lastDone && local - lastDone.t1 < 0.4) {
    arrows.push({ from: lastDone.from, to: lastDone.to, tone: "accent", progress: 1, alpha: 0.55 * (1 - (local - lastDone.t1) / 0.4), path: true });
  }
  // Poll answers appear together with their buttons.
  const pollMarks: Frame["pollMarks"] = [];
  c.poll.forEach((p, k) => {
    const start = 0.35 + k * 0.12;
    const alpha = clamp01((local - start) / 0.3) * clamp01(tail / 0.3);
    arrows.push({ from: p.from, to: p.to, tone: "accent", colour: p.colour, progress: ease(clamp01((local - start) / 0.45)), alpha });
    pollMarks.push({ square: p.to, letter: p.letter, colour: p.colour, alpha });
  });
  const prevMarks = new Set((prev?.scene.marks ?? []).map(markKey));
  const nextMarks = new Set((nextScene?.scene.marks ?? []).map(markKey));
  const marks: FrameMark[] = s.marks.map((m, i) => {
    const carried = prevMarks.has(markKey(m));
    const start = c.annotate + i * 0.08;
    const inA = carried ? 1 : clamp01((local - start) / 0.3);
    return { ...m, alpha: inA * (nextMarks.has(markKey(m)) ? 1 : clamp01(tail / 0.3)) };
  });
  const checkStep = [...done].reverse().find((st) => st.check);
  if (checkStep?.check) marks.push({ square: checkStep.check, tone: "bad", alpha: clamp01((local - checkStep.t1) / 0.25) });

  // ---- texts: a headline that stays the same over several scenes does not re-enter
  let titleStart = c.start;
  for (let i = index - 1; i >= 0 && timeline.scenes[i].scene.title === s.title && timeline.scenes[i].scene.card === s.card; i--) titleStart = timeline.scenes[i].start;
  const titleStays = nextScene && nextScene.scene.title === s.title && nextScene.scene.card === s.card;
  // Texts enter over ~0.4 s and leave over ~0.3 s. In a short (squeezed) scene those two would overlap and the
  // text would never be fully readable, so both shrink with the scene: fully in at its first third, out in its last.
  const quick = Math.min(1, stillDur / 1.2);
  const fadeOut = 0.3 * quick;
  const titleAlpha = titleStays ? 1 : clamp01(tail / fadeOut);
  // Subtitles come from the planned caption track (captionFlow.ts): phrases that run across cuts, stay long enough to
  // read and hand over to the next line without a gap. Their clock is the real one, so a hit-stop does not stall them.
  const lesson = isLesson(project);
  const spell = (x: string) => (project.video.spellMoves ? spellNotation(x) : x);
  const cue = cueAt(cuesOf(timeline, project), time);
  const textNow = cue?.text ?? "";
  const textAlpha = cue ? cueAlpha(cue, time) : 0;
  const textStart = cue ? cue.start : c.start;
  const textDur = cue ? cue.speak : stillDur;
  const textRun = cue ? time - cue.run : 0;

  const current = moving ?? lastDone;
  const pill = current ? { text: current.label, plain: current.plain, side: current.color, age: local - current.t0, alpha: 1 } : null;
  // Squares named in the subtitle part on screen ("greift *e5* an") glow softly.
  const hints: Frame["hints"] = [];
  if (project.video.squareHints && s.card === "none") {
    const named = new Set((textNow.match(/\b[a-h][1-8]\b/g) ?? []).filter((sq) => !s.marks.some((m) => m.square === sq)));
    const k = clamp01((time - textStart - 0.2) / 0.35) * textAlpha;
    for (const square of [...named].slice(0, 4)) hints.push({ square, alpha: k });
  }

  // The very first card is there from the first frame: fading it in would show the plain headline and
  // subtitle underneath for a moment, the same text twice at the start of the video.
  // An off-board card never fades through the board behind it: it is a full-screen picture, and the seam to its neighbours is
  // the scene's own transition (a hard cut, a push, a wipe). The fade let the chessboard show through at every seam.
  const solid = isOffBoard(s.card);
  const cardIn = !prev || solid || (prev.scene.card === s.card && s.card !== "none") ? 1 : clamp01(local / (CARD_FADE * quick));
  const cardOut = (nextScene && solid) || nextScene?.scene.card === s.card ? 1 : clamp01(tail / (CARD_FADE * quick));
  const countdown = (s.card === "question" || s.card === "poll") && s.countdown > 0 ? Math.max(0, s.countdown - Math.max(0, local - 0.6)) : null;

  return {
    index,
    time: clock,
    local,
    scene: s,
    pieces,
    arrows: markings ? arrows : arrows.filter((a) => a.colour),
    marks: markings ? marks : [],
    lastMove: markings ? lastMove : null,
    landingRing: markings,
    boardScale: project.video.boardSize ?? 1,
    landing,
    camera: cameraAt(timeline, index, local, project.video.introFly),
    title: { text: spell(s.title), age: (clock - titleStart) / (titleStart === c.start ? quick : 1), alpha: titleAlpha },
    text: { text: textNow, age: time - textStart, alpha: textAlpha, dur: textDur, run: textRun },
    label: s.label,
    pill,
    // The first text card starts fully drawn (its reveal already over): the opening frame is the cover a feed shows, never empty.
    // Stage cards (versus, off-board) keep their motion: there the animation is the hook.
    card: { kind: s.card, age: prev || isStageCard(s.card) ? local : local + FIRST_CARD_AGE, alpha: s.card === "none" ? 0 : Math.min(cardIn, cardOut) },
    countdown,
    mood: s.mood,
    progress: timeline.total ? Math.min(1, Math.max(0, tk) / timeline.total) : 0,
    fx: local >= c.fxAt ? s.effects.map((kind) => ({ kind, age: local - c.fxAt })) : [],
    fxSquare: c.fxSquare,
    mate: c.mate,
    threats: c.threats,
    lesson,
    lessonKind: lessonKindOf(project),
    plates: project.video.nameplates && !!project.players,
    toMove: c.turn,
    dur: stillDur,
    focus: c.steps.length ? { from: c.steps[c.steps.length - 1].from, to: c.steps[c.steps.length - 1].to } : null,
    shot: shotOf(c, index),
    prevShot: index > 0 ? shotOf(timeline.scenes[index - 1], index - 1) : null,
    nextShot: index + 1 < timeline.scenes.length ? shotOf(timeline.scenes[index + 1], index + 1) : null,
    reel: reelPlan(timeline),
    moveList: lesson ? moveListAt(timeline, index, local) : [],
    badge: s.badge && c.fxSquare && local >= c.fxAt ? { kind: s.badge, square: lastDone?.to ?? c.fxSquare, age: local - c.fxAt } : null,
    pollMarks,
    hints: markings ? hints : [],
    hand: project.style.view === "reel" && project.style.reelLook === "close" ? handAround(timeline, index, local) : null,
    react: s.react.trim() && local >= c.fxAt ? { emoji: s.react.trim(), age: local - c.fxAt } : null,
    beam: s.effects.includes("beam") && local >= c.fxAt ? beamOf(c, local - c.fxAt) : null,
    cut: cutAt(c, local),
    push: pushAt(c, local),
    roll: rollAt(c, index, local),
    impact: impactAt(timeline, project, index, real, local),
  };
}

/**
 * Where the laser runs: from the square the last move landed on to the king it checks, else along the scene's first danger arrow
 * (or first arrow), else to the first threatened square. Without a target there is no laser.
 */
export function beamOf(c: Pick<CompiledScene, "steps" | "scene" | "threats" | "fxSquare" | "mate">, age: number): Frame["beam"] {
  const last = c.steps[c.steps.length - 1];
  if (last?.check) return { from: last.to, to: last.check, age };
  if (c.mate && last) return { from: last.to, to: c.mate.king, age };
  const arrow = c.scene.arrows.find((a) => a.tone === "bad") ?? c.scene.arrows[0];
  if (arrow) return { from: arrow.from, to: arrow.to, age };
  const from = last?.to ?? c.fxSquare;
  const to = c.threats[0];
  return from && to && from !== to ? { from, to, age } : null;
}

/** Colour of the stamp: the rating's colour, red for a mate, white otherwise. */
const STAMP_COLOUR: Partial<Record<Exclude<Badge, "">, string>> = { brilliant: "#19e0e0", great: "#5b6cff", best: "#1fdc3c", excellent: "#1fdc3c", inaccuracy: "#ffcf40", mistake: "#ff2a2a", miss: "#ff2a2a", blunder: "#ff2a2a" };

/**
 * The post effects at this moment: invert flash, RGB split, the stamped word and the whip blur. They run on the real clock,
 * so during a hit-stop the world stands still while these still play. In the reel look a blunder or brilliant move gets the
 * invert flash and the RGB split by itself, an effect listed with power 0 switches it off.
 */
function impactAt(timeline: Timeline, project: StudioProject, index: number, real: number, local: number): Impact {
  const c = timeline.scenes[index];
  const s = c.scene;
  const age = real - c.fxAt;
  const reel = project.style.view === "reel";
  const loud = reel && (s.badge === "blunder" || s.badge === "brilliant");
  const has = (kind: Effect) => s.effects.includes(kind) || (loud && (kind === "invert" || kind === "glitch") && powerOf(s, kind) > 0);
  let invert = 0;
  if (has("invert") && age >= 0 && age < INVERT_T) invert = powerOf(s, "invert");
  let glitch = 0;
  if (has("glitch") && age >= -0.02 && age < GLITCH_T) glitch = powerOf(s, "glitch") * Math.exp(-Math.max(0, age) * 7) * (0.75 + 0.25 * Math.sin(age * 90));
  const stamp = s.stamp.trim() && age >= 0 && age < STAMP_T ? { text: s.stamp.trim().toUpperCase(), age, colour: (s.badge && STAMP_COLOUR[s.badge]) || (c.mate ? "#ff2a2a" : "#ffffff") } : null;
  let blur: Impact["blur"] = null;
  if (s.effects.includes("whip")) {
    const power = powerOf(s, "whip");
    let k = -1;
    let a: CameraPreset | null = null;
    let b: CameraPreset | null = null;
    const cut = cutAt(c, local);
    if (cut && cut.prev !== null && local - cut.since < WHIP_T) {
      k = (local - cut.since) / WHIP_T;
      a = cut.prev === "plain" ? s.camera : cut.prev;
      b = cut.preset;
    } else if (index > 0 && local < WHIP_T) {
      k = local / WHIP_T;
      const before = timeline.scenes[index - 1].scene;
      a = before.cameras.length ? before.cameras[before.cameras.length - 1] : before.camera;
      b = s.cameras.length && c.cutFrom === 0 ? s.cameras[0] : s.camera;
    }
    if (k >= 0 && a && b) {
      // The blur streaks the way the camera swings: sideways for a turn, up and down for a change of height.
      const dyaw = CAMERAS[b].yaw - CAMERAS[a].yaw;
      const dpitch = CAMERAS[b].pitch - CAMERAS[a].pitch;
      let dx = Math.abs(dyaw) > 1 ? Math.sign(dyaw) : index % 2 ? -1 : 1;
      let dy = Math.max(-1, Math.min(1, dpitch / 40)) * 0.6;
      const len = Math.hypot(dx, dy) || 1;
      dx /= len;
      dy /= len;
      // The flat reel cuts hard on the beat instead of swinging: the streak is only a short accent there, not seconds of smear.
      blur = { dx, dy, amount: (reel ? 0.4 : 1) * power * Math.sin(Math.PI * clamp01(k)) ** 1.2 };
    }
  }
  return { age, invert, glitch, stamp, blur };
}

export const isLesson = (p: StudioProject) => p.video.lesson && p.video.format === "16:9";
export const lessonKindOf = (p: StudioProject): LessonKind => (p.video.lessonLayout === "page" ? "page" : p.video.lessonSide);

/** Characters a short-video viewer can read at a glance while still watching the board. */
export const SHORT_CHUNK = 60;

/** Characters the lesson's reading column holds at normal text size; longer explanations turn pages. */
export const LESSON_CHUNK = 330;
/** The studio panel shows less at once: a few calm lines beside the board, longer texts turn pages. */
export const STUDIO_CHUNK = 180;

/**
 * Splits a subtitle into the parts shown one after another. "|" splits by hand.
 * A part longer than fits is split at sentences, then commas, then words: in
 * short videos at a quick look (SHORT_CHUNK), in lessons at a full reading
 * column (LESSON_CHUNK). So a text is never cut off, it only turns a page.
 */
export function textParts(text: string, short: boolean, limit = short ? SHORT_CHUNK : LESSON_CHUNK): string[] {
  const manual = text.split("|").map((x) => x.trim()).filter(Boolean);
  const out: string[] = [];
  for (const part of manual) {
    if (part.length <= limit) {
      out.push(part);
      continue;
    }
    const sentences = part.match(/[^.!?:;]+[.!?:;]*\s*/g) ?? [part];
    const units = sentences.flatMap((p) => (p.length <= limit ? [p] : (p.match(/[^,]+,?\s*/g) ?? [p]).flatMap((c) => (c.length <= limit ? [c] : byWords(c, limit)))));
    let cur = "";
    for (const unit of units) {
      if (cur && (cur + unit).trim().length > limit) {
        out.push(cur.trim());
        cur = "";
      }
      cur += unit;
    }
    if (cur.trim()) out.push(cur.trim());
  }
  return out.length ? balanceStars(out) : [text];
}

function byWords(text: string, limit: number): string[] {
  const out: string[] = [];
  let cur = "";
  for (const w of text.split(/\s+/).filter(Boolean)) {
    if (cur && cur.length + 1 + w.length > limit) {
      out.push(`${cur} `);
      cur = w;
    } else cur = cur ? `${cur} ${w}` : w;
  }
  if (cur) out.push(`${cur} `);
  return out;
}

/** A *highlight* split across two parts is closed at the end of the first and reopened in the next. */
function balanceStars(parts: string[]): string[] {
  let open = false;
  return parts.map((p) => {
    let q = open ? `*${p}` : p;
    open = ((q.match(/\*/g) ?? []).length % 2) === 1;
    if (open) q += "*";
    return q;
  });
}

// The caption plan depends on the scene texts and timings (the timeline) and on how the project shows text.
const CUE_CACHE = new WeakMap<Timeline, { key: string; cues: Cue[] }>();

/** The planned subtitle lines of a compiled video (cached per timeline). */
export function cuesOf(timeline: Timeline, project: StudioProject): Cue[] {
  const lesson = isLesson(project);
  const chunk = lesson ? (project.video.lessonLayout === "page" ? LESSON_CHUNK : STUDIO_CHUNK) : SHORT_CHUNK;
  const key = `${lesson ? 1 : 0}${chunk}${project.video.spellMoves ? 1 : 0}${project.style.captionStyle}`;
  const pop = project.style.captionStyle === "pop" && !lesson;
  const hit = CUE_CACHE.get(timeline);
  if (hit && hit.key === key) return hit.cues;
  const spell = (x: string) => (project.video.spellMoves ? spellNotation(x) : x);
  const cues = planCues(
    timeline.scenes.map((c) => ({ start: c.start, dur: c.dur, text: spell(c.scene.text), card: c.scene.card !== "none" })),
    timeline.scenesEnd,
    { mode: lesson ? "lesson" : "short", pages: (x) => textParts(x, !lesson, chunk), phraseChars: pop ? POP_CHARS : project.style.captionStyle === "punch" ? 30 : undefined, ...(pop ? { minCue: POP_MIN_CUE, readCps: POP_CPS } : {}) },
  );
  // Own song: a subtitle that changes close to a beat changes on it (cues stay joined: start and end snap alike).
  const g = timeline.grid;
  const synced = g && !lesson ? snapCues(cues, g) : cues;
  CUE_CACHE.set(timeline, { key, cues: synced });
  return synced;
}

/** Moves each subtitle's start and end onto the nearest beat when one is close; lines too short after that keep their times. */
function snapCues(cues: Cue[], g: BeatGrid): Cue[] {
  const tol = Math.min(0.2, g.period * 0.45);
  const out = cues.map((c) => {
    const start = snapToBeat(g, c.start, tol);
    const end = snapToBeat(g, c.end, tol);
    return end - start >= 0.35 ? { ...c, start, end, run: c.run, speak: Math.min(c.speak, end - start) } : { ...c };
  });
  // Runs: the first line of a run gives its (possibly moved) start to the run.
  out.forEach((c, i) => {
    const prev = out[i - 1];
    if (prev && prev.end > c.start) prev.end = c.start;
    c.run = c.joined && prev ? prev.run : c.start;
  });
  return out.filter((c) => c.end - c.start > 0.05);
}

/** Move labels of the line on the board, up to now. */
function moveListAt(timeline: Timeline, index: number, local: number): string[] {
  const list: string[] = [];
  for (let i = 0; i <= index; i++) {
    const c = timeline.scenes[i];
    // A jump to another position (variation, new start) begins a fresh list.
    if (i > 0 && (c.jumpOut.length || c.jumpIn.size)) list.length = 0;
    for (const st of c.steps) if (i < index || st.t0 <= local) list.push(st.label);
  }
  return list;
}
