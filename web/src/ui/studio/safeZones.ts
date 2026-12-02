// Safe zones of the vertical video apps: the strips TikTok, Instagram Reels and
// YouTube Shorts cover with their own interface (status bar and tabs on top,
// name, caption and sound line at the bottom, the like/comment/share column on
// the right). Everything that has to be read (titles, captions, the move tag,
// the brand, the board's right edge) is laid out inside the free rectangle, so
// the video looks the same in the app as in the editor. Pure, tested headless.

/** Which app the layout keeps clear of; "all" is the common safe area of the three, for one video posted everywhere. */
export type SafeTarget = "all" | "tiktok" | "reels" | "shorts";
export const SAFE_TARGETS: SafeTarget[] = ["all", "tiktok", "reels", "shorts"];

/**
 * Covered strips in units of a 1080 x 1920 video. `rightFrom` is where the button column begins (from the top);
 * above it the right side is free. Measured from the apps' own overlays on a 9:16 phone (2025/26 layouts),
 * with a little air so a long caption or a second line of the user name still stays clear.
 */
export interface SafeZone {
  top: number;
  bottom: number;
  left: number;
  right: number;
  rightFrom: number;
}

export const SAFE_ZONES: Record<Exclude<SafeTarget, "all">, SafeZone> = {
  // Status bar + "Following | For You" tabs and the search icon; user name, caption, sound line and the search bar at the foot; avatar, like, comment, save, share.
  tiktok: { top: 150, bottom: 470, left: 60, right: 150, rightFrom: 760 },
  // "Reels" header and camera icon (taller); name, follow, caption, audio line; like, comment, share, more, audio cover sit lower.
  reels: { top: 220, bottom: 510, left: 60, right: 130, rightFrom: 1000 },
  // Search and menu icons; title, channel, subscribe, sound; the column is wider (like, dislike, comment, share, remix).
  shorts: { top: 160, bottom: 490, left: 60, right: 150, rightFrom: 880 },
};

/** The zone of one app, or the strictest of all three for "all". */
export function safeZone(target: SafeTarget): SafeZone {
  if (target !== "all") return SAFE_ZONES[target];
  const zs = Object.values(SAFE_ZONES);
  return {
    top: Math.max(...zs.map((z) => z.top)),
    bottom: Math.max(...zs.map((z) => z.bottom)),
    left: Math.max(...zs.map((z) => z.left)),
    right: Math.max(...zs.map((z) => z.right)),
    rightFrom: Math.min(...zs.map((z) => z.rightFrom)),
  };
}

/** The free area of a picture in pixels. */
export interface SafeArea {
  /** True when the picture is a phone video (9:16) and the apps' overlays apply. */
  active: boolean;
  /** Covered strips in pixels. */
  top: number;
  bottom: number;
  left: number;
  right: number;
  /** Pixel row where the button column starts. */
  rightFrom: number;
  /** Centre and width of the free column below `rightFrom`: captions and the board sit here, clear of the buttons. */
  cx: number;
  width: number;
  /** Centre and height between the top and bottom strips. */
  cy: number;
  height: number;
}

const isPhone = (W: number, H: number) => H / W > 1.4;

/** The free area of a W x H picture; square and wide pictures have no app overlay, only a small edge margin. */
export function safeArea(W: number, H: number, target: SafeTarget = "all"): SafeArea {
  const u = Math.min(W, H) / 1080;
  if (!isPhone(W, H)) {
    const m = 24 * u;
    return { active: false, top: m, bottom: m, left: m, right: m, rightFrom: m, cx: W / 2, width: W - 2 * m, cy: H / 2, height: H - 2 * m };
  }
  const z = safeZone(target);
  // Zones are given for 1080 x 1920; a taller phone picture keeps the strips at the same size (the apps' buttons do not grow).
  const top = z.top * u;
  const bottom = z.bottom * u;
  const left = z.left * u;
  const right = z.right * u;
  return { active: true, top, bottom, left, right, rightFrom: z.rightFrom * u, cx: (left + W - right) / 2, width: W - left - right, cy: (top + H - bottom) / 2, height: H - top - bottom };
}

