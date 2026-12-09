// Lucena's column beside the board while the person plays against her: she rates
// every move, says why in plain words, gives one tip at a time, offers a hint
// or a take-back, and sums the game up at the end. All of it comes from the
// coach store; this file only draws it.
import { useEffect, useMemo, useState } from "preact/hooks";

import type { CoachLevelId, CoachNote, Intensity } from "../../../domain/coach";
import { COACH_LEVELS } from "../../../domain/coach";
import { COACH_NAME, CoachAvatar } from "../../Coach";
import { IconBack, IconChevron, IconSettings, IconSpark } from "../../icons";
import { badgeFor, CLASS_COLOR, classLabel, qualitySegments } from "../../labels";
import { t } from "../../../i18n";
import type { OpponentPanelProps } from "../opponent";
import "./coach.css";
import { coachStore, type AskKind } from "./store";

/** Re-renders when the store changes. */
function useCoach() {
  const [, setV] = useState(0);
  useEffect(() => coachStore.subscribe(() => setV((v) => v + 1)), []);
  return coachStore;
}

const LEVEL_NAME: Record<CoachLevelId, () => string> = {
  starter: () => t("Entdecker"),
  apprentice: () => t("Lehrling"),
  club: () => t("Klubspieler"),
  fighter: () => t("Kämpfer"),
  master: () => t("Meister"),
  grandmaster: () => t("Großmeister"),
  adaptive: () => t("Passt sich an"),
};

const LEVEL_HINT: Record<CoachLevelId, () => string> = {
  starter: () => t("Macht menschliche Fehler, ideal zum Kennenlernen."),
  apprentice: () => t("Spielt solide, übersieht aber manches."),
  club: () => t("Ein ordentlicher Vereinsspieler."),
  fighter: () => t("Greift an und nutzt Fehler konsequent."),
  master: () => t("Kaum Schwächen. Jeder Fehler wird bestraft."),
  grandmaster: () => t("Spielt immer den besten Zug."),
  adaptive: () => t("Hält die Partie spannend: spielt so stark, wie du gerade spielst."),
};

const INTENSITY: { id: Intensity; label: () => string }[] = [
  { id: "brief", label: () => t("Kurz") },
  { id: "normal", label: () => t("Normal") },
  { id: "detailed", label: () => t("Ausführlich") },
];

function Settings() {
  const s = useCoach().settings;
  return (
    <div class="cp-settings">
      <div class="cp-set-label">{t("Spielstärke")}</div>
      <div class="cp-levels" role="radiogroup" aria-label={t("Spielstärke")}>
        {COACH_LEVELS.map((l) => (
          <button key={l.id} role="radio" aria-checked={s.level === l.id} class={`cp-level${s.level === l.id ? " on" : ""}`} onClick={() => coachStore.setSettings({ level: l.id })}>
            <span class="cp-level-name">{LEVEL_NAME[l.id]()}</span>
            <span class="cp-level-elo tnum">{l.id === "adaptive" ? "~" : ""}{l.elo}</span>
          </button>
        ))}
      </div>
      <p class="cp-set-note">{LEVEL_HINT[s.level]()}</p>
      <div class="cp-set-label">{t("Wie viel soll Lucena sagen?")}</div>
      <div class="cp-seg" role="radiogroup" aria-label={t("Wie viel soll Lucena sagen?")}>
        {INTENSITY.map((i) => (
          <button key={i.id} role="radio" aria-checked={s.intensity === i.id} class={s.intensity === i.id ? "on" : ""} onClick={() => coachStore.setSettings({ intensity: i.id })}>
            {i.label()}
          </button>
        ))}
      </div>
      <label class="cp-check">
        <input type="checkbox" checked={s.takebacks} onChange={(e) => coachStore.setSettings({ takebacks: (e.currentTarget as HTMLInputElement).checked })} />
        <span>{t("Nach Fehlern Zug zurücknehmen anbieten")}</span>
      </label>
    </div>
  );
}

function Badge({ note }: { note: CoachNote }) {
  const src = badgeFor(note.classification);
  if (!src) return null;
  return <img class="cp-badge" src={src} alt={classLabel(note.classification)} width={34} height={34} />;
}

