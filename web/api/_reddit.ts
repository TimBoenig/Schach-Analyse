// Read-only Reddit scan for the admin's draft helper: new posts of chosen
// subreddits, nothing is ever posted. With REDDIT_CLIENT_ID/SECRET it uses the
// official app-only API, otherwise the public .json endpoints (Reddit often
// answers 403 to datacenter IPs, then the error says so).
const UA = "web:endgameking-admin-scanner:v1 (read-only)";
export const MAX_SUBS = 8;
const SUB = /^[A-Za-z0-9_]{2,21}$/;

export interface RedditEnv {
  REDDIT_CLIENT_ID?: string;
  REDDIT_CLIENT_SECRET?: string;
}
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
export interface RedditScan {
  mode: "oauth" | "public";
  posts: RedditPost[];
  errors: Record<string, string>;
}

export const cleanSubs = (raw: unknown): string[] =>
  Array.isArray(raw) ? [...new Set(raw.filter((s): s is string => typeof s === "string").map((s) => s.trim().replace(/^\/?r\//i, "")).filter((s) => SUB.test(s)))].slice(0, MAX_SUBS) : [];

/** Maps one Reddit listing child to what the dashboard needs; the excerpt is capped. */
export function toPost(child: unknown): RedditPost | null {
  const d = (child as { data?: Record<string, unknown> } | null)?.data;
  if (!d || typeof d.id !== "string" || typeof d.title !== "string" || typeof d.subreddit !== "string") return null;
  return {
    id: d.id,
    sub: d.subreddit,
    title: d.title,
    url: `https://www.reddit.com${typeof d.permalink === "string" ? d.permalink : `/comments/${d.id}`}`,
    created: Number(d.created_utc) * 1000 || 0,
    score: Number(d.score) || 0,
    comments: Number(d.num_comments) || 0,
    text: typeof d.selftext === "string" ? d.selftext.slice(0, 1500) : "",
  };
}

async function appToken(env: RedditEnv): Promise<string> {
  const r = await fetch("https://www.reddit.com/api/v1/access_token", {
    method: "POST",
    headers: { Authorization: `Basic ${Buffer.from(`${env.REDDIT_CLIENT_ID}:${env.REDDIT_CLIENT_SECRET}`).toString("base64")}`, "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=client_credentials",
  });
  const b = (await r.json().catch(() => ({}))) as { access_token?: string };
  if (!r.ok || !b.access_token) throw new Error(`Reddit-Anmeldung abgelehnt (HTTP ${r.status})`);
  return b.access_token;
}

export async function scan(env: RedditEnv, subs: string[]): Promise<RedditScan> {
  const oauth = !!(env.REDDIT_CLIENT_ID && env.REDDIT_CLIENT_SECRET);
  const token = oauth ? await appToken(env) : null;
  const out: RedditScan = { mode: oauth ? "oauth" : "public", posts: [], errors: {} };
  await Promise.all(
    subs.map(async (sub) => {
      try {
        const url = token ? `https://oauth.reddit.com/r/${sub}/new?limit=50&raw_json=1` : `https://www.reddit.com/r/${sub}/new.json?limit=50&raw_json=1`;
        const r = await fetch(url, { headers: { "User-Agent": UA, ...(token ? { Authorization: `Bearer ${token}` } : {}) } });
        if (!r.ok) throw new Error(r.status === 403 || r.status === 429 ? `Reddit blockt den Abruf (HTTP ${r.status}). Zugangsdaten REDDIT_CLIENT_ID/SECRET setzen.` : `HTTP ${r.status}`);
        const body = (await r.json()) as { data?: { children?: unknown[] } };
        for (const c of body.data?.children ?? []) {
          const p = toPost(c);
          if (p) out.posts.push(p);
        }
      } catch (e) {
        out.errors[sub] = e instanceof Error ? e.message.slice(0, 160) : "failed";
      }
    }),
  );
  out.posts.sort((a, b) => b.created - a.created);
  return out;
}
