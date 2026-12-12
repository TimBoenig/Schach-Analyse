// Motion layers: animated graphics for the gallery, from a small scribble to a 3D king crashing into the picture. Each one is a
// text layer style (Overlay.textStyle), so placing, timing, keyframes, effects and export work like for every other layer.
// This file is only the list (no imports, so model.ts can take the ids): the drawing is in screenFx.ts, hudFx.ts and modelFx.ts.
// Texts are English like the gallery (Tim's default for videos) and never carry emojis.

export interface MotionMeta {
  name: string;
  desc: string;
  /** Gallery group. */
  group: "screen" | "models" | "graphics" | "text" | "story" | "worlds" | "intros";
  /** Sample words: main line and second line (what each means is in the painter's comment). */
  text: string;
  sub: string;
  /** Width to height of its box; 0 = covers the whole picture, whatever the video's format. */
  aspect: number;
  /** Box width as a share of a wide picture (a tall one takes 1.9 times, capped to the safe area). */
  size: number;
  /** Centre height in the picture (0 top .. 1 bottom), kept inside the apps' safe area. */
  y: number;
  /** Second of its animation the gallery's still picture shows. */
  peak: number;
  tags?: string;
}

const m = (group: MotionMeta["group"], name: string, desc: string, text: string, sub: string, aspect: number, size: number, y: number, peak: number, tags = ""): MotionMeta => ({ group, name, desc, text, sub, aspect, size, y, peak, tags });
const screen = (name: string, desc: string, peak: number, tags = "", text = "", sub = "") => m("screen", name, desc, text, sub, 0, 1, 0.5, peak, tags);

