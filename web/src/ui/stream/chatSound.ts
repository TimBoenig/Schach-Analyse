// Sound for "Chat vs Bot": move/capture/check/mate effects, verdict stamps, a ticking last
// five seconds and a quiet ambient pad, all made with WebAudio (no files, no licences).
export type Sfx = "move" | "capture" | "check" | "mate" | "good" | "bad" | "tick" | "win" | "loss" | "pop" | "round" | "leader";

let ctx: AudioContext | null = null;
let fx: GainNode | null = null;
let music: GainNode | null = null;
let musicLevel = 0;

function audio(): AudioContext | null {
  if (ctx) return ctx;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  fx = ctx.createGain();
  fx.gain.value = 0.25;
  // A limiter keeps stacked effects (capture + stamp + voice) from ever getting loud.
  const limit = ctx.createDynamicsCompressor();
  limit.threshold.value = -24;
  limit.ratio.value = 12;
  fx.connect(limit).connect(ctx.destination);
  music = ctx.createGain();
  music.gain.value = 0;
  music.connect(ctx.destination);
  return ctx;
}

/** Browsers start audio suspended until a tap or key; call from such an event. */
/** Effect volume 0..1 (the `sfx=0..100` address option); the default is kept low for hours of listening. */
export function setSfxVolume(v: number): void {
  if (audio() && fx) fx.gain.value = 0.5 * v;
}

export function resumeAudio(): void {
  void audio()?.resume();
}

/** False while the browser still holds audio back until a first tap. */
export function audioRunning(): boolean {
  return audio()?.state === "running";
}

function tone(freq: number, at: number, dur: number, type: OscillatorType, vol: number, to?: number, out: AudioNode | null = fx): void {
  const a = audio();
  if (!a || !out) return;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, at);
  if (to) o.frequency.exponentialRampToValueAtTime(to, at + dur);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(out);
  o.start(at);
  o.stop(at + dur + 0.05);
}

/** A wooden knock: filtered noise burst. */
function knock(at: number, vol: number, freq = 1700): void {
  const a = audio();
  if (!a || !fx) return;
  const len = Math.floor(a.sampleRate * 0.06);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 4);
  const src = a.createBufferSource();
  src.buffer = buf;
  const bp = a.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = freq;
  bp.Q.value = 1.2;
  const g = a.createGain();
  g.gain.value = vol;
  src.connect(bp).connect(g).connect(fx);
  src.start(at);
}

export function playSfx(s: Sfx): void {
  const a = audio();
  if (!a || a.state !== "running") return;
  const t = a.currentTime + 0.01;
  if (s === "move") knock(t, 0.9);
  else if (s === "capture") {
    knock(t, 1, 1300);
    knock(t + 0.07, 0.7, 900);
    tone(160, t, 0.25, "sine", 0.5, 60);
  } else if (s === "check") {
    knock(t, 0.8);
    tone(880, t + 0.02, 0.18, "triangle", 0.25);
    tone(1320, t + 0.12, 0.25, "triangle", 0.25);
  } else if (s === "mate") {
    tone(110, t, 0.8, "sine", 0.4, 55);
    [523, 659, 784, 1047].forEach((f, i) => tone(f, t + 0.05 + i * 0.03, 1.4, "triangle", 0.12));
  } else if (s === "good") [1047, 1319, 1568, 2093].forEach((f, i) => tone(f, t + i * 0.06, 0.35, "sine", 0.18));
  else if (s === "bad") tone(330, t, 0.4, "sine", 0.15, 160);
  else if (s === "tick") tone(880, t, 0.04, "sine", 0.04);
  else if (s === "win") [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, t + i * 0.1, 0.5, "triangle", 0.2));
  else if (s === "pop") {
    tone(660, t, 0.12, "sine", 0.12, 990);
    tone(1320, t + 0.08, 0.2, "sine", 0.08);
  } else if (s === "round") {
    // Fits the round intro (3.6 s): a soft rise, three quiet blips at 0.9/1.8/2.7 s, a "go" note.
    tone(220, t, 0.8, "sine", 0.08, 660);
    [0.9, 1.8, 2.7].forEach((d) => tone(660, t + d, 0.08, "sine", 0.06));
    tone(1320, t + 3.6, 0.35, "sine", 0.1);
  } else if (s === "leader") [784, 1175].forEach((f, i) => tone(f, t + i * 0.09, 0.3, "sine", 0.08));
  else if (s === "loss") [392, 349, 311, 262].forEach((f, i) => tone(f, t + i * 0.18, 0.5, "triangle", 0.16));
}

