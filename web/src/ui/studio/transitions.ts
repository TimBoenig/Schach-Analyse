// Seams between scenes: which transition plays at second t, and how it is
// painted over the finished picture. Modelled on the transitions of the
// HyperFrames catalog (Apache 2.0, HeyGen), redrawn in plain Canvas2D so they
// cost nothing extra on a phone and the export stays frame-exact: each one is
// a pure function of the time to the seam.
//
// Flash, dip, glitch and blur need only the frame of the moment. Slide, whip, zoom, flood and iris show BOTH scenes in one frame (a
// push, a motion-blurred push, a scale-through, a wipe, an iris) and get the old one painted into a buffer first (see stage.ts): the
// earlier single-frame versions smeared one picture over black, which looked like a rendering error at the seam.
import { TRANSITIONS, type Scene, type StudioProject, type Transition } from "./model";
import type { Timeline } from "./timeline";
import type { WipeKind } from "./fx/clipTransitions";
import { paintWipe } from "./fx/clipRender";

/** Seconds a transition takes. Short on purpose: measured on viral edits a seam longer than ~0.4 s reads as a slideshow. */
export const TRANSITION_DUR: Record<Transition, number> = { cut: 0, dip: 0.12, flash: 0.26, whip: 0.26, zoom: 0.32, iris: 0.26, glitch: 0.2, slide: 0.32, blur: 0.22, flood: 0.4, fade: 0.5, wipe: 0.5 };

/** Kinds that show the outgoing and the incoming scene in the same frame. */
export const TWO_FRAME: ReadonlySet<Transition> = new Set(["slide", "iris", "whip", "zoom", "flood", "fade", "wipe"]);

export interface TransitionState {
  kind: Transition;
  /** Index of the incoming scene. */
  index: number;
  /** Second of the seam (start of the incoming scene). */
  seam: number;
  /** 0..1 across the whole transition. */
  t: number;
  /** -1..1: below 0 the old scene is on screen, above 0 the new one; 0 is the seam. */
  p: number;
  /** Square the incoming scene is about (iris centre), when it has one. */
  square: string | null;
  /** Shape and soft edge of a "wipe" (fx/clipTransitions.ts). */
  wipe?: WipeKind;
  soft?: number;
}

/** The transition a scene comes in with (scene 0 has none). */
export function transitionOf(scene: Pick<Scene, "transition">): Transition {
  return scene.transition && TRANSITIONS.includes(scene.transition) ? scene.transition : "cut";
}

/** Start and end of a seam's transition in seconds: "dip" happens wholly before its cut, the others straddle the seam. */
export function windowOf(kind: Transition, seam: number, room: number, dur?: number): [number, number] {
  const d = Math.min(dur && dur > 0 ? dur : TRANSITION_DUR[kind], room);
  return kind === "dip" ? [seam - d, seam] : [seam - d / 2, seam + d / 2];
}

/** The transition running at second tk, or null (most of the time: a plain frame). */
export function transitionAt(timeline: Timeline, tk: number): TransitionState | null {
  const list = timeline.scenes;
  for (let i = 1; i < list.length; i++) {
    const seam = list[i].start;
    if (seam - 0.5 > tk) break;
    const kind = transitionOf(list[i].scene);
    if (kind === "cut") continue;
    // Never longer than most of the shorter neighbour: a seam must not eat a quick scene.
    const room = 0.8 * Math.min(list[i - 1].dur, list[i].dur);
    const [a, b] = windowOf(kind, seam, room, list[i].scene.transitionDur);
    if (tk < a || tk >= b || b <= a) continue;
    const t = (tk - a) / (b - a);
    const p = kind === "dip" ? t - 1 : tk < seam ? (tk - seam) / (seam - a) : (tk - seam) / (b - seam);
    return { kind, index: i, seam, t, p: Math.max(-1, Math.min(1, p)), square: list[i].fxSquare ?? list[i].steps[0]?.from ?? null, ...(kind === "wipe" ? { wipe: list[i].scene.transitionWipe ?? "wipe-left", soft: list[i].scene.transitionSoft ?? 0.08 } : {}) };
  }
  return null;
}

/**
 * Transitions by rule, the way an editor would place them (HyperFrames' motion notes: 3-5 kinds in a film, each with a cause on
 * screen, never the same move seam after seam). Plain move-to-move seams stay hard cuts: Tim's edits cut on every move.
 *  - the opening title card goes into the game through a zoom,
 *  - a jump to another position dips to dark; when it opens a new line (a variation, back to the main line) an iris opens from its square,
 *  - a scene whose moves are a blunder or carry a glitch/invert effect tears in with a glitch,
 *  - a mate or brilliant move flashes white,
 *  - a new chapter (another label) slides in, the outro washes in with the accent colour.
 */
