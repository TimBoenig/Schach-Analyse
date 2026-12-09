// Sound effects: the synthesised sounds a creator can place on the timeline (SFX_KINDS), the sounds each off-board card makes by
// itself (cardSounds, on the same clock as the picture, see offboard.ts), and the creator's own sound files (an ElevenLabs sound
// effect, a clip from any website: kept in the browser, laid on the timeline like the built-in ones).
import { loadSfxClip } from "./audioStore";
import type { EffectKind } from "./audio";
import { CHAT_AT, chatLines, GRAPH_DROP_AT, LIST_AT, SEARCH_CPS, SEARCH_START, SPLIT_AT, splitRows, STRIKE_ANSWER_AT, STRIKE_LINE_AT, BARS_AT, RING_FROM, RING_RUN, TABLE_AT, TABLE_CLIMB_AT, statRows, TICKER_AT, tickerWords, searchTyped, PITCH_CALL_AT, PITCH_CPS, PITCH_PANEL_AT, PITCH_START } from "./offboard";
import type { Card, StudioProject } from "./model";
import { t } from "../../i18n";

/** A sound the creator put on the timeline: a built-in kind, or one of their own files (`file` is its id in the browser's store). */
export interface SfxCue {
  id: string;
  /** Second of the video. */
  at: number;
  kind: EffectKind | "file";
  file?: string;
  /** The file's name, for the list. */
  name?: string;
  /** 0..1.5, 1 = as made. */
  volume: number;
  /** Placed by the studio or the AI (sfxLibrary.ts), not by hand: a new automatic run replaces these and keeps the hand-placed ones. */
  auto?: boolean;
}

// i18n: ids, not text
export const SFX_KINDS: EffectKind[] = ["whoosh", "boom", "stamp", "pop", "notify", "click", "ding", "success", "error", "riser", "sparkle"];
export const SFX_LABEL: Record<string, () => string> = {
  whoosh: () => t("Wusch"),
  boom: () => t("Dumpfer Schlag"),
  stamp: () => t("Stempel"),
  pop: () => t("Plopp"),
  notify: () => t("Nachricht"),
  click: () => t("Tastenklick"),
  ding: () => t("Ding"),
  success: () => t("Erfolg"),
  error: () => t("Fehler"),
  riser: () => t("Anstieg"),
  sparkle: () => t("Glitzern"),
  file: () => t("Eigene Datei"),
};

/**
 * The sounds a card makes on its own, in seconds since the card started: a hit for a claim, a pop for each chat bubble, a tick for
 * each checked line, key clicks for a search, the rise and fall of the curve. They match the picture's own timing (offboard.ts).
 */
export function cardSounds(card: Card, options: string[], title = ""): { t: number; kind: EffectKind }[] {
  switch (card) {
    case "stat":
      return [{ t: 0.04, kind: "stamp" }];
    case "versus":
      return [{ t: 0.22, kind: "boom" }];
    case "strike":
      return [
        { t: STRIKE_LINE_AT, kind: "whoosh" },
        { t: STRIKE_ANSWER_AT, kind: "stamp" },
      ];
    case "chat":
      return chatLines(options).map((m, i) => ({ t: CHAT_AT(i), kind: m.mine ? "pop" : "notify" }));
    case "list": {
      const n = options.filter((o) => o.trim()).length;
      return Array.from({ length: n }, (_, i) => ({ t: LIST_AT(i) + 0.1, kind: i === n - 1 ? "success" : "ding" }) as { t: number; kind: EffectKind });
    }
    case "split":
      return splitRows(options).map((_, i) => ({ t: SPLIT_AT(i), kind: "pop" as EffectKind }));
    case "ticker":
      return tickerWords(options).map((_, i) => ({ t: TICKER_AT(i), kind: "stamp" as EffectKind }));
    case "bars":
      return statRows(options).map((_, i) => ({ t: BARS_AT(i), kind: "pop" as EffectKind }));
    case "ring":
      return [
        { t: RING_FROM, kind: "riser" },
        { t: RING_FROM + RING_RUN, kind: "success" },
      ];
    case "table":
      return [...statRows(options).map((_, i) => ({ t: TABLE_AT(i), kind: "click" as EffectKind })), { t: TABLE_CLIMB_AT, kind: "riser" as EffectKind }, { t: TABLE_CLIMB_AT + 0.6, kind: "success" as EffectKind }];
    case "graph":
      return [
        { t: 0.15, kind: "riser" },
        { t: GRAPH_DROP_AT, kind: "error" },
      ];
    case "search": {
      const chars = Math.min(40, title.replace(/[*~]/g, "").length);
      const keys = Array.from({ length: chars }, (_, j) => ({ t: SEARCH_START + j / SEARCH_CPS, kind: "click" as EffectKind }));
      const typed = searchTyped(chars);
      const n = options.filter((o) => o.trim()).length;
      return [...keys, ...Array.from({ length: n }, (_, i) => ({ t: typed - 0.4 + i * 0.18, kind: "pop" as EffectKind })), { t: typed + 0.5 + n * 0.18, kind: "success" }];
    }
    case "pitch": {
      const chars = Math.min(40, title.replace(/[*~]/g, "").length);
      const keys = Array.from({ length: chars }, (_, j) => ({ t: PITCH_START + j / PITCH_CPS, kind: "click" as EffectKind }));
      return [...keys, { t: PITCH_PANEL_AT(chars), kind: "pop" }, { t: PITCH_CALL_AT(chars), kind: "success" }];
    }
    default:
      return [];
  }
}

/** The built-in cues of a project as timeline sounds, and the file cues apart. */
export function splitCues(cues: SfxCue[] | undefined): { synth: { t: number; kind: EffectKind; vol: number }[]; files: { t: number; file: string; vol: number }[] } {
  const synth: { t: number; kind: EffectKind; vol: number }[] = [];
  const files: { t: number; file: string; vol: number }[] = [];
  for (const c of cues ?? []) {
    if (c.kind === "file") {
      if (c.file) files.push({ t: c.at, file: c.file, vol: c.volume });
    } else synth.push({ t: c.at, kind: c.kind, vol: c.volume });
  }
  return { synth, files };
}

/** The decoded sound files a project's cues use. A file that is gone from this browser is left out (its cue stays silent). */
export async function loadSfxFiles(project: StudioProject, decode: (data: ArrayBuffer) => Promise<AudioBuffer>): Promise<Map<string, AudioBuffer>> {
  const out = new Map<string, AudioBuffer>();
  for (const id of new Set((project.sfx ?? []).filter((c) => c.kind === "file" && c.file).map((c) => c.file!))) {
    const blob = await loadSfxClip(id);
    if (!blob) continue;
    try {
      out.set(id, await decode(await blob.arrayBuffer()));
    } catch {
      // not a sound this browser can read
    }
  }
  return out;
}
