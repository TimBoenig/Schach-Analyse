// How two players do in the openings they both play: only from MIN_LINE_GAMES
// games per player and with a significant score gap.

import { MIN_LINE_GAMES, scoresDiffer } from "../profile/evidence";
import type { PlayerProfile } from "../profile/models";
import { openingLabel, type OpeningStat } from "../profile/openings";

export interface SharedOpening {
  name: string;
  color: "white" | "black";
  mine: { games: number; score_pct: number };
  theirs: { games: number; score_pct: number };
  /** Who clearly scores better (null: within noise). */
  better: "me" | "them" | null;
}

/** Openings both play with the same colour, each from MIN_LINE_GAMES games on; most played first. */
export function sharedOpenings(me: PlayerProfile, them: PlayerProfile, limit = 5): SharedOpening[] {
  const out: SharedOpening[] = [];
  for (const color of ["white", "black"] as const) {
    const theirs = new Map((them.openings?.[color] ?? []).map((o) => [o.name, o]));
    for (const a of me.openings?.[color] ?? []) {
      const b = theirs.get(a.name) as OpeningStat | undefined;
      if (!b || a.score_pct === null || b.score_pct === null || a.games < MIN_LINE_GAMES || b.games < MIN_LINE_GAMES) continue;
      const differ = scoresDiffer(a, b, undefined, MIN_LINE_GAMES);
      out.push({
        name: openingLabel(a.name),
        color,
        mine: { games: a.games, score_pct: a.score_pct },
        theirs: { games: b.games, score_pct: b.score_pct },
        better: differ ? (a.score_pct > b.score_pct ? "me" : "them") : null,
      });
    }
  }
  return out.sort((x, y) => y.mine.games + y.theirs.games - (x.mine.games + x.theirs.games)).slice(0, limit);
}
