// Turns a game from a PGN file into a studio project for a commented game
// video: one scene per half-move (so every move can get its own hold, text and
// timing for a voice-over), the annotator's side lines played out and taken
// back, comments as speaker notes or subtitles, move symbols as badges,
// [%cal]/[%csl] drawings as arrows and marks, an intro card from the tags and
// chapters by game phase. Pure, so it is tested without a browser.
import { Chess, type Move } from "chess.js";

import {
  BADGE_FROM_SYMBOL,
  DEFAULT_VIDEO,
  movesLabel,
  newId,
  scene,
  styleFromTheme,
  type Badge,
  type BoardView,
  type Format,
  type Scene,
  type Side,
  type StudioProject,
  type ThemeId,
} from "./model";
import { gameInfo, NAG_TEXT, type GameInfo, type PgnGame, type PgnMove } from "./pgnGame";
import { leadSeconds } from "./leadIn";
import { t } from "../../i18n";

export type GameFormat = "lesson" | "portrait" | "feed" | "square";
export const GAME_FORMATS: GameFormat[] = ["lesson", "portrait", "feed", "square"];
const FORMAT_OF: Record<GameFormat, Format> = { lesson: "16:9", portrait: "9:16", feed: "4:5", square: "1:1" };

export type CommentUse = "speech" | "subtitle" | "both" | "off";
export type VariationUse = "off" | "main" | "all";

export interface GameVideoOptions {
  format: GameFormat;
  view: BoardView;
  theme: ThemeId;
  perspective: Side;
  /** First and last full move shown (0 = to the end). */
  from: number;
  to: number;
  /** Play the moves before `from` in one quick run from the starting position. */
  runUp: boolean;
  /** Seconds each half-move stays (the time to speak over it). */
  hold: number;
  /** Moves up to this full move go by quickly (known opening); 0 = none. */
  quickUntil: number;
  quickHold: number;
  /** Extra seconds on moves the annotator commented. */
  commentExtra: number;
  comments: CommentUse;
  variations: VariationUse;
  /** Longest side line played out, in half-moves. */
  variationPlies: number;
  /** Move symbols (!, ??) as the analysis page's badges. */
  badges: boolean;
  /** [%cal] arrows and [%csl] squares from the file. */
  drawings: boolean;
  intro: boolean;
  /** A last scene with the result over the final position. */
  result: boolean;
  /** Chapters by phase (opening, middlegame, endgame) for the lesson look. */
  chapters: boolean;
  nameplates: boolean;
  clocks: boolean;
  /** Short board sounds for every move (the voice carries the video, so music is off). */
  sounds: boolean;
}

export function defaultGameOptions(game?: PgnGame): GameVideoOptions {
  const plies = game?.moves.length ?? 0;
  return {
    format: "lesson",
    view: "2d",
    // i18n: theme id
    theme: "turnier",
    perspective: "white",
    from: 1,
    to: 0,
    runUp: true,
    hold: 3,
    quickUntil: plies > 30 ? 6 : 0,
    quickHold: 0.9,
    commentExtra: 2,
    comments: "speech",
    variations: "main",
    variationPlies: 8,
    badges: true,
    drawings: true,
    intro: true,
    result: true,
    chapters: true,
    nameplates: true,
    clocks: !!game?.moves.some((m) => m.clock),
    sounds: true,
  };
}

/** Last full move of a game. */
export const lastMoveNo = (g: PgnGame): number => (g.moves.length ? g.moves[g.moves.length - 1].moveNo : 1);

/** "Magnus Carlsen – Viswanathan Anand": the title of the video and its intro card. */
export function gameTitle(info: GameInfo): string {
  const w = info.white || t("Weiß");
  const b = info.black || t("Schwarz");
  return `${w} – ${b}`;
}

/** "World Championship · Chennai 2013 · Round 6": the line under the title. */
export function gameSubtitle(info: GameInfo): string {
  const place = [info.site && !info.event.includes(info.site) ? info.site : "", info.year].filter(Boolean).join(" ");
  const round = info.round && info.round !== "-" ? t("Runde {0}", { 0: info.round }) : "";
  return [info.event, place, round].filter(Boolean).join(" · ");
}

/** The result as a viewer reads it. */
export function resultText(info: GameInfo): string {
  const w = info.white || t("Weiß");
  const b = info.black || t("Schwarz");
  if (info.result === "1-0") return t("{0} gewinnt", { 0: w });
  if (info.result === "0-1") return t("{0} gewinnt", { 0: b });
  if (info.result === "1/2-1/2") return t("Remis");
  return "";
}

const VALUE: Record<string, number> = { n: 3, b: 3, r: 5, q: 9 };

