// Server side of the studio's ElevenLabs voice (POST /api/admin, actions "voice-status", "voices", "tts", "align"). Only a
// signed-in admin reaches it (admin.ts checks the token first). The key lives in the server environment
// (ELEVENLABS_API_KEY) and never reaches the browser. Without a key the studio still lays an uploaded voice file onto the
// script by its pauses; with one it gets exact word times:
//   - tts:   the script spoken by an ElevenLabs voice, with a start and end second for every character
//            (POST /v1/text-to-speech/{voice_id}/with-timestamps),
//   - align: an uploaded voice file read against the script (POST /v1/forced-alignment), word times back.
// Docs: elevenlabs.io/docs/api-reference/text-to-speech/convert-with-timestamps, .../forced-alignment/create

export interface VoiceAiEnv {
  ELEVENLABS_API_KEY?: string;
  /** Default voice for generated lines; the studio can pick another from the account's voices. */
  ELEVENLABS_VOICE_ID?: string;
  /** Optional model override (default eleven_multilingual_v2, which speaks German and English). */
  ELEVENLABS_MODEL?: string;
}

export const ELEVEN_API = "https://api.elevenlabs.io";
export const ELEVEN_MODEL = "eleven_multilingual_v2";
/** "Rachel", one of ElevenLabs' premade voices, when the environment names none. */
export const ELEVEN_DEFAULT_VOICE = "21m00Tcm4TlvDq8ikWAM";
/** A one-minute script is about 900 characters; this leaves room for a long lesson. */
export const MAX_TTS_CHARS = 5000;
// Vercel takes request bodies up to 4.5 MB: a 3 MB file is about 4 MB as base64 (a few minutes of MP3).
export const MAX_AUDIO_B64 = 4_000_000;

export function voiceConfigured(env: VoiceAiEnv): boolean {
  return (env.ELEVENLABS_API_KEY ?? "").length > 10;
}

export type VoiceResult<T> = { ok: true; body: T } | { ok: false; status: number; error: string; detail?: string };

const VOICE_ID = /^[A-Za-z0-9]{8,40}$/;

export type TtsRequest = { ok: true; text: string; voiceId: string; speed: number } | { ok: false; error: string };

/** The text-to-speech request as far as it can be trusted (it comes from a browser). */
export function readTtsRequest(body: { text?: unknown; voiceId?: unknown; speed?: unknown }, env: VoiceAiEnv): TtsRequest {
  if (typeof body.text !== "string" || !body.text.trim() || body.text.length > MAX_TTS_CHARS) return { ok: false, error: "bad-text" };
  const asked = typeof body.voiceId === "string" ? body.voiceId.trim() : "";
  if (asked && !VOICE_ID.test(asked)) return { ok: false, error: "bad-voice" };
  const voiceId = asked || env.ELEVENLABS_VOICE_ID || ELEVEN_DEFAULT_VOICE;
  const speed = typeof body.speed === "number" && Number.isFinite(body.speed) ? Math.min(1.2, Math.max(0.7, body.speed)) : 1;
  return { ok: true, text: body.text, voiceId, speed };
}

export type AlignRequest = { ok: true; audio: string; mime: string; text: string } | { ok: false; error: string };

export function readAlignRequest(body: { audio?: unknown; mime?: unknown; text?: unknown }): AlignRequest {
  if (typeof body.text !== "string" || !body.text.trim() || body.text.length > MAX_TTS_CHARS) return { ok: false, error: "bad-text" };
  if (typeof body.audio !== "string" || !body.audio || body.audio.length > MAX_AUDIO_B64 || !/^[A-Za-z0-9+/=]+$/.test(body.audio)) return { ok: false, error: "bad-audio" };
  const mime = typeof body.mime === "string" && /^audio\/[a-z0-9.+-]{1,30}$/.test(body.mime) ? body.mime : "audio/mpeg";
  return { ok: true, audio: body.audio, mime, text: body.text };
}

