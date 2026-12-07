// The effect stack of a clip: a list of effects, each with keyframeable
// parameters, applied in order. The catalogue picks the useful ones of a
// desktop editor's effect dock (OpenShot's list served as the checklist:
// brightness & contrast, saturation, hue, blur, negate, pixelate, crop, colour
// shift, wave, vignette, film grain, bars, glow, shadow, outline, chroma key,
// mask, analog tape) and leaves out what needs a native video pipeline
// (stabiliser, object tracking, deinterlace, audio DSP). Pure data: drawing is
// in clipRender.ts.
import { t } from "../../../i18n";
import { curveAt, sanitizeCurve, type Curve } from "./keyframes";
import { WIPES, type WipeKind } from "./clipTransitions";

export type EffectKind =
  | "brightness"
  | "saturation"
  | "hue"
  | "blur"
  | "sharpen"
  | "negate"
  | "sepia"
  | "tint"
  | "pixelate"
  | "crop"
  | "shift"
  | "wave"
  | "vignette"
  | "grain"
  | "bars"
  | "glow"
  | "shadow"
  | "outline"
  | "chromakey"
  | "mask"
  | "tape";

export interface ParamSpec {
  key: string;
  label: () => string;
  /** "num" parameters are curves; "color" and "choice" are plain strings. */
  kind: "num" | "color" | "choice";
  def: number | string;
  min?: number;
  max?: number;
  step?: number;
  choices?: { id: string; label: () => string }[];
}

export interface EffectSpec {
  kind: EffectKind;
  label: () => string;
  /** Short line for the effects list. */
  note: () => string;
  group: "colour" | "stylize" | "distort" | "key";
  params: ParamSpec[];
}

export interface ClipEffect {
  id: string;
  kind: EffectKind;
  /** Switched off but kept (the eye in the effects list). */
  on?: boolean;
  params: Record<string, Curve | string>;
}

const num = (key: string, label: () => string, def: number, min: number, max: number, step = 0.01): ParamSpec => ({ key, label, kind: "num", def, min, max, step });
const colour = (key: string, label: () => string, def: string): ParamSpec => ({ key, label, kind: "color", def });

const AMOUNT = () => t("Stärke");

