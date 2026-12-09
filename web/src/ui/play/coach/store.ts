// The coach's memory for the game on the board. The play screen talks to the
// coach in two places that never see each other (the opponent's pickMove and
// the side panel), so both go through this one store: it judges the person's
// moves once, keeps what Lucena said, and tells the panel when something changes.
import { Chess } from "chess.js";

import { coachPort, warm } from "../../../app/coachEngine";
import { bookKey, loadBookData, type BookData } from "../../../domain/book";
import {
  CoachSession,
  composeHintNote,
  composeIdeaHint,
  composeOwnNote,
  composeVerdictNote,
  DRAW,
  GREETING,
  infoNote,
  judgePlayed,
  levelById,
  Picker,
  pickCoachMove,
  reviewGame,
  TAKEBACK,
  type CoachLevelId,
  type CoachNote,
  type GameReview,
  type Intensity,
  type Outcome,
  type Verdict,
} from "../../../domain/coach";
import type { PvLine } from "../../../domain/types";
import { lang } from "../../../i18n";
import type { EndReason } from "../../../domain/play/game";
import type { PlayColor, PlayedMove } from "../opponent";

export interface CoachSettings {
  level: CoachLevelId;
  intensity: Intensity;
  /** Take-backs are offered after a mistake. */
  takebacks: boolean;
}

const KEY = "schach.coach.play";
export const DEFAULT_SETTINGS: CoachSettings = { level: "adaptive", intensity: "normal", takebacks: true };

function loadSettings(): CoachSettings {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<CoachSettings> | null;
    if (s) {
      return {
        level: levelById(String(s.level)).id,
        intensity: s.intensity === "brief" || s.intensity === "detailed" ? s.intensity : "normal",
        takebacks: s.takebacks !== false,
      };
    }
  } catch {
    // storage blocked or broken: defaults
  }
  return { ...DEFAULT_SETTINGS };
}

const keyOf = (m: Pick<PlayedMove, "fenBefore" | "uci">) => `${m.fenBefore}|${m.uci}`;

/** Maps the play screen's result (winner and the code of how it ended) onto the summary's outcome. */
export function outcomeOf(result: { winner: PlayColor | null; reason: EndReason; myColor: PlayColor }): Outcome {
  if (result.winner === result.myColor) return "win";
  if (result.winner === null) return result.reason === "stalemate" ? "stalemate" : "draw";
  return result.reason === "resign" ? "resign" : "loss";
}

class CoachStore {
  notes: CoachNote[] = [];
  thinking = false;
  review: GameReview | null = null;
  settings: CoachSettings = loadSettings();
  myColor: PlayColor = "white";
  version = 0;

  private session = new CoachSession();
  private picker = new Picker();
  private entries: { index: number; verdict: Verdict }[] = [];
  private verdicts = new Map<string, Promise<Verdict | null>>();
  private composed = new Map<string, CoachNote>();
  private pendingOwn: { index: number; uci: string; note: CoachNote } | null = null;
  /** The note of a move the person took back, to say "better" when the second try is. */
  private takenBack: { index: number; loss: number } | null = null;
  private listeners = new Set<() => void>();
  private book: BookData | null = null;
  private lastLength = 0;
  private hintAt: { fen: string } | null = null;
  private result: { winner: PlayColor | null; reason: EndReason; myColor: PlayColor } | null = null;
  private reviewing = false;

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  private emit(): void {
    this.version += 1;
    for (const fn of this.listeners) fn();
  }

  get accuracy(): number | null {
    return this.session.accuracy();
  }
  get hints(): number {
    return this.session.hints;
  }
  get counts() {
    return this.session.counts;
  }

  setSettings(patch: Partial<CoachSettings>): void {
    this.settings = { ...this.settings, ...patch };
    try {
      localStorage.setItem(KEY, JSON.stringify(this.settings));
    } catch {
      // not persisted: the choice lasts for this page
    }
    this.emit();
  }

  /** A new game: forget the old one and greet. */
  begin(myColor: PlayColor): void {
    this.session = new CoachSession();
    this.picker = new Picker();
    this.notes = [];
    this.entries = [];
    this.verdicts.clear();
    this.composed.clear();
    this.pendingOwn = null;
    this.takenBack = null;
    this.review = null;
    this.reviewing = false;
    this.thinking = false;
    this.hintAt = null;
    this.result = null;
    this.myColor = myColor;
    const greet = this.picker.line(`greet:${myColor}`, GREETING[myColor], lang());
    if (greet) this.notes.push(infoNote(this.session, "start", greet, "happy", 0));
    void loadBookData().then((d) => (this.book = d)).catch(() => undefined);
    // When the person has White, the first position to judge is the start position.
    if (myColor === "white") warm(new Chess().fen());
    this.emit();
  }

