// Picking an opponent: one kind at a time (characters, ladder, engine, coach),
// then colour and time control in the card beside it, then play.
import { useEffect, useRef, useState } from "preact/hooks";

import { ENGINE_ELO_MAX, ENGINE_ELO_MIN, ENGINE_ELO_STEP, engineLevelName, isFullStrength } from "../../domain/bots/engineMode";
import { t } from "../../i18n";
import { Foot } from "../kit";
import { getEngineElo, setEngineElo } from "./engineElo";
import { Avatar, eloText } from "./parts";
import type { OpponentDef } from "./opponent";
import { TIME_CONTROLS } from "./timeControls";

export type ColorChoice = "white" | "random" | "black";

export interface Setup {
  botId: string;
  color: ColorChoice;
  /** Key of the time control, "none" = no clock. */
  tc: string;
}

/** Share of the strength bar: 400 is empty, 2800 (or "maximal") is full. */
const power = (elo: number | null) => (elo === null ? 1 : Math.min(1, Math.max(0.04, (elo - 400) / 2400)));

function PowerBar({ elo }: { elo: number | null }) {
  return (
    <span class="pl-power" aria-hidden="true">
      <i style={{ width: `${power(elo) * 100}%` }} />
    </span>
  );
}

/** A character: portrait, name and how it plays. */
function FighterCard({ def, selected, onPick, onDouble }: { def: OpponentDef; selected: boolean; onPick: () => void; onDouble: () => void }) {
  return (
    <button class={`pl-fighter${selected ? " on" : ""}`} aria-pressed={selected} onClick={onPick} onDblClick={onDouble}>
      <Avatar def={def} size={72} />
      <strong>{def.name}</strong>
      <span class="pl-elo">{eloText(def)}</span>
      {def.trait && <span class="pl-trait">{def.trait}</span>}
    </button>
  );
}

/** A rung of the plain ladder (and the coach): one compact row. */
function RungCard({ def, step, selected, onPick, onDouble }: { def: OpponentDef; step?: number; selected: boolean; onPick: () => void; onDouble: () => void }) {
  return (
    <button class={`pl-rung${selected ? " on" : ""}`} aria-pressed={selected} onClick={onPick} onDblClick={onDouble}>
      {step !== undefined && <span class="pl-rung-step">{step}</span>}
      <Avatar def={def} size={44} />
      <span class="pl-rung-text">
        <span class="pl-card-name">
          <strong>{def.name}</strong>
          {def.title && <span class="pl-card-title">{def.title}</span>}
        </span>
        <span class="pl-rung-tag">{def.tagline}</span>
      </span>
      <span class="pl-elo">{eloText(def)}</span>
    </button>
  );
}

/** The engine mode: one slider for the strength, from beginner to full engine. */
function EngineCard({ def, elo, onElo }: { def: OpponentDef; elo: number; onElo: (v: number) => void }) {
  const full = isFullStrength(elo);
  return (
    <div class="card pl-engine">
      <div class="pl-engine-head">
        <Avatar def={def} size={56} />
        <div class="pl-engine-elo" aria-live="polite">
          <b>{full ? t("Maximal") : elo}</b>
          <span>{engineLevelName(elo)}</span>
        </div>
      </div>
      <input
        class="pl-slider"
        type="range"
        min={ENGINE_ELO_MIN}
        max={ENGINE_ELO_MAX}
        step={ENGINE_ELO_STEP}
        value={elo}
        aria-label={t("Spielstärke der Engine")}
        style={{ "--p": `${((elo - ENGINE_ELO_MIN) / (ENGINE_ELO_MAX - ENGINE_ELO_MIN)) * 100}%` }}
        onInput={(e) => onElo(Number(e.currentTarget.value))}
      />
      <div class="pl-slider-scale" aria-hidden="true">
        <span>{ENGINE_ELO_MIN}</span>
        <span>1200</span>
        <span>2000</span>
        <span>{t("Maximal")}</span>
      </div>
      <span class="faint small">{t("Die Zahl ist ein grober Richtwert, keine genaue Wertung.")}</span>
    </div>
  );
}

