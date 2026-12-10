// A clip's sound colour: three tone controls like a mixing desk (bass, voice presence, treble) and a rumble cut against
// wind, handling noise and hum below the voice. Stored on the clip (ClipFx.eq), turned into Web Audio biquad filters by
// the mix (audio.ts), so preview and export sound the same. Pure. Tested in tests/ui/audioEdit.test.ts.
import { t } from "../../../i18n";

export interface SoundEq {
  /** Bass in dB (low shelf at 120 Hz), -12..12. */
  low?: number;
  /** Voice presence in dB (bell at 2.5 kHz), -12..12. */
  mid?: number;
  /** Treble in dB (high shelf at 8 kHz), -12..12. */
  high?: number;
  /** Cut everything below 80 Hz. */
  rumble?: boolean;
}

export type EqBand = "low" | "mid" | "high";
export const EQ_BANDS: EqBand[] = ["low", "mid", "high"];
export const EQ_LIMIT = 12;
export const EQ_LABEL: Record<EqBand, () => string> = { low: () => t("Bass"), mid: () => t("Stimme"), high: () => t("Höhen") };

/** One biquad filter of the chain, in Web Audio terms. */
export interface FilterSpec {
  type: "lowshelf" | "peaking" | "highshelf" | "highpass";
  frequency: number;
  gain: number;
  Q: number;
}

const band = (v: unknown): number | undefined => {
  if (typeof v !== "number" || !Number.isFinite(v)) return undefined;
  const r = Math.round(Math.max(-EQ_LIMIT, Math.min(EQ_LIMIT, v)) * 2) / 2;
  return r === 0 ? undefined : r;
};

/** A stored eq checked: bands within ±12 dB in half steps, zero bands dropped, nothing left = no eq. */
export function sanitizeEq(raw: unknown): SoundEq | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  const out: SoundEq = {};
  for (const k of EQ_BANDS) {
    const v = band(r[k]);
    if (v !== undefined) out[k] = v;
  }
  if (r.rumble === true) out.rumble = true;
  return Object.keys(out).length ? out : undefined;
}

/** The filters an eq needs, in playing order; an empty list leaves the sound as recorded. */
export function eqFilters(eq: SoundEq | undefined): FilterSpec[] {
  const e = sanitizeEq(eq);
  if (!e) return [];
  const out: FilterSpec[] = [];
  if (e.rumble) out.push({ type: "highpass", frequency: 80, gain: 0, Q: 0.707 });
  if (e.low) out.push({ type: "lowshelf", frequency: 120, gain: e.low, Q: 0.707 });
  if (e.mid) out.push({ type: "peaking", frequency: 2500, gain: e.mid, Q: 1 });
  if (e.high) out.push({ type: "highshelf", frequency: 8000, gain: e.high, Q: 0.707 });
  return out;
}

export type EqPreset = "flat" | "voice" | "warm" | "bright" | "phone" | "radio";
export const EQ_PRESETS: { id: EqPreset; label: () => string; eq: SoundEq | undefined }[] = [
  { id: "flat", label: () => t("Original"), eq: undefined },
  { id: "voice", label: () => t("Stimme klarer"), eq: { rumble: true, low: -3, mid: 4, high: 2 } },
  { id: "warm", label: () => t("Wärmer"), eq: { low: 4, high: -2 } },
  { id: "bright", label: () => t("Brillanter"), eq: { mid: 1, high: 5 } },
  { id: "phone", label: () => t("Telefon"), eq: { rumble: true, low: -12, mid: 8, high: -12 } },
  { id: "radio", label: () => t("Altes Radio"), eq: { rumble: true, low: -8, mid: 5, high: -9 } },
];

/** The preset an eq matches, if any (to light up its button). */
export function presetOf(eq: SoundEq | undefined): EqPreset | null {
  const e = sanitizeEq(eq);
  const key = (x: SoundEq | undefined) => JSON.stringify(sanitizeEq(x) ?? {});
  return EQ_PRESETS.find((p) => key(p.eq) === key(e))?.id ?? null;
}