export const EFFECT_SPECS: Record<EffectKind, EffectSpec> = {
  brightness: {
    kind: "brightness",
    label: () => t("Helligkeit & Kontrast"),
    note: () => t("Heller, dunkler, mehr Kontrast"),
    group: "colour",
    params: [num("brightness", () => t("Helligkeit"), 0, -1, 1), num("contrast", () => t("Kontrast"), 1, 0, 3)],
  },
  saturation: { kind: "saturation", label: () => t("Sättigung"), note: () => t("Farben kräftiger oder grau"), group: "colour", params: [num("saturation", AMOUNT, 1, 0, 4)] },
  hue: { kind: "hue", label: () => t("Farbton"), note: () => t("Dreht alle Farben im Farbkreis"), group: "colour", params: [num("hue", () => t("Grad"), 0, -180, 180, 1)] },
  sepia: { kind: "sepia", label: () => t("Sepia"), note: () => t("Alter Fotolook"), group: "colour", params: [num("amount", AMOUNT, 1, 0, 1)] },
  tint: {
    kind: "tint",
    label: () => t("Einfärben"),
    note: () => t("Legt eine Farbe über das Bild"),
    group: "colour",
    params: [colour("color", () => t("Farbe"), "#3fd2ea"), num("amount", AMOUNT, 0.35, 0, 1)],
  },
  negate: { kind: "negate", label: () => t("Negativ"), note: () => t("Kehrt die Farben um"), group: "colour", params: [num("amount", AMOUNT, 1, 0, 1)] },
  blur: { kind: "blur", label: () => t("Weichzeichner"), note: () => t("Unschärfe, auch animiert zum Scharfstellen"), group: "stylize", params: [num("radius", () => t("Radius"), 0.3, 0, 1)] },
  sharpen: { kind: "sharpen", label: () => t("Schärfen"), note: () => t("Kanten deutlicher"), group: "stylize", params: [num("amount", AMOUNT, 0.5, 0, 2)] },
  pixelate: { kind: "pixelate", label: () => t("Verpixeln"), note: () => t("Grobe Blöcke, z. B. zum Unkenntlichmachen"), group: "stylize", params: [num("size", () => t("Blockgröße"), 0.3, 0, 1)] },
  glow: {
    kind: "glow",
    label: () => t("Leuchten"),
    note: () => t("Weicher Schein um helle Stellen"),
    group: "stylize",
    params: [num("amount", AMOUNT, 0.6, 0, 1), num("radius", () => t("Radius"), 0.4, 0, 1)],
  },
  shadow: {
    kind: "shadow",
    label: () => t("Schatten"),
    note: () => t("Schlagschatten hinter dem Clip"),
    group: "stylize",
    params: [num("x", () => t("Versatz X"), 0.02, -0.2, 0.2, 0.002), num("y", () => t("Versatz Y"), 0.03, -0.2, 0.2, 0.002), num("blur", () => t("Weichheit"), 0.4, 0, 1), num("opacity", () => t("Deckkraft"), 0.6, 0, 1), colour("color", () => t("Farbe"), "#000000")],
  },
  outline: {
    kind: "outline",
    label: () => t("Kontur"),
    note: () => t("Rand um freigestellte Clips und Texte"),
    group: "stylize",
    params: [num("width", () => t("Breite"), 0.3, 0, 1), colour("color", () => t("Farbe"), "#ffffff")],
  },
  vignette: { kind: "vignette", label: () => t("Vignette"), note: () => t("Dunkle Ränder lenken den Blick"), group: "stylize", params: [num("amount", AMOUNT, 0.5, 0, 1)] },
  grain: { kind: "grain", label: () => t("Filmkorn"), note: () => t("Rauschen wie auf Film"), group: "stylize", params: [num("amount", AMOUNT, 0.35, 0, 1)] },
  bars: {
    kind: "bars",
    label: () => t("Kinobalken"),
    note: () => t("Schwarze Balken oben und unten"),
    group: "stylize",
    params: [num("size", () => t("Höhe"), 0.12, 0, 0.5), colour("color", () => t("Farbe"), "#000000")],
  },
  crop: {
    kind: "crop",
    label: () => t("Zuschneiden"),
    note: () => t("Schneidet Ränder vom Bild ab"),
    group: "distort",
    params: [num("left", () => t("Links"), 0, 0, 1), num("right", () => t("Rechts"), 0, 0, 1), num("top", () => t("Oben"), 0, 0, 1), num("bottom", () => t("Unten"), 0, 0, 1)],
  },
  shift: {
    kind: "shift",
    label: () => t("Farbversatz"),
    note: () => t("Rot und Blau auseinander (RGB-Split)"),
    group: "distort",
    params: [num("x", () => t("Versatz X"), 0.01, -0.1, 0.1, 0.001), num("y", () => t("Versatz Y"), 0, -0.1, 0.1, 0.001)],
  },
  wave: {
    kind: "wave",
    label: () => t("Welle"),
    note: () => t("Lässt das Bild wabern"),
    group: "distort",
    params: [num("amplitude", () => t("Ausschlag"), 0.3, 0, 1), num("wavelength", () => t("Wellenlänge"), 0.3, 0.02, 1), num("speed", () => t("Tempo"), 0.5, 0, 3)],
  },
  tape: {
    kind: "tape",
    label: () => t("Analogband"),
    note: () => t("VHS: Zittern, Farbsaum, Rauschen"),
    group: "distort",
    params: [num("amount", AMOUNT, 0.6, 0, 1)],
  },
  chromakey: {
    kind: "chromakey",
    label: () => t("Farbe freistellen"),
    note: () => t("Greenscreen: eine Farbe wird durchsichtig"),
    group: "key",
    params: [colour("color", () => t("Schlüsselfarbe"), "#00ff00"), num("threshold", () => t("Toleranz"), 0.25, 0, 1), num("softness", () => t("Weiche Kante"), 0.1, 0, 1)],
  },
  mask: {
    kind: "mask",
    label: () => t("Maske"),
    note: () => t("Zeigt den Clip nur in einer Form, animierbar"),
    group: "key",
    params: [
      { key: "shape", label: () => t("Form"), kind: "choice", def: "circle-out", choices: [] },
      num("progress", () => t("Fortschritt"), 0.6, 0, 1),
      num("softness", () => t("Weiche Kante"), 0.08, 0, 0.5),
      { key: "invert", label: () => t("Umkehren"), kind: "choice", def: "no", choices: [{ id: "no", label: () => t("Nein") }, { id: "yes", label: () => t("Ja") }] },
    ],
  },
};
// The mask offers every wipe shape.
EFFECT_SPECS.mask.params[0].choices = WIPES.map((w) => ({ id: w.kind, label: w.label }));

