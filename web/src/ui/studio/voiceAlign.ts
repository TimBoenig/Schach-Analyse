// One finished voice file (made with ElevenLabs or any other voice app) laid onto the lines of a lesson script, so the board
// shows exactly what the voice says. The creator reads nothing in: the studio hears where one line ends and the next begins,
// and when each move is named.
//
// Two ways, the same result (for each line: where it is in the file, and the second at which each of its moves is named):
//   1. Exact, from character times: ElevenLabs gives them for a voice it generates (text to speech "with timestamps") and for
//      an uploaded file read against the script (forced alignment). Both arrive here as one start and end second per character
//      of the script text.
//   2. Offline, from the pauses: a voice app pauses between sentences. The studio measures the silences of the file and picks,
//      for N lines, the N-1 pauses that split it so that each part is as long as its line is long (more words, more seconds),
//      preferring long pauses. A move is named where its square (or "castles") stands in the line's text, so its second is that
//      share of the part. Any cut can be moved to the pause before or after it by hand.
// Pure (sample arrays and strings in, seconds out): tested headless. QuickLesson.tsx turns the result into its line takes.
import { Chess } from "chess.js";

/** A stretch of the file in seconds. */
export interface Span {
  start: number;
  end: number;
}

/** Windows of 20 ms for the loudness envelope. */
const WIN = 0.02;
/** A silence counts as a pause between phrases from this length on (a voice app's sentence pause is 0.3 to 0.8 s). */
export const MIN_GAP = 0.16;
/** Kept around a line's speech so a soft first consonant or a breathy ending is not cut. */
export const ALIGN_PAD = 0.06;

/** RMS loudness per 20 ms window. */
export function envelope(samples: Float32Array, rate: number): Float32Array {
  const win = Math.max(1, Math.round(rate * WIN));
  const n = Math.ceil(samples.length / win);
  const out = new Float32Array(n);
  for (let w = 0; w < n; w++) {
    const a = w * win;
    const b = Math.min(samples.length, a + win);
    let sum = 0;
    for (let i = a; i < b; i++) sum += samples[i] * samples[i];
    out[w] = Math.sqrt(sum / Math.max(1, b - a));
  }
  return out;
}

export interface Pauses {
  /** Where the speech starts and ends (the silence before and after is not part of any line). */
  speech: Span;
  /** The silences between phrases, in order. */
  gaps: Span[];
}

/**
 * The speech and the pauses of a voice file. A window is quiet below 8 % of the loud level (the 95th percentile of the
 * windows, so one plosive does not set it), which suits a clean generated voice as well as a home recording with some hiss.
 * Speech blips shorter than 50 ms inside a silence (a click, a breath) do not end it.
 */
export function findPauses(samples: Float32Array, rate: number, minGap = MIN_GAP): Pauses {
  const env = envelope(samples, rate);
  const total = samples.length / rate;
  if (!env.length) return { speech: { start: 0, end: 0 }, gaps: [] };
  const sorted = Array.from(env).sort((a, b) => a - b);
  const loud = sorted[Math.floor(sorted.length * 0.95)] || 0;
  if (loud < 1e-4) return { speech: { start: 0, end: total }, gaps: [] };
  const level = loud * 0.08;
  const quiet = Array.from(env, (v) => v < level);
  // Short loud blips inside quiet stretches count as quiet.
  const blip = Math.round(0.05 / WIN);
  for (let i = 0; i < quiet.length; ) {
    if (quiet[i]) {
      i++;
      continue;
    }
    let j = i;
    while (j < quiet.length && !quiet[j]) j++;
    if (j - i <= blip && i > 0 && j < quiet.length) for (let k = i; k < j; k++) quiet[k] = true;
    i = j;
  }
  const first = quiet.indexOf(false);
  if (first < 0) return { speech: { start: 0, end: total }, gaps: [] };
  const last = quiet.lastIndexOf(false);
  const gaps: Span[] = [];
  let run = -1;
  for (let w = first; w <= last + 1; w++) {
    if (w <= last && quiet[w]) {
      if (run < 0) run = w;
    } else if (run >= 0) {
      if ((w - run) * WIN >= minGap) gaps.push({ start: run * WIN, end: w * WIN });
      run = -1;
    }
  }
  return { speech: { start: first * WIN, end: Math.min(total, (last + 1) * WIN) }, gaps };
}

