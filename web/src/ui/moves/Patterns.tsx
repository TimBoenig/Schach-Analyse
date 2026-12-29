// "Häufigste Fehler": the player's serious errors by kind (hung piece, allowed
// fork, missed mate, ...). A ranked list on the left; the chosen pattern on the
// right with what it means, its newest positions to open and a drill made from
// exactly those positions.
import { useState } from "preact/hooks";

import type { ErrorPatterns, MotifExample, MotifRow } from "../../domain/profile";
import { MIN_BUCKET_MOVES, MIN_ERRORS } from "../../domain/profile/evidence";
import { IconChevron } from "../icons";
import { Foot } from "../kit";
import { LucenaNote } from "../LucenaNote";
import { MiniBoard } from "../openings/MiniBoard";
import { navigate } from "../router";
import { openSection } from "../StatsLayout";
import { useNarrow } from "../useNarrow";
import { Level } from "../viz/Bars";
import { formatDate } from "../labels";
import { MOTIF_LABELS } from "./motifs";
import { de, plural, rate } from "./shared";
import { t, tj } from "../../i18n";

const pct = (v: number) => `${de(v * 100, 0)} %`;

function TrendTag({ row }: { row: MotifRow }) {
  if (row.trend < 0) return <span class="ep-tag good">{t("seltener")}</span>;
  if (row.trend > 0) return <span class="ep-tag bad">{t("häufiger")}</span>;
  return (
    <span class="ep-tag" title={t("Kein belastbarer Unterschied")}>
      –
    </span>
  );
}

function drill(row: MotifRow) {
  navigate({ view: "training", tab: "uebungen", category: `muster-${row.key}` });
}

function ExampleRow({ ex }: { ex: MotifExample }) {
  return (
    <button class="ep-ex" onClick={() => navigate({ view: "analysis", gameId: ex.game_id, ply: ex.ply_index + 1 })}>
      <span class="ep-ex-move tnum">{ex.move_label}</span>
      <span class="ep-ex-opp">{t("gegen {n}", { n: ex.opponent })}</span>
      <span class="ep-ex-best">{ex.best_san ? t("besser {san}", { san: ex.best_san }) : ""}</span>
      <IconChevron />
    </button>
  );
}

function Detail({ row }: { row: MotifRow }) {
  const info = MOTIF_LABELS[row.key];
  const [pick, setPick] = useState(0);
  const ex = row.examples[Math.min(pick, row.examples.length - 1)];
  const flipped = ex ? ex.fen_before.split(" ")[1] === "b" : false;
  const arrows = ex
    ? [
        { from: ex.uci.slice(0, 2), to: ex.uci.slice(2, 4), color: "var(--loss)" },
        ...(ex.best_uci && ex.best_uci !== ex.uci ? [{ from: ex.best_uci.slice(0, 2), to: ex.best_uci.slice(2, 4), color: "var(--win)" }] : []),
      ]
    : [];
  return (
    <section class="card span-5 ep-detail" id="ep-detail" key={row.key}>
      <header class="card-head">
        <div>
          <h3>{info.label}</h3>
          <p class="card-sub">{info.text}</p>
        </div>
      </header>
      {ex && (
        <div class="ep-board">
          <button class="ep-board-pic" onClick={() => navigate({ view: "analysis", gameId: ex.game_id, ply: ex.ply_index + 1 })} title={t("Partie an dieser Stelle öffnen")}>
            <MiniBoard fen={ex.fen_before} flipped={flipped} arrows={arrows} label={t("Stellung vor {move}", { move: ex.move_label })} />
          </button>
          <div class="ep-board-say">
            <p>
              {tj("Gespielt {x}, besser war {y}.", { x: <b class="bad">{ex.move_label}</b>, y: <b class="good">{ex.best_san || "?"}</b> })}
            </p>
            <p class="ep-muted">{t("gegen {n} · {d}", { n: ex.opponent, d: formatDate(ex.date) })}</p>
            {row.examples.length > 1 && (
              <div class="ep-dots" role="group" aria-label={t("Beispiele")}>
                {row.examples.map((e, i) => (
                  <button key={`${e.game_id}-${e.ply_index}`} class={i === pick ? "on" : ""} aria-pressed={i === pick} aria-label={e.move_label} onClick={() => setPick(i)} />
                ))}
              </div>
            )}
          </div>
        </div>
      )}
      <div class="ep-exs">
        {row.examples.map((e) => (
          <ExampleRow key={`${e.game_id}-${e.ply_index}`} ex={e} />
        ))}
      </div>
      <div class="ep-actions">
        <button class="btn primary small" onClick={() => drill(row)}>
          {t("Diese Stellungen üben")}
        </button>
        <span class="ep-muted">{plural(row.games, t("Partie"), t("Partien"))}</span>
      </div>
    </section>
  );
}

