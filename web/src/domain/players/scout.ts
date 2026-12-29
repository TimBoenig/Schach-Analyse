// Scouting report: how to beat a particular player. Built from that player's
// own profile (their games seen from their side) and, where it helps, the
// user's profile, so recommendations combine "where they score badly" with
// "what you play well".
//
// Lines are judged against the player's own level: a 70 % player who scores
// 50 % in a line is weak there, a 40 % player who scores 45 % is not. Skill
// tips weigh in the user's own skills, so "steer into the endgame" comes first
// when the user is clearly better there.
//
// Opening advice needs no engine analysis (results and first moves only);
// tactical and strategic advice comes from the analyzed games' skills and
// error map and is skipped while too little is analyzed.

import { trSpeed } from "../i18n";
import type { PlayerProfile, SkillScore } from "../profile/models";
import { openingLabel, type FirstMoveStat, type MoveChoice, type OpeningStat } from "../profile/openings";
import {
  MIN_ANALYZED,
  MIN_BUCKET_MOVES,
  MIN_GROUP_GAMES,
  MIN_LINE_GAMES as EVIDENCE_LINE_GAMES,
  ratesDiffer,
  restOf,
  scoreDeviation,
  scoresDiffer,
  scoreZ,
  shareAtLeast,
  Z95,
  Z_MULTI,
} from "../profile/evidence";
import { fmt, fmtDe } from "../profile/num";
import { edgeOf, MIN_COMPARE_ANALYZED, probBetter, skillEstimate, skillPrior } from "./compare";
import type { HeadToHead } from "./h2h";
import { t } from "../../i18n";

export type TipKind = "Eröffnung" | "Taktik" | "Strategie" | "Zeit" | "Psychologie";

export interface ScoutTip {
  key: string;
  kind: TipKind;
  title: string;
  text: string;
  /** How strongly the data backs the tip (for sorting). */
  weight: number;
}

export interface OpeningPick {
  key: string;
  /** e.g. "1. e4" or "Französische Verteidigung". */
  title: string;
  text: string;
  /** Games of the scouted player in this line. */
  games: number;
  their_score_pct: number | null;
  /** The user's own record in it (null when the user never played it). */
  my_games: number;
  my_score_pct: number | null;
  /** The player's score outside this line: the yardstick it is judged against. */
  usual_pct: number;
  value: number;
}

export interface SkillCompare {
  key: string;
  name: string;
  them: number;
  me: number | null;
  reliable: boolean;
}

export interface ScoutReport {
  name: string;
  games: number;
  analyzed: number;
  /** Strongest advice first. */
  plan: ScoutTip[];
  /** What to avoid: the player's clear strengths. */
  cautions: ScoutTip[];
  /** Openings to aim for with White (the scouted player has Black). */
  as_white: OpeningPick[];
  /** Answers to choose with Black (the scouted player has White). */
  as_black: OpeningPick[];
  /** What the player opens with as White. */
  their_first_moves: MoveChoice[];
  /** How the player answers first moves as Black. */
  their_replies: FirstMoveStat[];
  /** How the player's losses ended. */
  losses: { key: string; label: string; count: number; pct: number }[];
  skills: SkillCompare[];
  h2h: HeadToHead;
}

// Lines with fewer games say nothing about a player (see evidence.ts).
export const MIN_LINE_GAMES = EVIDENCE_LINE_GAMES;
// Pseudo-games at the player's usual score mixed into each line's score so a 3:0 does not read as 100 %.
const PRIOR_GAMES = 4;
const MAX_PICKS = 4;
const MAX_TIPS = 6;

const shrunk = (pct: number | null, n: number, base: number) => (pct === null ? base : (pct * n + base * PRIOR_GAMES) / (n + PRIOR_GAMES));
const p0 = (v: number) => `${fmtDe(v, 0)} %`;
const games = (n: number) => `${n} ${n === 1 ? t("Partie") : t("Partien")}`;

