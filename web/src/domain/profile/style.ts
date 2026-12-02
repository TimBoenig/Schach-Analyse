// Playing style estimation from move-level style signals
// (port of src/backend/analysis/profile/style.py).

import type { GameFeatures, StyleCounts } from "./features";
import { meansDiffer, shareAtLeast, Z95 } from "./evidence";
import type { SkillScore, StyleAxis, StyleEvidence, StyleProfile } from "./models";
import { avg, fmtDe, pyRound } from "./num";
import { scale } from "./skills";
import { t } from "../../i18n";

// A style read from a handful of games is mostly the openings and opponents of
// those games, so no style is shown below this many analyzed games.
export const STYLE_MIN_GAMES = 10;
// Games at which an axis counts half measured, half neutral (50): one wild game
// among ten should not make a positional player "angriffslustig".
export const STYLE_PRIOR_GAMES = 8;
// 95 % uncertainty of an axis without evidence; shrinks with sqrt(k / (n + k)).
const STYLE_MARGIN = 30;

/** Pull an axis toward the neutral middle by the games behind it. */
function settle(raw: number, n: number): { value: number; margin: number } {
  const w = n / (n + STYLE_PRIOR_GAMES);
  return {
    value: pyRound(50 + (raw - 50) * w, 1),
    margin: Math.round(STYLE_MARGIN * Math.sqrt(STYLE_PRIOR_GAMES / (n + STYLE_PRIOR_GAMES))),
  };
}

const axis = (
  key: string,
  name: string,
  raw: number,
  n: number,
  low_label: string,
  high_label: string,
): StyleAxis => ({ key, name, ...settle(raw, n), low_label, high_label });

const themesOf = (f: GameFeatures): Record<string, number> =>
  ((f.rec.tactics_data ?? {}).tactical_themes ?? {}) as Record<string, number>;

