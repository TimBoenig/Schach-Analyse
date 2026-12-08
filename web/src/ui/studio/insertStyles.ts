// Inserts: short animated pictures laid over the video for a second or two (a number counting up, a ring, bars, a versus badge, a
// slammed word, a typed line ...). They are text layers (Overlay.kind "text") with one of these styles, so placement, timing, fades,
// effects and export all work like for any other layer, and the AI can place them by name (aiScript.ts "einblendungen").
// Data convention, so one plain text field carries everything:
//   - "A | B" = two sides (versus, rating, split values); "Label | 62%; Label | 40%" = rows (bars).
//   - a number inside the text is the value that counts up (ring, countdown, rating).
// Everything is drawn from `age` (seconds since the layer came in): pure drawing, nothing is stored.
// The numbers are whatever the video's author wrote: the studio never invents statistics.
import { backOut, block, clamp01, easeOut, rgba, roundRect, SANS } from "./draw2d";
import type { TextStyle } from "./model";

/** Styles drawn here (the rest of the text styles are painted in overlays.ts). */
export const INSERT_STYLES = ["ring", "bars", "versus", "eval", "rating", "streak", "check", "alert", "countdown", "badge", "headline", "ticker", "burst", "typed", "glitch", "marker", "slab"] as const satisfies readonly TextStyle[];

const INK = "#ffffff";
const GLASS = "rgba(12,13,17,0.9)";
const GOOD = "#34d3a1";
const BAD = "#ef5b4c";
const DARK = "#0b0c10";
const MONO = 'ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace';
const heavy = (sz: number) => `800 ${sz}px ${SANS}`;
const mid = (sz: number) => `600 ${sz}px ${SANS}`;

/** Splits "a | b" into its sides (a single text is both an `a` and an empty `b`). */
export function sides(text: string): [string, string] {
  const i = text.indexOf("|");
  return i < 0 ? [text.trim(), ""] : [text.slice(0, i).trim(), text.slice(i + 1).trim()];
}

/** Rows "Label | 62%" separated by ";" or line breaks; the value is the number in the second part (0..100 when it has a %). */
export function insertRows(text: string): { label: string; value: number; shown: string }[] {
  return text
    .split(/[;\n]/)
    .map((r) => r.trim())
    .filter(Boolean)
    .slice(0, 5)
    .map((r) => {
      const [label, shown] = sides(r);
      const n = parseFloat(shown.replace(",", "."));
      return { label, shown, value: Number.isFinite(n) ? n : 0 };
    });
}

/** The number in a text and what surrounds it ("74%" -> 74, "%"). */
export function numberIn(text: string): { target: number; before: string; after: string; decimals: number } {
  const m = /(-?\d+(?:[.,]\d+)?)/.exec(text);
  if (!m) return { target: 0, before: text, after: "", decimals: 0 };
  const raw = m[1].replace(",", ".");
  return { target: Number(raw), before: text.slice(0, m.index), after: text.slice(m.index + m[1].length), decimals: raw.includes(".") ? raw.split(".")[1].length : 0 };
}

/** White's share of an evaluation bar for "+2.4", "-1", "0.0" or a mate "M3" (0..1, 0.5 = level). */
export function evalShare(text: string): number {
  if (/^[+-]?m\d*/i.test(text.trim())) return text.trim().startsWith("-") ? 0 : 1;
  const v = parseFloat(text.replace(",", "."));
  if (!Number.isFinite(v)) return 0.5;
  return 0.5 + 0.5 * Math.tanh(v / 4);
}

/** How many characters of `text` a typewriter has typed after `age` seconds. */
export const typedChars = (text: string, age: number, cps = 20): number => Math.min(text.length, Math.max(0, Math.floor((age - 0.15) * cps)));

const fmtNum = (n: number, decimals: number) => n.toLocaleString("de-DE", { useGrouping: false, minimumFractionDigits: decimals, maximumFractionDigits: decimals });

