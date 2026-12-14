// Lucena's answers in the chat. Every answer is put together from numbers the
// app has already worked out for the player (profile, comparison with the
// period before, goals, training, league, streak): nothing is made up and
// nothing leaves the browser. A topic without enough data says so.
import type { CoachProfile } from "../../domain/coachProfile";
import { goalOf, goalStatus } from "../../domain/coachProfile";
import { findOpening, type Understood } from "../../domain/coach/chat";
import { STARTERS, type TopicId } from "../../domain/coach/lines/chat";
import { loreFor } from "../../domain/coach/openings";
import { expectedPct, findPeople, people, type Person, personFacts, results, runs, type Tally } from "../../domain/coach/person";
import { TERMINATION_LABELS, trClassification, trColor, trFilter, trPhase, trSpeed } from "../../domain/i18n";
import { inDateFilter } from "../../domain/metrics/filters";
import { withoutBots } from "../../domain/metrics/bots";
import type { RawGame } from "../../domain/metrics/models";
import { frequentOpponents, headToHead } from "../../domain/players/h2h";
import { playerUsernames, type TrackedPlayer } from "../../domain/players/models";
import { comparePeriods, focusNotes, type PlayerProfile, sourceName } from "../../domain/profile";
import { OPENINGS_DE, openingLabel, type OpeningStat } from "../../domain/profile/openings";
import type { ScoreBucket } from "../../domain/profile/insights";
import type { StreakState } from "../../domain/streak";
import { BRAND } from "../../brand";
import { dec, lang, t } from "../../i18n";
import type { Mood } from "../Coach";
import { MOTIF_LABELS } from "../moves/motifs";
import type { Route } from "../router";
import type { Show } from "../stage/store";

export interface ChatData {
  /** What the player wants to be called ("" when unknown). */
  name: string;
  profile: PlayerProfile | null;
  /** The profile that `previous` is compared with: `profile`, or the last 30 days when it covers everything. */
  current: PlayerProfile | null;
  /** The equally long period before `current`, for "am I getting better". */
  previous: PlayerProfile | null;
  /** The period the profile covers, as shown on the pages ("Letzte 90 Tage"). */
  period: string;
  /** The same period as a date filter ("Last 90 Days"). */
  date: string;
  coach: CoachProfile;
  streak: StreakState | null;
  /** Today's training: exercises done and planned. */
  today: { done: number; planned: number } | null;
  /** This week's league standing, as the league page words it. */
  liga: { title: string; sub: string } | null;
  /** Every game on this device (the player's, friends' and opponents'), for questions about people. */
  games: RawGame[];
  /** The player's own account names. */
  usernames: string[];
  /** Friends and opponents the player follows. */
  players: TrackedPlayer[];
}

export interface Point {
  head?: string;
  text: string;
}

export interface Link {
  label: string;
  route?: Route;
  /** Opens one of Lucena's fullscreen shows instead of a page. */
  show?: Show;
}

export interface Reply {
  mood: Mood;
  paras: string[];
  points: Point[];
  /** What she adds after the list. */
  tail: string[];
  links: Link[];
  /** Questions that fit next. */
  more: TopicId[];
  /** Small print: what the numbers are based on. */
  basis: string;
  /** Questions she offers in words, tapped to ask them (asking back which person was meant). */
  asks?: string[];
  /** The person this answer is about, for a follow-up without the name. */
  person?: string;
}

/** What the conversation so far says about people. */
export interface ChatContext {
  /** The person the answer just before was about. */
  last: string | null;
  /** The person named most recently in the conversation. */
  earlier: string | null;
}

const NO_CONTEXT: ChatContext = { last: null, earlier: null };

type Dict = Record<string, any>;
/** `general` marks an answer that does not rest on the player's games. */
type Part = Partial<Reply> & { general?: boolean };

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const n1 = (v: number, digits = 1) => v.toFixed(digits).replace(".", dec());
const pc = (v: unknown) => (num(v) === null ? "–" : `${Math.round(v as number)} %`);
const pc1 = (v: unknown) => (num(v) === null ? "–" : `${n1(v as number)} %`);
const join = (...parts: (string | false | null | undefined | 0)[]) => parts.filter(Boolean).join(" ");
const keep = <T,>(list: (T | false | null | undefined | 0 | "")[]) => list.filter(Boolean) as T[];

const PAGE = {
  stats: (): Link => ({ label: t("Zur Auswertung"), route: { view: "profile" } }),
  moves: (): Link => ({ label: t("Zur Zugbilanz"), route: { view: "moves" } }),
  openings: (): Link => ({ label: t("Zu den Eröffnungen"), route: { view: "openings" } }),
  training: (): Link => ({ label: t("Zum Training"), route: { view: "training" } }),
  development: (): Link => ({ label: t("Zur Entwicklung"), route: { view: "development" } }),
  games: (): Link => ({ label: t("Zu den Partien"), route: { view: "games" } }),
  importGames: (): Link => ({ label: t("Partien holen"), route: { view: "games", import: true } }),
  // i18n: route id
  endgames: (): Link => ({ label: t("Zur Endspiel-Schule"), route: { view: "training", tab: "endspiele" } }),
  // i18n: route id
  privacy: (): Link => ({ label: t("Datenschutz"), route: { view: "legal", tab: "datenschutz" } }),
};

/** How often a kind of move occurs in the analysed games: counted from the moves, else from the game summaries. */
const count = (p: PlayerProfile, cls: string): number => p.moves?.counts[cls as keyof typeof p.moves.counts] ?? Number(((p.overview as Dict).quality_counts ?? {})[cls] ?? 0);

const skillOf = (p: PlayerProfile, key: string) => p.skills.find((s) => s.key === key && s.sample > 0) ?? null;

/** "Punkte" of a breakdown row or score bucket in words. */
const wdl = (r: Dict) => t("{w} Siege, {d} Remis, {l} Niederlagen", { w: r.wins ?? 0, d: r.draws ?? 0, l: r.losses ?? 0 });

// ---------- topics ----------

function overview(p: PlayerProfile, d: ChatData): Part {
  const o = p.overview as Dict;
  const rc = p.rating;
  const acc = num(o.avg_accuracy);
  const typ = rc && p.analyzed_games ? num(rc.typical_accuracy) : null;
  const gap = acc !== null && typ !== null ? acc - typ : null;
  return {
    mood: "happy",
    paras: keep([
      join(
        d.name ? t("Gern, {name}.", { name: d.name }) : "",
        t("Du hast {n} Partien gespielt: {wdl}. Das sind {score} der möglichen Punkte.", { n: p.total_games, wdl: wdl(o), score: pc(o.score_pct) }),
      ),
      acc !== null &&
        join(
          t("Deine Genauigkeit liegt bei {acc}.", { acc: pc1(acc) }),
          gap !== null &&
            (Math.abs(gap) < 1.5
              ? t("Deine Gegner kamen in denselben Partien auf {typ}, ihr spielt also etwa gleich genau.", { typ: pc1(typ) })
              : gap > 0
                ? t("Deine Gegner kamen in denselben Partien auf {typ}: Du spielst genauer als sie.", { typ: pc1(typ) })
                : t("Deine Gegner kamen in denselben Partien auf {typ}: Im Moment spielen sie etwas genauer als du.", { typ: pc1(typ) })),
        ),
      rc && t("Deine Wertung steht bei {rating} ({speed}, {source}).", { rating: rc.rating, speed: trSpeed(rc.speed), source: sourceName(rc.source) }),
    ]),
    points: keep([
      p.strengths[0] && { head: t("Größte Stärke"), text: `${p.strengths[0].title}. ${p.strengths[0].text}` },
      p.weaknesses[0] && { head: t("Größte Baustelle"), text: `${p.weaknesses[0].title}. ${p.weaknesses[0].text}` },
      p.style && { head: t("Spielstil"), text: join(`${p.style.label}.`, p.style.description) },
    ]),
    links: [PAGE.stats()],
    more: ["weaknesses", "strengths", "training"],
  };
}

