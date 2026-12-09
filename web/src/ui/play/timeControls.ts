export interface TimeControl {
  key: string;
  /** Seconds on each clock at the start. */
  base: number;
  /** Seconds added after every move. */
  inc: number;
}

export const TIME_CONTROLS: TimeControl[] = [
  { key: "1+0", base: 60, inc: 0 },
  { key: "3+0", base: 180, inc: 0 },
  { key: "3+2", base: 180, inc: 2 },
  { key: "5+0", base: 300, inc: 0 },
  { key: "10+0", base: 600, inc: 0 },
  { key: "15+10", base: 900, inc: 10 },
  { key: "30+0", base: 1800, inc: 0 },
];

export const timeControlByKey = (key: string | null): TimeControl | null => TIME_CONTROLS.find((tc) => tc.key === key) ?? null;
