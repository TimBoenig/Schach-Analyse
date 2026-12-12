// The editor's gallery of ready-made pieces: whole scenes (hooks, board moments, short sequences), statistic cards, text layers,
// animated graphics, calls to action, effects, transitions and outros, each inserted with one click at the playhead. The catalog is
// data: every entry says what it adds and builds it fresh on each use (new ids), so the same preset can go in many times.
//   - "scenes"     go in at the scene boundary nearest the playhead (the video before and after stays as it was),
//   - "layer"      is a text or graphic layer on the scene under the playhead, coming in at the playhead's second,
//   - "call"       is an engagement call (like, comment, follow ...) at the playhead's second of the video,
//   - "look"       changes the scene under the playhead (an effect, a stamp, a transition into it),
//   - "outro"      replaces the closing clip at the end of the video (endClip.ts), wherever the playhead is,
//   - "style"      changes the board look of the whole video (the boards that match the intros).
// Video texts are English (Tim's default language for videos) and never carry emojis. The editor UI is English only, so the names
// here are plain English. Pure: tested headless; the thumbnails are painted by thumbs.ts from `previewOf`.
import { BRAND, BRAND_DOMAIN } from "../../../brand";
import { t } from "../../../i18n";
import { END_CLIP_IDS, END_CLIP_LABEL, endClipScenes, withEndClip, type EndClipId } from "../endClip";
import { newEngage } from "../engage";
import { cardSeconds } from "../offboard";
import { newTextOverlay } from "../overlays";
import { FORMAT_SIZE, scene, START_FEN, styleFromTheme, type EngageKind, type Effect, type Scene, type StudioProject, type StudioStyle, type TextStyle, type Transition } from "../model";
import type { WipeKind } from "../fx/clipTransitions";
import { MOTION, MOTION_STYLES, type MotionMeta } from "../motion/ids";
import { FULL_VIDEOS } from "./fullVideos";

/** Drag type of a gallery card: the preset id (dropped on the timeline at a second, or on the preview at the playhead). */
export const PRESET_DRAG_TYPE = "application/x-endgameking-preset";

export type GalleryGroup = "templates" | "intros" | "hooks" | "moments" | "sequences" | "cards" | "text" | "graphics" | "screen" | "models" | "story" | "worlds" | "combos" | "calls" | "effects" | "transitions" | "outros";

export const GALLERY_GROUPS: { id: GalleryGroup; label: () => string; hint: () => string }[] = [
  { id: "templates", label: () => t("Videovorlagen"), hint: () => t("Halbfertige Videos in Formaten, die gut laufen: einfügen, Wörter, Figuren und Züge ändern, exportieren, wiederholen") },
  { id: "intros", label: () => t("Intros"), hint: () => t("Animierte Intros für den Anfang und das Brett im selben Stil: erst das Intro einfügen, dann das passende Brett wählen") },
  { id: "hooks", label: () => t("Hooks"), hint: () => t("Startszenen, die Leute halten: Titel, Frage, Umfrage, Duell") },
  { id: "moments", label: () => t("Brettmomente"), hint: () => t("Eine Szene mit einer berühmten Stellung, dem Zug, seinem Abzeichen und Pfeilen") },
  { id: "sequences", label: () => t("Abfolgen"), hint: () => t("Mehrere fertig geschnittene Szenen hintereinander: eine ganze Falle oder ein Rätsel mit Lösung") },
  { id: "cards", label: () => t("Statistikkarten"), hint: () => t("Animierte Zahlen, Balken, Tabellen, Chats und Listen ohne Brett") },
  { id: "text", label: () => t("Text"), hint: () => t("Bauchbinden, Titel, Notizen und Beschriftungen über dem Bild") },
  { id: "graphics", label: () => t("Grafiken"), hint: () => t("Animierte Ringe, Balken, Bewertungen, Haken und Stempel über dem Bild") },
  { id: "screen", label: () => t("Bild-Effekte"), hint: () => t("Animationen über das ganze Bild der Szene am Abspielkopf: Treffer, Feuer, Regen, Filmlooks") },
  { id: "models", label: () => t("3D"), hint: () => t("Echte 3D-Modelle über dem Bild: Figuren, die sich drehen, fallen, zusammenstoßen und umkippen") },
  { id: "story", label: () => t("Story-Karten"), hint: () => t("Vollbild-Karten, aus denen die Vorlagen gebaut sind: Figur, Aufstellung, Wende, Duell, Riesenwelt, Collage") },
  { id: "worlds", label: () => t("3D-Welten"), hint: () => t("Vollbild-Animationen ohne Brett mit Kamerafahrt: Friedhof, Geisterkönig, Abgrund, Weihnachtsbaum, Schlitten, Geschenk und das EndGameKing-Schild") },
  { id: "combos", label: () => t("Kombis"), hint: () => t("Mehrere Effekte gleichzeitig auf der Szene am Abspielkopf, aufeinander abgestimmt") },
  { id: "calls", label: () => t("Aufrufe"), hint: () => t("Like-, Kommentar-, Speichern- und Folgen-Momente am Abspielkopf") },
  { id: "effects", label: () => t("Effekte"), hint: () => t("Wirkt auf die Szene am Abspielkopf") },
  { id: "transitions", label: () => t("Übergänge"), hint: () => t("Wie die Szene am Abspielkopf hereinkommt") },
  { id: "outros", label: () => t("Outros"), hint: () => t("Schlussclip am Ende des Videos, ein früherer wird ersetzt") },
];

interface Base {
  id: string;
  group: GalleryGroup;
  name: string;
  /** One line under the name. */
  desc: string;
  /** Extra words the search finds it by. */
  tags?: string;
}
export interface ScenesPreset extends Base {
  kind: "scenes";
  make: () => Scene[];
  /** The scene the thumbnail shows (default the first). */
  key?: number;
  /** Layers that come with the scenes: [index of the scene, style, text, second line]. */
  layers?: [number, TextStyle, string, string][];
  /** A whole video in one look: the board style it sets for the video when it goes in. */
  style?: (s: StudioStyle) => StudioStyle;
  /** How many scenes at the end advertise EndGameKing (left out when the gallery's advert switch is off). */
  promo?: number;
}
export interface LayerPreset extends Base {
  kind: "layer";
  style: TextStyle;
  text: string;
  sub: string;
  /** Second of the layer's animation the thumbnail shows (default late in the scene). */
  peak?: number;
}
export interface CallPreset extends Base {
  kind: "call";
  call: EngageKind;
  text?: string;
  options?: string[];
}
export interface LookPreset extends Base {
  kind: "look";
  patch: (s: Scene) => Partial<Scene>;
  /** A transition: the thumbnail shows the seam into a scene, not the scene's impact. */
  seam?: boolean;
}
export interface OutroPreset extends Base {
  kind: "outro";
  outro: EndClipId;
}
export interface StylePreset extends Base {
  kind: "style";
  style: (s: StudioStyle) => StudioStyle;
}
export type Preset = ScenesPreset | LayerPreset | CallPreset | LookPreset | OutroPreset | StylePreset;

// ---------------------------------------------------------------- building blocks

const BACK_RANK = "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1";
const SCHOLAR = "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4";
const FORK = "r3k2r/ppp2ppp/8/3N4/8/8/PPP2PPP/R3K2R w KQkq - 0 1";
const SMOTHERED = "6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1";
const FOOL = "rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2";
const GREEK = "rnbq1rk1/pppn1ppp/4p3/3pP3/1b1P4/2NB1N2/PPP2PPP/R1BQK2R w KQ - 2 7";
const FREE_QUEEN = "rnb1kbnr/pppp1ppp/8/4p1q1/4P3/3P4/PPP2PPP/RNBQKBNR w KQkq - 1 3";
const PROMOTE = "8/P7/8/8/8/8/k7/4K3 w - - 0 1";
const PIN = "rn1qkbnr/ppp2ppp/3p4/4p3/2B1P1b1/5N2/PPPP1PPP/RNBQK2R w KQkq - 2 4";
const SKEWER = "8/8/2k5/8/8/8/1q6/4K2B w - - 0 1";

