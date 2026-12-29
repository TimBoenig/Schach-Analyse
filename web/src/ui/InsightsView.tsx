import {
  type PlayerProfile,
  type GameTypeStat,
  type MoveBucket,
  type PrecisionStats,
  rateReadout,
  type ScoreBucket,
  scoreReadout,
  type ScoreStat,
} from "../domain/profile";
import { MIN_BUCKET_MOVES, MIN_GROUP_GAMES } from "../domain/profile/evidence";
import { AreaChart, BarList, ColumnChart, StackBar } from "./charts";
import type { BarRow, Column } from "./charts";
import { CountUp, Foot, Hero, HeroStat, WdlBar } from "./kit";
import { balanceText } from "./labels";
import type { StoredGame } from "../domain/types";
import { ConditionFinder } from "./stats/Lab";
import { Readable } from "./stats/Readable";
import { ResultsBlock } from "./stats/Results";
import { Tile } from "./stats/Tile";
import { type InsightsSection, Section, SectionHead, sectionOf } from "./StatsLayout";
import { useNarrow } from "./useNarrow";
import { t, tj, dec } from "../i18n";

// Buckets below these sizes are drawn faint: the numbers are real but too thin
// for conclusions (the same limits the findings use).
const MIN_GAMES = MIN_GROUP_GAMES;
const MIN_MOVES = MIN_BUCKET_MOVES;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "± 12" for a 95 % margin, shown next to a sample size so thin numbers read as such. */
const pm = (margin: number | null) => (margin !== null ? ` · ±${Math.round(margin)}` : "");

function scoreColumns(buckets: (ScoreBucket | ScoreStat)[]): Column[] {
  return buckets.map((b) => ({
    label: b.label.split(" (")[0],
    value: b.games ? b.score_pct : null,
    valueText: b.score_pct !== null && b.games ? `${Math.round(b.score_pct)} %` : undefined,
    sub: `${plural(b.games, t("Partie"), t("Partien"))}${pm(b.margin)}`,
    faint: b.games < MIN_GAMES,
  }));
}

/** Score buckets as horizontal bars against the overall score (easier to compare than lone columns). */
function scoreRows(buckets: (ScoreBucket | ScoreStat)[], overall: number): BarRow[] {
  return buckets
    .filter((b) => b.games > 0)
    .map((b) => ({
      label: b.label.split(" (")[0],
      value: b.score_pct,
      reference: overall,
      valueText: b.score_pct !== null ? `${Math.round(b.score_pct)} %` : "–",
      note: `${plural(b.games, t("Partie"), t("Partien"))}${pm(b.margin)}`,
      faint: b.games < MIN_GAMES,
    }));
}

const signed = (v: number, digits = 1) => `${v > 0 ? "+" : v < 0 ? "−" : "±"}${Math.abs(v).toFixed(digits).replace(".", dec())}`;

function typeRows(types: GameTypeStat[], overall: number): BarRow[] {
  return types.map((tk) => ({
    label: tk.label,
    value: tk.score_pct,
    reference: overall,
    valueText: tk.score_pct !== null ? `${Math.round(tk.score_pct)} %` : "–",
    note: `${plural(tk.games, t("Partie"), t("Partien"))}${pm(tk.margin)}${tk.accuracy !== null ? t(" · Genauigkeit {0} %", { 0: Math.round(tk.accuracy) }) : ""}${tk.description ? ` · ${tk.description}` : ""}`,
    faint: tk.games < MIN_GAMES,
  }));
}

/** Bars with their short label, as the sentence under the chart names them. */
const named = <T extends { label: string }>(bars: T[]): T[] => bars.map((b) => ({ ...b, label: b.label.split(" (")[0] }));

