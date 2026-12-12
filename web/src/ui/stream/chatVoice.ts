// Voice for "Chat vs Bot": recorded clips (ElevenLabs files in public/stream-voice) for the
// big moments, or the browser's own speech when no clips exist. English, short lines.
import { useEffect, useRef, useState } from "preact/hooks";

import type { ChatView } from "./chatGame";
import { audioRunning, duckMusic, setSfxVolume, playSfx, resumeAudio, sfxFor, startMusic } from "./chatSound";

const PIECES: Record<string, string> = { N: "knight", B: "bishop", R: "rook", Q: "queen", K: "king" };

/** A SAN move the way a commentator says it: "Nxe5+" -> "knight takes e5, check". */
export function spokenSan(san: string): string {
  const mate = san.includes("#");
  const check = san.includes("+");
  const s = san.replace(/[+#!?]/g, "");
  let words: string;
  if (s === "O-O") words = "castles short";
  else if (s === "O-O-O") words = "castles long";
  else {
    const m = /^([NBRQK])?([a-h]?[1-8]?)(x)?([a-h][1-8])(?:=([NBRQ]))?$/.exec(s);
    if (!m) return san;
    const [, piece, from, takes, to, promo] = m;
    words = [piece ? PIECES[piece] : from || "", piece && from ? from : "", takes ? "takes" : "", to, promo ? `promotes to ${PIECES[promo]}` : ""].filter(Boolean).join(" ");
  }
  return words + (mate ? ", checkmate" : check ? ", check" : "");
}

/**
 * Fixed lines for recorded voice clips (ElevenLabs). File name = id + "_" + number from 1, e.g.
 * public/stream-voice/blunder_2.mp3; public/stream-voice/clips.json lists the files that exist.
 * Moves themselves have no clip (squares cannot be recorded ahead): with clips they are only heard as effects.
 */
export const CLIPS = {
  chat_capture: ["The chat takes!", "Capture! Nice one, chat.", "Chat grabs material!"],
  chat_check: ["Check! The chat goes for the king!", "Check! Keep the pressure on."],
  chat_castle: ["Castled. King safe."],
  chat_mate: ["Checkmate! What a finish, chat!"],
  assisted: ["Nobody voted, so Lucena plays for you.", "Chat, wake up! Lucena plays this one for you."],
  bot_capture: ["The bot strikes back!", "The bot takes!"],
  bot_check: ["Check! The bot attacks your king.", "Careful, chat. Check!"],
  bot_mate: ["Checkmate. The bot got you!"],
  your_move: ["Your move, chat! Type it in the comments.", "Chat, what do we play? Vote now!", "Type your move in the chat. Most votes wins!"],
  brilliant: ["Brilliant! What a move, chat!", "Oh, that is brilliant!", "Brilliant move! Big brain chat!"],
  great: ["Great move!", "Great find, chat!"],
  best: ["Best move!", "That's the engine move!", "Perfect. Best move."],
  inaccuracy: ["Hmm, a little inaccurate.", "Not the best, but okay."],
  mistake: ["Uh oh, that's a mistake.", "Mistake! The bot can punish that."],
  miss: ["Missed it! There was something better.", "Oh, the chat missed a chance."],
  blunder: ["Blunder! Oh no, chat!", "Ouch. That's a blunder.", "Blunder! Who voted for that?"],
  hint: ["Need help? The engine's top three are on the screen.", "Hint time! Look at the top three moves."],
  five: ["Five seconds!", "Last chance to vote!", "Five seconds left, chat!"],
  five_novote: ["Five seconds and nobody voted! Type a move!", "Chat, hurry! Five seconds, no votes yet."],
  win: ["The chat wins! Follow to see the next fight.", "Victory for the chat! On to the next bot."],
  loss: ["The bot wins. Rematch in a few seconds. You can do this, chat!", "The bot wins this one. Revenge game coming up."],
  draw: ["It's a draw. Nobody wins this one."],
  // Round 2 list (project files stream-voice/voicelines-runde-2.md), written with the look thread.
  round: ["New round! Three. Two. One. Go!", "Here we go again. Three, two, one, fight!", "Round starts now. Good luck, chat!"],
  level_up: ["On to the next bot! It only gets harder from here.", "One bot down. Who's next?"],
  filler: [
    "Take your time, chat. But not too much.",
    "Hmm. What's the plan here?",
    "Look for checks, captures and threats.",
    "Is there a trap? Look closely.",
    "The bot is waiting. Who has an idea?",
    "I see some interesting moves in the chat.",
    "Develop your pieces, castle your king.",
    "Every good move scores points on the leaderboard.",
    "Don't just copy the last vote. Think!",
    "Who's the strongest player in this chat?",
    "Careful. What is the bot threatening?",
    "One good move can change everything.",
  ],
  welcome: [
    "Welcome to the stream! The chat plays chess against a bot. Type a move to join in.",
    "Just joined? Type a move like e4 in the chat. Most votes gets played.",
    "New here? You are the player. Vote for the next move in the chat.",
    "The chat is climbing a ladder of seven bots. Help us win!",
  ],
  leader: ["New leader on the board!", "Somebody just took first place!", "The leaderboard is heating up!"],
  bot_think: ["The bot is thinking.", "Let's see how the bot answers that.", "Did we just scare the bot?", "Hmm. The bot takes its time."],
  // After every game, right after the result line, while the game stats show.
  outro: [
    "Want to check your own games like this? Go to endgameking dot com. It's free.",
    "Want stats like these for your own games? Endgameking dot com.",
    "See how you really play. Your own game stats, free, on endgameking dot com.",
  ],
  site: [
    "Want to find your own mistakes? Try endgameking dot com, it's free.",
    "Analyse your own games for free on endgameking dot com.",
    // Round 3 list (project files stream-voice/voicelines-website.md).
    "Fun fact: every move you vote on gets judged by the same engine we use on endgameking dot com.",
    "Want to know your real level? Upload your games on endgameking dot com. It's free.",
    "After the stream, check your own games on endgameking dot com. You'll be surprised.",
    "Endgameking dot com shows you the mistakes you keep making. Free, no catch.",
    "Chat, if you liked this, you'll love endgameking dot com. Your games, explained.",
    "Endgameking dot com. Find your blunders before your opponents do.",
  ],
  ahead: ["The chat is winning. Don't let it slip!", "Big advantage. Stay focused, chat."],
  behind: ["The chat is in trouble. Find a defence!", "Tough position. Can the chat hold on?"],
} as const;

export type ClipKind = keyof typeof CLIPS;

/** One thing to say: `clip` names the recorded file (null for a plain move), `text` is what the browser voice says instead. */
export interface Cue {
  clip: string | null;
  text: string;
  /** A second line straight after this one (the site call after the result). */
  then?: Cue;
}

/** Rotates through the variants so the voice does not sound like a loop. */
function cue(kind: ClipKind, n: number, text?: string): Cue {
  const k = n % CLIPS[kind].length;
  return { clip: `${kind}_${k + 1}`, text: text ?? CLIPS[kind][k] };
}

/** The chat's own move, with more drama for captures, checks and mate. */
function chatMoveCue(san: string, assisted: boolean, n: number): Cue {
  const move = spokenSan(san);
  if (assisted) return cue("assisted", n, `Nobody voted, so Lucena plays ${move}.`);
  if (san.includes("#")) return cue("chat_mate", n, `Chat plays ${move}! What a finish!`);
  if (san.includes("+")) return cue("chat_check", n, `Check! Chat plays ${move}.`);
  if (san.includes("x")) return cue("chat_capture", n, `${move}! The chat takes.`);
  if (san.startsWith("O-O")) return cue("chat_castle", n, `The chat ${move}. King safe.`);
  // A plain move has no recorded line of its own; every other one, the bot-thinking clip fills the wait for the answer.
  // n grows by 2 per chat move, so n >> 1 counts chat moves.
  const k = n >> 1;
  return { clip: k % 2 ? `bot_think_${((k >> 1) % CLIPS.bot_think.length) + 1}` : null, text: [`Chat plays ${move}.`, `The chat goes ${move}.`, `Chat picks ${move}.`][n % 3] };
}

function botMoveCue(bot: string, san: string, n: number, call: boolean): Cue {
  const move = spokenSan(san);
  if (san.includes("#")) return cue("bot_mate", n, `${bot} plays ${move}! Got you, chat!`);
  if (san.includes("+")) return cue("bot_check", n, `Check! ${bot} plays ${move}.`);
  if (san.includes("x")) return cue("bot_capture", n, `${bot} strikes back: ${move}.`);
  const plain = [`${bot} answers ${move}.`, `${bot} replies ${move}.`][n % 2];
  // Every fourth chat turn the bot's move comes with a call to vote, for viewers who just swiped in.
  if (call) {
    const c = cue("your_move", n);
    return { clip: c.clip, text: `${plain} ${c.text}` };
  }
  return { clip: null, text: plain };
}

const VERDICT: Record<string, ClipKind> = { Brilliant: "brilliant", Great: "great", Best: "best", Inaccuracy: "inaccuracy", Mistake: "mistake", Miss: "miss", Blunder: "blunder" };

/** What to say when the board goes from prev to next, or null. Only one new ply is read, so a reload's replay stays silent. */
export function voiceLine(prev: ChatView | null, next: ChatView): Cue | null {
  const n = next.sans.length + next.level;
  if (next.result && !prev?.result) {
    const r = next.result;
    const then = cue("outro", n);
    if (r.chatWon === true) return { ...cue("win", n, `The chat wins! Next up: ${r.next}. Follow to see the next fight.`), then };
    if (r.chatWon === false) return { ...cue("loss", n, `${r.text}. Rematch in a few seconds. You can do this, chat!`), then };
    return { ...cue("draw", n, `${r.text}. Nobody wins this one. Next up: ${r.next}.`), then };
  }
  if (!prev) return null;
  if (prev.result && !next.result && next.sans.length === 0) {
    // Plays over the round animation (versus, then 3-2-1-go); after a win the ladder already moved to a stronger bot.
    if (prev.result.chatWon === true) return cue("level_up", n, `On to the next bot! Chat versus ${next.botName}.`);
    return cue("round", n, `New round! Chat versus ${next.botName}. Three, two, one, go!`);
  }
  // The badge only counts while the chat's move is still the last one; later it would talk over the bot.
  const v = next.verdict;
  if (v && v.ply !== prev.verdict?.ply && v.ply === next.sans.length - 1) return VERDICT[v.cls] ? cue(VERDICT[v.cls], v.ply) : null;
  // Halfway through a vote the voice fills the quiet: the score if one side is clearly better, else a nudge or how to play.
  const half = next.windowMs / 2;
  if (next.phase === "vote" && next.windowMs >= 12000 && prev.phase === "vote" && prev.left > half && next.left <= half) {
    if (next.chatWp !== null && next.chatWp > 0.65) return cue("ahead", n);
    if (next.chatWp !== null && next.chatWp < 0.35) return cue("behind", n);
    const turn = Math.floor(next.sans.length / 2);
    // Every sixth turn greets newcomers, the rest are nudges. The site is only named with its pop-up, so it stays rare (TikTok LIVE rules).
    return turn % 6 === 0 ? cue("welcome", Math.floor(turn / 6)) : cue("filler", turn);
  }
  // Fields of the look thread's leaderboard and pop-ups (read loosely so this works before and after they land).
  const extra = (v: ChatView) => v as ChatView & { leaders?: { name: string }[]; tip?: string | null };
  const lead = extra(next).leaders?.[0]?.name;
  const wasLead = extra(prev).leaders?.[0]?.name;
  if (lead && wasLead && lead !== wasLead) return cue("leader", n);
  const tip = extra(next).tip;
  if (tip && tip !== extra(prev).tip && /endgameking\.com/i.test(tip)) return cue("site", n);
  if (next.phase === "vote" && prev.left > 5000 && next.left <= 5000 && next.left > 0) return cue(next.voters > 0 ? "five" : "five_novote", n);
  if (next.sans.length !== prev.sans.length + 1) return null;
  const ply = next.sans.length - 1;
  const chatMoved = (ply % 2 === 0) === (next.chatColor === "white");
  if (!chatMoved) return botMoveCue(next.botName, next.sans[ply], n, Math.floor(next.sans.length / 2) % 4 === 0);
  return chatMoveCue(next.sans[ply], Boolean(next.hero?.assisted), n);
}

// Natural/neural voices (Edge "Online (Natural)", Chrome "Google", Apple "Premium"/"Enhanced") sound far less robotic than the old SAPI ones.
const GOOD = /natural|neural|online|google|premium|enhanced|siri/i;

/** The best English voice, or the one whose name contains `wanted` (`?voicename=` in the page address). */
export function pickVoice<V extends { name: string; lang: string }>(all: V[], wanted: string): V | null {
  const en = all.filter((v) => v.lang.toLowerCase().startsWith("en"));
  if (wanted) {
    const hit = all.find((v) => v.name.toLowerCase().includes(wanted.toLowerCase()));
    if (hit) return hit;
  }
  const rank = (v: V) => (GOOD.test(v.name) ? 0 : 2) + (/^en[-_]us$/i.test(v.lang) ? 0 : 1);
  return [...en].sort((a, b) => rank(a) - rank(b))[0] ?? null;
}

/**
 * The recorded take to play for `id`: the take of the same kind ("five_3" -> "five_1", "five_2") that was played
 * longest ago (`recent` = played ids, oldest first), preferring `id` itself on a tie. Null if no take of that kind
 * is recorded, or if the only one is the clip that just played (no line twice in a row).
 */
export function freshClip(id: string, have: Set<string>, recent: string[]): string | null {
  const kind = id.replace(/_\d+$/, "");
  const takes = [id, ...have].filter((h) => have.has(h) && h.replace(/_\d+$/, "") === kind);
  const pick = takes.sort((a, b) => recent.lastIndexOf(a) - recent.lastIndexOf(b))[0] ?? null;
  return pick && pick === recent[recent.length - 1] ? null : pick;
}

/** Recorded clips that exist (public/stream-voice/clips.json); empty = use the browser voice. */
async function loadClips(): Promise<Set<string>> {
  try {
    const r = await fetch("/stream-voice/clips.json", { cache: "no-cache" });
    const list: unknown = r.ok ? await r.json() : [];
    return new Set(Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

/**
 * Voice, effects and music for the board. Address options: `voice=0` (no voice), `voicename=aria` (browser voice by name),
 * `sfx=0..100` (effect volume, default 50, 0 = off), `music=0..100` (pad volume, default 40, 0 = off).
 * With recorded clips present, moves are only heard as effects and a missing clip stays silent (no robot voice in between).
 * Returns true while the browser blocks sound until someone taps or clicks the page once.
 */
export function useChatVoice(view: ChatView | null, query: string): boolean {
  const q = new URLSearchParams(query.replace(/^\?/, ""));
  const on = q.get("voice") !== "0" && typeof window !== "undefined";
  // Volumes 0..100 from the address; defaults are quiet on purpose (Tim: not annoying, not too loud).
  const level = (key: string, def: number) => {
    const raw = Number(q.get(key) ?? def);
    return Number.isFinite(raw) ? Math.min(100, Math.max(0, raw)) / 100 : def / 100;
  };
  const sfxLevel = level("sfx", 50);
  const sfxOn = sfxLevel > 0;
  const musicLevel = level("music", 40);
  const wanted = q.get("voicename") ?? "";
  const prev = useRef<ChatView | null>(null);
  const queued = useRef(0);
  const clips = useRef<Set<string>>(new Set());
  const recent = useRef<string[]>([]);
  const playing = useRef<HTMLAudioElement | null>(null);
  const waiting = useRef<string[]>([]);
  const [blocked, setBlocked] = useState(false);

  useEffect(() => {
    void loadClips().then((c) => (clips.current = c));
    setSfxVolume(sfxLevel);
    let stopMusic = startMusic(musicLevel);
    const check = window.setTimeout(() => {
      if (!audioRunning()) setBlocked(true);
    }, 800);
    // Browsers only allow sound after a first tap or key on the page; any later one unblocks it.
    const unlock = () => {
      setBlocked(false);
      resumeAudio();
      stopMusic();
      stopMusic = startMusic(musicLevel);
    };
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      window.clearTimeout(check);
      stopMusic();
      playing.current?.pause();
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    };
  }, [musicLevel, sfxLevel]);

  useEffect(() => {
    if (!view) return;
    const before = prev.current;
    const line = voiceLine(before, view);
    prev.current = view;
    if (sfxOn) for (const s of sfxFor(before, view)) playSfx(s);
    if (!on || !line) return;

    if (clips.current.size) {
      const ids: string[] = [];
      for (const want of [line.clip, line.then?.clip]) {
        const id = want && freshClip(want, clips.current, recent.current);
        if (!id) continue;
        ids.push(id);
        recent.current = [...recent.current.filter((r) => r !== id), id].slice(-40);
      }
      if (!ids.length) return;
      const play = (id: string) => {
        const el = new Audio(`/stream-voice/${id}.mp3`);
        playing.current = el;
        duckMusic(true);
        el.onended = el.onerror = () => {
          playing.current = null;
          const nextId = waiting.current.shift();
          if (nextId) play(nextId);
          else duckMusic(false);
        };
        el.play().catch(() => {
          playing.current = null;
          duckMusic(false);
          setBlocked(true);
        });
      };
      // Only the newest cue waits behind the one playing (older waiting ones are dropped), so the voice never lags the board.
      if (playing.current) waiting.current = ids;
      else {
        waiting.current = ids.slice(1);
        play(ids[0]);
      }
      return;
    }

    if (!("speechSynthesis" in window)) return;
    const synth = window.speechSynthesis;
    // One line may wait behind the one speaking (a badge shout before the bot's answer); more means the voice lags the board.
    if (queued.current >= 2) {
      synth.cancel();
      queued.current = 0;
    }
    const u = new SpeechSynthesisUtterance(line.then ? `${line.text} ${line.then.text}` : line.text);
    const voice = pickVoice(synth.getVoices(), wanted);
    if (voice) u.voice = voice;
    u.lang = voice?.lang ?? "en-US";
    u.rate = 1;
    u.onstart = () => duckMusic(true);
    u.onend = () => {
      queued.current = Math.max(0, queued.current - 1);
      if (!queued.current) duckMusic(false);
    };
    u.onerror = (e) => {
      queued.current = Math.max(0, queued.current - 1);
      if (!queued.current) duckMusic(false);
      if (e.error === "not-allowed") setBlocked(true);
    };
    queued.current++;
    synth.speak(u);
  }, [view, on, sfxOn, wanted]);

  return blocked;
}
