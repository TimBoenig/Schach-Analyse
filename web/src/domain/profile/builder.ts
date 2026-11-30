// Player profile assembly (port of src/backend/analysis/profile/builder.py):
// combines aggregated statistics, per-game features, skill scores, style,
// patterns and a training plan into one PlayerProfile.

import { trColor, trSpeed } from "../i18n";
import { StatsAccumulator } from "../metrics/accumulators";
import { filterGames } from "../metrics/filters";
import { GameRecord, type RawGame } from "../metrics/models";
import { buildExercisePool } from "../training/exercises";
import { extractFeatures, type GameFeatures, moveLabel, sanForUci } from "./features";
import type { GameDigest, Insight, OpeningLine, PlayerProfile, SkillScore } from "./models";
import { avg, fmtDe, pyRound, stdev } from "./num";
import { countsForRating, expectedScore, mainRatingSources, type OpponentReference, ratingContext, ratingSource, sourceName, withTypical } from "./benchmarks";
import { toLichessBlitz } from "./fide";
import { type GamePair, strengthMap } from "./strength";
import { MIN_ANALYZED, MIN_GROUP_GAMES, MIN_LINE_GAMES, meansDiffer, scoreDeviation, scoresDiffer, Z_MULTI } from "./evidence";
import { buildDeepInsights } from "./insights";
import { gameFacts } from "./lab";
import { buildErrorPatterns } from "./errorPatterns";
import { buildMoveTally, monthKey } from "./moves";
import { buildOpeningInsights, openingMain } from "./openings";
import { detectPatterns } from "./patterns";
import { computeSkills, settleSkills } from "./skills";
import { buildStyle } from "./style";
import { buildTrainingPlan } from "./training";
import type { GameErrorPoint } from "../training/transfer";
import { t } from "../../i18n";

type Dict = Record<string, any>;

// An opening needs this many games before it is called a success or a problem.
export const MIN_OPENING_GAMES = MIN_LINE_GAMES;
// Games the AI coach sees one by one (newest first); older games only count in the aggregates.
export const MAX_DIGEST_GAMES = 40;

const STRENGTH_TEXT: Record<string, string> = {
  opening: t("Du kommst gut aus der Eröffnung und legst damit die Basis für deine Partien."),
  middlegame: t("Im Mittelspiel triffst du überwiegend gute Entscheidungen."),
  endgame: t("Im Endspiel spielst du präzise – ein echter Vorteil in langen Partien."),
  tactics: t("Du erkennst taktische Chancen und bestrafst Fehler deiner Gegner konsequent."),
  safety: t("Du stellst selten Figuren ein und machst wenige grobe Patzer."),
  conversion: t("Gewonnene Stellungen bringst du zuverlässig nach Hause."),
  defense: t("Du kämpfst in schlechteren Stellungen und rettest oft noch Punkte."),
  time: t("Du teilst deine Bedenkzeit gut ein."),
  consistency: t("Deine Leistung ist von Partie zu Partie sehr stabil."),
};

const WEAKNESS_TEXT: Record<string, string> = {
  opening: t("Schon in der Eröffnung verlierst du häufig an Boden."),
  middlegame: t("Im Mittelspiel unterlaufen dir die meisten Ungenauigkeiten."),
  endgame: t("Im Endspiel gibst du oft Vorteile ab oder verlierst ausgeglichene Stellungen."),
  tactics: t("Du übersiehst häufig taktische Chancen – Gegnerfehler bleiben oft unbestraft."),
  safety: t("Eingestellte Figuren und grobe Patzer kosten dich viele Punkte."),
  conversion: t("Gewonnene Stellungen gibst du zu oft noch aus der Hand."),
  defense: t("In schlechteren Stellungen bricht deine Verteidigung schnell zusammen."),
  time: t("Die Zeiteinteilung kostet dich Punkte (Zeitnot oder Zeitverluste)."),
  consistency: t("Deine Leistung schwankt stark zwischen guten und schwachen Partien."),
};

function scoreOf(feats: GameFeatures[]): number {
  return avg(feats.map((f) => f.score).filter((s): s is number => s !== null)) * 100;
}

function groupBy<K, V>(items: V[], key: (v: V) => K): Map<K, V[]> {
  const out = new Map<K, V[]>();
  for (const it of items) {
    const k = key(it);
    const list = out.get(k);
    if (list) list.push(it);
    else out.set(k, [it]);
  }
  return out;
}