export function buildStyle(feats: GameFeatures[], skills: SkillScore[]): StyleProfile | null {
  const games = feats.filter((f) => f.user_move_count >= 10);
  if (games.length < STYLE_MIN_GAMES) return null;
  const n = games.length;

  const moves = games.reduce((s, f) => s + f.user_move_count, 0);
  const checksPm = games.reduce((s, f) => s + f.checks, 0) / moves;
  const stormsPg = avg(games.map((f) => f.pawn_storm_moves));
  const sacsPg = avg(games.map((f) => Number(themesOf(f).sacrifice ?? 0)));
  const motifsPg = avg(
    games.map((f) => Object.values(themesOf(f)).reduce((s, v) => s + Number(v), 0)),
  );
  const tradesPg = avg(games.map((f) => f.equal_trades));
  const earlyQueenTrade = avg(
    games.map((f) => (f.queens_off_by_move !== null && f.queens_off_by_move <= 20 ? 1 : 0)),
  );
  const finished = games.filter((f) => f.score !== null);
  const drawRate = avg(finished.map((f) => (f.rec.is_draw ? 1 : 0)));
  const volatility = avg(games.map((f) => f.wp_volatility));
  const endgameRate = avg(games.map((f) => (f.reached_endgame ? 1 : 0)));
  const clockFracs = games
    .map((f) => f.end_clock_fraction)
    .filter((c): c is number => c !== null);

  const aggression = pyRound(
    0.5 * scale(checksPm, 0.03, 0.14) + 0.3 * scale(stormsPg, 0, 3) + 0.2 * scale(sacsPg, 0, 0.4),
    1,
  );
  const tactical = scale(motifsPg, 0.2, 2.0);
  const trading = pyRound(
    0.6 * scale(tradesPg, 2.0, 6.0) + 0.4 * scale(earlyQueenTrade, 0.1, 0.5),
    1,
  );
  const risk = pyRound(
    0.5 * scale(1 - drawRate, 0.8, 0.98) + 0.5 * scale(volatility, 0.03, 0.09),
    1,
  );
  const endgame = scale(endgameRate, 0.2, 0.7);

  const axes = [
    axis("aggression", t("Angriffslust"), aggression, n, t("abwartend"), t("angriffslustig")),
    axis("tactical", t("Taktik-Orientierung"), tactical, n, t("positionell"), t("taktisch")),
    axis("trading", t("Tauschfreude"), trading, n, t("hält Spannung"), t("tauscht gern")),
    axis("risk", t("Risikobereitschaft"), risk, finished.length, t("sicherheitsorientiert"), t("riskant")),
    axis("endgame", t("Endspielneigung"), endgame, n, t("Entscheidung früh"), t("spielt lange")),
  ];
  if (clockFracs.length >= STYLE_MIN_GAMES) {
    axes.push(
      axis("tempo", t("Zeitverbrauch"), scale(1 - avg(clockFracs), 0.2, 0.9), clockFracs.length, t("zügig"), t("gründlich")),
    );
  }

  // The label is read from the settled axes, so it only names a pronounced
  // style once enough games show it.
  const skillMap = new Map(skills.map((s) => [s.key, s]));
  const evidence = styleEvidence(games);
  const gambits = gambitShare(games);
  const read = readStyle(axes, evidence, gambits, skillMap);

  const facts = [
    t("{fmtDe} Schachgebote pro 40 Züge", { fmtDe: fmtDe(checksPm * 40, 1) }),
    t("{fmtDe} gleichwertige Abtausche pro Partie", { fmtDe: fmtDe(tradesPg, 1) }),
    t("Damentausch bis Zug 20 in {fmtDe} % der Partien", { fmtDe: fmtDe(earlyQueenTrade * 100, 0) }),
    t("Endspiel erreicht in {fmtDe} % der Partien", { fmtDe: fmtDe(endgameRate * 100, 0) }),
    t("Remisquote {fmtDe} %", { fmtDe: fmtDe(drawRate * 100, 0) }),
  ];
  const castled = games.filter((f) => f.castle_side);
  if (castled.length) {
    const short = castled.filter((f) => f.castle_side === "kingside").length / castled.length;
    facts.push(
      t("Rochade in {fmtDe} % der Partien ", { fmtDe: fmtDe((castled.length / games.length) * 100, 0) }) +
        t("({fmtDe} % kurz), im Schnitt im ", { fmtDe: fmtDe(short * 100, 0) }) +
        t("{fmtDe}. Zug", { fmtDe: fmtDe(avg(castled.map((f) => f.castle_move ?? 0)), 0) }),
    );
  }
  return { ...read, axes, facts, evidence, games: n };
}

// ---------- measured against the opponents of the same games ----------

/**
 * One style signal of the player beside the same signal of the opponents in the
 * very same games. Same games means same ratings, clocks and openings, so a
 * difference here is the player's own habit and not the level they play at.
 */
interface Signal {
  key: string;
  axis: string;
  label: string;
  /** Per-game value for one side. */
  of: (c: StyleCounts) => number;
}

const SIGNALS: Signal[] = [
  { key: "checks", axis: "aggression", label: t("Schachgebote pro 40 Züge"), of: (c) => (c.moves ? (c.checks / c.moves) * 40 : 0) },
  { key: "storms", axis: "aggression", label: t("Bauernzüge gegen den König pro Partie"), of: (c) => c.pawn_storm_moves },
  { key: "trades", axis: "trading", label: t("selbst eingeleitete Abtausche pro Partie"), of: (c) => c.trade_offers },
];

function ownCounts(f: GameFeatures): StyleCounts {
  return { moves: f.user_move_count, checks: f.checks, captures: f.captures, equal_trades: f.equal_trades, trade_offers: f.trade_offers, pawn_storm_moves: f.pawn_storm_moves };
}

/** The player's signals against the opponents', each with a Welch test (evidence.ts rules). */
export function styleEvidence(games: GameFeatures[]): StyleEvidence[] {
  const both = games.filter((f) => f.opp.moves >= 10);
  if (both.length < STYLE_MIN_GAMES) return [];
  return SIGNALS.map((sig) => {
    const mine = both.map((f) => sig.of(ownCounts(f)));
    const theirs = both.map((f) => sig.of(f.opp));
    const m = avg(mine);
    const o = avg(theirs);
    const side: -1 | 0 | 1 = meansDiffer(mine, theirs, Z95, STYLE_MIN_GAMES) ? (m > o ? 1 : -1) : 0;
    return { key: sig.key, axis: sig.axis, label: sig.label, mine: pyRound(m, 2), opp: pyRound(o, 2), side, games: both.length };
  });
}