/** Score against the Elo expectation, game curve, consistency and turnarounds, as separate tiles for the sections. */
function precisionTiles(p: PrecisionStats, scoreBars: (buckets: (ScoreBucket | ScoreStat)[]) => preact.ComponentChildren) {
  const ratingRows: BarRow[] = p.by_rating_diff
    .filter((b) => b.games > 0)
    .map((b) => ({
      label: b.label,
      value: b.score_pct,
      reference: b.expected_pct,
      valueText: b.score_pct !== null ? `${Math.round(b.score_pct)} %` : "–",
      note: t("{plural}{pm} · erwartet {2} %{3}", { plural: plural(b.games, t("Partie"), t("Partien")), pm: pm(b.margin), 2: b.expected_pct !== null ? Math.round(b.expected_pct) : "–", 3: b.avg_diff !== null ? t(" · Ø {0}{avg_diff} Elo", { 0: b.avg_diff > 0 ? "+" : "", avg_diff: b.avg_diff }) : "" }),
      color: b.score_pct !== null && b.expected_pct !== null ? (b.score_pct >= b.expected_pct ? "var(--win)" : "var(--loss)") : undefined,
      faint: b.games < MIN_GAMES,
    }));
  const curve = p.curve.map((c) => ({ label: String(c.move), value: c.avg_wp, detail: t("Zug {move} · {plural}", { move: c.move, plural: plural(c.games, t("Partie"), t("Partien")) }) }));
  const s = p.spread;
  const tk = p.turnarounds;
  const resultRows: BarRow[] = s.by_result
    .filter((r) => r.games > 0)
    .map((r) => ({
      label: r.label,
      value: r.accuracy,
      valueText: r.accuracy !== null ? `${r.accuracy.toFixed(1).replace(".", dec())} %` : "–",
      note: plural(r.games, t("Partie"), t("Partien")),
      color: r.key === "win" ? "var(--win)" : r.key === "loss" ? "var(--loss)" : "var(--draw)",
      faint: r.games < MIN_GAMES,
    }));
  return {
    expectation: (
      <Tile
        title={t("Gegen die Erwartung")}
        sub={p.vs_expectation !== null ? t("{signed} Prozentpunkte gegenüber der Elo-Erwartung", { signed: signed(p.vs_expectation) }) : t("braucht Wertungen")}
        span={6}
      >
        {ratingRows.length ? (
          <>
            <BarList rows={ratingRows} referenceLabel={t("Elo-Erwartung")} />
            <Foot>
              
              {t("Grün: mehr Punkte, als die Wertungsdifferenz erwarten lässt. Aus {n} mit beiden Wertungen.", { n: plural(p.rated_games, t("Partie"), t("Partien")) })}
            </Foot>
          </>
        ) : (
          <p class="muted small">{t("Deine Partien enthalten keine Wertungen beider Spieler.")}</p>
        )}
      </Tile>
    ),
    curve: (
      <Tile title={t("Wo deine Partien kippen")} sub={t("Ø Gewinnchance nach Zug")} span={6}>
        <AreaChart points={curve} format={(v) => `${Math.round(v)} %`} domain={[0, 100]} reference={{ value: 50, label: t("Ausgeglichen") }} />
        <Foot>{t("Mittelwert über alle noch laufenden Partien, aus deiner Sicht. Fällt die Kurve, verlierst du in dieser Phase Boden.")}</Foot>
      </Tile>
    ),
    consistency: (
      <Tile title={t("Konstanz")} sub={s.stdev !== null ? t("Streuung ±{0} Punkte", { 0: s.stdev.toFixed(1).replace(".", dec()) }) : undefined} span={6}>
        <ColumnChart columns={s.histogram.map((h) => ({ label: h.label, value: h.games }))} format={(v) => String(v)} height={150} />
        {s.median !== null && (
          <p class="small tile-foot">
            
            {tj("Median {x}, die mittlere Hälfte deiner Partien liegt zwischen {n} und {n2} %.", { x: <strong>{s.median.toFixed(1).replace(".", dec())} %</strong>, n: (s.p25 ?? 0).toFixed(0), n2: (s.p75 ?? 0).toFixed(0) })}</p>
        )}
      </Tile>
    ),
    byResult: (
      <Tile title={t("Genauigkeit nach Ergebnis")} sub={t("Durchschnitt")} span={6}>
        <BarList rows={resultRows} />
        <Foot>{t("Ein kleiner Abstand zwischen Sieg und Niederlage heißt: Einzelne Patzer entscheiden deine Partien.")}</Foot>
      </Tile>
    ),
    turnarounds: (
      <Tile title={t("Wendepunkte")} sub={t("ab 75 % Gewinnchance")} span={6}>
        {tk.winning > 0 && (
          <>
            <h4>{t("Aus {n}", { n: plural(tk.winning, t("gewonnener Stellung"), t("gewonnenen Stellungen")) })}</h4>
            <StackBar
              segments={[
                { label: t("Gewonnen"), value: tk.converted, color: "var(--win)" },
                { label: t("Remis"), value: tk.drawn_from_winning, color: "var(--draw)" },
                { label: t("Verloren"), value: tk.lost_from_winning, color: "var(--loss)" },
              ]}
            />
          </>
        )}
        {tk.losing > 0 && (
          <>
            <h4>{t("Aus {n}", { n: plural(tk.losing, t("verlorener Stellung"), t("verlorenen Stellungen")) })}</h4>
            <StackBar
              segments={[
                { label: t("Noch gewonnen"), value: tk.won_from_losing, color: "var(--win)" },
                { label: t("Gerettet (Remis)"), value: tk.saved - tk.won_from_losing, color: "var(--draw)" },
                { label: t("Verloren"), value: tk.losing - tk.saved, color: "var(--loss)" },
              ]}
            />
          </>
        )}
        {!tk.winning && !tk.losing && <p class="muted small">{t("Noch keine klar entschiedenen Stellungen.")}</p>}
      </Tile>
    ),
    length: (
      <Tile title={t("Nach Partielänge")} sub={t("Punkte-Quote")} span={6}>
        {scoreBars(p.by_length)}
      </Tile>
    ),
    color: (
      <Tile title={t("Nach Farbe")} sub={t("Punkte-Quote")} span={6}>
        {scoreBars(p.by_color)}
        <Foot>{t("± ist der 95-%-Bereich: So weit kann die Quote allein durch Zufall schwanken. Mehr Partien machen ihn kleiner.")}</Foot>
      </Tile>
    ),
  };
}