function weaknesses(p: PlayerProfile): Part {
  const top = p.error_patterns?.rows[0];
  const plan = p.training_plan[0];
  const weakest = [...p.skills].filter((s) => s.sample > 0 && s.reliable).sort((a, b) => a.score - b.score)[0];
  const paras: string[] = [];
  const tail: string[] = [];
  const points: Point[] = p.weaknesses.slice(0, 3).map((w) => ({ head: w.title, text: w.text }));
  if (points.length) paras.push(points.length === 1 ? t("Eine Sache kostet dich im Moment klar Punkte:") : t("Das kostet dich im Moment am meisten Punkte, das Wichtigste zuerst:"));
  else {
    paras.push(t("Eine Schwäche, die statistisch sicher ist, sehe ich noch nicht. Dafür brauche ich mehr analysierte Partien, im Moment sind es {n}.", { n: p.analyzed_games }));
    if (weakest) paras.push(t("Am ehesten fällt {name} ab: {score} von 100 Punkten. {detail}", { name: weakest.name, score: Math.round(weakest.score), detail: weakest.detail }));
  }
  if (top && top.key !== "positional") tail.push(t("Dein häufigstes Fehlermuster ist „{label}“: {share} deiner schweren Fehler. {text}", { label: MOTIF_LABELS[top.key].label, share: pc(top.share * 100), text: MOTIF_LABELS[top.key].text }));
  if (plan) tail.push(join(t("Mein Vorschlag: {title}.", { title: plan.title }), plan.reason, plan.steps[0]));
  return { mood: "think", paras, points, tail, links: [PAGE.training(), PAGE.stats()], more: ["training", "errors", "phases"] };
}

function strengths(p: PlayerProfile): Part {
  const best = [...p.skills].filter((s) => s.sample > 0 && s.reliable).sort((a, b) => b.score - a.score)[0];
  const [brilliant, great] = [count(p, "Brilliant"), count(p, "Great")];
  const points: Point[] = p.strengths.slice(0, 3).map((s) => ({ head: s.title, text: s.text }));
  return {
    mood: "wow",
    paras: keep([
      points.length ? t("Darauf kannst du bauen:") : t("Eine Stärke, die statistisch sicher ist, sehe ich noch nicht. Dafür brauche ich mehr analysierte Partien, im Moment sind es {n}.", { n: p.analyzed_games }),
      best && t("Dein bester Bereich ist {name} mit {score} von 100 Punkten. {detail}", { name: best.name, score: Math.round(best.score), detail: best.detail }),
    ]),
    points,
    tail: keep([(brilliant || great) && t("Dazu kommen {b} brillante und {g} großartige Züge.", { b: brilliant, g: great })]),
    links: [PAGE.stats()],
    more: ["weaknesses", "highlights", "style"],
  };
}

function errors(p: PlayerProfile): Part {
  const ep = p.error_patterns;
  if (!ep?.rows.length) return { mood: "think", paras: [t("Fehlermuster kann ich erst zeigen, wenn Partien analysiert sind und schwere Fehler darin vorkommen.")], links: [PAGE.games()] };
  const per = p.deep?.errors_per_game ?? [];
  return {
    mood: "think",
    paras: [t("In {games} analysierten Partien habe ich {errors} schwere Fehler gefunden. So verteilen sie sich:", { games: ep.games, errors: ep.errors })],
    tail: keep([per.length > 0 && t("Pro Partie sind das im Schnitt: {list}.", { list: per.map((e) => `${n1(e.per_game, 2)} × ${trClassification(e.classification)}`).join(", ") })]),
    points: ep.rows.slice(0, 4).map((r) => ({
      head: MOTIF_LABELS[r.key].label,
      text: join(
        t("{count}-mal, das sind {share} deiner schweren Fehler.", { count: r.count, share: pc(r.share * 100) }),
        MOTIF_LABELS[r.key].text,
        r.trend < 0 && t("In deinen neueren Partien passiert das klar seltener."),
        r.trend > 0 && t("In deinen neueren Partien passiert das häufiger."),
        r.vs_opp > 0 && t("Deinen Gegnern passiert das seltener als dir."),
        r.vs_opp < 0 && t("Deinen Gegnern passiert das öfter als dir."),
      ),
    })),
    links: [PAGE.moves(), PAGE.training()],
    more: ["blunders", "training", "time"],
  };
}

function blunders(p: PlayerProfile, d: ChatData): Part {
  const n = count(p, "Blunder");
  const per = n / p.analyzed_games;
  const before = d.current === p && d.previous?.analyzed_games ? count(d.previous, "Blunder") / d.previous.analyzed_games : null;
  const r = p.moves?.records;
  const hang = ((p.statistics as Dict).hanging_stats ?? {}) as Dict;
  const trouble = (p.deep?.time_trouble ?? []).filter((b) => b.moves && b.per100 !== null);
  return {
    mood: per < 0.5 ? "wow" : "think",
    paras: keep([
      t("Du machst im Schnitt {per} Patzer pro Partie ({n} in {games} analysierten Partien).", { per: n1(per, 2), n, games: p.analyzed_games }),
      before !== null && Math.abs(per - before) >= 0.2 && (per < before ? t("Im Zeitraum davor waren es {before}: Du patzt also seltener.", { before: n1(before, 2) }) : t("Im Zeitraum davor waren es {before}: Im Moment patzt du öfter.", { before: n1(before, 2) })),
      r && t("{free} Partien waren ganz ohne Patzer. Deine längste Serie ohne Patzer: {longest} Partien, aktuell {current}.", { free: r.blunder_free_games, longest: r.longest_blunder_free, current: r.current_blunder_free }),
      num(hang.total_hung) !== null && hang.total_hung > 0 && t("{n}-mal stand eine Figur einfach ungedeckt. Ein kurzer Blick vor jedem Zug hilft: Was greift mein Gegner danach an?", { n: hang.total_hung }),
    ]),
    points: trouble.length > 1 ? trouble.map((b) => ({ head: b.label, text: t("{per} schwere Fehler je 100 Züge", { per: n1(b.per100 as number) }) })) : [],
    links: [PAGE.training(), PAGE.moves()],
    more: ["errors", "time", "training"],
  };
}

const MIN_OPENING_GAMES = 3;

function openingLine(o: OpeningStat): Point {
  return {
    head: `${openingLabel(o.name)} (${trColor(o.color)})`,
    text: join(
      t("{games} Partien, {score} der Punkte.", { games: o.games, score: pc(o.score_pct) }),
      o.opening_accuracy !== null && t("Genauigkeit in der Eröffnung: {acc}.", { acc: pc1(o.opening_accuracy) }),
      o.first_error_move !== null && t("Der erste schwere Fehler kommt im Schnitt um Zug {move}.", { move: Math.round(o.first_error_move) }),
    ),
  };
}

function openings(p: PlayerProfile, u: Understood): Part {
  const op = p.openings;
  const colors = u.color ? [u.color] : (["white", "black"] as const);
  const lists = colors.map((c) => (op?.[c] ?? []).filter((o) => o.games >= MIN_OPENING_GAMES));
  if (!op || !lists.some((l) => l.length)) return { mood: "think", paras: [t("Für deine Eröffnungen brauche ich mindestens {n} Partien mit derselben Eröffnung. So weit sind wir noch nicht.", { n: MIN_OPENING_GAMES })], links: [PAGE.openings()] };
  const facts = (u.color ? op.color_facts[u.color] : op.facts).slice(0, 3);
  return {
    mood: "happy",
    paras: keep([
      u.color ? t("Das spielst du mit {color} am häufigsten:", { color: trColor(u.color) }) : t("Das spielst du am häufigsten, erst mit Weiß, dann mit Schwarz:"),
      ...facts,
      op.wp_after_opening !== null && t("Nach der Eröffnung stehst du im Schnitt bei {wp} Gewinnchance.", { wp: pc(op.wp_after_opening) }),
    ]),
    points: lists.flatMap((l) => l.slice(0, 3).map(openingLine)),
    tail: [t("Frag mich auch nach einer einzelnen Eröffnung, zum Beispiel nach der Italienischen Partie.")],
    links: [PAGE.openings()],
    more: ["colors", "phases", "training"],
  };
}

const pick = (pair: readonly [string, string]) => (lang() === "en" ? pair[1] : pair[0]);

