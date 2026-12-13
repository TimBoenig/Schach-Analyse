// Chat vs Bot points that outlive one game: the whole stream, the week, and who keeps coming back.
// Pure data in one plain object, so the controller can keep it in localStorage on the streamer's PC.
import { ranking, type Leader } from "./chatPlay";

/** A pause longer than this between chat events starts a new stream. */
export const STREAM_GAP_MS = 3 * 3600_000;
/** Weeks kept for the week table; viewers not seen for that long are forgotten. */
const KEEP_WEEKS = 8;
const WEEK_MS = 7 * 86_400_000;

export interface ChatBoard {
  /** When the current stream started and when the last chat event came. */
  streamAt: number;
  last: number;
  /** Points per viewer this stream. */
  stream: Record<string, number>;
  /** Points per viewer per week (key from `weekKey`). */
  weeks: Record<string, Record<string, number>>;
  names: Record<string, string>;
  /** Per viewer: in how many streams they voted, and when last. */
  seen: Record<string, { n: number; at: number }>;
  /** This stream's numbers for the end scene (chatEnd.tsx): chat moves, game results, highest like count. */
  moves: number;
  wins: number;
  losses: number;
  draws: number;
  likes: number;
}

const ZERO = { moves: 0, wins: 0, losses: 0, draws: 0, likes: 0 };

export const freshBoard = (now = Date.now()): ChatBoard => ({ streamAt: now, last: now, stream: {}, weeks: {}, names: {}, seen: {}, ...ZERO });

/** A board read back from storage, or a fresh one if it is broken. */
export function readBoard(raw: string | null, now = Date.now()): ChatBoard {
  try {
    const b = raw ? (JSON.parse(raw) as ChatBoard) : null;
    if (b && Number.isFinite(b.streamAt) && Number.isFinite(b.last) && b.stream && b.weeks && b.names && b.seen) return { ...ZERO, ...b }; // boards saved before the end scene lack the counters
  } catch {
    // broken storage: start fresh
  }
  return freshBoard(now);
}

/** ISO week of the streamer's local date, like "2026-W50". */
export function weekKey(now: number): string {
  const d = new Date(now);
  const day = (d.getDay() + 6) % 7; // Monday 0
  // The Thursday of this week decides the year; UTC days so summer time does not shift the count.
  const thu = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate() - day + 3);
  const year = new Date(thu).getUTCFullYear();
  const week = 1 + Math.floor((thu - Date.UTC(year, 0, 1)) / WEEK_MS);
  return `${year}-W${String(week).padStart(2, "0")}`;
}

/** Starts a new stream after a long pause and forgets old weeks and viewers. */
function touch(b: ChatBoard, now: number): void {
  if (now - b.last > STREAM_GAP_MS) {
    b.streamAt = now;
    b.stream = {};
    Object.assign(b, ZERO);
    const keep = new Set(Array.from({ length: KEEP_WEEKS }, (_, i) => weekKey(now - i * WEEK_MS)));
    for (const k of Object.keys(b.weeks)) if (!keep.has(k)) delete b.weeks[k];
    for (const [u, s] of Object.entries(b.seen)) {
      if (now - s.at > KEEP_WEEKS * WEEK_MS) {
        delete b.seen[u];
        delete b.names[u];
      }
    }
  }
  b.last = Math.max(b.last, now);
}

/** A viewer took part (voted); counts each stream once. */
export function noteViewer(b: ChatBoard, user: string, name: string, now = Date.now()): void {
  touch(b, now);
  b.names[user] = name;
  const s = b.seen[user];
  if (!s) b.seen[user] = { n: 1, at: now };
  else {
    if (s.at < b.streamAt) s.n++;
    s.at = now;
  }
}

/** Adds `pts` for each of `users` to the stream and the week. */
export function addPoints(b: ChatBoard, users: string[], pts: number, now = Date.now()): void {
  if (!pts || !users.length) return;
  touch(b, now);
  const week = (b.weeks[weekKey(now)] ??= {});
  for (const u of users) {
    b.stream[u] = (b.stream[u] ?? 0) + pts;
    week[u] = (week[u] ?? 0) + pts;
  }
}

const names = (b: ChatBoard) => new Map(Object.entries(b.names));
export const streamTop = (b: ChatBoard, n: number): Leader[] => ranking(new Map(Object.entries(b.stream)), names(b), n);
export const weekTop = (b: ChatBoard, n: number, now = Date.now()): Leader[] => ranking(new Map(Object.entries(b.weeks[weekKey(now)] ?? {})), names(b), n);

/** The viewer id holding place 1 this stream, if anyone has points. */
export function streamLeader(b: ChatBoard): string | null {
  let best: string | null = null;
  for (const [u, p] of Object.entries(b.stream)) if (p > 0 && (best === null || p > b.stream[best])) best = u;
  return best;
}

/** Viewers of this stream who were also in earlier streams, most streams first; `pts` is their stream count. */
export function regulars(b: ChatBoard, n: number): Leader[] {
  const back = Object.entries(b.seen).filter(([, s]) => s.n >= 2 && s.at >= b.streamAt);
  return ranking(new Map(back.map(([u, s]) => [u, s.n])), names(b), n);
}

/** The chat played a move (voted or by the engine for it). */
export function addChatMove(b: ChatBoard, now = Date.now()): void {
  touch(b, now);
  b.moves++;
}

/** A game ended; `chatWon` null is a draw. */
export function addGame(b: ChatBoard, chatWon: boolean | null, now = Date.now()): void {
  touch(b, now);
  if (chatWon === true) b.wins++;
  else if (chatWon === false) b.losses++;
  else b.draws++;
}

/** TikTok sends the running like total; the stream keeps the highest. */
export function noteLikes(b: ChatBoard, total: number, now = Date.now()): void {
  if (!Number.isFinite(total) || total <= b.likes) return;
  touch(b, now);
  b.likes = Math.floor(total);
}

/** Viewers who voted at least once this stream. */
export const streamPlayers = (b: ChatBoard): number => Object.values(b.seen).filter((s) => s.at >= b.streamAt).length;
