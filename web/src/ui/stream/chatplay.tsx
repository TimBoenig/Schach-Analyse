// "Chat vs Bot" for a TikTok LIVE: a portrait (1080 x 1920) board where the chat
// votes on its moves and climbs a ladder of bots. #/stream/chatplay?room=… runs the
// show (browser source on a PC, or a phone browser while sharing the screen);
// #/stream/chatplay-input?room=… is the page where a helper types moves by hand.
// Text is English: viewers read it.
import { Chess } from "chess.js";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";

import { listenRoom, relayAvailable, roomSender, validRoom, type RelayEvent } from "../../app/chatRelay";
import { BRAND_DOMAIN } from "../../brand";
import { botById } from "../../domain/bots/roster";
import { boostText, CALL_WEIGHT, exampleMoves, FOLLOW_MOVES, firstGift, giftTier, LADDER, queueGift, RESIGN, screenName, VERDICT_TEXT, type Gift } from "../../domain/chatPlay";
import { Board, type Arrow } from "../Board";
import { badgeFor, CLASS_COLOR } from "../labels";
import { startChatGame, type ChatView } from "./chatGame";
import { playSfx } from "./chatSound";
import { useChatVoice } from "./chatVoice";
import { logoSrc } from "./parts";

const PIECE_FILE = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" } as const;
/** How long the round intro covers the stage. */
const INTRO_MS = 3600;
// How long each gift tier holds the screen; gifts play one after another.
const GIFT_MS = [0, 2500, 3000, 4000, 6500, 9000];
const GIFT_SFX = [null, "pop", "good", "leader", "win", "win"] as const;
const W = 1080;
const H = 1920;
/** Like goals in order; reaching one shows the evaluation bar for the rest of the stream. */
/** How long each table of the points card stays before the next one. */
const BOARD_PAGE_MS = 8000;
const LIKE_GOALS = [500, 1000, 2500, 5000, 10000, 25000, 50000, 100000];

export function useFitPortrait(): number {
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
  return { room: validRoom(room) ? room : "", windowMs: (Number.isFinite(secs) && secs >= 8 && secs <= 90 ? Math.round(secs) : 30) * 1000, demo: q.get("demo") === "1" };
}

