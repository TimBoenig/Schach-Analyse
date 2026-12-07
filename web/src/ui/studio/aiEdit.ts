// The AI editor: a wish in plain words ("make the hook punchier", "translate
// everything to English", "add a question card before the blunder") becomes a
// short list of operations on the project, so the AI changes exactly what was
// asked and nothing else (HyperFrames Studio's "edit by typing"). The same
// prompt works two ways: sent to Claude by the studio's server (when a key is
// set) or copied into any chat AI and its answer pasted back. Every answer is
// cleaned by normalizeProject, so a wrong field can never break a project.
//
// The AI review renders a contact sheet of the video (a few frames per scene)
// and asks for ranked notes in the HyperFrames review format (P0 breaks the
// read, P1 weakens the film, P2 polish), each with a wish that goes straight
// back into the AI editor.
import { lang } from "../../i18n";
import { BRAND_DOMAIN } from "../../brand";
import { newEngage } from "./engage";
import { BADGE_LABEL, CAMERA_LABEL, CARD_LABEL, EFFECT_LABEL, ENGAGE_KINDS, LOOKS, MOOD_LABEL, normalizeProject, REEL_LOOKS, TRANSITIONS, CAPTION_POS, KEY_COLORS, type Engage, type EngageKind, type Scene, type StudioProject, type Tone } from "./model";
import { compile, type Timeline } from "./timeline";
import type { CheckIssue } from "./videoCheck";

type Obj = Record<string, unknown>;

const TONES: Tone[] = ["accent", "good", "bad", "idea", "white"];
const SCENE_FIELDS = ["moves", "fen", "title", "text", "speech", "label", "duration", "camera", "cameras", "card", "options", "countdown", "effects", "power", "badge", "stamp", "takeaway", "arrows", "marks", "transition", "tempo", "mood", "zoom", "focus", "pause", "gap", "moveTimes", "squeeze"] as const;
const VIDEO_FIELDS = ["platform", "format", "perspective", "speed", "tempo", "look", "grain", "vignette", "saturation", "contrast", "captionPos", "keyColor", "music", "musicVolume", "sound", "lucena", "brandless", "progress", "movePill", "plainMoves", "spellMoves", "headline", "fromStart", "lesson"] as const;
const STYLE_FIELDS = ["theme", "view", "reelLook", "textScale", "captionStyle", "accent", "titleFont", "environment"] as const;

const DEFAULT_SCENE: Obj = { moves: "", fen: "", title: "", text: "", speech: "", label: "", camera: "white", card: "none", countdown: 0, badge: "", stamp: "", takeaway: "", tempo: 1, mood: "happy", zoom: 1, focus: false, transition: "cut", squeeze: false };
const r2 = (x: number) => Math.round(x * 100) / 100;
const isEmpty = (v: unknown) => v === undefined || (Array.isArray(v) && !v.length) || (typeof v === "object" && v !== null && !Array.isArray(v) && !Object.keys(v).length);

