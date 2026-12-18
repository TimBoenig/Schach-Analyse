// The running "Chat vs Bot" show: vote windows, the bot's replies, the ladder,
// kept in localStorage so a reload of the browser source picks up the same game.
// Rules live in domain/chatPlay.ts; this file adds the clock and the engine.
import { Chess } from "chess.js";

import { judgeTried, positionLines } from "../../app/liveEval";
import { botSearch, newPlayGame } from "../../app/playEngine";
import { loadBookData } from "../../domain/book";
import { calculateMoveAccuracy } from "../../domain/math";
import { addMoves, award, castVote, FOLLOW_MOVES, CALL_WEIGHT, giftBoost, VOTE_WEIGHT, chatIsLost, isMuted, noteVote, gameStats, RESIGN, readChatVote, type ChatMoveStat, type GameStat, LADDER, nextLevel, ranking, screenName, tally, tipText, type Leader, type Tally, type Vote } from "../../domain/chatPlay";
import { addChatMove, addGame, addPoints, noteLikes, noteViewer, readBoard, regulars, streamLeader, streamTop, weekTop } from "../../domain/chatBoard";
import { createBot, type BotPlayer } from "../../domain/bots/engineBot";
import { botById } from "../../domain/bots/roster";
import { boardOutcome } from "../../domain/play/game";
import type { PlayColor, PlayedMove } from "../../domain/play/types";
import type { Classification } from "../../domain/types";

const KEY = "schach.chatplay";
/** Stream and week points, kept apart from the game so a ladder reset keeps them. */
const BOARD_KEY = "schach.chatplay.board";
/**
 * Engine for chat verdicts: the vote window leaves time for a deeper search, and five lines put
 * most voted moves in the same search as the best one, so an equal move is never judged by noise.
 */
const JUDGE = { depth: 16, movetimeMs: 2500, multiPv: 5 };
/** Extra time once when nobody voted, before the engine plays for the chat. */
const EXTEND_MS = 10_000;
/** Time from the chat's move to the bot's answer. */
const BOT_ANSWER_MS = 2000;
/** How long the result card stays before the next game. */
const OVER_MS = 15_000;
/** How often a pop-up line shows, and for how long. */
const TIP_EVERY_MS = 75_000;
const TIP_MS = 7_000;
/** A game that runs this long is called a draw (no one should watch 150 moves of shuffling). */
const MAX_PLIES = 300;
// Distinct voted moves judged per round for the troll filter; more would hold up the engine.
const JUDGE_CAP = 6;
// Caps on gift boosts, in chat moves, so one big gifter cannot own the stream.
const VOTES_CAP = 30;
const SIGHT_CAP = 15;
const CALLS_CAP = 6;

export type Phase = "vote" | "bot" | "over";

export interface Hero {
  name: string;
  san: string;
  count: number;
  /** The engine played because nobody voted. */
  assisted: boolean;
  /** A gifter called this move: their name, shown instead of the vote count. */
  caller?: string;
}

export interface ChatView {
  fen: string;
  lastMove: { from: string; to: string } | null;
  sans: string[];
  phase: Phase;
  /** Ms left in the vote window. */
  left: number;
  windowMs: number;
  votes: Tally[];
  voters: number;
  chatColor: PlayColor;
  level: number;
  botName: string;
  botElo: number | null;
  record: { w: number; l: number; d: number };
  say: string | null;
  hero: Hero | null;
  /** The chat's winning chance after the bot's last move, if the bot knows it. */
  chatWp: number | null;
  /** How the analysis rates the chat's last move; `ply` is its index in `sans`; `pts` went to each of its voters (`who`, up to 3 names). */
  verdict: { ply: number; cls: Exclude<Classification, "">; san: string; pts?: number; who?: string[] } | null;
  /** Points the chat collected this game: the move's points, once per good move. */
  chatPts: number;
  /** Set while the result card shows. */
  result: { text: string; chatWon: boolean | null; mvp: Leader[]; next: string; stats: GameStat[] } | null;
  /** TOP CHAT: viewers with the most points this game (points per backed move, by its verdict). */
  leaders: Leader[];
  /** A short pop-up line while it shows, else null. */
  tip: string | null;
  /** Gift boosts: screen names whose vote counts more, the engine view (best moves, chat moves left) and who calls the next move. */
  boosts: { voters: string[]; sight: { by: string; left: number; moves: { uci: string; san: string }[] } | null; caller: { by: string; left: number } | null };
  /** TOP SUPPORTERS: gift coins per viewer this stream. */
  gifters: Leader[];
  /** Viewers with the most points this stream and this week (kept in localStorage, `BOARD_KEY`). */
  stream: Leader[];
  week: Leader[];
  /** Viewers of this stream who were in earlier streams too; `pts` is their number of streams. */
  regulars: Leader[];
  /** Who last took place 1 of the stream; `id` changes with every takeover. */
  newLeader: { name: string; id: number } | null;
}

