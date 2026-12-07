// "Werbung": promotion videos for endgameking.com in one click. Pick one of the six shapes (promo.ts), keep or rewrite the
// hook, watch it, export the MP4 right here or open it in the studio to change anything (or let the AI editor change it).
import { useEffect, useMemo, useRef, useState } from "preact/hooks";

import { BRAND_DOMAIN, FILE_PREFIX } from "../../brand";
import { lang, t } from "../../i18n";
import { StudioAudio } from "./audio";
import { exportProjectFile } from "./batchExport";
import { FORMAT_SIZE, TRANSITION_LABEL, TRANSITIONS, type StudioProject, type Transition } from "./model";
import { PromoSeries } from "./PromoSeries";
import { promoBeats, promoSpeech, withVoiceLines } from "./promoVoice";
import { encodeWav } from "./voiceTrack";
import { linesFor, VoiceFile, type FileVoice } from "./VoiceFile";
import { promoHook, promoHooks, promoProject, PROMO_FEELS, PROMOS, type PromoFeel, type PromoId } from "./promo";
import { download } from "./record";
import { StudioStage } from "./stage";
import { Seg } from "./studioUi";
import { compile } from "./timeline";

type Lang = "de" | "en";
const PREVIEW_W = 240;

export function PromoMaker({ onClose, onOpen }: { onClose: () => void; onOpen: (p: StudioProject, voice: Blob | null) => void }) {
  const [id, setId] = useState<PromoId>("locked");
  const [l, setL] = useState<Lang>(lang());
  const [hook, setHook] = useState("");
  const [busy, setBusy] = useState<number | null>(null);
  const [result, setResult] = useState<{ blob: Blob; url: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [series, setSeries] = useState(false);
  // How the scenes are joined, and seams picked by hand (by scene number).
  const [feel, setFeel] = useState<PromoFeel>("smooth");
  const [seams, setSeams] = useState<Record<number, Transition>>({});
  const cancel = useRef(false);
  // What is said over each scene can be rewritten (by scene number); a voice file laid onto the scenes makes the picture follow it.
  const [said, setSaid] = useState<Record<number, string>>({});
  const [file, setFile] = useState<FileVoice | null>(null);
  const audioRef = useRef<StudioAudio | null>(null);
  const audio = () => (audioRef.current ??= new StudioAudio());
  useEffect(() => () => audioRef.current?.close(), []);
  const base = useMemo(() => promoProject(id, l, hook, { feel, transitions: seams }), [id, l, hook, feel, seams]);
  const spoken = useMemo(() => promoSpeech(base, l).map((x, i) => said[i] ?? x), [base, l, said]);
  const beats = useMemo(() => promoBeats(base, spoken), [base, spoken]);
  const voiced = useMemo(() => {
    if (!file) return null;
    return withVoiceLines(base, linesFor(file, beats), { samples: file.samples, rate: file.buffer.sampleRate }, spoken);
  }, [base, file, beats, spoken]);
  const project = voiced?.project ?? base;
  const timeline = useMemo(() => compile(project), [project]);

  useEffect(() => setResult(null), [project]);

  const exportMp4 = async () => {
    cancel.current = false;
    setBusy(0);
    try {
      let voice: AudioBuffer | null = null;
      if (voiced) {
        voice = new AudioBuffer({ length: voiced.track.length, numberOfChannels: 1, sampleRate: voiced.rate });
        voice.copyToChannel(voiced.track as Float32Array<ArrayBuffer>, 0);
      }
      const blob = await exportProjectFile(project, (k) => setBusy(k), () => cancel.current, null, voice);
      if (blob) setResult({ blob, url: URL.createObjectURL(blob) });
    } finally {
      setBusy(null);
    }
  };

  const copyPost = async () => {
    try {
      await navigator.clipboard.writeText(project.post ?? "");
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // the text stays visible to copy by hand
    }
  };

  return (
    <div class="studio-modal" role="dialog" aria-modal="true" aria-label={t("Werbung für {site}", { site: BRAND_DOMAIN })}>
      <div class="studio-modal-card wizard pm">
        <header class="wz-head">
          <strong class="ql-title">{t("Werbung für {site}", { site: BRAND_DOMAIN })}</strong>
          <button class="wz-close" onClick={onClose} aria-label={t("Schließen")}>
            ✕
          </button>
        </header>
        <div class="pm-mode">
          <Seg
            value={series ? "series" : "one"}
            options={[
              ["one", t("Einzeln")],
              ["series", t("Serie")],
            ]}
            onChange={(m) => setSeries(m === "series")}
          />
        </div>
        {series ? (
          <PromoSeries />
        ) : (
        <div class="wz-body pm-body">
          <div class="pm-pick">
            <p class="wz-lead">{t("Kurze Clips mit einem Grund, die Seite zu testen, und der Adresse am Ende. Wähle eine Form, schreib den Hook um, wenn du willst, und lade das MP4 hoch.")}</p>
            <ul class="pm-list">
              {PROMOS.map((p) => (
                <li key={p.id}>
                  <button
                    class={`pm-card ${p.id === id ? "on" : ""}`}
                    onClick={() => {
                      setId(p.id);
                      setHook("");
                      setSaid({});
                      setSeams({});
                    }}
                  >
                    <strong>{p.label()}</strong>
                    <span>{p.idea()}</span>
                  </button>
                </li>
              ))}
            </ul>
            <label class="pm-field">
              <span>{t("Hook (erste Zeile im Bild, *Wort* = Akzentfarbe)")}</span>
              <input value={hook} placeholder={promoHook(id, l)} onInput={(e) => setHook((e.target as HTMLInputElement).value)} maxLength={80} />
            </label>
            <div class="pm-row pm-hooks" role="group" aria-label={t("Hook-Vorschläge")}>
              {promoHooks(id, l).map((h) => (
                <button key={h} class={`btn ghost ${(hook || promoHook(id, l)) === h ? "on" : ""}`} onClick={() => setHook(h)}>
                  {h.replace(/[*~]/g, "")}
                </button>
              ))}
            </div>
            <div class="pm-row">
              <span>{t("Sprache im Video")}</span>
              <Seg
                value={l}
                options={[
                  ["en", t("Englisch")],
                  ["de", t("Deutsch")],
                ]}
                onChange={setL}
              />
            </div>
            <div class="pm-voice">
              <strong>{t("Übergänge")}</strong>
              <p class="pm-meta">{t("Weich: saubere Schiebe-, Zoom- und Wisch-Übergänge. Hart: nur Schnitte. Wild: Zerreißen bei Patzern. Darunter kannst du jeden Übergang einzeln wählen.")}</p>
              <Seg
                value={feel}
                options={PROMO_FEELS.map((f) => [f, f === "smooth" ? t("Weich") : f === "hard" ? t("Hart") : t("Wild")] as [PromoFeel, string])}
                onChange={(f) => {
                  setFeel(f);
                  setSeams({});
                }}
              />
              <ol class="pm-said">
                {project.scenes.slice(1).map((s, j) => (
                  <li key={s.id}>
                    <span>{j + 2}</span>
                    <select value={s.transition ?? "cut"} aria-label={t("Übergang in Szene {n}", { n: j + 2 })} onChange={(e) => setSeams({ ...seams, [j + 1]: e.currentTarget.value as Transition })}>
                      {TRANSITIONS.map((k) => (
                        <option key={k} value={k}>
                          {TRANSITION_LABEL[k]}
                        </option>
                      ))}
                    </select>
                  </li>
                ))}
              </ol>
            </div>
            <div class="pm-voice">
              <strong>{t("Stimme")}</strong>
              <p class="pm-meta">{t("Was gesprochen wird, steht pro Szene unten. Kopier den Text in ElevenLabs (oder eine andere Seite), lade die fertige Audiodatei hoch, und die Szenen laufen im Takt der Stimme.")}</p>
              <ol class="pm-said">
                {project.scenes.map((s, i) => (
                  <li key={s.id}>
                    <span>{i + 1}</span>
                    <input value={spoken[i] ?? ""} aria-label={t("Gesprochener Text von Szene {n}", { n: i + 1 })} onInput={(e) => setSaid({ ...said, [i]: e.currentTarget.value })} maxLength={240} />
                  </li>
                ))}
              </ol>
              <VoiceFile beats={beats} file={file} setFile={setFile} audio={audio} />
            </div>
            <label class="pm-field">
              <span>{t("Text unter dem Post")}</span>
              <textarea rows={5} readOnly value={project.post ?? ""} />
            </label>
            <div class="pm-row">
              <button class="btn ghost" onClick={() => void copyPost()}>
                {copied ? t("Kopiert") : t("Post-Text kopieren")}
              </button>
            </div>
          </div>
          <div class="pm-side">
            <Preview project={project} timeline={timeline} />
            {busy !== null ? (
              <div class="ql-busy">
                <div class="studio-bar">
                  <span style={{ width: `${Math.round(busy * 100)}%` }} />
                </div>
                <button class="btn ghost" onClick={() => (cancel.current = true)}>
                  {t("Abbrechen")}
                </button>
              </div>
            ) : result ? (
              <div class="pm-actions">
                <video src={result.url} controls playsInline class="studio-result" />
                <button class="btn primary" onClick={() => download(result.blob, `${FILE_PREFIX}-promo-${id}.mp4`)}>
                  {t("MP4 speichern")}
                </button>
              </div>
            ) : (
              <div class="pm-actions">
                <button class="btn primary" onClick={() => void exportMp4()}>
                  {t("MP4 exportieren")}
                </button>
                <button class="btn" onClick={() => onOpen(project, voiced ? new Blob([encodeWav(voiced.source, voiced.rate)], { type: "audio/wav" }) : null)}>
                  {t("Im Studio öffnen und anpassen")}
                </button>
              </div>
            )}
          </div>
        </div>
        )}
      </div>
    </div>
  );
}

/** The clip playing in a loop, without sound. */
function Preview({ project, timeline }: { project: StudioProject; timeline: ReturnType<typeof compile> }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<StudioStage | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!canvas.current) return;
    const st = new StudioStage(canvas.current);
    stage.current = st;
    let alive = true;
    void st.load().then(() => alive && setReady(true));
    return () => {
      alive = false;
      st.destroy();
      stage.current = null;
    };
  }, []);
  useEffect(() => {
    const st = stage.current;
    if (!ready || !st) return;
    const [w, h] = FORMAT_SIZE[project.video.format];
    st.setSize(PREVIEW_W * 2, Math.round((PREVIEW_W * 2 * h) / w));
    const start = performance.now();
    let raf = 0;
    const tick = () => {
      const tk = ((performance.now() - start) / 1000) % Math.max(0.5, timeline.total);
      st.paint(timeline, project, tk);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [ready, project, timeline]);
  const [w, h] = FORMAT_SIZE[project.video.format];
  return <canvas ref={canvas} class="pm-preview" style={{ width: `${PREVIEW_W}px`, height: `${Math.round((PREVIEW_W * h) / w)}px` }} />;
}
