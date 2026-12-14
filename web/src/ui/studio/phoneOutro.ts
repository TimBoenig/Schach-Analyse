// The phone outro: a phone rises out of the bottom edge spinning, settles with the site on its screen (Lucena, the search field, a
// statistic card, "Free"), floats in front of the dimmed board, then spins away again and leaves the address behind on the board.
// Everything is drawn from the scene's own seconds (`age`): a small 3D transform of a 2D texture (triangle mesh, affine per
// triangle), no WebGL, so it works in the preview, in the fast export and in the tests alike. The statistic card carries its
// "Example data" tag: it shows how the site presents a number and never claims real figures.
import { BRAND, BRAND_DOMAIN } from "../../brand";
import { EN } from "../../i18n/enAll";
import { fill } from "../../i18n";
import { clamp01, easeOut, rgba, roundRect, SANS, SERIF } from "./draw2d";

/** Seconds the phone outro lasts: rise, float, leave, address. */
export const PHONE_SECONDS = 6.6;
const RISE_START = 0.25;
const RISE_END = 1.85;
const LEAVE_START = 4.7;
const LEAVE_END = 5.6;

// Closing clips are always English (Tim, 2026-12-09), like endClip.ts.
const tr = (_l: "en", de: string): string => fill(EN[de] ?? de, {});

/** Lengths of the phone animation the editor offers: the rate speeds the whole thing up (shorter fade-in and leave). */
export const PHONE_RATES: readonly number[] = [1, 1.6, 2.2];
/** Seconds a scene with this phone speed needs. */
export const phoneSeconds = (rate = 1): number => Math.round((PHONE_SECONDS / Math.max(1, rate)) * 10) / 10;

/** Phone in its own units (a 300 x 620 body); the screen texture is drawn in these too. */
const PW = 300;
const PH = 620;
const BEZEL = 11;
const RADIUS = 46;
const DEPTH = 15;
const TEX = 2.4;

const deg = (d: number) => (d * Math.PI) / 180;
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const smooth = (k: number) => clamp01(k) * clamp01(k) * (3 - 2 * clamp01(k));

export interface PhonePose {
  /** Turn around the vertical axis, degrees (0 = screen towards the viewer). */
  ry: number;
  /** Leaning back / forward, degrees. */
  rx: number;
  /** Roll in the picture plane, degrees. */
  rz: number;
  /** Centre of the phone as fractions of the picture (0.5 = middle). */
  cx: number;
  cy: number;
  /** Size relative to the full phone height share. */
  scale: number;
  /** 0 = not on screen, 1 = fully there. */
  presence: number;
}

/** Where the phone is at `age` seconds: spinning in from below, floating, spinning out below. Pure, tested. */
export function phonePose(age: number): PhonePose {
  const rise = clamp01((age - RISE_START) / (RISE_END - RISE_START));
  const leave = clamp01((age - LEAVE_START) / (LEAVE_END - LEAVE_START));
  const float = Math.max(0, age - RISE_END);
  // Rise: out of the bottom edge, a spin and a half that slows down, settling with a small overshoot.
  const settle = 1 - Math.pow(1 - rise, 3);
  const bounce = rise < 1 ? 0 : Math.exp(-float * 3.2) * Math.sin(float * 9) * 0.012;
  let ry = lerp(330, -15, settle) + Math.sin(float * 1.25) * 9;
  let rx = lerp(24, 7, settle) + Math.sin(float * 0.9 + 1) * 2;
  let rz = lerp(-14, 0, settle) + Math.sin(float * 0.7) * 1.2;
  let cy = lerp(1.5, 0.5, settle) + bounce + Math.sin(float * 1.6) * 0.008;
  // A slow push-in while it floats: the camera keeps coming closer.
  let scale = lerp(0.8, 1, settle) + Math.min(float, 2.8) * 0.022;
  const cx = 0.5;
  // Leave: the mirror of the rise, quicker and accelerating (ease-in).
  if (leave > 0) {
    const go = leave * leave * leave;
    ry += go * 300;
    rx += go * 18;
    rz += go * 12;
    cy += go * 0.85;
    scale -= go * 0.2;
  }
  const presence = rise <= 0 || leave >= 1 ? 0 : 1;
  return { ry, rx, rz, cx, cy, scale, presence };
}

