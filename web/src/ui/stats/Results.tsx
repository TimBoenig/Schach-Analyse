// Statistik > Ergebnisse: what the results themselves say, before the
// splits by opponent and time: the form of the last games, how games end and
// the balance per time control. Everything here comes from the player's own
// finished games; a count below the evidence limit is drawn faint.
import type { GameDigest, PlayerProfile } from "../../domain/profile";
import { MIN_GROUP_GAMES } from "../../domain/profile/evidence";
import { trSpeed } from "../../domain/i18n";
import { dec, t } from "../../i18n";
import { BarList } from "../charts";
import type { BarRow } from "../charts";
import { Foot, WdlBar } from "../kit";
import { navigate } from "../router";
import { Tile } from "./Tile";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const pct1 = (v: number) => v.toFixed(1).replace(".", dec());

type Counts = Record<string, number>;

/** Result letter and tone of one game, from the player's side. */
const resultOf = (g: GameDigest) => (g.score === 1 ? "win" : g.score === 0.5 ? "draw" : g.score === 0 ? "loss" : null);

/** Run of equal results at the newest end of the list, and the longest winning run in it. */
export function streaks(results: ("win" | "draw" | "loss")[]): { current: { kind: "win" | "draw" | "loss"; length: number } | null; bestWin: number } {
  let bestWin = 0;
  let run = 0;
  for (const r of results) {
    run = r === "win" ? run + 1 : 0;
    bestWin = Math.max(bestWin, run);
  }
  const last = results[results.length - 1];
  if (!last) return { current: null, bestWin };
  let length = 0;
  for (let i = results.length - 1; i >= 0 && results[i] === last; i--) length++;
  return { current: { kind: last, length }, bestWin };
}

const RESULT_LETTER = { win: t("S"), draw: t("R"), loss: t("N") } as const;
const RESULT_NAME = { win: t("Sieg"), draw: t("Remis"), loss: t("Niederlage") } as const;

function FormTile({ profile }: { profile: PlayerProfile }) {
  // Newest first in the profile; the strip reads left (old) to right (new).
  const games = profile.recent_games.filter((g) => resultOf(g)).slice(0, 30).reverse();
  if (games.length < 5) return null;
  const results = games.map((g) => resultOf(g)!);
  const { current, bestWin } = streaks(results);
  const points = results.reduce((s, r) => s + (r === "win" ? 1 : r === "draw" ? 0.5 : 0), 0);
  const formPct = (points / results.length) * 100;
  const overall = profile.overview.score_pct as number;
  const diff = formPct - overall;
  const streakText = current
    ? current.length >= 2
      ? current.kind === "win"
        ? t("{n} Siege in Folge", { n: current.length })
        : current.kind === "loss"
          ? t("{n} Niederlagen in Folge", { n: current.length })
          : t("{n} Remis in Folge", { n: current.length })
      : t("Letztes Ergebnis: {r}", { r: RESULT_NAME[current.kind] })
    : "";
  return (
    <Tile title={t("Deine Form")} sub={t("die letzten {n} Partien, rechts die neueste", { n: games.length })} span={12}>
      <div class="rs-strip" role="list">
        {games.map((g, i) => {
          const r = results[i];
          return (
            <button
              key={g.game_id}
              role="listitem"
              class={`rs-pip ${r}`}
              title={`${RESULT_NAME[r]} · ${g.opponent || "?"} · ${g.date}`}
              aria-label={`${RESULT_NAME[r]} ${g.opponent || ""} ${g.date}`}
              onClick={() => navigate({ view: "analysis", gameId: g.game_id })}
            >
              {RESULT_LETTER[r]}
            </button>
          );
        })}
      </div>
      <div class="rs-facts">
        <div>
          <strong class="tnum">{Math.round(formPct)} %</strong>
          <span class="small muted">
            {t("der Punkte zuletzt")}
            {Math.abs(diff) >= 5 && games.length >= 10 ? ` · ${diff > 0 ? t("{n} Punkte über deinem Schnitt", { n: Math.round(diff) }) : t("{n} Punkte unter deinem Schnitt", { n: Math.round(-diff) })}` : ""}
          </span>
        </div>
        {streakText && (
          <div>
            <strong>{streakText}</strong>
            <span class="small muted">{t("aktuelle Serie")}</span>
          </div>
        )}
        {bestWin >= 3 && (
          <div>
            <strong class="tnum">{bestWin}</strong>
            <span class="small muted">{t("längste Siegesserie darin")}</span>
          </div>
        )}
      </div>
    </Tile>
  );
}

const WIN_ENDINGS: Record<string, string> = {
  Checkmate: t("Du setzt Matt"),
  Resignation: t("Der Gegner gibt auf"),
  Time: t("Der Gegner überschreitet die Zeit"),
  Abandon: t("Der Gegner verlässt die Partie"),
};
const LOSS_ENDINGS: Record<string, string> = {
  Checkmate: t("Du wirst mattgesetzt"),
  Resignation: t("Du gibst auf"),
  Time: t("Deine Zeit läuft ab"),
  Abandon: t("Du verlässt die Partie"),
};
const DRAW_ENDINGS: Record<string, string> = {
  Agreement: t("Einigung"),
  "3-Fold Repetition": t("Dreifache Wiederholung"),
  Stalemate: t("Patt"),
  "Insufficient Material": t("Zu wenig Material"),
  "Insufficient vs Timeout": t("Zeitüberschreitung bei zu wenig Material"),
  "50-Move Rule": t("50-Züge-Regel"),
};

