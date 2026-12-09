// Turns a verdict into what Lucena says: a reaction, the concrete reasons, a
// remark about the run of moves, and a tip. Which parts appear depends on the
// move (errors always teach, good moves only now and then), on what she said
// lately (nothing repeats) and on how much the player wants to hear.
import type { Lang } from "../../i18n";
import { describeIdea } from "../explainCauses";
import { Board, moveFromUci } from "../tactics/board";
import type { Classification } from "../types";
import { SITUATION, standingOf } from "./lines/context";
import { OCCASION, REACTION, STREAK } from "./lines/reactions";
import { endgameKind, endgameLine } from "./endgame";
import { OPENING_IDEAS } from "./lines/reactions2";
import { BOOK_ALTS, LEFT_COSTLY, LEFT_FINE, LEFT_SLIP } from "./lines/theory";
import { listMoves, loreFor } from "./openings";
import { BETTER, LEFT_BOOK, OPENING_NAME, QUIET } from "./lines/reasons";
import { THEME_NAME } from "./lines/review";
import { HINT, HINT_IDEA, OWN_HURT, OWN_MOVE, STATUS, TAKEBACK } from "./lines/moments";
import { TIPS } from "./lines/tips";
import type { Pool } from "./pair";
import { Picker } from "./pick";
import type { CoachSession } from "./session";
import { isError } from "./theme";
import type { CoachNote, Intensity, Mood, Verdict } from "./types";

export function moodFor(c: Classification | ""): Mood {
  switch (c) {
    case "Brilliant":
    case "Great":
      return "wow";
    case "Inaccuracy":
      return "think";
    case "Mistake":
    case "Miss":
    case "Blunder":
      return "sad";
    default:
      return "happy";
  }
}

const POOL_OF: Partial<Record<Classification, string>> = {
  Brilliant: "brilliant",
  Great: "great",
  Best: "best",
  Excellent: "excellent",
  Good: "good",
  Book: "book",
  Inaccuracy: "inaccuracy",
  Mistake: "mistake",
  Miss: "miss",
  Blunder: "blunder",
};

export interface NoteOptions {
  lang: Lang;
  intensity?: Intensity;
  /** Whether the position after the move is still in the opening book, and its name. */
  book?: { inBook: boolean; name: string | null; /** What theory plays in the position before the move. */ expected?: string[] };
  /** Take-backs are allowed in this game. */
  takebackAllowed?: boolean;
}

/** The name of a tip theme in the language, for "that is the second time: forks". */
export function themeName(theme: string, lang: Lang): string {
  const n = THEME_NAME[theme];
  return n ? (lang === "en" ? n[1] : n[0]) : theme;
}

const STRONG = new Set<Classification>(["Best", "Excellent", "Great", "Brilliant"]);

/** A plain note with just a sentence, for greetings, hints and the end of the game. */
export function infoNote(session: CoachSession, kind: CoachNote["kind"], headline: string, mood: Mood = "happy", ply = 0): CoachNote {
  return {
    id: session.newId(),
    kind,
    ply,
    san: null,
    classification: "",
    mood,
    headline,
    reasons: [],
    extra: null,
    tip: null,
    theme: null,
    arrows: [],
    squares: [],
    better: null,
    takeback: null,
  };
}

/** How a move sounds when Lucena reacts: the occasion beats the plain rating for the few that deserve it. */
function headlineFor(v: Verdict, picker: Picker, lang: Lang): string {
  const params = { san: v.san };
  const say = (key: string, pool: Pool) => picker.line(key, pool, lang, params) ?? "";
  if (v.checkmate) return say("occ:checkmate", OCCASION.checkmate);
  const strongOrBad = isError(v.classification) || v.classification === "Brilliant" || v.classification === "Great";
  if (!strongOrBad) {
    if (v.promoted) return say("occ:promotion", OCCASION.promotion);
    if (v.castled && picker.chance(0.85)) return say("occ:castle", OCCASION.castle);
    if (v.forced && picker.chance(0.8)) return say("occ:forced", OCCASION.forced);
    if (v.captured && v.winAfter - v.winBefore > 0.04 && picker.chance(0.45)) return say("occ:capture", OCCASION.capture);
    if (v.recapture && picker.chance(0.25)) return say("occ:recapture", OCCASION.recapture);
    if (v.gaveCheck && picker.chance(0.3)) return say("occ:check", OCCASION.check);
  }
  const rating = POOL_OF[v.classification] ?? "good";
  return say(`react:${rating}`, REACTION[rating]);
}

