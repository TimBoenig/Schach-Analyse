// "Lernvideo in 5 Minuten": the fast way from an opening to a finished one-minute teaching video with the creator's own voice.
//
// A lesson is a plan (main line, variations, the moment the hook shows, a takeaway, a question). From it the studio writes
// the script as a list of beats, one spoken line each, and builds the video from those beats:
//   1. Hook: the payoff first. The board jumps to the trap and plays the key move while the hook line is spoken.
//   2. Intro: back to the starting position, name the opening.
//   3. Main line, a sentence per move or pair of moves, calm enough to follow.
//   4. Optional quiz before a decision ("A or B?"), answered by the next beat.
//   5. Variations: the board resets to the branch point and plays the trap or the alternative.
//   6. Takeaway plus the question for the comments, which is where the comment call sits.
// The timing comes either from the creator's recording (line by line: each scene is exactly as long as its spoken line,
// the moves take off when the creator tapped them), or, without a recording, from the speaking rate of the chosen pace.
// Pure: no DOM, no audio. QuickLesson.tsx is the dialog, voiceTrack.ts joins the recorded lines.
import { Chess } from "chess.js";

import { t, tr } from "../../i18n";
import { newEngage } from "./engage";
import { extractJson } from "./aiScript";
import {
  DEFAULT_VIDEO,
  movesLabel,
  newId,
  scene,
  START_FEN,
  styleFromTheme,
  type Badge,
  type Effect,
  type ReelCameraMode,
  type ReelLook,
  type Engage,
  type EngageKind,
  type Scene,
  type Side,
  type StudioArrow,
  type StudioMark,
  type StudioProject,
  type ThemeId,
  type Tone,
} from "./model";
import { compile, type Timeline } from "./timeline";
import { explainMove, type GameTree } from "./wizard";

type Lang = "de" | "en";

// ---------- the plan ----------

/** One spoken line of the plan with the moves played while it is said (English SAN from the position before). */
export interface PlanBeat {
  moves: string;
  say: string;
  /** "c4-f7 bad": from, to and a tone (bad, good, idea, accent, white). */
  arrows?: string[];
  /** "f7 bad". */
  marks?: string[];
  badge?: Badge;
}

export interface PlanVariation {
  /** How many main-line beats are played before the variation branches off. */
  from: number;
  title: string;
  /** "trap" = the punishment the video is about, "other" = another good move. */
  kind: "trap" | "other";
  beats: PlanBeat[];
}

export type Climax = { main: number } | { variation: number; beat: number } | null;

export interface LessonPlan {
  id: string;
  name: string;
  side: Side;
  /** Big line of the first seconds (*stars* mark the key word). */
  hookTitle: string;
  /** What is said over the hook. */
  hookSay: string;
  /** What is said when the board goes back to the start. */
  intro: string;
  main: PlanBeat[];
  variations: PlanVariation[];
  /** The beat the hook previews (the trap's key move); null = the hook shows the end position of the main line. */
  climax: Climax;
  takeaway: string;
  /** Question for the comments at the end. */
  question: string;
  /** "A or B?" before main beat `after` (0 = before the first). The answer's move is played by that beat or a variation. */
  quiz?: { after: number; question: string; options: string[]; answer: number };
}

// ---------- the script ----------

export type BeatKind = "hook" | "intro" | "main" | "quiz" | "variation" | "takeaway";

export interface Beat {
  id: string;
  kind: BeatKind;
  /** What the creator says (editable). */
  say: string;
  /** Short line on screen (hook title, opening name, variation title, quiz question); empty = none. */
  title: string;
  /** Position before the moves. */
  fen: string;
  /** The board jumps to `fen` when the beat starts (hook, intro, each variation). */
  jump: boolean;
  /** Moves in SAN from `fen`. */
  moves: string[];
  arrows: StudioArrow[];
  marks: StudioMark[];
  badge: Badge;
  /** Quiz answers ("A) Sxd5"). */
  options: string[];
}

export interface ScriptOptions {
  lang: Lang;
  /** Ask the quiz question before the decision (when the plan has one). */
  quiz: boolean;
  /** Show the variations (trap and alternatives). */
  variations: boolean;
}

export interface Script {
  beats: Beat[];
  /** Moves of the plan that are not legal where they stand; those beats are cut short. */
  errors: string[];
}

const TONES: Record<string, Tone> = { bad: "bad", good: "good", idea: "idea", accent: "accent", white: "white", gefahr: "bad", gut: "good" };
const SQ = /^[a-h][1-8]$/;

