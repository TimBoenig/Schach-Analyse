// End scene for a TikTok LIVE of "Chat vs Bot": #/stream/chatplay-end, portrait 1080 x 1920.
// Says the LIVE ends, asks for a follow, and takes turns with this stream's numbers, its top
// players and a card for the site. Numbers come from the board's stream table in localStorage
// (chatGame.ts), so this page must run in the same browser as the board (OBS shares it between
// browser sources). Text is English: viewers read it.
import { useEffect, useState } from "preact/hooks";

import { BRAND_DOMAIN, SOCIAL_LINKS } from "../../brand";
import { readBoard, streamPlayers, streamTop, weekTop, type ChatBoard } from "../../domain/chatBoard";
import type { Leader } from "../../domain/chatPlay";
import { useFitPortrait } from "./chatplay";
import { logoSrc } from "./parts";

const W = 1080;
/** How long each card stays. */
const PAGE_MS = 7000;
/** The board page writes on every chat move; reading again this often keeps a source loaded since earlier current. */
const READ_MS = 3000;
const HANDLE = `@${SOCIAL_LINKS.tiktok.split("@")[1] ?? "endgamekingofficial"}`;

const DEMO: ChatBoard = {
  streamAt: Date.now() - 83 * 60_000,
  last: Date.now(),
  stream: { a: 46, b: 38, c: 31, d: 22, e: 17 },
  weeks: {},
  names: { a: "knightrider", b: "queenie", c: "e4_enjoyer", d: "tactics_tom", e: "mate_in_2" },
  seen: {},
  moves: 214,
  wins: 3,
  losses: 2,
  draws: 1,
  likes: 12480,
};

function readNow(demo: boolean): ChatBoard {
  if (demo) return DEMO;
  try {
    return readBoard(localStorage.getItem("schach.chatplay.board"));
  } catch {
    return readBoard(null);
  }
}

function duration(ms: number): string {
  const m = Math.max(1, Math.round(ms / 60_000));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
}

function Rows({ rows }: { rows: Leader[] }) {
  return (
    <div class="ce-rows">
      {rows.map((l, i) => (
        <span class={`cp-lb-row r${i}`} key={l.name} style={{ "--i": i }}>
          <i>{i + 1}</i>
          <b>{l.name}</b>
          <em>{l.pts} pts</em>
        </span>
      ))}
    </div>
  );
}

export function ChatEnd({ query }: { query: string }) {
  const demo = new URLSearchParams(query.replace(/^\?/, "")).get("demo") === "1";
  const scale = useFitPortrait();
  const [b, setB] = useState(() => readNow(demo));
  const [page, setPage] = useState(0);
  useEffect(() => {
    document.title = "Chat vs Bot end";
    const read = window.setInterval(() => setB(readNow(demo)), READ_MS);
    const turn = window.setInterval(() => setPage((p) => p + 1), PAGE_MS);
    return () => {
      window.clearInterval(read);
      window.clearInterval(turn);
    };
  }, [demo]);

  const top = streamTop(b, 5);
  const week = demo ? [] : weekTop(b, 5);
  const players = demo ? 57 : streamPlayers(b);
  const games = b.wins + b.losses + b.draws;
  const stats = [
    { value: players.toLocaleString("en-US"), label: "Players" },
    { value: b.moves.toLocaleString("en-US"), label: "Chat moves" },
    { value: String(games), label: games === 1 ? "Game" : "Games" },
    { value: `${b.wins}-${b.losses}-${b.draws}`, label: "Chat W-L-D" },
    ...(b.likes > 0 ? [{ value: b.likes.toLocaleString("en-US"), label: "Likes" }] : []),
    { value: duration(b.last - b.streamAt), label: "On air" },
  ];
  // Cards without data are left out, so an empty stream never shows an empty table.
  const pages = ["follow", ...(b.moves > 0 ? ["stats"] : []), ...(top.length ? ["top"] : []), ...(week.length ? ["week"] : []), "site"];
  const now = pages[page % pages.length];

  // Same safe band as the board: TikTok covers the top ~150 px and everything below ~y 1205.
  return (
    <div class="st-root cp-root">
      <div class="cp-stage ce-stage" style={{ transform: `scale(${scale})`, left: `${(window.innerWidth - W * scale) / 2}px` }}>
        <div class="st-bg" aria-hidden="true">
          <div class="glow a" />
          <div class="glow b" />
        </div>
        <div class="cp-rays" aria-hidden="true" />
        <header class="ce-head">
          <span class="ce-live">
            <i />
            LIVE ENDS NOW
          </span>
          <span class="ce-thanks">Thanks for playing</span>
        </header>

        <section class="ce-card" key={now}>
          {now === "follow" && (
            <>
              <h2>
                Don't miss the <em>next one</em>
              </h2>
              <div class="ce-follow">
                <img src={logoSrc()} alt="" />
                <div>
                  <b>{HANDLE}</b>
                  <span>Chat vs Bot, live on TikTok</span>
                </div>
                <span class="ce-btn">Follow</span>
              </div>
              <p>Tap follow now and you get the next game when it starts.</p>
            </>
          )}
          {now === "stats" && (
            <>
              <h2>
                This <em>stream</em>
              </h2>
              <div class="cp-stats ce-stats">
                {stats.map((st, i) => (
                  <div class="cp-stat" key={st.label} style={{ "--i": i }}>
                    <b>{st.value}</b>
                    <span>{st.label}</span>
                  </div>
                ))}
              </div>
            </>
          )}
          {now === "top" && (
            <>
              <h2>
                Top players <em>today</em>
              </h2>
              <Rows rows={top} />
            </>
          )}
          {now === "week" && (
            <>
              <h2>
                Top players <em>this week</em>
              </h2>
              <Rows rows={week} />
            </>
          )}
          {now === "site" && (
            <>
              <h2>
                Now check <em>your own</em> games
              </h2>
              <ul class="ce-points">
                <li>Every move rated, like on stream</li>
                <li>Strengths and weaknesses from all your games</li>
                <li>Training made from your own mistakes</li>
              </ul>
              <div class="ce-site">
                <img src={logoSrc()} alt="" />
                <b>{BRAND_DOMAIN}</b>
              </div>
              <p>Free, with your chess.com or Lichess name</p>
            </>
          )}
        </section>

        <div class="ce-dots" aria-hidden="true">
          {pages.map((p) => (
            <i class={p === now ? "on" : ""} key={p} />
          ))}
        </div>
        {demo && <div class="cp-offline ce-demo">Example data</div>}
      </div>
    </div>
  );
}