/** A board scene that holds its result a moment (squeeze lets a short length speed the moves up instead of cutting them). */
const board = (over: Partial<Scene>): Scene => scene({ duration: 3, squeeze: true, mood: "wow", camera: "white", ...over });

/** A card scene long enough to show all it has. */
const card = (kind: Scene["card"], over: Partial<Scene>): Scene => {
  const need = cardSeconds(kind, over.options ?? [], over.title ?? "");
  return scene({ card: kind, duration: Math.round(Math.max(2.4, Math.min(4.5, need + 0.6)) * 10) / 10, mood: "wow", camera: "corner", ...over });
};

const scenes = (id: string, group: GalleryGroup, name: string, desc: string, make: () => Scene[], extra: Partial<ScenesPreset> = {}): ScenesPreset => ({ id, group, name, desc, kind: "scenes", make, ...extra });
const layer = (style: TextStyle, group: "text" | "graphics", name: string, desc: string, text: string, sub = "", tags = ""): LayerPreset => ({ id: `layer_${style}`, group, kind: "layer", style, name, desc, text, sub, tags });
const call = (kind: EngageKind, name: string, desc: string, extra: Partial<CallPreset> = {}): CallPreset => ({ id: `call_${kind}`, group: "calls", kind: "call", call: kind, name, desc, ...extra });
const effect = (fx: Effect, name: string, desc: string, more: Partial<Scene> = {}, tags = ""): LookPreset => ({
  id: `fx_${fx}`,
  group: "effects",
  kind: "look",
  name,
  desc,
  tags,
  patch: (s) => ({ effects: s.effects.includes(fx) ? s.effects : [...s.effects, fx], ...more }),
});
const seam = (tr: Transition, name: string, desc: string, wipe?: WipeKind): LookPreset => ({
  id: wipe ? `tr_wipe_${wipe}` : `tr_${tr}`,
  group: "transitions",
  kind: "look",
  seam: true,
  name,
  desc,
  tags: "transition seam",
  patch: () => (wipe ? { transition: tr, transitionWipe: wipe } : { transition: tr }),
});

// ---------------------------------------------------------------- the catalog

const HOOKS: Preset[] = [
  scenes("hook_title", "hooks", "Title card", "Big title with a line under it", () => [scene({ card: "intro", title: "The trap *everyone* falls for", text: "Watch until the end", duration: 2.6, camera: "corner", orbit: 4 })], { tags: "intro start" }),
  scenes("hook_question", "hooks", "Question with countdown", "Asks the viewer, a 3 second countdown", () => [board({ card: "question", fen: BACK_RANK, title: "White to move", text: "Find the mate in one", countdown: 3, duration: 3.6, squeeze: false, mood: "think" })], { tags: "puzzle quiz" }),
  scenes("hook_poll", "hooks", "Poll A or B", "Two answers as arrows on the board", () => [board({ card: "poll", fen: SCHOLAR, title: "Which move wins?", options: ["A) Qxf7#", "B) Bxf7+"], countdown: 3, duration: 4, squeeze: false, mood: "think" })], { tags: "quiz vote" }),
  scenes("hook_versus", "hooks", "Duel card", "Two sides, a VS slammed between them", () => [scene({ card: "versus", title: "Knight vs Queen", text: "Who wins?", label: "DUEL", duration: 2 })], { tags: "versus vs" }),
  scenes("hook_strike", "hooks", "Crossed out claim", "A belief struck through, the truth under it", () => [card("strike", { title: "Castle as late as you can", text: "Castle *early*.", mood: "sad" })], { tags: "myth wrong" }),
  scenes("hook_search", "hooks", "Search bar", "A search that types itself", () => [card("search", { title: "how to stop blundering", options: ["why do I lose at chess", "free game analysis"], text: "Here is how", mood: "think" })], { tags: "google type" }),
];

const MOMENTS: Preset[] = [
  scenes("m_fork", "moments", "Knight fork", "Nxc7+ hits king and rook", () => [board({ fen: FORK, moves: "1. Nxc7+", title: "The fork", badge: "brilliant", effects: ["spotlight"], arrows: [{ from: "c7", to: "e8", tone: "bad" }, { from: "c7", to: "a8", tone: "bad" }] })], { tags: "tactic double attack" }),
  scenes("m_backrank", "moments", "Back rank mate", "Rd8#, the king boxed in by its pawns", () => [board({ fen: BACK_RANK, moves: "1. Rd8#", title: "Back rank mate", badge: "great", effects: ["mate"], arrows: [{ from: "d1", to: "d8", tone: "good" }] })], { tags: "checkmate" }),
  scenes("m_smothered", "moments", "Smothered mate", "Nf7#, the king has no square", () => [board({ fen: SMOTHERED, moves: "1. Nf7#", title: "Smothered mate", badge: "brilliant", effects: ["mate"], arrows: [{ from: "g5", to: "f7", tone: "good" }], marks: [{ square: "h8", tone: "bad" }] })], { tags: "checkmate knight" }),
  scenes("m_scholar", "moments", "Scholar's mate", "Qxf7# on move four", () => [board({ fen: SCHOLAR, moves: "4. Qxf7#", title: "Mate in four moves", badge: "best", effects: ["mate"], arrows: [{ from: "c4", to: "f7", tone: "idea" }], marks: [{ square: "f7", tone: "bad" }] })], { tags: "checkmate beginner trap" }),
  scenes("m_fool", "moments", "Fool's mate", "Qh4#, the game is over in two moves", () => [board({ fen: FOOL, moves: "2... Qh4#", title: "Two moves, game over", badge: "brilliant", effects: ["mate"], arrows: [{ from: "d8", to: "h4", tone: "good" }] })], { tags: "checkmate fastest" }),
  scenes("m_greek", "moments", "Greek gift", "Bxh7+ tears the king open", () => [board({ fen: GREEK, moves: "7. Bxh7+ Kxh7", title: "The Greek gift", badge: "brilliant", effects: ["hitstop", "flare"], arrows: [{ from: "f3", to: "g5", tone: "idea" }] })], { tags: "sacrifice attack bishop" }),
  scenes("m_freequeen", "moments", "Free queen", "Bxg5 takes the queen left hanging", () => [board({ fen: FREE_QUEEN, moves: "3. Bxg5", title: "A free queen", badge: "best", effects: ["glitch"], marks: [{ square: "g5", tone: "bad" }] })], { tags: "blunder hanging" }),
  scenes("m_pin", "moments", "Pin", "The knight cannot move without losing the queen", () => [board({ fen: PIN, moves: "4. h3", title: "Pinned", badge: "good", arrows: [{ from: "g4", to: "d1", tone: "bad" }], marks: [{ square: "f3", tone: "idea" }] })], { tags: "tactic" }),
  scenes("m_skewer", "moments", "Skewer", "Check first, the queen behind falls", () => [board({ fen: SKEWER, moves: "1. Be4+", title: "The skewer", badge: "great", arrows: [{ from: "e4", to: "c6", tone: "good" }, { from: "c6", to: "b2", tone: "bad" }] })], { tags: "tactic x-ray" }),
  scenes("m_promote", "moments", "Promotion", "The pawn becomes a queen", () => [board({ fen: PROMOTE, moves: "1. a8=Q", title: "A new queen", badge: "best", effects: ["flare"], marks: [{ square: "a8", tone: "good" }] })], { tags: "pawn endgame" }),
  scenes("m_italian", "moments", "Italian opening", "1. e4 e5 2. Nf3 Nc6 3. Bc4", () => [board({ fen: START_FEN, moves: "1. e4 e5 2. Nf3 Nc6 3. Bc4", title: "The Italian", badge: "book", duration: 4, arrows: [{ from: "c4", to: "f7", tone: "idea" }] })], { tags: "opening book" }),
  scenes("m_blunder", "moments", "Blunder", "The losing move with a glitch and stamp", () => [board({ fen: SCHOLAR, moves: "4. Qxf7#", title: "One move, game over", badge: "blunder", stamp: "BLUNDER", effects: ["hitstop", "glitch"], marks: [{ square: "f7", tone: "bad" }] })], { tags: "mistake" }),
];

