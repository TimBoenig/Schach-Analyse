// The line between the "Chat vs Bot" board and whoever feeds it chat lines: the
// TikTok bridge on the streamer's PC (stream-bridge/), or a helper typing moves
// on the input page. A Supabase Realtime broadcast channel per room code, so the
// board can run on any device (a PC browser source or a phone sharing its screen).
import type { RealtimeChannel } from "@supabase/supabase-js";

export interface RelayChat {
  user: string;
  /** Display name (TikTok nickname); falls back to `user`. */
  name?: string;
  text: string;
}

export type RelayEvent = { type: "chat"; chat: RelayChat } | { type: "likes"; total: number } | { type: "follow"; name: string } | { type: "bridge"; on: boolean };

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

export const relayAvailable = (): boolean => Boolean(url && key);
/** What the bridge on the PC needs to join the same room (both values ship in the page anyway). */
export const relayAddress = (): { url: string; key: string } | null => (url && key ? { url, key } : null);

export const validRoom = (v: string): boolean => /^[a-z0-9-]{4,32}$/.test(v);
export const newRoom = (): string => `egk-${Math.random().toString(36).slice(2, 8)}`;

async function open(room: string, onEvent: (e: RelayEvent) => void, onStatus: (ok: boolean) => void): Promise<{ ch: RealtimeChannel; close: () => void }> {
  const { createClient } = await import("@supabase/supabase-js");
  const sb = createClient(url!, key!, { auth: { persistSession: false, autoRefreshToken: false } });
  const ch = sb.channel(`chatplay:${room}`, { config: { broadcast: { self: false } } });
  ch.on("broadcast", { event: "ev" }, ({ payload }) => onEvent(payload as RelayEvent));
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
