// "Maja hat dich überholt": who passed the user in this week's league since
// they last looked at it. The check (ligaCheck.ts) runs when the app has loaded
// new games; this light store feeds the dot on the league's icon and the notice,
// so the app frame does not load the league's maths.

const KEY = "schach.liga.ahead";

/** The players ahead of the user at their last look, in the week that began at `week` (seconds). */
export interface AheadMark {
  week: number;
  ahead: string[];
}

export function readMark(): AheadMark | null {
  try {
    const m = JSON.parse(localStorage.getItem(KEY) ?? "null") as AheadMark | null;
    return m && typeof m.week === "number" && Array.isArray(m.ahead) ? m : null;
  } catch {
    // Blocked storage or a broken value: start from nothing.
    return null;
  }
}

export function writeMark(mark: AheadMark) {
  try {
    localStorage.setItem(KEY, JSON.stringify(mark));
  } catch {
    // Private mode: the next check starts from nothing again.
  }
}

let names: string[] = [];
// What the last check saw: the mark to write once the user has looked.
let pending: AheadMark | null = null;
const subs = new Set<(names: string[]) => void>();

function publish(next: string[]) {
  names = next;
  for (const fn of subs) fn(names);
}

export function subscribeLigaNews(fn: (names: string[]) => void): () => void {
  subs.add(fn);
  fn(names);
  return () => void subs.delete(fn);
}

/** The check's result: who passed the user, and where everyone stood. */
export function setLigaNews(passed: string[], mark: AheadMark) {
  pending = mark;
  publish(passed);
}

/** The user looked at the league: what they saw (or what the last check saw) is the new mark. */
export function seenLiga(mark: AheadMark | null = pending) {
  if (mark) writeMark(mark);
  if (names.length) publish([]);
}

