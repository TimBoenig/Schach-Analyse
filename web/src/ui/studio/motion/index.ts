// The motion layers' one entry: overlays.ts hands every layer whose style is a motion style to `paintMotion`.
import { HUD_FX } from "./hudFx";
import { isMotion } from "./ids";
import { INTRO_FX } from "./introFx";
import type { FxArgs } from "./kit";
import { MODEL_FX } from "./modelFx";
import { SCREEN_FX } from "./screenFx";
import { followAsk, STORY_FX } from "./storyFx";
import { WORLD_FX } from "./worldFx";

const PAINTERS = { ...SCREEN_FX, ...HUD_FX, ...MODEL_FX, ...STORY_FX, ...WORLD_FX, ...INTRO_FX, followask: followAsk };

/** Paints a motion layer in its box (centre at 0,0). False when the style is not a motion style. */
export function paintMotion(style: string | undefined, a: FxArgs): boolean {
  if (!isMotion(style)) return false;
  a.ctx.save();
  PAINTERS[style]?.(a);
  a.ctx.restore();
  return true;
}
export const hasPainter = (style: string): boolean => style in PAINTERS;
