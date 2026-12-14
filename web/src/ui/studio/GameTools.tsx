// The editor parts of game videos with a speaker:
// - "Partie": players and event on the name plates, hold times for all moves, pauses, and the speaker mode;
// - "Ebenen": the free subtitle track (SRT in and out, timing at the playhead) and pictures over the video;
// - the speaker mode itself: speak (or play the recorded voice) and tap at every move, the taps become the timing.
import { isMotion, MOTION, MOTION_STYLES, type MotionStyle } from "./motion/ids";
import { useEffect, useRef, useState } from "preact/hooks";

import { captionsFromScenes, captionsFromSpeech, insertCaption, parseSrt, shiftCaptions, toSrt } from "./captions";
import { captionsFromWords, transcribe } from "./autoCaptions";
import { FILE_PREFIX } from "../../brand";
import { gameSubtitle, gameTitle } from "./gameVideo";
import {
  CARD_LABEL,
  OVERLAY_ANIMS,
  OVERLAY_FRAMES,
  newId,
  scene as makeScene,
  SUB_LOOKS,
  TEXT_STYLES,
  type Caption,
  type Overlay,
  type OverlayAnim,
  type OverlayFrame,
  type StudioProject,
  type StudioVideo,
  type SubLook,
  type TextStyle,
} from "./model";
import { imageAspect, overlayImage, OVERLAY_SPOTS, spotPlace, TEXT_ASPECT, type OverlaySpot } from "./overlays";
import type { GameInfo } from "./pgnGame";
import { download } from "./record";
import { Field, Section, Seg, Slider, Toggle } from "./studioUi";
import { isLesson, type Timeline } from "./timeline";
import { applyTaps } from "./voiceSync";
import { dec, lang, t } from "../../i18n";

const clock = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0").replace(".", dec())}`;

/** Short name of a scene for pickers: its moves, else its card or title. */
export function sceneName(p: StudioProject, i: number): string {
  const s = p.scenes[i];
  if (!s) return "";
  const what = s.moves.trim() || s.title.trim() || (s.card !== "none" ? CARD_LABEL[s.card] : t("Ohne Titel"));
  return `${i + 1} · ${what.length > 34 ? `${what.slice(0, 33)}…` : what}`;
}

const EMPTY_INFO: GameInfo = { white: "", black: "", whiteElo: "", blackElo: "", whiteTitle: "", blackTitle: "", event: "", site: "", year: "", date: "", round: "", result: "", eco: "", opening: "", annotator: "" };

// ---------- tab "Partie" ----------

