// Engine mode: one opponent whose strength the person sets with a slider.
//
// The strength comes from the same two levers as the standard ladder (a shallow
// search and a blurry choice among the engine's best moves), so the settings
// are interpolated between the ladder's anchor points. The top of the slider is
// the full engine.
import { t } from "../../i18n";
import type { BotSpec, SearchPlan } from "./types";
import type { Selection } from "./pick";
import { standardVoice, type Tone } from "./voices";

export const ENGINE_ELO_MIN = 400;
export const ENGINE_ELO_MAX = 2800;
export const ENGINE_ELO_STEP = 50;
export const ENGINE_ELO_DEFAULT = 1400;

interface Anchor {
  elo: number;
  depth: number;
  movetimeMs: number;
  multiPv: number;
  temperature: number;
  slip: number;
  wild: number;
  bookPlies: number;
}

// Same settings as the standard bots (roster.ts), so a slider position and the
// ladder bot of that strength play alike.
const ANCHORS: Anchor[] = [
  { elo: 400, depth: 1, movetimeMs: 0, multiPv: 8, temperature: 0.18, slip: 0.25, wild: 0.25, bookPlies: 0 },
  { elo: 750, depth: 2, movetimeMs: 0, multiPv: 7, temperature: 0.1, slip: 0.12, wild: 0.07, bookPlies: 4 },
  { elo: 1050, depth: 3, movetimeMs: 0, multiPv: 6, temperature: 0.055, slip: 0.06, wild: 0, bookPlies: 6 },
  { elo: 1350, depth: 5, movetimeMs: 0, multiPv: 5, temperature: 0.03, slip: 0.025, wild: 0, bookPlies: 10 },
  { elo: 1650, depth: 6, movetimeMs: 300, multiPv: 4, temperature: 0.02, slip: 0.012, wild: 0, bookPlies: 10 },
  { elo: 1850, depth: 8, movetimeMs: 400, multiPv: 3, temperature: 0.012, slip: 0, wild: 0, bookPlies: 12 },
  { elo: 2050, depth: 10, movetimeMs: 600, multiPv: 3, temperature: 0.008, slip: 0, wild: 0, bookPlies: 14 },
  { elo: 2300, depth: 12, movetimeMs: 900, multiPv: 2, temperature: 0.004, slip: 0, wild: 0, bookPlies: 16 },
  { elo: ENGINE_ELO_MAX, depth: 40, movetimeMs: 1500, multiPv: 1, temperature: 0.004, slip: 0, wild: 0, bookPlies: 0 },
];

export function clampEngineElo(elo: number): number {
  if (!Number.isFinite(elo)) return ENGINE_ELO_DEFAULT;
  const stepped = Math.round(elo / ENGINE_ELO_STEP) * ENGINE_ELO_STEP;
  return Math.max(ENGINE_ELO_MIN, Math.min(ENGINE_ELO_MAX, stepped));
}

/** At the top of the slider the engine plays at full strength. */
export const isFullStrength = (elo: number): boolean => elo >= ENGINE_ELO_MAX;

function between(elo: number): { a: Anchor; b: Anchor; f: number } {
  const i = Math.max(1, ANCHORS.findIndex((x) => x.elo >= elo));
  const a = ANCHORS[i - 1];
  const b = ANCHORS[i] ?? ANCHORS[ANCHORS.length - 1];
  return { a, b, f: b.elo === a.elo ? 0 : Math.max(0, Math.min(1, (elo - a.elo) / (b.elo - a.elo))) };
}

/** The search and the choice rule for a slider position. */
export function engineSettings(elo: number): { plan: SearchPlan; selection: Selection; bookPlies: number } {
  const e = clampEngineElo(elo);
  const { a, b, f } = between(e);
  const lin = (x: number, y: number) => x + (y - x) * f;
  // Temperatures span a factor of 45, so they blend on a log scale.
  const temperature = Math.exp(lin(Math.log(a.temperature), Math.log(b.temperature)));
  const movetime = Math.round(lin(a.movetimeMs, b.movetimeMs));
  return {
    plan: { depth: Math.round(lin(a.depth, b.depth)), ...(movetime > 0 ? { movetimeMs: movetime } : {}), multiPv: Math.round(lin(a.multiPv, b.multiPv)) },
    selection: { temperature, ...(lin(a.slip, b.slip) > 0.002 ? { slip: lin(a.slip, b.slip) } : {}), ...(lin(a.wild, b.wild) > 0.002 ? { wild: lin(a.wild, b.wild) } : {}) },
    bookPlies: Math.round(lin(a.bookPlies, b.bookPlies)),
  };
}

const toneOf = (elo: number): Tone => (elo < 1000 ? "beginner" : elo < 1700 ? "club" : "strong");

/** Level in words, for the title under the name. */
export function engineLevelName(elo: number): string {
  if (elo < 800) return t("Anfänger");
  if (elo < 1200) return t("Hobbyspieler");
  if (elo < 1600) return t("Fortgeschritten");
  if (elo < 2000) return t("Vereinsspieler");
  if (elo < 2400) return t("Experte");
  if (!isFullStrength(elo)) return t("Meister");
  return t("Volle Stärke");
}

export function engineSpec(eloIn: number): BotSpec {
  const elo = clampEngineElo(eloIn);
  const s = engineSettings(elo);
  const full = isFullStrength(elo);
  return {
    id: "engine",
    kind: "engine",
    name: t("Engine"),
    title: engineLevelName(elo),
    tagline: t("Du stellst die Spielstärke selbst ein."),
    elo: full ? null : elo,
    glyph: "k",
    hue: 200,
    plan: s.plan,
    selection: s.selection,
    bookPlies: s.bookPlies || undefined,
    pace: full ? { minMs: 900, maxMs: 2500 } : { minMs: 500, maxMs: elo >= 1700 ? 2400 : 1600 },
    voice: standardVoice(toneOf(elo), [t("Ich bin die Engine. Ich spiele so stark, wie du es eingestellt hast."), t("Engine-Modus: Deine Einstellung, deine Partie.")]),
  };
}
