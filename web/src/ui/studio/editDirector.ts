// The edit director: cuts a fast chess edit from a few decisions. Given a game and its moments (where the clip starts,
// the bait, the mistake, the punch, the end) it writes every scene in the studio's script format: beat durations, the
// effects and their strengths, stamps, the hook, the squeeze of quiet moves and the outro. The video ideas of the
// studio use it, and so does the AI import: the AI only picks the game, the moments and the few words on screen,
// and everything that can be decided by rule is decided here, the same way every time.
//
// Tim's rules for his videos (2026-11-29) are built in: English texts by default, no emojis, no pinned headline, no
// reaction faces, short (about 10 to 16 s) and the move-cut camera of the edit look (every move cuts in close and back out).
import type { Format, ReelLook, Side } from "./model";

export type IdeaKind = "trap" | "classic" | "brilliant" | "punish" | "mate";
/** How an idea is cut: the fast edit, or a puzzle that stops before the punch. */
export type IdeaFormat = "edit" | "puzzle";

export interface IdeaMoments {
  hook: number;
  bait?: number;
  error?: number;
  key?: number;
  end: number;
  mate: boolean;
}

/** What the director needs to know: the game, whose side the clip is on, and its moments. */
export interface EditBeats extends IdeaMoments {
  /** Stable id: picks the look, the hook style and the default lines, so the same idea always cuts the same way. */
  id: string;
  kind: IdeaKind;
  /** Project name (English). */
  name: string;
  /** SAN moves of the game from the start position. */
  sans: string[];
  side: Side;
}

/** Upper limit for an edit built from an idea (seconds); the move cuts make it feel fast at this length. */
export const IDEA_MAX_SECONDS = 16;
/** At most this many moves are shown before the punch: a long build-up loses the viewer. */
const MAX_SHOWN = 10;

/** Plies around a punch: a short way in, and the follow-up up to a mate when one comes soon. */
export function momentsAround(sans: string[], key: number, error: number | undefined): IdeaMoments {
  // A mate within three moves of the punch is the natural end of the clip.
  let end = Math.min(sans.length, key + 2);
  let mate = false;
  for (let p = key; p <= Math.min(sans.length, key + 6); p++) {
    if (sans[p - 1]?.endsWith("#")) {
      end = p;
      mate = true;
      break;
    }
  }
  const first = error ?? key;
  const hook = Math.max(1, first - 2, end - MAX_SHOWN + 1);
  return { hook, error: error && error >= hook && error < key ? error : undefined, key: mate && key === end ? undefined : key, end, mate };
}

export function pgnOf(sans: string[]): string {
  return sans.map((s, i) => (i % 2 === 0 ? `${i / 2 + 1}. ${s}` : s)).join(" ");
}


/** How the first second grabs: the result first and then "rewind", or straight into the position with a caption line. */
export type IdeaHook = "flash" | "line";
export const IDEA_HOOKS: IdeaHook[] = ["flash", "line"];
/**
 * The edit looks a plan clip is made in. All of them carry colour: the grey classic look measured at a saturation of about 10
 * against 15 to 60 in the viral reference clips, and read as "dead" (Tim, 2026-11-30).
 */
export const IDEA_LOOKS: ReelLook[] = ["neon", "aura", "comic", "cinema"];

export interface ScriptOptions {
  format?: IdeaFormat;
  /** Picture format of the clip; 9:16 for TikTok, Reels and Shorts. */
  aspect?: Format;
  /** Edit look; by default one of IDEA_LOOKS picked from the idea, so a week of clips does not look the same. */
  look?: ReelLook;
  hook?: IdeaHook;
  /** End on an outro card. Off by default: the clip ends on its climax and loops straight back into the hook. */
  outro?: boolean;
  /** Text under the brand on the outro card (default: a follow line that fits the idea). */
  outroText?: string;
  /** Start in the starting position: the game up to the hook is played fast in front of it (see leadIn.ts). */
  fromStart?: boolean;
  /** Own words instead of the default lines (an AI writes them in the video's language): the hook line, and words per half-move. */
  hookLine?: string;
  beatWords?: Record<number, string>;
}