export function GamePanel(p: {
  project: StudioProject;
  timeline: Timeline;
  sel: number;
  hasVoice: boolean;
  onProject: (fn: (p: StudioProject) => StudioProject) => void;
  onVideo: (patch: Partial<StudioVideo>) => void;
  onPgn: () => void;
  onSession: (mode: "record" | "tap", from: number) => void;
}) {
  const { project, timeline, sel } = p;
  const info = project.players;
  const v = project.video;
  const [hold, setHold] = useState(3);
  const setInfo = (patch: Partial<GameInfo>) => p.onProject((x) => ({ ...x, players: { ...(x.players ?? EMPTY_INFO), ...patch } }));
  const moveScenes = project.scenes.filter((s) => s.moves.trim() && !s.leadIn).length;
  const setAll = (from: number) =>
    p.onProject((x) => {
      const speed = Math.max(0.3, x.video.speed || 1);
      return {
        ...x,
        scenes: x.scenes.map((s, i) => {
          if (i < from || !s.moves.trim() || s.leadIn) return s;
          const floor = timeline.scenes[i]?.floorDur ?? 0;
          return { ...s, duration: hold * speed, squeeze: hold < floor - 1e-6 };
        }),
      };
    });
  const insertPause = () =>
    p.onProject((x) => {
      const list = x.scenes.slice();
      list.splice(sel + 1, 0, makeScene({ duration: 2, camera: x.scenes[sel]?.camera ?? "white" }));
      return { ...x, scenes: list };
    });
  const field = (label: string, key: keyof GameInfo, placeholder = "") => (
    <Field label={label}>
      <input value={info?.[key] ?? ""} placeholder={placeholder} onInput={(e) => setInfo({ [key]: e.currentTarget.value })} />
    </Field>
  );
  return (
    <div class="studio-form game-panel">
      <Section id="game-voice" defaultOpen title={t("Sprecher-Modus")} summary={p.hasVoice ? t("Stimme vorhanden") : t("noch keine Stimme")}>
        <p class="studio-hint">{t("Sprich frei über die Partie und tippe bei jedem Zug auf Weiter (Leertaste oder →). So landet jeder Zug genau dann, wenn du über ihn sprichst. Der Teleprompter zeigt deinen Sprechtext.")}</p>
        <div class="game-voice-actions">
          <button class="btn primary" onClick={() => p.onSession("record", 0)}>
            {t("● Einsprechen und Züge tippen")}
          </button>
          <button class="btn ghost" disabled={!p.hasVoice} onClick={() => p.onSession("tap", 0)} title={p.hasVoice ? "" : t("Erst eine Stimme aufnehmen oder im Tab Ton eine Datei laden.")}>
            {t("Zur vorhandenen Stimme tippen")}
          </button>
          {sel > 0 && p.hasVoice && (
            <button class="btn ghost" onClick={() => p.onSession("tap", sel)}>
              {t("Ab Szene {n} neu tippen", { n: sel + 1 })}
            </button>
          )}
        </div>
        <p class="studio-hint">{t("Eigene Aufnahme aus einem anderen Programm? Im Tab Ton als Datei laden und dann dazu tippen.")}</p>
      </Section>

      <Section id="game-timing" title={t("Haltezeit und Pausen")} summary={t("{n} Zug-Szenen", { n: moveScenes })}>
        <Slider label={t("Zeit pro Zug")} value={hold} min={0.5} max={12} step={0.1} unit=" s" onChange={setHold} />
        <div class="game-row">
          <button class="btn ghost" onClick={() => setAll(0)}>
            {t("Für alle Züge")}
          </button>
          {sel > 0 && (
            <button class="btn ghost" onClick={() => setAll(sel)}>
              {t("Ab Szene {n}", { n: sel + 1 })}
            </button>
          )}
        </div>
        <div class="game-row">
          <button class="btn ghost" onClick={insertPause}>
            {t("Pause nach Szene {n} einfügen", { n: sel + 1 })}
          </button>
        </div>
        <p class="studio-hint">{t("Eine Pause ist eine Szene ohne Zug: Das Brett steht, du erklärst. Einzelne Längen ziehst du in der Zeitleiste unter dem Bild.")}</p>
      </Section>

      <Section id="game-players" title={t("Spieler und Turnier")} summary={info ? gameTitle(info) : t("keine Partie geladen")}>
        {!info && (
          <div class="game-empty">
            <p class="studio-hint">{t("Lade eine Partie aus einer PGN-Datei: Spieler, Elo, Turnier und Jahr werden übernommen.")}</p>
            <div class="game-row">
              <button class="btn primary" onClick={p.onPgn}>
                {t("PGN laden")}
              </button>
              <button class="btn ghost" onClick={() => setInfo({})}>
                {t("Von Hand eintragen")}
              </button>
            </div>
          </div>
        )}
        {info && (
          <>
            <Toggle label={t("Namensschilder am Brett")} checked={v.nameplates} onChange={(nameplates) => p.onVideo({ nameplates })} />
            {project.scenes.some((s) => s.clocks) && <Toggle label={t("Bedenkzeit auf den Schildern")} checked={v.clocks} onChange={(clocks) => p.onVideo({ clocks })} />}
            <div class="game-grid">
              {field(t("Weiß"), "white")}
              {field(t("Elo"), "whiteElo")}
              {field(t("Titel"), "whiteTitle", "GM")}
              {field(t("Schwarz"), "black")}
              {field(t("Elo"), "blackElo")}
              {field(t("Titel"), "blackTitle", "IM")}
            </div>
            {field(t("Turnier"), "event")}
            <div class="game-grid two">
              {field(t("Ort"), "site")}
              {field(t("Jahr"), "year")}
              {field(t("Runde"), "round")}
              {field(t("Ergebnis"), "result", "1-0")}
            </div>
            <p class="studio-hint">{gameSubtitle(info) || "…"}</p>
            <button
              class="btn ghost"
              onClick={() =>
                p.onProject((x) => {
                  const i = x.scenes.findIndex((s) => s.card === "intro");
                  if (i < 0 || !x.players) return x;
                  const lesson = isLesson(x);
                  const info = x.players;
                  const label = [info.event, info.year].filter(Boolean).join(" ") || gameSubtitle(info);
                  return { ...x, scenes: x.scenes.map((s, k) => (k === i ? { ...s, title: gameTitle(info), label, ...(lesson ? { text: [info.site, info.round].filter(Boolean).join(" · ") } : {}) } : s)) };
                })
              }
            >
              {t("Titelkarte damit neu beschriften")}
            </button>
          </>
        )}
      </Section>
    </div>
  );
}

// ---------- tab "Ebenen" ----------

