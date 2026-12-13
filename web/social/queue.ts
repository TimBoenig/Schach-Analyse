// The approval queue lives in GitHub issues: each draft is an issue with its
// pictures and editable texts. Nothing is posted until the repository owner
// adds the label "freigegeben". Closed issues are the history the duplicate
// check reads, so there is no state file to commit.
import type { Draft, Format, Platform, PlatformPost } from "./content";
import { PLATFORMS } from "./content";
import type { History } from "./content";

export const LABEL = "social";
export const APPROVED = "freigegeben";
export const POSTED = "gepostet";
export const FAILED = "social-fehler";

export interface DraftMeta {
  v: 1;
  key: string;
  format: Format;
  title: string;
  templates: string[];
  images: string[];
  /** Reels: public URL of the video (posted instead of images). */
  video?: string;
  alt: string[];
  /** Image indexes per platform part; the texts are read from the issue body (Tim may edit them). */
  layout: Record<Platform, { main: number[]; reply?: number[] }>;
}

const META_RE = /<!-- social-draft\n([\s\S]*?)\n-->/;
const POSTED_RE = /<!-- social-posted (\{.*?\}) -->/;
const FENCE = "````";

const partLabel = (pf: Platform, part: "main" | "reply") => (part === "main" ? pf : `${pf}-reply`);

const HELP: Record<string, string> = {
  x: "X: Hauptpost ohne Link (X zeigt Posts mit Link weniger Leuten)",
  "x-reply": "X: Antwort auf den eigenen Post, mit Link",
  threads: "Threads: Hauptpost",
  "threads-reply": "Threads: Antwort mit Link",
  instagram: "Instagram: Bildunterschrift (Links sind dort nicht klickbar)",
  bluesky: "Bluesky: Hauptpost mit Link",
  "bluesky-reply": "Bluesky: Antwort mit Lösung",
  facebook: "Facebook-Seite: Hauptpost",
  "facebook-reply": "Facebook-Seite: Kommentar mit Link oder Lösung",
};

/** Issue body: pictures, the editable texts, and the hidden metadata block. */
export function issueBody(d: Draft, images: string[], video?: string): string {
  const meta: DraftMeta = {
    v: 1,
    key: d.key,
    format: d.format,
    title: d.title,
    templates: d.templates,
    images,
    ...(video ? { video } : {}),
    alt: d.alt,
    layout: Object.fromEntries(PLATFORMS.map((pf) => [pf, { main: d.posts[pf].main.images, reply: d.posts[pf].reply?.images }])) as DraftMeta["layout"],
  };
  const pics = images.map((u, i) => `<img src="${u}" width="270" alt="Folie ${i + 1}">`).join(" ");
  const texts = PLATFORMS.flatMap((pf) =>
    (["main", "reply"] as const)
      .filter((part) => d.posts[pf][part])
      .map((part) => {
        const p = d.posts[pf][part]!;
        const label = partLabel(pf, part);
        const imgs = p.images.length ? `Folien ${p.images.map((i) => i + 1).join(", ")}` : "ohne Bild";
        return `### ${label}\n_${HELP[label]}, ${imgs}_\n${FENCE}text\n${p.text}\n${FENCE}`;
      }),
  );
  return [
    `**Entwurf: ${d.title}** (${d.format})`,
    "",
    `So geht's: Texte unten bei Bedarf direkt im Issue bearbeiten. Label **${APPROVED}** setzen = wird im nächsten Zeitslot gepostet. Issue schließen = verworfen.`,
    "",
    video ? `**Video:** ${video}` : pics,
    "",
    ...texts,
    d.credit ? `\n_${d.credit}_` : "",
    "",
    `<!-- social-draft\n${JSON.stringify(meta)}\n-->`,
  ].join("\n");
}

/** Metadata and the (possibly edited) texts of an issue body. */
export function parseIssue(body: string): { meta: DraftMeta; posts: Record<Platform, PlatformPost> } | null {
  const m = META_RE.exec(body);
  if (!m) return null;
  const meta = JSON.parse(m[1]) as DraftMeta;
  const text = (label: string): string | null => {
    const re = new RegExp(`### ${label}\\n(?:_[^\\n]*_\\n)?${FENCE}text\\n([\\s\\S]*?)\\n${FENCE}`);
    const t = re.exec(body.replace(/\r\n/g, "\n"));
    return t ? t[1].trim() : null;
  };
  const posts = {} as Record<Platform, PlatformPost>;
  for (const pf of PLATFORMS) {
    if (!meta.layout[pf]) continue; // draft made before this platform existed
    const main = text(partLabel(pf, "main"));
    if (main === null) throw new Error(`issue has no text for ${pf}`);
    const reply = meta.layout[pf].reply ? text(partLabel(pf, "reply")) : null;
    posts[pf] = { main: { text: main, images: meta.layout[pf].main }, ...(reply ? { reply: { text: reply, images: meta.layout[pf].reply! } } : {}) };
  }
  return { meta, posts };
}