/** The latest rating of the person's move, as a card. */
function VerdictCard({ note, onShow, shown, onTakeback, canTakeback }: { note: CoachNote; onShow: (uci: string | null) => void; shown: string | null; onTakeback?: () => void; canTakeback: boolean }) {
  const color = CLASS_COLOR[note.classification] ?? "var(--accent)";
  const showing = note.better !== null && shown === note.better.uci;
  return (
    <article class="cp-card" key={note.id} style={{ "--tone": color }}>
      <div class="cp-card-top">
        <Badge note={note} />
        <div class="cp-card-title">
          <span class="cp-class">{classLabel(note.classification)}</span>
          {note.san && <span class="cp-move tnum">{note.san}</span>}
        </div>
      </div>
      <p class="cp-headline">{note.headline}</p>
      {note.reasons.map((r, i) => (
        <p class="cp-reason" key={i} style={{ "--i": i + 1 }}>
          {r}
        </p>
      ))}
      {note.extra && <p class="cp-extra">{note.extra}</p>}
      {note.better && (
        <button class={`cp-better${showing ? " on" : ""}`} onClick={() => onShow(showing ? null : note.better!.uci)}>
          <span>{t("Besser war")}</span>
          <b class="tnum">{note.better.san}</b>
          <span class="cp-better-hint">{showing ? t("Pfeil ausblenden") : t("Auf dem Brett zeigen")}</span>
        </button>
      )}
      {note.tip && (
        <div class="cp-tip" style={{ "--i": note.reasons.length + 1 }}>
          <span class="cp-tip-icon"><IconSpark /></span>
          <p>{note.tip}</p>
        </div>
      )}
      {note.takeback && canTakeback && onTakeback && (
        <div class="cp-takeback">
          <p>{note.takeback}</p>
          <button class="btn small" onClick={onTakeback}>
            <IconBack /> {t("Zug zurücknehmen")}
          </button>
        </div>
      )}
    </article>
  );
}

function Bubble({ note }: { note: CoachNote }) {
  return (
    <div class={`cp-bubble kind-${note.kind}`} key={note.id}>
      <p>{note.headline}</p>
    </div>
  );
}

function Meter() {
  const c = useCoach();
  const acc = c.accuracy;
  const segs = useMemo(() => qualitySegments(c.counts).filter((s) => s.value > 0), [c.version]);
  const total = segs.reduce((n, s) => n + s.value, 0);
  if (acc === null) return null;
  return (
    <div class="cp-meter" aria-label={t("Genauigkeit")}>
      <div class="cp-meter-top">
        <span class="cp-meter-label">{t("Genauigkeit")}</span>
        <b class="tnum">{Math.round(acc)} %</b>
      </div>
      <div class="cp-bar" role="img" aria-label={segs.map((s) => `${s.label} ${s.value}`).join(", ")}>
        {segs.map((s) => (
          <i key={s.label} style={{ flex: s.value / total, background: s.color }} title={`${s.label}: ${s.value}`} />
        ))}
      </div>
    </div>
  );
}

const ASKS: { kind: AskKind; label: () => string }[] = [
  { kind: "opening", label: () => t("Eröffnung") },
  { kind: "plan", label: () => t("Plan") },
  { kind: "threats", label: () => t("Gefahren") },
  { kind: "standing", label: () => t("Wer steht besser?") },
];

const ASK_TITLE: Record<AskKind, () => string> = {
  opening: () => t("Eröffnung"),
  plan: () => t("Dein Plan"),
  threats: () => t("Was droht?"),
  standing: () => t("Wer steht besser?"),
};

/** Questions the person can put to Lucena at any time; the answer comes as a card. */
function AskRow({ fen }: { fen: string }) {
  const c = useCoach();
  const [busy, setBusy] = useState<AskKind | null>(null);
  const ask = async (kind: AskKind) => {
    if (busy) return;
    setBusy(kind);
    await coachStore.ask(kind, fen);
    setBusy(null);
  };
  return (
    <div class="cp-ask" role="group" aria-label={t("Frag Lucena")}>
      <span class="cp-ask-label">{t("Frag Lucena")}</span>
      <div class="cp-ask-chips">
        {ASKS.map((a) => (
          <button key={a.kind} class={`cp-chip${c.answer?.kind === a.kind ? " on" : ""}`} disabled={busy !== null} onClick={() => void ask(a.kind)}>
            {busy === a.kind ? t("Denkt nach") : a.label()}
          </button>
        ))}
      </div>
    </div>
  );
}

function AnswerCard() {
  const a = useCoach().answer;
  if (!a) return null;
  const card = a.card;
  return (
    <section class="cp-answer" key={a.id} aria-label={ASK_TITLE[a.kind]()}>
      <header>
        <h3>{card ? card.name : ASK_TITLE[a.kind]()}</h3>
        {card && <span class="cp-eco tnum">{card.eco}</span>}
        <button class="cp-close" aria-label={t("Antwort schließen")} onClick={() => coachStore.closeAnswer()}>
          ×
        </button>
      </header>
      {card?.idea && <p class="cp-ans-idea">{card.idea}</p>}
      {card?.plan && (
        <p class="cp-ans-block">
          <b>{t("Dein Plan")}</b> {card.plan}
        </p>
      )}
      {card?.watch && (
        <p class="cp-ans-block warn">
          <b>{t("Aufpassen")}</b> {card.watch}
        </p>
      )}
      {a.lines.map((l, i) => (
        <p class="cp-ans-line" key={i}>
          {l}
        </p>
      ))}
    </section>
  );
}

/** The opening of the game as a slim line above the questions; a click opens the card. */
function OpeningStrip({ fen }: { fen: string }) {
  const at = useCoach().openingAt(fen);
  if (!at) return null;
  return (
    <button class={`cp-opening${at.left ? " left" : ""}`} onClick={() => void coachStore.ask("opening", fen)}>
      <span class="cp-opening-name">{at.node[1]}</span>
      <span class="cp-eco tnum">{at.node[0]}</span>
      {at.left && <span class="cp-opening-note">{t("Theorie verlassen")}</span>}
    </button>
  );
}