type V3 = [number, number, number];

/** A point of the phone in its units (z = 0 front glass, z < 0 towards the back) on its way to the picture. */
function transform(p: PhonePose, W: number, H: number, v: V3): { x: number; y: number; z: number } {
  const ph = Math.min(H * 0.66, ((W * 0.6) / PW) * PH) * p.scale;
  const s = ph / PH;
  const ry = deg(p.ry);
  const rx = deg(p.rx);
  const rz = deg(p.rz);
  let [x, y, z] = v;
  z += DEPTH / 2;
  const x1 = x * Math.cos(ry) + z * Math.sin(ry);
  const z1 = -x * Math.sin(ry) + z * Math.cos(ry);
  const y2 = y * Math.cos(rx) - z1 * Math.sin(rx);
  const z2 = y * Math.sin(rx) + z1 * Math.cos(rx);
  const x3 = x1 * Math.cos(rz) - y2 * Math.sin(rz);
  const y3 = x1 * Math.sin(rz) + y2 * Math.cos(rz);
  const D = 1150;
  const f = D / (D - z2);
  x = x3 * f;
  y = y3 * f;
  return { x: p.cx * W + x * s, y: p.cy * H + y * s, z: z2 };
}

/** The outline of a rounded rectangle as points (for sides and clipping). */
function outline(w: number, h: number, r: number, step = 7): [number, number][] {
  const pts: [number, number][] = [];
  const corners: [number, number, number][] = [
    [w / 2 - r, -h / 2 + r, -90],
    [w / 2 - r, h / 2 - r, 0],
    [-w / 2 + r, h / 2 - r, 90],
    [-w / 2 + r, -h / 2 + r, 180],
  ];
  for (const [cx, cy, a0] of corners) for (let i = 0; i <= step; i++) pts.push([cx + r * Math.cos(deg(a0 + (90 * i) / step)), cy + r * Math.sin(deg(a0 + (90 * i) / step))]);
  return pts;
}

let frontTex: HTMLCanvasElement | null = null;
let backTex: HTMLCanvasElement | null = null;
const canvasOf = (c: HTMLCanvasElement | null): HTMLCanvasElement => {
  const k = c ?? document.createElement("canvas");
  if (k.width !== Math.round(PW * TEX)) {
    k.width = Math.round(PW * TEX);
    k.height = Math.round(PH * TEX);
  }
  return k;
};

/** Draws the image `src` (the rectangle sx..) onto the triangle d0 d1 d2 with an affine map from s0 s1 s2. */
function triangle(ctx: CanvasRenderingContext2D, img: CanvasImageSource, s: [number, number][], d: [number, number][]): void {
  const [[sx0, sy0], [sx1, sy1], [sx2, sy2]] = s;
  const [[dx0, dy0], [dx1, dy1], [dx2, dy2]] = d;
  const det = sx0 * (sy1 - sy2) + sx1 * (sy2 - sy0) + sx2 * (sy0 - sy1);
  if (Math.abs(det) < 1e-9) return;
  const a = (dx0 * (sy1 - sy2) + dx1 * (sy2 - sy0) + dx2 * (sy0 - sy1)) / det;
  const b = (dy0 * (sy1 - sy2) + dy1 * (sy2 - sy0) + dy2 * (sy0 - sy1)) / det;
  const c = (dx0 * (sx2 - sx1) + dx1 * (sx0 - sx2) + dx2 * (sx1 - sx0)) / det;
  const dd = (dy0 * (sx2 - sx1) + dy1 * (sx0 - sx2) + dy2 * (sx1 - sx0)) / det;
  const e = (dx0 * (sx1 * sy2 - sx2 * sy1) + dx1 * (sx2 * sy0 - sx0 * sy2) + dx2 * (sx0 * sy1 - sx1 * sy0)) / det;
  const f = (dy0 * (sx1 * sy2 - sx2 * sy1) + dy1 * (sx2 * sy0 - sx0 * sy2) + dy2 * (sx0 * sy1 - sx1 * sy0)) / det;
  // The triangle is grown by half a pixel so neighbouring triangles leave no hairline gaps.
  const mx = (dx0 + dx1 + dx2) / 3;
  const my = (dy0 + dy1 + dy2) / 3;
  const grow = (x: number, y: number): [number, number] => {
    const l = Math.hypot(x - mx, y - my) || 1;
    return [x + ((x - mx) / l) * 0.7, y + ((y - my) / l) * 0.7];
  };
  ctx.save();
  ctx.beginPath();
  const g = d.map(([x, y]) => grow(x, y));
  ctx.moveTo(g[0][0], g[0][1]);
  ctx.lineTo(g[1][0], g[1][1]);
  ctx.lineTo(g[2][0], g[2][1]);
  ctx.closePath();
  ctx.clip();
  ctx.setTransform(a, b, c, dd, e, f);
  ctx.drawImage(img, 0, 0);
  ctx.restore();
}