const de1 = (v: number) => v.toFixed(1).replace(".", dec());
const errorMax = (rows: BarRow[]) => Math.max(5, ...rows.map((r) => r.value ?? 0)) * 1.1;

function errorRows(buckets: MoveBucket[]): BarRow[] {
  return buckets
    .filter((b) => b.moves > 0)
    .map((b) => ({
      label: b.label,
      value: b.per100,
      valueText: b.per100 !== null ? t("{de1} je 100", { de1: de1(b.per100) }) : "–",
      note: `${plural(b.errors, t("Fehler"), t("Fehler"))} in ${plural(b.moves, t("Zug"), t("Zügen"))}`,
      faint: b.moves < MIN_MOVES,
    }));
}

/** Ergebnisse part of the Statistik page below the results block: opponents, game flow and habits, as grid children. */
export function InsightsBody({ profile, games, usernames }: { profile: PlayerProfile; games: StoredGame[]; usernames: string[] }) {
  const narrow = useNarrow();
  const d = profile.deep;
  if (!d) return null;

  const overall = profile.overview.score_pct as number;
  const o = profile.overview;
  const rc = profile.rating;
  const expDiff = rc && rc.expected_score !== null ? rc.score - rc.expected_score : null;
  const scoreRef = { value: overall, label: t("Dein Schnitt {0} %", { 0: Math.round(overall) }) };
  const afterPlayed = d.after_result.filter((b) => b.games > 0);
  const afterRows: BarRow[] = afterPlayed.map((b) => ({
      label: b.label,
      value: b.score_pct,
      reference: overall,
      valueText: b.score_pct !== null ? `${Math.round(b.score_pct)} %` : "–",
      note: `${plural(b.games, t("Partie"), t("Partien"))}${b.avg_accuracy ? t(" · Genauigkeit {0} %", { 0: Math.round(b.avg_accuracy) }) : ""}`,
    faint: b.games < MIN_GAMES,
  }));
  const timed = d.by_daytime.reduce((s, b) => s + b.games, 0);
  const thinkCols: Column[] = d.by_think_time.map((b) => ({
    label: b.label,
    value: b.per100,
    valueText: b.per100 !== null ? de1(b.per100) : undefined,
    sub: plural(b.moves, t("Zug"), t("Züge")),
    faint: b.moves < MIN_MOVES,
  }));
  const clocked = d.by_think_time.some((b) => b.moves > 0);
  const pressure = [...d.time_trouble, ...d.after_book].filter((b) => b.moves > 0);
  const pressureRows = errorRows(pressure);
  // Two splits share the card, clock and theory: each is judged on its own pair,
  // because "in Zeitnot" against "right after theory" compares nothing.
  const sayPressure = (i: number | null) => {
    if (i !== null) return rateReadout(pressure, i);
    const found = [d.time_trouble, d.after_book].map((pair) => rateReadout(pair, null));
    return found.find((r) => r?.tone) ?? found.find(Boolean) ?? null;
  };

  const sec = (id: InsightsSection) => sectionOf("insights", id);
  const total = { games: o.games, score_pct: overall };
  // Seven weekdays as columns leave no room for "32 Partien · ±16" under each
  // on a phone; there the same buckets are rows with the note beside them.
  const scoreChart = (buckets: (ScoreBucket | ScoreStat)[], rows = narrow) => {
    const shown = rows ? buckets.filter((b) => b.games > 0) : buckets;
    return (
      <Readable say={(i) => scoreReadout(named(shown), total, i)}>
        {(picked, onPick) =>
          rows ? (
            <BarList rows={scoreRows(shown, overall)} referenceLabel={t("Dein Schnitt")} picked={picked} onPick={onPick} />
          ) : (
            <ColumnChart columns={scoreColumns(shown)} max={100} reference={scoreRef} picked={picked} onPick={onPick} />
          )
        }
      </Readable>
    );
  };
  // Said once per chapter, not under every chart.
  const tapHint = <p class="span-12 muted small st-hint">{t("Tippe einen Balken an, um mehr zu erfahren.")}</p>;
  const pt = precisionTiles(d.precision, (buckets) => scoreChart(buckets, true));

  return (
    <>
        <SectionHead section={sec("blick")} quiet />
        <Hero
          kicker={t("Ergebnisse · {plural}", { plural: plural(o.games, t("Partie"), t("Partien")) })}
          title={
            <>
              
              {t("Du holst")} <CountUp value={overall} format={(v) => `${Math.round(v)}\u00a0%`} />  {t("der Punkte")}
            </>
          }
          sub={
            <>
              {t("{balanceText}{n}", { balanceText: balanceText(o.wins, o.draws, o.losses), n: expDiff !== null && Math.abs(expDiff) >= 0.5
                ? (expDiff > 0 ? t(" · {de1} Punkte mehr, als deine Wertung erwarten lässt", { de1: de1(Math.abs(expDiff)) }) : t(" · {de1} Punkte weniger, als deine Wertung erwarten lässt", { de1: de1(Math.abs(expDiff)) }))
                : expDiff !== null
                  ? t(" · genau so viele Punkte, wie deine Wertung erwarten lässt")
                  : "" })}
            </>
          }
          aside={
            rc?.performance ? (
              <HeroStat big={<CountUp value={rc.performance} />} label={t("Performance")} sub={t("so stark waren deine Ergebnisse · Wertung {rating}", { rating: rc.rating })} />
            ) : undefined
          }
        >
          <WdlBar wins={o.wins} draws={o.draws} losses={o.losses} />
        </Hero>
        <Section section={sec("resultate")} quiet>
          <ResultsBlock profile={profile} />
        </Section>
        {profile.facts.length > 0 && (
          <section class="card tile span-12">
            <ConditionFinder facts={profile.facts} games={games} usernames={usernames} />
          </section>
        )}

        <Section section={sec("ergebnisse")} quiet>
          {tapHint}
          {pt.expectation}
          <Tile title={t("Nach Partietyp")} sub={t("Punkte-Quote")} span={6}>
            {d.game_types.length ? (
              <Readable say={(i) => scoreReadout(d.game_types, total, i)}>
                {(picked, onPick) => <BarList rows={typeRows(d.game_types, overall)} referenceLabel={t("Dein Schnitt")} picked={picked} onPick={onPick} />}
              </Readable>
            ) : (
              <p class="muted small">{t("Analysiere ein paar Partien, dann erkennt die App, welche Art von Partie dir liegt.")}</p>
            )}
          </Tile>
          {pt.color}
          {pt.length}
        </Section>

        <Section section={sec("verlauf")} quiet>
          {pt.curve}
          {pt.turnarounds}
          {pt.consistency}
          {pt.byResult}
        </Section>

        <Section section={sec("gewohnheiten")} quiet>
          {tapHint}
          <Tile title={t("Bedenkzeit pro Zug")} sub={t("schwere Fehler je 100 Züge")} span={6}>
            {clocked ? (
              <Readable say={(i) => rateReadout(d.by_think_time, i)}>{(picked, onPick) => <ColumnChart columns={thinkCols} picked={picked} onPick={onPick} />}</Readable>
            ) : (
              <p class="muted small">{t("Deine Partien enthalten keine Uhrzeiten pro Zug ([%clk]).")}</p>
            )}
          </Tile>

          <Tile title={t("Unter Druck")} sub={t("schwere Fehler je 100 Züge")} span={6}>
            {pressureRows.length ? (
              <Readable say={sayPressure}>{(picked, onPick) => <BarList rows={pressureRows} max={errorMax(pressureRows)} picked={picked} onPick={onPick} />}</Readable>
            ) : (
              <p class="muted small">{t("Für Zeitnot braucht es Uhrzeiten, für die Theorie analysierte Partien.")}</p>
            )}
          </Tile>

          <Tile title={t("Tageszeit")} sub={t("Punkte-Quote")} span={6}>
            {timed ? (
              scoreChart(d.by_daytime)
            ) : (
              <p class="muted small">{t("Deine Partien enthalten keine Uhrzeit. Bei Chess.com und Lichess ist sie dabei.")}</p>
            )}
          </Tile>

          <Tile title={t("Wochentag")} sub={t("Punkte-Quote")} span={6}>
            {timed ? (
              scoreChart(d.by_weekday)
            ) : (
              <p class="muted small">{t("Deine Partien enthalten keine Uhrzeit.")}</p>
            )}
          </Tile>

          <Tile title={t("Nach dem letzten Ergebnis")} sub={t("Tilt-Check")} span={6}>
            {afterRows.length ? (
              <Readable say={(i) => scoreReadout(afterPlayed, total, i)}>{(picked, onPick) => <BarList rows={afterRows} referenceLabel={t("Dein Schnitt")} picked={picked} onPick={onPick} />}</Readable>
            ) : (
              <p class="muted small">{t("Noch keine Partien direkt hintereinander gespielt (Abstand unter zwei Stunden).")}</p>
            )}
          </Tile>

          <Tile title={t("Partie in der Serie")} sub={t("Punkte-Quote")} span={6}>
            {d.by_session_game.some((b) => b.games) ? (
              scoreChart(d.by_session_game)
            ) : (
              <p class="muted small">{t("Für Serien braucht es Partien mit Uhrzeit.")}</p>
            )}
          </Tile>
        </Section>
    </>
  );
}