/** One opening: the player's numbers with it, and what Lucena knows about it. */
function oneOpening(name: string, own: OpeningStat | null): Part {
  const lore = loreFor(name);
  const color = own?.color ?? null;
  const vars = own?.variations.slice(0, 2).map((v) => `${v.name.slice(own.name.length).replace(/^[:,]\s*/, "") || v.name} (${v.games})`) ?? [];
  return {
    mood: "happy",
    general: !own,
    paras: keep([
      own
        ? t("{name} spielst du mit {color}: {games} Partien, {wdl}, also {score} der Punkte.", { name: openingLabel(own.name), color: trColor(own.color), games: own.games, wdl: wdl(own), score: pc(own.score_pct) })
        : t("{name} kommt in deinen Partien im gewählten Zeitraum nicht vor. Das weiß ich allgemein darüber:", { name: openingLabel(name) }),
      own &&
        join(
          own.opening_accuracy !== null && t("Deine Genauigkeit in der Eröffnung: {acc}.", { acc: pc1(own.opening_accuracy) }),
          own.wp_after_opening !== null && t("Danach stehst du im Schnitt bei {wp} Gewinnchance.", { wp: pc(own.wp_after_opening) }),
          own.book_exit_move !== null && t("Die Theorie verlässt du um Zug {move}.", { move: Math.round(own.book_exit_move) }),
          own.first_error_move !== null && t("Dein erster schwerer Fehler kommt im Schnitt um Zug {move}.", { move: Math.round(own.first_error_move) }),
        ),
      vars.length > 0 && t("Am häufigsten: {list}.", { list: vars.join(", ") }),
    ]),
    points: lore
      ? keep([
          { head: t("Idee"), text: pick(lore.idea) },
          color !== "black" && { head: t("Plan für Weiß"), text: pick(lore.white) },
          color !== "white" && { head: t("Plan für Schwarz"), text: pick(lore.black) },
          { head: t("Achtung"), text: pick(lore.watch) },
        ])
      : [],
    links: [PAGE.openings()],
    more: ["openings", "training"],
  };
}

const PHASES = ["opening", "middlegame", "endgame"] as const;

function phases(p: PlayerProfile, u: Understood): Part {
  const stats = p.statistics as Dict;
  const acc = (stats.phase_stats?.accuracies ?? {}) as Record<string, number>;
  const typical = (p.rating?.typical_phase_accuracy ?? {}) as Record<string, number>;
  const tally = new Map((p.moves?.phases ?? []).map((b, i) => [PHASES[i], b]));
  const rows = PHASES.filter((ph) => acc[ph]).map((ph) => {
    const tk = tally.get(ph);
    const serious = tk?.moves ? (((tk.counts.Mistake ?? 0) + (tk.counts.Miss ?? 0) + (tk.counts.Blunder ?? 0)) / tk.moves) * 100 : null;
    const elo = p.strength?.skills.find((s) => s.key === ph);
    return { ph, acc: acc[ph], gap: typical[ph] !== undefined ? acc[ph] - typical[ph] : null, serious, elo, skill: skillOf(p, ph) };
  });
  if (!rows.length) return {};
  const line = (r: (typeof rows)[number]): Point => ({
    head: trPhase(r.ph),
    text: join(
      t("Genauigkeit {acc}.", { acc: pc1(r.acc) }),
      r.gap !== null && t("Deine Gegner: {typ}.", { typ: pc1(typical[r.ph]) }),
      r.serious !== null && t("{per} schwere Fehler je 100 Züge.", { per: n1(r.serious) }),
      r.elo && r.elo.reliable && t("Das entspricht etwa {elo} Elo.", { elo: r.elo.rating }),
    ),
  });
  // Weakest = furthest behind the opponents of the same games; without them, the lowest accuracy.
  const byNeed = [...rows].sort((a, b) => (a.gap ?? a.acc - 100) - (b.gap ?? b.acc - 100));
  const one = u.phase ? rows.find((r) => r.ph === u.phase) : null;
  if (one)
    return {
      mood: "think",
      paras: keep([
        t("So sieht dein {phase} aus:", { phase: trPhase(one.ph) }),
        one.skill && t("{name}: {score} von 100 Punkten. {detail}", { name: one.skill.name, score: Math.round(one.skill.score), detail: one.skill.detail }),
        byNeed[0].ph === one.ph ? t("Von den drei Phasen ist das im Moment deine schwächste.") : byNeed[byNeed.length - 1].ph === one.ph ? t("Von den drei Phasen ist das im Moment deine stärkste.") : "",
      ]),
      points: [line(one)],
      links: [one.ph === "endgame" ? PAGE.endgames() : one.ph === "opening" ? PAGE.openings() : PAGE.training()],
      more: ["phases", "training", "errors"],
    };
  return {
    mood: "think",
    paras: keep([
      u.phase && t("Zur Phase „{phase}“ habe ich in deinen Partien noch keine Zahlen. So sieht der Rest aus:", { phase: trPhase(u.phase) }),
      rows.length > 1
        ? t("Am meisten liegen lässt du im Moment in der Phase „{weak}“, am besten läuft „{strong}“.", { weak: trPhase(byNeed[0].ph), strong: trPhase(byNeed[byNeed.length - 1].ph) })
        : t("Bisher kann ich nur eine Phase beurteilen:"),
    ]),
    points: rows.map(line),
    links: [PAGE.stats(), PAGE.training()],
    more: ["openings", "conversion", "training"],
  };
}

function time(p: PlayerProfile): Part {
  const stats = p.statistics as Dict;
  const skill = skillOf(p, "time");
  const trouble = (p.deep?.time_trouble ?? []).filter((b) => b.moves && b.per100 !== null);
  const think = (p.deep?.by_think_time ?? []).filter((b) => b.moves >= 20 && b.per100 !== null);
  const worst = [...think].sort((a, b) => (b.per100 as number) - (a.per100 as number))[0];
  const lost = num(stats.time_loss_pct);
  if (!skill && !trouble.length && !think.length) return { mood: "think", paras: [t("Zur Bedenkzeit kann ich nichts sagen: In deinen Partien fehlen die Uhrzeiten der Züge.")] };
  return {
    mood: "think",
    paras: keep([
      skill && t("Zeitmanagement: {score} von 100 Punkten. {detail}", { score: Math.round(skill.score), detail: skill.detail }),
      lost !== null && lost > 0 && t("{pct} deiner Niederlagen gehen auf Zeitüberschreitung.", { pct: pc(lost) }),
      worst && think.length > 1 && t("Die meisten schweren Fehler passieren bei „{label}“: {per} je 100 Züge.", { label: worst.label, per: n1(worst.per100 as number) }),
    ]),
    points: [...trouble, ...think.filter((b) => !trouble.includes(b))].map((b) => ({ head: b.label, text: t("{per} schwere Fehler je 100 Züge ({moves} Züge)", { per: n1(b.per100 as number), moves: b.moves }) })),
    links: [PAGE.stats()],
    more: ["speed", "blunders", "when"],
  };
}

function rating(p: PlayerProfile): Part {
  const rc = p.rating;
  if (!rc) return { mood: "think", paras: [t("In deinen Partien stehen keine Wertungen, deshalb kann ich dazu nichts sagen.")] };
  const course = ((p.trends as Dict)?.ratings ?? {})[rc.speed] as [number, number][] | undefined;
  const vals = course?.map((x) => x[1]) ?? [];
  const exp = rc.expected_score;
  return {
    mood: exp !== null && rc.score > exp ? "wow" : "happy",
    paras: keep([
      t("Deine Wertung steht bei {rating} ({speed}, {source}). Auf unserer gemeinsamen Elo-Skala sind das etwa {elo}.", { rating: rc.rating, speed: trSpeed(rc.speed), source: sourceName(rc.source), elo: rc.elo }),
      rc.performance !== null && rc.avg_opponent !== null && t("In {n} gewerteten Partien hattest du im Schnitt Gegner mit {opp} und hast wie ein Spieler mit {perf} gespielt.", { n: rc.line_games, opp: Math.round(rc.avg_opponent), perf: Math.round(rc.performance) }),
      exp !== null &&
        (rc.score > exp + 0.5
          ? t("Du hast {score} Punkte geholt, erwartet waren {exp}: mehr, als deine Wertung vorhersagt. Sie dürfte also steigen.", { score: n1(rc.score), exp: n1(exp) })
          : rc.score < exp - 0.5
            ? t("Du hast {score} Punkte geholt, erwartet waren {exp}: etwas weniger, als deine Wertung vorhersagt.", { score: n1(rc.score), exp: n1(exp) })
            : t("Du hast {score} Punkte geholt, erwartet waren {exp}: genau das, was deine Wertung vorhersagt.", { score: n1(rc.score), exp: n1(exp) })),
      vals.length > 1 && t("Im Zeitraum ging es von {first} auf {last}, der Höchststand war {high}.", { first: vals[0], last: vals[vals.length - 1], high: Math.max(...vals) }),
      p.strength?.overall?.reliable && t("Gemessen an deinen Zügen spielst du wie etwa {elo} Elo (± {margin}).", { elo: p.strength.overall.rating, margin: p.strength.overall.margin }),
    ]),
    links: [PAGE.development(), PAGE.stats()],
    more: ["form", "opponents", "speed"],
  };
}