/** Build the complete player profile for the tracked usernames. */
// Replaying a game for its features is the expensive part of a profile, and the
// same games come back for every filter, comparison period and page. Saved games
// carry `updated_at`, so a cached result stays valid until the game is saved again.
const FEATURE_CACHE_MAX = 10000;
const featureCache = new Map<string, { stamp: number; rec: GameRecord; features: GameFeatures }>();

function gameFeatures(game: RawGame, color: "white" | "black"): { rec: GameRecord; features: GameFeatures } {
  const stamp = Number((game as { updated_at?: unknown }).updated_at) || 0;
  const key = stamp && game.id ? `${game.id}\u0000${color}` : "";
  const hit = key ? featureCache.get(key) : undefined;
  if (hit && hit.stamp === stamp) return hit;
  const rec = GameRecord.fromDict(game, color);
  const entry = { stamp, rec, features: extractFeatures(game, color, rec) };
  if (key) {
    featureCache.delete(key);
    featureCache.set(key, entry);
    if (featureCache.size > FEATURE_CACHE_MAX) featureCache.delete(featureCache.keys().next().value!);
  }
  return entry;
}

export function buildPlayerProfile(
  games: RawGame[],
  usernames: Iterable<string>,
  formatFilter = "All Formats",
  dateFilter = "All Time",
  colorFilter = "All Colors",
): PlayerProfile {
  const names = [...new Set([...usernames].filter((u) => u))].sort();
  const matched = filterGames(games, names, colorFilter, formatFilter, "All Sources", dateFilter);
  const acc = new StatsAccumulator();
  const feats: GameFeatures[] = [];
  // The opponents of the analysed games, measured with the same engine and
  // formulas: the reference for "typical" values and the Elo estimates.
  const oppAcc = new StatsAccumulator();
  const pairs: GamePair[] = [];
  for (const [game, color] of matched) {
    try {
      const { rec, features } = gameFeatures(game, color);
      acc.add(rec);
      feats.push(features);
      if (features.analyzed) {
        const opp = gameFeatures(game, color === "white" ? "black" : "white");
        if (opp.features.analyzed) {
          oppAcc.add(opp.rec);
          pairs.push({ own: features, opp: opp.features });
        }
      }
    } catch {
      // One corrupt game must not break the whole profile.
    }
  }

  const stats = acc.finalize(colorFilter, formatFilter, "All Sources", dateFilter);
  const analyzed = feats.filter((f) => f.analyzed);
  const reference = opponentReference(oppAcc, pairs, colorFilter, formatFilter, dateFilter);
  const rating = ratingContext(feats, reference);
  const profile: PlayerProfile = {
    usernames: names,
    total_games: feats.length,
    analyzed_games: analyzed.length,
    is_empty: analyzed.length === 0,
    overview: overview(stats, feats, analyzed),
    skills: [],
    strengths: [],
    weaknesses: [],
    style: null,
    patterns: [],
    openings_best: [],
    openings_worst: [],
    trends: trends(feats),
    breakdowns: breakdowns(feats),
    training_plan: [],
    exercises: [],
    recent_games: recentGames(feats),
    error_series: errorSeries(analyzed),
    facts: gameFacts(feats),
    rating,
    strength: null,
    deep: null,
    openings: null,
    moves: null,
    error_patterns: null,
    statistics: stats,
  };
  profile.overview.phase_accuracy = stats.phase_stats?.accuracies ?? {};
  // Results per opening need no engine, so this page works right after an import.
  profile.openings = buildOpeningInsights(feats);
  // Repertoire drills and endgame basics need no engine either.
  profile.exercises = buildExercisePool(feats);
  if (!analyzed.length) return profile;

  profile.skills = settleSkills(withTypical(computeSkills(stats, feats), rating?.rating ?? null, reference));
  profile.strength = strengthMap(pairs, rating ? toLichessBlitz(rating.rating, rating.source, rating.speed) : null);
  [profile.strengths, profile.weaknesses] = strengthsWeaknesses(profile.skills, profile.rating?.rating ?? null);
  const [best, worst] = openings(feats);
  profile.openings_best = best;
  profile.openings_worst = worst;
  contextInsights(profile, feats);
  profile.style = buildStyle(analyzed, profile.skills);
  profile.patterns = detectPatterns(feats);
  profile.deep = buildDeepInsights(feats);
  profile.moves = buildMoveTally(feats);
  profile.error_patterns = buildErrorPatterns(feats, pairs.map((p) => p.opp));
  profile.training_plan = buildTrainingPlan(
    profile.skills,
    profile.patterns,
    stats,
    worst.length ? worst[0].name : "",
  );
  return profile;
}