const SEQUENCES: Preset[] = [
  scenes(
    "seq_legal",
    "sequences",
    "Legal's trap",
    "Six cuts: the bait, the queen grab, the mate",
    () => [
      scene({ card: "versus", title: "Knight vs Queen", text: "Who wins?", label: "DUEL", duration: 2 }),
      board({ fen: START_FEN, moves: "1. e4 e5 2. Nf3 d6 3. Bc4 Bg4 4. Nc3 g6", title: "Looks normal", duration: 2.4 }),
      board({ moves: "5. Nxe5", badge: "great", effects: ["flare"], duration: 2 }),
      board({ moves: "5... Bxd1", badge: "blunder", stamp: "??", effects: ["hitstop", "invert"], duration: 2 }),
      board({ moves: "6. Bxf7+ Ke7", effects: ["shake"], power: { shake: 0.4 }, duration: 2.2 }),
      board({ moves: "7. Nd5#", stamp: "#", effects: ["mate", "hitstop"], duration: 3 }),
    ],
    { key: 5, tags: "trap opening mate" },
  ),
  scenes(
    "seq_puzzle",
    "sequences",
    "Puzzle and answer",
    "The question with countdown, then the solution",
    () => [
      board({ card: "question", fen: BACK_RANK, title: "White to move", text: "Mate in one", countdown: 3, duration: 3.6, squeeze: false, mood: "think" }),
      board({ fen: BACK_RANK, moves: "1. Rd8#", title: "Rd8 is mate", badge: "brilliant", effects: ["mate"], arrows: [{ from: "d1", to: "d8", tone: "good" }] }),
    ],
    { key: 1, tags: "quiz reveal" },
  ),
  scenes(
    "seq_scholar",
    "sequences",
    "Scholar's mate in three cuts",
    "The queen comes out, the bishop aims, mate",
    () => [
      board({ fen: START_FEN, moves: "1. e4 e5 2. Qh5 Nc6", title: "The queen comes out early", duration: 2.4 }),
      board({ moves: "3. Bc4 Nf6", title: "Both aim at f7", arrows: [{ from: "c4", to: "f7", tone: "idea" }, { from: "h5", to: "f7", tone: "idea" }], duration: 2.4 }),
      board({ moves: "4. Qxf7#", badge: "best", stamp: "#", effects: ["mate", "hitstop"], duration: 3 }),
    ],
    { key: 2, tags: "beginner trap" },
  ),
  scenes(
    "seq_myth",
    "sequences",
    "Myth, then the truth",
    "A crossed out claim and the move that proves it",
    () => [card("strike", { title: "Never move your king", text: "Sometimes the king *must* walk.", mood: "sad" }), board({ fen: PROMOTE, moves: "1. a8=Q", title: "Push the pawn", badge: "best", marks: [{ square: "a8", tone: "good" }] })],
    { key: 0, tags: "hook" },
  ),
];

const CARDS: Preset[] = [
  scenes("card_ring", "cards", "Accuracy ring", "A ring fills up to the number", () => [card("ring", { title: "Your *accuracy*", label: "74%", text: "Every game, move by move.", options: ["+6 this month"] })], { tags: "percent stat" }),
  scenes("card_bars", "cards", "Bar chart", "Three bars grow one after another", () => [card("bars", { title: "Your most common *mistakes*", options: ["!Missed forks | 38%", "Hanging pieces | 27%", "Castling late | 19%"], mood: "think" })], { tags: "chart stat" }),
  scenes("card_table", "cards", "League table", "A ranking, you climb into place", () => [card("table", { title: "Where do you stand?", options: ["Alex | 1640", "Sam | 1585", "> You | 1510", "Kim | 1475"] })], { tags: "ranking leaderboard" }),
  scenes("card_stat", "cards", "Big number", "One figure, a line under it", () => [card("stat", { title: "*0 EUR*", text: "Every game, every move, no limit.", label: "Analysis" })], { tags: "number" }),
  scenes("card_graph", "cards", "Eval graph", "The evaluation curve drops at the blunder", () => [card("graph", { title: "Where does your game tip over?", label: "The blunder", mood: "sad" })], { tags: "curve chart" }),
  scenes("card_chat", "cards", "Coach chat", "A question and the coach's answer", () => [card("chat", { title: "Lucena", options: ["> Why do I lose?", "You miss forks. I will show you where."], mood: "think" })], { tags: "message conversation" }),
  scenes("card_list", "cards", "Checklist", "Three points ticked one by one", () => [card("list", { title: "In three steps", options: ["Enter your name", "Analyse your games", "Train your mistakes"] })], { tags: "steps" }),
  scenes("card_split", "cards", "Before and after", "Two columns side by side", () => [card("split", { title: "Guess or know", label: "Guess|Know", options: ["Gut feeling | Numbers", "One game | All games"], mood: "think" })], { tags: "compare" }),
  scenes("card_ticker", "cards", "Word ticker", "Words slam in one after another", () => [card("ticker", { title: "", options: ["Free", "No limit", "In the browser"], effects: ["flash"] })], { tags: "keywords" }),
  scenes("card_pitch", "cards", "Search with statistic", "The address types itself, a panel builds under it", () => [scene({ card: "pitch", title: BRAND_DOMAIN, label: "bars", options: ["!Missed forks | 38%", "Hanging pieces | 27%", "Castling late | 19%"], text: "Try it free", duration: 3.6, mood: "wow", camera: "corner" })], { tags: "site promo" }),
];

const TEXT: Preset[] = [
  layer("lower", "text", "Lower third", "Name bar with an accent edge", "Magnus Carlsen", "World Champion", "name"),
  layer("slab", "text", "Name slab", "Solid name plate", "Your name", "Chess coach", "name"),
  layer("title", "text", "Title", "Big title over the picture", "The Opera Game", "", "heading"),
  layer("headline", "text", "Headline banner", "A banner low in the picture", "The trap everyone falls for", "New", "heading"),
  layer("note", "text", "Note", "A paper note", "Develop first, then attack.", "", "tip remember"),
  layer("quote", "text", "Quote", "A quote with its source", "Tactics flow from a superior position.", "Bobby Fischer", "citation"),
  layer("tag", "text", "Label", "A small tag", "Important", "", "chip"),
  layer("comment", "text", "Comment bubble", "A viewer's comment", "How do I play against this opening?", "@viewer", "reply"),
  layer("typed", "text", "Typed line", "Text that types itself", "What does Black play?", "", "typewriter"),
  layer("marker", "text", "Highlighter", "A marker stroke behind the words", "This is the trick", "", "highlight"),
  layer("ticker", "text", "News ticker", "Words running along the bottom", "Free  No signup  In the browser", "", "scroll"),
  layer("logo", "text", "Logo", "The site's logo and address", "", "", "brand watermark"),
  layer("follow", "text", "Follow banner", "Brand and a reason to follow", "EndGameKing", "A trap every day", "subscribe"),
];

const GRAPHICS: Preset[] = [
  layer("ring", "graphics", "Percent ring", "A ring fills to the number", "74%", "Accuracy", "stat"),
  layer("bars", "graphics", "Bars", "Bars grow to their share", "Mistakes | 42%; Time trouble | 31%; Opening | 12%", "", "chart"),
  layer("versus", "graphics", "Versus bar", "Two names and ratings", "You | Opponent", "1520 | 1480", "duel"),
  layer("eval", "graphics", "Eval bar", "Who stands better", "+2.4", "White is better", "evaluation"),
  layer("rating", "graphics", "Rating", "Rating with its change", "1530", "+42", "elo"),
  layer("counter", "graphics", "Counter", "A number counts up", "+350 Elo", "in 30 days", "count"),
  layer("streak", "graphics", "Streak", "Wins in a row", "3/5", "wins in a row", "series"),
  layer("check", "graphics", "Best move check", "A tick with the move", "Best move", "Qxf7#", "tick correct"),
  layer("alert", "graphics", "Alert", "A warning with the reason", "Blunder", "The queen is undefended", "warning mistake"),
  layer("countdown", "graphics", "Countdown", "3, 2, 1", "3", "Go", "timer"),
  layer("badge", "graphics", "Badge", "A round award", "Top 1%", "Accuracy", "award"),
  layer("burst", "graphics", "Impact word", "One word hits the screen", "Checkmate!", "", "stamp boom"),
  layer("glitch", "graphics", "Glitch word", "A word that tears in RGB", "That was a mistake", "", "error"),
  layer("engage", "graphics", "Engage banner", "Asks for a double tap", "Double-tap if this helped", "Comment your line, save it for later", "like"),
];

