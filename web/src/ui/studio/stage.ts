// Puts the pieces together for one frame: timeline -> 3D board -> 2D layer.
// Used by the editor preview and, at full size, by the video export.
import { resetCardParts, selectCardPart } from "./offboard";
import { applyLanes } from "./trackOps";
import { lang } from "../../i18n";
import { Orb } from "../coach/orb";
import { compose, type Assets, type ComposeOptions } from "./compose";
import { drawStandees, FlatBoard, pieceKey } from "./flat";
import { BADGE_FILE, headlineShown } from "./model";
import type { BoardView, CaptionPos, StudioProject } from "./model";
import { StudioRenderer } from "./renderer";
import { layout, SAFE_GUIDE_LABEL, type Layout } from "./compose";
import { paintSafeGuide } from "./safeZones";
import { paintEngage } from "./engage";
import { toScreen, type Mat4 } from "./math3d";
import { paintReel, reelPx, reelSquareAt, type ReelView } from "./reel";
import { paintViral, type ViralView } from "./viral";
import { paintBeatPulse, paintImpact } from "./impact";
import { frameAt, type Frame, type Timeline } from "./timeline";
import { boardRoom, boardSlot } from "./flat";
import { paintNameplates, paintSubtitleTrack, type BoardRect } from "./gameChrome";
import { paintPhoneOutro } from "./phoneOutro";
import { paintOverlays } from "./overlays";
import { paintClipOutline } from "./clipLayer";
import { resetBadgeBox, setBadgeSelected } from "./badgeLook";
import type { MediaFrames } from "./media/mediaFrames";
import { paintTransition, transitionAt, TWO_FRAME } from "./transitions";
import { paintLook } from "./looks";
import { isNeutral, propAt } from "./fx/clipFx";
import { drawClip } from "./fx/clipRender";

/** Centre line of the word captions for a chosen place; undefined = the look's own place. */
export function captionY(pos: CaptionPos, L: Layout, H: number): number | undefined {
  const { u, portrait, safe } = L;
  // In a phone video "top" and "bottom" hang off the apps' safe area: under their top bar, above their caption block.
  if (pos === "top") return portrait ? safe.top + 110 * u : 150 * u;
  if (pos === "middle") return portrait ? safe.cy : H / 2;
  if (pos === "bottom") return portrait ? H - safe.bottom - 110 * u : H - 150 * u;
  return undefined;
}

/** The colour grade over the finished picture (saturation and contrast); a no-op at 1 and where canvas filters are missing. */
function grade(ctx: CanvasRenderingContext2D, saturation: number, contrast: number): void {
  if ((saturation === 1 && contrast === 1) || !("filter" in ctx)) return;
  ctx.save();
  ctx.filter = `saturate(${saturation}) contrast(${contrast})`;
  ctx.globalCompositeOperation = "copy";
  ctx.drawImage(ctx.canvas, 0, 0);
  ctx.restore();
}

/** The board's square on the picture from the corner squares, for views without a fixed slot (3D, reel). */
function boardBox(view: ViralView, W: number, H: number): BoardRect {
  const pts = ["a1", "h1", "a8", "h8"].map((sq) => view.toPx(sq)).filter((p): p is [number, number] => !!p);
  if (pts.length < 4) return { x: W * 0.1, y: H * 0.2, w: W * 0.8, h: H * 0.6 };
  const half = view.squarePx * 0.62;
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const x = Math.min(...xs) - half;
  const y = Math.min(...ys) - half;
  return { x, y, w: Math.max(...xs) + half - x, h: Math.max(...ys) + half - y };
}

const W = (c: HTMLCanvasElement) => c.width;
const H = (c: HTMLCanvasElement) => c.height;

export class StudioStage {
  readonly out: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  readonly renderer: StudioRenderer;
  private assets: Assets = { logo: null, orb: null, badges: {}, pieces: {} };
  /** The flat board, made on first use. */
  private flat: FlatBoard | null = null;
  private lastView: BoardView = "3d";
  private reelView: ReelView | null = null;
  private orb: Orb | null = null;
  private orbCanvas: HTMLCanvasElement | null = null;
  /** Films and pictures of the free timeline tracks (media/mediaFrames.ts), drawn over the scenes; null = none. */
  media: MediaFrames | null = null;

  constructor(out: HTMLCanvasElement) {
    this.out = out;
    this.ctx = out.getContext("2d")!;
    this.renderer = new StudioRenderer();
  }

