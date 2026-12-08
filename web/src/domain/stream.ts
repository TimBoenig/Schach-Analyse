// Stream overlays (Streamlabs / OBS browser sources): the settings carried in the
// address, and the live game state read from Lichess or a chess.com game. Pure
// logic, no UI, so it is testable. The overlay text is English on purpose: it is
// shown to viewers, not to the site's user.
import { Chess } from "chess.js";

export const STREAM_SCENES = ["live", "start", "brb", "end", "board", "cam", "promo", "ticker", "chat", "alerts", "pc"] as const;
export type StreamScene = (typeof STREAM_SCENES)[number];
export type StreamSource = "lichess" | "chesscom" | "demo";
export type CamSide = "left" | "right" | "off";

export interface StreamConfig {
  source: StreamSource;
  /** Account name on the chosen platform. */
  user: string;
  /** Name on the webcam tag. */
  name: string;
  /** Twitch channel whose chat and alerts the overlay shows ("" = none). */
  channel: string;
  cam: CamSide;
  /** Minutes between the animated EndGameKing inserts; 0 = never. */
  every: number;
  /** Countdown minutes on the start scene. */
  minutes: number;
  /** Own accent colour as six hex digits ("" = site accent). */
  accent: string;
  /** Opaque animated background (off = transparent, to lay over a capture). */
  bg: boolean;
  /** Turn the board around (Black at the bottom). */
  flip: boolean;
  /** Extra line for the ticker / start / end scenes. */
  msg: string;
  /** Text under "Starting soon" / "Be right back". */
  next: string;
}

export const DEFAULT_CONFIG: StreamConfig = {
  source: "lichess",
  user: "",
  name: "",
  channel: "",
  cam: "left",
  every: 4,
  minutes: 5,
  accent: "",
  bg: true,
  flip: false,
  msg: "",
  next: "",
};

const num = (v: string | null, min: number, max: number, fallback: number): number => {
  const n = Number(v);
  return v !== null && v !== "" && Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback;
};
// Names are plain text drawn by the page; keep them short and free of markup.
const text = (v: string | null, max: number): string => (v ?? "").replace(/[<>]/g, "").trim().slice(0, max);