/** One gallery card per motion layer (motion/ids.ts), plus `more`: the same animation with other words. */
const motion = (group: MotionMeta["group"]): Preset[] => MOTION_STYLES.filter((st) => MOTION[st].group === group).map((st) => ({ id: `layer_${st}`, group, kind: "layer" as const, style: st, name: MOTION[st].name, desc: MOTION[st].desc, text: MOTION[st].text, sub: MOTION[st].sub, tags: MOTION[st].tags, peak: MOTION[st].peak }));
const more = (style: TextStyle, n: number, name: string, text: string, sub = "", tags = ""): LayerPreset => {
  const base = PRE_MOTION.find((p) => p.kind === "layer" && p.style === style) as LayerPreset;
  return { ...base, id: `layer_${style}_${n}`, name, text, sub, tags: `${base.tags ?? ""} ${tags}` };
};
const PRE_MOTION: Preset[] = [...TEXT, ...GRAPHICS, ...motion("text"), ...motion("graphics"), ...motion("screen"), ...motion("models"), ...motion("story"), ...motion("worlds")];
const VARIANTS: Preset[] = [
  more("piece3d", 2, "3D queen", "queen", "", "dame"),
  more("piece3d", 3, "3D knight", "knight", "", "horse"),
  more("piece3d", 4, "3D rook", "rook"),
  more("piece3d", 5, "3D bishop", "bishop"),
  more("piece3d", 6, "3D pawn", "pawn", "Just a pawn"),
  more("piecedrop", 2, "King drop", "king"),
  more("piecedrop", 3, "Knight drop", "knight", "", "horse"),
  more("piecedrop", 4, "Rook drop", "rook"),
  more("clash", 2, "Clash: queens", "queen | queen", "", "trade"),
  more("clash", 3, "Clash: pawn vs king", "pawn | king", "", "underdog"),
  more("clash", 4, "Clash: rook vs bishop", "rook | bishop"),
  more("kingfall", 2, "King falls: resigns", "", "RESIGNS"),
  more("coin3d", 2, "Coin: Elo", "ELO", "", "rating"),
  more("stamp", 2, "Stamp: BLUNDER", "BLUNDER", "", "mistake"),
  more("stamp", 3, "Stamp: BRILLIANT", "BRILLIANT"),
  more("stamp", 4, "Stamp: TRAP", "TRAP"),
  more("comic", 2, "Comic: MATE!", "MATE!"),
  more("comic", 3, "Comic: OUCH!", "OUCH!", "", "blunder"),
  more("ko", 2, "Fight: MATE", "MATE"),
  more("slam", 2, "Slam: brilliant", "Bxh7+!!"),
  more("slam", 3, "Slam: WAIT", "WAIT..."),
  more("echo", 2, "Echo: BLUNDER", "BLUNDER"),
  more("text3d", 2, "3D word: CHECKMATE", "CHECKMATE"),
  more("neon", 2, "Neon: Mate in 2", "Mate in 2"),
  more("wavy", 2, "Wave: wait", "Watch this", "", "hook"),
  more("pov", 2, "Caption: nobody", "Nobody: ... Me at 600 Elo:", "", "meme"),
  more("pov", 3, "Caption: day counter", "Day 14 of playing one trap until it works", "", "series"),
  more("split", 2, "Split: the answer", "THE ANSWER", "Qh5#"),
  more("floaty", 2, "Score: lost queen", "-9", "", "blunder loss"),
  more("floaty", 3, "Score: Elo gain", "+8 Elo"),
  more("gauge", 2, "Gauge: accuracy", "97%", "Accuracy"),
  more("gauge", 3, "Gauge: panic", "100%", "Panic", "tilt"),
  more("clock", 2, "Clock: flagging", "0:02 | 0:01", "", "bullet"),
  more("hpbars", 2, "Health bars: comeback", "You | Opponent", "8 | 0", "win"),
  more("notify", 2, "Notification: rating", "New rating", "1503 (+12)"),
  more("notify", 3, "Notification: challenge", "Rematch?", "Your opponent wants a rematch"),
  more("achievement", 2, "Achievement: streak", "Achievement unlocked", "10 wins in a row"),
  more("loading", 2, "Calculating: best move", "Engine thinking", "Qxf7#"),
  more("odometer", 2, "Rolling number: views", "250000", "Views"),
  more("lockon", 2, "Target lock: weakness", "WEAK SQUARE"),
  more("pointer", 2, "Arrow: free piece", "Free piece"),
  more("tape", 2, "Tape: TRAP", "TRAP"),
  more("tape", 3, "Tape: DO NOT TAKE", "DO NOT TAKE", "", "poisoned"),
  more("wordwall", 2, "Word wall: BLUNDER", "BLUNDER"),
  more("wordwall", 3, "Word wall: SACRIFICE", "SACRIFICE"),
  more("elorain", 2, "Rain: minus", "-8", "", "lose"),
  more("burst", 2, "Impact: Brilliant!", "Brilliant!"),
  more("burst", 3, "Impact: Trapped", "Trapped."),
  more("alert", 2, "Alert: trap", "Trap", "Do not take the pawn"),
  more("countdown", 2, "Countdown: 5", "5", "Find the move"),
  more("typed", 2, "Typed: can you see it?", "Can you see the winning move?"),
  more("badge", 2, "Badge: brilliant", "!!", "Brilliant"),
];

/** Scene effects that belong together, at strengths that read as one hit. */
const combo = (id: string, name: string, desc: string, fx: Effect[], more: Partial<Scene> = {}, tags = ""): LookPreset => ({
  id: `combo_${id}`,
  group: "combos",
  kind: "look",
  name,
  desc,
  tags: `combo ${tags}`,
  patch: (s) => ({ effects: [...new Set([...s.effects, ...fx])], ...more, power: { ...s.power, ...(more.power ?? {}) } }),
});
const COMBOS: Preset[] = [
  combo("knockout", "Knockout", "Freeze, shake, flash and a # stamp", ["hitstop", "shake", "flash"], { stamp: "#", power: { shake: 0.8 } }, "mate hit"),
  combo("blunder", "Blunder alarm", "Invert, glitch and a BLUNDER stamp with the badge", ["invert", "glitch", "hitstop"], { stamp: "BLUNDER", badge: "blunder" }, "mistake"),
  combo("brilliant", "Brilliant reveal", "Riser, slow motion, flare and the brilliant badge", ["riser", "slowmo", "flare"], { badge: "brilliant", stamp: "!!" }, "sacrifice"),
  combo("sniper", "Sniper", "Spotlight, laser beam and a punch zoom", ["spotlight", "beam", "zoom"], {}, "long move bishop"),
  combo("earthquake", "Earthquake", "A long hard shake with a tilted picture", ["shake", "dutch", "punch"], { power: { shake: 1 } }, "impact heavy"),
  combo("tension", "Tension", "Riser, threat pulse and slow motion before the move", ["riser", "threat", "slowmo"], {}, "build up suspense"),
  combo("whiplash", "Whiplash", "Whip, punch and flash for a fast capture", ["whip", "punch", "flash"], { power: { shake: 0.4 } }, "capture fast"),
  combo("victory", "Victory", "Mate hit, confetti and flare", ["mate", "confetti", "flare"], { stamp: "#" }, "win celebrate"),
  combo("drama", "Close-up drama", "Portrait cutaway, slow motion and spotlight", ["portrait", "slowmo", "spotlight"], {}, "cinematic"),
  combo("glitchout", "System error", "Glitch, invert and a whip out", ["glitch", "invert", "whip"], { stamp: "??" }, "error mistake"),
];

