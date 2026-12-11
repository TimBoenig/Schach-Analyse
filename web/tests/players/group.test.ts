import { describe, expect, it } from "vitest";

import { sharedOpenings } from "../../src/domain/players";
import type { PlayerProfile } from "../../src/domain/profile";
import type { OpeningStat } from "../../src/domain/profile/openings";

describe("shared openings", () => {
  const line = (name: string, color: "white" | "black", games: number, score: number): OpeningStat =>
    ({ name, color, games, score_pct: score, eco: "", wins: 0, draws: 0, losses: 0, analyzed: 0 }) as unknown as OpeningStat;
  const profile = (white: OpeningStat[], black: OpeningStat[] = []) => ({ openings: { white, black } }) as unknown as PlayerProfile;

  it("keeps openings both play with the same colour often enough and only calls clear score gaps", () => {
    const me = profile([line("Italian Game", "white", 40, 75), line("Ruy Lopez", "white", 12, 50), line("London System", "white", 5, 60)], [line("Sicilian Defense", "black", 20, 50)]);
    const them = profile([line("Italian Game", "white", 40, 40), line("Ruy Lopez", "white", 10, 55), line("London System", "white", 30, 50)], [line("French Defense", "black", 20, 50)]);
    expect(sharedOpenings(me, them).map((o) => [o.name, o.color, o.better])).toEqual([
      ["Italienische Partie", "white", "me"],
      ["Spanische Partie", "white", null],
    ]);
  });
});
