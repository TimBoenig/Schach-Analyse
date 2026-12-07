// A voice under a promo video: the spoken script of each scene (what a voice app should read), and the voice file laid onto the
// scenes. The file is cut into one piece per scene (Scene.voiceCut), exactly as the Schnellvideo does it, so the picture follows
// the voice: a scene is never shorter than its piece, and the voice stays with its scene through every later edit.
import { BRAND_DOMAIN } from "../../brand";
import { tr } from "../../i18n";
import { chatLines, splitRows, tickerWords } from "./offboard";
import type { Scene, StudioProject } from "./model";
import type { Beat } from "./quickLesson";
import { VOICE_PRE } from "./quickLesson";
import { assembleVoice, buildSource } from "./voiceTrack";
import { evenWords, scriptText, type AlignedLine } from "./voiceAlign";
import { compile } from "./timeline";

type Lang = "de" | "en";
const RATE = 44100;

const plain = (s: string) =>
  s
    .replace(/[*~]/g, "")
    .replace(/^\s*>\s*/, "")
    .replace(/\s+/g, " ")
    .trim();

/** The address as a voice says it: "EndGameKing dot com". */
export function spokenDomain(l: Lang): string {
  const [name, ext] = BRAND_DOMAIN.split(".");
  return tr(l, "{name} Punkt {ext}", { name, ext });
}

/** What is said over a scene: its headline and line, or the lines of its card read out. */
export function speechOf(s: Scene, l: Lang): string {
  const title = plain(s.title);
  const text = plain(s.text).replace(BRAND_DOMAIN, spokenDomain(l));
  const sentence = (x: string) => (x && !/[.!?]$/.test(x) ? `${x}.` : x);
  const join = (...parts: string[]) => parts.filter(Boolean).map(sentence).join(" ");
  switch (s.card) {
    case "chat":
      return join(...chatLines(s.options).map((m) => plain(m.text)));
    case "list":
      return join(title, ...s.options.map(plain));
    case "ticker":
      return join(title, ...tickerWords(s.options).map(plain));
    case "split":
      return join(title, ...splitRows(s.options).map((r) => (r.right ? `${plain(r.left)}? ${plain(r.right)}` : plain(r.left))));
    case "search":
      return join(title, text);
    default:
      return join(title, text);
  }
}

/** The spoken script of a promo, one line per scene; a scene with nothing to say (the address beat) gets the site call. */
export function promoSpeech(project: StudioProject, l: Lang): string[] {
  return project.scenes.map((s) => speechOf(s, l) || tr(l, "Kostenlos, ohne Anmeldung."));
}

/** The scenes as the voice dialog reads them: the same shape as a Schnellvideo script, with no moves. `spoken` = what is said over each. */
export function promoBeats(project: StudioProject, spoken: string[]): Beat[] {
  return project.scenes.map((s, i) => ({ id: s.id, kind: "main", say: spoken[i] ?? "", title: "", fen: "", jump: false, moves: [], arrows: [], marks: [], badge: "", options: [] }));
}

/** The script as one text for a voice app: a blank line between scenes, so the voice pauses where the picture cuts. */
export function promoScript(project: StudioProject, l: Lang, spoken = promoSpeech(project, l)): string {
  return scriptText(promoBeats(project, spoken)).text;
}

const r3 = (x: number) => Math.round(x * 1000) / 1000;

/**
 * The voice file laid onto the scenes. `lines` is where each scene's speech lies in the file (voiceAlign.ts), `file` the decoded
 * samples. Returns the project with one voice piece per scene and the samples of the whole voice track (as long as the video, plus
 * the source file to keep with the project as its "voicesrc" clip).
 */
export function withVoiceLines(project: StudioProject, lines: AlignedLine[], file: { samples: Float32Array; rate: number }, spoken: string[]): { project: StudioProject; track: Float32Array; source: Float32Array; rate: number } {
  const src = buildSource(
    lines.map((l) => ({ samples: file.samples, rate: file.rate, trim: l.span })),
    RATE,
  );
  const scenes = project.scenes.map((sc, i) => {
    const piece = src.pieces[i];
    const line = lines[i];
    if (!piece || !line) return sc;
    const words = (line.words.length ? line.words : evenWords(spoken[i] ?? "", line.span)).map(([w, at]) => [w, r3(Math.max(0, at - line.span.start) + VOICE_PRE)] as [string, number]);
    // The voice piece sets the scene's length now; a written speech line would stretch it a second time.
    return { ...sc, speech: "", voiceCut: { from: piece.from, to: piece.to, at: VOICE_PRE, words } };
  });
  const voiced: StudioProject = { ...project, scenes, video: { ...project.video, voice: true } };
  const tl = compile(voiced);
  const track = assembleVoice(src.samples, RATE, scenes.map((sc) => sc.voiceCut), tl.scenes.map((c) => c.start), tl.total + 0.2, RATE);
  return { project: voiced, track, source: src.samples, rate: RATE };
}
