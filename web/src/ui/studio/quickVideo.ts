// "Schnellvideo": a one-minute teaching video about an opening in a few taps. The
// studio picks the lines, plays each one calmly (two moves, then a spoken beat),
// jumps back to the position where a line branches off instead of repeating the
// shared start, ends every line on its idea, asks the viewers a question and closes
// with a creative like / comment / save call-out and a teaser for the next opening.
// Every scene carries a short script line (`speech`): it is the teleprompter text for
// the voice-over and the floor for the scene length, so the video is timed to be said.
// Tim's video rules are built in: no emoji, no pinned headline, calm hard-cut look.
// Pure and tested; the dialog (QuickVideo.tsx) only asks and hands the answers here.
import { Chess } from "chess.js";

import { OPENING_LIBRARY, type LibraryOpening } from "../../domain/training/library";
import { t } from "../../i18n";
import { explainMove, sentences } from "./wizard";
import { newTextOverlay } from "./overlays";
import { compile } from "./timeline";
import { DEFAULT_VIDEO, FORMAT_SIZE, movesLabel, newId, scene, START_FEN, styleFromTheme, type Format, type Overlay, type Scene, type Side, type StudioProject } from "./model";

export type QuickPace = "relaxed" | "normal" | "brisk";
export type QuickLook = "clean" | "show";
export type QuickAsk = "comment" | "follow" | "save";
export const QUICK_LENGTHS = [30, 45, 60, 90] as const;
export type QuickLength = (typeof QUICK_LENGTHS)[number];

export interface QuickOptions {
  openingKey: string;
  /** Indices into the opening's lines, in the order they are shown. */
  lines: number[];
  length: QuickLength;
  pace: QuickPace;
  look: QuickLook;
  /** Hook line; empty = the first suggestion. */
  hook: string;
  /** Like / comment / save call-out, a poll and the end card. */
  engage: boolean;
  /** What the end card asks for. */
  ask: QuickAsk;
  format: Format;
  /** Subtitles under the board (needed when nobody speaks). */
  subtitles: boolean;
  /** The video will get a voice-over: music stays low under it. */
  voice: boolean;
}

export const quickOpening = (key: string): LibraryOpening | undefined => OPENING_LIBRARY.find((o) => o.key === key);

/** Moves of a library line as SAN tokens. */
export const lineMoves = (l: { moves: string }): string[] => l.moves.split(" ").filter(Boolean);

/** The first `count` lines of an opening: the library lists the main line first, then the sidelines. */
export function defaultLines(o: LibraryOpening, count = 3): number[] {
  return o.lines.slice(0, Math.max(1, count)).map((_l, i) => i);
}

export function defaultQuickOptions(openingKey: string, voice = true): QuickOptions {
  const o = quickOpening(openingKey) ?? OPENING_LIBRARY[0];
  return { openingKey: o.key, lines: defaultLines(o, 3), length: 60, pace: "normal", look: "clean", hook: "", engage: true, ask: "comment", format: "9:16", subtitles: !voice, voice };
}

const DAY = 86_400_000;
export const QUICK_USED_KEY = "schach.studio.quick.used";

/** Today's suggestion for a daily post: the first opening (in a day-shifted order) that was not made yet. */
export function todaysOpening(used: string[], now = Date.now()): LibraryOpening {
  const n = OPENING_LIBRARY.length;
  const shift = Math.floor(now / DAY) % n;
  for (let i = 0; i < n; i++) {
    const o = OPENING_LIBRARY[(shift + i) % n];
    if (!used.includes(o.key)) return o;
  }
  return OPENING_LIBRARY[shift];
}

/** The opening to tease at the end ("Next: ..."): the one after this in the library that is not made yet. */
export function teaserOpening(key: string, used: string[]): LibraryOpening {
  const n = OPENING_LIBRARY.length;
  const at = Math.max(0, OPENING_LIBRARY.findIndex((o) => o.key === key));
  for (let i = 1; i < n; i++) {
    const o = OPENING_LIBRARY[(at + i) % n];
    if (!used.includes(o.key)) return o;
  }
  return OPENING_LIBRARY[(at + 1) % n];
}

/** Opening lines for the first second. No claims about numbers or other players, no emoji. */
export function quickHooks(name: string, lines: number, seconds: number): string[] {
  return [t("{name} in {seconds} Sekunden", { name, seconds }), t("{name}: {count} Varianten, die du kennen solltest", { name, count: lines }), t("{name}: Kennst du alle {count} Varianten?", { name, count: lines })];
}