function arrowsOf(list: string[] | undefined): StudioArrow[] {
  return (list ?? [])
    .map((x) => x.trim().toLowerCase().match(/^([a-h][1-8])\s*-\s*([a-h][1-8])\s*(\w*)$/))
    .filter((m): m is RegExpMatchArray => !!m)
    .map((m) => ({ from: m[1], to: m[2], tone: TONES[m[3]] ?? "accent" }));
}

function marksOf(list: string[] | undefined): StudioMark[] {
  return (list ?? [])
    .map((x) => x.trim().toLowerCase().split(/\s+/))
    .filter((p) => SQ.test(p[0]))
    .map((p) => ({ square: p[0], tone: TONES[p[1] ?? ""] ?? "accent" }));
}

/** Plays the moves of a beat; returns the SAN played and the position after. Stops at the first illegal move. */
function play(fen: string, moves: string): { sans: string[]; after: string; error?: string } {
  const chess = new Chess(fen);
  const sans: string[] = [];
  for (const tok of moves.split(/\s+/).filter(Boolean)) {
    const clean = tok.replace(/^\d+\.(\.\.)?/, "").replace(/^…/, "");
    if (!clean) continue;
    try {
      sans.push(chess.move(clean).san);
    } catch {
      return { sans, after: chess.fen(), error: clean };
    }
  }
  return { sans, after: chess.fen() };
}

/** The position before each main-line beat, and the one after the last. */
export function mainPositions(plan: LessonPlan): { fens: string[]; errors: string[] } {
  const fens = [START_FEN];
  const errors: string[] = [];
  plan.main.forEach((b, i) => {
    const r = play(fens[i], b.moves);
    if (r.error) errors.push(t("Hauptlinie, Schritt {n}: „{move}“ ist nicht möglich.", { n: i + 1, move: r.error }));
    fens.push(r.after);
  });
  return { fens, errors };
}

const beatOf = (kind: BeatKind, fen: string, over: Partial<Beat> = {}): Beat => ({ id: newId("b"), kind, say: "", title: "", fen, jump: false, moves: [], arrows: [], marks: [], badge: "", options: [], ...over });

/** The beat the hook previews, with the position before it. */
function climaxOf(plan: LessonPlan, fens: string[]): { fen: string; beat: PlanBeat } | null {
  const c = plan.climax;
  if (!c) return null;
  if ("main" in c) {
    const beat = plan.main[c.main];
    return beat ? { fen: fens[c.main], beat } : null;
  }
  const v = plan.variations[c.variation];
  if (!v || !v.beats[c.beat]) return null;
  let fen = fens[Math.min(v.from, fens.length - 1)];
  for (let i = 0; i < c.beat; i++) fen = play(fen, v.beats[i].moves).after;
  return { fen, beat: v.beats[c.beat] };
}

/** Letters before quiz answers. */
const LETTERS = ["A", "B", "C"];

/** Writes the script of a lesson: hook, intro, main line (with the quiz), variations, takeaway with the question. */
export function buildScript(plan: LessonPlan, o: ScriptOptions): Script {
  const { fens, errors } = mainPositions(plan);
  const beats: Beat[] = [];
  const climax = climaxOf(plan, fens);
  const end = fens[fens.length - 1];

  // 1. Hook: the payoff first.
  if (climax) {
    const r = play(climax.fen, climax.beat.moves);
    beats.push(beatOf("hook", climax.fen, { jump: true, moves: r.sans, title: plan.hookTitle, say: plan.hookSay, arrows: arrowsOf(climax.beat.arrows), marks: marksOf(climax.beat.marks), badge: climax.beat.badge ?? "brilliant" }));
  } else beats.push(beatOf("hook", end, { jump: true, title: plan.hookTitle, say: plan.hookSay }));

  // 2. Back to the start.
  beats.push(beatOf("intro", START_FEN, { jump: true, title: plan.name, say: plan.intro }));

  // 3. Main line with the quiz before its decision.
  plan.main.forEach((b, i) => {
    if (o.quiz && plan.quiz && plan.quiz.after === i) {
      const q = plan.quiz;
      const chess = new Chess(fens[i]);
      const options: string[] = [];
      const arrows: StudioArrow[] = [];
      q.options.slice(0, 3).forEach((san, k) => {
        try {
          const m = chess.move(san);
          chess.undo();
          options.push(`${LETTERS[k]}) ${movesLabel([m], fens[i]).replace(/^\d+(\.|…)\s*/, "")}`);
          arrows.push({ from: m.from, to: m.to, tone: k === 0 ? "idea" : "accent" });
        } catch {
          errors.push(t("Quiz: „{move}“ ist nicht möglich.", { move: san }));
        }
      });
      if (options.length >= 2) beats.push(beatOf("quiz", fens[i], { title: q.question, say: `${q.question} ${options.map((x) => x.replace(")", "")).join(tr(o.lang, " oder "))}?`, arrows, options }));
    }
    const r = play(fens[i], b.moves);
    beats.push(beatOf("main", fens[i], { moves: r.sans, say: b.say, arrows: arrowsOf(b.arrows), marks: marksOf(b.marks), badge: b.badge ?? "" }));
  });

  // 4. Variations from their branch point.
  if (o.variations) {
    plan.variations.forEach((v, vi) => {
      let fen = fens[Math.min(Math.max(0, v.from), fens.length - 1)];
      v.beats.forEach((b, k) => {
        const r = play(fen, b.moves);
        if (r.error) errors.push(t("Variante {v}, Schritt {n}: „{move}“ ist nicht möglich.", { v: vi + 1, n: k + 1, move: r.error }));
        beats.push(beatOf("variation", fen, { jump: k === 0, title: k === 0 ? v.title : "", moves: r.sans, say: b.say, arrows: arrowsOf(b.arrows), marks: marksOf(b.marks), badge: b.badge ?? "" }));
        fen = r.after;
      });
    });
  }

  // 5. Takeaway and the question for the comments, on the last position shown.
  const last = beats[beats.length - 1];
  const lastFen = last ? play(last.fen, last.moves.join(" ")).after : end;
  const takeaway = plan.takeaway.trim();
  const question = plan.question.trim();
  beats.push(
    beatOf("takeaway", lastFen, {
      title: takeaway,
      say: [takeaway ? tr(o.lang, "Merke: {x}", { x: takeaway.replace(/[.!]?$/, ".") }) : "", question ? `${question} ${tr(o.lang, "Schreib es in die Kommentare.")}` : ""].filter(Boolean).join(" "),
    }),
  );
  return { beats, errors };
}

