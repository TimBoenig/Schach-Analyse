// The gallery dock: every ready-made piece of presets.ts as a card with a real picture of it in the video's own look. A click puts
// it in at the playhead, the mouse over a card plays it, the search finds pieces across all groups, and the last used ones sit in
// "Recent". Pieces can also be dragged onto the timeline or the preview. Panel texts go through t(); preset names and lines stay
// English, like the videos they end up in.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { StudioProject } from "../model";
import { dec, t } from "../../../i18n";
import { Icon } from "../studioIcons";
import { findPresets, GALLERY_GROUPS, presetById, presetTarget, PRESET_DRAG_TYPE, PRESETS, promoWanted, setPromoWanted, type GalleryGroup, type Preset } from "./presets";
import { cachedThumb, playPreview, thumbFor, thumbSize } from "./thumbs";
import "./gallery.css";

const RECENT_KEY = "schach.studio.gallery.recent";
const RECENT_MAX = 12;

type Tab = GalleryGroup | "all" | "recent";

function loadRecent(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!presetById(x)).slice(0, RECENT_MAX) : [];
  } catch {
    return [];
  }
}

const WHERE: Record<ReturnType<typeof presetTarget>, () => string> = {
  boundary: () => t("Neue Szene am Abspielkopf"),
  scene: () => t("Auf die Szene am Abspielkopf"),
  time: () => t("Am Abspielkopf"),
  end: () => t("Ans Ende des Videos"),
  video: () => t("Für das ganze Video"),
};

export function GalleryPanel({ project, time, onInsert, onUndo }: { project: StudioProject; time: number; onInsert: (p: Preset) => void; onUndo: () => void }) {
  const [tab, setTab] = useState<Tab>("all");
  const [query, setQuery] = useState("");
  const [recent, setRecent] = useState<string[]>(loadRecent);
  const [done, setDone] = useState<{ name: string; at: number } | null>(null);
  const [promo, setPromo] = useState(promoWanted);
  const shown = useMemo(() => {
    if (tab === "recent") return recent.map((id) => presetById(id)).filter((p): p is Preset => !!p && findPresets("all", query, [p]).length > 0);
    return findPresets(tab, query);
  }, [tab, query, recent]);
  const group = GALLERY_GROUPS.find((g) => g.id === tab);
  // The cards of "All" come grouped under headings, so the long list reads like a library.
  const sections = tab === "all" && !query ? GALLERY_GROUPS.map((g) => ({ g, list: shown.filter((p) => p.group === g.id) })).filter((s) => s.list.length) : [{ g: null, list: shown }];

  const insert = (p: Preset) => {
    onInsert(p);
    const next = [p.id, ...recent.filter((x) => x !== p.id)].slice(0, RECENT_MAX);
    setRecent(next);
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    } catch {
      /* private mode: recent stays for this visit */
    }
    setDone({ name: p.name, at: Date.now() });
  };
  useEffect(() => {
    if (!done) return;
    const id = setTimeout(() => setDone(null), 4000);
    return () => clearTimeout(id);
  }, [done]);

  const [tw, th] = thumbSize(project.video.format);
  return (
    <div class="studio-panel-body gx">
      <div class="gx-search">
        <Icon name="gallery" size={15} />
        <input type="search" placeholder={t("{n} Vorlagen durchsuchen", { n: PRESETS.length })} value={query} onInput={(e) => setQuery((e.target as HTMLInputElement).value)} aria-label={t("Vorlagen durchsuchen")} />
        <select value={tab} onChange={(e) => setTab(e.currentTarget.value as Tab)} aria-label={t("Gruppen")}>
          {(["all", ...(recent.length ? (["recent"] as const) : []), ...GALLERY_GROUPS.map((g) => g.id)] as Tab[]).map((id) => (
            <option key={id} value={id}>
              {id === "all" ? t("Alle") : id === "recent" ? t("Zuletzt") : GALLERY_GROUPS.find((g) => g.id === id)?.label()}
            </option>
          ))}
        </select>
      </div>
      {group && <p class="gx-hint">{group.hint()}</p>}
      {(tab === "templates" || tab === "all") && (
        <label class="gx-promo">
          <input type="checkbox" checked={promo} onChange={(e) => (setPromoWanted(e.currentTarget.checked), setPromo(e.currentTarget.checked))} />
          {t("Vorlagen enden mit EndGameKing-Werbung")}
        </label>
      )}
      <div class="gx-scroll" style={{ "--gx-ratio": `${tw} / ${th}` }}>
        {!shown.length && <p class="gx-empty">{query ? t("Nichts passt zu „{q}“.", { q: query }) : t("Noch nichts benutzt. Eingefügte Vorlagen erscheinen hier.")}</p>}
        {sections.map(({ g, list }) => (
          <section key={g?.id ?? "list"} class="gx-section">
            {g && (
              <h4 class="gx-head">
                <span>{g.label()}</span>
                <button class="gx-more" onClick={() => setTab(g.id)}>
                  {t("Alle {n}", { n: list.length })}
                </button>
              </h4>
            )}
            <div class="gx-grid">
              {(g ? list.slice(0, 6) : list).map((p) => (
                <Card key={p.id} preset={p} project={project} onInsert={() => insert(p)} />
              ))}
            </div>
          </section>
        ))}
      </div>
      <div class="gx-foot" aria-live="polite">
        {done ? (
          <>
            <span class="gx-done">{t("„{name}“ eingefügt", { name: done.name })}</span>
            <button class="gx-undo" onClick={() => (onUndo(), setDone(null))}>
              {t("Rückgängig")}
            </button>
          </>
        ) : (
          <span class="gx-where">{t("Klick: bei {s} s einfügen, oder ziehen", { s: time.toFixed(1).replace(".", dec()) })}</span>
        )}
      </div>
    </div>
  );
}