function form(p: PlayerProfile, d: ChatData): Part {
  const cur = d.current ?? p;
  const cmp = comparePeriods(cur, d.previous);
  const notes = focusNotes(cur, cmp).filter((n) => !p.weaknesses[0] || !n.includes(p.weaknesses[0].title));
  const delta = num((p.overview as Dict).form_delta);
  const feedback = (p.deep?.feedback ?? []).slice(0, 2);
  const better = cmp.kpis.filter((k) => k.key !== "games" && k.delta !== null && Math.abs(k.delta) >= k.threshold && k.delta > 0 === k.higher_is_better).length;
  const worse = cmp.kpis.filter((k) => k.key !== "games" && k.delta !== null && Math.abs(k.delta) >= k.threshold && k.delta > 0 !== k.higher_is_better).length;
  return {
    mood: better > worse ? "wow" : worse > better ? "think" : "happy",
    paras: keep([
      !d.previous?.total_games
        ? t("Für einen Vergleich fehlen mir Partien aus dem Zeitraum davor. Das sehe ich trotzdem:")
        : better > worse
          ? t("Ja, es geht aufwärts. Verglichen mit dem Zeitraum davor:")
          : worse > better
            ? t("Im Moment läuft es etwas schlechter als im Zeitraum davor:")
            : t("Du spielst etwa so wie im Zeitraum davor:"),
      delta !== null && Math.abs(delta) >= 1 && (delta > 0 ? t("In deinen letzten 20 Partien war die Genauigkeit {d} Punkte höher als in den 20 davor.", { d: n1(delta) }) : t("In deinen letzten 20 Partien war die Genauigkeit {d} Punkte niedriger als in den 20 davor.", { d: n1(-delta) })),
    ]),
    points: [...notes.map((text) => ({ text })), ...feedback.map((f) => ({ head: f.title, text: f.text }))],
    links: [PAGE.development()],
    more: ["rating", "goals", "weaknesses"],
  };
}

function style(p: PlayerProfile): Part {
  const s = p.style;
  if (!s) return { mood: "think", paras: [t("Für deinen Spielstil brauche ich noch mehr analysierte Partien, im Moment sind es {n}.", { n: p.analyzed_games })] };
  return {
    mood: "wow",
    paras: keep([
      join(t("Du bist: {label}{sub}.", { label: s.label, sub: s.subtitle ? `, ${s.subtitle}` : "" }), s.description),
      s.certainty === "tendency" && t("Das ist bisher eine Tendenz, noch kein eindeutiges Bild."),
      s.certainty === "balanced" && t("Du hast keinen einseitigen Stil, du kannst beides."),
    ]),
    points: (s.reasons?.length ? s.reasons : s.facts).slice(0, 4).map((text) => ({ text })),
    links: [{ label: t("Spielerbericht ansehen"), show: { kind: "wrapped" } }, PAGE.stats()],
    more: ["strengths", "openings", "highlights"],
  };
}

function training(p: PlayerProfile, d: ChatData): Part {
  const goals = d.coach.goals.map(goalOf);
  const tk = d.today;
  return {
    mood: "happy",
    paras: keep([
      tk && tk.planned > 0 && (tk.done >= tk.planned ? t("Dein Plan für heute ist geschafft: {done} Aufgaben. Stark.", { done: tk.done }) : t("Dein Plan für heute hat {planned} Aufgaben, {done} davon sind erledigt.", { planned: tk.planned, done: tk.done })),
      p.training_plan.length ? t("Das bringt dir im Moment am meisten, das Wichtigste zuerst:") : t("Einen Plan aus deinen eigenen Fehlern baue ich, sobald Partien analysiert sind. Bis dahin helfen die Puzzles und die Endspiel-Schule."),
    ]),
    points: p.training_plan.slice(0, 3).map((item) => ({ head: item.title, text: join(item.reason, ...item.steps.slice(0, 2)) })),
    tail: keep([
      goals.length > 0 && t("Deine Ziele ({goals}) sind im Tagesplan schon berücksichtigt.", { goals: goals.map((g) => g.label).join(", ") }),
      d.coach.minutes && t("Der Plan ist auf deine {m} Minuten am Tag zugeschnitten.", { m: d.coach.minutes }),
    ]),
    links: [PAGE.training(), { label: t("Puzzles"), route: { view: "training", tab: "puzzles" } }],
    more: ["goals", "weaknesses", "streak"],
  };
}

function goals(p: PlayerProfile | null, d: ChatData): Part {
  const list = d.coach.goals.map(goalOf);
  const change: Link = { label: t("Ziele ändern"), show: { kind: "goals" } };
  if (!list.length) return { mood: "happy", paras: [t("Du hast mir noch keine Ziele genannt. Sag mir, was du erreichen willst, dann richte ich Training und Startseite danach aus.")], links: [{ ...change, label: t("Ziele wählen") }] };
  const kpis = p ? comparePeriods(d.current ?? p, d.previous).kpis : [];
  return {
    mood: "happy",
    paras: [t("Das hast du dir vorgenommen, und so stehst du:")],
    points: list.map((g) => ({ head: g.label, text: join(...[goalStatus(g.key, kpis, dec())].filter(Boolean).map((st) => `${st}.`), g.why) })),
    links: [change, PAGE.training()],
    more: ["training", "form", "streak"],
  };
}

function liga(d: ChatData): Part {
  const players: Link = { label: t("Zur Liga"), route: { view: "players" } };
  if (!d.liga) return { mood: "happy", paras: [t("In der Liga misst du dich jede Woche mit deinen Freunden. Füge Freunde hinzu, dann sage ich dir, wo du stehst.")], links: [players] };
  return { mood: "happy", paras: [t("Diese Woche in der Liga: {title}.", { title: d.liga.title }), d.liga.sub], links: [players], more: ["rating", "form", "opponents"] };
}

function lastGame(p: PlayerProfile): Part {
  const g = p.recent_games[0];
  if (!g) return { mood: "think", paras: [t("Im gewählten Zeitraum finde ich keine Partie von dir.")], links: [PAGE.games()] };
  const result = g.score === 1 ? t("gewonnen") : g.score === 0 ? t("verloren") : g.score === 0.5 ? t("remis gespielt") : t("ohne Ergebnis");
  const w = g.worst[0];
  return {
    mood: g.score === 1 ? "wow" : g.score === 0 ? "think" : "happy",
    paras: keep([
      t("Deine letzte Partie ({date}): mit {color} gegen {opp}{elo}, {result}.", { date: g.date, color: trColor(g.color), opp: g.opponent || "?", elo: g.opp_rating ? ` (${g.opp_rating})` : "", result }),
      g.opening && t("Eröffnung: {opening}.", { opening: g.opening }),
      g.accuracy !== null ? t("Genauigkeit {acc}, {b} Patzer, {m} Fehler.", { acc: pc1(g.accuracy), b: g.blunders ?? 0, m: g.mistakes ?? 0 }) : t("Diese Partie ist noch nicht analysiert."),
      w && t("Dein teuerster Zug war {move} ({cls}): Die Gewinnchance fiel von {before} auf {after}. Besser war {best}.", { move: w.move, cls: trClassification(w.classification), before: pc(w.wp_before), after: pc(w.wp_after), best: w.best || "?" }),
    ]),
    links: keep([{ label: t("Partie ansehen"), route: { view: "analysis", gameId: g.game_id } }, g.accuracy !== null && { label: t("Lass sie dir erzählen"), show: { kind: "report", subject: g.game_id } }]),
    more: ["errors", "form", "training"],
  };
}

