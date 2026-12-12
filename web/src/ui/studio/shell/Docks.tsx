// Dock areas around the preview: tabs on top, the panel below, a grip on the inner edge to resize the area.
// The tab's right-click menu moves the panel to another area or closes it (Ansicht › Docks opens it again).
import type { ComponentChildren } from "preact";
import { useRef } from "preact/hooks";

import { t } from "../../../i18n";
import type { MenuItem } from "../ContextMenu";
import { Icon } from "../studioIcons";
import type { DockArea, DockDef } from "./docks";
import { entries, type History } from "./history";

type Bind = (items: (e: MouseEvent | PointerEvent) => MenuItem[]) => Record<string, unknown>;

const AREA_LABEL: Record<DockArea, () => string> = { left: () => t("Links"), right: () => t("Rechts"), bottom: () => t("Unten") };

export function DockArea(p: {
  area: DockArea;
  docks: DockDef[];
  front: string | null;
  size: number;
  render: (id: string) => ComponentChildren;
  onFront: (id: string) => void;
  onClose: (id: string) => void;
  onMove: (id: string, area: DockArea) => void;
  onResize: (px: number) => void;
  bindMenu: Bind;
  /** Extra buttons in the tab row (right side), e.g. the scene count and "+" of the scene list. */
  extra?: (id: string) => ComponentChildren;
  /** The area has an icon rail (DockRail) that picks the panel: a title row with a fold button sits on top instead of tabs
   * (the tabs stay in the markup for narrow screens, where the rail is not shown). */
  railed?: boolean;
  onFold?: () => void;
}) {
  const { area, docks, front } = p;
  const startRef = useRef<{ x: number; y: number; size: number } | null>(null);
  if (!docks.length) return null;
  const tabMenu = (d: DockDef): MenuItem[] => [
    ...(["left", "right", "bottom"] as DockArea[])
      .filter((a) => a !== area)
      .map((a) => ({ label: t("Nach {area} verschieben", { area: AREA_LABEL[a]() }), onClick: () => p.onMove(d.id, a) })),
    { sep: true },
    { label: t("„{name}“ schließen", { name: d.title() }), onClick: () => p.onClose(d.id) },
  ];
  const onGrip = (e: PointerEvent) => {
    e.preventDefault();
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    startRef.current = { x: e.clientX, y: e.clientY, size: p.size };
  };
  const onGripMove = (e: PointerEvent) => {
    const s = startRef.current;
    if (!s) return;
    const d = area === "left" ? e.clientX - s.x : area === "right" ? s.x - e.clientX : s.y - e.clientY;
    p.onResize(s.size + d);
  };
  return (
    <section class={`nle-dock nle-dock-${area} ${p.railed ? "railed" : ""} ${docks.length === 1 ? "single" : ""}`} aria-label={docks.map((d) => d.title()).join(", ")}>
      {p.railed && front && (
        <div class="nle-dock-head">
          <h2>{docks.find((d) => d.id === front)?.title()}</h2>
          <span class="nle-dock-gap" />
          {p.extra?.(front)}
          <button class="nle-dock-close" onClick={p.onFold} title={t("Bereich einklappen")} aria-label={t("Bereich einklappen")}>
            <Icon name="back" size={14} />
          </button>
        </div>
      )}
      <div class="nle-dock-tabs" role="tablist">
        {docks.map((d) => (
          <button key={d.id} role="tab" aria-selected={d.id === front} class={d.id === front ? "on" : ""} onClick={() => p.onFront(d.id)} title={d.desc?.()} {...p.bindMenu(() => tabMenu(d))}>
            <Icon name={d.icon} size={14} />
            <span>{d.title()}</span>
          </button>
        ))}
        <span class="nle-dock-gap" />
        {front && p.extra?.(front)}
        {front && (
          <button class="nle-dock-close" onClick={() => p.onClose(front)} title={t("Dock schließen (Ansicht › Docks öffnet es wieder)")} aria-label={t("Dock schließen")}>
            <Icon name="close" size={13} />
          </button>
        )}
      </div>
      <div class="nle-dock-body" role="tabpanel">
        {front && p.render(front)}
      </div>
      <div
        class={`nle-grip nle-grip-${area}`}
        role="separator"
        aria-orientation={area === "bottom" ? "horizontal" : "vertical"}
        aria-label={t("Größe ändern")}
        onPointerDown={onGrip}
        onPointerMove={onGripMove}
        onPointerUp={() => (startRef.current = null)}
        onDblClick={() => p.onResize(area === "bottom" ? 260 : area === "left" ? 264 : 372)}
      />
    </section>
  );
}

/**
 * Vertical icon rail on the left edge, as modern editors have it: one button per panel of the left area (closed panels
 * too, so nothing gets lost), the open one is lit; a click on the lit one folds the panel away, a click on any other
 * opens it. Right-click moves a panel to another area.
 */
export function DockRail(p: {
  docks: DockDef[];
  front: string | null;
  folded: boolean;
  onPick: (id: string) => void;
  onMove: (id: string, area: DockArea) => void;
  bindMenu: Bind;
}) {
  if (!p.docks.length) return null;
  return (
    <nav class="nle-rail" aria-label={t("Bereiche")}>
      {p.docks.map((d) => {
        const on = !p.folded && d.id === p.front;
        return (
          <button
            key={d.id}
            class={`nle-rail-btn ${on ? "on" : ""} ${d.sep ? "sep" : ""}`}
            aria-pressed={on}
            title={d.desc ? `${d.title()}: ${d.desc()}` : d.title()}
            onClick={() => p.onPick(d.id)}
            {...p.bindMenu(() =>
              (["right", "bottom"] as DockArea[]).map((a) => ({ label: t("Nach {area} verschieben", { area: AREA_LABEL[a]() }), onClick: () => p.onMove(d.id, a) })),
            )}
          >
            <Icon name={d.icon} size={20} />
            <span>{d.short?.() ?? d.title()}</span>
          </button>
        );
      })}
    </nav>
  );
}

/** Every step of the undo history; a click jumps there (later steps stay as redo until the next change). */
export function HistoryPanel({ history, onJump, onClear }: { history: History; onJump: (index: number) => void; onClear: () => void }) {
  const rows = entries(history);
  return (
    <div class="nle-history">
      <ol>
        {rows.map((r, i) => (
          <li key={i} class={r.state}>
            <button onClick={() => onJump(i)} disabled={r.state === "now"} aria-current={r.state === "now" ? "step" : undefined}>
              <span class="lab">{r.label}</span>
              {r.at ? <time>{new Date(r.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</time> : null}
            </button>
          </li>
        ))}
      </ol>
      <p class="nle-history-foot">
        {t("{n} Schritte", { n: history.past.length })}
        <button class="studio-link" onClick={onClear} disabled={!history.past.length && !history.future.length}>
          {t("Verlauf leeren")}
        </button>
      </p>
    </div>
  );
}

/** Bottom line of the editor: playhead, scene, format, save state and a hint for the keys. */
export function StatusBar({ items, hint }: { items: ComponentChildren[]; hint?: ComponentChildren }) {
  return (
    <footer class="nle-status" role="status">
      {items.filter(Boolean).map((it, i) => (
        <span key={i}>{it}</span>
      ))}
      <span class="nle-status-gap" />
      {hint && <span class="nle-status-hint">{hint}</span>}
    </footer>
  );
}