/**
 * Which side offers the gambit an opening is named after. "Queen's Gambit" is
 * no real gambit (the pawn comes back) and a declined gambit was not played.
 */
export function gambitSide(opening: string): "white" | "black" | null {
  const n = opening.toLowerCase();
  if (!n.includes("gambit") || n.includes("declined")) return null;
  if (/queen'?s gambit/.test(n) && !/queen'?s gambit accepted/.test(n)) return null;
  if (/queen'?s gambit accepted/.test(n)) return null;
  if (/countergambit|benko|budapest|englund|latvian|elephant|from'?s|blackmar.*declined|icelandic|marshall attack|schliemann/.test(n)) return "black";
  return "white";
}

/** Share of games in which the player offered a gambit, with the counts behind it. */
function gambitShare(games: GameFeatures[]): { k: number; n: number } {
  const k = games.filter((f) => gambitSide(f.rec.opening || "") === f.rec.user_color).length;
  return { k, n: games.length };
}

// ---------- reading a type from the axes ----------

// An axis is a side of the style once it is this far from the middle and
// further than its own uncertainty; a type needs all of its sides.
const SIDE_MIN = 8;
// From this many margins away the reading is called clear instead of a tendency.
const CLEAR_SIGMAS = 1.6;
// Gambits in at least this share of games (and beyond chance) make a gambit player.
const GAMBIT_SHARE = 0.15;

interface Archetype {
  key: string;
  label: string;
  /** Required sides per axis: 1 = high, -1 = low. */
  sides: Record<string, 1 | -1>;
  description: string;
  /** Extra condition beyond the axes (skills, gambits). */
  extra?: (ctx: ReadCtx) => boolean;
  /** Counts like this many extra matched sides: proven gambits say more than one axis. */
  weight?: number;
}

interface ReadCtx {
  skills: Map<string, SkillScore>;
  gambits: { k: number; n: number };
}

const ARCHETYPES: Archetype[] = [
  {
    key: "gambit",
    label: t("Gambitspieler"),
    sides: { aggression: 1 },
    extra: (c) => c.gambits.n >= STYLE_MIN_GAMES && shareAtLeast(c.gambits.k, c.gambits.n, GAMBIT_SHARE),
    weight: 2,
    description: t("Du gibst früh Material für Entwicklung und Angriff. Das bringt Gegner aus dem Konzept; die Kehrseite sind Stellungen, in denen der Angriff verpufft und der Bauer fehlt."),
  },
  {
    key: "attacker",
    label: t("Angriffsspieler"),
    sides: { aggression: 1, tactical: 1 },
    description: t("Du suchst die Initiative: viele Schachgebote, Bauernstürme und taktische Motive. Deine Partien werden scharf entschieden. Achte darauf, dass dein eigener König und deine Figuren dabei sicher bleiben."),
  },
  {
    key: "hunter",
    label: t("Königsjäger"),
    sides: { aggression: 1, risk: 1 },
    description: t("Du gehst direkt auf den König und nimmst dafür Unruhe in Kauf. Wenn der Angriff sitzt, ist die Partie schnell vorbei; wenn nicht, schwankt sie stark."),
  },
  {
    key: "counter",
    label: t("Konterspieler"),
    sides: { aggression: -1, tactical: 1 },
    description: t("Du greifst selten selbst an, schlägst aber zu, sobald der Gegner eine Lücke lässt. Geduld ist deine Stärke; achte darauf, nicht zu passiv zu werden."),
  },
  {
    key: "tactician",
    label: t("Taktiker"),
    sides: { tactical: 1 },
    description: t("Du lebst von konkreten Varianten und taktischen Schlägen. Ruhige, strategische Stellungen ohne direkte Ziele sind eher Neuland – dort lohnt sich Planungstraining."),
  },
  {
    key: "technician",
    label: t("Endspieltechniker"),
    sides: { endgame: 1, trading: 1 },
    extra: (c) => {
      const eg = c.skills.get("endgame");
      return eg === undefined || !eg.reliable || eg.score >= 50;
    },
    description: t("Du vereinfachst gern und spielst Partien bis ins Endspiel. Wenn du besser stehst, ist Abtauschen für dich der sichere Weg zum Sieg."),
  },
  {
    key: "simplifier",
    label: t("Solider Positionsspieler"),
    sides: { trading: 1, risk: -1 },
    description: t("Du tauschst gern ab und vermeidest unnötige Risiken. Das macht dich schwer zu schlagen; gegen schwächere Gegner fehlt manchmal der Druck, um zu gewinnen."),
  },
  {
    key: "strategist",
    label: t("Stratege"),
    sides: { tactical: -1, trading: -1 },
    description: t("Du hältst die Spannung und baust deine Stellung in Ruhe aus, statt früh zu tauschen oder zu rechnen. Achte darauf, taktische Gelegenheiten nicht zu übersehen."),
  },
  {
    key: "positional",
    label: t("Positionsspieler"),
    sides: { tactical: -1, risk: -1 },
    description: t("Ruhige Züge, wenig Risiko, kaum Schwankungen: Du sammelst kleine Vorteile. Mehr Taktiktraining hilft dir, sie in Siege zu verwandeln."),
  },
  {
    key: "endgame",
    label: t("Ausdauerspieler"),
    sides: { endgame: 1 },
    description: t("Deine Partien gehen lang, du gibst Stellungen nicht vorschnell her. Gute Endspieltechnik zahlt sich bei dir besonders aus."),
  },
  {
    key: "fighter",
    label: t("Kämpfer"),
    sides: {},
    extra: (c) => {
      const d = c.skills.get("defense");
      return d !== undefined && d.reliable && d.score >= 60;
    },
    description: t("Auch in schlechteren Stellungen gibst du nicht auf und rettest überdurchschnittlich oft noch Punkte."),
  },
  {
    key: "gambler",
    label: t("Risikospieler"),
    sides: { risk: 1 },
    description: t("Deine Partien schwanken stark – du gehst Risiken ein und Remis sind selten. Mehr Stabilität in kritischen Momenten bringt dir schnell Punkte."),
  },
  {
    key: "decider",
    label: t("Frühentscheider"),
    sides: { endgame: -1 },
    description: t("Deine Partien fallen meist im Mittelspiel, selten erreichst du ein Endspiel. Wer so spielt, gewinnt schnell, verliert aber auch schnell: ein sicherer Endspielplan gibt dir Reserven."),
  },
];

const UNIVERSAL: Omit<Archetype, "sides"> = {
  key: "universal",
  label: t("Universalspieler"),
  description: t("Dein Stil ist ausgewogen: weder ausgesprochen aggressiv noch übervorsichtig. Die Profilwerte unten zeigen, wo du dich gezielt weiterentwickeln kannst."),
};

/** A short addition naming the strongest side the type does not already say. */
const QUALIFIERS: Record<string, [string, string]> = {
  aggression: [t("mit ruhigem Aufbau"), t("mit Zug zum Angriff")],
  tactical: [t("mit Gespür für Strategie"), t("mit Blick für Taktik")],
  trading: [t("der die Spannung hält"), t("der gern vereinfacht")],
  risk: [t("auf Sicherheit bedacht"), t("mit Lust auf Risiko")],
  endgame: [t("der früh entscheidet"), t("mit langem Atem")],
  tempo: [t("mit flotter Hand"), t("der sich Zeit nimmt")],
};

/** How many margins an axis stands away from the middle, signed. */
function sigmas(a: StyleAxis): number {
  return (a.value - 50) / Math.max(SIDE_MIN, a.margin ?? 0);
}

function readStyle(axes: StyleAxis[], evidence: StyleEvidence[], gambits: { k: number; n: number }, skills: Map<string, SkillScore>): Pick<StyleProfile, "label" | "description" | "subtitle" | "certainty" | "reasons" | "type_key"> {
  const byKey = new Map(axes.map((a) => [a.key, a]));
  // Opponent comparisons that point the same way back an axis up: an axis on
  // the edge counts once the same games show the habit beyond chance.
  const backed = (key: string, side: 1 | -1) => evidence.some((e) => e.axis === key && e.side === side);
  const sideOf = (key: string): number => {
    const a = byKey.get(key);
    if (!a) return 0;
    const s = sigmas(a);
    if (Math.abs(s) >= 1) return s;
    // Half-way there plus a clear difference to the opponents is enough.
    if (Math.abs(s) >= 0.6 && backed(key, s > 0 ? 1 : -1)) return s > 0 ? 1 : -1;
    return 0;
  };
  const ctx: ReadCtx = { skills, gambits };
  let best: { arch: Archetype; score: number; weakest: number } | null = null;
  for (const arch of ARCHETYPES) {
    const keys = Object.keys(arch.sides);
    const fits = keys.every((k) => sideOf(k) * arch.sides[k] >= 1) && (!arch.extra || arch.extra(ctx));
    if (!fits) continue;
    const parts = keys.map((k) => Math.abs(sideOf(k)));
    // More sides matched = more specific type; strength breaks ties.
    const score = (keys.length + (arch.weight ?? 0)) * 10 + parts.reduce((s, v) => s + v, 0);
    const weakest = parts.length ? Math.min(...parts) : CLEAR_SIGMAS;
    if (!best || score > best.score) best = { arch, score, weakest };
  }
  const arch = best?.arch ?? { ...UNIVERSAL, sides: {} };
  const used = new Set(Object.keys(arch.sides));
  const rest = axes
    .filter((a) => !used.has(a.key) && QUALIFIERS[a.key] && Math.abs(sideOf(a.key)) >= 1)
    .sort((a, b) => Math.abs(sigmas(b)) - Math.abs(sigmas(a)))[0];
  const subtitle = rest ? QUALIFIERS[rest.key][sigmas(rest) > 0 ? 1 : 0] : null;
  const certainty: StyleProfile["certainty"] = !best ? "balanced" : best.weakest >= CLEAR_SIGMAS ? "clear" : "tendency";
  return {
    label: arch.label,
    type_key: arch.key,
    description: arch.description,
    subtitle,
    certainty,
    reasons: styleReasons(arch, axes, evidence, gambits, sideOf),
  };
}

const de1 = (v: number) => fmtDe(v, 1);

/** Up to four sentences with the numbers behind the type, the type's own sides first. */
function styleReasons(arch: Archetype, axes: StyleAxis[], evidence: StyleEvidence[], gambits: { k: number; n: number }, sideOf: (key: string) => number): string[] {
  const out: string[] = [];
  if (arch.key === "gambit") out.push(t("In {k} von {n} Partien hast du ein Gambit gespielt.", { k: gambits.k, n: gambits.n }));
  const wanted = new Set(Object.keys(arch.sides));
  const clear = evidence.filter((e) => e.side !== 0);
  const ordered = [...clear.filter((e) => wanted.has(e.axis)), ...clear.filter((e) => !wanted.has(e.axis))];
  for (const e of ordered) {
    out.push(t("{label}: du {mine}, deine Gegner in denselben Partien {opp}.", { label: e.label, mine: de1(e.mine), opp: de1(e.opp) }));
  }
  // Axes without an opponent yardstick, named by their reading.
  for (const a of axes) {
    if (out.length >= 4) break;
    if (!["risk", "endgame", "tempo"].includes(a.key)) continue;
    const s = sideOf(a.key);
    if (Math.abs(s) < 1) continue;
    out.push(t("{name}: {label} ({value} von 100, ±{margin}).", { name: a.name, label: s > 0 ? a.high_label : a.low_label, value: Math.round(a.value), margin: a.margin ?? 0 }));
  }
  if (!out.length) out.push(t("Keine deiner Gewohnheiten weicht klar von denen deiner Gegner ab: genau das macht einen ausgewogenen Stil aus."));
  return out.slice(0, 4);
}
