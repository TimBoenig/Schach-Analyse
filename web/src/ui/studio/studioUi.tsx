// Small form parts shared by the studio's panels and dialogs: labelled fields, segmented choices,
// switches, sliders and foldable sections (open or closed is remembered).
import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";

export function Field({ label, hint, children }: { label: string; hint?: ComponentChildren; children: ComponentChildren }) {
  return (
    <label class="studio-field">
      <span class="studio-label">{label}</span>
      {children}
      {hint && <span class="studio-hint">{hint}</span>}
    </label>
  );
}

/** Choices up to this many show as a segmented row; longer lists become a drop-down, so a panel never turns into a cloud of 20 buttons. */
const SEG_MAX = 6;

export function Seg<T extends string | number>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  if (options.length > SEG_MAX)
    return (
      <select class="studio-select" value={String(value)} onChange={(e) => onChange(options[e.currentTarget.selectedIndex][0])}>
        {options.map(([v, l]) => (
          <option key={String(v)} value={String(v)}>
            {l}
          </option>
        ))}
      </select>
    );
  return (
    <div class="segmented studio-seg">
      {options.map(([v, l]) => (
        <button key={String(v)} class={v === value ? "active" : ""} aria-pressed={v === value} onClick={() => onChange(v)}>
          {l}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label class="studio-toggle">
      <input type="checkbox" checked={checked} onChange={() => onChange(!checked)} />
      <span class="studio-switch" aria-hidden="true" />
      <span>{label}</span>
    </label>
  );
}

export function Slider({ label, value, min, max, step, unit, onChange }: { label: string; value: number; min: number; max: number; step: number; unit: string; onChange: (v: number) => void }) {
  return (
    <label class="studio-field">
      <span class="studio-label">
        {label} <b>{`${Number.isInteger(step) ? value : value.toFixed(step < 0.1 ? 2 : 1)}${unit}`}</b>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onInput={(e) => onChange(Number(e.currentTarget.value))} />
    </label>
  );
}

const SECTIONS_KEY = "schach.studio.sections";
function sectionOpen(id: string, fallback: boolean): boolean {
  try {
    const map = JSON.parse(localStorage.getItem(SECTIONS_KEY) ?? "{}") as Record<string, boolean>;
    return map[id] ?? fallback;
  } catch {
    return fallback;
  }
}
function rememberSection(id: string, open: boolean): void {
  try {
    const map = JSON.parse(localStorage.getItem(SECTIONS_KEY) ?? "{}") as Record<string, boolean>;
    localStorage.setItem(SECTIONS_KEY, JSON.stringify({ ...map, [id]: open }));
  } catch {
    // only a convenience
  }
}

/** A foldable group of the editor: the head shows what is set inside, so a closed group still tells its state. Closed until opened (`defaultOpen` for the one a tab starts with); the choice is remembered. */
export function Section({ id, title, summary, defaultOpen = false, children }: { id: string; title: string; summary?: string; defaultOpen?: boolean; children: ComponentChildren }) {
  const [open, setOpen] = useState(() => sectionOpen(id, defaultOpen));
  return (
    <section class={`studio-sec ${open ? "open" : ""}`}>
      <button
        type="button"
        class="studio-sec-head"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
          rememberSection(id, !open);
        }}
      >
        <span class="studio-sec-title">{title}</span>
        {summary && <span class="studio-sec-sum">{summary}</span>}
        <span class="studio-sec-chev" aria-hidden="true">
          ▾
        </span>
      </button>
      {open && <div class="studio-sec-body">{children}</div>}
    </section>
  );
}

