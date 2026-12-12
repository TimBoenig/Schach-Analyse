import { describe, expect, it } from "vitest";

import { checkLimits } from "../../social/content";
import { cleanTitle, fetchNews, newsDraft, parseBroadcasts, parseFeed, postable } from "../../social/news";

const rss = `<rss><channel><item><title><![CDATA[Gukesh &amp; Nepo draw in a 5-hour thriller — round 7]]></title><link>https://www.chess.com/news/view/a</link><pubDate>Sat, 12 Dec 2026 10:00:00 GMT</pubDate></item>
<item><title>Grandmaster dies at 80</title><link>https://www.chess.com/news/view/b</link><pubDate>Sat, 12 Dec 2026 11:00:00 GMT</pubDate></item></channel></rss>`;
const atom = `<feed><entry><title>New Lichess feature: better study tools</title><link href="https://lichess.org/blog/x"/><updated>2026-12-12T09:00:00Z</updated></entry></feed>`;
const top = { active: [{ tour: { name: "Candidates 2026", url: "https://lichess.org/broadcast/c/1", tier: 5 }, round: { name: "Round 3", ongoing: true } }, { tour: { name: "Local open", url: "https://lichess.org/broadcast/c/2", tier: 3 }, round: { ongoing: true } }] };
const now = Date.parse("2026-12-12T12:00:00Z");

describe("chess news", () => {
  it("cleans headlines: entities, dashes, emojis, length", () => {
    expect(cleanTitle("A &amp; B — C \u{1F525}")).toBe("A & B - C");
    expect(cleanTitle("word ".repeat(60)).length).toBeLessThanOrEqual(133);
  });
  it("reads RSS and Atom feeds and drops sensitive headlines", () => {
    const items = [...parseFeed(rss, "Chess.com"), ...parseFeed(atom, "Lichess")];
    expect(items.map((i) => i.url)).toEqual(["https://www.chess.com/news/view/a", "https://www.chess.com/news/view/b", "https://lichess.org/blog/x"]);
    expect(items[0].title).toBe("Gukesh & Nepo draw in a 5-hour thriller - round 7");
    expect(items.filter((i) => postable(i.title))).toHaveLength(2);
  });
  it("takes only running top-tier broadcasts", () => {
    expect(parseBroadcasts(top).map((i) => i.title)).toEqual(["Live on Lichess: Candidates 2026, Round 3"]);
  });
  it("fetchNews tolerates a failing feed and lists live events first", async () => {
    const get = async (u: string) => {
      if (u.includes("broadcast")) return JSON.stringify(top);
      if (u.includes("chess.com")) return rss;
      if (u.includes("lichess.org/blog")) return atom;
      throw new Error("down");
    };
    const items = await fetchNews(now, get);
    expect(items.map((i) => i.source)).toEqual(["Lichess", "Chess.com", "Lichess"]);
  });
  it("builds a draft that fits every platform and links the source", () => {
    const d = newsDraft(parseFeed(rss, "Chess.com")[0], []);
    expect(checkLimits(d.posts)).toEqual([]);
    expect(d.posts.x.main.text).toContain("https://www.chess.com/news/view/a");
    expect(d.posts.instagram.main.text).not.toContain("http");
    expect(d.key).toBe("news:https://www.chess.com/news/view/a");
  });
});
