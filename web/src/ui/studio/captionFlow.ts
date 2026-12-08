// Subtitles that flow. The studio used to show each scene's text for exactly that scene: in a fast edit a scene
// lasts 1.3 s, so a sentence was chopped into flashes, faded out at every cut and left blank holes where a scene
// had no text. Here the subtitles become a track of their own, planned for the whole video at once:
//  - a text is split into phrases a viewer reads at a glance (whole clauses, no dangling "the" at a line end),
//  - every phrase stays at least as long as it takes to read it, and may run on into the next scenes,
//  - a phrase holds until the next one takes over, so there is no gap and no fade between two lines,
//  - only the first line of a run fades in and only the last one fades out.
// Pure: no canvas, no DOM. timeline.ts builds the cues once per compile and frameAt reads them.

/** What the planner needs to know about a scene. */
export interface CueScene {
  start: number;
  dur: number;
  text: string;
  /** A card (title, question, poll, outro, versus) shows its own text: its lines stay inside the scene. */
  card: boolean;
}

/** One line on screen, in seconds of the finished video. */
export interface Cue {
  start: number;
  end: number;
  text: string;
  /** Seconds the words are spoken over (word highlighting); the cue may stay up longer than that. */
  speak: number;
  /** Start of the run of lines this cue belongs to: lines that follow each other without a gap. */
  run: number;
  /** The cue before ends exactly where this one starts: no fade in. */
  joined: boolean;
  /** The next cue starts exactly where this one ends: no fade out. */
  carried: boolean;
}

export type CueMode = "short" | "lesson";

/** Characters of a phrase in a short video: two lines a viewer reads in one look while still watching the board. */
export const PHRASE_CHARS = 42;
/** Characters of a chunk in the "pop" caption style: one to three words, taken in at a glance. */
export const POP_CHARS = 20;
/** Shortest time a pop chunk stays up (a word or two is read in far less than a sentence). */
export const POP_MIN_CUE = 0.45;
/** Pop chunks keep the pace of speech (about 2.8 words a second), faster than a sentence is read. */
export const POP_CPS = 19;
/** Reading speed for subtitles (characters per second), a little below the usual 17 because the board needs eyes too. */
export const READ_CPS = 15;
/** Shortest time a line stays up in a short video; shorter reads as a flicker. */
export const MIN_CUE = 0.9;
/** Below this a line is not readable at all; only a far too long text is squeezed this far. */
export const HARD_MIN = 0.55;
/** How long a finished line may stay up into scenes without text before it leaves. */
export const HOLD_SHORT = 2.6;
export const HOLD_LESSON = 6;
/** Seconds of the fade at the start and the end of a run. */
export const RUN_FADE_IN = 0.15;
export const RUN_FADE_OUT = 0.22;
/** A line that takes over from the one before does not snap in at full strength: it eases up from this level over HANDOVER_SECS, which reads as a soft swap instead of a pop. */
export const HANDOVER_FROM = 0.3;
export const HANDOVER_SECS = 0.14;

const plain = (s: string) => s.replace(/[*~|]/g, "").replace(/\s+/g, " ").trim();

/** Seconds a viewer needs to read a line (never below `min`). */
export function readSeconds(text: string, min = MIN_CUE, cps = READ_CPS): number {
  return Math.max(min, 0.35 + plain(text).length / cps);
}

/** Seconds for a quick read (about 22 characters a second): the shortest a line gets before it pushes the next one back. */
export function fastSeconds(text: string, min = MIN_CUE * 0.8): number {
  return Math.max(min, 0.2 + plain(text).length / 22);
}

