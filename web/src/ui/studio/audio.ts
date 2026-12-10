// The studio's sound: background music, the creator's own voice and optional
// effect sounds (mate hit, swoosh, glitter), all made or played with Web Audio.
// The same mix goes to the speakers in the preview and into the video file.
// Every piece landing makes a short wooden tock (all made in code, no sound files).
import { duckedVolume, synthLoop, type MusicId } from "./music";
import type { Timeline } from "./timeline";
import type { ClipSound } from "./media/mediaFrames";

export interface AudioMix {
  music: MusicId;
  musicVolume: number;
  musicFile: AudioBuffer | null;
  /** Second of the own song at which the video starts (beat sync lays the key move on the drop this way). */
  musicStart?: number;
  /** The generated soundtrack (music "generated"), as long as the video. */
  musicGen: AudioBuffer | null;
  /** The generated track is a short bed that repeats under a long video. */
  musicGenLoop?: boolean;
  voice: AudioBuffer | null;
  voiceVolume: number;
  /** Effect and move sounds (the "sound" switch). */
  effects: boolean;
  /** Overall level of everything, 1 = as mixed. */
  master: number;
  /** The creator's own sound-effect files by id (Timeline.fileSfx plays them). */
  files?: Map<string, AudioBuffer>;
  /** Sound of the free timeline clips (films and audio files from the media library, media/mediaFrames.ts). */
  clips?: ClipSound[];
}

/** Sound kinds that need no timeline hit: what a landing piece sounds like. */
export type EffectKind = "boom" | "whoosh" | "sparkle" | "move" | "capture" | "check" | "pop" | "notify" | "click" | "ding" | "success" | "error" | "stamp" | "riser";

/** True when the mix has anything to play at all (used for the "sound on" indicator). */
export function mixHasSound(mix: AudioMix, timeline: Timeline): boolean {
  if (mix.master <= 0) return false;
  const music = mix.music === "file" ? !!mix.musicFile : mix.music === "generated" ? !!mix.musicGen : mix.music !== "none";
  return (music && mix.musicVolume > 0) || (!!mix.voice && mix.voiceVolume > 0) || (mix.clips?.length ?? 0) > 0 || (mix.effects && (timeline.sounds.length > 0 || (timeline.fileSfx?.length ?? 0) > 0));
}

export class StudioAudio {
  readonly ctx: BaseAudioContext;
  /** Feed for the video recorder. */
  readonly stream: MediaStreamAudioDestinationNode | null;
  private out: GainNode;
  /** Speaker path: muted with gain 0 (not disconnected) so iOS keeps pulling the graph that feeds the recorder. */
  private speaker: GainNode;
  private noise: AudioBuffer;
  private live: AudioScheduledSourceNode[] = [];
  private loops = new Map<string, AudioBuffer>();

  /** Pass an OfflineAudioContext to render the whole mix faster than real time (fast export). */
  constructor(ctx?: BaseAudioContext) {
    this.ctx = ctx ?? new AudioContext();
    this.out = this.ctx.createGain();
    this.out.gain.value = 0.9;
    this.stream = this.ctx instanceof AudioContext ? this.ctx.createMediaStreamDestination() : null;
    this.speaker = this.ctx.createGain();
    this.out.connect(this.speaker);
    this.speaker.connect(this.ctx.destination);
    if (this.stream) this.out.connect(this.stream);
    const len = Math.floor(this.ctx.sampleRate * 0.12);
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    let seed = 7;
    for (let i = 0; i < len; i++) {
      seed = (seed * 16807) % 2147483647;
      data[i] = (seed / 2147483647) * 2 - 1;
    }
  }

  /** Mutes the speakers while recording keeps the sound (or the other way round). */
  speakers(on: boolean): void {
    this.speaker.gain.value = on ? 1 : 0;
  }

  /**
   * Starts a suspended context (iOS and Android keep it suspended until a tap). Call it in the click
   * handler before any await, and again right before recording; resolves even if the browser refuses.
   */
  async wake(): Promise<void> {
    if (!(this.ctx instanceof AudioContext) || this.ctx.state === "running") return;
    await Promise.race([this.ctx.resume().catch(() => undefined), new Promise((r) => setTimeout(r, 1500))]);
  }

  async decode(data: ArrayBuffer): Promise<AudioBuffer> {
    return this.ctx.decodeAudioData(data);
  }

