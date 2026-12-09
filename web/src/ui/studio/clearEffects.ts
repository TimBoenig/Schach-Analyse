// "Remove all effects": the video drops to its bare moves in one step. Scenes keep their moves, cards, pictures
// and the creator's own media; effects, stamps, reactions, transitions, camera cuts, arrows, marks, subtitles, calls
// and sound effects go, and more can be added afterwards.
import type { Scene, StudioProject } from "./model";

const bare = (s: Scene): Scene => {
  const { transitionWipe: _w, transitionDur: _d, transitionSoft: _o, fx: _fx, ...rest } = s;
  return {
    ...rest,
    effects: [],
    power: {},
    stamp: "",
    react: "",
    takeaway: "",
    cameras: [],
    arrows: [],
    marks: [],
    transition: "cut",
    // Subtitles are the explaining text of board scenes; a card's text is its content and stays.
    text: s.card === "none" ? "" : s.text,
  };
};

export function clearEffects(p: StudioProject): StudioProject {
  const { engage: _e, sfx: _s, ...rest } = p;
  return {
    ...rest,
    scenes: p.scenes.map(bare),
    captions: [],
    video: { ...p.video, look: "none", grain: 0, vignette: 0 },
  };
}

/** True when there is anything left that "remove all effects" would take away. */
export function hasEffects(p: StudioProject): boolean {
  return (
    !!p.engage?.length ||
    !!p.sfx?.length ||
    !!p.captions?.length ||
    p.video.look !== "none" ||
    p.video.grain > 0 ||
    p.video.vignette > 0 ||
    p.scenes.some((s) => s.effects.length || s.stamp || s.react || s.takeaway || s.cameras.length || s.arrows.length || s.marks.length || (s.transition && s.transition !== "cut") || s.fx || (s.card === "none" && s.text))
  );
}
