// The league's invite link: the button that hands it out and the dialog it
// opens on the other side. The link holds public account names only
// (domain/players/invite.ts); nothing is added before the reader says so.
import { useEffect, useRef, useState } from "preact/hooks";

import { addPlayer, importPlayerGames } from "../../app/players";
import { encodeInvite, parseInvite, type PlayerAccount, playerUsernames, rankedFriends, SOURCE_LABELS, type TrackedPlayer } from "../../domain/players";
import type { StoredGame } from "../../domain/types";
import { t } from "../../i18n";
import { IconShare } from "../icons";
import { navigate, toHash } from "../router";

/** The user's own accounts with their site, read from the games (the settings keep the names only). */
function ownAccounts(games: StoredGame[], me: string[]): PlayerAccount[] {
  return me.flatMap((u): PlayerAccount[] => {
    const g = games.find((x) => (x.source === "lichess" || x.source === "chesscom") && [x.white, x.black].some((n) => n.toLowerCase() === u.toLowerCase()));
    return g ? [{ source: g.source as "lichess" | "chesscom", username: u }] : [];
  });
}

export function InviteButton({ players, games, me, pitch }: { players: TrackedPlayer[]; games: StoredGame[]; me: string[]; pitch?: string }) {
  const [note, setNote] = useState("");
  const share = async () => {
    const invite = encodeInvite([ownAccounts(games, me), ...rankedFriends(players).map((p) => p.accounts)]);
    const url = `${location.origin}${location.pathname}${toHash({ view: "players", invite })}`;
    try {
      // Phones get their share sheet; on a PC a copied link is more use than the system dialog.
      if (navigator.share && matchMedia("(pointer: coarse)").matches) await navigator.share({ text: pitch ?? t("Komm in meine Schach-Liga:"), url });
      else {
        await navigator.clipboard.writeText(url);
        setNote(t("Link kopiert."));
      }
    } catch (e) {
      // A closed share sheet needs no word; without clipboard access the link is shown to copy by hand.
      if (!(e instanceof DOMException && e.name === "AbortError")) setNote(url);
    }
  };
  return (
    <>
      <button class="btn small" onClick={share} title={t("Der Link enthält nur die Spielernamen deiner Liga bei Lichess und Chess.com.")}>
        <IconShare /> {t("Freunde einladen")}
      </button>
      {note && (
        <span class="small muted liga-invite-note" role="status">
          {note}
        </span>
      )}
    </>
  );
}

export function InviteDialog({ invite, players, me }: { invite: string; players: TrackedPlayer[]; me: string[] }) {
  const ref = useRef<HTMLDialogElement>(null);
  const abort = useRef<AbortController | null>(null);
  // Fixed when the link opens, so the list does not shrink while its players are being added.
  const [{ host, people }] = useState(() => {
    const all = parseInvite(invite);
    const known = new Set([...me, ...rankedFriends(players).flatMap(playerUsernames)].map((u) => u.toLowerCase()));
    return { host: all[0]?.[0].username ?? "", people: all.filter((accounts) => !accounts.some((a) => known.has(a.username.toLowerCase()))) };
  });
  const [off, setOff] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [failed, setFailed] = useState<string[]>([]);

  useEffect(() => ref.current?.showModal(), []);

  const run = async () => {
    setBusy(true);
    const signal = (abort.current = new AbortController()).signal;
    const bad: string[] = [];
    for (const [i, accounts] of people.entries()) {
      if (off.includes(i) || signal.aborted) continue;
      try {
        const player = await addPlayer({ accounts, friend: true });
        await importPlayerGames(player, { signal, onProgress: (label) => setProgress(`${player.name}: ${label}`) });
      } catch {
        // One wrong name must not stop the others.
        if (!signal.aborted) bad.push(accounts[0].username);
      }
    }
    setBusy(false);
    if (bad.length) setFailed(bad);
    else ref.current?.close();
  };

  return (
    // Closing drops the invite from the address, so it does not open again on reload.
    <dialog ref={ref} onClose={() => navigate({ view: "players" }, true)}>
      <h3 style={{ marginTop: 0 }}>{t("Einladung in die Liga")}</h3>
      {people.length ? (
        <>
          <p class="small muted">{t("{name} lädt dich ein. Diese Spieler kommen in deine Liga, ihre letzten Partien werden bei Lichess und Chess.com geladen.", { name: host })}</p>
          {people.map((accounts, i) => (
            <label class="toggle-row" key={i}>
              <input type="checkbox" checked={!off.includes(i)} disabled={busy} onChange={(e) => setOff(e.currentTarget.checked ? off.filter((x) => x !== i) : [...off, i])} />
              <span>
                <strong>{accounts[0].username}</strong>
                <small class="faint">{accounts.map((a) => SOURCE_LABELS[a.source]).join(" · ")}</small>
              </span>
            </label>
          ))}
          {!me.length && <p class="small muted">{t("Stehst du selbst in der Liste? Dann nimm den Haken bei deinem Namen heraus.")}</p>}
        </>
      ) : (
        <p>{host ? t("Alle Spieler aus dieser Einladung sind schon in deiner Liga.") : t("Dieser Einladungs-Link enthält keine Spieler. Lass ihn dir noch einmal schicken.")}</p>
      )}
      {busy && progress && <p class="small muted">{progress}</p>}
      {failed.length > 0 && <p class="error small">{t("Nicht geladen: {names}. Die anderen sind in deiner Liga.", { names: failed.join(", ") })}</p>}
      <div class="row" style={{ justifyContent: "flex-end", marginTop: "12px" }}>
        <button class="btn" onClick={() => (busy ? abort.current?.abort() : ref.current?.close())}>
          {busy ? t("Abbrechen") : people.length && !failed.length ? t("Nicht jetzt") : t("Schließen")}
        </button>
        {people.length > 0 && !failed.length && (
          <button class="btn primary" disabled={busy || off.length === people.length} onClick={run}>
            {busy ? t("Lade Partien …") : t("In die Liga aufnehmen")}
          </button>
        )}
      </div>
    </dialog>
  );
}
