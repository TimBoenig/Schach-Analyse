// "Video-Check": the craft rules a viewer feels but nobody remembers while
// editing, measured on the project before it is exported. The measurable
// ones come from the HyperFrames check and review notes (a line on screen too
// briefly to read, a stretch where nothing changes, an empty first frame, a
// silent film, the same seam everywhere, a riser used twice); Tim's own rules
// for his videos (no emojis, no pinned headline, English, short edits) sit
// on top. Each finding says what to change and, where the change is safe to
// do by rule, offers it as one click. Pure: tested without a browser.
import { t } from "../../i18n";
import { tightenEdit, EDIT_TARGET_SECONDS } from "./editTools";
import type { Scene, StudioProject } from "./model";
import { compile, textParts, type Timeline } from "./timeline";
import { autoTransitions, transitionOf } from "./transitions";

/** "fix" = broken or against Tim's rules, "warn" = weakens the video, "tip" = polish. */
export type CheckLevel = "fix" | "warn" | "tip";
export type FixId = "portrait" | "strip-emoji" | "clear-headline" | "tighten" | "lengthen-read" | "shorten-dead" | "add-music" | "auto-transitions" | "one-riser" | "countdown-room" | "text-size";

export interface CheckIssue {
  /** Stable key of the rule (plus scene), for lists and tests. */
  id: string;
  level: CheckLevel;
  /** Index of the scene it is about. */
  scene?: number;
  text: string;
  /** A change the studio can make by rule. */
  fix?: FixId;
  /** A wish for the AI editor when the change needs judgement (wording, translating). */
  ai?: string;
}

/** Reading speed of on-screen text: 0.3 s a word plus 0.5 s to find the line (HyperFrames story notes, measured on shipped films). */
export const readSeconds = (words: number): number => 0.3 * words + 0.5;
/** More than this many seconds without anything new on screen reads as a frozen video in a short. */
export const DEAD_SECONDS = 3;
/** Titles: at most this many words a line. */
export const TITLE_WORDS = 6;
/** A film longer than this without any sound plays as broken (a short in the feed: any length). */
export const SILENT_SECONDS = 15;
/** Seconds a short has to show something happening before the thumb swipes on (the apps measure the first 1-3 s). */
export const HOOK_SECONDS = 1.5;

const PICTO = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}️‍]/gu;
const hasEmoji = (s: string | undefined) => !!s && /\p{Extended_Pictographic}/u.test(s);
const stripEmoji = (s: string) => s.replace(PICTO, "").replace(/\s{2,}/g, " ").trim();
const words = (s: string) => s.replace(/[*~|]/g, " ").split(/\s+/).filter(Boolean).length;
// i18n: word lists for language detection, not texts
const GERMAN = new Set(["der", "die", "das", "und", "ist", "nicht", "mit", "ein", "eine", "zug", "züge", "schach", "weiß", "schwarz", "springer", "läufer", "turm", "dame", "könig", "bauer", "auf", "du", "dich", "wie", "was", "jetzt", "matt", "falle", "hier", "kein", "oder"]);
// i18n: hype words the HyperFrames copy notes ban, English only
const HYPE = /\b(unlock|seamless(ly)?|supercharge|game[- ]changer|revolutioni[sz]e|effortless(ly)?)\b/i;

/** Every text a viewer reads in the video. */
function screenTexts(p: StudioProject): string[] {
  const out: string[] = [p.video.headline];
  for (const s of p.scenes) out.push(s.title, s.text, s.label, s.stamp, s.takeaway, s.react, ...s.options);
  for (const o of p.overlays ?? []) out.push(o.text ?? "", o.sub ?? "", o.caption);
  for (const c of p.captions ?? []) out.push(c.text);
  return out.filter((x) => x && x.trim());
}

const isShort = (p: StudioProject) => p.video.platform !== "youtube" && !p.video.lesson;
const isEdit = (p: StudioProject) => p.style.view === "reel";
const hasSound = (p: StudioProject) => (p.video.music !== "none" && p.video.musicVolume > 0.02) || p.video.voice || p.video.sound;