/** The project as the AI reads it: numbered scenes, only the fields that are set, arrows as "e2-e4 good". */
export function editDocument(project: StudioProject, timeline: Timeline = compile(project)): Obj {
  const pick = (src: Obj, keys: readonly string[]) => Object.fromEntries(keys.filter((k) => src[k] !== undefined).map((k) => [k, src[k]]));
  return {
    name: project.name,
    seconds: Math.round(timeline.total * 10) / 10,
    video: pick(project.video as unknown as Obj, VIDEO_FIELDS),
    style: pick(project.style as unknown as Obj, STYLE_FIELDS),
    ...(project.post ? { post: project.post } : {}),
    scenes: project.scenes.map((s, i) => {
      const out: Obj = { n: i + 1, start: Math.round((timeline.scenes[i]?.start ?? 0) * 10) / 10 };
      for (const k of SCENE_FIELDS) {
        let v: unknown = (s as unknown as Obj)[k];
        if (k === "arrows") v = s.arrows.map((a) => `${a.from}-${a.to} ${a.tone}`);
        if (k === "marks") v = s.marks.map((m) => `${m.square} ${m.tone}`);
        if (isEmpty(v) || DEFAULT_SCENE[k] === v) continue;
        out[k] = v;
      }
      const c = timeline.scenes[i];
      if (c) {
        // How the scene plays now: its real length and the second each move takes off (since the scene start).
        out.playsFor = r2(c.dur);
        if (c.steps.length) out.movesTakeOffAt = c.steps.map((st) => r2(st.t0));
      }
      // The scene's piece of the voice (read-only): when it is said and each word's second since the scene start.
      if (s.voiceCut) {
        const v = s.voiceCut;
        out.voice = `${r2(v.at)}-${r2(v.at + v.to - v.from)}s${v.words?.length ? `: ${v.words.map(([w, at]) => `${w}@${r2(at)}`).join(" ")}` : ""}`;
      }
      if (c?.error) out.illegalMove = c.error;
      return out;
    }),
    ...(project.engage?.length ? { calls: project.engage.map((e, i) => ({ n: i + 1, kind: e.kind, at: e.at, dur: e.dur, ...(e.text ? { text: e.text } : {}), ...(e.options.length ? { options: e.options } : {}) })) } : {}),
  };
}

const keys = (o: object) => Object.keys(o).join(", ");

/** What each field may hold, from the studio's own tables (so the prompt never lags behind the code). */
function glossary(): string {
  return [
    "SCENE FIELDS (scenes play in order; moves continue from the position the scene before ended in):",
    "- moves: SAN, English letters (\"Nf3 Nc6\"); only legal moves. fen: jump to another position first (a variation), empty = continue.",
    "- title (big line, at most 6 words), text (subtitle; *word* = accent colour, \"|\" splits it into parts shown one after another), speech (voice-over, not shown), label (small line above the title, e.g. a chapter).",
    "- duration: seconds before the video speed is applied; reading needs 0.3 s per word + 0.5 s.",
    `- camera / cameras (angles cut through on the beat): ${keys(CAMERA_LABEL)}.`,
    `- card: ${keys(CARD_LABEL)}; options = poll answers (2-3, short), countdown = seconds.`,
    `- effects (start when the moves land): ${keys(EFFECT_LABEL)}; power = {effect: 0..1} strength.`,
    `- badge (move rating on the square): ${Object.keys(BADGE_LABEL).filter(Boolean).join(", ")}. stamp: one loud word at the impact (max 14 chars). takeaway: key sentence boxed and collected at the end.`,
    `- arrows ["e2-e4 good"], marks ["f7 bad"]; tones: ${TONES.join(", ")}.`,
    `- transition (how the scene comes in): ${TRANSITIONS.join(", ")}. Moves cut hard on every move; use 3-5 kinds per video, each with a cause on screen (zoom out of the title card, glitch into a blunder, flash on a mate, iris into a variation, slide for a new chapter, flood into the outro).`,
    `- tempo (move speed 0.3-3), mood of the coach: ${keys(MOOD_LABEL)}.`,
    "- TIMING: pause = seconds the board waits before the scene's first move; gap = seconds of rest between its moves; moveTimes = the exact second (since the scene start) each half-move takes off, one number per move, wins over pause and gap. squeeze: true lets a duration below the moves' natural length speed them up. playsFor and movesTakeOffAt show how the scene plays now (read-only).",
    "- VOICE (read-only \"voice\": \"0.15-2.9s: The@0.15 knight@0.42 ...\"): the scene's own piece of the voice-over and each word's second since the scene start. It moves with its scene, and a scene never gets shorter than its voice. To sync a move with the word that names it, set moveTimes to that word's second minus 0.1. voiceAt (number) moves the voice inside its scene (default 0.15), e.g. to let the board move first.",
    `- CALLS (engagement overlays, list "calls"): kinds ${ENGAGE_KINDS.join(", ")}; at = second of the video, dur = seconds, text = the line (empty = default), options = quiz answers or the app button for point (like, comment, save). site = a browser bar that types ${BRAND_DOMAIN}.`,
    `VIDEO FIELDS: speed (0.5-2.5, whole video), look (${LOOKS.join(", ")}), grain/vignette (0-1), captionPos (${CAPTION_POS.join(", ")}), keyColor (${KEY_COLORS.join(", ")}), music (none, lofi, tension, epic, beat, generated), musicVolume 0-1, format (9:16, 4:5, 1:1, 16:9), perspective (white, black), headline, sound, lucena, brandless.`,
    `STYLE FIELDS: view (2d, billboard, 3d, reel), reelLook (${REEL_LOOKS.join(", ")}), textScale (0.8-1.3), captionStyle (box, outline, punch, words), accent (#rrggbb).`,
  ].join("\n");
}

