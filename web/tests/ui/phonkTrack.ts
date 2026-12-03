// A made-up phonk song for the beat analysis tests: half-time drums (kick on the one, clap on three) counted at 130-160
// BPM, a syncopated 808 cowbell melody on sixteenths, a gliding distorted 808 under the drop, quiet hats, a cowbell-only
// intro, a build-up that stops dead for a beat, and the drop.

export interface PhonkOpts {
  bpm: number;
  /** Second of beat 0 (a bar start). */
  offset?: number;
  /** Beats of cowbell alone, then drums without 808, then the build and its one silent beat before the drop. */
  intro?: number;
  drums?: number;
  /** First beat of the drop (where the 808 comes in at full force). */
  drop: number;
  /** Beats of the drop before the song ends. */
  after?: number;
  seed?: number;
  rate: number;
}

export function phonkTrack(o: PhonkOpts): Float32Array {
  const beat = 60 / o.bpm;
  const offset = o.offset ?? 0;
  const total = o.drop + (o.after ?? 40);
  const out = new Float32Array(Math.round((offset + total * beat + 1) * o.rate));
  let seed = o.seed ?? 7;
  const noise = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed / 2147483647) * 2 - 1;
  };
  const R = o.rate;
  const add = (t0: number, len: number, f: (tt: number) => number) => {
    const s0 = Math.round(t0 * R);
    for (let k = 0; k < len * R && s0 + k < out.length; k++) if (s0 + k >= 0) out[s0 + k] += f(k / R);
  };
  const intro = o.intro ?? 16;
  const drumsFrom = intro;
  const gapBeat = o.drop - 1;
  // Cowbell melody on sixteenths of every bar (positions in sixteenths), two detuned squares like the 808 cowbell.
  const bell = [0, 3, 6, 8, 10, 11, 14];
  const notes = [1, 1, 1.19, 1, 0.89, 1, 1.33];
  const sq = (f: number, tt: number) => (Math.sin(2 * Math.PI * f * tt) > 0 ? 1 : -1);
  for (let b = 0; b < total; b += 4) {
    for (let k = 0; k < bell.length; k++) {
      const pos = b + bell[k] / 4;
      if (pos >= gapBeat && pos < o.drop) continue;
      const vol = pos < drumsFrom ? 0.18 : 0.14;
      add(offset + pos * beat, 0.12, (tt) => vol * (sq(540 * notes[k], tt) + sq(800 * notes[k], tt)) * 0.5 * Math.exp(-tt * 30));
    }
  }
  for (let i = drumsFrom; i < total; i++) {
    if (i >= gapBeat && i < o.drop) continue; // the breath before the drop
    const t0 = offset + i * beat;
    const inDrop = i >= o.drop;
    const lvl = inDrop ? 1 : 0.55;
    const inBar = i % 4;
    // Kick on the one, and a second one on the "and" of two in the drop (phonk swing).
    const kick = (tk: number, v: number) => add(tk, 0.18, (tt) => v * Math.sin(2 * Math.PI * (50 + 110 * Math.exp(-tt * 35)) * tt) * Math.exp(-tt * 14));
    if (inBar === 0) kick(t0, lvl);
    if (inDrop && inBar === 1) kick(t0 + beat / 2, 0.8);
    // Clap on three: a burst of noise with a short tail.
    if (inBar === 2) add(t0, 0.15, (tt) => 0.45 * lvl * noise() * (Math.exp(-tt * 35) + 0.3 * Math.exp(-tt * 12)));
    // Hats on eighths, quiet.
    for (const h of [0, 0.5]) add(t0 + h * beat, 0.03, () => 0.05 * lvl * noise());
    // The 808: a long distorted note from every bar start, gliding down, only in the drop.
    if (inDrop && inBar === 0) {
      const f0 = [49, 49, 44, 52][(i / 4) % 4];
      add(t0, beat * 3.6, (tt) => 0.5 * Math.tanh(2.5 * Math.sin(2 * Math.PI * f0 * (tt - 0.02 * tt * tt))) * Math.min(1, tt * 200) * Math.exp(-tt * 0.6));
    }
  }
  // The build: a white-noise riser over the eight beats before the gap.
  const rs = offset + (gapBeat - 8) * beat;
  add(rs, 8 * beat, (tt) => 0.12 * noise() * (tt / (8 * beat)) ** 2);
  return out;
}
