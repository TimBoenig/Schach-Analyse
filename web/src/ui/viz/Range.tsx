// The span switch of the history charts and the signed change next to a figure.
import type { RangeOption } from "../../domain/profile/history";
import { t, dec } from "../../i18n";

export function RangeChips({ choices, value, onChange }: { choices: RangeOption[]; value: string; onChange: (key: string) => void }) {
  if (choices.length < 2) return null;
  return (
    <div class="segmented small-seg" role="group" aria-label={t("Zeitraum")}>
      {choices.map((c) => (
        <button key={c.key} class={c.key === value ? "active" : ""} aria-pressed={c.key === value} onClick={() => onChange(c.key)}>
          {c.label}
        </button>
      ))}
    </div>
  );
}

/** `lowerIsBetter`: the sign stays true (fewer blunders read "−0,2"), only the colour turns. */
/** `neutral`: no colour, for a change that did not pass a noise test. */
export function Delta({ value, unit = "", lowerIsBetter = false, digits, neutral = false }: { value: number; unit?: string; lowerIsBetter?: boolean; digits?: number; neutral?: boolean }) {
  const flat = Math.abs(value) < (digits === 2 ? 0.005 : 0.05);
  const size = Number.isInteger(value) ? String(Math.abs(value)) : Math.abs(value).toFixed(digits ?? 1).replace(".", dec());
  const good = lowerIsBetter ? value < 0 : value > 0;
  return (
    <span class={`delta ${flat || neutral ? "" : good ? "up" : "down"}`}>
      {flat ? "±0" : `${value > 0 ? "+" : "−"}${size}`}
      {unit}
    </span>
  );
}