export const EFFECT_KINDS = Object.keys(EFFECT_SPECS) as EffectKind[];
export const EFFECT_GROUPS: { id: EffectSpec["group"]; label: () => string }[] = [
  { id: "colour", label: () => t("Farbe") },
  { id: "stylize", label: () => t("Stil") },
  { id: "distort", label: () => t("Verzerren") },
  { id: "key", label: () => t("Freistellen") },
];

let seq = 0;
/** A new effect with its default parameters. */
export function newEffect(kind: EffectKind): ClipEffect {
  const params: ClipEffect["params"] = {};
  for (const p of EFFECT_SPECS[kind].params) params[p.key] = p.def;
  seq = (seq + 1) % 1e6;
  return { id: `fx${Date.now().toString(36)}${seq.toString(36)}`, kind, params };
}

/** A numeric parameter at a key time (its default when missing). */
export function paramAt(e: ClipEffect, key: string, kt: number): number {
  const spec = EFFECT_SPECS[e.kind]?.params.find((p) => p.key === key);
  const def = typeof spec?.def === "number" ? spec.def : 0;
  const v = e.params[key];
  const n = typeof v === "string" ? def : curveAt(v, kt, def);
  return spec?.min !== undefined && spec.max !== undefined ? Math.max(spec.min, Math.min(spec.max, n)) : n;
}

/** A string parameter (colour, choice). */
export function paramText(e: ClipEffect, key: string): string {
  const spec = EFFECT_SPECS[e.kind]?.params.find((p) => p.key === key);
  const v = e.params[key];
  return typeof v === "string" ? v : String(spec?.def ?? "");
}

export const maskShape = (e: ClipEffect): WipeKind => {
  const s = paramText(e, "shape");
  return (WIPES.find((w) => w.kind === s)?.kind ?? "circle-out") as WipeKind;
};

const HEX = /^#[0-9a-f]{6}$/i;

/** Reads an effect list from a project file; unknown kinds and broken parameters are dropped. */
export function sanitizeEffects(raw: unknown): ClipEffect[] {
  if (!Array.isArray(raw)) return [];
  const out: ClipEffect[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const { id, kind, on, params } = r as Record<string, unknown>;
    if (typeof kind !== "string" || !(kind in EFFECT_SPECS)) continue;
    const spec = EFFECT_SPECS[kind as EffectKind];
    const clean: ClipEffect["params"] = {};
    const p = (params && typeof params === "object" ? params : {}) as Record<string, unknown>;
    for (const ps of spec.params) {
      const v = p[ps.key];
      if (ps.kind === "num") clean[ps.key] = sanitizeCurve(v) ?? (ps.def as number);
      else if (ps.kind === "color") clean[ps.key] = typeof v === "string" && HEX.test(v) ? v : (ps.def as string);
      else clean[ps.key] = typeof v === "string" && (ps.choices?.length ? ps.choices.some((c) => c.id === v) : true) ? v : (ps.def as string);
    }
    out.push({ id: typeof id === "string" && id ? id : newEffect(kind as EffectKind).id, kind: kind as EffectKind, ...(on === false ? { on: false } : {}), params: clean });
  }
  return out;
}

/** Moves an effect one place up or down in the stack (effects run top to bottom). */
export function moveEffect(list: ClipEffect[], id: string, dir: -1 | 1): ClipEffect[] {
  const i = list.findIndex((e) => e.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}
