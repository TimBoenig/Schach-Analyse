// Video ideas without writing anything: the best moments of the user's and
// friends' analysed games plus a library of known traps and famous games, each
// turned into a finished fast edit (or a "find the move" puzzle) with post texts
// for every platform. The script is built in the studio's AI-script format and
// read by importAiScript, so it goes through exactly the same checks as a script
// from an external AI.
//
// Tim's rules for his videos (2026-11-29) are built in: English texts, no emojis,
// no pinned headline, no reaction faces, short (about 10 to 16 s) and the move-cut
// camera of the edit look (every move cuts in close and back out).
import { applyFromStart } from "./leadIn";
import { Chess } from "chess.js";

import { importAiScript } from "./aiScript";
import { compile } from "./timeline";
import { TRAP_LIBRARY, type LibraryLine } from "./trapLibrary";
import type { Format, ReelLook, Side, StudioProject } from "./model";
import type { Classification, MoveData, StoredGame } from "../../domain/types";

export type IdeaSource = "mine" | "friend" | "library";
export type IdeaKind = "trap" | "classic" | "brilliant" | "punish" | "mate";
/** How an idea is cut: the fast edit, or a puzzle that stops before the punch. */
export type IdeaFormat = "edit" | "puzzle";

export interface IdeaMoments {
  hook: number;
  bait?: number;
  error?: number;
  key?: number;
  end: number;
  mate: boolean;
}

export interface VideoIdea extends IdeaMoments {
  /** Stable across sessions: the same moment is the same idea (so a used one is not offered again). */
  id: string;
  kind: IdeaKind;
  source: IdeaSource;
  /** English, used as the project name. */
  name: string;
  /** The game's SAN moves from the start position. */
  sans: string[];
  side: Side;
  score: number;
  /** Extra hashtag for the opening or game, without "#". */
  tag: string;
  /** For game ideas: whose game, the opponent, the date (shown only inside the app, never in the video or post). */
  player?: string;
  opponent?: string;
  date?: string;
  gameId?: string;
  /** SAN of the punch move, for the list. */
  keySan: string;
}

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
/** Upper limit for an edit built from an idea (seconds); the move cuts make it feel fast at this length. */
export const IDEA_MAX_SECONDS = 16;
/** At most this many moves are shown before the punch: a long build-up loses the viewer. */
const MAX_SHOWN = 10;

// ---------- the move list ----------

/** SAN moves of a PGN (headers, comments and variations ignored); stops at the first impossible move. */
export function sansOf(pgn: string): string[] {
  const chess = new Chess();
  try {
    chess.loadPgn(pgn);
  } catch {
    return [];
  }
  return chess.history();
}

export function pgnOf(sans: string[]): string {
  return sans.map((s, i) => (i % 2 === 0 ? `${i / 2 + 1}. ${s}` : s)).join(" ");
}

// ---------- ideas from the library ----------

export function libraryIdeas(lines: LibraryLine[] = TRAP_LIBRARY): VideoIdea[] {
  return lines.map((l, i) => {
    const sans = sansOf(l.pgn);
    const punch = l.key ?? l.end;
    return {
      id: `lib:${l.id}`,
      kind: l.kind,
      source: "library" as const,
      name: l.name,
      sans,
      side: l.side,
      // The library keeps its order (best known first) behind the user's own moments.
      score: 50 - i,
      tag: l.tag,
      hook: l.hook,
      bait: l.bait,
      error: l.error,
      key: l.key,
      end: l.end,
      mate: l.mate,
      keySan: sans[punch - 1] ?? "",
    };
  });
}

// ---------- ideas from analysed games ----------

const GOOD: Classification[] = ["Brilliant", "Great", "Best", "Excellent"];
const BAD: Classification[] = ["Blunder", "Mistake", "Miss"];