const LOSS_LABELS: Record<string, string> = {
  Checkmate: t("Matt"),
  Resignation: t("Aufgabe"),
  Time: t("Zeit"),
  Abandon: t("Abbruch"),
};

// Dative forms for "mit dem Springer" etc.; labels come from the error map.
const WITH_PIECE: Record<string, string> = {
  Bauer: t("dem Bauern"),
  Springer: t("dem Springer"),
  Läufer: t("dem Läufer"),
  Turm: t("dem Turm"),
  Dame: t("der Dame"),
  König: t("dem König"),
};

const PIECE_DE: Record<string, string> = {
  pawn: t("Bauern"),
  knight: t("Springer"),
  bishop: t("Läufer"),
  rook: t("Türme"),
  queen: t("Damen"),
};

/** How far a skill sits below/above the yardstick (typical for the rating, else 50). */
function gap(s: SkillScore): number {
  return s.score - (s.typical ?? 50);
}

type TipText = (name: string, s: SkillScore, p: PlayerProfile) => { title: string; text: string; kind: TipKind };

const EXPLOIT: Record<string, TipText> = {
  opening: (n, s) => ({
    kind: "Eröffnung", // i18n: id
    title: t("Früh Fragen stellen"),
    text: t("{n} verliert schon in der Eröffnung an Boden ({detail}). Spiel aktive, prinzipielle Eröffnungen und stell früh konkrete Drohungen, statt ruhig aufzubauen.", { n, detail: s.detail }),
  }),
  middlegame: (n, s) => ({
    kind: "Strategie",
    title: t("Komplexes Mittelspiel suchen"),
    text: t("Im Mittelspiel unterlaufen {n} die meisten Fehler ({detail}). Halte Figuren auf dem Brett und vermeide frühe Abtausche.", { n, detail: s.detail }),
  }),
  endgame: (n, s) => ({
    kind: "Strategie",
    title: t("Ins Endspiel abwickeln"),
    text: t("Im Endspiel spielt {n} schwach ({detail}). Bei ausgeglichener Stellung abtauschen, vor allem die Damen, und das Endspiel lange weiterspielen.", { n, detail: s.detail }),
  }),
  tactics: (n, s) => ({
    kind: "Taktik",
    title: t("Komplikationen riskieren"),
    text: t("{n} bestraft gegnerische Fehler selten ({detail}). Scharfe Stellungen und Angriffe lohnen sich, auch wenn sie nicht ganz korrekt sind.", { n, detail: s.detail }),
  }),
  safety: (n, s, p) => {
    const by = (p.statistics.hanging_stats?.by_piece ?? {}) as Record<string, number>;
    const top = Object.entries(by).sort((a, b) => b[1] - a[1])[0];
    const piece = top && top[1] > 0 ? t(" Am häufigsten hängen {0}.", { 0: PIECE_DE[top[0]] ?? top[0] }) : "";
    return {
      kind: "Taktik",
      title: t("Doppelangriffe und Drohungen"),
      text: t("{n} lässt oft Figuren ungedeckt ({detail}).{piece} Prüfe nach jedem Zug, was ungedeckt steht, und suche Gabeln, Spieße und Abzugsangriffe.", { n, detail: s.detail, piece }),
    };
  },
  conversion: (n, s) => ({
    kind: "Psychologie",
    title: t("Nie früh aufgeben"),
    text: t("Gewonnene Stellungen bringt {n} oft nicht nach Hause ({detail}). Bleib in schlechteren Stellungen zäh und stell weiter Probleme, die Partie kippt häufig noch.", { n, detail: s.detail }),
  }),
  defense: (n, s) => ({
    kind: "Strategie",
    title: t("Im Vorteil weiter drücken"),
    text: t("In schlechteren Stellungen bricht {n} schnell ein ({detail}). Sobald du besser stehst: weiter angreifen und Druck halten, statt nur abzusichern.", { n, detail: s.detail }),
  }),
  time: (n, s) => ({
    kind: "Zeit",
    title: t("Über die Uhr gewinnen"),
    text: t("{n} hat Probleme mit der Bedenkzeit ({detail}). Spiel zügig, hol dir einen Zeitvorsprung und stell in der Zeitnot einfache, aber unangenehme Fragen.", { n, detail: s.detail }),
  }),
};