/** House rules for every video (Tim's) and the craft rules the review also checks. */
const RULES = [
  "HOUSE RULES (always):",
  "- No emojis anywhere in the video, no reaction emojis. No pinned headline (video.headline stays empty).",
  "- On-screen language is English unless the project is clearly meant otherwise or the wish says so.",
  "- Edits (style.view reel) are fast: 10-18 seconds, hook in the first second, no slow build-up.",
  "- Every line must be readable: 0.3 s per word + 0.5 s on screen; titles at most 6 words.",
  "- No hype words (unlock, seamless, game-changer, revolutionize). Concrete chess words only, no invented facts or numbers.",
  "- A riser builds tension once, before the climax. Few, exact effects beat many.",
  `- Every video sends viewers to ${BRAND_DOMAIN} (free game analysis without limits): a site call near the end and the address in the post text. Never name, show or imitate another chess site's brand, logo or screens; say "other apps" instead.`,
  "- With a voice-over the board shows what is said, when it is said: a move lands on the word that names it, a new position appears when the voice starts talking about it.",
].join("\n");

const FORMAT = [
  "ANSWER FORMAT: one JSON code block, nothing else:",
  "{",
  '  "summary": ["one short line per change, for the editor to read"],',
  '  "ops": [',
  '    {"op": "scene", "n": 2, "set": {"title": "New title", "duration": 2.4}},',
  '    {"op": "insert", "after": 3, "scene": {"title": "Your move?", "card": "question", "countdown": 3}},',
  '    {"op": "remove", "n": 5},',
  '    {"op": "move", "n": 4, "to": 2},',
  '    {"op": "video", "set": {"speed": 1.2}},',
  '    {"op": "style", "set": {"textScale": 1.1}},',
  '    {"op": "post", "text": "Text under the post, hashtags"},',
  '    {"op": "scene", "n": 3, "set": {"moveTimes": [0.6, 2.1], "pause": 0.4}},',
  '    {"op": "engage", "add": {"kind": "site", "at": 21.5, "text": "Analyse your games for free"}},',
  '    {"op": "engage", "remove": 2},',
  '    {"op": "engage", "n": 1, "set": {"at": 4.2}}',
  "  ]",
  "}",
  "Operations run in order; \"n\" is the scene number at that moment (after earlier inserts and removals). \"after\": 0 inserts at the start.",
  "Only list what changes. Never resend unchanged scenes. Keep the moves as they are unless the wish is about the moves.",
].join("\n");

const answerLang = () => (lang() === "en" ? "English" : "German");

/** The prompt for one wish. `issues` are the Video-Check findings, as context. */
export function buildEditPrompt(project: StudioProject, wish: string, issues: CheckIssue[] = []): string {
  const doc = editDocument(project);
  return [
    "You edit a chess video in the EndGameKing studio. Change the project exactly as the wish says and keep everything else.",
    "",
    `WISH: ${wish.trim()}`,
    "",
    RULES,
    "",
    glossary(),
    "",
    ...(issues.length ? ["OPEN FINDINGS OF THE VIDEO CHECK (fix them only when the wish asks for it or they block it):", ...issues.map((x) => `- ${x.scene !== undefined ? `scene ${x.scene + 1}: ` : ""}${x.text}`), ""] : []),
    "PROJECT:",
    "```json",
    JSON.stringify(doc),
    "```",
    "",
    FORMAT,
    `Write the summary lines in ${answerLang()}.`,
  ].join("\n");
}

