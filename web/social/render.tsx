// The social card page: one slide at a time, drawn with the app's own board,
// eval bar, meters, fonts and colours. social/render.ts opens it in a headless
// browser, calls window.renderSlide and takes the screenshot.
import { render } from "preact";

import { Board } from "../src/ui/Board";
import { EvalBar } from "../src/ui/AnalysisView";
import { Meter } from "../src/ui/kit";
import { formatEval } from "../src/ui/labels";
import { getWinProbability } from "../src/domain/math";
import { BRAND } from "../src/brand";
import type { Classification } from "../src/domain/types";
import type { BoardSlide, CtaSlide, LegendSlide, NewsSlide, Slide } from "./content";
import "../src/ui/styles.css";
import "../src/ui/design.css";
import "../src/ui/arena.css";
import "../src/ui/signal.css";
import "../src/ui/nova/index.css";
import "./render.css";

const icon = (f: string) => `${import.meta.env.BASE_URL}${f}`;

function Top({ chip }: { chip?: string }) {
  return (
    <div class="sc-top">
      <span class="sc-brand">
        <img src={icon("icons/logo.svg")} alt="" />
        {BRAND}
      </span>
      {chip && <span class="sc-chip">{chip}</span>}
    </div>
  );
}

function Foot() {
  return (
    <div class="sc-foot">
      <span>endgameking.com</span>
      <span>Free analysis of your chess games</span>
    </div>
  );
}

/** Square of the king that is mated (side to move), for the checkmate badge. */
function kingSquare(fen: string): string | null {
  const [board, turn] = fen.split(" ");
  const king = turn === "w" ? "K" : "k";
  const rows = board.split("/");
  for (let r = 0; r < 8; r++) {
    let f = 0;
    for (const ch of rows[r]) {
      if (/\d/.test(ch)) f += Number(ch);
      else {
        if (ch === king) return "abcdefgh"[f] + (8 - r);
        f++;
      }
    }
  }
  return null;
}

function BoardCard({ s }: { s: BoardSlide }) {
  const mate = s.badge === "Checkmate";
  const ks = mate ? kingSquare(s.fen) : null;
  const pos = ks ? { c: s.flipped ? 7 - (ks.charCodeAt(0) - 97) : ks.charCodeAt(0) - 97, r: s.flipped ? Number(ks[1]) - 1 : 8 - Number(ks[1]) } : null;
  return (
    <>
      <Top chip={s.chip} />
      <div class="sc-head">
        <h1>{s.title}</h1>
        {s.sub && <p>{s.sub}</p>}
      </div>
      <div class={`sc-board${s.score ? "" : " no-bar"}`}>
        {s.score && <EvalBar wc={getWinProbability(s.score.cp, s.score.mate)} flipped={s.flipped} label={s.score.label ?? formatEval(s.score.cp, s.score.mate)} />}
        <div class="sc-board-wrap">
          <Board fen={s.fen} flipped={s.flipped} lastMove={s.lastMove ?? null} arrows={s.arrows} badge={mate ? undefined : (s.badge as Classification | undefined)} />
          {pos && <img class="sc-mate" src={icon("badges/checkmate.svg")} alt="" style={{ left: `${(pos.c + 0.58) * 12.5}%`, top: `${Math.max(pos.r - 0.14, 0) * 12.5}%` }} />}
        </div>
      </div>
      <Foot />
    </>
  );
}

function LegendCard({ s }: { s: LegendSlide }) {
  return (
    <>
      <Top chip="Style card" />
      <div class="sc-head">
        <h1>{s.title}</h1>
      </div>
      <section class="sc-legend">
        <h2>{s.name}</h2>
        <p class="sc-known">{s.known}</p>
        <p class="sc-style">{s.style}</p>
        <ul>
          {s.axes.map((a) => (
            <li key={a.label}>
              <span>{a.label}</span>
              <Meter value={a.value} />
              <b>{a.value}</b>
            </li>
          ))}
        </ul>
        <p class="sc-note">Values: our reading of a famous style, not a measurement.</p>
      </section>
      <Foot />
    </>
  );
}

function CtaCard({ s }: { s: CtaSlide }) {
  return (
    <section class="sc-cta">
      <img src={icon("icons/logo.svg")} alt="" />
      <h1>{s.title}</h1>
      <ul>
        {s.lines.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
      <span class="sc-url">{s.url}</span>
      <span class="sc-brandline">{BRAND}</span>
    </section>
  );
}

/** News slideshow page: photo full-bleed (or the own king graphic), big headline at the bottom, page dots. */
function NewsCard({ s }: { s: NewsSlide }) {
  return (
    <>
      {s.photo ? <img class="sn-photo" src={s.photo.url} alt="" onError={(e) => (e.currentTarget.style.display = "none")} /> : <img class="sn-mark" src={icon("icons/logo.svg")} alt="" />}
      <div class="sn-shade" />
      <Top chip={s.kicker} />
      <div class="sn-body">
        {s.source && <span class="sn-source">{s.source}</span>}
        <h1 class={s.title.length > 80 ? "sn-long" : ""}>{s.title}</h1>
        <div class="sn-pager">
          <span class="sn-dots">
            {Array.from({ length: s.pages }, (_, i) => (
              <i key={i} class={i + 1 === s.page ? "on" : ""} />
            ))}
          </span>
          {s.page === 1 && s.pages > 1 ? <b>Swipe</b> : <span>{`${s.page}/${s.pages}`}</span>}
        </div>
        {s.photo && <span class="sn-credit">{s.photo.credit}</span>}
      </div>
    </>
  );
}

function Card({ s }: { s: Slide }) {
  return <div class={`sc sc--${s.kind}`}>{s.kind === "board" ? <BoardCard s={s} /> : s.kind === "legend" ? <LegendCard s={s} /> : s.kind === "news" ? <NewsCard s={s} /> : <CtaCard s={s} />}</div>;
}

declare global {
  interface Window {
    renderSlide: (s: Slide) => Promise<void>;
  }
}

window.renderSlide = async (s) => {
  const root = document.getElementById("card")!;
  render(null, root);
  render(<Card s={s} />, root);
  await document.fonts.ready;
  await Promise.all([...root.querySelectorAll("img")].map((img) => (img.complete ? null : new Promise((r) => (img.onload = img.onerror = r)))));
  // Meters grow in on the next frames; give them time to settle.
  await new Promise((r) => setTimeout(r, 400));
};
