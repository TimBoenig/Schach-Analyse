// Picking an opponent: the standard ladder, the special bots (and the coach),
// then colour and time control, then play.
import { useEffect, useMemo, useState } from "preact/hooks";

import { t } from "../../i18n";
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

type Filter = "all" | "standard" | "special" | "coach";

function BotCard({ def, selected, onPick, onDouble }: { def: OpponentDef; selected: boolean; onPick: () => void; onDouble: () => void }) {
  return (
    <button class={`pl-card${selected ? " on" : ""}${def.kind === "special" ? " special" : ""}${def.kind === "coach" ? " coach" : ""}`} style={{ "--h": String(def.hue) }} aria-pressed={selected} onClick={onPick} onDblClick={onDouble}>
      <Avatar def={def} size={52} />
      <span class="pl-card-text">
        <span class="pl-card-name">
          <strong>{def.name}</strong>
          <span class="pl-elo">{eloText(def)}</span>
        </span>
        {def.title && <span class="pl-card-title">{def.title}</span>}
        <span class="pl-card-tag">{def.tagline}</span>
      </span>
    </button>
  );
}

export function Lobby({ defs, setup, onSetup, onStart, resume }: { defs: OpponentDef[]; setup: Setup; onSetup: (s: Setup) => void; onStart: (def: OpponentDef) => void; resume: { def: OpponentDef; plies: number; onResume: () => void; onDiscard: () => void } | null }) {
  const [filter, setFilter] = useState<Filter>("all");
  const coach = defs.filter((d) => d.kind === "coach");
  const standard = defs.filter((d) => d.kind === "standard");
  const special = defs.filter((d) => d.kind === "special");
  const chosen = defs.find((d) => d.id === setup.botId) ?? standard[3] ?? defs[0];
  const set = (patch: Partial<Setup>) => onSetup({ ...setup, ...patch });
  useEffect(() => {
    if (!defs.some((d) => d.id === setup.botId) && chosen) set({ botId: chosen.id });
  }, [defs.length]);

  const filters: { key: Filter; label: string; show: boolean }[] = [
    { key: "all", label: t("Alle"), show: true },
    { key: "coach", label: t("Coach"), show: coach.length > 0 },
    { key: "standard", label: t("Standard-Bots"), show: true },
    { key: "special", label: t("Spezial-Bots"), show: true },
  ];
  const sections = useMemo(
    () =>
      [
        { key: "coach" as const, title: t("Der Coach"), sub: t("Spielt gegen dich, erklärt jeden deiner Züge und gibt Tipps."), list: coach },
        { key: "special" as const, title: t("Spezial-Bots"), sub: t("Jeder spielt auf seine eigene Art. Manche verschenken Figuren, andere stellen Fallen."), list: special },
        { key: "standard" as const, title: t("Standard-Bots"), sub: t("Von Anfänger bis Engine. Je weiter unten, desto stärker."), list: standard },
      ].filter((s) => s.list.length && (filter === "all" || filter === s.key)),
    [filter, defs.length],
  );
  if (!chosen) return null;
  const randomBot = () => {
    const pool = defs.filter((d) => d.kind !== "coach");
    set({ botId: pool[Math.floor(Math.random() * pool.length)].id });
  };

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
            {t("Zufälliger Gegner")}
          </button>
        </div>
        {sections.map((s) => (
          <section key={s.key} class="pl-section">
            <header>
              <h2>{s.title}</h2>
              <p class="muted small">{s.sub}</p>
            </header>
            <div class="pl-grid">
              {s.list.map((d) => (
                <BotCard key={d.id} def={d} selected={d.id === chosen.id} onPick={() => set({ botId: d.id })} onDouble={() => onStart(d)} />
              ))}
            </div>
          </section>
        ))}
      </div>

      <aside class="pl-setup">
        <div class="card pl-setup-card" style={{ "--h": String(chosen.hue) }}>
          <div class="pl-setup-head">
            <Avatar def={chosen} size={72} />
            <div>
              <span class="pl-kicker">{chosen.kind === "special" ? t("Spezial-Bot") : chosen.kind === "coach" ? t("Coach") : t("Standard-Bot")}</span>
              <h3>{chosen.name}</h3>
              <span class="pl-sub">
                {chosen.title ?? ""} {chosen.title ? "·" : ""} {eloText(chosen)}
              </span>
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
          <p class="faint small pl-note">{t("Die Partie landet danach in deiner Bibliothek und wird wie jede andere analysiert. In Ranglisten und Vergleichen zählt sie nicht.")}</p>
        </div>
      </aside>
    </div>
  );
}
