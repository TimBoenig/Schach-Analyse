// What a game video adds around the board: the players' name plates (title,
// name, rating and clock, like a tournament broadcast) and the free subtitle
// track under the picture. Drawn last, over every look.
import { BRIDGE_GAP, captionAt } from "./captions";
import { clamp01, fitText, roundRect, SANS, tokens, type Token } from "./draw2d";
import { lessonGeom, PLATE_H } from "./flat";
import { KEY_COLOR_HEX, type StudioProject } from "./model";
import { safeArea } from "./safeZones";
import type { Frame } from "./timeline";
import { t } from "../../i18n";

export interface BoardRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Clocks of White and Black at a scene: the last scene up to it that has them (side lines keep the main line's clocks). */
export function clocksAt(project: StudioProject, index: number): [string, string] | null {
  for (let i = Math.min(index, project.scenes.length - 1); i >= 0; i--) {
    const c = project.scenes[i].clocks;
    if (c) return c;
  }
  return null;
}

/** `clearOf`: the lowest pixel of the move tag above the board; the upper plate moves above the tag when it would overlap it. */
export function paintNameplates(ctx: CanvasRenderingContext2D, frame: Frame, project: StudioProject, board: BoardRect, clearOf?: { bottom: number; top: number }): void {
  const info = project.players;
  if (!project.video.nameplates || !info) return;
  const { width: W, height: H } = ctx.canvas;
  const u = Math.min(W, H) / 1080;
  const ph = PLATE_H * u;
  const gap = 8 * u;
  const bottomSide: "w" | "b" = project.video.perspective === "black" ? "b" : "w";
  const clocks = project.video.clocks ? clocksAt(project, frame.index) : null;
  // The plates fade with the intro card instead of standing over it.
  const alpha = 1 - (frame.card.kind === "intro" ? frame.card.alpha : 0);
  if (alpha <= 0.01) return;
  const plate = (side: "w" | "b", top: number) => {
    const name = side === "w" ? info.white : info.black;
    const elo = side === "w" ? info.whiteElo : info.blackElo;
    const title = side === "w" ? info.whiteTitle : info.blackTitle;
    const clock = clocks ? clocks[side === "w" ? 0 : 1] : "";
    const y = Math.max(0, Math.min(H - ph, top));
    const cy = y + ph / 2;
    let x = board.x;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    // Colour chip: which pieces this player has.
    const chip = ph * 0.52;
    roundRect(ctx, x, cy - chip / 2, chip, chip, 6 * u);
    ctx.fillStyle = side === "w" ? "#f4f2ec" : "#16171b";
    ctx.fill();
    ctx.lineWidth = 2 * u;
    ctx.strokeStyle = "rgba(255,255,255,0.55)";
    ctx.stroke();
    x += chip + 16 * u;
    const size = ph * 0.46;
    const clockW = clock ? ph * 2.3 : 0;
    const room = board.w - (x - board.x) - clockW - 16 * u;
    if (title) {
      ctx.font = `800 ${size * 0.72}px ${SANS}`;
      const tw = ctx.measureText(title).width + 16 * u;
      roundRect(ctx, x, cy - size * 0.58, tw, size * 1.16, 6 * u);
      ctx.fillStyle = project.style.accent;
      ctx.fill();
      ctx.fillStyle = "#0b0c10";
      ctx.fillText(title, x + 8 * u, cy + 1 * u);
      x += tw + 12 * u;
    }
    ctx.font = `700 ${size}px ${SANS}`;
    ctx.fillStyle = "#ffffff";
    const nameText = name || (side === "w" ? t("Weiß") : t("Schwarz"));
    ctx.fillText(nameText, x, cy, Math.max(40 * u, room - (x - board.x - chip - 16 * u) - (elo ? size * 2.6 : 0)));
    x += Math.min(ctx.measureText(nameText).width, room) + 14 * u;
    if (elo && x + size * 2.4 < board.x + board.w - clockW) {
      ctx.font = `500 ${size * 0.86}px ${SANS}`;
      ctx.fillStyle = "rgba(255,255,255,0.62)";
      ctx.fillText(elo, x, cy + 1 * u);
    }
    if (clock) {
      // The clock of the side to move is lit, like on a broadcast.
      const running = frame.toMove === side && frame.card.kind === "none";
      const cw = clockW;
      const cx0 = board.x + board.w - cw;
      roundRect(ctx, cx0, y + ph * 0.1, cw, ph * 0.8, 8 * u);
      ctx.fillStyle = running ? "#f4f2ec" : "rgba(255,255,255,0.1)";
      ctx.fill();
      ctx.font = `700 ${size * 0.92}px ${SANS}`;
      ctx.textAlign = "center";
      ctx.fillStyle = running ? "#101114" : "rgba(255,255,255,0.75)";
      ctx.fillText(clock, cx0 + cw / 2, cy + 1 * u, cw - 12 * u);
    }
    ctx.restore();
  };
  let upper = board.y - ph - gap;
  if (clearOf && upper < clearOf.bottom) upper = clearOf.top - ph - gap;
  plate(bottomSide === "w" ? "b" : "w", upper);
  plate(bottomSide, board.y + board.h + gap);
}

/** Paints the free subtitle line that is on screen at second t. */
export function paintSubtitleTrack(ctx: CanvasRenderingContext2D, frame: Frame, project: StudioProject, tk: number): void {
  const v = project.video;
  if (v.subtitles !== "track") return;
  const cap = captionAt(project.captions, tk, BRIDGE_GAP);
  if (!cap || !cap.text.trim()) return;
  // Neighbouring lines (touching or bridged) hand over without fading: only the ends of a run fade.
  const list = project.captions ?? [];
  const at = list.indexOf(cap);
  const before = list[at - 1];
  const after = list[at + 1];
  const joinedIn = !!before && cap.start - before.end <= BRIDGE_GAP;
  const joinedOut = !!after && after.start - cap.end <= BRIDGE_GAP;
  const { width: W, height: H } = ctx.canvas;
  const u = Math.min(W, H) / 1080;
  const portrait = H > W * 1.2;
  // In a lesson the line stays under the board, clear of the text panel.
  const geom = frame.lesson ? lessonGeom(W, H, frame.lessonKind, false, frame.boardScale) : null;
  const lane = geom ? (frame.lessonKind === "page" ? { x: 0, w: geom.panel.x } : frame.lessonKind === "right" ? { x: 0, w: geom.panel.x } : { x: geom.panel.x + geom.panel.w, w: W - geom.panel.x - geom.panel.w }) : { x: 0, w: W };
  // A phone video keeps the line inside the apps' safe area: above their caption block, left of their buttons.
  const safe = safeArea(W, H, v.safeZone);
  const cx = geom ? geom.board.cx : safe.active ? safe.cx : W / 2;
  const maxW = geom ? Math.min(geom.board.size * 1.05, lane.w - 60 * u) : safe.active ? Math.min(W * 0.84, safe.width - 40 * u) : W * 0.8;
  const base = (portrait ? 54 : 44) * u * v.subSize * project.style.textScale;
  const fit = fitText(ctx, tokens(cap.text.replace(/\|/g, " ")), maxW, 2, base, (sz) => `700 ${sz}px ${SANS}`, (sz) => `800 ${sz}px ${SANS}`, 0.7);
  const lh = fit.size * 1.28;
  const block = fit.lines.length * lh;
  const top = v.subPos === "top" ? (safe.active ? safe.top + 80 * u : 70 * u) : safe.active ? H - block - safe.bottom - 30 * u : H - block - (frame.lesson ? 34 : 64) * u;
  // Short fade at both ends of the line.
  const a = Math.min(joinedIn ? 1 : clamp01((tk - cap.start) / 0.12), joinedOut ? 1 : clamp01((cap.end - tk) / 0.12));
  ctx.save();
  ctx.globalAlpha = a;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  const key = KEY_COLOR_HEX[v.keyColor];
  const widths = fit.lines.map((line) => lineWidth(ctx, line, fit.size));
  if (v.subLook === "bar") {
    ctx.fillStyle = "rgba(8,9,12,0.78)";
    ctx.fillRect(lane.x, top - fit.size * 0.45, lane.w, block + fit.size * 0.9);
  }
  fit.lines.forEach((line, i) => {
    const w = widths[i];
    const y = top + i * lh + lh / 2;
    let x = cx - w / 2;
    if (v.subLook === "box") {
      roundRect(ctx, x - fit.size * 0.45, y - lh / 2, w + fit.size * 0.9, lh, fit.size * 0.22);
      ctx.fillStyle = "rgba(8,9,12,0.74)";
      ctx.fill();
    }
    const space = (ctx.font = `700 ${fit.size}px ${SANS}`, ctx.measureText(" ").width);
    line.forEach((tk2, k) => {
      if (k && !tk2.glue) x += space;
      ctx.font = `${tk2.emph ? 800 : 700} ${fit.size}px ${SANS}`;
      if (v.subLook === "outline") {
        ctx.lineJoin = "round";
        ctx.lineWidth = fit.size * 0.18;
        ctx.strokeStyle = "rgba(0,0,0,0.9)";
        ctx.strokeText(tk2.word, x, y);
      }
      ctx.fillStyle = tk2.emph ? key : "#ffffff";
      ctx.fillText(tk2.word, x, y);
      x += ctx.measureText(tk2.word).width;
    });
  });
  ctx.restore();
}

function lineWidth(ctx: CanvasRenderingContext2D, line: Token[], size: number): number {
  ctx.font = `700 ${size}px ${SANS}`;
  const space = ctx.measureText(" ").width;
  let w = 0;
  line.forEach((tk, k) => {
    if (k && !tk.glue) w += space;
    ctx.font = `${tk.emph ? 800 : 700} ${size}px ${SANS}`;
    w += ctx.measureText(tk.word).width;
  });
  return w;
}
