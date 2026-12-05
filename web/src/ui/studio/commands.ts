// Edit by typing: short wishes ("schneller", "größere Schrift", "Übergänge
// passend", "warmer Look", "auf 15 Sekunden") change exactly what they name,
// at once and offline. The idea is HyperFrames Studio's "ask for a bigger
// title or a faster cut and it changes just that"; what a rule cannot
// decide (wording, translating, restructuring) goes to the AI editor
// (aiEdit.ts). German and English wishes are both understood. Pure.
import { t } from "../../i18n";
import { tightenEdit } from "./editTools";
import { TRANSITION_LABEL, LOOK_LABEL, type Look, type StudioProject, type Transition, type Format } from "./model";
import { autoTransitions, withTransition } from "./transitions";
import { fitLength } from "./wizard";
import { applyFix } from "./videoCheck";

export interface CommandResult {
  project: StudioProject;
  /** What was changed, one line each, in the studio's language. */
  changes: string[];
}

// i18n: words of wishes, not texts (German and English)
const NO = /\b(kein|keine|keinen|ohne|no|without|remove|weg|aus|off)\b/;
// i18n: words of wishes, not texts
const KIND_WORDS: [RegExp, Transition][] = [
  [/blitz|flash|weiß/, "flash"],
  [/wisch|whip|swipe/, "whip"],
  [/zoom/, "zoom"],
  [/kreis|iris|circle/, "iris"],
  [/glitch/, "glitch"],
  [/schieb|slide|push/, "slide"],
  [/unschärf|unscharf|blur/, "blur"],
  [/farbflut|flood|farbe|colou?r/, "flood"],
  [/abdunkel|dip|dunkel/, "dip"],
];
// i18n: words of wishes, not texts
const LOOK_WORDS: [RegExp, Look][] = [
  [/schwarz.?wei(ß|ss)|black ?(and|&) ?white|\bb&w\b|monochrom|grayscale|graustufen/, "mono"],
  [/\bnoir\b/, "noir"],
  [/teal|orange/, "teal"],
  [/\bwarm|wärmer|waermer/, "warm"],
  [/kühl|kuehl|\bkalt|kälter|\bcool|\bcold/, "cool"],
  [/filmlook|film.?look|wie (ein|im) film|analog|retro|cinematic/, "film"],
  [/kräftig|knallig|bunter|vivid|saturated|poppig|punchy/, "vivid"],
  [/normale farben|kein look|no look|original/, "none"],
];
// i18n: words of wishes, not texts
const FORMAT_WORDS: [RegExp, Format][] = [
  [/16:9|\bquer|landscape|horizontal/, "16:9"],
  [/9:16|hochkant|hochformat|portrait|vertical|vertikal/, "9:16"],
  [/4:5/, "4:5"],
  [/1:1|quadrat|square/, "1:1"],
];

const round2 = (x: number) => Math.round(x * 100) / 100;
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** Applies every wish the sentence names; null when it names none the studio knows (then the AI editor takes it). */
export function runCommand(text: string, input: StudioProject): CommandResult | null {
  // Pairs that contain "and" but are one wish.
  const raw = text
    .toLowerCase()
    .trim()
    .replace(/schwarz und wei(ß|ss)/g, "schwarzweiß") // i18n: id, a match word
    .replace(/black and white/g, "black&white")
    .replace(/teal (und|and|&) orange/g, "teal");
  if (!raw) return null;
  let p = input;
  const changes: string[] = [];
  // "faster and warmer, no emojis": every part is its own wish.
  const parts = raw.split(/\s*(?:,|;|\bund\b|\band\b|\+|\n)\s*/).filter(Boolean);
  for (const part of parts) {
    const before = changes.length;
    p = applyPart(part, p, changes);
    // A part that names nothing known makes the whole wish a job for the AI: never apply half a sentence silently.
    if (changes.length === before) return null;
  }
  return changes.length ? { project: p, changes } : null;
}

