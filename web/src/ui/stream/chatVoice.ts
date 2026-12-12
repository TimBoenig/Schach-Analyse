// Voice for "Chat vs Bot": reads each move and the result aloud with the browser's own
// speech (speechSynthesis), so no key, no cost, nothing leaves the PC. English, short lines.
import { useEffect, useRef, useState } from "preact/hooks";

import type { ChatView } from "./chatGame";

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

/** Rotates through a few wordings so the voice does not sound like a loop. */
const pick = (lines: string[], n: number) => lines[n % lines.length];

/** Shouts for the analysis badge on the chat's move; quiet moves ("Good", "Book") get none. */
const VERDICT: Partial<Record<string, string[]>> = {
  Brilliant: ["Brilliant! What a move, chat!", "Oh, that is brilliant!", "Brilliant move! Big brain chat!"],
  Great: ["Great move!", "Great find, chat!"],
  Best: ["Best move!", "That's the engine move!", "Perfect. Best move."],
  Inaccuracy: ["Hmm, a little inaccurate.", "Not the best, but okay."],
  Mistake: ["Uh oh, that's a mistake.", "Mistake! The bot can punish that."],
  Miss: ["Missed it! There was something better.", "Oh, the chat missed a chance."],
  Blunder: ["Blunder! Oh no, chat!", "Ouch. That's a blunder.", "Blunder! Who voted for that?"],
};

/** The chat's own move, with more drama for captures, checks and mate. */
function chatMoveLine(san: string, assisted: boolean, n: number): string {
  const move = spokenSan(san);
  if (assisted) return pick([`Nobody voted, so Lucena plays ${move}.`, `Chat, wake up! Lucena plays ${move} for you.`], n);
  if (san.includes("#")) return `Chat plays ${move}! What a finish!`;
  if (san.includes("+")) return pick([`Check! Chat plays ${move}.`, `${move}. The chat goes for the king!`], n);
  if (san.includes("x")) return pick([`Chat grabs material: ${move}.`, `${move}! The chat takes.`, `Capture! ${move}.`], n);
  if (san.startsWith("O-O")) return pick([`The chat ${move}. King safe.`, `Chat ${move}.`], n);
  return pick([`Chat plays ${move}.`, `The chat goes ${move}.`, `${move}, says the chat.`, `Chat picks ${move}.`], n);
}

function botMoveLine(bot: string, san: string, n: number): string {
  const move = spokenSan(san);
  if (san.includes("#")) return `${bot} plays ${move}! Got you, chat!`;
  if (san.includes("+")) return pick([`Check! ${bot} plays ${move}.`, `${bot} attacks the king: ${move}.`], n);
  if (san.includes("x")) return pick([`${bot} strikes back: ${move}.`, `${bot} takes. ${move}.`], n);
  return pick([`${bot} answers ${move}.`, `${bot}: ${move}.`, `${bot} replies ${move}.`], n);
}

/** What to say when the board goes from prev to next, or null. Only one new ply is read, so a reload's replay stays silent. */
export function voiceLine(prev: ChatView | null, next: ChatView): string | null {
  const n = next.sans.length + next.level;
  if (next.result && !prev?.result) {
    const r = next.result;
    if (r.chatWon === true) return pick([`The chat wins! Next up: ${r.next}. Follow to see the next fight.`, `Victory for the chat! ${r.next} is next.`], n);
    if (r.chatWon === false) return pick([`${r.text}. Rematch in a few seconds. You can do this, chat!`, `${r.text}. Revenge game coming up.`], n);
    return `${r.text}. Nobody wins this one. Next up: ${r.next}.`;
  }
  if (!prev) return null;
  if (prev.result && !next.result && next.sans.length === 0) return `New game! Chat versus ${next.botName}. Type your moves in the chat!`;
  // The badge only counts while the chat's move is still the last one; later it would talk over the bot.
  const v = next.verdict;
  if (v && v.ply !== prev.verdict?.ply && v.ply === next.sans.length - 1) {
    const shouts = VERDICT[v.cls];
    return shouts ? pick(shouts, v.ply) : null;
  }
  if (next.top?.length && !prev.top?.length) return pick(["Need help? The engine's top three are on the screen.", "Hint time! Look at the top three moves."], n);
  if (next.phase === "vote" && prev.left > 5000 && next.left <= 5000 && next.left > 0)
    return next.voters > 0 ? pick(["Five seconds!", "Last chance to vote!", "Five seconds left, chat!"], n) : pick(["Five seconds and nobody voted! Type a move!", "Chat, hurry! Five seconds, no votes yet."], n);
  if (next.sans.length !== prev.sans.length + 1) return null;
  const ply = next.sans.length - 1;
  const chatMoved = (ply % 2 === 0) === (next.chatColor === "white");
  // Every fourth chat turn the bot's move comes with a call to vote, for viewers who just swiped in.
  if (!chatMoved) return botMoveLine(next.botName, next.sans[ply], n) + (Math.floor(next.sans.length / 2) % 4 === 0 ? ` ${pick(["Your move, chat! Type it in the comments.", "Chat, what do we play? Vote now!", "Type your move in the chat. Most votes wins!"], n)}` : "");
  return chatMoveLine(next.sans[ply], Boolean(next.hero?.assisted), n);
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
 * Speaks each new move, the analysis badge on the chat's move, the last five seconds and the result. `?voice=0` in the page address turns it off, `?voicename=aria` picks a voice by name.
 * Returns true while the browser blocks speech until someone taps or clicks the page once.
 */
export function useChatVoice(view: ChatView | null, query: string): boolean {
  const q = new URLSearchParams(query.replace(/^\?/, ""));
  const on = q.get("voice") !== "0" && typeof window !== "undefined" && "speechSynthesis" in window;
  const wanted = q.get("voicename") ?? "";
  const prev = useRef<ChatView | null>(null);
  const queued = useRef(0);
  const [blocked, setBlocked] = useState(false);

  useEffect(() => {
    if (!on) return;
    // Browsers only allow speech after a first tap or key on the page; any later one unblocks it.
    const unlock = () => setBlocked(false);
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      window.speechSynthesis.cancel();
    };
  }, [on]);

  useEffect(() => {
    if (!view) return;
    const line = voiceLine(prev.current, view);
    prev.current = view;
    if (!on || !line) return;
    const synth = window.speechSynthesis;
    // One line may wait behind the one speaking (a badge shout before the bot's answer); more means the voice lags the board.
    if (queued.current >= 2) {
      synth.cancel();
      queued.current = 0;
    }
    const u = new SpeechSynthesisUtterance(line);
    const voice = pickVoice(synth.getVoices(), wanted);
    if (voice) u.voice = voice;
    u.lang = voice?.lang ?? "en-US";
    u.rate = 1;
    u.onend = () => (queued.current = Math.max(0, queued.current - 1));
    u.onerror = (e) => {
      queued.current = Math.max(0, queued.current - 1);
      if (e.error === "not-allowed") setBlocked(true);
    };
    queued.current++;
    synth.speak(u);
  }, [view, on, wanted]);

  return on && blocked;
}
