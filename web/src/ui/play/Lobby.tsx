// Picking an opponent: the characters, the engine mode, the plain ladder (and the
// coach), then colour and time control in the duel card, then play.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";

import { ENGINE_ELO_MAX, ENGINE_ELO_MIN, ENGINE_ELO_STEP, engineLevelName, isFullStrength } from "../../domain/bots/engineMode";
import { t } from "../../i18n";
import { getEngineElo, setEngineElo } from "./engineElo";
import { Avatar, eloText, Me } from "./parts";
import type { OpponentDef } from "./opponent";
import { TIME_CONTROLS } from "./timeControls";

export type ColorChoice = "white" | "random" | "black";

export interface Setup {
  botId: string;
  color: ColorChoice;
  /** Key of the time control, "none" = no clock. */
  tc: string;
}

type Filter = "all" | "standard" | "special" | "coach" | "engine";

/** Share of the strength bar: 400 is empty, 2800 (or "maximal") is full. */
const power = (elo: number | null) => (elo === null ? 1 : Math.min(1, Math.max(0.04, (elo - 400) / 2400)));

function PowerBar({ elo }: { elo: number | null }) {
  return (
    <span class="pl-power" aria-hidden="true">
      <i style={{ width: `${power(elo) * 100}%` }} />
    </span>
  );
}

/** A character: a tall portrait card tinted with its own hue. */
function FighterCard({ def, selected, onPick, onDouble }: { def: OpponentDef; selected: boolean; onPick: () => void; onDouble: () => void }) {
  return (
    <button class={`pl-fighter${selected ? " on" : ""}`} style={{ "--h": String(def.hue) }} aria-pressed={selected} onClick={onPick} onDblClick={onDouble}>
      <span class="pl-fighter-art">
        <Avatar def={def} size={84} />
        <span class="pl-fighter-elo">{eloText(def)}</span>
      </span>
      <span class="pl-fighter-text">
        <strong>{def.name}</strong>
        {def.title && <span class="pl-card-title">{def.title}</span>}
        {def.trait && <span class="pl-trait">{def.trait}</span>}
        <span class="pl-fighter-tag">{def.tagline}</span>
      </span>
      <PowerBar elo={def.elo} />
    </button>
  );
}

/** A rung of the plain ladder (and the coach): one compact row. */
function RungCard({ def, step, selected, onPick, onDouble }: { def: OpponentDef; step?: number; selected: boolean; onPick: () => void; onDouble: () => void }) {
  return (
    <button class={`pl-rung${selected ? " on" : ""}`} style={{ "--h": String(def.hue) }} aria-pressed={selected} onClick={onPick} onDblClick={onDouble}>
      {step !== undefined && <span class="pl-rung-step">{step}</span>}
      <Avatar def={def} size={44} />
      <span class="pl-rung-text">
        <span class="pl-card-name">
          <strong>{def.name}</strong>
          {def.title && <span class="pl-card-title">{def.title}</span>}
        </span>
        <span class="pl-rung-tag">{def.tagline}</span>
      </span>
      <span class="pl-rung-side">
        <span class="pl-elo">{eloText(def)}</span>
        <PowerBar elo={def.elo} />
      </span>
    </button>
  );
}

/** The engine mode: one slider for the strength, from beginner to full engine. */
function EngineCard({ def, selected, elo, onElo, onPick, onStart }: { def: OpponentDef; selected: boolean; elo: number; onElo: (v: number) => void; onPick: () => void; onStart: () => void }) {
  const full = isFullStrength(elo);
  return (
    <div class={`pl-engine${selected ? " on" : ""}`} style={{ "--h": String(def.hue) }} onClick={onPick}>
      <Avatar def={def} size={64} />
      <div class="pl-engine-body">
        <div class="pl-engine-head">
          <div>
            <strong>{t("Engine-Modus")}</strong>
            <span class="pl-card-tag">{t("Stell die Spielstärke mit dem Regler ein und leg los. Ganz ohne Charakter, nur Schach.")}</span>
          </div>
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
          onInput={(e) => {
            onPick();
            onElo(Number(e.currentTarget.value));
          }}
        />
        <div class="pl-slider-scale" aria-hidden="true">
          <span>{ENGINE_ELO_MIN}</span>
          <span>1200</span>
          <span>2000</span>
          <span>{t("Maximal")}</span>
        </div>
        <div class="pl-engine-foot">
          <span class="faint small">{t("Die Zahl ist ein grober Richtwert, keine genaue Wertung.")}</span>
          <button class="btn primary" onClick={onStart}>
            {t("Gegen die Engine spielen")}
          </button>
        </div>
      </div>
    </div>
  );
}

