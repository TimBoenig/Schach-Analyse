// Picking an opponent: the standard ladder, the special bots (and the coach),
// then colour and time control, then play.
import { useEffect, useMemo, useState } from "preact/hooks";

import { ENGINE_ELO_MAX, ENGINE_ELO_MIN, ENGINE_ELO_STEP, engineLevelName, isFullStrength } from "../../domain/bots/engineMode";
import { t } from "../../i18n";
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

type Filter = "all" | "standard" | "special" | "coach" | "engine";

function BotCard({ def, selected, onPick, onDouble }: { def: OpponentDef; selected: boolean; onPick: () => void; onDouble: () => void }) {
  const character = def.kind === "special";
  return (
    <button class={`pl-card${selected ? " on" : ""}${character ? " special" : ""}${def.kind === "coach" ? " coach" : ""}`} style={{ "--h": String(def.hue) }} aria-pressed={selected} onClick={onPick} onDblClick={onDouble}>
      <Avatar def={def} size={character ? 76 : 52} />
      <span class="pl-card-text">
        <span class="pl-card-name">
          <strong>{def.name}</strong>
          <span class="pl-elo">{eloText(def)}</span>
        </span>
        {def.title && <span class="pl-card-title">{def.title}</span>}
        {character && def.trait && <span class="pl-trait">{def.trait}</span>}
        <span class="pl-card-tag">{def.tagline}</span>
        {character && def.quote && <q class="pl-quote">{def.quote}</q>}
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
  const coach = defs.filter((d) => d.kind === "coach");
  const standard = defs.filter((d) => d.kind === "standard");
  const special = defs.filter((d) => d.kind === "special");
  const engine = defs.find((d) => d.kind === "engine");
  const chosen = defs.find((d) => d.id === setup.botId) ?? standard[2] ?? defs[0];
  const set = (patch: Partial<Setup>) => onSetup({ ...setup, ...patch });
  useEffect(() => {
    if (!defs.some((d) => d.id === setup.botId) && chosen) set({ botId: chosen.id });
  }, [defs.length]);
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
  const sections = useMemo(
    () =>
      [
        { key: "coach" as const, title: t("Der Coach"), sub: t("Spielt gegen dich, erklärt jeden deiner Züge und gibt Tipps."), list: coach },
        { key: "special" as const, title: t("Die Charaktere"), sub: t("Jeder spielt auf seine ganz eigene, extreme Art. Keiner spielt einfach nur gut."), list: special },
        { key: "standard" as const, title: t("Stärkestufen"), sub: t("Ehrliche Gegner vom Anfänger bis zur vollen Engine. Je weiter rechts, desto stärker."), list: standard },
      ].filter((s) => s.list.length && (filter === "all" || filter === s.key)),
    [filter, defs.length],
  );
  if (!chosen) return null;
  const randomBot = () => {
    const pool = defs.filter((d) => d.kind === "special");
    if (pool.length) set({ botId: pool[Math.floor(Math.random() * pool.length)].id });
  };
  const engineCard = engine && (filter === "all" || filter === "engine") && (
    <section key="engine" class="pl-section">
      <header>
        <h2>{t("Engine-Modus")}</h2>
        <p class="muted small">{t("Der schnellste Weg zu einer Partie: Stärke wählen, spielen.")}</p>
      </header>
      <EngineCard def={engine} selected={chosen.id === engine.id} elo={elo} onElo={changeElo} onPick={() => set({ botId: engine.id })} onStart={() => onStart(engine)} />
    </section>
  );
  const rendered = sections.map((s) => (
    <section key={s.key} class={`pl-section ${s.key}`}>
      <header>
        <h2>{s.title}</h2>
        <p class="muted small">{s.sub}</p>
      </header>
      <div class={`pl-grid ${s.key}`}>
        {s.list.map((d) => (
          <BotCard key={d.id} def={d} selected={d.id === chosen.id} onPick={() => set({ botId: d.id })} onDouble={() => onStart(d)} />
        ))}
      </div>
    </section>
  ));
  // Characters first, then the engine mode, then the plain ladder (the coach stays on top when present).
  const order = [...rendered.filter((r) => r.key === "coach"), ...rendered.filter((r) => r.key === "special"), engineCard, ...rendered.filter((r) => r.key === "standard")];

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
        <div class="pl-filters" role="group" aria-label={t("Gegner filtern")}>
          {filters
            .filter((f) => f.show)
            .map((f) => (
              <button key={f.key} class={`chip${filter === f.key ? " on" : ""}`} aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}>
                {f.label}
              </button>
            ))}
          <span class="pl-spacer" />
          <button class="btn small ghost" onClick={randomBot}>
            {t("Zufälliger Charakter")}
          </button>
        </div>
        {order}
      </div>

      <aside class="pl-setup">
        <div class="card pl-setup-card" style={{ "--h": String(chosen.hue) }}>
          <div class="pl-setup-head">
            <Avatar def={chosen} size={72} />
            <div>
              <span class="pl-kicker">{chosen.kind === "special" ? t("Charakter") : chosen.kind === "coach" ? t("Coach") : chosen.kind === "engine" ? t("Engine-Modus") : t("Stärkestufe")}</span>
              <h3>{chosen.name}</h3>
              <span class="pl-sub">
                {chosen.title ?? ""} {chosen.title ? "·" : ""} {eloText(chosen)}
              </span>
            </div>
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
              <button class={`chip${setup.tc === "none" ? " on" : ""}`} aria-pressed={setup.tc === "none"} onClick={() => set({ tc: "none" })}>
                {t("Ohne Uhr")}
              </button>
              {TIME_CONTROLS.map((tc) => (
                <button key={tc.key} class={`chip${setup.tc === tc.key ? " on" : ""}`} aria-pressed={setup.tc === tc.key} onClick={() => set({ tc: tc.key })}>
                  {tc.key}
                </button>
              ))}
            </div>
          </div>

          <button class="btn primary big pl-start" onClick={() => onStart(chosen)}>
            {t("Partie starten")}
          </button>
          <p class="faint small pl-note">{t("Die Partie landet danach in deiner Bibliothek und wird wie jede andere analysiert. In Ranglisten und Vergleichen zählt sie nicht. Unter Einstellungen > Analyse kannst du Bot-Partien auch aus Partienliste und Statistik herausnehmen.")}</p>
        </div>
      </aside>
    </div>
  );
}