/** The first JSON object in an AI answer (code block or bare), or null. */
export function extractJson(text: string): Obj | null {
  const block = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  const candidates = [block?.[1], text];
  for (const c of candidates) {
    if (!c) continue;
    const a = c.indexOf("{");
    const b = c.lastIndexOf("}");
    if (a < 0 || b <= a) continue;
    try {
      const v = JSON.parse(c.slice(a, b + 1)) as unknown;
      if (v && typeof v === "object" && !Array.isArray(v)) return v as Obj;
    } catch {
      // try the next candidate
    }
  }
  return null;
}

export interface EditResult {
  project: StudioProject;
  summary: string[];
  /** Operations that could not be applied (bad scene number, unknown op), and moves that are now illegal. */
  problems: string[];
  applied: number;
}

const toneOf = (w: string): Tone => (TONES.includes(w as Tone) ? (w as Tone) : "accent");

/** A scene patch from the AI in the stored shape (arrows and marks from strings, unknown keys dropped). */
function scenePatch(set: Obj): Obj {
  const out: Obj = {};
  for (const [k, v] of Object.entries(set)) {
    if (!(SCENE_FIELDS as readonly string[]).includes(k)) continue;
    if (k === "arrows" && Array.isArray(v))
      out.arrows = v.flatMap((a) => {
        if (typeof a !== "string") return a && typeof a === "object" ? [a] : [];
        const m = /^([a-h][1-8])\s*-\s*([a-h][1-8])\s*(\w+)?/.exec(a.trim());
        return m ? [{ from: m[1], to: m[2], tone: toneOf(m[3] ?? "") }] : [];
      });
    else if (k === "marks" && Array.isArray(v))
      out.marks = v.flatMap((a) => {
        if (typeof a !== "string") return a && typeof a === "object" ? [a] : [];
        const m = /^([a-h][1-8])\s*(\w+)?/.exec(a.trim());
        return m ? [{ square: m[1], tone: toneOf(m[2] ?? "") }] : [];
      });
    else out[k] = v;
  }
  return out;
}

