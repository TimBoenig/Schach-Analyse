// The export window: pick where the video goes (TikTok, Reels, Shorts, YouTube,
// Instagram feed, X or own settings), what goes into the file (video with
// sound, video only, the sound alone, a still picture), size, frame rate and
// quality, and which part of the video (all of it, some scenes, or between an
// in and an out point). It shows size, length and the expected file size
// before anything is made. The plan itself is worked out in exportProfiles.ts.
import { useEffect, useMemo, useState } from "preact/hooks";

import { t } from "../../../i18n";
import type { Format } from "../model";
import {
  clock,
  defaultSettings,
  estimateBytes,
  EXPORT_KINDS,
  EXPORT_TARGETS,
  KIND_LABEL,
  planExport,
  PROFILES,
  QUALITIES,
  QUALITY_LABEL,
  sizeFor,
  TARGET_LABEL,
  withTarget,
  type ExportPlan,
  type ExportSettings,
  type RangeMode,
} from "./exportProfiles";
import { parseTimecode, timecode } from "./mediaLibrary";

const STORE_KEY = "schach.studio.export";

/** The last target, quality and kind are remembered in this browser (not the range: that belongs to one video). */
function remembered(): Partial<ExportSettings> {
  try {
    const r = JSON.parse(localStorage.getItem(STORE_KEY) ?? "{}") as Record<string, unknown>;
    return {
      ...(EXPORT_TARGETS.includes(r.target as never) ? { target: r.target as ExportSettings["target"] } : {}),
      ...(QUALITIES.includes(r.quality as never) ? { quality: r.quality as ExportSettings["quality"] } : {}),
    };
  } catch {
    return {};
  }
}

function remember(s: ExportSettings): void {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify({ target: s.target, quality: s.quality }));
  } catch {
    // storage blocked
  }
}