function Summary() {
  const r = useCoach().review;
  if (!r) return null;
  return (
    <section class="cp-summary" aria-label={t("Zusammenfassung")}>
      <h3>{t("Zusammenfassung der Partie")}</h3>
      <p class="cp-closing">{r.closing}</p>
      {r.accuracy !== null && (
        <div class="cp-sum-acc">
          <span class="cp-sum-num tnum">{Math.round(r.accuracy)}</span>
          <span class="cp-sum-unit">% {t("Genauigkeit")}</span>
        </div>
      )}
      {r.verdict && <p>{r.verdict}</p>}
      {r.opening && <p class="cp-sum-line">{r.opening.text}</p>}
      {r.best && <p class="cp-sum-line good">{r.best.text}</p>}
      {r.worst && <p class="cp-sum-line bad">{r.worst.text}</p>}
      {r.weak && <p class="cp-sum-line">{r.weak.text}</p>}
      {r.homework && (
        <div class="cp-tip">
          <span class="cp-tip-icon"><IconSpark /></span>
          <p>{r.homework}</p>
        </div>
      )}
    </section>
  );
}

export function CoachPanel({ fen, history, myColor, gameOver, onHint, onTakeback }: OpponentPanelProps & { onTakeback?: () => void }) {
  const c = useCoach();
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);

  // Every change of the game: bring the notes in line, rate the person's last move, drop a hint arrow.
  useEffect(() => {
    coachStore.sync(history);
    void coachStore.judgeLast(history);
    coachStore.settle(history);
    setShown(null);
    onHint?.(null);
  }, [history.length, gameOver]);

  const show = (uci: string | null) => {
    setShown(uci);
    onHint?.(uci);
  };

  const myTurn = fen.split(" ")[1] === (myColor === "white" ? "w" : "b");
  const verdicts = c.notes.filter((n) => n.kind === "verdict");
  const latest = verdicts[verdicts.length - 1];
  const ownAfter = latest ? c.notes.find((n) => n.kind === "own" && n.ply > latest.ply) : undefined;
  const lead = c.notes[c.notes.length - 1];
  const older = c.notes.filter((n) => n !== latest && n !== ownAfter).slice(-14).reverse();
  const mood = c.thinking ? "think" : (lead?.mood ?? "happy");
  const canTakeback = !gameOver && myTurn && !!latest && latest.ply === history.length - 2;

  const askHint = async () => {
    if (asking || !myTurn || gameOver) return;
    setAsking(true);
    const uci = await coachStore.hint(fen, history.length);
    setAsking(false);
    show(uci);
  };

  return (
    <aside class="cp" aria-label={t("Coach {name}", { name: COACH_NAME })}>
      <header class="cp-head">
        <CoachAvatar mood={mood} size={42} />
        <div class="cp-who">
          <div class="cp-name">{t("Live-Coaching")}</div>
          <div class="cp-sub" aria-live="polite">
            {c.thinking ? <span class="cp-dots">{t("Denkt nach")}<i /><i /><i /></span> : LEVEL_NAME[c.settings.level]()}
          </div>
        </div>
        <button class={`cp-gear${open ? " on" : ""}`} aria-expanded={open} aria-label={t("Einstellungen des Coachs")} onClick={() => setOpen(!open)}>
          <IconSettings />
        </button>
      </header>
      {open && <Settings />}
      <Meter />
      <OpeningStrip fen={fen} />
      <div class="cp-live" aria-live="polite">
        {c.notes.length === 1 && lead.kind === "start" && <Bubble note={lead} />}
        {latest && <VerdictCard note={latest} shown={shown} onShow={show} onTakeback={onTakeback} canTakeback={canTakeback} />}
        {ownAfter && <Bubble note={ownAfter} />}
        {lead && lead.kind === "hint" && lead !== latest && <Bubble note={lead} />}
      </div>
      <div class="cp-actions">
        <button class="btn small" disabled={!myTurn || gameOver || asking} onClick={() => void askHint()}>
          <IconSpark /> {asking ? t("Denkt nach") : coachStore.hintStage(fen) === 1 ? t("Zug zeigen") : t("Hinweis")}
          {c.hints > 0 && <span class="cp-count tnum">{c.hints}</span>}
        </button>
        {onTakeback && (
          <button class="btn small ghost" disabled={!canTakeback} onClick={onTakeback}>
            <IconBack /> {t("Zurücknehmen")}
          </button>
        )}
      </div>
      <AskRow fen={fen} />
      <AnswerCard />
      <Summary />
      {older.length > 0 && (
        <details class="cp-log">
          <summary>
            {t("Bisheriger Verlauf")} <IconChevron />
          </summary>
          <ul>
            {older.map((n) => (
              <li key={n.id} style={{ "--tone": CLASS_COLOR[n.classification] ?? "var(--text-3)" }}>
                {n.classification && <b>{classLabel(n.classification)}</b>} {n.headline}
              </li>
            ))}
          </ul>
        </details>
      )}
    </aside>
  );
}
