// Chat list and alert card of the stream overlay, drawn in the site's own look.
// Data comes from Twitch chat (app/streamChat.ts); the setup page feeds sample
// traffic so both can be judged before going live.
import { useEffect, useRef, useState } from "preact/hooks";

import { startTwitchChat } from "../../app/streamChat";
import type { StreamConfig } from "../../domain/stream";
import { ALERT_TITLE, DEMO_ALERTS, DEMO_CHAT, type AlertKind, type ChatEvent, type ChatMessage, type StreamAlert } from "../../domain/streamChat";

const KEEP = 8;
export const ALERT_MS = 7000;

export interface ChatHub {
  messages: ChatMessage[];
  alert: StreamAlert | null;
  leaving: boolean;
}

let counter = 0;
const uid = () => `demo${++counter}`;

/** Messages (newest last) and the alert on screen now; alerts wait in line so none is lost. */
export function useChatHub(cfg: StreamConfig, demo: boolean, injected?: StreamAlert): ChatHub {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [alert, setAlert] = useState<StreamAlert | null>(null);
  const [leaving, setLeaving] = useState(false);
  const queue = useRef<StreamAlert[]>([]);
  const busy = useRef(false);

  const next = () => {
    const a = queue.current.shift();
    if (!a) {
      busy.current = false;
      return;
    }
    busy.current = true;
    setLeaving(false);
    setAlert(a);
    window.setTimeout(() => setLeaving(true), ALERT_MS - 600);
    window.setTimeout(() => {
      setAlert(null);
      next();
    }, ALERT_MS);
  };
  const push = (a: StreamAlert) => {
    queue.current.push(a);
    if (!busy.current) next();
  };
  const onEvent = (e: ChatEvent) => {
    if (e.type === "chat") setMessages((m) => [...m.slice(-(KEEP - 1)), e.msg]);
    else if (e.type === "alert") push(e.alert);
  };

  useEffect(() => {
    if (cfg.channel) return startTwitchChat(cfg.channel, onEvent);
    if (!demo) return;
    let i = 0;
    const timer = window.setInterval(() => {
      const [user, color, text] = DEMO_CHAT[i % DEMO_CHAT.length];
      onEvent({ type: "chat", msg: { id: uid(), user, color, parts: [{ t: "text", v: text }] } });
      i++;
    }, 2600);
    return () => window.clearInterval(timer);
  }, [cfg.channel, demo]);

  useEffect(() => {
    if (injected) push(injected);
  }, [injected?.id]);

  return { messages, alert, leaving };
}

/** A fresh alert for the setup page's test buttons. */
export function sampleAlert(kind: AlertKind): StreamAlert {
  const base = DEMO_ALERTS.find((a) => a.kind === kind) ?? DEMO_ALERTS[0];
  return { ...base, id: uid() };
}

const emoteUrl = (id: string) => `https://static-cdn.jtvnw.net/emoticons/v2/${id}/default/dark/2.0`;

export function ChatList({ messages }: { messages: ChatMessage[] }) {
  return (
    <div class="st-chat">
      <div class="st-chat-head">
        <i />
        Chat
      </div>
      <div class="st-chat-list">
        {messages.length === 0 && <div class="st-chat-empty">Say hi in chat</div>}
        {messages.map((m) => (
          <div class="st-msg" key={m.id}>
            <b style={m.color ? { color: m.color } : undefined}>{m.user}</b>
            <span>
              {m.parts.map((p, i) => (p.t === "emote" ? <img key={i} class="st-emote" src={emoteUrl(p.id)} alt={p.v} /> : p.v))}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

const ICON: Record<AlertKind, string> = {
  sub: "M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z",
  resub: "M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z",
  gift: "M3 9h18v4H3zM5 13h14v8H5zM12 9v12M12 9c-3 0-5-1-5-3s3-2.5 5 3c2-5.5 5-5 5-3s-2 3-5 3z",
  raid: "M3 12h14M12 5l7 7-7 7",
  cheer: "M12 3l8 6-8 12L4 9z",
};

export function AlertCard({ alert, leaving }: { alert: StreamAlert; leaving: boolean }) {
  return (
    <div class={`st-alert ${alert.kind}${leaving ? " leaving" : ""}`} key={alert.id}>
      <div class="st-alert-rays" aria-hidden="true" />
      <div class="st-alert-card">
        <div class="st-alert-icon">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d={ICON[alert.kind]} />
          </svg>
        </div>
        <div class="st-alert-text">
          <span class="st-alert-kind">{ALERT_TITLE[alert.kind]}</span>
          <b class="st-alert-name">{alert.user}</b>
          <span class="st-alert-detail">{alert.detail}</span>
        </div>
        <div class="st-alert-bar" style={{ animationDuration: `${ALERT_MS}ms` }} />
      </div>
    </div>
  );
}