/** The texture laid over the model as a grid of triangles; `mirror` for the back, seen from behind. */
function drawFace(ctx: CanvasRenderingContext2D, tex: HTMLCanvasElement, p: PhonePose, W: number, H: number, z: number, mirror: boolean): [number, number][] {
  const COLS = 14;
  const ROWS = 26;
  const base = ctx.getTransform();
  const grid: { x: number; y: number }[][] = [];
  for (let j = 0; j <= ROWS; j++) {
    const row: { x: number; y: number }[] = [];
    for (let i = 0; i <= COLS; i++) row.push(transform(p, W, H, [(i / COLS - 0.5) * PW, (j / ROWS - 0.5) * PH, z]));
    grid.push(row);
  }
  const tw = tex.width;
  const th = tex.height;
  for (let j = 0; j < ROWS; j++) {
    for (let i = 0; i < COLS; i++) {
      const u0 = mirror ? COLS - i : i;
      const u1 = mirror ? COLS - i - 1 : i + 1;
      const s: [number, number][] = [
        [(u0 / COLS) * tw, (j / ROWS) * th],
        [(u1 / COLS) * tw, (j / ROWS) * th],
        [(u1 / COLS) * tw, ((j + 1) / ROWS) * th],
        [(u0 / COLS) * tw, ((j + 1) / ROWS) * th],
      ];
      const q = [grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]].map((v) => [v.x, v.y] as [number, number]);
      ctx.setTransform(base);
      triangle(ctx, tex, [s[0], s[1], s[2]], [q[0], q[1], q[2]]);
      ctx.setTransform(base);
      triangle(ctx, tex, [s[0], s[2], s[3]], [q[0], q[2], q[3]]);
    }
  }
  ctx.setTransform(base);
  return [grid[0][0], grid[0][COLS], grid[ROWS][COLS], grid[ROWS][0]].map((v) => [v.x, v.y] as [number, number]);
}

interface ScreenCtx {
  logo: HTMLImageElement | null;
  accent: string;
}

/** The phone's front: bezel, island, and the site's start screen animated from `t` (seconds since it lit up). */
function paintFront(tex: HTMLCanvasElement, t: number, sc: ScreenCtx): void {
  const g = tex.getContext("2d")!;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, tex.width, tex.height);
  g.scale(TEX, TEX);
  // Body: titanium frame, then the black glass bezel.
  const body = g.createLinearGradient(0, 0, PW, PH);
  body.addColorStop(0, "#9aa0ad");
  body.addColorStop(0.5, "#5d6370");
  body.addColorStop(1, "#8b91a0");
  roundRect(g, 0, 0, PW, PH, RADIUS);
  g.fillStyle = body;
  g.fill();
  roundRect(g, 3, 3, PW - 6, PH - 6, RADIUS - 3);
  g.fillStyle = "#06070a";
  g.fill();
  const sx = BEZEL;
  const sy = BEZEL;
  const sw = PW - BEZEL * 2;
  const sh = PH - BEZEL * 2;
  const sr = RADIUS - BEZEL + 2;
  g.save();
  roundRect(g, sx, sy, sw, sh, sr);
  g.clip();
  g.translate(sx, sy);
  screen(g, sw, sh, t, sc);
  g.restore();
  // Dynamic island.
  roundRect(g, PW / 2 - 40, sy + 8, 80, 23, 11.5);
  g.fillStyle = "#020203";
  g.fill();
  g.beginPath();
  g.arc(PW / 2 + 26, sy + 19.5, 4, 0, Math.PI * 2);
  g.fillStyle = "#10131c";
  g.fill();
}