export function parseStreamQuery(query: string): StreamConfig {
  const q = new URLSearchParams(query.replace(/^\?/, ""));
  const source = q.get("source");
  const cam = q.get("cam");
  const accent = (q.get("accent") ?? "").replace(/^#/, "").toLowerCase();
  return {
    source: source === "chesscom" || source === "demo" ? source : "lichess",
    user: text(q.get("user"), 40).replace(/[^\w-]/g, ""),
    name: text(q.get("name"), 30),
    channel: /^[A-Za-z0-9_]{3,25}$/.test(q.get("channel") ?? "") ? (q.get("channel") as string) : "",
    cam: cam === "right" || cam === "off" ? cam : "left",
    every: num(q.get("every"), 0, 60, DEFAULT_CONFIG.every),
    minutes: num(q.get("minutes"), 0, 120, DEFAULT_CONFIG.minutes),
    accent: /^[0-9a-f]{6}$/.test(accent) ? accent : "",
    bg: q.get("bg") !== "0",
    flip: q.get("flip") === "1",
    msg: text(q.get("msg"), 90),
    next: text(q.get("next"), 60),
  };
}

/** Query string with only the settings that differ from the defaults. */
export function streamQuery(cfg: StreamConfig): string {
  const q = new URLSearchParams();
  const d = DEFAULT_CONFIG;
  if (cfg.source !== d.source) q.set("source", cfg.source);
  if (cfg.user) q.set("user", cfg.user);
  if (cfg.name) q.set("name", cfg.name);
  if (cfg.channel) q.set("channel", cfg.channel);
  if (cfg.cam !== d.cam) q.set("cam", cfg.cam);
  if (cfg.every !== d.every) q.set("every", String(cfg.every));
  if (cfg.minutes !== d.minutes) q.set("minutes", String(cfg.minutes));
  if (cfg.accent) q.set("accent", cfg.accent);
  if (!cfg.bg) q.set("bg", "0");
  if (cfg.flip) q.set("flip", "1");
  if (cfg.msg) q.set("msg", cfg.msg);
  if (cfg.next) q.set("next", cfg.next);
  const s = q.toString();
  return s ? `?${s}` : "";
}

export function streamUrl(origin: string, scene: StreamScene, cfg: StreamConfig): string {
  return `${origin}/#/stream/${scene}${streamQuery(cfg)}`;
}

/** Size of the browser source in Streamlabs / OBS (every scene is a full-HD layer). */
export const SOURCE_SIZE = { width: 1920, height: 1080 } as const;

// --- Live game ------------------------------------------------------------

export interface PlayerInfo {
  name: string;
  rating: number | null;
}

export interface LiveState {
  fen: string;
  lastMove: { from: string; to: string } | null;
  /** Moves in SAN, from the first move. */
  san: string[];
  white: PlayerInfo;
  black: PlayerInfo;
  /** "live" = a game is running, "over" = finished, "idle" = nothing to show yet. */
  status: "live" | "over" | "idle";
  /** "1-0", "0-1", "1/2-1/2" once over. */
  result: string | null;
  /** Seconds left on each clock when the state was read (null = no clock). */
  clocks: { w: number | null; b: number | null };
  /** When the clocks above were true (ms since epoch). */
  at: number;
  turn: "w" | "b";
  label: string;
}

const START_FEN = new Chess().fen();

export const IDLE_STATE: LiveState = {
  fen: START_FEN,
  lastMove: null,
  san: [],
  white: { name: "White", rating: null },
  black: { name: "Black", rating: null },
  status: "idle",
  result: null,
  clocks: { w: null, b: null },
  at: 0,
  turn: "w",
  label: "",
};

/** Position after `plies` half-moves of `san`; stops quietly at a move that does not fit. */
export function positionAt(san: string[], plies = san.length): Pick<LiveState, "fen" | "lastMove" | "turn"> & { played: number } {
  const game = new Chess();
  let last: { from: string; to: string } | null = null;
  let played = 0;
  for (const m of san.slice(0, plies)) {
    try {
      const mv = game.move(m);
      last = { from: mv.from, to: mv.to };
      played++;
    } catch {
      break;
    }
  }
  return { fen: game.fen(), lastMove: last, turn: game.turn(), played };
}

const resultOf = (winner: unknown, status: string): string | null => {
  if (status === "created" || status === "started") return null;
  if (winner === "white") return "1-0";
  if (winner === "black") return "0-1";
  return "1/2-1/2";
};

const obj = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {});

function lichessPlayer(p: unknown, fallback: string): PlayerInfo {
  const o = obj(p);
  const user = obj(o.user);
  const name = typeof user.name === "string" ? user.name : typeof o.name === "string" ? o.name : o.aiLevel ? `Stockfish ${String(o.aiLevel)}` : fallback;
  return { name, rating: typeof o.rating === "number" ? o.rating : null };
}

/** Lichess "current game" JSON (untrusted) to a state; null when it is not a standard game. */
export function parseLichessGame(raw: unknown, now = Date.now()): LiveState | null {
  const g = obj(raw);
  if (typeof g.moves !== "string" || !g.players) return null;
  // Variants and Chess960 need another board; the overlay shows standard chess only.
  if (g.variant !== undefined && g.variant !== "standard") return null;
  const san = g.moves.split(/\s+/).filter(Boolean);
  const pos = positionAt(san);
  const status = typeof g.status === "string" ? g.status : "started";
  const result = resultOf(g.winner, status);
  const players = obj(g.players);
  const clock = obj(g.clock);
  const initial = typeof clock.initial === "number" ? clock.initial : null;
  const centis = Array.isArray(g.clocks) ? g.clocks.filter((c): c is number => typeof c === "number") : [];
  // clocks[i] is the time left after ply i+1, so each side's last entry is its own clock.
  const lastOf = (parity: 0 | 1): number | null => {
    for (let i = centis.length - 1; i >= 0; i--) if (i % 2 === parity) return centis[i] / 100;
    return initial;
  };
  let w = lastOf(0);
  let b = lastOf(1);
  const lastMoveAt = typeof g.lastMoveAt === "number" ? g.lastMoveAt : now;
  const running = result === null && centis.length > 0;
  // The side to move has been thinking since the last move.
  const spent = running ? Math.max(0, (now - lastMoveAt) / 1000) : 0;
  if (running && pos.turn === "w" && w !== null) w = Math.max(0, w - spent);
  if (running && pos.turn === "b" && b !== null) b = Math.max(0, b - spent);
  const speed = typeof g.speed === "string" ? g.speed : "";
  return {
    fen: pos.fen,
    lastMove: pos.lastMove,
    san,
    white: lichessPlayer(players.white, "White"),
    black: lichessPlayer(players.black, "Black"),
    status: result === null ? "live" : "over",
    result,
    clocks: { w: initial === null ? null : w, b: initial === null ? null : b },
    at: now,
    turn: pos.turn,
    label: speed ? speed.charAt(0).toUpperCase() + speed.slice(1) : "",
  };
}