const CAUTION: Record<string, (name: string, s: SkillScore) => string> = {
  opening: (n) => t("{n} kennt sich in der Eröffnung gut aus. Weiche mit einer Nebenvariante früh von der Theorie ab.", { n }),
  middlegame: (n) => t("{n} spielt das Mittelspiel stark. Vereinfache, wenn du gleich stehst, statt das Mittelspiel lange zu halten.", { n }),
  endgame: (n) => t("{n} ist im Endspiel stark. Such die Entscheidung im Mittelspiel und tausch nicht ohne Not ab.", { n }),
  tactics: (n) => t("{n} ist taktisch stark und bestraft Fehler. Halte deine Figuren gedeckt und meide unnötig offene Stellungen.", { n }),
  safety: (n) => t("{n} stellt kaum etwas ein. Billige Fallen bringen hier wenig, setz auf langfristigen Druck.", { n }),
  conversion: (n) => t("{n} verwertet Vorteile sicher. Gerate früh nicht in Nachteil, Aufholjagden sind schwer.", { n }),
  defense: (n) => t("{n} verteidigt sich zäh. Verwerte einen Vorteil geduldig und sauber statt hektisch.", { n }),
  time: (n) => t("{n} teilt die Bedenkzeit gut ein. Hoffe nicht auf Zeitnot, sondern spiel auf die Stellung.", { n }),
};

// What to steer towards when the user is clearly better in a skill, even if
// the player is not weak there by the standard of the rating.
const STEER: Record<string, (name: string) => { title: string; text: string; kind: TipKind }> = {
  opening: (n) => ({ kind: "Eröffnung", title: t("Eröffnung zuspitzen"), text: t("Hol dir den Vorteil früh: Spiel deine Hauptvarianten und zwing {n} in Theorie, die du besser kennst.", { n }) }), // i18n: id
  middlegame: (n) => ({ kind: "Strategie", title: t("Mittelspiel ausspielen"), text: t("Halte die Figuren auf dem Brett und tausch nicht vorschnell ab, im Mittelspiel liegt dein Plus gegen {n}.", { n }) }),
  endgame: (n) => ({ kind: "Strategie", title: t("Ins Endspiel abwickeln"), text: t("Bei ausgeglichener Stellung abtauschen, vor allem die Damen: Im Endspiel bist du {n} überlegen.", { n }) }),
  tactics: (n) => ({ kind: "Taktik", title: t("Scharf spielen"), text: t("Such offene, taktische Stellungen: Du siehst Taktik klar besser als {n}.", { n }) }),
  safety: (n) => ({ kind: "Taktik", title: t("Stellung spannend halten"), text: t("Du stellst seltener etwas ein als {n}. Halte die Stellung lange voller Spannung, dann passiert {n2} eher der Fehler.", { n, n2: n }) }),
  conversion: (n) => ({ kind: "Psychologie", title: t("Kleine Vorteile reichen"), text: t("Du verwertest Vorteile sicherer als {n}. Nimm auch einen kleinen Vorteil mit und spiel ihn ruhig aus.", { n }) }),
  defense: (n) => ({ kind: "Psychologie", title: t("Schlechte Stellungen halten"), text: t("Du verteidigst zäher als {n}. Gib schlechtere Stellungen nicht auf, {n2} lässt oft noch etwas zu.", { n, n2: n }) }),
  time: (n) => ({ kind: "Zeit", title: t("Tempo machen"), text: t("Du teilst die Zeit besser ein als {n}. Spiel zügig und lass {n2} die Uhr spüren.", { n, n2: n }) }),
};

const n0 = (v: number) => fmt(v, 0);