export const MOTION = {
  // ---- whole picture: hits
  shockwave: screen("Shockwave", "A flash and three rings blast out from the middle", 0.3, "impact boom hit"),
  impactframe: screen("Impact frame", "Anime hit: the picture flips to negative with speed spikes", 0.12, "anime invert hit"),
  shatter: screen("Glass shatter", "The screen cracks from the point of impact", 0.6, "crack break"),
  lightning: screen("Lightning", "Three bolts strike from the top", 0.08, "thunder storm strike"),
  sparks: screen("Spark burst", "Sparks fly out and fall", 0.35, "explosion particles"),
  strobe: screen("Strobe", "Four fast flashes on the beat", 0.02, "flash beat"),
  glitchbars: screen("Glitch bars", "Coloured bars tear across the picture", 0.15, "error digital"),
  shutter: screen("Shutter blink", "The picture blinks shut and open, like a cut", 0.07, "blink cut black"),
  // ---- whole picture: loops and moods
  speedlines: screen("Speed lines", "Manga focus lines rush at the middle", 0.5, "anime manga focus"),
  warp: screen("Warp speed", "Stars streak past like a jump to light speed", 1.2, "space hyperspace stars"),
  tunnel: screen("Tunnel", "Squares fly at the viewer without end", 1.2, "zoom hypnotic"),
  fire: screen("Fire", "Flames along the lower edge", 1, "flames burn hot"),
  embers: screen("Embers", "Glowing embers rise from below", 1.5, "fire particles glow"),
  fireworks: screen("Fireworks", "Rockets rise and burst", 1.05, "celebrate win party"),
  cannons: screen("Confetti cannons", "Two cannons fire from the corners", 0.7, "celebrate win party"),
  sparkles: screen("Sparkles", "Star glints pop up around the picture", 0.9, "brilliant shine glitter"),
  elorain: screen("Points rain", "Your words fall like rain", 1.2, "elo money rating", "+8"),
  coderain: screen("Move rain", "Columns of chess moves run down", 1.6, "matrix hacker engine"),
  bokeh: screen("Light bokeh", "Soft lights drift through the picture", 1, "dreamy soft lights"),
  fog: screen("Fog", "Mist drifts along the ground", 1.2, "smoke mist mood"),
  rays: screen("God rays", "Light beams fan down from above", 1, "light holy reveal"),
  searchlights: screen("Searchlights", "Two beams sweep from below", 1, "show light premiere"),
  danger: screen("Danger pulse", "The edges pulse red", 0.4, "warning red vignette tension"),
  pulse: screen("Heartbeat", "A heartbeat line runs across", 1.3, "ecg tension nervous"),
  synthgrid: screen("Retro grid", "A neon grid floor rolls toward you", 1, "synthwave 80s neon"),
  neonframe: screen("Neon frame", "A light runs round the edge of the picture", 1, "border glow"),
  letterbox: screen("Cinema bars", "Black bars slide in for a film look", 0.8, "film movie widescreen"),
  vhs: screen("VHS tape", "Scan lines, a tracking bar and a REC light", 1, "retro camera rec", "REC"),
  tape: screen("Warning tape", "Two tapes with your word cross the picture", 0.8, "caution police", "BLUNDER"),
  wordwall: screen("Word wall", "Your word in rows, running against each other", 0.9, "kinetic typography", "CHECKMATE"),
  // ---- 3D models
  piece3d: m("models", "3D piece", "A golden piece turns in a ring of light", "king", "", 0.8, 0.3, 0.36, 1.1, "king queen rook bishop knight pawn spin gold"),
  piecedrop: m("models", "Piece drop", "A piece falls from the sky and lands with a bang", "queen", "", 0.8, 0.34, 0.38, 0.62, "impact land heavy slam"),
  kingfall: m("models", "King falls", "The king tips over and crashes down", "", "CHECKMATE", 1.2, 0.4, 0.38, 1.15, "mate resign lose topple"),
  clash: m("models", "Clash", "Two pieces charge and collide", "knight | queen", "", 1.6, 0.5, 0.36, 0.52, "duel versus fight hit"),
  trophy3d: m("models", "3D trophy", "A cup spins in and glints", "", "Winner", 0.8, 0.3, 0.36, 1.2, "cup win champion gold"),
  coin3d: m("models", "3D coin", "A coin flips and shows your words", "+8", "", 1, 0.22, 0.3, 1.25, "elo points reward flip"),
  carousel: m("models", "Piece carousel", "All six pieces circle in 3D", "", "", 2, 0.56, 0.36, 1, "orbit ring all pieces"),
  piecerain: m("models", "Piece rain", "3D pieces tumble down the whole picture", "", "", 0, 1, 0.5, 1.4, "falling chaos storm"),
  // ---- graphics over the picture
  lockon: m("graphics", "Target lock", "Brackets close in and lock on", "TARGET", "", 1, 0.2, 0.42, 0.8, "crosshair aim focus"),
  scribble: m("graphics", "Scribble circle", "A hand-drawn circle draws itself", "", "", 1.3, 0.2, 0.42, 0.9, "circle mark hand drawn"),
  pointer: m("graphics", "Bouncing arrow", "An arrow bounces under a label", "Look here", "", 1.6, 0.2, 0.3, 0.8, "arrow point hint"),
  hpbars: m("graphics", "Health bars", "Two fighters' bars, one drains to zero", "White | Black", "100 | 0", 6, 0.62, 0.16, 1.6, "fight game hp duel"),
  ko: m("graphics", "K.O.", "Two letters slam in like in a fighting game", "K.O.", "", 2.2, 0.5, 0.34, 0.5, "knockout fight game win"),
  levelup: m("graphics", "Level up", "A bar fills and the level jumps", "LEVEL UP", "12", 3.4, 0.46, 0.28, 1.3, "xp game progress"),
  achievement: m("graphics", "Achievement", "A banner slides in with a cup", "Achievement unlocked", "First brilliant move", 4.6, 0.52, 0.2, 0.9, "game unlock reward"),
  notify: m("graphics", "Notification", "A phone message drops in from the top", "Your opponent", "resigned after 9 moves", 4.2, 0.5, 0.16, 0.8, "message phone push"),
  odometer: m("graphics", "Rolling number", "Digits roll like a slot machine", "1847", "Rating", 2.6, 0.36, 0.26, 1.7, "slot counter elo"),
  gauge: m("graphics", "Gauge", "A needle swings up to the value", "92%", "Danger", 1.5, 0.3, 0.28, 1.2, "meter speed tacho"),
  clock: m("graphics", "Chess clock", "One side's time runs out", "0:05 | 1:24", "", 3.2, 0.44, 0.2, 0.6, "time trouble flag timer"),
  loading: m("graphics", "Calculating", "A bar loads, then the answer appears", "Calculating", "Mate in 3", 4.2, 0.46, 0.26, 0.8, "engine thinking progress"),
  stamp: m("graphics", "Rubber stamp", "A stamp slams down at an angle", "REFUTED", "", 3, 0.44, 0.34, 0.5, "approved rejected ink"),
  comic: m("graphics", "Comic burst", "A jagged burst with your word", "BOOM!", "", 1.4, 0.4, 0.32, 0.5, "pow bang cartoon"),
  floaty: m("graphics", "Floating score", "A number floats up and fades", "+9", "", 2, 0.2, 0.4, 0.5, "points material gain"),
  // ---- moving words
  slam: m("text", "Letter slam", "Each letter drops in with a hit", "Qxf7#", "", 3, 0.56, 0.3, 0.9, "kinetic move impact"),
  wavy: m("text", "Wave text", "The letters ride a wave", "Wait for it", "", 4.4, 0.56, 0.24, 0.8, "kinetic bounce"),
  text3d: m("text", "3D word", "A thick word turns into view", "BRILLIANT", "", 3.2, 0.6, 0.3, 0.9, "extrude depth kinetic"),
  echo: m("text", "Echo word", "Outlines ripple out behind the word", "CHECK", "", 3, 0.56, 0.3, 0.6, "outline kinetic trail"),
  split: m("text", "Split reveal", "A word splits open and shows the line behind", "THE TRAP", "Nxe5", 3.4, 0.56, 0.3, 1.1, "reveal open kinetic"),
  neon: m("text", "Neon sign", "A sign flickers on", "Game over", "", 3.4, 0.52, 0.3, 1.4, "glow light sign"),
  pov: m("text", "POV caption", "A white box like the apps' own text", "POV: you forgot about the bishop", "", 4.4, 0.48, 0.18, 0.8, "tiktok caption native"),
  // ---- whole-picture cards of the video templates (parts of the main text are separated by ";")
  storyhero: m("story", "Story: character", "A character card with a halo and two labels, the narration below", "pawn; The nicest piece on the board; Just wants to become a queen", "The pawn was the *nicest* piece on the board.", 0, 1, 0.5, 1.8, "explainer intro character"),
  storyroster: m("story", "Story: roster", "All six pieces, one gets picked", "Nobody picked him; queen; Queen - picked x1,000,000", "Everyone picked the *queen.*", 0, 1, 0.5, 1.8, "explainer grid choose"),
  storytitle: m("story", "Story: the turn", "A red title and the character turned evil", "pawn; Evil pawn; was born", "Evil pawn was *born.*", 0, 1, 0.5, 1.2, "explainer twist villain"),
  storyduel: m("story", "Story: duel question", "Two characters, VS, and a yes or no for the comments", "pawn | queen; Revenge?; YES | NO", "Comment *yes or no.*", 0, 1, 0.5, 1.8, "explainer versus comment bait"),
  giantworld: m("story", "Giant board world", "A dark world of giant pieces, numbers raining, a word arriving", "king; Nobody", "", 0, 1, 0.5, 1.6, "cinematic edit 3d world"),
  collage: m("story", "Paper collage", "Black-and-white scraps, the piece cut out and hung on strings", "king; Checkmate", "he pulls every string", 0, 1, 0.5, 1.2, "edit lyric cutout strings"),
  tint: m("story", "Colour wash", "The picture slowly changes colour", "", "", 0, 1, 0.5, 1, "rainbow meme funk"),
  // ---- animated intros over the whole picture ("piece; title" + the line under it); each has a board style in the same look
  introroyal: m("intros", "Intro: royal gold", "Light beams, gold dust, a golden piece rising, the title dropping in", "king; The Opera Game", "17 moves of pure genius", 0, 1, 0.5, 2, "intro opener start gold classic"),
  introneon: m("intros", "Intro: neon night", "A neon grid floor, a glowing piece, the title flickering on like a sign", "queen; Mate in 4", "Do not blink", 0, 1, 0.5, 2, "intro opener start synthwave"),
  introhaunt: m("intros", "Intro: haunted", "Fog under a red moon, eyes that open, lightning, a shivering title", "knight; The trap", "Nobody gets out", 0, 1, 0.5, 2, "intro opener start horror scary dark spooky"),
  introchalk: m("intros", "Intro: chalkboard", "A board sketched in chalk, the title written and underlined", "bishop; The Italian Game", "Three moves to learn first", 0, 1, 0.5, 2, "intro opener start lesson school"),
  // ---- 3D worlds with a moving camera and no board (motion/worldFx.ts; parts of the main text are separated by ";")
  graveyard: m("worlds", "Graveyard flight", "The camera flies low between graves to a ghost piece", "king; Here lies; your rating", "", 0, 1, 0.5, 1.9, "spooky halloween horror ghost camera"),
  haunted: m("worlds", "Haunted orbit", "The camera circles a dark king with red eyes, candles and ghost pawns", "king; He never resigned", "", 0, 1, 0.5, 1.6, "spooky halloween horror candles camera"),
  ghostrise: m("worlds", "Rise from the grave", "A ghost piece climbs out of its grave, the camera cranes up, bats scatter", "queen; She came back; for your king", "", 0, 1, 0.5, 1.9, "spooky halloween horror bats camera"),
  abyss: m("worlds", "Into the abyss", "A dive down a turning shaft after falling pieces, eyes at the bottom", "pawn; No way back", "", 0, 1, 0.5, 1.4, "spooky halloween horror fall tunnel camera"),
  xmastree: m("worlds", "Christmas tree orbit", "The camera spirals up a tree of lights with a golden king as its star", "Merry Checkmas; from EndGameKing", "", 0, 1, 0.5, 2.2, "christmas xmas winter snow santa camera"),
  xmassleigh: m("worlds", "Sleigh ride", "Three knights pull the king's sleigh across the moon", "Santa's gambit; Delivering checkmates all night", "", 0, 1, 0.5, 1.5, "christmas xmas winter snow santa reindeer"),
  xmasgift: m("worlds", "Gift reveal", "A present bursts open and a golden piece rises out of the light", "queen; Unwrap your best move; Free game review", "", 0, 1, 0.5, 2.2, "christmas xmas winter snow present"),
  kingsign: m("worlds", "EndGameKing sign", "The closing sign: a golden king, the name, a line and the address (mood: night or snow)", "EndGameKing; Find the blunders that haunt you; endgameking.com; night", "", 0, 1, 0.5, 2.4, "promo brand outro advert site"),
  followask: m("graphics", "Follow card", "A paper card with a request and two buttons that both mean yes", "Follow EndGameKing", "Accept | YES", 1.5, 0.36, 0.4, 1, "follow outro meme"),
} as const satisfies Record<string, MotionMeta>;

export type MotionStyle = keyof typeof MOTION;
export const MOTION_STYLES = Object.keys(MOTION) as MotionStyle[];
export const isMotion = (style: string | undefined): style is MotionStyle => !!style && Object.prototype.hasOwnProperty.call(MOTION, style);
/** Covers the whole picture (no box to keep inside the safe area). */
export const isScreenMotion = (style: string | undefined): boolean => isMotion(style) && MOTION[style].aspect === 0;