const stripStars = (s: string) => s.replace(/\*/g, "");

/** Common start of two move lists. */
function commonStart(a: string[], b: string[]): number {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
}

const PACE_HOLD: Record<QuickPace, number> = { relaxed: 3.4, normal: 2.8, brisk: 2.2 };
const PACE_TEMPO: Record<QuickPace, number> = { relaxed: 0.85, normal: 1, brisk: 1.2 };
const MAX_CHUNKS = 8;

interface LinePlan {
  index: number;
  name: string;
  moves: string[];
  /** Ply the line starts to be shown from: after the part earlier lines already showed. */
  from: number;
  plan: string;
}

function linePlans(o: LibraryOpening, picks: number[]): LinePlan[] {
  const shown: string[][] = [];
  const out: LinePlan[] = [];
  for (const index of picks) {
    const l = o.lines[index];
    if (!l) continue;
    const moves = lineMoves(l);
    let from = 0;
    for (const prev of shown) from = Math.max(from, commonStart(prev, moves));
    // A line that is only a shorter copy of one already shown has nothing new.
    if (from >= moves.length) continue;
    shown.push(moves);
    out.push({ index, name: l.name, moves, from, plan: l.plan ?? "" });
  }
  return out;
}

/** Plies of the k-th chunk: the first chunk of a line that starts on Black's move is one ply, then whole moves. */
function chunkSizes(from: number, total: number, chunks: number): number[] {
  const sizes: number[] = [];
  let at = from;
  for (let k = 0; k < chunks && at < total; k++) {
    const size = Math.min(k === 0 && at % 2 === 1 ? 1 : 2, total - at);
    sizes.push(size);
    at += size;
  }
  return sizes;
}

const SIDE_OF: Record<string, Side> = { white: "white", black: "black" };