  private loop(id: Exclude<MusicId, "none" | "file" | "generated">): AudioBuffer {
    let b = this.loops.get(id);
    if (!b) {
      const pcm = synthLoop(id, this.ctx.sampleRate);
      b = this.ctx.createBuffer(1, pcm.length, this.ctx.sampleRate);
      b.copyToChannel(pcm, 0);
      this.loops.set(id, b);
    }
    return b;
  }

  /** Plays a buffer from video second `from`, starting at context time `now`. */
  private play(buf: AudioBuffer, now: number, from: number, volume: number, loop: boolean, total: number, start = 0): void {
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = loop;
    const g = this.ctx.createGain();
    const rest = total - from;
    const offset = loop ? (start + from) % buf.duration : start + from;
    // Starting inside the song: a few milliseconds of fade-in, so it does not click.
    if (offset > 0.01) {
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(volume, now + 0.012);
    } else g.gain.setValueAtTime(volume, now);
    // Music fades out over the last second of the video.
    if (loop && rest > 1) {
      g.gain.setValueAtTime(volume, now + rest - 1);
      g.gain.linearRampToValueAtTime(0.0001, now + rest);
    }
    src.connect(g).connect(this.out);
    if (!loop && offset >= buf.duration) return;
    src.start(now, offset);
    src.stop(now + Math.max(0.05, rest));
    this.live.push(src);
  }