function Card({ preset, project, onInsert }: { preset: Preset; project: StudioProject; onInsert: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  const live = useRef<HTMLCanvasElement>(null);
  const [img, setImg] = useState<string | null | undefined>(() => cachedThumb(preset, project));
  const [hover, setHover] = useState(false);
  const look = project.style;
  const fmt = project.video.format;
  // Stills are made when the card scrolls into view, and again when the video's look changes.
  useEffect(() => {
    setImg(cachedThumb(preset, project));
    const el = ref.current;
    if (!el) return;
    let gone = false;
    const io = new IntersectionObserver((list) => {
      if (!list.some((e) => e.isIntersecting)) return;
      io.disconnect();
      void thumbFor(preset, project).then((u) => !gone && setImg(u));
    });
    io.observe(el);
    return () => {
      gone = true;
      io.disconnect();
    };
    // eslint-style deps: the look and the format decide the picture.
  }, [preset.id, look, fmt]);
  useEffect(() => {
    if (!hover || !live.current) return;
    return playPreview(preset, project, live.current);
  }, [hover, preset.id, look, fmt]);
  const where = WHERE[presetTarget(preset)]();
  return (
    <button
      ref={ref}
      class={`gx-card k-${preset.kind}`}
      onClick={onInsert}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onFocus={() => setHover(true)}
      onBlur={() => setHover(false)}
      draggable
      onDragStart={(e) => {
        e.dataTransfer?.setData(PRESET_DRAG_TYPE, preset.id);
        e.dataTransfer?.setData("text/plain", preset.name);
        setHover(false);
      }}
      title={`${preset.name}: ${preset.desc}. ${where}.`}
    >
      <span class="gx-thumb">
        {img ? <img src={img} alt="" draggable={false} /> : <span class={`gx-wait${img === null ? " none" : ""}`}>{img === null ? preset.name : ""}</span>}
        {hover && <canvas ref={live} class="gx-live" />}
        <span class="gx-add" aria-hidden="true">
          <Icon name="plus" size={14} />
        </span>
      </span>
      <span class="gx-name">{preset.name}</span>
      <span class="gx-desc">{preset.desc}</span>
    </button>
  );
}