/** The back: dark glass, a camera plate and the logo. */
function paintBack(tex: HTMLCanvasElement, sc: ScreenCtx): void {
  const g = tex.getContext("2d")!;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, tex.width, tex.height);
  g.scale(TEX, TEX);
  const body = g.createLinearGradient(0, 0, PW, PH);
  body.addColorStop(0, "#3a3f4b");
  body.addColorStop(0.5, "#14161c");
  body.addColorStop(1, "#303541");
  roundRect(g, 0, 0, PW, PH, RADIUS);
  g.fillStyle = body;
  g.fill();
  roundRect(g, 22, 22, 104, 104, 26);
  g.fillStyle = "#0b0c10";
  g.fill();
  g.strokeStyle = "#6b7180";
  g.lineWidth = 2;
  g.stroke();
  for (const [x, y] of [[50, 50], [98, 50], [74, 98]] as const) {
    g.beginPath();
    g.arc(x, y, 18, 0, Math.PI * 2);
    g.fillStyle = "#05060a";
    g.fill();
    g.strokeStyle = "#7d8494";
    g.stroke();
    g.beginPath();
    g.arc(x, y, 8, 0, Math.PI * 2);
    g.fillStyle = rgba(sc.accent, 0.5);
    g.fill();
  }
  if (sc.logo) g.drawImage(sc.logo, PW / 2 - 28, PH / 2 - 28, 56, 56);
  g.fillStyle = "rgba(255,255,255,0.55)";
  g.font = `700 15px ${SANS}`;
  g.textAlign = "center";
  g.fillText(BRAND, PW / 2, PH / 2 + 56);
}