  /** A tone with a quick attack and an exponential decay: the building block of the UI-style sounds. */
  private tone(at: number, type: OscillatorType, from: number, to: number, len: number, gain: number): void {
    const c = this.ctx;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, at);
    if (to !== from) o.frequency.exponentialRampToValueAtTime(to, at + len);
    const g = c.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(gain, at + 0.004);
    g.gain.exponentialRampToValueAtTime(0.001, at + len);
    o.connect(g).connect(this.out);
    o.start(at);
    o.stop(at + len + 0.05);
    this.live.push(o);
  }

  /** A burst of filtered noise. */
  private burst(at: number, type: BiquadFilterType, from: number, to: number, len: number, gain: number, loop = false): void {
    const c = this.ctx;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    src.loop = loop;
    const f = c.createBiquadFilter();
    f.type = type;
    f.Q.value = 1;
    f.frequency.setValueAtTime(from, at);
    if (to !== from) f.frequency.exponentialRampToValueAtTime(to, at + len);
    const g = c.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(gain, at + Math.min(0.01, len / 2));
    g.gain.exponentialRampToValueAtTime(0.001, at + len);
    src.connect(f).connect(g).connect(this.out);
    src.start(at);
    src.stop(at + len + 0.05);
    this.live.push(src);
  }

  /** The UI-style sounds of the off-board cards and the effect list; false for the older kinds, which `effect` makes itself. */
  private designed(at: number, kind: EffectKind, vol: number): boolean {
    const v = (x: number) => x * vol;
    switch (kind) {
      case "pop":
        this.tone(at, "sine", 520, 880, 0.1, v(0.4));
        return true;
      case "notify":
        this.tone(at, "triangle", 880, 880, 0.12, v(0.28));
        this.tone(at + 0.09, "triangle", 1320, 1320, 0.22, v(0.28));
        return true;
      case "click":
        this.burst(at, "bandpass", 3400, 3400, 0.03, v(0.55));
        this.tone(at, "square", 1900, 1500, 0.02, v(0.06));
        return true;
      case "ding":
        this.tone(at, "sine", 1568, 1568, 0.55, v(0.32));
        this.tone(at, "sine", 2349, 2349, 0.35, v(0.12));
        return true;
      case "success":
        [523, 659, 784, 1047].forEach((f, i) => this.tone(at + i * 0.07, "triangle", f, f, i === 3 ? 0.5 : 0.18, v(0.26)));
        return true;
      case "error":
        this.tone(at, "sawtooth", 180, 110, 0.3, v(0.22));
        this.tone(at + 0.16, "sawtooth", 150, 90, 0.34, v(0.22));
        return true;
      case "stamp":
        // A heavy thud: a low sine drop with a short dull slap on top.
        this.tone(at, "sine", 130, 42, 0.32, v(0.95));
        this.burst(at, "lowpass", 1800, 200, 0.1, v(0.55));
        return true;
      case "riser":
        this.burst(at, "bandpass", 300, 5200, 1.5, v(0.3), true);
        this.tone(at, "sine", 200, 1400, 1.5, v(0.12));
        return true;
      default:
        return false;
    }
  }

  /** Plays one effect right now, for the "listen" button of the sound list. */
  preview(kind: EffectKind): void {
    if (this.ctx instanceof AudioContext) void this.ctx.resume();
    this.effect(this.ctx.currentTime + 0.02, kind);
  }

  /** Effect sounds: a deep hit for mate, a rising swoosh for zoom and flash, a glitter for confetti. */
  private effect(at: number, kind: EffectKind, vol = 1): void {
    const c = this.ctx;
    if (this.designed(at, kind, vol)) return;
    if (kind === "move" || kind === "capture" || kind === "check") {
      // A wooden tock: a short low sine knock plus a click of filtered noise; captures hit harder, check adds a bell.
      const heavy = kind === "capture";
      const o = c.createOscillator();
      o.type = "sine";
      o.frequency.setValueAtTime(heavy ? 170 : 220, at);
      o.frequency.exponentialRampToValueAtTime(heavy ? 70 : 100, at + 0.08);
      const g = c.createGain();
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(heavy ? 0.7 : 0.5, at + 0.004);
      g.gain.exponentialRampToValueAtTime(0.001, at + (heavy ? 0.18 : 0.12));
      o.connect(g).connect(this.out);
      o.start(at);
      o.stop(at + 0.2);
      this.live.push(o);
      const src = c.createBufferSource();
      src.buffer = this.noise;
      const f = c.createBiquadFilter();
      f.type = "bandpass";
      f.frequency.value = heavy ? 1400 : 2200;
      f.Q.value = 1.2;
      const ng = c.createGain();
      ng.gain.setValueAtTime(heavy ? 0.5 : 0.3, at);
      ng.gain.exponentialRampToValueAtTime(0.001, at + (heavy ? 0.07 : 0.04));
      src.connect(f).connect(ng).connect(this.out);
      src.start(at);
      src.stop(at + 0.1);
      this.live.push(src);
      if (kind === "check") {
        const bell = c.createOscillator();
        bell.type = "triangle";
        bell.frequency.value = 1320;
        const bg = c.createGain();
        bg.gain.setValueAtTime(0, at + 0.02);
        bg.gain.linearRampToValueAtTime(0.14, at + 0.03);
        bg.gain.exponentialRampToValueAtTime(0.001, at + 0.5);
        bell.connect(bg).connect(this.out);
        bell.start(at + 0.02);
        bell.stop(at + 0.55);
        this.live.push(bell);
      }
      return;
    }
    if (kind === "boom") {
      const o = c.createOscillator();
      o.type = "sine";
      o.frequency.setValueAtTime(110, at);
      o.frequency.exponentialRampToValueAtTime(38, at + 0.6);
      const g = c.createGain();
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(0.9, at + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, at + 0.9);
      o.connect(g).connect(this.out);
      o.start(at);
      o.stop(at + 0.95);
      this.live.push(o);
    }
    if (kind === "boom" || kind === "whoosh") {
      const src = c.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      const f = c.createBiquadFilter();
      f.type = kind === "boom" ? "lowpass" : "bandpass";
      f.Q.value = 0.8;
      f.frequency.setValueAtTime(kind === "boom" ? 900 : 400, at);
      f.frequency.exponentialRampToValueAtTime(kind === "boom" ? 120 : 3200, at + (kind === "boom" ? 0.5 : 0.35));
      const g = c.createGain();
      const len = kind === "boom" ? 0.7 : 0.4;
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(kind === "boom" ? 0.6 : 0.25, at + (kind === "boom" ? 0.01 : 0.25));
      g.gain.exponentialRampToValueAtTime(0.001, at + len);
      src.connect(f).connect(g).connect(this.out);
      src.start(at);
      src.stop(at + len + 0.05);
      this.live.push(src);
    }
    if (kind === "sparkle") {
      for (let i = 0; i < 6; i++) {
        const tk = at + i * 0.06;
        const o = c.createOscillator();
        o.type = "triangle";
        o.frequency.value = 1600 + ((i * 7) % 5) * 380;
        const g = c.createGain();
        g.gain.setValueAtTime(0, tk);
        g.gain.linearRampToValueAtTime(0.09, tk + 0.005);
        g.gain.exponentialRampToValueAtTime(0.001, tk + 0.25);
        o.connect(g).connect(this.out);
        o.start(tk);
        o.stop(tk + 0.3);
        this.live.push(o);
      }
    }
  }

  /** Starts the whole mix from video second `from`, now. */
  schedule(timeline: Timeline, from: number, mix: AudioMix): void {
    this.cancel();
    if (this.ctx instanceof AudioContext) void this.ctx.resume();
    const now = this.ctx.currentTime + 0.03;
    this.out.gain.value = 0.9 * Math.max(0, mix.master);
    const gen = mix.music === "generated";
    const music = mix.music === "file" ? mix.musicFile : mix.music === "generated" ? mix.musicGen : mix.music === "none" ? null : this.loop(mix.music);
    // A generated track is already as long as the video and ends by itself, so it neither loops nor fades again (unless it is a loop bed).
    if (music && mix.musicVolume > 0) this.play(music, now, from, duckedVolume(mix.musicVolume, !!mix.voice), !gen || !!mix.musicGenLoop, timeline.total, mix.music === "file" ? (mix.musicStart ?? 0) : 0);
    if (mix.voice && mix.voiceVolume > 0) this.play(mix.voice, now, from, mix.voiceVolume, false, timeline.total);
    // The timeline's own clips: each plays its trimmed stretch of the file at its place (one already running is joined in the middle).
    for (const c of mix.clips ?? []) {
      if (c.t + c.dur <= from) continue;
      const into = Math.max(0, from - c.t);
      const src = this.ctx.createBufferSource();
      src.buffer = c.buf;
      const g = this.ctx.createGain();
      const rate = c.rate ?? 1;
      src.playbackRate.value = rate;
      if (c.env?.length) {
        // The clip's volume curve: linear ramps between points sampled from the keyframes (clipFx.ts volumeEnvelope).
        const at0 = now + Math.max(0, c.t - from);
        g.gain.setValueAtTime(c.vol * volumeAtEnv(c.env, into), at0);
        for (const [s, v] of c.env) if (s > into) g.gain.linearRampToValueAtTime(c.vol * v, at0 + (s - into));
      } else g.gain.value = c.vol;
      // Tone controls (bass, voice, treble, rumble cut) sit between the file and its volume.
      let head: AudioNode = src;
      for (const f of c.eq ?? []) {
        const bq = this.ctx.createBiquadFilter();
        bq.type = f.type;
        bq.frequency.value = f.frequency;
        bq.gain.value = f.gain;
        bq.Q.value = f.Q;
        head = head.connect(bq);
      }
      head.connect(g).connect(this.out);
      // Offset and length are in file seconds: at 2x a timeline second uses two seconds of the file.
      src.start(now + Math.max(0, c.t - from), c.offset + into * rate, Math.max(0.01, (c.dur - into) * rate));
      this.live.push(src);
    }
    if (!mix.effects) return;
    for (const s of timeline.sounds) {
      if (s.t < from) continue;
      this.effect(now + (s.t - from), s.kind, s.vol ?? 1);
    }
    // The creator's own sound files, each laid on its second (one that has already started when playing from the middle is skipped).
    for (const f of timeline.fileSfx ?? []) {
      const buf = mix.files?.get(f.file);
      if (!buf || f.t < from) continue;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const g = this.ctx.createGain();
      g.gain.value = f.vol;
      src.connect(g).connect(this.out);
      src.start(now + (f.t - from));
      this.live.push(src);
    }
  }

  cancel(): void {
    for (const n of this.live) {
      try {
        n.stop();
      } catch {
        // not started yet or already over
      }
    }
    this.live = [];
  }

  close(): void {
    this.cancel();
    if (this.ctx instanceof AudioContext) void this.ctx.close();
  }
}

/** The factor of a volume envelope ([second, factor] points, linear between them) at second t. */
function volumeAtEnv(env: [number, number][], t: number): number {
  if (t <= env[0][0]) return env[0][1];
  for (let i = 1; i < env.length; i++) {
    if (t <= env[i][0]) {
      const [a, va] = env[i - 1];
      const [b, vb] = env[i];
      return b > a ? va + ((vb - va) * (t - a)) / (b - a) : vb;
    }
  }
  return env[env.length - 1][1];
}