// ---- video templates: half-finished videos. A step is a board scene or a whole-picture card ([style, parts, narration, seconds]).
type Step = Scene | [TextStyle, string, string, number];
/** Builds a template from its steps; `extra` layers go on top of a step's scene ([step, style, text, second line]). */
function template(id: string, name: string, desc: string, steps: () => Step[], key: number, tags: string, extra: [number, TextStyle, string, string][] = [], promo = 0, style?: ScenesPreset["style"]): ScenesPreset {
  const cards = steps().flatMap((st, i): [number, TextStyle, string, string][] => (Array.isArray(st) ? [[i, st[0], st[1], st[2]]] : []));
  return {
    id: `tpl_${id}`,
    group: "templates",
    kind: "scenes",
    name,
    desc,
    key,
    tags: `template ${tags}`,
    // A card covers its scene, so the scene under it is a quiet one that only gives the card its time.
    make: () => steps().map((st) => (Array.isArray(st) ? scene({ duration: st[3], camera: "white" }) : st)),
    layers: [...cards, ...extra],
    ...(promo ? { promo } : {}),
    ...(style ? { style } : {}),
  };
}
/** The closing scene that advertises the site: the EndGameKing sign, dressed for a dark night or for Christmas. */
const sign = (line: string, mood: "night" | "snow"): Step => ["kingsign", `${BRAND}; ${line}; ${BRAND_DOMAIN}; ${mood}`, "", 2.8];
// ---- intros and the boards in their look. The board styles keep the video's own settings (captions, text size) and swap colours, view and surroundings.
const BOARD_LOOKS = {
  royal: (s: StudioStyle) => styleFromTheme("walnuss", { ...s, view: "3d", environment: "podium", titleFont: "serif", reflection: true }),
  neon: (s: StudioStyle) => styleFromTheme("neon", { ...s, view: "3d", environment: "neon", titleFont: "sans", reflection: true }),
  haunt: (s: StudioStyle) => styleFromTheme("mono", { ...s, view: "reel", reelLook: "aura", environment: "void", titleFont: "serif", coords: false }),
  chalk: (s: StudioStyle) => styleFromTheme("marmor", { ...s, view: "2d", titleFont: "serif", coords: true }),
};
const boardLook = (id: keyof typeof BOARD_LOOKS, name: string, desc: string): StylePreset => ({ id: `board_${id}`, group: "intros", kind: "style", name, desc, tags: "board style look theme", style: BOARD_LOOKS[id] });
const BOARDS: Preset[] = [
  boardLook("royal", "Board: royal gold", "Walnut board on a stage, as in the royal intro"),
  boardLook("neon", "Board: neon night", "Chrome pieces in the neon arena, as in the neon intro"),
  boardLook("haunt", "Board: haunted", "Black board in fog and embers, as in the haunted intro"),
  boardLook("chalk", "Board: chalkboard", "Flat board like in a book, as in the chalkboard intro"),
];

