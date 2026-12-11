// Writes the reply for one scanned Reddit post, ready to copy. The admin still
// posts it by hand from their own account: nothing here talks to Reddit. The
// text is plain forum writing that names the site's owner openly (a disclosure)
// and never invents experiences; checks below catch the usual machine-made
// tics and one retry fixes them.
import Anthropic from "@anthropic-ai/sdk";

import type { RedditPost } from "./_reddit.js";
import { aiConfigured, STUDIO_AI_MODEL, type StudioAiEnv } from "./_studioAi.js";

export interface RedditDraftEnv extends StudioAiEnv {
  /** Optional model override for the replies. */
  REDDIT_AI_MODEL?: string;
}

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

const textOf = (m: Anthropic.Message) =>
  m.content
    .map((b) => (b.type === "text" ? b.text : ""))
    .join("")
    .trim();

export async function draftReply(env: RedditDraftEnv, post: RedditPost, facts: string[], client?: Anthropic): Promise<DraftResult> {
  if (!aiConfigured(env)) return { ok: false, status: 503, error: "ai-not-configured" };
  const anthropic = client ?? new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, timeout: 60_000, maxRetries: 1 });
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: userMessage(post, facts) }];
  try {
    let text = "";
    let problems: string[] = [];
    for (let attempt = 0; attempt < 2; attempt++) {
      const msg = await anthropic.messages.create({ model: env.REDDIT_AI_MODEL || STUDIO_AI_MODEL, max_tokens: 700, system: SYSTEM, messages });
      if (msg.stop_reason === "refusal") return { ok: false, status: 422, error: "refused" };
      text = textOf(msg);
      if (!text) return { ok: false, status: 502, error: "empty" };
      if (text === "SKIP") return { ok: true, skip: true, text: "", warnings: [] };
      problems = draftProblems(text);
      if (!problems.length) break;
      // One rewrite with the exact complaints; what is left is reported to the admin.
      messages.push({ role: "assistant", content: text }, { role: "user", content: `Rewrite it and fix this: ${problems.join("; ")}. Keep everything else. Reply text only.` });
    }
    return { ok: true, skip: false, text, warnings: problems };
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return { ok: false, status: 429, error: "rate-limited" };
    if (e instanceof Anthropic.AuthenticationError) return { ok: false, status: 503, error: "ai-key-invalid" };
    if (e instanceof Anthropic.APIError) return { ok: false, status: 502, error: "failed", detail: `anthropic ${e.status ?? ""}`.trim() };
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