/** Is a box (pixels) fully inside the free area? Used by tests and the editor's warning. */
export function insideSafe(area: SafeArea, W: number, H: number, box: { x: number; y: number; w: number; h: number }): boolean {
  if (box.y < area.top - 0.5 || box.y + box.h > H - area.bottom + 0.5) return false;
  if (box.x < area.left - 0.5) return false;
  const rightLimit = box.y + box.h > area.rightFrom ? W - area.right : W - area.left;
  return box.x + box.w <= rightLimit + 0.5;
}

const ZONE_COLOUR: Record<Exclude<SafeTarget, "all">, string> = { tiktok: "#ff4f7b", reels: "#ffb84d", shorts: "#4da3ff" };

/**
 * Editor-only guide: the covered strips dimmed, a sketch of the app's buttons in them, and the free area outlined.
 * For "all" each app gets its own coloured outline, so one sees which app is the tight one on each side.
 */
export function paintSafeGuide(ctx: CanvasRenderingContext2D, W: number, H: number, target: SafeTarget, label: string): void {
  if (!isPhone(W, H)) return;
  const u = Math.min(W, H) / 1080;
  const a = safeArea(W, H, target);
  ctx.save();
  // Dimmed strips.
  ctx.fillStyle = "rgba(10,10,14,0.42)";
  ctx.fillRect(0, 0, W, a.top);
  ctx.fillRect(0, H - a.bottom, W, a.bottom);
  ctx.fillRect(W - a.right, a.rightFrom, a.right, H - a.bottom - a.rightFrom);
  ctx.fillRect(0, a.top, a.left, H - a.top - a.bottom);

  // A sketch of the interface: tab pills on top, the button column, name and caption lines at the bottom.
  ctx.fillStyle = "rgba(255,255,255,0.32)";
  const pill = (x: number, y: number, w: number, h: number) => {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, h / 2);
    ctx.fill();
  };
  pill(W / 2 - 170 * u, a.top * 0.55, 150 * u, 22 * u);
  pill(W / 2 + 20 * u, a.top * 0.55, 150 * u, 22 * u);
  ctx.beginPath();
  ctx.arc(W - 70 * u, a.top * 0.62, 20 * u, 0, Math.PI * 2);
  ctx.fill();
  const colX = W - a.right / 2;
  const colTop = a.rightFrom + 40 * u;
  const colBottom = H - a.bottom - 20 * u;
  const n = 5;
  const step = Math.min(150 * u, (colBottom - colTop) / n);
  for (let i = 0; i < n; i++) {
    ctx.beginPath();
    ctx.arc(colX, colTop + step * (i + 0.5), (i === 0 ? 40 : 32) * u, 0, Math.PI * 2);
    ctx.fill();
  }
  const by = H - a.bottom + 60 * u;
  pill(a.left, by, 300 * u, 30 * u);
  pill(a.left, by + 56 * u, 640 * u, 24 * u);
  pill(a.left, by + 100 * u, 520 * u, 24 * u);
  pill(a.left, by + 160 * u, 380 * u, 24 * u);

  // The free area.
  const outline = (z: SafeArea, colour: string, dash: number[]) => {
    ctx.strokeStyle = colour;
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(z.left, z.top);
    ctx.lineTo(W - z.left, z.top);
    ctx.lineTo(W - z.left, z.rightFrom);
    ctx.lineTo(W - z.right, z.rightFrom);
    ctx.lineTo(W - z.right, H - z.bottom);
    ctx.lineTo(z.left, H - z.bottom);
    ctx.closePath();
    ctx.stroke();
  };
  ctx.lineWidth = 3 * u;
  if (target === "all") {
    for (const k of Object.keys(SAFE_ZONES) as Exclude<SafeTarget, "all">[]) outline(safeArea(W, H, k), ZONE_COLOUR[k], [10 * u, 10 * u]);
  }
  outline(a, target === "all" ? "rgba(120,255,190,0.95)" : ZONE_COLOUR[target], []);

  ctx.setLineDash([]);
  ctx.font = `700 ${24 * u}px -apple-system, "Segoe UI", sans-serif`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(255,255,255,0.92)";
  ctx.shadowColor = "rgba(0,0,0,0.8)";
  ctx.shadowBlur = 6 * u;
  // In the dimmed strip under the free area, so it never covers the video's own captions.
  ctx.fillText(label, a.left + 12 * u, H - a.bottom + 22 * u);
  ctx.restore();
}