/** Which effects a board change gets: the move sound, the verdict stamp, the clock tick, the result, a pop-up tip. */
export function sfxFor(prev: { sans: string[]; verdict: { ply: number; cls: string } | null; result: { chatWon: boolean | null } | null; phase: string; left: number; tip?: string | null; leaders?: { name: string }[] } | null, next: typeof prev & object): Sfx[] {
  if (!prev) return [];
  const out: Sfx[] = [];
  if (next.result && !prev.result) out.push(next.result.chatWon === false ? "loss" : "win");
  if (next.sans.length === prev.sans.length + 1) {
    const san = next.sans[next.sans.length - 1];
    out.push(san.includes("#") ? "mate" : san.includes("+") ? "check" : san.includes("x") ? "capture" : "move");
  }
  const v = next.verdict;
  if (v && v.ply !== prev.verdict?.ply && v.ply === next.sans.length - 1) {
    if (/Brilliant|Great|Best/.test(v.cls)) out.push("good");
    else if (/Mistake|Miss|Blunder/.test(v.cls)) out.push("bad");
  }
  if (prev.result && !next.result && next.sans.length === 0) out.push("round");
  const lead = next.leaders?.[0]?.name;
  const wasLead = prev.leaders?.[0]?.name;
  if (lead && wasLead && lead !== wasLead) out.push("leader");
  if (next.phase === "vote" && next.left > 0 && next.left <= 3000 && Math.ceil(next.left / 1000) < Math.ceil(prev.left / 1000)) out.push("tick");
  return out;
}

// Am9 - Fmaj7 - Cadd9 - G6, slow and low: a bed that stays out of the way for hours.
const CHORDS = [
  [220, 261.6, 329.6, 493.9],
  [174.6, 220, 261.6, 329.6],
  [130.8, 196, 293.7, 329.6],
  [196, 246.9, 293.7, 329.6],
];
const BAR = 8;
let musicTimer = 0;

/** Starts the pad at `level` (0..1, about 0.3 is quiet). Returns a stop function. */
export function startMusic(level: number): () => void {
  const a = audio();
  if (!a || !music || level <= 0) return () => undefined;
  musicLevel = level * 0.4;
  music.gain.setTargetAtTime(musicLevel, a.currentTime, 1);
  const lp = a.createBiquadFilter();
  lp.type = "lowpass";
  // Open enough that phone speakers (little below 300 Hz) still carry the pad.
  lp.frequency.value = 2400;
  lp.connect(music);
  let bar = 0;
  let next = a.currentTime + 0.1;
  const schedule = () => {
    // Plans a few seconds ahead so a busy main thread never leaves a gap.
    while (next < a.currentTime + 4) {
      for (const f of CHORDS[bar % CHORDS.length]) {
        const o = a.createOscillator();
        const g = a.createGain();
        o.type = "triangle";
        o.frequency.value = f;
        o.detune.value = (Math.random() - 0.5) * 8;
        g.gain.setValueAtTime(0.0001, next);
        g.gain.linearRampToValueAtTime(0.09, next + 2.5);
        g.gain.linearRampToValueAtTime(0.07, next + BAR - 1);
        g.gain.linearRampToValueAtTime(0.0001, next + BAR + 1.5);
        o.connect(g).connect(lp);
        o.start(next);
        o.stop(next + BAR + 2);
      }
      // One soft high note per bar from the chord, at a random beat, so the loop never repeats exactly.
      const top = CHORDS[bar % CHORDS.length][1 + Math.floor(Math.random() * 3)] * 2;
      tone(top, next + 2 + Math.random() * 4, 2.5, "sine", 0.05, undefined, lp);
      next += BAR;
      bar++;
    }
  };
  schedule();
  musicTimer = window.setInterval(schedule, 1000);
  return () => {
    window.clearInterval(musicTimer);
    music?.gain.setTargetAtTime(0, a.currentTime, 0.3);
    lp.disconnect();
  };
}

/** Music dips while the voice talks. */
export function duckMusic(on: boolean): void {
  if (!ctx || !music) return;
  music.gain.setTargetAtTime(on ? musicLevel * 0.35 : musicLevel, ctx.currentTime, on ? 0.08 : 0.6);
}
