// EndGameKing "Chat vs Bot": reads the chat of a TikTok LIVE and passes it to
// the board page through the room code shown on endgameking.com/#/stream.
// Run: node tiktok-bridge.mjs <tiktok-name> <room> <supabase-url> <key>
// Lines typed into this window go to the board as votes from "host".
//
// Reading only: nothing is ever sent to TikTok. The chat is read with the
// unofficial tiktok-live-connector package (AGPL-3.0, installed by npm, not
// part of the EndGameKing web app); TikTok does not offer an official way.
import { createInterface } from "node:readline";
import { createClient } from "@supabase/supabase-js";
import { ControlEvent, TikTokLiveConnection, WebcastEvent } from "tiktok-live-connector";

// tiktok-live-connector 2.x hands over TikTok's raw messages (content, user.displayId,
// total as text); 1.x used comment, user.uniqueId and totalLikeCount. Both are read.
const handle = (u) => u?.displayId || u?.uniqueId || u?.id || "";
export function readChat(d) {
  const text = String(d?.content ?? d?.comment ?? "").slice(0, 200).trim();
  const user = handle(d?.user);
  return user && text ? { user, name: d.user.nickname || user, text } : null;
}
export function readLikes(d) {
  const total = Number(d?.total ?? d?.totalLikeCount);
  return Number.isFinite(total) && total > 0 ? total : null;
}

if (process.argv[2] === "--selftest") {
  const { deepStrictEqual: eq } = await import("node:assert");
  eq(readChat({ content: "e4", user: { displayId: "max_1", nickname: "Max", id: "7" } }), { user: "max_1", name: "Max", text: "e4" });
  eq(readChat({ comment: "Nf3", user: { uniqueId: "old" } }), { user: "old", name: "old", text: "Nf3" });
  eq(readChat({ content: "  ", user: { displayId: "a" } }), null);
  eq(readChat({ content: "e4" }), null);
  eq(readLikes({ total: "42" }), 42);
  eq(readLikes({ totalLikeCount: 5 }), 5);
  eq(readLikes({ total: "" }), null);
  console.log("selftest ok");
  process.exit(0);
}

const [name, room, url, key] = process.argv.slice(2);
if (!name || !room || !url || !key) {
  console.log("Usage: node tiktok-bridge.mjs <tiktok-name> <room> <supabase-url> <key>");
  console.log("Copy the full line from the Chat vs Bot section on endgameking.com/#/stream.");
  process.exit(1);
}

const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const ch = sb.channel(`chatplay:${room}`, { config: { broadcast: { self: false } } });
let joined = false;
ch.subscribe((status) => {
  joined = status === "SUBSCRIBED";
  console.log(joined ? `Board room ${room}: connected` : `Board room ${room}: ${status}`);
});
const send = (ev) => {
  if (!joined) {
    if (ev.type === "chat") console.log(`Board room not connected: "${ev.chat.text}" from ${ev.chat.user} was not passed on.`);
    return;
  }
  ch.send({ type: "broadcast", event: "ev", payload: ev })
    .then((r) => r !== "ok" && ev.type === "chat" && console.log(`Board room: sending failed (${r}).`))
    .catch((err) => console.log(`Board room: sending failed (${err?.message ?? err}).`));
};

// Never stop the show for one bad message or network hiccup: log it and keep reading.
process.on("unhandledRejection", (err) => console.log(`Error (keeps running): ${err?.message ?? err}`));
process.on("uncaughtException", (err) => console.log(`Error (keeps running): ${err?.message ?? err}`));

const tiktok = new TikTokLiveConnection(name);
let live = false;
let wait = 15_000;
let timer = null;

async function connect() {
  clearTimeout(timer);
  try {
    const state = await tiktok.connect();
    live = true;
    wait = 15_000;
    console.log(`TikTok @${name.replace(/^@/, "")}: reading chat (room ${state.roomId})`);
  } catch (err) {
    live = false;
    console.log(`TikTok: not connected (${err?.constructor?.name ?? "error"}: ${err?.message ?? err}). Next try in ${wait / 1000} s.`);
    timer = setTimeout(connect, wait);
    // Waits longer each time, so a stream that has not started yet does not hit rate limits.
    wait = Math.min(wait * 2, 120_000);
  }
}

tiktok.on(WebcastEvent.CHAT, (d) => {
  const c = readChat(d);
  if (!c) return;
  // How long TikTok took to hand the line over (its send time vs now); our own path to the board adds well under a second.
  let t = Number(d.common?.createTime);
  if (t > 0 && t < 1e12) t *= 1000;
  const lag = t > 0 ? ` (TikTok +${Math.max(0, (Date.now() - t) / 1000).toFixed(1)} s)` : "";
  console.log(`Chat ${c.user}: ${c.text}${lag}`);
  send({ type: "chat", chat: c });
});
tiktok.on(WebcastEvent.LIKE, (d) => {
  const total = readLikes(d);
  if (total !== null) send({ type: "likes", total });
});
tiktok.on(WebcastEvent.FOLLOW, (d) => {
  const n = d.user?.nickname || handle(d.user);
  if (n) send({ type: "follow", name: n });
});
// Connect failures are logged by connect(); this reports errors while reading a running LIVE.
tiktok.on(ControlEvent.ERROR, (e) => live && console.log(`TikTok error: ${e?.exception?.message ?? e?.info ?? e}`));
tiktok.on(ControlEvent.DISCONNECTED, () => {
  if (!live) return;
  live = false;
  console.log(`TikTok: disconnected. Next try in ${wait / 1000} s.`);
  timer = setTimeout(connect, wait);
});
tiktok.on(WebcastEvent.STREAM_END, () => console.log("TikTok: the LIVE has ended."));

// Tells the board that the bridge runs (the board shows a hint when it stops).
setInterval(() => send({ type: "bridge", on: live }), 10_000);

createInterface({ input: process.stdin }).on("line", (line) => {
  const text = line.trim();
  if (text) send({ type: "chat", chat: { user: "host", name: "Host", text } });
});

void connect();
