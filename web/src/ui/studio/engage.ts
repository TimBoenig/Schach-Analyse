// Engagement calls over the video: the moments that turn a viewer into someone who likes, comments, saves or follows.
// Many views with few likes means people watch to the end but nobody asks them for anything. These calls ask, each in
// a small animated moment instead of a banner:
//   - like:    a heart in a glass pill that a fingertip double-taps; small hearts rise from it,
//   - comment: a comment field that types the question letter by letter and sends it,
//   - save:    a bookmark that drops in, swings and fills,
//   - quiz:    "A or B?" with two answer chips that light up in turn ("answer in the comments"),
//   - follow:  a follow button that is pressed and turns into "Following",
//   - point:   an arrow that points at the app's own like, comment or save button, with a pulsing ring around it,
//   - site:    a browser address bar that types endgameking.com and is tapped, under a line why to go there.
// No emojis (Tim's rule for his videos). Everything sits in the free area of the apps (safeZones.ts). Pure maths (timing,
// placement, the automatic plan) is exported for tests; the painting needs a canvas.
import { BRAND_DOMAIN } from "../../brand";
import { lang, t, tr } from "../../i18n";
import { layout } from "./compose";
import { backOut, clamp01, easeOut, fitText, rgba, roundRect, SANS, tokens } from "./draw2d";
import { newId, type Engage, type EngageKind, type StudioProject } from "./model";
import { safeArea, type SafeTarget } from "./safeZones";
import type { Timeline } from "./timeline";

type Lang = "de" | "en";

/** Seconds of the pop-in and of the fade-out. */
export const ENGAGE_IN = 0.28;
export const ENGAGE_OUT = 0.3;

export const ENGAGE_LABEL: Record<EngageKind, () => string> = {
  like: () => t("Herz doppelt antippen"),
  comment: () => t("Kommentar-Frage"),
  save: () => t("Speichern"),
  quiz: () => t("A oder B? (Quiz)"),
  follow: () => t("Folgen-Knopf"),
  point: () => t("Pfeil auf die App-Knöpfe"),
  site: () => t("Zur Website (endgameking.com)"),
};

export const ENGAGE_HINT: Record<EngageKind, () => string> = {
  like: () => t("Ein Finger tippt zweimal auf ein Herz, kleine Herzen steigen auf. Am besten direkt nach dem Aha-Moment."),
  comment: () => t("Ein Kommentarfeld tippt deine Frage Buchstabe für Buchstabe. Bringt die meisten Kommentare, wenn die Frage leicht zu beantworten ist."),
  save: () => t("Ein Lesezeichen fällt herein und füllt sich. Für Inhalte, die man später nachspielen will."),
  quiz: () => t("Zwei Antworten leuchten abwechselnd auf: Zuschauer schreiben A oder B in die Kommentare."),
  follow: () => t("Ein Folgen-Knopf wird gedrückt. Am Schluss, mit dem Versprechen für das nächste Video."),
  point: () => t("Ein Pfeil zeigt auf den echten Like-, Kommentar- oder Speichern-Knopf der App (nur im Hochformat)."),
  site: () => t("Eine Adresszeile tippt endgameking.com und wird angetippt. Schickt Zuschauer zu den kostenlosen Analysen."),
};

/** Default lines in the language of the video. */
export function engageDefault(kind: EngageKind, l: Lang): string {
  switch (kind) {
    case "like":
      return tr(l, "Doppelt tippen, wenn du das nicht wusstest");
    case "comment":
      return tr(l, "Was hättest du hier gespielt?");
    case "save":
      return tr(l, "Speichern fürs nächste Spiel");
    case "quiz":
      return tr(l, "Welcher Zug ist besser?");
    case "follow":
      return tr(l, "Folgen für mehr Eröffnungen");
    case "point":
      return tr(l, "Hier tippen, wenn es dir geholfen hat");
    case "site":
      return tr(l, "Analysier deine Partien kostenlos");
  }
}

