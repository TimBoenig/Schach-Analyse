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

// Voice lines: several per moment, picked by the move number so the same moment never sounds the same twice in a row.
const LINES = {
  Brilliant: ["Brilliant! The chat found a sacrifice!", "Oh, that is brilliant! What a move, chat!", "Brilliant move! Who taught you that?"],
  Great: ["Great move! The only good one, and the chat found it.", "Great find, chat!"],
  Best: ["Best move! Engine approved.", "Perfect. That is exactly what the engine wanted.", "Best move. Too easy for you, chat."],
  Excellent: ["Excellent move.", "Very nice, chat."],
  Good: ["Good move.", "Solid. Keep it up."],
  Book: ["Book move. The chat knows its theory.", "Straight from the opening book."],
  Inaccuracy: ["Hmm, an inaccuracy. Not the best, chat.", "Inaccuracy. There was something better."],
  Mistake: ["Ouch, a mistake! The bot will like that.", "Mistake! Chat, what are you doing?"],
  Miss: ["Missed it! There was a much better move.", "Oh no, the chat missed a big chance."],
  Blunder: ["Blunder! Oh no, chat!", "That is a blunder! The bot is smiling now.", "Big blunder! Who voted for that?"],
  your: ["Your move, chat! Type it in the comments.", "Chat, what do we play? Vote now!", "Type your move in the chat. Most votes wins!"],
  hurry: ["Five seconds! Nobody voted yet.", "Hurry up, chat! Five seconds left."],
  hint: ["Need help? Lucena's top three moves are on the screen.", "Hint time! The engine's top three are showing."],
  won: ["The chat wins! Unbelievable!", "Victory for the chat! What a game!", "Chat wins! The bot never stood a chance."],
  lost: ["The bot wins this one. Rematch coming up!", "Defeat! The bot was too strong this time.", "The bot takes it. Chat, you can do better!"],
  draw: ["It is a draw! Nobody wins this time.", "Draw! Hard fought, chat."],
} satisfies Record<string, string[]>;

const pick = (pool: string[], n: number) => pool[n % pool.length];

/** Every fourth chat turn the voice calls for votes; on the other turns the move line is enough. */
const CALL_EVERY = 4;

/**
 * What to say when the board goes from prev to next, or null: moves, the verdict of the chat's
 * move, calls to vote, the five-second warning, the hint and the result. Only one new ply is
 * read, so a reload's replay stays silent.
 */
export function voiceLine(prev: ChatView | null, next: ChatView): string | null {
  const n = next.sans.length;
  if (next.result && !prev?.result) {
    const pool = next.result.chatWon ? LINES.won : next.result.chatWon === false ? LINES.lost : LINES.draw;
    return `${pick(pool, n)} ${next.result.text}. Next up: ${next.result.next}.`;
  }
  if (!prev) return null;
  if (next.verdict && next.verdict.ply !== prev.verdict?.ply && next.verdict.ply >= n - 2) return pick(LINES[next.verdict.cls], next.verdict.ply);
  if (next.top?.length && !prev.top?.length) return pick(LINES.hint, n);
  if (next.phase === "vote" && prev.phase === "vote" && next.sans.length === prev.sans.length && prev.left >= 5000 && next.left < 5000 && next.left > 0 && next.voters === 0) return pick(LINES.hurry, n);
  if (next.sans.length !== prev.sans.length + 1) return null;
  const ply = n - 1;
  const chatMoved = (ply % 2 === 0) === (next.chatColor === "white");
  const move = spokenSan(next.sans[ply]);
  if (!chatMoved) {
    const chatTurn = Math.floor(n / 2);
    return `${next.botName}: ${move}.` + (chatTurn % CALL_EVERY === 0 ? ` ${pick(LINES.your, chatTurn / CALL_EVERY)}` : "");
  }
  return next.hero?.assisted ? `Lucena plays ${move} for the chat.` : `Chat plays ${move}.`;
}

function englishVoice(): SpeechSynthesisVoice | null {
  const all = window.speechSynthesis.getVoices();
  return all.find((v) => v.lang === "en-US" && v.localService) ?? all.find((v) => v.lang.startsWith("en")) ?? null;
}

/**
 * Speaks each new move and the result. `?voice=0` in the page address turns it off.
 * Returns true while the browser blocks speech until someone taps or clicks the page once.
 */
export function useChatVoice(view: ChatView | null, query: string): boolean {
  const on = new URLSearchParams(query.replace(/^\?/, "")).get("voice") !== "0" && typeof window !== "undefined" && "speechSynthesis" in window;
  const prev = useRef<ChatView | null>(null);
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
    // Never fall behind the board: an old line still waiting is dropped for the new one.
    if (synth.pending) synth.cancel();
    const u = new SpeechSynthesisUtterance(line);
    const voice = englishVoice();
    if (voice) u.voice = voice;
    u.lang = voice?.lang ?? "en-US";
    u.rate = 1.1;
    u.onerror = (e) => {
      if (e.error === "not-allowed") setBlocked(true);
    };
    synth.speak(u);
  }, [view, on]);

  return on && blocked;
}