function highlights(p: PlayerProfile): Part {
  const o = p.overview as Dict;
  const r = p.moves?.records;
  const h = p.moves?.highlights[0];
  return {
    mood: "wow",
    paras: keep([
      o.best_win && o.best_win !== "N/A" && t("Dein stärkster besiegter Gegner: {win}.", { win: o.best_win }),
      t("Du hast {b} brillante und {g} großartige Züge gespielt.", { b: count(p, "Brilliant"), g: count(p, "Great") }),
      h && t("Der neueste davon: {move} gegen {opp} ({date}).", { move: h.move, opp: h.opponent || "?", date: h.date }),
      r && r.longest_blunder_free > 1 && t("Deine längste Serie ohne Patzer: {n} Partien am Stück.", { n: r.longest_blunder_free }),
    ]),
    links: keep([h && { label: t("Den Zug ansehen"), route: { view: "analysis", gameId: h.game_id, ply: h.ply_index } }, { label: t("Zu den Trophäen"), route: { view: "trophies" } }]),
    more: ["strengths", "style", "lastGame"],
  };
}

/** Groups of games side by side (colour, time control, opponent strength): each with its record, the best one named. */
function groups(rows: Dict[] | undefined, intro: string, more: TopicId[]): Part {
  const list = (rows ?? []).filter((r) => r.games > 0);
  if (!list.length) return {};
  const enough = list.filter((r) => r.games >= 10);
  const best = [...enough].sort((a, b) => b.score_pct - a.score_pct)[0];
  const worst = [...enough].sort((a, b) => a.score_pct - b.score_pct)[0];
  return {
    mood: "happy",
    paras: keep([
      intro,
      best && worst && best !== worst && best.score_pct - worst.score_pct >= 5
        ? t("Am besten läuft es bei „{best}“ mit {score} der Punkte, am schwersten tust du dich bei „{worst}“ ({low}).", { best: best.label, score: pc(best.score_pct), worst: worst.label, low: pc(worst.score_pct) })
        : enough.length > 1 && t("Einen klaren Unterschied sehe ich nicht, du spielst überall ähnlich."),
      enough.length < list.length && t("Gruppen mit weniger als 10 Partien sind nur ein Hinweis."),
    ]),
    points: list.map((r) => ({
      head: r.label,
      text: join(
        t("{games} Partien: {wdl}. {score} der Punkte.", { games: r.games, wdl: wdl(r), score: pc(r.score_pct) }),
        num(r.expected_pct) !== null && t("Erwartet waren {exp}.", { exp: pc(r.expected_pct) }),
        r.avg_accuracy ? t("Genauigkeit {acc}.", { acc: pc1(r.avg_accuracy) }) : "",
      ),
    })),
    links: [PAGE.stats()],
    more,
  };
}

function tactics(p: PlayerProfile): Part {
  const pu = p.deep?.punish;
  const hang = ((p.statistics as Dict).hanging_stats ?? {}) as Dict;
  const skill = skillOf(p, "tactics");
  const missed = count(p, "Miss");
  return {
    mood: pu?.rate !== null && pu?.rate !== undefined && pu.rate >= 60 ? "wow" : "think",
    paras: keep([
      pu?.chances ? t("Deine Gegner haben dir {chances} klare Chancen gegeben, {punished} davon hast du bestraft. Das sind {rate}.", { chances: pu.chances, punished: pu.punished, rate: pc(pu.rate) }) : t("Bisher haben mir deine Partien zu wenige klare Chancen gezeigt, um das zu beurteilen."),
      (hang.opponent_hanging_captured || hang.opponent_hanging_missed) && t("Eingestellte Figuren des Gegners: {hit}-mal geschlagen, {miss}-mal stehen gelassen.", { hit: hang.opponent_hanging_captured ?? 0, miss: hang.opponent_hanging_missed ?? 0 }),
      missed > 0 && t("{n}-mal habe ich „Verpasst“ notiert: Da lag mehr drin, als du gespielt hast.", { n: missed }),
      skill && t("Taktisches Sehen: {score} von 100 Punkten. {detail}", { score: Math.round(skill.score), detail: skill.detail }),
    ]),
    links: [{ label: t("Chancen üben"), route: { view: "training", tab: "uebungen", category: "chance" } }, { label: t("Puzzles"), route: { view: "training", tab: "puzzles" } }],
    more: ["errors", "conversion", "training"],
  };
}

function conversion(p: PlayerProfile): Part {
  const adv = ((p.statistics as Dict).advantage_stats ?? {}) as Dict;
  const conv = skillOf(p, "conversion");
  const def = skillOf(p, "defense");
  if (!adv.had_winning_advantage && !adv.had_losing_position) return {};
  return {
    mood: num(adv.conversion_rate) !== null && adv.conversion_rate >= 75 ? "wow" : "think",
    paras: keep([
      adv.had_winning_advantage && t("In {n} Partien hattest du eine Gewinnstellung. {won} davon hast du gewonnen ({rate}), {lost} noch verloren.", { n: adv.had_winning_advantage, won: adv.converted_advantage ?? 0, rate: pc(adv.conversion_rate), lost: adv.thrown_losses ?? 0 }),
      adv.had_losing_position && t("In {n} Partien standest du auf Verlust. {saved} davon hast du noch gerettet oder gedreht ({rate}).", { n: adv.had_losing_position, saved: adv.comeback_drawn_or_won ?? 0, rate: pc(adv.comeback_rate) }),
      conv && t("Vorteilsverwertung: {score} von 100 Punkten. {detail}", { score: Math.round(conv.score), detail: conv.detail }),
      def && t("Verteidigung: {score} von 100 Punkten. {detail}", { score: Math.round(def.score), detail: def.detail }),
    ]),
    links: [PAGE.stats(), PAGE.endgames()],
    more: ["phases", "tactics", "time"],
  };
}

const MIN_BUCKET_GAMES = 5;

function when(p: PlayerProfile): Part {
  const dp = p.deep;
  const usable = (list: ScoreBucket[] | undefined) => (list ?? []).filter((b) => b.games >= MIN_BUCKET_GAMES && b.score_pct !== null);
  const span = (list: ScoreBucket[], lead: string): string | false => {
    const sorted = [...list].sort((a, b) => (b.score_pct as number) - (a.score_pct as number));
    const [best, worst] = [sorted[0], sorted[sorted.length - 1]];
    return sorted.length > 1 && (best.score_pct as number) - (worst.score_pct as number) >= 8 && t("{lead} Am besten: {best} ({score} der Punkte aus {n} Partien). Am schwächsten: {worst} ({low}).", { lead, best: best.label, score: pc(best.score_pct), n: best.games, worst: worst.label, low: pc(worst.score_pct) });
  };
  const after = usable(dp?.after_result);
  const paras = keep([span(usable(dp?.by_daytime), t("Nach Tageszeit:")), span(usable(dp?.by_weekday), t("Nach Wochentag:")), span(usable(dp?.by_session_game), t("Nach Position in der Sitzung:"))]);
  if (!paras.length && !after.length) return { mood: "think", paras: [t("Einen klaren Unterschied nach Tageszeit, Wochentag oder Sitzung sehe ich bei dir nicht. Entweder spielst du sehr gleichmäßig oder es sind noch zu wenige Partien.")], links: [PAGE.stats()] };
  return {
    mood: "think",
    paras: [...paras, ...(after.length ? [t("Und so spielst du direkt nach der vorigen Partie:")] : [])],
    tail: [t("Nimm das als Hinweis, nicht als Gesetz: Bei wenigen Partien schwanken solche Werte stark.")],
    points: after.map((b) => ({ head: b.label, text: t("{score} der Punkte aus {n} Partien", { score: pc(b.score_pct), n: b.games }) })),
    links: [PAGE.stats()],
    more: ["time", "speed", "streak"],
  };
}