function opponentReference(
  oppAcc: StatsAccumulator,
  pairs: GamePair[],
  colorFilter: string,
  formatFilter: string,
  dateFilter: string,
): OpponentReference | null {
  if (!pairs.length) return null;
  const opp = oppAcc.finalize(colorFilter, formatFilter, "All Sources", dateFilter);
  const skills = computeSkills(opp, pairs.map((p) => p.opp));
  return {
    accuracy: opp.avg_accuracy ?? 0,
    phase_accuracy: opp.phase_stats?.accuracies ?? {},
    skills: Object.fromEntries(skills.filter((s) => s.sample > 0).map((s) => [s.key, s.score])),
    games: pairs.length,
  };
}

function overview(stats: Dict, feats: GameFeatures[], analyzed: GameFeatures[]): Dict {
  const ratings = new Map<string, [number, number]>();
  const mainSource = mainRatingSources(feats);
  for (const f of feats) {
    if (countsForRating(f) && f.played_at && mainSource.get(f.rec.speed) === ratingSource(f)) {
      const prev = ratings.get(f.rec.speed);
      if (prev === undefined || f.played_at >= prev[0]) {
        ratings.set(f.rec.speed, [f.played_at, f.user_rating]);
      }
    }
  }
  const recent = [...analyzed].sort((a, b) => (a.played_at || 0) - (b.played_at || 0));
  const last = recent.slice(-20);
  const before = recent.slice(Math.max(0, recent.length - 40), Math.max(0, recent.length - 20));
  const formDelta =
    before.length >= 5
      ? avg(last.map((f) => f.rec.game_acc)) - avg(before.map((f) => f.rec.game_acc))
      : null;
  const quality = (stats.detailed_quality_counts ?? {}) as Dict;
  return {
    games: stats.total ?? 0,
    wins: stats.wins ?? 0,
    draws: stats.draws ?? 0,
    losses: stats.losses ?? 0,
    win_rate: stats.win_rate ?? 0,
    score_pct: scoreOf(feats),
    avg_accuracy: stats.avg_accuracy ?? 0,
    // Spread of single-game accuracy: how sure the average is when players are compared.
    accuracy_sd: analyzed.length >= 2 ? stdev(analyzed.map((f) => f.rec.game_acc)) : null,
    analyzed: analyzed.length,
    clean_games_pct: stats.clean_games_pct ?? 0,
    ratings: Object.fromEntries(
      [...ratings.entries()]
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, v]) => [trSpeed(k), v[1]]),
    ),
    best_win: stats.best_win ?? "",
    brilliant_moves: quality.Brilliant ?? 0,
    great_moves: quality.Great ?? 0,
    form_delta: formDelta,
    quality_counts: quality,
  };
}

