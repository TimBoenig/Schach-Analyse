// The report's summary as a picture to post: 1080 × 1920 (story format),
// drawn on a canvas with the site's own font, so no screenshot library is
// needed. Shared through the system sheet where the browser can share files,
// otherwise downloaded.
import { BRAND, BRAND_DOMAIN, FILE_PREFIX } from "../../brand";
import type { OutroSlide } from "../../domain/profile/wrapped";
import { dec, locale, t } from "../../i18n";
import { MOTIF_LABELS } from "../moves/motifs";
import { legendPiece } from "./pictures";

const W = 1080;
const H = 1920;

const de = (v: number, digits = 1) => v.toFixed(digits).replace(".", dec());
const int = (v: number) => Math.round(v).toLocaleString(locale());
const signed = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : "±"}${Math.abs(Math.round(v))}`;

export function font(weight: number, size: number): string {
  return `${weight} ${size}px Geist, -apple-system, "Segoe UI", sans-serif`;
}

/** Shrinks the font until the text fits the width. */
export function fit(ctx: CanvasRenderingContext2D, text: string, weight: number, size: number, maxW: number): number {
  let s = size;
  ctx.font = font(weight, s);
  while (s > 24 && ctx.measureText(text).width > maxW) {
    s -= 4;
    ctx.font = font(weight, s);
  }
  return s;
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Pictures for the card: the player's chess.com picture (URL). The twin gets a style piece, never a portrait. */
export interface CardPictures {
  me: string | null;
}

/** Loads a picture for the canvas; null when it fails or takes too long (the card is drawn without it). */
function loadImage(src: string | null): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    // chess.com's image host answers with CORS headers, so the canvas stays exportable.
    img.crossOrigin = "anonymous";
    const timer = window.setTimeout(() => resolve(null), 4000);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = src;
  });
}

function drawPiece(ctx: CanvasRenderingContext2D, piece: string, cx: number, cy: number, r: number) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255,255,255,0.12)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.9)";
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = "#ffffff";
  ctx.font = `${Math.round(r * 1.3)}px serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(piece, cx, cy + r * 0.06);
  ctx.restore();
}

function drawFace(ctx: CanvasRenderingContext2D, img: HTMLImageElement, cx: number, cy: number, r: number) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r + 6, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255,255,255,0.9)";
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  const side = Math.min(img.naturalWidth, img.naturalHeight);
  ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, cx - r, cy - r, 2 * r, 2 * r);
  ctx.restore();
}

