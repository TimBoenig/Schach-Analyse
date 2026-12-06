// "Schnellvideo": a guided dialog that makes a one-minute teaching video about an
// opening in a few minutes. Step 1 picks the opening and what the video should do
// (everything has a sensible default, today's opening is preselected for a daily
// post). Step 2 is the script: every scene has its line, and with "I'll speak" the
// speaker records it scene by scene while the board plays the scene; each scene is
// then made as long as its take, so voice and moves are in sync. The finished project
// opens in the editor, ready to export.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";

import { OPENING_LIBRARY } from "../../domain/training/library";
import { t } from "../../i18n";
import { saveClip } from "./audioStore";
import { loadOverlayImages } from "./overlays";
import { FORMAT_SIZE, type Format, type StudioProject } from "./model";
import {
  buildQuickProject,
  defaultQuickOptions,
  lineMoves,
  promptLines,
  QUICK_LENGTHS,
  QUICK_USED_KEY,
  quickHooks,
  quickOpening,
  setSpeech,
  todaysOpening,
  type PromptLine,
  type QuickAsk,
  type QuickLength,
  type QuickLook,
  type QuickPace,
} from "./quickVideo";
import { StudioStage } from "./stage";
import { Field, Seg, Toggle } from "./studioUi";
import { compile, type Timeline } from "./timeline";
import { applyTakes, encodeWav, trimBounds, voiceTrack } from "./voiceTakes";

const PREVIEW_W = 300;
const RATE = 44100;

function loadUsed(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(QUICK_USED_KEY) ?? "[]") as unknown;
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function saveUsed(list: string[]): void {
  try {
    localStorage.setItem(QUICK_USED_KEY, JSON.stringify(list.slice(-200)));
  } catch {
    // storage blocked: the suggestion may repeat
  }
}

/** Seconds after the start of a scene at which its moves have all landed (where the board is at rest). */
function restAt(tl: Timeline, i: number): number {
  const sc = tl.scenes[i];
  if (!sc) return 0;
  // Scenes without a move rest once their cards and call-outs have come in.
  const end = sc.steps.length ? Math.max(...sc.steps.map((s) => s.t1)) + 0.35 : 2.2;
  return Math.min(sc.dur - 0.02, end);
}

type Run = { index: number; at: number } | null;