export function autoTransitions(project: StudioProject): Scene[] {
  return project.scenes.map((s, i) => {
    if (i === 0) return withTransition(s, "cut");
    const prev = project.scenes[i - 1];
    let kind: Transition = "cut";
    if (prev.card === "intro" || prev.card === "versus") kind = "zoom";
    else if (s.card === "outro") kind = "flood";
    else if (s.badge === "blunder" || s.effects.includes("glitch") || s.effects.includes("invert")) kind = "glitch";
    else if (s.effects.includes("mate") || s.badge === "brilliant") kind = "flash";
    else if (s.fen && s.fen !== prev.fen) kind = s.label && s.label !== prev.label ? "iris" : "dip";
    else if (s.label && s.label !== prev.label) kind = "slide";
    return withTransition(s, kind);
  });
}

/** The same scene with another transition; "cut" is stored as no field. */
export function withTransition(s: Scene, kind: Transition): Scene {
  const { transition: _drop, ...rest } = s;
  return kind === "cut" ? rest : { ...rest, transition: kind };
}

const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
/** 1 at the seam, 0 at both ends. */
const peak = (p: number) => 1 - Math.abs(p);

/** Small deterministic noise, so the glitch tears the same way in the preview and in the export. */
function hash(a: number, b: number): number {
  const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

let scratch: HTMLCanvasElement | null = null;
let small: HTMLCanvasElement | null = null;
function canvasLike(src: HTMLCanvasElement, slot: "scratch" | "small", w = src.width, h = src.height): HTMLCanvasElement {
  let c = slot === "scratch" ? scratch : small;
  if (!c) {
    c = document.createElement("canvas");
    if (slot === "scratch") scratch = c;
    else small = c;
  }
  if (c.width !== w || c.height !== h) {
    c.width = w;
    c.height = h;
  }
  return c;
}

/** A copy of the picture so far, to draw back with a transform. */
function snapshot(ctx: CanvasRenderingContext2D): HTMLCanvasElement {
  const c = canvasLike(ctx.canvas, "scratch");
  const sc = c.getContext("2d")!;
  sc.globalCompositeOperation = "copy";
  sc.drawImage(ctx.canvas, 0, 0);
  sc.globalCompositeOperation = "source-over";
  return c;
}

/** Soft focus without canvas filters (Safari has none): down to a small copy and back up. */
function blurInto(ctx: CanvasRenderingContext2D, src: HTMLCanvasElement, amount: number): void {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  const f = 1 / (1 + amount * 14);
  const w = Math.max(8, Math.round(W * f));
  const h = Math.max(8, Math.round(H * f));
  const sm = canvasLike(src, "small", w, h);
  const sx = sm.getContext("2d")!;
  sx.imageSmoothingEnabled = true;
  sx.clearRect(0, 0, w, h);
  sx.drawImage(src, 0, 0, w, h);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(sm, 0, 0, W, H);
}

/**
 * Paints the transition over the picture of the moment. `before` is the outgoing scene's frame for the two-frame kinds (the canvas
 * then holds the incoming one); `origin` is the iris centre in pixels.
 */
export function paintTransition(ctx: CanvasRenderingContext2D, tr: TransitionState, accent: string, before: HTMLCanvasElement | null, origin: [number, number] | null): void {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  const e = peak(tr.p);
  ctx.save();
  switch (tr.kind) {
    case "dip": {
      // The outgoing frame darkens ~40 % for its last frames, so the hard cut reads as meant.
      ctx.fillStyle = `rgba(0,0,0,${0.45 * (tr.t * tr.t)})`;
      ctx.fillRect(0, 0, W, H);
      break;
    }
    case "flash": {
      ctx.fillStyle = `rgba(255,255,255,${Math.pow(e, 1.6)})`;
      ctx.fillRect(0, 0, W, H);
      break;
    }
    case "flood": {
      // A slanted wipe: the new scene is revealed behind an accent band that sweeps from left to right.
      if (!before) break;
      const src = snapshot(ctx);
      const u = ease(tr.t);
      const slant = H * 0.22;
      const edge = -slant + (W + slant * 2) * u;
      ctx.globalCompositeOperation = "copy";
      ctx.drawImage(before, 0, 0);
      ctx.globalCompositeOperation = "source-over";
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(edge + slant, 0);
      ctx.lineTo(edge, H);
      ctx.lineTo(0, H);
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(src, 0, 0);
      ctx.restore();
      const band = W * 0.05;
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.moveTo(edge + slant, 0);
      ctx.lineTo(edge + slant + band, 0);
      ctx.lineTo(edge + band, H);
      ctx.lineTo(edge, H);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case "whip":
    case "slide": {
      // A push: the old scene leaves to the left while the new one follows it in, nothing black between them. "whip" is faster and
      // motion-blurred (the average of several sub-frames of the same push).
      if (!before) break;
      const src = snapshot(ctx);
      const push = (u: number, alpha: number) => {
        ctx.globalAlpha = alpha;
        ctx.drawImage(before, Math.round(-W * u), 0);
        ctx.drawImage(src, Math.round(W * (1 - u)), 0);
      };
      // Each push covers the whole picture at full opacity, so no clearing is needed between sub-frames.
      if (tr.kind === "slide") {
        push(ease(tr.t), 1);
        // A soft shadow on the edge of the incoming scene gives the push depth.
        const ex = W * (1 - ease(tr.t));
        const sh = ctx.createLinearGradient(ex - W * 0.06, 0, ex, 0);
        sh.addColorStop(0, "rgba(0,0,0,0)");
        sh.addColorStop(1, "rgba(0,0,0,0.35)");
        ctx.fillStyle = sh;
        ctx.fillRect(ex - W * 0.06, 0, W * 0.06, H);
        break;
      }
      const n = 7;
      const spread = 0.16 * e;
      const base = ease(tr.t);
      for (let k = 0; k < n; k++) {
        const u = Math.max(0, Math.min(1, base + (k / (n - 1) - 0.5) * spread));
        push(u, 1 / (k + 1));
      }
      break;
    }
    case "zoom": {
      // Scale-through: the old scene grows towards the camera and fades out over the new one, which settles from slightly too big.
      if (!before) break;
      const src = snapshot(ctx);
      const u = ease(tr.t);
      const sn = 1.14 - 0.14 * u;
      ctx.drawImage(src, (W - W * sn) / 2, (H - H * sn) / 2, W * sn, H * sn);
      const so = 1 + 0.3 * u;
      ctx.globalAlpha = 1 - u;
      ctx.drawImage(before, (W - W * so) / 2, (H - H * so) / 2, W * so, H * so);
      break;
    }
    case "blur": {
      const src = snapshot(ctx);
      blurInto(ctx, src, e);
      ctx.fillStyle = `rgba(0,0,0,${0.18 * e})`;
      ctx.fillRect(0, 0, W, H);
      break;
    }
    case "glitch": {
      const src = snapshot(ctx);
      const frame = Math.floor(tr.t * 24);
      const bands = 14;
      for (let k = 0; k < bands; k++) {
        if (hash(k, frame) > 0.35 + 0.4 * (1 - e)) continue;
        const y = Math.floor((k / bands) * H);
        const h = Math.ceil(H / bands) + 1;
        const dx = (hash(frame, k + 9) - 0.5) * W * 0.16 * e;
        ctx.drawImage(src, 0, y, W, h, dx, y, W, h);
      }
      // Colour fringes: a cyan and a magenta ghost, shifted apart.
      ctx.globalCompositeOperation = "screen";
      ctx.globalAlpha = 0.35 * e;
      ctx.fillStyle = "#00e5ff";
      ctx.fillRect(Math.round(-W * 0.012 * e), 0, W, H * 0.5 * hash(frame, 3));
      ctx.fillStyle = "#ff2bd6";
      ctx.fillRect(Math.round(W * 0.012 * e), H * (0.5 + 0.4 * hash(frame, 4)), W, H * 0.12);
      break;
    }
    case "iris": {
      if (!before) break;
      const src = snapshot(ctx);
      const [cx, cy] = origin ?? [W / 2, H / 2];
      const far = Math.max(Math.hypot(cx, cy), Math.hypot(W - cx, cy), Math.hypot(cx, H - cy), Math.hypot(W - cx, H - cy));
      const r = far * ease(tr.t);
      ctx.globalCompositeOperation = "copy";
      ctx.drawImage(before, 0, 0);
      ctx.globalCompositeOperation = "source-over";
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(1, r), 0, Math.PI * 2);
      ctx.save();
      ctx.clip();
      ctx.drawImage(src, 0, 0);
      ctx.restore();
      ctx.lineWidth = Math.max(2, W * 0.006);
      ctx.strokeStyle = accent;
      ctx.globalAlpha = 0.9 * (1 - tr.t);
      ctx.stroke();
      break;
    }
    case "fade":
    case "wipe": {
      // The editor's classic blends: a cross-fade, or a wipe through a shape (fx/clipTransitions.ts), both scenes in one frame.
      if (!before) break;
      const src = snapshot(ctx);
      ctx.restore();
      paintWipe(ctx, before, src, tr.kind === "fade" ? "fade" : (tr.wipe ?? "wipe-left"), tr.kind === "fade" ? tr.t : ease(tr.t), tr.soft ?? 0.08);
      return;
    }
    case "cut":
      break;
  }
  ctx.restore();
}