export function Lobby({ defs, setup, onSetup, onStart, resume }: { defs: OpponentDef[]; setup: Setup; onSetup: (s: Setup) => void; onStart: (def: OpponentDef) => void; resume: { def: OpponentDef; plies: number; onResume: () => void; onDiscard: () => void } | null }) {
  const [elo, setElo] = useState(getEngineElo);
  const setupRef = useRef<HTMLElement>(null);
  const [setupSeen, setSetupSeen] = useState(false);
  const lastPick = useRef<Partial<Record<OpponentDef["kind"], OpponentDef>>>({});
  const coach = defs.filter((d) => d.kind === "coach");
  const standard = defs.filter((d) => d.kind === "standard");
  const special = defs.filter((d) => d.kind === "special");
  const engine = defs.filter((d) => d.kind === "engine");
  const chosen = defs.find((d) => d.id === setup.botId) ?? standard[2] ?? defs[0];
  const set = (patch: Partial<Setup>) => onSetup({ ...setup, ...patch });
  useEffect(() => {
    if (!defs.some((d) => d.id === setup.botId) && chosen) set({ botId: chosen.id });
  }, [defs.length]);
  // The phone dock hides while the duel card itself is on screen.
  useEffect(() => {
    const el = setupRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setSetupSeen(e.isIntersecting), { threshold: 0.25 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const changeElo = (v: number) => {
    setEngineElo(v);
    setElo(getEngineElo());
  };

  if (!chosen) return null;
  const pick = (d: OpponentDef) => set({ botId: d.id });
  const kinds = [
    { label: t("Charaktere"), list: special },
    { label: t("Stärkestufen"), list: standard },
    { label: t("Engine"), list: engine },
    { label: t("Coach"), list: coach },
  ].filter((k) => k.list.length > 0);
  // The last pick of each kind comes back when its tab is opened again.
  const open = (list: OpponentDef[]) => {
    lastPick.current[chosen.kind] = chosen;
    pick(lastPick.current[list[0].kind] ?? list[list.length > 2 ? 2 : 0]);
  };
  const tcLabel = setup.tc === "none" ? t("Ohne Uhr") : setup.tc;

  return (
    <div class="pl-lobby">
      <div class="pl-pick">
        {resume && (
          <div class="card pl-resume">
            <Avatar def={resume.def} size={44} />
            <div class="pl-resume-text">
              <strong>{t("Deine Partie gegen {name} läuft noch", { name: resume.def.name })}</strong>
              <span class="muted small">{t("{plies} Halbzüge gespielt. Du kannst genau dort weitermachen.", { plies: resume.plies })}</span>
            </div>
            <button class="btn primary" onClick={resume.onResume}>
              {t("Weiterspielen")}
            </button>
            <button class="btn ghost" onClick={resume.onDiscard}>
              {t("Verwerfen")}
            </button>
          </div>
        )}
        <div class="pl-tabs" role="tablist" aria-label={t("Gegner")}>
          {kinds.map((k) => (
            <button key={k.label} role="tab" aria-selected={k.list.includes(chosen)} class={k.list.includes(chosen) ? "on" : ""} onClick={() => !k.list.includes(chosen) && open(k.list)}>
              {k.label}
            </button>
          ))}
        </div>
        {chosen.kind === "special" && <div class="pl-fighters">{special.map((d) => <FighterCard key={d.id} def={d} selected={d.id === chosen.id} onPick={() => pick(d)} onDouble={() => onStart(d)} />)}</div>}
        {chosen.kind === "standard" && <div class="pl-rungs">{standard.map((d, i) => <RungCard key={d.id} def={d} step={i + 1} selected={d.id === chosen.id} onPick={() => pick(d)} onDouble={() => onStart(d)} />)}</div>}
        {chosen.kind === "engine" && <EngineCard def={chosen} elo={elo} onElo={changeElo} />}
        {chosen.kind === "coach" && <div class="pl-rungs">{coach.map((d) => <RungCard key={d.id} def={d} selected={d.id === chosen.id} onPick={() => pick(d)} onDouble={() => onStart(d)} />)}</div>}
      </div>

      <aside class="pl-setup" ref={setupRef}>
        <div class="card pl-setup-card">
          <div class="pl-setup-who">
            <Avatar def={chosen} size={72} />
            <div>
              <h3>{chosen.name}</h3>
              <span class="pl-sub">
                {chosen.title ? `${chosen.title} · ` : ""}
                {eloText(chosen)}
              </span>
              <PowerBar elo={chosen.kind === "engine" ? (isFullStrength(elo) ? null : elo) : chosen.elo} />
            </div>
          </div>
          <p class="pl-setup-tag">{chosen.tagline}</p>

          <div class="pl-field">
            <span class="pl-label">{t("Deine Farbe")}</span>
            <div class="pl-seg" role="group" aria-label={t("Deine Farbe")}>
              {(["white", "random", "black"] as const).map((c) => (
                <button key={c} class={setup.color === c ? "on" : ""} aria-pressed={setup.color === c} onClick={() => set({ color: c })}>
                  <span class={`pl-swatch ${c}`} />
                  {c === "white" ? t("Weiß") : c === "black" ? t("Schwarz") : t("Zufall")}
                </button>
              ))}
            </div>
          </div>

          <div class="pl-field">
            <span class="pl-label">{t("Bedenkzeit")}</span>
            <div class="pl-times" role="group" aria-label={t("Bedenkzeit")}>
              <button class={setup.tc === "none" ? "on" : ""} aria-pressed={setup.tc === "none"} onClick={() => set({ tc: "none" })}>
                {t("Ohne Uhr")}
              </button>
              {TIME_CONTROLS.map((tc) => (
                <button key={tc.key} class={setup.tc === tc.key ? "on" : ""} aria-pressed={setup.tc === tc.key} onClick={() => set({ tc: tc.key })}>
                  {tc.key}
                </button>
              ))}
            </div>
          </div>

          <button class="btn primary big pl-start" onClick={() => onStart(chosen)}>
            {t("Partie starten")}
          </button>
          <Foot label={t("Was passiert mit der Partie?")}>
            {t("Die Partie landet danach in deiner Bibliothek und wird wie jede andere analysiert. In der Liga und in Vergleichen zählt sie nicht. Unter Einstellungen > Analyse kannst du Bot-Partien auch aus Partienliste und Statistik herausnehmen.")}
          </Foot>
        </div>
      </aside>

      {/* Phones and tablets: the chosen opponent stays at hand while scrolling the list. */}
      <div class={`pl-dock${setupSeen ? " away" : ""}`}>
        <Avatar def={chosen} size={40} />
        <button class="pl-dock-text" onClick={() => setupRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}>
          <strong>{chosen.name}</strong>
          <span>
            {eloText(chosen)} · {tcLabel}
          </span>
        </button>
        <button class="btn primary pl-dock-go" onClick={() => onStart(chosen)}>
          {t("Spielen")}
        </button>
      </div>
    </div>
  );
}