/** How long each kind wants to stay on screen. */
export const ENGAGE_DUR: Record<EngageKind, number> = { like: 2.6, comment: 3.6, save: 2.4, quiz: 3.8, follow: 2.8, point: 2.6, site: 3.2 };

export function newEngage(kind: EngageKind, at: number, over: Partial<Engage> = {}): Engage {
  return { id: newId("e"), kind, at: Math.max(0, Math.round(at * 100) / 100), dur: ENGAGE_DUR[kind], text: "", options: kind === "point" ? ["like"] : [], ...over };
}

export interface EngageState {
  item: Engage;
  /** Seconds since it popped up. */
  age: number;
  /** 0..1: pop-in progress (with overshoot), and the overall opacity. */
  pop: number;
  alpha: number;
}

/** Where an engagement call is at second tk, or null when it is not on screen. */
export function engageState(item: Engage, tk: number): EngageState | null {
  const age = tk - item.at;
  if (age < 0 || age > item.dur) return null;
  const pop = backOut(age / ENGAGE_IN);
  const alpha = Math.min(clamp01(age / (ENGAGE_IN * 0.6)), clamp01((item.dur - age) / ENGAGE_OUT));
  return { item, age, pop, alpha };
}

/** The calls on screen at second tk, oldest first. Two never overlap in the automatic plan, but hand-made ones may. */
export function engageAt(project: Pick<StudioProject, "engage">, tk: number): EngageState[] {
  return (project.engage ?? []).map((e) => engageState(e, tk)).filter((s): s is EngageState => !!s);
}

/** The text an engagement call shows. */
export const engageText = (e: Engage, l: Lang): string => e.text.trim() || engageDefault(e.kind, l);

/** Which of the app's buttons the arrow points at. */
export type AppButton = "like" | "comment" | "save";
const BUTTON_INDEX: Record<AppButton, number> = { like: 1, comment: 2, save: 3 };

/**
 * Where the app draws one of its buttons, in pixels: the same sketch of the button column as the safe-zone guide in the
 * editor (avatar, like, comment, save, share from the top of the column down), so the arrow meets the guide's circles.
 */
export function appButton(which: AppButton, W: number, H: number, target: SafeTarget = "all"): { x: number; y: number; r: number } | null {
  const a = safeArea(W, H, target);
  if (!a.active) return null;
  const u = Math.min(W, H) / 1080;
  const colTop = a.rightFrom + 40 * u;
  const colBottom = H - a.bottom - 20 * u;
  const step = Math.min(150 * u, (colBottom - colTop) / 5);
  return { x: W - a.right / 2, y: colTop + step * (BUTTON_INDEX[which] + 0.5), r: 34 * u };
}

export interface AutoEngageOptions {
  /** The question for the comment call (the lesson's own question works best). */
  question?: string;
  /** Answers for a quiz ("A) Nf3"), when the video asks one. */
  quiz?: { at: number; question: string; options: string[] } | null;
  /** Which calls to place; by default like, comment and follow. */
  kinds?: EngageKind[];
}

/**
 * The automatic plan for a video: a like call right after the first payoff (where people just learned something),
 * the comment question in the middle of the second half (when they have an opinion), a save call before the end and a
 * follow call on the last seconds. Calls never overlap and keep clear of the first two seconds (the hook) and of each other.
 */
