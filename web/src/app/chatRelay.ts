// The line between the "Chat vs Bot" board and whoever feeds it chat lines: the
// TikTok bridge on the streamer's PC (stream-bridge/), or a helper typing moves
// on the input page. A Supabase Realtime broadcast channel per room code, so the
// board can run on any device (a PC browser source or a phone sharing its screen).
import type { RealtimeChannel } from "@supabase/supabase-js";

import type { Gift } from "../domain/chatPlay";

export interface RelayChat {
  user: string;
  /** Display name (TikTok nickname); falls back to `user`. */
  name?: string;
  text: string;
}

export type RelayEvent = { type: "chat"; chat: RelayChat } | { type: "likes"; total: number } | { type: "follow"; name: string; user?: string } | { type: "bridge"; on: boolean } | ({ type: "gift" } & Gift);

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

export const relayAvailable = (): boolean => Boolean(url && key);
/** What the bridge on the PC needs to join the same room (both values ship in the page anyway). */
export const relayAddress = (): { url: string; key: string } | null => (url && key ? { url, key } : null);

export const validRoom = (v: string): boolean => /^[a-z0-9-]{4,32}$/.test(v);
// Unguessable: whoever knows the code can send votes into the room.
export const newRoom = (): string => `egk-${[...crypto.getRandomValues(new Uint8Array(10))].map((b) => "abcdefghijklmnopqrstuvwxyz0123456789"[b % 36]).join("")}`;

const str = (v: unknown, max: number): string | null => (typeof v === "string" && v.trim() ? v.slice(0, max) : null);

/** Anyone with the room code can broadcast: keep only well-formed events, with capped text. */
export function readRelayEvent(p: unknown): RelayEvent | null {
  if (!p || typeof p !== "object") return null;
  const e = p as { type?: unknown; chat?: { user?: unknown; name?: unknown; text?: unknown }; total?: unknown; name?: unknown; on?: unknown; id?: unknown; user?: unknown; gift?: unknown; count?: unknown; diamonds?: unknown };
  if (e.type === "chat" && e.chat && typeof e.chat === "object") {
    const user = str(e.chat.user, 64);
    const text = str(e.chat.text, 300);
    if (!user || !text) return null;
    const name = str(e.chat.name, 64);
    return { type: "chat", chat: name ? { user, name, text } : { user, text } };
  }
  if (e.type === "likes") return typeof e.total === "number" && Number.isFinite(e.total) && e.total >= 0 ? { type: "likes", total: Math.floor(e.total) } : null;
  if (e.type === "follow") {
    const name = str(e.name, 64);
    const user = str(e.user, 64);
    return name ? (user ? { type: "follow", name, user } : { type: "follow", name }) : null;
  }
  if (e.type === "gift") {
    const id = str(e.id, 64);
    const user = str(e.user, 64);
    const name = str(e.name, 64);
    const gift = str(e.gift, 40);
    const n = (v: unknown, max: number) => (typeof v === "number" && Number.isFinite(v) && v >= 1 && v <= max ? Math.floor(v) : null);
    const count = n(e.count, 10_000);
    const diamonds = n(e.diamonds, 10_000_000);
    return id && user && name && gift && count && diamonds ? { type: "gift", id, user, name, gift, count, diamonds } : null;
  }
  if (e.type === "bridge") return typeof e.on === "boolean" ? { type: "bridge", on: e.on } : null;
  return null;
}

async function open(room: string, onEvent: (e: RelayEvent) => void, onStatus: (ok: boolean) => void): Promise<{ ch: RealtimeChannel; close: () => void }> {
  const { createClient } = await import("@supabase/supabase-js");
  const sb = createClient(url!, key!, { auth: { persistSession: false, autoRefreshToken: false } });
  const ch = sb.channel(`chatplay:${room}`, { config: { broadcast: { self: false } } });
  ch.on("broadcast", { event: "ev" }, ({ payload }) => {
    const e = readRelayEvent(payload);
    if (e) onEvent(e);
  });
  // supabase-js rejoins by itself after a dropped connection; the status only drives the "reconnecting" hint.
  ch.subscribe((status) => onStatus(status === "SUBSCRIBED"));
  return { ch, close: () => void sb.removeChannel(ch) };
}

/** Listens to a room; returns the function that stops listening. */
export function listenRoom(room: string, onEvent: (e: RelayEvent) => void, onStatus: (ok: boolean) => void): () => void {
  if (!relayAvailable() || !validRoom(room)) return () => undefined;
  let close: (() => void) | null = null;
  let dead = false;
  void open(room, onEvent, onStatus).then((c) => (dead ? c.close() : (close = c.close)));
  return () => {
    dead = true;
    close?.();
  };
}

/** A sender for the input page. */
export function roomSender(room: string, onStatus: (ok: boolean) => void): { send: (e: RelayEvent) => Promise<boolean>; close: () => void } {
  let ready: Promise<{ ch: RealtimeChannel; close: () => void }> | null = relayAvailable() && validRoom(room) ? open(room, () => undefined, onStatus) : null;
  return {
    async send(e) {
      if (!ready) return false;
      const { ch } = await ready;
      return (await ch.send({ type: "broadcast", event: "ev", payload: e })) === "ok";
    },
    close() {
      void ready?.then((c) => c.close());
      ready = null;
    },
  };
}