const ENGLUND_DAY = "Day 3 of playing only the Englund Gambit until I reach 1500";
const TEMPLATES: Preset[] = [
  template(
    "spooky_graveyard",
    "Spooky: graveyard of blunders",
    "5 scenes, about 13 s: a flight over the graveyard, the blunder, a ghost rising, the mate, the EndGameKing sign",
    () => [
      ["graveyard", "king; Here lies; your rating", "", 2.6],
      board({ fen: FREE_QUEEN, moves: "3. Bxg5", badge: "blunder", effects: ["glitch", "hitstop"], marks: [{ square: "g5", tone: "bad" }], duration: 2.4 }),
      ["ghostrise", "queen; She came back; for your king", "", 2.6],
      board({ fen: SCHOLAR, moves: "4. Qxf7#", stamp: "#", effects: ["mate", "hitstop"], duration: 2.6 }),
      sign("Find the blunders that haunt you", "night"),
    ],
    0,
    "spooky halloween horror ghost 3d camera",
    [],
    1,
  ),
  template(
    "spooky_king",
    "Spooky: the haunted king",
    "5 scenes, about 13 s: an orbit round the dark king, a dive into the abyss, the back-rank mate, the EndGameKing sign",
    () => [
      ["haunted", "king; He never resigned", "", 2.6],
      ["abyss", "rook; No way back", "", 2.2],
      board({ fen: BACK_RANK, moves: "1. Rd8#", stamp: "#", effects: ["mate", "hitstop"], arrows: [{ from: "d1", to: "d8", tone: "bad" }], duration: 2.6 }),
      ["haunted", "king; Checkmate", "", 2.2],
      sign("Your games hide worse", "night"),
    ],
    0,
    "spooky halloween horror king 3d camera",
    [],
    1,
  ),
  template(
    "spooky_world",
    "Spooky: no board at all",
    "5 scenes, about 13 s: graveyard, ghost, abyss and the dark king, pure 3D without a board, then the EndGameKing sign",
    () => [
      ["graveyard", "pawn; Every blunder; ends up here", "", 2.6],
      ["ghostrise", "pawn; But some; come back", "", 2.6],
      ["abyss", "queen; Deeper", "", 2.2],
      ["haunted", "king; He is waiting", "", 2.6],
      sign("Dare to see your blunders", "night"),
    ],
    3,
    "spooky halloween horror offboard 3d camera",
    [],
    1,
  ),
  template(
    "xmas",
    "Christmas: Merry Checkmas",
    "5 scenes, about 15 s: sleigh ride, a gift bursting open, the promotion, the tree orbit, the EndGameKing sign. Add your own song under Music",
    () => [
      ["xmassleigh", "Santa's gambit; Delivering checkmates all night", "", 3],
      ["xmasgift", "queen; Unwrap your best move", "", 3.2],
      board({ fen: PROMOTE, moves: "1. a8=Q", badge: "brilliant", effects: ["flare"], marks: [{ square: "a8", tone: "good" }], duration: 2.6 }),
      ["xmastree", "Merry Checkmas; from EndGameKing", "", 3.4],
      sign("Your free game review is waiting", "snow"),
    ],
    3,
    "christmas xmas winter snow santa 3d camera",
    [],
    1,
  ),
  template(
    "xmas_world",
    "Christmas: no board at all",
    "4 scenes, about 13 s: sleigh, gift and tree, pure 3D without a board, then the EndGameKing sign. Add your own song under Music",
    () => [
      ["xmassleigh", "He knows; if you blundered", "", 3.2],
      ["xmasgift", "king; All I want; is checkmate", "", 3.4],
      ["xmastree", "Merry Checkmas; from EndGameKing", "", 3.6],
      sign("Give yourself better chess", "snow"),
    ],
    2,
    "christmas xmas winter snow santa offboard 3d camera",
    [],
    1,
  ),
  template(
    "story_pawn",
    "Story: how the pawn turned evil",
    "8 scenes, about 25 s: character, roster, two board proofs, the turn, a yes/no ending",
    () => [
      ["storyhero", "pawn; The nicest piece on the board; Just wants to become a queen", "The pawn was the *nicest* piece on the board.", 3.2],
      ["storyroster", "Nobody picked him; queen; Queen - picked x1,000,000", "But everyone only cared about the *queen.*", 3.2],
      board({ fen: FREE_QUEEN, moves: "3. Bxg5", title: "Queens left hanging", badge: "blunder", marks: [{ square: "g5", tone: "bad" }], duration: 2.6 }),
      board({ fen: SCHOLAR, moves: "4. Qxf7#", title: "The same trick, again and again", effects: ["mate"], duration: 2.6 }),
      ["storyroster", "One by one...; pawn; Traded off; out", "Then the other pieces started *disappearing,* one by one.", 4],
      ["storytitle", "pawn; Evil pawn; was born", "And the evil pawn was *born.*", 2.6],
      board({ fen: PROMOTE, moves: "1. a8=Q", title: "One square from the crown", badge: "brilliant", effects: ["flare"], marks: [{ square: "a8", tone: "good" }], duration: 2.6 }),
      ["storyduel", "pawn | queen; Revenge?; YES | NO", "Should he take revenge? Comment *yes or no.*", 3.4],
    ],
    5,
    "story explainer character comment",
  ),
  template(
    "story_knight",
    "Story: the piece nobody understands",
    "6 scenes, about 19 s: the knight's story with a fork, a smothered mate and a duel ending",
    () => [
      ["storyhero", "knight; The strangest piece on the board; Jumps over everything", "The knight was the *strangest* piece on the board.", 3.2],
      ["storyroster", "Everyone wanted the bishop; bishop; Bishop - picked first", "Everyone said the *bishop* is better.", 3.2],
      board({ fen: FORK, moves: "1. Nxc7+", title: "Then this happened", badge: "brilliant", effects: ["spotlight"], arrows: [{ from: "c7", to: "e8", tone: "bad" }, { from: "c7", to: "a8", tone: "bad" }], duration: 2.8 }),
      board({ fen: SMOTHERED, moves: "1. Nf7#", title: "And this", badge: "brilliant", effects: ["mate"], marks: [{ square: "h8", tone: "bad" }], duration: 2.8 }),
      ["storytitle", "knight; The knight; does not forgive", "The knight does *not* forgive.", 2.6],
      ["storyduel", "knight | bishop; Who wins?; KNIGHT | BISHOP", "Knight or bishop? *Comment* your side.", 3.4],
    ],
    0,
    "story explainer character comment",
  ),
  template(
    "story_king",
    "Story: the king who had enough",
    "5 scenes, about 16 s: the lazy king, the back rank, the turn and a question",
    () => [
      ["storyhero", "king; The laziest piece on the board; Hides in the corner all game", "The king was the *laziest* piece on the board.", 3.2],
      ["storyroster", "Everyone protects him; king; King - never traded", "Every piece had to *protect* him.", 3.2],
      board({ fen: BACK_RANK, moves: "1. Rd8#", title: "Until the corner became a trap", badge: "great", effects: ["mate"], arrows: [{ from: "d1", to: "d8", tone: "good" }], duration: 2.8 }),
      ["storytitle", "king; The king; had enough", "That day the king had *enough.*", 2.6],
      ["storyduel", "king | rook; Can he escape?; YES | NO", "Can a king win *alone?* Yes or no.", 3.4],
    ],
    3,
    "story explainer character comment",
  ),
  template(
    "giant",
    "Cinematic: giant board",
    "6 scenes, about 15 s: a dark world of giant pieces, a word at a time, then the mate",
    () => [
      ["giantworld", "king; Nobody", "", 2.2],
      ["giantworld", "queen; saw it coming", "", 2.2],
      board({ fen: START_FEN, moves: "1. e4 e5 2. Qh5 Nc6", duration: 2.2 }),
      board({ moves: "3. Bc4 Nf6", arrows: [{ from: "c4", to: "f7", tone: "idea" }, { from: "h5", to: "f7", tone: "idea" }], duration: 2 }),
      board({ moves: "4. Qxf7#", badge: "best", stamp: "#", effects: ["mate", "hitstop"], duration: 3 }),
      ["giantworld", "king; Checkmate", "", 2.6],
    ],
    0,
    "cinematic edit 3d world",
  ),
  template(
    "collage",
    "Collage edit: one line per cut",
    "6 scenes, about 13 s: black-and-white paper cuts with a line each, then the move",
    () => [
      ["collage", "pawn; Pawn", "nobody plays for the pawn", 1.9],
      ["collage", "queen; Queen", "they all bow to her", 1.9],
      ["collage", "king; King", "and he pulls every string", 1.9],
      ["collage", "pawn; One square", "one square at a time", 1.9],
      board({ fen: PROMOTE, moves: "1. a8=Q", badge: "brilliant", effects: ["flare", "hitstop"], marks: [{ square: "a8", tone: "good" }], duration: 2.6 }),
      ["collage", "queen; Checkmate", "until the board is mine", 2.4],
    ],
    2,
    "edit lyric cutout strings black white",
  ),
  template(
    "day",
    "Series: day N of one opening",
    "4 scenes, about 11 s: the caption on top, the trap in three cuts, a colour wash and a follow card",
    () => [
      board({ fen: START_FEN, moves: "1. d4 e5 2. dxe5 Nc6 3. Nf3 Qe7 4. Bf4 Qb4+", duration: 3.2 }),
      board({ moves: "5. Bd2 Qxb2 6. Bc3 Bb4", effects: ["zoom"], duration: 2.6 }),
      board({ moves: "7. Qd2 Bxc3 8. Qxc3 Qc1#", stamp: "#", effects: ["mate", "hitstop"], duration: 3 }),
      board({ duration: 2.4 }),
    ],
    2,
    "series daily meme trap englund",
    [[0, "pov", ENGLUND_DAY, ""], [1, "pov", ENGLUND_DAY, ""], [2, "pov", ENGLUND_DAY, ""], [2, "tint", "", ""], [3, "tint", "", ""], [3, "followask", "Follow for day 4", "Accept | YES"]],
  ),
  // Whole videos in one look: an animated intro, the game in a few scenes that cut between camera angles, the board in the intro's style.
  template(
    "video_royal",
    "Video: royal trap",
    "5 scenes, about 13 s: gold intro, Legal's trap with camera cuts, sets the royal board",
    () => [
      ["introroyal", "queen; Legal's trap", "He took the queen. Big mistake.", 2.8],
      board({ fen: START_FEN, moves: "1. e4 e5 2. Nf3 d6 3. Bc4 Bg4 4. Nc3 g6", camera: "white", cameras: ["corner", "white"], duration: 3 }),
      board({ moves: "5. Nxe5 Bxd1", camera: "close", cameras: ["close", "side"], badge: "blunder", effects: ["hitstop"], duration: 2.4 }),
      board({ moves: "6. Bxf7+ Ke7", camera: "low", effects: ["shake"], power: { shake: 0.4 }, duration: 2 }),
      board({ moves: "7. Nd5#", camera: "corner", cameras: ["low", "top", "corner"], stamp: "#", effects: ["mate", "hitstop"], duration: 3 }),
    ],
    0,
    "whole video intro camera trap gold",
    [],
    0,
    BOARD_LOOKS.royal,
  ),
  template(
    "video_neon",
    "Video: neon mate in 4",
    "4 scenes, about 10 s: neon intro, Scholar's mate with camera cuts, sets the neon board",
    () => [
      ["introneon", "queen; Mate in 4", "Do not blink", 2.6],
      board({ fen: START_FEN, moves: "1. e4 e5 2. Qh5 Nc6", camera: "white", cameras: ["side", "white"], duration: 2.4 }),
      board({ moves: "3. Bc4 Nf6", camera: "corner", arrows: [{ from: "c4", to: "f7", tone: "idea" }, { from: "h5", to: "f7", tone: "idea" }], duration: 2.2 }),
      board({ moves: "4. Qxf7#", camera: "close", cameras: ["close", "low", "top"], badge: "best", stamp: "#", effects: ["mate", "hitstop", "flash"], duration: 3 }),
    ],
    0,
    "whole video intro camera beginner",
    [],
    0,
    BOARD_LOOKS.neon,
  ),
  template(
    "video_haunt",
    "Video: haunted knight",
    "5 scenes, about 13 s: haunted intro, the Blackburne trap ending in a smothered mate, sets the haunted board",
    () => [
      ["introhaunt", "knight; The trap", "Nobody gets out", 3],
      board({ fen: START_FEN, moves: "1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4", camera: "white", duration: 2.6 }),
      board({ moves: "4. Nxe5 Qg5 5. Nxf7 Qxg2", camera: "black", badge: "blunder", effects: ["glitch"], duration: 2.6 }),
      board({ moves: "6. Rf1 Qxe4+ 7. Be2", camera: "low", effects: ["riser", "threat"], duration: 2.2 }),
      board({ moves: "7... Nf3#", camera: "close", stamp: "#", effects: ["mate", "hitstop", "invert"], marks: [{ square: "e1", tone: "bad" }], duration: 3 }),
    ],
    0,
    "whole video intro camera horror scary spooky",
    [],
    0,
    BOARD_LOOKS.haunt,
  ),
  template(
    "video_chalk",
    "Video: chalkboard lesson",
    "4 scenes, about 12 s: chalk intro, the Italian Game move by move with arrows, sets the flat board",
    () => [
      ["introchalk", "bishop; The Italian Game", "Three moves to learn first", 3],
      board({ fen: START_FEN, moves: "1. e4 e5", title: "Take the centre", arrows: [{ from: "e4", to: "d5", tone: "idea" }, { from: "e4", to: "f5", tone: "idea" }], camera: "top", duration: 2.8 }),
      board({ moves: "2. Nf3 Nc6", title: "Attack, defend", arrows: [{ from: "f3", to: "e5", tone: "bad" }, { from: "c6", to: "e5", tone: "good" }], camera: "top", duration: 2.8 }),
      board({ moves: "3. Bc4", title: "Aim at f7", badge: "book", arrows: [{ from: "c4", to: "f7", tone: "idea" }], marks: [{ square: "f7", tone: "bad" }], camera: "top", duration: 3 }),
    ],
    0,
    "whole video intro lesson opening beginner",
    [],
    0,
    BOARD_LOOKS.chalk,
  ),
  ...FULL_VIDEOS.map(([id, name, desc, steps, key, tags]) => template(id, name, desc, steps, key, tags)),
];