/** A cut between two lines: in a pause (its index) or, when no pause fits, at a plain second. */
export interface Cut {
  at: number;
  gap: number | null;
}

const mid = (g: Span) => (g.start + g.end) / 2;

/**
 * Picks the cuts between N lines. `weights` = how long each line is (its letters). Dynamic programming over the pauses:
 * each part should be as long as its share of the speech (relative to the part before, so one wrong guess does not shift
 * everything after it), long pauses are cheap, a cut outside any pause is possible but expensive (for a voice that runs
 * two lines together).
 */
export function chooseCuts(p: Pauses, weights: number[]): Cut[] {
  const n = weights.length;
  if (n <= 1) return [];
  const { speech, gaps } = p;
  const len = Math.max(0.1, speech.end - speech.start);
  const w = weights.map((x) => Math.max(1, x));
  const sum = w.reduce((a, b) => a + b, 0);
  const share = w.map((x) => (x / sum) * len);
  const avg = len / n;
  const expected: number[] = [];
  let acc = speech.start;
  for (let k = 0; k < n - 1; k++) expected.push((acc += share[k]));
  // The reference length: the (n-1)-th longest pause. A pause at least that long costs nothing extra.
  const lens = gaps.map((g) => g.end - g.start).sort((a, b) => b - a);
  const ref = Math.max(0.2, lens[Math.min(lens.length, n - 1) - 1] ?? 0.2);
  type Cand = { at: number; gap: number | null; only: number; cost: number };
  const cands: Cand[] = gaps.map((g, j) => ({ at: mid(g), gap: j, only: -1, cost: 1.4 * Math.max(0, 1 - (g.end - g.start) / ref) }));
  expected.forEach((e, k) => cands.push({ at: e, gap: null, only: k, cost: 3.5 }));
  cands.sort((a, b) => a.at - b.at);
  const segCost = (k: number, from: number, to: number) => {
    const d = (to - from - share[k]) / avg;
    return d * d;
  };
  const posCost = (k: number, at: number) => {
    const d = (at - expected[k]) / avg;
    return 0.35 * d * d;
  };
  const m = cands.length;
  const INF = Number.POSITIVE_INFINITY;
  // dp[k][c]: best cost with cut k at candidate c; from[k][c]: the candidate of cut k-1.
  const dp: number[][] = [];
  const from: number[][] = [];
  for (let k = 0; k < n - 1; k++) {
    dp.push(new Array(m).fill(INF));
    from.push(new Array(m).fill(-1));
    for (let c = 0; c < m; c++) {
      const cand = cands[c];
      if (cand.only >= 0 && cand.only !== k) continue;
      if (cand.at <= speech.start + 0.05 || cand.at >= speech.end - 0.05) continue;
      const own = cand.cost + posCost(k, cand.at);
      if (k === 0) {
        dp[k][c] = own + segCost(0, speech.start, cand.at);
        continue;
      }
      for (let b = 0; b < c; b++) {
        if (dp[k - 1][b] === INF || cands[b].at >= cand.at - 0.1) continue;
        const v = dp[k - 1][b] + own + segCost(k, cands[b].at, cand.at);
        if (v < dp[k][c]) {
          dp[k][c] = v;
          from[k][c] = b;
        }
      }
    }
  }
  let best = -1;
  let bestCost = INF;
  for (let c = 0; c < m; c++) {
    const v = dp[n - 2][c] + segCost(n - 1, cands[c].at, speech.end);
    if (v < bestCost) {
      bestCost = v;
      best = c;
    }
  }
  if (best < 0) return expected.map((at) => ({ at, gap: null }));
  const out: Cut[] = [];
  for (let k = n - 2, c = best; k >= 0; k--) {
    out.unshift({ at: cands[c].at, gap: cands[c].gap });
    c = from[k][c];
  }
  return out;
}