/** The site on the screen. `t` = seconds since the phone started to light up. */
function screen(g: CanvasRenderingContext2D, w: number, h: number, t: number, sc: ScreenCtx): void {
  const bg = g.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, "#0d1020");
  bg.addColorStop(1, "#080a12");
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  const glow = g.createRadialGradient(w / 2, 150, 10, w / 2, 150, 190);
  glow.addColorStop(0, rgba(sc.accent, 0.28));
  glow.addColorStop(1, rgba(sc.accent, 0));
  g.fillStyle = glow;
  g.fillRect(0, 0, w, h);
  const lit = smooth(t / 0.5);
  g.globalAlpha = lit;
  // Status bar.
  g.fillStyle = "#fff";
  g.font = `700 11px ${SANS}`;
  g.textAlign = "left";
  g.fillText("9:41", 22, 24);
  roundRect(g, w - 40, 15, 20, 9, 3);
  g.fillStyle = "rgba(255,255,255,0.85)";
  g.fill();
  // Brand row.
  const rowY = 58;
  if (sc.logo) g.drawImage(sc.logo, 20, rowY - 14, 22, 22);
  g.fillStyle = "#fff";
  g.font = `800 15px ${SANS}`;
  g.textAlign = "left";
  g.fillText(BRAND, 48, rowY + 2);
  // Lucena: a glowing orb that breathes and blinks.
  const bob = Math.sin(t * 2.2) * 3;
  const oy = 128 + bob;
  const orb = g.createRadialGradient(w / 2 - 10, oy - 12, 4, w / 2, oy, 40);
  orb.addColorStop(0, "#ffffff");
  orb.addColorStop(0.35, rgba(sc.accent, 0.95));
  orb.addColorStop(1, rgba(sc.accent, 0.25));
  g.beginPath();
  g.arc(w / 2, oy, 36 + Math.sin(t * 3) * 1.2, 0, Math.PI * 2);
  g.fillStyle = orb;
  g.shadowColor = rgba(sc.accent, 0.8);
  g.shadowBlur = 26;
  g.fill();
  g.shadowBlur = 0;
  const blink = t % 3.1 > 3 ? 0.15 : 1;
  g.fillStyle = "#0b0d16";
  for (const dx of [-11, 11]) {
    g.beginPath();
    g.ellipse(w / 2 + dx, oy - 2, 4.2, 6 * blink, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = "rgba(255,255,255,0.6)";
  g.font = `600 10px ${SANS}`;
  g.textAlign = "center";
  g.fillText("Lucena", w / 2, oy + 56);
  // Headline.
  g.fillStyle = "#fff";
  g.font = `400 27px ${SERIF}`;
  g.fillText(tr("en", "Kostenlose Schachanalyse"), w / 2, 232);
  g.fillStyle = "rgba(255,255,255,0.62)";
  g.font = `500 11.5px ${SANS}`;
  g.fillText(tr("en", "Jede Partie, jeder Zug, ohne Limit."), w / 2, 252);
  // Search field with the typed address.
  const typed = BRAND_DOMAIN.slice(0, Math.max(0, Math.floor((t - 0.7) * 16)));
  const fy = 274;
  roundRect(g, 20, fy, w - 40, 38, 19);
  g.fillStyle = "rgba(255,255,255,0.09)";
  g.fill();
  g.strokeStyle = rgba(sc.accent, 0.7);
  g.lineWidth = 1.5;
  g.stroke();
  g.textAlign = "left";
  g.fillStyle = typed ? "#fff" : "rgba(255,255,255,0.4)";
  g.font = `600 13px ${SANS}`;
  const label = typed || tr("en", "Dein Name");
  g.fillText(label, 36, fy + 24);
  if (Math.floor(t * 2.4) % 2 === 0 && t < 2.6) {
    const cw = g.measureText(typed).width;
    g.fillStyle = sc.accent;
    g.fillRect(36 + cw + 2, fy + 11, 1.6, 17);
  }
  // Call button pulses once the field is filled.
  const by = fy + 50;
  const pulse = t > 2 ? 1 + Math.sin((t - 2) * 5) * 0.025 : 1;
  g.save();
  g.translate(w / 2, by + 19);
  g.scale(pulse, pulse);
  roundRect(g, -(w - 40) / 2, -19, w - 40, 38, 19);
  g.fillStyle = sc.accent;
  g.shadowColor = rgba(sc.accent, 0.7);
  g.shadowBlur = t > 2 ? 16 : 0;
  g.fill();
  g.shadowBlur = 0;
  g.fillStyle = "#0a0c14";
  g.font = `800 13.5px ${SANS}`;
  g.textAlign = "center";
  g.fillText(tr("en", "Jetzt gratis ausprobieren"), 0, 5);
  g.restore();
  // The statistic card slides up: an accuracy ring counting up and three bars.
  const card = easeOut((t - 1.3) / 0.8);
  const cy = 372 + (1 - card) * 60;
  g.globalAlpha = lit * card;
  roundRect(g, 18, cy, w - 36, 156, 18);
  g.fillStyle = "rgba(255,255,255,0.07)";
  g.fill();
  const ringT = clamp01((t - 1.6) / 1.4);
  const val = Math.round(74 * easeOut(ringT));
  g.lineWidth = 8;
  g.lineCap = "round";
  g.strokeStyle = "rgba(255,255,255,0.12)";
  g.beginPath();
  g.arc(64, cy + 66, 30, 0, Math.PI * 2);
  g.stroke();
  g.strokeStyle = sc.accent;
  g.beginPath();
  g.arc(64, cy + 66, 30, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (val / 100));
  g.stroke();
  g.fillStyle = "#fff";
  g.font = `800 19px ${SANS}`;
  g.textAlign = "center";
  g.fillText(`${val}%`, 64, cy + 73);
  g.fillStyle = "rgba(255,255,255,0.6)";
  g.font = `600 9.5px ${SANS}`;
  g.fillText(tr("en", "Genauigkeit"), 64, cy + 112);
  const rows: [string, number][] = [
    [tr("en", "!Gabeln übersehen | 38%").split(" | ")[0].replace("!", ""), 38],
    [tr("en", "Figuren einstellen | 27%").split(" | ")[0], 27],
    [tr("en", "Zu spät rochiert | 19%").split(" | ")[0], 19],
  ];
  rows.forEach(([name, v], i) => {
    const ry = cy + 34 + i * 30;
    g.textAlign = "left";
    g.fillStyle = "rgba(255,255,255,0.78)";
    g.font = `600 9.5px ${SANS}`;
    g.fillText(name, 112, ry);
    roundRect(g, 112, ry + 5, w - 148, 6, 3);
    g.fillStyle = "rgba(255,255,255,0.12)";
    g.fill();
    const grow = easeOut((t - 1.8 - i * 0.15) / 0.8);
    roundRect(g, 112, ry + 5, Math.max(6, (w - 148) * (v / 60) * grow), 6, 3);
    g.fillStyle = i === 0 ? "#ef5b4c" : sc.accent;
    g.fill();
  });
  g.fillStyle = "rgba(255,255,255,0.4)";
  g.font = `600 8.5px ${SANS}`;
  g.textAlign = "right";
  g.fillText(tr("en", "Beispieldaten"), w - 30, cy + 146);
  // Chips at the foot.
  g.globalAlpha = lit * smooth((t - 2.2) / 0.5);
  const chips = [tr("en", "Gratis"), tr("en", "Ohne Anmeldung"), tr("en", "Im Browser")];
  g.font = `700 9.5px ${SANS}`;
  const cw = chips.map((c) => g.measureText(c).width + 18);
  let x = (w - cw.reduce((a, b) => a + b, 0) - 8 * (chips.length - 1)) / 2;
  chips.forEach((c, i) => {
    roundRect(g, x, h - 64, cw[i], 22, 11);
    g.fillStyle = rgba(sc.accent, 0.2);
    g.fill();
    g.fillStyle = "#fff";
    g.textAlign = "center";
    g.fillText(c, x + cw[i] / 2, h - 49);
    x += cw[i] + 8;
  });
  // Home bar.
  g.globalAlpha = 1;
  roundRect(g, w / 2 - 46, h - 14, 92, 4, 2);
  g.fillStyle = "rgba(255,255,255,0.55)";
  g.fill();
  g.globalAlpha = 1;
}

/** Sparks that burst from the phone as it lands (seeded, so every frame is the same for the same age). */
function sparks(ctx: CanvasRenderingContext2D, age: number, cx: number, cy: number, u: number, accent: string): void {
  const k = (age - RISE_END + 0.12) / 1.1;
  if (k <= 0 || k >= 1) return;
  for (let i = 0; i < 34; i++) {
    const a = (i / 34) * Math.PI * 2 + (i % 3) * 0.3;
    const sp = (0.55 + ((i * 37) % 10) / 10) * 520 * u;
    const d = easeOut(k) * sp;
    const x = cx + Math.cos(a) * d;
    const y = cy + Math.sin(a) * d * 0.8;
    ctx.globalAlpha = (1 - k) * 0.9;
    ctx.fillStyle = i % 4 === 0 ? "#ffffff" : accent;
    ctx.beginPath();
    ctx.arc(x, y, (2.6 + (i % 4)) * u * (1 - k * 0.6), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

export interface PhoneAssets {
  logo: HTMLImageElement | null;
}

/**
 * Paints the phone outro over the board for a scene `age` seconds into it. The board stays visible behind: it is dimmed while the phone
 * is there and the address stays on it afterwards.
 */
export function paintPhoneOutro(ctx: CanvasRenderingContext2D, age: number, accent: string, assets: PhoneAssets): void {
  const { width: W, height: H } = ctx.canvas;
  const u = Math.min(W, H) / 1080;
  const pose = phonePose(age);
  const showing = clamp01((age - 0.05) / 0.6) * (1 - smooth((age - LEAVE_END + 0.2) / 0.6) * 0.65);
  // Dim the board and add a soft glow: the phone is the picture, the board its stage.
  ctx.save();
  ctx.fillStyle = `rgba(4,5,10,${0.55 * showing})`;
  ctx.fillRect(0, 0, W, H);
  const halo = ctx.createRadialGradient(W / 2, H * 0.5, 10, W / 2, H * 0.5, Math.max(W, H) * 0.55);
  halo.addColorStop(0, rgba(accent, 0.34 * showing * pose.presence));
  halo.addColorStop(1, rgba(accent, 0));
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();

  if (pose.presence > 0) {
    const sc: ScreenCtx = { logo: assets.logo, accent };
    // Floor shadow under the phone.
    ctx.save();
    ctx.globalAlpha = 0.45 * clamp01(pose.cy < 0.9 ? 1 : 0);
    const sh = ctx.createRadialGradient(W / 2, H * (pose.cy + 0.36), 4, W / 2, H * (pose.cy + 0.36), W * 0.32 * pose.scale);
    sh.addColorStop(0, "rgba(0,0,0,0.8)");
    sh.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = sh;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
    // Sides: the silhouette stacked through the depth, far to near.
    const out = outline(PW, PH, RADIUS);
    const layers = 9;
    const items = Array.from({ length: layers + 1 }, (_, i) => {
      const z = -DEPTH + (DEPTH * i) / layers;
      const pts = out.map(([x, y]) => transform(pose, W, H, [x, y, z]));
      return { z, pts, depth: pts.reduce((a, p) => a + p.z, 0) / pts.length, i };
    }).sort((a, b) => a.depth - b.depth);
    for (const l of items) {
      ctx.beginPath();
      l.pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.closePath();
      const tone = 70 + Math.round(40 * Math.abs(Math.sin(l.i * 0.7 + pose.ry / 40)));
      ctx.fillStyle = `rgb(${tone},${tone + 4},${tone + 14})`;
      ctx.fill();
      ctx.strokeStyle = "rgba(210,216,230,0.55)";
      ctx.lineWidth = Math.max(1, 1.2 * u);
      ctx.stroke();
    }
    // The face that looks at the viewer.
    frontTex = canvasOf(frontTex);
    backTex = canvasOf(backTex);
    const frontOn = transform(pose, W, H, [0, 0, 0]).z > transform(pose, W, H, [0, 0, -DEPTH]).z;
    const faceZ = frontOn ? 0 : -DEPTH;
    const quad = outline(PW, PH, RADIUS).map(([x, y]) => {
      const q = transform(pose, W, H, [x, y, faceZ]);
      return [q.x, q.y] as [number, number];
    });
    if (frontOn) {
      paintFront(frontTex, Math.max(0, age - 1.1), sc);
      drawFace(ctx, frontTex, pose, W, H, 0, false);
    } else {
      paintBack(backTex, sc);
      drawFace(ctx, backTex, pose, W, H, -DEPTH, true);
    }
    // A band of light sweeps over the glass as it turns.
    ctx.save();
    ctx.beginPath();
    quad.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.clip();
    const sweep = (((pose.ry + (frontOn ? 0 : 180)) % 360) + 360) % 360;
    const pos = (sweep / 360 + age * 0.12) % 1;
    const bx = W * (0.15 + pos * 0.7);
    const band = ctx.createLinearGradient(bx - W * 0.2, 0, bx + W * 0.2, H * 0.3);
    band.addColorStop(0, "rgba(255,255,255,0)");
    band.addColorStop(0.5, "rgba(255,255,255,0.16)");
    band.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = band;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
    sparks(ctx, age, W / 2, H * 0.5, u, accent);
  }

  // After it left: the address stays on the board.
  const tag = smooth((age - LEAVE_END + 0.15) / 0.5);
  if (tag > 0.01) {
    ctx.save();
    ctx.globalAlpha = tag;
    const y = H * 0.5 + (1 - tag) * 30 * u;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.shadowColor = "rgba(0,0,0,0.65)";
    ctx.shadowBlur = 28 * u;
    ctx.fillStyle = "#fff";
    ctx.font = `400 ${Math.round(92 * u)}px ${SERIF}`;
    ctx.fillText(BRAND_DOMAIN, W / 2, y);
    ctx.shadowBlur = 0;
    ctx.fillStyle = "rgba(255,255,255,0.82)";
    ctx.font = `700 ${Math.round(38 * u)}px ${SANS}`;
    ctx.fillText(tr("en", "Kostenlose Schachanalyse"), W / 2, y + 86 * u);
    ctx.restore();
  }
}
