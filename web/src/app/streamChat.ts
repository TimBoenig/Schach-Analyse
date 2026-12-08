// Connects the stream overlay to a Twitch channel's chat: anonymous, read only
// (the "justinfan" guest login Twitch offers for exactly this). Reconnects by
// itself, because a stream runs for hours.
import { parseIrcLine, validChannel, type ChatEvent } from "../domain/streamChat";

const URL = "wss://irc-ws.chat.twitch.tv:443";

export function startTwitchChat(channel: string, onEvent: (e: ChatEvent) => void): () => void {
  if (!validChannel(channel)) return () => undefined;
  let ws: WebSocket | null = null;
  let timer = 0;
  let dead = false;
  let wait = 2000;
  const connect = () => {
    ws = new WebSocket(URL);
    ws.onopen = () => {
      wait = 2000;
      ws?.send("CAP REQ :twitch.tv/tags twitch.tv/commands");
      ws?.send("PASS SCHMOOPIIE");
      ws?.send(`NICK justinfan${Math.floor(10000 + Math.random() * 80000)}`);
      ws?.send(`JOIN #${channel.toLowerCase()}`);
    };
    ws.onmessage = (ev) => {
      for (const line of String(ev.data).split("\r\n")) {
        if (!line) continue;
        const e = parseIrcLine(line);
        if (e?.type === "ping") ws?.send("PONG :tmi.twitch.tv");
        else if (e) onEvent(e);
      }
    };
    ws.onclose = () => {
      if (dead) return;
      timer = window.setTimeout(connect, wait);
      wait = Math.min(wait * 2, 30_000);
    };
    ws.onerror = () => ws?.close();
  };
  connect();
  return () => {
    dead = true;
    window.clearTimeout(timer);
    ws?.close();
  };
}