/** The part of the file each line takes, from the cuts: speech to speech, the pause itself belongs to neither line. */
export function segmentsOf(p: Pauses, cuts: Cut[]): Span[] {
  const n = cuts.length + 1;
  const out: Span[] = [];
  for (let k = 0; k < n; k++) {
    const before = cuts[k - 1];
    const after = cuts[k];
    let start = !before ? p.speech.start : before.gap !== null ? p.gaps[before.gap].end : before.at;
    let end = !after ? p.speech.end : after.gap !== null ? p.gaps[after.gap].start : after.at;
    // A little air, never past the middle of the pause.
    start = Math.max(before ? (before.gap !== null ? mid(p.gaps[before.gap]) : before.at) : 0, start - ALIGN_PAD);
    end = Math.min(after ? (after.gap !== null ? mid(p.gaps[after.gap]) : after.at) : p.speech.end + ALIGN_PAD, end + ALIGN_PAD);
    out.push({ start: round(start), end: round(Math.max(start + 0.05, end)) });
  }
  return out;
}

/**
 * Moves cut `k` to the next pause in direction `dir` (+1 later, -1 earlier) that lies between its neighbours; without one,
 * by 0.25 s. For "this line ends one sentence too early / too late".
 */
export function shiftCut(p: Pauses, cuts: Cut[], k: number, dir: 1 | -1): Cut[] {
  const c = cuts[k];
  if (!c) return cuts;
  const lo = (cuts[k - 1]?.at ?? p.speech.start) + 0.1;
  const hi = (cuts[k + 1]?.at ?? p.speech.end) - 0.1;
  const options = p.gaps.map((g, j) => ({ at: mid(g), gap: j })).filter((g) => g.at > lo && g.at < hi && (dir > 0 ? g.at > c.at + 1e-3 : g.at < c.at - 1e-3));
  const pick = dir > 0 ? options[0] : options[options.length - 1];
  const next: Cut = pick ?? { at: round(Math.min(hi, Math.max(lo, c.at + dir * 0.25))), gap: null };
  return cuts.map((x, i) => (i === k ? next : x));
}

const round = (x: number) => Math.round(x * 1000) / 1000;

// ---------- where a move is named ----------

const CASTLE = /\b(castles?|castling|rochiert|rochade|kurze rochade|lange rochade|o-o(-o)?|0-0(-0)?)\b/i;

/**
 * For each move of a line, where in the text it is named, as a share of the text (0..1), or -1 when the text does not name it.
 * A move is named by its target square ("f7", "F 7"), by "castles" for castling, or by its notation. Moves are searched in
 * order, each after the one before, so "e4 ... e5" lands on the right words.
 */
