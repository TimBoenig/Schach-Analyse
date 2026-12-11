// Shared pieces of the players pages (list, league and duel page): number
// formats, the filters, bulk actions and the player colours.
import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useState } from "preact/hooks";

import { type Account, useAvatar } from "../../app/avatars";
import { enqueue, subscribeQueue, type QueueState } from "../../app/analysisService";
import { importAllPlayers, refreshFriends, staleFriends } from "../../app/players";
import { buildProfileInWorker } from "../../app/profileClient";
import { isBulletGame } from "../../domain/analysisDepth";
import { getUserColor } from "../../domain/metrics";
import { playerUsernames, rankedFriends, type TrackedPlayer } from "../../domain/players";
import type { PlayerProfile } from "../../domain/profile";
import type { StoredGame } from "../../domain/types";
import { IconPlay, IconSync } from "../icons";
import { useBulletPrefs } from "../useAnalysisPrefs";
import { FORMATS, formatOptionLabel, PeriodSelect } from "../useProfile";
import { t, dec, locale } from "../../i18n";

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
export const pct0 = (v: number | null | undefined) => (v === null || v === undefined || Number.isNaN(v) ? "–" : `${Math.round(v)} %`);
export const de = (v: number, digits: number) => v.toFixed(digits).replace(".", dec());
export const signed = (v: number, digits = 1) => `${v >= 0 ? "+" : "−"}${de(Math.abs(v), digits)}`;
/** Points like a crosstable: 6½ instead of 6.5. */
export const half = (v: number) => (v % 1 ? `${Math.floor(v) || ""}½` : String(v));

export function formatFactor(key: string, v: number | null): string {
  if (v === null) return "–";
  switch (key) {
    case "rating":
    case "activity":
      return String(Math.round(v));
    case "expectation":
      return signed(v);
    case "blunders":
      return de(v, 2);
    case "score":
    case "accuracy":
    case "h2h":
      return `${de(v, v >= 99.95 ? 0 : 1)} %`;
    default:
      return String(Math.round(v));
  }
}

export function gamesOf(all: StoredGame[], names: string[]): StoredGame[] {
  return all.filter((g) => getUserColor(g, names));
}

/** Profile for one set of usernames; only their games travel to the worker. */
export function profileFor(all: StoredGame[], names: string[], format: string, date: string): Promise<PlayerProfile> {
  return buildProfileInWorker({ games: gamesOf(all, names), usernames: names, format, date, color: "All Colors" });
}

export function useQueue(): QueueState | null {
  const [q, setQ] = useState<QueueState | null>(null);
  useEffect(() => subscribeQueue(setQ), []);
  return q;
}

/** Format and period only: the colour filter would flip meaning between players. */
export function PlayerFilters({
  format,
  date,
  onFormat,
  onDate,
}: {
  format: string;
  date: string;
  onFormat: (v: string) => void;
  onDate: (v: string) => void;
}) {
  const { excludeBullet } = useBulletPrefs();
  return (
    <div class="filters">
      <select value={format} onChange={(e) => onFormat(e.currentTarget.value)} aria-label={t("Bedenkzeit")}>
        {FORMATS.map((f) => (
          <option key={f} value={f}>
            {formatOptionLabel(f, excludeBullet)}
          </option>
        ))}
      </select>
      <PeriodSelect value={date} onChange={onDate} />
    </div>
  );
}

/** How old the friends' games are; opening the page loads the ones that are due (see refreshFriends). */
export function FriendsFresh({ players }: { players: TrackedPlayer[] }) {
  const [busy, setBusy] = useState(() => staleFriends(players, Date.now()).length > 0);
  useEffect(() => {
    void refreshFriends()
      .catch(() => 0)
      .finally(() => setBusy(false));
  }, []);
  const loaded = rankedFriends(players).flatMap((p) => (p.accounts.some((a) => a.source !== "other") ? [p.imported_at ?? 0] : []));
  if (!loaded.length) return null;
  // The oldest load counts: the table is only as fresh as its stalest player.
  const min = Math.round((Date.now() - Math.min(...loaded)) / 60_000);
  const rel = new Intl.RelativeTimeFormat(locale(), { numeric: "auto" });
  const ago = min < 60 ? rel.format(-min, "minute") : min < 2880 ? rel.format(-Math.round(min / 60), "hour") : rel.format(-Math.round(min / 1440), "day");
  return (
    <p class="faint small" role="status">
      {busy ? t("Lade neue Partien deiner Freunde …") : Math.min(...loaded) ? t("Partien der Freunde: Stand {ago}", { ago }) : t("Partien der Freunde: noch nicht geladen")}
    </p>
  );
}

