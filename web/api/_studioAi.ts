// Server side of the studio's AI editor (POST /api/admin, action "ai"). Only a
// signed-in admin reaches it (the token is checked in admin.ts before this
// runs). The Anthropic key lives in the server environment (ANTHROPIC_API_KEY)
// and never reaches the browser. Without a key the studio falls back to the
// copy-and-paste flow with any chat AI.
import Anthropic from "@anthropic-ai/sdk";

export interface StudioAiEnv {
  ANTHROPIC_API_KEY?: string;
  /** Optional model override, e.g. claude-sonnet-5-5 for cheaper edits. */
  STUDIO_AI_MODEL?: string;
}

/** Default model of the studio's AI editor. */
export const STUDIO_AI_MODEL = "claude-opus-5-5";
/** Upper bounds for one request: the prompt carries the whole project, a review up to a few contact sheets. */
export const MAX_PROMPT_CHARS = 200_000;
// Vercel takes request bodies up to 4.5 MB: three contact sheets of ~1 MB each plus the project fit.
export const MAX_IMAGES = 3;
export const MAX_IMAGE_B64 = 1_200_000;

const SYSTEM =
  "You are the video editor inside the EndGameKing studio, a chess video editor. You change a chess video project exactly as asked " +
  "and keep everything else. Chess moves must be legal. Answer only in the format the message asks for, with one JSON code block.";

export function aiConfigured(env: StudioAiEnv): boolean {
  return (env.ANTHROPIC_API_KEY ?? "").length > 10;
}

export interface AiImage {
  data: string;
  media_type: "image/jpeg" | "image/png";
}

export type AiRequest = { ok: true; prompt: string; images: AiImage[]; effort: "low" | "medium" | "high" } | { ok: false; error: string };

/** The request as far as it can be trusted (it comes from a browser). */
export function readAiRequest(body: { prompt?: unknown; images?: unknown; effort?: unknown }): AiRequest {
  if (typeof body.prompt !== "string" || !body.prompt.trim() || body.prompt.length > MAX_PROMPT_CHARS) return { ok: false, error: "bad-prompt" };
  const list = Array.isArray(body.images) ? body.images : [];
  if (list.length > MAX_IMAGES) return { ok: false, error: "too-many-images" };
  const images: AiImage[] = [];
  for (const raw of list) {
    const img = raw as { data?: unknown; media_type?: unknown };
    if (typeof img?.data !== "string" || img.data.length > MAX_IMAGE_B64 || !/^[A-Za-z0-9+/=]+$/.test(img.data)) return { ok: false, error: "bad-image" };
    if (img.media_type !== "image/jpeg" && img.media_type !== "image/png") return { ok: false, error: "bad-image" };
    images.push({ data: img.data, media_type: img.media_type });
  }
  const effort = body.effort === "low" || body.effort === "high" ? body.effort : "medium";
  return { ok: true, prompt: body.prompt, images, effort };
}

export type AiResult = { ok: true; text: string; model: string } | { ok: false; status: number; error: string; detail?: string };

export async function runStudioAi(env: StudioAiEnv, req: Extract<AiRequest, { ok: true }>, client?: Anthropic): Promise<AiResult> {
  if (!aiConfigured(env)) return { ok: false, status: 503, error: "ai-not-configured" };
  const anthropic = client ?? new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, timeout: 240_000, maxRetries: 1 });
  const content: Anthropic.Beta.BetaContentBlockParam[] = [
    ...req.images.map((im): Anthropic.Beta.BetaImageBlockParam => ({ type: "image", source: { type: "base64", media_type: im.media_type, data: im.data } })),
    { type: "text", text: req.prompt },
  ];
  try {
    const stream = anthropic.beta.messages.stream({
      model: env.STUDIO_AI_MODEL || STUDIO_AI_MODEL,
      max_tokens: 32000,
      thinking: { type: "adaptive" },
      output_config: { effort: req.effort },
      // A declined request is retried on a fallback model chosen by the API instead of just stopping.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: SYSTEM,
      messages: [{ role: "user", content }],
    });
    const msg = await stream.finalMessage();
    if (msg.stop_reason === "refusal") return { ok: false, status: 422, error: "refused" };
    const text = msg.content
      .map((b) => (b.type === "text" ? b.text : ""))
      .join("")
      .trim();
    if (!text) return { ok: false, status: 502, error: "empty" };
    return { ok: true, text, model: msg.model };
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return { ok: false, status: 429, error: "rate-limited" };
    if (e instanceof Anthropic.AuthenticationError) return { ok: false, status: 503, error: "ai-key-invalid" };
    if (e instanceof Anthropic.APIError) return { ok: false, status: 502, error: "failed", detail: `anthropic ${e.status ?? ""}`.trim() };
    return { ok: false, status: 502, error: "failed", detail: e instanceof Error ? e.name : "unknown" };
  }
}