/** The vote bars show moves the way viewers type them. */
function san(fen: string, uci: string): string {
  if (uci === RESIGN) return "Resign";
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
  const [follow, setFollow] = useState<{ name: string; id: number; boost: boolean } | null>(null);
  const [evalOn, setEvalOn] = useState(false);
  const [intro, setIntro] = useState<number | null>(null);
  const [gifts, setGifts] = useState<Gift[]>([]);
  const seenGifts = useRef(new Set<string>());
  const giftsPlayed = useRef(0);
  const [crown, setCrown] = useState<{ name: string; id: number } | null>(null);
  const [page, setPage] = useState(0);
  const game = useRef<ReturnType<typeof startChatGame> | null>(null);
  const voiceBlocked = useChatVoice(view, query);

  useEffect(() => {
    document.title = "Chat vs Bot";
    const g = startChatGame({ windowMs: cfg.windowMs, demo: cfg.demo, onChange: setView });
    game.current = g;
    const onEvent = (e: RelayEvent) => {
      if (e.type === "chat") g.chat(String(e.chat.user).slice(0, 40), String(e.chat.name ?? e.chat.user).slice(0, 40), String(e.chat.text).slice(0, 200));
      else if (e.type === "likes" && Number.isFinite(e.total)) {
        setLikes((l) => Math.max(l, e.total));
        g.likes(e.total);
      }
      else if (e.type === "follow") {
        const name = screenName(String(e.name));
        // The boost needs the handle that chat votes carry; an older bridge sends only the name.
        const boost = e.user ? g.follow(e.user, name ?? e.user) : false;
        if (name) setFollow({ name, id: Date.now(), boost });
      } else if (e.type === "gift") {
        const name = screenName(e.name);
        if (!name || !firstGift(seenGifts.current, e.id)) return;
        // The boost: this viewer's votes weigh more (cast votes stay as they are), big gifts show the best moves.
        g.gift(e.user, name, e.diamonds);
        const { type: _t, ...gift } = e;
        setGifts((q) => queueGift(q, { ...gift, name, gift: screenName(e.gift) ?? "Gift" }));
      } else if (e.type === "bridge") setBridge({ on: Boolean(e.on), at: Date.now() });
    };
    const stopRoom = cfg.room ? listenRoom(cfg.room, onEvent, setOnline) : () => undefined;
    const stopDemo = cfg.demo ? startDemoChat(g, onEvent) : () => undefined;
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

  const gift = gifts[0];
  useEffect(() => {
    if (!gift) return;
    giftsPlayed.current++;
    const sfx = GIFT_SFX[giftTier(gift.diamonds)];
    if (sfx) playSfx(sfx);
    const id = window.setTimeout(() => setGifts((q) => q.slice(1)), GIFT_MS[giftTier(gift.diamonds)]);
    return () => window.clearTimeout(id);
  }, [gift]);
  const tier = gift ? giftTier(gift.diamonds) : 0;
  useEffect(() => {
    const id = window.setInterval(() => setPage((p) => p + 1), BOARD_PAGE_MS);
    return () => window.clearInterval(id);
  }, []);
  const newLeader = view?.newLeader ?? null;
  useEffect(() => {
    if (!newLeader) return;
    setCrown(newLeader);
    const id = window.setTimeout(() => setCrown(null), 4500);
    return () => window.clearTimeout(id);
  }, [newLeader?.id]);

  const goal = LIKE_GOALS.find((g) => g > likes) ?? LIKE_GOALS[LIKE_GOALS.length - 1];
  useEffect(() => {
    if (likes >= LIKE_GOALS[0]) setEvalOn(true);
  }, [likes]);

  // The board shows from the chat's side.
  const flip = view?.chatColor === "black";
  const sight = view?.phase === "vote" ? view.boosts.sight : null;
  // A gifted engine view replaces the vote arrows with the engine's top 3.
  const arrows: Arrow[] = sight?.moves.length
    ? sight.moves.map((m, i) => ({ from: m.uci.slice(0, 2), to: m.uci.slice(2, 4), kind: (["best", "engine2", "hint"] as const)[i] }))
    : view && view.phase === "vote"
      ? view.votes.filter((v) => v.uci !== RESIGN).slice(0, 3).map((v, i) => ({ from: v.uci.slice(0, 2), to: v.uci.slice(2, 4), kind: (["best", "hint", "engine2"] as const)[i] })) : [];
  // The bridge on the PC reports every 10 s; silence or "not connected to TikTok" shows a hint for the streamer.
  // The verdict badge sits on the chat's move until the bot answers; the stamp plays once per chat move.
  const verdict = view?.verdict && view.verdict.ply >= view.sans.length - 2 ? view.verdict : null;
  const bridgeDown = bridge !== null && (!bridge.on || Date.now() - bridge.at > 35_000);

  // A round intro (versus card and countdown) plays whenever a new game starts, and once on load.
  const round = view ? view.record.w + view.record.l + view.record.d + 1 : 0;
  useEffect(() => {
    if (!round) return;
    setIntro(round);
    const id = window.setTimeout(() => setIntro(null), INTRO_MS);
    return () => window.clearTimeout(id);
  }, [round]);

  const spec = view ? botById(LADDER[view.level]) : undefined;
  const secs = view ? Math.ceil(view.left / 1000) : 0;
  const hot = view?.phase === "vote" && view.left < 5000;

  // Layout follows TikTok's LIVE screen on a phone: the top ~270 px (profile, rankings), the
  // bottom ~700 px (comments, buttons) and ~100 px at each side (cropped on tall phones) are
  // covered, so everything viewers must read sits in the band between y 270 and 1200.
  // Tim checked (2026-12-13) that the band from y 150 stays clear on his phone, so the HUD starts there.
  return (
    <div class="st-root cp-root">
      <div class="cp-stage" style={{ transform: `scale(${scale})`, left: `${(window.innerWidth - W * scale) / 2}px` }}>
        <div class="st-bg" aria-hidden="true">
          <div class="glow a" />
          <div class="glow b" />
        </div>
        <div class="cp-rays" aria-hidden="true" />
        {!view ? (
          <div class="cp-loading">Setting up the board</div>
        ) : (
          <>
            <header class="cp-hud">
              <div class="cp-side chat">
                <span class="cp-face chat" aria-hidden="true">
                  <i style={{ backgroundImage: `url(/pieces/${view.chatColor}-king.svg)` }} />
                </span>
                <div>
                  <b>CHAT</b>
                  <small>
                    {/* The chat's points this game: grows (and pops) with every good chat move. */}
                    <em class="cp-pts" key={view.chatPts}>
                      {view.chatPts} PTS
                    </em>{" "}
                    {view.record.w}W {view.record.l}L{view.record.d ? ` ${view.record.d}D` : ""}
                  </small>
                </div>
              </div>
              <div class={`cp-ring${hot ? " hot" : ""}${view.phase === "vote" && !view.result ? "" : " idle"}`} style={{ "--p": view.phase === "vote" ? String(Math.min(1, view.left / view.windowMs)) : "0" }}>
                <b>{view.phase === "vote" && !view.result ? secs : "VS"}</b>
              </div>
              <div class="cp-side bot" style={{ "--h": String(spec?.hue ?? 330) }}>
                <div>
                  <b>{view.botName}</b>
                  <small>
                    {view.level + 1}/{LADDER.length} · {view.botElo !== null ? `Elo ${view.botElo}` : "Max"}
                  </small>
                </div>
                <span class={`cp-face bot${view.phase === "bot" ? " live" : ""}`} aria-hidden="true">
                  <i style={{ backgroundImage: `url(/pieces/black-${PIECE_FILE[spec?.glyph ?? "k"]}.svg)` }} />
                </span>
              </div>
            </header>
            {/* For viewers who swipe in: what to do, in one glance; the second line is what happens right now. */}
            <section class={`cp-call ${view.phase}`}>
              <h2>
                TYPE YOUR MOVE IN THE <em>CHAT</em>
              </h2>
              {view.result ? (
                <p>Next game starts in a moment</p>
              ) : view.phase === "vote" ? (
                view.votes.length === 0 ? (
                  <p>
                    Try <b>{exampleMoves(view.fen)[0]}</b> · good moves win points
                  </p>
                ) : (
                  <p class="cp-chips">
                    {view.votes.slice(0, 3).map((v, i) => (
                      <span class={`cp-chip v${i}`} key={v.uci}>
                        {san(view.fen, v.uci)}
                        <em>{v.count >= CALL_WEIGHT ? "CALLED" : v.count}</em>
                      </span>
                    ))}
                  </p>
                )
              ) : (
                <p key={view.sans.length}>
                  {view.hero ? (
                    <>
                      {view.hero.assisted ? "Lucena played" : "Chat played"} <b>{view.hero.san}</b>
                      {view.hero.caller ? ` · called by ${view.hero.caller}` : !view.hero.assisted && ` · ${view.hero.count} ${view.hero.count === 1 ? "vote" : "votes"}`} ·{" "}
                    </>
                  ) : null}
                  {view.botName} is thinking<span class="cp-dots" />
                </p>
              )}
            </section>

            {/* Two equal shake animations, swapped per gift, so back-to-back gifts shake again. */}
            <div class="cp-board" style={tier >= 2 ? { animation: `cp-shake-${giftsPlayed.current % 2} ${tier === 2 ? 0.5 : 0.8}s ease-out ${tier >= 4 ? tier - 1 : 1}` } : undefined}>
              {evalOn && view.chatWp !== null && !view.result && (
                <div class="cp-evalv" aria-hidden="true">
                  <i style={{ height: `${Math.round(view.chatWp * 100)}%` }} />
                  <b>{Math.round(view.chatWp * 100)}</b>
                </div>
              )}
              <Board fen={view.fen} flipped={flip} lastMove={view.lastMove} arrows={arrows} badge={verdict && verdict.ply === view.sans.length - 1 ? verdict.cls : undefined} />
              {view.say && !view.result && (
                <div class="cp-say" key={view.say} style={{ "--h": String(spec?.hue ?? 330) }}>
                  {view.say}
                </div>
              )}
              {verdict && !view.result && (
                <div class="cp-stamp" key={verdict.ply} style={{ "--vc": CLASS_COLOR[verdict.cls] ?? "var(--accent)" }}>
                  {badgeFor(verdict.cls) && <img src={badgeFor(verdict.cls)!} alt="" />}
                  <span>{VERDICT_TEXT[verdict.cls]}</span>
                  {verdict.pts ? (
                    <small>
                      +{verdict.pts} PTS{verdict.who?.length ? ` ${verdict.who.join(", ")}` : ""}
                    </small>
                  ) : null}
                </div>
              )}
              {view.result && (
                <div class={`cp-result${view.result.chatWon ? " won" : view.result.chatWon === false ? " lost" : ""}`}>
                  <h2>{view.result.chatWon ? "CHAT WINS" : view.result.chatWon === false ? "BOT WINS" : "DRAW"}</h2>
                  <p>{view.result.text}</p>
                  <div class="cp-stats">
                    {view.result.stats.map((st, i) => (
                      <div class="cp-stat" key={st.label} style={{ "--i": i }}>
                        <b>{st.value}</b>
                        <span>{st.label}</span>
                      </div>
                    ))}
                  </div>
                  {view.result.mvp.length > 0 && (
                    <p class="cp-mvp">
                      MVP <b>{view.result.mvp[0].name}</b> <em>{view.result.mvp[0].pts} pts</em>
                      {view.result.mvp.length > 1 && <small>{view.result.mvp.slice(1).map((l, i) => `${i + 2}. ${l.name} ${l.pts}`).join("   ")}</small>}
                    </p>
                  )}
                  <p class="cp-site">
                    Your own games rated like this, free: <b>endgameking.com</b>
                  </p>
                  <p class="cp-next">
                    Next opponent: <b>{view.result.next}</b>
                  </p>
                </div>
              )}
            </div>

            {/* Five places, always shown, so a new viewer sees there is a ranking to get on. The card
                takes turns with the stream, week and regulars tables once they have names. */}
            {(() => {
              const tables = [
                { title: "TOP CHAT", rows: view.leaders, unit: "pts" },
                { title: "THIS STREAM", rows: view.stream, unit: "pts" },
                { title: "THIS WEEK", rows: view.week, unit: "pts" },
                { title: "REGULARS", rows: view.regulars, unit: "streams" },
                { title: "TOP SUPPORTERS", rows: view.gifters, unit: "coins" },
              ].filter((t, i) => i === 0 || t.rows.length > 0);
              const tb = tables[page % tables.length];
              return (
                <div class="cp-lb" key={tb.title}>
                  <span class="cp-lb-title">
                    {tb.title}
                    {view.boosts.caller ? (
                      <em class="cp-boost sight">
                        {view.boosts.caller.by} calls the next {view.boosts.caller.left === 1 ? "move" : `${view.boosts.caller.left} moves`}
                      </em>
                    ) : view.boosts.sight ? (
                      <em class="cp-boost sight">
                        Best moves shown: {view.boosts.sight.left} more, from {view.boosts.sight.by}
                      </em>
                    ) : view.boosts.voters.length > 0 ? (
                      <em class="cp-boost">Boosted: {view.boosts.voters.join(", ")}</em>
                    ) : (
                      <em class="cp-boost">Best +2 · Great +3 · Brilliant +5</em>
                    )}
                  </span>
                  {[0, 1, 2, 3, 4].map((i) => {
                    const l = tb.rows[i];
                    return (
                      <span class={`cp-lb-row r${i}${l ? "" : " open"}`} key={i}>
                        <i>{i + 1}</i>
                        <b>{l?.name ?? (i === tb.rows.length ? "Your name here" : "-")}</b>
                        <em>{l ? `${l.pts} ${tb.unit}` : ""}</em>
                      </span>
                    );
                  })}
                </div>
              );
            })()}

            {intro !== null && !view.result && (
              <div class="cp-intro" key={intro} style={{ "--h": String(spec?.hue ?? 330) }} aria-hidden="true">
                <div class="cp-intro-side chat">
                  <span class="cp-face chat">
                    <i style={{ backgroundImage: `url(/pieces/${view.chatColor}-king.svg)` }} />
                  </span>
                  <b>CHAT</b>
                </div>
                <div class="cp-intro-vs">VS</div>
                <div class="cp-intro-side bot">
                  <span class="cp-face bot">
                    <i style={{ backgroundImage: `url(/pieces/black-${PIECE_FILE[spec?.glyph ?? "k"]}.svg)` }} />
                  </span>
                  <b>{view.botName}</b>
                </div>
                <p class="cp-intro-round">
                  ROUND {intro} · BOT {view.level + 1} OF {LADDER.length}
                </p>
                <div class="cp-intro-count">
                  <i>3</i>
                  <i>2</i>
                  <i>1</i>
                  <i>GO!</i>
                </div>
              </div>
            )}

            {gift && (
              <div class={`cp-gift t${tier}`} key={gift.id} aria-hidden="true">
                {tier >= 3 && <div class="cp-gift-flash" />}
                {tier >= 4 &&
                  Array.from({ length: tier === 5 ? 48 : 28 }, (_, i) => (
                    <i
                      key={i}
                      class="cp-gift-rain"
                      style={{
                        left: `${(i * 37) % 100}%`,
                        animationDelay: `${((i * 7) % 20) / 10}s`,
                        backgroundImage: `url(/pieces/${i % 2 ? "white" : "black"}-${Object.values(PIECE_FILE)[i % 6]}.svg)`,
                      }}
                    />
                  ))}
                {/* The biggest gifts take the whole stage for a moment: giant king and the sender's name. */}
                {tier === 5 && (
                  <div class="cp-throne">
                    <i style={{ backgroundImage: `url(/pieces/${view.chatColor}-king.svg)` }} />
                    <b>{gift.name}</b>
                    <span>RULES THE BOARD</span>
                  </div>
                )}
                <div class="cp-gift-card">
                  <span>
                    <b>{gift.name}</b> sent {gift.count > 1 ? `${gift.count}x ` : ""}
                    {gift.gift}
                  </span>
                  <small>{boostText(gift.diamonds)}</small>
                </div>
              </div>
            )}

            {crown && !follow && (
              <div class="cp-follow cp-crown" key={crown.id}>
                <b>{crown.name}</b> takes #1 of the stream
              </div>
            )}

            {follow && (
              <div class="cp-follow" key={follow.id}>
                <b>{follow.name}</b> {follow.boost ? `followed · vote counts 3x for ${FOLLOW_MOVES} move` : "joined the team"}
              </div>
            )}

            {/* What a follow, a Rose and a big gift give, always in view under the table, so viewers know before they act. */}
            <div class="cp-perks">
              <span>
                <b>FOLLOW</b> = 3x vote
              </span>
              <span class="rose">
                <b>ROSE</b> = 3x + best moves
              </span>
              <span class="big">
                <b>1,000+ COINS</b> = you call the next move
              </span>
            </div>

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

            {(online === false || bridgeDown) && <div class="cp-offline">{online === false ? "Chat reconnecting" : "Waiting for the TikTok chat"}</div>}
            {voiceBlocked && <div class="cp-offline">Click the board once to turn on the sound</div>}
            {!cfg.room && !cfg.demo && <div class="cp-offline">No room code: open this page from the stream setup</div>}
          </>
        )}
      </div>
    </div>
  );
}

const DEMO_NAMES = ["knightrider", "pawnstorm", "queenie", "rookie_42", "castle_king", "blitzfan", "endgamer", "e4_enjoyer", "gambit_guy", "tactics_tom", "chesslover", "mate_in_2"];

/** Fake chat for the preview: a dozen viewers vote, mostly for the first of three candidate moves. */
const DEMO_GIFTS: [string, number][] = [["Rose", 1], ["Doughnut", 30], ["Corgi", 299], ["Fireworks", 1088], ["Universe", 44999]];

function startDemoChat(g: { chat: (user: string, name: string, text: string) => void; fen: () => string }, onEvent: (e: RelayEvent) => void): () => void {
  let fen = "";
  let tick = 0;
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
    // Every ~11 s a demo gift, cycling through the five tiers.
    if (tick % 12 === 6) onEvent({ type: "follow", user: `demo${n}`, name: DEMO_NAMES[n] });
    if (++tick % 12 === 0) {
      const [gift, diamonds] = DEMO_GIFTS[(tick / 12) % DEMO_GIFTS.length];
      onEvent({ type: "gift", id: `demo-${tick}`, user: `demo${n}`, name: DEMO_NAMES[n], gift, count: 1, diamonds });
    }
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
