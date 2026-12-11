// Writes the reply for one scanned Reddit post, ready to copy. The admin still
// posts it by hand from their own account: nothing here talks to Reddit. The
// text is plain forum writing that names the site's owner openly (a disclosure)
// and never invents experiences; checks below catch the usual machine-made
// tics and one retry fixes them.
import Anthropic from "@anthropic-ai/sdk";

import type { RedditPost } from "./_reddit.js";
import { aiConfigured, STUDIO_AI_MODEL, type StudioAiEnv } from "./_studioAi.js";

export interface RedditDraftEnv extends StudioAiEnv {
  /** Google AI Studio key: when set, Gemini writes the replies (else Claude via ANTHROPIC_API_KEY). */
  GEMINI_API_KEY?: string;
  /** Optional model override for the replies, for either provider. */
  REDDIT_AI_MODEL?: string;
}

/** Alias that always points at Google's current Flash model, so no model id goes stale. */
export const GEMINI_MODEL = "gemini-flash-latest";
type Turn = { role: "user" | "assistant"; content: string };

class AiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly detail?: string,
  ) {
    super(code);
  }
}

/** One Gemini generateContent call; the key travels in a header, never in the URL. */
async function askGemini(env: RedditDraftEnv, turns: Turn[], fetchImpl: typeof fetch): Promise<string> {
  const model = env.REDDIT_AI_MODEL || GEMINI_MODEL;
  const r = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY! },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM }] },
      contents: turns.map((t) => ({ role: t.role === "user" ? "user" : "model", parts: [{ text: t.content }] })),
      generationConfig: { maxOutputTokens: 1500, temperature: 0.8 },
    }),
  });
  if (r.status === 429) throw new AiError(429, "rate-limited");
  if (r.status === 400 || r.status === 401 || r.status === 403) throw new AiError(503, "ai-key-invalid", `gemini ${r.status}`);
  if (!r.ok) throw new AiError(502, "failed", `gemini ${r.status}`);
  const b = (await r.json()) as { promptFeedback?: { blockReason?: string }; candidates?: { finishReason?: string; content?: { parts?: { text?: string }[] } }[] };
  if (b.promptFeedback?.blockReason || b.candidates?.[0]?.finishReason === "SAFETY") throw new AiError(422, "refused");
  return (b.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("").trim();
}

async function askClaude(env: RedditDraftEnv, turns: Turn[], client?: Anthropic): Promise<string> {
  const anthropic = client ?? new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, timeout: 60_000, maxRetries: 1 });
  try {
    const msg = await anthropic.messages.create({ model: env.REDDIT_AI_MODEL || STUDIO_AI_MODEL, max_tokens: 700, system: SYSTEM, messages: turns });
    if (msg.stop_reason === "refusal") throw new AiError(422, "refused");
    return msg.content
      .map((b) => (b.type === "text" ? b.text : ""))
      .join("")
      .trim();
  } catch (e) {
    if (e instanceof AiError) throw e;
    if (e instanceof Anthropic.RateLimitError) throw new AiError(429, "rate-limited");
    if (e instanceof Anthropic.AuthenticationError) throw new AiError(503, "ai-key-invalid");
    if (e instanceof Anthropic.APIError) throw new AiError(502, "failed", `anthropic ${e.status ?? ""}`.trim());
    throw new AiError(502, "failed", e instanceof Error ? e.name : "unknown");
  }
}

export const redditAiConfigured = (env: RedditDraftEnv): boolean => (env.GEMINI_API_KEY ?? "").length > 10 || aiConfigured(env);

const SYSTEM = `You write one Reddit reply for the owner of EndGameKing (endgameking.com), who posts it by hand from his own account.

Voice: a chess player who knows the topic, typing a quick reply in a forum.
- Start with the answer to what the person asked, in the first sentence. Be specific: name the idea, the move, the drill, the number of games, not general encouragement.
- Short plain sentences, contractions, a casual aside is fine. One small hedge at most ("probably", "in my view" only when it is true of a view, not an experience).
- No greeting, no praise of the question, no closing offer, no summary line at the end.
- No lists, headings, bold, quotes or emojis. No em dashes: use a comma or a full stop.
- Never use these words or phrases: "great question", "hope this helps", "feel free", "happy to help", "let me know", "worth noting", "delve", "crucial", "key takeaway", "journey", "navigate", "landscape", "game-changer", "unlock".
- Match the language, spelling and register of the post. Under 120 words, 180 at most when the question needs it.

Honesty (never break these):
- Do not invent personal experiences, a rating, a backstory, results, a coach, a friend or any other person. Do not write "I used to" or "when I was" about chess. Give advice as advice.
- The only first-person facts allowed are the facts about the tool you are given: the author built and runs the site.
- Mention the tool only if it clearly fits what the person asked (analysing their own games, finding recurring mistakes, opening statistics). Then end with one sentence that names the link and says openly that the author runs it, for example "Disclosure: I run endgameking.com, it's free and does exactly that." Otherwise do not mention it at all.
- Only state chess facts you are sure of. If the post depends on a position or game you cannot see, ask one short question instead of guessing.
- If the post is no fit (rant, meme, politics, cheating, a question about something else, nothing useful to add), answer with exactly SKIP.

Answer with the reply text only, or SKIP.`;