function buildScenes(o: LibraryOpening, opts: QuickOptions, plans: LinePlan[], chunks: number[], ideas: number, hook: string, used: string[]): { scenes: Scene[]; overlays: Overlay[] } {
  const scenes: Scene[] = [];
  const overlays: Overlay[] = [];
  const hold = PACE_HOLD[opts.pace];
  const show = opts.look === "show";

  scenes.push(
    scene({
      card: "intro",
      title: hook,
      text: o.name,
      speech: stripStars(hook),
      duration: 2.4,
      camera: show ? "corner" : "white",
      orbit: show ? 4 : 0,
      mood: "wow",
    }),
  );

  plans.forEach((lp, li) => {
    const sizes = chunkSizes(lp.from, lp.moves.length, chunks[li] ?? 2);
    const board = new Chess();
    for (const san of lp.moves.slice(0, lp.from)) board.move(san);
    let ply = lp.from;
    sizes.forEach((size, k) => {
      const fenBefore = board.fen();
      const san = lp.moves.slice(ply, ply + size);
      const played = new Chess(fenBefore);
      const ms = san.map((s) => played.move(s));
      const walk = new Chess(fenBefore);
      const insights = san.map((s, j) => {
        const ins = explainMove(walk.fen(), s, ply + j);
        walk.move(s);
        return ins;
      });
      const last = insights[insights.length - 1];
      // The very first beat names both opening moves; later beats speak about the move that was just answered.
      const spoken = li === 0 && k === 0 ? insights.map((i) => stripStars(i.text)).join(" ") : stripStars(last.text);
      const first = k === 0;
      const intro = first && li > 0 ? t("Gleicher Start, aber jetzt {name}.", { name: lp.name }) : "";
      scenes.push(
        scene({
          moves: movesLabel(ms, fenBefore),
          // Later lines start from the position where they branch off (no repeated start); the first line starts on the board as it is.
          fen: first && (lp.from > 0 || li > 0) ? fenBefore : "",
          // A long name would wrap to two lines and push the move pill onto the board: it goes into the label chip instead.
          label: first ? (lp.name.length > 18 ? `${t("Variante {n}", { n: li + 1 })}: ${lp.name}` : t("Variante {n}", { n: li + 1 })) : "",
          title: first && lp.name.length <= 18 ? lp.name : "",
          text: last.text,
          speech: [intro, spoken].filter(Boolean).join(" "),
          duration: hold,
          arrows: last.arrows,
          marks: last.marks,
          camera: show ? (k % 2 ? "corner" : "white") : "white",
          focus: show && k % 2 === 1,
          mood: "think",
          badge: "book",
        }),
      );
      for (const s of san) board.move(s);
      ply += size;
    });
    // The idea of the line: what both sides are going for. Two sentences at most, so it can be said in about ten seconds.
    const idea = sentences(lp.plan).slice(0, ideas);
    if (idea.length) {
      const planScene = scene({ label: t("Die Idee"), text: idea.join(" | "), speech: stripStars(idea.join(" ")), duration: hold, camera: show ? "corner" : "white", mood: "happy", takeaway: "" });
      scenes.push(planScene);
      // First idea beat: the creative like / comment / save call-out slides up while the viewer is hooked.
      // It sits on the resting board like a sticker: below the board the subtitles live, and the apps' buttons own the edges.
      if (opts.engage && li === 0) overlays.push({ ...newTextOverlay("engage", planScene.id, ...FORMAT_SIZE[opts.format], t("Gefällt dir die Variante?"), t("Kommentieren und speichern")), y: opts.format === "9:16" ? 0.46 : 0.5, delay: 0.7 });
    }
  });

  const names = plans.map((p) => p.name);
  if (opts.engage && plans.length >= 2) {
    const letters = ["A", "B", "C", "D"];
    scenes.push(
      scene({
        card: "poll",
        fen: START_FEN,
        title: t("Welche Variante spielst du?"),
        text: t("Schreib den Buchstaben in die Kommentare"),
        options: names.slice(0, 4).map((n, i) => `${letters[i]}) ${n}`),
        speech: t("Welche Variante spielst du? Schreib es in die Kommentare."),
        countdown: 3,
        duration: 4.5,
        camera: "top",
        mood: "think",
      }),
    );
  }

  const teaser = teaserOpening(opts.openingKey, used);
  const ask: Record<QuickAsk, { title: string; text: string; speech: string }> = {
    comment: { title: t("Welche Variante spielst du?"), text: t("Schreib sie in die *Kommentare*"), speech: t("Welche Variante spielst du? Schreib sie in die Kommentare.") },
    follow: { title: t("Folge für die nächste Eröffnung"), text: t("Teil 2: *{name}*", { name: teaser.name }), speech: t("Folge mir für die nächste Eröffnung.") },
    save: { title: t("Speichern, bevor du es vergisst"), text: t("Dann hast du die *Varianten* immer parat"), speech: t("Speicher dir das Video, dann hast du die Varianten immer parat.") },
  };
  const end = ask[opts.ask];
  const outro = scene({ card: "outro", title: end.title, text: end.text, speech: end.speech, duration: 4, camera: "corner", orbit: show ? 6 : 0, mood: "wow" });
  scenes.push(outro);
  if (opts.engage) overlays.push({ ...newTextOverlay("follow", outro.id, ...FORMAT_SIZE[opts.format], t("Folge für Teil 2"), teaser.name), delay: 0.5 });
  return { scenes, overlays };
}

