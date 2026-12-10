import { describe, expect, it } from "vitest";

import { cleanSubs, toPost } from "../../api/_reddit";
import { buildDraftPack, DEFAULT_KEYWORDS, logSet, matchKeywords, type RedditPost } from "../../src/domain/social/reddit";

const post: RedditPost = { id: "a1", sub: "chess", title: "How do I stop making blunders?", url: "https://www.reddit.com/r/chess/comments/a1", created: 0, score: 5, comments: 2, text: "I lose in the opening" };

describe("reddit draft helper", () => {
  it("matches keyword stems in title or text, not unrelated posts", () => {
    expect(matchKeywords(post, DEFAULT_KEYWORDS)).toEqual(["opening", "blunder"]);
    expect(matchKeywords({ title: "Magnus wins", text: "" }, DEFAULT_KEYWORDS)).toEqual([]);
  });
  it("packs post, facts and the honesty rules for the AI", () => {
    const pack = buildDraftPack(post);
    expect(pack).toContain(post.title);
    expect(pack).toContain(post.url);
    expect(pack).toContain("Do not invent personal experiences");
    expect(pack).toContain("I run the site");
  });
  it("keeps one log entry per post, newest first", () => {
    const log = logSet(logSet([], post, "drafted", 1), post, "posted", 2);
    expect(log).toHaveLength(1);
    expect(log[0].status).toBe("posted");
  });
  it("cleans subreddit names and maps listings", () => {
    expect(cleanSubs(["r/chess", " chess ", "bad name!", 5])).toEqual(["chess"]);
    expect(toPost({ data: { id: "x", title: "t", subreddit: "chess", permalink: "/r/chess/comments/x/", created_utc: 10, score: 3, num_comments: 1, selftext: "hi" } })?.url).toBe("https://www.reddit.com/r/chess/comments/x/");
    expect(toPost({ data: {} })).toBeNull();
  });
});