export function autoEngage(timeline: Timeline, o: AutoEngageOptions): Engage[] {
  const total = timeline.total;
  const kinds = new Set(o.kinds ?? ["like", "comment", "follow"]);
  const out: Engage[] = [];
  const fits = (at: number, dur: number) => at >= 2 && at + dur <= total + 0.01 && out.every((e) => at >= e.at + e.dur + 0.6 || at + dur + 0.6 <= e.at);
  const place = (kind: EngageKind, want: number, over: Partial<Engage> = {}) => {
    if (!kinds.has(kind)) return;
    const dur = Math.min(ENGAGE_DUR[kind], Math.max(1.6, total * 0.12));
    // Try the wished second, then a little later and earlier.
    for (const shift of [0, 1, -1, 2, -2, 3, -3, 4, -4, 6, -6]) {
      const at = Math.round((want + shift) * 10) / 10;
      if (fits(at, dur)) {
        out.push(newEngage(kind, at, { dur, ...over }));
        return;
      }
    }
  };
  // The first payoff: the first scene with a rating badge or an effect after the hook, else a quarter in.
  const pay = timeline.scenes.findIndex((c, i) => i > 0 && (c.scene.badge === "brilliant" || c.scene.badge === "great" || c.scene.effects.length > 0) && c.start > 2.5);
  const payAt = pay >= 0 ? timeline.scenes[pay].start + Math.min(timeline.scenes[pay].dur, timeline.scenes[pay].fxAt + 0.6) : total * 0.25;
  if (o.quiz && kinds.has("quiz")) place("quiz", o.quiz.at, { text: o.quiz.question, options: o.quiz.options.slice(0, 3) });
  // Near the end the follow call takes the last seconds (over the outro card when there is one).
  if (kinds.has("follow")) {
    const dur = Math.min(ENGAGE_DUR.follow, Math.max(1.6, total * 0.12));
    const at = Math.max(2, total - dur - 0.1);
    if (fits(at, dur)) out.push(newEngage("follow", at, { dur }));
  }
  place("like", payAt);
  place("comment", total * 0.62, o.question ? { text: o.question } : {});
  place("save", total * 0.8);
  place("point", total * 0.45, { options: ["like"] });
  place("site", total * 0.7);
  return out.sort((a, b) => a.at - b.at);
}

// ---------- painting ----------

/** Paints every engagement call on screen at second tk over the finished picture. */
export function paintEngage(ctx: CanvasRenderingContext2D, project: StudioProject, tk: number, l: Lang = lang()): void {
  const list = engageAt(project, tk);
  if (!list.length) return;
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  for (const st of list) paintOne(ctx, st, project, W, H, l);
}

/** The block's centre and the widest it may be: low in the free column, above the app's caption block. */
function anchor(W: number, H: number, project: StudioProject): { cx: number; cy: number; max: number; u: number; portrait: boolean } {
  const L = layout(W, H, project.video.safeZone);
  const u = L.u;
  if (L.portrait) return { cx: L.safe.cx, cy: L.subCenter - 40 * u, max: Math.min(L.capMax, 820 * u), u, portrait: true };
  return { cx: W / 2, cy: H - 150 * u, max: Math.min(W * 0.6, 900 * u), u, portrait: false };
}

function paintOne(ctx: CanvasRenderingContext2D, st: EngageState, project: StudioProject, W: number, H: number, l: Lang): void {
  const accent = project.style.accent;
  const text = engageText(st.item, l);
  const a = anchor(W, H, project);
  ctx.save();
  ctx.globalAlpha = st.alpha;
  switch (st.item.kind) {
    case "like":
      paintLike(ctx, st, text, a);
      break;
    case "comment":
      paintComment(ctx, st, text, a, accent, l);
      break;
    case "save":
      paintSave(ctx, st, text, a);
      break;
    case "quiz":
      paintQuiz(ctx, st, text, a, accent, l);
      break;
    case "follow":
      paintFollow(ctx, st, text, a, accent, l);
      break;
    case "site":
      // "high": in the title zone, for a beat whose subtitles still run out below.
      paintSite(ctx, st, text, st.item.options[0] === "high" ? { ...a, cy: a.portrait ? H * 0.3 : H * 0.26 } : a, accent);
      break;
    case "point": {
      const which = (["like", "comment", "save"] as AppButton[]).find((b) => st.item.options[0] === b) ?? "like";
      const at = appButton(which, W, H, project.video.safeZone);
      if (at) paintPoint(ctx, st, text, a, at, which);
      else paintLike(ctx, st, text, a);
      break;
    }
  }
  ctx.restore();
}