const SUB_LOOK_LABEL: Record<SubLook, () => string> = { box: () => t("Kasten"), outline: () => t("Kontur"), bar: () => t("Balken") };
const ANIM_LABEL: Record<OverlayAnim, () => string> = { fade: () => t("Blende"), slide: () => t("Schieben"), zoom: () => t("Zoom"), pop: () => t("Pop"), drift: () => t("Langsamer Zoom") };
const FRAME_LABEL: Record<OverlayFrame, () => string> = { none: () => t("Ohne"), round: () => t("Rund"), photo: () => t("Foto-Rand"), circle: () => t("Kreis") };
export const TEXT_STYLE_LABEL: Record<TextStyle, () => string> = {
  // The gallery's motion layers keep their English gallery names.
  ...(Object.fromEntries(MOTION_STYLES.map((st) => [st, () => MOTION[st].name])) as Record<MotionStyle, () => string>),
  lower: () => t("Bauchbinde"),
  title: () => t("Titel"),
  note: () => t("Notiz"),
  quote: () => t("Zitat"),
  tag: () => t("Etikett"),
  logo: () => t("Logo"),
  comment: () => t("Kommentar-Antwort"),
  follow: () => t("Folgen-Aufruf"),
  counter: () => t("Zähler"),
  engage: () => t("Gefällt mir, Kommentar, Speichern"),
  ring: () => t("Ring mit Zahl"),
  bars: () => t("Balken-Statistik"),
  versus: () => t("Versus-Schild"),
  eval: () => t("Bewertungsbalken"),
  rating: () => t("Rating-Chip"),
  streak: () => t("Serien-Punkte"),
  check: () => t("Häkchen"),
  alert: () => t("Patzer-Stempel"),
  countdown: () => t("Countdown"),
  badge: () => t("Medaille"),
  headline: () => t("Nachrichten-Banner"),
  ticker: () => t("Laufband"),
  burst: () => t("Wort-Einschlag"),
  typed: () => t("Tipp-Zeile"),
  glitch: () => t("Glitch-Text"),
  marker: () => t("Textmarker"),
  slab: () => t("Namensbalken (voll)"),
};
const SPOT_LABEL: Record<OverlaySpot, () => string> = { tl: () => "↖", tr: () => "↗", center: () => "●", bl: () => "↙", br: () => "↘", left: () => t("Links"), right: () => t("Rechts"), full: () => t("Ganz") };