/** Applies the AI's operations; whatever it wrote is cleaned by normalizeProject, the project id stays. */
export function applyEditAnswer(project: StudioProject, answer: string): EditResult | { error: string } {
  const json = extractJson(answer);
  if (!json) return { error: "no-json" };
  const ops = Array.isArray(json.ops) ? (json.ops as unknown[]) : null;
  if (!ops) return { error: "no-ops" };
  const raw = structuredClone(project) as unknown as Obj & { scenes: Obj[]; video: Obj; style: Obj };
  const problems: string[] = [];
  let applied = 0;
  const sceneAt = (n: unknown): number => (typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= raw.scenes.length ? n - 1 : -1);
  ops.forEach((o, k) => {
    const op = (o && typeof o === "object" ? o : {}) as Obj;
    const set = (op.set && typeof op.set === "object" ? op.set : {}) as Obj;
    const bad = () => problems.push(`#${k + 1} ${String(op.op ?? "?")}`);
    switch (op.op) {
      case "scene": {
        const i = sceneAt(op.n);
        if (i < 0) return bad();
        raw.scenes[i] = { ...raw.scenes[i], ...scenePatch(set) };
        // The voice can move inside its scene, never be rewritten.
        if (typeof set.voiceAt === "number" && Number.isFinite(set.voiceAt) && raw.scenes[i].voiceCut && typeof raw.scenes[i].voiceCut === "object") raw.scenes[i].voiceCut = { ...(raw.scenes[i].voiceCut as Obj), at: Math.min(30, Math.max(0, set.voiceAt)) };
        break;
      }
      case "insert": {
        const after = typeof op.after === "number" ? Math.round(op.after) : raw.scenes.length;
        if (after < 0 || after > raw.scenes.length || !op.scene || typeof op.scene !== "object") return bad();
        raw.scenes.splice(after, 0, { ...scenePatch(op.scene as Obj), id: "" });
        break;
      }
      case "remove": {
        const i = sceneAt(op.n);
        if (i < 0 || raw.scenes.length <= 1) return bad();
        raw.scenes.splice(i, 1);
        break;
      }
      case "move": {
        const i = sceneAt(op.n);
        const to = sceneAt(op.to);
        if (i < 0 || to < 0) return bad();
        const [s] = raw.scenes.splice(i, 1);
        raw.scenes.splice(to, 0, s);
        break;
      }
      case "video":
        for (const [key, v] of Object.entries(set)) if ((VIDEO_FIELDS as readonly string[]).includes(key)) raw.video[key] = v;
        break;
      case "style":
        for (const [key, v] of Object.entries(set)) if ((STYLE_FIELDS as readonly string[]).includes(key)) raw.style[key] = v;
        break;
      case "post":
        if (typeof op.text !== "string") return bad();
        raw.post = op.text;
        break;
      case "engage":
        if (!applyEngageOp(raw as unknown as { engage?: Engage[] }, op)) return bad();
        break;
      default:
        return bad();
    }
    applied++;
  });
  const next = normalizeProject({ ...raw, id: project.id, updatedAt: Date.now() });
  // Pictures and subtitles survive even when the AI left them out of its view of the project.
  const result: StudioProject = { ...next, captions: project.captions, overlays: next.overlays ?? project.overlays, players: project.players, game: project.game };
  const tl = compile(result);
  tl.scenes.forEach((c, i) => c.error && problems.push(`scene ${i + 1}: ${c.error}`));
  const summary = (Array.isArray(json.summary) ? json.summary : []).filter((x): x is string => typeof x === "string").map((x) => x.slice(0, 200)).slice(0, 20);
  return { project: result, summary, problems, applied };
}

/** One change to the engagement calls: add one, remove one, change one, or clear them all. False = not understood. */
function applyEngageOp(raw: { engage?: Engage[] }, op: Obj): boolean {
  const list = [...(raw.engage ?? [])];
  const num = (v: unknown, lo: number, hi: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : null);
  const fields = (src: Obj): Partial<Engage> => {
    const out: Partial<Engage> = {};
    const at = num(src.at, 0, 3600);
    const dur = num(src.dur, 0.8, 12);
    if (at !== null) out.at = Math.round(at * 100) / 100;
    if (dur !== null) out.dur = dur;
    if (typeof src.text === "string") out.text = src.text.slice(0, 120);
    if (Array.isArray(src.options)) out.options = src.options.filter((x): x is string => typeof x === "string").map((x) => x.slice(0, 40)).slice(0, 3);
    return out;
  };
  if (op.clear === true) {
    raw.engage = [];
    return true;
  }
  if (op.add && typeof op.add === "object") {
    const a = op.add as Obj;
    if (typeof a.kind !== "string" || !(ENGAGE_KINDS as string[]).includes(a.kind)) return false;
    const f = fields(a);
    list.push(newEngage(a.kind as EngageKind, f.at ?? 0, f));
    raw.engage = list.sort((x, y) => x.at - y.at);
    return true;
  }
  if (typeof op.remove === "number") {
    const i = Math.round(op.remove) - 1;
    if (i < 0 || i >= list.length) return false;
    list.splice(i, 1);
    raw.engage = list;
    return true;
  }
  if (typeof op.n === "number" && op.set && typeof op.set === "object") {
    const i = Math.round(op.n) - 1;
    if (i < 0 || i >= list.length) return false;
    list[i] = { ...list[i], ...fields(op.set as Obj) };
    raw.engage = list.sort((x, y) => x.at - y.at);
    return true;
  }
  return false;
}

