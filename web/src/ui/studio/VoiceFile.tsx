// The Schnellvideo voice from one file: the creator copies the script into ElevenLabs (or any voice app), uploads the finished
// MP3, and the studio lays the lines onto it (voiceAlign.ts). With the server's ElevenLabs key the voice can also be made right
// here, and an uploaded file is read against the script for exact word times. The result is shown as a waveform with the
// lines on it; a cut that landed one sentence off moves to the pause before or after it with one click.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";

import { adminAlign, adminTts, adminVoices, adminVoiceStatus } from "../../app/adminApi";
import { t } from "../../i18n";
import type { StudioAudio } from "./audio";
import type { Beat } from "./quickLesson";
import { download } from "./record";
import { alignByChars, alignByPauses, charTimesFromAlignment, charTimesFromWords, envelope, findPauses, scriptText, shiftCut, type AlignedLine, type AlignLine, type Cut, type Pauses } from "./voiceAlign";
import { monoOf } from "./voiceTrack";

/** One voice file laid onto the script. `key` = the script it was laid onto (a changed script is laid on again). */
export interface FileVoice {
  blob: Blob;
  name: string;
  buffer: AudioBuffer;
  samples: Float32Array;
  pauses: Pauses;
  cuts: Cut[];
  lines: AlignedLine[];
  /** Word times from ElevenLabs (true) or the pauses (false). */
  exact: boolean;
  key: string;
}

export const scriptKey = (beats: Beat[]) => beats.map((b) => `${b.id}:${b.say}`).join("|");
const alignLines = (beats: Beat[]): AlignLine[] => beats.map((b) => ({ say: b.say, fen: b.fen, moves: b.moves }));

/** The voice laid onto these beats: kept when the script is the same, laid on again by the pauses when it changed. */
export function linesFor(file: FileVoice, beats: Beat[]): AlignedLine[] {
  if (file.key === scriptKey(beats)) return file.lines;
  return alignByPauses(file.pauses, alignLines(beats)).lines;
}

// Files above this size are not sent for exact alignment (Vercel takes 4.5 MB per request, base64 adds a third).
const ALIGN_MAX_BYTES = 3_000_000;

async function base64(blob: Blob): Promise<string> {
  const url = await new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(blob);
  });
  return url.slice(url.indexOf(",") + 1);
}

function fromBase64(b64: string, type: string): Blob {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
}

const secs = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;