/** What the opening is about, when the name is one of the well-known ones. */
export function openingIdea(name: string, lang: Lang): string | null {
  const lore = loreFor(name);
  if (lore) return lang === "en" ? lore.idea[1] : lore.idea[0];
  const lower = name.toLowerCase();
  const hit = OPENING_IDEAS.find(([m]) => lower.includes(m));
  return hit ? (lang === "en" ? hit[1][1] : hit[1][0]) : null;
}

/** A remark on the standing of the game that this move created, or null when the move changed nothing worth saying. */
function situationLine(v: Verdict, errorsBefore: number, picker: Picker, lang: Lang): string | null {
  const say = (key: string) => picker.line(`situation:${key}`, SITUATION[key], lang);
  const error = isError(v.classification);
  if (error && v.winBefore >= 0.75 && v.winAfter < 0.55 && picker.chance(0.85)) return say("throwaway");
  if (error && v.winBefore >= 0.75 && v.winAfter >= 0.7 && v.classification !== "Inaccuracy" && picker.chance(0.7)) return say("survived");
  if (error && v.winBefore > 0.42 && v.winBefore < 0.58 && v.winAfter < 0.4 && picker.chance(0.6)) return say("tipped");
  if (STRONG.has(v.classification)) {
    if (v.winBefore <= 0.3 && v.winAfter >= 0.45 && picker.chance(0.9)) return say("swing");
    if (v.winBefore <= 0.25 && picker.chance(0.45)) return say("grit");
    if (v.winBefore >= 0.8 && errorsBefore === 0 && picker.chance(0.3)) return say("convert");
  }
  return null;
}

/** Whether a tip goes with this move, by how it was rated and how much the player wants to hear. */
function wantsTip(v: Verdict, session: CoachSession, intensity: Intensity, picker: Picker, repeated: boolean): boolean {
  if (v.checkmate) return false;
  if (repeated) return true;
  const heavy = v.classification === "Mistake" || v.classification === "Blunder" || v.classification === "Miss";
  if (heavy) return intensity !== "brief" || v.classification === "Blunder";
  if (v.classification === "Inaccuracy") return intensity === "detailed" || (intensity === "normal" && picker.chance(0.55));
  if (intensity === "brief") return false;
  if (intensity === "detailed") return session.sinceTip >= 2;
  return session.sinceTip >= 5 && picker.chance(0.6);
}

/**
 * The note for one of the player's moves. Updates the session (streaks, theme
 * counts, tips given), so call it exactly once per judged move.
 */