  /** Brings the notes in line with the moves on the board (take-backs, the coach's move arriving). */
  sync(history: PlayedMove[]): void {
    let changed = false;
    if (history.length < this.lastLength) {
      // A move was taken back: drop what was said about the moves that are gone and replay the rest.
      const gone = this.entries.filter((e) => e.index >= history.length);
      const worst = gone.reduce((m, e) => Math.max(m, e.verdict.loss), 0);
      this.notes = this.notes.filter((n) => n.ply < history.length || n.kind === "start");
      this.entries = this.entries.filter((e) => e.index < history.length);
      this.composed = new Map([...this.composed].filter(([, n]) => n.ply < history.length));
      this.pendingOwn = null;
      const fresh = new CoachSession();
      fresh.hints = this.session.hints;
      fresh.takebacks = this.session.takebacks + 1;
      fresh.openingName = this.session.openingName;
      for (const e of this.entries) fresh.record(e.verdict);
      fresh.inBook = this.session.inBook;
      this.session = fresh;
      if (gone.length) this.takenBack = { index: Math.min(...gone.map((e) => e.index)), loss: worst };
      changed = true;
    }
    this.lastLength = history.length;
    const p = this.pendingOwn;
    if (p && history[p.index]?.by === "opp" && history[p.index].uci === p.uci) {
      this.notes.push(p.note);
      this.pendingOwn = null;
      changed = true;
    }
    if (changed) this.emit();
  }

  /** Rates the person's last move (once) and says something about it. */
  judgeLast(history: PlayedMove[]): Promise<Verdict | null> {
    return this.judgeAt(history, history.length - 1);
  }

  /** Rates the person's move at `index` of the game (once). */
  private async judgeAt(history: PlayedMove[], index: number): Promise<Verdict | null> {
    const last = history[index];
    if (!last || last.by !== "me") return null;
    const key = keyOf(last);
    let p = this.verdicts.get(key);
    if (!p) {
      const previous = history[index - 1] ?? null;
      const inBook = this.session.inBook && !!this.book?.[bookKey(last.fenAfter)];
      p = judgePlayed(coachPort, last, { previous, inBook }).catch(() => null);
      this.verdicts.set(key, p);
    }
    const verdict = await p;
    if (!verdict) return null;
    // Said once per move: a second call (the person took back and played the same move again) reuses the note.
    if (!this.composed.has(key) && this.lastLength >= index + 1) {
      const name = this.book?.[bookKey(last.fenAfter)]?.[1] ?? null;
      const note = composeVerdictNote(verdict, this.session, this.picker, {
        lang: lang(),
        intensity: this.settings.intensity,
        book: { inBook: !!name && this.session.inBook && !!this.book, name },
        takebackAllowed: this.settings.takebacks,
      });
      note.ply = index;
      const tb = this.takenBack;
      if (tb && tb.index === index) {
        if (!note.extra && tb.loss - verdict.loss > 0.1) note.extra = this.picker.line("takeback:better", TAKEBACK.better, lang());
        this.takenBack = null;
      }
      this.entries.push({ index, verdict });
      this.composed.set(key, note);
      this.notes.push(note);
      this.emit();
    }
    return verdict;
  }

