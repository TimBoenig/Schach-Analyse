// The studio's ElevenLabs endpoint: what it accepts from the browser, what it sends to ElevenLabs, and how it reports failures.
import { describe, expect, it } from "vitest";

import { ELEVEN_DEFAULT_VOICE, MAX_TTS_CHARS, readAlignRequest, readTtsRequest, runAlign, runTts, runVoices, voiceConfigured } from "../../api/_voiceAi";

const KEY = { ELEVENLABS_API_KEY: "el-test-0123456789" };

function fakeFetch(status: number, body: unknown) {
  const calls: { url: string; init: RequestInit }[] = [];
  const f = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  }) as unknown as typeof fetch;
  return { f, calls };
}

describe("requests", () => {
  it("checks text, voice and speed of a text-to-speech request", () => {
    expect(voiceConfigured({})).toBe(false);
    expect(readTtsRequest({ text: "" }, KEY)).toEqual({ ok: false, error: "bad-text" });
    expect(readTtsRequest({ text: "x".repeat(MAX_TTS_CHARS + 1) }, KEY)).toEqual({ ok: false, error: "bad-text" });
    expect(readTtsRequest({ text: "Hi", voiceId: "../../etc" }, KEY)).toEqual({ ok: false, error: "bad-voice" });
    expect(readTtsRequest({ text: "Hi", speed: 3 }, KEY)).toEqual({ ok: true, text: "Hi", voiceId: ELEVEN_DEFAULT_VOICE, speed: 1.2 });
    expect(readTtsRequest({ text: "Hi" }, { ...KEY, ELEVENLABS_VOICE_ID: "abcdefgh12" })).toMatchObject({ voiceId: "abcdefgh12" });
  });

  it("accepts only base64 audio for alignment", () => {
    expect(readAlignRequest({ text: "Hi", audio: "not base64!" })).toEqual({ ok: false, error: "bad-audio" });
    expect(readAlignRequest({ text: "Hi", audio: "AAAA", mime: "text/html" })).toEqual({ ok: true, audio: "AAAA", mime: "audio/mpeg", text: "Hi" });
  });
});

describe("calls to ElevenLabs", () => {
  it("asks for speech with timestamps and passes audio and character times back", async () => {
    const { f, calls } = fakeFetch(200, { audio_base64: "QUJD", alignment: { characters: ["H", "i"], character_start_times_seconds: [0, 0.1], character_end_times_seconds: [0.1, 0.2] } });
    const req = readTtsRequest({ text: "Hi" }, KEY);
    if (!req.ok) throw new Error(req.error);
    const r = await runTts(KEY, req, f);
    expect(r).toEqual({ ok: true, body: { audio: "QUJD", characters: ["H", "i"], starts: [0, 0.1], ends: [0.1, 0.2] } });
    expect(calls[0].url).toContain(`/v1/text-to-speech/${ELEVEN_DEFAULT_VOICE}/with-timestamps`);
    expect((calls[0].init.headers as Record<string, string>)["xi-api-key"]).toBe(KEY.ELEVENLABS_API_KEY);
    expect(JSON.parse(String(calls[0].init.body))).toMatchObject({ text: "Hi", model_id: "eleven_multilingual_v2" });
  });

  it("sends the file and the script for forced alignment and keeps only well-formed words", async () => {
    const { f, calls } = fakeFetch(200, { words: [{ text: "Hi", start: 0.1, end: 0.4, loss: 0.2 }, { text: 5 }] });
    const req = readAlignRequest({ text: "Hi", audio: "QUJD", mime: "audio/mpeg" });
    if (!req.ok) throw new Error(req.error);
    const r = await runAlign(KEY, req, f);
    expect(r).toEqual({ ok: true, body: { words: [{ text: "Hi", start: 0.1, end: 0.4 }] } });
    expect(calls[0].url).toBe("https://api.elevenlabs.io/v1/forced-alignment");
    expect(calls[0].init.body).toBeInstanceOf(FormData);
  });

  it("reports a missing key, a wrong key, the rate limit and other refusals", async () => {
    expect(await runVoices({})).toMatchObject({ ok: false, status: 503, error: "voice-not-configured" });
    expect(await runVoices(KEY, fakeFetch(401, {}).f)).toMatchObject({ ok: false, status: 503, error: "voice-key-invalid" });
    expect(await runVoices(KEY, fakeFetch(429, {}).f)).toMatchObject({ ok: false, status: 429 });
    const r = await runVoices(KEY, fakeFetch(400, { detail: { status: "quota_exceeded" } }).f);
    expect(r).toMatchObject({ ok: false, status: 502, detail: "elevenlabs 400 quota_exceeded" });
  });
});