function strengthsWeaknesses(skills: SkillScore[], rating: number | null): [Insight[], Insight[]] {
  const reliable = skills.filter((s) => s.reliable);
  if (!reliable.length) return [[], []];
  const mean = avg(reliable.map((s) => s.score));
  const ranked = [...reliable].sort((a, b) => b.score - a.score);
  // With a rating, "strong" means clearly above what is typical at that rating;
  // without one, the player's own average is the yardstick.
  const ref = (s: SkillScore) => (s.typical !== null && s.typical !== undefined ? s.typical : mean);
  const delta = (s: SkillScore) => s.score - ref(s);
  const byDelta = [...reliable].sort((a, b) => delta(b) - delta(a));
  let strengths =
    rating !== null
      ? byDelta.filter((s) => delta(s) >= 8 || s.score >= 75).slice(0, 3)
      : ranked.filter((s) => s.score >= 65 || s.score >= mean + 8).slice(0, 3);
  let weaknesses =
    rating !== null
      ? [...byDelta].reverse().filter((s) => delta(s) <= -8 || s.score < 30).slice(0, 3)
      : [...ranked].reverse().filter((s) => s.score < 45 || s.score <= mean - 8).slice(0, 3);
  // Otherwise name the most pronounced one, relative to the player's own level,
  // but only when its gap is larger than the skill's own uncertainty.
  const clear = (s: SkillScore) => Math.abs(delta(s)) >= Math.max(4, (s.margin ?? 0) / 2);
  if (!strengths.length && byDelta.length >= 3 && delta(byDelta[0]) > 0 && clear(byDelta[0])) strengths = byDelta.slice(0, 1);
  const last = byDelta[byDelta.length - 1];
  if (!weaknesses.length && byDelta.length >= 3 && last && delta(last) < 0 && clear(last)) weaknesses = [last];
  weaknesses = weaknesses.filter((w) => !strengths.includes(w));
  const vs = (s: SkillScore) =>
    rating !== null && s.typical !== null && s.typical !== undefined
      ? t(" · {fmtDe} Punkte, {1}: {fmtDe2}", { fmtDe: fmtDe(s.score, 0), 1: s.typical_from === "opponents" ? t("deine Gegner") : t("typisch für {rating}", { rating }), fmtDe2: fmtDe(s.typical, 0) })
      : "";
  return [
    strengths.map((s) => ({
      key: s.key,
      title: s.name,
      text: `${STRENGTH_TEXT[s.key] ?? ""} (${s.detail}${vs(s)})`,
      category: t("Fähigkeit"),
      strength: delta(s),
    })),
    weaknesses.map((s) => ({
      key: s.key,
      title: s.name,
      text: `${WEAKNESS_TEXT[s.key] ?? ""} (${s.detail}${vs(s)})`,
      category: t("Fähigkeit"),
      strength: -delta(s),
    })),
  ];
}

function openingLines(feats: GameFeatures[]): OpeningLine[] {
  const groups = new Map<string, { name: string; color: string; fs: GameFeatures[] }>();
  for (const f of feats) {
    if (!f.rec.opening || f.score === null) continue;
    const main = openingMain(f.rec.opening);
    const k = `${main}\u0000${f.rec.user_color}`;
    const g = groups.get(k);
    if (g) g.fs.push(f);
    else groups.set(k, { name: main, color: f.rec.user_color, fs: [f] });
  }
  const lines: OpeningLine[] = [];
  for (const { name, color, fs } of groups.values()) {
    if (fs.length < MIN_OPENING_GAMES) continue;
    const firstErr: number[] = [];
    for (const f of fs) {
      const m = f.moves.find((x) => x.is_serious_error);
      if (m) firstErr.push(m.move_number);
    }
    lines.push({
      name,
      eco: fs.find((f) => f.rec.eco)?.rec.eco ?? "",
      color,
      games: fs.length,
      score_pct: scoreOf(fs),
      avg_accuracy: avg(fs.map((f) => f.rec.game_acc).filter((a) => a > 0)),
      first_error_move: firstErr.length ? avg(firstErr) : null,
    });
  }
  return lines;
}

function openings(feats: GameFeatures[]): [OpeningLine[], OpeningLine[]] {
  const byScore = openingLines(feats).sort(
    (a, b) => b.score_pct - a.score_pct || b.games - a.games,
  );
  // Only lines whose score is clearly above/below 50 % (not a lucky 3:0).
  const sample = (o: OpeningLine) => ({ games: o.games, score_pct: o.score_pct });
  const best = byScore.filter((o) => scoreDeviation(sample(o), 50) > 0).slice(0, 5);
  const worst = [...byScore]
    .reverse()
    .filter((o) => scoreDeviation(sample(o), 50) < 0)
    .slice(0, 5);
  return [best, worst];
}

