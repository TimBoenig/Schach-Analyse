// The studio's AI endpoint: what it accepts from the browser and how it answers when the model or the key fails.
import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";

import { aiConfigured, MAX_IMAGES, MAX_PROMPT_CHARS, readAiRequest, runStudioAi, STUDIO_AI_MODEL } from "../../api/_studioAi";

const KEY = { ANTHROPIC_API_KEY: "test-key-0123456789" };
const ok = (prompt = "Make it faster") => {
  const r = readAiRequest({ prompt });
  if (!r.ok) throw new Error(r.error);
  return r;
};

/** A stand-in for the SDK client: records the request and answers with the given message, or throws. */
function fakeClient(answer: Partial<Anthropic.Beta.BetaMessage> | Error) {
  const calls: Record<string, unknown>[] = [];
  const client = {
    beta: {
      messages: {
        stream: (params: Record<string, unknown>) => {
          calls.push(params);
          return { finalMessage: async () => (answer instanceof Error ? Promise.reject(answer) : { model: STUDIO_AI_MODEL, stop_reason: "end_turn", content: [], ...answer }) };
        },
      },
    },
  } as unknown as Anthropic;
  return { client, calls };
}

describe("readAiRequest", () => {
  it.each([
    [{}, "bad-prompt"],
    [{ prompt: "   " }, "bad-prompt"],
    [{ prompt: "x".repeat(MAX_PROMPT_CHARS + 1) }, "bad-prompt"],
    [{ prompt: "p", images: Array.from({ length: MAX_IMAGES + 1 }, () => ({ data: "AAAA", media_type: "image/jpeg" })) }, "too-many-images"],
    [{ prompt: "p", images: [{ data: "AAAA", media_type: "image/gif" }] }, "bad-image"],
    [{ prompt: "p", images: [{ data: "<script>", media_type: "image/png" }] }, "bad-image"],
  ])("refuses %j", (body, error) => {
    expect(readAiRequest(body)).toEqual({ ok: false, error });
  });

  it("keeps a valid request and falls back to medium effort", () => {
    expect(readAiRequest({ prompt: "Review", images: [{ data: "QUJD", media_type: "image/jpeg" }], effort: "max" })).toEqual({
      ok: true,
      prompt: "Review",
      images: [{ data: "QUJD", media_type: "image/jpeg" }],
      effort: "medium",
    });
  });
});

describe("runStudioAi", () => {
  it("answers 503 without a key and never calls the model", async () => {
    const { client, calls } = fakeClient({});
    expect(aiConfigured({})).toBe(false);
    expect(await runStudioAi({}, ok(), client)).toEqual({ ok: false, status: 503, error: "ai-not-configured" });
    expect(calls).toHaveLength(0);
  });

  it("sends the prompt with images first, adaptive thinking and the model override", async () => {
    const { client, calls } = fakeClient({ content: [{ type: "text", text: '{"ops": []}', citations: null }] as Anthropic.Beta.BetaContentBlock[] });
    const req = readAiRequest({ prompt: "Review", images: [{ data: "QUJD", media_type: "image/png" }], effort: "high" });
    if (!req.ok) throw new Error(req.error);
    const r = await runStudioAi({ ...KEY, STUDIO_AI_MODEL: "claude-sonnet-5-5" }, req, client);
    expect(r).toEqual({ ok: true, text: '{"ops": []}', model: STUDIO_AI_MODEL });
    const sent = calls[0] as { model: string; thinking: unknown; output_config: unknown; messages: { content: { type: string }[] }[] };
    expect(sent.model).toBe("claude-sonnet-5-5");
    expect(sent.thinking).toEqual({ type: "adaptive" });
    expect(sent.output_config).toEqual({ effort: "high" });
    expect(sent.messages[0].content.map((c) => c.type)).toEqual(["image", "text"]);
  });

  it("maps refusals, empty answers and API errors to clear statuses", async () => {
    expect(await runStudioAi(KEY, ok(), fakeClient({ stop_reason: "refusal" }).client)).toEqual({ ok: false, status: 422, error: "refused" });
    expect(await runStudioAi(KEY, ok(), fakeClient({ content: [] }).client)).toEqual({ ok: false, status: 502, error: "empty" });
    const err = (status: number) => Anthropic.APIError.generate(status, { error: { type: "x", message: "m" } }, "m", new Headers());
    expect(await runStudioAi(KEY, ok(), fakeClient(err(429)).client)).toMatchObject({ status: 429, error: "rate-limited" });
    expect(await runStudioAi(KEY, ok(), fakeClient(err(401)).client)).toMatchObject({ status: 503, error: "ai-key-invalid" });
    expect(await runStudioAi(KEY, ok(), fakeClient(err(500)).client)).toMatchObject({ status: 502, error: "failed" });
    expect(await runStudioAi(KEY, ok(), fakeClient(new TypeError("boom")).client)).toMatchObject({ status: 502, error: "failed", detail: "TypeError" });
  });
});