/** A dark glass pill with a soft shadow, scaled in from its centre. Returns the inner box. */
function pill(ctx: CanvasRenderingContext2D, cx: number, cy: number, w: number, h: number, pop: number, u: number, fill = "rgba(14,15,20,0.86)"): void {
  ctx.translate(cx, cy);
  ctx.scale(0.7 + 0.3 * pop, 0.7 + 0.3 * pop);
  ctx.translate(-cx, -cy);
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = 28 * u;
  ctx.shadowOffsetY = 8 * u;
  roundRect(ctx, cx - w / 2, cy - h / 2, w, h, h / 2);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.restore();
  roundRect(ctx, cx - w / 2, cy - h / 2, w, h, h / 2);
  ctx.strokeStyle = "rgba(255,255,255,0.14)";
  ctx.lineWidth = 2 * u;
  ctx.stroke();
}

/** One line of text, shrunk to fit; returns its width. */
function line(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, max: number, size: number, weight = 700, colour = "#ffffff", align: CanvasTextAlign = "left"): number {
  const fit = fitText(ctx, tokens(s), max, 1, size, (sz) => `${weight} ${sz}px ${SANS}`);
  ctx.font = `${weight} ${fit.size}px ${SANS}`;
  ctx.fillStyle = colour;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  const words = fit.lines[0]?.map((tk) => tk.word).join(" ") ?? "";
  ctx.fillText(words, x, y);
  return ctx.measureText(words).width;
}

function heartPath(ctx: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  // A heart of two curves meeting in a point, `s` = its width.
  ctx.beginPath();
  ctx.moveTo(x, y + s * 0.38);
  ctx.bezierCurveTo(x - s * 0.62, y - s * 0.02, x - s * 0.36, y - s * 0.52, x, y - s * 0.22);
  ctx.bezierCurveTo(x + s * 0.36, y - s * 0.52, x + s * 0.62, y - s * 0.02, x, y + s * 0.38);
  ctx.closePath();
}