/** Add color, format and opening findings to strengths/weaknesses. */
function contextInsights(profile: PlayerProfile, feats: GameFeatures[]): void {
  const white = feats.filter((f) => f.rec.user_color === "white");
  const black = feats.filter((f) => f.rec.user_color === "black");
  const finished = (fs: GameFeatures[]) => fs.filter((f) => f.score !== null).length;
  if (white.length >= MIN_GROUP_GAMES && black.length >= MIN_GROUP_GAMES) {
    const sw = scoreOf(white);
    const sb = scoreOf(black);
    const differ = scoresDiffer({ games: finished(white), score_pct: sw }, { games: finished(black), score_pct: sb });
    if (Math.abs(sw - sb) >= 10 && differ) {
      const [better, worse] = sw > sb ? ["white", "black"] : ["black", "white"];
      profile.weaknesses.push({
        key: `color_${worse}`,
        title: t("Ergebnisse mit {trColor}", { trColor: trColor(worse) }),
        text:
          t("Mit {trColor} holst du {fmtDe} % der Punkte, mit ", { trColor: trColor(worse), fmtDe: fmtDe(Math.min(sw, sb), 0) }) +
          t("{trColor} {fmtDe} %. Dein Repertoire mit ", { trColor: trColor(better), fmtDe: fmtDe(Math.max(sw, sb), 0) }) +
          t("{trColor} verdient Aufmerksamkeit.", { trColor: trColor(worse) }),
        category: t("Farbe"),
        strength: Math.abs(sw - sb) / 2,
      });
    }
  }

  if (profile.openings_best.length) {
    const o = profile.openings_best[0];
    if (o.score_pct >= 60) {
      profile.strengths.push({
        key: "opening_best",
        title: t("Erfolgseröffnung: {name}", { name: o.name }),
        text:
          t("Mit {trColor} holst du hier {fmtDe} % der Punkte ", { trColor: trColor(o.color), fmtDe: fmtDe(o.score_pct, 0) }) +
          t("({games} Partien, Ø {fmtDe} % Genauigkeit).", { games: o.games, fmtDe: fmtDe(o.avg_accuracy, 1) }),
        category: t("Eröffnung"),
        strength: (o.score_pct - 50) / 2,
      });
    }
  }
  if (profile.openings_worst.length) {
    const o = profile.openings_worst[0];
    if (o.score_pct <= 40) {
      profile.weaknesses.push({
        key: "opening_worst",
        title: t("Problemeröffnung: {name}", { name: o.name }),
        text:
          t("Mit {trColor} holst du hier nur {fmtDe} % der Punkte ", { trColor: trColor(o.color), fmtDe: fmtDe(o.score_pct, 0) }) +
          t("({games} Partien).", { games: o.games }) +
          (o.first_error_move
            ? t(" Der erste schwere Fehler kommt im Schnitt in Zug {fmtDe}.", { fmtDe: fmtDe(o.first_error_move, 0) })
            : ""),
        category: t("Eröffnung"),
        strength: (50 - o.score_pct) / 2,
      });
    }
  }

  const speeds = groupBy(feats, (f) => f.rec.speed);
  const rated = [...speeds.entries()].filter(([, v]) => v.filter((f) => f.analyzed).length >= MIN_ANALYZED);
  if (rated.length >= 2) {
    const accBy = new Map<string, number>();
    const accsOf = new Map<string, number[]>();
    for (const [k, v] of rated) {
      const accs = v.filter((f) => f.analyzed).map((f) => f.rec.game_acc);
      const a = avg(accs);
      if (a > 0) {
        accBy.set(k, a);
        accsOf.set(k, accs);
      }
    }
    if (accBy.size >= 2) {
      let bestK = "";
      let worstK = "";
      for (const [k, a] of accBy) {
        if (!bestK || a > (accBy.get(bestK) as number)) bestK = k;
        if (!worstK || a < (accBy.get(worstK) as number)) worstK = k;
      }
      const ab = accBy.get(bestK) as number;
      const aw = accBy.get(worstK) as number;
      const z = accBy.size > 2 ? Z_MULTI : undefined;
      if (ab - aw >= 4 && meansDiffer(accsOf.get(bestK) as number[], accsOf.get(worstK) as number[], z, MIN_ANALYZED)) {
        profile.strengths.push({
          key: "speed_best",
          title: t("Stärkste Bedenkzeit: {trSpeed}", { trSpeed: trSpeed(bestK) }),
          text:
            t("In {trSpeed} spielst du mit Ø {fmtDe} % am ", { trSpeed: trSpeed(bestK), fmtDe: fmtDe(ab, 1) }) +
            t("genauesten, in {trSpeed} nur mit {fmtDe} %.", { trSpeed: trSpeed(worstK), fmtDe: fmtDe(aw, 1) }),
          category: t("Bedenkzeit"),
          strength: (ab - aw) / 2,
        });
      }
    }
  }
}