// ---------- pace and timing ----------

export type Pace = "calm" | "normal" | "brisk";
export const PACES: Pace[] = ["calm", "normal", "brisk"];
export const PACE_LABEL: Record<Pace, () => string> = { calm: () => t("Ruhig"), normal: () => t("Normal"), brisk: () => t("Flott") };

/** Words spoken per second, piece speed, seconds between two take-offs in one beat, delay of the first move. */
export const PACE: Record<Pace, { wps: number; tempo: number; gap: number; lead: number }> = {
  calm: { wps: 2.3, tempo: 0.8, gap: 1.5, lead: 0.7 },
  normal: { wps: 2.6, tempo: 0.95, gap: 1.15, lead: 0.55 },
  brisk: { wps: 2.9, tempo: 1.1, gap: 0.85, lead: 0.4 },
};

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

/** Seconds a line takes to say at a pace. */
export function speakSeconds(say: string, pace: Pace): number {
  return say.trim() ? words(say) / PACE[pace].wps : 0;
}

/** Timing of one beat: its length, and when each move takes off (seconds since the beat starts). */
export interface BeatTiming {
  dur: number;
  moveAt: number[];
}

/** Seconds of quiet before a recorded line and after it, so lines do not run into each other. */
export const VOICE_PRE = 0.15;
export const VOICE_TAIL = 0.35;

/**
 * Timing without a recording: as long as the line takes to say (at least long enough for its moves), the moves spread over
 * the sentence so the voice can name each one while it is played. A quiz beat keeps a moment to think.
 */
export function estimateTiming(beat: Beat, pace: Pace): BeatTiming {
  const p = PACE[pace];
  const speak = speakSeconds(beat.say, pace);
  const n = beat.moves.length;
  const step = n > 1 ? Math.max(p.gap, (speak - p.lead - 0.6) / n) : p.gap;
  const moveAt = beat.moves.map((_, k) => Math.round((p.lead + k * step) * 100) / 100);
  const movesNeed = n ? moveAt[n - 1] + 0.75 / p.tempo + 0.7 : 0;
  const think = beat.kind === "quiz" ? 1.6 : beat.kind === "hook" ? 0.4 : beat.kind === "takeaway" ? 0.8 : 0.35;
  return { dur: Math.round(Math.max(1.4, speak + think, movesNeed) * 100) / 100, moveAt };
}

/**
 * Timing from a recorded line: the line (trimmed of silence) plus a little air, the moves when the creator tapped them while
 * speaking (seconds since the recording started), else spread over the line like the estimate.
 */
export function recordedTiming(beat: Beat, pace: Pace, clip: { start: number; end: number; taps: number[] }): BeatTiming {
  const len = Math.max(0.3, clip.end - clip.start);
  const p = PACE[pace];
  const n = beat.moves.length;
  let moveAt: number[];
  if (clip.taps.length) {
    const taps = clip.taps.map((x) => Math.max(0, x - clip.start + VOICE_PRE));
    moveAt = beat.moves.map((_, k) => Math.round((taps[k] ?? taps[taps.length - 1] + (k - taps.length + 1) * p.gap) * 100) / 100);
  } else {
    const step = n > 1 ? Math.max(p.gap * 0.8, (len - p.lead - 0.5) / n) : p.gap;
    moveAt = beat.moves.map((_, k) => Math.round((VOICE_PRE + p.lead + k * step) * 100) / 100);
  }
  return { dur: Math.round((VOICE_PRE + len + VOICE_TAIL) * 100) / 100, moveAt };
}

