// Social pipeline entry point (run by .github/workflows/social.yml, or locally):
//   npm run social -- draft --dry      render drafts into social/out/ (no network to platforms, no issue)
//   npm run social -- draft            render, upload pictures, open one approval issue per draft
//   npm run social -- publish [--dry]  post the oldest draft Tim approved (label "freigegeben")
//   npm run social -- refresh          renew the Threads token, check the Instagram token
//   npm run social -- meta-setup --user-token <token>   one-time: print Instagram page token + account id
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { EN } from "../src/i18n/enAll";
import { setLangNow } from "../src/i18n";
import { TRAP_LIBRARY } from "../src/ui/studio/trapLibrary";
import { fetchNews, newsDraft, newsKey, withPhotos } from "./news";
import { checkLimits, classicSource, isEasyPuzzle, isPromo, legendDraft, lichessSource, nextLibraryItem, nextReel, PLATFORMS, puzzleDraft, reelDraft, trapDraft, type Draft, type History, type LichessPuzzle, type Platform } from "./content";
import { startEngine } from "./engine";
import { checkInstagram, enabledPlatforms, metaSetup, publish, refreshThreadsToken, type Outgoing } from "./platforms";
import { APPROVED, autoTarget, FAILED, GitHub, historyFrom, issueBody, LABEL, parseIssue, parsePosted, POSTED, postedMarker, slotDue, type Issue } from "./queue";
import { startRenderer } from "./render";

setLangNow("en", EN);

const env = process.env;
const args = process.argv.slice(2).filter((a) => a !== "--");
const cmd = args[0];
const flag = (name: string) => args.includes(`--${name}`);
const opt = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const dry = flag("dry") || env.SOCIAL_DRY_RUN === "1";
// Timed runs (GitHub's schedule or the hourly Vercel kick in api/social-tick.ts) obey slots and the daily draft batch.
const timed = env.GITHUB_EVENT_NAME === "schedule" || env.SOCIAL_TIMED === "1";
const num = (v: string | undefined, d: number) => (v && Number.isFinite(Number(v)) ? Number(v) : d);

function github(): GitHub | null {
  const token = env.GITHUB_TOKEN ?? env.GH_TOKEN;
  const repo = env.GITHUB_REPOSITORY;
  return token && repo ? new GitHub(token, repo) : null;
}

// ------------------------------------------------------------------ draft ----

