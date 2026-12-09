// Play against a bot: the lobby picks the opponent, GameScreen plays the game.
import { useEffect, useMemo, useState } from "preact/hooks";

import { warmUpPlayEngine } from "../../app/playEngine";
import { t } from "../../i18n";
import { PageHeader } from "../Layout";
import { navigate } from "../router";
import { GameScreen, type GameConfig } from "./GameScreen";
import { Lobby, type Setup } from "./Lobby";
import { opponents } from "./opponents";
import type { OpponentDef, PlayColor } from "./opponent";
import { setEngineElo } from "./engineElo";
import { clearSaved, readSaved } from "./saved";
import { setSoundOn, soundOn } from "./sounds";
import { timeControlByKey } from "./timeControls";

const SETUP_KEY = "schach.play.setup";
const DEFAULT_SETUP: Setup = { botId: "lena", color: "white", tc: "none" };

function loadSetup(bot?: string): Setup {
  let s = DEFAULT_SETUP;
  try {
    const v = JSON.parse(localStorage.getItem(SETUP_KEY) ?? "null") as Partial<Setup> | null;
    if (v) s = { botId: String(v.botId ?? s.botId), color: v.color === "black" || v.color === "random" ? v.color : "white", tc: String(v.tc ?? "none") };
  } catch {
    // Broken storage: defaults.
  }
  return bot ? { ...s, botId: bot } : s;
}

interface Running {
  def: OpponentDef;
  config: GameConfig;
  /** New value per game, so a rematch starts a fresh screen. */
  id: number;
}

export function PlayView({ bot }: { bot?: string }) {
  const defs = useMemo(() => opponents(), []);
  const [setup, setSetup] = useState<Setup>(() => loadSetup(bot));
  const [running, setRunning] = useState<Running | null>(null);
  // A game against a bot that no longer exists cannot be resumed.
  const readKnown = () => {
    const s = readSaved();
    if (s && !defs.some((d) => d.id === s.botId)) {
      clearSaved();
      return null;
    }
    return s;
  };
  const [saved, setSaved] = useState(readKnown);
  const [sound, setSound] = useState(soundOn);
  useEffect(() => warmUpPlayEngine(), []);
  useEffect(() => {
    try {
      localStorage.setItem(SETUP_KEY, JSON.stringify(setup));
    } catch {
      // Not persisted.
    }
  }, [setup]);
  useEffect(() => window.scrollTo(0, 0), [running?.id]);

  const begin = (def: OpponentDef, color: PlayColor, resume?: GameConfig["resume"]) => {
    if (resume?.engineElo) setEngineElo(resume.engineElo);
    setRunning({ def, id: Date.now(), config: { myColor: color, tc: timeControlByKey(resume ? (saved?.tcKey ?? null) : setup.tc === "none" ? null : setup.tc), resume } });
  };

  const start = (def: OpponentDef) => {
    clearSaved();
    setSaved(null);
    const color: PlayColor = setup.color === "random" ? (Math.random() < 0.5 ? "white" : "black") : setup.color;
    begin(def, color);
  };

  const resumeDef = saved ? defs.find((d) => d.id === saved.botId) : undefined;
  const toggleSound = () => {
    setSoundOn(!sound);
    setSound(!sound);
  };

  const actions = (
    <button class="btn small ghost" onClick={toggleSound} aria-pressed={sound} title={t("Spielgeräusche")}>
      {sound ? t("Ton an") : t("Ton aus")}
    </button>
  );

  if (running) {
    return (
      <div class="pl-page">
        <PageHeader title={t("Gegen {name}", { name: running.def.name })} actions={actions} tabs={false} />
        <GameScreen
          key={running.id}
          def={running.def}
          config={running.config}
          onExit={() => {
            setRunning(null);
            setSaved(readKnown());
            navigate({ view: "play" }, true);
          }}
          onRematch={(color) => begin(running.def, color)}
        />
      </div>
    );
  }

  return (
    <div class="pl-page">
      <PageHeader actions={actions} />
      <Lobby
        defs={defs}
        setup={setup}
        onSetup={setSetup}
        onStart={start}
        resume={
          saved && resumeDef
            ? {
                def: resumeDef,
                plies: saved.ucis.length,
                onResume: () => begin(resumeDef, saved.myColor, saved),
                onDiscard: () => {
                  clearSaved();
                  setSaved(null);
                },
              }
            : null
        }
      />
    </div>
  );
}