function streak(d: ChatData): Part {
  const s = d.streak;
  if (!s) return {};
  return {
    mood: s.current >= 3 ? "wow" : "happy",
    paras: keep([
      s.current > 0 ? t("Deine Serie steht bei {n} Tagen. Dein Rekord sind {best}.", { n: s.current, best: s.best }) : t("Im Moment läuft keine Serie. Dein Rekord sind {best} Tage.", { best: s.best }),
      s.atRisk && t("Heute fehlt noch etwas: eine Partie, ein Training oder ein Partiebericht, sonst endet die Serie um Mitternacht."),
      t("Diese Woche warst du an {active} von {goal} geplanten Tagen aktiv.", { active: s.week.active, goal: s.week.goal }),
    ]),
    links: [PAGE.training()],
    more: ["training", "goals", "form"],
  };
}

// ---------- people ----------

const MIN_PERSON_GAMES = 3;
const resultWord = (score: number) => (score === 1 ? t("gewonnen") : score === 0 ? t("verloren") : t("remis gespielt"));
const tallyText = (r: Tally) => t("{games} Partien, {score} der Punkte", { games: r.games, score: pc(r.score_pct) });
const ALL_PLAYERS = (): Link => ({ label: t("Alle Gegner"), route: { view: "players", tab: "alle" } });

/**
 * One friend or opponent: the record against them, by colour and opening, the
 * last games, and what to expect from them. A named colour or period narrows it.
 */
function person(pr: Person, d: ChatData, u: Understood): Part {
  const games = u.period ? d.games.filter((g) => inDateFilter(g, u.period!)) : d.games;
  const f = personFacts(games, d.usernames, pr, u.color);
  const h = f.h2h;
  const span = u.period ? trFilter(u.period) : "";
  const last = h.recent[0];
  const [white, black] = f.colors;
  const known = f.openings.filter((o) => o.games >= 2 && o.score_pct !== null);
  const best = [...known].sort((a, b) => (b.score_pct as number) - (a.score_pct as number))[0];
  const worst = [...known].sort((a, b) => (a.score_pct as number) - (b.score_pct as number))[0];
  const exp = last?.rating_a && last.rating_b ? expectedPct(last.rating_a, last.rating_b) : null;
  const usual = (list: Tally[]) => list[0] && list[0].games >= 2 && list[0];
  const theirWhite = usual(f.theirs.white);
  const theirBlack = usual(f.theirs.black);
  const tips = keep<string>([
    white.games && black.games && Math.abs((white.score_pct ?? 0) - (black.score_pct ?? 0)) >= 25 && white.games + black.games >= MIN_PERSON_GAMES
      ? (white.score_pct ?? 0) > (black.score_pct ?? 0)
        ? t("Mit Weiß läuft es gegen {name} deutlich besser als mit Schwarz.", { name: pr.name })
        : t("Mit Schwarz läuft es gegen {name} deutlich besser als mit Weiß.", { name: pr.name })
      : "",
    best && (best.score_pct as number) >= 60 && t("„{opening}“ liegt dir gegen {name}: {score} aus {n} Partien. Bleib dabei.", { opening: openingLabel(best.label), name: pr.name, score: pc(best.score_pct), n: best.games }),
    worst && worst !== best && (worst.score_pct as number) <= 40 && t("In „{opening}“ holst du gegen {name} nur {score} aus {n} Partien. Da lohnt sich Vorbereitung.", { opening: openingLabel(worst.label), name: pr.name, score: pc(worst.score_pct), n: worst.games }),
    theirWhite && t("Mit Weiß spielt {name} am häufigsten {opening} ({n} von {all} Partien mit Weiß).", { name: pr.name, opening: openingLabel(theirWhite.label), n: theirWhite.games, all: f.theirs.white.reduce((sum, r) => sum + r.games, 0) }),
    theirBlack && t("Mit Schwarz antwortet {name} am häufigsten mit {opening} ({n} von {all} Partien mit Schwarz).", { name: pr.name, opening: openingLabel(theirBlack.label), n: theirBlack.games, all: f.theirs.black.reduce((sum, r) => sum + r.games, 0) }),
    (theirWhite || theirBlack) && t("Schau dir genau diese Linien vorher in deinem Eröffnungsbaum an."),
  ]);
  // "Und mit Weiß?": that colour first, with what the person answers with the other one.
  const mine = u.color ? (u.color === "white" ? white : black) : null;
  const answers = u.color ? usual(u.color === "white" ? f.theirs.black : f.theirs.white) : null;
  const page: Link = pr.playerId ? { label: t("Zur Spielerseite"), route: { view: "players", playerId: pr.playerId } } : ALL_PLAYERS();
  return {
    mood: h.score_pct !== null && h.score_pct >= 50 ? "happy" : "think",
    general: true,
    person: pr.name,
    paras: keep([
      span && t("Zeitraum: {period}.", { period: span }),
      mine &&
        (mine.games
          ? t("Mit {color} gegen {name}: {n} Partien, {score} der Punkte.", { color: trColor(u.color!), name: pr.name, n: mine.games, score: pc(mine.score_pct) })
          : t("Mit {color} hast du gegen {name} noch nicht gespielt.", { color: trColor(u.color!), name: pr.name })),
      mine && answers && t("{name} spielt mit {color} am häufigsten {opening} ({n} Partien).", { name: pr.name, color: trColor(u.color === "white" ? "black" : "white"), opening: openingLabel(answers.label), n: answers.games }),
      h.games
        ? t("Gegen {name} hast du {n} Partien gespielt: {wdl}. Das sind {score} der Punkte.", { name: pr.name, n: h.games, wdl: wdl(h), score: pc(h.score_pct) })
        : t("Gegen {name} habe ich auf diesem Gerät noch keine Partie von dir gefunden.", { name: pr.name }),
      white.games > 0 && black.games > 0 && t("Mit Weiß holst du {w} der Punkte ({nw} Partien), mit Schwarz {b} ({nb}).", { w: pc(white.score_pct), nw: white.games, b: pc(black.score_pct), nb: black.games }),
      exp !== null && t("Bei der letzten Partie hattest du {me}, {name} {them}. Nach Wertung wären für dich {exp} der Punkte zu erwarten.", { me: last.rating_a!, name: pr.name, them: last.rating_b!, exp: pc(exp) }),
      h.games > 0 && h.games < MIN_PERSON_GAMES && t("Bei so wenigen Partien ist das nur ein erster Eindruck."),
      tips.length > 0 && t("Meine Tipps gegen {name}:", { name: pr.name }),
    ]),
    points: tips.map((text) => ({ text })),
    tail: h.recent.length ? [t("Eure letzten Partien:"), ...h.recent.slice(0, 4).map((g) => join(`${g.date}:`, t("mit {color} {result}", { color: trColor(g.color), result: resultWord(g.score) }), g.opening && `(${openingLabel(family(g.opening))})`))] : [],
    links: keep([last && { label: t("Letzte Partie ansehen"), route: { view: "analysis", gameId: last.id } }, page]),
    more: ["rivals", "friends", "opponents"],
    basis: span
      ? t("Grundlage: deine Partien gegen {name} im Zeitraum „{period}“ auf diesem Gerät, Bots nicht mitgezählt.", { name: pr.name, period: span })
      : t("Grundlage: alle Partien gegen {name} auf diesem Gerät, Bots nicht mitgezählt.", { name: pr.name }),
  };
}

const family = (opening: string) => opening.split(":")[0].trim();

/** A short name fits several people: she asks which one, each a question to tap. */
function whichPerson(list: Person[]): Part {
  return {
    mood: "think",
    general: true,
    paras: [t("Da passen mehrere Namen. Wen meinst du?")],
    asks: list.map((p) => t("Wie spiele ich gegen {name}?", { name: p.name })),
    tail: [t("Du kannst auch einfach den ganzen Namen schreiben.")],
  };
}

function losses(d: ChatData): Part {
  const list = results(d.games, d.usernames, d.date);
  const lost = list.filter((r) => r.score === 0).slice(0, 5);
  if (!list.length) return {};
  if (!lost.length) return { mood: "wow", general: true, paras: [t("Im Zeitraum „{period}“ hast du keine Partie verloren. Stark!", { period: d.period })], more: ["runs", "form"] };
  const who = new Map<string, number>();
  for (const r of list.filter((x) => x.score === 0)) who.set(r.opponent, (who.get(r.opponent) ?? 0) + 1);
  const [often, times] = [...who].sort((a, b) => b[1] - a[1])[0];
  return {
    mood: "think",
    general: true,
    paras: [t("Deine letzten Niederlagen:")],
    points: lost.map((r) => ({ head: r.date, text: join(t("gegen {opp}{elo} mit {color}", { opp: r.opponent, elo: r.rating ? ` (${r.rating})` : "", color: trColor(r.color) }), r.opening && `(${openingLabel(r.opening)})`) })),
    tail: keep([times >= 2 && t("Am öftesten verloren hast du gegen {name}: {n}-mal. Frag mich nach diesem Namen, dann bekommst du Tipps.", { name: often, n: times })]),
    links: [{ label: t("Letzte Niederlage ansehen"), route: { view: "analysis", gameId: lost[0].id } }, PAGE.games()],
    more: ["errors", "rivals", "runs"],
    basis: t("Grundlage: {period}, {n} Partien, Bots nicht mitgezählt.", { period: d.period, n: list.length }),
  };
}

