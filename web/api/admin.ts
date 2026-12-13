// Vercel function behind the admin area: POST /api/admin
//   {action:"login", password}  → {token, expiresAt}
//   {action:"verify"}           → {ok:true}            (Authorization: Bearer <token>)
//   {action:"stats"}            → aggregated numbers   (Authorization: Bearer <token>)
//   {action:"funnel", days}     → visitors + conversion (Authorization: Bearer <token>)
//   {action:"reliability", days} → how analyses end per device (Authorization: Bearer <token>)
//   {action:"activity"}         → how regularly accounts are active (Authorization: Bearer <token>)
//   {action:"ai-status"}        → {configured}           (Authorization: Bearer <token>)
//   {action:"ai", prompt, images?, effort?} → {text, model}: the studio's AI editor (Authorization: Bearer <token>)
//   {action:"voice-status"}     → {configured}           ElevenLabs key set? (Authorization: Bearer <token>)
//   {action:"voices"}           → {voices, default}      the account's ElevenLabs voices
//   {action:"tts", text, voiceId?, speed?} → {audio, characters, starts, ends}: a voice with character times
//   {action:"align", audio, mime, text}    → {words}: an uploaded voice file read against its script
// No CORS headers are sent, so only the app's own origin can read answers.
import { aiConfigured, readAiRequest, runStudioAi, type StudioAiEnv } from "./_studioAi.js";
import { readAlignRequest, readTtsRequest, runAlign, runTts, runVoices, voiceConfigured, type VoiceAiEnv, type VoiceResult } from "./_voiceAi.js";
import { bearer, checkPassword, callRpc, fetchFunnel, fetchStats, issueToken, LoginThrottle, passwordConfigured, verifyToken, type AdminEnv } from "./_admin.js";

const throttle = new LoginThrottle();
const FAIL_DELAY_MS = 700;

const json = (status: number, body: unknown, extra: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...extra } });

const clientKey = (req: Request): string => (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || req.headers.get("x-real-ip") || "unknown";

export async function POST(req: Request): Promise<Response> {
  const env = process.env as AdminEnv;
  if (!passwordConfigured(env)) return json(503, { error: "not-configured" });
  let body: { action?: unknown; password?: unknown; days?: unknown; prompt?: unknown; images?: unknown; effort?: unknown; text?: unknown; voiceId?: unknown; speed?: unknown; audio?: unknown; mime?: unknown } = {};
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return json(400, { error: "bad-request" });
  }

  if (body.action === "login") {
    const who = clientKey(req);
    const wait = throttle.lockedFor(who);
    if (wait > 0) return json(429, { error: "locked", retryAfter: wait }, { "Retry-After": String(wait) });
    if (!checkPassword(env, body.password)) {
      throttle.fail(who);
      await new Promise((r) => setTimeout(r, FAIL_DELAY_MS));
      return json(401, { error: "wrong-password" });
    }
    throttle.clear(who);
    return json(200, issueToken(env));
  }

  if (!verifyToken(env, bearer(req.headers.get("authorization")))) return json(401, { error: "unauthorized" });
  if (body.action === "verify") return json(200, { ok: true });
  if (body.action === "stats") {
    const r = await fetchStats(env);
    return r.ok ? json(200, r.stats) : json(r.status, { error: r.error, detail: r.detail });
  }
  if (body.action === "funnel" || body.action === "reliability") {
    const r = await fetchFunnel(env, body.days, fetch, body.action === "funnel" ? "admin_funnel" : "admin_reliability");
    return r.ok ? json(200, r.stats) : json(r.status, { error: r.error, detail: r.detail });
  }
  if (body.action === "activity") {
    const r = await callRpc(env, "admin_activity");
    return r.ok ? json(200, r.stats) : json(r.status, { error: r.error, detail: r.detail });
  }
  if (body.action === "ai-status") return json(200, { configured: aiConfigured(process.env as StudioAiEnv) });
  if (body.action === "ai") {
    const req = readAiRequest(body);
    if (!req.ok) return json(400, { error: req.error });
    const r = await runStudioAi(process.env as StudioAiEnv, req);
    return r.ok ? json(200, { text: r.text, model: r.model }) : json(r.status, { error: r.error, detail: r.detail });
  }
  const voiceEnv = process.env as VoiceAiEnv;
  const answer = <T>(r: VoiceResult<T>) => (r.ok ? json(200, r.body) : json(r.status, { error: r.error, detail: r.detail }));
  if (body.action === "voice-status") return json(200, { configured: voiceConfigured(voiceEnv) });
  if (body.action === "voices") return answer(await runVoices(voiceEnv));
  if (body.action === "tts") {
    const r = readTtsRequest(body, voiceEnv);
    return r.ok ? answer(await runTts(voiceEnv, r)) : json(400, { error: r.error });
  }
  if (body.action === "align") {
    const r = readAlignRequest(body);
    return r.ok ? answer(await runAlign(voiceEnv, r)) : json(400, { error: r.error });
  }
  return json(400, { error: "bad-request" });
}