const pad2 = (n: number) => String(n).padStart(2, "0");
const localDayKey = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

/** Local calendar day: what "today" means to the player, same as the month buckets. */
export function dayKey(ts: number): string {
  return localDayKey(new Date(ts * 1000));
}

/** Monday of the local week the game was played in. */
export function weekKey(ts: number): string {
  const d = new Date(ts * 1000);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return localDayKey(d);
}

function periodRows(feats: GameFeatures[], key: (ts: number) => string, field: string): Dict[] {
  const groups = new Map<string, GameFeatures[]>();
  for (const f of feats) {
    if (!f.played_at) continue;
    const k = key(f.played_at);
    const list = groups.get(k);
    if (list) list.push(f);
    else groups.set(k, [f]);
  }
  return [...groups.keys()].sort().map((k) => {
    const fs = groups.get(k) as GameFeatures[];
    const analyzed = fs.filter((f) => f.analyzed);
    const finished = fs.filter((f) => f.score !== null);
    return {
      [field]: k,
      games: fs.length,
      analyzed: analyzed.length,
      wins: finished.filter((f) => f.rec.is_win).length,
      draws: finished.filter((f) => f.rec.is_draw).length,
      losses: finished.filter((f) => f.rec.is_loss).length,
      score_pct: scoreOf(fs),
      avg_accuracy: analyzed.length ? avg(analyzed.map((f) => f.rec.game_acc)) : null,
      blunders_per_game: analyzed.length
        ? avg(analyzed.map((f) => Number(f.rec.quality_counts.Blunder ?? 0)))
        : null,
    };
  });
}

function trends(feats: GameFeatures[]): Dict {
  const months = new Map<string, GameFeatures[]>();
  const ratingPoints = new Map<string, Array<[number, number]>>();
  const mainSource = mainRatingSources(feats);
  for (const f of feats) {
    if (!f.played_at) continue;
    const mk = monthKey(f.played_at);
    const list = months.get(mk);
    if (list) list.push(f);
    else months.set(mk, [f]);
    if (countsForRating(f)) {
      // One line per platform: the main one under the plain speed name.
      const src = ratingSource(f);
      const sk = mainSource.get(f.rec.speed) === src ? trSpeed(f.rec.speed) : `${trSpeed(f.rec.speed)} · ${sourceName(src)}`;
      const pts = ratingPoints.get(sk);
      if (pts) pts.push([f.played_at, f.user_rating]);
      else ratingPoints.set(sk, [[f.played_at, f.user_rating]]);
    }
  }
  const monthly = [...months.keys()].sort().map((key) => {
    const fs = months.get(key) as GameFeatures[];
    const accs = fs.filter((f) => f.analyzed).map((f) => f.rec.game_acc);
    return {
      month: key,
      games: fs.length,
      score_pct: scoreOf(fs),
      avg_accuracy: accs.length ? avg(accs) : null,
      blunders_per_game: accs.length
        ? avg(fs.filter((f) => f.analyzed).map((f) => Number(f.rec.quality_counts.Blunder ?? 0)))
        : null,
    };
  });
  const ratingsOut: Record<string, Array<[number, number]>> = {};
  for (const [k, v] of ratingPoints) {
    if (v.length >= 2) ratingsOut[k] = [...v].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  }
  return {
    monthly,
    weekly: periodRows(feats, weekKey, "week"),
    daily: periodRows(feats, dayKey, "day"),
    ratings: ratingsOut,
  };
}

