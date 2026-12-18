// What a social post shows: slides (board positions with the app's badges and
// eval bar, a legend's style card, a closing card) and the text per platform.
// Pure and engine-free: evaluations come in through `Evaluate`, so tests and
// the dry run use the same code as the scheduled run.
import { Chess } from "chess.js";

import { LEGENDS, STYLE_KEYS, type StyleKey } from "../src/domain/profile/lookalike";
import type { Classification } from "../src/domain/types";
import { tr } from "../src/i18n";
import { TRAP_LIBRARY, type LibraryLine } from "../src/ui/studio/trapLibrary";
import { HASHTAGS, pickText, type TextPick } from "./texts";

export type Format = "puzzle" | "trap" | "legend" | "news" | "reel";
export type Platform = "x" | "threads" | "instagram" | "bluesky" | "facebook";
export const PLATFORMS: readonly Platform[] = ["x", "threads", "instagram", "bluesky", "facebook"];

/** White's view: cp > 0 = White better (the engine answers for the side to move). */
export interface Score {
  cp: number | null;
  mate: number | null;
  /** Shown instead of the number, e.g. "1-0" after mate. */
  label?: string;
}
export type Evaluate = (fen: string) => Promise<Score>;

export interface BoardSlide {
  kind: "board";
  fen: string;
  flipped: boolean;
  lastMove?: { from: string; to: string };
  badge?: Classification | "Checkmate";
  arrows?: { from: string; to: string; kind: "best" | "wrong" | "played" }[];
  score?: Score;
  chip?: string;
  title: string;
  sub?: string;
}
export interface LegendSlide {
  kind: "legend";
  name: string;
  known: string;
  style: string;
  axes: { label: string; value: number }[];
  title: string;
}
export interface CtaSlide {
  kind: "cta";
  title: string;
  lines: string[];
  url: string;
}
/** Photo slide of the news slideshow: picture full-bleed, big headline, page dots. No photo = own graphic. */
export interface NewsSlide {
  kind: "news";
  kicker: string;
  title: string;
  source?: string;
  photo?: { url: string; credit: string };
  page: number;
  pages: number;
}
export type Slide = BoardSlide | LegendSlide | CtaSlide | NewsSlide;

export interface PostPart {
  text: string;
  /** Indexes into the draft's slides. */
  images: number[];
}
export interface PlatformPost {
  main: PostPart;
  reply?: PostPart;
}

export interface Draft {
  /** Same content = same key: the anti-duplicate check compares keys. */
  key: string;
  format: Format;
  title: string;
  slides: Slide[];
  /** Alt text per slide (accessibility on every platform). */
  alt: string[];
  posts: Record<Platform, PlatformPost>;
  /** Template ids used, so the next drafts avoid them. */
  templates: string[];
  credit?: string;
  /** Reels: the 3D promo video `scripts/video.py make RECIPE --seed N` renders for this draft. */
  video?: { recipe: string; seed: number };
}

export const SITE = "https://endgameking.com";

/** Landing link with the platform as utm_source (the admin dashboard counts visits per source). */
export function siteLink(platform: Platform, format: Format): string {
  return `${SITE}/?utm_source=${platform}&utm_medium=social&utm_campaign=${format}`;
}

const sideName = (white: boolean) => (white ? "White" : "Black");

function play(moves: string[], upTo = moves.length): { chess: Chess; last?: { from: string; to: string; san: string } } {
  const chess = new Chess();
  let last: { from: string; to: string; san: string } | undefined;
  for (const m of moves.slice(0, upTo)) {
    const mv = chess.move(m);
    last = { from: mv.from, to: mv.to, san: mv.san };
  }
  return { chess, last };
}

const sanList = (pgn: string) => pgn.split(/\s+/).filter((tk) => tk && !/^\d+\.+$/.test(tk) && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(tk));

// ---------------------------------------------------------------- puzzle ----