export function composeVerdictNote(v: Verdict, session: CoachSession, picker: Picker, opts: NoteOptions): CoachNote {
  const lang = opts.lang;
  const intensity = opts.intensity ?? "normal";
  const error = isError(v.classification);
  const before = { good: session.goodStreak, errors: session.errorStreak };
  const { themeBefore } = session.record(v);

  const headline = headlineFor(v, picker, lang);

  // Concrete reasons: the explanation, cut to how much the player wants to hear.
  const limit = intensity === "brief" ? 1 : intensity === "detailed" ? 3 : 2;
  let reasons = v.reasons.slice(0, limit);
  const namesBetter = (r: string) => !!v.bestSan && r.includes(v.bestSan);
  if (error && v.bestSan && !v.isBest && !reasons.some(namesBetter)) {
    const better = picker.line("reason:better", BETTER, lang, { best: v.bestSan });
    if (better) reasons = [...reasons, better].slice(0, Math.max(limit, 1));
  } else if (!error && !reasons.length && intensity !== "brief" && !v.checkmate && picker.chance(0.7)) {
    const quiet = picker.line(`reason:quiet:${v.phase}`, QUIET[v.phase], lang);
    if (quiet) reasons = [quiet];
  }

  // A run of moves, a recovery, a slump, a repeated kind of mistake: one remark at most.
  const repeated = error && themeBefore >= 1 && v.theme !== "positional";
  const recovered = STRONG.has(v.classification) && before.errors >= 1;
  const hot = STRONG.has(v.classification) && before.good >= 2;
  let extra: string | null = null;
  if (repeated && picker.chance(0.9)) extra = picker.line("streak:repeat", STREAK.repeat, lang, { theme: themeName(v.theme, lang) });
  else if (error && before.errors >= 1 && picker.chance(0.8)) extra = picker.line("streak:slump", STREAK.slump, lang);
  else if (recovered && picker.chance(0.85)) extra = picker.line("streak:recover", STREAK.recover, lang);
  else if (hot && picker.chance(0.55)) extra = picker.line("streak:hot", STREAK.hot, lang, { n: before.good + 1 });

  // How the game stands: a swing, a lead thrown away or kept, a stubborn defence.
  if (!extra) extra = situationLine(v, before.errors, picker, lang);

  // The opening: named once it is known, a word on the other book moves, and what theory
  // played when the player leaves it (that one beats every other remark: it is the lesson).
  const book = opts.book;
  if (book) {
    const expected = book.expected ?? [];
    if (book.inBook) session.bookMoves += 1;
    const leaving = !book.inBook && session.inBook && v.moveNumber >= 2;
    if (leaving) {
      session.leftAt = { moveNumber: v.moveNumber, san: v.san, expected, loss: v.loss };
      const pool = v.loss < 0.04 ? LEFT_FINE : v.loss < 0.1 ? LEFT_SLIP : LEFT_COSTLY;
      const left = expected.length
        ? picker.line("opening:leftnote", pool, lang, { san: v.san, book: listMoves(expected, lang) })
        : picker.line("opening:left", LEFT_BOOK, lang);
      if (left) extra = left;
    } else if (!extra) {
      const others = expected.filter((san) => san !== v.san);
      if (book.inBook && book.name && book.name !== session.openingName && picker.chance(0.9)) {
        extra = picker.line("opening:name", OPENING_NAME, lang, { name: book.name });
        const idea = openingIdea(book.name, lang);
        if (extra && idea) extra = `${extra} ${idea}`;
      } else if (book.inBook && others.length >= 2 && picker.chance(0.3)) {
        extra = picker.line("opening:alts", BOOK_ALTS, lang, { moves: listMoves(others, lang) });
      }
    }
    if (book.inBook && book.name) session.openingName = book.name;
    session.inBook = book.inBook;
  }

  // An ending she knows: named once, with its rule of thumb.
  if (!extra && !v.checkmate) {
    const kind = endgameKind(v.fenAfter);
    if (kind && !session.endgamesSaid.has(kind)) {
      session.endgamesSaid.add(kind);
      extra = endgameLine(kind, picker, lang);
    }
  }

  // A check-in on the standing when it changed stage, or every few moves otherwise.
  const stage = standingOf(v.winAfter);
  if (!extra && !v.checkmate && v.moveNumber >= 5) {
    const changed = session.lastStanding !== null && session.lastStanding !== stage;
    if ((changed && picker.chance(0.8)) || session.sinceStanding >= 9) extra = picker.line(`status:${stage}`, STATUS[stage], lang);
    if (extra) session.sinceStanding = 0;
  }
  session.lastStanding = stage;

  let tip: string | null = null;
  if (wantsTip(v, session, intensity, picker, repeated)) {
    tip = picker.line(`tip:${v.theme}`, TIPS[v.theme], lang);
    if (tip) session.tipGiven();
  }

  const heavy = v.classification === "Mistake" || v.classification === "Blunder" || v.classification === "Miss";
  const takeback = heavy && opts.takebackAllowed ? picker.line("takeback:offer", TAKEBACK.offer, lang) : null;

  return {
    id: session.newId(),
    kind: "verdict",
    ply: v.ply,
    san: v.san,
    classification: v.classification,
    mood: moodFor(v.classification),
    headline,
    reasons,
    extra,
    tip,
    theme: v.theme,
    arrows: v.arrows,
    squares: v.squares,
    better: error && v.bestSan && v.bestUci && !v.isBest ? { san: v.bestSan, uci: v.bestUci } : null,
    takeback,
  };
}