type Obj = Record<string, unknown>;

/** A stable number per idea, for picking lines and looks that differ between neighbouring ideas. */
export function ideaSeed(idea: Pick<EditBeats, "id">): number {
  return [...idea.id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);
}
export const lookFor = (idea: Pick<EditBeats, "id">): ReelLook => IDEA_LOOKS[ideaSeed(idea) % IDEA_LOOKS.length];
export const hookFor = (idea: Pick<EditBeats, "id">): IdeaHook => IDEA_HOOKS[(ideaSeed(idea) >> 3) % IDEA_HOOKS.length];

const OUTRO: Record<IdeaKind, string> = {
  trap: "Follow for more traps",
  classic: "Follow for more legends",
  brilliant: "Follow for more",
  punish: "Follow for more",
  mate: "Follow for more",
};

/**
 * The words on screen. Most people watch muted, so the story has to be readable: a short hook line in the first second and one or
 * two words on every beat, in word boxes (*gold* and ~coral~ key words), never a sentence. English, no emojis.
 */
const HOOK_LINE: Record<IdeaKind, string[]> = {
  trap: ["Most players *fall for this*", "One natural move. *Game over.*", "Never grab *this piece*"],
  classic: ["The most famous *finish* ever", "Nobody saw *this* coming"],
  brilliant: ["Found this in a *real game*", "Would you *see this?*"],
  punish: ["One mistake. *Watch.*", "He thought it was *free*"],
  mate: ["Can you see *the mate?*", "Watch the king *disappear*"],
};
const pickLine = (list: string[], idea: EditBeats) => list[ideaSeed(idea) % list.length];
const moves = (plies: number) => Math.max(1, Math.ceil(plies / 2));

/** The edit scenes from the hook to the end, before any squeezing. *//** The edit scenes from the hook to the end, before any squeezing. */
function editScenes(idea: EditBeats, from = idea.hook): Obj[] {
  const out: Obj[] = [];
  for (let p = from; p <= idea.end; p++) {
    const san = idea.sans[p - 1] ?? "";
    const s: Obj = { zugNr: p, dauer: 1.3 };
    if (p === idea.end && idea.mate) Object.assign(s, { dauer: 4, stempel: "#", effekte: { matt: 1, zeitlupe: 1, hitstop: 1, wackeln: 1 } });
    // i18n: format words of the script, not texts
    else if (p === idea.key) Object.assign(s, { dauer: 2.6, bewertung: "brillant", stempel: "!!", effekte: { wackeln: 0.6 } });
    // i18n: format words of the script, not texts
    else if (p === idea.error) Object.assign(s, { bewertung: "patzer", stempel: "??", effekte: { hitstop: 1, invert: 1, glitch: 0.6, wackeln: 0.4 } });
    else if (p === idea.bait) Object.assign(s, { stempel: "!?", effekte: { hitstop: 1, wackeln: 0.3 } });
    else if (p === from) Object.assign(s, { effekte: { punch: 0.5 } });
    else if (san.includes("+")) Object.assign(s, { effekte: { wackeln: 0.3 } });
    out.push(s);
  }
  return out;
}

const quiet = (s: Obj) => !s.stempel && !s.bewertung && !s.karte;
const plain = (s: Obj) => quiet(s) && !s.effekte && typeof s.zugNr === "number";
const checkOnly = (s: Obj) => quiet(s) && typeof s.zugNr === "number" && JSON.stringify(s.effekte ?? {}) === JSON.stringify({ wackeln: 0.3 });
const total = (scenes: Obj[]) => scenes.reduce((n, s) => n + Number(s.dauer), 0);

/**
 * Two quiet moves in a row become one scene of 2 s until the clip fits: first plain moves,
 * then a check with its reply. The hook (scene 0) and every impact keep their own scene.
 */
