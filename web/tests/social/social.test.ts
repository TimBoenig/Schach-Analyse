import { describe, expect, it } from "vitest";

import { TRAP_LIBRARY } from "../../src/ui/studio/trapLibrary";
import { checkLimits, classicSource, isEasyPuzzle, isPromo, legendDraft, lichessSource, nextLibraryItem, nextReel, POST_LEGENDS, puzzleDraft, reelDraft, REELS, trapDraft, type Evaluate, type LichessPuzzle } from "../../social/content";
import { enabledPlatforms, linkFacets } from "../../social/platforms";
import { autoTarget, historyFrom, slotDue, issueBody, parseIssue, type Issue } from "../../social/queue";
import { allTemplates, BANNED, pickText } from "../../social/texts";

const evaluate: Evaluate = async () => ({ cp: 120, mate: null });

// Shaped like Lichess' /api/puzzle/daily answer (test data, not a real puzzle).
const scholar: LichessPuzzle = {
  game: { pgn: "e4 e5 Bc4 Nc6 Qh5 Nf6" },
  puzzle: { id: "test1", rating: 1000, solution: ["h5f7"], themes: ["mateIn1", "short"] },
};

describe("social texts", () => {
  it("no template reads machine-made, uses emojis or em dashes", () => {
    for (const t of allTemplates()) for (const re of BANNED) expect(re.test(t.text), `${t.id}: ${re}`).toBe(false);
  });

  it("skips recently used templates while others are left", () => {
    const vars = { source: "s", side: "White", goal: "g", line: "1. e4" };
    const first = pickText("puzzle", "x", vars, []);
    expect(pickText("puzzle", "x", vars, [first.id]).id).not.toBe(first.id);
  });
});