/** A finished game from a PGN (chess.com recap, demo); null when it has no moves. */
export function stateFromPgn(pgn: string, players?: { white?: PlayerInfo; black?: PlayerInfo }, label = ""): LiveState | null {
  const game = new Chess();
  try {
    game.loadPgn(pgn);
  } catch {
    return null;
  }
  const san = game.history();
  if (!san.length) return null;
  const h = game.getHeaders();
  const rating = (v: string | undefined) => (v && /^\d+$/.test(v) ? Number(v) : null);
  const result = h.Result && h.Result !== "*" ? h.Result : null;
  return {
    ...IDLE_STATE,
    san,
    ...positionAt(san),
    white: players?.white ?? { name: h.White ?? "White", rating: rating(h.WhiteElo) },
    black: players?.black ?? { name: h.Black ?? "Black", rating: rating(h.BlackElo) },
    status: "over",
    result,
    label,
  };
}

/** The same state shown at an earlier ply (a replay). */
export function stateAtPly(full: LiveState, ply: number): LiveState {
  const p = positionAt(full.san, ply);
  return { ...full, fen: p.fen, lastMove: p.lastMove, turn: p.turn, san: full.san.slice(0, p.played), result: p.played >= full.san.length ? full.result : null };
}

/** Morphy's Opera Game: the picture shown while nothing is being played. */
export const DEMO_PGN =
  '[White "Paul Morphy"][Black "Duke of Brunswick and Count Isouard"][Result "1-0"][WhiteElo "2690"][BlackElo "2200"]\n\n1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0';