export function Lobby({ defs, setup, onSetup, onStart, resume }: { defs: OpponentDef[]; setup: Setup; onSetup: (s: Setup) => void; onStart: (def: OpponentDef) => void; resume: { def: OpponentDef; plies: number; onResume: () => void; onDiscard: () => void } | null }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [elo, setElo] = useState(getEngineElo);
  const setupRef = useRef<HTMLElement>(null);
  const [setupSeen, setSetupSeen] = useState(false);
  const coach = defs.filter((d) => d.kind === "coach");
  const standard = defs.filter((d) => d.kind === "standard");
  const special = defs.filter((d) => d.kind === "special");
  const engine = defs.find((d) => d.kind === "engine");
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

  const filters: { key: Filter; label: string; show: boolean }[] = [
    { key: "all", label: t("Alle"), show: true },
    { key: "special", label: t("Charaktere"), show: special.length > 0 },
    { key: "engine", label: t("Engine-Modus"), show: Boolean(engine) },
    { key: "standard", label: t("Stärkestufen"), show: true },
    { key: "coach", label: t("Coach"), show: coach.length > 0 },
  ];
  const visible = (key: Filter) => filter === "all" || filter === key;
  const head = useMemo(
    () => ({
      coach: { title: t("Der Coach"), sub: t("Spielt gegen dich, erklärt jeden deiner Züge und gibt Tipps.") },
      special: { title: t("Die Charaktere"), sub: t("Jeder spielt auf seine ganz eigene, extreme Art. Keiner spielt einfach nur gut.") },
      engine: { title: t("Engine-Modus"), sub: t("Der schnellste Weg zu einer Partie: Stärke wählen, spielen.") },
      standard: { title: t("Stärkestufen"), sub: t("Ehrliche Gegner vom Anfänger bis zur vollen Engine. Je weiter unten, desto stärker.") },
    }),
    [],
  );
  if (!chosen) return null;
  const randomBot = () => {
    if (special.length) set({ botId: special[Math.floor(Math.random() * special.length)].id });
  };
  const pick = (d: OpponentDef) => set({ botId: d.id });
  const section = (key: Exclude<Filter, "all">, body: preact.ComponentChildren) => (
    <section key={key} class={`pl-section pl-sec-${key}`}>
      <header>
        <h2>{head[key].title}</h2>
        <p class="muted small">{head[key].sub}</p>
      </header>
      {body}
    </section>
  );
  const kindLabel = chosen.kind === "special" ? t("Charakter") : chosen.kind === "coach" ? t("Coach") : chosen.kind === "engine" ? t("Engine-Modus") : t("Stärkestufe");
  const tcLabel = setup.tc === "none" ? t("Ohne Uhr") : setup.tc;

  return (
    <div class="pl-lobby">
      <div class="pl-pick">
        <div class="pl-hero">
          <div class="pl-hero-text">
            <span class="pl-kicker">{t("Spielen")}</span>
            <h1>{t("Such dir einen Gegner aus.")}</h1>
            <p>{t("Acht Charaktere mit eigenem Kopf, eine Engine mit Regler und der Coach, der mitlernt. Jede Partie wird danach analysiert.")}</p>
          </div>
          <div class="pl-hero-faces" aria-hidden="true">
            {special.map((d) => (
              <Avatar key={d.id} def={d} size={54} />
            ))}
          </div>
        </div>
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
        <div class="pl-filters">
          <div class="pl-tabs" role="group" aria-label={t("Gegner filtern")}>
            {filters
              .filter((f) => f.show)
              .map((f) => (
                <button key={f.key} class={filter === f.key ? "on" : ""} aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}>
                  {f.label}
                </button>
              ))}
          </div>
          {special.length > 0 && (
            <button class="btn small ghost pl-dice" onClick={randomBot}>
              {t("Zufälliger Charakter")}
            </button>
          )}
        </div>
        {/* Coach on top when present, then the characters, the engine mode and the plain ladder. */}
        {coach.length > 0 && visible("coach") && section("coach", <div class="pl-rungs">{coach.map((d) => <RungCard key={d.id} def={d} selected={d.id === chosen.id} onPick={() => pick(d)} onDouble={() => onStart(d)} />)}</div>)}
        {special.length > 0 && visible("special") && section("special", <div class="pl-fighters">{special.map((d) => <FighterCard key={d.id} def={d} selected={d.id === chosen.id} onPick={() => pick(d)} onDouble={() => onStart(d)} />)}</div>)}
        {engine && visible("engine") && section("engine", <EngineCard def={engine} selected={chosen.id === engine.id} elo={elo} onElo={changeElo} onPick={() => pick(engine)} onStart={() => onStart(engine)} />)}
        {standard.length > 0 && visible("standard") && section("standard", <div class="pl-rungs ladder">{standard.map((d, i) => <RungCard key={d.id} def={d} step={i + 1} selected={d.id === chosen.id} onPick={() => pick(d)} onDouble={() => onStart(d)} />)}</div>)}
      </div>

      <aside class="pl-setup" ref={setupRef}>
        <div class="card pl-setup-card" style={{ "--h": String(chosen.hue) }}>
          <div class="pl-duel" aria-hidden="true">
            <span class="pl-duel-me">
              <Me color={setup.color === "black" ? "black" : "white"} size={52} />
              <span>{t("Du")}</span>
            </span>
            <span class="pl-vs" />
            <span class="pl-duel-opp">
              <Avatar def={chosen} size={96} />
            </span>
          </div>
          <div class="pl-setup-who">
            <span class="pl-kicker">{kindLabel}</span>
            <h3>{chosen.name}</h3>
            <span class="pl-sub">
              {chosen.title ? `${chosen.title} · ` : ""}
              {eloText(chosen)}
            </span>
            <PowerBar elo={chosen.kind === "engine" ? (isFullStrength(elo) ? null : elo) : chosen.elo} />
          </div>
          <p class="pl-setup-tag">{chosen.tagline}</p>
          {chosen.kind === "special" && chosen.quote && <q class="pl-quote big">{chosen.quote}</q>}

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
          <p class="faint small pl-note">{t("Die Partie landet danach in deiner Bibliothek und wird wie jede andere analysiert. In der Liga und in Vergleichen zählt sie nicht. Unter Einstellungen > Analyse kannst du Bot-Partien auch aus Partienliste und Statistik herausnehmen.")}</p>
        </div>
      </aside>

      {/* Phones and tablets: the chosen opponent stays at hand while scrolling the list. */}
      <div class={`pl-dock${setupSeen ? " away" : ""}`} style={{ "--h": String(chosen.hue) }}>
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
