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
  if (joined) void ch.send({ type: "broadcast", event: "ev", payload: ev });
};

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
  const text = String(d.comment ?? "").slice(0, 200);
  const user = d.user?.uniqueId;
  if (!user || !text) return;
  send({ type: "chat", chat: { user, name: d.user?.nickname || user, text } });
});
tiktok.on(WebcastEvent.LIKE, (d) => {
  if (typeof d.totalLikeCount === "number") send({ type: "likes", total: d.totalLikeCount });
});
tiktok.on(WebcastEvent.FOLLOW, (d) => {
  const n = d.user?.nickname || d.user?.uniqueId;
  if (n) send({ type: "follow", name: n });
});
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