/** Remaining time as m:ss (h:mm:ss from an hour). */
export function formatClock(seconds: number | null): string {
  if (seconds === null) return "";
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** Move list as numbered rows: [number, white, black?]. */
export function moveRows(san: string[]): [number, string, string | undefined][] {
  const rows: [number, string, string | undefined][] = [];
  for (let i = 0; i < san.length; i += 2) rows.push([i / 2 + 1, san[i], san[i + 1]]);
  return rows;
}

// --- Promo inserts ----------------------------------------------------------

export const PROMO_KINDS = ["search", "mistakes", "accuracy", "league", "follow"] as const;
export type PromoKind = (typeof PROMO_KINDS)[number];
/** corner = card slides in at the bottom; takeover = full-screen wipe. */
export type PromoStyle = "corner" | "takeover";

/** What the n-th insert shows: the kinds rotate, every third one is a full-screen takeover. */
export function promoPlan(n: number): { kind: PromoKind; style: PromoStyle } {
  const i = Math.max(0, Math.floor(n));
  return { kind: PROMO_KINDS[i % PROMO_KINDS.length], style: i % 3 === 2 ? "takeover" : "corner" };
}

/** Seconds an insert stays on screen. */
export const PROMO_SECONDS: Record<PromoStyle, number> = { corner: 9, takeover: 8 };

/** The first insert comes early (so the streamer sees it work), later ones every `everyMin` minutes. */
export function promoDelayMs(everyMin: number, n: number): number {
  return n === 0 ? Math.min(everyMin * 60_000, 45_000) : everyMin * 60_000;
}

export const TICKER_LINES = [
  "Free chess analysis in your browser: endgameking.com",
  "Find the mistakes you repeat. Fix them. endgameking.com",
  "Your games stay on your device. endgameking.com",
  "Import from chess.com and Lichess in one click",
];

// --- Scene collection for OBS Studio (Streamlabs Desktop can import OBS collections) ----

export const COLLECTION_SCENES: { name: string; scene: StreamScene; webcam: boolean }[] = [
  { name: "EGK Starting soon", scene: "start", webcam: false },
  { name: "EGK Live", scene: "live", webcam: true },
  { name: "EGK Be right back", scene: "brb", webcam: false },
  { name: "EGK Ending", scene: "end", webcam: false },
];

const sceneItem = (id: number, name: string, x: number, y: number, bounds?: { x: number; y: number }) => ({
  align: 5,
  blend_method: "default",
  blend_type: "normal",
  bounds: { x: bounds?.x ?? 0, y: bounds?.y ?? 0 },
  bounds_align: 0,
  bounds_type: bounds ? 2 : 0,
  crop_bottom: 0,
  crop_left: 0,
  crop_right: 0,
  crop_top: 0,
  id,
  locked: false,
  name,
  pos: { x, y },
  private_settings: {},
  rot: 0,
  scale: { x: 1, y: 1 },
  scale_filter: "disable",
  visible: true,
});

const baseSource = (id: string, name: string, settings: Record<string, unknown>) => ({
  balance: 0.5,
  deinterlace_field_order: 0,
  deinterlace_mode: 0,
  enabled: true,
  flags: 0,
  hotkeys: {},
  id,
  versioned_id: id,
  mixers: 255,
  monitoring_type: 0,
  muted: false,
  name,
  prev_ver: 0,
  private_settings: {},
  push_to_mute: false,
  push_to_talk: false,
  settings,
  sync: 0,
  volume: 1,
});

/**
 * An OBS scene collection with four scenes (Starting soon, Live, Be right back,
 * Ending): every overlay is a browser source with the right address, the Live
 * scene also gets an empty webcam source in the frame's place.
 */
export function obsSceneCollection(origin: string, cfg: StreamConfig): Record<string, unknown> {
  const sources: Record<string, unknown>[] = [];
  const webcamName = "EGK Webcam";
  const camX = cfg.cam === "right" ? 960 : 60;
  const hasCam = cfg.cam !== "off";
  if (hasCam) sources.push(baseSource("dshow_input", webcamName, {}));
  for (const s of COLLECTION_SCENES) {
    const layerName = `${s.name} overlay`;
    sources.push(
      baseSource("browser_source", layerName, {
        url: streamUrl(origin, s.scene, cfg),
        width: SOURCE_SIZE.width,
        height: SOURCE_SIZE.height,
        fps: 30,
        css: "",
        reroute_audio: false,
        restart_when_active: false,
        shutdown: false,
      }),
    );
    const items = [];
    // Items are listed bottom to top: the webcam sits under the overlay, which has a hole in its frame.
    if (s.webcam && hasCam) items.push(sceneItem(items.length + 1, webcamName, camX, 100, { x: 900, y: 506 }));
    items.push(sceneItem(items.length + 1, layerName, 0, 0));
    sources.push(baseSource("scene", s.name, { custom_size: false, id_counter: items.length, items }));
  }
  return {
    current_program_scene: "EGK Starting soon",
    current_scene: "EGK Starting soon",
    current_transition: "Fade",
    transition_duration: 300,
    modules: {},
    name: "EndGameKing stream",
    preview_locked: false,
    quick_transitions: [],
    saved_projectors: [],
    scaling_enabled: false,
    scaling_level: 0,
    scaling_off_x: 0,
    scaling_off_y: 0,
    scene_order: COLLECTION_SCENES.map((s) => ({ name: s.name })),
    sources,
    transitions: [],
    groups: [],
  };
}