function movesOf(g: StoredGame): MoveData[] {
  const raw = g.moves_json as unknown;
  if (Array.isArray(raw)) return raw as MoveData[];
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

/** Which side the given names play in a game, or null. */
function sideOf(g: StoredGame, names: Set<string>): Side | null {
  if (names.has((g.white || "").toLowerCase())) return "white";
  if (names.has((g.black || "").toLowerCase())) return "black";
  return null;
}

/** Plies around a punch: a short way in, and the follow-up up to a mate when one comes soon. */
export function momentsAround(sans: string[], key: number, error: number | undefined): IdeaMoments {
  // A mate within three moves of the punch is the natural end of the clip.
  let end = Math.min(sans.length, key + 2);
  let mate = false;
  for (let p = key; p <= Math.min(sans.length, key + 6); p++) {
    if (sans[p - 1]?.endsWith("#")) {
      end = p;
      mate = true;
      break;
    }
  }
  const first = error ?? key;
  const hook = Math.max(1, first - 2, end - MAX_SHOWN + 1);
  return { hook, error: error && error >= hook && error < key ? error : undefined, key: mate && key === end ? undefined : key, end, mate };
}

/** A Chess960 game or a position set up by hand cannot be replayed from the start, and the video needs the way in. */
function replayable(g: StoredGame): boolean {
  return !g.chess960 && (!g.starting_fen || g.starting_fen.split(" ").slice(0, 4).join(" ") === START.split(" ").slice(0, 4).join(" "));
}

interface Candidate {
  kind: IdeaKind;
  key: number;
  error?: number;
  score: number;
}

/** The strong moments of one side in a game, best first: brilliant and great moves, punished blunders, mates. */
function candidatesOf(moves: MoveData[], side: Side): Candidate[] {
  const ours = (i: number) => (i % 2 === 0 ? "white" : "black") === side;
  const out: Candidate[] = [];
  moves.forEach((m, i) => {
    if (!ours(i)) return;
    const prev = moves[i - 1];
    const error = prev && BAD.includes(prev.classification) ? i : undefined;
    if (m.classification === "Brilliant") out.push({ kind: "brilliant", key: i + 1, error, score: 100 });
    else if (m.classification === "Great") out.push({ kind: "brilliant", key: i + 1, error, score: 72 });
    else if (prev?.classification === "Blunder" && GOOD.includes(m.classification)) out.push({ kind: "punish", key: i + 1, error, score: 62 });
    if (m.san.endsWith("#")) {
      // The mate is the punch; the opponent's last real mistake before it is the error.
      let err: number | undefined;
      for (let j = i - 1; j >= Math.max(0, i - 7); j -= 2)
        if (BAD.includes(moves[j].classification)) {
          err = j + 1;
          break;
        }
      out.push({ kind: "mate", key: i + 1, error: err, score: 80 + Math.max(0, 20 - i / 4) });
    }
  });
  // Stable: equal scores keep the game order.
  return out.map((c, i) => ({ c, i })).sort((a, b) => b.c.score - a.c.score || a.i - b.i).map((x) => x.c);
}

const NAME_OF: Record<IdeaKind, string> = {
  mate: "Mate from a real game",
  punish: "One mistake, punished",
  brilliant: "Brilliant move from a real game",
  trap: "A trap from a real game",
  classic: "A real game",
};

/**
 * Clip ideas from one game, for the clip maker on the analysis page: the strongest moments of the given side first,
 * then the other side's, and when the game has none at all, its last moves. Empty only when the game cannot be replayed.
 */
export function clipIdeas(g: StoredGame, side: Side, max = 4): VideoIdea[] {
  if (!replayable(g)) return [];
  const moves = movesOf(g);
  const sans = moves.map((m) => m.san);
  if (sans.length < 2 || sansOf(pgnOf(sans)).length !== sans.length) return [];
  const other: Side = side === "white" ? "black" : "white";
  const picks = [...candidatesOf(moves, side).map((c) => ({ c, s: side })), ...candidatesOf(moves, other).map((c) => ({ c, s: other }))];
  const seen = new Set<number>();
  const out: VideoIdea[] = [];
  for (const { c, s } of picks) {
    if (seen.has(c.key) || out.length >= max) continue;
    seen.add(c.key);
    out.push(ideaOf(g, sans, s, c, momentsAround(sans, c.key, c.error)));
  }
  if (!out.length) {
    // No standout move: the end of the game is still a clip (the last blow and the final position).
    const last = sans.length;
    const lastSide: Side = last % 2 === 1 ? "white" : "black";
    out.push(ideaOf(g, sans, lastSide, { kind: sans[last - 1].endsWith("#") ? "mate" : "punish", key: last, score: 0 }, momentsAround(sans, last, undefined), "How the game was decided"));
  }
  return out;
}

function ideaOf(g: StoredGame, sans: string[], side: Side, c: Candidate, mom: IdeaMoments, name = NAME_OF[c.kind]): VideoIdea {
  return {
    id: `game:${g.id}:${c.key}`,
    kind: c.kind,
    source: "mine",
    name,
    sans,
    side,
    score: c.score,
    tag: "chesstactics",
    ...mom,
    opponent: side === "white" ? g.black : g.white,
    player: side === "white" ? g.white : g.black,
    date: g.date,
    gameId: g.id,
    keySan: sans[c.key - 1] ?? "",
  };
}

interface GameIdeaOptions {
  /** The user's own account names. */
  mine: string[];
  /** Friends' account names, each with the name to show for the friend. */
  friends?: { name: string; usernames: string[] }[];
  /** For the age bonus; defaults to now. */
  now?: number;
}

/** The best moment of every analysed game of the user or a friend, as video ideas (best first). */
export function gameIdeas(games: StoredGame[], o: GameIdeaOptions): VideoIdea[] {
  const mine = new Set(o.mine.map((n) => n.toLowerCase()));
  const friendNames = new Map<string, string>();
  for (const f of o.friends ?? []) for (const u of f.usernames) friendNames.set(u.toLowerCase(), f.name);
  const friends = new Set(friendNames.keys());
  const now = o.now ?? Date.now();
  const out: VideoIdea[] = [];
  for (const g of games) {
    if (g.deleted || !replayable(g)) continue;
    const moves = movesOf(g);
    if (moves.length < 6 || !moves.some((m) => m.classification)) continue;
    const ownSide = sideOf(g, mine);
    const friendSide = ownSide ? null : sideOf(g, friends);
    const side = ownSide ?? friendSide;
    if (!side) continue;
    const sans = moves.map((m) => m.san);
    if (sansOf(pgnOf(sans)).length !== sans.length) continue;
    const b = candidatesOf(moves, side)[0];
    if (!b) continue;
    const at = (g.timestamp || 0) * 1000 || Date.parse(g.date.replace(/\./g, "-")) || 0;
    const ageDays = at ? Math.max(0, (now - at) / 86_400_000) : 365;
    const won = (side === "white" && g.result === "1-0") || (side === "black" && g.result === "0-1");
    const score = b.score + Math.max(0, 25 - ageDays / 6) + (won ? 8 : 0) - (ownSide ? 0 : 12);
    const mom = momentsAround(sans, b.key, b.error);
    const player = ownSide ? (side === "white" ? g.white : g.black) : (friendNames.get((side === "white" ? g.white : g.black).toLowerCase()) ?? "");
    out.push({ ...ideaOf(g, sans, side, b, mom), source: ownSide ? "mine" : "friend", score, player });
  }
  return out.sort((a, b) => b.score - a.score);
}

// ---------- idea -> script ----------

/** How the first second grabs: the result first and then "rewind", or straight into the position with a caption line. */
export type IdeaHook = "flash" | "line";
export const IDEA_HOOKS: IdeaHook[] = ["flash", "line"];
/**
 * The edit looks a plan clip is made in. All of them carry colour: the grey classic look measured at a saturation of about 10
 * against 15 to 60 in the viral reference clips, and read as "dead" (Tim, 2026-11-30).
 */
export const IDEA_LOOKS: ReelLook[] = ["neon", "aura", "comic", "cinema"];

export interface ScriptOptions {
  format?: IdeaFormat;
  /** Picture format of the clip; 9:16 for TikTok, Reels and Shorts. */
  aspect?: Format;
  /** Edit look; by default one of IDEA_LOOKS picked from the idea, so a week of clips does not look the same. */
  look?: ReelLook;
  hook?: IdeaHook;
  /** End on an outro card. Off by default: the clip ends on its climax and loops straight back into the hook. */
  outro?: boolean;
  /** Text under the brand on the outro card (default: a follow line that fits the idea). */
  outroText?: string;
  /** Start in the starting position: the game up to the hook is played fast in front of it (see leadIn.ts). */
  fromStart?: boolean;
}

type Obj = Record<string, unknown>;

/** A stable number per idea, for picking lines and looks that differ between neighbouring ideas. */
export function ideaSeed(idea: Pick<VideoIdea, "id">): number {
  return [...idea.id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);
}
export const lookFor = (idea: Pick<VideoIdea, "id">): ReelLook => IDEA_LOOKS[ideaSeed(idea) % IDEA_LOOKS.length];
export const hookFor = (idea: Pick<VideoIdea, "id">): IdeaHook => IDEA_HOOKS[(ideaSeed(idea) >> 3) % IDEA_HOOKS.length];

const OUTRO: Record<IdeaKind, string> = {
  trap: "Follow for more traps",
  classic: "Follow for more legends",
  brilliant: "Follow for more",
  punish: "Follow for more",
  mate: "Follow for more",
};

/**
 * The words on screen. Most people watch muted, so the story has to be readable: a short hook line in the first second and one or
 * two words on every beat, in word boxes (*gold* and ~coral~ key words), never a sentence. English, no emojis.
 */
const HOOK_LINE: Record<IdeaKind, string[]> = {
  trap: ["Most players *fall for this*", "One natural move. *Game over.*", "Never grab *this piece*"],
  classic: ["The most famous *finish* ever", "Nobody saw *this* coming"],
  brilliant: ["Found this in a *real game*", "Would you *see this?*"],
  punish: ["One mistake. *Watch.*", "He thought it was *free*"],
  mate: ["Can you see *the mate?*", "Watch the king *disappear*"],
};
const pickLine = (list: string[], idea: VideoIdea) => list[ideaSeed(idea) % list.length];
const moves = (plies: number) => Math.max(1, Math.ceil(plies / 2));

/** The edit scenes from the hook to the end, before any squeezing. *//** The edit scenes from the hook to the end, before any squeezing. */
function editScenes(idea: VideoIdea, from = idea.hook): Obj[] {
  const out: Obj[] = [];
  for (let p = from; p <= idea.end; p++) {
    const san = idea.sans[p - 1] ?? "";
    const s: Obj = { zugNr: p, dauer: 1.3 };
    if (p === idea.end && idea.mate) Object.assign(s, { dauer: 4, stempel: "#", effekte: { matt: 1, zeitlupe: 1, hitstop: 1, wackeln: 1 } });
    // i18n: format words of the script, not texts
    else if (p === idea.key) Object.assign(s, { dauer: 2.6, bewertung: "brillant", stempel: "!!", effekte: { wackeln: 0.6 } });
    // i18n: format words of the script, not texts
    else if (p === idea.error) Object.assign(s, { bewertung: "patzer", stempel: "??", effekte: { hitstop: 1, invert: 1, glitch: 0.6, wackeln: 0.4 } });
    else if (p === idea.bait) Object.assign(s, { stempel: "!?", effekte: { hitstop: 1, wackeln: 0.3 } });
    else if (p === from) Object.assign(s, { effekte: { punch: 0.5 } });
    else if (san.includes("+")) Object.assign(s, { effekte: { wackeln: 0.3 } });
    out.push(s);
  }
  return out;
}

const quiet = (s: Obj) => !s.stempel && !s.bewertung && !s.karte;
const plain = (s: Obj) => quiet(s) && !s.effekte && typeof s.zugNr === "number";
const checkOnly = (s: Obj) => quiet(s) && typeof s.zugNr === "number" && JSON.stringify(s.effekte ?? {}) === JSON.stringify({ wackeln: 0.3 });
const total = (scenes: Obj[]) => scenes.reduce((n, s) => n + Number(s.dauer), 0);

/**
 * Two quiet moves in a row become one scene of 2 s until the clip fits: first plain moves,
 * then a check with its reply. The hook (scene 0) and every impact keep their own scene.
 */
function squeeze(scenes: Obj[], max: number): Obj[] {
  const out = scenes.slice();
  for (const ok of [plain, (s: Obj) => plain(s) || checkOnly(s)]) {
    for (let i = 1; i < out.length - 1 && total(out) > max; i++) {
      const a = out[i];
      const b = out[i + 1];
      if (ok(a) && ok(b)) out.splice(i, 2, { zugNr: `${a.zugNr}-${b.zugNr}`, dauer: 2 });
    }
  }
  return out;
}

/** The finished script (AI-script format, German field names) for an idea. */
export function ideaScript(idea: VideoIdea, o: ScriptOptions = {}): Obj {
  const format = o.format ?? "edit";
  const punch = idea.key ?? idea.end;
  const hook = format === "puzzle" ? "line" : (o.hook ?? hookFor(idea));
  let scenes: Obj[];
  if (format === "puzzle") {
    // The position before the punch, a question with a countdown, then the punch and its follow-up.
    const toMove = punch % 2 === 1 ? "White" : "Black";
    scenes = [
      { zugNr: Math.max(1, punch - 1), dauer: 1.3, effekte: { punch: 0.5 }, untertitel: "Only *one move* wins" },
      // The question as big word boxes over the countdown (the card's own small title is left empty): readable on mute, and short.
      { karte: "frage", untertitel: `${toMove} to move. *Find it.*`, countdown: 3, dauer: 3.3 },
      ...editScenes({ ...idea, error: undefined, bait: undefined }, punch),
    ];
  } else scenes = editScenes(idea);
  // The words of the beats: the error, the bait, the punch and the end.
  for (const sc of scenes) {
    const p = typeof sc.zugNr === "number" ? sc.zugNr : 0;
    if (!p || sc.untertitel) continue;
    if (p === idea.end) sc.untertitel = idea.mate ? "*Checkmate.*" : "*Game over.*";
    else if (p === idea.key) sc.untertitel = "*Brilliant.*";
    else if (p === idea.error) sc.untertitel = "~Big mistake.~";
    else if (p === idea.bait) sc.untertitel = "Free piece?";
    else if (String(idea.sans[p - 1]).includes("+")) sc.untertitel = "*Check!*";
  }
  if (format !== "puzzle") scenes[0].untertitel = pickLine(HOOK_LINE[idea.kind], idea);
  scenes = squeeze(scenes, IDEA_MAX_SECONDS - (hook === "flash" ? 2.6 : 1.3));
  if (hook === "flash") {
    // Payoff first: the punch lands in the very first second, then the clip jumps back and shows how it came to that.
    scenes[0] = { ...scenes[0], untertitel: `Rewind *${moves(punch - idea.hook + 1)} moves*` };
    // i18n: format words of the script, not texts
    scenes.unshift({ zugNr: punch, dauer: 1.3, stempel: idea.mate && punch === idea.end ? "#" : "!!", effekte: { hitstop: 1, wackeln: 0.6 }, untertitel: "How did *this* happen?" });
  }
  if (format === "puzzle") scenes[scenes.length - 1].untertitel = "Did you *find it?*";
  // i18n: format words of the script, not texts
  if (o.outro) scenes.push({ karte: "abspann", titel: o.outroText ?? (format === "puzzle" ? "Did you find it?" : OUTRO[idea.kind]), dauer: o.outroText ? 2 : 1.3 });
  const look = o.look ?? lookFor(idea);
  return {
    videoart: "edit",
    titel: idea.name,
    plattform: "tiktok",
    ...(o.aspect && o.aspect !== "9:16" ? { format: o.aspect } : {}),
    // i18n: format words of the script, not texts
    perspektive: idea.side === "black" ? "schwarz" : "weiss",
    schnittstil: look,
    // i18n: format words of the script, not texts
    design: { untertitelStil: "wortkaesten" },
    laenge: Math.round(total(scenes) * 10) / 10,
    pgn: pgnOf(idea.sans.slice(0, idea.end)),
    szenen: scenes,
  };
}

/** The finished studio project for an idea, with the post texts attached (or null when the moves do not replay). */
export function ideaProject(idea: VideoIdea, o: ScriptOptions = {}): StudioProject | null {
  const r = importAiScript(JSON.stringify(ideaScript(idea, o)), { art: "edit", platform: "tiktok", tighten: false });
  if (!r.project || r.errors.length) return null;
  const base = o.fromStart ? applyFromStart(r.project, true) : r.project;
  return { ...base, name: idea.name, post: postFor(idea, "tiktok", o.format ?? "edit"), updatedAt: Date.now() };
}

/** Seconds the built clip lasts. */
export function ideaSeconds(project: StudioProject): number {
  return compile(project).total;
}

// ---------- post texts ----------

export type PostPlatform = "tiktok" | "reels" | "shorts";
export const POST_PLATFORMS: PostPlatform[] = ["tiktok", "reels", "shorts"];

const CAPTION: Record<IdeaKind, string[]> = {
  trap: ["Most players fall for this. Would you?", "Play this tonight and thank me later.", "One natural move and it is over."],
  classic: ["Played over 150 years ago and still unreal.", "The most famous finish in chess history."],
  brilliant: ["Would you have found this move?", "Found this in a real game. Would you?"],
  punish: ["One mistake was all it took.", "Never take that pawn."],
  mate: ["Did you see the mate coming?", "How fast can you spot the finish?"],
};
const COMMENT: Record<IdeaKind, string> = {
  trap: "Which opening trap should I show next?",
  classic: "Which legendary game should be next?",
  brilliant: "What would you have played instead?",
  punish: "Where exactly did it go wrong?",
  mate: "When did you see it coming?",
};
const PLATFORM_TAGS: Record<PostPlatform, string[]> = {
  tiktok: ["#chess", "#chesstok"],
  reels: ["#chess", "#chessreels"],
  shorts: ["#chess", "#shorts"],
};

/** Caption, hashtags and a first comment for one platform. No emojis, no player names, the punchline is not given away. */
export function postFor(idea: VideoIdea, platform: PostPlatform, format: IdeaFormat = "edit"): string {
  const list = CAPTION[idea.kind];
  // The same idea always gets the same line; neighbouring ideas get different ones.
  const pick = [...idea.id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % list.length;
  const named = idea.source === "library" ? `${idea.name}. ` : "";
  const caption = format === "puzzle" ? `${idea.side === "black" ? "Black" : "White"} to move. Comment your answer before the solution.` : `${named}${list[pick]}`;
  const kindTag = idea.kind === "trap" ? "#chesstraps" : idea.kind === "classic" ? "#chesshistory" : format === "puzzle" ? "#chesspuzzle" : "#chesstactics";
  const tags = [...new Set([...PLATFORM_TAGS[platform], kindTag, `#${idea.tag}`])].slice(0, 5).join(" ");
  return `${caption}\n\n${tags}\n\nFirst comment: ${format === "puzzle" ? "Answer below, no peeking." : COMMENT[idea.kind]}`;
}