function breakdowns(feats: GameFeatures[]): Dict {
  const row = (label: string, fs: GameFeatures[]): Dict => {
    const finished = fs.filter((f) => f.score !== null);
    return {
      label,
      games: fs.length,
      wins: finished.filter((f) => f.rec.is_win).length,
      draws: finished.filter((f) => f.rec.is_draw).length,
      losses: finished.filter((f) => f.rec.is_loss).length,
      score_pct: scoreOf(fs),
      avg_accuracy: avg(fs.filter((f) => f.analyzed).map((f) => f.rec.game_acc)),
      expected_pct: expectedPct(finished),
    };
  };

  const byColor = (["white", "black"] as const).map((c) =>
    row(
      trColor(c),
      feats.filter((f) => f.rec.user_color === c),
    ),
  );
  const speeds = groupBy(feats, (f) => f.rec.speed);
  const bySpeed = [...speeds.entries()]
    .sort((a, b) => b[1].length - a[1].length)
    .map(([k, v]) => row(trSpeed(k), v));

  const buckets = new Map<string, GameFeatures[]>([
    [t("Stärkere Gegner (+100)"), []],
    [t("Ähnlich stark (±100)"), []],
    [t("Schwächere Gegner (−100)"), []],
  ]);
  for (const f of feats) {
    if (!countsForRating(f) || !f.opp_rating) continue;
    const diff = f.opp_rating - f.user_rating;
    const key =
      diff >= 100
        ? t("Stärkere Gegner (+100)")
        : diff <= -100
          ? t("Schwächere Gegner (−100)")
          : t("Ähnlich stark (±100)");
    (buckets.get(key) as GameFeatures[]).push(f);
  }
  const byOpponent = [...buckets.entries()].filter(([, v]) => v.length).map(([k, v]) => row(k, v));
  return { color: byColor, speed: bySpeed, opponent: byOpponent };
}

/** Elo-expected score in percent for games with both ratings, null if none. */
function expectedPct(fs: GameFeatures[]): number | null {
  const rated = fs.filter((f) => countsForRating(f) && f.opp_rating);
  if (!rated.length) return null;
  return pyRound((rated.reduce((s, f) => s + expectedScore(f.user_rating, f.opp_rating), 0) / rated.length) * 100, 1);
}

/** Calendar day of a game as YYYY-MM-DD (PGN dates use dots). */
function isoDay(f: GameFeatures): string {
  if (f.played_at) {
    // played_at is Unix seconds.
    const d = new Date(f.played_at < 1e12 ? f.played_at * 1000 : f.played_at);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }
  return f.date.replace(/\./g, "-").slice(0, 10);
}

/** Per-game error counts for the training transfer check, oldest first. */
function errorSeries(analyzed: GameFeatures[]): GameErrorPoint[] {
  return analyzed
    .map((f) => {
      const phases: GameErrorPoint["phases"] = { opening: [0, 0], middlegame: [0, 0], endgame: [0, 0] };
      let serious = 0;
      for (const m of f.moves) {
        const ph = phases[m.phase as keyof GameErrorPoint["phases"]];
        if (ph) {
          ph[0] += 1;
          if (m.is_error) ph[1] += 1;
        }
        if (m.is_serious_error) serious += 1;
      }
      return { date: isoDay(f), phases, serious, moves: f.moves.length, accuracy: pyRound(f.rec.game_acc, 1) };
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Compact per-game record for the AI coach: newest first, the player's worst moves included. */
function recentGames(feats: GameFeatures[]): GameDigest[] {
  return [...feats]
    .sort((a, b) => (b.played_at || 0) - (a.played_at || 0) || b.date.localeCompare(a.date))
    .slice(0, MAX_DIGEST_GAMES)
    .map((f) => {
      const q = f.rec.quality_counts as Record<string, number>;
      const worst = f.analyzed
        ? [...f.errors(true)]
            .sort((a, b) => b.wp_drop - a.wp_drop)
            .slice(0, 2)
            .map((m) => ({
              move: moveLabel(m.move_number, f.rec.user_color === "white", m.san),
              classification: m.classification,
              best: sanForUci(m.fen_before, m.best_move_uci, f.chess960),
              wp_before: pyRound(m.wp_before * 100, 0),
              wp_after: pyRound(m.wp_after * 100, 0),
              phase: m.phase,
            }))
        : [];
      return {
        game_id: f.game_id,
        date: f.date,
        color: f.rec.user_color,
        opponent: f.rec.opp_name,
        user_rating: f.user_rating || null,
        opp_rating: f.opp_rating || null,
        score: f.score,
        speed: f.rec.speed,
        opening: f.rec.opening,
        accuracy: f.analyzed ? pyRound(f.rec.game_acc, 1) : null,
        blunders: f.analyzed ? Number(q.Blunder ?? 0) : null,
        mistakes: f.analyzed ? Number(q.Mistake ?? 0) + Number(q.Miss ?? 0) : null,
        plies: f.plies,
        termination: f.rec.term_type,
        worst,
      };
    });
}
