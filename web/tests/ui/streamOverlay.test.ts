import { describe, expect, it } from "vitest";

import {
  DEMO_PGN,
  COLLECTION_SCENES,
  moveRows,
  obsSceneCollection,
  parseLichessGame,
  parseStreamQuery,
  promoDelayMs,
  promoPlan,
  stateAtPly,
  stateFromPgn,
  streamQuery,
  streamUrl,
  DEFAULT_CONFIG,
  formatClock,
} from "../../src/domain/stream";
import { parseHash, toHash } from "../../src/ui/router";

describe("stream settings in the address", () => {
  it("round-trips only the settings that differ and cleans untrusted values", () => {
    const cfg = { ...DEFAULT_CONFIG, user: "Tim_B", cam: "right" as const, every: 7, accent: "ff8800", bg: false, flip: true, msg: "Chess night" };
    const q = streamQuery(cfg);
    expect(q).toBe("?user=Tim_B&cam=right&every=7&accent=ff8800&bg=0&flip=1&msg=Chess+night");
    expect(parseStreamQuery(q)).toEqual(cfg);
    expect(streamQuery(DEFAULT_CONFIG)).toBe("");
    const bad = parseStreamQuery("?user=a%20<b>/x&every=999&minutes=-4&accent=zzzzzz&cam=up&source=evil&name=%3Cscript%3E");
    expect(bad).toMatchObject({ user: "abx", every: 60, minutes: 0, accent: "", cam: "left", source: "lichess", name: "script" });
    expect(streamUrl("https://endgameking.com", "start", DEFAULT_CONFIG)).toBe("https://endgameking.com/#/stream/start");
  });

  it("routes #/stream with and without a scene and keeps the query", () => {
    expect(parseHash("#/stream")).toEqual({ view: "stream", scene: undefined, query: undefined });
    const r = parseHash("#/stream/live?user=tim&cam=off");
    expect(r).toEqual({ view: "stream", scene: "live", query: "?user=tim&cam=off" });
    expect(toHash(r)).toBe("#/stream/live?user=tim&cam=off");
  });
});

describe("live game state", () => {
  it("reads a running Lichess game: moves, ratings, own clocks and the clock of the side to move", () => {
    const now = 1_000_000;
    const s = parseLichessGame(
      {
        status: "started",
        variant: "standard",
        speed: "blitz",
        moves: "e4 e5 Nf3",
        players: { white: { user: { name: "Tim" }, rating: 1700 }, black: { user: { name: "Bob" }, rating: 1650 } },
        clock: { initial: 300, increment: 0 },
        clocks: [29800, 29700, 29500],
        lastMoveAt: now - 4000,
      },
      now,
    )!;
    expect(s.status).toBe("live");
    expect(s.turn).toBe("b");
    expect(s.lastMove).toEqual({ from: "g1", to: "f3" });
    expect(s.white).toEqual({ name: "Tim", rating: 1700 });
    // White's own last clock; Black has been thinking for 4 s since the last move.
    expect(s.clocks.w).toBe(295);
    expect(s.clocks.b).toBeCloseTo(297 - 4);
  });

  it("shows a finished game with its result and skips variants", () => {
    const over = parseLichessGame({ status: "mate", winner: "white", moves: "f3 e5 g4 Qh4", players: { white: {}, black: {} } })!;
    expect(over).toMatchObject({ status: "over", result: "1-0" });
    expect(parseLichessGame({ variant: "crazyhouse", moves: "e4", players: {} })).toBeNull();
    expect(parseLichessGame({ moves: 5 })).toBeNull();
  });

  it("replays the demo game ply by ply and ends with the mate", () => {
    const full = stateFromPgn(DEMO_PGN)!;
    expect(full.san).toHaveLength(33);
    expect(full.white).toEqual({ name: "Paul Morphy", rating: 2690 });
    const early = stateAtPly(full, 2);
    expect(early.san).toEqual(["e4", "e5"]);
    expect(early.result).toBeNull();
    expect(stateAtPly(full, 99).result).toBe("1-0");
    expect(stateFromPgn("not a game")).toBeNull();
  });

  it("formats clocks and move rows", () => {
    expect(formatClock(65)).toBe("1:05");
    expect(formatClock(3725)).toBe("1:02:05");
    expect(formatClock(null)).toBe("");
    expect(moveRows(["e4", "e5", "Nf3"])).toEqual([
      [1, "e4", "e5"],
      [2, "Nf3", undefined],
    ]);
  });
});

describe("promo inserts and scene collection", () => {
  it("rotates the kinds, makes every third a takeover and shows the first one early", () => {
    expect(promoPlan(0)).toEqual({ kind: "search", style: "corner" });
    expect(promoPlan(2).style).toBe("takeover");
    expect(promoPlan(4).kind).toBe("follow");
    expect(promoPlan(5).kind).toBe("search");
    expect(promoDelayMs(4, 0)).toBe(45_000);
    expect(promoDelayMs(4, 1)).toBe(240_000);
    expect(promoDelayMs(1, 0)).toBe(45_000);
  });

  it("builds an OBS collection whose scenes use browser sources with the right addresses", () => {
    const col = obsSceneCollection("https://endgameking.com", { ...DEFAULT_CONFIG, user: "tim" }) as {
      scene_order: { name: string }[];
      sources: { id: string; name: string; settings: Record<string, unknown> }[];
    };
    expect(col.scene_order.map((s) => s.name)).toEqual(COLLECTION_SCENES.map((s) => s.name));
    const urls = col.sources.filter((s) => s.id === "browser_source").map((s) => s.settings.url);
    expect(urls).toContain("https://endgameking.com/#/stream/live?user=tim");
    const live = col.sources.find((s) => s.id === "scene" && s.name === "EGK Live")!;
    const items = (live.settings.items as { name: string }[]).map((i) => i.name);
    // Webcam first (bottom), overlay last (top).
    expect(items).toEqual(["EGK Webcam", "EGK Live overlay"]);
    const noCam = obsSceneCollection("https://x", { ...DEFAULT_CONFIG, cam: "off" }) as { sources: { id: string }[] };
    expect(noCam.sources.some((s) => s.id === "dshow_input")).toBe(false);
  });
});

describe("webcam hole", () => {
  it("cuts the frame's place out of the background for either side", async () => {
    const { camHoleMask } = await import("../../src/ui/stream/parts");
    const left = decodeURIComponent(camHoleMask(60));
    const right = decodeURIComponent(camHoleMask(960));
    expect(left).toContain("fill-rule='evenodd'");
    expect(left).toContain("M82 100H938");
    expect(right).toContain("M982 100H1838");
  });
});