async function call(env: VoiceAiEnv, path: string, init: RequestInit, fetcher: typeof fetch): Promise<Response | VoiceResult<never>> {
  try {
    const r = await fetcher(`${ELEVEN_API}${path}`, { ...init, headers: { "xi-api-key": env.ELEVENLABS_API_KEY ?? "", ...(init.headers ?? {}) }, signal: AbortSignal.timeout(120_000) });
    if (r.ok) return r;
    if (r.status === 401) return { ok: false, status: 503, error: "voice-key-invalid" };
    if (r.status === 429) return { ok: false, status: 429, error: "rate-limited" };
    // ElevenLabs explains a refusal (quota, unknown voice) in detail.status / detail.message.
    const b = (await r.json().catch(() => ({}))) as { detail?: { status?: string; message?: string } | string };
    const detail = typeof b.detail === "string" ? b.detail : (b.detail?.status ?? b.detail?.message ?? "");
    return { ok: false, status: 502, error: "failed", detail: `elevenlabs ${r.status} ${detail}`.trim().slice(0, 160) };
  } catch (e) {
    return { ok: false, status: 502, error: "failed", detail: e instanceof Error ? e.name : "network" };
  }
}

export interface TtsBody {
  /** MP3 as base64. */
  audio: string;
  characters: string[];
  starts: number[];
  ends: number[];
}

export async function runTts(env: VoiceAiEnv, req: Extract<TtsRequest, { ok: true }>, fetcher: typeof fetch = fetch): Promise<VoiceResult<TtsBody>> {
  if (!voiceConfigured(env)) return { ok: false, status: 503, error: "voice-not-configured" };
  const r = await call(
    env,
    `/v1/text-to-speech/${req.voiceId}/with-timestamps?output_format=mp3_44100_128`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: req.text, model_id: env.ELEVENLABS_MODEL || ELEVEN_MODEL, voice_settings: { stability: 0.45, similarity_boost: 0.8, style: 0.25, speed: req.speed } }),
    },
    fetcher,
  );
  if (!(r instanceof Response)) return r;
  const b = (await r.json().catch(() => null)) as { audio_base64?: string; alignment?: { characters?: string[]; character_start_times_seconds?: number[]; character_end_times_seconds?: number[] } } | null;
  const a = b?.alignment;
  if (!b?.audio_base64 || !a?.characters?.length) return { ok: false, status: 502, error: "empty" };
  return { ok: true, body: { audio: b.audio_base64, characters: a.characters, starts: a.character_start_times_seconds ?? [], ends: a.character_end_times_seconds ?? [] } };
}

export interface AlignBody {
  words: { text: string; start: number; end: number }[];
}

export async function runAlign(env: VoiceAiEnv, req: Extract<AlignRequest, { ok: true }>, fetcher: typeof fetch = fetch): Promise<VoiceResult<AlignBody>> {
  if (!voiceConfigured(env)) return { ok: false, status: 503, error: "voice-not-configured" };
  const form = new FormData();
  form.append("file", new Blob([Buffer.from(req.audio, "base64")], { type: req.mime }), "voice");
  form.append("text", req.text);
  const r = await call(env, "/v1/forced-alignment", { method: "POST", body: form }, fetcher);
  if (!(r instanceof Response)) return r;
  const b = (await r.json().catch(() => null)) as { words?: { text?: unknown; start?: unknown; end?: unknown }[] } | null;
  const words = (b?.words ?? [])
    .filter((w) => typeof w.text === "string" && typeof w.start === "number" && typeof w.end === "number")
    .map((w) => ({ text: w.text as string, start: w.start as number, end: w.end as number }));
  if (!words.length) return { ok: false, status: 502, error: "empty" };
  return { ok: true, body: { words } };
}

export interface VoicesBody {
  voices: { id: string; name: string }[];
  /** The voice the studio uses when none is picked. */
  default: string;
}

export async function runVoices(env: VoiceAiEnv, fetcher: typeof fetch = fetch): Promise<VoiceResult<VoicesBody>> {
  if (!voiceConfigured(env)) return { ok: false, status: 503, error: "voice-not-configured" };
  const r = await call(env, "/v1/voices", { method: "GET" }, fetcher);
  if (!(r instanceof Response)) return r;
  const b = (await r.json().catch(() => null)) as { voices?: { voice_id?: unknown; name?: unknown }[] } | null;
  const voices = (b?.voices ?? [])
    .filter((v) => typeof v.voice_id === "string" && typeof v.name === "string")
    .slice(0, 100)
    .map((v) => ({ id: v.voice_id as string, name: (v.name as string).slice(0, 60) }));
  return { ok: true, body: { voices, default: env.ELEVENLABS_VOICE_ID || ELEVEN_DEFAULT_VOICE } };
}