interface Saved {
  level: number;
  record: { w: number; l: number; d: number };
  game: number;
  moves: string[];
}

function load(): Saved {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as Saved;
      if (Number.isInteger(s.level) && s.level >= 0 && s.level < LADDER.length && Array.isArray(s.moves)) return s;
    }
  } catch {
    // broken or blocked storage: start fresh
  }
  return { level: 0, record: { w: 0, l: 0, d: 0 }, game: 0, moves: [] };
}

const WHY: Record<string, string> = { insufficient: "insufficient material", fifty: "the 50-move rule" };
const botColor = (chat: PlayColor): PlayColor => (chat === "white" ? "black" : "white");

const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms));
const uciOf = (m: { from: string; to: string; promotion?: string }) => m.from + m.to + (m.promotion ?? "");

export interface ChatGameOptions {
  windowMs: number;
  /** Demo chat: stream and week tables start empty and are never saved, so fake names stay out. */
  demo?: boolean;
  onChange: (v: ChatView) => void;
}

export function startChatGame(opts: ChatGameOptions): { chat: (user: string, name: string, text: string) => void; gift: (user: string, name: string, diamonds: number) => void; follow: (user: string, name: string) => boolean; likes: (total: number) => void; fen: () => string; reset: () => void; stop: () => void } {
  let saved = load();
  let chess = new Chess();
  let history: PlayedMove[] = [];
  let bot: BotPlayer | null = null;
  let phase: Phase = "vote";
  let deadline = 0;
  let extended = false;
  const votes = new Map<string, Vote>();
  const names = new Map<string, string>();
  // Points per viewer for this game (MVP, result card, TOP CHAT); stream and week points live in `board`.
  // shortcut: game points live in memory, a reload of the page starts them at zero; persist them if reloads happen mid-game.
  let gamePts = new Map<string, number>();
  let chatPts = 0;
  // shortcut: numbers for the result card start at zero after a reload mid-game; fine for a show.
  let chatMoves: ChatMoveStat[] = [];
  let gameVoters = new Set<string>();
  let strikes = new Map<string, number>();
  // Verdicts of this round's voted moves, filled in while the vote runs.
  let roundCls = new Map<string, Classification | null>();
  const board = readBoard(opts.demo ? null : localStorage.getItem(BOARD_KEY));
  let newLeader: ChatView["newLeader"] = null;
  const saveBoard = () => {
    if (opts.demo) return;
    try {
      localStorage.setItem(BOARD_KEY, JSON.stringify(board));
    } catch {
      // storage blocked: points still count for this page load
    }
  };
  let tip: string | null = null;
  let tips = 0;
  // Gift boosts (chat moves left), kept across games: a gift bought moves, not one game.
  // shortcut: in memory only, a page reload mid-stream drops running boosts; persist them if reloads happen live.
  const boosted = new Map<string, { left: number; weight: number }>();
  // Big gifts: the sender's vote decides this many of the moves they vote on.
  const calls = new Map<string, number>();
  // shortcut: in memory only like the boosts; move into chatBoard.ts if TOP SUPPORTERS should survive a reload.
  const coins = new Map<string, number>();
  const boost = (user: string, moves: number, w: number) => {
    const b = boosted.get(user);
    boosted.set(user, { left: addMoves(b?.left ?? 0, moves, VOTES_CAP), weight: Math.max(b?.weight ?? 1, w) });
  };
  // Viewers who already got their follow boost this stream: unfollow and follow again gives nothing.
  const followed = new Set<string>();
  let sight: { by: string; left: number } | null = null;
  let sightMoves: { uci: string; san: string }[] = [];
  const weight = (u: string) => (calls.has(u) ? CALL_WEIGHT : (boosted.get(u)?.weight ?? 1));
  let say: string | null = null;
  let hero: Hero | null = null;
  let chatWp: number | null = null;
  let verdict: ChatView["verdict"] = null;
  let result: ChatView["result"] = null;
  let dead = false;
  let abort = new AbortController();
  let token = 0;

  const chatColor = (): PlayColor => (saved.game % 2 === 0 ? "white" : "black");
  const turnIsChat = () => (chess.turn() === "w") === (chatColor() === "white");
  const persist = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(saved));
    } catch {
      // storage blocked: the show still runs, it just does not survive a reload
    }
  };

  const emit = () => {
    if (dead) return;
    const spec = botById(LADDER[saved.level]);
    const last = history[history.length - 1];
    opts.onChange({
      fen: chess.fen(),
      lastMove: last ? { from: last.uci.slice(0, 2), to: last.uci.slice(2, 4) } : null,
      sans: history.map((h) => h.san),
      phase,
      left: phase === "vote" ? Math.max(0, deadline - Date.now()) : 0,
      windowMs: extended ? EXTEND_MS : opts.windowMs,
      votes: tally(votes, weight),
      voters: votes.size,
      chatColor: chatColor(),
      level: saved.level,
      botName: spec?.name ?? "Bot",
      botElo: spec?.elo ?? null,
      record: saved.record,
      say,
      hero,
      chatWp,
      verdict,
      result,
      leaders: ranking(gamePts, names, 5),
      chatPts,
      tip,
      boosts: {
        voters: [...boosted.keys()].map((u) => screenName(names.get(u) ?? u) ?? "").filter(Boolean).slice(0, 3),
        sight: sight && { ...sight, moves: sightMoves },
        caller: [...calls].map(([u, left]) => ({ by: screenName(names.get(u) ?? u) ?? "a viewer", left }))[0] ?? null,
      },
      gifters: ranking(coins, names, 5),
      stream: streamTop(board, 5),
      week: weekTop(board, 5),
      regulars: regulars(board, 5),
      newLeader,
    });
  };

  // The engine's top 3 for the vote that runs now; the same search judges the chat's move later.
  const loadSight = () => {
    const fen = chess.fen();
    void positionLines(fen, JUDGE.multiPv, JUDGE).then((lines) => {
      if (fen !== chess.fen() || phase !== "vote" || !sight) return;
      sightMoves = lines
        .slice(0, 3)
        .filter((l) => l.pv[0])
        .map((l) => ({ uci: l.pv[0], san: new Chess(fen).move({ from: l.pv[0].slice(0, 2), to: l.pv[0].slice(2, 4), promotion: l.pv[0][4] }).san }));
      emit();
    });
  };
  // Boosts run down by one per chat move.
  const spendBoosts = () => {
    for (const [u, b] of boosted) b.left > 1 ? boosted.set(u, { ...b, left: b.left - 1 }) : boosted.delete(u);
    // A call is spent only on a move the caller voted on, so a slow caller does not lose it.
    for (const u of votes.keys()) {
      const n = calls.get(u);
      if (n) n > 1 ? calls.set(u, n - 1) : calls.delete(u);
    }
    sight = sight && sight.left > 1 ? { ...sight, left: sight.left - 1 } : null;
    sightMoves = [];
  };

  const play = (uci: string, by: "me" | "opp") => {
    const fenBefore = chess.fen();
    const m = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    history.push({ uci: uciOf(m), san: m.san, fenBefore, fenAfter: chess.fen(), by });
    saved.moves.push(uciOf(m));
    persist();
    return m.san;
  };

  const finish = (winner: PlayColor | null, reason: string) => {
    phase = "over";
    const why = WHY[reason] ?? reason;
    const chatWon = winner === null ? null : winner === chatColor();
    if (chatWon === true) saved.record.w++;
    else if (chatWon === false) saved.record.l++;
    else saved.record.d++;
    addGame(board, chatWon);
    saveBoard();
    say = bot?.finish({ winner, myColor: chatColor() }).say ?? null;
    const mvp = ranking(gamePts, names, 3);
    const before = saved.level;
    saved = { ...saved, level: nextLevel(saved.level, chatWon === true), game: saved.game + 1, moves: [] };
    persist();
    const next = botById(LADDER[saved.level])?.name ?? "Bot";
    const text = chatWon === true ? `Chat wins by ${why}` : chatWon === false ? `${botById(LADDER[before])?.name ?? "Bot"} wins by ${why}` : `Draw by ${why}`;
    result = { text, chatWon, mvp, next, stats: gameStats(chatMoves, gameVoters.size) };
    emit();
    const my = token;
    window.setTimeout(() => {
      if (my === token) void newGame();
    }, OVER_MS);
  };

  const step = async () => {
    if (dead) return;
    const out = boardOutcome(chess);
    if (out) return finish(out.winner, out.reason);
    if (history.length >= MAX_PLIES) return finish(null, "move limit");
    // Bare king against queen or rook: the chat gives up instead of being chased for 30 moves.
    if (turnIsChat() && chatIsLost(chess.fen(), chatColor() === "white" ? "w" : "b")) return finish(botColor(chatColor()), "resignation");
    if (turnIsChat()) openVote();
    else await botMove();
  };

  const openVote = () => {
    phase = "vote";
    votes.clear();
    roundCls = new Map();
    extended = false;
    deadline = Date.now() + opts.windowMs;
    sightMoves = [];
    // Searched while the chat votes: the same lines judge the chat's move afterwards.
    if (sight) loadSight();
    else void positionLines(chess.fen(), JUDGE.multiPv, JUDGE);
    emit();
  };

  const closeVote = async () => {
    const t = tally(votes, weight);
    if (!t.length && !extended) {
      extended = true;
      deadline = Date.now() + EXTEND_MS;
      return;
    }
    phase = "bot"; // blocks further votes while the move is played
    // Troll filter: only votes the engine already judged count either way.
    for (const [u, v] of votes) {
      const cls = roundCls.get(v.uci);
      if (cls) noteVote(strikes, u, cls === "Blunder" || cls === "Mistake");
    }
    if (t[0]?.uci === RESIGN) {
      for (const u of votes.keys()) gameVoters.add(u);
      return finish(botColor(chatColor()), "resignation");
    }
    let uci: string;
    let assisted = false;
    let count = 0;
    let by = "";
    let backers: string[] = [];
    if (t.length) {
      ({ uci, count, by } = t[0]);
      backers = [...votes].filter(([, v]) => v.uci === uci).map(([u]) => u);
    } else {
      // Nobody voted twice in a row: the engine plays a good move for the chat, so the show goes on.
      assisted = true;
      const my = token;
      const lines = await botSearch(chess.fen(), { depth: 8, movetimeMs: 600, multiPv: 1 }, abort.signal).catch(() => []);
      if (my !== token) return;
      const legal = chess.moves({ verbose: true });
      uci = lines[0]?.pv[0] && legal.some((m) => uciOf(m) === lines[0].pv[0]) ? lines[0].pv[0] : uciOf(legal[Math.floor(Math.random() * legal.length)]);
    }
    const caller = backers.find((u) => calls.has(u));
    const san = play(uci, "me");
    spendBoosts();
    addChatMove(board);
    saveBoard();
    const stat: ChatMoveStat = { san, cls: null, votes: votes.size };
    chatMoves.push(stat);
    for (const u of votes.keys()) gameVoters.add(u);
    const played = history[history.length - 1];
    const ply = history.length - 1;
    const tok = token;
    void judgeTried(played.fenBefore, played.uci, played.fenAfter, JUDGE.multiPv, JUDGE).then((m) => {
      if (tok !== token || !m?.classification) return;
      stat.cls = m.classification;
      // Win chances are White's; the chat's view decides the accuracy.
      const white = played.fenBefore.split(" ")[1] === "w";
      stat.wp = white ? m.win_chance_before : 1 - m.win_chance_before;
      stat.acc = calculateMoveAccuracy(stat.wp, white ? m.win_chance_after : 1 - m.win_chance_after);
      const pts = award(gamePts, backers, m.classification);
      chatPts += pts;
      const who = backers.map((u) => screenName(names.get(u) ?? u)).filter((n): n is string => Boolean(n));
      verdict = { ply, cls: m.classification, san, pts, who: who.slice(0, 3) };
      const before = streamLeader(board);
      addPoints(board, backers, pts);
      const after = streamLeader(board);
      const name = after && screenName(board.names[after] ?? after);
      if (after !== before && name) newLeader = { name, id: Date.now() };
      saveBoard();
      emit();
    });
    hero = { name: assisted ? "Lucena" : (screenName(names.get(by) ?? by) ?? "Chat"), san, count, assisted, caller: caller && (screenName(names.get(caller) ?? caller) ?? "a viewer") };
    say = null;
    emit();
    await step();
  };

  const botMove = async () => {
    phase = "bot";
    emit();
    const my = token;
    const started = Date.now();
    let uci: string;
    try {
      const r = await bot!.pickMove({ fen: chess.fen(), history, myColor: chatColor(), clockMs: null, incrementMs: 0, signal: abort.signal });
      uci = r.uci;
      if (r.say) say = r.say;
      chatWp = typeof r.winChance === "number" ? 1 - r.winChance : chatWp;
      // Fixed pause so viewers see the chat's move land before the answer (Tim: about 2 s); a slow engine answers at once.
      const wait = BOT_ANSWER_MS - (Date.now() - started);
      if (wait > 0) await sleep(wait);
    } catch {
      if (my !== token) return;
      // The engine broke: a random legal move keeps the stream alive (the worker restarts on the next search).
      const legal = chess.moves({ verbose: true });
      uci = uciOf(legal[Math.floor(Math.random() * legal.length)]);
    }
    if (my !== token || dead) return;
    play(uci, "opp");
    emit();
    await step();
  };

  const newGame = async () => {
    token++;
    abort.abort();
    abort = new AbortController();
    chess = new Chess();
    history = [];
    gamePts = new Map();
    chatPts = 0;
    chatMoves = [];
    gameVoters = new Set();
    strikes = new Map();
    hero = null;
    chatWp = null;
    verdict = null;
    result = null;
    // Replays a game that was running before a reload.
    for (const uci of saved.moves) {
      try {
        const fenBefore = chess.fen();
        const m = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
        history.push({ uci, san: m.san, fenBefore, fenAfter: chess.fen(), by: (chess.turn() === "w") === (chatColor() === "white") ? "opp" : "me" });
      } catch {
        saved.moves = [];
        chess = new Chess();
        history = [];
        break;
      }
    }
    const spec = botById(LADDER[saved.level])!;
    bot = createBot(spec, { search: botSearch, book: () => loadBookData() });
    say = bot.start({ myColor: chatColor() }).say ?? null;
    await newPlayGame();
    await step();
  };

  const tick = window.setInterval(() => {
    if (phase !== "vote") return;
    if (Date.now() >= deadline) void closeVote();
    emit();
  }, 250);

  // Every 75 s a pop-up line shows for 7 s (not on the result card).
  const tipTimer = window.setInterval(() => {
    if (phase === "over") return;
    const spec = botById(LADDER[saved.level]);
    tip = tipText(tips++, { botName: spec?.name ?? "the bot", level: saved.level });
    emit();
    window.setTimeout(() => {
      tip = null;
      emit();
    }, TIP_MS);
  }, TIP_EVERY_MS);

  void newGame();

  return {
    chat(user, name, text) {
      if (phase !== "vote") return;
      const uci = readChatVote(text, chess.fen());
      if (!uci || isMuted(strikes, user)) return;
      names.set(user, name);
      noteViewer(board, user, name);
      saveBoard();
      castVote(votes, user, uci, Date.now());
      if (uci !== RESIGN && !roundCls.has(uci) && roundCls.size < JUDGE_CAP) {
        const cls = roundCls;
        cls.set(uci, null);
        const fenBefore = chess.fen();
        const after = new Chess(fenBefore);
        after.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
        void judgeTried(fenBefore, uci, after.fen(), JUDGE.multiPv, JUDGE).then((m) => {
          if (cls === roundCls && m?.classification) cls.set(uci, m.classification);
        }).catch(() => undefined);
      }
      emit();
    },
    /** A gift: the sender's vote counts more, gifts show everyone the engine's best moves, the biggest let the sender call moves. */
    gift(user, name, diamonds) {
      const b = giftBoost(diamonds);
      names.set(user, name);
      boost(user, b.votes, b.weight);
      if (b.calls) calls.set(user, addMoves(calls.get(user) ?? 0, b.calls, CALLS_CAP));
      coins.set(user, (coins.get(user) ?? 0) + diamonds);
      if (b.sight) {
        const fresh = !sight;
        sight = { by: screenName(name) ?? "a viewer", left: addMoves(sight?.left ?? 0, b.sight, SIGHT_CAP) };
        if (fresh && phase === "vote") loadSight();
      }
      emit();
    },
    /** A new follower: their vote counts 3x for a few moves; false when they already had it. */
    follow(user, name) {
      if (followed.has(user)) return false;
      followed.add(user);
      names.set(user, name);
      boost(user, FOLLOW_MOVES, VOTE_WEIGHT);
      emit();
      return true;
    },
    likes(total) {
      noteLikes(board, total);
      saveBoard();
    },
    fen: () => chess.fen(),
    reset() {
      saved = { level: 0, record: { w: 0, l: 0, d: 0 }, game: 0, moves: [] };
      persist();
      void newGame();
    },
    stop() {
      dead = true;
      token++;
      abort.abort();
      window.clearInterval(tick);
      window.clearInterval(tipTimer);
    },
  };
}