  /** Lucena's reply to the position, from the lines of the search that rated the move before it. */
  async reply(fen: string, history: PlayedMove[], verdict: Verdict | null, signal?: AbortSignal): Promise<{ uci: string; thinkMs: number; winChance?: number }> {
    let lines: PvLine[] = verdict?.replyLines ?? [];
    if (!lines.length) lines = await coachPort.lines(fen, 4);
    // The person took the move back while she was thinking: nothing to say any more.
    if (signal?.aborted) throw new DOMException("aborted", "AbortError");
    const level = levelById(this.settings.level);
    const picked = pickCoachMove({ lines, level, rng: this.picker.rng, recentLoss: this.session.recentLoss() });
    let uci = picked?.uci;
    if (!uci) {
      // The engine gave nothing: any legal move keeps the game going.
      const m = new Chess(fen).moves({ verbose: true })[0];
      uci = m ? m.from + m.to + (m.promotion ?? "") : "";
    }
    try {
      const board = new Chess(fen);
      const m = board.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      const note = composeOwnNote(
        { uci, san: m.san, fenBefore: fen, mercy: picked?.mercy ?? false, onlyMove: picked?.onlyMove ?? false, afterUser: verdict?.classification ?? "", ply: history.length },
        this.session,
        this.picker,
        lang(),
      );
      if (note) {
        note.ply = history.length;
        this.pendingOwn = { index: history.length, uci, note };
      }
      // The person's next move will be rated against this position: search it while they think.
      warm(board.fen());
    } catch {
      // an illegal fallback is the play screen's problem, not a reason to stay silent
    }
    return { uci, thinkMs: level.thinkMs + Math.round(this.picker.rng() * 350), winChance: picked?.winChance };
  }

  setThinking(on: boolean): void {
    if (this.thinking === on) return;
    this.thinking = on;
    this.emit();
  }

  /** Which step of the hint the next press gives (0 = what to look for, 1 = the move itself). */
  hintStage(fen: string): 0 | 1 {
    return this.hintAt?.fen === fen ? 1 : 0;
  }

  /**
   * A hint in two steps, so the person still has to think: first what kind of
   * move to look for, then (on the next press, same position) the move itself.
   * Returns the move to draw as an arrow, or null while only the idea was given.
   */
  async hint(fen: string, ply: number): Promise<string | null> {
    const lines = await coachPort.lines(fen, 3);
    const best = lines[0]?.pv[0] ?? null;
    if (!best) return null;
    this.session.hints += 1;
    if (this.hintStage(fen) === 0) {
      // A quiet position with an attacked piece asks for a defence rather than a plan.
      this.notes.push(composeIdeaHint(this.session, this.picker, lang(), fen, best, this.underThreat(fen), ply));
      this.hintAt = { fen };
      this.emit();
      return null;
    }
    let san = best;
    try {
      san = new Chess(fen).move({ from: best.slice(0, 2), to: best.slice(2, 4), promotion: best[4] }).san;
    } catch {
      // keep the raw move
    }
    this.notes.push(composeHintNote(this.session, this.picker, lang(), { san, uci: best }, ply));
    this.emit();
    return best;
  }

  /** The side to move has a piece the opponent could take for free (a null move shows what they threaten). */
  private underThreat(fen: string): boolean {
    try {
      const parts = fen.split(" ");
      parts[1] = parts[1] === "w" ? "b" : "w";
      parts[3] = "-";
      const flipped = new Chess(parts.join(" "));
      return flipped.moves({ verbose: true }).some((m) => m.captured && m.captured !== "p" && !flipped.isAttacked(m.to, parts[1] === "w" ? "b" : "w"));
    } catch {
      return false;
    }
  }

  /** The game is over; the summary follows once the panel has seen the last move (see settle). */
  finish(result: { winner: PlayColor | null; reason: EndReason; myColor: PlayColor }): void {
    this.result = result;
    this.reviewing = false;
    this.emit();
  }

  /**
   * Sums the game up once it has ended and the panel's moves are complete: rates
   * every move of the person that went by unrated (a mate ends the game before the
   * opponent's turn comes), then writes the summary.
   */
  settle(history: PlayedMove[]): void {
    if (!this.result || this.review || this.reviewing) return;
    this.reviewing = true;
    const result = this.result;
    const missing = history.map((_, i) => i).filter((i) => history[i].by === "me" && !this.composed.has(keyOf(history[i])));
    void missing
      .reduce<Promise<unknown>>((p, i) => p.then(() => this.judgeAt(history, i)), Promise.resolve())
      .catch(() => undefined)
      .then(() => {
        this.review = reviewGame(this.session, outcomeOf(result), this.picker, lang());
        this.thinking = false;
        this.emit();
      });
  }

  /** Answer to a draw offer: she accepts when she is not better, and says why she declines otherwise. */
  answerDraw(info: { ply: number; lastWinChance: number | null }): { accept: boolean; say: string } {
    const accept = info.ply >= 24 && info.lastWinChance !== null && info.lastWinChance <= 0.5;
    const say = this.picker.line(accept ? "draw:accept" : "draw:decline", DRAW[accept ? "accept" : "decline"], lang()) ?? "";
    return { accept, say };
  }
}

export const coachStore = new CoachStore();