export function checkVideo(project: StudioProject, timeline: Timeline = compile(project)): CheckIssue[] {
  const out: CheckIssue[] = [];
  const short = isShort(project);
  const edit = isEdit(project);
  const n = (i: number) => i + 1;

  // ---- broken
  timeline.scenes.forEach((c, i) => {
    if (c.error) out.push({ id: `illegal-${i}`, level: "fix", scene: i, text: t("Szene {n}: \"{move}\" ist in dieser Stellung kein legaler Zug.", { n: n(i), move: c.error }) });
    if (c.scene.card === "poll" && c.scene.options.filter((o) => o.trim()).length < 2) out.push({ id: `poll-${i}`, level: "warn", scene: i, text: t("Szene {n}: Eine Umfrage braucht mindestens zwei Antworten.", { n: n(i) }) });
    if (c.scene.countdown > 0 && c.scene.countdown >= c.dur - 0.3) out.push({ id: `countdown-${i}`, level: "warn", scene: i, text: t("Szene {n}: Der Countdown ist länger als die Szene und wird abgeschnitten.", { n: n(i) }), fix: "countdown-room" });
  });

  // ---- Tim's rules
  if (screenTexts(project).some(hasEmoji)) out.push({ id: "emoji", level: "fix", text: t("Im Video stehen Emojis. Deine Regel: keine Emojis in Videos."), fix: "strip-emoji" });
  if (project.video.headline.trim()) out.push({ id: "headline", level: "warn", text: t("Oben steht eine feste Kopfzeile über das ganze Video. Deine Regel: keine Kopfzeile."), fix: "clear-headline" });
  const all = screenTexts(project).join(" ").toLowerCase().split(/[^a-zäöüß]+/).filter(Boolean);
  const german = all.filter((w) => GERMAN.has(w)).length;
  if (all.length >= 6 && german / all.length > 0.12)
    out.push({ id: "language", level: "tip", text: t("Die Texte sind deutsch. Standard für deine Videos ist Englisch."), ai: "Translate every on-screen text, the voice-over and the post text to natural, short English. Keep meaning, emphasis markers (*word*) and length." });
  if (edit && timeline.total > EDIT_TARGET_SECONDS[1] + 0.5)
    out.push({ id: "edit-long", level: "warn", text: t("Der Edit dauert {s} s. Für virale Edits sind {lo} bis {hi} s das Ziel.", { s: Math.round(timeline.total), lo: EDIT_TARGET_SECONDS[0], hi: EDIT_TARGET_SECONDS[1] }), fix: "tighten" });
  else if (short && !edit && timeline.total > 60)
    out.push({ id: "short-long", level: "warn", text: t("Das Video dauert {s} s. Kurze Videos verlieren nach einer Minute die meisten Zuschauer.", { s: Math.round(timeline.total) }), ai: "Shorten the video to about 45 seconds: keep the hook, the key idea and the payoff, drop repeats and slow scenes." });

  // ---- timing as a first-time viewer
  timeline.scenes.forEach((c, i) => {
    const s = c.scene;
    const txt = s.text.trim();
    if (txt && !edit) {
      const parts = textParts(txt, short);
      const need = parts.reduce((sum, p) => sum + readSeconds(words(p)), 0);
      if (c.dur + 0.05 < need) out.push({ id: `unread-${i}`, level: "warn", scene: i, text: t("Szene {n}: Der Untertitel ist zu kurz im Bild ({have} s, zum Lesen braucht er {need} s).", { n: n(i), have: c.dur.toFixed(1), need: need.toFixed(1) }), fix: "lengthen-read" });
    }
    if (s.title && words(s.title) > TITLE_WORDS && s.card === "none" && !project.video.lesson) out.push({ id: `title-${i}`, level: "tip", scene: i, text: t("Szene {n}: Der Titel hat {w} Wörter. Mehr als {max} pro Zeile liest niemand im Vorbeiwischen.", { n: n(i), w: words(s.title), max: TITLE_WORDS }), ai: `Shorten the title of scene ${n(i)} to at most ${TITLE_WORDS} words, keep its point.` });
    const nothing = !c.steps.length && !s.effects.length && s.card === "none" && textParts(txt || " ", short).length <= 1 && !s.arrows.length && !s.marks.length;
    if (short && !project.video.lesson && nothing && c.dur > DEAD_SECONDS) out.push({ id: `dead-${i}`, level: "warn", scene: i, text: t("Szene {n}: {s} s lang passiert nichts Neues. Im kurzen Video wirkt das wie ein Standbild.", { n: n(i), s: c.dur.toFixed(1) }), fix: "shorten-dead" });
  });
  const first = timeline.scenes[0];

  // ---- how the apps play a short: full screen 9:16, swiped on within seconds
  if (short && project.video.format !== "9:16")
    out.push({ id: "portrait", level: "tip", text: t("Das Bild ist {f}. TikTok, Reels und Shorts spielen 9:16 im ganzen Bildschirm, alles andere bekommt Ränder und wirkt kleiner.", { f: project.video.format }), fix: "portrait" });
  const firstMove = timeline.scenes.find((c) => c.steps.length);
  const opensWith = first && (first.scene.title.trim() || first.scene.text.trim() || first.scene.card !== "none" || project.video.headline.trim());
  const moveAt = firstMove ? firstMove.start + firstMove.steps[0].t0 : Infinity;
  if (short && first && !opensWith && moveAt > HOOK_SECONDS)
    out.push({ id: "hook-late", level: "warn", scene: 0, text: t("In den ersten {s} Sekunden passiert nichts. Die Apps zählen, wer in dieser Zeit weiterwischt: Fang mit dem Zug oder einem Hook-Satz an.", { s: HOOK_SECONDS }), ai: "Make something happen within the first 1.5 seconds: open on the key move or give the first scene a hook line of at most 5 words." });
  if (moveAt <= HOOK_SECONDS && first && !edit && short && !first.scene.title.trim() && !first.scene.text.trim() && first.scene.card === "none" && !project.video.headline.trim() && !(first.steps[0] && first.steps[0].t0 < 0.4))
    out.push({ id: "first-frame", level: "tip", scene: 0, text: t("Das erste Bild ist das Vorschaubild im Feed und zeigt nur ein ruhiges Brett. Ein Hook-Satz oder ein Zug in der ersten halben Sekunde hält den Daumen an."), ai: "Give the first scene a hook line of at most 5 words that makes viewers curious without giving away the point." });

  // ---- sound
  if (timeline.total > (short ? 0 : SILENT_SECONDS) && !hasSound(project)) out.push({ id: "silent", level: "warn", text: short ? t("Das Video hat keinen Ton. Im Feed läuft alles mit Ton, ein stummes Short wird weggewischt.") : t("Das Video hat keinen Ton. Ein stummes Video über {s} Sekunden wirkt im Feed kaputt.", { s: SILENT_SECONDS }), fix: "add-music" });

  // ---- tells of a generated film
  const seams = project.scenes.slice(1).map(transitionOf);
  const moving = seams.filter((k) => k !== "cut");
  if (moving.length >= 3 && new Set(moving).size === 1 && moving.length === seams.length) out.push({ id: "same-seam", level: "tip", text: t("Jede Szene kommt mit demselben Übergang. Das wirkt wie eine Vorlage: Übergänge sollten einen Anlass im Bild haben."), fix: "auto-transitions" });
  const risers = project.scenes.filter((s) => s.effects.includes("riser")).length;
  if (risers > 1) out.push({ id: "risers", level: "tip", text: t("Der Riser steht in {n} Szenen. Ein Spannungsaufbau wirkt nur einmal, vor dem Höhepunkt.", { n: risers }), fix: "one-riser" });
  project.scenes.forEach((s, i) => {
    if (s.effects.length > 4) out.push({ id: `fx-${i}`, level: "tip", scene: i, text: t("Szene {n} hat {k} Effekte gleichzeitig. Wenige, genaue Effekte wirken stärker.", { n: n(i), k: s.effects.length }), ai: `Scene ${n(i)} has too many effects: keep the two that fit its moment best.` });
  });
  if (screenTexts(project).some((x) => HYPE.test(x))) out.push({ id: "hype", level: "tip", text: t("Werbe-Floskeln wie \"unlock\" oder \"game-changer\" klingen nach KI. Sag konkret, was passiert."), ai: "Replace hype words (unlock, seamless, game-changer, revolutionize, supercharge, effortless) with concrete words about the position." });
  if (short && project.video.format !== "16:9" && project.style.textScale < 0.9) out.push({ id: "text-size", level: "tip", text: t("Die Schrift ist kleiner als normal. Auf dem Handy wird sie dann schwer lesbar."), fix: "text-size" });

  const rank: Record<CheckLevel, number> = { fix: 0, warn: 1, tip: 2 };
  return out.sort((a, b) => rank[a.level] - rank[b.level] || (a.scene ?? -1) - (b.scene ?? -1));
}