function squeeze(scenes: Obj[], max: number): Obj[] {
  const out = scenes.slice();
  for (const ok of [plain, (s: Obj) => plain(s) || checkOnly(s)]) {
    for (let i = 1; i < out.length - 1 && total(out) > max; i++) {
      const a = out[i];
      const b = out[i + 1];
      if (ok(a) && ok(b)) out.splice(i, 2, { zugNr: `${a.zugNr}-${b.zugNr}`, dauer: 2 });
    }
  }
  return out;
}

/** The finished script (AI-script format, German field names) for an idea. */
export function ideaScript(idea: EditBeats, o: ScriptOptions = {}): Obj {
  const format = o.format ?? "edit";
  const punch = idea.key ?? idea.end;
  const hook = format === "puzzle" ? "line" : (o.hook ?? hookFor(idea));
  let scenes: Obj[];
  if (format === "puzzle") {
    // The position before the punch, a question with a countdown, then the punch and its follow-up.
    const toMove = punch % 2 === 1 ? "White" : "Black";
    scenes = [
      { zugNr: Math.max(1, punch - 1), dauer: 1.3, effekte: { punch: 0.5 }, untertitel: "Only *one move* wins" },
      // The question as big word boxes over the countdown (the card's own small title is left empty): readable on mute, and short.
      { karte: "frage", untertitel: `${toMove} to move. *Find it.*`, countdown: 3, dauer: 3.3 },
      ...editScenes({ ...idea, error: undefined, bait: undefined }, punch),
    ];
  } else scenes = editScenes(idea);
  // The words of the beats: the error, the bait, the punch and the end.
  for (const sc of scenes) {
    const p = typeof sc.zugNr === "number" ? sc.zugNr : 0;
    if (!p || sc.untertitel) continue;
    if (p === idea.end) sc.untertitel = idea.mate ? "*Checkmate.*" : "*Game over.*";
    else if (p === idea.key) sc.untertitel = "*Brilliant.*";
    else if (p === idea.error) sc.untertitel = "~Big mistake.~";
    else if (p === idea.bait) sc.untertitel = "Free piece?";
    else if (String(idea.sans[p - 1]).includes("+")) sc.untertitel = "*Check!*";
  }
  // Own words replace the default line of that beat; an empty one leaves the beat without words.
  for (const sc of scenes) {
    const p = typeof sc.zugNr === "number" ? sc.zugNr : 0;
    if (p && o.beatWords && p in o.beatWords) sc.untertitel = o.beatWords[p];
  }
  if (format !== "puzzle") scenes[0].untertitel = o.hookLine?.trim() || pickLine(HOOK_LINE[idea.kind], idea);
  scenes = squeeze(scenes, IDEA_MAX_SECONDS - (hook === "flash" ? 2.6 : 1.3));
  if (hook === "flash") {
    // Payoff first: the punch lands in the very first second, then the clip jumps back and shows how it came to that.
    // With an own hook line (maybe in another language) the rewind carries no English words: the hook line simply holds.
    scenes[0] = { ...scenes[0], untertitel: o.hookLine?.trim() ? "" : `Rewind *${moves(punch - idea.hook + 1)} moves*` };
    // i18n: format words of the script, not texts
    scenes.unshift({ zugNr: punch, dauer: 1.3, stempel: idea.mate && punch === idea.end ? "#" : "!!", effekte: { hitstop: 1, wackeln: 0.6 }, untertitel: o.hookLine?.trim() || "How did *this* happen?" });
  }
  if (format === "puzzle") scenes[scenes.length - 1].untertitel = "Did you *find it?*";
  // i18n: format words of the script, not texts
  if (o.outro) scenes.push({ karte: "abspann", titel: o.outroText ?? (format === "puzzle" ? "Did you find it?" : OUTRO[idea.kind]), dauer: o.outroText ? 2 : 1.3 });
  const look = o.look ?? lookFor(idea);
  return {
    videoart: "edit",
    titel: idea.name,
    plattform: "tiktok",
    ...(o.aspect && o.aspect !== "9:16" ? { format: o.aspect } : {}),
    // i18n: format words of the script, not texts
    perspektive: idea.side === "black" ? "schwarz" : "weiss",
    schnittstil: look,
    // i18n: format words of the script, not texts
    design: { untertitelStil: "wortkaesten" },
    laenge: Math.round(total(scenes) * 10) / 10,
    pgn: pgnOf(idea.sans.slice(0, idea.end)),
    szenen: scenes,
  };
}