function runsOf(d: ChatData): Part {
  const list = results(d.games, d.usernames, d.date);
  if (!list.length) return {};
  const r = runs(list);
  return {
    mood: r.now.win && r.now.n >= 3 ? "wow" : "happy",
    general: true,
    paras: keep([
      r.wins.n > 0 ? t("Deine längste Siegesserie: {n} Siege am Stück, bis zum {date}.", { n: r.wins.n, date: r.wins.until }) : t("Im Zeitraum hast du noch keine Partie gewonnen."),
      r.losses.n > 1 && t("Die längste Pechsträhne waren {n} Niederlagen in Folge, bis zum {date}.", { n: r.losses.n, date: r.losses.until }),
      r.now.n > 1 && (r.now.win ? t("Gerade läuft es: Deine letzten {n} Partien hast du alle gewonnen.", { n: r.now.n }) : t("Deine letzten {n} Partien hast du verloren. Eine kurze Pause oder ein paar Puzzles helfen oft mehr als die nächste Partie.", { n: r.now.n })),
    ]),
    links: [PAGE.games()],
    more: ["when", "form", "losses"],
    basis: t("Grundlage: {period}, {n} Partien, Bots nicht mitgezählt.", { period: d.period, n: list.length }),
  };
}

function rivals(d: ChatData): Part {
  const list = frequentOpponents(withoutBots(d.games), d.usernames, [], 2);
  if (!list.length) return {};
  const steady = list.filter((o) => o.games >= MIN_PERSON_GAMES && o.score_pct !== null);
  const nemesis = [...steady].sort((a, b) => (a.score_pct as number) - (b.score_pct as number))[0];
  const favourite = [...steady].sort((a, b) => (b.score_pct as number) - (a.score_pct as number))[0];
  const top = list[0];
  return {
    mood: "happy",
    general: true,
    paras: keep([
      t("Am häufigsten spielst du gegen {name}: {n} Partien, {score} der Punkte.", { name: top.username, n: top.games, score: pc(top.score_pct) }),
      nemesis && (nemesis.score_pct as number) < 40 && t("Dein Angstgegner ist {name}: nur {score} aus {n} Partien.", { name: nemesis.username, score: pc(nemesis.score_pct), n: nemesis.games }),
      favourite && favourite !== nemesis && (favourite.score_pct as number) > 60 && t("Am liebsten triffst du auf {name}: {score} aus {n} Partien.", { name: favourite.username, score: pc(favourite.score_pct), n: favourite.games }),
    ]),
    points: list.slice(0, 6).map((o) => ({ head: o.username, text: t("{games} Partien, {score} der Punkte", { games: o.games, score: pc(o.score_pct) }) })),
    tail: [t("Frag mich nach einem Namen, zum Beispiel: „Wie spiele ich gegen {name}?“", { name: top.username })],
    links: [ALL_PLAYERS()],
    more: ["friends", "opponents", "liga"],
    basis: t("Grundlage: alle Partien auf diesem Gerät, Bots nicht mitgezählt."),
  };
}

function friends(d: ChatData): Part {
  const list = d.players.filter((p) => p.friend && !p.hidden);
  const players: Link = { label: t("Zur Liga"), route: { view: "players" } };
  if (!list.length) return { mood: "happy", general: true, paras: [t("Du hast noch keine Freunde hinzugefügt. Auf der Spielerseite trägst du sie mit ihrem Namen bei Chess.com oder Lichess ein, dann vergleiche ich euch.")], links: [players] };
  const rows = list.map((p) => ({ p, h: headToHead(withoutBots(d.games), d.usernames, playerUsernames(p)) })).sort((a, b) => b.h.games - a.h.games);
  const played = rows.filter((r) => r.h.games > 0);
  return {
    mood: "happy",
    general: true,
    paras: [played.length ? t("Deine direkten Duelle mit deinen Freunden, wer am öftesten gegen dich spielt zuerst:") : t("Gegen deine Freunde hast du noch keine Partie gespielt. Fordere doch mal jemanden heraus!")],
    points: rows.map(({ p, h }) => ({ head: p.name, text: h.games ? join(`${tallyText({ label: "", games: h.games, score_pct: h.score_pct })}.`, wdl(h)) : t("noch keine Partie gegeneinander") })),
    tail: keep([d.liga && t("Diese Woche in der Liga: {title}.", { title: d.liga.title }), played[0] && t("Frag mich nach einem Namen, dann bekommst du Tipps gegen diese Person.")]),
    links: [players],
    more: ["liga", "rivals", "opponents"],
  };
}

function finish(p: PlayerProfile): Part {
  const st = p.statistics as Dict;
  const sorted = (c: Dict | undefined) => Object.entries((c ?? {}) as Record<string, number>).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  const label = (k: string) => TERMINATION_LABELS[k] ?? k;
  const list = (rows: [string, number][]) => rows.map(([k, n]) => `${label(k)} ${n}`).join(", ");
  const [win, loss, draw] = [sorted(st.win_term_counts), sorted(st.loss_term_counts), sorted(st.draw_term_counts)];
  if (!win.length && !loss.length && !draw.length) return {};
  const lossAll = loss.reduce((s, [, n]) => s + n, 0);
  const onTime = loss.find(([k]) => k === "Time")?.[1] ?? 0;
  return {
    mood: "happy",
    paras: [t("So enden deine Partien:")],
    points: keep([win.length > 0 && { head: t("Siege durch"), text: list(win) }, loss.length > 0 && { head: t("Niederlagen durch"), text: list(loss) }, draw.length > 0 && { head: t("Remis durch"), text: list(draw) }]),
    tail: keep([
      lossAll >= 5 && onTime / lossAll >= 0.25 && t("{share} deiner Niederlagen kommen durch die Uhr. Da verschenkst du Punkte, die du am Brett vielleicht schon hattest.", { share: pc((onTime / lossAll) * 100) }),
    ]),
    links: [PAGE.stats()],
    more: ["time", "conversion", "speed"],
  };
}

const LOCAL = () => t("Ich rechne alles hier in deinem Browser aus. Deine Fragen und meine Antworten werden nirgendwohin gesendet, es steckt kein fremder KI-Dienst dahinter. Unser Gespräch bleibt nur auf diesem Gerät gespeichert, bis du es löschst.");

function data(p: PlayerProfile, d: ChatData): Part {
  return {
    mood: "happy",
    general: true,
    paras: [
      t("Ich kenne deine Partien für {names}: {n} im Zeitraum „{period}“, {a} davon mit der Engine analysiert.", { names: p.usernames.join(", "), n: p.total_games, period: d.period, a: p.analyzed_games }),
      t("Daraus lese ich Ergebnisse, Zugqualität, Eröffnungen, Fehlermuster, Bedenkzeit und Wertung. Dazu kommen deine Ziele, dein Trainingsstand, deine Serie und die Liga mit deinen Freunden."),
      t("Einen anderen Zeitraum sagst du mir einfach, etwa „in den letzten 30 Tagen“ oder „dieses Jahr“."),
      LOCAL(),
    ],
    links: [PAGE.games()],
    more: ["privacy", "overview", "help"],
  };
}

const simple = (mood: Mood, paras: string[], more: TopicId[] = [...STARTERS], links: Link[] = []): Part => ({ mood, paras, more, links });

// ---------- putting it together ----------

