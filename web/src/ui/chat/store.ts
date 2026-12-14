// Whether Lucena's chat is open (opened from the Lucena button in the rail,
// phones: the floating one, and drawn by ChatHost in the shell), and the
// conversation kept on this device so it survives a reload.
import { type TopicId, TOPICS } from "../../domain/coach/lines/chat";
import type { Reply } from "./answers";

type Listener = (open: boolean) => void;

let open = false;
const listeners = new Set<Listener>();

export function setChatOpen(next: boolean): void {
  if (open === next) return;
  open = next;
  listeners.forEach((l) => l(open));
}

export function subscribeChat(l: Listener): () => void {
  listeners.add(l);
  l(open);
  return () => {
    listeners.delete(l);
  };
}

// ---------- the conversation, kept on this device ----------

export const CHAT_KEY = "schach.lucena.chat";
/** Messages kept across reloads (questions and answers each count). */
export const CHAT_MAX = 40;

export type ChatMessage = { from: "me"; text: string } | { from: "lucena"; reply: Reply };

export interface SavedChat {
  messages: ChatMessage[];
  lastTopic: TopicId | null;
}

const TOPIC_IDS = new Set<string>(TOPICS.map((tp) => tp.id));
const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");
const objects = (v: unknown): v is object[] => Array.isArray(v) && v.every((x) => x && typeof x === "object");

/** A stored conversation, with anything an older version left behind that cannot be drawn any more dropped. */
export function parseChat(raw: string | null): SavedChat {
  let v: unknown;
  try {
    v = JSON.parse(raw ?? "null");
  } catch {
    v = null;
  }
  const o = (v && typeof v === "object" ? v : {}) as Partial<Record<keyof SavedChat, unknown>>;
  const messages: ChatMessage[] = [];
  for (const m of Array.isArray(o.messages) ? (o.messages as Record<string, unknown>[]) : []) {
    if (m?.from === "me" && typeof m.text === "string") messages.push({ from: "me", text: m.text });
    const r = m?.from === "lucena" ? (m.reply as Record<string, unknown> | null) : null;
    if (r && typeof r.mood === "string" && strings(r.paras) && objects(r.points) && strings(r.tail) && objects(r.links) && strings(r.more) && typeof r.basis === "string")
      messages.push({
        from: "lucena",
        reply: {
          ...(r as unknown as Reply),
          more: (r.more as string[]).filter((id) => TOPIC_IDS.has(id)) as TopicId[],
          asks: strings(r.asks) ? r.asks : undefined,
          person: typeof r.person === "string" ? r.person : undefined,
        },
      });
  }
  const lastTopic = typeof o.lastTopic === "string" && TOPIC_IDS.has(o.lastTopic) ? (o.lastTopic as TopicId) : null;
  return { messages: messages.slice(-CHAT_MAX), lastTopic };
}

export function loadChat(): SavedChat {
  try {
    return parseChat(localStorage.getItem(CHAT_KEY));
  } catch {
    return parseChat(null);
  }
}

export function saveChat(chat: SavedChat): void {
  try {
    if (chat.messages.length) localStorage.setItem(CHAT_KEY, JSON.stringify({ messages: chat.messages.slice(-CHAT_MAX), lastTopic: chat.lastTopic }));
    else localStorage.removeItem(CHAT_KEY);
  } catch {
    // Storage full or blocked: the conversation still lives for this page.
  }
}
