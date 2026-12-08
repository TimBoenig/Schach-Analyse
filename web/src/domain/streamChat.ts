// Twitch chat for the stream overlay: parses the lines of Twitch's anonymous
// chat connection (read only, no login) into chat messages and alerts. Follows
// need a login with the channel's rights, so only what chat itself carries is
// an alert: subscriptions, gifts, raids and bits. English text: viewers read it.

export type ChatPart = { t: "text"; v: string } | { t: "emote"; id: string; v: string };

export interface ChatMessage {
  id: string;
  user: string;
  /** Twitch name colour, "" when the user has none. */
  color: string;
  parts: ChatPart[];
}

export type AlertKind = "sub" | "resub" | "gift" | "raid" | "cheer";

export interface StreamAlert {
  id: string;
  kind: AlertKind;
  user: string;
  /** Second line, e.g. "12 months in a row" or "250 bits". */
  detail: string;
}

export type ChatEvent = { type: "chat"; msg: ChatMessage } | { type: "alert"; alert: StreamAlert } | { type: "ping" };

export const MAX_TEXT = 200;
export const MAX_NAME = 25;

const UNESCAPE: Record<string, string> = { s: " ", ":": ";", "\\": "\\", r: "", n: "" };

export function parseTags(raw: string): Record<string, string> {
  const tags: Record<string, string> = {};
  for (const pair of raw.split(";")) {
    const i = pair.indexOf("=");
    if (i < 1) continue;
    tags[pair.slice(0, i)] = pair.slice(i + 1).replace(/\\(.)/g, (_, c: string) => UNESCAPE[c] ?? c);
  }
  return tags;
}

/** Splits text into plain text and emotes; Twitch counts positions in characters, not UTF-16 units. */
export function splitEmotes(text: string, emotes: string): ChatPart[] {
  const chars = Array.from(text);
  const spans: { id: string; from: number; to: number }[] = [];
  for (const group of emotes ? emotes.split("/") : []) {
    const [id, ranges] = group.split(":");
    if (!id || !ranges || !/^[\w]+$/.test(id)) continue;
    for (const r of ranges.split(",")) {
      const [a, b] = r.split("-").map(Number);
      if (Number.isInteger(a) && Number.isInteger(b) && a >= 0 && b >= a && b < chars.length) spans.push({ id, from: a, to: b });
    }
  }
  spans.sort((x, y) => x.from - y.from);
  const parts: ChatPart[] = [];
  let at = 0;
  for (const s of spans) {
    if (s.from < at) continue;
    if (s.from > at) parts.push({ t: "text", v: chars.slice(at, s.from).join("") });
    parts.push({ t: "emote", id: s.id, v: chars.slice(s.from, s.to + 1).join("") });
    at = s.to + 1;
  }
  if (at < chars.length) parts.push({ t: "text", v: chars.slice(at).join("") });
  return parts;
}

const clean = (v: string | undefined, max: number): string => (v ?? "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, max);
const color = (v: string | undefined) => (v && /^#[0-9a-fA-F]{6}$/.test(v) ? v : "");

/** One line from the chat connection; null for everything the overlay ignores. */
export function parseIrcLine(line: string): ChatEvent | null {
  if (line.startsWith("PING")) return { type: "ping" };
  const m = /^(?:@(\S+) )?:([^! ]+)(?:![^ ]*)? (PRIVMSG|USERNOTICE) #\S+(?: :(.*))?$/.exec(line);
  if (!m) return null;
  const tags = parseTags(m[1] ?? "");
  const kind = m[3];
  const text = clean(m[4], MAX_TEXT);
  const user = clean(tags["display-name"] || m[2], MAX_NAME);
  const id = tags.id || `${Date.now()}${Math.random()}`;
  if (kind === "PRIVMSG") {
    const bits = Number(tags.bits);
    if (!text || (text.startsWith("!") && !bits)) return null;
    if (bits > 0) return { type: "alert", alert: { id, kind: "cheer", user, detail: `${bits} bits` } };
    return { type: "chat", msg: { id, user, color: color(tags.color), parts: splitEmotes(text, tags.emotes ?? "") } };
  }
  const msgId = tags["msg-id"];
  if (msgId === "sub") return { type: "alert", alert: { id, kind: "sub", user, detail: "just subscribed" } };
  if (msgId === "resub") {
    const months = Number(tags["msg-param-cumulative-months"]);
    return { type: "alert", alert: { id, kind: "resub", user, detail: months > 1 ? `${months} months in total` : "subscribed again" } };
  }
  if (msgId === "subgift") {
    const to = clean(tags["msg-param-recipient-display-name"], MAX_NAME);
    return { type: "alert", alert: { id, kind: "gift", user, detail: to ? `gifted a sub to ${to}` : "gifted a sub" } };
  }
  if (msgId === "raid") {
    const n = Number(tags["msg-param-viewerCount"]);
    return { type: "alert", alert: { id, kind: "raid", user: clean(tags["msg-param-displayName"] || user, MAX_NAME), detail: n > 0 ? `raid with ${n} viewers` : "is raiding" } };
  }
  return null;
}

/** Twitch channel names: 3-25 letters, digits and underscores. */
export const validChannel = (v: string): boolean => /^[A-Za-z0-9_]{3,25}$/.test(v);

export const ALERT_TITLE: Record<AlertKind, string> = { sub: "New subscriber", resub: "Resub", gift: "Gift sub", raid: "Incoming raid", cheer: "Bits" };

/** Sample traffic for the setup page's preview, so chat and alerts can be judged before going live. */
export const DEMO_CHAT: [string, string, string][] = [
  ["Rook_Lover", "#ff7a59", "that fork was nasty"],
  ["PawnStorm", "#5ec2ff", "Qxf3 was hanging the whole time"],
  ["NightKnight", "#9cff7a", "which opening is this?"],
  ["bishop_pair", "#d58cff", "gg, nice game"],
  ["EndgameEnjoyer", "#ffd24d", "this endgame is so clean"],
];
export const DEMO_ALERTS: Omit<StreamAlert, "id">[] = [
  { kind: "sub", user: "NightKnight", detail: "just subscribed" },
  { kind: "raid", user: "ChessWithAnna", detail: "raid with 42 viewers" },
  { kind: "cheer", user: "Rook_Lover", detail: "500 bits" },
  { kind: "gift", user: "PawnStorm", detail: "gifted a sub to bishop_pair" },
];
