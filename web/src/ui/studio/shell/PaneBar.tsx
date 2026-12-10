// Narrow screens (a phone, an iPad held upright): there is no room for three dock areas around the preview, so one of them
// fills the space under it and this bar at the foot switches between them, as tab bars in phone apps do. Wider screens
// hide the bar (touch.css) and show all areas at once.
import { areaOf, docksIn, DOCKS, showDock, type DockArea, type DockDef, type DockLayout } from "./docks";
import { Icon, type IconName } from "../studioIcons";
import { t } from "../../../i18n";

const PANES: { area: DockArea; icon: IconName; label: () => string }[] = [
  { area: "left", icon: "media", label: () => t("Bibliothek") },
  { area: "bottom", icon: "clock", label: () => t("Zeitleiste") },
  { area: "right", icon: "tools", label: () => t("Eigenschaften") },
];

export function PaneBar(p: { pane: DockArea; onPick: (area: DockArea) => void }) {
  return (
    <nav class="nle-panes" role="tablist" aria-label={t("Bereich")}>
      {PANES.map((x) => (
        <button key={x.area} role="tab" aria-selected={p.pane === x.area} class={p.pane === x.area ? "on" : ""} onClick={() => p.onPick(x.area)}>
          <Icon name={x.icon} size={20} />
          <span>{x.label()}</span>
        </button>
      ))}
    </nav>
  );
}

/** The layout after picking a pane: a folded left panel unfolds, an empty area opens its first panel. */
export function paneLayout(layout: DockLayout, area: DockArea, defs: DockDef[] = DOCKS): DockLayout {
  let next = area === "left" && layout.fold ? { ...layout, fold: false } : layout;
  if (!docksIn(next, area, defs).length) {
    const first = defs.find((d) => areaOf(next, d.id, defs) === area);
    if (first) next = showDock(next, first.id, defs);
  }
  return next;
}