/** What Lucena says about the patterns: the top one with its numbers, or why she holds back. */
function remark(p: ErrorPatterns): { mood: "think" | "happy" | "sad"; text: preact.ComponentChildren; row: MotifRow | null } {
  if (p.errors < MIN_ERRORS) {
    return { mood: "think", row: null, text: t("Noch {n} grobe Fehler. Ab {min} sage ich dir, welche Art Fehler bei dir am häufigsten ist.", { n: p.errors, min: MIN_ERRORS }) };
  }
  const top = p.rows.find((r) => r.key === p.top) ?? null;
  if (!top) return { mood: "think", row: null, text: t("Kein Fehlermuster liegt klar vorn. Deine Fehler verteilen sich auf mehrere Arten.") };
  const label = MOTIF_LABELS[top.key].label;
  const trend =
    top.trend < 0
      ? t(" Gute Nachricht: In deinen neueren Partien passiert das klar seltener.")
      : top.trend > 0
        ? t(" In deinen neueren Partien passiert das sogar häufiger.")
        : "";
  const vs = top.vs_opp > 0 ? t(" Deinen Gegnern passiert das seltener als dir.") : top.vs_opp < 0 ? t(" Deinen Gegnern passiert es sogar öfter.") : "";
  return {
    mood: top.trend < 0 ? "happy" : "think",
    row: top,
    text: (
      <>
        {tj("Dein häufigster Fehler: {x}, {n} von {m} groben Fehlern.", { x: <b>{label}</b>, n: top.count, m: p.errors })}
        {trend}
        {vs}
      </>
    ),
  };
}

/**
 * Lucena on the error patterns. `teaser` is the short form for other pages
 * (start page): only shown when one pattern clearly leads, with a link here.
 */
export function PatternNote({ patterns, class: extra = "", teaser = false }: { patterns: ErrorPatterns | null | undefined; class?: string; teaser?: boolean }) {
  if (!patterns || !patterns.rows.length) return null;
  const say = remark(patterns);
  if (teaser && !say.row) return null;
  return (
    <LucenaNote
      class={extra}
      mood={say.mood}
      action={
        <>
          {say.row && (
            <button class="btn ghost small" onClick={() => drill(say.row!)}>
              {t("{label} üben", { label: MOTIF_LABELS[say.row.key].label })}
            </button>
          )}
          {teaser && (
            <button class="link-btn" onClick={() => openSection("moves", "patterns")}>
              {t("Alle Fehlermuster")}
            </button>
          )}
        </>
      }
    >
      {say.text}
    </LucenaNote>
  );
}

export function PatternsSection({ patterns }: { patterns: ErrorPatterns | null | undefined }) {
  const rows = patterns?.rows ?? [];
  const [key, setKey] = useState<string | null>(null);
  const narrow = useNarrow();
  // The chapter "Fehler" starts here, so its anchor stays even without a pattern.
  if (!patterns || !rows.length) return <div class="section-anchor span-12" id="s-patterns" />;
  const say = remark(patterns);
  const sel = rows.find((r) => r.key === key) ?? say.row ?? rows[0];
  const max = Math.max(...rows.map((r) => r.share), 0.01);
  return (
    <>
      <div class="span-12 sec-head" id="s-patterns">
        <div>
          <h2>{t("Häufigste Fehler")}</h2>
          <p>{t("Welche Art Fehler hinter deinen groben Fehlern steckt.")}</p>
        </div>
      </div>
      <PatternNote patterns={patterns} class="span-12" />
      <section class="card span-7 ep-list">
        <header class="card-head">
          <div>
            <h3>{t("Fehlermuster")}</h3>
            <p class="card-sub">{t("{n} grobe Fehler aus {g}, je Art.", { n: patterns.errors, g: plural(patterns.games, t("Partie"), t("Partien")) })}</p>
          </div>
        </header>
        <div class="ep-head" aria-hidden="true">
          <span>{t("Art")}</span>
          <span>{t("Anteil")}</span>
          <span>{t("je 100 Züge")}</span>
          <span>{t("Gegner")}</span>
          <span>{t("Verlauf")}</span>
        </div>
        <div class="ep-rows" role="list">
          {rows.map((r) => (
            <button key={r.key} role="listitem" class={`ep-row${r === sel ? " on" : ""}${MOTIF_LABELS[r.key].gave ? "" : " chance"}`} aria-pressed={r === sel} onClick={() => {
                setKey(r.key);
                // On a phone the detail sits below the list: bring it into view.
                if (narrow) window.setTimeout(() => document.getElementById("ep-detail")?.scrollIntoView({ behavior: "smooth", block: "start" }), 30);
              }}>
              <span class="ep-name">
                {MOTIF_LABELS[r.key].label}
                <small class="tnum">{r.count}×</small>
              </span>
              <span class="ep-share">
                <Level value={r.share} max={max} tone={r.key === patterns.top ? "bad" : "quiet"} />
                <b class="tnum">{pct(r.share)}</b>
              </span>
              <span class="tnum ep-rate">{rate(r.per_100)}</span>
              <span class={`tnum ep-opp${r.vs_opp > 0 ? " bad" : r.vs_opp < 0 ? " good" : ""}`}>{r.opp_per_100 === null ? "–" : rate(r.opp_per_100)}</span>
              <TrendTag row={r} />
            </button>
          ))}
        </div>
        <Foot>
          {t(
            "Jeder Fehler, verpasste Chance und Patzer bekommt genau eine Art, die erste, die passt: erst Matt, dann was die beste Antwort deines Gegners tut (Figur schlagen, Gabel, Fesselung, Spieß), dann was dein bester Zug gebracht hätte. Ohne taktisches Motiv zählt er als Endspiel- oder Stellungsfehler. „Gegner“ zählt dasselbe in den Zügen deiner Gegner aus denselben Partien. „Seltener“ und „häufiger“ vergleichen die neuere mit der älteren Hälfte deiner Partien und erscheinen nur, wenn der Unterschied kein Zufall sein kann (mindestens {min} Züge je Hälfte).",
            { min: MIN_BUCKET_MOVES },
          )}
        </Foot>
      </section>
      <Detail row={sel} />
    </>
  );
}
