// Building blocks of the stream overlays: stage scaling, the live board with
// player bars, the move list, the webcam frame, the ticker and the countdown.
// Text is English: viewers read it.
import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useState } from "preact/hooks";

import { startStreamSource } from "../../app/streamSource";
import { SOURCE_SIZE, TICKER_LINES, formatClock, moveRows, IDLE_STATE, type LiveState, type StreamConfig } from "../../domain/stream";
import { BRAND, BRAND_DOMAIN } from "../../brand";
import { Board } from "../Board";

export function useNow(everyMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), everyMs);
    return () => window.clearInterval(id);
  }, [everyMs]);
  return now;
}

/** Scale that fits the 1920x1080 layout into the browser source (or into `box`, for the preview). */
export function useFit(box?: { current: HTMLElement | null }): number {
  const calc = () => (box ? (box.current?.clientWidth ?? 960) / SOURCE_SIZE.width : Math.min(window.innerWidth / SOURCE_SIZE.width, window.innerHeight / SOURCE_SIZE.height));
  const [scale, setScale] = useState(calc);
  useEffect(() => {
    const on = () => setScale(calc());
    on();
    window.addEventListener("resize", on);
    const ro = box?.current && typeof ResizeObserver !== "undefined" ? new ResizeObserver(on) : null;
    if (ro && box?.current) ro.observe(box.current);
    return () => {
      window.removeEventListener("resize", on);
      ro?.disconnect();
    };
  }, []);
  return scale;
}

export function useLiveGame(cfg: StreamConfig): LiveState {
  const [state, setState] = useState<LiveState>(IDLE_STATE);
  useEffect(() => startStreamSource(cfg, setState), [cfg.source, cfg.user]);
  return state;
}

export const logoSrc = () => `${import.meta.env.BASE_URL}icons/logo.svg`;

export function BrandChip() {
  return (
    <div class="st-chip">
      <img src={logoSrc()} alt="" />
      <b>{BRAND}</b>
      <span>{BRAND_DOMAIN}</span>
    </div>
  );
}

function PlayerBar({ who, state, now, top }: { who: "w" | "b"; state: LiveState; now: number; top: boolean }) {
  const p = who === "w" ? state.white : state.black;
  const base = state.clocks[who];
  // The side to move keeps burning time between two reads of the game.
  const running = state.status === "live" && state.turn === who && base !== null && state.san.length > 0;
  const left = base === null ? null : running ? Math.max(0, base - (now - state.at) / 1000) : base;
  const low = left !== null && left < 20 && state.status === "live";
  const won = state.result === (who === "w" ? "1-0" : "0-1");
  return (
    <div class={`st-player${running ? " on-move" : ""}${top ? " top" : ""}${won ? " won" : ""}`}>
      <span class={`st-dot ${who === "w" ? "white" : "black"}`} />
      <span class="st-pname">{p.name}</span>
      {p.rating !== null && <span class="st-prate">{p.rating}</span>}
      {won && <span class="st-won">Winner</span>}
      {left !== null && <span class={`st-clock${low ? " low" : ""}`}>{formatClock(left)}</span>}
    </div>
  );
}

/** Board with both player bars; the board slides pieces like the rest of the app. */
export function LiveBoard({ state, flip, size }: { state: LiveState; flip: boolean; size: number }) {
  const now = useNow(250);
  const bottom = flip ? "b" : "w";
  const top = flip ? "w" : "b";
  return (
    <div class="st-boardwrap" style={{ width: `${size}px` }}>
      <PlayerBar who={top} state={state} now={now} top />
      <div class="st-board" style={{ width: `${size}px`, height: `${size}px` }}>
        <Board fen={state.fen} flipped={flip} lastMove={state.lastMove} />
        {state.status === "over" && state.result && <div class="st-result">{state.result}</div>}
      </div>
      <PlayerBar who={bottom} state={state} now={now} top={false} />
    </div>
  );
}

export function MovePanel({ state, label }: { state: LiveState; label?: string }) {
  const rows = moveRows(state.san);
  const shown = rows.slice(-7);
  return (
    <div class="st-moves">
      <div class="st-moves-head">
        <b>{label || (state.status === "live" ? "Live game" : state.label || "Game")}</b>
        {state.status === "live" && <i class="st-livebadge">LIVE</i>}
      </div>
      <div class="st-moves-list">
        {shown.length === 0 && <span class="st-dim">Waiting for the first move</span>}
        {shown.map(([n, w, b], i) => (
          <div key={n} class={`st-row${i === shown.length - 1 ? " last" : ""}`}>
            <span class="st-num">{n}</span>
            <span class="st-san">{w}</span>
            <span class="st-san">{b ?? ""}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Frame around the webcam: the middle stays transparent, the webcam source sits behind it. */
export function CamFrame({ name, width, height }: { name: string; width: number; height: number }) {
  return (
    <div class="st-cam" style={{ width: `${width}px`, height: `${height}px` }}>
      <i class="c tl" />
      <i class="c tr" />
      <i class="c bl" />
      <i class="c br" />
      <div class="st-sweep" />
      <div class="st-camtag">
        <img src={logoSrc()} alt="" />
        <span>{name || BRAND}</span>
      </div>
    </div>
  );
}

/** One line at the bottom that swaps every few seconds; the streamer's own line comes first. */
export function Ticker({ msg }: { msg: string }) {
  const lines = useMemo(() => (msg ? [msg, ...TICKER_LINES] : TICKER_LINES), [msg]);
  const [i, setI] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setI((x) => x + 1), 6500);
    return () => window.clearInterval(id);
  }, []);
  return (
    <div class="st-ticker">
      <img src={logoSrc()} alt="" />
      <div class="st-ticker-text" key={i}>
        {lines[i % lines.length]}
      </div>
    </div>
  );
}

export function Countdown({ minutes }: { minutes: number }) {
  const [end] = useState(() => Date.now() + minutes * 60_000);
  const now = useNow(500);
  const left = Math.max(0, Math.ceil((end - now) / 1000));
  return <div class="st-count">{minutes <= 0 ? "" : left === 0 ? "Any second now" : formatClock(left)}</div>;
}

/** Alpha mask that cuts the webcam's place out of the background, so a webcam source underneath shows through. */
export function camHoleMask(x: number): string {
  const [y, w, h, r] = [100, 900, 506, 22];
  const hole = `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${SOURCE_SIZE.width}' height='${SOURCE_SIZE.height}'><path fill-rule='evenodd' d='M0 0H${SOURCE_SIZE.width}V${SOURCE_SIZE.height}H0Z ${hole}'/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

export function Backdrop({ on, hole, children }: { on: boolean; hole?: "left" | "right"; children: ComponentChildren }) {
  const mask = hole ? camHoleMask(hole === "right" ? 960 : 60) : undefined;
  return (
    <div class={`st-stage-inner${on ? " has-bg" : ""}`}>
      {on && (
        <div class="st-bg" aria-hidden="true" style={mask ? { maskImage: mask, WebkitMaskImage: mask } : undefined}>
          <div class="grid" />
          <div class="glow a" />
          <div class="glow b" />
          <img class="king" src={logoSrc()} alt="" />
        </div>
      )}
      {children}
    </div>
  );
}