// ---------- review ----------

export interface ReviewNote {
  level: "P0" | "P1" | "P2";
  scene: number | null;
  at: number | null;
  problem: string;
  change: string;
  /** Instruction for the AI editor that makes the change. */
  wish: string;
}

/** Seconds of the frames on the contact sheet: each scene just after it starts and at its middle (HyperFrames review sheets). */
export function sheetTimes(timeline: Timeline, max = 24): { t: number; scene: number }[] {
  const out: { t: number; scene: number }[] = [];
  timeline.scenes.forEach((c, i) => {
    out.push({ t: c.start + Math.min(0.25, c.dur * 0.2), scene: i });
    if (c.dur > 1.2) out.push({ t: c.start + c.dur * 0.6, scene: i });
  });
  if (out.length <= max) return out;
  // Long videos: an even spread, first and last frame kept.
  const step = (out.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, k) => out[Math.round(k * step)]);
}

export function buildReviewPrompt(project: StudioProject, times: { t: number; scene: number }[], issues: CheckIssue[]): string {
  return [
    "Review this chess video like a harsh motion director, not a proud author. The viewer sees it once, at full speed, on a phone.",
    "The image is a contact sheet: frames left to right, top to bottom, each labelled with its second and scene.",
    `Frames: ${times.map((x) => `${x.t.toFixed(1)}s (scene ${x.scene + 1})`).join(", ")}.`,
    "",
    "Look for: lines too small or too short to read at phone size, text under app buttons or cut at the edge, a frame where the eye has nowhere to go, the board hidden by text, a hook that does not make a stranger stop, a payoff that does not land, the same entrance or effect beat after beat, emojis or a pinned headline (both are banned), German text where English is the default.",
    "",
    RULES,
    "",
    ...(issues.length ? ["MEASURED FINDINGS ALREADY KNOWN (do not repeat them):", ...issues.map((x) => `- ${x.text}`), ""] : []),
    "PROJECT:",
    "```json",
    JSON.stringify(editDocument(project)),
    "```",
    "",
    "ANSWER FORMAT: one JSON code block:",
    '{"notes": [{"level": "P0", "scene": 2, "at": 3.4, "problem": "what is wrong", "change": "the exact change", "wish": "instruction for the editor that makes the change"}]}',
    "P0 breaks the read or a house rule, P1 weakens the video, P2 is polish. At most 8 notes, most important first. Never score the video.",
    `Write problem and change in ${answerLang()}, the wish in English.`,
  ].join("\n");
}

export function parseReview(answer: string): ReviewNote[] | null {
  const json = extractJson(answer);
  if (!json || !Array.isArray(json.notes)) return null;
  return (json.notes as unknown[])
    .map((x) => (x && typeof x === "object" ? (x as Obj) : {}))
    .filter((x) => typeof x.problem === "string" && x.problem.trim())
    .slice(0, 12)
    .map((x) => ({
      level: x.level === "P0" || x.level === "P1" ? x.level : "P2",
      scene: typeof x.scene === "number" && Number.isFinite(x.scene) ? Math.round(x.scene) - 1 : null,
      at: typeof x.at === "number" && Number.isFinite(x.at) ? x.at : null,
      problem: String(x.problem).slice(0, 300),
      change: typeof x.change === "string" ? x.change.slice(0, 300) : "",
      wish: typeof x.wish === "string" && x.wish.trim() ? x.wish.slice(0, 400) : String(x.change ?? x.problem).slice(0, 400),
    }));
}

/** Scene numbers (0-based) a set of changes touched, to show the person where to look. */
export function changedScenes(before: StudioProject, after: StudioProject): number[] {
  const out: number[] = [];
  after.scenes.forEach((s: Scene, i) => {
    const old = before.scenes.find((b) => b.id === s.id);
    if (!old || JSON.stringify(old) !== JSON.stringify(s)) out.push(i);
  });
  return out;
}