/** The parts of Lichess' /api/puzzle/daily answer the post uses (puzzles are CC0). */
export interface LichessPuzzle {
  game: { pgn: string };
  puzzle: { id: string; rating: number; solution: string[]; themes: string[] };
}

const uciMove = (uci: string) => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });

/** "Mate in 2" from the themes, else what the solver has to achieve. */
export function puzzleGoal(themes: string[]): string {
  const mate = themes.map((th) => /^mateIn(\d)$/.exec(th)).find(Boolean);
  if (mate) return `mate in ${mate[1]}`;
  if (themes.includes("mate")) return "deliver mate";
  if (themes.includes("equality")) return "save the game";
  return "win material";
}

/** A puzzle from any source: the moves up to the start, then the solution (SAN or UCI). */
export interface PuzzleSource {
  key: string;
  title: string;
  moves: string[];
  solution: string[];
  goal: string;
  /** "Rated 1900 on Lichess" or "From The Opera Game": said in the text and on the chip. */
  source: string;
  chip: string;
  credit?: string;
}

export function lichessSource(p: LichessPuzzle): PuzzleSource {
  const rating = Math.round(p.puzzle.rating);
  return {
    key: `puzzle:lichess:${p.puzzle.id}`,
    title: `Lichess puzzle ${p.puzzle.id} (${rating})`,
    // The game's moves end where the puzzle starts: the solver is to move.
    moves: sanList(p.game.pgn),
    solution: p.puzzle.solution,
    goal: puzzleGoal(p.puzzle.themes),
    source: `Rated ${rating} on Lichess`,
    chip: `Lichess rating ${rating}`,
    credit: `Puzzle: lichess.org/training/${p.puzzle.id} (CC0)`,
  };
}

/** The finishing combination of a famous game (`key` to `end` of the library line). */
export function classicSource(line: LibraryLine): PuzzleSource {
  if (!line.key) throw new Error(`${line.id} has no key move`);
  const moves = sanList(line.pgn);
  const solverMoves = Math.ceil((line.end - line.key + 1) / 2);
  return {
    key: `puzzle:classic:${line.id}`,
    title: `${line.name} finish`,
    moves: moves.slice(0, line.key - 1),
    solution: moves.slice(line.key - 1, line.end),
    goal: line.mate ? `mate in ${solverMoves}` : "win material",
    source: `From ${line.name.replace(/^The /, "the ")}`,
    chip: line.name,
  };
}

const playAny = (chess: Chess, m: string) => (/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m) ? chess.move(uciMove(m)) : chess.move(m));

export async function puzzleDraft(p: PuzzleSource, evaluate: Evaluate, recent: string[], promo = true): Promise<Draft> {
  const { chess, last } = play(p.moves);
  const startFen = chess.fen();
  const white = chess.turn() === "w";
  const sans: string[] = [];
  const fullmove = Number(startFen.split(" ")[5]);
  // One slide per solver move: the position after it, the line so far and one plain fact about the move.
  // The opponent's reply is drawn as an arrow on that slide, so no move happens off-screen between slides.
  const steps: BoardSlide[] = [];
  for (let i = 0; i < p.solution.length; i += 2) {
    const mv = playAny(chess, p.solution[i]); // throws on a solution that does not fit the position
    sans.push(mv.san);
    const fen = chess.fen();
    const note = stepNote(mv.captured, chess);
    const mate = chess.isCheckmate();
    const reply = p.solution[i + 1] !== undefined ? playAny(chess, p.solution[i + 1]) : undefined;
    if (reply) sans.push(reply.san);
    steps.push({
      kind: "board",
      fen,
      flipped: !white,
      lastMove: { from: mv.from, to: mv.to },
      badge: mate ? "Checkmate" : "Best",
      arrows: [{ from: mv.from, to: mv.to, kind: "best" }, ...(reply ? [{ from: reply.from, to: reply.to, kind: "played" as const }] : [])],
      score: await evaluate(fen),
      chip: p.chip,
      title: lineText(sans, white, fullmove),
      sub: [note, reply && `${sideName(!white)} answers ${reply.san}.`].filter(Boolean).join(" ") || undefined,
    });
  }
  const line = lineText(sans, white, fullmove);
  const slides: Slide[] = [
    { kind: "board", fen: startFen, flipped: !white, lastMove: last && { from: last.from, to: last.to }, chip: p.chip, title: `${sideName(white)} to move`, sub: `Find the move: ${p.goal}.` },
    ...steps,
    ctaSlide("puzzle"),
  ];
  return assemble({
    key: p.key,
    format: "puzzle",
    title: p.title,
    slides,
    vars: { source: p.source, side: sideName(white), goal: p.goal, line },
    recent,
    promo,
    credit: p.credit,
    alt: [`Chess position, ${sideName(white)} to move. Goal: ${p.goal}. ${p.source}.`, ...steps.map((st, i) => `Solution, move ${i + 1}: ${st.title}. ${st.sub ?? ""}`.trim()), ctaAlt],
  });
}

