// Feeds the stream overlay with a game: a running Lichess game (polled every
// few seconds), the latest finished chess.com game replayed move by move
// (chess.com has no public live feed), or the Opera Game while nothing is on.
import { getLastGames } from "../api/chesscom";
import { DEMO_PGN, IDLE_STATE, parseLichessGame, stateAtPly, stateFromPgn, type LiveState, type StreamConfig } from "../domain/stream";

const LICHESS_POLL_MS = 3000;
const CHESSCOM_POLL_MS = 20_000;
const REPLAY_STEP_MS = 1800;
const REPLAY_HOLD_MS = 9000;

/** Plays `full` move by move and calls `done` after the hold at the end. */
function replay(full: LiveState, emit: (s: LiveState) => void, done: () => void): () => void {
  let ply = 0;
  let timer = 0;
  const step = () => {
    emit(stateAtPly(full, ply));
    if (ply >= full.san.length) {
      timer = window.setTimeout(done, REPLAY_HOLD_MS);
      return;
    }
    ply++;
    timer = window.setTimeout(step, ply === 1 ? 1200 : REPLAY_STEP_MS);
  };
  step();
  return () => window.clearTimeout(timer);
}

function demo(emit: (s: LiveState) => void): () => void {
  const full = stateFromPgn(DEMO_PGN, undefined, "Demo");
  if (!full) return () => undefined;
  let stop: () => void = () => undefined;
  const loop = () => {
    stop = replay(full, emit, loop);
  };
  loop();
  return () => stop();
}

function lichess(user: string, emit: (s: LiveState) => void): () => void {
  let timer = 0;
  let dead = false;
  let wait = LICHESS_POLL_MS;
  const ctl = new AbortController();
  const poll = async () => {
    try {
      const url = `https://lichess.org/api/user/${encodeURIComponent(user)}/current-game?moves=true&clocks=true&tags=false&opening=false`;
      const resp = await fetch(url, { headers: { Accept: "application/json" }, signal: ctl.signal });
      if (resp.status === 429) wait = 60_000;
      else if (resp.ok) {
        wait = LICHESS_POLL_MS;
        const state = parseLichessGame(await resp.json());
        if (state) emit(state);
      } else wait = 15_000;
    } catch {
      // Offline or blocked for a moment: keep the board as it is and try again.
      wait = 10_000;
    }
    if (!dead) timer = window.setTimeout(() => void poll(), wait);
  };
  void poll();
  return () => {
    dead = true;
    ctl.abort();
    window.clearTimeout(timer);
  };
}

function chesscom(user: string, emit: (s: LiveState) => void): () => void {
  let dead = false;
  let timer = 0;
  let seen = "";
  let stopReplay: () => void = () => undefined;
  const poll = async () => {
    try {
      const [game] = await getLastGames(user, 1);
      const id = game?.url ?? "";
      if (game?.pgn && id && id !== seen) {
        const full = stateFromPgn(game.pgn, undefined, "Last game");
        if (full) {
          seen = id;
          stopReplay();
          stopReplay = replay(full, emit, () => undefined);
        }
      }
    } catch {
      // Network trouble: the next poll tries again.
    }
    if (!dead) timer = window.setTimeout(() => void poll(), CHESSCOM_POLL_MS);
  };
  void poll();
  return () => {
    dead = true;
    stopReplay();
    window.clearTimeout(timer);
  };
}

/** Starts the configured source; returns the function that stops it. */
export function startStreamSource(cfg: StreamConfig, emit: (s: LiveState) => void): () => void {
  emit(IDLE_STATE);
  if (cfg.source === "demo" || !cfg.user) return demo(emit);
  return cfg.source === "lichess" ? lichess(cfg.user, emit) : chesscom(cfg.user, emit);
}
