import { describe, expect, it } from "vitest";

import { GameFeatures, type StyleCounts } from "../../src/domain/profile/features";
import { buildStyle, gambitSide, styleEvidence } from "../../src/domain/profile/style";

interface Opts {
  checks: number;
  storms: number;
  trades: number;
  opp: Partial<StyleCounts>;
  opening?: string;
  color?: "white" | "black";
  draw?: boolean;
  volatility?: number;
  endgame?: boolean;
  motifs?: number;
}

/** A game seen through the style signals only (30 own moves, 30 opponent moves). */
function feat(i: number, o: Opts): GameFeatures {
  const rec = {
    opening: o.opening ?? "Italian Game",
    user_color: o.color ?? "white",
    is_win: !o.draw && i % 2 === 0,
    is_draw: Boolean(o.draw),
    is_loss: !o.draw && i % 2 === 1,
    game_acc: 80,
    tactics_data: { tactical_themes: { fork: o.motifs ?? 1 } },
  };
  const f = new GameFeatures(rec as never, `g${i}`, null, "2026.06.01", 1500, 1500, false);
  f.moves = Array.from({ length: 30 }, () => ({ classification: "Good" }) as never);
  f.checks = o.checks;
  f.pawn_storm_moves = o.storms;
  f.trade_offers = o.trades;
  f.equal_trades = o.trades * 2;
  f.wp_volatility = o.volatility ?? 0.06;
  f.reached_endgame = o.endgame ?? i % 2 === 0;
  f.opp = { moves: 30, checks: 2, captures: 6, equal_trades: o.trades * 2, trade_offers: 2, pawn_storm_moves: 1, ...o.opp };
  return f;
}

// Small game-to-game noise, so the Welch test sees a real spread.
const jitter = (i: number) => (i % 3) - 1;

describe("style read against the opponents of the same games", () => {
  it("names an attacker from clearly more checks and storms than the opponents, with the numbers as reasons", () => {
    const games = Array.from({ length: 24 }, (_, i) => feat(i, { checks: 8 + jitter(i), storms: 4 + jitter(i), trades: 2, opp: { checks: 2 + jitter(i), pawn_storm_moves: 1 }, motifs: 3 }));
    const ev = styleEvidence(games);
    expect(ev.map((e) => [e.key, e.side])).toEqual([
      ["checks", 1],
      ["storms", 1],
      ["trades", 0],
    ]);
    const style = buildStyle(games, [])!;
    expect(style.type_key).toBe("attacker");
    expect(style.certainty).not.toBe("balanced");
    expect(style.games).toBe(24);
    // The type's own evidence comes first, with the player's and the opponents' averages.
    expect(style.reasons![0]).toContain("Schachgebote pro 40 Züge: du 10,7, deine Gegner in denselben Partien 2,7.");
  });

  it("calls a player balanced when no habit differs from the opponents and the axes stay near the middle", () => {
    const games = Array.from({ length: 24 }, (_, i) =>
      feat(i, { checks: 3 + jitter(i), storms: 1, trades: 3, opp: { checks: 3 + jitter(i), pawn_storm_moves: 1, trade_offers: 3 }, draw: i % 6 === 0, volatility: 0.06, motifs: 1 }),
    );
    expect(styleEvidence(games).every((e) => e.side === 0)).toBe(true);
    const style = buildStyle(games, [])!;
    expect([style.type_key, style.certainty, style.subtitle]).toEqual(["universal", "balanced", null]);
    expect(style.reasons).toHaveLength(1);
  });

  it("makes a gambit player only from gambits the player offered, beyond chance", () => {
    const attack = { checks: 8, storms: 4, trades: 2, opp: { checks: 2 }, motifs: 3 } as const;
    // Every second game an Evans Gambit with White: half the games, far beyond 15 %.
    const gambiteer = Array.from({ length: 20 }, (_, i) => feat(i, { ...attack, checks: attack.checks + jitter(i), opening: i % 2 ? "Italian Game: Evans Gambit" : "Italian Game" }));
    expect(buildStyle(gambiteer, [])!.type_key).toBe("gambit");
    // The same openings, but the player had Black: the opponent offered the gambit.
    const victim = gambiteer.map((f, i) => feat(i, { ...attack, checks: attack.checks + jitter(i), opening: f.rec.opening, color: "black" }));
    expect(buildStyle(victim, [])!.type_key).not.toBe("gambit");
  });

  it("shows no style below ten games with an opponent yardstick", () => {
    const few = Array.from({ length: 9 }, (_, i) => feat(i, { checks: 8, storms: 4, trades: 2, opp: {} }));
    expect(styleEvidence(few)).toEqual([]);
    expect(buildStyle(few, [])).toBeNull();
  });
});

describe("gambit side", () => {
  it.each([
    ["Italian Game: Evans Gambit", "white"],
    ["King's Gambit Accepted", "white"],
    ["Danish Gambit", "white"],
    ["Latvian Gambit", "black"],
    ["Englund Gambit", "black"],
    ["Queen's Gambit Declined", null],
    ["Queen's Gambit", null],
    ["Queen's Gambit Accepted", null],
    ["King's Gambit Declined", null],
    ["Sicilian Defense", null],
  ])("%s → %s", (opening, side) => {
    expect(gambitSide(opening)).toBe(side);
  });
});