export function moveMentions(text: string, fen: string, sans: string[]): number[] {
  const lower = text.toLowerCase();
  const len = Math.max(1, text.length);
  const chess = (() => {
    try {
      return new Chess(fen);
    } catch {
      return null;
    }
  })();
  let cursor = 0;
  return sans.map((san) => {
    let to = "";
    let castle = /^O-O/.test(san);
    if (chess) {
      try {
        const m = chess.move(san);
        to = m.to;
        castle = castle || m.san.startsWith("O-O");
      } catch {
        // an illegal move is named by its notation only
      }
    }
    const tries: RegExp[] = [];
    if (castle) tries.push(CASTLE);
    if (to) tries.push(new RegExp(`\\b${to[0]}\\s?-?${to[1]}\\b`, "i"));
    tries.push(new RegExp(san.replace(/[+#!?]/g, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"));
    for (const re of tries) {
      const hit = re.exec(lower.slice(cursor));
      if (hit) {
        const at = cursor + hit.index;
        cursor = at + hit[0].length;
        return at / len;
      }
    }
    return -1;
  });
}

/**
 * The seconds (absolute in the file) at which the moves of a line take off: on the named words when the text names them
 * (a short lead, so the piece lands while the word is said), the others spread evenly between their named neighbours.
 * `timeAt(share)` turns a share of the line's text into a second (proportional, or from exact character times).
 */
export function moveSeconds(shares: number[], span: Span, timeAt: (share: number) => number, lead = 0.12): number[] {
  const n = shares.length;
  if (!n) return [];
  // Anchors: named moves; the line's start and end frame the unnamed ones.
  const filled = [...shares];
  const named = shares.map((s, i) => (s >= 0 ? i : -1)).filter((i) => i >= 0);
  for (let i = 0; i < n; i++) {
    if (filled[i] >= 0) continue;
    const prev = named.filter((j) => j < i).pop();
    const next = named.find((j) => j > i);
    const a = prev === undefined ? 0.08 : shares[prev];
    const b = next === undefined ? 0.85 : shares[next];
    const ia = prev === undefined ? -1 : prev;
    const ib = next === undefined ? n : next;
    filled[i] = a + ((b - a) * (i - ia)) / (ib - ia);
  }
  const out: number[] = [];
  filled.forEach((s, i) => {
    const t = Math.max(span.start, Math.min(span.end - 0.2, timeAt(s) - lead));
    // Never before the move before it (the board plays them in order).
    out.push(round(Math.max(t, i ? out[i - 1] + 0.35 : span.start)));
  });
  return out;
}

// ---------- exact times from ElevenLabs ----------

/** A start and end second for every character of a text. */
export interface CharTimes {
  start: number[];
  end: number[];
}

/** From text to speech "with timestamps": the alignment lists the characters of the text sent, each with its times. */
export function charTimesFromAlignment(text: string, a: { characters: string[]; character_start_times_seconds: number[]; character_end_times_seconds: number[] }): CharTimes {
  const start: number[] = [];
  const end: number[] = [];
  // The characters usually match the text one to one; when the service normalised a few, walk both and keep the last time.
  let j = 0;
  let last = 0;
  for (let i = 0; i < text.length; i++) {
    if (j < a.characters.length && a.characters[j] === text[i]) {
      last = a.character_start_times_seconds[j] ?? last;
      start.push(last);
      end.push(a.character_end_times_seconds[j] ?? last);
      j++;
    } else {
      // Skip a few unmatched characters of the alignment to find this one again.
      const ahead = a.characters.slice(j, j + 6).indexOf(text[i]);
      if (ahead >= 0) {
        j += ahead;
        last = a.character_start_times_seconds[j] ?? last;
        start.push(last);
        end.push(a.character_end_times_seconds[j] ?? last);
        j++;
      } else {
        start.push(last);
        end.push(last);
      }
    }
  }
  return { start, end };
}

/** From forced alignment: the words of the transcript with their times. Each word is found in the text in order. */
export function charTimesFromWords(text: string, words: { text: string; start: number; end: number }[]): CharTimes {
  const start = new Array<number>(text.length).fill(-1);
  const end = new Array<number>(text.length).fill(-1);
  const lower = text.toLowerCase();
  let cursor = 0;
  for (const w of words) {
    const word = w.text.trim().toLowerCase();
    if (!word) continue;
    const at = lower.indexOf(word, cursor);
    // A word the service wrote differently (a number as digits) is skipped rather than searched for far ahead.
    if (at < 0 || at - cursor > 40) continue;
    for (let i = 0; i < word.length; i++) {
      const k = (i + 0.5) / word.length;
      start[at + i] = w.start + (w.end - w.start) * (i / word.length);
      end[at + i] = w.start + (w.end - w.start) * Math.min(1, k + 0.5 / word.length);
    }
    cursor = at + word.length;
  }
  // Characters between words (spaces, punctuation, skipped words) take the time of the character before.
  let last = words[0]?.start ?? 0;
  for (let i = 0; i < text.length; i++) {
    if (start[i] < 0) {
      start[i] = last;
      end[i] = last;
    } else last = end[i];
  }
  return { start, end };
}

// ---------- the lines of a script in one file ----------

export interface AlignLine {
  say: string;
  fen: string;
  moves: string[];
}

/** One line laid onto the file: where its speech is, when its moves take off, and its words with their seconds. */
export interface AlignedLine {
  span: Span;
  moveAt: number[];
  words: [string, number][];
}

/** The script as one text (what goes into the voice app), and where each line starts in it. */
export function scriptText(lines: { say: string }[]): { text: string; offsets: number[] } {
  const offsets: number[] = [];
  let text = "";
  lines.forEach((l, i) => {
    if (i) text += "\n\n";
    offsets.push(text.length);
    text += l.say.trim();
  });
  return { text, offsets };
}

const WORD = /[^\s]+/g;

/** The words of a line with the second each starts at. */
function wordsOf(say: string, timeAt: (share: number) => number): [string, number][] {
  const out: [string, number][] = [];
  const len = Math.max(1, say.length);
  for (const m of say.matchAll(WORD)) {
    if (out.length >= 60) break;
    out.push([m[0].replace(/[^\p{L}\p{N}'-]/gu, "") || m[0], round(timeAt(m.index! / len))]);
  }
  return out.filter(([w]) => w);
}

/** Offline: the lines laid onto the file by its pauses (or by `cuts` the creator moved). */
export function alignByPauses(p: Pauses, lines: AlignLine[], cuts: Cut[] = chooseCuts(p, lines.map((l) => l.say.trim().length))): { lines: AlignedLine[]; cuts: Cut[] } {
  const spans = segmentsOf(p, cuts);
  return {
    cuts,
    lines: lines.map((l, k) => {
      const span = spans[k];
      // Inside the line the voice runs at an even pace: a share of the text is that share of the speech.
      const a = span.start + ALIGN_PAD;
      const b = Math.max(a + 0.05, span.end - ALIGN_PAD);
      const timeAt = (s: number) => a + (b - a) * Math.max(0, Math.min(1, s));
      return { span, moveAt: moveSeconds(moveMentions(l.say, l.fen, l.moves), span, timeAt), words: wordsOf(l.say.trim(), timeAt) };
    }),
  };
}

/** Exact: the lines laid onto the file by the character times of the whole script text (see scriptText). */
export function alignByChars(times: CharTimes, lines: AlignLine[], total: number): AlignedLine[] {
  const { offsets } = scriptText(lines);
  const at = (i: number) => times.start[Math.max(0, Math.min(times.start.length - 1, i))] ?? 0;
  const endAt = (i: number) => times.end[Math.max(0, Math.min(times.end.length - 1, i))] ?? 0;
  return lines.map((l, k) => {
    const say = l.say.trim();
    const o = offsets[k];
    const span: Span = { start: round(Math.max(0, at(o) - ALIGN_PAD)), end: round(Math.min(total, Math.max(at(o) + 0.1, endAt(o + say.length - 1)) + ALIGN_PAD)) };
    const timeAt = (s: number) => at(o + Math.min(Math.max(0, say.length - 1), Math.round(Math.max(0, Math.min(1, s)) * say.length)));
    return { span, moveAt: moveSeconds(moveMentions(say, l.fen, l.moves), span, timeAt, 0.05), words: wordsOf(say, timeAt) };
  });
}

/** The words of a line spread evenly over its speech (a take recorded line by line has no word times). */
export function evenWords(say: string, span: Span): [string, number][] {
  return wordsOf(say.trim(), (s) => span.start + (span.end - span.start) * Math.max(0, Math.min(1, s)));
}
