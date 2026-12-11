// A chart in one plain sentence: what the picked bar means in everyday terms
// ("6,2 of 10 points", "every 16th move"), or, with nothing picked, the bar
// that stands out. The rules of evidence.ts decide whether a gap is called
// clear, so the sentence never claims more than the chart's numbers carry.

import { MIN_BUCKET_MOVES, MIN_GROUP_GAMES, ratesDiffer, restOf, type ScoreSample, scoreZ, Z95, Z_MULTI } from "./evidence";
import { t, dec } from "../../i18n";

export interface Readout {
  text: string;
  tone: "good" | "bad" | "";
}

export interface ScoredBar extends ScoreSample {
  label: string;
}

export interface RateBar {
  label: string;
  moves: number;
  errors: number;
  per100: number | null;
}

/** A score in percent as points out of ten games: 62 % reads "6,2". */
const of10 = (pct: number) => (pct / 10).toFixed(1).replace(".", dec());

/**
 * Score bars (share of points per group). `total` is all games the groups are
 * taken from; each bar is compared with the games outside it.
 */
export function scoreReadout(bars: ScoredBar[], total: ScoreSample, picked: number | null): Readout | null {
  const gap = (b: ScoredBar) => {
    const rest = restOf(total, b);
    const enough = b.games >= MIN_GROUP_GAMES && rest.games >= MIN_GROUP_GAMES && rest.score_pct !== null;
    return { rest, enough, z: enough ? scoreZ(b, rest) : 0 };
  };
  if (picked !== null) {
    const b = bars[picked];
    if (!b || !b.games || b.score_pct === null) return null;
    const { rest, enough, z } = gap(b);
    const p = { label: b.label, a: of10(b.score_pct), n: b.games, b: rest.score_pct !== null ? of10(rest.score_pct) : "" };
    if (!enough) return { tone: "", text: t("{label}: {a} von 10 Punkten, bisher nur {n}× gespielt. Für ein Urteil braucht es mindestens {min} Partien.", { label: p.label, a: p.a, n: p.n, min: MIN_GROUP_GAMES }) };
    if (z >= Z95) return { tone: "good", text: t("{label}: {a} von 10 Punkten aus {n} Partien. Klar mehr als in deinen übrigen Partien ({b} von 10).", p) };
    if (z <= -Z95) return { tone: "bad", text: t("{label}: {a} von 10 Punkten aus {n} Partien. Klar weniger als in deinen übrigen Partien ({b} von 10).", p) };
    return { tone: "", text: t("{label}: {a} von 10 Punkten aus {n} Partien. Der Abstand zu deinen übrigen Partien ({b} von 10) kann Zufall sein.", p) };
  }
  const played = bars.filter((b) => b.games > 0 && b.score_pct !== null);
  if (played.length < 2) return null;
  // Looking over all bars for the biggest gap finds one by chance, hence the stricter bar.
  let top: { b: ScoredBar; rest: ScoreSample; z: number } | null = null;
  for (const b of played) {
    const g = gap(b);
    if (Math.abs(g.z) >= Z_MULTI && (!top || Math.abs(g.z) > Math.abs(top.z))) top = { b, rest: g.rest, z: g.z };
  }
  if (!top) return { tone: "", text: t("Kein Balken hebt sich klar ab: Die Unterschiede können Zufall sein.") };
  const p = { label: top.b.label, a: of10(top.b.score_pct as number), b: of10(top.rest.score_pct as number) };
  return top.z > 0
    ? { tone: "good", text: t("Hier holst du am meisten: {label}, {a} von 10 Punkten statt sonst {b}.", p) }
    : { tone: "bad", text: t("Hier lässt du am meisten liegen: {label}, {a} von 10 Punkten statt sonst {b}.", p) };
}

/** Error-rate bars (serious errors per 100 moves): the rate as "every n-th move". */
export function rateReadout(bars: RateBar[], picked: number | null): Readout | null {
  const every = (per100: number) => Math.max(1, Math.round(100 / per100));
  const rate = (v: number) => v.toFixed(1).replace(".", dec());
  if (picked !== null) {
    const b = bars[picked];
    if (!b || !b.moves || b.per100 === null) return null;
    if (b.moves < MIN_BUCKET_MOVES) return { tone: "", text: t("{label}: {x} schwere Fehler je 100 Züge, aber erst {n} Züge. Ab {min} Zügen wird die Zahl verlässlich.", { label: b.label, x: rate(b.per100), n: b.moves, min: MIN_BUCKET_MOVES }) };
    if (!b.errors) return { tone: "good", text: t("{label}: kein schwerer Fehler in {n} Zügen.", { label: b.label, n: b.moves }) };
    return { tone: "", text: t("{label}: {x} schwere Fehler je 100 Züge. Das ist etwa jeder {k}. Zug.", { label: b.label, x: rate(b.per100), k: every(b.per100) }) };
  }
  const solid = bars.filter((b) => b.moves >= MIN_BUCKET_MOVES && b.per100 !== null);
  if (solid.length < 2) return null;
  const worst = solid.reduce((a, b) => ((b.per100 as number) > (a.per100 as number) ? b : a));
  const best = solid.reduce((a, b) => ((b.per100 as number) < (a.per100 as number) ? b : a));
  // Worst against best of several bars: the stricter bar, as above.
  if (!worst.errors || !ratesDiffer(worst.errors, worst.moves, best.errors, best.moves, solid.length > 2 ? Z_MULTI : Z95)) return { tone: "", text: t("Kein Balken hebt sich klar ab: Die Unterschiede können Zufall sein.") };
  return { tone: "bad", text: t("Hier passieren die meisten Fehler: {label}, etwa jeder {k}. Zug ist ein schwerer Fehler.", { label: worst.label, k: every(worst.per100 as number) }) };
}
