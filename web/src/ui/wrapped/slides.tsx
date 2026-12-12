// What each slide of the player report shows. The words Lucena says come
// with the slide (domain/profile/wrapped.ts); here only the big numbers, the
// small charts and the cards beside them.
import type { ComponentChildren } from "preact";
import { useContext } from "preact/hooks";

import type {
  AccuracySlide,
  CoupsSlide,
  ErrorsSlide,
  IntroSlide,
  OpeningsSlide,
  OutroSlide,
  PointsSlide,
  RatingSlide,
  RecordsSlide,
  ResultsSlide,
  ShineSlide,
  StyleSlide,
  TwinSlide,
  VolumeSlide,
  WrappedSlide,
} from "../../domain/profile/wrapped";
import { dayLabel } from "../../domain/profile/wrapped";
import { trSpeed } from "../../domain/i18n";
import { dec, locale, t } from "../../i18n";
import { CoachAvatar } from "../Coach";
import { CountUp } from "../kit";
import { badgeFor } from "../labels";
import { MOTIF_LABELS } from "../moves/motifs";
import { Face, LegendFace, MeContext, PhotoCredit, useMyPicture } from "./pictures";

const de = (v: number, digits = 1) => v.toFixed(digits).replace(".", dec());
const int = (v: number) => Math.round(v).toLocaleString(locale());
const pct = (v: number) => `${Math.round(v)} %`;
const signed = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : "±"}${Math.abs(Math.round(v))}`;

/** One line of the slide that comes in after the ones before it. */
function In({ d = 0, children, class: cls = "" }: { d?: number; children: ComponentChildren; class?: string }) {
  return (
    <div class={`wr-in ${cls}`} style={{ "--d": `${d}ms` }}>
      {children}
    </div>
  );
}

function Kicker({ children }: { children: ComponentChildren }) {
  return <div class="wr-kicker">{children}</div>;
}

function Chip({ label, value, tone }: { label: string; value: ComponentChildren; tone?: "good" | "bad" }) {
  return (
    <div class={`wr-chip${tone ? ` ${tone}` : ""}`}>
      <span class="wr-chip-value tnum">{value}</span>
      <span class="wr-chip-label">{label}</span>
    </div>
  );
}

function Intro({ s }: { s: IntroSlide }) {
  const me = useContext(MeContext);
  const pic = useMyPicture();
  return (
    <div class="wr-center">
      <In d={0} class="wr-orb-big">
        <span class="wr-halo" aria-hidden="true" />
        {pic ? (
          // The player's own picture, Lucena beside it: this report is about you.
          <span class="wr-me">
            <Face account={me} name={me?.username ?? ""} size={148} cls="wr-me-face" />
            <span class="wr-me-coach">
              <CoachAvatar mood="happy" size={58} />
            </span>
          </span>
        ) : (
          <CoachAvatar mood="happy" size={148} />
        )}
      </In>
      <In d={250}>
        <Kicker>{t("Dein Spielerbericht")}</Kicker>
      </In>
      <In d={420}>
        <h2 class={`wr-mega grad${s.title.length > 6 ? " long" : ""}`}>{s.title}</h2>
      </In>
      <In d={700}>
        <p class="wr-lead">
          {t("{games} Partien, {analyzed} davon mit der Engine analysiert.", { games: int(s.games), analyzed: int(s.analyzed) })}
        </p>
      </In>
    </div>
  );
}

/** Games per month as bars that rise one after another; the busiest month glows. */
function Months({ months, d }: { months: VolumeSlide["months"]; d: number }) {
  const max = Math.max(1, ...months.map((m) => m.games));
  const peak = months.findIndex((m) => m.games === max);
  return (
    <In d={d}>
      <div class="wr-months" role="img" aria-label={months.map((m) => `${m.label} ${m.games}`).join(", ")}>
        {months.map((m, i) => (
          <span key={m.key} class={`wr-month${i === peak ? " on" : ""}`} style={{ "--h": m.games / max, "--i": i }}>
            <span class="wr-month-bar" />
            <span class="wr-month-label">{m.label}</span>
          </span>
        ))}
      </div>
    </In>
  );
}

function Volume({ s }: { s: VolumeSlide }) {
  return (
    <div class="wr-stack">
      <In d={0}>
        <Kicker>{t("Am Brett")}</Kicker>
      </In>
      <In d={150}>
        <div class="wr-giant">
          <CountUp value={s.games} format={int} />
        </div>
        <div class="wr-giant-label">{t("Partien gespielt")}</div>
      </In>
      <In d={500} class="wr-chips">
        <Chip label={t("eigene Züge")} value={<CountUp value={s.moves} format={int} />} />
        <Chip label={t("Tage aktiv")} value={<CountUp value={s.activeDays} format={int} />} />
        <Chip label={t("Tage am Stück")} value={<CountUp value={s.dayStreak} format={int} />} />
      </In>
      {s.busiest && (
        <In d={800} class="wr-card">
          <span class="wr-card-kicker">{t("Rekordtag")}</span>
          <strong>{dayLabel(s.busiest.day)}</strong>
          <span>{t("{n} Partien an einem Tag", { n: s.busiest.games })}</span>
        </In>
      )}
      {s.months.length > 0 && <Months months={s.months} d={950} />}
      {(s.daypart || s.weekday) && (
        <In d={1250} class="wr-note">
          {s.daypart && s.weekday
            ? t("Am liebsten spielst du {daypart} und am {weekday}.", { daypart: s.daypart.label, weekday: s.weekday.label })
            : s.daypart
              ? t("Am liebsten spielst du {daypart}.", { daypart: s.daypart.label })
              : t("Dein Schachtag: {weekday}.", { weekday: s.weekday!.label })}
        </In>
      )}
    </div>
  );
}

function Results({ s }: { s: ResultsSlide }) {
  const total = Math.max(1, s.wins + s.draws + s.losses);
  return (
    <div class="wr-stack">
      <In d={0}>
        <Kicker>{t("Ergebnisse")}</Kicker>
      </In>
      <In d={150}>
        <div class="wr-giant">
          <CountUp value={s.scorePct} format={(v) => `${Math.round(v)}`} />
          <span class="wr-unit">%</span>
        </div>
        <div class="wr-giant-label">{t("der möglichen Punkte geholt")}</div>
      </In>
      <In d={450}>
        <div class="wr-wdl" role="img" aria-label={t("{w} Siege, {d} Remis, {l} Niederlagen", { w: s.wins, d: s.draws, l: s.losses })}>
          <span class="w" style={{ "--w": s.wins / total }} />
          <span class="d" style={{ "--w": s.draws / total }} />
          <span class="l" style={{ "--w": s.losses / total }} />
        </div>
        <div class="wr-wdl-key">
          <span>
            <b class="tnum">{int(s.wins)}</b> {t("Siege")}
          </span>
          <span>
            <b class="tnum">{int(s.draws)}</b> {t("Remis")}
          </span>
          <span>
            <b class="tnum">{int(s.losses)}</b> {t("Niederlagen")}
          </span>
        </div>
      </In>
      {s.streak && (
        <In d={800} class="wr-card good">
          <span class="wr-card-kicker">{t("Längste Siegesserie")}</span>
          <strong class="tnum">{t("{n} Siege in Folge", { n: s.streak.length })}</strong>
          <span>{s.streak.from === s.streak.to ? dayLabel(s.streak.from) : `${dayLabel(s.streak.from)} – ${dayLabel(s.streak.to)}`}</span>
        </In>
      )}
      {s.colors.better && (
        <In d={1050} class="wr-note">
          {s.colors.better === "white"
            ? t("Mit Weiß holst du klar mehr: {a} gegen {b} mit Schwarz.", { a: pct(s.colors.white!), b: pct(s.colors.black!) })
            : t("Mit Schwarz holst du klar mehr: {a} gegen {b} mit Weiß.", { a: pct(s.colors.black!), b: pct(s.colors.white!) })}
        </In>
      )}
      {s.speeds.length > 0 && (
        <div class="wr-bars">
          {s.speeds.map((r, i) => (
            <In d={1250 + i * 140} key={r.speed} class={`wr-bar${i === 0 ? " on" : ""}`}>
              <span class="wr-bar-label">{trSpeed(r.speed)}</span>
              <span class="wr-bar-track">
                <span class="wr-bar-fill" style={{ "--w": `${r.scorePct}%` }} />
              </span>
              <span class="wr-bar-n tnum">{t("{pct} · {n} P.", { pct: pct(r.scorePct), n: r.games })}</span>
            </In>
          ))}
        </div>
      )}
    </div>
  );
}

function Records({ s }: { s: RecordsSlide }) {
  return (
    <div class="wr-stack">
      <In d={0}>
        <Kicker>{t("Rekorde")}</Kicker>
      </In>
      <In d={150}>
        <div class="wr-giant">
          <CountUp value={s.avgMoves} format={(v) => String(Math.round(v))} />
        </div>
        <div class="wr-giant-label">{t("Züge dauert deine Partie im Schnitt")}</div>
      </In>
      {s.quickestWin && (
        <In d={500} class="wr-card good">
          <span class="wr-card-kicker">{t("Schnellster Sieg")}</span>
          <strong class="tnum">{t("{n} Züge gegen {opponent}", { n: s.quickestWin.moves, opponent: s.quickestWin.opponent })}</strong>
          {s.quickestWin.day && <span>{dayLabel(s.quickestWin.day)}</span>}
        </In>
      )}
      {s.longest && (
        <In d={800} class="wr-card">
          <span class="wr-card-kicker">{t("Längste Partie")}</span>
          <strong class="tnum">{t("{n} Züge gegen {opponent}", { n: s.longest.moves, opponent: s.longest.opponent })}</strong>
          <span>
            {[s.longest.day ? dayLabel(s.longest.day) : "", s.longest.score === 1 ? t("gewonnen") : s.longest.score === 0.5 ? t("Remis") : s.longest.score === 0 ? t("verloren") : ""].filter(Boolean).join(" · ")}
          </span>
        </In>
      )}
      {s.winsUp > 0 && (
        <In d={1100} class="wr-note good">
          {s.winsUp === 1 ? t("Einmal hast du einen stärker gewerteten Gegner geschlagen.") : t("{n} Mal hast du einen stärker gewerteten Gegner geschlagen.", { n: s.winsUp })}
        </In>
      )}
    </div>
  );
}

/** The rating as a line that draws itself, with the peak marked. */
function Line({ values, peak }: { values: number[]; peak: number }) {
  const w = 320;
  const h = 120;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const span = Math.max(1, hi - lo);
  const x = (i: number) => (values.length > 1 ? (i / (values.length - 1)) * w : w / 2);
  const y = (v: number) => h - 8 - ((v - lo) / span) * (h - 16);
  const d = values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const pi = values.lastIndexOf(peak) >= 0 ? values.lastIndexOf(peak) : values.indexOf(hi);
  return (
    <svg class="wr-line" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="wr-fill" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stop-color="currentColor" stop-opacity="0.35" />
          <stop offset="1" stop-color="currentColor" stop-opacity="0" />
        </linearGradient>
      </defs>
      <path class="wr-line-fill" d={`${d} L${w},${h} L0,${h} Z`} fill="url(#wr-fill)" />
      <path class="wr-line-path" d={d} pathLength={1} />
      {pi >= 0 && <circle class="wr-line-peak" cx={x(pi)} cy={y(values[pi])} r="5" />}
    </svg>
  );
}

function Rating({ s }: { s: RatingSlide }) {
  const change = s.current - s.start;
  return (
    <div class="wr-stack">
      <In d={0}>
        <Kicker>{t("Wertung · {pool}", { pool: s.pool })}</Kicker>
      </In>
      <In d={150}>
        <div class="wr-giant">
          <CountUp value={s.current} format={(v) => String(Math.round(v))} />
        </div>
        <div class={`wr-delta ${change > 0 ? "good" : change < 0 ? "bad" : ""}`}>{t("{change} seit {start}", { change: signed(change), start: s.start })}</div>
      </In>
      <In d={400} class="wr-line-wrap">
        <Line values={s.line} peak={s.peak} />
      </In>
      <In d={700} class="wr-chips">
        <Chip label={t("Höchststand")} value={s.peak} tone="good" />
        <Chip label={t("Tiefststand")} value={s.low} />
        <Chip label={t("Start")} value={s.start} />
      </In>
      {s.peakDay && (
        <In d={950} class="wr-note">
          {t("Deinen Höchststand hast du am {day} erreicht.", { day: dayLabel(s.peakDay) })}
        </In>
      )}
    </div>
  );
}

function Ring({ value }: { value: number }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  return (
    <svg class="wr-ring" viewBox="0 0 120 120" aria-hidden="true">
      <circle cx="60" cy="60" r={r} class="wr-ring-track" />
      <circle cx="60" cy="60" r={r} class="wr-ring-fill" style={{ "--dash": c, "--off": c * (1 - Math.min(100, Math.max(0, value)) / 100) }} />
    </svg>
  );
}

function Accuracy({ s }: { s: AccuracySlide }) {
  return (
    <div class="wr-stack">
      <In d={0}>
        <Kicker>{t("Genauigkeit")}</Kicker>
      </In>
      <In d={150} class="wr-ring-box">
        <Ring value={s.avg} />
        <div class="wr-ring-text">
          <CountUp value={s.avg} format={(v) => de(v)} class="wr-ring-num" />
          <span>{t("% im Schnitt")}</span>
        </div>
      </In>
      {s.opponents !== null && (
        <In d={450} class="wr-note">
          {s.avg >= s.opponents
            ? t("Deine Gegner kamen in denselben Partien auf {opp} %.", { opp: de(s.opponents) })
            : t("Deine Gegner kamen in denselben Partien auf {opp} %. Da ist noch Luft.", { opp: de(s.opponents) })}
        </In>
      )}
      {s.best && (
        <In d={700} class="wr-card">
          <span class="wr-card-kicker">{t("Deine genaueste Partie")}</span>
          <strong class="tnum">{de(s.best.accuracy)} %</strong>
          <span>
            {s.best.score === 1 ? t("Sieg gegen {opponent}", { opponent: s.best.opponent }) : s.best.score === 0.5 ? t("Remis gegen {opponent}", { opponent: s.best.opponent }) : t("gegen {opponent}", { opponent: s.best.opponent })}
            {s.best.day ? ` · ${dayLabel(s.best.day)}` : ""}
          </span>
        </In>
      )}
      <In d={950} class="wr-chips">
        {s.trend ? <Chip label={t("Genauigkeit vorher → jetzt")} value={`${de(s.trend.from)} → ${de(s.trend.to)}`} tone={s.trend.to > s.trend.from ? "good" : "bad"} /> : <Chip label={t("Partien ohne Patzer")} value={pct(s.cleanPct)} />}
        {s.blunderTrend ? (
          <Chip label={t("grobe Fehler je 100 Züge")} value={`${de(s.blunderTrend.from)} → ${de(s.blunderTrend.to)}`} tone={s.blunderTrend.to < s.blunderTrend.from ? "good" : "bad"} />
        ) : (
          s.blunderFreeRun > 1 && <Chip label={t("Partien ohne Patzer am Stück")} value={s.blunderFreeRun} />
        )}
      </In>
    </div>
  );
}

function Style({ s }: { s: StyleSlide }) {
  const me = useContext(MeContext);
  const pic = useMyPicture();
  return (
    <div class="wr-stack">
      <In d={0}>
        <Kicker>{t("Dein Spielertyp")}</Kicker>
      </In>
      <In d={150} class="wr-type">
        {pic && <Face account={me} name={me?.username ?? ""} size={64} cls="wr-type-face" />}
        <div>
          <h2 class="wr-title grad">{s.label}</h2>
          {(s.subtitle || s.certainty) && (
            <div class="wr-type-sub">
              {s.subtitle && <span>{s.subtitle}</span>}
              {s.certainty === "clear" && <span class="wr-sure good">{t("deutlich")}</span>}
              {s.certainty === "tendency" && <span class="wr-sure">{t("Tendenz")}</span>}
            </div>
          )}
        </div>
      </In>
      <In d={400}>
        <p class="wr-body">{s.description}</p>
      </In>
      <div class="wr-axes">
        {s.axes.slice(0, 5).map((a, i) => (
          <In d={650 + i * 120} key={a.key} class="wr-axis">
            <div class="wr-axis-labels">
              <span class={a.value < 50 ? "on" : ""}>{a.low_label}</span>
              <span class={a.value >= 50 ? "on" : ""}>{a.high_label}</span>
            </div>
            <div class="wr-axis-track">
              <span class="wr-axis-mid" />
              {a.margin ? <span class="wr-axis-band" style={{ "--a": `${Math.max(0, a.value - a.margin)}%`, "--b": `${Math.min(100, a.value + a.margin)}%` }} /> : null}
              <span class="wr-axis-dot" style={{ "--x": `${Math.min(100, Math.max(0, a.value))}%` }} />
            </div>
          </In>
        ))}
      </div>
      {s.reasons.length > 0 && (
        <In d={1350} class="wr-why">
          <span class="wr-tags-label">{t("Woran ich das sehe")}</span>
          <ul>
            {s.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
          <span class="wr-foot">{t("Gemessen an {n} analysierten Partien, verglichen mit deinen Gegnern in denselben Partien.", { n: s.games })}</span>
        </In>
      )}
    </div>
  );
}

function Points({ s }: { s: PointsSlide }) {
  const good = s.kind === "strengths";
  return (
    <div class="wr-stack">
      <In d={0}>
        <Kicker>{good ? t("Deine Stärken") : t("Deine Baustellen")}</Kicker>
      </In>
      {s.items.map((it, i) => (
        <In d={200 + i * 260} key={it.key} class={`wr-point ${good ? "good" : "bad"}`}>
          <span class="wr-point-n tnum">{String(i + 1).padStart(2, "0")}</span>
          <div class="wr-point-body">
            <strong>{it.title}</strong>
            <span>{it.text}</span>
            {(it.score !== null || it.elo !== null) && (
              <div class="wr-point-meta">
                {it.score !== null && (
                  <span class="wr-meter" title={it.typical !== null ? t("Typisch: {n}", { n: it.typical }) : undefined}>
                    <span class="wr-meter-fill" style={{ "--w": `${it.score}%` }} />
                    {it.typical !== null && <span class="wr-meter-tick" style={{ "--x": `${it.typical}%` }} />}
                  </span>
                )}
                {it.score !== null && <span class="tnum">{t("{n} von 100", { n: it.score })}</span>}
                {it.elo !== null && <span class="wr-elo tnum">{t("spielt wie {elo}", { elo: it.elo })}</span>}
              </div>
            )}
          </div>
        </In>
      ))}
      {s.items.some((i) => i.typical !== null) && (
        <In d={1100} class="wr-foot">
          {t("Der Strich zeigt den typischen Wert: deine Gegner in denselben Partien oder, solange es zu wenige sind, Spieler deiner Wertung.")}
        </In>
      )}
    </div>
  );
}

function Openings({ s }: { s: OpeningsSlide }) {
  return (
    <div class="wr-stack">
      <In d={0}>
        <Kicker>{t("Eröffnungen")}</Kicker>
      </In>
      {s.first && (
        <In d={150}>
          <div class="wr-giant">1. {s.first.san}</div>
          <div class="wr-giant-label">{t("in {pct} deiner Weißpartien", { pct: pct(s.first.share * 100) })}</div>
        </In>
      )}
      <div class="wr-duo">
        {s.white && (
          <In d={450} class="wr-card">
            <span class="wr-card-kicker">
              <i class="wr-dot white" />
              {t("Mit Weiß am häufigsten")}
            </span>
            <strong>{s.white.name}</strong>
            <span class="tnum">{s.white.scorePct !== null ? t("{n} Partien · {pct} Punkte", { n: s.white.games, pct: pct(s.white.scorePct) }) : t("{n} Partien", { n: s.white.games })}</span>
          </In>
        )}
        {s.black && (
          <In d={600} class="wr-card">
            <span class="wr-card-kicker">
              <i class="wr-dot black" />
              {t("Mit Schwarz am häufigsten")}
            </span>
            <strong>{s.black.name}</strong>
            <span class="tnum">{s.black.scorePct !== null ? t("{n} Partien · {pct} Punkte", { n: s.black.games, pct: pct(s.black.scorePct) }) : t("{n} Partien", { n: s.black.games })}</span>
          </In>
        )}
      </div>
      {s.best && (
        <In d={850} class="wr-note good">
          {t("Deine Erfolgseröffnung: {name} mit {pct} der Punkte aus {n} Partien.", { name: s.best.name, pct: pct(s.best.scorePct ?? 0), n: s.best.games })}
        </In>
      )}
      {s.worst && (
        <In d={1050} class="wr-note bad">
          {t("Hier lässt du Punkte liegen: {name}, nur {pct} aus {n} Partien.", { name: s.worst.name, pct: pct(s.worst.scorePct ?? 0), n: s.worst.games })}
        </In>
      )}
      {!s.best && !s.worst && (
        <In d={850} class="wr-note">
          {t("{n} verschiedene Eröffnungen hast du gespielt.", { n: s.distinct })}
        </In>
      )}
    </div>
  );
}

function Errors({ s }: { s: ErrorsSlide }) {
  const max = Math.max(1, ...s.rows.map((r) => r.count));
  const top = s.top ? MOTIF_LABELS[s.top] : null;
  return (
    <div class="wr-stack">
      <In d={0}>
        <Kicker>{t("Häufigster Fehler")}</Kicker>
      </In>
      {top ? (
        <In d={150}>
          <h2 class="wr-title bad">{top.label}</h2>
          <p class="wr-body">{top.text}</p>
        </In>
      ) : (
        <In d={150}>
          <h2 class="wr-title">{t("Kein Muster sticht heraus")}</h2>
        </In>
      )}
      <div class="wr-bars">
        {s.rows.map((r, i) => (
          <In d={450 + i * 140} key={r.key} class={`wr-bar${r.key === s.top ? " on" : ""}`}>
            <span class="wr-bar-label">{MOTIF_LABELS[r.key].label}</span>
            <span class="wr-bar-track">
              <span class="wr-bar-fill" style={{ "--w": `${(r.count / max) * 100}%` }} />
            </span>
            <span class="wr-bar-n tnum">{r.count}</span>
          </In>
        ))}
      </div>
      <In d={1100} class={`wr-note${s.trend < 0 ? " good" : s.trend > 0 ? " bad" : ""}`}>
        {s.trend < 0
          ? t("Gute Nachricht: In der zweiten Hälfte des Zeitraums passiert dir das klar seltener.")
          : s.trend > 0
            ? t("Achtung: In der zweiten Hälfte des Zeitraums passiert dir das häufiger.")
            : s.vsOpp < 0
              ? t("Trotzdem passiert es dir seltener als deinen Gegnern.")
              : t("{errors} grobe Fehler in {games} Partien, nach Art sortiert.", { errors: s.errors, games: s.games })}
      </In>
    </div>
  );
}

function Shine({ s }: { s: ShineSlide }) {
  const badge = badgeFor("Brilliant");
  const great = badgeFor("Great");
  return (
    <div class="wr-stack">
      <In d={0}>
        <Kicker>{t("Glanzmomente")}</Kicker>
      </In>
      <In d={150} class="wr-shine">
        {s.brilliant > 0 ? (
          <>
            {badge && <img class="wr-badge" src={badge} alt="" />}
            <div>
              <div class="wr-giant">
                <CountUp value={s.brilliant} format={int} />
              </div>
              <div class="wr-giant-label">{s.brilliant === 1 ? t("brillanter Zug") : t("brillante Züge")}</div>
            </div>
          </>
        ) : (
          <>
            {great && <img class="wr-badge" src={great} alt="" />}
            <div>
              <div class="wr-giant">
                <CountUp value={s.great} format={int} />
              </div>
              <div class="wr-giant-label">{t("starke Züge")}</div>
            </div>
          </>
        )}
      </In>
      {s.move && (
        <In d={500} class="wr-card">
          <span class="wr-card-kicker">{s.move.classification === "Brilliant" ? t("Dein letzter Geniestreich") : t("Dein letzter starker Zug")}</span>
          <strong class="mono">{s.move.move}</strong>
          <span>
            {t("gegen {opponent}", { opponent: s.move.opponent })}
            {s.move.date ? ` · ${s.move.date.replace(/\./g, "-").slice(0, 10).split("-").reverse().join(".")}` : ""}
          </span>
        </In>
      )}
      <In d={800} class="wr-chips">
        {s.brilliant > 0 && <Chip label={t("starke Züge")} value={int(s.great)} />}
        <Chip label={t("Partien ohne Patzer")} value={int(s.blunderFree)} tone="good" />
        {s.game && s.game.brilliant + s.game.great > 1 && <Chip label={t("Glanzzüge in einer Partie")} value={s.game.brilliant + s.game.great} />}
      </In>
    </div>
  );
}

function Coups({ s }: { s: CoupsSlide }) {
  return (
    <div class="wr-stack">
      <In d={0}>
        <Kicker>{t("Coups und Comebacks")}</Kicker>
      </In>
      {s.upset && (
        <In d={150} class="wr-card big good">
          <span class="wr-card-kicker">{s.upset.gap >= 100 ? t("Dein größter Coup") : t("Dein stärkster besiegter Gegner")}</span>
          <span class="wr-card-who">
            <Face account={{ source: s.upset.source, username: s.upset.opponent }} name={s.upset.opponent} size={44} />
            <strong>{s.upset.opponent}</strong>
          </span>
          <span class="tnum">{t("Wertung {rating} · {gap} Punkte über dir", { rating: s.upset.rating, gap: s.upset.gap })}</span>
          {s.upset.day && <span class="faint">{dayLabel(s.upset.day)}</span>}
        </In>
      )}
      {(s.comebacks > 0 || s.saves > 0) && (
        <In d={450} class="wr-chips">
          {s.comebacks > 0 && <Chip label={t("verlorene Stellungen gewonnen")} value={<CountUp value={s.comebacks} format={int} />} tone="good" />}
          {s.saves > 0 && <Chip label={t("verlorene Stellungen gerettet")} value={<CountUp value={s.saves} format={int} />} />}
        </In>
      )}
      {s.rival && (
        <In d={750} class="wr-card">
          <span class="wr-card-kicker">{t("Dein Dauerrivale")}</span>
          <span class="wr-card-who">
            <Face account={{ source: s.rival.source, username: s.rival.name }} name={s.rival.name} size={44} />
            <strong>{s.rival.name}</strong>
          </span>
          <span class="tnum">{t("{n} Partien · {w} Siege, {d} Remis, {l} Niederlagen", { n: s.rival.games, w: s.rival.wins, d: s.rival.draws, l: s.rival.losses })}</span>
        </In>
      )}
    </div>
  );
}

function Twin({ s }: { s: TwinSlide }) {
  const m = s.match.best;
  const me = useContext(MeContext);
  return (
    <div class="wr-stack">
      <In d={0}>
        <Kicker>{t("Du spielst wie")}</Kicker>
      </In>
      <In d={600} class="wr-twin">
        <div class="wr-twin-ring">
          <Ring value={m.closeness} />
          <LegendFace id={m.legend.id} name={m.legend.name} size={96} cls="wr-twin-photo" />
          <Face account={me} name={me?.username ?? t("Du")} size={40} cls="wr-twin-me" />
        </div>
        <div>
          <h2 class="wr-title grad">{m.legend.name}</h2>
          <span class="wr-twin-known">{m.legend.known}</span>
          <span class="wr-twin-pct tnum">
            {t("{pct} Stil-Nähe", { pct: pct(m.closeness) })}
          </span>
        </div>
      </In>
      <In d={1000}>
        <p class="wr-body">{m.legend.style}</p>
      </In>
      {(m.shared.length > 0 || m.openings.length > 0 || m.sameFirst) && (
        <In d={1250} class="wr-tags">
          <span class="wr-tags-label">{t("Was euch verbindet")}</span>
          {m.shared.map((tr) => (
            <span class="wr-tag" key={tr.key}>
              {tr.label}
            </span>
          ))}
          {m.sameFirst && <span class="wr-tag">1. {m.sameFirst}</span>}
          {m.openings.slice(0, 2).map((o) => (
            <span class="wr-tag" key={o}>
              {o}
            </span>
          ))}
        </In>
      )}
      {m.differs && (
        <In d={1450} class="wr-note">
          {t("Der Unterschied: Du bist eher {mine}, {name} eher {theirs}.", { mine: m.differs.label, name: m.legend.name.split(" ").pop(), theirs: m.differs.legendLabel })}
        </In>
      )}
      {s.match.runners.length > 0 && (
        <In d={1650} class="wr-foot">
          <span class="wr-runners">
            {s.match.runners.map((r) => (
              <LegendFace key={r.legend.id} id={r.legend.id} name={r.legend.name} size={28} />
            ))}
          </span>
          {t("Auch nah dran: {names}. Die Stilwerte der Profis sind unsere Einordnung ihrer bekannten Spielweise, keine Messung ihrer Partien.", { names: s.match.runners.map((r) => r.legend.name).join(", ") })}
        </In>
      )}
      <In d={1800}>
        <PhotoCredit id={m.legend.id} />
      </In>
    </div>
  );
}

function Outro({ card }: { card: ComponentChildren }) {
  return (
    <div class="wr-stack wr-outro">
      <In d={0}>
        <Kicker>{t("Das bist du am Brett")}</Kicker>
      </In>
      <In d={150}>{card}</In>
    </div>
  );
}

/** The summary as a card: the outro shows it, and the shared picture draws the same facts. */
export function SummaryCard({ s, name }: { s: OutroSlide; name: string }) {
  const me = useContext(MeContext);
  const rows: [string, string][] = [
    [t("Partien"), int(s.games)],
    [t("Punkte"), pct(s.scorePct)],
  ];
  if (s.accuracy !== null) rows.push([t("Genauigkeit"), `${de(s.accuracy)} %`]);
  if (s.rating) rows.push([t("Wertung"), `${s.rating.current} (${signed(s.rating.change)})`]);
  if (s.brilliant) rows.push([t("Brillante Züge"), int(s.brilliant)]);
  if (s.top) rows.push([t("Häufigster Fehler"), MOTIF_LABELS[s.top].label]);
  return (
    <div class="wr-summary">
      <div class="wr-summary-head">
        <span class="wr-summary-me">
          <Face account={me} name={name} size={36} />
          {name}
        </span>
        <span class="tnum">{s.title}</span>
      </div>
      {s.style && (
        <div class="wr-summary-style">
          <span>{t("Spielertyp")}</span>
          <strong>{s.style}</strong>
          {s.styleSub && <small>{s.styleSub}</small>}
        </div>
      )}
      <div class="wr-summary-grid">
        {rows.slice(0, 6).map(([k, v]) => (
          <div key={k}>
            <span>{k}</span>
            <strong class="tnum">{v}</strong>
          </div>
        ))}
      </div>
      {(s.twin || s.strength) && (
        <div class="wr-summary-foot">
          {s.strength && (
            <div>
              <span>{t("Größte Stärke")}</span>
              <strong>{s.strength}</strong>
            </div>
          )}
          {s.twin && (
            <div class="wr-summary-twin">
              {s.twinId && <LegendFace id={s.twinId} name={s.twin} size={40} />}
              <span>
                <span>{t("Spielt wie")}</span>
                <strong>{s.twin}</strong>
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function SlideView({ s, summary }: { s: WrappedSlide; summary: ComponentChildren }) {
  switch (s.kind) {
    case "intro":
      return <Intro s={s} />;
    case "volume":
      return <Volume s={s} />;
    case "results":
      return <Results s={s} />;
    case "records":
      return <Records s={s} />;
    case "rating":
      return <Rating s={s} />;
    case "accuracy":
      return <Accuracy s={s} />;
    case "style":
      return <Style s={s} />;
    case "strengths":
    case "weaknesses":
      return <Points s={s} />;
    case "openings":
      return <Openings s={s} />;
    case "errors":
      return <Errors s={s} />;
    case "shine":
      return <Shine s={s} />;
    case "upsets":
      return <Coups s={s} />;
    case "twin":
      return <Twin s={s} />;
    case "outro":
      return <Outro card={summary} />;
  }
}

/** Seconds a slide stays before the next one comes: enough to read it once, calmly. */
export const SLIDE_SECONDS: Record<WrappedSlide["kind"], number> = {
  intro: 8,
  volume: 13,
  results: 13,
  records: 11,
  rating: 12,
  accuracy: 13,
  style: 15,
  strengths: 15,
  weaknesses: 14,
  openings: 13,
  errors: 14,
  shine: 12,
  upsets: 12,
  twin: 18,
  outro: 0,
};

/** Background tone per slide: iris, teal, coral and the cooler shades between them. */
export const SLIDE_TONE: Record<WrappedSlide["kind"], string> = {
  intro: "iris",
  volume: "cyan",
  results: "teal",
  records: "cyan",
  rating: "iris",
  accuracy: "cyan",
  style: "violet",
  strengths: "teal",
  weaknesses: "coral",
  openings: "iris",
  errors: "coral",
  shine: "violet",
  upsets: "teal",
  twin: "violet",
  outro: "iris",
};