/** Post text under the video: the hook, the lines, the question and hashtags (no emoji). */
export function quickPost(o: LibraryOpening, hook: string, names: string[]): string {
  const tag = o.name.toLowerCase().replace(/[^a-z0-9]+/g, "");
  return [hook, "", names.map((n, i) => `${i + 1}. ${n}`).join("\n"), "", t("Welche Variante spielst du? Schreib sie in die Kommentare."), "", `#chess #chessopenings #learnchess${tag ? ` #${tag}` : ""}`].join("\n");
}

function assemble(o: LibraryOpening, opts: QuickOptions, plans: LinePlan[], chunks: number[], ideas: number, hook: string, used: string[]): StudioProject {
  const { scenes, overlays } = buildScenes(o, opts, plans, chunks, ideas, hook, used);
  const show = opts.look === "show";
  // i18n: theme id
  const style = styleFromTheme(show ? "nova" : "turnier", { view: show ? "3d" : "2d", environment: show ? "podium" : "void", titleFont: "sans", coords: true });
  const side: Side = SIDE_OF[o.color] ?? "white";
  return {
    id: newId("p"),
    name: `${o.name} (${plans.length})`.slice(0, 80),
    startFen: START_FEN,
    scenes,
    style,
    video: {
      ...DEFAULT_VIDEO,
      format: opts.format,
      platform: opts.format === "16:9" ? "youtube" : "tiktok",
      perspective: side,
      tempo: PACE_TEMPO[opts.pace],
      // The speaker or the subtitles carry the lesson: no spelled-out notation under the board, no coach orb, no pinned headline.
      plainMoves: false,
      spellMoves: false,
      lucena: false,
      introFly: false,
      headline: "",
      music: "generated",
      musicVolume: opts.voice ? 0.18 : 0.45,
      subtitles: opts.subtitles ? "scenes" : "off",
    },
    updatedAt: Date.now(),
    post: quickPost(o, hook, plans.map((p) => p.name)),
    overlays,
  };
}

export interface QuickBuild {
  project: StudioProject;
  /** Length of the finished video in seconds. */
  seconds: number;
  /** Lines that made it into the video (a line that adds nothing new is left out). */
  lines: string[];
}

/**
 * Builds the video and fits its length: beats are added to the shortest line or taken from the longest until the compiled
 * length is within a few percent of the wish. Throws only for an unknown opening.
 */
export function buildQuickProject(opts: QuickOptions, used: string[] = []): QuickBuild {
  const o = quickOpening(opts.openingKey);
  if (!o) throw new Error(`unknown opening ${opts.openingKey}`);
  const all = linePlans(o, opts.lines.length ? opts.lines : defaultLines(o));
  const room = (lp: LinePlan) => Math.min(MAX_CHUNKS, chunkSizes(lp.from, lp.moves.length, 99).length);
  let plans = all;
  // Short videos say one sentence of each line's idea, long ones two.
  let ideas = opts.length >= 60 ? 2 : 1;
  const chunks = plans.map((lp) => Math.min(room(lp), 2));
  const hookOf = () => opts.hook.trim() || quickHooks(o.name, plans.length, opts.length)[0];
  const total = () => compile(assemble(o, opts, plans, chunks, ideas, hookOf(), used)).total;
  let seconds = total();
  for (let guard = 0; guard < 60; guard++) {
    if (seconds > opts.length * 1.05) {
      // Too long: fewer beats in the longest line, then one idea sentence, then one line less.
      const at = chunks.reduce((best, c, i) => (c > chunks[best] ? i : best), 0);
      if (chunks[at] > 1) chunks[at]--;
      else if (ideas > 1) ideas = 1;
      else if (plans.length > 1) {
        plans = plans.slice(0, -1);
        chunks.pop();
      } else break;
    } else if (seconds < opts.length * 0.86) {
      // Too short: one more beat for the line with the fewest, if any has room.
      const open = chunks.map((c, i) => ({ c, i })).filter((x) => x.c < room(plans[x.i]));
      if (!open.length) break;
      open.sort((a, b) => a.c - b.c || a.i - b.i);
      const before = [...chunks];
      chunks[open[0].i]++;
      const next = total();
      // A beat that overshoots the wish by more than it helped is taken back.
      if (next > opts.length * 1.05 && Math.abs(next - opts.length) > Math.abs(seconds - opts.length)) {
        chunks.splice(0, chunks.length, ...before);
        break;
      }
      seconds = next;
      continue;
    } else break;
    seconds = total();
  }
  const project = assemble(o, opts, plans, chunks, ideas, hookOf(), used);
  return { project, seconds: compile(project).total, lines: plans.map((p) => p.name) };
}

/** One line of the teleprompter: a scene and what to say over it. */
export interface PromptLine {
  sceneId: string;
  /** "Variante 1 · 1. e4 e5" style heading for the speaker. */
  heading: string;
  speech: string;
}

export function promptLines(project: StudioProject): PromptLine[] {
  return project.scenes
    .filter((s) => s.speech.trim())
    .map((s) => ({ sceneId: s.id, heading: [s.label || (s.card === "intro" ? t("Start") : s.card === "outro" ? t("Ende") : s.card === "poll" ? t("Umfrage") : ""), s.moves].filter(Boolean).join(" · "), speech: s.speech.trim() }));
}

/** New script text for a scene (the speaker edited it). */
export function setSpeech(project: StudioProject, sceneId: string, speech: string): StudioProject {
  return { ...project, scenes: project.scenes.map((s) => (s.id === sceneId ? { ...s, speech } : s)) };
}