/** A puzzle a casual player can solve: tries Lichess' puzzle feed with easy themes, then the daily puzzle. */
async function easyPuzzle(seen: Set<string>): Promise<LichessPuzzle | null> {
  const maxRating = num(env.SOCIAL_PUZZLE_MAX_RATING, 1400);
  const get = async (path: string): Promise<LichessPuzzle | null> => {
    try {
      const res = await fetch(`https://lichess.org/api/puzzle/${path}`, { headers: { Accept: "application/json" } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json()) as LichessPuzzle;
    } catch (e) {
      console.warn(`Lichess puzzle ${path} not available (${(e as Error).message}).`);
      return null;
    }
  };
  const fine = (p: LichessPuzzle | null): p is LichessPuzzle => !!p && isEasyPuzzle(p, maxRating) && !seen.has(`puzzle:lichess:${p.puzzle.id}`);
  for (const angle of ["mateIn2", "mateIn1", "mateIn3", "mateIn2", "mateIn3", "mateIn2"]) {
    const p = await get(`next?angle=${angle}&difficulty=easier`);
    if (fine(p)) return p;
  }
  const daily = await get("daily");
  if (fine(daily)) return daily;
  console.warn(`No easy Lichess puzzle found (max rating ${maxRating}); using the library instead.`);
  return null;
}

async function buildDrafts(history: History, count: number): Promise<Draft[]> {
  const engine = startEngine(num(env.SOCIAL_ENGINE_DEPTH, 16));
  const drafts: Draft[] = [];
  const recent = () => [...drafts.flatMap((d) => d.templates), ...history.templates];
  const taken = () => new Set([...history.keys, ...drafts.map((d) => d.key)]);
  const promo = () => isPromo(history.keys.size + drafts.length);
  try {
    // Slot 1: a puzzle (Lichess daily, else a famous finish not posted yet).
    const lichess = await easyPuzzle(taken());
    const source = lichess ? lichessSource(lichess) : TRAP_LIBRARY.filter((l) => l.kind === "classic" && l.key).map(classicSource).find((s) => !taken().has(s.key) && s.solution.length <= 5);
    if (source) drafts.push(await puzzleDraft(source, engine.evaluate, recent(), promo()));
    // Every other day a reel: one of the 3D promo videos, rendered in this run (SOCIAL_REELS=0 switches them off).
    if (count >= 2 && env.SOCIAL_REELS !== "0" && !history.formats.slice(0, 2).includes("reel")) {
      const r = nextReel({ ...history, keys: taken() });
      drafts.push(reelDraft(r.recipe, r.seed, recent()));
    }
    // Slot 2: current chess news when there is something fresh, at most every third draft.
    if (drafts.length < count && !history.formats.slice(0, 3).includes("news")) {
      const news = (await fetchNews()).filter((i) => !taken().has(newsKey(i)));
      // Live boards fill the slideshow; a headline gets up to 3 more headlines, every slide with its own photo.
      const shown = news[0] ? await withPhotos(news[0].games?.length ? [news[0]] : [news[0], ...news.slice(1).filter((i) => !i.games?.length).slice(0, 3)]) : [];
      if (shown[0]) drafts.push(newsDraft(shown[0], recent(), shown.slice(1)));
    }
    // Further slots: traps and legends, alternating, never one twice.
    while (drafts.length < count) {
      const item = nextLibraryItem({ keys: taken(), templates: recent(), formats: [...drafts.map((d) => d.format).reverse(), ...history.formats] });
      if (!item) {
        console.warn("Library used up: every trap and legend was drafted once. Add lines to trapLibrary.ts or new formats.");
        break;
      }
      drafts.push(item.format === "trap" ? await trapDraft(item.line, engine.evaluate, recent(), promo()) : legendDraft(item.id, recent(), promo()));
    }
  } finally {
    engine.stop();
  }
  for (const d of drafts) {
    const problems = checkLimits(d.posts, !!d.video);
    if (problems.length) throw new Error(`${d.key} breaks platform limits: ${problems.join("; ")}`);
  }
  return drafts;
}

// Videos need more than the 5 MB the bucket first allowed for pictures; 50 MB is Supabase's free-plan cap.
const BUCKET = { public: true, allowed_mime_types: ["image/jpeg", "video/mp4"], file_size_limit: 50_000_000 };

/** Public URL of a picture or video in the Supabase bucket "social" (created on first use, public read). */
async function upload(path: string, bytes: Buffer, type = "image/jpeg"): Promise<string> {
  const base = env.SUPABASE_URL!.replace(/\/$/, "");
  const auth = { Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, apikey: env.SUPABASE_SERVICE_ROLE_KEY! };
  const json = { ...auth, "Content-Type": "application/json" };
  const put = () => fetch(`${base}/storage/v1/object/social/${path}`, { method: "POST", headers: { ...auth, "Content-Type": type, "x-upsert": "true" }, body: new Uint8Array(bytes) });
  let res = await put();
  if (res.status === 400 || res.status === 404 || res.status === 413 || res.status === 415) {
    // Missing bucket, or one made by older runs (pictures only, 5 MB): create it, else widen it.
    const made = await fetch(`${base}/storage/v1/bucket`, { method: "POST", headers: json, body: JSON.stringify({ id: "social", name: "social", ...BUCKET }) });
    if (made.status === 409 || made.status === 400) {
      const widened = await fetch(`${base}/storage/v1/bucket/social`, { method: "PUT", headers: json, body: JSON.stringify(BUCKET) });
      if (!widened.ok) throw new Error(`Supabase bucket update: HTTP ${widened.status} ${await widened.text()}`);
    } else if (!made.ok) throw new Error(`Supabase bucket: HTTP ${made.status} ${await made.text()}`);
    res = await put();
  }
  if (!res.ok) throw new Error(`Supabase upload ${path}: HTTP ${res.status} ${await res.text()}`);
  return `${base}/storage/v1/object/public/social/${path}`;
}

/** Renders a reel with the repo's video script (needs Python, ffmpeg and Playwright; about a minute). */
function renderReel(recipe: string, seed: number): Buffer {
  const out = join(mkdtempSync(join(tmpdir(), "egk-reel-")), `${recipe}-${seed}.mp4`);
  const run = spawnSync(process.platform === "win32" ? "python" : "python3", [join(__dirname, "..", "..", "scripts", "video.py"), "make", recipe, "--seed", String(seed), "--out", out], { cwd: join(__dirname, ".."), stdio: "inherit", timeout: 15 * 60_000 });
  if (run.status !== 0) throw new Error(`reel ${recipe} (seed ${seed}) did not render (exit ${run.status ?? run.signal})`);
  return readFileSync(out);
}

function previewHtml(drafts: { draft: Draft; files: string[] }[]): string {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const block = ({ draft, files }: { draft: Draft; files: string[] }) => `
    <section><h2>${esc(draft.title)} <small>${draft.format} · ${esc(draft.key)}</small></h2>
    <div class="pics">${draft.video ? files.map((f) => `<video src="${f}" controls></video>`).join("") : files.map((f) => `<img src="${f}">`).join("")}</div>
    ${PLATFORMS.map((pf) => {
      const p = draft.posts[pf];
      const part = (label: string, x?: { text: string; images: number[] }) => (x ? `<h4>${label} <small>${x.images.length ? `Folien ${x.images.map((i) => i + 1).join(", ")}` : "ohne Bild"}</small></h4><pre>${esc(x.text)}</pre>` : "");
      return `<div class="pf"><h3>${pf}</h3>${part("Post", p.main)}${part("Antwort", p.reply)}</div>`;
    }).join("")}</section>`;
  return `<!doctype html><meta charset="utf-8"><title>Social dry run</title><style>
    body{font:15px system-ui;background:#0a0c11;color:#f1f3f8;margin:32px} small{color:#8f98aa;font-weight:400}
    .pics{display:flex;gap:12px;overflow-x:auto}.pics img,.pics video{height:420px;border-radius:12px}
    section{margin-bottom:56px}.pf{display:inline-block;vertical-align:top;width:340px;margin:16px 16px 0 0}
    pre{white-space:pre-wrap;background:#12151c;padding:12px;border-radius:10px;font:14px system-ui}</style>
    <h1>Social dry run</h1><p>Nichts wurde gepostet. So würden die Entwürfe als Issue aussehen.</p>${drafts.map(block).join("")}`;
}

async function draftCmd(): Promise<void> {
  const gh = dry ? null : github();
  if (!dry && !gh) throw new Error("GITHUB_TOKEN and GITHUB_REPOSITORY are needed (or use --dry)");
  if (!dry && !(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY)) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are needed to host the pictures");
  const all = gh ? await gh.issues(LABEL, "all") : [];
  if (gh) {
    await gh.ensureLabels();
    // Unreviewed drafts pile up when Tim is away: stop instead of flooding the queue.
    const waiting = all.filter((i) => i.state === "open" && !i.labels.some((l) => l.name === APPROVED || l.name === FAILED)).length;
    // The second morning cron is a fallback for a dropped first one: one draft batch a day.
    if (timed && all.some((i) => i.created_at.startsWith(new Date().toISOString().slice(0, 10)))) return console.log("Drafts made today already.");
    const max = num(env.SOCIAL_MAX_OPEN_DRAFTS, 6);
    if (waiting >= max) {
      console.log(`${waiting} drafts wait for review (max ${max}); no new drafts today.`);
      return;
    }
  }
  const drafts = await buildDrafts(historyFrom(all), num(opt("count") ?? env.SOCIAL_DRAFTS_PER_RUN, 2));
  const renderer = await startRenderer();
  const stamp = new Date().toISOString().slice(0, 10);
  const outDir = opt("out") ?? join(__dirname, "out", stamp);
  const done: { draft: Draft; files: string[] }[] = [];
  const failed: string[] = [];
  try {
    for (const d of drafts) {
      const slug = d.key.replace(/[^a-z0-9]+/gi, "-");
      let video: string | undefined;
      if (d.video) {
        // A reel that does not render must not cost the day's other drafts: it is reported at the end.
        try {
          const bytes = renderReel(d.video.recipe, d.video.seed);
          if (dry) {
            mkdirSync(outDir, { recursive: true });
            writeFileSync(join(outDir, `${slug}.mp4`), bytes);
            video = `${slug}.mp4`;
          } else video = await upload(`${stamp}/${slug}-${Date.now()}.mp4`, bytes, "video/mp4");
        } catch (e) {
          failed.push(`${d.key}: ${(e as Error).message}`);
          continue;
        }
      }
      const images: string[] = [];
      for (const [i, s] of d.slides.entries()) {
        const bytes = await renderer.render(s);
        const name = `${slug}-${i + 1}.jpg`;
        if (dry) {
          mkdirSync(outDir, { recursive: true });
          writeFileSync(join(outDir, name), bytes);
          images.push(name);
        } else {
          images.push(await upload(`${stamp}/${slug}-${Date.now()}-${i + 1}.jpg`, bytes));
        }
      }
      done.push({ draft: d, files: video ? [video] : images });
      if (gh) {
        const issue = await gh.call<Issue>("POST", "/issues", { title: `Social: ${d.title}`, body: issueBody(d, images, video), labels: [LABEL], assignees: [env.SOCIAL_OWNER ?? env.GITHUB_REPOSITORY_OWNER].filter(Boolean) });
        console.log(`draft ${d.key}: ${issue.html_url}`);
      }
    }
  } finally {
    await renderer.close();
  }
  if (dry) {
    writeFileSync(join(outDir, "index.html"), previewHtml(done));
    writeFileSync(join(outDir, "drafts.json"), JSON.stringify(done.map((x) => ({ ...x.draft, files: x.files })), null, 2));
    console.log(`dry run: ${done.length} drafts in ${outDir} (open index.html)`);
  }
  if (failed.length) throw new Error(`Entwurf nicht erstellt: ${failed.join(" | ")}`);
}

// ---------------------------------------------------------------- publish ----

/** Estimated X spend this month: X bills per post (and more for posts with a link). */
async function xSpendThisMonth(gh: GitHub, posted: Issue[]): Promise<number> {
  const month = new Date().toISOString().slice(0, 7);
  let n = 0;
  for (const i of posted.filter((p) => (p.closed_at ?? "").startsWith(month))) {
    if ((await gh.comments(i.number)).some((c) => parsePosted(c.body).x)) n++;
  }
  return n * num(env.X_COST_PER_POST_USD, 0.25);
}

/** Posted to `pf` today, counting reels and picture posts apart (Instagram shows them in different places). */
async function postedToday(gh: GitHub, posted: Issue[], pf: Platform, reel: boolean): Promise<boolean> {
  const day = new Date().toISOString().slice(0, 10);
  for (const i of posted.filter((p) => (p.closed_at ?? "").startsWith(day) && (parseIssue(p.body ?? "")?.meta.format === "reel") === reel)) {
    if ((await gh.comments(i.number)).some((c) => parsePosted(c.body)[pf])) return true;
  }
  return false;
}

/** Slot hours (UTC, cron fires at :30) per weekday, Sunday first: the times change by day on purpose, openly planned, never randomised. */
const SLOT_HOURS: number[][] = [[11, 17], [12, 18], [11, 17], [12, 16], [11, 18], [12, 17], [7, 16]];

async function publishCmd(): Promise<void> {
  const gh = github();
  if (!gh) throw new Error("GITHUB_TOKEN and GITHUB_REPOSITORY are needed");
  const posted = await gh.issues(POSTED, "all");
  if (timed) {
    // GitHub starts scheduled runs hours late or drops them, so a late run still posts a slot that is due.
    const now = new Date();
    const today = posted.filter((p) => (p.closed_at ?? "").startsWith(now.toISOString().slice(0, 10))).length;
    if (!slotDue(SLOT_HOURS[now.getUTCDay()], now.getUTCHours(), today)) return console.log("No posting slot due.");
  }
  const owner = (env.SOCIAL_OWNER ?? env.GITHUB_REPOSITORY_OWNER ?? "").toLowerCase();
  const only = opt("issue");
  const open = (await gh.issues(APPROVED, "open")).filter((i) => i.labels.some((l) => l.name === LABEL) && (!only || String(i.number) === only));
  // Oldest approved first; only an approval by the owner counts.
  let target: Issue | undefined;
  for (const i of open.reverse()) {
    const by = (await gh.labeledBy(i.number, APPROVED))?.toLowerCase();
    if (by && by === owner) {
      target = i;
      break;
    }
    console.warn(`#${i.number}: approved by ${by ?? "unknown"}, not by ${owner}; skipped.`);
  }
  // Auto mode (Tim, 2026-12-12): a draft posts by itself once it waited SOCIAL_AUTO_DELAY_HOURS
  // without being closed. Closing the issue is the veto; the label still jumps the queue.
  if (!target && env.SOCIAL_AUTO === "1") {
    target = autoTarget(await gh.issues(LABEL, "open"), Date.now(), num(env.SOCIAL_AUTO_DELAY_HOURS, 4), only);
    if (target) console.log(`#${target.number}: posted automatically (not closed within the waiting time).`);
  }
  if (!target) {
    console.log("No approved draft waiting.");
    return;
  }
  const parsed = parseIssue(target.body ?? "");
  if (!parsed) throw new Error(`#${target.number} has no draft data`);
  const problems = checkLimits(parsed.posts, !!parsed.meta.video);
  if (problems.length) throw new Error(`#${target.number} breaks platform limits after editing: ${problems.join("; ")}`);
  // Never twice: the same content key posted before blocks the post.
  const twin = posted.find((i) => i.number !== target!.number && parseIssue(i.body ?? "")?.meta.key === parsed.meta.key);
  if (twin) throw new Error(`#${target.number} has the same content as #${twin.number}, which was posted already`);
  const done: Partial<Record<Platform, string>> = {};
  for (const c of await gh.comments(target.number)) Object.assign(done, parsePosted(c.body));

  const images = parsed.meta.images.map((url, i) => ({
    url,
    alt: parsed.meta.alt[i] ?? "",
    bytes: async () => {
      const r = await fetch(url);
      if (!r.ok) throw new Error(`picture ${url}: HTTP ${r.status}`);
      return new Uint8Array(await r.arrayBuffer());
    },
  }));
  const videoUrl = parsed.meta.video;
  const video = videoUrl
    ? {
        url: videoUrl,
        alt: parsed.meta.alt[0] ?? "",
        bytes: async () => {
          const r = await fetch(videoUrl);
          if (!r.ok) throw new Error(`video ${videoUrl}: HTTP ${r.status}`);
          return new Uint8Array(await r.arrayBuffer());
        },
      }
    : undefined;
  const errors: string[] = [];
  for (const pf of enabledPlatforms(env)) {
    if (done[pf] || !parsed.posts[pf]) continue;
    if (video && pf === "x") {
      console.log("X skipped: video upload to X is not built (X is paid per post and not set up).");
      continue;
    }
    if (pf === "instagram" && (await postedToday(gh, posted, "instagram", !!video))) {
      // One feed post and one reel a day is plenty for a small account; more reads as spam to Instagram.
      console.log(`Instagram skipped: already posted a ${video ? "reel" : "feed post"} today.`);
      continue;
    }
    if (pf === "x") {
      const spent = await xSpendThisMonth(gh, posted);
      const budget = num(env.X_MONTHLY_BUDGET_USD, 8);
      if (spent >= budget) {
        console.warn(`X skipped: about ${spent.toFixed(2)} USD spent this month, budget ${budget} USD.`);
        continue;
      }
    }
    try {
      const out: Outgoing = { post: parsed.posts[pf], images, video };
      const res = await publish(pf, env, out, dry);
      done[pf] = res.url;
      console.log(`${pf}: ${res.url}`);
    } catch (e) {
      errors.push(`${pf}: ${(e as Error).message}`);
    }
  }
  if (dry) return;
  const lines = Object.entries(done).map(([pf, url]) => `- ${pf}: ${url}`);
  await gh.call("POST", `/issues/${target.number}/comments`, { body: `Gepostet:\n${lines.join("\n") || "- (nichts)"}${errors.length ? `\n\nFehler:\n${errors.map((e) => `- ${e}`).join("\n")}` : ""}\n\n${postedMarker(done)}` });
  if (errors.length && !Object.keys(done).length) {
    // Nothing went out: stays open with "freigegeben", the next slot retries.
    await gh.call("POST", `/issues/${target.number}/labels`, { labels: [FAILED] });
    throw new Error(`#${target.number}: ${errors.join(" | ")}`);
  }
  // Posted somewhere: the slot is used and the queue moves on, so one broken platform cannot block every later post.
  await gh.call("PATCH", `/issues/${target.number}`, { state: "closed", labels: errors.length ? [LABEL, POSTED, FAILED] : [LABEL, POSTED] });
  if (errors.length) throw new Error(`#${target.number} posted, but failed on: ${errors.join(" | ")}`);
}

// ---------------------------------------------------------------- refresh ----

async function refreshCmd(): Promise<void> {
  const problems: string[] = [];
  if (env.THREADS_ACCESS_TOKEN) {
    try {
      const r = await refreshThreadsToken(env.THREADS_ACCESS_TOKEN);
      if (!env.GH_ADMIN_TOKEN) {
        problems.push("Threads-Token wurde erneuert, kann aber nicht gespeichert werden: Secret GH_ADMIN_TOKEN fehlt. Ohne es läuft der Token nach 60 Tagen ab.");
      } else if (!dry) {
        // gh is on every GitHub runner; the new token goes straight into the repository secret.
        const set = spawnSync("gh", ["secret", "set", "THREADS_ACCESS_TOKEN", "--repo", env.GITHUB_REPOSITORY!], { input: r.token, env: { ...env, GH_TOKEN: env.GH_ADMIN_TOKEN }, encoding: "utf8" });
        if (set.status !== 0) problems.push(`Threads-Token konnte nicht gespeichert werden: ${set.stderr.trim()}`);
        else console.log(`Threads token renewed, valid ${r.expiresInDays} days.`);
      }
    } catch (e) {
      problems.push(`Threads: ${(e as Error).message}`);
    }
  }
  if (env.INSTAGRAM_PAGE_TOKEN && env.INSTAGRAM_USER_ID) {
    try {
      await checkInstagram(env);
      console.log("Instagram token works.");
    } catch (e) {
      problems.push(`Instagram: ${(e as Error).message}`);
    }
  }
  if (problems.length) throw new Error(problems.join(" | "));
}

// ----------------------------------------------------------------- alerts ----

/** One open issue collects the errors, assigned to Tim, so GitHub mails him. */
async function alert(message: string): Promise<void> {
  const gh = github();
  if (!gh || dry) return;
  const title = "Social-Pipeline: Fehler";
  const open = (await gh.issues(FAILED, "open")).find((i) => i.title === title);
  const run = env.GITHUB_RUN_ID ? `\n\nLauf: https://github.com/${env.GITHUB_REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}` : "";
  const body = `\`${cmd}\` ist fehlgeschlagen:\n\n${message}${run}`;
  if (open) await gh.call("POST", `/issues/${open.number}/comments`, { body });
  else await gh.call("POST", "/issues", { title, body, labels: [FAILED], assignees: [env.SOCIAL_OWNER ?? env.GITHUB_REPOSITORY_OWNER].filter(Boolean) });
}

async function main(): Promise<void> {
  if (cmd === "draft") return draftCmd();
  if (cmd === "publish") return publishCmd();
  if (cmd === "refresh") return refreshCmd();
  if (cmd === "meta-setup") {
    const token = opt("user-token");
    if (!token) throw new Error("--user-token <short-lived user token from the Graph API Explorer> is needed");
    for (const r of await metaSetup(env, token)) console.log(`Page "${r.page}":\n  INSTAGRAM_USER_ID=${r.igUserId}\n  INSTAGRAM_PAGE_TOKEN=${r.pageToken}\n`);
    return;
  }
  throw new Error(`unknown command "${cmd ?? ""}" (draft | publish | refresh | meta-setup)`);
}

main().then(
  () => process.exit(0),
  async (e: Error) => {
    console.error(e.message);
    await alert(e.message).catch((a) => console.error(`alert failed: ${a}`));
    process.exit(1);
  },
);