// Small words that should never end a line: they belong to the word after them.
const WEAK = new Set(
  // i18n: grammar words of both caption languages, not texts
  "a an the of to in on at by for with and or but if as from into is are was der die das den dem des ein eine einen einem einer und oder aber mit von vom zu zum zur im in an am auf aus bei für fur nach über unter vor ist sind war wenn als dass".split(" "),
);
const STRONG_END = /[.!?…]["»”']?$/;
const SOFT_END = /[,;:–—]["»”']?$/;

/**
 * Splits a subtitle into phrases shown one after another. "|" splits by hand. A phrase ends at a sentence end when it has
 * some length, prefers commas when it is getting long, never ends on a small word like "the" or "mit", and a single word
 * left over at the end joins the phrase before it. *Highlights* and ~accents~ that span a split are closed and reopened.
 */
export function phrases(text: string, max = PHRASE_CHARS): string[] {
  const out: string[] = [];
  for (const part of text.split("|").map((x) => x.trim()).filter(Boolean)) out.push(...splitPart(part, max));
  return balanceMarks(out.length ? out : text.trim() ? [text.trim()] : []);
}

function splitPart(part: string, max: number): string[] {
  const words = part.split(/\s+/).filter(Boolean);
  const out: string[][] = [];
  let cur: string[] = [];
  const len = (ws: string[]) => plain(ws.join(" ")).length;
  for (const w of words) {
    if (cur.length && len([...cur, w]) > max) {
      // Too long with this word: break at the last comma in the second half, else before this word.
      let at = -1;
      for (let i = cur.length - 1; i > 0; i--)
        if (SOFT_END.test(cur[i - 1]) || STRONG_END.test(cur[i - 1])) {
          if (len(cur.slice(0, i)) >= max * 0.4) at = i;
          break;
        }
      if (at < 0) at = cur.length;
      // Never leave a small word at the end of a line.
      while (at > 1 && WEAK.has(plain(cur[at - 1]).toLowerCase())) at--;
      out.push(cur.slice(0, at));
      cur = cur.slice(at);
    }
    cur.push(w);
    // A finished sentence of some length is a natural pause.
    if (STRONG_END.test(w) && len(cur) >= Math.min(14, max * 0.35)) {
      out.push(cur);
      cur = [];
    }
  }
  if (cur.length) out.push(cur);
  // A lonely short word at the end joins the phrase before it when that does not make it much too long.
  if (out.length > 1) {
    const last = out[out.length - 1];
    if (last.length === 1 && len(last) < 12 && len([...out[out.length - 2], ...last]) <= max + 10) out.splice(-2, 2, [...out[out.length - 2], ...last]);
  }
  return out.map((ws) => ws.join(" "));
}

/** A *highlight* (or ~accent~) split across two phrases is closed at the end of the first and reopened in the next. */
export function balanceMarks(parts: string[]): string[] {
  const open: Record<string, boolean> = { "*": false, "~": false };
  return parts.map((p) => {
    let q = p;
    for (const m of ["*", "~"]) if (open[m]) q = m + q;
    for (const m of ["*", "~"]) {
      const odd = (q.split(m).length - 1) % 2 === 1;
      open[m] = odd;
      if (odd) q += m;
    }
    return q;
  });
}

interface Block {
  text: string;
  /** When the text first appears (its first scene) and where its own scenes end. */
  anchor: number;
  until: number;
  card: boolean;
}

/** Scenes in a row with the same text are one block: the text does not start over at every cut. */
function blocksOf(scenes: readonly CueScene[]): Block[] {
  const out: Block[] = [];
  for (const s of scenes) {
    const text = s.text.trim();
    const last = out[out.length - 1];
    const end = s.start + s.dur;
    if (last && last.text === text && last.card === s.card && Math.abs(last.until - s.start) < 1e-6) {
      last.until = end;
      continue;
    }
    out.push({ text, anchor: s.start, until: end, card: s.card });
  }
  return out;
}

export interface CueOptions {
  mode: CueMode;
  /** Splits a lesson text into pages (the lesson keeps whole pages, not short phrases). */
  pages?: (text: string) => string[];
  /** Characters of a short phrase (PHRASE_CHARS when left out). */
  phraseChars?: number;
  /** Shortest time a line stays up in a short video (MIN_CUE when left out). */
  minCue?: number;
  /** Reading speed in characters per second (READ_CPS when left out): small chunks are taken in faster. */
  readCps?: number;
}

/**
 * Plans the subtitle lines of a whole video. A block of text gets the time from its first scene up to the next text;
 * its phrases share that by reading time. When that is too short, the phrases are squeezed down to HARD_MIN and the rest
 * runs on into the next block, which then starts a little later. When it is longer, the last phrase holds (up to HOLD_*),
 * so the screen is not left empty between two lines. A card's text stays inside its own scenes, and nothing runs past the end.
 */
export function planCues(scenes: readonly CueScene[], total: number, o: CueOptions): Cue[] {
  const lesson = o.mode === "lesson";
  const min = lesson ? 1.6 : (o.minCue ?? MIN_CUE);
  const hold = lesson ? HOLD_LESSON : HOLD_SHORT;
  const blocks = blocksOf(scenes);
  const cues: Cue[] = [];
  let free = 0;
  blocks.forEach((b, i) => {
    if (!b.text) return;
    const parts = b.card || lesson ? (o.pages ?? ((x: string) => phrases(x, 1e9)))(b.text) : phrases(b.text, o.phraseChars ?? PHRASE_CHARS);
    if (!parts.length) return;
    // A card keeps its text inside its scenes; so does the block before a card (it must not cover it).
    const nextText = blocks.slice(i + 1).find((x) => x.text || x.card);
    // A lesson keeps each explanation next to its own position: it is squeezed, never pushed into the next text.
    const nextAnchor = nextText ? nextText.anchor : total;
    const hardEnd = b.card ? b.until : nextText?.card || lesson ? Math.max(b.until, nextAnchor) : total;
    const start = b.card ? b.anchor : Math.max(b.anchor, free);
    if (hardEnd - start < 0.2) return;
    const want = parts.map((p) => readSeconds(p, min, o.readCps));
    const sum = want.reduce((s, x) => s + x, 0);
    // The window up to the next text (the block's own scenes at least).
    const window = Math.max(b.until, nextAnchor) - start;
    let durs: number[];
    if (sum <= window) {
      // Room to spare: each phrase gets up to half again its reading time, and the last one holds after that.
      const f = Math.min(1.5, window / sum);
      durs = want.map((x) => x * f);
      const used = durs.reduce((s, x) => s + x, 0);
      durs[durs.length - 1] += Math.min(window - used, hold);
    } else {
      // Too little room. First read faster (still readable at a glance), so a line stays on its beat; only a text that is
      // too long even then runs on into the next scenes, and only past a card or the end it is squeezed towards HARD_MIN.
      const fast = parts.map((p) => fastSeconds(p, lesson ? 1.2 : MIN_CUE * 0.8));
      const sumFast = fast.reduce((s, x) => s + x, 0);
      if (sumFast <= window) {
        const g = (window - sumFast) / Math.max(1e-6, sum - sumFast);
        durs = want.map((x, k) => fast[k] + (x - fast[k]) * g);
      } else {
        const room = Math.max(window, Math.min(sumFast, hardEnd - start));
        const floor = Math.min(HARD_MIN, room / parts.length);
        const f = (room - floor * parts.length) / Math.max(1e-6, sumFast - floor * parts.length);
        durs = fast.map((x) => floor + Math.max(0, x - floor) * Math.max(0, Math.min(1, f)));
      }
    }
    let t = start;
    parts.forEach((text, k) => {
      const end = Math.min(t + durs[k], hardEnd);
      // A lesson's read-along follows the whole page time (it goes with the voice); short captions light up at reading pace.
      if (end - t > 0.05) cues.push({ start: round(t), end: round(end), text, speak: round(lesson ? end - t : Math.min(end - t, want[k])), run: 0, joined: false, carried: false });
      t = end;
    });
    free = t;
  });
  // Runs: a cue that starts where the one before ends continues its run.
  cues.forEach((c, i) => {
    const prev = cues[i - 1];
    c.joined = !!prev && Math.abs(prev.end - c.start) < 0.02;
    c.run = c.joined ? prev.run : c.start;
    if (prev) prev.carried = c.joined;
  });
  return cues;
}

const round = (s: number) => Math.round(s * 1000) / 1000;

/** The cue on screen at second t (binary search; cues are sorted and do not overlap). */
export function cueAt(cues: readonly Cue[], tk: number): Cue | null {
  let lo = 0;
  let hi = cues.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const c = cues[mid];
    if (tk < c.start) hi = mid - 1;
    else if (tk >= c.end) lo = mid + 1;
    else return c;
  }
  return null;
}

/** How visible a cue is at second t: a full fade only where a run starts or ends, a soft handover between two lines of a run. */
export function cueAlpha(c: Cue, tk: number): number {
  const ramp = Math.min(1, Math.max(0, (tk - c.start) / (c.joined ? HANDOVER_SECS : RUN_FADE_IN)));
  const fadeIn = c.joined ? HANDOVER_FROM + (1 - HANDOVER_FROM) * ramp : ramp;
  const fadeOut = c.carried ? 1 : Math.min(1, Math.max(0, (c.end - tk) / RUN_FADE_OUT));
  return Math.min(fadeIn, fadeOut);
}