export interface OwnMoveInfo {
  uci: string;
  san: string;
  fenBefore: string;
  /** Lucena chose a weaker move on purpose to give the player a chance. */
  mercy: boolean;
  /** The only good move there was. */
  onlyMove: boolean;
  /** Rating of the player's move before it, so a good one can be acknowledged. */
  afterUser: Classification | "";
  ply: number;
}

const OWN_KEY: Record<string, string> = {
  develop: "develop",
  castle: "castle",
  "center-pawn": "centerPawn",
  attack: "attack",
  capture: "capture",
  check: "check",
  retreat: "retreat",
  "rook-file": "rookFile",
  "central-piece": "centralPiece",
  king: "king",
  promote: "promote",
  move: "quiet",
};

/** How often each kind of own move is worth a remark; the rest she plays in silence. */
const OWN_CHANCE: Record<string, number> = { castle: 1, promote: 1, check: 0.8, capture: 0.7, attack: 0.65, rookFile: 0.5, develop: 0.45, centerPawn: 0.5, centralPiece: 0.4, retreat: 0.5, king: 0.5, quiet: 0.3 };

/** What Lucena says about her own move, or null when she just plays it. */
export function composeOwnNote(info: OwnMoveInfo, session: CoachSession, picker: Picker, lang: Lang): CoachNote | null {
  let key = "quiet";
  try {
    const idea = describeIdea(new Board(info.fenBefore), moveFromUci(info.uci));
    key = OWN_KEY[idea.kind] ?? "quiet";
  } catch {
    // an unreadable move is just a quiet one
  }
  const params = { san: info.san };
  let line: string | null = null;
  if ((info.afterUser === "Brilliant" || info.afterUser === "Great") && picker.chance(0.6)) {
    line = picker.line("own:hurt", OWN_HURT.bigLoss, lang, params);
  } else if (info.mercy && picker.chance(0.45)) {
    line = picker.line("own:mercy", OWN_MOVE.mercy, lang, params);
  } else if (info.onlyMove && picker.chance(0.7)) {
    line = picker.line("own:best", OWN_MOVE.best, lang, params);
  } else if (picker.chance(OWN_CHANCE[key] ?? 0.3)) {
    line = picker.line(`own:${key}`, OWN_MOVE[key], lang, params);
  }
  if (!line) return null;
  return infoNote(session, "own", line, "happy", info.ply);
}

/** Lucena's words when a hint arrives, with the move it points at. */
export function composeHintNote(session: CoachSession, picker: Picker, lang: Lang, best: { san: string; uci: string } | null, ply: number): CoachNote {
  const note = infoNote(session, "hint", picker.line("hint:given", HINT.given, lang) ?? "", "think", ply);
  note.better = best;
  return note;
}

/**
 * The first step of a hint: what kind of move to look for, without naming it.
 * The second step ({@link composeHintNote}) shows the move itself.
 */
export function composeIdeaHint(session: CoachSession, picker: Picker, lang: Lang, fenBefore: string, uci: string, threatened: boolean, ply: number): CoachNote {
  let key = "quiet";
  try {
    key = threatened ? "defend" : (OWN_KEY[describeIdea(new Board(fenBefore), moveFromUci(uci)).kind] ?? "quiet");
  } catch {
    // an unreadable move is a quiet one
  }
  const pool = HINT_IDEA[key] ?? HINT_IDEA.quiet;
  return infoNote(session, "hint", picker.line(`hintidea:${key}`, pool, lang) ?? "", "think", ply);
}