const PIECE_NAME: Record<string, string> = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen" };

/** One plain fact about a solution move, so a reader can follow it without an engine. */
function stepNote(captured: string | undefined, chess: Chess): string | undefined {
  if (chess.isCheckmate()) return "Checkmate. The king has no escape.";
  if (chess.inCheck()) return "Check. The opponent has to respond.";
  if (captured) return `Takes the ${PIECE_NAME[captured]}.`;
  return undefined;
}

/** Easy enough for a casual audience: rated at most `maxRating` and at most three solver moves (mate in 3 at most). */
export function isEasyPuzzle(p: LichessPuzzle, maxRating = 1400): boolean {
  return p.puzzle.rating <= maxRating && p.puzzle.solution.length <= 5;
}

/** "24. Qh5+ Kg8 25. Qf7#": the solution with the game's move numbers. */
export function lineText(sans: string[], whiteStarts: boolean, fullmove: number): string {
  const out: string[] = [];
  sans.forEach((s, i) => {
    const whiteMove = whiteStarts ? i % 2 === 0 : i % 2 === 1;
    const n = fullmove + Math.floor((i + (whiteStarts ? 0 : 1)) / 2);
    if (whiteMove) out.push(`${n}. ${s}`);
    else out.push(i === 0 ? `${n}... ${s}` : s);
  });
  return out.join(" ");
}

// ------------------------------------------------------------------ trap ----

export async function trapDraft(line: LibraryLine, evaluate: Evaluate, recent: string[], promo = true): Promise<Draft> {
  const moves = sanList(line.pgn);
  const flipped = line.side === "black";
  const at = async (ply: number, extra: Omit<BoardSlide, "kind" | "fen" | "flipped">): Promise<BoardSlide> => {
    const { chess } = play(moves, ply);
    return { kind: "board", fen: chess.fen(), flipped, ...extra, score: await evaluate(chess.fen()) };
  };
  const mv = (ply: number) => play(moves, ply).last!;
  const moveNo = (ply: number) => `${Math.ceil(ply / 2)}.${ply % 2 ? "" : ".."} ${mv(ply).san}`;
  const slides: Slide[] = [];
  const hook = await at(line.hook - 1, { title: line.name, sub: "Looks like a normal opening. It is not." });
  delete hook.score; // no bar on the hook: it would give the trap away
  slides.push(hook);
  const errorPly = line.error ?? line.bait ?? line.hook;
  const err = mv(errorPly);
  slides.push(
    await at(errorPly, {
      lastMove: err,
      badge: "Blunder",
      arrows: [{ from: err.from, to: err.to, kind: "wrong" }],
      title: `${moveNo(errorPly)}??`,
      sub: "The natural move. It loses.",
    }),
  );
  if (line.key && line.key !== line.end) {
    const k = mv(line.key);
    slides.push(await at(line.key, { lastMove: k, badge: "Brilliant", arrows: [{ from: k.from, to: k.to, kind: "best" }], title: `${moveNo(line.key)}!!`, sub: "The punishment." }));
  }
  const e = mv(line.end);
  const endSub = line.mate ? `Checkmate in ${Math.ceil(line.end / 2)} moves.` : "Material gone, game over.";
  slides.push(await at(line.end, { lastMove: e, badge: line.mate ? "Checkmate" : "Brilliant", title: moveNo(line.end), sub: endSub }));
  slides.push(ctaSlide("trap"));
  const moveCount = Math.ceil(line.end / 2);
  const vars = { name: line.name, side: sideName(!flipped), loser: sideName(flipped), moves: moveCount, error: `${moveNo(errorPly)}`, tag: line.tag };
  return assemble({
    key: `trap:${line.id}`,
    format: "trap",
    title: line.name,
    slides,
    vars,
    recent,
    promo,
    tags: [line.tag],
    alt: slides.map((s) => (s.kind === "board" ? `Chess position: ${s.title}. ${s.sub ?? ""}`.trim() : ctaAlt)),
  });
}

