// The reply writer for scanned Reddit posts: the checks that keep drafts plain and honest, and the one retry.
import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";

import { draftProblems, draftReply, readDraftRequest } from "../../api/_redditDraft";

const KEY = { ANTHROPIC_API_KEY: "test-key-0123456789" };
const post = { id: "a", sub: "chess", title: "How do I stop blundering pieces?", url: "u", created: 0, score: 1, comments: 0, text: "I hang a piece every other game." };

/** A stand-in for the SDK client that answers with the given texts, one per call. */
function fakeClient(...answers: string[]) {
  const calls: { messages: unknown[] }[] = [];
  const client = {
    messages: {
      create: async (p: { messages: unknown[] }) => {
        calls.push({ messages: [...p.messages] });
        return { stop_reason: "end_turn", content: [{ type: "text", text: answers[Math.min(calls.length - 1, answers.length - 1)] }] };
      },
    },
  } as unknown as Anthropic;
  return { client, calls };
}

describe("draftProblems", () => {
  it("accepts plain forum writing", () => {
    expect(draftProblems("Before every move, check what the last move attacked. Do it for a week and the hanging pieces drop a lot.")).toEqual([]);
  });
  it.each([
    ["Great question! Check first.", "great question"],
    ["Check first — always.", "em dash"],
    ["Check first 😀", "emoji"],
    ["Steps:\n- check\n- move", "list"],
    ["It is crucial to check.", "crucial"],
    ["When I was 1200 I did this.", "when i was"],
    ["Try endgameking.com, it shows your blunders.", "without saying"],
  ])("flags %j", (text, part) => {
    expect(draftProblems(text).join(" ")).toContain(part);
  });
  it("accepts the site when the author says he runs it", () => {
    expect(draftProblems("Disclosure: I run endgameking.com, it's free and lists your repeated mistakes.")).toEqual([]);
  });
});

describe("draftReply", () => {
  it("returns a clean first draft untouched", async () => {
    const { client, calls } = fakeClient("Check what the last move attacked before you play.");
    const r = await draftReply(KEY, post, ["fact"], { claude: client });
    expect(r).toEqual({ ok: true, skip: false, text: "Check what the last move attacked before you play.", warnings: [] });
    expect(calls).toHaveLength(1);
  });
  it("asks once for a rewrite with the complaints, then reports what is left", async () => {
    const { client, calls } = fakeClient("Great question! Check first.", "Great question! Look first.");
    const r = await draftReply(KEY, post, [], { claude: client });
    expect(calls).toHaveLength(2);
    expect(JSON.stringify(calls[1].messages)).toContain("great question");
    expect(r).toMatchObject({ ok: true, skip: false, text: "Great question! Look first." });
    expect(r.ok && r.warnings.length).toBeGreaterThan(0);
  });
  it("passes SKIP on and refuses without a key", async () => {
    expect(await draftReply(KEY, post, [], { claude: fakeClient("SKIP").client })).toEqual({ ok: true, skip: true, text: "", warnings: [] });
    expect(await draftReply({}, post, [])).toMatchObject({ ok: false, status: 503, error: "ai-not-configured" });
  });
});

describe("draftReply with Gemini", () => {
  const env = { GEMINI_API_KEY: "g-test-key-0123456789" };
  const reply = (text: string, status = 200) => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), { status });
    }) as unknown as typeof fetch;
    return { fetchImpl, calls };
  };
  it("sends the key in a header, the rules as system instruction, and returns the text", async () => {
    const { fetchImpl, calls } = reply("Check what the last move attacked.");
    const r = await draftReply(env, post, ["fact"], { fetch: fetchImpl });
    expect(r).toMatchObject({ ok: true, skip: false, text: "Check what the last move attacked." });
    expect(calls[0].url).not.toContain("g-test-key");
    expect((calls[0].init.headers as Record<string, string>)["x-goog-api-key"]).toBe(env.GEMINI_API_KEY);
    expect(String(calls[0].init.body)).toContain("systemInstruction");
  });
  it("maps a rejected key and prefers Gemini when both keys are set", async () => {
    expect(await draftReply(env, post, [], { fetch: reply("x", 403).fetchImpl })).toMatchObject({ ok: false, status: 503, error: "ai-key-invalid" });
    const both = reply("Look first.");
    await draftReply({ ...env, ...KEY }, post, [], { fetch: both.fetchImpl });
    expect(both.calls).toHaveLength(1);
  });
});

describe("readDraftRequest", () => {
  it("rejects bad posts and caps the facts", () => {
    expect(readDraftRequest({})).toBeNull();
    expect(readDraftRequest({ post: { ...post, text: "x".repeat(3001) } })).toBeNull();
    expect(readDraftRequest({ post, facts: Array.from({ length: 20 }, () => "f") })?.facts).toHaveLength(12);
  });
});