/** Pieces other than pawns and kings on the board, in pawns: 62 at the start. */
function material(fen: string): number {
  let sum = 0;
  for (const ch of fen.split(" ")[0]) sum += VALUE[ch.toLowerCase()] ?? 0;
  return sum;
}

export type Phase = "opening" | "middlegame" | "endgame";
/** Rough phase of a position: the endgame when little material is left, the opening for the first ten moves. */
export function phaseOf(fen: string, moveNo: number): Phase {
  if (material(fen) <= 26) return "endgame";
  return moveNo <= 10 ? "opening" : "middlegame";
}
const PHASE_LABEL: Record<Phase, () => string> = { opening: () => t("Eröffnung"), middlegame: () => t("Mittelspiel"), endgame: () => t("Endspiel") };

/** The badge a move's symbols stand for (the strongest one when there are several). */
export function badgeOf(nags: number[]): Badge {
  for (const n of [3, 4, 1, 2, 6, 5]) if (nags.includes(n)) return BADGE_FROM_SYMBOL[NAG_TEXT[n]] ?? "";
  return "";
}

const moveOf = (m: PgnMove): Move => new Chess(m.fenBefore).move(m.san);

/** The annotator's comment with the evaluation symbols written next to it ("±"). */
function commentText(m: PgnMove): string {
  const evals = m.nags.filter((n) => n > 6 && NAG_TEXT[n]).map((n) => NAG_TEXT[n]);
  return [m.comment, evals.join(" ")].filter(Boolean).join(" ");
}

function moveScene(m: PgnMove, o: GameVideoOptions, quick: boolean, clocks: [string, string] | undefined, extra: Partial<Scene> = {}): Scene {
  const words = o.comments === "off" ? "" : commentText(m);
  const said = words && (o.comments === "speech" || o.comments === "both") ? words : "";
  const shown = words && (o.comments === "subtitle" || o.comments === "both") ? words : "";
  const hold = quick ? o.quickHold : o.hold + (words ? o.commentExtra : 0);
  return scene({
    moves: movesLabel([moveOf(m)], m.fenBefore),
    duration: hold,
    // A quick move plays at its natural pace squeezed into the short hold.
    squeeze: quick,
    camera: o.perspective === "black" ? "black" : "white",
    text: shown,
    speech: said,
    badge: o.badges ? badgeOf(m.nags) : "",
    arrows: o.drawings ? m.arrows.slice(0, 12) : [],
    marks: o.drawings ? m.marks.slice(0, 16) : [],
    ...(clocks ? { clocks } : {}),
    ...extra,
  });
}

/** Scenes of one side line: jump to the position before the move it replaces, play it, nested lines inside when wanted. */
function variationScenes(line: PgnMove[], o: GameVideoOptions, depth: number, budget: { left: number }): Scene[] {
  const out: Scene[] = [];
  const moves = line.slice(0, o.variationPlies);
  moves.forEach((m, i) => {
    if (budget.left <= 0) return;
    budget.left--;
    out.push(
      moveScene(m, o, false, undefined, {
        // The first move of the line starts from the position before the move it replaces.
        ...(i === 0 ? { fen: m.fenBefore } : {}),
        label: depth > 1 ? t("Untervariante") : t("Variante"),
        duration: o.hold * 0.8 + (m.comment ? o.commentExtra : 0),
      }),
    );
    if (o.variations === "all" && depth < 2) for (const sub of m.variations) out.push(...variationScenes(sub, o, depth + 1, budget));
  });
  if (out.length && line.length > moves.length) out[out.length - 1].text ||= "…";
  return out;
}

/** Clocks of both sides after each main-line move: a clock stays at its last value while the other side moves. */
function clocksAlong(moves: PgnMove[]): ([string, string] | undefined)[] {
  let w = "";
  let b = "";
  return moves.map((m) => {
    if (m.clock) {
      if (m.color === "w") w = m.clock;
      else b = m.clock;
    }
    return w || b ? [w, b] : undefined;
  });
}

