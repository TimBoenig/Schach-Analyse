// "Schnellvideo": four steps from an opening to a finished teaching video with the creator's own voice, in about five minutes.
//   1. Thema:    today's opening with up to four of its lines (quickVideo.ts), a trap lesson with a quiz from the library,
//                own moves on the board, or a plan written by an AI chat.
//   2. Drehbuch: the script as spoken lines (hook first, main line, quiz, variations, takeaway), each line editable,
//                with pace, look, subtitles and the like/comment calls.
//   3. Stimme:   the voice file from ElevenLabs (VoiceFile.tsx: copy the script, upload the MP3, the lines and moves are laid
//                onto it), or a teleprompter. Space records a line, the board shows its position, a tap (or the M key) plays the next
//                move exactly when it is said, Space again stops and goes to the next line. Any line can be redone.
//                Or no recording: the video is timed by the pace and the speaking sheet goes to another app.
//   4. Fertig:   preview with the voice, MP4 export in the dialog, the post text, or open the video in the studio.
// The pieces of work live in quickLesson.ts (script, timing, video), voiceTrack.ts (trimming and joining the lines)
// and engage.ts (the calls); this file is only the dialog.
import { Chess } from "chess.js";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";

import { BRAND_DOMAIN, FILE_PREFIX } from "../../brand";
import { lang, t, tr } from "../../i18n";
import { Board, type Arrow } from "../Board";
import { MoveRecorder } from "./Assistant";
import { StudioAudio } from "./audio";
import { exportProjectFile } from "./batchExport";
import { ENGAGE_HINT, ENGAGE_LABEL } from "./engage";
import { LESSON_LIBRARY } from "./lessonLibrary";
import { OPENING_LIBRARY } from "../../domain/training/library";
import { defaultLines, loadUsed, markUsed, planFromOpening, quickOpening, teaserOpening, todaysOpening } from "./quickVideo";
import { ENGAGE_KINDS, FORMAT_SIZE, type EngageKind, type ReelCameraMode, type Side, type StudioProject, type Tone } from "./model";
import {
  buildScript,
  estimateSeconds,
  estimateTiming,
  fitScript,
  LESSON_LENGTHS,
  LESSON_LOOK_LABEL,
  LESSON_LOOKS,
  lessonEngage,
  lessonProject,
  lessonPrompt,
  PACE_LABEL,
  PACES,
  planFromAnswer,
  planFromTree,
  recordedTiming,
  speakingSheet,
  VOICE_PRE,
  type Beat,
  type BeatTiming,
  type LessonLength,
  type LessonLook,
  isReelLook,
  LESSON_CAMERAS,
  LESSON_CAMERA_LABEL,
  type LessonPlan,
  type Pace,
} from "./quickLesson";
import { END_CLIP_IDS, END_CLIP_LABEL, withEndClip, type EndClipChoice } from "./endClip";
import { download } from "./record";
import { StudioStage } from "./stage";
import { compile } from "./timeline";
import { evenWords } from "./voiceAlign";
import { linesFor, VoiceFile, type FileVoice } from "./VoiceFile";
import { assembleVoice, buildSource, encodeWav, monoOf, trimSpeech, type Trim } from "./voiceTrack";
import { emptyTree, type Cursor, type GameTree } from "./wizard";
import { Seg, Toggle } from "./studioUi";

type Step = "topic" | "script" | "voice" | "done";
const STEPS: Step[] = ["topic", "script", "voice", "done"];
const STEP_LABEL: Record<Step, () => string> = { topic: () => t("Thema"), script: () => t("Drehbuch"), voice: () => t("Stimme"), done: () => t("Fertig") };

type Source = "opening" | "library" | "moves" | "ai";
// The words of the video follow the studio's language (its own setting, English or German), like every other studio tool.
type VideoLang = "de" | "en";

/** One recorded line: the take, where its speech is, and when the moves were tapped (seconds since the take started). */
interface Take {
  blob: Blob;
  buffer: AudioBuffer;
  samples: Float32Array;
  trim: Trim;
  taps: number[];
  /** Words with their seconds in the recording (from a voice file); missing = spread over the line. */
  words?: [string, number][];
}

type VoiceMode = "file" | "lines" | "none";

const KIND_LABEL: Record<Beat["kind"], () => string> = {
  hook: () => t("Hook"),
  intro: () => t("Einstieg"),
  main: () => t("Hauptlinie"),
  quiz: () => t("Quiz"),
  variation: () => t("Variante"),
  takeaway: () => t("Merksatz und Frage"),
};

const ARROW_KIND: Record<Tone, Arrow["kind"]> = { bad: "threat", good: "best", idea: "hint", accent: "user", white: "user" };

const RATE = 44100;
const PREVIEW_W = 300;

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40) || "lesson-video";

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

/** The post under the video: the hook as a sentence, the question that gets comments, and a few hashtags. */
export function lessonPost(plan: LessonPlan, l: VideoLang): string {
  const hook = plan.hookTitle.replace(/[*~]/g, "").trim();
  const tag = `#${plan.name.replace(/[^A-Za-zÄÖÜäöüß0-9]+/g, "").slice(0, 30)}`;
  const site = tr(l, "Kostenlose Analysen ohne Limit: {site}", { site: BRAND_DOMAIN });
  return [hook, plan.question, site, `#chess #chesstok #${l === "de" ? "schach" : "chesstips"} #chessopenings ${tag}`].filter(Boolean).join("\n\n");
}

