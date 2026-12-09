// Everyone the person can play against, in one list. The bots come from
// domain/bots; the coach registers itself from its own file (add its import below).
import { createBot, type BotPlayer } from "../../domain/bots/engineBot";
import { clampEngineElo, engineSpec } from "../../domain/bots/engineMode";
import { roster } from "../../domain/bots/roster";
import type { BotSpec } from "../../domain/bots/types";
import { loadBookData } from "../../domain/book";
import { botSearch } from "../../app/playEngine";
import { t } from "../../i18n";
import { getEngineElo } from "./engineElo";
import { listOpponents, registerOpponent, type OpponentDef } from "./opponent";

// The coach registers itself from its own file.
import "./coach/register";
let done = false;

const deps = { search: botSearch, book: () => loadBookData() };

function fromBot(spec: BotSpec, bot: () => BotPlayer): OpponentDef {
  return {
    id: spec.id,
    kind: spec.kind,
    name: spec.name,
    title: spec.title,
    tagline: spec.tagline,
    trait: spec.trait,
    quote: spec.voice.greet[0],
    elo: spec.elo,
    glyph: spec.glyph,
    hue: spec.hue,
    pickMove: (ctx) => bot().pickMove(ctx),
    start: (info) => bot().start(info),
    finish: (r) => bot().finish(r),
    answerDraw: (info) => bot().answerDraw(info),
  };
}

/** The engine mode: a bot built from the slider position each time a game starts. */
function engineOpponent(): OpponentDef {
  let bot: BotPlayer | null = null;
  const current = (): BotPlayer => (bot ??= createBot(engineSpec(getEngineElo()), deps));
  const spec = () => engineSpec(getEngineElo());
  return {
    ...fromBot(spec(), current),
    // Strength and level follow the slider, so these are read when needed.
    get title() {
      return spec().title;
    },
    get elo() {
      return spec().elo;
    },
    get name() {
      return t("Engine");
    },
    start(info) {
      bot = createBot(engineSpec(clampEngineElo(getEngineElo())), deps);
      return bot.start(info);
    },
  } as OpponentDef;
}

/** Registers the bots once; returns every opponent in display order. */
export function opponents(): OpponentDef[] {
  if (!done) {
    done = true;
    for (const spec of roster()) {
      const bot = createBot(spec, deps);
      registerOpponent(fromBot(spec, () => bot));
    }
    registerOpponent(engineOpponent());
  }
  return listOpponents();
}