/** The project after one rule-based fix; unknown or impossible fixes leave it as it is. */
export function applyFix(project: StudioProject, issue: CheckIssue, timeline: Timeline = compile(project)): StudioProject {
  const scenes = (fn: (s: Scene, i: number) => Scene): StudioProject => ({ ...project, scenes: project.scenes.map(fn) });
  const c = issue.scene !== undefined ? timeline.scenes[issue.scene] : undefined;
  const speed = Math.max(0.3, project.video.speed || 1);
  switch (issue.fix) {
    case "strip-emoji":
      return {
        ...project,
        video: { ...project.video, headline: stripEmoji(project.video.headline) },
        scenes: project.scenes.map((s) => ({ ...s, title: stripEmoji(s.title), text: stripEmoji(s.text), label: stripEmoji(s.label), stamp: stripEmoji(s.stamp), takeaway: stripEmoji(s.takeaway), react: "", options: s.options.map(stripEmoji) })),
        ...(project.overlays ? { overlays: project.overlays.map((o) => ({ ...o, ...(o.text !== undefined ? { text: stripEmoji(o.text) } : {}), ...(o.sub !== undefined ? { sub: stripEmoji(o.sub) } : {}), caption: stripEmoji(o.caption) })) } : {}),
        ...(project.captions ? { captions: project.captions.map((x) => ({ ...x, text: stripEmoji(x.text) })) } : {}),
      };
    case "portrait":
      return { ...project, video: { ...project.video, format: "9:16" } };
    case "clear-headline":
      return { ...project, video: { ...project.video, headline: "" } };
    case "tighten":
      return tightenEdit(project).project;
    case "lengthen-read": {
      if (!c || issue.scene === undefined) return project;
      const need = textParts(c.scene.text.trim(), isShort(project)).reduce((sum, p) => sum + readSeconds(words(p)), 0);
      // Scene lengths are written before the video speed is applied.
      return scenes((s, i) => (i === issue.scene ? { ...s, duration: Math.min(30, Math.ceil(need * speed * 10 + 1) / 10), squeeze: false } : s));
    }
    case "shorten-dead":
      return issue.scene === undefined ? project : scenes((s, i) => (i === issue.scene ? { ...s, duration: Math.round(2 * speed * 10) / 10 } : s));
    case "countdown-room":
      return issue.scene === undefined ? project : scenes((s, i) => (i === issue.scene ? { ...s, duration: Math.min(30, (s.countdown + 1) * speed) } : s));
    case "add-music":
      return { ...project, video: { ...project.video, music: project.video.music === "none" ? "generated" : project.video.music, musicVolume: Math.max(0.45, project.video.musicVolume) } };
    case "auto-transitions":
      return { ...project, scenes: autoTransitions(project) };
    case "one-riser": {
      // The riser stays before the biggest blow: the last scene that has one.
      const keep = project.scenes.map((s) => s.effects.includes("riser")).lastIndexOf(true);
      return scenes((s, i) => (i !== keep && s.effects.includes("riser") ? { ...s, effects: s.effects.filter((e) => e !== "riser") } : s));
    }
    case "text-size":
      return { ...project, style: { ...project.style, textScale: 1 } };
    default:
      return project;
  }
}

/** Every rule-based fix at once (the "fix all" button); judgement calls are left for the AI. */
export function applyAllFixes(project: StudioProject): StudioProject {
  let p = project;
  const done = new Set<string>();
  // Re-checked after each fix: one change moves the scenes the next one points at. Each rule is fixed once.
  for (let round = 0; round < 40; round++) {
    const next = checkVideo(p).find((x) => x.fix && !done.has(x.id));
    if (!next) break;
    done.add(next.id);
    p = applyFix(p, next);
  }
  return p;
}