export function QuickLesson({ onClose, onOpen }: { onClose: () => void; onOpen: (p: StudioProject, voice: Blob | null) => void }) {
  const l = lang();
  const [step, setStep] = useState<Step>("topic");
  const [source, setSource] = useState<Source>("opening");
  // Today's opening for the daily post (openings already made are skipped), with its first three lines.
  const [used] = useState(loadUsed);
  const [today] = useState(() => todaysOpening(used));
  const [openingKey, setOpeningKey] = useState(today.key);
  const [linePicks, setLinePicks] = useState<number[]>(() => defaultLines(today, 3));
  const [plan, setPlan] = useState<LessonPlan | null>(null);
  const [pickId, setPickId] = useState<string>(LESSON_LIBRARY[0].id);
  const [sideFilter, setSideFilter] = useState<"all" | Side>("all");
  // Own moves.
  const [tree, setTree] = useState<GameTree>(emptyTree());
  const [cursor, setCursor] = useState<Cursor>({ line: "main", ply: 0 });
  const [movesName, setMovesName] = useState("");
  const [movesSide, setMovesSide] = useState<Side>("white");
  // AI.
  const [topic, setTopic] = useState("");
  const [aiSide, setAiSide] = useState<Side | "auto">("auto");
  const [answer, setAnswer] = useState("");
  const [aiNote, setAiNote] = useState("");
  // Script and video options.
  const [quiz, setQuiz] = useState(true);
  const [variations, setVariations] = useState(true);
  const [pace, setPace] = useState<Pace>("normal");
  const [length, setLength] = useState<LessonLength>(60);
  const [look, setLook] = useState<LessonLook>("clean");
  const [camera, setCamera] = useState<ReelCameraMode>("cuts");
  const [subtitles, setSubtitles] = useState(false);
  const [music, setMusic] = useState(true);
  const [endClip, setEndClip] = useState<EndClipChoice>("auto");
  const [engage, setEngage] = useState<EngageKind[]>(["like", "comment", "quiz", "site"]);
  const [beats, setBeats] = useState<Beat[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  // Voice.
  const [mode, setMode] = useState<VoiceMode>("file");
  const [takes, setTakes] = useState<(Take | null)[]>([]);
  const [file, setFile] = useState<FileVoice | null>(null);

  const audio = useRef<StudioAudio | null>(null);
  const getAudio = () => (audio.current ??= new StudioAudio());
  useEffect(() => () => audio.current?.close(), []);

  const libraryPlan = useMemo(() => LESSON_LIBRARY.find((x) => x.id === pickId)?.plan(l) ?? null, [pickId, l]);

  /** The plan of the chosen source, or why there is none yet. */
  const currentPlan = (): { plan: LessonPlan | null; note: string } => {
    if (source === "opening") {
      const o = quickOpening(openingKey);
      if (!o || !linePicks.length) return { plan: null, note: t("Wähle mindestens eine Variante.") };
      return { plan: planFromOpening(o, linePicks, l, teaserOpening(o.key, [...used, o.key])), note: "" };
    }
    if (source === "library") return { plan: libraryPlan, note: "" };
    if (source === "moves") return tree.main.length >= 2 ? { plan: planFromTree(tree, movesName, movesSide, l), note: "" } : { plan: null, note: t("Spiel mindestens zwei Züge auf dem Brett.") };
    if (!answer.trim()) return { plan: null, note: t("Füg die Antwort der KI ein.") };
    const r = planFromAnswer(answer);
    return { plan: r.plan, note: r.error ?? "" };
  };

  const toScript = (p: LessonPlan, keepEdits = false) => {
    const built = buildScript(p, { lang: l, quiz, variations });
    // Without a recording the pace sets the length; the speaker's own tempo can still change it after the takes.
    const s = { ...built, beats: fitScript(built.beats, pace, length) };
    // Switching the quiz or the variations keeps lines the creator already rewrote (same kind, same moves, same position).
    const next = keepEdits ? s.beats.map((b) => beats.find((o) => o.kind === b.kind && o.fen === b.fen && o.moves.join() === b.moves.join())?.say ?? b.say).map((say, i) => ({ ...s.beats[i], say })) : s.beats;
    setPlan(p);
    setBeats(next);
    setErrors(s.errors);
    setTakes(next.map(() => null));
  };

  const goScript = () => {
    const r = currentPlan();
    if (!r.plan) return setAiNote(r.note);
    setAiNote("");
    toScript(r.plan);
    setStep("script");
  };

  useEffect(() => {
    if (plan && step === "script") toScript(plan, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quiz, variations, length, pace]);

  // The lines of the voice: one file laid onto the script, or the takes recorded line by line.
  const fileTakes = useMemo<(Take | null)[]>(() => {
    if (!file) return [];
    return linesFor(file, beats).map((l) => ({ blob: file.blob, buffer: file.buffer, samples: file.samples, trim: l.span, taps: l.moveAt, words: l.words }));
  }, [file, beats]);
  const active: (Take | null)[] = mode === "file" ? fileTakes : mode === "lines" ? takes : [];
  const timings = useMemo<BeatTiming[]>(
    () => beats.map((b, i) => (active[i] ? recordedTiming(b, pace, { start: active[i]!.trim.start, end: active[i]!.trim.end, taps: active[i]!.taps }) : estimateTiming(b, pace))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [beats, takes, fileTakes, pace, mode],
  );
  const seconds = useMemo(() => estimateSeconds(beats, pace), [beats, pace]);

  const recorded = active.filter(Boolean).length;
  const canDone = mode === "none" || recorded > 0;

  // ---------- the finished video ----------
  const built = useMemo(() => {
    if (!plan || !beats.length || step !== "done") return null;
    const has = active.some(Boolean);
    const timing = has ? beats.map((_, i) => (active[i] ? timings[i] : null)) : undefined;
    const project = lessonProject(beats, { lang: l, pace, look, camera, subtitles, music, engage, timing, question: plan.question, name: plan.name, side: plan.side });
    const closed = endClip === "off" ? project : withEndClip(project, endClip, l);
    let withPost: StudioProject = { ...closed, post: lessonPost(plan, l) };
    let voice: AudioBuffer | null = null;
    let wav: Blob | null = null;
    if (has) {
      // The voice becomes one source file; each scene plays its own piece of it (Scene.voiceCut), so the voice stays with
      // its scene through every later edit in the studio.
      const src = buildSource(
        active.map((tk) => (tk ? { samples: tk.samples, rate: tk.buffer.sampleRate, trim: tk.trim } : null)),
        RATE,
      );
      const r3 = (x: number) => Math.round(x * 1000) / 1000;
      withPost = {
        ...withPost,
        scenes: withPost.scenes.map((sc, i) => {
          const piece = src.pieces[i];
          const tk = active[i];
          if (!piece || !tk) return sc;
          const words = (tk.words ?? evenWords(beats[i].say, tk.trim)).map(([w, at]) => [w, r3(Math.max(0, at - tk.trim.start) + VOICE_PRE)] as [string, number]);
          return { ...sc, voiceCut: { from: piece.from, to: piece.to, at: VOICE_PRE, words } };
        }),
      };
      const tl0 = compile(withPost);
      const samples = assembleVoice(src.samples, RATE, withPost.scenes.map((sc) => sc.voiceCut), tl0.scenes.map((c) => c.start), tl0.total + 0.2, RATE);
      voice = new AudioBuffer({ length: samples.length, numberOfChannels: 1, sampleRate: RATE });
      voice.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
      wav = new Blob([encodeWav(src.samples, RATE)], { type: "audio/wav" });
    }
    const out: StudioProject = { ...withPost, video: { ...withPost.video, voice: !!voice } };
    return { project: out, timeline: compile(out), voice, wav };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan, beats, step, mode, takes, fileTakes, timings, pace, look, camera, subtitles, music, engage, endClip, l]);

  const stepIndex = STEPS.indexOf(step);
  const canGo = (s: Step) => s === "topic" || (s === "script" && beats.length > 0) || (s === "voice" && beats.length > 0) || (s === "done" && beats.length > 0 && canDone);

  return (
    <div class="studio-modal" role="dialog" aria-modal="true" aria-label={t("Schnellvideo")}>
      <div class="studio-modal-card wizard ql">
        <header class="wz-head">
          <strong class="ql-title">{t("Schnellvideo")}</strong>
          <ol class="wz-steps">
            {STEPS.map((s, i) => (
              <li key={s} class={i === stepIndex ? "on" : i < stepIndex ? "done" : ""}>
                <button onClick={() => canGo(s) && setStep(s)} disabled={!canGo(s)}>
                  <span>{i + 1}</span>
                  {STEP_LABEL[s]()}
                </button>
              </li>
            ))}
          </ol>
          <button class="wz-close" onClick={onClose} aria-label={t("Schließen")}>
            ✕
          </button>
        </header>

        <div class="wz-body">
          {step === "topic" && (
            <TopicStep
              source={source}
              setSource={setSource}
              openingKey={openingKey}
              setOpeningKey={(k) => {
                setOpeningKey(k);
                const o = quickOpening(k);
                if (o) setLinePicks(defaultLines(o, 3));
              }}
              todayKey={today.key}
              linePicks={linePicks}
              setLinePicks={setLinePicks}
              pickId={pickId}
              setPickId={setPickId}
              sideFilter={sideFilter}
              setSideFilter={setSideFilter}
              tree={tree}
              cursor={cursor}
              onTree={(tr, c) => {
                setTree(tr);
                setCursor(c);
              }}
              movesName={movesName}
              setMovesName={setMovesName}
              movesSide={movesSide}
              setMovesSide={setMovesSide}
              topic={topic}
              setTopic={setTopic}
              aiSide={aiSide}
              setAiSide={setAiSide}
              answer={answer}
              setAnswer={setAnswer}
              note={aiNote}
            />
          )}
          {step === "script" && plan && (
            <ScriptStep
              plan={plan}
              beats={beats}
              errors={errors}
              timings={timings}
              seconds={seconds}
              onSay={(i, say) => setBeats((bs) => bs.map((b, k) => (k === i ? { ...b, say } : b)))}
              onRemove={(i) => {
                setBeats((bs) => bs.filter((_, k) => k !== i));
                setTakes((ts) => ts.filter((_, k) => k !== i));
              }}
              quiz={quiz}
              setQuiz={setQuiz}
              hasQuiz={!!plan.quiz}
              variations={variations}
              setVariations={setVariations}
              hasVariations={plan.variations.length > 0}
              pace={pace}
              setPace={setPace}
              length={length}
              setLength={setLength}
              look={look}
              setLook={setLook}
              camera={camera}
              setCamera={setCamera}
              subtitles={subtitles}
              setSubtitles={setSubtitles}
              music={music}
              setMusic={setMusic}
              endClip={endClip}
              setEndClip={setEndClip}
              engage={engage}
              setEngage={setEngage}
            />
          )}
          {step === "voice" && plan && (
            <VoiceStep
              beats={beats}
              takes={takes}
              mode={mode}
              setMode={setMode}
              file={file}
              setFile={setFile}
              side={plan.side}
              audio={getAudio}
              onTake={(i, take) => setTakes((ts) => ts.map((x, k) => (k === i ? take : x)))}
              timings={timings}
            />
          )}
          {step === "done" && plan && built && (
            <DoneStep
              plan={plan}
              built={built}
              audio={getAudio}
              engage={engage}
              setEngage={setEngage}
              onOpen={() => {
                if (source === "opening") markUsed(openingKey);
                onOpen(built.project, built.wav);
              }}
              onExported={() => source === "opening" && markUsed(openingKey)}
              sheet={speakingSheet(beats, timings)}
              recorded={recorded > 0}
            />
          )}
        </div>

        <footer class="wz-foot">
          <span class="wz-summary">
            {step === "topic" && t("Wähle ein Thema. Die Züge, Varianten und Sätze schreibt das Studio.")}
            {step === "script" && t("{n} Zeilen · etwa {time} bei diesem Tempo", { n: beats.length, time: mmss(seconds) })}
            {step === "voice" &&
              (mode === "lines" ? t("{n} von {total} Zeilen aufgenommen", { n: recorded, total: beats.length }) : mode === "file" ? (file ? t("Stimme liegt auf {n} Zeilen", { n: recorded }) : t("Lade die Datei von ElevenLabs hoch")) : t("Ohne Aufnahme: das Video läuft im gewählten Tempo"))}
            {step === "done" && built && t("Fertig: {time} Video", { time: mmss(built.timeline.total) })}
          </span>
          {stepIndex > 0 && (
            <button class="btn ghost" onClick={() => setStep(STEPS[stepIndex - 1])}>
              {t("Zurück")}
            </button>
          )}
          {step === "topic" && (
            <button class="btn primary" onClick={goScript}>
              {t("Drehbuch schreiben")}
            </button>
          )}
          {step === "script" && (
            <button class="btn primary" onClick={() => setStep("voice")} disabled={!beats.length}>
              {t("Weiter zur Stimme")}
            </button>
          )}
          {step === "voice" && (
            <button class="btn primary" onClick={() => setStep("done")} disabled={!canDone}>
              {mode === "lines" && recorded < beats.length && recorded > 0 ? t("Fertig (fehlende Zeilen ohne Stimme)") : t("Video bauen")}
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}

// ---------- step 1: topic ----------

function TopicStep(p: {
  source: Source;
  openingKey: string;
  setOpeningKey: (k: string) => void;
  todayKey: string;
  linePicks: number[];
  setLinePicks: (v: number[]) => void;
  setSource: (s: Source) => void;
  pickId: string;
  setPickId: (id: string) => void;
  sideFilter: "all" | Side;
  setSideFilter: (s: "all" | Side) => void;
  tree: GameTree;
  cursor: Cursor;
  onTree: (t: GameTree, c: Cursor) => void;
  movesName: string;
  setMovesName: (s: string) => void;
  movesSide: Side;
  setMovesSide: (s: Side) => void;
  topic: string;
  setTopic: (s: string) => void;
  aiSide: Side | "auto";
  setAiSide: (s: Side | "auto") => void;
  answer: string;
  setAnswer: (s: string) => void;
  note: string;
}) {
  const l = lang();
  const [copied, setCopied] = useState(false);
  const list = LESSON_LIBRARY.filter((x) => p.sideFilter === "all" || x.side === p.sideFilter);
  return (
    <div class="ql-topic">
      <Seg
        value={p.source}
        options={[
          ["opening", t("Eröffnung")],
          ["library", t("Falle mit Quiz")],
          ["moves", t("Eigene Züge")],
          ["ai", t("Mit KI")],
        ]}
        onChange={p.setSource}
      />
      {p.source === "opening" && <OpeningPick {...p} />}
      {p.source === "library" && (
        <>
          <p class="wz-lead">{t("Jede Lektion hat einen Hook mit dem Höhepunkt zuerst, die Hauptlinie, eine Falle oder Alternative, ein Quiz und eine Frage für die Kommentare. Alle Züge sind geprüft.")}</p>
          <Seg
            value={p.sideFilter}
            options={[
              ["all", t("Alle")],
              ["white", t("Für Weiß")],
              ["black", t("Für Schwarz")],
            ]}
            onChange={p.setSideFilter}
          />
          <div class="ql-lessons">
            {list.map((x) => (
              <button key={x.id} class={`ql-lesson ${p.pickId === x.id ? "on" : ""}`} onClick={() => p.setPickId(x.id)}>
                <span class="ql-lesson-name">{x.name(l)}</span>
                <small>{x.pitch(l)}</small>
                <span class="ql-tags">
                  <span class="ql-tag">{x.side === "white" ? t("Weiß") : t("Schwarz")}</span>
                  <span class="ql-tag">{x.kind === "trap" ? t("Falle") : t("Aufbau")}</span>
                </span>
              </button>
            ))}
          </div>
        </>
      )}
      {p.source === "moves" && (
        <>
          <p class="wz-lead">{t("Spiel die Hauptlinie auf dem Brett, Varianten über den Variantenknopf. Markier den Schlüsselzug: Den zeigt der Hook zuerst. Die Sätze schreibt das Studio, du kannst sie im nächsten Schritt ändern.")}</p>
          <div class="ql-moves-head">
            <label class="studio-field">
              <span class="studio-label">{t("Name der Eröffnung")}</span>
              <input value={p.movesName} placeholder={t("z. B. Italienische Partie")} onInput={(e) => p.setMovesName(e.currentTarget.value)} />
            </label>
            <label class="studio-field">
              <span class="studio-label">{t("Für welche Seite?")}</span>
              <Seg
                value={p.movesSide}
                options={[
                  ["white", t("Weiß")],
                  ["black", t("Schwarz")],
                ]}
                onChange={p.setMovesSide}
              />
            </label>
          </div>
          <MoveRecorder tree={p.tree} cursor={p.cursor} onChange={p.onTree} keyMove allowFen={false} />
        </>
      )}
      {p.source === "ai" && (
        <div class="ql-ai">
          <p class="wz-lead">{t("Kopier den Prompt in ChatGPT, Claude oder Gemini und füg die Antwort unten ein. Das Studio prüft jeden Zug.")}</p>
          <label class="studio-field">
            <span class="studio-label">{t("Thema")}</span>
            <input value={p.topic} placeholder={t("z. B. Sizilianisch Drachen für Anfänger, oder die Fishing-Pole-Falle")} onInput={(e) => p.setTopic(e.currentTarget.value)} />
          </label>
          <Seg
            value={p.aiSide}
            options={[
              ["auto", t("KI entscheidet")],
              ["white", t("Weiß")],
              ["black", t("Schwarz")],
            ]}
            onChange={p.setAiSide}
          />
          <button
            class="btn"
            onClick={() =>
              void copy(lessonPrompt(p.topic, l, p.aiSide)).then((ok) => {
                setCopied(ok);
                setTimeout(() => setCopied(false), 2000);
              })
            }
          >
            {copied ? t("✓ Kopiert") : t("Prompt kopieren")}
          </button>
          <label class="studio-field">
            <span class="studio-label">{t("Antwort der KI")}</span>
            <textarea rows={8} value={p.answer} placeholder={t("Hier die Antwort einfügen (mit oder ohne Codeblock)")} onInput={(e) => p.setAnswer(e.currentTarget.value)} />
          </label>
        </div>
      )}
      {p.note && <p class="studio-warn">{p.note}</p>}
    </div>
  );
}

/** An opening from the library and up to four of its lines; today's suggestion comes first. */
function OpeningPick(p: { openingKey: string; setOpeningKey: (k: string) => void; todayKey: string; linePicks: number[]; setLinePicks: (v: number[]) => void }) {
  const o = OPENING_LIBRARY.find((x) => x.key === p.openingKey) ?? OPENING_LIBRARY[0];
  const toggle = (i: number) => {
    if (p.linePicks.includes(i)) p.setLinePicks(p.linePicks.filter((x) => x !== i));
    // The order of the picks is the order of the video; at most four lines fit into a minute.
    else if (p.linePicks.length < 4) p.setLinePicks([...p.linePicks, i]);
  };
  return (
    <div class="ql-opening">
      <p class="wz-lead">{t("Für den täglichen Post: Die Eröffnung von heute ist schon gewählt. Die erste Variante ist die Hauptlinie, die anderen zweigen genau dort ab, wo sie sich trennen. Jeder Zug bekommt einen Satz zum Sprechen.")}</p>
      <label class="studio-field">
        <span class="studio-label">{t("Eröffnung")}</span>
        <select value={o.key} onChange={(e) => p.setOpeningKey(e.currentTarget.value)}>
          {OPENING_LIBRARY.map((x) => (
            <option key={x.key} value={x.key}>
              {x.key === p.todayKey ? t("{name} (heute)", { name: x.name }) : x.name}
            </option>
          ))}
        </select>
      </label>
      <p class="studio-hint">{o.idea}</p>
      <span class="studio-label">{t("Varianten (bis zu vier, in dieser Reihenfolge)")}</span>
      <div class="ql-lines-pick">
        {o.lines.map((line, i) => {
          const at = p.linePicks.indexOf(i);
          return (
            <button key={line.name + i} class={`ql-line-pick ${at >= 0 ? "on" : ""}`} onClick={() => toggle(i)} disabled={at < 0 && p.linePicks.length >= 4}>
              <span class="ql-take-n">{at >= 0 ? at + 1 : ""}</span>
              <span>
                <b>{line.name}</b>
                <small>{line.moves.split(" ").slice(0, 8).join(" ")} …</small>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ---------- step 2: script ----------

function ScriptStep(p: {
  plan: LessonPlan;
  beats: Beat[];
  errors: string[];
  timings: BeatTiming[];
  seconds: number;
  onSay: (i: number, say: string) => void;
  onRemove: (i: number) => void;
  quiz: boolean;
  setQuiz: (v: boolean) => void;
  hasQuiz: boolean;
  variations: boolean;
  setVariations: (v: boolean) => void;
  hasVariations: boolean;
  pace: Pace;
  setPace: (v: Pace) => void;
  length: LessonLength;
  setLength: (v: LessonLength) => void;
  look: LessonLook;
  setLook: (v: LessonLook) => void;
  camera: ReelCameraMode;
  setCamera: (v: ReelCameraMode) => void;
  subtitles: boolean;
  setSubtitles: (v: boolean) => void;
  music: boolean;
  setMusic: (v: boolean) => void;
  endClip: EndClipChoice;
  setEndClip: (v: EndClipChoice) => void;
  engage: EngageKind[];
  setEngage: (v: EngageKind[]) => void;
}) {
  const long = p.seconds > 75;
  return (
    <div class="ql-script">
      <div class="ql-lines">
        <h4 class="wz-q">{p.plan.name}</h4>
        <p class="wz-lead">{t("Das ist dein Sprechtext. Ändere jede Zeile so, wie du sie sagen würdest. Die Züge daneben spielt das Brett, während du die Zeile sprichst.")}</p>
        {p.errors.length > 0 && (
          <div class="studio-warn">
            {p.errors.map((e) => (
              <div key={e}>{e}</div>
            ))}
          </div>
        )}
        <ol class="ql-beats">
          {p.beats.map((b, i) => (
            <li key={b.id} class={`ql-beat ${b.kind}`}>
              <div class="ql-beat-head">
                <span class="ql-kind">{KIND_LABEL[b.kind]()}</span>
                {b.jump && i > 0 && <span class="ql-reset">{t("Brett springt zurück")}</span>}
                {b.moves.length > 0 && <span class="ql-movechips">{sanLabel(b)}</span>}
                <span class="ql-secs">{`${p.timings[i]?.dur.toFixed(1)} s`}</span>
                {b.kind !== "hook" && b.kind !== "intro" && (
                  <button class="ql-x" onClick={() => p.onRemove(i)} title={t("Zeile entfernen")} aria-label={t("Zeile entfernen")}>
                    ✕
                  </button>
                )}
              </div>
              {b.title && b.kind !== "main" && <div class="ql-onscreen">{t("Im Bild: {x}", { x: b.title.replace(/[*~]/g, "") })}</div>}
              <textarea rows={2} value={b.say} onInput={(e) => p.onSay(i, e.currentTarget.value)} aria-label={t("Sprechtext")} />
            </li>
          ))}
        </ol>
      </div>
      <aside class="ql-options">
        <div class="ql-len">
          <b>{mmss(p.seconds)}</b>
          <span>{long ? t("Länger als 75 s: für TikTok lieber Varianten oder Zeilen kürzen.") : t("Gute Länge für TikTok, Reels und Shorts.")}</span>
        </div>
        <label class="studio-field">
          <span class="studio-label">{t("Länge")}</span>
          <Seg value={p.length} options={LESSON_LENGTHS.map((x) => [x, x ? `${x} s` : t("Alles")] as [LessonLength, string])} onChange={p.setLength} />
          <span class="studio-hint">{t("Zu lang? Das Studio lässt zuerst die letzten Züge der Varianten weg, nie den Hook, das Quiz oder den Merksatz.")}</span>
        </label>
        <label class="studio-field">
          <span class="studio-label">{t("Tempo")}</span>
          <Seg value={p.pace} options={PACES.map((x) => [x, PACE_LABEL[x]()] as [Pace, string])} onChange={p.setPace} />
          <span class="studio-hint">{t("Ruhig: Züge mit viel Abstand, gut für Anfänger. Mit Aufnahme bestimmt deine Stimme das Tempo.")}</span>
        </label>
        <label class="studio-field">
          <span class="studio-label">{t("Look")}</span>
          <Seg value={p.look} options={LESSON_LOOKS.map((x) => [x, LESSON_LOOK_LABEL[x]()] as [LessonLook, string])} onChange={p.setLook} />
        </label>
        {isReelLook(p.look) && (
          <label class="studio-field">
            <span class="studio-label">{t("Kamera")}</span>
            <Seg value={p.camera} options={LESSON_CAMERAS.map((x) => [x, LESSON_CAMERA_LABEL[x]()] as [ReelCameraMode, string])} onChange={p.setCamera} />
            <span class="studio-hint">{t("Zugschnitte: bei jedem Zug hart nah auf die Figur, danach hart zurück. Nachher im Editor weiter anpassbar.")}</span>
          </label>
        )}
        {p.hasQuiz && <Toggle label={t("Quiz vor der Entscheidung (A oder B?)")} checked={p.quiz} onChange={p.setQuiz} />}
        {p.hasVariations && <Toggle label={t("Varianten und Falle zeigen")} checked={p.variations} onChange={p.setVariations} />}
        <Toggle label={t("Untertitel einblenden")} checked={p.subtitles} onChange={p.setSubtitles} />
        <Toggle label={t("Leise Musik unter der Stimme")} checked={p.music} onChange={p.setMusic} />
        <label class="studio-field">
          <span>{t("Schlussclip (3 bis 4 s, danach die Adresse)")}</span>
          <select value={p.endClip} onChange={(e) => p.setEndClip(e.currentTarget.value as EndClipChoice)}>
            <option value="auto">{t("Auto")}</option>
            <option value="random">{t("Zufall")}</option>
            <option value="off">{t("Aus")}</option>
            {END_CLIP_IDS.map((id) => (
              <option key={id} value={id}>
                {END_CLIP_LABEL[id]()}
              </option>
            ))}
          </select>
        </label>
        <EngagePicker value={p.engage} onChange={p.setEngage} />
      </aside>
    </div>
  );
}

function sanLabel(b: Beat): string {
  const c = new Chess(b.fen);
  return b.moves
    .map((s) => {
      try {
        return c.move(s).san;
      } catch {
        return s;
      }
    })
    .join(" ");
}

export function EngagePicker({ value, onChange }: { value: EngageKind[]; onChange: (v: EngageKind[]) => void }) {
  return (
    <div class="ql-engage">
      <span class="studio-label">{t("Likes und Kommentare holen")}</span>
      {ENGAGE_KINDS.map((k) => (
        <label key={k} class="ql-engage-row" title={ENGAGE_HINT[k]()}>
          <input type="checkbox" checked={value.includes(k)} onChange={() => onChange(value.includes(k) ? value.filter((x) => x !== k) : [...value, k])} />
          <span>{ENGAGE_LABEL[k]()}</span>
        </label>
      ))}
    </div>
  );
}

// ---------- step 3: voice ----------

function VoiceStep(p: {
  beats: Beat[];
  takes: (Take | null)[];
  mode: VoiceMode;
  setMode: (m: VoiceMode) => void;
  file: FileVoice | null;
  setFile: (f: FileVoice | null) => void;
  side: Side;
  audio: () => StudioAudio;
  onTake: (i: number, take: Take | null) => void;
  timings: BeatTiming[];
}) {
  const [index, setIndex] = useState(() => Math.max(0, p.takes.findIndex((x) => !x)));
  const [rec, setRec] = useState<{ startedAt: number; taps: number[] } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState(0);
  const mic = useRef<MediaStream | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const parts = useRef<Blob[]>([]);
  const playing = useRef<AudioBufferSourceNode | null>(null);
  const beat = p.beats[index];

  useEffect(
    () => () => {
      recorder.current?.state === "recording" && recorder.current.stop();
      mic.current?.getTracks().forEach((tk) => tk.stop());
      stopPlay();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  useEffect(() => setShown(0), [index]);

  const stopPlay = () => {
    try {
      playing.current?.stop();
    } catch {
      // over already
    }
    playing.current = null;
  };

  const getMic = async (): Promise<MediaStream | null> => {
    if (mic.current) return mic.current;
    try {
      mic.current = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      return mic.current;
    } catch {
      setError(t("Kein Zugriff aufs Mikrofon. Erlaub es in der Adressleiste und versuch es nochmal."));
      return null;
    }
  };

  const start = async () => {
    if (rec || busy || !beat) return;
    stopPlay();
    setError("");
    const stream = await getMic();
    if (!stream) return;
    const r = new MediaRecorder(stream);
    parts.current = [];
    r.ondataavailable = (e) => e.data.size && parts.current.push(e.data);
    recorder.current = r;
    r.start();
    setShown(0);
    setRec({ startedAt: performance.now(), taps: [] });
  };

  const tap = () => {
    if (!rec || !beat) return;
    if (rec.taps.length >= beat.moves.length) return;
    const at = (performance.now() - rec.startedAt) / 1000;
    setRec({ ...rec, taps: [...rec.taps, at] });
    setShown(rec.taps.length + 1);
  };

  const stop = async (advance: boolean) => {
    const r = recorder.current;
    if (!rec || !r) return;
    const taps = rec.taps;
    setRec(null);
    setBusy(true);
    const done = new Promise<void>((res) => (r.onstop = () => res()));
    if (r.state !== "inactive") r.stop();
    await done;
    try {
      const blob = new Blob(parts.current, { type: r.mimeType || "audio/webm" });
      const buffer = await p.audio().decode(await blob.arrayBuffer());
      const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));
      const samples = monoOf(channels);
      const trim = trimSpeech(samples, buffer.sampleRate);
      p.onTake(index, { blob, buffer, samples, trim, taps });
      if (advance && index < p.beats.length - 1) setIndex(index + 1);
    } catch {
      setError(t("Die Aufnahme ließ sich nicht lesen. Versuch es noch einmal."));
    } finally {
      setBusy(false);
    }
  };

  const listen = (i: number) => {
    const take = p.takes[i];
    if (!take) return;
    stopPlay();
    const ctx = p.audio().ctx as AudioContext;
    void ctx.resume?.();
    const node = ctx.createBufferSource();
    node.buffer = take.buffer;
    node.connect(ctx.destination);
    node.start(0, take.trim.start, Math.max(0.1, take.trim.end - take.trim.start));
    playing.current = node;
  };

  // Keyboard: Space records and stops (and moves on), M or the right arrow plays the next move, Backspace redoes the line.
  useEffect(() => {
    if (p.mode !== "lines") return;
    const on = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "TEXTAREA" || el.tagName === "INPUT")) return;
      if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        if (rec) void stop(true);
        else void start();
      } else if (e.key === "m" || e.key === "M" || e.key === "ArrowRight") {
        e.preventDefault();
        tap();
      } else if (e.key === "Backspace" && !rec) {
        e.preventDefault();
        p.onTake(index, null);
      } else if (e.key === "ArrowUp" && !rec) setIndex((i) => Math.max(0, i - 1));
      else if (e.key === "ArrowDown" && !rec) setIndex((i) => Math.min(p.beats.length - 1, i + 1));
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  });

  // The board of the current line: its position, the moves played so far (by tap while recording, all of them after).
  const view = useMemo(() => {
    if (!beat) return null;
    const c = new Chess(beat.fen);
    let last: { from: string; to: string } | null = null;
    const n = rec ? shown : p.takes[index] ? beat.moves.length : shown;
    for (const s of beat.moves.slice(0, n)) {
      try {
        const m = c.move(s);
        last = { from: m.from, to: m.to };
      } catch {
        break;
      }
    }
    const arrows: Arrow[] = n >= beat.moves.length ? beat.arrows.map((a) => ({ from: a.from, to: a.to, kind: ARROW_KIND[a.tone] })) : [];
    return { fen: c.fen(), last, arrows };
  }, [beat, shown, rec, index, p.takes]);

  if (p.mode === "file")
    return (
      <div class="ql-voice">
        <ModeSeg value={p.mode} onChange={p.setMode} />
        <VoiceFile beats={p.beats} file={p.file} setFile={p.setFile} audio={p.audio} />
      </div>
    );

  if (p.mode === "none")
    return (
      <div class="ql-voice">
        <ModeSeg value={p.mode} onChange={p.setMode} />
        <p class="wz-lead">{t("Das Video läuft im gewählten Tempo. Du kannst später im Studio eine eigene Aufnahme hochladen und im Takt mittippen, oder den Sprechplan mit Zeiten in einer anderen App einsprechen.")}</p>
      </div>
    );

  const left = p.beats.length - p.takes.filter(Boolean).length;
  return (
    <div class="ql-voice">
      <ModeSeg value={p.mode} onChange={p.setMode} />
      <div class="ql-studio">
        <div class="ql-prompter">
          <div class="ql-prompter-meta">
            <span>{t("Zeile {n} von {total}", { n: index + 1, total: p.beats.length })}</span>
            <span class="ql-kind">{beat ? KIND_LABEL[beat.kind]() : ""}</span>
            {rec && <span class="ql-live">{t("● Aufnahme")}</span>}
          </div>
          <p class={`ql-line ${rec ? "live" : ""}`}>{beat?.say}</p>
          {p.beats[index + 1] && <p class="ql-next">{t("Danach: {x}", { x: p.beats[index + 1].say })}</p>}
          <div class="ql-controls">
            {!rec ? (
              <button class="btn primary ql-rec" onClick={() => void start()} disabled={busy}>
                {p.takes[index] ? t("● Neu aufnehmen") : t("● Aufnehmen")}
              </button>
            ) : (
              <button class="btn primary ql-rec live" onClick={() => void stop(true)}>
                {t("■ Fertig, nächste Zeile")}
              </button>
            )}
            {beat && beat.moves.length > 0 && (
              <button class="btn ql-tap" onClick={tap} disabled={!rec || (rec?.taps.length ?? 0) >= beat.moves.length}>
                {t("Zug jetzt ({n} von {total})", { n: Math.min(beat.moves.length, (rec?.taps.length ?? 0) + 1), total: beat.moves.length })}
              </button>
            )}
            {p.takes[index] && !rec && (
              <button class="btn ghost" onClick={() => listen(index)}>
                {t("▶ Anhören")}
              </button>
            )}
          </div>
          <p class="ql-keys">{t("Leertaste: aufnehmen und weiter · M: Zug jetzt · Rücktaste: Zeile neu · Pfeil hoch und runter: Zeile wählen")}</p>
          <p class="studio-hint">{t("Tipp: Tipp den Zug genau dann an, wenn du ihn aussprichst. Ohne Tippen verteilt das Studio die Züge gleichmäßig über deinen Satz. Stille am Anfang und Ende schneidet es selbst weg.")}</p>
          {error && <p class="studio-warn">{error}</p>}
        </div>
        <div class="ql-board">{view && <Board fen={view.fen} flipped={p.side === "black"} lastMove={view.last} arrows={view.arrows} />}</div>
      </div>
      <ol class="ql-takes">
        {p.beats.map((b, i) => (
          <li key={b.id} class={`${i === index ? "on" : ""} ${p.takes[i] ? "ok" : ""}`}>
            <button onClick={() => !rec && setIndex(i)}>
              <span class="ql-take-n">{p.takes[i] ? "✓" : i + 1}</span>
              <span class="ql-take-say">{b.say}</span>
              <span class="ql-take-len">{p.takes[i] ? `${(p.takes[i]!.trim.end - p.takes[i]!.trim.start).toFixed(1)} s` : `~${p.timings[i]?.dur.toFixed(1)} s`}</span>
            </button>
          </li>
        ))}
      </ol>
      {left === 0 && <p class="ql-allset">{t("Alle Zeilen sind aufgenommen. Weiter mit „Video bauen“.")}</p>}
    </div>
  );
}

function ModeSeg({ value, onChange }: { value: VoiceMode; onChange: (m: VoiceMode) => void }) {
  return (
    <Seg
      value={value}
      options={[
        ["file", t("Datei von ElevenLabs")],
        ["lines", t("Selbst einsprechen")],
        ["none", t("Ohne Stimme")],
      ]}
      onChange={onChange}
    />
  );
}

// ---------- step 4: done ----------

function DoneStep(p: {
  plan: LessonPlan;
  built: { project: StudioProject; timeline: ReturnType<typeof compile>; voice: AudioBuffer | null; wav: Blob | null };
  audio: () => StudioAudio;
  engage: EngageKind[];
  setEngage: (v: EngageKind[]) => void;
  onOpen: () => void;
  onExported: () => void;
  sheet: string;
  recorded: boolean;
}) {
  const { project, timeline, voice } = p.built;
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<StudioStage | null>(null);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [busy, setBusy] = useState<number | null>(null);
  const [result, setResult] = useState<{ blob: Blob; url: string } | null>(null);
  const [note, setNote] = useState("");
  const [copied, setCopied] = useState<"" | "post" | "sheet">("");
  const cancel = useRef(false);
  const playRef = useRef({ start: 0, from: 0 });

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
    if (!playing) {
      st.paint(timeline, project, time);
      return;
    }
    let raf = 0;
    const tick = () => {
      const tk = playRef.current.from + (performance.now() - playRef.current.start) / 1000;
      if (tk >= timeline.total) {
        setPlaying(false);
        setTime(0);
        p.audio().cancel();
        return;
      }
      st.paint(timeline, project, tk);
      setTime(tk);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, playing, project, timeline]);

  useEffect(() => {
    setResult(null);
    return () => p.audio().cancel();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project]);

  const play = () => {
    if (playing) {
      setPlaying(false);
      p.audio().cancel();
      return;
    }
    const from = time >= timeline.total - 0.05 ? 0 : time;
    const a = p.audio();
    void (a.ctx as AudioContext).resume?.();
    a.schedule(timeline, from, { music: "none", musicVolume: 0, musicFile: null, musicGen: null, voice, voiceVolume: project.video.voiceVolume, effects: project.video.sound, master: project.video.volume });
    playRef.current = { start: performance.now(), from };
    setPlaying(true);
  };

  const exportMp4 = async () => {
    setPlaying(false);
    p.audio().cancel();
    cancel.current = false;
    setNote("");
    setBusy(0);
    try {
      const blob = await exportProjectFile(project, (k) => setBusy(k), () => cancel.current, null, voice);
      if (blob) {
        setResult({ blob, url: URL.createObjectURL(blob) });
        p.onExported();
      }
      else if (!cancel.current) setNote(t("Dieser Browser kann hier nicht direkt exportieren. Öffne das Video im Studio und exportiere es dort."));
    } catch (e) {
      setNote(e instanceof Error ? e.message : t("Der Export ist fehlgeschlagen."));
    } finally {
      setBusy(null);
    }
  };

  const post = project.post ?? "";
  const file = `${FILE_PREFIX}-${slug(p.plan.name)}.mp4`;
  return (
    <div class="ql-done">
      <div class="ql-preview">
        <canvas ref={canvas} style={{ width: `${PREVIEW_W}px` }} />
        <div class="ql-player">
          <button class="btn" onClick={play} disabled={!ready || busy !== null}>
            {playing ? t("❚❚ Pause") : t("▶ Abspielen")}
          </button>
          <span>{`${mmss(time)} / ${mmss(timeline.total)}`}</span>
        </div>
        {!p.recorded && <p class="studio-hint">{t("Ohne Aufnahme: Die Vorschau hat nur die Zugtöne.")}</p>}
      </div>
      <div class="ql-finish">
        <h4 class="wz-q">{t("Dein Video ist fertig")}</h4>
        <p class="wz-lead">{t("{n} Szenen, {time}. Like- und Kommentar-Aufrufe sitzen an den Stellen, an denen Zuschauer am ehesten reagieren.", { n: project.scenes.length, time: mmss(timeline.total) })}</p>
        <EngagePicker value={p.engage} onChange={p.setEngage} />
        <ul class="ql-calls">
          {(project.engage ?? []).map((e) => (
            <li key={e.id}>{t("{kind} bei {time}", { kind: ENGAGE_LABEL[e.kind](), time: mmss(e.at) })}</li>
          ))}
        </ul>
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
          <div class="ql-result">
            <video src={result.url} controls playsInline class="studio-result" />
            <button class="btn primary" onClick={() => download(result.blob, file)}>
              {t("MP4 herunterladen")}
            </button>
          </div>
        ) : (
          <div class="studio-modal-actions">
            <button class="btn primary" onClick={() => void exportMp4()}>
              {t("Als MP4 exportieren")}
            </button>
            <button class="btn" onClick={p.onOpen}>
              {t("Im Studio öffnen")}
            </button>
          </div>
        )}
        {result && (
          <button class="btn ghost" onClick={p.onOpen}>
            {t("Im Studio weiter bearbeiten")}
          </button>
        )}
        {note && <p class="studio-warn">{note}</p>}
        <label class="studio-field">
          <span class="studio-label">{t("Beitragstext")}</span>
          <textarea rows={5} readOnly value={post} />
        </label>
        <div class="studio-modal-actions">
          <button
            class="btn ghost"
            onClick={() =>
              void copy(post).then((ok) => {
                setCopied(ok ? "post" : "");
                setTimeout(() => setCopied(""), 1800);
              })
            }
          >
            {copied === "post" ? t("✓ Kopiert") : t("Beitragstext kopieren")}
          </button>
          <button
            class="btn ghost"
            onClick={() =>
              void copy(p.sheet).then((ok) => {
                setCopied(ok ? "sheet" : "");
                setTimeout(() => setCopied(""), 1800);
              })
            }
          >
            {copied === "sheet" ? t("✓ Kopiert") : t("Sprechplan kopieren")}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Re-places the calls when the creator changes which ones the video should have (used by the done step via `built`). */
export { lessonEngage };