/** Length of the whole video at a pace (seconds), before the studio's own minimums. */
export function estimateSeconds(beats: Beat[], pace: Pace): number {
  return beats.reduce((s, b) => s + estimateTiming(b, pace).dur, 0);
}

/** Target lengths of the video in seconds; 0 = keep every beat. */
export const LESSON_LENGTHS = [45, 60, 90, 0] as const;
export type LessonLength = (typeof LESSON_LENGTHS)[number];

/**
 * Shortens a script to about `target` seconds at this pace, taking away what costs the lesson least first:
 * the last beats of the longest variation (each keeps its first beat, where it branches off), then the last main-line
 * beat before the first variation or the takeaway (never one the quiz or a variation still needs), then whole
 * variations from the end. The hook, the intro, the quiz and the takeaway always stay. 0 keeps everything.
 */
export function fitScript(beats: Beat[], pace: Pace, target: number): Beat[] {
  if (!target) return beats;
  let out = [...beats];
  const total = () => estimateSeconds(out, pace);
  // Variation blocks: runs of variation beats, each starting with a jump.
  const blocks = () => {
    const list: { start: number; end: number }[] = [];
    out.forEach((b, i) => {
      if (b.kind !== "variation") return;
      if (b.jump || !list.length || list[list.length - 1].end !== i - 1) list.push({ start: i, end: i });
      else list[list.length - 1].end = i;
    });
    return list;
  };
  while (total() > target) {
    const long = blocks()
      .filter((v) => v.end > v.start)
      .sort((a, b) => b.end - b.start - (a.end - a.start))[0];
    if (long) {
      out.splice(long.end, 1);
      continue;
    }
    // The main line's last beat before the variations / takeaway, unless the quiz stands right before it or after it.
    const firstOther = out.findIndex((b, i) => i > 1 && b.kind !== "main" && b.kind !== "quiz");
    const lastMain = (firstOther < 0 ? out.length : firstOther) - 1;
    const mains = out.filter((b) => b.kind === "main").length;
    const quizNear = out[lastMain - 1]?.kind === "quiz" || out[lastMain + 1]?.kind === "quiz";
    if (out[lastMain]?.kind === "main" && mains > 3 && !quizNear && !blocks().some((v) => out[v.start].fen === fenAfter(out[lastMain]))) {
      out.splice(lastMain, 1);
      continue;
    }
    const last = blocks().pop();
    if (!last) break;
    out = out.filter((_, i) => i < last.start || i > last.end);
  }
  return out;
}

/** The position after a beat's moves. */
function fenAfter(b: Beat): string {
  const c = new Chess(b.fen);
  for (const m of b.moves) c.move(m);
  return c.fen();
}

// ---------- the video ----------

export type LessonLook = "clean" | "modern" | "show" | "neon" | "aura" | "close";
export const LESSON_LOOKS: LessonLook[] = ["clean", "modern", "show", "neon", "aura", "close"];
export const LESSON_LOOK_LABEL: Record<LessonLook, () => string> = {
  clean: () => t("Klar (grünes Brett)"),
  modern: () => t("Modern (Nova)"),
  show: () => t("3D-Show"),
  neon: () => t("Neon (Reel)"),
  aura: () => t("Aura (Reel)"),
  close: () => t("Nah dran (Reel)"),
};
/** The reel looks use the edit board (dark, glowing) and honour the camera choice. */
export const isReelLook = (l: LessonLook) => l === "neon" || l === "aura" || l === "close";
export const LESSON_CAMERAS: ReelCameraMode[] = ["look", "cuts", "close", "wide"];
export const LESSON_CAMERA_LABEL: Record<ReelCameraMode, () => string> = {
  look: () => t("Passend zum Look"),
  cuts: () => t("Zugschnitte (hart rein, hart raus)"),
  glide: () => t("Fahrt"),
  close: () => t("Immer nah"),
  wide: () => t("Ganzes Brett"),
};
const LOOK_STYLE: Record<LessonLook, { theme: ThemeId; view: "2d" | "3d" | "reel"; reelLook?: ReelLook }> = {
  clean: { theme: "turnier", view: "2d" }, // i18n: theme id
  modern: { theme: "nova", view: "2d" },
  show: { theme: "nova", view: "3d" },
  neon: { theme: "mono", view: "reel", reelLook: "neon" },
  aura: { theme: "mono", view: "reel", reelLook: "aura" },
  close: { theme: "mono", view: "reel", reelLook: "close" },
};

