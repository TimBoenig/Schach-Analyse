// EndGameKing "Chat vs Bot": reads the chat of a TikTok LIVE and passes it to
// the board page through the room code shown on endgameking.com/#/stream,
// together with likes, follows and gifts (gifts set off an effect on the board).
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

// Gifts (2.x: d.gift.{name,diamondCount,type}; 1.x: d.giftDetails.{giftName,diamondCount,giftType}).
// A combo gift (type 1, e.g. Rose) sends one message per tap while the streak runs, with a growing
// repeatCount, and a last one with repeatEnd set: only that last one counts. Other gifts come once.
// Returns null while a streak still runs, for old messages TikTok replays after a reconnect, or junk.
export function readGift(d, now = Date.now()) {
  const g = d?.gift ?? d?.giftDetails ?? {};
  const combo = Number(g.type ?? g.giftType) === 1;
  if (combo && !Number(d?.repeatEnd)) return null;
  let t = Number(d?.common?.createTime);
  if (t > 0 && t < 1e12) t *= 1000;
  if (t > 0 && now - t > 60_000) return null;
  const user = handle(d?.user);
  const count = Math.max(1, Math.floor(Number(d?.repeatCount) || 1));
  const each = Number(g.diamondCount);
  if (!user || !(each > 0)) return null;
  const id = String(d?.common?.msgId || `${user}:${d?.groupId ?? ""}:${d?.giftId ?? g.id ?? ""}:${count}`);
  return { id, user, name: d.user.nickname || user, gift: String(g.name || g.giftName || "Gift").slice(0, 40), count, diamonds: each * count };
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
  const rose = (end, n) => ({ common: { msgId: `m${n}` }, user: { displayId: "anna", nickname: "Anna" }, repeatCount: n, repeatEnd: end, gift: { name: "Rose", diamondCount: 1, type: 1 } });
  eq(readGift(rose(0, 3)), null);
  eq(readGift(rose(1, 5)), { id: "m5", user: "anna", name: "Anna", gift: "Rose", count: 5, diamonds: 5 });
  eq(readGift({ common: { msgId: "u1", createTime: "1700000000000" }, user: { displayId: "b" }, repeatCount: 1, repeatEnd: 0, gift: { name: "Universe", diamondCount: 44999, type: 2 } }, 1700000005000), { id: "u1", user: "b", name: "b", gift: "Universe", count: 1, diamonds: 44999 });
  eq(readGift({ common: { msgId: "old", createTime: "1700000000" }, user: { displayId: "b" }, gift: { name: "Lion", diamondCount: 29999, type: 2 } }, 1700000000000 + 120_000), null);
  eq(readGift({ user: { uniqueId: "c" }, giftId: 5655, repeatCount: 2, repeatEnd: true, giftDetails: { giftName: "Rose", diamondCount: 1, giftType: 1 } }), { id: "c::5655:2", user: "c", name: "c", gift: "Rose", count: 2, diamonds: 2 });
  eq(readGift({ user: { displayId: "d" }, gift: { name: "X" } }), null);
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
const giftsSeen = new Set();
tiktok.on(WebcastEvent.GIFT, (d) => {
  const g = readGift(d);
  if (!g || giftsSeen.has(g.id)) return;
  giftsSeen.add(g.id);
  if (giftsSeen.size > 5000) giftsSeen.clear();
  console.log(`Gift ${g.name}: ${g.count}x ${g.gift} (${g.diamonds} diamonds)`);
  send({ type: "gift", ...g });
});
tiktok.on(WebcastEvent.FOLLOW, (d) => {
  const n = d.user?.nickname || handle(d.user);
  // The handle lets the board give this follower's votes their boost.
  if (n) send({ type: "follow", name: n, user: String(handle(d.user)) });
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