function endingRows(counts: Counts, names: Record<string, string>, color: string): BarRow[] {
  const total = Object.values(counts).reduce((s, n) => s + n, 0);
  return Object.entries(counts)
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([key, n]) => ({
      label: names[key] ?? key,
      value: (n / total) * 100,
      valueText: `${Math.round((n / total) * 100)} %`,
      note: plural(n, t("Partie"), t("Partien")),
      color,
      faint: total < MIN_GROUP_GAMES,
    }));
}

function EndingTile({ title, sub, counts, names, color, empty, foot }: { title: string; sub: string; counts: Counts; names: Record<string, string>; color: string; empty: string; foot?: string | null }) {
  const rows = endingRows(counts, names, color);
  return (
    <Tile title={title} sub={sub} span={4}>
      {rows.length ? <BarList rows={rows} /> : <p class="muted small">{empty}</p>}
      {foot && <Foot>{foot}</Foot>}
    </Tile>
  );
}

function EndingsTiles({ profile }: { profile: PlayerProfile }) {
  const s = profile.statistics;
  const win: Counts = s.win_term_counts ?? {};
  const loss: Counts = s.loss_term_counts ?? {};
  const draw: Counts = s.draw_term_counts ?? {};
  const draws = Object.values(draw).reduce((a, n) => a + n, 0);
  const losses = Object.values(loss).reduce((a, n) => a + n, 0);
  const wins = Object.values(win).reduce((a, n) => a + n, 0);
  // The clock is the one ending a player can change at once, so it earns a sentence when it costs a lot.
  const timeShare = losses >= MIN_GROUP_GAMES ? (loss.Time / losses) * 100 : 0;
  const lossFoot = timeShare >= 25 ? t("{n} % deiner Niederlagen kommen von der Uhr, nicht vom Brett. Mit mehr Zeit pro Zug oder einer kürzeren Bedenkzeit lässt sich das ändern.", { n: Math.round(timeShare) }) : null;
  const winTime = wins >= MIN_GROUP_GAMES ? (win.Time / wins) * 100 : 0;
  const winFoot = winTime >= 30 ? t("{n} % deiner Siege gewinnst du auf der Uhr: Dein Gegner steht dann oft nicht schlechter.", { n: Math.round(winTime) }) : null;
  return (
    <>
      <EndingTile title={t("Wie deine Siege enden")} sub={plural(wins, t("Sieg"), t("Siege"))} counts={win} names={WIN_ENDINGS} color="var(--win)" empty={t("Noch keine Siege in diesem Zeitraum.")} foot={winFoot} />
      <EndingTile title={t("Wie deine Niederlagen enden")} sub={plural(losses, t("Niederlage"), t("Niederlagen"))} counts={loss} names={LOSS_ENDINGS} color="var(--loss)" empty={t("Keine Niederlagen in diesem Zeitraum.")} foot={lossFoot} />
      <EndingTile
        title={t("Wie deine Remis enden")}
        sub={draws === 1 ? t("1 Remis") : t("{n} Remis", { n: draws })}
        counts={draw}
        names={DRAW_ENDINGS}
        color="var(--draw)"
        empty={t("Keine Remis in diesem Zeitraum.")}
      />
    </>
  );
}

interface FormatRow {
  name: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  avg_accuracy: number;
  time_losses: number;
}

function FormatsTile({ profile }: { profile: PlayerProfile }) {
  const formats = Object.values((profile.statistics.time_stats?.formats ?? {}) as Record<string, FormatRow>)
    .filter((f) => f.games > 0)
    .sort((a, b) => b.games - a.games);
  if (formats.length < 2) return null;
  const overall = profile.overview.score_pct as number;
  return (
    <Tile title={t("Nach Bedenkzeit im Überblick")} sub={t("Bilanz je Zeitformat")} span={12}>
      <div class="table-scroll">
        <table class="rs-table">
          <thead>
            <tr>
              <th>{t("Format")}</th>
              <th class="tnum">{t("Partien")}</th>
              <th>{t("Bilanz")}</th>
              <th class="tnum">{t("Punkte")}</th>
              <th class="tnum">{t("Genauigkeit")}</th>
              <th class="tnum">{t("Zeit verloren")}</th>
            </tr>
          </thead>
          <tbody>
            {formats.map((f) => {
              const score = ((f.wins + f.draws / 2) / f.games) * 100;
              const faint = f.games < MIN_GROUP_GAMES;
              const tone = faint ? "" : score >= overall + 5 ? "ok" : score <= overall - 5 ? "bad" : "";
              return (
                <tr key={f.name} class={faint ? "faint" : ""}>
                  <th>{trSpeed(f.name)}</th>
                  <td class="tnum">{f.games}</td>
                  <td class="rs-bar">
                    <WdlBar wins={f.wins} draws={f.draws} losses={f.losses} />
                    <span class="small muted tnum">
                      {f.wins} / {f.draws} / {f.losses}
                    </span>
                  </td>
                  <td class={`tnum ${tone}`}>{Math.round(score)} %</td>
                  <td class="tnum">{f.avg_accuracy ? `${pct1(f.avg_accuracy)} %` : "–"}</td>
                  <td class="tnum">{f.losses ? `${f.time_losses} / ${f.losses}` : "–"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Foot>{t("Grün oder rot nur ab zehn Partien und fünf Punkte Abstand zu deinem Gesamtschnitt von {n} %. „Zeit verloren“: Niederlagen, die durch die Uhr kamen.", { n: Math.round(overall) })}</Foot>
    </Tile>
  );
}

/** Grid children of the Ergebnisse section. */
export function ResultsBlock({ profile }: { profile: PlayerProfile }) {
  return (
    <>
      <FormTile profile={profile} />
      <EndingsTiles profile={profile} />
      <FormatsTile profile={profile} />
    </>
  );
}