function skillTips(name: string, p: PlayerProfile, me: PlayerProfile | null): { plan: ScoutTip[]; cautions: ScoutTip[] } {
  const plan: ScoutTip[] = [];
  const cautions: ScoutTip[] = [];
  const compareMe = me !== null && me.analyzed_games >= MIN_COMPARE_ANALYZED && p.analyzed_games >= MIN_COMPARE_ANALYZED;
  for (const s of p.skills) {
    if (s.grade === "Keine Uhrdaten") continue;
    const mine = compareMe ? me.skills.find((x) => x.key === s.key) : undefined;
    const prior = skillPrior([mine, s]);
    const a = skillEstimate(mine, prior);
    const b = skillEstimate(s, prior);
    // Chance that the user is truly better here (null when either side lacks data).
    const pMe = a && b && mine?.reliable ? probBetter(a, b) : null;
    const { edge, sure } = edgeOf(pMe);
    // The same values as the comparison table on the friend page (rating-free shared prior).
    const vs = mine && a && b ? t(" (du {n0}, {name} {n02})", { n0: n0(a.value), name, n02: n0(b.value) }) : "";
    const g = gap(s);
    // A gap inside the skill's own uncertainty is no reason to change the plan.
    const clearGap = s.reliable && Math.abs(g) >= (s.margin ?? 0) / 2;
    if (clearGap && (g <= -8 || s.score < 35) && EXPLOIT[s.key]) {
      const tip = EXPLOIT[s.key](name, s, p);
      const bonus = edge === "me" ? 10 : edge === "them" ? -5 : 0;
      const extra = edge === "me" ? t(" Hier bist du selbst klar stärker{vs}.", { vs }) : "";
      plan.push({ key: `skill_${s.key}`, ...tip, text: tip.text + extra, weight: Math.max(-g, 35 - s.score, 8) + bonus });
    } else if (edge === "me" && sure && mine && STEER[s.key] && mine.score - s.score >= 10) {
      const tip = STEER[s.key](name);
      plan.push({ key: `edge_${s.key}`, ...tip, text: `${tip.text} ${s.name}${vs}.`, weight: 6 + (mine.score - s.score) / 2 });
    } else if (clearGap && (g >= 8 || s.score >= 70) && CAUTION[s.key]) {
      const extra = edge === "them" ? t(" {name} ist hier klar stärker als du{vs}.", { name, vs }) : "";
      cautions.push({ key: `strong_${s.key}`, kind: "Strategie", title: s.name, text: CAUTION[s.key](name, s) + extra, weight: Math.max(g, s.score - 70, 8) + (edge === "them" ? 10 : 0) });
    } else if (edge === "them" && sure && mine && CAUTION[s.key] && s.score - mine.score >= 10) {
      cautions.push({
        key: `strong_${s.key}`,
        kind: "Strategie",
        title: s.name,
        text: t("{0} {name} ist hier klar stärker als du{vs}.", { 0: CAUTION[s.key](name, s), name, vs }),
        weight: 6 + (s.score - mine.score) / 2,
      });
    }
  }
  return { plan, cautions };
}

