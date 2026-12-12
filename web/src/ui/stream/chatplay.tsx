// "Chat vs Bot" for a TikTok LIVE: a portrait (1080 x 1920) board where the chat
// votes on its moves and climbs a ladder of bots. #/stream/chatplay?room=… runs the
// show (browser source on a PC, or a phone browser while sharing the screen);
// #/stream/chatplay-input?room=… is the page where a helper types moves by hand.
// Text is English: viewers read it.
import { Chess } from "chess.js";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";

import { listenRoom, relayAvailable, roomSender, validRoom, type RelayEvent } from "../../app/chatRelay";
import { BRAND_DOMAIN } from "../../brand";
import { LADDER, screenName, VERDICT_TEXT } from "../../domain/chatPlay";
import { Board, type Arrow } from "../Board";
import { badgeFor, CLASS_COLOR } from "../labels";
import { startChatGame, type ChatView } from "./chatGame";
import { useChatVoice } from "./chatVoice";
import { logoSrc } from "./parts";

const W = 1080;
const H = 1920;
/** Like goals in order; reaching one shows the evaluation bar for the rest of the stream. */
const LIKE_GOALS = [500, 1000, 2500, 5000, 10000, 25000, 50000, 100000];

function useFitPortrait(): number {
  const calc = () => Math.min(window.innerWidth / W, window.innerHeight / H);
  const [s, setS] = useState(calc);
  useEffect(() => {
    const on = () => setS(calc());
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return s;
}

export interface ChatPlayConfig {
  room: string;
  windowMs: number;
  demo: boolean;
}

export function parseChatPlayQuery(query: string): ChatPlayConfig {
  const q = new URLSearchParams(query.replace(/^\?/, ""));
  const room = (q.get("room") ?? "").toLowerCase();
  const secs = Number(q.get("secs"));
  return { room: validRoom(room) ? room : "", windowMs: (Number.isFinite(secs) && secs >= 8 && secs <= 90 ? Math.round(secs) : 20) * 1000, demo: q.get("demo") === "1" };
}

/** The vote bars show moves the way viewers type them. */
function san(fen: string, uci: string): string {
  try {
    return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san;
  } catch {
    return uci;
  }
}

export function ChatPlay({ query }: { query: string }) {
  const cfg = useMemo(() => parseChatPlayQuery(query), [query]);
  const scale = useFitPortrait();
  const [view, setView] = useState<ChatView | null>(null);
  const [online, setOnline] = useState<boolean | null>(null);
  const [bridge, setBridge] = useState<{ on: boolean; at: number } | null>(null);
  const [likes, setLikes] = useState(0);
  const [follow, setFollow] = useState<{ name: string; id: number } | null>(null);
  const [evalOn, setEvalOn] = useState(false);
  const game = useRef<ReturnType<typeof startChatGame> | null>(null);
  const voiceBlocked = useChatVoice(view, query);

  useEffect(() => {
    document.title = "Chat vs Bot";
    const g = startChatGame({ windowMs: cfg.windowMs, onChange: setView });
    game.current = g;
    const onEvent = (e: RelayEvent) => {
      if (e.type === "chat") g.chat(String(e.chat.user).slice(0, 40), String(e.chat.name ?? e.chat.user).slice(0, 40), String(e.chat.text).slice(0, 200));
      else if (e.type === "likes" && Number.isFinite(e.total)) setLikes((l) => Math.max(l, e.total));
      else if (e.type === "follow") {
        const name = screenName(String(e.name));
        if (name) setFollow({ name, id: Date.now() });
      } else if (e.type === "bridge") setBridge({ on: Boolean(e.on), at: Date.now() });
    };
    const stopRoom = cfg.room ? listenRoom(cfg.room, onEvent, setOnline) : () => undefined;
    const stopDemo = cfg.demo ? startDemoChat(g) : () => undefined;
    // Ctrl+Shift+R starts the ladder from the first bot again (for the streamer, not the viewers).
    const onKey = (ev: KeyboardEvent) => {
      if (ev.ctrlKey && ev.shiftKey && ev.key.toLowerCase() === "r") {
        ev.preventDefault();
        g.reset();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      stopRoom();
      stopDemo();
      g.stop();
      window.removeEventListener("keydown", onKey);
    };
  }, [cfg]);

  useEffect(() => {
    if (!follow) return;
    const id = window.setTimeout(() => setFollow(null), 4500);
    return () => window.clearTimeout(id);
  }, [follow]);

  const goal = LIKE_GOALS.find((g) => g > likes) ?? LIKE_GOALS[LIKE_GOALS.length - 1];
  useEffect(() => {
    if (likes >= LIKE_GOALS[0]) setEvalOn(true);
  }, [likes]);

  // The board shows from the chat's side.
  const flip = view?.chatColor === "black";
  const arrows: Arrow[] = view && view.phase === "vote" ? view.votes.slice(0, 3).map((v, i) => ({ from: v.uci.slice(0, 2), to: v.uci.slice(2, 4), kind: (["best", "hint", "engine2"] as const)[i] })) : [];
  const maxVotes = Math.max(1, ...(view?.votes.map((v) => v.count) ?? [1]));
  // The bridge on the PC reports every 10 s; silence or "not connected to TikTok" shows a hint for the streamer.
  // The verdict badge sits on the chat's move until the bot answers; the stamp plays once per chat move.
  const verdict = view?.verdict && view.verdict.ply >= view.sans.length - 2 ? view.verdict : null;
  const bridgeDown = bridge !== null && (!bridge.on || Date.now() - bridge.at > 35_000);

  return (
    <div class="st-root cp-root">
      <div class="cp-stage" style={{ transform: `scale(${scale})`, left: `${(window.innerWidth - W * scale) / 2}px` }}>
        <div class="st-bg" aria-hidden="true">
          <div class="glow a" />
          <div class="glow b" />
        </div>
        {!view ? (
          <div class="cp-loading">Setting up the board</div>
        ) : (
          <>
            <header class="cp-head">
              <div class="cp-vs">
                <span class="cp-chat">CHAT</span>
                <i>vs</i>
                <span class="cp-bot">{view.botName}</span>
                {view.botElo !== null && <span class="cp-elo">~{view.botElo}</span>}
              </div>
              <div class="cp-ladder">
                {LADDER.map((_, i) => (
                  <i key={i} class={i < view.level ? "done" : i === view.level ? "now" : ""} />
                ))}
                <b>
                  Bot {view.level + 1} of {LADDER.length}
                </b>
                <span class="cp-record">
                  {view.record.w}W {view.record.l}L {view.record.d}D
                </span>
              </div>
              <p class="cp-tag">The chat plays chess against bots. Type a move to vote!</p>
            </header>

            {view.say && (
              <div class="cp-say" key={view.say}>
                <b>{view.botName}:</b> {view.say}
              </div>
            )}

            <div class="cp-board">
              <Board fen={view.fen} flipped={flip} lastMove={view.lastMove} arrows={arrows} badge={verdict && verdict.ply === view.sans.length - 1 ? verdict.cls : undefined} />
              {verdict && !view.result && (
                <div class="cp-stamp" key={verdict.ply} style={{ "--vc": CLASS_COLOR[verdict.cls] ?? "var(--accent)" }}>
                  {badgeFor(verdict.cls) && <img src={badgeFor(verdict.cls)!} alt="" />}
                  <b>{verdict.san}</b>
                  <span>{VERDICT_TEXT[verdict.cls]}</span>
                </div>
              )}
              {view.result && (
                <div class={`cp-result${view.result.chatWon ? " won" : ""}`}>
                  <h2>{view.result.chatWon ? "CHAT WINS" : view.result.chatWon === false ? "BOT WINS" : "DRAW"}</h2>
                  <p>{view.result.text}</p>
                  {view.result.mvp.length > 0 && (
                    <div class="cp-mvp">
                      <span>Best voters</span>
                      {view.result.mvp.map((n, i) => (
                        <b key={n}>
                          {i + 1}. {n}
                        </b>
                      ))}
                    </div>
                  )}
                  <p class="cp-next">
                    Next opponent: <b>{view.result.next}</b>
                  </p>
                  <p class="cp-cta">{view.result.chatWon ? "Follow to see if the chat beats the next bot" : "Rematch in a few seconds. Follow so you never miss a game"}</p>
                </div>
              )}
            </div>

            {evalOn && view.chatWp !== null && !view.result && (
              <div class="cp-eval">
                <span>Chat</span>
                <div class="cp-evalbar">
                  <i style={{ width: `${Math.round(view.chatWp * 100)}%` }} />
                </div>
                <span>{Math.round(view.chatWp * 100)}%</span>
              </div>
            )}

            {!view.result && (
              <section class="cp-panel">
                {view.phase === "vote" ? (
                  <>
                    <div class="cp-timer">
                      <div class={`cp-timebar${view.left < 5000 ? " hot" : ""}`}>
                        <i style={{ width: `${Math.min(100, (view.left / view.windowMs) * 100)}%` }} />
                      </div>
                      <b class={view.left < 5000 ? "hot" : ""}>{Math.ceil(view.left / 1000)}</b>
                    </div>
                    <h3>Your move! Type it in the chat</h3>
                    {/* On hint turns the engine's top 3 take the place of the typing examples. */}
                    {!view.top?.length ? (
                      <p class="cp-how">e4 · Nf3 · Bc4 · O-O · e2e4</p>
                    ) : (
                      <div class="cp-top">
                        <span>Engine top 3</span>
                        {view.top.map((u, i) => (
                          <b key={u}>
                            {i + 1}. {san(view.fen, u)}
                          </b>
                        ))}
                      </div>
                    )}
                    <div class="cp-votes">
                      {view.votes.length === 0 && <div class="cp-novote">No votes yet. Be the first!</div>}
                      {view.votes.slice(0, 3).map((v, i) => (
                        <div class={`cp-vote v${i}`} key={v.uci}>
                          <b>{san(view.fen, v.uci)}</b>
                          <div class="cp-vbar">
                            <i style={{ width: `${(v.count / maxVotes) * 100}%` }} />
                          </div>
                          <span>{v.count}</span>
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <div class="cp-thinking">
                    {view.hero && (
                      <p class="cp-hero" key={view.sans.length}>
                        {view.hero.assisted ? (
                          <>
                            Nobody voted, so <b>Lucena</b> played <b>{view.hero.san}</b> for you
                          </>
                        ) : (
                          <>
                            Chat played <b>{view.hero.san}</b> · {view.hero.count} {view.hero.count === 1 ? "vote" : "votes"} · first: <b>{view.hero.name}</b>
                          </>
                        )}
                      </p>
                    )}
                    <h3>{view.botName} is thinking</h3>
                  </div>
                )}
              </section>
            )}

            <footer class="cp-foot">
              <div class="cp-likes">
                <span>Likes {likes.toLocaleString("en-US")}</span>
                <div class="cp-likebar">
                  <i style={{ width: `${Math.min(100, (likes / goal) * 100)}%` }} />
                </div>
                <span>{evalOn ? `Goal ${goal.toLocaleString("en-US")}` : `${goal.toLocaleString("en-US")} likes unlock the eval bar`}</span>
              </div>
              <div class="cp-site">
                <img src={logoSrc()} alt="" />
                <span>Analyse your own games free</span>
                <b>{BRAND_DOMAIN}</b>
              </div>
            </footer>

            {follow && (
              <div class="cp-follow" key={follow.id}>
                <b>{follow.name}</b> joined the team
              </div>
            )}
            {(online === false || bridgeDown) && <div class="cp-offline">{online === false ? "Chat reconnecting" : "Waiting for the TikTok chat"}</div>}
            {voiceBlocked && <div class="cp-offline">Click the board once to turn on the voice</div>}
            {!cfg.room && !cfg.demo && <div class="cp-offline">No room code: open this page from the stream setup</div>}
          </>
        )}
      </div>
    </div>
  );
}

const DEMO_NAMES = ["knightrider", "pawnstorm", "queenie", "rookie_42", "castle_king", "blitzfan", "endgamer", "e4_enjoyer", "gambit_guy", "tactics_tom", "chesslover", "mate_in_2"];

/** Fake chat for the preview: a dozen viewers vote, mostly for the first of three candidate moves. */
function startDemoChat(g: { chat: (user: string, name: string, text: string) => void; fen: () => string }): () => void {
  let fen = "";
  let picks: string[] = [];
  const id = window.setInterval(() => {
    if (g.fen() !== fen) {
      fen = g.fen();
      picks = new Chess(fen)
        .moves()
        .sort(() => Math.random() - 0.5)
        .slice(0, 3);
    }
    if (!picks.length) return;
    const n = Math.floor(Math.random() * DEMO_NAMES.length);
    g.chat(`demo${n}`, DEMO_NAMES[n], picks[Math.floor(Math.random() * Math.random() * picks.length)]);
  }, 900);
  return () => window.clearInterval(id);
}

/** Page for a helper: type a move (and optionally a viewer's name); it goes to the board as a vote. */
export function ChatInput({ query }: { query: string }) {
  const cfg = useMemo(() => parseChatPlayQuery(query), [query]);
  const [online, setOnline] = useState<boolean | null>(null);
  const [name, setName] = useState("Host");
  const [text, setText] = useState("");
  const [sent, setSent] = useState<string[]>([]);
  const sender = useRef<ReturnType<typeof roomSender> | null>(null);
  useEffect(() => {
    document.title = "Chat vs Bot input";
    if (!cfg.room) return;
    if (!relayAvailable()) setOnline(false);
    sender.current = roomSender(cfg.room, setOnline);
    return () => sender.current?.close();
  }, [cfg.room]);
  const submit = async (e: Event) => {
    e.preventDefault();
    const move = text.trim();
    if (!move || !sender.current) return;
    const who = name.trim() || "Host";
    // Each typed name is its own voter, so a helper can enter several viewers' votes.
    const ok = await sender.current.send({ type: "chat", chat: { user: `typed:${who.toLowerCase()}`, name: who, text: move } });
    setSent((s) => [`${ok ? "" : "not sent: "}${who}: ${move}`, ...s].slice(0, 8));
    if (ok) setText("");
  };
  return (
    <div class="cp-input">
      <h1>Chat vs Bot</h1>
      {!cfg.room ? (
        <p>No room code in the address. Open this page from the stream setup.</p>
      ) : (
        <>
          <p class="faint">
            Room <b>{cfg.room}</b> · {online === null ? "connecting" : online ? "connected" : "not connected"}
          </p>
          <form onSubmit={submit}>
            <label>
              <span>Name (shown as voter)</span>
              <input value={name} maxLength={20} onInput={(e) => setName(e.currentTarget.value)} />
            </label>
            <label>
              <span>Move</span>
              <input value={text} autocapitalize="off" autocorrect="off" autoFocus placeholder="e4, Nf3, O-O" maxLength={12} onInput={(e) => setText(e.currentTarget.value)} />
            </label>
            <button class="btn primary" type="submit" disabled={!online}>
              Send vote
            </button>
          </form>
          <ul>
            {sent.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