/** The ripple of a fingertip touching the glass at (x, y), `k` = 0..1 of the touch. */
function touch(ctx: CanvasRenderingContext2D, x: number, y: number, k: number, u: number): void {
  if (k <= 0 || k >= 1) return;
  ctx.save();
  ctx.globalAlpha *= 1 - k;
  ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.beginPath();
  ctx.arc(x, y, (26 + 10 * k) * u, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.9)";
  ctx.lineWidth = 3 * u;
  ctx.beginPath();
  ctx.arc(x, y, (30 + 60 * easeOut(k)) * u, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

const HEART = "#ff3b5c";
const TAPS = [0.55, 0.8];

/** Small hearts that rise and fade from (x, y) after a tap at `t0`. */
function riseHearts(ctx: CanvasRenderingContext2D, x: number, y: number, age: number, t0: number, u: number, seed: number): void {
  const k = (age - t0) / 1.1;
  if (k <= 0 || k >= 1) return;
  for (let i = 0; i < 5; i++) {
    const side = Math.sin(seed * 7.3 + i * 2.1);
    const hx = x + side * 70 * u * k + Math.sin(k * 6 + i) * 8 * u;
    const hy = y - (60 + i * 26) * u * easeOut(k);
    ctx.save();
    ctx.globalAlpha *= (1 - k) * 0.9;
    heartPath(ctx, hx, hy, (22 + i * 4) * u * (0.6 + 0.4 * k));
    ctx.fillStyle = HEART;
    ctx.fill();
    ctx.restore();
  }
}

function paintLike(ctx: CanvasRenderingContext2D, st: EngageState, text: string, a: { cx: number; cy: number; max: number; u: number }): void {
  const { u } = a;
  const h = 128 * u;
  const w = a.max;
  pill(ctx, a.cx, a.cy, w, h, st.pop, u);
  const hx = a.cx - w / 2 + h * 0.58;
  const filled = st.age >= TAPS[0];
  // The heart beats on each tap.
  const beat = TAPS.reduce((m, t0) => Math.max(m, st.age >= t0 && st.age < t0 + 0.25 ? Math.sin(((st.age - t0) / 0.25) * Math.PI) : 0), 0);
  heartPath(ctx, hx, a.cy + 4 * u, h * 0.52 * (1 + 0.22 * beat));
  ctx.fillStyle = filled ? HEART : "rgba(255,255,255,0.12)";
  ctx.fill();
  ctx.strokeStyle = filled ? HEART : "#ffffff";
  ctx.lineWidth = 4 * u;
  ctx.stroke();
  for (const t0 of TAPS) {
    touch(ctx, hx, a.cy, (st.age - t0 + 0.08) / 0.45, u);
    riseHearts(ctx, hx, a.cy - h * 0.2, st.age, t0, u, t0 * 10);
  }
  const tx = hx + h * 0.55;
  line(ctx, text, tx, a.cy, a.cx + w / 2 - tx - h * 0.3, 44 * u, 800);
}

function paintComment(ctx: CanvasRenderingContext2D, st: EngageState, text: string, a: { cx: number; cy: number; max: number; u: number }, accent: string, l: Lang): void {
  const { u } = a;
  const w = a.max;
  const h = 118 * u;
  // A small label above the field.
  ctx.save();
  ctx.globalAlpha *= clamp01((st.age - 0.15) / 0.3);
  line(ctx, tr(l, "Schreib's in die Kommentare"), a.cx - w / 2 + 24 * u, a.cy - h / 2 - 38 * u, w, 30 * u, 700, "rgba(255,255,255,0.9)");
  ctx.restore();
  pill(ctx, a.cx, a.cy, w, h, st.pop, u, "#ffffff");
  const av = h * 0.56;
  const ax = a.cx - w / 2 + h * 0.2 + av / 2;
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(ax, a.cy, av / 2, 0, Math.PI * 2);
  ctx.fill();
  // The question types itself in, then the send button lights up and is pressed.
  const typeFrom = 0.35;
  const typeDur = Math.min(1.8, Math.max(0.8, text.length * 0.045));
  const shown = Math.floor(text.length * clamp01((st.age - typeFrom) / typeDur));
  const sx = a.cx + w / 2 - h * 0.62;
  const tx = ax + av / 2 + 22 * u;
  const room = sx - h * 0.5 - tx;
  const typed = text.slice(0, shown);
  const lw = line(ctx, typed || " ", tx, a.cy, room, 40 * u, 600, "#16171c");
  // Blinking caret while typing.
  const done = st.age > typeFrom + typeDur;
  if (!done || Math.floor(st.age * 2.4) % 2 === 0) {
    ctx.fillStyle = "#16171c";
    ctx.fillRect(tx + Math.min(lw, room) + 4 * u, a.cy - 22 * u, 3 * u, 44 * u);
  }
  // Send button: grey until the text is there, then accent; pressed once.
  const press = done && st.age < typeFrom + typeDur + 0.2 ? 0.88 : 1;
  ctx.save();
  ctx.translate(sx, a.cy);
  ctx.scale(press, press);
  ctx.fillStyle = done ? accent : "rgba(20,21,26,0.14)";
  ctx.beginPath();
  ctx.arc(0, 0, h * 0.34, 0, Math.PI * 2);
  ctx.fill();
  // Paper plane arrow.
  ctx.fillStyle = done ? "#0b0c10" : "rgba(20,21,26,0.45)";
  const s = h * 0.17;
  ctx.beginPath();
  ctx.moveTo(-s, -s * 0.9);
  ctx.lineTo(s * 1.1, 0);
  ctx.lineTo(-s, s * 0.9);
  ctx.lineTo(-s * 0.55, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function paintSave(ctx: CanvasRenderingContext2D, st: EngageState, text: string, a: { cx: number; cy: number; max: number; u: number }): void {
  const { u } = a;
  const w = Math.min(a.max, 760 * u);
  const h = 124 * u;
  pill(ctx, a.cx, a.cy, w, h, st.pop, u);
  // The bookmark drops from above, swings once and fills gold.
  const drop = easeOut(clamp01((st.age - 0.1) / 0.45));
  const swing = Math.sin(clamp01((st.age - 0.45) / 0.6) * Math.PI * 2) * (1 - clamp01((st.age - 0.45) / 0.6)) * 0.18;
  const bx = a.cx - w / 2 + h * 0.6;
  const by = a.cy - (1 - drop) * 140 * u;
  const bw = h * 0.38;
  const bh = h * 0.52;
  const fill = clamp01((st.age - 0.6) / 0.25);
  ctx.save();
  ctx.translate(bx, by - bh / 2);
  ctx.rotate(swing);
  ctx.beginPath();
  ctx.moveTo(-bw / 2, 0);
  ctx.lineTo(bw / 2, 0);
  ctx.lineTo(bw / 2, bh);
  ctx.lineTo(0, bh * 0.74);
  ctx.lineTo(-bw / 2, bh);
  ctx.closePath();
  ctx.fillStyle = fill > 0 ? rgba("#ffc83d", fill) : "rgba(255,255,255,0.08)";
  ctx.fill();
  ctx.strokeStyle = fill > 0.5 ? "#ffc83d" : "#ffffff";
  ctx.lineWidth = 4 * u;
  ctx.lineJoin = "round";
  ctx.stroke();
  ctx.restore();
  const tx = bx + h * 0.5;
  line(ctx, text, tx, a.cy, a.cx + w / 2 - tx - h * 0.3, 42 * u, 800);
}

function paintQuiz(ctx: CanvasRenderingContext2D, st: EngageState, text: string, a: { cx: number; cy: number; max: number; u: number }, accent: string, l: Lang): void {
  const { u } = a;
  const opts = st.item.options.length ? st.item.options : ["A", "B"];
  const w = a.max;
  const h = 210 * u;
  const top = a.cy - h / 2;
  ctx.save();
  ctx.translate(a.cx, a.cy);
  ctx.scale(0.7 + 0.3 * st.pop, 0.7 + 0.3 * st.pop);
  ctx.translate(-a.cx, -a.cy);
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = 28 * u;
  roundRect(ctx, a.cx - w / 2, top, w, h, 34 * u);
  ctx.fillStyle = "rgba(14,15,20,0.88)";
  ctx.fill();
  ctx.restore();
  line(ctx, text, a.cx, top + 46 * u, w - 60 * u, 40 * u, 800, "#ffffff", "center");
  // The chips light up one after the other: the viewer's eye goes back and forth, as when deciding.
  const n = Math.min(3, opts.length);
  const gapX = 18 * u;
  const cw = (w - 48 * u - gapX * (n - 1)) / n;
  const ch = 76 * u;
  const cy = top + 118 * u;
  const lit = Math.floor(Math.max(0, st.age - 0.5) / 0.45) % n;
  for (let i = 0; i < n; i++) {
    const x = a.cx - w / 2 + 24 * u + i * (cw + gapX);
    const on = st.age > 0.5 && i === lit;
    const pop = backOut(clamp01((st.age - 0.2 - i * 0.12) / 0.3));
    ctx.save();
    ctx.translate(x + cw / 2, cy + ch / 2);
    ctx.scale(pop * (on ? 1.05 : 1), pop * (on ? 1.05 : 1));
    roundRect(ctx, -cw / 2, -ch / 2, cw, ch, ch / 2);
    ctx.fillStyle = on ? accent : "rgba(255,255,255,0.1)";
    ctx.fill();
    ctx.strokeStyle = on ? accent : "rgba(255,255,255,0.3)";
    ctx.lineWidth = 3 * u;
    ctx.stroke();
    line(ctx, opts[i], 0, 0, cw - 30 * u, 38 * u, 800, on ? "#0b0c10" : "#ffffff", "center");
    ctx.restore();
  }
  ctx.globalAlpha *= clamp01((st.age - 0.8) / 0.3);
  line(ctx, tr(l, "Antwort in die Kommentare"), a.cx, top + h - 18 * u, w - 60 * u, 26 * u, 600, "rgba(255,255,255,0.72)", "center");
  ctx.restore();
}

function paintFollow(ctx: CanvasRenderingContext2D, st: EngageState, text: string, a: { cx: number; cy: number; max: number; u: number }, accent: string, l: Lang): void {
  const { u } = a;
  const w = a.max;
  const h = 128 * u;
  pill(ctx, a.cx, a.cy, w, h, st.pop, u);
  const bw = Math.min(w * 0.36, 300 * u);
  const bx = a.cx + w / 2 - h * 0.16 - bw / 2;
  const pressAt = 0.9;
  const pressed = st.age >= pressAt + 0.15;
  const press = st.age >= pressAt && st.age < pressAt + 0.15 ? 0.9 : 1;
  ctx.save();
  ctx.translate(bx, a.cy);
  ctx.scale(press, press);
  roundRect(ctx, -bw / 2, -h * 0.32, bw, h * 0.64, h * 0.32);
  ctx.fillStyle = pressed ? "rgba(255,255,255,0.16)" : accent;
  ctx.fill();
  if (pressed) {
    // A check mark before "Following".
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 5 * u;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-bw * 0.36, 0);
    ctx.lineTo(-bw * 0.3, h * 0.08);
    ctx.lineTo(-bw * 0.2, -h * 0.1);
    ctx.stroke();
  }
  line(ctx, pressed ? tr(l, "Gefolgt") : tr(l, "Folgen"), pressed ? bw * 0.06 : 0, 0, bw * 0.6, 36 * u, 800, pressed ? "#ffffff" : "#0b0c10", "center");
  ctx.restore();
  touch(ctx, bx, a.cy, (st.age - pressAt + 0.05) / 0.45, u);
  const tx = a.cx - w / 2 + h * 0.4;
  line(ctx, text, tx, a.cy, bx - bw / 2 - tx - 20 * u, 42 * u, 800);
}

/** The site's address, typed into a browser bar letter by letter, then tapped (the bar lights up in the accent). */
function paintSite(ctx: CanvasRenderingContext2D, st: EngageState, text: string, a: { cx: number; cy: number; max: number; u: number }, accent: string): void {
  const { u } = a;
  const w = Math.min(a.max, 820 * u);
  const h = 112 * u;
  // The reason above the bar, in big white letters with a shadow (it sits over the board).
  ctx.save();
  ctx.globalAlpha *= clamp01((st.age - 0.05) / 0.25);
  ctx.shadowColor = "rgba(0,0,0,0.6)";
  ctx.shadowBlur = 18 * u;
  line(ctx, text, a.cx, a.cy - h / 2 - 50 * u, w, 50 * u, 800, "#ffffff", "center");
  ctx.restore();
  const typeFrom = 0.3;
  const typeDur = 0.9;
  const tapAt = typeFrom + typeDur + 0.25;
  const tapped = st.age >= tapAt + 0.12;
  const press = st.age >= tapAt && st.age < tapAt + 0.12 ? 0.94 : 1;
  ctx.save();
  ctx.translate(a.cx, a.cy);
  ctx.scale(press, press);
  ctx.translate(-a.cx, -a.cy);
  pill(ctx, a.cx, a.cy, w, h, st.pop, u, tapped ? accent : "#ffffff");
  const ink = tapped ? "#0b0c10" : "#16171c";
  // A padlock: the address is a real, safe site.
  const lx = a.cx - w / 2 + h * 0.5;
  ctx.fillStyle = ink;
  roundRect(ctx, lx - 13 * u, a.cy - 4 * u, 26 * u, 22 * u, 5 * u);
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = 4 * u;
  ctx.beginPath();
  ctx.arc(lx, a.cy - 4 * u, 9 * u, Math.PI, 0);
  ctx.stroke();
  const shown = Math.ceil(BRAND_DOMAIN.length * clamp01((st.age - typeFrom) / typeDur));
  const tx = lx + 34 * u;
  const typed = BRAND_DOMAIN.slice(0, shown);
  const lw = line(ctx, typed || " ", tx, a.cy, w - (tx - (a.cx - w / 2)) - h * 0.8, 46 * u, 800, ink);
  if (st.age < tapAt && Math.floor(st.age * 2.4) % 2 === 0) {
    ctx.fillStyle = ink;
    ctx.fillRect(tx + lw + 4 * u, a.cy - 24 * u, 3 * u, 48 * u);
  }
  // The go arrow on the right.
  const gx = a.cx + w / 2 - h * 0.55;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 6 * u;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(gx - 16 * u, a.cy);
  ctx.lineTo(gx + 14 * u, a.cy);
  ctx.moveTo(gx + 2 * u, a.cy - 13 * u);
  ctx.lineTo(gx + 15 * u, a.cy);
  ctx.lineTo(gx + 2 * u, a.cy + 13 * u);
  ctx.stroke();
  ctx.restore();
  touch(ctx, gx, a.cy, (st.age - tapAt + 0.05) / 0.45, u);
}

function paintPoint(ctx: CanvasRenderingContext2D, st: EngageState, text: string, a: { cx: number; cy: number; max: number; u: number }, at: { x: number; y: number; r: number }, which: AppButton): void {
  const { u } = a;
  // A label bubble left of the column, at the button's height, and a curved arrow drawn into the button.
  const bubbleW = Math.min(a.max * 0.78, 640 * u);
  const bh = 104 * u;
  const bx = at.x - at.r - 70 * u - bubbleW;
  const by = at.y - bh / 2 - 90 * u;
  ctx.save();
  ctx.translate(bx + bubbleW / 2, by + bh / 2);
  ctx.scale(0.7 + 0.3 * st.pop, 0.7 + 0.3 * st.pop);
  ctx.translate(-(bx + bubbleW / 2), -(by + bh / 2));
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = 24 * u;
  roundRect(ctx, bx, by, bubbleW, bh, 28 * u);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.restore();
  line(ctx, text, bx + 30 * u, by + bh / 2, bubbleW - 60 * u, 38 * u, 800, "#111216");
  ctx.restore();
  // Arrow: from the bubble's right edge curving down into the button; drawn on over 0.4 s.
  const k = easeOut(clamp01((st.age - 0.25) / 0.4));
  const x0 = bx + bubbleW - 30 * u;
  const y0 = by + bh;
  const x1 = at.x - at.r - 14 * u;
  const y1 = at.y;
  const cx = x1 - 10 * u;
  const cy = y0 + 10 * u;
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 7 * u;
  ctx.lineCap = "round";
  ctx.beginPath();
  const steps = 24;
  let px = x0;
  let py = y0;
  ctx.moveTo(x0, y0);
  for (let i = 1; i <= Math.round(steps * k); i++) {
    const q = i / steps;
    px = (1 - q) * (1 - q) * x0 + 2 * (1 - q) * q * cx + q * q * x1;
    py = (1 - q) * (1 - q) * y0 + 2 * (1 - q) * q * cy + q * q * y1;
    ctx.lineTo(px, py);
  }
  ctx.stroke();
  if (k > 0.98) {
    // Arrow head pointing right into the button.
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(x1 + 12 * u, y1);
    ctx.lineTo(x1 - 14 * u, y1 - 16 * u);
    ctx.lineTo(x1 - 14 * u, y1 + 16 * u);
    ctx.closePath();
    ctx.fill();
  }
  // A ring pulses around the app's own button (its colour hints which one).
  const ring = (st.age * 1.6) % 1;
  ctx.strokeStyle = which === "like" ? HEART : which === "save" ? "#ffc83d" : "#ffffff";
  ctx.lineWidth = 5 * u;
  ctx.globalAlpha *= clamp01((st.age - 0.5) / 0.2) * (1 - ring);
  ctx.beginPath();
  ctx.arc(at.x, at.y, at.r * (1.1 + 0.8 * ring), 0, Math.PI * 2);
  ctx.stroke();
}