/** Tips that need no engine: losses on time, colour and time-control gaps, tilt, error timing. */
function resultTips(name: string, p: PlayerProfile): ScoutTip[] {
  const tips: ScoutTip[] = [];
  const st = p.statistics;
  const losses = Number(st.losses ?? 0);
  const onTime = Number(st.loss_term_counts?.Time ?? 0);
  if (losses >= MIN_GROUP_GAMES && onTime / losses >= 0.25 && shareAtLeast(onTime, losses, 0.15) && !p.skills.some((s) => s.key === "time" && s.reliable && gap(s) <= -8)) {
    tips.push({
      key: "loses_on_time",
      kind: "Zeit",
      title: t("Über die Uhr gewinnen"),
      text: t("{name} verliert {p0} der Niederlagen auf Zeit ({onTime} von {losses}). Spiel zügig und halte die Stellung kompliziert, wenn die Uhr knapp wird.", { name, p0: p0((onTime / losses) * 100), onTime, losses }),
      weight: (onTime / losses) * 40,
    });
  }

  type Row = { label: string; games: number; score_pct: number };
  const colors = (p.breakdowns.color ?? []) as Row[];
  if (colors.length === 2) {
    const [w, b] = colors;
    const d = w.score_pct - b.score_pct;
    if (Math.abs(d) >= 12 && scoresDiffer(w, b)) {
      const [weak, strong] = d > 0 ? [b, w] : [w, b];
      tips.push({
        key: "color_gap",
        kind: "Strategie",
        title: t("Mit {label} verwundbar", { label: weak.label }),
        text: t("Mit {label} holt {name} nur {p0}, mit {label2} {p02}. Hat {name2} {label3}, spiel auf Gewinn, hat {name3} {label4}, reicht oft ein solides Remis.", { label: weak.label, name, p0: p0(weak.score_pct), label2: strong.label, p02: p0(strong.score_pct), name2: name, label3: weak.label, name3: name, label4: strong.label }),
        weight: Math.abs(d) / 2,
      });
    }
  }

  const speeds = ((p.breakdowns.speed ?? []) as Row[]).filter((r) => r.games >= MIN_GROUP_GAMES);
  if (speeds.length >= 2) {
    const sorted = [...speeds].sort((a, b) => a.score_pct - b.score_pct);
    const lo = sorted[0];
    const hi = sorted[sorted.length - 1];
    if (hi.score_pct - lo.score_pct >= 12 && scoresDiffer(hi, lo, speeds.length > 2 ? Z_MULTI : Z95)) {
      tips.push({
        key: "speed_gap",
        kind: "Zeit",
        title: t("{label} ist die Schwachstelle", { label: lo.label }),
        text: t("In {label} holt {name} nur {p0}, in {label2} {p02}. Fordere {name2} am besten in {label3} heraus.", { label: lo.label, name, p0: p0(lo.score_pct), label2: hi.label, p02: p0(hi.score_pct), name2: name, label3: lo.label }),
        weight: (hi.score_pct - lo.score_pct) / 2,
      });
    }
  }

  const d = p.deep;
  if (d) {
    const overall = d.precision.overall.score_pct;
    const afterLoss = d.after_result.find((b) => b.key === "loss");
    const others = afterLoss ? restOf(d.precision.overall, afterLoss) : null;
    if (
      afterLoss &&
      others &&
      afterLoss.score_pct !== null &&
      overall !== null &&
      overall - afterLoss.score_pct >= 12 &&
      afterLoss.games >= MIN_GROUP_GAMES &&
      others.games >= MIN_GROUP_GAMES &&
      scoreZ(afterLoss, others) <= -Z95
    ) {
      tips.push({
        key: "tilt",
        kind: "Psychologie",
        title: t("Revanche sofort spielen"),
        text: t("Nach einer Niederlage holt {name} nur {p0} statt {p02}. Eine direkte Revanche nach einem Sieg lohnt sich.", { name, p0: p0(afterLoss.score_pct), p02: p0(overall) }),
        weight: (overall - afterLoss.score_pct) / 2,
      });
    }
    const buckets = d.by_move_number.filter((b) => b.moves >= MIN_BUCKET_MOVES && b.per100 !== null);
    const totalMoves = buckets.reduce((s, b) => s + b.moves, 0);
    const totalErrors = buckets.reduce((s, b) => s + b.errors, 0);
    const avgRate = totalMoves ? (totalErrors / totalMoves) * 100 : 0;
    const peak = [...buckets].sort((a, b) => (b.per100 as number) - (a.per100 as number))[0];
    if (
      peak &&
      avgRate > 0 &&
      (peak.per100 as number) >= avgRate * 1.4 &&
      ratesDiffer(peak.errors, peak.moves, totalErrors - peak.errors, totalMoves - peak.moves, Z_MULTI)
    ) {
      tips.push({
        key: "error_window",
        kind: "Strategie",
        title: t("Kritische Phase: Zug {label}", { label: peak.label }),
        text: t("Zwischen Zug {label} macht {name} die meisten schweren Fehler ({fmtDe} pro 100 Züge, sonst {fmtDe2}). Halte die Stellung bis dahin spannend und rechne in dieser Phase besonders genau.", { label: peak.label, name, fmtDe: fmtDe(peak.per100 as number, 1), fmtDe2: fmtDe(avgRate, 1) }),
        weight: ((peak.per100 as number) / avgRate - 1) * 15,
      });
    }
    const pieces = d.by_piece.filter((b) => b.moves >= MIN_BUCKET_MOVES && b.per100 !== null);
    const worstPiece = [...pieces].sort((a, b) => (b.per100 as number) - (a.per100 as number))[0];
    const pieceAvg = pieces.length ? pieces.reduce((s, b) => s + (b.per100 as number), 0) / pieces.length : 0;
    const restErrors = pieces.reduce((s, b) => s + b.errors, 0) - (worstPiece?.errors ?? 0);
    const restMoves = pieces.reduce((s, b) => s + b.moves, 0) - (worstPiece?.moves ?? 0);
    if (
      worstPiece &&
      pieceAvg > 0 &&
      (worstPiece.per100 as number) >= pieceAvg * 1.5 &&
      ratesDiffer(worstPiece.errors, worstPiece.moves, restErrors, restMoves, Z_MULTI)
    ) {
      const withPiece = WITH_PIECE[worstPiece.label] ?? worstPiece.label;
      tips.push({
        key: "error_piece",
        kind: "Taktik",
        title: t("Schwachpunkt: Züge mit {withPiece}", { withPiece }),
        text: t("Mit {withPiece} unterlaufen {name} deutlich mehr Fehler ({fmtDe} pro 100 Züge) als mit anderen Figuren. Stellungen, in denen diese Figur viel ziehen muss, sind unangenehm für {name2}.", { withPiece, name, fmtDe: fmtDe(worstPiece.per100 as number, 1), name2: name }),
        weight: ((worstPiece.per100 as number) / pieceAvg - 1) * 10,
      });
    }
  }
  return tips;
}

