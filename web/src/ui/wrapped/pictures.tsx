// Faces in the player report: the player's and opponents' chess.com pictures
// and a style piece for the famous players, each with a plain fallback.
import { createContext } from "preact";
import { useContext } from "preact/hooks";

import { type Account, useAvatar } from "../../app/avatars";
import { LEGENDS, STYLE_KEYS, type StyleKey } from "../../domain/profile/lookalike";

/** The player's own account for the whole report. */
export const MeContext = createContext<Account | null>(null);

const initial = (name: string) => (name.trim()[0] ?? "?").toUpperCase();

/** A round picture of an account; the initial when it has none (Lichess, file imports, offline). */
export function Face({ account, name, size = 56, cls = "" }: { account: Account | null | undefined; name: string; size?: number; cls?: string }) {
  const url = useAvatar(account);
  return (
    <span class={`wr-face ${cls}${url ? " photo" : ""}`} style={{ "--s": `${size}px` }} aria-hidden="true">
      {url ? <img src={url} alt="" decoding="async" referrerpolicy="no-referrer" /> : initial(name)}
    </span>
  );
}

/** The player's face, or nothing at all when there is no picture (callers keep their own art then). */
export function useMyPicture(): string | null {
  return useAvatar(useContext(MeContext));
}

// No portraits of real players (personality rights): a piece for the style the player is known for.
const STYLE_PIECE: Record<StyleKey, string> = { aggression: "\u265B", tactical: "\u265E", trading: "\u265C", risk: "\u265D", endgame: "\u265A" };

/** The piece that stands for a famous player's strongest style axis (text form, so phones show no emoji). */
export function legendPiece(id: string): string {
  const axes = LEGENDS.find((l) => l.id === id)?.axes;
  if (!axes) return "\u265A\uFE0E";
  return STYLE_PIECE[STYLE_KEYS.reduce((a, b) => (axes[b] > axes[a] ? b : a))] + "\uFE0E";
}

/** A famous player as a style piece in a round badge, never a photo. */
export function LegendFace({ id, name, size = 120, cls = "" }: { id: string; name: string; size?: number; cls?: string }) {
  return (
    <span class={`wr-face legend ${cls}`} style={{ "--s": `${size}px` }} role="img" aria-label={name}>
      {legendPiece(id)}
    </span>
  );
}