function applyPart(w: string, p: StudioProject, changes: string[]): StudioProject {
  const v = p.video;
  const s = p.style;
  const no = NO.test(w);

  // Length: "auf 15 Sekunden", "15s", "shorter to 20 seconds".
  const secs = /(\d{1,3})\s*(s|sek|sekunden|seconds?|secs?)\b/.exec(w);
  if (secs) {
    const target = clamp(Number(secs[1]), 4, 600);
    let q = p;
    if (s.view === "reel") q = tightenEdit(q).project;
    q = fitLength(q, target);
    changes.push(t("Länge auf etwa {s} Sekunden gebracht (Tempo {speed}×).", { s: target, speed: q.video.speed }));
    return q;
  }
  if (/schneller|faster|speed (it )?up|zügiger|flotter|quicker/.test(w)) {
    const speed = round2(clamp(v.speed * 1.2, 0.5, 2.5));
    changes.push(t("Tempo erhöht auf {speed}×.", { speed }));
    return { ...p, video: { ...v, speed } };
  }
  if (/langsamer|slower|zu schnell|too fast|gemütlicher/.test(w)) {
    const speed = round2(clamp(v.speed / 1.2, 0.5, 2.5));
    changes.push(t("Tempo gesenkt auf {speed}×.", { speed }));
    return { ...p, video: { ...v, speed } };
  }
  if (/kürzer|kuerzer|shorter|straffer|tighter|tighten/.test(w)) {
    if (s.view === "reel") {
      const r = tightenEdit(p);
      changes.push(...(r.changes.length ? r.changes : [t("Der Edit war schon straff.")]));
      return r.project;
    }
    const speed = round2(clamp(v.speed * 1.15, 0.5, 2.5));
    changes.push(t("Tempo erhöht auf {speed}×.", { speed }));
    return { ...p, video: { ...v, speed } };
  }

  if (/emoji/.test(w) && no) {
    changes.push(t("Emojis entfernt."));
    return applyFix(p, { id: "emoji", level: "fix", text: "", fix: "strip-emoji" });
  }
  if (/kopfzeile|headline/.test(w) && no) {
    changes.push(t("Kopfzeile entfernt."));
    return { ...p, video: { ...v, headline: "" } };
  }

  if (/übergang|übergänge|uebergang|transition|blende/.test(w)) {
    if (no || /nur schnitt|hard cuts? only|only cuts/.test(w)) {
      changes.push(t("Alle Übergänge sind wieder harte Schnitte."));
      return { ...p, scenes: p.scenes.map((x) => withTransition(x, "cut")) };
    }
    const kind = KIND_WORDS.find(([re]) => re.test(w))?.[1];
    if (kind) {
      changes.push(t("Übergang überall: {kind}.", { kind: TRANSITION_LABEL[kind] }));
      return { ...p, scenes: p.scenes.map((x, i) => withTransition(x, i === 0 ? "cut" : kind)) };
    }
    const scenes = autoTransitions(p);
    const count = scenes.filter((x) => x.transition).length;
    changes.push(t("Übergänge passend zum Inhalt gesetzt ({n} Stück, Zug auf Zug bleibt ein harter Schnitt).", { n: count }));
    return { ...p, scenes };
  }

  if (/filmkorn|\bkorn\b|grain|körnung/.test(w)) {
    const grain = no ? 0 : 0.5;
    changes.push(grain ? t("Filmkorn an.") : t("Filmkorn aus."));
    return { ...p, video: { ...v, grain } };
  }
  if (/vignette|dunkle ränder|dark edges|vignettierung/.test(w)) {
    const vignette = no ? 0 : 0.5;
    changes.push(vignette ? t("Dunkle Ränder an.") : t("Dunkle Ränder aus."));
    return { ...p, video: { ...v, vignette } };
  }
  const look = LOOK_WORDS.find(([re]) => re.test(w))?.[1];
  if (look && (/look|farb|colou?r|stil|style|grade|wärmer|kälter|warmer|cooler|bild/.test(w) || w.split(/\s+/).length <= 3)) {
    changes.push(t("Farblook: {look}.", { look: LOOK_LABEL[look] }));
    return { ...p, video: { ...v, look } };
  }

  if (/schrift|text|titel|untertitel|font|captions?|subtitles?|title/.test(w)) {
    const bigger = /größer|groesser|grösser|bigger|larger|lesbarer|größere|bigger/.test(w);
    const smaller = /kleiner|smaller|dezenter/.test(w);
    if (bigger || smaller) {
      const textScale = round2(clamp(s.textScale + (bigger ? 0.1 : -0.1), 0.8, 1.3));
      changes.push(t("Textgröße auf {x}×.", { x: textScale }));
      return { ...p, style: { ...s, textScale } };
    }
    const pos = /\boben|\btop/.test(w) ? "top" : /unten|bottom/.test(w) ? "bottom" : /mitte|middle|center/.test(w) ? "middle" : null;
    if (pos) {
      changes.push(pos === "top" ? t("Untertitel nach oben.") : pos === "bottom" ? t("Untertitel nach unten.") : t("Untertitel in die Mitte."));
      return { ...p, video: { ...v, captionPos: pos, subPos: pos === "top" ? "top" : "bottom" } };
    }
  }

  if (/musik|music|song/.test(w)) {
    if (/leiser|quieter|lower|softer|weniger laut/.test(w)) {
      const musicVolume = round2(clamp(v.musicVolume - 0.15, 0, 1));
      changes.push(t("Musik leiser ({x} %).", { x: Math.round(musicVolume * 100) }));
      return { ...p, video: { ...v, musicVolume } };
    }
    if (/lauter|louder|higher/.test(w)) {
      const musicVolume = round2(clamp(v.musicVolume + 0.15, 0, 1));
      changes.push(t("Musik lauter ({x} %).", { x: Math.round(musicVolume * 100) }));
      return { ...p, video: { ...v, musicVolume } };
    }
    if (no || /mute|stumm/.test(w)) {
      changes.push(t("Musik aus."));
      return { ...p, video: { ...v, music: "none" } };
    }
  }

  const format = FORMAT_WORDS.find(([re]) => re.test(w))?.[1];
  if (format && /format|video|bild|picture|\d:\d|quer|hochkant|quadrat|square|landscape|portrait/.test(w)) {
    changes.push(t("Format {f}.", { f: format }));
    return { ...p, video: { ...v, format, lesson: format === "16:9" ? v.lesson : false } };
  }
  if (/\b2d\b/.test(w)) {
    changes.push(t("Ansicht: 2D-Brett."));
    return { ...p, style: { ...s, view: "2d" } };
  }
  if (/\b3d\b/.test(w)) {
    changes.push(t("Ansicht: 3D-Brett."));
    return { ...p, style: { ...s, view: "3d" } };
  }
  if (/mehr schnitte|more cuts|harte schnitte|hard cuts/.test(w) && s.view === "reel") {
    changes.push(t("Kamera schneidet hart auf jeden Zug."));
    return { ...p, video: { ...v, reelCamera: "cuts" } };
  }
  if (/sicht von schwarz|seite von schwarz|from black|black'?s side|als schwarz/.test(w)) {
    changes.push(t("Brett aus Sicht von Schwarz."));
    return { ...p, video: { ...v, perspective: "black" } };
  }
  if (/sicht von weiß|sicht von weiss|from white|white'?s side|als weiß/.test(w)) {
    changes.push(t("Brett aus Sicht von Weiß."));
    return { ...p, video: { ...v, perspective: "white" } };
  }
  if (/logo|branding|marke|brand/.test(w)) {
    const brandless = no;
    changes.push(brandless ? t("Ohne EndGameKing-Branding.") : t("Mit EndGameKing-Branding."));
    return { ...p, video: { ...v, brandless } };
  }
  if (/lucena/.test(w)) {
    changes.push(no ? t("Lucena ausgeblendet.") : t("Lucena eingeblendet."));
    return { ...p, video: { ...v, lucena: !no } };
  }
  if (/zugtöne|zugtoene|move sounds?|soundeffekte|sound effects/.test(w)) {
    changes.push(no ? t("Zug- und Effekttöne aus.") : t("Zug- und Effekttöne an."));
    return { ...p, video: { ...v, sound: !no } };
  }
  return p;
}

/** Ready-made wishes shown as chips under the command field (each one the parser understands). */
export function commandIdeas(): string[] {
  return [t("schneller"), t("auf 15 Sekunden"), t("Übergänge passend"), t("größere Schrift"), t("Filmlook"), t("Filmkorn"), t("keine Emojis"), t("Musik leiser")];
}
