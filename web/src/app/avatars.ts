// Profile pictures of chess.com accounts (the user's own, friends, opponents).
//
// Lichess has no profile pictures, so only chess.com accounts get one. A
// picture is looked up once and kept on this device for a week (an account
// without a picture for two days), so pages full of avatars cost no calls.
// Nothing here is synced: the URLs are public and cheap to fetch again.
import { useEffect, useState } from "preact/hooks";

import { getAvatar } from "../api/chesscom";

const STORE_KEY = "schach.avatars";
const KEEP_MS = 7 * 86400_000;
const KEEP_NONE_MS = 2 * 86400_000;
// Never more entries than this on one device; the oldest go first.
const MAX_ENTRIES = 400;

interface Entry {
  u: string | null;
  t: number;
}

export interface Account {
  source: string;
  username: string;
}

let memory: Record<string, Entry> | null = null;
const pending = new Map<string, Promise<string | null>>();

function store(): Record<string, Entry> {
  if (memory) return memory;
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(STORE_KEY) ?? "{}");
    memory = raw && typeof raw === "object" ? (raw as Record<string, Entry>) : {};
  } catch {
    memory = {};
  }
  return memory;
}

function save(): void {
  const all = store();
  const keys = Object.keys(all);
  if (keys.length > MAX_ENTRIES) {
    keys.sort((a, b) => all[a].t - all[b].t);
    for (const k of keys.slice(0, keys.length - MAX_ENTRIES)) delete all[k];
  }
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(all));
  } catch {
    // Storage full or blocked: the pictures still show for this visit.
  }
}

const keyOf = (username: string) => username.trim().toLowerCase();

/** The cached picture without a network call: a URL, null (no picture) or undefined (not looked up yet). */
export function cachedAvatar(account: Account | null | undefined, now = Date.now()): string | null | undefined {
  if (!account || account.source !== "chesscom" || !account.username) return null;
  const e = store()[keyOf(account.username)];
  if (!e) return undefined;
  const fresh = now - e.t < (e.u ? KEEP_MS : KEEP_NONE_MS);
  return fresh ? e.u : undefined;
}

/** The picture of a chess.com account; null for other platforms, unknown accounts or offline. */
export function loadAvatar(account: Account | null | undefined): Promise<string | null> {
  const cached = cachedAvatar(account);
  if (cached !== undefined) return Promise.resolve(cached);
  const key = keyOf(account!.username);
  let p = pending.get(key);
  if (!p) {
    p = getAvatar(key)
      .catch(() => null)
      .then((u) => {
        // Offline is not "no picture": only a real answer is kept.
        if (navigator.onLine !== false) {
          store()[key] = { u, t: Date.now() };
          save();
        }
        pending.delete(key);
        return u;
      });
    pending.set(key, p);
  }
  return p;
}

/** The first chess.com account in a list, the one whose picture stands for the person. */
export function pictureAccount(accounts: Account[]): Account | null {
  return accounts.find((a) => a.source === "chesscom" && a.username) ?? null;
}

/** Picture URL for an account, loaded in the background; null until (or unless) there is one. */
export function useAvatar(account: Account | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(() => cachedAvatar(account) ?? null);
  const key = account ? `${account.source}:${keyOf(account.username)}` : "";
  useEffect(() => {
    let alive = true;
    setUrl(cachedAvatar(account) ?? null);
    if (!account || account.source !== "chesscom") return;
    void loadAvatar(account).then((u) => alive && setUrl(u));
    return () => {
      alive = false;
    };
  }, [key]);
  return url;
}

/** Test hook: forget everything in memory (the stored copy stays). */
export function resetAvatarMemory(): void {
  memory = null;
  pending.clear();
}