// ---------- an AI's decisions -> the edit ----------

const num = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v.replace(",", ".")) : NaN;
  return Number.isFinite(n) ? Math.round(n) : null;
};
const pickField = (o: Obj, ...names: string[]): unknown => {
  const keys = Object.keys(o);
  for (const n of names) {
    const k = keys.find((x) => x.toLowerCase() === n.toLowerCase());
    if (k !== undefined) return o[k];
  }
  return undefined;
};
/** Words on screen: no emojis (Tim's rule for every video), no line breaks, short. */
export function screenWords(v: unknown, max = 48): string {
  if (typeof v !== "string") return "";
  return v
    .replace(/\p{Extended_Pictographic}|‍|️/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

const KINDS: Record<string, IdeaKind> = {
  falle: "trap", trap: "trap", klassiker: "classic", classic: "classic", partie: "classic", brillant: "brilliant", brilliant: "brilliant",
  opfer: "brilliant", sacrifice: "brilliant", bestrafung: "punish", punish: "punish", patzer: "punish", blunder: "punish", matt: "mate", mate: "mate",
};

/** What came out of an AI's moments: the script to import and what was repaired on the way (for the import's notes). */
export interface DirectedEdit {
  script: Obj;
  repaired: ("start" | "end" | "punch" | "order")[];
  /** The half-moves the clip really shows (first and last). */
  range: [number, number];
  /** Half-moves the AI asked for that do not fit a fast edit (0 when none were cut away). */
  cutAway: number;
}

/**
 * Turns an AI's compact edit ("pgn" plus "momente": start, koeder, fehler, pointe, ende as half-moves, a "hook" line and
 * a few "texte" per half-move) into the full edit script. Moments outside the game or in the wrong order are repaired
 * from the game itself (the mate ends it, the punch falls back to the mistake's answer), so a sloppy answer still cuts
 * a clean edit. Returns null when the game has no moves.
 */
export function directEdit(root: Obj, sans: string[], o: { outro?: boolean } = {}): DirectedEdit | null {
  if (!sans.length) return null;
  // i18n: field names and words of the script format, not texts
  const m = (pickField(root, "momente", "moments") ?? {}) as Obj;
  const n = sans.length;
  const inGame = (v: unknown) => {
    const x = num(v);
    return x !== null && x >= 1 && x <= n ? x : undefined;
  };
  const repaired: DirectedEdit["repaired"] = [];
  // i18n: field names and words of the script format, not texts
  let error = inGame(pickField(m, "fehler", "error", "mistake", "patzer"));
  // i18n: field names and words of the script format, not texts
  let bait = inGame(pickField(m, "koeder", "bait", "lure"));
  // i18n: field names and words of the script format, not texts
  let key = inGame(pickField(m, "pointe", "key", "punch", "schluesselzug"));
  // i18n: field names and words of the script format, not texts
  let end = inGame(pickField(m, "ende", "end", "finish"));
  // i18n: field names and words of the script format, not texts
  let start = inGame(pickField(m, "start", "hook", "einstieg", "begin"));
  const firstMate = sans.findIndex((s) => s.endsWith("#")) + 1 || undefined;
  if (key === undefined) {
    key = error !== undefined && error < n ? error + 1 : (end ?? firstMate ?? n);
    repaired.push("punch");
  }
  const around = momentsAround(sans, key, error);
  if (end === undefined || end < key) {
    if (end !== undefined) repaired.push("end");
    end = around.end;
  }
  // A mate soon after the stated end is the natural finish: the clip should not stop one move before it.
  for (let p = end + 1; p <= Math.min(n, end + 2); p++) if (sans[p - 1].endsWith("#") && !sans[end - 1].endsWith("#")) end = p;
  let cutAway = 0;
  if (start === undefined || start > key || end - start + 1 > MAX_SHOWN) {
    if (start !== undefined) repaired.push("start");
    // The clip is limited to MAX_SHOWN half-moves: say how many of the asked ones fall away instead of dropping them silently.
    if (start !== undefined && start <= key && end - start + 1 > MAX_SHOWN) cutAway = end - start + 1 - MAX_SHOWN;
    start = Math.max(1, Math.min(key, error ?? key) - 2, end - MAX_SHOWN + 1);
  }
  if (error !== undefined && (error < start || error >= key)) {
    error = undefined;
    repaired.push("order");
  }
  if (bait !== undefined && (bait < start || bait >= (error ?? key))) {
    bait = undefined;
    repaired.push("order");
  }
  const mate = sans[end - 1].endsWith("#");
  // i18n: field names and words of the script format, not texts
  const kindWord = String(pickField(root, "art", "kind", "typ") ?? "").toLowerCase().trim();
  const kind = KINDS[kindWord] ?? (mate ? "mate" : error !== undefined ? "punish" : "brilliant");
  // i18n: field names and words of the script format, not texts
  const words = (pickField(root, "texte", "words", "woerter", "beats") ?? {}) as Obj;
  const beatWords: Record<number, string> = {};
  if (words && typeof words === "object" && !Array.isArray(words))
    for (const [k, v] of Object.entries(words)) {
      const p = num(k);
      if (p !== null && p >= start && p <= end) beatWords[p] = screenWords(v, 32);
    }
  // i18n: field names and words of the script format, not texts
  const outroText = screenWords(pickField(root, "abspann", "outro", "schluss"), 40);
  // i18n: field names and words of the script format, not texts
  const resultFirst = pickField(root, "ergebniszuerst", "resultfirst", "rueckblende") === true;
  // i18n: field names and words of the script format, not texts
  const name = screenWords(pickField(root, "titel", "title", "name"), 80) || "AI edit";
  const beats: EditBeats = {
    id: `ai:${sans.slice(0, end).join(" ")}:${start}:${key}:${end}`,
    kind,
    name,
    sans,
    // i18n: field names and words of the script format, not texts
    side: /^(schwarz|black|b|s)$/i.test(String(pickField(root, "perspektive", "perspective") ?? "").trim()) ? "black" : "white",
    hook: start,
    bait,
    error,
    key: mate && key === end ? undefined : key,
    end,
    mate,
  };
  // i18n: field names and words of the script format, not texts
  const look = String(pickField(root, "schnittstil", "cutstyle") ?? "").trim();
  const script = ideaScript(beats, {
    hook: resultFirst ? "flash" : "line",
    hookLine: screenWords(pickField(root, "hook", "hookzeile", "hookline"), 40) || undefined,
    beatWords,
    outro: !!outroText || o.outro,
    ...(outroText ? { outroText } : {}),
  });
  // The AI's own top-level choices win over the director's defaults where it made them.
  // i18n: field names and words of the script format, not texts
  for (const k of ["plattform", "platform", "format", "posttext", "postText", "design", "musik", "music", "kopfzeile", "headline", "kopfzeileSekunden", "headlineSeconds", "subtitles", "einblendungen", "inserts"]) {
    const v = pickField(root, k);
    if (v !== undefined) script[k] = v;
  }
  if (look) script.schnittstil = look;
  script.titel = name;
  return { script, repaired: [...new Set(repaired)], range: [start, end], cutAway };
}
