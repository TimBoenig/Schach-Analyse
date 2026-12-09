// Small synthesized sounds for the game (no files to load, nothing to license).
// A wooden tick for a move, a duller knock for a capture, two notes for check,
// a short phrase at the end. Off with the sound switch; starts only after the
// person has touched the page, like every browser demands.
const KEY = "schach.play.sound";
let ctx: AudioContext | null = null;

export function soundOn(): boolean {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

export function setSoundOn(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    // Not persisted.
  }
}

type Kind = "move" | "capture" | "check" | "win" | "lose" | "draw";

function tone(c: AudioContext, at: number, freq: number, dur: number, gain: number, type: OscillatorType = "sine", slideTo?: number): void {
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, at);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, at + dur);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(gain, at + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(c.destination);
  o.start(at);
  o.stop(at + dur + 0.02);
}

export function playSound(kind: Kind): void {
  if (!soundOn() || typeof window === "undefined") return;
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx ??= new AC();
    if (ctx.state === "suspended") void ctx.resume();
    const c = ctx;
    const now = c.currentTime;
    if (kind === "move") tone(c, now, 520, 0.07, 0.16, "triangle", 300);
    else if (kind === "capture") {
      tone(c, now, 260, 0.11, 0.22, "triangle", 120);
      tone(c, now, 700, 0.04, 0.08, "square", 400);
    } else if (kind === "check") {
      tone(c, now, 520, 0.07, 0.16, "triangle", 300);
      tone(c, now + 0.09, 880, 0.14, 0.1, "sine");
    } else if (kind === "win") [523, 659, 784, 1047].forEach((f, i) => tone(c, now + i * 0.11, f, 0.25, 0.12));
    else if (kind === "lose") [392, 330, 262].forEach((f, i) => tone(c, now + i * 0.16, f, 0.3, 0.1, "triangle"));
    else [440, 440].forEach((f, i) => tone(c, now + i * 0.18, f, 0.22, 0.1));
  } catch {
    // No audio device: the game is silent, nothing else changes.
  }
}
