// Registers Lucena as an opponent: the one who rates every move, explains it and
// plays at the strength the person picks (or adapts to them).
import { levelById } from "../../../domain/coach";
import { t } from "../../../i18n";
import { COACH_NAME } from "../../Coach";
import { registerOpponent, type OpponentDef } from "../opponent";
import { CoachPanel } from "./CoachPanel";
import { coachStore } from "./store";

export const COACH_ID = "coach";

export const coachOpponent: OpponentDef = {
  id: COACH_ID,
  kind: "coach",
  name: COACH_NAME,
  tagline: t("Spielt mit dir, bewertet jeden Zug, erklärt das Warum und gibt dir Tipps."),
  elo: null,
  glyph: "q",
  hue: 258,
  async pickMove(ctx) {
    coachStore.setThinking(true);
    try {
      coachStore.sync(ctx.history);
      const verdict = await coachStore.judgeLast(ctx.history);
      const { uci, thinkMs } = await coachStore.reply(ctx.fen, ctx.history, verdict);
      return { uci, thinkMs: Math.max(thinkMs, levelById(coachStore.settings.level).thinkMs) };
    } finally {
      coachStore.setThinking(false);
    }
  },
  start: ({ myColor }) => {
    coachStore.begin(myColor);
  },
  finish: (result) => {
    coachStore.finish(result);
  },
  Panel: CoachPanel,
};

registerOpponent(coachOpponent);