// ---------------------------------------------------------------- legend ----

/** Only players who died long ago: living people are not put into adverts. */
export const POST_LEGENDS = ["morphy", "capablanca", "rubinstein", "tal", "petrosian", "fischer"] as const;

const AXIS_EN: Record<StyleKey, string> = { aggression: "Aggression", tactical: "Tactics", trading: "Trades pieces", risk: "Risk", endgame: "Endgames" };

export function legendDraft(id: string, recent: string[], promo = true): Draft {
  const l = LEGENDS.find((x) => x.id === id);
  if (!l) throw new Error(`unknown legend ${id}`);
  const raw = tr("en", l.known);
  const known = raw.charAt(0).toUpperCase() + raw.slice(1);
  const style = tr("en", l.style);
  const axes = STYLE_KEYS.map((k) => ({ label: AXIS_EN[k], value: l.axes[k] }));
  const top = [...axes].sort((a, b) => b.value - a.value)[0];
  const slides: Slide[] = [
    { kind: "legend", name: l.name, known, style, axes, title: `Do you play like ${l.name.split(" ").pop()}?` },
    ctaSlide("legend"),
  ];
  const vars = { name: l.name, last: l.name.split(" ").pop()!, known, style, top: top.label.toLowerCase() };
  return assemble({
    key: `legend:${l.id}`,
    format: "legend",
    title: l.name,
    slides,
    vars,
    recent,
    promo,
    alt: [`Style card of ${l.name}: ${axes.map((a) => `${a.label} ${a.value}`).join(", ")}. Our reading of a famous style.`, ctaAlt],
  });
}

// ------------------------------------------------------------------ reel ----

/** Video recipes that stand alone without a song (web/video/recipes), with a caption line that says what the video shows. */
export const REELS: Record<string, string> = {
  hungqueen: "A knight takes the queen you left hanging, and the whole game goes with her.",
  onebadmove: "One bad move, and everything falls down to the king.",
  knightfork: "Nobody respected the knight. Then it forked king and queen.",
  earlyqueen: "The queen came out on move 2. It did not end well.",
  pawnking: "One pawn against an army, all the way to a new queen.",
  lonequeen: "One queen against the whole white army.",
  retro: "A pawn runs down the endless grid and becomes a queen.",
  space: "Chess without gravity: one pawn against the whole fleet.",
  stadium: "Under the floodlights, one pawn knocks the king into the stands.",
  jungle: "Alone in the jungle: the king against the pack.",
  deep: "A king sinks to the seabed and comes back up for the queen.",
};

/** The recipe used longest ago (never used first); each round of a recipe takes the next seed, so it is another cut. */
export function nextReel(history: History): { recipe: string; seed: number } {
  const keys = [...history.keys]; // newest first, like the issues they come from
  const last = (r: string) => {
    const i = keys.findIndex((k) => k.startsWith(`reel:${r}:`));
    return i < 0 ? Infinity : i;
  };
  const recipe = Object.keys(REELS).reduce((a, b) => (last(b) > last(a) ? b : a));
  return { recipe, seed: keys.filter((k) => k.startsWith(`reel:${recipe}:`)).length + 1 };
}

