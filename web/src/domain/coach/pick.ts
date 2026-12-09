// Picks a line from a pool without repeating itself: lines used recently are
// skipped, so a long game never sounds like a loop. The random source is
// injectable, which is how the tests get the same coach every time.
import type { Lang } from "../../i18n";
import { fillPair, type Pair, type Pool } from "./pair";

export type Rng = () => number;

/** Small deterministic generator (mulberry32) for tests and reproducible games. */
export function seeded(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Picker {
  /** "pool:index" of the lines used lately, oldest first. */
  private recent: string[] = [];

  constructor(
    readonly rng: Rng = Math.random,
    private readonly memory = 60,
  ) {}

  /** Chance check with the picker's own random source. */
  chance(p: number): boolean {
    return this.rng() < p;
  }

  /** A whole number in [0, n). */
  int(n: number): number {
    return Math.min(n - 1, Math.floor(this.rng() * n));
  }

  /** Picks the pair itself; null for an empty pool. */
  pair(key: string, pool: Pool): Pair | null {
    if (!pool.length) return null;
    const ids = pool.map((_, i) => `${key}:${i}`);
    // A pool shorter than the memory would block itself, so only the newest half of it counts as used.
    const blocked = new Set(this.recent.slice(-Math.min(this.memory, Math.max(1, Math.floor(pool.length * 0.6)))));
    let free = ids.map((_, i) => i).filter((i) => !blocked.has(ids[i]));
    if (!free.length) free = ids.map((_, i) => i);
    const i = free[this.int(free.length)];
    this.recent.push(ids[i]);
    if (this.recent.length > this.memory * 4) this.recent.splice(0, this.recent.length - this.memory * 2);
    return pool[i];
  }

  /** Picks a line in the given language with its placeholders filled in. */
  line(key: string, pool: Pool, lang: Lang, params?: Record<string, string | number>): string | null {
    const p = this.pair(key, pool);
    return p ? fillPair(lang === "en" ? p[1] : p[0], params) : null;
  }
}