/** Topics that need engine-analysed games. */
const NEEDS_ANALYSIS: readonly TopicId[] = ["weaknesses", "strengths", "errors", "blunders", "phases", "tactics", "conversion", "style", "highlights"];
/** Topics that need at least the player's games. */
const NEEDS_GAMES: readonly TopicId[] = [...NEEDS_ANALYSIS, "overview", "openings", "time", "rating", "form", "lastGame", "colors", "when", "speed", "opponents", "data", "finish", "rivals", "losses", "runs"];

function answer(u: Understood, question: string, d: ChatData, ctx: ChatContext): Part {
  const p = d.profile;
  const topic = u.topic;
  const b = (p?.breakdowns ?? {}) as Record<string, Dict[]>;
  // A friend or opponent named by name: the question is about them, whatever else it asks.
  const list = people(d.players, d.games, d.usernames);
  const named = question ? findPeople(question, list, !topic || u.follow) : [];
  if (named.length > 1) return whichPerson(named);
  // No name: "und mit Weiß?" goes on with the person just answered about, "gegen ihn" with the last one named.
  const back = (u.follow && ctx.last) || (u.back && ctx.earlier) || null;
  const who = named[0] ?? (back ? list.find((x) => x.name === back) : undefined);
  if (who) return person(who, d, u);
  // A named opening beats the general topic it would fall under.
  if (question && (!topic || topic === "openings" || topic === "who")) {
    const own = p?.openings ? findOpening(question, [...p.openings.white, ...p.openings.black], (o) => [o.name, openingLabel(o.name)]) : null;
    if (own) return oneOpening(own.name, own);
    const known = findOpening(question, Object.keys(OPENINGS_DE).map((name) => ({ name, games: 0 })), (o) => [o.name, OPENINGS_DE[o.name]]);
    if (known && loreFor(known.name)) return oneOpening(known.name, null);
  }
  if (!topic) return {};
  if (NEEDS_GAMES.includes(topic)) {
    if (!p || !p.total_games) return simple("happy", [t("Dafür brauche ich deine Partien. Hol sie von Chess.com oder Lichess, das dauert nur einen Moment.")], ["help"], [PAGE.importGames()]);
    if (NEEDS_ANALYSIS.includes(topic) && p.is_empty) return simple("think", [t("Dafür müssen deine Partien erst mit der Engine analysiert sein. Die Analyse läuft im Hintergrund; auf der Partienseite siehst du, wie weit sie ist.")], ["rating", "openings", "colors"], [PAGE.games()]);
  }
  switch (topic) {
    case "overview":
      return overview(p!, d);
    case "weaknesses":
      return weaknesses(p!);
    case "strengths":
      return strengths(p!);
    case "errors":
      return errors(p!);
    case "blunders":
      return blunders(p!, d);
    case "openings":
      return openings(p!, u);
    case "phases":
      return phases(p!, u);
    case "time":
      return time(p!);
    case "rating":
      return rating(p!);
    case "form":
      return form(p!, d);
    case "style":
      return style(p!);
    case "training":
      return p ? training(p, d) : simple("happy", [t("Training aus deinen eigenen Fehlern gibt es, sobald Partien da sind. Puzzles und die Endspiel-Schule gehen sofort.")], ["help"], [PAGE.training(), PAGE.importGames()]);
    case "goals":
      return goals(p, d);
    case "liga":
      return liga(d);
    case "lastGame":
      return lastGame(p!);
    case "highlights":
      return highlights(p!);
    case "colors":
      return groups(b.color, t("So läuft es mit den beiden Farben:"), ["openings", "phases", "opponents"]);
    case "speed":
      return groups(b.speed, t("So läuft es in den Bedenkzeiten:"), ["time", "rating", "when"]);
    case "opponents":
      return groups(b.opponent, t("So spielst du je nach Stärke des Gegners:"), ["rating", "conversion", "liga"]);
    case "rivals":
      return rivals(d);
    case "losses":
      return losses(d);
    case "runs":
      return runsOf(d);
    case "friends":
      return friends(d);
    case "finish":
      return finish(p!);
    case "tactics":
      return tactics(p!);
    case "conversion":
      return conversion(p!);
    case "when":
      return when(p!);
    case "streak":
      return streak(d);
    case "data":
      return data(p!, d);
    case "privacy":
      return simple("happy", [LOCAL(), t("Deine Partien liegen auf diesem Gerät. Nur wenn du ein Konto hast, werden sie wie bisher zusätzlich online gesichert, damit du sie auf anderen Geräten wiederfindest. Mit dem Chat hat das nichts zu tun.")], ["data", "help"], [PAGE.privacy()]);
    case "import":
      return simple("happy", [t("Neue Partien holst du auf der Partienseite: Namen bei Chess.com oder Lichess eingeben oder eine PGN-Datei laden. Danach analysiert die Engine sie von selbst.")], ["data", "overview"], [PAGE.importGames()]);
    case "tour":
      return simple("happy", [t("Gern. Im Rundgang zeige ich dir jeden Bereich in ein paar Schritten. Und auf jeder Seite erkläre ich dir über „Erklären“ genau diese Seite.")], ["help"], [{ label: t("Rundgang starten"), show: { kind: "tour" } }]);
    case "help":
      return simple("happy", [t("Frag mich alles über dein Schach, in deinen eigenen Worten. Ich antworte aus deinen Partien: Stärken und Schwächen, Fehlermuster, Eröffnungen (auch einzelne, etwa „Wie läuft mein Sizilianisch?“), Partiephasen, Bedenkzeit, Wertung, Form, Spielstil, Training, Ziele, Liga und deine letzte Partie."), t("Ich kenne auch deine Gegner und Freunde: Frag mit dem Namen, etwa „Wie spiele ich gegen Max?“, dann bekommst du eure Bilanz, die letzten Partien und Tipps."), t("Ein paar Beispiele zum Antippen:")], ["overview", "weaknesses", "errors", "openings", "form", "training", "rivals", "finish"]);
    case "who":
      return simple("happy", [t("Ich bin Lucena, deine Trainerin bei {BRAND}. Benannt bin ich nach Luis Ramírez de Lucena, der um 1497 eines der ersten gedruckten Schachbücher schrieb.", { BRAND }), t("Ich bin ein Programm, kein Mensch: Ich lese deine analysierten Partien und erkläre dir, was die Zahlen bedeuten.")], ["help", "privacy"]);
    case "thanks":
      return simple("wow", [t("Gern! Wenn du noch etwas wissen willst, frag einfach.")]);
    case "hello":
      return simple("happy", [d.name ? t("Hallo {name}! Was möchtest du über dein Schach wissen?", { name: d.name }) : t("Hallo! Was möchtest du über dein Schach wissen?")]);
  }
}

/** Lucena's answer to an understood question (`question` is the text as typed, "" for a tapped chip). */
export function reply(u: Understood, question: string, d: ChatData, ctx: ChatContext = NO_CONTEXT): Reply {
  const part = answer(u, question, d, ctx);
  const p = d.profile;
  const withData = !part.general && Boolean(p?.total_games) && (Boolean(u.topic && NEEDS_GAMES.includes(u.topic)) || Boolean(part.points?.length && u.topic !== "help"));
  if (!part.paras?.length && !part.points?.length) {
    // Nothing recognised, or a topic without data for it: say so and offer what she can answer.
    return {
      mood: "think",
      paras: [u.topic ? t("Dazu habe ich in deinen Partien noch zu wenig gefunden. Frag mich gern etwas anderes:") : t("Das habe ich nicht sicher verstanden. Ich kenne mich mit deinem Schach aus: Meinst du vielleicht eine dieser Fragen?")],
      points: [],
      tail: [],
      links: [],
      more: u.others.length ? [...u.others, ...STARTERS.filter((s) => !u.others.includes(s))].slice(0, 6) : [...STARTERS],
      basis: "",
    };
  }
  return {
    mood: part.mood ?? "happy",
    paras: part.paras ?? [],
    points: part.points ?? [],
    tail: part.tail ?? [],
    links: part.links ?? [],
    more: [...new Set([...u.others, ...(part.more ?? [])])].filter((m) => m !== u.topic).slice(0, 4),
    basis: part.basis ?? (withData && p ? t("Grundlage: {period}, {n} Partien, {a} davon analysiert.", { period: d.period, n: p.total_games, a: p.analyzed_games }) : ""),
    ...(part.asks?.length ? { asks: part.asks } : {}),
    ...(part.person ? { person: part.person } : {}),
  };
}