export interface LessonVideoOptions {
  lang: Lang;
  pace: Pace;
  look: LessonLook;
  /** Camera of the reel looks (default: what the look does); other looks ignore it. */
  camera?: ReelCameraMode;
  /** Subtitles of the spoken lines in the picture (off by default: the voice carries the lesson). */
  subtitles: boolean;
  /** Quiet music under the voice. */
  music: boolean;
  /** Which engagement calls to place. */
  engage: EngageKind[];
  /** Timing per beat from the recording; missing = estimated from the pace. */
  timing?: (BeatTiming | null)[];
  /** The lesson's question (comment call) and name. */
  question: string;
  name: string;
  side: Side;
}

function sceneOf(b: Beat, timing: BeatTiming, exact: boolean): Scene {
  const chess = new Chess(b.fen);
  const ms = b.moves.map((s) => chess.move(s));
  const mate = chess.isCheckmate();
  const effects: Effect[] = mate ? ["mate"] : b.kind === "hook" && b.moves.length ? ["zoom"] : b.badge === "brilliant" ? ["zoom"] : [];
  return scene({
    moves: movesLabel(ms, b.fen),
    fen: b.jump ? b.fen : "",
    // The spoken line is also the subtitle; whether it shows is the video's subtitles setting.
    text: b.kind === "takeaway" ? "" : b.say,
    speech: b.say,
    title: b.kind === "hook" || b.kind === "intro" || b.kind === "quiz" || (b.kind === "variation" && b.title) ? b.title : "",
    label: b.kind === "variation" && b.title ? b.title : b.kind === "quiz" ? t("Quiz") : "",
    takeaway: b.kind === "takeaway" ? b.title : "",
    arrows: b.arrows,
    marks: b.marks,
    badge: mate ? "" : b.badge,
    effects,
    mood: b.kind === "hook" || mate || b.badge === "brilliant" ? "wow" : b.kind === "quiz" ? "think" : "happy",
    camera: "white",
    duration: timing.dur,
    // A recorded line sets the length exactly: the scene is squeezed rather than made longer than the voice.
    squeeze: exact,
    ...(timing.moveAt.length ? { moveTimes: timing.moveAt } : {}),
  });
}

/** Builds the studio project from the script. With a recording the scenes are exactly as long as the spoken lines. */
export function lessonProject(beats: Beat[], o: LessonVideoOptions): StudioProject {
  const look = LOOK_STYLE[o.look];
  const pace = PACE[o.pace];
  const timings = beats.map((_, i) => o.timing?.[i] ?? null);
  const exact = timings.some((x) => !!x);
  let project: StudioProject = {
    id: newId("p"),
    name: o.name.slice(0, 80) || t("Lernvideo"),
    startFen: START_FEN,
    scenes: beats.map((b, i) => sceneOf(b, timings[i] ?? estimateTiming(b, o.pace), !!timings[i])),
    style: styleFromTheme(look.theme, look.reelLook ? { view: look.view, reelLook: look.reelLook, environment: "void", coords: false, titleFont: "sans", captionStyle: "box" } : { view: look.view, environment: "podium", titleFont: "sans", captionStyle: "box" }),
    video: {
      ...DEFAULT_VIDEO,
      format: "9:16",
      platform: "tiktok",
      perspective: o.side,
      tempo: pace.tempo,
      speed: 1,
      lucena: false,
      introFly: false,
      movePill: true,
      subtitles: o.subtitles ? "scenes" : "off",
      music: o.music ? "generated" : "none",
      musicStyle: "chill",
      musicVolume: 0.14,
      musicIntensity: 0.35,
      progress: true,
      ...(look.reelLook && o.camera ? { reelCamera: o.camera } : {}),
    },
    updatedAt: Date.now(),
  };
  // A recorded scene is never shorter than its moves need: a scene squeezed below that would speed the pieces up.
  if (exact) {
    const tl = compile(project);
    project = { ...project, scenes: project.scenes.map((s, i) => (timings[i] && tl.scenes[i] && tl.scenes[i].minDur > s.duration + 1e-3 ? { ...s, duration: Math.round(tl.scenes[i].minDur * 100) / 100 } : s)) };
  }
  const tl = compile(project);
  return { ...project, lang: o.lang, engage: lessonEngage(tl, beats, o) };
}

/**
 * Where the engagement calls go in a lesson: the like call right after the hook's payoff lands, the quiz on the quiz beat, the
 * comment question over the last beat (where it is spoken), the site call and save before the takeaway and follow at the very end.
 */