const CALLS: Preset[] = [
  call("like", "Double-tap heart", "A fingertip double-taps a heart"),
  call("comment", "Comment prompt", "A comment field types the question", { text: "Which move would you play?" }),
  call("save", "Save bookmark", "A bookmark drops in and fills"),
  call("quiz", "A or B quiz", "Two answers light up in turn", { options: ["A) Nf3", "B) Bc4"] }),
  call("follow", "Follow button", "A follow button gets pressed"),
  call("point", "Point at like", "An arrow points at the app's like button", { options: ["like"] }),
  call("site", "Site address", "The browser types the address and taps it"),
];

const EFFECTS: Preset[] = [
  effect("shake", "Shake", "The picture shakes at the impact", {}, "impact"),
  effect("flash", "Flash", "A white flash at the impact"),
  effect("zoom", "Punch zoom", "The camera punches in", {}, "push"),
  effect("spotlight", "Spotlight", "Light on the move, the rest dark"),
  effect("hitstop", "Freeze", "The picture stops for a beat", {}, "hitstop pause"),
  effect("glitch", "Glitch", "RGB tears on a mistake"),
  effect("invert", "Invert", "The colours flip for a flash"),
  effect("flare", "Flare", "A lens flare sweeps over"),
  effect("beam", "Laser beam", "A beam along the move"),
  effect("confetti", "Confetti", "Confetti for a win", {}, "celebrate"),
  effect("slowmo", "Slow motion", "The move in slow motion"),
  effect("mate", "Mate hit", "The mated king falls"),
  effect("threat", "Threat pulse", "Threatened squares pulse"),
  effect("dutch", "Dutch angle", "The picture tilts"),
  effect("whip", "Whip", "A fast smear sideways"),
  effect("riser", "Riser", "Tension builds up to the move"),
  { id: "stamp_blunder", group: "effects", kind: "look", name: "Stamp: BLUNDER", desc: "One loud word at the impact", tags: "text word", patch: () => ({ stamp: "BLUNDER" }) },
  { id: "stamp_mate", group: "effects", kind: "look", name: "Stamp: #", desc: "The mate sign stamped over the picture", tags: "text checkmate", patch: () => ({ stamp: "#" }) },
  { id: "stamp_brilliant", group: "effects", kind: "look", name: "Stamp: !!", desc: "Brilliant move sign", tags: "text", patch: () => ({ stamp: "!!" }) },
  { id: "badge_brilliant", group: "effects", kind: "look", name: "Badge: brilliant", desc: "The brilliant badge on the move", tags: "rating", patch: () => ({ badge: "brilliant" }) },
  { id: "badge_blunder", group: "effects", kind: "look", name: "Badge: blunder", desc: "The blunder badge on the move", tags: "rating", patch: () => ({ badge: "blunder" }) },
];

const TRANSITIONS: Preset[] = [
  seam("cut", "Hard cut", "No transition"),
  seam("flash", "Flash", "Through white, for a blow"),
  seam("whip", "Whip", "A sideways smear, a jump in time"),
  seam("zoom", "Zoom through", "Pushes into the picture"),
  seam("iris", "Iris", "A circle opens from the move"),
  seam("glitch", "Glitch", "RGB slices, for a mistake"),
  seam("slide", "Slide", "The new scene pushes in"),
  seam("blur", "Blur", "Through a soft focus"),
  seam("flood", "Colour flood", "The accent colour washes over"),
  seam("fade", "Cross fade", "One picture fades into the next"),
  seam("dip", "Dip to black", "Dark for a moment"),
  seam("wipe", "Wipe", "A soft edge wipes across", "wipe-left"),
  seam("wipe", "Clock wipe", "Sweeps round like a clock hand", "clock"),
  seam("wipe", "Checkerboard", "Squares flip like a chessboard", "checker"),
  seam("wipe", "Circle", "A circle opens from the middle", "circle-out"),
  seam("wipe", "Diamond", "A diamond grows over the picture", "diamond"),
  seam("wipe", "Blinds", "Stripes turn like blinds", "blinds"),
];

const OUTROS: Preset[] = END_CLIP_IDS.map((id) => ({ id: `outro_${id}`, group: "outros" as const, kind: "outro" as const, outro: id, name: END_CLIP_LABEL[id](), desc: outroDesc(id), tags: "end closing" }));

function outroDesc(id: EndClipId): string {
  const s = endClipScenes(id, "en");
  const secs = s.reduce((a, x) => a + x.duration, 0);
  return `${s.length === 1 ? "One scene" : `${s.length} scenes`}, ${secs.toFixed(1)} s`;
}

export const PRESETS: Preset[] = [...TEMPLATES, ...motion("intros"), ...BOARDS, ...HOOKS, ...MOMENTS, ...SEQUENCES, ...CARDS, ...PRE_MOTION, ...VARIANTS, ...COMBOS, ...CALLS, ...EFFECTS, ...TRANSITIONS, ...OUTROS];

/** The preset without its advertising scenes at the end (and their layers), for when the gallery's advert switch is off. */
export function withoutPromo(p: Preset): Preset {
  if (p.kind !== "scenes" || !p.promo) return p;
  const cut = p.promo;
  const keep = p.make().length - cut;
  return { ...p, make: () => p.make().slice(0, -cut), layers: (p.layers ?? []).filter(([i]) => i < keep), key: Math.min(p.key ?? 0, keep - 1) };
}
const PROMO_KEY = "schach.studio.gallery.promo";
/** Whether templates bring their EndGameKing advert (the gallery's switch; on until switched off). */
export function promoWanted(): boolean {
  try {
    return localStorage.getItem(PROMO_KEY) !== "0";
  } catch {
    return true;
  }
}
export function setPromoWanted(on: boolean): void {
  try {
    localStorage.setItem(PROMO_KEY, on ? "1" : "0");
  } catch {
    /* private mode: the switch holds for this insert only */
  }
}

export const presetById = (id: string): Preset | undefined => PRESETS.find((p) => p.id === id);