/** The phone-sized live picture: loops the whole video, or shows one scene (resting, or playing from the moment `run` started). */
function Preview({ project, timeline, scene, run }: { project: StudioProject; timeline: Timeline; scene: number | null; run: Run }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<StudioStage | null>(null);
  const [ready, setReady] = useState(false);
  const live = useRef({ project, timeline, scene, run });
  live.current = { project, timeline, scene, run };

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
    void loadOverlayImages(project);
  }, [project]);

  useEffect(() => {
    const st = stage.current;
    if (!ready || !st) return;
    const [w, h] = FORMAT_SIZE[project.video.format];
    st.setSize(PREVIEW_W, Math.round((PREVIEW_W * h) / w));
    let raf = 0;
    const start = performance.now();
    const tick = () => {
      const { project: p, timeline: tl, scene: sc, run: r } = live.current;
      let tk: number;
      if (sc === null) tk = ((performance.now() - start) / 1000) % Math.max(1, tl.total);
      else if (r && r.index === sc && tl.scenes[sc]) tk = tl.scenes[sc].start + Math.min(tl.scenes[sc].dur - 0.02, (performance.now() - r.at) / 1000);
      else tk = (tl.scenes[sc]?.start ?? 0) + restAt(tl, sc);
      st.paint(tl, p, tk);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [ready, project.video.format]);

  const [w, h] = FORMAT_SIZE[project.video.format];
  return (
    <div class="qv-phone" style={{ aspectRatio: `${w} / ${h}` }}>
      <canvas ref={canvas} />
    </div>
  );
}

interface Take {
  data: Float32Array;
  rate: number;
  url: string;
}

const secondsOf = (tk: Take) => tk.data.length / tk.rate;

export function QuickVideo({ onClose, onCreate }: { onClose: () => void; onCreate: (p: StudioProject) => void }) {
  const [used] = useState(loadUsed);
  const [opts, setOpts] = useState(() => defaultQuickOptions(todaysOpening(loadUsed()).key));
  const [step, setStep] = useState<"pick" | "script">("pick");
  const opening = quickOpening(opts.openingKey) ?? OPENING_LIBRARY[0];
  const [built, setBuilt] = useState<ReturnType<typeof buildQuickProject> | null>(null);
  const [error, setError] = useState("");

  // The video is rebuilt whenever an answer changes (it takes a fraction of a second).
  useEffect(() => {
    const id = setTimeout(() => {
      try {
        setBuilt(buildQuickProject(opts, used));
        setError("");
      } catch {
        setError(t("Dieses Video ließ sich nicht bauen. Wähl eine andere Eröffnung."));
      }
    }, 120);
    return () => clearTimeout(id);
  }, [opts, used]);

  // Script edits (step 2) live in their own copy; going back to step 1 starts from the fresh build again.
  const [project, setProject] = useState<StudioProject | null>(null);
  const timeline = useMemo(() => (project ? compile(project) : built ? compile(built.project) : null), [project, built]);
  const shown = project ?? built?.project ?? null;

  const set = (patch: Partial<typeof opts>) => setOpts((o) => ({ ...o, ...patch }));
  const pickOpening = (key: string) => setOpts((o) => ({ ...defaultQuickOptions(key, o.voice), length: o.length, pace: o.pace, look: o.look, engage: o.engage, ask: o.ask, format: o.format }));
  const today = useMemo(() => todaysOpening(used), [used]);
  const hooks = useMemo(() => quickHooks(opening.name, built?.lines.length ?? opts.lines.length, opts.length), [opening, built, opts.lines.length, opts.length]);

  const toggleLine = (i: number) =>
    setOpts((o) => {
      const on = o.lines.includes(i);
      const lines = on ? o.lines.filter((x) => x !== i) : [...o.lines, i].sort((a, b) => a - b).slice(0, 4);
      return { ...o, lines: lines.length ? lines : o.lines, hook: "" };
    });

  const groups = useMemo(() => {
    const m = new Map<string, typeof OPENING_LIBRARY>();
    for (const o of OPENING_LIBRARY) m.set(o.group, [...(m.get(o.group) ?? []), o]);
    return [...m.entries()];
  }, []);

  return (
    <div class="studio-modal" role="dialog" aria-modal="true" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div class="studio-modal-card qv-card">
        <div class="qv-head">
          <h3>{t("Schnellvideo")}</h3>
          <div class="qv-steps">
            <button class={step === "pick" ? "on" : ""} onClick={() => setStep("pick")}>
              <b>1</b> {t("Thema")}
            </button>
            <button class={step === "script" ? "on" : ""} disabled={!built} onClick={() => built && (setProject((p) => p ?? built.project), setStep("script"))}>
              <b>2</b> {opts.voice ? t("Text und Stimme") : t("Text")}
            </button>
          </div>
          <button class="btn ghost" onClick={onClose} aria-label={t("Schließen")}>
            ✕
          </button>
        </div>
        {error && <p class="studio-warn">{error}</p>}
        {step === "pick" && (
          <div class="qv-grid">
            <div class="qv-form">
              <Field label={t("Eröffnung")} hint={opening.key === today.key ? t("Heutiger Vorschlag für dein tägliches Video.") : undefined}>
                <div class="qv-row">
                  <select value={opts.openingKey} onChange={(e) => pickOpening(e.currentTarget.value)}>
                    {groups.map(([g, list]) => (
                      <optgroup key={g} label={t(g)}>
                        {list.map((o) => (
                          <option key={o.key} value={o.key}>
                            {o.name}
                            {used.includes(o.key) ? " ✓" : ""}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                  <button class="btn ghost" onClick={() => pickOpening(today.key)} disabled={opening.key === today.key}>
                    {t("Heutiger Vorschlag")}
                  </button>
                </div>
              </Field>
              <Field label={t("Varianten im Video")} hint={t("Bis zu vier. Eine Variante, die nur eine kürzere Kopie einer anderen ist, lässt das Studio weg.")}>
                <div class="qv-lines">
                  {opening.lines.map((l, i) => (
                    <label key={i} class={`qv-line${opts.lines.includes(i) ? " on" : ""}`}>
                      <input type="checkbox" checked={opts.lines.includes(i)} onChange={() => toggleLine(i)} />
                      <span>
                        <b>{l.name}</b>
                        <small>{lineMoves(l).slice(0, 7).join(" ")}</small>
                      </span>
                    </label>
                  ))}
                </div>
              </Field>
              <Field label={t("Länge")}>
                <Seg<QuickLength> value={opts.length} options={QUICK_LENGTHS.map((l) => [l, `${l} s`] as [QuickLength, string])} onChange={(length) => set({ length, hook: "" })} />
              </Field>
              <Field label={t("Tempo der Züge")} hint={t("Ruhig lässt den Zügen Zeit zum Mitdenken, auch beim Sprechen.")}>
                <Seg<QuickPace> value={opts.pace} options={[["relaxed", t("Ruhig")], ["normal", t("Normal")], ["brisk", t("Zügig")]]} onChange={(pace) => set({ pace })} />
              </Field>
              <Field label={t("Wie machst du den Ton?")}>
                <Seg<"voice" | "text"> value={opts.voice ? "voice" : "text"} options={[["voice", t("Ich spreche selbst")], ["text", t("Nur Untertitel")]]} onChange={(v) => set({ voice: v === "voice", subtitles: v === "text" })} />
              </Field>
              <Field label={t("Einstieg")} hint={t("Die ersten Sekunden entscheiden, ob jemand weiterschaut.")}>
                <div class="qv-hooks">
                  {hooks.map((h) => (
                    <button key={h} class={(opts.hook || hooks[0]) === h ? "on" : ""} onClick={() => set({ hook: h })}>
                      {h}
                    </button>
                  ))}
                </div>
              </Field>
              <details class="studio-fine">
                <summary>{t("Mehr Optionen")}</summary>
                <div class="qv-form">
                  <Field label={t("Look")}>
                    <Seg<QuickLook> value={opts.look} options={[["clean", t("Klar (2D)")], ["show", t("Show (3D)")]]} onChange={(look) => set({ look })} />
                  </Field>
                  <Field label={t("Bildformat")}>
                    <Seg<Format> value={opts.format} options={[["9:16", "9:16"], ["4:5", "4:5"], ["1:1", "1:1"]]} onChange={(format) => set({ format })} />
                  </Field>
                  <Toggle label={t("Untertitel einblenden")} checked={opts.subtitles} onChange={(subtitles) => set({ subtitles })} />
                </div>
              </details>
              <Field label={t("Mehr Likes und Kommentare")} hint={t("Ein animierter Aufruf zum Liken und Speichern mitten im Video, eine Umfrage und am Ende der Aufruf zur nächsten Eröffnung.")}>
                <Toggle label={t("Aufrufe einbauen")} checked={opts.engage} onChange={(engage) => set({ engage })} />
                {opts.engage && <Seg<QuickAsk> value={opts.ask} options={[["comment", t("Kommentieren")], ["follow", t("Folgen")], ["save", t("Speichern")]]} onChange={(ask) => set({ ask })} />}
              </Field>
              <div class="studio-modal-actions">
                <button class="btn primary" disabled={!built} onClick={() => built && (setProject(built.project), setStep("script"))}>
                  {t("Weiter: Text anpassen")}
                </button>
              </div>
            </div>
            <aside class="qv-side">
              {shown && timeline && <Preview project={shown} timeline={timeline} scene={null} run={null} />}
              <p class="qv-sum">{built ? t("{seconds} s · {lines} Varianten · {scenes} Szenen", { seconds: Math.round(built.seconds), lines: built.lines.length, scenes: built.project.scenes.length }) : "…"}</p>
            </aside>
          </div>
        )}
        {step === "script" && project && timeline && (
          <ScriptStep
            project={project}
            timeline={timeline}
            voice={opts.voice}
            onProject={setProject}
            onBack={() => setStep("pick")}
            onDone={(p) => {
              saveUsed([...used.filter((k) => k !== opts.openingKey), opts.openingKey]);
              onCreate(p);
            }}
          />
        )}
      </div>
    </div>
  );
}

function ScriptStep({ project, timeline, voice, onProject, onBack, onDone }: { project: StudioProject; timeline: Timeline; voice: boolean; onProject: (p: StudioProject) => void; onBack: () => void; onDone: (p: StudioProject) => void }) {
  const lines = useMemo(() => promptLines(project), [project.scenes.map((s) => `${s.id}:${s.speech}`).join("|")]);
  const [at, setAt] = useState(0);
  const [takes, setTakes] = useState<Record<string, Take>>({});
  const [rec, setRec] = useState<string | null>(null);
  const [run, setRun] = useState<Run>(null);
  const [level, setLevel] = useState(0);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const mic = useRef<{ stream: MediaStream; ctx: AudioContext; analyser: AnalyserNode } | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const cur: PromptLine | undefined = lines[Math.min(at, lines.length - 1)];
  const sceneIndex = cur ? project.scenes.findIndex((s) => s.id === cur.sceneId) : 0;

  // The microphone stays open while this step is on, so each take starts at once.
  const openMic = async (): Promise<boolean> => {
    if (mic.current) return true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      const ctx = new AudioContext();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      ctx.createMediaStreamSource(stream).connect(analyser);
      mic.current = { stream, ctx, analyser };
      return true;
    } catch {
      setNote(t("Kein Zugriff aufs Mikrofon. Erlaub es in der Adressleiste und versuch es nochmal."));
      return false;
    }
  };

  useEffect(() => {
    let raf = 0;
    const buf = new Uint8Array(256);
    const tick = () => {
      const m = mic.current;
      if (m) {
        m.analyser.getByteTimeDomainData(buf);
        let peak = 0;
        for (const v of buf) peak = Math.max(peak, Math.abs(v - 128));
        setLevel(peak / 128);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      mic.current?.stream.getTracks().forEach((tk) => tk.stop());
      void mic.current?.ctx.close();
      mic.current = null;
    };
  }, []);

  const toggleRecord = async () => {
    if (!cur) return;
    if (rec) {
      recorder.current?.state === "recording" && recorder.current.stop();
      return;
    }
    if (!(await openMic()) || !mic.current) return;
    const id = cur.sceneId;
    const r = new MediaRecorder(mic.current.stream);
    const parts: Blob[] = [];
    r.ondataavailable = (e) => e.data.size && parts.push(e.data);
    r.onstop = () => {
      setRec(null);
      setRun(null);
      void (async () => {
        try {
          const ctx = mic.current?.ctx ?? new AudioContext();
          const buf = await ctx.decodeAudioData(await new Blob(parts, { type: r.mimeType || "audio/webm" }).arrayBuffer());
          const all = buf.getChannelData(0);
          const [a, b] = trimBounds(all, buf.sampleRate);
          const data = all.slice(a, b);
          if (data.length < buf.sampleRate * 0.3) {
            setNote(t("Das war zu kurz oder zu leise. Versuch es nochmal."));
            return;
          }
          const url = URL.createObjectURL(encodeWav(data, buf.sampleRate));
          setTakes((old) => {
            if (old[id]) URL.revokeObjectURL(old[id].url);
            return { ...old, [id]: { data, rate: buf.sampleRate, url } };
          });
          setNote("");
          // On to the next line, so a whole video is one run of reading aloud.
          setAt((n) => Math.min(lines.length - 1, n + 1));
        } catch {
          setNote(t("Die Aufnahme ließ sich nicht lesen. Versuch es nochmal."));
        }
      })();
    };
    recorder.current = r;
    setNote("");
    setRun({ index: sceneIndex, at: performance.now() });
    setRec(id);
    r.start();
  };

  // Space records and stops, the arrow keys move between lines (not while typing in a script field).
  useEffect(() => {
    if (!voice) return;
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && /^(TEXTAREA|INPUT|SELECT)$/.test(el.tagName)) return;
      if (e.code === "Space") {
        e.preventDefault();
        void toggleRecord();
      } else if (e.code === "ArrowRight" && !rec) setAt((n) => Math.min(lines.length - 1, n + 1));
      else if (e.code === "ArrowLeft" && !rec) setAt((n) => Math.max(0, n - 1));
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  const recorded = lines.filter((l) => takes[l.sceneId]).length;
  const total = lines.reduce((sum, l) => sum + (takes[l.sceneId] ? secondsOf(takes[l.sceneId]) : 0), 0);

  const finish = async () => {
    setBusy(true);
    try {
      let p = project;
      if (voice && recorded) {
        const secs: Record<string, number> = {};
        for (const l of lines) if (takes[l.sceneId]) secs[l.sceneId] = secondsOf(takes[l.sceneId]);
        p = applyTakes(p, compile(p), secs);
        const tl = compile(p);
        const track = voiceTrack(tl, p, takes, RATE);
        await saveClip(p.id, "voice", encodeWav(track, RATE));
        p = { ...p, video: { ...p.video, voice: true, voiceVolume: 1 } };
      }
      onDone({ ...p, updatedAt: Date.now() });
    } catch {
      setNote(t("Das Video ließ sich nicht zusammensetzen. Versuch es nochmal."));
      setBusy(false);
    }
  };

  return (
    <div class="qv-grid">
      <div class="qv-form">
        {voice && cur && (
          <div class={`qv-prompter${rec ? " rec" : ""}`}>
            <small>
              {t("Zeile {n} von {total}", { n: Math.min(at, lines.length - 1) + 1, total: lines.length })} · {cur.heading}
            </small>
            <p class="qv-say">{cur.speech}</p>
            <div class="qv-ctrl">
              <button class={`btn ${rec ? "danger" : "primary"}`} onClick={() => void toggleRecord()}>
                {rec ? t("Stopp (Leertaste)") : takes[cur.sceneId] ? t("Neu aufnehmen (Leertaste)") : t("Aufnehmen (Leertaste)")}
              </button>
              {takes[cur.sceneId] && !rec && (
                <audio controls src={takes[cur.sceneId].url} />
              )}
              <span class="qv-meter" aria-hidden="true">
                <span style={{ width: `${Math.round(Math.min(1, level * 2.2) * 100)}%` }} />
              </span>
            </div>
            <p class="muted small">{t("Sprich den Satz, sobald der Zug auf dem Brett liegt. Stille am Anfang und Ende schneidet das Studio ab, die Szene wird so lang wie deine Aufnahme.")}</p>
          </div>
        )}
        <div class="qv-list">
          {lines.map((l, i) => {
            const tk = takes[l.sceneId];
            return (
              <div key={l.sceneId} class={`qv-item${i === at ? " on" : ""}${tk ? " done" : ""}`} onClick={() => !rec && setAt(i)}>
                <div class="qv-item-head">
                  <b>{l.heading || t("Szene")}</b>
                  {voice && <span>{tk ? `${secondsOf(tk).toFixed(1)} s` : "–"}</span>}
                </div>
                <textarea
                  rows={2}
                  value={l.speech}
                  onFocus={() => !rec && setAt(i)}
                  onInput={(e) => {
                    onProject(setSpeech(project, l.sceneId, e.currentTarget.value));
                    // A take belongs to the words that were said: a changed line asks to be recorded again.
                    if (tk)
                      setTakes((old) => {
                        const { [l.sceneId]: gone, ...rest } = old;
                        if (gone) URL.revokeObjectURL(gone.url);
                        return rest;
                      });
                  }}
                />
              </div>
            );
          })}
        </div>
        {note && <p class="studio-warn">{note}</p>}
        <div class="studio-modal-actions">
          <button class="btn primary" disabled={busy || !!rec} onClick={() => void finish()}>
            {busy ? t("Setze das Video zusammen …") : voice && recorded ? t("Video fertigstellen ({done}/{total} aufgenommen)", { done: recorded, total: lines.length }) : t("Video im Editor öffnen")}
          </button>
          <button class="btn ghost" disabled={!!rec} onClick={onBack}>
            {t("Zurück")}
          </button>
        </div>
        {voice && recorded > 0 && recorded < lines.length && <p class="muted small">{t("Zeilen ohne Aufnahme behalten ihre Lesezeit und bleiben stumm.")}</p>}
        {voice && recorded > 0 && <p class="muted small">{t("Gesprochen: {seconds} s", { seconds: total.toFixed(1) })}</p>}
      </div>
      <aside class="qv-side">
        <Preview project={project} timeline={timeline} scene={sceneIndex} run={run} />
        <button class="btn ghost" disabled={!!rec} onClick={() => setRun({ index: sceneIndex, at: performance.now() })}>
          {t("Szene abspielen")}
        </button>
      </aside>
    </div>
  );
}