export function lessonEngage(tl: Timeline, beats: Beat[], o: Pick<LessonVideoOptions, "engage" | "question" | "lang">): Engage[] {
  const want = new Set(o.engage);
  const out: Engage[] = [];
  const total = tl.total;
  const sceneAt = (i: number) => tl.scenes[i];
  const free = (at: number, dur: number) => out.every((e) => at >= e.at + e.dur + 0.3 || at + dur + 0.3 <= e.at);
  const add = (kind: EngageKind, at: number, dur: number, over: Partial<Engage> = {}) => {
    const d = Math.max(1.4, Math.min(dur, total - at));
    if (at >= 0 && at + 0.8 < total && free(at, d)) out.push(newEngage(kind, at, { dur: d, ...over }));
  };
  const lastIdx = beats.length - 1;
  const quizIdx = beats.findIndex((b) => b.kind === "quiz");
  if (want.has("quiz") && quizIdx >= 0 && sceneAt(quizIdx)) {
    const c = sceneAt(quizIdx);
    add("quiz", c.start + 0.2, c.dur - 0.2, { text: beats[quizIdx].title, options: beats[quizIdx].options });
  }
  // The comment call takes the last beat; the follow call gets the very end when the last beat is long enough for both.
  const lastScene = sceneAt(lastIdx);
  const followRoom = want.has("follow") && lastScene && lastScene.dur >= 6.2;
  if (want.has("comment") && lastScene) {
    const c = lastScene;
    const from = Math.max(c.start, c.start + c.dur * 0.25);
    const until = followRoom ? total - 2.6 - 0.35 : total;
    add("comment", from, Math.max(2.4, until - from), { text: o.question });
  }
  if (want.has("follow")) add("follow", Math.max(0, total - 2.6), 2.6);
  // The first payoff after the intro: the hook's key move is shown again in the main line or the trap.
  if (want.has("like")) {
    const hook = beats[0];
    const key = beats.findIndex((b, i) => i > 1 && hook.moves.length > 0 && b.fen === hook.fen && b.moves[0] === hook.moves[0]);
    const pay = key >= 0 ? key : beats.findIndex((b, i) => i > 1 && b.badge === "brilliant");
    const c = sceneAt(pay >= 0 ? pay : Math.min(beats.length - 1, 3));
    if (c) add("like", c.start + Math.min(c.dur * 0.6, (c.steps[c.steps.length - 1]?.t1 ?? 0.8) + 0.3), 2.6);
  }
  // The way to the site: where the lesson has been told and before the question, so the viewer leaves with a reason.
  if (want.has("site")) {
    const c = sceneAt(Math.max(0, lastIdx - 1));
    if (c) add("site", c.start + Math.min(0.4, c.dur * 0.2), 3.2);
  }
  if (want.has("save")) {
    const c = sceneAt(Math.max(0, lastIdx - 1));
    if (c) add("save", c.start + 0.3, 2.4);
  }
  if (want.has("point")) add("point", total * 0.4, 2.6, { options: ["like"] });
  return out.sort((a, b) => a.at - b.at);
}

// ---------- plans from other sources ----------