const BANNED = [
  /great question/i,
  /hope this helps/i,
  /feel free/i,
  /happy to help/i,
  /let me know/i,
  /worth noting/i,
  /\bdelve/i,
  /\bcrucial/i,
  /key takeaway/i,
  /\bjourney\b/i,
  /\bnavigat/i,
  /\blandscape\b/i,
  /game[- ]?changer/i,
  /\bunlock/i,
  /as an ai\b/i,
  /\bi used to\b/i,
  /\bwhen i was\b/i,
];
const DISCLOSURE = /disclosure|\bi (built|run|made|created|develop)|\bmy (site|tool|app)\b/i;
const MAX_CHARS = 1200;

/** What makes a draft read machine-made or break the honesty rules; empty = fine. */
export function draftProblems(text: string): string[] {
  const out: string[] = [];
  if (text.includes("—")) out.push("contains an em dash");
  if (/\p{Extended_Pictographic}/u.test(text)) out.push("contains an emoji");
  for (const re of BANNED) if (re.test(text)) out.push(`uses "${re.source.replace(/\\b/g, "")}"`);
  if (/^\s*([-*•]|\d+[.)])\s/m.test(text) || /\*\*|^#{1,6}\s/m.test(text)) out.push("uses a list or markdown");
  if (text.length > MAX_CHARS) out.push("is too long");
  if (/endgameking/i.test(text) && !DISCLOSURE.test(text)) out.push("mentions the site without saying the author runs it");
  return out;
}

const userMessage = (p: RedditPost, facts: string[]) =>
  [`Subreddit: r/${p.sub}`, `Title: ${p.title}`, `Text: ${p.text.trim() || "(no text, title only)"}`, "", "Facts about the tool (use only if relevant):", ...facts.map((f) => `- ${f}`)].join("\n");

export type DraftResult =
  | { ok: true; skip: boolean; text: string; /** Rules the final text still breaks: the admin should read it twice. */ warnings: string[] }
  | { ok: false; status: number; error: string; detail?: string };

export interface DraftClients {
  claude?: Anthropic;
  fetch?: typeof fetch;
}

export async function draftReply(env: RedditDraftEnv, post: RedditPost, facts: string[], clients: DraftClients = {}): Promise<DraftResult> {
  if (!redditAiConfigured(env)) return { ok: false, status: 503, error: "ai-not-configured" };
  const useGemini = (env.GEMINI_API_KEY ?? "").length > 10;
  const ask = (turns: Turn[]) => (useGemini ? askGemini(env, turns, clients.fetch ?? fetch) : askClaude(env, turns, clients.claude));
  const turns: Turn[] = [{ role: "user", content: userMessage(post, facts) }];
  try {
    let text = "";
    let problems: string[] = [];
    for (let attempt = 0; attempt < 2; attempt++) {
      text = await ask(turns);
      if (!text) return { ok: false, status: 502, error: "empty" };
      if (text === "SKIP") return { ok: true, skip: true, text: "", warnings: [] };
      problems = draftProblems(text);
      if (!problems.length) break;
      // One rewrite with the exact complaints; what is left is reported to the admin.
      turns.push({ role: "assistant", content: text }, { role: "user", content: `Rewrite it and fix this: ${problems.join("; ")}. Keep everything else. Reply text only.` });
    }
    return { ok: true, skip: false, text, warnings: problems };
  } catch (e) {
    if (e instanceof AiError) return { ok: false, status: e.status, error: e.code, detail: e.detail };
    return { ok: false, status: 502, error: "failed", detail: e instanceof Error ? e.name : "unknown" };
  }
}

/** The post and facts as far as they can be trusted (they come from a browser). */
export function readDraftRequest(body: { post?: unknown; facts?: unknown }): { post: RedditPost; facts: string[] } | null {
  const p = body.post as Partial<RedditPost> | undefined;
  if (!p || typeof p.id !== "string" || typeof p.title !== "string" || typeof p.sub !== "string" || typeof p.text !== "string") return null;
  if (p.title.length > 400 || p.text.length > 3000 || p.sub.length > 40) return null;
  const facts = Array.isArray(body.facts) ? body.facts.filter((f): f is string => typeof f === "string" && f.length <= 400).slice(0, 12) : [];
  return { post: { id: p.id, sub: p.sub, title: p.title, text: p.text, url: typeof p.url === "string" ? p.url : "", created: Number(p.created) || 0, score: Number(p.score) || 0, comments: Number(p.comments) || 0 }, facts };
}