describe("social drafts", () => {
  it("builds a puzzle from a Lichess answer with the real move numbers", async () => {
    const d = await puzzleDraft(lichessSource(scholar), evaluate, []);
    expect(d.key).toBe("puzzle:lichess:test1");
    const [start, answer] = d.slides;
    expect(start.kind === "board" && start.title).toBe("White to move");
    expect(answer.kind === "board" && answer.title).toBe("4. Qxf7#");
    expect(answer.kind === "board" && answer.badge).toBe("Checkmate");
    // The first post must not give the answer away.
    expect(d.posts.x.main.text).not.toContain("Qxf7");
    expect(d.posts.x.main.images).toEqual([0]);
    expect(d.posts.x.reply?.text).toContain("Qxf7");
    expect(d.posts.x.main.text).toContain("Rated 1000 on Lichess");
    expect(d.posts.threads.reply?.text).toContain("lichess.org/training/test1");
  });

  it("walks through a longer solution one slide per solver move", async () => {
    const opera = TRAP_LIBRARY.find((l) => l.id === "opera")!;
    const d = await puzzleDraft(classicSource(opera), evaluate, []);
    // problem + 2 solver moves (mate in 2) + closing card
    expect(d.slides.map((x) => x.kind)).toEqual(["board", "board", "board", "cta"]);
    const [, first, second] = d.slides;
    // The opponent's reply shows as an arrow on the same slide: no move happens unseen between slides.
    expect(first.kind === "board" && first.title).toBe("16. Qb8+ Nxb8");
    expect(first.kind === "board" && first.sub).toBe("Check. The opponent has to respond. Black answers Nxb8.");
    expect(first.kind === "board" && first.arrows?.map((a) => a.kind)).toEqual(["best", "played"]);
    expect(second.kind === "board" && second.title).toBe("16. Qb8+ Nxb8 17. Rd8#");
    expect(second.kind === "board" && second.badge).toBe("Checkmate");
    expect(d.posts.x.reply?.images).toEqual([1, 2]);
    expect(d.alt).toHaveLength(d.slides.length);
  });

  it("only treats easy puzzles as postable: rated low, mate in 3 at most", () => {
    const p = (rating: number, plies: number): LichessPuzzle => ({ game: { pgn: "" }, puzzle: { id: "x", rating, solution: Array(plies).fill("e2e4"), themes: [] } });
    expect(isEasyPuzzle(p(1300, 3))).toBe(true);
    expect(isEasyPuzzle(p(1300, 5))).toBe(true);
    expect(isEasyPuzzle(p(1300, 7))).toBe(false);
    expect(isEasyPuzzle(p(1903, 9))).toBe(false);
    expect(isEasyPuzzle(p(1500, 3))).toBe(false);
    expect(isEasyPuzzle(p(1500, 3), 1600)).toBe(true);
  });

  it("every library post fits every platform", async () => {
    const drafts = [
      ...(await Promise.all(TRAP_LIBRARY.filter((l) => l.kind === "trap").map((l) => trapDraft(l, evaluate, [])))),
      ...(await Promise.all(TRAP_LIBRARY.filter((l) => l.kind === "classic" && l.key).map((l) => puzzleDraft(classicSource(l), evaluate, [])))),
      ...POST_LEGENDS.map((id) => legendDraft(id, [])),
    ];
    for (const d of drafts) {
      expect(checkLimits(d.posts), d.key).toEqual([]);
      expect(d.alt).toHaveLength(d.slides.length);
      for (const p of Object.values(d.posts)) expect(p.main.text + (p.reply?.text ?? "")).not.toMatch(/\{\w+\}/);
    }
  });

  it("non-promo drafts carry no link or sales line, promo drafts do, both fit", async () => {
    for (const promo of [false, true]) {
      const drafts = [
        await puzzleDraft(lichessSource(scholar), evaluate, [], promo),
        ...(await Promise.all(TRAP_LIBRARY.filter((l) => l.kind === "trap").map((l) => trapDraft(l, evaluate, [], promo)))),
        ...POST_LEGENDS.map((id) => legendDraft(id, [], promo)),
      ];
      for (const d of drafts) {
        expect(checkLimits(d.posts), `${d.key} promo=${promo}`).toEqual([]);
        const all = Object.values(d.posts).map((p) => p.main.text + (p.reply?.text ?? "")).join("\n");
        expect(/endgameking\.com/.test(all), `${d.key} promo=${promo}`).toBe(promo);
        expect(d.posts.instagram.main.text.match(/#\w+/g)).toHaveLength(3);
      }
    }
    // Puzzles still get their answer as the reply without promo.
    const quiet = await puzzleDraft(lichessSource(scholar), evaluate, [], false);
    expect(quiet.posts.x.reply?.text).toContain("Qxf7");
    expect([0, 1, 2, 3, 4, 5].map(isPromo)).toEqual([true, false, false, true, false, false]);
  });

  it("only uses legends who are long dead", () => {
    expect(POST_LEGENDS).not.toContain("carlsen");
    expect(() => legendDraft("carlsen", [])).not.toThrow(); // exists in the app, just not offered for posts
  });

  it("never offers an item twice and alternates traps and legends", () => {
    const keys = new Set<string>();
    const formats: ("trap" | "legend")[] = [];
    for (let i = 0; i < 40; i++) {
      const item = nextLibraryItem({ keys, templates: [], formats: [...formats].reverse() });
      if (!item) break;
      const key = item.format === "trap" ? `trap:${item.line.id}` : `legend:${item.id}`;
      expect(keys.has(key)).toBe(false);
      keys.add(key);
      formats.push(item.format);
    }
    expect(formats.slice(0, 4)).toEqual(["trap", "legend", "trap", "legend"]);
    expect(keys.size).toBe(TRAP_LIBRARY.filter((l) => l.kind === "trap").length + POST_LEGENDS.length);
  });

  it("flags texts over a platform's limit", async () => {
    const d = await puzzleDraft(lichessSource(scholar), evaluate, []);
    d.posts.bluesky.main.text = "x".repeat(301);
    expect(checkLimits(d.posts)).toEqual(["bluesky main: 301/300 characters"]);
  });
});

describe("reels", () => {
  it("cycles through every recipe before repeating one, then takes a new seed", () => {
    const keys: string[] = [];
    for (let i = 0; i < Object.keys(REELS).length + 2; i++) {
      const r = nextReel({ keys: new Set(keys), templates: [], formats: [] });
      keys.unshift(`reel:${r.recipe}:${r.seed}`); // newest first, like the issue history
    }
    const n = Object.keys(REELS).length;
    expect(new Set(keys.slice(2)).size).toBe(n);
    expect(keys[1]).toBe(`reel:${keys[n + 1].split(":")[1]}:2`);
  });

  it("fits every platform with a video and no pictures, Instagram included", () => {
    for (const recipe of Object.keys(REELS)) {
      const d = reelDraft(recipe, 1, []);
      expect(d.video).toEqual({ recipe, seed: 1 });
      expect(d.posts.instagram.main.images).toEqual([]);
      expect(checkLimits(d.posts, true)).toEqual([]);
      expect(checkLimits(d.posts)).toEqual(["instagram: needs an image or a video"]);
    }
  });

  it("keeps the video link through the approval issue", () => {
    const d = reelDraft("hungqueen", 2, []);
    const parsed = parseIssue(issueBody(d, [], "https://x/reel.mp4"))!;
    expect(parsed.meta.video).toBe("https://x/reel.mp4");
    expect(parsed.meta.format).toBe("reel");
  });

  it("does not count a reel as a trap or legend when alternating the library", () => {
    const item = nextLibraryItem({ keys: new Set(), templates: [], formats: ["reel", "puzzle", "trap"] });
    expect(item?.format).toBe("legend");
  });
});

describe("platform switch", () => {
  it("leaves out platforms named in SOCIAL_PLATFORMS_OFF", () => {
    const env = { BLUESKY_HANDLE: "a", BLUESKY_APP_PASSWORD: "b", INSTAGRAM_PAGE_TOKEN: "t", INSTAGRAM_USER_ID: "1", FACEBOOK_PAGE_ID: "2" };
    expect(enabledPlatforms(env)).toEqual(["instagram", "bluesky", "facebook"]);
    expect(enabledPlatforms({ ...env, SOCIAL_PLATFORMS_OFF: "facebook" })).toEqual(["instagram", "bluesky"]);
    expect(enabledPlatforms({ ...env, SOCIAL_PLATFORMS_OFF: "none" })).toEqual(["instagram", "bluesky", "facebook"]);
  });
});

describe("approval issue", () => {
  it("reads back the texts Tim edited in the issue", async () => {
    const d = await puzzleDraft(lichessSource(scholar), evaluate, []);
    const body = issueBody(d, ["https://x/1.jpg", "https://x/2.jpg", "https://x/3.jpg"]).replace(d.posts.threads.main.text, "Edited by Tim.\nSecond line.");
    const parsed = parseIssue(body)!;
    expect(parsed.meta.key).toBe(d.key);
    expect(parsed.posts.threads.main.text).toBe("Edited by Tim.\nSecond line.");
    expect(parsed.posts.x.reply?.text).toBe(d.posts.x.reply?.text);
    expect(parsed.posts.instagram.main.images).toEqual([0, 1, 2]);
    const issue = { body, state: "closed", labels: [] } as unknown as Issue;
    expect(historyFrom([issue]).keys.has(d.key)).toBe(true);
  });

  it("still reads drafts made before Facebook existed", async () => {
    const d = await puzzleDraft(lichessSource(scholar), evaluate, []);
    const body = issueBody(d, ["https://x/1.jpg"]);
    const old = body.replace(/### facebook[\s\S]*?````\n/g, "").replace(/(<!-- social-draft\n)([\s\S]*?)(\n-->)/, (_, a, json, c) => {
      const meta = JSON.parse(json);
      delete meta.layout.facebook;
      return a + JSON.stringify(meta) + c;
    });
    const parsed = parseIssue(old)!;
    expect(parsed.posts.facebook).toBeUndefined();
    expect(checkLimits(parsed.posts)).toEqual([]);
  });
});

describe("bluesky links", () => {
  it("marks link ranges in UTF-8 bytes", () => {
    const text = "Légal Trap: https://endgameking.com/?a=1";
    const [f] = linkFacets(text);
    expect(Buffer.from(text).subarray(f.index.byteStart, f.index.byteEnd).toString()).toBe("https://endgameking.com/?a=1");
  });
});

describe("auto posting", () => {
  const issue = (number: number, hoursAgo: number, labels: string[] = []) =>
    ({ number, state: "open", created_at: new Date(Date.UTC(2026, 11, 12, 12) - hoursAgo * 3600_000).toISOString(), labels: labels.map((name) => ({ name })) }) as unknown as Issue;
  const now = Date.UTC(2026, 11, 12, 12);

  it("posts the oldest draft that waited long enough, never a fresh, posted or failed one", () => {
    const newestFirst = [issue(5, 1), issue(4, 6), issue(3, 10, ["social-fehler"]), issue(2, 30, ["gepostet"])];
    expect(autoTarget(newestFirst, now, 4)?.number).toBe(4);
    expect(autoTarget([issue(5, 1)], now, 4)).toBeUndefined();
    expect(autoTarget(newestFirst, now, 4, "5")).toBeUndefined();
  });
});

describe("slotDue", () => {
  it("posts a late slot once, never before its hour", () => {
    expect(slotDue([7, 16], 6, 0)).toBe(false);
    expect(slotDue([7, 16], 13, 0)).toBe(true); // 07:30 run dropped, 13:30 catches up
    expect(slotDue([7, 16], 13, 1)).toBe(false);
    expect(slotDue([7, 16], 22, 1)).toBe(true);
    expect(slotDue([7, 16], 22, 2)).toBe(false);
  });
});

describe("tickCommand", () => {
  it("drafts at 06 and 09 UTC, checks posting slots 07-22, sleeps at night", async () => {
    const { tickCommand } = await import("../../api/social-tick");
    expect([5, 6, 7, 9, 12, 22, 23].map(tickCommand)).toEqual([null, "draft", "publish", "draft", "publish", "publish", null]);
  });
});