/** A plan from moves played on the board (with side variations): explanations from the studio, the creator edits them. */
export function planFromTree(tree: GameTree, name: string, side: Side, l: Lang): LessonPlan {
  const main: PlanBeat[] = [];
  const chess = new Chess(tree.startFen);
  // One beat per move pair, except that the key move stands alone (so the hook and quiz can point at it).
  let i = 0;
  while (i < tree.main.length) {
    // A beat never spans a branch point either, so each variation starts exactly where it leaves the main line.
    const splits = i + 1 === tree.keyPly || tree.variations.some((v) => v.from === i + 1);
    const take = i === tree.keyPly || splits || i + 1 >= tree.main.length ? 1 : 2;
    const sans = tree.main.slice(i, i + take);
    const says: string[] = [];
    const arrows: string[] = [];
    let badge: Badge = "";
    sans.forEach((san, k) => {
      const ins = explainMove(chess.fen(), san, i + k);
      chess.move(san);
      says.push(ins.text.replace(/\*/g, ""));
      for (const a of ins.arrows) if (arrows.length < 2) arrows.push(`${a.from}-${a.to} ${a.tone}`);
      if (i + k === tree.keyPly) badge = "brilliant";
    });
    main.push({ moves: sans.join(" "), say: says.join(" "), arrows, badge });
    i += take;
  }
  // A variation branching at ply p starts after the beats that cover plies before p.
  const beatAt = (ply: number) => {
    let covered = 0;
    for (let k = 0; k < main.length; k++) {
      if (covered >= ply) return k;
      covered += main[k].moves.split(" ").length;
    }
    return main.length;
  };
  const variations: PlanVariation[] = tree.variations.map((v, vi) => {
    const from = beatAt(v.from);
    const base = new Chess(tree.startFen);
    for (const s of tree.main.slice(0, v.from)) base.move(s);
    // Two half-moves per beat, like the main line: one move and its answer are said in one breath.
    const beats: PlanBeat[] = [];
    for (let k = 0; k < v.moves.length; k += 2) {
      const sans = v.moves.slice(k, k + 2);
      const says: string[] = [];
      const arrows: string[] = [];
      sans.forEach((san, j) => {
        const ins = explainMove(base.fen(), san, v.from + k + j);
        base.move(san);
        says.push(ins.text.replace(/\*/g, ""));
        for (const a of ins.arrows) if (arrows.length < 2) arrows.push(`${a.from}-${a.to} ${a.tone}`);
      });
      beats.push({ moves: sans.join(" "), say: says.join(" "), arrows });
    }
    return { from, title: tr(l, "Variante {n}", { n: vi + 1 }), kind: "other", beats };
  });
  const keyBeat = tree.keyPly >= 0 ? beatAt(tree.keyPly) : -1;
  const n = name.trim() || tr(l, "diese Eröffnung");
  return {
    id: newId("plan"),
    name: n,
    side,
    hookTitle: keyBeat >= 0 ? tr(l, "Kennst du diesen *Zug*?") : tr(l, "{name} in einer Minute", { name: n }),
    hookSay: keyBeat >= 0 ? tr(l, "Dieser eine Zug entscheidet die ganze Partie. Pass genau auf.") : tr(l, "Das musst du über {name} wissen.", { name: n }),
    intro: tr(l, "{name}. Von Anfang an.", { name: n }),
    main,
    variations,
    climax: keyBeat >= 0 && keyBeat < main.length ? { main: keyBeat } : null,
    takeaway: "",
    question: tr(l, "Spielst du diese Eröffnung?"),
  };
}

/** The prompt for an AI chat that writes a lesson plan in the format above. */
export function lessonPrompt(topic: string, l: Lang, side: Side | "auto"): string {
  const lang = l === "en" ? t("Englisch") : t("Deutsch");
  return t(
    "Du schreibst den Plan für ein Schach-Lernvideo von etwa 60 Sekunden (TikTok, Hochformat). Ich spreche den Text selbst ein, das Studio bewegt die Figuren dazu.\n\nTHEMA: {topic}\nSEITE: {side}\nSPRACHE der Sätze: {lang}\n\nREGELN\n- Nur echte Theorie und echte Fallen. Jeder Zug muss legal sein, ein Matt muss wirklich Matt sein. Keine erfundenen Namen oder Zahlen.\n- Ein Schritt = ein Satz zum Vorlesen (höchstens 20 Wörter) und 1 bis 3 Halbzüge. Nenn Figur und Feld beim Namen, keine Notation im Satz.\n- Hauptlinie 6 bis 10 Schritte. Dazu höchstens 2 Varianten (die Falle oder die beste Alternative), je 1 bis 6 Schritte.\n- Der Hook ist der Höhepunkt zuerst: eine kurze, freche Zeile, die neugierig macht, ohne die Lösung zu verraten.\n- Züge in englischer Standard-Notation (N, B, R, Q, K), von der Stellung davor aus.\n\nANTWORTE NUR MIT DIESEM JSON:\n```json\n{\n  \"name\": \"Name der Eröffnung oder Falle\",\n  \"side\": \"white\",\n  \"hookTitle\": \"Kurze Zeile fürs Bild, *Schlüsselwort* in Sternen\",\n  \"hookSay\": \"Was im Hook gesagt wird\",\n  \"intro\": \"Ein Satz, wenn das Brett auf den Anfang springt\",\n  \"main\": [{ \"moves\": \"e4 e5\", \"say\": \"Satz\", \"arrows\": [\"c4-f7 bad\"], \"badge\": \"best\" }],\n  \"variations\": [{ \"from\": 6, \"title\": \"Und wenn Schwarz ... spielt?\", \"kind\": \"trap\", \"beats\": [{ \"moves\": \"Nxd5\", \"say\": \"Satz\", \"badge\": \"mistake\" }] }],\n  \"climax\": { \"variation\": 0, \"beat\": 1 },\n  \"takeaway\": \"Merksatz, höchstens 70 Zeichen\",\n  \"question\": \"Frage für die Kommentare\",\n  \"quiz\": { \"after\": 6, \"question\": \"Was spielt Schwarz jetzt?\", \"options\": [\"Nxd5\", \"Na5\"], \"answer\": 1 }\n}\n```\n\"from\" = wie viele Schritte der Hauptlinie vor der Variante gespielt sind. \"climax\" zeigt auf den Schritt, den der Hook vorab zeigt ({ \"main\": 9 } oder { \"variation\": 0, \"beat\": 1 }). \"badge\": brilliant, best, good, book, inaccuracy, mistake, blunder. Pfeil-Farben: bad, good, idea.",
    { topic: topic.trim() || t("eine bekannte Eröffnungsfalle für Spieler bis 1500 Elo"), side: side === "auto" ? t("du entscheidest") : side === "white" ? t("Weiß") : t("Schwarz"), lang },
  );
}