/** Loads new games for all given players in one go. */
export function RefreshAll({ players, label = t("Alle aktualisieren") }: { players: TrackedPlayer[]; label?: string }) {
  const [busy, setBusy] = useState("");
  const online = players.filter((p) => p.accounts.some((a) => a.source !== "other"));
  if (online.length < 2) return null;
  const run = async () => {
    setBusy(t("Lade Partien …"));
    const { imported, failed } = await importAllPlayers(online, { onProgress: setBusy });
    setBusy(
      t("{n} geladen{n2}.", { n: plural(imported, t("neue Partie"), t("neue Partien")), n2: failed.length ? t(", nicht erreichbar: {failed}", { failed: failed.join(", ") }) : "" }),
    );
    window.setTimeout(() => setBusy(""), failed.length ? 6000 : 3000);
  };
  return (
    <span class="refresh-all">
      <button class="btn" disabled={Boolean(busy)} onClick={() => void run()} title={t("Neue Partien aller Spieler von Lichess und Chess.com laden")}>
        <IconSync /> {label}
      </button>
      {busy && (
        <span class="small muted" role="status">
          {busy}
        </span>
      )}
    </span>
  );
}

/**
 * Queues every not yet analysed game of the friends (all shown players when
 * nobody is marked as friend). The queue runs the newest games first.
 */
export function AnalyzeFriends({ players, games, short }: { players: TrackedPlayer[]; games: StoredGame[]; short?: boolean }) {
  const queue = useQueue();
  const { skipBullet } = useBulletPrefs();
  const shown = players.filter((p) => !p.hidden);
  const friends = shown.some((p) => p.friend) ? shown.filter((p) => p.friend) : shown;
  const open = useMemo(() => {
    const names = friends.flatMap(playerUsernames);
    return gamesOf(games, names)
      .filter((g) => g.summary_json?.analysis_status !== "completed" && !(skipBullet && isBulletGame(g)))
      .map((g) => g.id);
  }, [games, friends.map((p) => p.id).join("|"), skipBullet]);
  const inQueue = new Set([...(queue?.queued ?? []), ...(queue?.current ? [queue.current] : [])]);
  const waiting = open.filter((id) => !inQueue.has(id));
  const running = open.length - waiting.length;
  if (!open.length) return null;
  const who = friends.length === shown.length && !shown.some((p) => p.friend) ? t("aller Spieler") : t("deiner Freunde");
  return (
    <button
      class="btn"
      disabled={!waiting.length}
      onClick={() => void enqueue(waiting)}
      title={t("Alle noch nicht analysierten Partien {who}, die neuesten zuerst{1}", { who, 1: skipBullet ? t(", ohne Bullet") : "" })}
    >
      <IconPlay />{" "}
      {waiting.length
        ? short
          ? t("{length} analysieren", { length: waiting.length })
          : t("Neue Partien {who} analysieren ({length})", { who, length: waiting.length })
        : t("Analyse läuft ({plural})", { plural: plural(running, t("Partie"), t("Partien")) })}
    </button>
  );
}

// ---------- player colours ----------

/**
 * Every friend keeps one colour on all pages (charts, avatars, the league
 * track): taken from their place in the friends list, so hiding someone does
 * not repaint the others. You are always the page's own ink.
 */
export const TONES = 6;

export function toneOf(players: TrackedPlayer[], id: string): string {
  if (id === "ich") return "tone-me";
  const i = players.filter((p) => p.friend).findIndex((p) => p.id === id);
  if (i >= 0) return `tone-${i % TONES}`;
  // Opponents get a colour from their id, so it stays put too.
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `tone-${h % TONES}`;
}

const initial = (name: string) => (name.trim()[0] ?? "?").toUpperCase();

/** A player's round badge: the chess.com profile picture when there is one, else the initial in the player's colour. */
export function Avatar({ name, tone, size = "md", ring, pic }: { name: string; tone: string; size?: "sm" | "md" | "lg" | "xl"; ring?: boolean; pic?: Account | null }) {
  const url = useAvatar(pic);
  return (
    <span class={`pl-avatar ${size} ${tone}${ring ? " ring" : ""}${url ? " photo" : ""}`} aria-hidden="true">
      {url ? <img src={url} alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" /> : initial(name)}
    </span>
  );
}

/** A coloured name chip: avatar and name, used in lists and legends. */
export function Who({ name, tone, children, pic }: { name: string; tone: string; children?: ComponentChildren; pic?: Account | null }) {
  return (
    <span class="pl-who">
      <Avatar name={name} tone={tone} size="sm" pic={pic} />
      <strong>{name}</strong>
      {children}
    </span>
  );
}