function myLine(me: PlayerProfile | null, color: "white" | "black", name: string): OpeningStat | undefined {
  return me?.openings?.[color].find((l) => l.name === name);
}

function mine(stat: { games: number; score_pct: number | null } | undefined): string {
  return stat && stat.games >= MIN_LINE_GAMES && stat.score_pct !== null ? t(" Du selbst holst damit {p0} ({games}).", { p0: p0(stat.score_pct), games: games(stat.games) }) : "";
}

/**
 * The player's usual score outside a line: the yardstick for that line. Falls
 * back to the overall score (and 50 %) when too few other games are left.
 */
function usual(them: PlayerProfile, games: number, pct: number | null): number {
  const total = { games: them.total_games, score_pct: (them.overview.score_pct as number | null) ?? null };
  const rest = pct === null ? total : restOf(total, { games, score_pct: pct });
  if (rest.games >= MIN_GROUP_GAMES && rest.score_pct !== null) return rest.score_pct;
  return total.score_pct ?? 50;
}

/** " Sonst holt Max 62 %." when the line is clearly below the player's usual level. */
function vsUsual(name: string, them: PlayerProfile, n: number, pct: number | null): string {
  const u = usual(them, n, pct);
  return pct !== null && u - pct >= 5 ? t(" Sonst holt {name} {p0}.", { name, p0: p0(u) }) : "";
}

/** How much worse the player does in a line than usual, plus a bonus when the user scores well in it. */
function value(them: PlayerProfile, theirPct: number | null, n: number, my?: { games: number; score_pct: number | null }): number {
  const base = usual(them, n, theirPct);
  const own = my && my.games >= MIN_LINE_GAMES ? 0.4 * (shrunk(my.score_pct, my.games, 50) - 50) : 0;
  return base - shrunk(theirPct, n, base) + own;
}

const reply = (moveNo: string, san: string) => `${moveNo} ${san}`;