export function LayersPanel(p: {
  project: StudioProject;
  timeline: Timeline;
  time: number;
  sel: number;
  overlay: string | null;
  size: [number, number];
  onOverlay: (id: string | null) => void;
  onProject: (fn: (p: StudioProject) => StudioProject) => void;
  onVideo: (patch: Partial<StudioVideo>) => void;
  onSeek: (t: number) => void;
  onAddImage: (file: File) => void;
  /** Photos and films as free layers of the timeline (moved, resized and faded like a text layer). */
  onAddMedia?: (files: File[]) => void;
  onAddText: (style: TextStyle) => void;
  onRemoveOverlay: (o: Overlay) => void;
  /** The own voice (or the sound clips) as one 16 kHz signal for automatic subtitles; null when the video has no sound of its own. */
  voiceSignal?: (() => Promise<Float32Array>) | null;
}) {
  const { project, timeline, time } = p;
  const v = project.video;
  const caps = project.captions ?? [];
  const short = !isLesson(project);
  const setCaps = (fn: (c: Caption[]) => Caption[]) => p.onProject((x) => ({ ...x, captions: fn(x.captions ?? []).sort((a, b) => a.start - b.start) }));
  const editCap = (id: string, patch: Partial<Caption>) => setCaps((list) => list.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  const listRef = useRef<HTMLOListElement>(null);
  const activeId = caps.find((c) => time >= c.start && time < c.end)?.id;
  const ov = (project.overlays ?? []).find((o) => o.id === p.overlay) ?? null;
  const editOv = (patch: Partial<Overlay>) => p.onProject((x) => ({ ...x, overlays: (x.overlays ?? []).map((o) => (o.id === p.overlay ? { ...o, ...patch } : o)) }));
  const [W, H] = p.size;
  const fill = (from: "scenes" | "speech") => {
    const list = from === "scenes" ? captionsFromScenes(timeline, short) : captionsFromSpeech(timeline, short);
    if (caps.length && !window.confirm?.(t("Die eigene Untertitel-Spur wird ersetzt. Weiter?"))) return;
    p.onProject((x) => ({ ...x, captions: list, video: { ...x.video, subtitles: "track" } }));
  };
  const readSrt = async (file: File) => {
    const list = parseSrt(await file.text());
    if (!list.length) return window.alert?.(t("In der Datei stehen keine lesbaren Untertitel (SRT oder VTT)."));
    p.onProject((x) => ({ ...x, captions: list, video: { ...x.video, subtitles: "track" } }));
  };
  const [asrLang, setAsrLang] = useState<"de" | "en">(project.lang ?? (lang() === "en" ? "en" : "de"));
  const [asrNote, setAsrNote] = useState("");
  const [asrBusy, setAsrBusy] = useState(false);
  const recognise = async () => {
    if (!p.voiceSignal || asrBusy) return;
    if (caps.length && !window.confirm?.(t("Die eigene Untertitel-Spur wird ersetzt. Weiter?"))) return;
    setAsrBusy(true);
    setAsrNote(t("Bereite die Aufnahme vor …"));
    try {
      const words = await transcribe(await p.voiceSignal(), asrLang, (phase, share) =>
        setAsrNote(phase === "load" ? t("Lade die Spracherkennung (einmalig etwa 80 MB) … {n} %", { n: Math.round(share * 100) }) : t("Höre zu … {n} %", { n: Math.round(share * 100) })),
      );
      if (!words.length) return setAsrNote(t("In der Aufnahme ist keine Sprache zu hören."));
      const list = captionsFromWords(words, short);
      p.onProject((x) => ({ ...x, captions: list, video: { ...x.video, subtitles: "track" } }));
      setAsrNote(t("{n} Zeilen erkannt. Prüf sie kurz: Namen und Züge verhört die Erkennung manchmal.", { n: list.length }));
    } catch {
      setAsrNote(t("Die Spracherkennung ließ sich nicht laden. Prüf die Verbindung und versuch es noch einmal."));
    } finally {
      setAsrBusy(false);
    }
  };
  const saveSrt = () => {
    const list = v.subtitles === "track" ? caps : captionsFromScenes(timeline, short);
    download(new Blob([toSrt(list)], { type: "application/x-subrip" }), `${FILE_PREFIX}-${project.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "video"}.srt`);
  };
  useEffect(() => {
    // The line being spoken stays in view while the video plays.
    const el = listRef.current?.querySelector<HTMLElement>("li.now");
    el?.scrollIntoView?.({ block: "nearest" });
  }, [activeId]);

  return (
    <div class="studio-form layers-panel">
      <Section id="layers-subs" defaultOpen title={t("Untertitel")} summary={v.subtitles === "track" ? t("Eigene Spur · {n} Zeilen", { n: caps.length }) : v.subtitles === "off" ? t("Aus") : t("Aus den Szenentexten")}>
        <Field label={t("Quelle")} hint={v.subtitles === "track" ? t("Eigene Zeiten, unabhängig von den Szenen: passt zu frei gesprochenem Text.") : v.subtitles === "off" ? t("Keine Untertitel im Video. Karten behalten ihren eigenen Text.") : t("Jede Szene zeigt ihren Untertitel aus dem Tab Szene.")}>
          <Seg value={v.subtitles} options={[["scenes", t("Szenentexte")], ["track", t("Eigene Spur")], ["off", t("Aus")]]} onChange={(subtitles) => p.onVideo({ subtitles })} />
        </Field>
        <Field label={t("Automatisch aus deiner Stimme")} hint={p.voiceSignal ? t("Die Erkennung läuft in deinem Browser: kostenlos, die Aufnahme verlässt das Gerät nicht.") : t("Nimm zuerst im Tab Ton deine Stimme auf oder lege eine Tondatei in die Zeitleiste.")}>
          <div class="game-row wrap">
            <Seg value={asrLang} options={[["de", t("Deutsch")], ["en", t("Englisch")]]} onChange={setAsrLang} />
            <button class="btn primary" disabled={!p.voiceSignal || asrBusy} onClick={() => void recognise()}>
              {asrBusy ? t("Erkenne …") : t("Untertitel erkennen")}
            </button>
          </div>
          {asrNote && <p class="studio-hint" role="status">{asrNote}</p>}
        </Field>
        <div class="game-row wrap">
          <button class="btn ghost" onClick={() => fill("speech")}>
            {t("Aus Sprechtext erzeugen")}
          </button>
          <button class="btn ghost" onClick={() => fill("scenes")}>
            {t("Aus Szenentexten erzeugen")}
          </button>
          <label class="btn ghost">
            {t("SRT laden")}
            <input type="file" accept=".srt,.vtt,text/plain" hidden onChange={(e) => e.currentTarget.files?.[0] && void readSrt(e.currentTarget.files[0])} />
          </label>
          <button class="btn ghost" onClick={saveSrt}>
            {t("SRT speichern")}
          </button>
        </div>
        {v.subtitles === "track" && (
          <>
            <Field label={t("Aussehen")}>
              <Seg value={v.subLook} options={SUB_LOOKS.map((k) => [k, SUB_LOOK_LABEL[k]()] as [SubLook, string])} onChange={(subLook) => p.onVideo({ subLook })} />
            </Field>
            <Field label={t("Position")}>
              <Seg value={v.subPos} options={[["bottom", t("Unten")], ["top", t("Oben")]]} onChange={(subPos) => p.onVideo({ subPos })} />
            </Field>
            <Slider label={t("Schriftgröße")} value={v.subSize} min={0.6} max={1.8} step={0.05} unit="×" onChange={(subSize) => p.onVideo({ subSize })} />
            <div class="game-row wrap">
              <button class="btn primary" onClick={() => setCaps((list) => insertCaption(list, time))}>
                {t("+ Zeile bei {time}", { time: clock(time) })}
              </button>
              <span class="game-shift" role="group" aria-label={t("Alle Zeilen verschieben")}>
                <button class="btn ghost" onClick={() => setCaps((list) => shiftCaptions(list, -0.1))} title={t("Alle Zeilen 0,1 s früher")}>
                  −0,1 s
                </button>
                <button class="btn ghost" onClick={() => setCaps((list) => shiftCaptions(list, 0.1))} title={t("Alle Zeilen 0,1 s später")}>
                  +0,1 s
                </button>
              </span>
            </div>
            {caps.length === 0 && <p class="studio-hint">{t("Noch keine Zeilen. Erzeuge sie aus dem Sprechtext, lade eine SRT-Datei (zum Beispiel aus CapCut oder Whisper) oder setze sie einzeln an der Abspielposition.")}</p>}
            <ol class="cap-list" ref={listRef}>
              {caps.map((c) => (
                <li key={c.id} class={c.id === activeId ? "now" : ""}>
                  <div class="cap-times">
                    <button class="cap-jump" onClick={() => p.onSeek(c.start + 0.01)} title={t("Hierhin springen")}>
                      ▶
                    </button>
                    <input type="number" step={0.1} min={0} value={c.start.toFixed(2)} onChange={(e) => editCap(c.id, { start: Math.max(0, Number(e.currentTarget.value) || 0) })} aria-label={t("Anfang")} />
                    <button onClick={() => editCap(c.id, { start: Math.round(time * 100) / 100, end: Math.max(c.end, time + 0.3) })} title={t("Anfang auf Abspielposition")}>
                      ⇤
                    </button>
                    <input type="number" step={0.1} min={0} value={c.end.toFixed(2)} onChange={(e) => editCap(c.id, { end: Math.max(c.start + 0.1, Number(e.currentTarget.value) || 0) })} aria-label={t("Ende")} />
                    <button onClick={() => editCap(c.id, { end: Math.max(c.start + 0.1, Math.round(time * 100) / 100) })} title={t("Ende auf Abspielposition")}>
                      ⇥
                    </button>
                    <button class="cap-del" onClick={() => setCaps((list) => list.filter((x) => x.id !== c.id))} title={t("Löschen")}>
                      ✕
                    </button>
                  </div>
                  <textarea rows={1} value={c.text} onInput={(e) => editCap(c.id, { text: e.currentTarget.value })} aria-label={t("Text")} />
                </li>
              ))}
            </ol>
            <p class="studio-hint">{t("*Sternchen* färben ein Wort in der Schlüsselfarbe. Für YouTube kannst du die SRT-Datei auch getrennt hochladen.")}</p>
          </>
        )}
      </Section>

      <Section id="layers-images" title={t("Bilder und Text")} summary={t("{n} Ebenen", { n: project.overlays?.length ?? 0 })}>
        <label class="btn primary layers-add">
          {t("+ Bild hinzufügen")}
          <input type="file" accept="image/*" hidden onChange={(e) => {
            const f = e.currentTarget.files?.[0];
            if (f) p.onAddImage(f);
            e.currentTarget.value = "";
          }} />
        </label>
        {p.onAddMedia && (
          <label class="btn layers-add" title={t("Foto oder Film aus deinen Dateien: im Bild verschieben, an der Ecke größer ziehen, Dauer in der Zeitleiste")}>
            {t("+ Foto oder Film einfügen")}
            <input type="file" accept="image/*,video/*" multiple hidden onChange={(e) => {
              const files = [...(e.currentTarget.files ?? [])];
              if (files.length) p.onAddMedia?.(files);
              e.currentTarget.value = "";
            }} />
          </label>
        )}
        <div class="text-add">
          {/* The motion layers are picked in the gallery (with a preview), not from this row of buttons. */}
          {TEXT_STYLES.filter((st) => !isMotion(st)).map((st) => (
            <button key={st} class={`text-add-btn ts-${st}`} onClick={() => p.onAddText(st)}>
              <i />
              {TEXT_STYLE_LABEL[st]()}
            </button>
          ))}
        </div>
        <p class="studio-hint">{t("Bilder und Texte erscheinen ab der aktuellen Szene. Im Vorschaubild verschiebst du sie mit der Maus, in der Zeitleiste änderst du, wie lange sie bleiben.")}</p>
        <ul class="ov-list">
          {(project.overlays ?? []).map((o) => {
            const a = project.scenes.findIndex((s) => s.id === o.from);
            const b = project.scenes.findIndex((s) => s.id === o.to);
            const text = o.kind === "text";
            return (
              <li key={o.id} class={`${o.id === p.overlay ? "on" : ""} ${text ? "is-text" : ""}`}>
                <button onClick={() => {
                  p.onOverlay(o.id === p.overlay ? null : o.id);
                  const c = timeline.scenes[a];
                  if (c) p.onSeek(c.start + o.delay + Math.min(1, c.dur / 2));
                }}>
                  <b>{text ? (o.text || TEXT_STYLE_LABEL[o.textStyle ?? "lower"]()) : o.name || t("Bild")}</b>
                  <span>
                    {text ? `${TEXT_STYLE_LABEL[o.textStyle ?? "lower"]()} · ` : ""}
                    {a === b ? t("Szene {a}", { a: a + 1 }) : t("Szene {a} bis {b}", { a: a + 1, b: b + 1 })}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {ov && (
          <div class="ov-edit">
            {ov.kind === "text" && (
              <>
                <Field label={t("Art")}>
                  <select value={ov.textStyle ?? "lower"} onChange={(e) => editOv({ textStyle: e.currentTarget.value as TextStyle })}>
                    {TEXT_STYLES.map((k) => (
                      <option key={k} value={k}>
                        {TEXT_STYLE_LABEL[k]()}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={ov.textStyle === "logo" ? t("Name (leer = EndGameKing)") : t("Text")}>
                  <input value={ov.text ?? ""} maxLength={160} onInput={(e) => editOv({ text: e.currentTarget.value })} />
                </Field>
                {ov.textStyle !== "tag" && (
                  <Field label={ov.textStyle === "quote" ? t("Quelle") : ov.textStyle === "logo" ? t("Adresse (leer = endgameking.com)") : t("Zweite Zeile")}>
                    <input value={ov.sub ?? ""} maxLength={160} onInput={(e) => editOv({ sub: e.currentTarget.value })} />
                  </Field>
                )}
              </>
            )}
            <Field label={t("Von Szene")}>
              <select value={ov.from} onChange={(e) => {
                const from = e.currentTarget.value;
                const ia = project.scenes.findIndex((s) => s.id === from);
                const ib = project.scenes.findIndex((s) => s.id === ov.to);
                editOv({ from, to: ib < ia ? from : ov.to });
              }}>
                {project.scenes.map((s, i) => (
                  <option key={s.id} value={s.id}>
                    {sceneName(project, i)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t("Bis Szene")}>
              <select value={ov.to} onChange={(e) => editOv({ to: e.currentTarget.value })}>
                {project.scenes.map((s, i) =>
                  i < project.scenes.findIndex((x) => x.id === ov.from) ? null : (
                    <option key={s.id} value={s.id}>
                      {sceneName(project, i)}
                    </option>
                  ),
                )}
              </select>
            </Field>
            <div class="game-row">
              <button class="btn ghost" onClick={() => editOv({ from: project.scenes[p.sel].id, to: project.scenes.findIndex((x) => x.id === ov.to) < p.sel ? project.scenes[p.sel].id : ov.to })}>
                {t("Ab aktueller Szene")}
              </button>
              <button class="btn ghost" onClick={() => editOv({ to: project.scenes[Math.max(p.sel, project.scenes.findIndex((x) => x.id === ov.from))].id })}>
                {t("Bis aktuelle Szene")}
              </button>
            </div>
            <Slider label={t("Verzögerung")} value={ov.delay} min={0} max={10} step={0.1} unit=" s" onChange={(delay) => editOv({ delay })} />
            <Field label={t("Platz")}>
              <div class="ov-spots">
                {OVERLAY_SPOTS.map((spot) => (
                  <button key={spot} onClick={() => {
                    const img = ov.kind === "text" ? null : overlayImage(ov.asset);
                    editOv(spotPlace(spot, ov.kind === "text" ? TEXT_ASPECT[ov.textStyle ?? "lower"] : ov.frame === "circle" ? 1 : img ? imageAspect(img) : 1.5, W, H, v.safeZone));
                  }}>
                    {SPOT_LABEL[spot]()}
                  </button>
                ))}
              </div>
            </Field>
            <Slider label={t("Größe")} value={Math.round(ov.size * 100)} min={5} max={100} step={1} unit=" %" onChange={(n) => editOv({ size: n / 100 })} />
            <Slider label={t("Waagrecht")} value={Math.round(ov.x * 100)} min={0} max={100} step={1} unit=" %" onChange={(n) => editOv({ x: n / 100 })} />
            <Slider label={t("Senkrecht")} value={Math.round(ov.y * 100)} min={0} max={100} step={1} unit=" %" onChange={(n) => editOv({ y: n / 100 })} />
            <Field label={t("Einblendung")}>
              <Seg value={ov.anim} options={OVERLAY_ANIMS.map((k) => [k, ANIM_LABEL[k]()] as [OverlayAnim, string])} onChange={(anim) => editOv({ anim })} />
            </Field>
            <Slider label={t("Blende")} value={ov.fade} min={0} max={2} step={0.05} unit=" s" onChange={(fade) => editOv({ fade })} />
            {ov.kind !== "text" && (
              <Field label={t("Rahmen")}>
                <Seg value={ov.frame} options={OVERLAY_FRAMES.map((k) => [k, FRAME_LABEL[k]()] as [OverlayFrame, string])} onChange={(frame) => editOv({ frame })} />
              </Field>
            )}
            <Toggle label={t("Schatten")} checked={ov.shadow} onChange={(shadow) => editOv({ shadow })} />
            <Slider label={t("Deckkraft")} value={Math.round(ov.opacity * 100)} min={10} max={100} step={5} unit=" %" onChange={(n) => editOv({ opacity: n / 100 })} />
            {ov.kind !== "text" && (
              <Field label={t("Bildunterschrift")}>
                <input value={ov.caption} placeholder={t("zum Beispiel: Paris, 1858")} onInput={(e) => editOv({ caption: e.currentTarget.value })} />
              </Field>
            )}
            <div class="game-row">
              <button class="btn ghost" onClick={() => p.onProject((x) => {
                const list = (x.overlays ?? []).slice();
                const i = list.findIndex((o) => o.id === ov.id);
                if (i < list.length - 1) [list[i], list[i + 1]] = [list[i + 1], list[i]];
                return { ...x, overlays: list };
              })} title={t("Vor die anderen Ebenen")}>
                {t("Nach vorn")}
              </button>
              <button class="btn ghost" onClick={() => p.onProject((x) => {
                const list = (x.overlays ?? []).slice();
                const i = list.findIndex((o) => o.id === ov.id);
                const copy = { ...ov, id: newId("o"), y: Math.min(0.95, ov.y + 0.06) };
                list.splice(i + 1, 0, copy);
                return { ...x, overlays: list };
              })}>
                {t("Duplizieren")}
              </button>
              <button class="btn ghost ov-remove" onClick={() => p.onRemoveOverlay(ov)}>
                {ov.kind === "text" ? t("Text entfernen") : t("Bild entfernen")}
              </button>
            </div>
          </div>
        )}
      </Section>
    </div>
  );
}

// ---------- speaker mode ----------

export interface SessionResult {
  project: StudioProject;
  voice: Blob | null;
}

/**
 * Full-screen over the preview: counts in, then plays the scenes one by one. Every tap starts the next scene (Space, →,
 * Enter or the big button); ← takes the last tap back; Esc cancels. "record" records the microphone from the very start of
 * the video, "tap" plays the stored voice from the first tapped scene on.
 */
export function VoiceSession(p: {
  project: StudioProject;
  timeline: Timeline;
  mode: "record" | "tap";
  first: number;
  voice: AudioBuffer | null;
  audioCtx: () => BaseAudioContext;
  voiceVolume: number;
  paint: (tk: number) => void;
  onDone: (r: SessionResult) => void;
  onCancel: () => void;
}) {
  const { project, timeline } = p;
  const [count, setCount] = useState(3);
  const [index, setIndex] = useState(p.first);
  const [error, setError] = useState("");
  const state = useRef({ start: 0, taps: [] as number[], index: p.first, running: false });
  const rec = useRef<{ recorder: MediaRecorder; mic: MediaStream; parts: Blob[] } | null>(null);
  const src = useRef<AudioBufferSourceNode | null>(null);
  const done = useRef(false);

  const now = () => (performance.now() - state.current.start) / 1000;
  const stopAudio = () => {
    try {
      src.current?.stop();
    } catch {
      // over already
    }
    src.current = null;
  };

  // Microphone first (the browser asks), then the count-in.
  useEffect(() => {
    let live = true;
    void (async () => {
      if (p.mode === "record") {
        try {
          const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
          if (!live) return mic.getTracks().forEach((tk) => tk.stop());
          const recorder = new MediaRecorder(mic);
          const parts: Blob[] = [];
          recorder.ondataavailable = (e) => e.data.size && parts.push(e.data);
          rec.current = { recorder, mic, parts };
        } catch {
          setError(t("Kein Zugriff aufs Mikrofon. Erlaub es in der Adressleiste und versuch es nochmal."));
          return;
        }
      }
      for (let n = 3; n > 0 && live; n--) {
        setCount(n);
        await new Promise((r) => setTimeout(r, 800));
      }
      if (!live) return;
      setCount(0);
      state.current = { start: performance.now(), taps: [0], index: p.first, running: true };
      if (rec.current) rec.current.recorder.start();
      if (p.mode === "tap" && p.voice) {
        const ctx = p.audioCtx() as AudioContext;
        await ctx.resume?.();
        const node = ctx.createBufferSource();
        node.buffer = p.voice;
        const g = ctx.createGain();
        g.gain.value = p.voiceVolume;
        node.connect(g).connect(ctx.destination);
        // From the first tapped scene's place in the voice on.
        node.start(0, Math.min(p.voice.duration, timeline.scenes[p.first]?.start ?? 0));
        src.current = node;
      }
    })();
    return () => {
      live = false;
      stopAudio();
      const r = rec.current;
      if (r && !done.current) {
        if (r.recorder.state !== "inactive") r.recorder.stop();
        r.mic.getTracks().forEach((tk) => tk.stop());
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The picture: the current scene plays its moves, then holds its last state until the next tap.
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const s = state.current;
      const c = timeline.scenes[s.index];
      if (!c) return;
      if (!s.running) return p.paint(c.start + 0.01);
      const local = now() - s.taps[s.taps.length - 1];
      p.paint(c.start + Math.min(local, Math.max(0.01, c.dur - 0.02)));
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const finish = () => {
    const s = state.current;
    if (done.current || !s.running) return;
    done.current = true;
    s.running = false;
    const end = now();
    stopAudio();
    const next = applyTaps(project, timeline, s.taps, end, p.first);
    const r = rec.current;
    if (!r) return p.onDone({ project: next, voice: null });
    r.recorder.onstop = () => {
      r.mic.getTracks().forEach((tk) => tk.stop());
      p.onDone({ project: next, voice: r.parts.length ? new Blob(r.parts, { type: r.recorder.mimeType || "audio/webm" }) : null });
    };
    if (r.recorder.state !== "inactive") r.recorder.stop();
    else r.recorder.onstop(new Event("stop"));
  };
  const next = () => {
    const s = state.current;
    if (!s.running) return;
    if (s.index >= project.scenes.length - 1) return finish();
    s.index += 1;
    s.taps.push(now());
    setIndex(s.index);
  };
  const back = () => {
    const s = state.current;
    if (!s.running || s.taps.length <= 1) return;
    s.taps.pop();
    s.index -= 1;
    setIndex(s.index);
  };
  const cancel = () => {
    done.current = true;
    stopAudio();
    p.onCancel();
  };

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key === " " || e.key === "ArrowRight" || e.key === "Enter" || e.key === "ArrowDown") {
        e.preventDefault();
        next();
      } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
        e.preventDefault();
        back();
      } else if (e.key === "Escape") cancel();
    };
    window.addEventListener("keydown", on, true);
    return () => window.removeEventListener("keydown", on, true);
  });

  const cur = project.scenes[index];
  const nxt = project.scenes[index + 1];
  const words = (s: typeof cur | undefined) => (s ? s.speech.trim() || s.text.trim() || "" : "");
  return (
    <div class="voice-session" role="dialog" aria-label={t("Sprecher-Modus")}>
      <div class="voice-top">
        <span class={p.mode === "record" ? "rec" : "tap"}>{p.mode === "record" ? t("● Aufnahme") : t("Takt tippen")}</span>
        <span class="voice-count">{t("Szene {a} von {b}", { a: index + 1, b: project.scenes.length })}</span>
        <button class="btn ghost" onClick={cancel}>
          {t("Abbrechen")}
        </button>
      </div>
      {error ? (
        <p class="voice-error">{error}</p>
      ) : count > 0 ? (
        <div class="voice-countin" aria-live="polite">
          {count}
        </div>
      ) : (
        <>
          <div class="voice-prompt">
            <span class="voice-move">{cur?.moves.trim() || cur?.title.trim() || (cur && cur.card !== "none" ? CARD_LABEL[cur.card] : "")}</span>
            <p>{words(cur) || <span class="muted">{t("Kein Sprechtext: sprich frei.")}</span>}</p>
            {nxt && (
              <p class="voice-next">
                <b>{t("Als Nächstes:")}</b> {nxt.moves.trim() || nxt.title.trim()} {words(nxt) ? `· ${words(nxt).slice(0, 90)}` : ""}
              </p>
            )}
          </div>
          <div class="voice-actions">
            <button class="btn ghost" onClick={back} disabled={index <= p.first}>
              {t("← Zurück")}
            </button>
            <button class="btn primary voice-next-btn" onClick={next}>
              {index >= project.scenes.length - 1 ? t("Fertig") : t("Weiter →")}
            </button>
            <button class="btn ghost" onClick={finish}>
              {t("Hier beenden")}
            </button>
          </div>
          <p class="voice-keys">{t("Leertaste oder → = nächster Zug · ← = zurück · Esc = abbrechen")}</p>
        </>
      )}
    </div>
  );
}