export async function drawShareCard(s: OutroSlide, name: string, pics: CardPictures = { me: null }): Promise<HTMLCanvasElement> {
  try {
    await document.fonts?.ready;
  } catch {
    // Without the font API the system font draws the card.
  }
  const meImg = await loadImage(pics.me);
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;

  // Night background with the two Lucena colours as light from the corners.
  ctx.fillStyle = "#07080d";
  ctx.fillRect(0, 0, W, H);
  const glow = (x: number, y: number, r: number, c: string) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, c);
    g.addColorStop(1, "rgba(7,8,13,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  };
  glow(140, 180, 900, "rgba(111,127,255,0.55)");
  glow(1000, 1250, 900, "rgba(63,210,234,0.32)");
  glow(300, 1800, 700, "rgba(160,110,255,0.28)");

  const x0 = 90;
  const inner = W - 2 * x0;
  ctx.textBaseline = "alphabetic";

  // Brand and period.
  ctx.fillStyle = "rgba(255,255,255,0.86)";
  ctx.font = font(650, 40);
  ctx.fillText(BRAND, x0, 150);
  ctx.textAlign = "right";
  ctx.fillStyle = "rgba(255,255,255,0.6)";
  ctx.fillText(s.title, W - x0, 150);
  ctx.textAlign = "left";

  ctx.fillStyle = "rgba(255,255,255,0.62)";
  ctx.font = font(560, 44);
  ctx.fillText(t("Spielerbericht von {name}", { name }), x0, 320);
  if (meImg) drawFace(ctx, meImg, W - x0 - 80, 290, 80);

  // The style as the headline, in the Lucena gradient.
  const style = s.style ?? t("Schachspieler");
  const size = fit(ctx, style, 760, 150, inner);
  const grad = ctx.createLinearGradient(x0, 0, x0 + inner, 0);
  grad.addColorStop(0, "#aeb7ff");
  grad.addColorStop(1, "#5fe3f3");
  ctx.fillStyle = grad;
  ctx.font = font(760, size);
  ctx.fillText(style, x0, 320 + size + 20);
  if (s.styleSub) {
    ctx.fillStyle = "rgba(255,255,255,0.72)";
    ctx.font = font(600, 44);
    ctx.fillText(s.styleSub, x0, 320 + size + 90);
  }

  // Six facts in a grid of glass tiles.
  const facts: [string, string][] = [
    [t("Partien"), int(s.games)],
    [t("Punkte"), `${Math.round(s.scorePct)} %`],
  ];
  if (s.accuracy !== null) facts.push([t("Genauigkeit"), `${de(s.accuracy)} %`]);
  if (s.rating) facts.push([t("Wertung"), `${s.rating.current}`]);
  if (s.rating) facts.push([t("Veränderung"), signed(s.rating.change)]);
  if (s.brilliant) facts.push([t("Brillante Züge"), int(s.brilliant)]);
  const tiles = facts.slice(0, 6);
  const top = s.styleSub ? 640 : 600;
  const gap = 24;
  const tw = (inner - gap) / 2;
  const th = 190;
  tiles.forEach(([k, v], i) => {
    const x = x0 + (i % 2) * (tw + gap);
    const y = top + Math.floor(i / 2) * (th + gap);
    roundRect(ctx, x, y, tw, th, 36);
    ctx.fillStyle = "rgba(255,255,255,0.07)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.6)";
    ctx.font = font(560, 34);
    ctx.fillText(k, x + 40, y + 60);
    ctx.fillStyle = "#ffffff";
    const vs = fit(ctx, v, 720, 84, tw - 80);
    ctx.font = font(720, vs);
    ctx.fillText(v, x + 40, y + 60 + 30 + vs * 0.8);
  });

  // Strength, pattern and lookalike as plain lines.
  let y = top + Math.ceil(tiles.length / 2) * (th + gap) + 50;
  const line = (label: string, value: string, piece: string | null = null) => {
    // A style piece sits left of its line; the text moves over for it.
    const x = piece ? x0 + 130 : x0;
    if (piece) drawPiece(ctx, piece, x0 + 50, y + 30, 50);
    ctx.fillStyle = "rgba(255,255,255,0.55)";
    ctx.font = font(560, 34);
    ctx.fillText(label, x, y);
    ctx.fillStyle = "#ffffff";
    const vs = fit(ctx, value, 700, 60, inner - (x - x0));
    ctx.font = font(700, vs);
    ctx.fillText(value, x, y + 64);
    y += 125;
  };
  if (s.strength) line(t("Größte Stärke"), s.strength);
  if (s.top) line(t("Häufigster Fehler"), MOTIF_LABELS[s.top].label);
  if (s.twin) line(t("Spielt wie"), s.twin, s.twinId ? legendPiece(s.twinId) : null);

  // Footer: where to get one's own.
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.font = font(620, 40);
  ctx.textAlign = "center";
  ctx.fillText(t("Deinen eigenen Bericht gibt es auf"), W / 2, H - 170);
  ctx.fillStyle = "#aeb7ff";
  ctx.font = font(720, 52);
  ctx.fillText(BRAND_DOMAIN, W / 2, H - 100);
  ctx.textAlign = "left";
  return canvas;
}

export type ShareOutcome = "shared" | "downloaded" | "cancelled" | "failed";

/** Shares a drawn picture (system sheet) or saves it; tells which happened. */
export async function shareCanvas(canvas: HTMLCanvasElement, fileName: string, title: string, text: string): Promise<ShareOutcome> {
  try {
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
    if (!blob) return "failed";
    const file = new File([blob], fileName, { type: "image/png" });
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    if (nav.share && nav.canShare?.({ files: [file] })) {
      try {
        await nav.share({ files: [file], title, text });
        return "shared";
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return "cancelled";
      }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    return "downloaded";
  } catch {
    return "failed";
  }
}

/** Shares the report card or saves it; tells which happened. */
export async function shareCard(s: OutroSlide, name: string, pics?: CardPictures): Promise<ShareOutcome> {
  try {
    const canvas = await drawShareCard(s, name, pics);
    return await shareCanvas(canvas, `${FILE_PREFIX}-${t("spielerbericht")}-${s.title.replace(/\s+/g, "-").toLowerCase()}.png`, t("Mein Spielerbericht"), t("Mein Spielerbericht auf {site}", { site: BRAND_DOMAIN }));
  } catch {
    return "failed";
  }
}