/** With White against the player: first moves and openings where the player scores badly with Black. */
function whitePicks(name: string, them: PlayerProfile, me: PlayerProfile | null): OpeningPick[] {
  const o = them.openings;
  if (!o) return [];
  const picks: OpeningPick[] = [];
  for (const v of o.black_vs) {
    if (v.games < MIN_LINE_GAMES || v.score_pct === null) continue;
    const my = me?.openings?.white_first.find((m) => m.san === v.san);
    const top = v.replies[0];
    picks.push({
      key: `w1_${v.san}`,
      title: `1. ${v.san}`,
      text:
        t("Gegen 1. {san} holt {name} mit Schwarz {p0} ({games})", { san: v.san, name, p0: p0(v.score_pct), games: games(v.games) }) +
        (top ? t(" und antwortet meist {reply}.", { reply: reply("1…", top.san) }) : ".") +
        vsUsual(name, them, v.games, v.score_pct) +
        mine(my),
      games: v.games,
      their_score_pct: v.score_pct,
      my_games: my?.games ?? 0,
      my_score_pct: my?.score_pct ?? null,
      value: value(them, v.score_pct, v.games, my),
      usual_pct: usual(them, v.games, v.score_pct),
    });
  }
  for (const l of o.black) picks.push(linePick(name, them, l, myLine(me, "white", l.name), t("Schwarz")));
  return rank(picks);
}

/** With Black against the player: answers to the player's first moves where the player scores badly with White. */
function blackPicks(name: string, them: PlayerProfile, me: PlayerProfile | null): OpeningPick[] {
  const o = them.openings;
  if (!o) return [];
  const picks: OpeningPick[] = [];
  const total = o.white_first.reduce((s, m) => s + m.games, 0);
  for (const first of o.white_vs) {
    const mineVs = me?.openings?.black_vs.find((m) => m.san === first.san);
    for (const r of first.replies) {
      if (r.games < MIN_LINE_GAMES || r.score_pct === null) continue;
      const my = mineVs?.replies.find((x) => x.san === r.san);
      const only = r.score_pct <= 45 ? t("nur ") : "";
      picks.push({
        key: `b1_${first.san}_${r.san}`,
        title: `1. ${first.san} ${r.san}`,
        text: t("Auf 1. {san} mit {reply} antworten: dagegen holt {name} {only}{p0} ({games}).{vsUsual}{mine}", { san: first.san, reply: reply("1…", r.san), name, only, p0: p0(r.score_pct), games: games(r.games), vsUsual: vsUsual(name, them, r.games, r.score_pct), mine: mine(my) }),
        games: r.games,
        their_score_pct: r.score_pct,
        my_games: my?.games ?? 0,
        my_score_pct: my?.score_pct ?? null,
        // Answers to a move the player rarely plays are worth less.
        value: value(them, r.score_pct, r.games, my) * (total ? 0.5 + first.games / total / 2 : 1),
        usual_pct: usual(them, r.games, r.score_pct),
      });
    }
  }
  for (const l of o.white) picks.push(linePick(name, them, l, myLine(me, "black", l.name), t("Weiß")));
  return rank(picks);
}

function linePick(name: string, them: PlayerProfile, l: OpeningStat, my: OpeningStat | undefined, colorDe: string): OpeningPick {
  const extra: string[] = [];
  if (l.first_error_move !== null && l.analyzed >= Math.min(MIN_LINE_GAMES, MIN_ANALYZED)) extra.push(t("der erste schwere Fehler kommt im Schnitt in Zug {fmtDe}", { fmtDe: fmtDe(l.first_error_move, 0) }));
  if (l.wp_after_opening !== null && l.analyzed >= Math.min(MIN_LINE_GAMES, MIN_ANALYZED) && l.wp_after_opening <= 45) {
    extra.push(t("nach der Eröffnung steht {name} meist schlechter ({p0} Gewinnchance)", { name, p0: p0(l.wp_after_opening) }));
  }
  return {
    key: `line_${l.color}_${l.name}`,
    title: openingLabel(l.name),
    text:
      t("Mit {colorDe} in dieser Eröffnung holt {name} {p0} ({games})", { colorDe, name, p0: p0(l.score_pct ?? 0), games: games(l.games) }) +
      (extra.length ? `; ${extra.join(", ")}.` : ".") +
      vsUsual(name, them, l.games, l.score_pct) +
      mine(my),
    games: l.games,
    their_score_pct: l.score_pct,
    my_games: my?.games ?? 0,
    my_score_pct: my?.score_pct ?? null,
    value: value(them, l.score_pct, l.games, my),
    usual_pct: usual(them, l.games, l.score_pct),
  };
}