export function VoiceFile(p: { beats: Beat[]; file: FileVoice | null; setFile: (f: FileVoice | null) => void; audio: () => StudioAudio }) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [server, setServer] = useState(false);
  const [voices, setVoices] = useState<{ id: string; name: string }[]>([]);
  const [voiceId, setVoiceId] = useState("");
  const [speed, setSpeed] = useState(1);
  const [drag, setDrag] = useState(false);
  const [playingLine, setPlayingLine] = useState(-1);
  const playing = useRef<AudioBufferSourceNode | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const { text } = useMemo(() => scriptText(p.beats), [p.beats]);
  const lines = p.file ? linesFor(p.file, p.beats) : null;

  // Is there an ElevenLabs key on the server? (Only for a signed-in admin; otherwise the file is laid on by its pauses.)
  useEffect(() => {
    let live = true;
    void adminVoiceStatus().then((r) => {
      if (!live || !r.ok || !r.stats.configured) return;
      setServer(true);
      void adminVoices().then((v) => {
        if (!live || !v.ok) return;
        setVoices(v.stats.voices);
        setVoiceId((id) => id || v.stats.default);
      });
    });
    return () => {
      live = false;
      stopPlay();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stopPlay = () => {
    try {
      playing.current?.stop();
    } catch {
      // over already
    }
    playing.current = null;
    setPlayingLine(-1);
  };

  const play = (i: number) => {
    if (!p.file || !lines) return;
    if (playingLine === i) return stopPlay();
    stopPlay();
    const ctx = p.audio().ctx as AudioContext;
    void ctx.resume?.();
    const node = ctx.createBufferSource();
    node.buffer = p.file.buffer;
    node.connect(ctx.destination);
    const span = lines[i].span;
    node.start(0, span.start, Math.max(0.1, span.end - span.start));
    node.onended = () => playing.current === node && setPlayingLine(-1);
    playing.current = node;
    setPlayingLine(i);
  };

  const copyText = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setError(t("Kopieren ging nicht. Markier den Text unten und kopier ihn selbst."));
    }
  };

  /** Decodes a voice file and lays the script onto it: exactly when the server can read it, else by its pauses. */
  const take = async (blob: Blob, name: string, chars?: { characters: string[]; starts: number[]; ends: number[] }) => {
    stopPlay();
    setError("");
    setBusy(t("Die Stimme wird angehört …"));
    try {
      const buffer = await p.audio().decode(await blob.arrayBuffer());
      const samples = monoOf(Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c)));
      // A frame to paint the note first: a long file takes a moment of CPU.
      await new Promise((r) => setTimeout(r, 30));
      const pauses = findPauses(samples, buffer.sampleRate);
      const al = alignLines(p.beats);
      let exact = false;
      let result = alignByPauses(pauses, al);
      if (chars) {
        result = { cuts: result.cuts, lines: alignByChars(charTimesFromAlignment(text, { characters: chars.characters, character_start_times_seconds: chars.starts, character_end_times_seconds: chars.ends }), al, buffer.duration) };
        exact = true;
      } else if (server && blob.size <= ALIGN_MAX_BYTES) {
        setBusy(t("ElevenLabs liest die Datei gegen das Drehbuch …"));
        const r = await adminAlign(await base64(blob), blob.type || "audio/mpeg", text);
        if (r.ok) {
          result = { cuts: result.cuts, lines: alignByChars(charTimesFromWords(text, r.stats.words), al, buffer.duration) };
          exact = true;
        }
      }
      p.setFile({ blob, name, buffer, samples, pauses, cuts: result.cuts, lines: result.lines, exact, key: scriptKey(p.beats) });
    } catch {
      setError(t("Diese Datei kann der Browser nicht abspielen. Nimm MP3, M4A, WAV oder OGG."));
    } finally {
      setBusy("");
    }
  };

  const generate = async () => {
    stopPlay();
    setError("");
    setBusy(t("ElevenLabs spricht das Drehbuch ein …"));
    const r = await adminTts(text, voiceId, speed);
    if (!r.ok) {
      setBusy("");
      setError(r.reason === "unconfigured" ? t("Auf dem Server ist kein ElevenLabs-Schlüssel hinterlegt.") : t("ElevenLabs hat nicht geantwortet: {x}", { x: r.detail ?? r.reason }));
      return;
    }
    await take(fromBase64(r.stats.audio, "audio/mpeg"), "elevenlabs.mp3", r.stats);
  };

  const shift = (k: number, dir: 1 | -1) => {
    if (!p.file || !lines) return;
    // A moved cut always works on the pauses; exact word times are given up for this file.
    const base = p.file.exact || p.file.key !== scriptKey(p.beats) ? alignByPauses(p.file.pauses, alignLines(p.beats)).cuts : p.file.cuts;
    const cuts = shiftCut(p.file.pauses, base, k, dir);
    const r = alignByPauses(p.file.pauses, alignLines(p.beats), cuts);
    p.setFile({ ...p.file, cuts: r.cuts, lines: r.lines, exact: false, key: scriptKey(p.beats) });
  };

  const onFiles = (files: FileList | null) => {
    const f = files?.[0];
    if (f) void take(f, f.name);
  };

  return (
    <div class="vf">
      <section class="vf-step">
        <h4>
          <span>1</span>
          {t("Text für ElevenLabs")}
        </h4>
        <p class="studio-hint">{t("Kopier das Drehbuch, füg es bei ElevenLabs ein und lade die fertige MP3 herunter. Lass die Leerzeilen drin: an den Pausen erkennt das Studio, wo eine Zeile endet.")}</p>
        <div class="vf-row">
          <button class="btn primary" onClick={() => void copyText()}>
            {copied ? t("Kopiert") : t("Text kopieren")}
          </button>
          <span class="studio-hint">{t("{n} Zeilen · {c} Zeichen", { n: p.beats.length, c: text.length })}</span>
        </div>
        <textarea class="vf-script" readOnly rows={4} value={text} onFocus={(e) => (e.target as HTMLTextAreaElement).select()} />
        {server && (
          <div class="vf-gen">
            <strong>{t("Oder direkt hier erzeugen")}</strong>
            <div class="vf-row">
              {voices.length > 0 && (
                <select value={voiceId} onChange={(e) => setVoiceId((e.target as HTMLSelectElement).value)} aria-label={t("Stimme")}>
                  {voices.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </select>
              )}
              <label class="vf-speed">
                {t("Tempo")}
                <input type="range" min={0.8} max={1.15} step={0.05} value={speed} onInput={(e) => setSpeed(Number((e.target as HTMLInputElement).value))} />
                <span>{speed.toFixed(2)}×</span>
              </label>
              <button class="btn" onClick={() => void generate()} disabled={!!busy}>
                {t("Stimme erzeugen")}
              </button>
            </div>
            <p class="studio-hint">{t("Mit Wortzeiten: jeder Zug kommt genau auf dem Wort, das ihn nennt.")}</p>
          </div>
        )}
      </section>

      <section class="vf-step">
        <h4>
          <span>2</span>
          {t("Audiodatei hochladen")}
        </h4>
        <div
          class={`vf-drop ${drag ? "on" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            onFiles(e.dataTransfer?.files ?? null);
          }}
          onClick={() => input.current?.click()}
          role="button"
          tabIndex={0}
        >
          <input ref={input} type="file" accept="audio/*,.mp3,.wav,.m4a,.ogg" hidden onChange={(e) => onFiles((e.target as HTMLInputElement).files)} />
          {busy ? <span>{busy}</span> : p.file ? <span>{t("{name} · {time} · andere Datei wählen", { name: p.file.name, time: secs(p.file.buffer.duration) })}</span> : <span>{t("MP3, WAV oder M4A hierher ziehen oder klicken")}</span>}
        </div>
        {error && <p class="studio-warn">{error}</p>}
      </section>

      {p.file && lines && (
        <section class="vf-step">
          <h4>
            <span>3</span>
            {t("Prüfen")}
          </h4>
          <p class={p.file.exact ? "vf-ok" : "studio-hint"}>
            {p.file.exact ? t("Genau abgeglichen: jede Zeile und jeder Zug sitzt auf dem gesprochenen Wort.") : t("Nach den Pausen abgeglichen. Hör kurz rein: endet eine Zeile einen Satz zu früh oder zu spät, schieb den Schnitt mit ◀ ▶.")}
          </p>
          <Wave file={p.file} lines={lines} playing={playingLine} onPlay={play} />
          <ol class="vf-lines">
            {lines.map((l, i) => (
              <li key={p.beats[i]?.id ?? i} class={playingLine === i ? "on" : ""}>
                <button class="vf-play" onClick={() => play(i)} aria-label={t("Anhören")}>
                  {playingLine === i ? "■" : "▶"}
                </button>
                <span class="vf-n">{i + 1}</span>
                <span class="vf-say">{p.beats[i]?.say}</span>
                <span class="vf-time">
                  {secs(l.span.start)} – {secs(l.span.end)}
                  {l.moveAt.length > 0 && <em>{t("{n} Züge", { n: l.moveAt.length })}</em>}
                </span>
                {i < lines.length - 1 && (
                  <span class="vf-shift">
                    <button class="btn ghost" title={t("Zeile endet früher")} onClick={() => shift(i, -1)}>
                      ◀
                    </button>
                    <button class="btn ghost" title={t("Zeile endet später")} onClick={() => shift(i, 1)}>
                      ▶
                    </button>
                  </span>
                )}
              </li>
            ))}
          </ol>
          {p.file.name === "elevenlabs.mp3" && (
            <button class="btn ghost" onClick={() => download(p.file!.blob, "voice-elevenlabs.mp3")}>
              {t("MP3 herunterladen")}
            </button>
          )}
        </section>
      )}
    </div>
  );
}

/** The file's loudness as bars, each line in its own colour band, with the moves as small ticks. */
function Wave({ file, lines, playing, onPlay }: { file: FileVoice; lines: AlignedLine[]; playing: number; onPlay: (i: number) => void }) {
  const W = 600;
  const H = 64;
  const bars = useMemo(() => {
    const env = envelope(file.samples, file.buffer.sampleRate);
    const n = 300;
    const per = Math.max(1, Math.floor(env.length / n));
    const out: number[] = [];
    let max = 1e-6;
    for (let i = 0; i < n; i++) {
      let m = 0;
      for (let k = i * per; k < Math.min(env.length, (i + 1) * per); k++) m = Math.max(m, env[k]);
      out.push(m);
      max = Math.max(max, m);
    }
    return out.map((v) => v / max);
  }, [file]);
  const total = Math.max(0.1, file.buffer.duration);
  const x = (s: number) => (s / total) * W;
  return (
    <svg class="vf-wave" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={t("Wellenform mit den Zeilen")}>
      {lines.map((l, i) => (
        <rect key={i} class={`vf-band ${i % 2 ? "b" : "a"} ${playing === i ? "on" : ""}`} x={x(l.span.start)} y={0} width={Math.max(1, x(l.span.end) - x(l.span.start))} height={H} onClick={() => onPlay(i)} />
      ))}
      {bars.map((v, i) => (
        <rect key={`w${i}`} class="vf-bar" x={(i / bars.length) * W} y={H / 2 - (v * H) / 2.3} width={W / bars.length - 0.6} height={Math.max(1, (v * H) / 1.15)} />
      ))}
      {lines.flatMap((l, i) => l.moveAt.map((m, k) => <line key={`m${i}-${k}`} class="vf-move" x1={x(m)} x2={x(m)} y1={H - 10} y2={H} />))}
      {lines.map((l, i) => (
        <text key={`t${i}`} class="vf-label" x={x(l.span.start) + 3} y={11}>
          {i + 1}
        </text>
      ))}
    </svg>
  );
}