/** Entries of a group (or all) that match the search words (name, line, tags, group name; every word must match). */
export function findPresets(group: GalleryGroup | "all", query: string, list: Preset[] = PRESETS): Preset[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return list.filter((p) => {
    if (group !== "all" && p.group !== group) return false;
    if (!words.length) return true;
    const hay = `${p.name} ${p.desc} ${p.tags ?? ""} ${GALLERY_GROUPS.find((g) => g.id === p.group)?.label() ?? ""}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

/** Where a preset goes: "playhead" ones depend on the playhead, outros always go to the end. */
export const presetTarget = (p: Preset): "boundary" | "scene" | "time" | "end" | "video" => (p.kind === "scenes" ? "boundary" : p.kind === "outro" ? "end" : p.kind === "call" ? "time" : p.kind === "style" ? "video" : "scene");

// ---------------------------------------------------------------- inserting

/** Start and length of each scene, from the compiled timeline. */
export interface SceneSpan {
  start: number;
  dur: number;
}

export interface InsertContext {
  /** Playhead in seconds of the video. */
  time: number;
  spans: SceneSpan[];
  /** Picture size of the video (text layers are placed in it). */
  size: [number, number];
}

export interface InsertResult {
  project: StudioProject;
  /** Scene to select afterwards. */
  scene?: number;
  /** Layer to select afterwards. */
  overlay?: string;
  /** Where to put the playhead so the new piece is in view. */
  seek: number;
}

/** The scene under the playhead (the last one past the end). */
export function sceneIndexAt(spans: SceneSpan[], time: number): number {
  if (!spans.length) return 0;
  for (let i = 0; i < spans.length; i++) if (time < spans[i].start + spans[i].dur) return i;
  return spans.length - 1;
}

/** The scene boundary nearest the playhead, as an index to insert before (spans.length = after the last scene). */
export function boundaryAt(spans: SceneSpan[], time: number): number {
  if (!spans.length) return 0;
  const i = sceneIndexAt(spans, time);
  const s = spans[i];
  return time - s.start < s.dur / 2 ? i : i + 1;
}

/** The layers a scenes preset brings, bound to its freshly made scenes. */
const presetLayers = (preset: ScenesPreset, fresh: Scene[], W: number, H: number, safe: StudioProject["video"]["safeZone"]) =>
  (preset.layers ?? []).filter(([i]) => fresh[i]).map(([i, style, text, sub]) => newTextOverlay(style, fresh[i].id, W, H, text, sub, safe));

/** The project with the preset added at the playhead (see the header for where each kind goes). */
export function applyPreset(project: StudioProject, preset: Preset, ctx: InsertContext): InsertResult {
  const { spans, time } = ctx;
  const [W, H] = ctx.size;
  const at = sceneIndexAt(spans, time);
  switch (preset.kind) {
    case "scenes": {
      // Never between the video and its closing clip's end: past the last body scene the new ones go before the outro.
      let i = Math.min(boundaryAt(spans, time), project.scenes.length);
      const firstEnd = project.scenes.findIndex((s) => s.endClip);
      if (firstEnd >= 0 && i > firstEnd) i = firstEnd;
      const fresh = preset.make();
      const start = i < spans.length ? spans[i].start : spans.reduce((a, s) => Math.max(a, s.start + s.dur), 0);
      const layers = presetLayers(preset, fresh, W, H, project.video.safeZone);
      return { project: { ...project, scenes: [...project.scenes.slice(0, i), ...fresh, ...project.scenes.slice(i)], ...(layers.length ? { overlays: [...(project.overlays ?? []), ...layers] } : {}), ...(preset.style ? { style: preset.style(project.style) } : {}) }, scene: i, seek: start };
    }
    case "layer": {
      const sc = project.scenes[at];
      const span = spans[at] ?? { start: 0, dur: sc?.duration ?? 3 };
      const o = newTextOverlay(preset.style, sc.id, W, H, preset.text, preset.sub, project.video.safeZone);
      // It comes in at the playhead, but never so late in its scene that it is gone again before it can be read.
      const delay = Math.round(Math.max(0, Math.min(time - span.start, span.dur - 1.2)) * 10) / 10;
      const layered = { ...o, delay };
      return { project: { ...project, overlays: [...(project.overlays ?? []), layered] }, overlay: layered.id, scene: at, seek: span.start + delay + 0.8 };
    }
    case "call": {
      const e = newEngage(preset.call, time, { ...(preset.text ? { text: preset.text } : {}), ...(preset.options ? { options: [...preset.options] } : {}) });
      return { project: { ...project, engage: [...(project.engage ?? []), e] }, seek: e.at + Math.min(1.2, e.dur / 2) };
    }
    case "look": {
      const sc = project.scenes[at];
      const patch = preset.patch(sc);
      const span = spans[at] ?? { start: 0, dur: sc.duration };
      return { project: { ...project, scenes: project.scenes.map((s, k) => (k === at ? { ...s, ...patch } : s)) }, scene: at, seek: preset.seam ? Math.max(0, span.start - 0.3) : span.start };
    }
    case "outro": {
      const next = withEndClip(project, preset.outro);
      const first = next.scenes.findIndex((s) => s.endClip);
      const start = spans.slice(0, Math.max(0, first)).reduce((a, s) => a + s.dur, 0);
      return { project: next, scene: first, seek: start };
    }
    case "style":
      return { project: { ...project, style: preset.style(project.style) }, scene: at, seek: time };
  }
}

// ---------------------------------------------------------------- thumbnails

/** A small project that shows only the preset, in the style and format of the video being edited (painted by thumbs.ts). */
export interface PreviewPlan {
  project: StudioProject;
  /** Which scene the still frame is taken from and how far into it (0..1); "fx" = just after its effects start, "seam" = across its transition. */
  scene: number;
  at: number | "fx" | "seam";
}

/** A plain board scene the layer, call, effect and transition previews sit on. */
const stage = (): Scene => board({ fen: FORK, moves: "1. Nxc7+", arrows: [{ from: "c7", to: "e8", tone: "bad" }, { from: "c7", to: "a8", tone: "bad" }], duration: 3 });

export function previewOf(preset: Preset, base: Pick<StudioProject, "style" | "video" | "players">): PreviewPlan {
  const shell = (sc: Scene[]): StudioProject => ({
    id: `gallery_${preset.id}`,
    name: preset.name,
    startFen: START_FEN,
    scenes: sc,
    // A board style, or a whole video that brings one, is shown in that style.
    style: preset.kind === "style" || (preset.kind === "scenes" && preset.style) ? preset.style!(base.style) : base.style,
    // Quiet and clean: no headline, intro flight or progress bar in a thumbnail; the board and the piece are what counts.
    video: { ...base.video, headline: "", introFly: false, progress: false, sound: false, subtitles: "scenes" },
    updatedAt: 0,
    lang: "en",
    ...(base.players ? { players: base.players } : {}),
  });
  switch (preset.kind) {
    case "scenes": {
      const sc = preset.make();
      const [W, H] = FORMAT_SIZE[base.video.format];
      return { project: { ...shell(sc), overlays: presetLayers(preset, sc, W, H, base.video.safeZone) }, scene: Math.min(preset.key ?? 0, sc.length - 1), at: 0.85 };
    }
    case "outro":
      return { project: shell(endClipScenes(preset.outro, "en")), scene: 0, at: 0.85 };
    case "style":
      return { project: shell([stage()]), scene: 0, at: 0.75 };
    case "layer": {
      const sc = stage();
      const p = shell([sc]);
      const [W, H] = FORMAT_SIZE[base.video.format];
      // An animation with a peak (a hit that is over in half a second) is shown at that peak, not late in the scene.
      return { project: { ...p, overlays: [newTextOverlay(preset.style, sc.id, W, H, preset.text, preset.sub, base.video.safeZone)] }, scene: 0, at: preset.peak === undefined ? 0.75 : Math.min(0.95, preset.peak / sc.duration) };
    }
    case "call": {
      const p = shell([stage()]);
      return { project: { ...p, engage: [newEngage(preset.call, 0.6, { ...(preset.text ? { text: preset.text } : {}), ...(preset.options ? { options: [...preset.options] } : {}) })] }, scene: 0, at: 0.75 };
    }
    case "look": {
      if (preset.seam) {
        const a = board({ fen: SCHOLAR, moves: "4. Qxf7#", duration: 2 });
        const b = stage();
        return { project: shell([a, { ...b, ...preset.patch(b) }]), scene: 1, at: "seam" };
      }
      const sc = stage();
      return { project: shell([{ ...sc, ...preset.patch(sc) }]), scene: 0, at: "fx" };
    }
  }
}