export function postedMarker(done: Partial<Record<Platform, string>>): string {
  return `<!-- social-posted ${JSON.stringify(done)} -->`;
}
export function parsePosted(comment: string): Partial<Record<Platform, string>> {
  const m = POSTED_RE.exec(comment);
  return m ? JSON.parse(m[1]) : {};
}

// ------------------------------------------------------------- GitHub API ----

export interface Issue {
  number: number;
  title: string;
  body: string | null;
  state: "open" | "closed";
  labels: { name: string }[];
  created_at: string;
  closed_at: string | null;
  html_url: string;
  pull_request?: unknown;
}

export class GitHub {
  constructor(
    private token: string,
    readonly repo: string,
  ) {}

  async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await fetch(`https://api.github.com/repos/${this.repo}${path}`, {
      method,
      headers: { Authorization: `Bearer ${this.token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`GitHub ${method} ${path}: HTTP ${res.status} ${text.slice(0, 300)}`);
    return (text ? JSON.parse(text) : {}) as T;
  }

  /** All issues with a label, newest first (paged by hand: --paginate style helpers can stop early). */
  async issues(label: string, state: "open" | "closed" | "all"): Promise<Issue[]> {
    const out: Issue[] = [];
    for (let page = 1; page < 50; page++) {
      const batch = await this.call<Issue[]>("GET", `/issues?labels=${encodeURIComponent(label)}&state=${state}&per_page=100&page=${page}&sort=created&direction=desc`);
      out.push(...batch.filter((i) => !i.pull_request));
      if (batch.length < 100) break;
    }
    return out;
  }

  async ensureLabels(): Promise<void> {
    const want: [string, string, string][] = [
      [LABEL, "5a69f6", "Social-Media-Entwurf"],
      [APPROVED, "34d3a1", "Von Tim freigegeben: wird im nächsten Slot gepostet"],
      [POSTED, "8f98aa", "Auf den Plattformen veröffentlicht"],
      [FAILED, "f05a46", "Fehler in der Social-Pipeline"],
    ];
    for (const [name, color, description] of want) {
      try {
        await this.call("POST", "/labels", { name, color, description });
      } catch (e) {
        if (!String(e).includes("422")) throw e; // 422 = exists already
      }
    }
  }

  /** Login of whoever added `label` last (null if never added). */
  async labeledBy(issue: number, label: string): Promise<string | null> {
    const events = await this.call<{ event: string; label?: { name: string }; actor?: { login: string } }[]>("GET", `/issues/${issue}/events?per_page=100`);
    const hit = events.filter((e) => e.event === "labeled" && e.label?.name === label).pop();
    return hit?.actor?.login ?? null;
  }

  async comments(issue: number): Promise<{ body: string; created_at: string }[]> {
    return this.call("GET", `/issues/${issue}/comments?per_page=100`);
  }
}

/** Keys, template ids and formats of all drafts so far (open, posted or rejected). */
export function historyFrom(issues: Issue[]): History {
  const keys = new Set<string>();
  const templates: string[] = [];
  const formats: Format[] = [];
  for (const i of issues) {
    const m = META_RE.exec(i.body ?? "");
    if (!m) continue;
    const meta = JSON.parse(m[1]) as DraftMeta;
    keys.add(meta.key);
    if (formats.length < 12) {
      formats.push(meta.format);
      templates.push(...meta.templates);
    }
  }
  return { keys, templates, formats };
}

/** Auto mode: the oldest open draft (newest-first list) that waited `delayHours` and is neither posted nor failed. */
export function autoTarget(open: Issue[], now: number, delayHours: number, only?: string): Issue | undefined {
  const ripe = now - delayHours * 3600_000;
  return open.filter((i) => i.state === "open" && !i.labels.some((l) => l.name === POSTED || l.name === FAILED) && Date.parse(i.created_at) <= ripe && (!only || String(i.number) === only)).pop();
}

/** A slot is due once its hour has come and fewer posts went out today than slots have passed. */
export function slotDue(slotHours: number[], hourNow: number, postedToday: number): boolean {
  return postedToday < slotHours.filter((h) => h <= hourNow).length;
}
