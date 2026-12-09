// The strength the person picked for the engine mode, kept on this device.
import { clampEngineElo, ENGINE_ELO_DEFAULT } from "../../domain/bots/engineMode";

const KEY = "schach.play.engineElo";
let elo: number | null = null;

export function getEngineElo(): number {
  if (elo === null) {
    let v = ENGINE_ELO_DEFAULT;
    try {
      const raw = localStorage.getItem(KEY);
      if (raw !== null) v = Number(raw);
    } catch {
      // Blocked storage: default.
    }
    elo = clampEngineElo(v);
  }
  return elo;
}

export function setEngineElo(value: number): void {
  elo = clampEngineElo(value);
  try {
    localStorage.setItem(KEY, String(elo));
  } catch {
    // Not persisted.
  }
}