/** A reel ends on the site address, so it is always the promotional kind; the caption describes the video. */
export function reelDraft(recipe: string, seed: number, recent: string[]): Draft {
  const line = REELS[recipe];
  if (!line) throw new Error(`unknown reel recipe ${recipe}`);
  const d = assemble({ key: `reel:${recipe}:${seed}`, format: "reel", title: `Reel ${recipe} (cut ${seed})`, slides: [], vars: { line }, recent, promo: true, alt: [`Short animated chess video: ${line}`] });
  return { ...d, video: { recipe, seed } };
}

// ------------------------------------------------------------------ shared ----

const ctaAlt = "EndGameKing: free analysis of all your chess.com and Lichess games at endgameking.com";

function ctaSlide(format: Format): CtaSlide {
  const titles: Record<Format, string> = {
    puzzle: "How often do you miss moves like this?",
    trap: "Which traps do you fall for?",
    legend: "Which legend plays like you?",
    news: "Chess news, every day",
    reel: "",
  };
  const lines: Record<Format, string[]> = {
    puzzle: ["Every one of your games, checked by an engine", "Your missed wins, sorted by pattern", "Free, no install"],
    trap: ["Every one of your games, checked by an engine", "The openings that cost you the most", "Free, no install"],
    legend: ["Your style measured from your own games", "Matched against 15 famous players", "Free, no install"],
    news: [],
    reel: [],
  };
  return { kind: "cta", title: titles[format], lines: lines[format], url: "endgameking.com" };
}

interface AssembleInput {
  key: string;
  format: Format;
  title: string;
  slides: Slide[];
  vars: Record<string, string | number>;
  recent: string[];
  /** Promotional draft: link and sales line. Otherwise the post is pure content. */
  promo: boolean;
  /** Extra hashtags that fit the item (e.g. the opening). */
  tags?: string[];
  alt: string[];
  credit?: string;
}

function assemble(a: AssembleInput): Draft {
  const used: string[] = [];
  const pick = (slot: string, platform: Platform): string => {
    const p: TextPick = pickText(a.format, slot, { ...a.vars, url: siteLink(platform, a.format) }, [...a.recent, ...used]);
    used.push(p.id);
    return p.text;
  };
  const n = a.slides.length;
  const cta = n - 1;
  const boards = a.slides.map((_, i) => i).filter((i) => i !== cta);
  const credit = a.credit ? `\n\n${a.credit}` : "";
  const puzzle = a.format === "puzzle";
  // Puzzles keep the answer out of the first post; the reply (or slide 2) gives it.
  const spoilerFree = puzzle ? [0] : boards.slice(0, 4);
  const answer = puzzle ? boards.slice(1, 5) : [];
  // Without promo, X and Threads only reply with a puzzle's answer, and nothing else.
  const reply = (pf: Platform): PostPart | undefined => (a.promo ? { text: pick("reply", pf) + credit, images: answer } : puzzle ? { text: pick("answer", pf) + credit, images: answer } : undefined);
  const tags = [...new Set([...(a.tags ?? []), ...HASHTAGS[a.format]])];
  const start = hashOf(a.key) % tags.length;
  const hashtags = ["chess", ...[...tags.slice(start), ...tags.slice(0, start)].slice(0, 2)].map((t) => `#${t}`).join(" ");
  const posts: Record<Platform, PlatformPost> = {
    x: { main: { text: pick("x", "x"), images: spoilerFree }, reply: reply("x") },
    threads: { main: { text: pick("threads", "threads"), images: puzzle ? [0] : boards }, reply: reply("threads") },
    // Instagram: no clickable links in captions, so the last slide carries the address.
    instagram: { main: { text: [pick("instagram", "instagram"), a.promo ? pick("igpitch", "instagram") : "", hashtags].filter(Boolean).join("\n\n") + credit, images: a.slides.map((_, i) => i) } },
    // Bluesky does not punish links: on promo drafts the link sits in the post itself.
    bluesky: { main: { text: pick("bluesky", "bluesky") + (a.promo ? `\n\n${pick("bspitch", "bluesky")}` : ""), images: spoilerFree }, reply: puzzle ? { text: pick("answer", "bluesky") + credit, images: answer } : undefined },
    // Facebook page: same style as Threads, link only in the first comment on promo drafts.
    facebook: { main: { text: pick("threads", "facebook"), images: puzzle ? [0] : boards }, reply: reply("facebook") },
  };
  return { key: a.key, format: a.format, title: a.title, slides: a.slides, alt: a.alt, posts, templates: used, credit: a.credit };
}

