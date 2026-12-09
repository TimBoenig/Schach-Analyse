// Everyone the person can play against, in one list. The bots come from
// domain/bots; the coach registers itself from its own file (add its import below).
import { createBot } from "../../domain/bots/engineBot";
import { roster } from "../../domain/bots/roster";
import { loadBookData } from "../../domain/book";
import { botSearch } from "../../app/playEngine";
import { listOpponents, registerOpponent, type OpponentDef } from "./opponent";

// The coach registers itself in ./coach/register.ts: add `import "./coach/register";` here once that file exists.
let done = false;

/** Registers the bots once; returns every opponent in display order. */
export function opponents(): OpponentDef[] {
  if (!done) {
    done = true;
    for (const spec of roster()) {
      const bot = createBot(spec, { search: botSearch, book: () => loadBookData() });
      registerOpponent({
        id: spec.id,
        kind: spec.kind,
        name: spec.name,
        title: spec.title,
        tagline: spec.tagline,
        elo: spec.elo,
        glyph: spec.glyph,
        hue: spec.hue,
        pickMove: (ctx) => bot.pickMove(ctx),
        start: (info) => bot.start(info),
        finish: (r) => bot.finish(r),
        answerDraw: (info) => bot.answerDraw(info),
      });
    }
  }
  return listOpponents();
}