export function buildGameProject(game: PgnGame, options: GameVideoOptions): StudioProject {
  const o = options;
  const info = gameInfo(game);
  const lesson = o.format === "lesson";
  const all = game.moves;
  const fromIdx = Math.max(0, all.findIndex((m) => m.moveNo >= o.from));
  const lastIdx = o.to > 0 ? all.reduce((acc, m, i) => (m.moveNo <= o.to ? i : acc), fromIdx - 1) : all.length - 1;
  const shown = all.slice(fromIdx, lastIdx + 1);
  const startFen = game.startFen;
  const firstFen = shown[0]?.fenBefore ?? (all.length ? all[all.length - 1].fenAfter : startFen);
  const clocks = o.clocks ? clocksAlong(all) : [];
  const scenes: Scene[] = [];
  const camera = o.perspective === "black" ? "black" : "white";

  if (o.intro) {
    const sub = gameSubtitle(info);
    const opening = [info.eco, info.opening].filter(Boolean).join(" ");
    scenes.push(
      scene({
        card: "intro",
        title: gameTitle(info),
        // The event on the small line above the title, place, round and opening under it.
        label: [info.event, info.year].filter(Boolean).join(" ") || sub,
        text: lesson ? [[info.site, info.round ? t("Runde {0}", { 0: info.round }) : ""].filter(Boolean).join(" · "), opening].filter(Boolean).join(" · ") : opening,
        speech: game.intro,
        duration: 4.5,
        camera,
        fen: firstFen,
      }),
    );
  }
  // Moves before the chosen start: played quickly from the starting position, so the viewer sees how the position came about.
  if (fromIdx > 0 && o.runUp) {
    const chess = new Chess(startFen);
    const played = all.slice(0, fromIdx).map((m) => chess.move(m.san));
    scenes.push(
      scene({ moves: movesLabel(played, startFen), fen: startFen, duration: leadSeconds(Math.min(played.length, 40)), squeeze: true, leadIn: true, camera, tempo: 1.6, text: "", speech: game.intro && !o.intro ? game.intro : "" }),
    );
  }
  const budget = { left: 260 };
  let phase: Phase | null = null;
  let afterLine = false;
  let chapter = 0;
  shown.forEach((m, k) => {
    const i = fromIdx + k;
    const quick = o.quickUntil > 0 && m.moveNo <= o.quickUntil && !m.comment && !m.variations.length;
    const extra: Partial<Scene> = {};
    // After a side line the main line jumps back to where it left off.
    if (afterLine) extra.fen = m.fenBefore;
    afterLine = false;
    if (k === 0 && !(fromIdx > 0 && o.runUp)) extra.fen = m.fenBefore;
    if (lesson && o.chapters) {
      const ph = phaseOf(m.fenAfter, m.moveNo);
      // Phases only move forward: a trade back into "middlegame" material does not start a new chapter.
      const order: Phase[] = ["opening", "middlegame", "endgame"];
      if (phase === null || order.indexOf(ph) > order.indexOf(phase)) {
        phase = ph;
        chapter++;
        extra.label = t("Kapitel {n}: {name}", { n: chapter, name: ph === "opening" && info.opening ? info.opening : PHASE_LABEL[ph]() });
      }
    }
    scenes.push(moveScene(m, o, quick, clocks[i], extra));
    if (o.variations !== "off")
      for (const line of m.variations) {
        const side = budget.left > 0 ? variationScenes(line, o, 1, budget) : [];
        if (side.length) afterLine = true;
        scenes.push(...side);
      }
  });
  if (o.result && (info.result === "1-0" || info.result === "0-1" || info.result === "1/2-1/2") && lastIdx === all.length - 1) {
    const last = all[all.length - 1];
    scenes.push(
      scene({
        title: `${info.result.replace("1/2-1/2", "½–½").replace("-", "–")}`,
        text: resultText(info),
        duration: 4,
        camera,
        ...(afterLine && last ? { fen: last.fenAfter } : {}),
        ...(last && clocks[all.length - 1] ? { clocks: clocks[all.length - 1] } : {}),
      }),
    );
  }
  if (!scenes.length) scenes.push(scene({ fen: firstFen, title: gameTitle(info) }));

  const format = FORMAT_OF[o.format];
  const name = [gameTitle(info), info.year].filter(Boolean).join(", ");
  const style = styleFromTheme(o.theme, { view: o.view, environment: "void", coords: true, titleFont: lesson ? "serif" : "sans" });
  return {
    id: newId("p"),
    name: name.slice(0, 80),
    startFen,
    scenes,
    style,
    video: {
      ...DEFAULT_VIDEO,
      format,
      platform: lesson ? "youtube" : o.format === "portrait" ? "tiktok" : "reels",
      lesson,
      perspective: o.perspective,
      // Players who know the game read notation: no spelling out, no move words, no coach orb.
      spellMoves: false,
      plainMoves: false,
      lucena: false,
      introFly: false,
      // The speaker carries the video; music can be switched on in the sound tab.
      music: "none",
      sound: o.sounds,
      nameplates: o.nameplates,
      clocks: o.clocks,
      fromStart: fromIdx > 0 && o.runUp,
      lessonChapters: o.chapters,
    },
    updatedAt: Date.now(),
    game: all.map((m) => m.san).join(" "),
    players: info,
  };
}