  /** Logo and fonts must be loaded before the first frame, or the canvas uses fallbacks. */
  async load(): Promise<void> {
    const logo = new Image();
    logo.src = "/icons/logo.svg";
    await Promise.all([
      logo.decode().then(() => (this.assets.logo = logo)).catch(() => undefined),
      // The same move badges as the analysis page.
      ...Object.entries(BADGE_FILE).map(([kind, file]) => {
        const img = new Image();
        img.src = `${import.meta.env.BASE_URL}badges/${file}`;
        return img
          .decode()
          .then(() => (this.assets.badges[kind] = img))
          .catch(() => undefined);
      }),
      // The site's own 2D pieces: the flat board and the move symbols (figurines) in texts.
      ...(["w", "b"] as const).flatMap((c) =>
        (["p", "n", "b", "r", "q", "k"] as const).map((tk) => {
          const img = new Image();
          img.src = `${import.meta.env.BASE_URL}pieces/${pieceKey(c, tk)}.svg`;
          return img
            .decode()
            .then(() => (this.assets.pieces[pieceKey(c, tk)] = img))
            .catch(() => undefined);
        }),
      ),
      document.fonts?.load('700 40px "Geist"').catch(() => undefined),
      document.fonts?.load('500 40px "Geist"').catch(() => undefined),
      document.fonts?.load('400 40px "Instrument Serif"').catch(() => undefined),
    ]);
  }

  private ensureOrb(on: boolean): void {
    if (!on) {
      this.assets.orb = null;
      return;
    }
    if (!this.orb) {
      this.orbCanvas = document.createElement("canvas");
      this.orb = new Orb(this.orbCanvas, 160, "happy", false);
      this.orb.ignorePointer = true;
    }
    this.assets.orb = this.orbCanvas;
  }

  setSize(w: number, h: number): void {
    if (this.out.width !== w || this.out.height !== h) {
      this.out.width = w;
      this.out.height = h;
    }
    this.renderer.resize(w, h);
    this.flat?.resize(w, h);
  }

  /** The square under a point of the picture (0..1, y down), in whichever board was painted last. */
  squareAt(sx: number, sy: number): string | null {
    if (this.lastView === "reel") return this.reelView ? reelSquareAt(this.reelView, sx, sy) : null;
    return this.lastView === "2d" && this.flat ? this.flat.squareAt(sx, sy) : this.renderer.squareAt(sx, sy);
  }

  /** The outgoing scene's picture while a two-frame transition (push, iris) runs. */
  private seamBuffer: HTMLCanvasElement | null = null;
  /** Where the last painted board put a square on the picture (iris centre). */
  private boardMap: ViralView | null = null;

  paint(timeline: Timeline, project: StudioProject, tk: number, opts: ComposeOptions = {}): Frame | null {
    project = applyLanes(project);
    resetBadgeBox();
    setBadgeSelected(!!opts.badgeSelected);
    resetCardParts();
    selectCardPart(opts.cardPart ?? null);
    const tr = transitionAt(timeline, tk);
    let frame: Frame | null;
    if (tr && TWO_FRAME.has(tr.kind)) {
      // Old scene first (frozen just before the seam once it is reached), into the buffer; then the new one on the canvas.
      const before = this.paintScene(timeline, project, Math.min(tk, tr.seam - 1e-3), opts, true);
      const buf = (this.seamBuffer ??= document.createElement("canvas"));
      if (buf.width !== this.out.width || buf.height !== this.out.height) {
        buf.width = this.out.width;
        buf.height = this.out.height;
      }
      const bc = buf.getContext("2d")!;
      bc.globalCompositeOperation = "copy";
      bc.drawImage(this.out, 0, 0);
      const after = this.paintScene(timeline, project, Math.max(tk, tr.seam), opts, false);
      frame = tk < tr.seam ? before : after;
    } else {
      // A scene enlarged by its clip properties is painted at a higher resolution first (sceneFx draws it back), so the board stays
      // sharp instead of being a small picture blown up.
      const f = this.superScale(timeline, tk);
      const [ow, oh] = [this.out.width, this.out.height];
      if (f > 1.02) this.setSize(Math.round(ow * f), Math.round(oh * f));
      this.restoreSize = f > 1.02 ? [ow, oh] : null;
      frame = this.paintScene(timeline, project, tk, opts, false);
      // The scene had no picture to draw back (nothing painted): the canvas still goes back to its own size.
      if (this.restoreSize) this.setSize(this.restoreSize[0], this.restoreSize[1]);
      this.restoreSize = null;
    }
    if (!frame) return null;
    if (tr) {
      const at = tr.square && this.boardMap ? this.boardMap.toPx(tr.square) : null;
      paintTransition(this.ctx, tr, project.style.accent, this.seamBuffer, at);
    }
    paintLook(this.ctx, project.video.look ?? "none", project.video.grain ?? 0, project.video.vignette ?? 0, tk);
    // The free tracks' films and pictures go over the graded scenes (their own looks come from their clip effects).
    if (project.clips?.length) this.media?.paint(this.ctx, project, tk);
    // Pictures and the free subtitle track stay as they are, outside the colour grade and the seams.
    paintOverlays(this.ctx, project, timeline, tk, opts.overlay, this.assets.logo);
    if (opts.clipBox) paintClipOutline(this.ctx, opts.clipBox);
    paintSubtitleTrack(this.ctx, frame, project, tk);
    // Calls to like, comment, save and follow go over everything (engage.ts).
    paintEngage(this.ctx, project, tk, project.lang ?? lang());
    // Editor only: where the apps put their own buttons, over everything (never in the export).
    if (opts.safeZones) paintSafeGuide(this.ctx, W(this.out), H(this.out), project.video.safeZone, SAFE_GUIDE_LABEL[project.video.safeZone]());
    return frame;
  }

