// The running game survives a reload: after every move it is kept on this device.
export interface SavedGame {
  botId: string;
  /** Strength of the engine mode this game started with. */
  engineElo?: number;
  myColor: "white" | "black";
  tcKey: string | null;
  ucis: string[];
  ms: { white: number; black: number };
  clocks: (number | null)[];
}

const KEY = "schach.play.game";

export function readSaved(): SavedGame | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as SavedGame | null;
    if (v && typeof v.botId === "string" && Array.isArray(v.ucis) && v.ucis.length && (v.myColor === "white" || v.myColor === "black")) return v;
  } catch {
    // Broken or blocked storage: no game to resume.
  }
  return null;
}

export function writeSaved(game: SavedGame): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(game));
  } catch {
    // Not persisted; the game still runs.
  }
}

export function clearSaved(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing to remove.
  }
}