type Obj = Record<string, unknown>;
const str = (v: unknown, max = 300) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const BADGES = new Set(["brilliant", "great", "best", "excellent", "good", "book", "inaccuracy", "mistake", "miss", "blunder"]);

function beatFrom(x: unknown): PlanBeat | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Obj;
  const moves = str(o.moves ?? o.zuege ?? o.zug, 80);
  const say = str(o.say ?? o.sagen ?? o.text, 300);
  if (!moves && !say) return null;
  const badge = str(o.badge ?? o.bewertung, 20).toLowerCase();
  return {
    moves,
    say,
    arrows: list(o.arrows ?? o.pfeile).map((a) => String(a)).slice(0, 4),
    marks: list(o.marks ?? o.markierungen).map((a) => String(a)).slice(0, 4),
    ...(BADGES.has(badge) ? { badge: badge as Badge } : {}),
  };
}

/** Reads a lesson plan from an AI answer (JSON, also inside a code fence). Moves are checked when the script is built. */
export function planFromAnswer(answer: string): { plan: LessonPlan | null; error?: string } {
  let root: Obj;
  try {
    root = extractJson(answer) as Obj;
  } catch (e) {
    return { plan: null, error: e instanceof Error ? e.message : String(e) };
  }
  const main = list(root.main ?? root.haupt ?? root.hauptlinie).map(beatFrom).filter((b): b is PlanBeat => !!b);
  if (!main.length) return { plan: null, error: t("Im JSON fehlt die Hauptlinie (\"main\").") };
  const variations: PlanVariation[] = list(root.variations ?? root.varianten)
    .map((v) => (v && typeof v === "object" ? (v as Obj) : null))
    .filter((v): v is Obj => !!v)
    .slice(0, 3)
    .map((v) => ({
      from: Math.max(0, Math.min(main.length, Math.round(Number(v.from ?? v.nach) || 0))),
      title: str(v.title ?? v.titel, 80),
      kind: str(v.kind ?? v.art) === "trap" || str(v.kind ?? v.art) === "falle" ? ("trap" as const) : ("other" as const),
      beats: list(v.beats ?? v.schritte).map(beatFrom).filter((b): b is PlanBeat => !!b),
    }))
    .filter((v) => v.beats.length);
  const c = (root.climax ?? root.hoehepunkt) as Obj | undefined;
  let climax: Climax = null;
  if (c && typeof c === "object") {
    if (typeof c.main === "number" && main[c.main]) climax = { main: c.main };
    else if (typeof c.variation === "number" && typeof c.beat === "number" && variations[c.variation]?.beats[c.beat]) climax = { variation: c.variation, beat: c.beat };
  }
  const q = root.quiz as Obj | undefined;
  const quiz =
    q && typeof q === "object" && list(q.options).length >= 2
      ? { after: Math.max(0, Math.min(main.length - 1, Math.round(Number(q.after) || 0))), question: str(q.question ?? q.frage, 100), options: list(q.options).map((x) => String(x)).slice(0, 3), answer: Math.round(Number(q.answer) || 0) }
      : undefined;
  const side = str(root.side ?? root.seite).toLowerCase();
  return {
    plan: {
      id: newId("plan"),
      name: str(root.name, 80) || t("Lernvideo"),
      side: side === "black" || side === "schwarz" ? "black" : "white",
      hookTitle: str(root.hookTitle ?? root.hook, 80),
      hookSay: str(root.hookSay ?? root.hooksagen, 300),
      intro: str(root.intro, 300),
      main,
      variations,
      climax,
      takeaway: str(root.takeaway ?? root.merksatz, 120),
      question: str(root.question ?? root.frage, 120),
      ...(quiz ? { quiz } : {}),
    },
  };
}

// ---------- the speaking sheet ----------

/** The script as a text to read from (or to record in another app): one numbered line per beat with its time. */
export function speakingSheet(beats: Beat[], timings: BeatTiming[]): string {
  let at = 0;
  return beats
    .map((b, i) => {
      const from = at;
      at += timings[i]?.dur ?? 0;
      const mm = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
      return `${i + 1}. [${mm(from)}] ${b.say}`;
    })
    .join("\n");
}
