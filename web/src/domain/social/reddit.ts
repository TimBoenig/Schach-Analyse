// Reddit draft helper: keyword filter for scanned posts and the copy-ready
// pack (post + facts + prompt) the admin pastes into an AI. Nothing here
// posts anything; the admin checks the text and posts it from their own account.

export interface RedditPost {
  id: string;
  sub: string;
  title: string;
  url: string;
  created: number;
  score: number;
  comments: number;
  text: string;
}

/** Stems, matched case-insensitively as substrings, English; add German stems in the field if wanted. */
export const DEFAULT_KEYWORDS = ["opening", "analy", "mistake", "blunder", "training"];

/** The keywords found in title or text; empty list when the post does not match. */
export function matchKeywords(p: Pick<RedditPost, "title" | "text">, keywords: string[]): string[] {
  const hay = `${p.title}\n${p.text}`.toLowerCase();
  return keywords.map((k) => k.trim().toLowerCase()).filter((k) => k && hay.includes(k));
}

/** Facts about the tool for the AI; keep short and true, update when the product changes. */
export const TOOL_FACTS = [
  "EndGameKing (endgameking.com) is a free chess analysis web app.",
  "It imports your own games from chess.com and Lichess and analyses them with the Caissa chess engine, which runs in the browser.",
  "It builds a profile from many games: strengths and weaknesses, opening statistics, most frequent error patterns, skill ratings, development over time.",
  "It offers training based on your own mistakes.",
  "The author runs the site, so any mention of it must say so openly.",
];

export const DRAFT_PROMPT = `Write a reply to the Reddit post below.
Rules:
- Answer the actual question or situation of the post first, with concrete, correct chess advice. The reply must be useful even if the tool is never mentioned.
- Be honest and plain. Do not invent personal experiences, a backstory, ratings, results or other people. Write only things that are true of the author of the site.
- State clearly that I run the site (for example: "Disclosure: I built and run EndGameKing."). Mention the tool at most once, only if it really fits the question, with the link, and never as the main point.
- Write like a person in a forum: natural, short sentences, no marketing words, no lists unless the question needs steps, no emojis, no hashtags.
- Answer in the language of the post. Keep it under 150 words unless the question needs more.
- If the post is not a fit for the tool, write a helpful answer without mentioning it, or tell me to skip it.
Output only the reply text.`;

const when = (ms: number) => new Date(ms).toISOString().slice(0, 16).replace("T", " ") + " UTC";

/** Everything needed in one paste: post, facts about the tool, and the instructions. */
export function buildDraftPack(p: RedditPost, facts: string[] = TOOL_FACTS): string {
  return [
    DRAFT_PROMPT,
    "",
    "## Reddit post",
    `Subreddit: r/${p.sub}`,
    `Title: ${p.title}`,
    `Link: ${p.url}`,
    `Posted: ${when(p.created)} · ${p.score} points · ${p.comments} comments`,
    `Text: ${p.text.trim() || "(no text, title only)"}`,
    "",
    "## Facts about the tool (use only if relevant)",
    ...facts.map((f) => `- ${f}`),
  ].join("\n");
}

export type LogStatus = "drafted" | "posted" | "skipped";
export interface LogEntry {
  id: string;
  sub: string;
  title: string;
  url: string;
  status: LogStatus;
  at: number;
}

/** Sets the status of a post in the log, newest entry first; one entry per post, capped. */
export function logSet(log: LogEntry[], p: RedditPost, status: LogStatus, at = Date.now(), cap = 200): LogEntry[] {
  return [{ id: p.id, sub: p.sub, title: p.title, url: p.url, status, at }, ...log.filter((e) => e.id !== p.id)].slice(0, cap);
}