function hashOf(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Every third draft is promotional; the rest give value only (link-heavy feeds get less reach). */
export const isPromo = (draftsSoFar: number) => draftsSoFar % 3 === 0;

// --------------------------------------------------------------- choosing ----

export interface History {
  /** Keys already drafted or posted. */
  keys: Set<string>;
  /** Template ids of the latest drafts, newest first. */
  templates: string[];
  /** Formats of the latest drafts, newest first. */
  formats: Format[];
}

/** The library items not drafted before, in a fixed order (traps and legends alternate with the puzzle). */
export function nextLibraryItem(history: History): { format: "trap"; line: LibraryLine } | { format: "legend"; id: string } | null {
  const traps = TRAP_LIBRARY.filter((l) => l.kind === "trap" && !history.keys.has(`trap:${l.id}`));
  const legends = POST_LEGENDS.filter((id) => !history.keys.has(`legend:${id}`));
  // Alternate: after a trap a legend and the other way round, while both last.
  const lastWasTrap = history.formats.find((f) => f === "trap" || f === "legend") === "trap";
  if (legends.length && (lastWasTrap || !traps.length)) return { format: "legend", id: legends[0] };
  if (traps.length) return { format: "trap", line: traps[0] };
  return null;
}

// ----------------------------------------------------------------- limits ----

const URL_RE = /https?:\/\/\S+/g;
/** X counts every link as 23 characters. */
const xLength = (s: string) => [...s.replace(URL_RE, "x".repeat(23))].length;
const graphemes = (s: string) => [...new Intl.Segmenter("en", { granularity: "grapheme" }).segment(s)].length;

const LIMITS: Record<Platform, { chars: (s: string) => number; max: number; maxImages: number }> = {
  x: { chars: xLength, max: 280, maxImages: 4 },
  threads: { chars: (s) => [...s].length, max: 500, maxImages: 20 },
  instagram: { chars: (s) => [...s].length, max: 2200, maxImages: 10 },
  bluesky: { chars: graphemes, max: 300, maxImages: 4 },
  facebook: { chars: (s) => [...s].length, max: 2000, maxImages: 10 },
};

/** What breaks a platform's rules (text length, image count); empty = postable. */
export function checkLimits(posts: Record<Platform, PlatformPost>, video = false): string[] {
  const out: string[] = [];
  for (const pf of PLATFORMS) {
    if (!posts[pf]) continue; // drafts made before a platform existed
    const lim = LIMITS[pf];
    for (const [part, p] of [["main", posts[pf].main], ["reply", posts[pf].reply]] as const) {
      if (!p) continue;
      const n = lim.chars(p.text);
      if (n > lim.max) out.push(`${pf} ${part}: ${n}/${lim.max} characters`);
      if (p.images.length > lim.maxImages) out.push(`${pf} ${part}: ${p.images.length}/${lim.maxImages} images`);
      if (!p.text.trim()) out.push(`${pf} ${part}: empty text`);
    }
  }
  const ig = posts.instagram.main;
  if (ig.images.length < 1 && !video) out.push("instagram: needs an image or a video");
  if ((ig.text.match(/#\w+/g) ?? []).length > 5) out.push("instagram: more than 5 hashtags");
  return out;
}