export function ExportDialog(p: {
  format: Format;
  platform: string;
  fps: number;
  name: string;
  scenes: { start: number; dur: number }[];
  total: number;
  /** The playhead (for the in/out buttons and the still picture). */
  time: number;
  /** The selected scene (range "scenes" starts with it). */
  scene: number;
  onExport: (plan: ExportPlan, settings: ExportSettings) => void;
  onClose: () => void;
}) {
  const [s, setS] = useState<ExportSettings>(() => {
    const base = defaultSettings(p.format, p.platform, p.fps, p.name, p.total);
    const r = remembered();
    const fitting = r.target && PROFILES[r.target].formats.includes(p.format) ? withTarget(base, r.target) : base;
    return { ...fitting, quality: r.quality ?? fitting.quality, sceneFrom: p.scene, sceneTo: p.scene, markIn: 0, markOut: p.total };
  });
  const set = (patch: Partial<ExportSettings>) => setS((x) => ({ ...x, ...patch }));
  const plan = useMemo(() => planExport(s.kind === "frame" ? { ...s, range: "marks", markIn: p.time, markOut: p.time } : s, p.format, p.scenes, p.total), [s, p.format, p.scenes, p.total, p.time]);
  const prof = PROFILES[s.target];
  const mb = estimateBytes(plan) / 1e6;
  const [inText, setInText] = useState(timecode(s.markIn));
  const [outText, setOutText] = useState(timecode(s.markOut));
  const setMark = (which: "markIn" | "markOut", v: number) => {
    const x = Math.max(0, Math.min(p.total, v));
    set({ [which]: x, range: "marks" } as Partial<ExportSettings>);
    (which === "markIn" ? setInText : setOutText)(timecode(x));
  };
  const range = (r: RangeMode) => set({ range: r });
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && (e.stopPropagation(), p.onClose());
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [p.onClose]);
  const go = () => {
    remember(s);
    p.onExport(plan, s);
  };

  return (
    <div class="studio-modal" role="dialog" aria-modal="true" aria-label={t("Video exportieren")} onClick={(e) => e.target === e.currentTarget && p.onClose()}>
      <div class="studio-modal-card mx-export">
        <h3>{t("Video exportieren")}</h3>

        <div class="mx-export-grid">
          <label class="mx-field">
            <span>{t("Ziel")}</span>
            <select value={s.target} onChange={(e) => setS(withTarget(s, e.currentTarget.value as ExportSettings["target"]))}>
              {EXPORT_TARGETS.map((id) => (
                <option key={id} value={id}>
                  {TARGET_LABEL[id]()}
                  {PROFILES[id].formats.includes(p.format) ? "" : ` (${PROFILES[id].formats.join(", ")})`}
                </option>
              ))}
            </select>
          </label>

          <label class="mx-field">
            <span>{t("Exportieren als")}</span>
            <select value={s.kind} onChange={(e) => set({ kind: e.currentTarget.value as ExportSettings["kind"] })}>
              {EXPORT_KINDS.map((k) => (
                <option key={k} value={k}>
                  {KIND_LABEL[k]()}
                </option>
              ))}
            </select>
          </label>

          {s.kind !== "audio" && (
            <label class="mx-field">
              <span>{t("Auflösung")}</span>
              <select value={s.side} onChange={(e) => set({ side: Number(e.currentTarget.value) })}>
                {prof.sides.map((side) => {
                  const r = sizeFor(p.format, side);
                  return (
                    <option key={side} value={side}>
                      {r.w} × {r.h}
                    </option>
                  );
                })}
              </select>
            </label>
          )}

          {(s.kind === "av" || s.kind === "video") && (
            <label class="mx-field">
              <span>{t("Bilder pro Sekunde")}</span>
              <select value={s.fps} onChange={(e) => set({ fps: Number(e.currentTarget.value) as ExportSettings["fps"] })}>
                {prof.fps.map((f) => (
                  <option key={f} value={f}>
                    {f} fps
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        {(s.kind === "av" || s.kind === "video") && (
          <div class="mx-row">
            <span class="mx-label">{t("Qualität")}</span>
            <div class="studio-speed">
              {QUALITIES.map((q) => (
                <button key={q} class={s.quality === q ? "on" : ""} onClick={() => set({ quality: q })}>
                  {QUALITY_LABEL[q]()}
                </button>
              ))}
            </div>
          </div>
        )}

        {s.kind !== "frame" ? (
          <div class="mx-row mx-range">
            <span class="mx-label">{t("Bereich")}</span>
            <div class="studio-speed">
              <button class={s.range === "all" ? "on" : ""} onClick={() => range("all")}>
                {t("Ganzes Video")}
              </button>
              <button class={s.range === "scenes" ? "on" : ""} onClick={() => range("scenes")} disabled={!p.scenes.length}>
                {t("Szenen")}
              </button>
              <button class={s.range === "marks" ? "on" : ""} onClick={() => range("marks")}>
                {t("Von – bis")}
              </button>
            </div>
            {s.range === "scenes" && (
              <div class="mx-inline">
                <label>
                  {t("von Szene")}
                  <input type="number" min={1} max={p.scenes.length} value={s.sceneFrom + 1} onInput={(e) => set({ sceneFrom: Math.max(0, Number(e.currentTarget.value) - 1) })} />
                </label>
                <label>
                  {t("bis Szene")}
                  <input type="number" min={1} max={p.scenes.length} value={s.sceneTo + 1} onInput={(e) => set({ sceneTo: Math.max(0, Number(e.currentTarget.value) - 1) })} />
                </label>
              </div>
            )}
            {s.range === "marks" && (
              <div class="mx-inline">
                <label>
                  {t("Anfang")}
                  <input
                    value={inText}
                    onInput={(e) => setInText(e.currentTarget.value)}
                    onBlur={() => {
                      const v = parseTimecode(inText);
                      setMark("markIn", v ?? s.markIn);
                    }}
                    aria-label={t("Anfang")}
                  />
                </label>
                <button class="btn ghost small" onClick={() => setMark("markIn", p.time)} title={t("Abspielposition als Anfang")}>
                  {t("Hier anfangen")}
                </button>
                <label>
                  {t("Ende")}
                  <input
                    value={outText}
                    onInput={(e) => setOutText(e.currentTarget.value)}
                    onBlur={() => {
                      const v = parseTimecode(outText);
                      setMark("markOut", v ?? s.markOut);
                    }}
                    aria-label={t("Ende")}
                  />
                </label>
                <button class="btn ghost small" onClick={() => setMark("markOut", p.time)} title={t("Abspielposition als Ende")}>
                  {t("Hier enden")}
                </button>
              </div>
            )}
          </div>
        ) : (
          <p class="small muted">{t("Das Bild an der Abspielposition ({time}) wird als PNG gespeichert.", { time: timecode(p.time) })}</p>
        )}

        <label class="mx-field mx-name">
          <span>{t("Dateiname")}</span>
          <input value={s.name} onInput={(e) => set({ name: e.currentTarget.value })} />
        </label>

        <p class="small muted mx-summary">
          {s.kind === "audio"
            ? t("WAV, 48 kHz Stereo · {len} · etwa {mb} MB", { len: clock(plan.to - plan.from), mb: mb.toFixed(1) })
            : s.kind === "frame"
              ? t("PNG, {w} × {h}", { w: plan.w, h: plan.h })
              : t("MP4 (H.264{audio}) · {w} × {h} · {fps} fps · {rate} Mbit/s · {len} · etwa {mb} MB", { audio: s.kind === "av" ? " + AAC" : "", w: plan.w, h: plan.h, fps: plan.fps, rate: (plan.videoBitrate / 1e6).toFixed(1), len: clock(plan.to - plan.from), mb: mb.toFixed(1) })}
        </p>
        {plan.warnings.map((w) => (
          <p key={w} class="small studio-warn">
            {w}
          </p>
        ))}

        <div class="studio-modal-actions">
          <button class="btn primary" onClick={go} disabled={s.kind !== "frame" && plan.to - plan.from < 0.1}>
            {t("Exportieren")}
          </button>
          <button class="btn ghost" onClick={p.onClose}>
            {t("Abbrechen")}
          </button>
        </div>
      </div>
    </div>
  );
}