/** Points in a hundred a line has to be worth before it is named. */
const MIN_PICK_VALUE = 5;

function rank(picks: OpeningPick[]): OpeningPick[] {
  // Only lines where the player scores clearly below the usual level even after
  // shrinking: a line they handle as well as any other is no line to steer into.
  return picks
    .filter((p) => p.games >= MIN_LINE_GAMES && p.value >= MIN_PICK_VALUE)
    .sort((a, b) => b.value - a.value || b.games - a.games)
    .slice(0, MAX_PICKS);
}

function openingTip(side: "white" | "black", picks: OpeningPick[]): ScoutTip | null {
  // Only a line where the player clearly underperforms the usual level (beyond
  // chance, and the best of several lines is picked, hence two-sided 95 %) is worth steering into.
  const best = picks.find((p) => scoreDeviation({ games: p.games, score_pct: p.their_score_pct }, p.usual_pct, Z95) < 0);
  if (!best) return null;
  return {
    key: `opening_${side}`,
    kind: "Eröffnung", // i18n: id
    title: side === "white" ? t("Mit Weiß: {title}", { title: best.title }) : t("Mit Schwarz: {title}", { title: best.title }),
    text: best.text,
    weight: best.value,
  };
}

export function buildScoutReport(name: string, them: PlayerProfile, me: PlayerProfile | null, h2h: HeadToHead): ScoutReport {
  const as_white = whitePicks(name, them, me);
  const as_black = blackPicks(name, them, me);
  const { plan, cautions } = skillTips(name, them, me);
  plan.push(...resultTips(name, them));
  for (const tk of [openingTip("white", as_white), openingTip("black", as_black)]) if (tk) plan.push(tk);
  plan.sort((a, b) => b.weight - a.weight);
  cautions.sort((a, b) => b.weight - a.weight);

  const lossCounts = (them.statistics.loss_term_counts ?? {}) as Record<string, number>;
  const lossTotal = Object.values(lossCounts).reduce((s, v) => s + v, 0);
  const losses = Object.entries(lossCounts)
    .filter(([, c]) => c > 0)
    .map(([key, count]) => ({ key, label: LOSS_LABELS[key] ?? key, count, pct: lossTotal ? (count / lossTotal) * 100 : 0 }))
    .sort((a, b) => b.count - a.count);

  const skills: SkillCompare[] = them.skills
    .filter((s) => s.sample > 0 && s.grade !== "Keine Uhrdaten")
    .map((s) => {
      const m = me?.skills.find((x) => x.key === s.key);
      return { key: s.key, name: s.name, them: s.score, me: m && m.sample > 0 && m.grade !== "Keine Uhrdaten" ? m.score : null, reliable: s.reliable };
    });

  return {
    name,
    games: them.total_games,
    analyzed: them.analyzed_games,
    plan: plan.slice(0, MAX_TIPS),
    cautions: cautions.slice(0, 3),
    as_white,
    as_black,
    their_first_moves: them.openings?.white_first ?? [],
    their_replies: them.openings?.black_vs ?? [],
    losses,
    skills,
    h2h,
  };
}

/** Short German summary of a player's main rating, e.g. "Blitz 1480". */
export function ratingLabel(p: PlayerProfile): string {
  return p.rating ? `${trSpeed(p.rating.speed)} ${p.rating.rating}` : "";
}