/** Paints one insert in its box (centre at 0,0). Returns false when the style is not one of the inserts. */
export function paintInsert(ctx: CanvasRenderingContext2D, style: TextStyle, main: string, sub: string, w: number, h: number, u: number, accent: string, age: number): boolean {
  const x = -w / 2;
  const y = -h / 2;
  const glass = (r = h * 0.14) => {
    roundRect(ctx, x, y, w, h, r);
    ctx.fillStyle = GLASS;
    ctx.fill();
  };
  switch (style) {
    case "ring": {
      // One figure counting up inside a ring that fills with it; the second line says what it is.
      const n = numberIn(main);
      const p = easeOut(age / 1.1);
      const d = Math.min(w, h * (sub.trim() ? 0.78 : 1)) * 0.94;
      const cy = sub.trim() ? y + d / 2 : 0;
      ctx.lineWidth = d * 0.1;
      ctx.lineCap = "round";
      ctx.strokeStyle = "rgba(255,255,255,0.16)";
      ctx.beginPath();
      ctx.arc(0, cy, d / 2 - ctx.lineWidth / 2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = accent;
      ctx.beginPath();
      const share = n.after.includes("%") ? clamp01(n.target / 100) : clamp01(n.target / Math.max(1, n.target));
      ctx.arc(0, cy, d / 2 - ctx.lineWidth / 2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * share * p);
      ctx.stroke();
      block(ctx, n.before + fmtNum(n.target * p, n.decimals) + n.after, 0, cy - d * 0.2, d * 0.68, 1, d * 0.34, heavy, INK, "center");
      if (sub.trim()) block(ctx, sub, 0, y + d * 1.02, w, 1, h * 0.14, mid, "rgba(255,255,255,0.78)", "center");
      return true;
    }
    case "bars": {
      // Horizontal bars that fill one after another; a row whose label starts with "!" is red.
      const rows = insertRows(main);
      if (!rows.length) return true;
      glass(h * 0.08);
      const top = y + h * 0.1;
      const rowH = (h * 0.8) / rows.length;
      const maxV = Math.max(100, ...rows.map((r) => r.value));
      rows.forEach((r, i) => {
        const t0 = 0.2 + i * 0.3;
        const p = easeOut((age - t0) / 0.6);
        const bad = r.label.startsWith("!");
        const ry = top + i * rowH;
        const lw = w * 0.3;
        block(ctx, r.label.replace(/^!/, ""), x + w * 0.05, ry + rowH * 0.18, lw, 1, rowH * 0.42, mid, INK);
        const bx = x + w * 0.05 + lw + w * 0.02;
        const bw = w - (bx - x) - w * 0.2;
        roundRect(ctx, bx, ry + rowH * 0.22, bw, rowH * 0.4, rowH * 0.2);
        ctx.fillStyle = "rgba(255,255,255,0.12)";
        ctx.fill();
        if (p > 0.01) {
          roundRect(ctx, bx, ry + rowH * 0.22, Math.max(rowH * 0.4, (bw * r.value * p) / maxV), rowH * 0.4, rowH * 0.2);
          ctx.fillStyle = bad ? BAD : accent;
          ctx.fill();
        }
        ctx.save();
        ctx.globalAlpha *= clamp01(p * 1.5);
        block(ctx, r.shown, x + w * 0.96, ry + rowH * 0.18, w * 0.16, 1, rowH * 0.42, heavy, INK, "right");
        ctx.restore();
      });
      return true;
    }
    case "versus": {
      // Two names in two halves with VS between; the second line carries their numbers ("1520 | 1480").
      const [a, b] = sides(main);
      const [na, nb] = sides(sub);
      const slide = easeOut(age / 0.45);
      const half = w / 2 - h * 0.46;
      ctx.save();
      ctx.translate(-(1 - slide) * w * 0.3, 0);
      roundRect(ctx, x, y, half + h * 0.2, h, h * 0.14);
      ctx.fillStyle = GLASS;
      ctx.fill();
      ctx.restore();
      ctx.save();
      ctx.translate((1 - slide) * w * 0.3, 0);
      roundRect(ctx, w / 2 - half - h * 0.2, y, half + h * 0.2, h, h * 0.14);
      ctx.fillStyle = accent;
      ctx.fill();
      ctx.restore();
      ctx.globalAlpha *= slide;
      block(ctx, a, x + h * 0.2 + half / 2, y + h * (na ? 0.14 : 0.28), half - h * 0.2, 1, h * 0.3, heavy, INK, "center");
      block(ctx, b, w / 2 - h * 0.2 - half / 2, y + h * (nb ? 0.14 : 0.28), half - h * 0.2, 1, h * 0.3, heavy, DARK, "center");
      if (na) block(ctx, na, x + h * 0.2 + half / 2, y + h * 0.58, half, 1, h * 0.22, mid, "rgba(255,255,255,0.7)", "center");
      if (nb) block(ctx, nb, w / 2 - h * 0.2 - half / 2, y + h * 0.58, half, 1, h * 0.22, mid, "rgba(11,12,16,0.7)", "center");
      const s = backOut((age - 0.25) / 0.3);
      ctx.save();
      ctx.scale(s, s);
      ctx.beginPath();
      ctx.arc(0, 0, h * 0.3, 0, Math.PI * 2);
      ctx.fillStyle = INK;
      ctx.fill();
      block(ctx, "VS", 0, -h * 0.15, h * 0.46, 1, h * 0.27, heavy, DARK, "center");
      ctx.restore();
      return true;
    }
    case "eval": {
      // The evaluation bar of a position swinging from level to its value; the figure sits on the winning side.
      glass(h * 0.3);
      const target = evalShare(main);
      const share = 0.5 + (target - 0.5) * easeOut((age - 0.1) / 0.9);
      const bx = x + h * 0.12;
      const bw = w - h * 0.24;
      const by = y + h * 0.58;
      const bh = h * 0.26;
      ctx.save();
      roundRect(ctx, bx, by, bw, bh, bh / 2);
      ctx.clip();
      ctx.fillStyle = "#16181f";
      ctx.fillRect(bx, by, bw, bh);
      ctx.fillStyle = "#f2f3f7";
      ctx.fillRect(bx, by, bw * share, bh);
      ctx.fillStyle = "rgba(0,0,0,0.5)";
      ctx.fillRect(bx + bw / 2 - 1, by, 2, bh);
      ctx.restore();
      block(ctx, main, share >= 0.5 ? bx + bh * 0.1 : bx + bw - bh * 0.1, by - h * 0.46, bw, 1, h * 0.36, heavy, INK, share >= 0.5 ? "left" : "right");
      if (sub.trim()) block(ctx, sub, bx + bw - bh * 0.1, by - h * 0.4, bw * 0.55, 1, h * 0.2, mid, "rgba(255,255,255,0.7)", share >= 0.5 ? "right" : "left");
      return true;
    }
    case "rating": {
      // A rating chip: the number counts up to its value, the change next to it (+/-) is green or red with a triangle.
      glass(h * 0.5);
      const n = numberIn(main);
      const p = easeOut(age / 0.9);
      const [, delta] = sides(sub.includes("|") ? sub : "|" + sub);
      const up = !delta.trim().startsWith("-");
      block(ctx, fmtNum(n.target * p, n.decimals), x + h * 0.4, y + h * 0.17, w * 0.5, 1, h * 0.58, heavy, INK);
      if (delta.trim()) {
        const s = backOut((age - 0.7) / 0.3);
        ctx.save();
        ctx.translate(x + w - h * 0.4, 0);
        ctx.scale(s, s);
        ctx.fillStyle = up ? GOOD : BAD;
        ctx.beginPath();
        const t = h * 0.14;
        if (up) ctx.moveTo(-w * 0.17, t * 0.6), ctx.lineTo(-w * 0.17 - t, t * 0.6), ctx.lineTo(-w * 0.17 - t / 2, -t * 0.6);
        else ctx.moveTo(-w * 0.17, -t * 0.6), ctx.lineTo(-w * 0.17 - t, -t * 0.6), ctx.lineTo(-w * 0.17 - t / 2, t * 0.6);
        ctx.fill();
        block(ctx, delta, 0, -h * 0.26, w * 0.2, 1, h * 0.46, heavy, up ? GOOD : BAD, "right");
        ctx.restore();
      }
      return true;
    }
    case "streak": {
      // Pips filling one after another: "3/5" (or "3 of 5") is three of five lit; the second line names the streak.
      const m = /(\d+)\s*(?:\/|of|von)\s*(\d+)/i.exec(main);
      const total = Math.min(12, Math.max(1, Number(m?.[2] ?? 5)));
      const done = Math.min(total, Number(m?.[1] ?? 0));
      glass(h / 2);
      const d = Math.min(h * 0.4, (w - h * 0.8) / total / 1.35);
      const gap = d * 0.35;
      const rowW = total * d + (total - 1) * gap;
      const cy = sub.trim() ? y + h * 0.36 : 0;
      for (let i = 0; i < total; i++) {
        const lit = i < done;
        const s = lit ? backOut((age - 0.15 - i * 0.18) / 0.25) : 1;
        ctx.save();
        ctx.translate(-rowW / 2 + d / 2 + i * (d + gap), cy);
        ctx.scale(Math.max(0, s), Math.max(0, s));
        ctx.beginPath();
        ctx.arc(0, 0, d / 2, 0, Math.PI * 2);
        ctx.fillStyle = lit && s > 0.5 ? accent : "rgba(255,255,255,0.16)";
        ctx.fill();
        ctx.restore();
      }
      if (sub.trim()) block(ctx, sub, 0, y + h * 0.58, w * 0.9, 1, h * 0.24, heavy, INK, "center");
      return true;
    }
    case "check": {
      // A green tick that draws itself in a circle, with the line it confirms ("Best move") and a small second line.
      glass(h / 2);
      const d = h * 0.64;
      const cx = x + h * 0.18 + d / 2;
      const s = backOut(age / 0.3);
      ctx.save();
      ctx.translate(cx, 0);
      ctx.scale(s, s);
      ctx.beginPath();
      ctx.arc(0, 0, d / 2, 0, Math.PI * 2);
      ctx.fillStyle = GOOD;
      ctx.fill();
      const p = easeOut((age - 0.15) / 0.35);
      ctx.strokeStyle = DARK;
      ctx.lineWidth = d * 0.1;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      const pts: [number, number][] = [[-0.22, 0.02], [-0.06, 0.18], [0.24, -0.16]];
      const seg1 = clamp01(p * 2);
      const seg2 = clamp01(p * 2 - 1);
      ctx.moveTo(pts[0][0] * d, pts[0][1] * d);
      ctx.lineTo((pts[0][0] + (pts[1][0] - pts[0][0]) * seg1) * d, (pts[0][1] + (pts[1][1] - pts[0][1]) * seg1) * d);
      if (seg2 > 0) ctx.lineTo((pts[1][0] + (pts[2][0] - pts[1][0]) * seg2) * d, (pts[1][1] + (pts[2][1] - pts[1][1]) * seg2) * d);
      ctx.stroke();
      ctx.restore();
      const tx = x + h * 0.18 + d + h * 0.22;
      ctx.globalAlpha *= clamp01((age - 0.1) / 0.25);
      const used = block(ctx, main, tx, y + h * (sub.trim() ? 0.17 : 0.28), w - (tx - x) - h * 0.3, 1, h * (sub.trim() ? 0.34 : 0.4), heavy, INK);
      if (sub.trim()) block(ctx, sub, tx, y + h * 0.17 + used, w - (tx - x) - h * 0.3, 1, h * 0.22, mid, "rgba(255,255,255,0.7)");
      return true;
    }
    case "alert": {
      // A red stamp that slams down crooked and shudders once: BLUNDER, MISTAKE, WATCH OUT.
      const s = 1 + (1 - easeOut(age / 0.16)) * 1.2;
      const shake = age > 0.16 && age < 0.4 ? Math.sin(age * 90) * (0.4 - age) * h * 0.08 : 0;
      ctx.save();
      ctx.translate(shake, 0);
      ctx.rotate(-0.06);
      ctx.scale(s, s);
      ctx.globalAlpha *= clamp01(age / 0.1);
      ctx.lineWidth = Math.max(4 * u, h * 0.06);
      ctx.strokeStyle = BAD;
      roundRect(ctx, x, y, w, h, h * 0.1);
      ctx.fillStyle = "rgba(20,6,6,0.82)";
      ctx.fill();
      ctx.stroke();
      block(ctx, main.toUpperCase(), 0, y + h * (sub.trim() ? 0.1 : 0.2), w * 0.88, 1, h * (sub.trim() ? 0.5 : 0.56), heavy, BAD, "center");
      if (sub.trim()) block(ctx, sub, 0, y + h * 0.66, w * 0.88, 1, h * 0.2, mid, "rgba(255,255,255,0.85)", "center");
      ctx.restore();
      return true;
    }
    case "countdown": {
      // 3, 2, 1: the figure of the text counts down once a second, each number pops and a ring drains with the second.
      const n = numberIn(main);
      const start = Math.max(1, Math.round(n.target || 3));
      const left = Math.max(0, start - Math.floor(age));
      const frac = age - Math.floor(age);
      const d = Math.min(w, h) * 0.92;
      ctx.lineWidth = d * 0.07;
      ctx.lineCap = "round";
      ctx.strokeStyle = "rgba(255,255,255,0.16)";
      ctx.beginPath();
      ctx.arc(0, 0, d / 2 - ctx.lineWidth, 0, Math.PI * 2);
      ctx.stroke();
      if (left > 0) {
        ctx.strokeStyle = accent;
        ctx.beginPath();
        ctx.arc(0, 0, d / 2 - ctx.lineWidth, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - frac));
        ctx.stroke();
      }
      const pop = left > 0 ? backOut(frac / 0.25) : 1;
      ctx.save();
      ctx.scale(0.8 + 0.2 * pop, 0.8 + 0.2 * pop);
      block(ctx, left > 0 ? String(left) : sub.trim() || "GO", 0, -d * 0.3, d * 0.7, 1, d * (left > 0 ? 0.6 : 0.34), heavy, INK, "center");
      ctx.restore();
      return true;
    }
    case "badge": {
      // A medal: round, accent rim, a short word or figure inside, a ribbon with the second line under it.
      const d = Math.min(w, h * (sub.trim() ? 0.8 : 1)) * 0.96;
      const s = backOut(age / 0.4);
      ctx.save();
      ctx.translate(0, sub.trim() ? y + d / 2 : 0);
      ctx.scale(s, s);
      ctx.rotate((1 - s) * -0.5);
      ctx.beginPath();
      ctx.arc(0, 0, d / 2, 0, Math.PI * 2);
      ctx.fillStyle = accent;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 0, d / 2 - d * 0.07, 0, Math.PI * 2);
      ctx.fillStyle = "#12141c";
      ctx.fill();
      block(ctx, main, 0, -d * 0.2, d * 0.66, 2, d * 0.22, heavy, INK, "center");
      ctx.restore();
      if (sub.trim()) {
        const rw = w * 0.86;
        ctx.globalAlpha *= clamp01((age - 0.25) / 0.2);
        roundRect(ctx, -rw / 2, y + h * 0.84 - h * 0.1, rw, h * 0.2, h * 0.1);
        ctx.fillStyle = INK;
        ctx.fill();
        block(ctx, sub, 0, y + h * 0.84 - h * 0.075, rw * 0.9, 1, h * 0.14, heavy, DARK, "center");
      }
      return true;
    }
    case "headline": {
      // A news banner: an accent kicker block (second line) slides in first, then the bar with the headline wipes out of it.
      const kw = sub.trim() ? w * 0.24 : 0;
      const p = easeOut(age / 0.5);
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, kw + (w - kw) * p, h);
      ctx.clip();
      roundRect(ctx, x, y, w, h, h * 0.1);
      ctx.fillStyle = INK;
      ctx.fill();
      ctx.fillStyle = accent;
      ctx.fillRect(x, y, kw, h);
      if (sub.trim()) block(ctx, sub.toUpperCase(), x + kw / 2, y + h * 0.3, kw * 0.88, 1, h * 0.34, heavy, DARK, "center");
      block(ctx, main, x + kw + h * 0.25, y + h * 0.14, w - kw - h * 0.5, 2, h * 0.3, heavy, DARK);
      ctx.restore();
      return true;
    }
    case "ticker": {
      // A strip with the text running through it, endlessly, like a news ticker.
      ctx.save();
      roundRect(ctx, x, y, w, h, h * 0.2);
      ctx.fillStyle = accent;
      ctx.fill();
      ctx.clip();
      const size = h * 0.5;
      ctx.font = heavy(size);
      ctx.fillStyle = DARK;
      ctx.textBaseline = "middle";
      ctx.textAlign = "left";
      const unit = `${main.trim() || " "}   •   `;
      const uw = Math.max(1, ctx.measureText(unit).width);
      const shift = (age * h * 2.2) % uw;
      for (let at = -shift; at < w; at += uw) ctx.fillText(unit, x + at, 0);
      ctx.restore();
      return true;
    }
    case "burst": {
      // One word slammed in huge, overshooting, with a short shake and an accent line drawn under it.
      const s = 1 + (1 - backOut(age / 0.28)) * 1.1;
      const shake = age > 0.25 && age < 0.55 ? Math.sin(age * 80) * (0.55 - age) * h * 0.05 : 0;
      ctx.save();
      ctx.translate(shake, 0);
      ctx.scale(s, s);
      ctx.globalAlpha *= clamp01(age / 0.08);
      ctx.shadowColor = "rgba(0,0,0,0.65)";
      ctx.shadowBlur = 26 * u;
      block(ctx, main, 0, y + h * 0.06, w, 1, h * (sub.trim() ? 0.62 : 0.74), heavy, INK, "center");
      ctx.restore();
      const line = easeOut((age - 0.3) / 0.25);
      ctx.fillStyle = accent;
      ctx.fillRect(-w * 0.3 * line, y + h * (sub.trim() ? 0.74 : 0.9), w * 0.6 * line, Math.max(3 * u, h * 0.035));
      if (sub.trim()) {
        ctx.globalAlpha *= clamp01((age - 0.3) / 0.2);
        block(ctx, sub.toUpperCase(), 0, y + h * 0.8, w * 0.9, 1, h * 0.15, heavy, accent, "center");
      }
      return true;
    }
    case "typed": {
      // A line typed letter by letter into a dark terminal-like chip, with a blinking cursor.
      glass(h * 0.2);
      const shown = main.slice(0, typedChars(main, age));
      const size = h * 0.34;
      ctx.font = `700 ${size}px ${MONO}`;
      ctx.textBaseline = "alphabetic";
      ctx.textAlign = "left";
      ctx.fillStyle = accent;
      ctx.fillText(">", x + h * 0.25, y + h * 0.5);
      ctx.fillStyle = INK;
      const tx = x + h * 0.25 + ctx.measureText("> ").width;
      ctx.fillText(shown, tx, y + h * 0.5, w - (tx - x) - h * 0.3);
      if (Math.floor(age * 2.4) % 2 === 0) {
        const cw = Math.min(ctx.measureText(shown).width, w - (tx - x) - h * 0.3);
        ctx.fillStyle = accent;
        ctx.fillRect(tx + cw + size * 0.08, y + h * 0.5 - size * 0.8, size * 0.5, size * 0.95);
      }
      if (sub.trim()) block(ctx, sub, x + h * 0.25, y + h * 0.62, w - h * 0.5, 1, h * 0.18, mid, "rgba(255,255,255,0.62)");
      return true;
    }
    case "glitch": {
      // Text that tears apart in colour for the first half second, then settles.
      const wild = Math.max(0, 1 - age / 0.55);
      const off = wild * h * 0.07 * (Math.sin(age * 70) > 0 ? 1 : -1);
      const draw = (dx: number, colour: string) => {
        ctx.save();
        ctx.translate(dx, 0);
        block(ctx, main, 0, y + h * (sub.trim() ? 0.04 : 0.14), w, 1, h * (sub.trim() ? 0.6 : 0.7), heavy, colour, "center");
        ctx.restore();
      };
      if (wild > 0) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        draw(-off, "#ff2a55");
        draw(off, "#22e1ff");
        ctx.restore();
      }
      ctx.save();
      if (wild > 0.3 && Math.sin(age * 90) > 0.4) ctx.translate(wild * h * 0.05, 0);
      draw(0, INK);
      ctx.restore();
      if (sub.trim()) block(ctx, sub.toUpperCase(), 0, y + h * 0.74, w * 0.9, 1, h * 0.16, heavy, accent, "center");
      return true;
    }
    case "marker": {
      // Highlighter: the accent colour sweeps behind the words from left to right, the words stay dark on it.
      const size = h * (sub.trim() ? 0.5 : 0.6);
      ctx.font = heavy(size);
      const tw = Math.min(ctx.measureText(main).width, w * 0.94);
      const p = easeOut((age - 0.1) / 0.45);
      ctx.save();
      ctx.rotate(-0.02);
      ctx.fillStyle = rgba(accent, 0.95);
      ctx.fillRect(-tw / 2 - size * 0.2, y + h * 0.04, (tw + size * 0.4) * p, size * 1.12);
      block(ctx, main, 0, y + h * 0.07, w * 0.94, 1, size, heavy, p > 0.5 ? DARK : INK, "center");
      ctx.restore();
      if (sub.trim()) block(ctx, sub, 0, y + h * 0.74, w * 0.9, 1, h * 0.17, mid, "rgba(255,255,255,0.8)", "center");
      return true;
    }
    case "slab": {
      // A solid name slab in the accent colour (a second look for lower thirds): the slab pushes in, the dark text follows.
      const p = easeOut(age / 0.4);
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, w * p, h);
      ctx.clip();
      ctx.fillStyle = accent;
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = "rgba(0,0,0,0.22)";
      ctx.fillRect(x, y + h * 0.84, w, h * 0.16);
      const used = block(ctx, main, x + h * 0.3, y + h * (sub.trim() ? 0.12 : 0.24), w - h * 0.6, 1, h * (sub.trim() ? 0.4 : 0.46), heavy, DARK);
      if (sub.trim()) block(ctx, sub, x + h * 0.3, y + h * 0.12 + used, w - h * 0.6, 1, h * 0.22, mid, "rgba(11,12,16,0.72)");
      ctx.restore();
      return true;
    }
    default:
      return false;
  }
}
