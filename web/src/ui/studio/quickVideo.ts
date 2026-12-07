// "Schnellvideo" from the opening library: today's opening for a daily post, the lines to show, and the lesson plan
// that the quick video dialog (QuickLesson.tsx) records and builds like any other lesson. Later lines branch off where
// they leave the main line instead of repeating the shared start; every beat gets a sentence to say.
// Pure and tested.
import { OPENING_LIBRARY, type LibraryOpening } from "../../domain/training/library";
import { tr } from "../../i18n";
import { START_FEN, type Side } from "./model";
import { planFromTree, type LessonPlan } from "./quickLesson";
import { sentences, type GameTree } from "./wizard";

type Lang = "de" | "en";

export const quickOpening = (key: string): LibraryOpening | undefined => OPENING_LIBRARY.find((o) => o.key === key);

/** Moves of a library line as SAN tokens. */
export const lineMoves = (l: { moves: string }): string[] => l.moves.split(" ").filter(Boolean);

/** The first `count` lines of an opening: the library lists the main line first, then the sidelines. */
export function defaultLines(o: LibraryOpening, count = 3): number[] {
  return o.lines.slice(0, Math.max(1, count)).map((_l, i) => i);
}

const DAY = 86_400_000;
export const QUICK_USED_KEY = "schach.studio.quick.used";

export function loadUsed(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(QUICK_USED_KEY) ?? "[]") as unknown;
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** Remembers that a video about this opening was made, so tomorrow's suggestion is a new one. */
export function markUsed(key: string): void {
  try {
    const list = [...loadUsed().filter((k) => k !== key), key];
    localStorage.setItem(QUICK_USED_KEY, JSON.stringify(list.slice(-200)));
  } catch {
    // storage blocked: the suggestion may repeat
  }
}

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

/** Common start of two move lists. */
function commonStart(a: string[], b: string[]): number {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
}

/** Cuts a sentence at a comma or a word so it fits `max` characters (a takeaway must stay one line on screen). */
function shorten(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const at = cut.lastIndexOf(", ");
  return (at > max * 0.5 ? cut.slice(0, at) : cut.slice(0, cut.lastIndexOf(" "))).replace(/[,;:\s]+$/, "");
}

/** Plies of the main line that are shown at least (five moves: enough to see the opening's shape in a minute). */
const MAIN_PLIES = 10;
/** The main line never grows past this, even when a sideline leaves it late. */
const MAIN_MAX = 16;
/** Plies of each sideline after it leaves the main line. */
const SIDE_PLIES = 4;

/**
 * The lesson plan of an opening: the first picked line is the main line (at least five moves, longer when a sideline
 * leaves it later), every further line is a variation from the ply where it leaves the main line. A sideline that does
 * not leave the shown main line, or only repeats it, is dropped. The hook names the number of lines (the climax is the
 * end of the main line), the takeaway is the opening's idea and the question asks which line the viewer plays.
 */
export function planFromOpening(o: LibraryOpening, picks: number[], l: Lang, next?: LibraryOpening): LessonPlan {
  const lines = picks.map((i) => o.lines[i]).filter((x): x is NonNullable<typeof x> => !!x);
  const first = lineMoves(lines[0] ?? o.lines[0]);
  const sides = lines.slice(1).map((line) => ({ line, moves: lineMoves(line), from: commonStart(first, lineMoves(line)) }));
  const latest = Math.max(0, ...sides.filter((s) => s.from < MAIN_MAX).map((s) => s.from));
  const main = first.slice(0, Math.min(first.length, MAIN_MAX, Math.max(MAIN_PLIES, latest)));
  const kept = sides.filter((s) => s.from <= main.length && s.from < s.moves.length).slice(0, 3);
  const tree: GameTree = { startFen: START_FEN, main, variations: kept.map((s) => ({ from: s.from, moves: s.moves.slice(s.from, s.from + SIDE_PLIES) })), keyPly: -1 };
  const side: Side = o.color === "black" ? "black" : "white";
  const plan = planFromTree(tree, o.name, side, l);
  const count = 1 + kept.length;
  const idea = (text?: string) => sentences(text ?? "")[0]?.replace(/\*/g, "") ?? "";
  return {
    ...plan,
    hookTitle: count > 1 ? tr(l, "{name}: *{count}* Varianten, die du kennen musst", { name: o.name, count }) : tr(l, "{name} in einer Minute", { name: o.name }),
    hookSay: count > 1 ? tr(l, "{name}: {count} Varianten, die du kennen musst. Bleib bis zum Ende.", { name: o.name, count }) : tr(l, "Das musst du über {name} wissen.", { name: o.name }),
    variations: plan.variations.map((v, i) => {
      const s = kept[i];
      // The line's plan closes its last beat: what both sides are going for.
      const why = idea(s.line.plan);
      const beats = v.beats.map((b, k) => (k === v.beats.length - 1 && why && b.say.length + why.length < 220 ? { ...b, say: `${b.say} ${why}` } : b));
      return { ...v, title: s.line.name, beats };
    }),
    takeaway: shorten(idea(o.idea), 90),
    question: next ? tr(l, "Welche Variante spielst du? Als Nächstes: {name}.", { name: next.name }) : tr(l, "Welche Variante spielst du?"),
  };
}