  /** One frame of the scenes up to the colour grade; `quiet` = a helper frame (no Lucena clock tick). */
  private paintScene(timeline: Timeline, project: StudioProject, tk: number, opts: ComposeOptions, quiet: boolean): Frame | null {
    const frame = frameAt(timeline, project, tk);
    if (!frame) return null;
    // The phone outro keeps the board clean behind the phone: no move tag, no subtitle line.
    if (frame.scene.phone) {
      project = { ...project, video: { ...project.video, movePill: false } };
      frame.text = { ...frame.text, text: "" };
    }
    if (!project.video.lastMove) frame.lastMove = null;
    this.ensureOrb(project.video.lucena);
    if (this.orb && !quiet) {
      this.orb.setMood(frame.mood);
      // Video time, not wall time: the fast export paints frames quicker than real time.
      this.orb.tick(tk * 1000);
    }
    this.lastView = project.style.view;
    // A pinned hook line takes the place of the scene titles (cards keep theirs).
    if (headlineShown(project, frame.time) && !frame.lesson && frame.card.kind === "none") frame.title = { ...frame.title, text: "" };
    // With the free subtitle track the scene subtitles step aside; "off" removes them altogether (a lesson keeps its explanation page).
    if ((project.video.subtitles === "track" || project.video.subtitles === "off") && !frame.lesson && frame.card.kind === "none") frame.text = { ...frame.text, text: "" };
    const { width: W, height: H } = this.out;
    const L = layout(W, H, project.video.safeZone);
    let view: ViralView;
    let board: BoardRect | null = null;
    if (project.style.view === "reel") {
      // Its own tilted board in one 2D layer: no GL pass, no flat canvas.
      const rv = paintReel(this.ctx, frame, project, this.assets);
      this.reelView = rv;
      // The edit's board fills the middle of a tall picture: its captions go into the free band above it (the viral tutorials do the
      // same), clear of the app's buttons at the bottom and of the pieces.
      view = { toPx: (sq) => reelPx(rv, sq), squarePx: rv.S, headlineTop: L.portrait ? L.safe.top + 70 * L.u : 86 * L.u, captionY: captionY(project.video.captionPos, L, H) ?? (L.portrait ? L.safe.top + 150 * L.u : undefined), safe: L.safe };
    } else {
      let vp: Mat4;
      if (project.style.view === "2d") {
        if (!this.flat) this.flat = new FlatBoard();
        this.flat.resize(W, H);
        const room = boardRoom(project);
        this.flat.render(frame, project.style, this.assets.pieces, project.video.safeZone, room);
        vp = this.flat.viewProj;
        const slot = boardSlot(W, H, frame.lesson && frame.lessonKind, frame.plates, project.video.safeZone, room, frame.boardScale);
        board = { x: slot.cx - slot.size / 2, y: slot.cy - slot.size / 2, w: slot.size, h: slot.size };
        compose(this.ctx, frame, project, this.flat.canvas, vp, this.assets, opts);
      } else {
        // In a tall video a camera looking steeply down shows only the floor around the board: a few degrees flatter and the
        // room (walls, window, sky) fills the space above the board instead.
        if (H > W * 1.2 && frame.camera.pitch > 30 && frame.camera.pitch < 80) frame.camera = { ...frame.camera, pitch: frame.camera.pitch - 8 };
        // The camera breathes: a slow sway of a degree or two, so even a held shot never looks like a still image.
        frame.camera = { ...frame.camera, yaw: frame.camera.yaw + 1.4 * Math.sin(tk * 0.42), pitch: frame.camera.pitch + 0.7 * Math.sin(tk * 0.31 + 1) };
        this.renderer.render(frame, project.style, tk, L.safe.active ? { cx: L.safe.cx / W, share: L.safe.width / W } : undefined);
        vp = this.renderer.viewProj;
        const sprites = project.style.view === "billboard" ? (ctx: CanvasRenderingContext2D) => drawStandees(ctx, frame, vp, this.assets.pieces) : undefined;
        compose(this.ctx, frame, project, this.renderer.canvas, vp, this.assets, opts, sprites);
      }
      const px = (sq: string, y = 0.35): [number, number] | null => {
        const p = toScreen(vp, [sq.charCodeAt(0) - 97 - 3.5, y, 3.5 - (Number(sq[1]) - 1)]);
        return p ? [p.x * W, p.y * H] : null;
      };
      const a = px("d4", 0);
      const b = px("e4", 0);
      view = { toPx: (sq) => px(sq), squarePx: a && b ? Math.hypot(b[0] - a[0], b[1] - a[1]) : Math.min(W, H) / 10, headlineTop: L.portrait ? L.safe.top + 70 * L.u : 112 * L.u, captionY: captionY(project.video.captionPos, L, H), safe: L.safe };
    }
    // On the 3D boards the move tag sits right above the board: the upper plate goes above the tag instead of under it.
    const tag = !board && !frame.lesson && project.video.movePill ? { top: L.pillY - 48 * L.u, bottom: L.pillY + 78 * L.u } : undefined;
    if (frame.plates) paintNameplates(this.ctx, frame, project, board ?? boardBox(view, W, H), tag);
    // Hook line, word boxes, versus card, laser, close-up, light leak and reaction emoji: the same over every look.
    paintViral(this.ctx, frame, project, this.assets, view);
    // The phone outro: the phone spins in over the dimmed board and leaves the address behind.
    if (frame.scene.phone) paintPhoneOutro(this.ctx, frame.local * (frame.scene.phoneRate ?? 1), project.style.accent, this.assets);
    // Whip blur, RGB split, invert flash and the stamped word go over every look.
    paintImpact(this.ctx, frame, project.style.view === "reel" && project.style.reelLook === "close");
    // Beat sync: the picture kicks on every beat of the own song. Over the impact effects: under an inverted flash its light would turn black.
    if (timeline.grid) paintBeatPulse(this.ctx, timeline.grid, tk);
    grade(this.ctx, project.video.saturation, project.video.contrast);
    this.sceneFx(timeline, tk);
    this.boardMap = view;
    return frame;
  }

