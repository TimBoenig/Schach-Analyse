// Seams between scenes: which transition plays at second t, and how it is
// painted over the finished picture. Modelled on the transitions of the
// HyperFrames catalog (Apache 2.0, HeyGen), redrawn in plain Canvas2D so they
// cost nothing extra on a phone and the export stays frame-exact: each one is
// a pure function of the time to the seam.
//
// Most kinds need only the frame of the moment (before the seam the old scene
// is treated, after it the new one); "slide" and "iris" show both scenes at
// once and get the old one painted into a buffer first (see stage.ts).
import { TRANSITIONS, type Scene, type StudioProject, type Transition } from "./model";
import type { Timeline } from "./timeline";

/** Seconds a transition takes. Short on purpose: measured on viral edits a seam longer than ~0.4 s reads as a slideshow. */
export const TRANSITION_DUR: Record<Transition, number> = { cut: 0, dip: 0.12, flash: 0.26, whip: 0.24, zoom: 0.34, iris: 0.26, glitch: 0.2, slide: 0.3, blur: 0.22, flood: 0.36 };

/** Kinds that show the outgoing and the incoming scene in the same frame. */
export const TWO_FRAME: ReadonlySet<Transition> = new Set(["slide", "iris"]);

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
}

/** The transition a scene comes in with (scene 0 has none). */
export function transitionOf(scene: Pick<Scene, "transition">): Transition {
  return scene.transition && TRANSITIONS.includes(scene.transition) ? scene.transition : "cut";
}

/** Start and end of a seam's transition in seconds: "dip" happens wholly before its cut, the others straddle the seam. */
export function windowOf(kind: Transition, seam: number, room: number): [number, number] {
  const d = Math.min(TRANSITION_DUR[kind], room);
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
    const [a, b] = windowOf(kind, seam, room);
    if (tk < a || tk >= b || b <= a) continue;
    const t = (tk - a) / (b - a);
    const p = kind === "dip" ? t - 1 : tk < seam ? (tk - seam) / (seam - a) : (tk - seam) / (b - seam);
    return { kind, index: i, seam, t, p: Math.max(-1, Math.min(1, p)), square: list[i].fxSquare ?? list[i].steps[0]?.from ?? null };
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
      const g = ctx.createLinearGradient(0, H, W, 0);
      g.addColorStop(0, accent);
      g.addColorStop(1, "#0b0d14");
      ctx.globalAlpha = Math.min(1, Math.pow(e, 1.1) * 1.05);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      break;
    }
    case "whip": {
      // Old scene leaves to the left, new one arrives from the right; both smeared hardest at the seam.
      const src = snapshot(ctx);
      const dir = tr.p < 0 ? -1 : 1;
      const shift = W * 0.42 * e * e;
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, W, H);
      const ghosts = 9;
      for (let k = 0; k < ghosts; k++) {
        const f = k / (ghosts - 1);
        ctx.globalAlpha = k === 0 ? 1 : 0.22;
        ctx.drawImage(src, (tr.p < 0 ? dir * shift * (0.4 + f) : dir * shift * (1 - f)) | 0, 0);
      }
      break;
    }
    case "zoom": {
      // Push through: the old picture grows towards the camera, the new one arrives from a little further away.
      const src = snapshot(ctx);
      const base = tr.p < 0 ? 1 + 0.55 * e * e : 1 - 0.14 * e;
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, W, H);
      const ghosts = 6;
      for (let k = 0; k < ghosts; k++) {
        const s = base * (1 + 0.06 * e * k);
        ctx.globalAlpha = k === 0 ? 1 : 0.18;
        ctx.drawImage(src, (W - W * s) / 2, (H - H * s) / 2, W * s, H * s);
      }
      ctx.globalAlpha = 0.5 * e * e;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, W, H);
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
    case "slide": {
      if (!before) break;
      const src = snapshot(ctx);
      const u = ease(tr.t);
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, W, H);
      ctx.drawImage(before, Math.round(-W * u), 0);
      ctx.drawImage(src, Math.round(W * (1 - u)), 0);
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
    case "cut":
      break;
  }
  ctx.restore();
}
