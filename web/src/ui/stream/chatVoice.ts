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

/** What to say when the board goes from prev to next, or null. Only one new ply is read, so a reload's replay stays silent. */
export function voiceLine(prev: ChatView | null, next: ChatView): string | null {
  if (next.result && !prev?.result) return `${next.result.text}. Next up: ${next.result.next}.`;
  if (!prev || next.sans.length !== prev.sans.length + 1) return null;
  const ply = next.sans.length - 1;
  const chatMoved = (ply % 2 === 0) === (next.chatColor === "white");
  const move = spokenSan(next.sans[ply]);
  if (!chatMoved) return `${next.botName}: ${move}.`;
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