  private fxBuffer: HTMLCanvasElement | null = null;
  /** Set while a scene is painted at a higher resolution: the size the canvas goes back to. */
  private restoreSize: [number, number] | null = null;

  /** How much sharper than the canvas the scene at `tk` is painted: its enlargement by clip properties, within what a GL canvas holds. */
  private superScale(timeline: Timeline, tk: number): number {
    let c = timeline.scenes[0];
    for (const s of timeline.scenes) {
      if (s.start > tk) break;
      c = s;
    }
    const fx = c?.scene.fx;
    if (!fx || isNeutral(fx)) return 1;
    const kt = Math.max(0, tk - c.start);
    const s = Math.max(propAt(fx, "scaleX", kt), fx.linked ? 0 : propAt(fx, "scaleY", kt));
    const room = 4096 / Math.max(this.out.width, this.out.height);
    return Math.max(1, Math.min(s, 2.5, room));
  }
  /**
   * The scene's own clip properties (fx/clipFx.ts): its finished picture is taken as a clip and drawn back moved, scaled, rotated,
   * faded and through its effects, over black. Most scenes have none and cost nothing here.
   */
  private sceneFx(timeline: Timeline, tk: number): void {
    const list = timeline.scenes;
    let c = list[0];
    for (const s of list) {
      if (s.start > tk) break;
      c = s;
    }
    const fx = c?.scene.fx;
    if (!fx || isNeutral(fx)) return;
    const buf = (this.fxBuffer ??= document.createElement("canvas"));
    if (buf.width !== this.out.width || buf.height !== this.out.height) {
      buf.width = this.out.width;
      buf.height = this.out.height;
    }
    const bc = buf.getContext("2d")!;
    bc.globalCompositeOperation = "copy";
    bc.drawImage(this.out, 0, 0);
    // Painted at a higher resolution: the canvas goes back to its own size and the sharp copy is drawn into it, scaled.
    if (this.restoreSize) {
      this.setSize(this.restoreSize[0], this.restoreSize[1]);
      this.restoreSize = null;
    }
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, this.out.width, this.out.height);
    ctx.restore();
    drawClip(ctx, buf, fx, Math.max(0, tk - c.start));
  }

  destroy(): void {
    this.orb?.destroy();
  }
}
